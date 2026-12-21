import { describe, expect, it } from "vitest";
import { TUNING } from "../config/tuning";
import { createBodyState, resetBodyForRestart, type RoleInput } from "../physics/body";
import {
  createWorldState,
  currentSolids,
  stepWorld,
  type WorldEvent,
  type WorldState,
} from "../physics/world";
import {
  applyBubbleWrap,
  attributedStarCount,
  bubbleWrapFor,
  createVersusMatch,
  leaderPlayer,
  nextRound,
  recordBubbleWrap,
  recordRoundWin,
  recordStar,
  replayRound,
  resetVersusCrumblesOnDeath,
  syncVersusCrumbles,
  syncVersusStars,
  versusHeadStartSpawn,
  versusResultText,
  versusScoreString,
} from "./versus";

const DT = TUNING.SIM_DT;
const idleInput: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };

/**
 * Mirrors `stepVersusTick`'s crumble cadence (#62): step both twin
 * worlds, broadcast a crumble reset if either body died, then sync
 * crumbles exactly once — after both steps, never mid-tick.
 */
function stepVersusTwin(
  w1: WorldState,
  body1: ReturnType<typeof createBodyState>,
  input1: RoleInput,
  w2: WorldState,
  body2: ReturnType<typeof createBodyState>,
  input2: RoleInput,
): { events: WorldEvent[]; reset: boolean } {
  const events1 = stepWorld(w1, body1, input1, DT);
  const events2 = stepWorld(w2, body2, input2, DT);
  const events = [...events1, ...events2];
  const reset = resetVersusCrumblesOnDeath(w1, w2, events);
  syncVersusCrumbles(w1, w2);
  return { events, reset };
}

function crumbleOf(world: WorldState, id = "crumble-bridge") {
  const platform = world.platforms.find((candidate) => candidate.id === id);
  if (!platform) throw new Error(`crumble ${id} missing`);
  return platform;
}

function placeOnCrumble(
  body: ReturnType<typeof createBodyState>,
  id = "crumble-bridge",
): void {
  body.x = 1.25;
  body.y = TUNING.BODY_HALF_H;
  body.vx = 0;
  body.vy = 0;
  body.grounded = true;
  body.groundPlatformId = id;
}

describe("versus scoring (best of 5)", () => {
  it("starts at round 1, 0-0, no winner", () => {
    const match = createVersusMatch();
    expect(match.round).toBe(1);
    expect(match.scores).toEqual({ p1: 0, p2: 0 });
    expect(versusScoreString(match)).toBe("0-0");
    expect(match.winner).toBeNull();
  });

  it("increments exactly once per round even if recorded twice", () => {
    const match = createVersusMatch();
    const first = recordRoundWin(match, 1);
    expect(first.ignored).toBe(false);
    expect(match.scores.p1).toBe(1);
    const second = recordRoundWin(match, 1);
    expect(second.ignored).toBe(true);
    expect(match.scores.p1).toBe(1);
    expect(versusScoreString(match)).toBe("1-0");
  });

  it("decides the match at 3 round wins with P1-first score text", () => {
    const match = createVersusMatch();
    recordRoundWin(match, 1);
    nextRound(match);
    recordRoundWin(match, 2);
    nextRound(match);
    recordRoundWin(match, 1);
    nextRound(match);
    const outcome = recordRoundWin(match, 1);
    expect(outcome.matchOver).toBe(true);
    expect(match.winner).toBe(1);
    expect(match.round).toBe(4);
    expect(versusResultText(match)).toBe("P1 WINS 3-1");
    expect(versusResultText(match)).toContain("P1 WINS");
    expect(versusResultText(match)).toContain("3-");
    // No further scoring after the match is decided.
    recordRoundWin(match, 2);
    expect(match.scores).toEqual({ p1: 3, p2: 1 });
    nextRound(match);
    expect(match.round).toBe(4);
  });

  it("P2 match win reads P2 WINS with P1-first score", () => {
    const match = createVersusMatch();
    for (let i = 0; i < 3; i++) {
      recordRoundWin(match, 2);
      nextRound(match);
    }
    expect(versusResultText(match)).toBe("P2 WINS 0-3");
  });

  it("replayRound keeps the round number and reopens scoring", () => {
    const match = createVersusMatch();
    recordRoundWin(match, 1);
    replayRound(match);
    expect(match.round).toBe(1);
    expect(match.roundDecided).toBe(false);
    // Draw replay in main.ts calls replayRound without a prior win; the
    // score from the voided win above is not the draw path — just assert
    // scoring works again after replay.
    const outcome = recordRoundWin(match, 2);
    expect(outcome.ignored).toBe(false);
  });
});

describe("leader", () => {
  it("is whoever is furthest right, ties to P1", () => {
    expect(leaderPlayer(2, 1)).toBe(1);
    expect(leaderPlayer(1, 2)).toBe(2);
    expect(leaderPlayer(0, 0)).toBe(1);
  });
});

describe("bubble-wrap", () => {
  const viewWidth = TUNING.VERSUS_VIEW_WIDTH;

  it("does not wrap at exactly 1.5 screens behind", () => {
    const wrap = bubbleWrapFor(
      { x: 0, y: 0.45 },
      { x: -(TUNING.VERSUS_BUBBLE_WRAP_SCREENS * viewWidth), y: 0.45 },
      viewWidth,
    );
    expect(wrap).toBeNull();
  });

  it("wraps a trailer >1.5 screens behind to within 1 screen of the leader", () => {
    const wrap = bubbleWrapFor({ x: 6.9, y: 0.45 }, { x: -6, y: 0.45 }, viewWidth);
    expect(wrap).not.toBeNull();
    expect(wrap!.player).toBe(2);
    expect(wrap!.leaderPlayer).toBe(1);
    expect(Math.abs(wrap!.leaderX - wrap!.toX)).toBeLessThanOrEqual(viewWidth);
    expect(wrap!.toY).toBeCloseTo(0.45);
  });

  it("wraps P1 when P2 leads by >1.5 screens", () => {
    const wrap = bubbleWrapFor({ x: -7, y: 1 }, { x: 6, y: 2 }, viewWidth);
    expect(wrap!.player).toBe(1);
    expect(Math.abs(wrap!.leaderX - wrap!.toX)).toBeLessThanOrEqual(viewWidth);
  });

  it("applyBubbleWrap teleports, zeroes velocity, starts the splat pop, keeps burst/respawn", () => {
    const body = createBodyState();
    body.x = -6;
    body.vx = 8;
    body.vy = -3;
    body.burstTimer = 0.7;
    body.respawnX = -6;
    const wrap = bubbleWrapFor({ x: 6.9, y: 0.45 }, { x: -6, y: 0.45 }, viewWidth)!;
    applyBubbleWrap(body, wrap);
    expect(body.x).toBeCloseTo(wrap.toX);
    expect(body.vx).toBe(0);
    expect(body.vy).toBe(0);
    expect(body.splatTimer).toBeGreaterThan(0);
    expect(body.burstTimer).toBeCloseTo(0.7);
    expect(body.respawnX).toBe(-6);
  });

  it("recordBubbleWrap counts and remembers the last wrap", () => {
    const match = createVersusMatch();
    const wrap = bubbleWrapFor({ x: 6.9, y: 0.45 }, { x: -6, y: 0.45 }, viewWidth)!;
    recordBubbleWrap(match, wrap);
    expect(match.bubbleWrapCount).toBe(1);
    expect(match.lastBubbleWrap).toEqual(wrap);
    expect(match.events.at(-1)).toEqual(wrap);
  });
});

describe("shared stars", () => {
  it("syncVersusStars unions collection and counters both ways", () => {
    const w1 = createWorldState();
    const w2 = createWorldState();
    const first = w1.stars[0];
    const second = w2.stars[1];
    first.collected = true;
    second.collected = true;
    syncVersusStars(w1, w2);
    expect(w2.stars[0].collected).toBe(true);
    expect(w1.stars[1].collected).toBe(true);
    expect(w1.counters.starPickups).toBe(2);
    expect(w2.counters.starPickups).toBe(2);
  });

  it("attributed counts follow recordStar per body while world counters stay union", () => {
    const w1 = createWorldState();
    const w2 = createWorldState();
    const match = createVersusMatch();
    w1.stars[0].collected = true;
    w2.stars[1].collected = true;
    recordStar(match, 1, w1.stars[0].id);
    recordStar(match, 2, w2.stars[1].id);
    syncVersusStars(w1, w2);
    expect(w1.counters.starPickups).toBe(2);
    expect(w2.counters.starPickups).toBe(2);
    expect(attributedStarCount(match, 1, w1.counters.starPickups, true)).toBe(1);
    expect(attributedStarCount(match, 2, w2.counters.starPickups, true)).toBe(1);
  });

  it("a P2-only stepped pickup attributes to P2 only after syncVersusStars", () => {
    const w1 = createWorldState();
    const w2 = createWorldState();
    const body1 = createBodyState();
    const body2 = createBodyState();
    const match = createVersusMatch();
    body2.x = 4;
    body2.y = TUNING.BODY_HALF_H;
    const events = stepWorld(w2, body2, idleInput, DT);
    expect(events.filter((event) => event.type === "star")).toEqual([
      expect.objectContaining({ type: "star", starId: "r1-star-ground", stars: 1 }),
    ]);
    recordStar(match, 2, "r1-star-ground", 4, 1);
    syncVersusStars(w1, w2);
    expect(w1.stars.find((star) => star.id === "r1-star-ground")?.collected).toBe(true);
    expect(w2.stars.find((star) => star.id === "r1-star-ground")?.collected).toBe(true);
    expect(w1.counters.starPickups).toBe(1);
    expect(w2.counters.starPickups).toBe(1);
    expect(attributedStarCount(match, 1, w1.counters.starPickups, true)).toBe(0);
    expect(attributedStarCount(match, 2, w2.counters.starPickups, true)).toBe(1);
  });

  it("attributedStarCount falls back to the world counter outside versus", () => {
    const match = createVersusMatch();
    recordStar(match, 1, "s1");
    expect(attributedStarCount(match, 1, 2, false)).toBe(2);
    expect(attributedStarCount(match, 2, 0, false)).toBe(0);
  });

  it("recordStar counts once per star id per player", () => {
    const match = createVersusMatch();
    expect(recordStar(match, 1, "s1", 0, 1)).toBe(true);
    expect(recordStar(match, 1, "s1", 0, 1)).toBe(false);
    expect(recordStar(match, 2, "s1", 0, 1)).toBe(true);
    expect(match.stars).toEqual({ p1: 1, p2: 1 });
  });

  it("nextRound re-arms star ids so the same star bursts again next round", () => {
    const match = createVersusMatch();
    expect(recordStar(match, 1, "r1-star-ground", 0, 1)).toBe(true);
    expect(recordStar(match, 1, "r1-star-ground", 0, 1)).toBe(false);
    recordRoundWin(match, 1);
    nextRound(match);
    // Twin worlds re-arm their stars on round reset, so collecting the
    // same star in round 2 must grant the burst again (#15 repair).
    expect(recordStar(match, 1, "r1-star-ground", 0, 1)).toBe(true);
    expect(recordStar(match, 2, "r1-star-ground", 0, 1)).toBe(true);
  });

  it("replayRound re-arms star ids after a draw", () => {
    const match = createVersusMatch();
    expect(recordStar(match, 2, "s1", 0, 1)).toBe(true);
    replayRound(match);
    expect(recordStar(match, 2, "s1", 0, 1)).toBe(true);
    expect(match.collectedStarIds).toEqual({ p1: [], p2: ["s1"] });
  });
});

describe("twin-world crumbles (#62)", () => {
  it("P2-only stand makes the crumble fall for both worlds", () => {
    const w1 = createWorldState();
    const w2 = createWorldState();
    const body1 = createBodyState();
    const body2 = createBodyState();
    placeOnCrumble(body2);

    let fell = false;
    for (let i = 0; i < 120 && !fell; i++) {
      stepVersusTwin(w1, body1, idleInput, w2, body2, idleInput);
      const state2 = crumbleOf(w2).crumbleState;
      fell = state2 === "falling" || state2 === "fallen";
    }
    expect(fell).toBe(true);

    const crumble1 = crumbleOf(w1);
    const crumble2 = crumbleOf(w2);
    expect(crumble1.crumbleState).toBe(crumble2.crumbleState);
    expect(crumble1.crumbleTimer).toBeCloseTo(crumble2.crumbleTimer, 5);
    expect(crumble1.rect).toEqual(crumble2.rect);
    expect(
      currentSolids(w1).some((solid) => solid.id === "crumble-bridge"),
    ).toBe(false);
    expect(
      currentSolids(w2).some((solid) => solid.id === "crumble-bridge"),
    ).toBe(false);
    expect(w1.counters.crumbleFalls).toBe(w2.counters.crumbleFalls);
    expect(w1.counters.crumbleFalls).toBeGreaterThanOrEqual(1);
  });

  it("both bodies standing does not double the crumble timer", () => {
    const w1 = createWorldState();
    const w2 = createWorldState();
    const body1 = createBodyState();
    const body2 = createBodyState();
    placeOnCrumble(body1);
    placeOnCrumble(body2);

    for (let i = 0; i < 18; i++) {
      stepVersusTwin(w1, body1, idleInput, w2, body2, idleInput);
    }
    expect(crumbleOf(w1).crumbleTimer).toBeCloseTo(18 * DT, 5);
    expect(crumbleOf(w2).crumbleTimer).toBeCloseTo(18 * DT, 5);
    expect(crumbleOf(w1).crumbleState).toBe("crumbling");
    expect(
      currentSolids(w1).some((solid) => solid.id === "crumble-bridge"),
    ).toBe(true);
    expect(
      currentSolids(w2).some((solid) => solid.id === "crumble-bridge"),
    ).toBe(true);
  });

  it("a death by either body restores crumbles in both worlds", () => {
    const w1 = createWorldState();
    const w2 = createWorldState();
    const body1 = createBodyState();
    const body2 = createBodyState();
    placeOnCrumble(body2);

    // Run P2's crumble all the way to `fallen` in both worlds. Once it
    // starts falling, park P2 back at spawn each tick so its own fall
    // into the gap cannot die and broadcast a reset prematurely.
    let fallen = false;
    for (let i = 0; i < 300 && !fallen; i++) {
      stepVersusTwin(w1, body1, idleInput, w2, body2, idleInput);
      const state2 = crumbleOf(w2).crumbleState;
      if (state2 === "falling" || state2 === "fallen") {
        body2.x = -6;
        body2.y = TUNING.BODY_HALF_H;
        body2.vx = 0;
        body2.vy = 0;
        body2.grounded = false;
        body2.groundPlatformId = null;
      }
      fallen =
        crumbleOf(w1).crumbleState === "fallen" &&
        crumbleOf(w2).crumbleState === "fallen";
    }
    expect(fallen).toBe(true);

    // No death in the list: no reset, nothing changes.
    const fallenRect1 = { ...crumbleOf(w1).rect };
    expect(resetVersusCrumblesOnDeath(w1, w2, [])).toBe(false);
    expect(crumbleOf(w1).crumbleState).toBe("fallen");
    expect(crumbleOf(w1).rect).toEqual(fallenRect1);

    // P2 dies on the spikes: w2 self-resets inside stepWorld, and the
    // broadcast must restore w1's copy too instead of re-imposing
    // `fallen` on the respawned player at the next sync.
    body2.x = -7.3;
    body2.y = TUNING.BODY_HALF_H;
    body2.vx = 0;
    body2.vy = 0;
    const { events, reset } = stepVersusTwin(
      w1,
      body1,
      idleInput,
      w2,
      body2,
      idleInput,
    );
    expect(events).toContainEqual(
      expect.objectContaining({ type: "death", cause: "spikes" }),
    );
    expect(reset).toBe(true);
    for (const world of [w1, w2]) {
      const crumble = crumbleOf(world);
      expect(crumble.crumbleState).toBe("idle");
      expect(crumble.rect).toEqual(crumble.baseRect);
      expect(
        currentSolids(world).some((solid) => solid.id === "crumble-bridge"),
      ).toBe(true);
    }
  });

  it("movers stay in lockstep under divergent inputs", () => {
    const w1 = createWorldState();
    const w2 = createWorldState();
    const body1 = createBodyState();
    const body2 = createBodyState();
    const right: RoleInput = { axis: 1, jumpHeld: false, jumpPressed: false };

    for (let i = 0; i < 120; i++) {
      stepVersusTwin(w1, body1, idleInput, w2, body2, right);
    }
    expect(w1.time).toBeCloseTo(w2.time, 10);
    const mover1 = w1.platforms.find((platform) => platform.id === "mover-elevated");
    const mover2 = w2.platforms.find((platform) => platform.id === "mover-elevated");
    if (!mover1 || !mover2) throw new Error("mover missing");
    expect(mover1.rect.minX).toBeCloseTo(mover2.rect.minX, 10);
    expect(mover1.rect.maxX).toBeCloseTo(mover2.rect.maxX, 10);
    expect(mover1.rect.minY).toBeCloseTo(mover2.rect.minY, 10);
    expect(mover1.rect.maxY).toBeCloseTo(mover2.rect.maxY, 10);
  });
});

describe("versus campaign head start (#101)", () => {
  const spawn = { x: -6, y: 0.45 };
  const seeded = [3, 3, 0, 0, 0, 0, 0, 0, 0, 0];

  it("P1 (campaign holder) starts 1 tile ahead when stars are saved; P2 does not", () => {
    expect(versusHeadStartSpawn(spawn, 1, seeded)).toEqual({ x: -5, y: 0.45 });
    expect(versusHeadStartSpawn(spawn, 2, seeded)).toEqual({ x: -6, y: 0.45 });
  });

  it("offset is exactly 1 tile regardless of star total, and zero stars is a tie", () => {
    expect(versusHeadStartSpawn(spawn, 1, [1])).toEqual({ x: -5, y: 0.45 });
    expect(versusHeadStartSpawn(spawn, 1, [3, 3, 3, 3])).toEqual({ x: -5, y: 0.45 });
    const zeros = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
    expect(versusHeadStartSpawn(spawn, 1, zeros)).toEqual(spawn);
    expect(versusHeadStartSpawn(spawn, 2, zeros)).toEqual(spawn);
    expect(versusHeadStartSpawn(spawn, 1, [])).toEqual(spawn);
  });

  it("returns a fresh object and never mutates the input spawn", () => {
    const input = { x: -6, y: 0.45 };
    const result = versusHeadStartSpawn(input, 1, seeded);
    expect(result).not.toBe(input);
    expect(input).toEqual({ x: -6, y: 0.45 });
  });

  it("clamps x into the body band instead of leaving the world", () => {
    const edge = { x: 7.55, y: 0.45 };
    expect(versusHeadStartSpawn(edge, 1, seeded).x).toBe(8 - TUNING.BODY_HALF_W);
  });

  it("head start becomes the pre-checkpoint respawn point via resetBodyForRestart", () => {
    const p1 = createBodyState();
    resetBodyForRestart(p1, versusHeadStartSpawn(spawn, 1, seeded));
    expect(p1.x).toBe(-5);
    expect(p1.respawnX).toBe(-5);

    const p2 = createBodyState();
    resetBodyForRestart(p2, versusHeadStartSpawn(spawn, 2, seeded));
    expect(p2.x).toBe(-6);
    expect(p2.respawnX).toBe(-6);
  });
});

describe("wide-room bounds (#120)", () => {
  const longBounds = { minX: -8, maxX: 100 };

  it("bubble wrap lands inside custom bounds, not the legacy band", () => {
    const wrap = bubbleWrapFor({ x: 95, y: 1 }, { x: 0, y: 1 }, 8, longBounds)!;
    expect(wrap).not.toBeNull();
    expect(wrap.toX).toBeCloseTo(92);
    const legacy = bubbleWrapFor({ x: 95, y: 1 }, { x: 0, y: 1 }, 8)!;
    expect(legacy!.toX).toBeCloseTo(8 - TUNING.BODY_HALF_W);
  });

  it("head-start spawn clamps to custom bounds", () => {
    expect(
      versusHeadStartSpawn({ x: 99.9, y: 0.45 }, 1, [1], longBounds).x,
    ).toBeCloseTo(100 - TUNING.BODY_HALF_W);
    expect(
      versusHeadStartSpawn({ x: -6, y: 0.45 }, 1, [1], longBounds),
    ).toEqual({ x: -5, y: 0.45 });
  });
});
