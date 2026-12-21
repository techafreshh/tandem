import {
  DOOR_RECT,
  PLATFORMS,
  SPAWN,
  resolveWorldBounds,
  TUNING,
  type Rect,
  type SolidRect,
  type WorldBounds,
} from "../config/tuning";

/** Per-step input consumed by the body (PRD §10): steering + jump edges/level. */
export interface RoleInput {
  axis: -1 | 0 | 1;
  jumpHeld: boolean;
  jumpPressed: boolean;
}

export interface BodyState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  coyote: number;
  jumpBuffer: number;
  canCutJump: boolean;
  clear: boolean;
  /** jumpHeld as of the previous executed step; drives the release cut. */
  prevJumpHeld: boolean;
  /** Total sim steps executed this session; monotonic, never reset. */
  stepCount: number;
  /** Kill-Y respawns this run; incremented exactly once per fall. */
  deaths: number;
  /** Current respawn point (room start until a checkpoint is crossed). */
  respawnX: number;
  respawnY: number;
  /** Seconds of splat scale-pop remaining after a death; 0 when alive. */
  splatTimer: number;
  /** Seconds of gentle rise gravity left after a spring launch. */
  boostTimer: number;
  /** Seconds of versus star speed-burst remaining; 0 outside versus. */
  burstTimer: number;
  /** Id of the solid landed on last step, so movers can carry the body. */
  groundPlatformId: string | null;
}

/** Optional world overrides for one body step (defaults: legacy Room 1). */
export interface StepBodyOptions {
  solids?: readonly SolidRect[];
  doorRect?: Rect;
  /** Party mutator (#16): scales both gravities for this step; 1 = off. */
  gravityMultiplier?: number;
  /** Party mutator (#16): grounded vx eases toward its target (floor only). */
  slipperyFloor?: boolean;
  /** Room horizontal extents for the body clamp; defaults to [-8, 8]. */
  worldBounds?: WorldBounds;
}

export function createBodyState(): BodyState {
  return {
    x: SPAWN.x,
    y: SPAWN.y,
    vx: 0,
    vy: 0,
    grounded: false,
    coyote: 0,
    jumpBuffer: 0,
    canCutJump: false,
    clear: false,
    prevJumpHeld: false,
    stepCount: 0,
    deaths: 0,
    respawnX: SPAWN.x,
    respawnY: SPAWN.y,
    splatTimer: 0,
    boostTimer: 0,
    burstTimer: 0,
    groundPlatformId: null,
  };
}

function overlaps(state: BodyState, rect: Rect, eps: number): boolean {
  return (
    state.x - TUNING.BODY_HALF_W + eps < rect.maxX &&
    state.x + TUNING.BODY_HALF_W - eps > rect.minX &&
    state.y - TUNING.BODY_HALF_H + eps < rect.maxY &&
    state.y + TUNING.BODY_HALF_H - eps > rect.minY
  );
}

function tickTimer(value: number, dt: number): number {
  const next = value - dt;
  return next <= 1e-9 ? 0 : next;
}

function resetToSpawn(state: BodyState): void {
  state.x = state.respawnX;
  state.y = state.respawnY;
  state.vx = 0;
  state.vy = 0;
  state.grounded = false;
  state.coyote = 0;
  state.jumpBuffer = 0;
  state.canCutJump = false;
  state.prevJumpHeld = false;
  state.boostTimer = 0;
  state.burstTimer = 0;
  state.groundPlatformId = null;
  // stepCount intentionally untouched: it counts every executed step.
}

/**
 * One death: counter ++, instant respawn at the active respawn point, and a
 * fresh splat window so the scale-pop plays at the new spot (≤ 0.5 s).
 */
export function killBody(state: BodyState): void {
  state.deaths++;
  resetToSpawn(state);
  state.splatTimer = TUNING.SPLAT_TIME;
}

/** Restart a run: back at spawn with deaths/clear reset; stepCount untouched. */
export function resetBodyForRestart(
  state: BodyState,
  spawn: { x: number; y: number } = SPAWN,
): void {
  state.respawnX = spawn.x;
  state.respawnY = spawn.y;
  resetToSpawn(state);
  state.deaths = 0;
  state.clear = false;
  state.splatTimer = 0;
}

/** Current horizontal speed multiplier (versus star burst, else 1). */
export function speedMultiplier(state: BodyState): number {
  return state.burstTimer > 0 ? TUNING.VERSUS_SPEED_MULTIPLIER : 1;
}

/**
 * Advances the body one fixed step.
 *
 * Timer order matters at the acceptance boundaries: coyote/buffer are
 * refreshed and checked BEFORE they tick, and tick at the END of the step.
 * That gives a press consumed exactly 0.10 s (6 steps) after leaving a
 * ledge a full step of margin instead of relying on float dust, and a
 * press 0.10 s before touchdown a buffered jump 1 step after landing.
 */
const LEGACY_SOLIDS: SolidRect[] = PLATFORMS.map((rect, index) => ({
  ...rect,
  id: `ground-${index}`,
  kind: "static",
}));

export function stepBody(
  state: BodyState,
  input: RoleInput,
  dt: number,
  options: StepBodyOptions = {},
): void {
  const solids = options.solids ?? LEGACY_SOLIDS;
  const doorRect = options.doorRect ?? DOOR_RECT;
  state.stepCount++;

  if (state.clear) {
    state.vx = 0;
    return;
  }

  const groundedAtStart = state.grounded;

  const targetVx = input.axis * TUNING.RUN_SPEED * speedMultiplier(state);
  if (options.slipperyFloor === true && groundedAtStart) {
    // Slippery floor (#16): grounded speed approaches the target at a
    // capped rate, so starts, stops, and reversals all slide. Air
    // control below stays an instant snap, exactly as at baseline.
    const maxDelta = TUNING.MUTATOR_SLIPPERY_ACCELERATION * dt;
    const delta = targetVx - state.vx;
    state.vx =
      Math.abs(delta) <= maxDelta
        ? targetVx
        : state.vx + Math.sign(delta) * maxDelta;
  } else {
    state.vx = targetVx;
  }

  if (groundedAtStart) {
    state.coyote = TUNING.COYOTE_TIME;
  }
  if (input.jumpPressed) {
    state.jumpBuffer = TUNING.JUMP_BUFFER_TIME;
  }

  if (state.jumpBuffer > 0 && (groundedAtStart || state.coyote > 0)) {
    state.vy = TUNING.JUMP_VELOCITY;
    state.grounded = false;
    state.coyote = 0;
    state.jumpBuffer = 0;
    state.canCutJump = true;
  }

  // Release-edge cut: a held jump released while still rising loses speed.
  if (state.canCutJump && state.prevJumpHeld && !input.jumpHeld && state.vy > 0) {
    state.vy *= TUNING.JUMP_CUT_MULTIPLIER;
    state.canCutJump = false;
  }

  // Asymmetric gravity. While rising without holding, gravity is heavier so
  // even a collapsed tap (press+release inside one step, no release edge
  // sampled) jumps noticeably lower than a held jump.
  let gravity: number;
  if (state.vy > 0) {
    // A spring boost rises gently regardless of the HOP hold: a launch is
    // not a jump, so the release-cut gravity must not eat it.
    gravity =
      state.boostTimer > 0 || input.jumpHeld
        ? TUNING.GRAVITY_RISE
        : TUNING.GRAVITY_RISE * TUNING.JUMP_RELEASE_GRAVITY_MULTIPLIER;
  } else {
    gravity = TUNING.GRAVITY_FALL;
  }
  state.vy -= gravity * (options.gravityMultiplier ?? 1) * dt;
  state.vy = Math.max(state.vy, -TUNING.MAX_FALL_SPEED);

  // X axis: integrate, then push out of platforms horizontally.
  state.x += state.vx * dt;
  for (const rect of solids) {
    if (!overlaps(state, rect, 0.001)) continue;
    if (state.vx > 0) {
      state.x = rect.minX - TUNING.BODY_HALF_W;
    } else if (state.vx < 0) {
      state.x = rect.maxX + TUNING.BODY_HALF_W;
    } else {
      state.x =
        state.x < (rect.minX + rect.maxX) / 2
          ? rect.minX - TUNING.BODY_HALF_W
          : rect.maxX + TUNING.BODY_HALF_W;
    }
  }
  const bounds = resolveWorldBounds(options.worldBounds);
  state.x = Math.min(
    Math.max(state.x, bounds.minX + TUNING.BODY_HALF_W),
    bounds.maxX - TUNING.BODY_HALF_W,
  );

  // Y axis: integrate, then land on top or bump head underneath.
  state.y += state.vy * dt;
  let landed = false;
  let landedId: string | null = null;
  for (const rect of solids) {
    if (!overlaps(state, rect, 0.001)) continue;
    if (state.vy <= 0) {
      state.y = rect.maxY + TUNING.BODY_HALF_H;
      state.vy = 0;
      landed = true;
      landedId = rect.id ?? null;
    } else {
      state.y = rect.minY - TUNING.BODY_HALF_H;
      state.vy = 0;
    }
  }
  state.grounded = landed;
  state.groundPlatformId = landedId;

  // End-of-step timer ticks (after the jump check above; see header note).
  // Snap float dust (e.g. 0.10 - 6 * (1/60) = 2e-17) to exactly zero so a
  // timer does not survive one step past its duration on a rounding error.
  if (!groundedAtStart) {
    state.coyote = tickTimer(state.coyote, dt);
  }
  if (!input.jumpPressed) {
    state.jumpBuffer = tickTimer(state.jumpBuffer, dt);
  }
  if (state.boostTimer > 0) {
    state.boostTimer = tickTimer(state.boostTimer, dt);
  }
  if (state.burstTimer > 0) {
    state.burstTimer = tickTimer(state.burstTimer, dt);
  }
  if (state.splatTimer > 0) {
    state.splatTimer = tickTimer(state.splatTimer, dt);
  }

  state.prevJumpHeld = input.jumpHeld;

  if (state.y < TUNING.KILL_Y) {
    killBody(state);
  }

  if (!state.clear && overlaps(state, doorRect, 0)) {
    state.clear = true;
  }
}
