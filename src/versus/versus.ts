import { resolveWorldBounds, TUNING, type WorldBounds } from "../config/tuning";
import type { BodyState } from "../physics/body";
import {
  resetCrumbles,
  type CrumbleState,
  type WorldEvent,
  type WorldState,
} from "../physics/world";

/**
 * Pure versus-match logic (issue #15): best-of-5 scoring, the leader,
 * bubble-wrap catch-up, and shared star state. No DOM, no rendering —
 * `main.ts` owns the two bodies/worlds and feeds positions in.
 */

export type VersusPlayer = 1 | 2;

export interface BubbleWrapEvent {
  type: "bubble-wrap";
  player: VersusPlayer;
  leaderPlayer: VersusPlayer;
  fromX: number;
  toX: number;
  toY: number;
  y: number;
  leaderX: number;
}

export interface VersusStarEvent {
  type: "star";
  player: VersusPlayer;
  starId?: string;
  x?: number;
  y?: number;
}

export interface VersusRoundEvent {
  type: "round-win";
  player: VersusPlayer;
  round: number;
  scores: { p1: number; p2: number };
  score: string;
}

export type VersusEvent = BubbleWrapEvent | VersusStarEvent | VersusRoundEvent;

export interface VersusMatch {
  /** Current round number, 1-based. */
  round: number;
  roundNumber: number;
  scores: { p1: number; p2: number };
  scoreP1: number;
  scoreP2: number;
  score: string;
  winner: VersusPlayer | null;
  matchWinner: VersusPlayer | null;
  /** True once the current round has been decided (win or match end). */
  roundDecided: boolean;
  roundWinner: VersusPlayer | null;
  resultText: string | null;
  bubbleWrapCount: number;
  lastBubbleWrap: BubbleWrapEvent | null;
  /** Stars collected per body (shared pool: first touch only counts). */
  stars: { p1: number; p2: number };
  collectedStarIds: { p1: string[]; p2: string[] };
  events: VersusEvent[];
}

export interface RoundWinOutcome {
  player: VersusPlayer;
  scores: { p1: number; p2: number };
  score: string;
  round: number;
  winner: VersusPlayer | null;
  matchWinner: VersusPlayer | null;
  matchOver: boolean;
  /** True when the call was swallowed by the exactly-once guard. */
  ignored: boolean;
}

function syncScoreFields(match: VersusMatch): void {
  match.scoreP1 = match.scores.p1;
  match.scoreP2 = match.scores.p2;
  match.score = `${match.scores.p1}-${match.scores.p2}`;
  match.roundNumber = match.round;
  match.matchWinner = match.winner;
  match.resultText = match.winner
    ? `P${match.winner} WINS ${match.scores.p1}-${match.scores.p2}`
    : null;
}

export function createVersusMatch(): VersusMatch {
  const match: VersusMatch = {
    round: 1,
    roundNumber: 1,
    scores: { p1: 0, p2: 0 },
    scoreP1: 0,
    scoreP2: 0,
    score: "0-0",
    winner: null,
    matchWinner: null,
    roundDecided: false,
    roundWinner: null,
    resultText: null,
    bubbleWrapCount: 0,
    lastBubbleWrap: null,
    stars: { p1: 0, p2: 0 },
    collectedStarIds: { p1: [], p2: [] },
    events: [],
  };
  return match;
}

/** Score string in always-P1-first order, e.g. `3-1`. */
export function versusScoreString(match: VersusMatch): string {
  return `${match.scores.p1}-${match.scores.p2}`;
}

/** `P1 WINS 3-1` once the match is decided, otherwise null. */
export function versusResultText(match: VersusMatch): string | null {
  return match.winner
    ? `P${match.winner} WINS ${match.scores.p1}-${match.scores.p2}`
    : null;
}

/**
 * Records a round win exactly once: repeat calls for the same round (or
 * any call after the match is decided) are ignored, so a body lingering
 * in the door rect cannot farm score.
 */
export function recordRoundWin(
  match: VersusMatch,
  player: VersusPlayer,
): RoundWinOutcome {
  const ignored = match.roundDecided || match.winner !== null;
  if (!ignored) {
    if (player === 1) match.scores.p1++;
    else match.scores.p2++;
    match.roundDecided = true;
    match.roundWinner = player;
    const winningScore = player === 1 ? match.scores.p1 : match.scores.p2;
    if (winningScore >= TUNING.VERSUS_WIN_SCORE) {
      match.winner = player;
    }
    syncScoreFields(match);
    match.events.push({
      type: "round-win",
      player,
      round: match.round,
      scores: { ...match.scores },
      score: match.score,
    });
  }
  return {
    player,
    scores: { ...match.scores },
    score: match.score,
    round: match.round,
    winner: match.winner,
    matchWinner: match.winner,
    matchOver: match.winner !== null,
    ignored,
  };
}

/**
 * Clears per-round star bookkeeping. Round resets re-arm every star in
 * both twin worlds, so the same star must be collectible (and burst-
 * granting) again in the next round — ids are per-round, not per-match.
 */
export function clearCollectedStarIds(match: VersusMatch): void {
  match.collectedStarIds.p1 = [];
  match.collectedStarIds.p2 = [];
}

/** Advances to the next round (no-op once the match is decided). */
export function nextRound(match: VersusMatch): VersusMatch {
  if (match.winner !== null) return match;
  match.round++;
  match.roundDecided = false;
  match.roundWinner = null;
  clearCollectedStarIds(match);
  syncScoreFields(match);
  return match;
}

/** Replays the current round after a simultaneous door-touch (a draw). */
export function replayRound(match: VersusMatch): VersusMatch {
  match.roundDecided = false;
  match.roundWinner = null;
  clearCollectedStarIds(match);
  syncScoreFields(match);
  return match;
}

/** The body furthest right; ties go to P1 by convention. */
export function leaderPlayer(p1x: number, p2x: number): VersusPlayer {
  return p2x > p1x ? 2 : 1;
}

export interface BodyPosition {
  x: number;
  y: number;
}

/**
 * Bubble-wrap check: when the trailer is more than
 * `VERSUS_BUBBLE_WRAP_SCREENS` versus-view widths behind the leader, the
 * trailer pops back to just inside the leader's edge of the screen —
 * within one screen of the leader by any measure.
 */
export function bubbleWrapFor(
  p1: BodyPosition,
  p2: BodyPosition,
  viewWidth: number = TUNING.VERSUS_VIEW_WIDTH,
  bounds: WorldBounds = resolveWorldBounds(),
): BubbleWrapEvent | null {
  const leader = leaderPlayer(p1.x, p2.x);
  const leaderBody = leader === 1 ? p1 : p2;
  const trailerBody = leader === 1 ? p2 : p1;
  const trailer: VersusPlayer = leader === 1 ? 2 : 1;
  const gap = leaderBody.x - trailerBody.x;
  if (gap <= TUNING.VERSUS_BUBBLE_WRAP_SCREENS * viewWidth) return null;
  const rawToX = leaderBody.x - viewWidth / 2 + 1;
  const b = resolveWorldBounds(bounds);
  const toX = Math.min(
    Math.max(rawToX, b.minX + TUNING.BODY_HALF_W),
    b.maxX - TUNING.BODY_HALF_W,
  );
  return {
    type: "bubble-wrap",
    player: trailer,
    leaderPlayer: leader,
    fromX: trailerBody.x,
    toX,
    toY: leaderBody.y,
    y: leaderBody.y,
    leaderX: leaderBody.x,
  };
}

/**
 * Round-start spawn with the campaign head start (#101, PRD §7.6):
 * the save holds one shared campaign profile, so P1 is the campaign
 * holder and P2 the guest (0 campaign stars by definition). When the
 * campaign total is > 0, P1 spawns exactly
 * `VERSUS_HEAD_START_TILES` (1) ahead — flat regardless of star
 * count, since uncapped per-star scaling would clamp into doors or
 * stand over gaps. Zero stars is a tie: nobody moves. The result is
 * clamped into the world band like `bubbleWrapFor` and never mutates
 * the input spawn; `resetBodyForRestart` makes it the respawn point.
 */
export function versusHeadStartSpawn(
  spawn: BodyPosition,
  player: VersusPlayer,
  campaignStars: readonly number[],
  bounds: WorldBounds = resolveWorldBounds(),
): BodyPosition {
  const total = campaignStars.reduce(
    (sum, stars) => sum + (Number.isFinite(stars) && stars > 0 ? stars : 0),
    0,
  );
  const offset =
    player === 1 && total > 0 ? TUNING.VERSUS_HEAD_START_TILES : 0;
  const b = resolveWorldBounds(bounds);
  const x = Math.min(
    Math.max(spawn.x + offset, b.minX + TUNING.BODY_HALF_W),
    b.maxX - TUNING.BODY_HALF_W,
  );
  return { x, y: spawn.y };
}

/**
 * Teleports a body to the bubble-wrap spot: velocity and jump timers
 * zeroed, splat pop started. Respawn point and a running star burst are
 * deliberately untouched — the wrap is a catch-up, not a death.
 */
export function applyBubbleWrap(body: BodyState, wrap: BubbleWrapEvent): void {
  body.x = wrap.toX;
  body.y = wrap.toY;
  body.vx = 0;
  body.vy = 0;
  body.grounded = false;
  body.coyote = 0;
  body.jumpBuffer = 0;
  body.canCutJump = false;
  body.prevJumpHeld = false;
  body.boostTimer = 0;
  body.groundPlatformId = null;
  body.splatTimer = TUNING.SPLAT_TIME;
}

/** Counts a wrap on the match and remembers it as the last one. */
export function recordBubbleWrap(match: VersusMatch, wrap: BubbleWrapEvent): void {
  match.bubbleWrapCount++;
  match.lastBubbleWrap = wrap;
  match.events.push(wrap);
}

/**
 * Unions star collection between the two versus worlds: a star touched
 * by either body is collected in both, so it can be picked up (and
 * burst-granted) only once, by the first body to touch it. Both world
 * counters are rewritten to the union collected count (the world-pool
 * total shown by `worldSnapshot`), not a per-body pickup count —
 * attribution lives in `match.stars` via `recordStar`.
 */
export function syncVersusStars(world1: WorldState, world2: WorldState): void {
  const byId2 = new Map((world2.stars ?? []).map((star) => [star.id, star]));
  for (const star of world1.stars ?? []) {
    const twin = byId2.get(star.id);
    if (!twin) continue;
    const collected = star.collected || twin.collected;
    star.collected = collected;
    twin.collected = collected;
  }
  world1.counters.starPickups = (world1.stars ?? []).filter((s) => s.collected).length;
  world2.counters.starPickups = (world2.stars ?? []).filter((s) => s.collected).length;
}

/**
 * Per-body star count for snapshots: in versus, the count attributed
 * to that body by `recordStar`; never the twin worlds' counter, which
 * `syncVersusStars` rewrites to the shared-pool union on both worlds
 * (reading it would credit P1 with P2's pickups). Outside versus there
 * is no match attribution, so fall back to the body's world counter.
 */
export function attributedStarCount(
  match: VersusMatch,
  player: VersusPlayer,
  worldStarPickups: number,
  inVersus: boolean,
): number {
  if (!inVersus) return worldStarPickups;
  return player === 1 ? match.stars.p1 : match.stars.p2;
}

const CRUMBLE_STATE_RANK: Record<CrumbleState, number> = {
  idle: 0,
  crumbling: 1,
  falling: 2,
  fallen: 3,
};

function crumbleProgress(
  state: CrumbleState,
  crumbleTimer: number,
  fallenDistance: number,
): number {
  if (state === "crumbling") return crumbleTimer;
  if (state === "falling" || state === "fallen") return fallenDistance;
  return 0;
}

/**
 * Unions crumble state between the two versus worlds (#62): a crumble
 * is a shared object, so whichever body stood on it makes it fall for
 * both — solidity follows the one rendered mesh in both worlds. The
 * donor is the copy further along (higher state rank, then more
 * progress; exact ties go to world1, normalizing any rect drift).
 * Timers merge by max-copy, never by sum, so two bodies standing
 * together do not double the fall speed. Counter sync mirrors
 * `syncVersusStars`: `crumbleFalls` is the max on both worlds.
 */
export function syncVersusCrumbles(world1: WorldState, world2: WorldState): void {
  const byId2 = new Map(world2.platforms.map((platform) => [platform.id, platform]));
  for (const platform of world1.platforms) {
    if (platform.kind !== "crumbling") continue;
    const twin = byId2.get(platform.id);
    if (!twin || twin.kind !== "crumbling") continue;
    const rank1 = CRUMBLE_STATE_RANK[platform.crumbleState];
    const rank2 = CRUMBLE_STATE_RANK[twin.crumbleState];
    let donor = platform;
    let receiver = twin;
    if (rank2 > rank1) {
      donor = twin;
      receiver = platform;
    } else if (rank2 === rank1) {
      const progress2 = crumbleProgress(
        twin.crumbleState,
        twin.crumbleTimer,
        twin.fallenDistance,
      );
      const progress1 = crumbleProgress(
        platform.crumbleState,
        platform.crumbleTimer,
        platform.fallenDistance,
      );
      if (progress2 > progress1) {
        donor = twin;
        receiver = platform;
      }
    }
    receiver.rect = { ...donor.rect };
    receiver.crumbleState = donor.crumbleState;
    receiver.crumbleTimer = donor.crumbleTimer;
    receiver.fallVy = donor.fallVy;
    receiver.fallenDistance = donor.fallenDistance;
    receiver.deltaX = donor.deltaX;
    receiver.deltaY = donor.deltaY;
  }
  const crumbleFalls = Math.max(
    world1.counters.crumbleFalls,
    world2.counters.crumbleFalls,
  );
  world1.counters.crumbleFalls = crumbleFalls;
  world2.counters.crumbleFalls = crumbleFalls;
}

/**
 * Broadcasts a death's crumble reset to both versus worlds (#62):
 * `stepWorld` resets only its own world on death, so without this the
 * survivor world would re-impose `falling` on the respawned player's
 * world at the next sync and permanently delete the crumbles. Any
 * death cause (fall or spikes) by either player restores all crumbles
 * in both worlds — mirroring `stepWorld`'s cause-blind reset; a spike
 * death by one player may therefore restart the other's crumble
 * timer, which is accepted as forgiving. Returns whether it reset.
 */
export function resetVersusCrumblesOnDeath(
  world1: WorldState,
  world2: WorldState,
  events: readonly WorldEvent[],
): boolean {
  if (!events.some((event) => event.type === "death")) return false;
  resetCrumbles(world1);
  resetCrumbles(world2);
  return true;
}

/**
 * Records a star pickup for one body. A repeat of the same star id for
 * the same body is ignored (the twin-world sync already prevents it;
 * this guards the match bookkeeping against double events).
 */
export function recordStar(
  match: VersusMatch,
  player: VersusPlayer,
  starId?: string,
  x?: number,
  y?: number,
): boolean {
  const key = player === 1 ? "p1" : "p2";
  if (starId !== undefined) {
    if (match.collectedStarIds[key].includes(starId)) return false;
    match.collectedStarIds[key].push(starId);
  }
  match.stars[key]++;
  match.events.push({ type: "star", player, starId, x, y });
  return true;
}
