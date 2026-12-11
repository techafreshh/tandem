import {
  DOOR_RECT,
  PLATFORMS,
  SPAWN,
  TUNING,
  type Rect,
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
  state.x = SPAWN.x;
  state.y = SPAWN.y;
  state.vx = 0;
  state.vy = 0;
  state.grounded = false;
  state.coyote = 0;
  state.jumpBuffer = 0;
  state.canCutJump = false;
  state.prevJumpHeld = false;
  // stepCount intentionally untouched: it counts every executed step.
}

/** Restart a run: back at spawn with deaths/clear reset; stepCount untouched. */
export function resetBodyForRestart(state: BodyState): void {
  resetToSpawn(state);
  state.deaths = 0;
  state.clear = false;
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
export function stepBody(state: BodyState, input: RoleInput, dt: number): void {
  state.stepCount++;

  if (state.clear) {
    state.vx = 0;
    return;
  }

  const groundedAtStart = state.grounded;

  state.vx = input.axis * TUNING.RUN_SPEED;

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
    gravity = input.jumpHeld
      ? TUNING.GRAVITY_RISE
      : TUNING.GRAVITY_RISE * TUNING.JUMP_RELEASE_GRAVITY_MULTIPLIER;
  } else {
    gravity = TUNING.GRAVITY_FALL;
  }
  state.vy -= gravity * dt;
  state.vy = Math.max(state.vy, -TUNING.MAX_FALL_SPEED);

  // X axis: integrate, then push out of platforms horizontally.
  state.x += state.vx * dt;
  for (const rect of PLATFORMS) {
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
  state.x = Math.min(
    Math.max(state.x, -8 + TUNING.BODY_HALF_W),
    8 - TUNING.BODY_HALF_W,
  );

  // Y axis: integrate, then land on top or bump head underneath.
  state.y += state.vy * dt;
  let landed = false;
  for (const rect of PLATFORMS) {
    if (!overlaps(state, rect, 0.001)) continue;
    if (state.vy <= 0) {
      state.y = rect.maxY + TUNING.BODY_HALF_H;
      state.vy = 0;
      landed = true;
    } else {
      state.y = rect.minY - TUNING.BODY_HALF_H;
      state.vy = 0;
    }
  }
  state.grounded = landed;

  // End-of-step timer ticks (after the jump check above; see header note).
  // Snap float dust (e.g. 0.10 - 6 * (1/60) = 2e-17) to exactly zero so a
  // timer does not survive one step past its duration on a rounding error.
  if (!groundedAtStart) {
    state.coyote = tickTimer(state.coyote, dt);
  }
  if (!input.jumpPressed) {
    state.jumpBuffer = tickTimer(state.jumpBuffer, dt);
  }

  state.prevJumpHeld = input.jumpHeld;

  if (state.y < TUNING.KILL_Y) {
    state.deaths++;
    resetToSpawn(state);
  }

  if (!state.clear && overlaps(state, DOOR_RECT, 0)) {
    state.clear = true;
  }
}
