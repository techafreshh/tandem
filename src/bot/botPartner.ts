import { TUNING, type Rect } from "../config/tuning";
import type { RoleId } from "../input/roles";
import type { BodyState, RoleInput } from "../physics/body";
import {
  currentSolids,
  type WorldEvent,
  type WorldState,
} from "../physics/world";

/**
 * Bot partner heuristic driver (issue #12): one stateful instance drives
 * exactly one role through the same `RoleInput` seam humans use, so a
 * STEER partner never emits jump fields and a HOP partner never emits an
 * axis ("never both"). `main.ts` owns a long-lived instance per role and
 * samples it once per fixed sim step with a fresh observation.
 */

export interface BotPlatformSnapshot {
  id: string;
  kind: string;
  rect: Rect;
}

export interface BotObservation {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  clear: boolean;
  dt: number;
  platforms: BotPlatformSnapshot[];
  spikes: { id: string; rect: Rect }[];
  door: Rect;
  waypoints: { x: number; y: number }[];
}

/** Observation snapshot for one sim step, built from live world solids. */
export function createBotObservation(
  world: WorldState,
  body: BodyState,
  waypoints: readonly { x: number; y: number }[],
  dt: number,
): BotObservation {
  return {
    x: body.x,
    y: body.y,
    vx: body.vx,
    vy: body.vy,
    grounded: body.grounded,
    clear: body.clear,
    dt,
    // currentSolids already excludes fallen crumbles and carries live
    // mover rects, so the bot reasons about the world as it is now.
    platforms: currentSolids(world).map((solid) => ({
      id: solid.id ?? "",
      kind: solid.kind ?? "static",
      rect: {
        minX: solid.minX,
        maxX: solid.maxX,
        minY: solid.minY,
        maxY: solid.maxY,
      },
    })),
    spikes: world.def.spikes.map((spike) => ({
      id: spike.id,
      rect: { ...spike.rect },
    })),
    door: { ...world.def.door },
    waypoints: waypoints.map((point) => ({ ...point })),
  };
}

/** Seeded PRNG (mulberry32): every bot run is deterministic and testable. */
export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface BotPartner {
  role: RoleId;
  readonly waypointIndex: number;
  readonly clock: number;
  sample: (observation: BotObservation) => RoleInput;
  handleWorldEvent: (event: WorldEvent) => void;
  /**
   * Clears pending/hold jump timers (and rearms the sensor) without
   * barking: `main.ts` calls this on the second active bot partner for
   * a death another partner already barked at, so both partners drop
   * their timers on respawn but only one bark is queued.
   */
  clearJumpTimers: () => void;
  reset: () => void;
}

export interface BotPartnerOptions {
  seed?: number;
  onBark?: (text: string) => void;
}

const IDLE: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };

/** Deliberately distinct from the audio system's own death barks. */
const DEATH_BARKS: readonly string[] = ["OUCH!", "SPLAT!", "MY BAD!"];

function sign(value: number): -1 | 0 | 1 {
  return value > 0 ? 1 : value < 0 ? -1 : 0;
}

export function createBotPartner(
  role: RoleId,
  options: BotPartnerOptions = {},
): BotPartner {
  const seed = options.seed ?? 1337;
  const onBark = options.onBark;
  let rng = mulberry32(seed);
  // Wobble phase drawn from the seeded stream so runs are repeatable.
  let wobblePhase = rng() * Math.PI * 2;
  let clock = 0;
  let waypointIndex = 0;
  let pendingJumpAt: number | null = null;
  let holdUntil: number | null = null;
  // STEER spring-rise latch: set on a spring launch, cleared on
  // grounding or when the rise ends (see sampleSteer).
  let springRising = false;
  // The HOP sensor rearms after a grounded sample with a clear sensor,
  // or after a fired/scheduled jump has fully landed grounded past
  // BOT_REARM_COOLDOWN_SECONDS — otherwise a short jump landing back
  // before the same gap (sensor still triggered) would never retry.
  let armed = true;
  // Clock time the sensor was last disarmed (jump scheduled/fired);
  // null while armed.
  let disarmedAt: number | null = null;

  function clearJumpTimers(): void {
    pendingJumpAt = null;
    holdUntil = null;
    armed = true;
    disarmedAt = null;
  }

  function reset(): void {
    rng = mulberry32(seed);
    wobblePhase = rng() * Math.PI * 2;
    clock = 0;
    waypointIndex = 0;
    pendingJumpAt = null;
    holdUntil = null;
    springRising = false;
    armed = true;
    disarmedAt = null;
  }

  /**
   * Realigns the target waypoint from the body x every sample, walking
   * the index up or down so teleports, respawns, and checkpoints
   * self-correct. A waypoint counts as reached once the body is within
   * BOT_WAYPOINT_REACH_TILES of it (the spawn waypoint is already
   * reached at spawn, so the bot heads for the next point east).
   */
  function realign(observation: BotObservation): { x: number; y: number } {
    const waypoints = observation.waypoints;
    if (waypoints.length === 0) {
      return { x: observation.x, y: observation.y };
    }
    waypointIndex = Math.min(Math.max(waypointIndex, 0), waypoints.length - 1);
    while (
      waypointIndex < waypoints.length - 1 &&
      observation.x >= waypoints[waypointIndex].x - TUNING.BOT_WAYPOINT_REACH_TILES
    ) {
      waypointIndex++;
    }
    while (
      waypointIndex > 0 &&
      observation.x < waypoints[waypointIndex - 1].x - TUNING.BOT_WAYPOINT_REACH_TILES
    ) {
      waypointIndex--;
    }
    return waypoints[waypointIndex];
  }

  function facingDirection(
    observation: BotObservation,
    target: { x: number; y: number },
  ): -1 | 1 {
    if (observation.vx > 0.1) return 1;
    if (observation.vx < -0.1) return -1;
    return target.x >= observation.x ? 1 : -1;
  }

  function feetY(observation: BotObservation): number {
    return observation.y - TUNING.BODY_HALF_H;
  }

  function isSupportAtFeet(
    platform: BotPlatformSnapshot,
    feet: number,
  ): boolean {
    // Crumbling platforms are not support: they count as gaps, so a
    // crumble bridge triggers at its near edge rather than stranding
    // the bot standing on a platform that is about to fall.
    return (
      platform.kind !== "crumbling" &&
      Math.abs(platform.rect.maxY - feet) <= TUNING.BOT_FOOT_SUPPORT_TOLERANCE_TILES
    );
  }

  /**
   * Distance from the leading edge to where feet-level support ends in
   * the facing direction, or null when no feet-level support overlaps
   * the body at all (e.g. standing on a crumble).
   */
  function supportEndDistance(
    observation: BotObservation,
    dir: -1 | 1,
  ): number | null {
    const feet = feetY(observation);
    const leading = observation.x + dir * TUNING.BODY_HALF_W;
    let end: number | null = null;
    for (const platform of observation.platforms) {
      if (!isSupportAtFeet(platform, feet)) continue;
      const overlapsBody =
        platform.rect.minX <= observation.x + TUNING.BODY_HALF_W &&
        platform.rect.maxX >= observation.x - TUNING.BODY_HALF_W;
      if (!overlapsBody) continue;
      const extent = dir > 0 ? platform.rect.maxX : platform.rect.minX;
      end =
        end === null
          ? extent
          : dir > 0
            ? Math.max(end, extent)
            : Math.min(end, extent);
    }
    if (end === null) return null;
    return dir > 0 ? end - leading : leading - end;
  }

  function supportAtPoint(
    observation: BotObservation,
    pointX: number,
  ): boolean {
    const feet = feetY(observation);
    return observation.platforms.some(
      (platform) =>
        isSupportAtFeet(platform, feet) &&
        pointX >= platform.rect.minX - 1e-9 &&
        pointX <= platform.rect.maxX + 1e-9,
    );
  }

  /**
   * An overhead platform still above the feet whose x-span overlaps
   * the body span expanded by the blocked-step margin — the ledge a
   * spring rise is aiming for.
   */
  function hasOverheadPlatform(observation: BotObservation): boolean {
    const feet = feetY(observation);
    const margin = TUNING.BOT_BLOCKED_STEP_TILES;
    const minX = observation.x - TUNING.BODY_HALF_W - margin;
    const maxX = observation.x + TUNING.BODY_HALF_W + margin;
    return observation.platforms.some(
      (platform) =>
        platform.rect.minY > feet &&
        platform.rect.maxY > feet &&
        platform.rect.maxX > minX &&
        platform.rect.minX < maxX,
    );
  }

  /** HOP sensor: gap / spike / blocked step-up / waypoint backstop. */
  function sensorTriggered(
    observation: BotObservation,
    target: { x: number; y: number },
  ): boolean {
    const dir = facingDirection(observation, target);
    const feet = feetY(observation);
    const leading = observation.x + dir * TUNING.BODY_HALF_W;
    const farX = leading + dir * TUNING.BOT_LOOKAHEAD_TILES;

    const endDistance = supportEndDistance(observation, dir);
    const gap =
      (endDistance === null || endDistance <= TUNING.BOT_LOOKAHEAD_TILES) &&
      !supportAtPoint(observation, farX);

    const windowMin = Math.min(leading, farX);
    const windowMax = Math.max(leading, farX);
    const bodyTop = feet + TUNING.BODY_HALF_H * 2;
    const spikeAhead = observation.spikes.some(
      (spike) =>
        spike.rect.maxX > windowMin &&
        spike.rect.minX < windowMax &&
        spike.rect.maxY > feet &&
        spike.rect.minY < bodyTop,
    );

    const blockedStep = observation.platforms.some((platform) => {
      const nearDistance =
        dir > 0
          ? platform.rect.minX - leading
          : leading - platform.rect.maxX;
      if (
        nearDistance < -0.05 ||
        nearDistance > TUNING.BOT_BLOCKED_STEP_TILES
      ) {
        return false;
      }
      const risesAboveFeet =
        platform.rect.maxY > feet + TUNING.BOT_BLOCKED_HEIGHT_TILES;
      const overlapsBodyBand =
        platform.rect.maxY > feet && platform.rect.minY < bodyTop;
      const targetHigher =
        target.y >= observation.y + TUNING.BOT_WAYPOINT_JUMP_HEIGHT_TILES;
      return risesAboveFeet && overlapsBodyBand && targetHigher;
    });

    const horizontalToTarget = (target.x - observation.x) * dir;
    const waypointBackstop =
      target.y >= observation.y + TUNING.BOT_WAYPOINT_JUMP_HEIGHT_TILES &&
      horizontalToTarget >= TUNING.BOT_WAYPOINT_JUMP_MIN_TILES &&
      horizontalToTarget <= TUNING.BOT_WAYPOINT_JUMP_MAX_TILES;

    return gap || spikeAhead || blockedStep || waypointBackstop;
  }

  function sampleSteer(observation: BotObservation): RoleInput {
    if (observation.clear) return { ...IDLE };
    const target = realign(observation);

    // A spring launches at SPRING_VELOCITY (17), above JUMP_VELOCITY
    // (14.3), while a sampled post-jump velocity is at most ~13.8 —
    // so vy above JUMP_VELOCITY identifies a spring rise. Steering
    // east during that rise bonks the underside of the overhead ledge
    // the spring is aiming for and drops the body beneath it, so hold
    // axis 0 until the feet pass that platform's underside. Early
    // return is safe: steer sampling consumes no RNG.
    if (observation.vy > TUNING.JUMP_VELOCITY) springRising = true;
    if (observation.grounded || observation.vy <= 0) springRising = false;
    if (
      springRising &&
      !observation.grounded &&
      observation.vy > 0 &&
      hasOverheadPlatform(observation)
    ) {
      return { axis: 0, jumpHeld: false, jumpPressed: false };
    }

    // Sinusoidal wobble around the waypoint: as the body chases the
    // wobbled point and overshoots it, the axis sign flips naturally.
    const wobbledX =
      target.x +
      TUNING.BOT_WOBBLE_AMPLITUDE_TILES *
        Math.sin(
          (2 * Math.PI * clock) / TUNING.BOT_WOBBLE_PERIOD_SECONDS +
            wobblePhase,
        );
    const diff = wobbledX - observation.x;
    let axis: -1 | 0 | 1 =
      Math.abs(diff) <= TUNING.BOT_WOBBLE_DEADZONE_TILES ? 0 : sign(diff);

    // Periodic hesitation, phase-offset by half a period so it does not
    // fire at clock 0: forces axis 0 even while the base axis is
    // constant, which is the visible human-like wobble in magnitude.
    const hesitationCycle =
      (clock + TUNING.BOT_HESITATION_PERIOD_SECONDS / 2) %
      TUNING.BOT_HESITATION_PERIOD_SECONDS;
    if (hesitationCycle < TUNING.BOT_HESITATION_SECONDS) {
      axis = 0;
    }

    // Near a ledge while grounded, run on a duty cycle so a human HOP
    // partner gets a readable window to jump; it never stalls forever.
    if (axis !== 0 && observation.grounded) {
      const endDistance = supportEndDistance(observation, axis);
      if (endDistance !== null && endDistance <= TUNING.BOT_LEDGE_SLOW_TILES) {
        const cycleLength =
          TUNING.BOT_LEDGE_WALK_SECONDS + TUNING.BOT_LEDGE_PAUSE_SECONDS;
        if (clock % cycleLength >= TUNING.BOT_LEDGE_WALK_SECONDS) {
          axis = 0;
        }
      }
    }

    return { axis, jumpHeld: false, jumpPressed: false };
  }

  function sampleHop(observation: BotObservation): RoleInput {
    const target = realign(observation);

    if (observation.clear) {
      clearJumpTimers();
      return { ...IDLE };
    }

    // A spring launch while a jump is still pending cancels that jump;
    // an active hold is untouched (our own jump also reads vy > 1.2).
    if (
      observation.vy > TUNING.BOT_SPRING_CANCEL_VY &&
      pendingJumpAt !== null &&
      holdUntil === null
    ) {
      pendingJumpAt = null;
    }

    let jumpPressed = false;
    if (pendingJumpAt !== null && clock >= pendingJumpAt) {
      pendingJumpAt = null;
      const span =
        TUNING.BOT_JUMP_HOLD_MAX_SECONDS - TUNING.BOT_JUMP_HOLD_MIN_SECONDS;
      let hold = TUNING.BOT_JUMP_HOLD_MIN_SECONDS + rng() * span;
      // Aim higher holds at waypoints well above the body.
      if (target.y - observation.y >= TUNING.BOT_HIGH_TARGET_TILES) {
        hold = Math.max(
          hold,
          (TUNING.BOT_JUMP_HOLD_MIN_SECONDS +
            TUNING.BOT_JUMP_HOLD_MAX_SECONDS) /
            2,
        );
      }
      holdUntil = clock + hold;
      jumpPressed = true;
      armed = false;
      disarmedAt = clock;
    }

    const jumpHeld = holdUntil !== null && clock < holdUntil;
    if (holdUntil !== null && clock >= holdUntil) {
      holdUntil = null;
    }

    // Rearm after a fired/scheduled jump has fully landed grounded
    // (pending/hold guards keep this from firing mid-jump): a short
    // jump that lands before the same obstacle leaves the sensor
    // triggered, so waiting for a clear sensor would latch forever.
    // The cooldown is counted from schedule/fire time, so the jump's
    // airtime normally elapses it before landing and the retry below
    // is scheduled on the landing sample itself, keeping its delay
    // inside the reaction band.
    if (
      !armed &&
      observation.grounded &&
      pendingJumpAt === null &&
      holdUntil === null &&
      disarmedAt !== null &&
      clock - disarmedAt >= TUNING.BOT_REARM_COOLDOWN_SECONDS
    ) {
      armed = true;
      disarmedAt = null;
    }

    if (observation.grounded && pendingJumpAt === null && holdUntil === null) {
      if (sensorTriggered(observation, target)) {
        if (armed) {
          const span =
            TUNING.BOT_REACTION_MAX_SECONDS - TUNING.BOT_REACTION_MIN_SECONDS;
          pendingJumpAt =
            clock + TUNING.BOT_REACTION_MIN_SECONDS + rng() * span;
          armed = false;
          disarmedAt = clock;
        }
      } else {
        armed = true;
        disarmedAt = null;
      }
    }

    return { axis: 0, jumpHeld, jumpPressed };
  }

  return {
    role,
    get waypointIndex() {
      return waypointIndex;
    },
    get clock() {
      return clock;
    },
    sample(observation: BotObservation) {
      const dt =
        observation && Number.isFinite(observation.dt) && observation.dt > 0
          ? observation.dt
          : TUNING.SIM_DT;
      clock += dt;
      return role === "steer"
        ? sampleSteer(observation)
        : sampleHop(observation);
    },
    handleWorldEvent(event: WorldEvent) {
      if (event.type !== "death") return;
      // Rearm on death too: a respawn near an obstacle must not inherit
      // a disarmed sensor from the jump that preceded the fall.
      clearJumpTimers();
      onBark?.(DEATH_BARKS[Math.floor(rng() * DEATH_BARKS.length)]);
    },
    clearJumpTimers,
    reset,
  };
}
