import { describe, expect, it } from "vitest";
import { TUNING } from "../config/tuning";
import {
  createBodyState,
  resetBodyForRestart,
  speedMultiplier,
  stepBody,
  type BodyState,
  type RoleInput,
} from "./body";

function step(state: BodyState, input: RoleInput): void {
  stepBody(state, input, TUNING.SIM_DT);
}

const idle: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };

function groundedBody(overrides: Partial<BodyState> = {}): BodyState {
  return {
    ...createBodyState(),
    x: 5,
    y: TUNING.BODY_HALF_H,
    grounded: true,
    ...overrides,
  };
}

describe("tuning constants", () => {
  it("carries the forgiving-jump constants", () => {
    expect(TUNING.COYOTE_TIME).toBe(0.1);
    expect(TUNING.JUMP_BUFFER_TIME).toBe(0.12);
    expect(TUNING.RUN_SPEED).toBe(8);
    expect(TUNING.SIM_DT).toBe(1 / 60);
  });
});

describe("coyote time", () => {
  // Walks right off the left platform's edge (maxX 0.5). Returns the body
  // just after the walk-off step, which ends grounded=false.
  function walkedOffLedge(): BodyState {
    const state = groundedBody({ x: 0.9 });
    let guard = 0;
    while (state.grounded && guard++ < 20) {
      step(state, { axis: 1, jumpHeld: false, jumpPressed: false });
    }
    expect(state.grounded).toBe(false);
    return state;
  }

  it("fires a jump pressed exactly 0.10 s (6 steps) after leaving the ledge", () => {
    const state = walkedOffLedge();
    for (let i = 0; i < 5; i++) {
      step(state, { axis: 1, jumpHeld: false, jumpPressed: false });
    }
    // 6th airborne step == 0.10 s after the walk-off step.
    step(state, { axis: 1, jumpHeld: true, jumpPressed: true });
    expect(state.vy).toBeGreaterThan(0);
  });

  it("does not fire a jump pressed 7 steps after leaving the ledge", () => {
    const state = walkedOffLedge();
    for (let i = 0; i < 6; i++) {
      step(state, { axis: 1, jumpHeld: false, jumpPressed: false });
    }
    step(state, { axis: 1, jumpHeld: true, jumpPressed: true });
    expect(state.vy).toBeLessThan(0);
  });
});

describe("jump buffer", () => {
  it("fires 1 step after touchdown for a press 0.10 s before landing", () => {
    // Pass 1: find the touchdown step index T (first step ending grounded).
    const probe = groundedBody({ y: 2, grounded: false });
    let touchdown = -1;
    for (let i = 0; i < 120 && touchdown < 0; i++) {
      step(probe, idle);
      if (probe.grounded) touchdown = i;
    }
    expect(touchdown).toBeGreaterThan(6);

    // Pass 2: identical drop, but press jump at T-6 without a second press.
    const state = groundedBody({ y: 2, grounded: false });
    let firedAt = -1;
    for (let i = 0; i < touchdown + 3; i++) {
      const pressed = i === touchdown - 6;
      step(state, {
        axis: 0,
        jumpHeld: pressed,
        jumpPressed: pressed,
      });
      if (i === touchdown) {
        // Touchdown itself is not a jump: still on the ground, vy zeroed.
        expect(state.grounded).toBe(true);
        expect(state.vy).toBe(0);
      }
      if (state.vy > 0 && firedAt < 0) firedAt = i;
    }
    expect(firedAt).toBe(touchdown + 1);
  });
});

describe("variable jump height", () => {
  // Apex (feet height above the ground top) for a jump from x=5 held for
  // `holdSteps` steps. holdSteps=0 is a collapsed tap: press+release land
  // on the same step, so jump may never be sampled held.
  function apexForHold(holdSteps: number): number {
    const state = groundedBody();
    let maxY = state.y;
    for (let i = 0; i < 300; i++) {
      step(state, {
        axis: 0,
        jumpHeld: i < holdSteps,
        jumpPressed: i === 0,
      });
      maxY = Math.max(maxY, state.y);
      if (i > 0 && state.grounded) break;
    }
    return maxY - TUNING.BODY_HALF_H;
  }

  it("held 0.4 s peaks around 3.4 tiles", () => {
    const apex = apexForHold(24);
    expect(apex).toBeGreaterThanOrEqual(3.0);
    expect(apex).toBeLessThanOrEqual(3.5);
  });

  it("taps peak at least 0.8 tiles lower than a 0.4 s hold", () => {
    const held = apexForHold(24);
    expect(apexForHold(0)).toBeLessThanOrEqual(held - 0.8);
    expect(apexForHold(1)).toBeLessThanOrEqual(held - 0.8);
    expect(apexForHold(6)).toBeLessThanOrEqual(held - 0.8);
  });
});

describe("low gravity mutator (#16)", () => {
  function jumpMetrics(
    holdSteps: number,
    gravityMultiplier?: number,
  ): { apex: number; stepsToApex: number } {
    const state = groundedBody();
    let apex = 0;
    let stepsToApex = 0;
    for (let i = 0; i < 400; i++) {
      stepBody(
        state,
        { axis: 0, jumpHeld: i < holdSteps, jumpPressed: i === 0 },
        TUNING.SIM_DT,
        { gravityMultiplier },
      );
      const height = state.y - TUNING.BODY_HALF_H;
      if (height > apex) {
        apex = height;
        stepsToApex = i + 1;
      }
      if (i > 0 && state.grounded) break;
    }
    return { apex, stepsToApex };
  }

  it("held jump apex and time-to-apex each exceed baseline by >= 20%", () => {
    const baseline = jumpMetrics(60);
    const low = jumpMetrics(60, 0.5);
    expect(low.apex).toBeGreaterThanOrEqual(baseline.apex * 1.2);
    expect(low.stepsToApex).toBeGreaterThanOrEqual(baseline.stepsToApex * 1.2);
  });

  it("a tap still jumps lower than a hold under low gravity", () => {
    const held = jumpMetrics(60, 0.5);
    expect(jumpMetrics(0, 0.5).apex).toBeLessThan(held.apex);
  });
});

describe("slippery floor mutator (#16)", () => {
  const right: RoleInput = { axis: 1, jumpHeld: false, jumpPressed: false };

  it("eases grounded vx up from standstill instead of snapping to full speed", () => {
    const state = groundedBody({ x: -4 });
    stepBody(state, right, TUNING.SIM_DT, { slipperyFloor: true });
    expect(state.vx).toBeGreaterThan(0);
    expect(state.vx).toBeLessThan(TUNING.RUN_SPEED * 0.5);
  });

  it("coasts measurably after release, far past the no-slippery baseline", () => {
    function coastDistance(slippery: boolean): number {
      const state = groundedBody({ x: -4 });
      const options = { slipperyFloor: slippery };
      let guard = 0;
      while (state.vx < TUNING.RUN_SPEED && guard++ < 120) {
        stepBody(state, right, TUNING.SIM_DT, options);
      }
      expect(state.vx).toBeCloseTo(TUNING.RUN_SPEED);
      const coastStartX = state.x;
      guard = 0;
      while (state.vx !== 0 && guard++ < 120) {
        stepBody(state, idle, TUNING.SIM_DT, options);
      }
      expect(state.vx).toBe(0);
      expect(state.grounded).toBe(true);
      return state.x - coastStartX;
    }
    const slipperyCoast = coastDistance(true);
    expect(slipperyCoast).toBeGreaterThanOrEqual(0.8);
    expect(slipperyCoast).toBeGreaterThan(coastDistance(false));
  });

  it("still snaps vx instantly while airborne (floor only)", () => {
    const state = groundedBody({ x: 5, y: 3, grounded: false, vx: 0 });
    stepBody(state, right, TUNING.SIM_DT, { slipperyFloor: true });
    expect(state.vx).toBeCloseTo(TUNING.RUN_SPEED);
  });
});

describe("deaths", () => {
  function dropIntoGap(state: BodyState): void {
    state.x = 1.5;
    state.y = TUNING.BODY_HALF_H;
    state.vy = 0;
    state.grounded = false;
    let guard = 0;
    while (state.x !== -6 && guard++ < 300) {
      step(state, idle);
    }
    expect(state.x).toBe(-6);
  }

  it("increments by exactly 1 per gap fall and respawns at spawn", () => {
    const state = createBodyState();
    expect(state.deaths).toBe(0);
    dropIntoGap(state);
    expect(state.deaths).toBe(1);
    expect(state.y).toBe(TUNING.BODY_HALF_H);
    dropIntoGap(state);
    expect(state.deaths).toBe(2);
  });

  it("resetBodyForRestart zeroes deaths, returns to spawn, keeps stepCount", () => {
    const state = createBodyState();
    dropIntoGap(state);
    expect(state.deaths).toBe(1);
    const stepsBefore = state.stepCount;
    state.x = 3;
    state.clear = true;
    resetBodyForRestart(state);
    expect(state.deaths).toBe(0);
    expect(state.x).toBe(-6);
    expect(state.y).toBe(TUNING.BODY_HALF_H);
    expect(state.clear).toBe(false);
    expect(state.stepCount).toBe(stepsBefore);
  });
});

describe("versus star burst", () => {
  it("multiplies vx by 1.5 while the burst runs and back to 1x after", () => {
    const state = groundedBody({ x: -6 });
    expect(speedMultiplier(state)).toBe(1);
    step(state, { axis: 1, jumpHeld: false, jumpPressed: false });
    expect(state.vx).toBeCloseTo(TUNING.RUN_SPEED);
    state.burstTimer = TUNING.VERSUS_STAR_BURST_TIME;
    expect(speedMultiplier(state)).toBe(TUNING.VERSUS_SPEED_MULTIPLIER);
    step(state, { axis: 1, jumpHeld: false, jumpPressed: false });
    expect(state.vx).toBeCloseTo(TUNING.RUN_SPEED * TUNING.VERSUS_SPEED_MULTIPLIER);
    // Burst for ceil(1.0s / dt) steps total; run well past it.
    for (let i = 0; i < 90; i++) {
      step(state, { axis: 1, jumpHeld: false, jumpPressed: false });
    }
    expect(state.burstTimer).toBe(0);
    expect(speedMultiplier(state)).toBe(1);
    expect(Math.abs(state.vx)).toBeLessThanOrEqual(TUNING.RUN_SPEED);
  });

  it("burst lasts at least 0.5 s of boosted steps", () => {
    const state = groundedBody({ x: -6 });
    state.burstTimer = TUNING.VERSUS_STAR_BURST_TIME;
    let boosted = 0;
    for (let i = 0; i < 120 && state.x < 2; i++) {
      step(state, { axis: 1, jumpHeld: false, jumpPressed: false });
      if (state.vx > TUNING.RUN_SPEED) boosted++;
    }
    expect(boosted * TUNING.SIM_DT).toBeGreaterThanOrEqual(0.5);
  });

  it("resetBodyForRestart clears the burst", () => {
    const state = groundedBody();
    state.burstTimer = 1;
    resetBodyForRestart(state);
    expect(state.burstTimer).toBe(0);
    expect(speedMultiplier(state)).toBe(1);
  });
});

describe("step counter", () => {
  it("counts every executed step and is never reset (even on respawn)", () => {
    const state = createBodyState();
    let calls = 0;
    const counted = (input: RoleInput): void => {
      step(state, input);
      calls++;
    };

    for (let i = 0; i < 10; i++) counted(idle);
    expect(state.stepCount).toBe(calls);

    // Drop into the gap (x 0.5..2.5) until the kill-Y respawn fires.
    state.x = 1.5;
    state.y = TUNING.BODY_HALF_H;
    state.vy = 0;
    state.grounded = false;
    let guard = 0;
    while (state.x !== -6 && guard++ < 300) {
      counted(idle);
    }
    expect(state.x).toBe(-6); // respawned at spawn
    expect(state.stepCount).toBe(calls);
    expect(state.stepCount).toBeGreaterThan(10);
  });
});
