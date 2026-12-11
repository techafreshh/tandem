import { describe, expect, it } from "vitest";
import { TUNING } from "../config/tuning";
import { createBodyState, type RoleInput } from "../physics/body";
import { createWorldState, stepWorld } from "../physics/world";
import { createRoom1WorldDef } from "../rooms/hazards";
import {
  MUTATOR_DEFS,
  createMutatorSettings,
  gravityMultiplierFor,
  hasAnyMutator,
  mirroredAxis,
  resolveMutatorId,
  setMutatorEnabled,
  toggleMutator,
} from "./mutators";

describe("mutator definitions", () => {
  it("lists the four defs in issue order with exact labels and unique ids", () => {
    expect(MUTATOR_DEFS.map((def) => def.label)).toEqual([
      "Low Gravity",
      "Slippery Floor",
      "Mirrored Controls",
      "Giant Head",
    ]);
    const ids = MUTATOR_DEFS.map((def) => def.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("defaults every mutator off", () => {
    expect(createMutatorSettings()).toEqual({
      lowGravity: false,
      slipperyFloor: false,
      mirroredControls: false,
      giantHead: false,
    });
    expect(hasAnyMutator(createMutatorSettings())).toBe(false);
  });
});

describe("toggle/set helpers", () => {
  it("toggle returns a new object and flips only the named id", () => {
    const before = createMutatorSettings();
    const after = toggleMutator(before, "lowGravity");
    expect(after).not.toBe(before);
    expect(before.lowGravity).toBe(false);
    expect(after.lowGravity).toBe(true);
    expect(after.slipperyFloor).toBe(false);
    expect(toggleMutator(after, "lowGravity").lowGravity).toBe(false);
  });

  it("set returns a new object with the named id set, others preserved", () => {
    const start = toggleMutator(createMutatorSettings(), "giantHead");
    const next = setMutatorEnabled(start, "slipperyFloor", true);
    expect(next.slipperyFloor).toBe(true);
    expect(next.giantHead).toBe(true);
    expect(start.slipperyFloor).toBe(false);
    expect(setMutatorEnabled(next, "giantHead", false).giantHead).toBe(false);
  });

  it("hasAnyMutator is true when any single mutator is on", () => {
    for (const def of MUTATOR_DEFS) {
      expect(hasAnyMutator(toggleMutator(createMutatorSettings(), def.id))).toBe(
        true,
      );
    }
  });

  it("resolves ids, kebab names, labels, and rejects unknowns", () => {
    expect(resolveMutatorId("lowGravity")).toBe("lowGravity");
    expect(resolveMutatorId("low-gravity")).toBe("lowGravity");
    expect(resolveMutatorId("Mirrored Controls")).toBe("mirroredControls");
    expect(resolveMutatorId("nope")).toBeNull();
    expect(resolveMutatorId(undefined)).toBeNull();
    expect(toggleMutator(createMutatorSettings(), "bogus")).toEqual(
      createMutatorSettings(),
    );
  });
});

describe("gravityMultiplierFor", () => {
  it("is 1 when low gravity is off and the tuning multiplier when on", () => {
    expect(gravityMultiplierFor(createMutatorSettings())).toBe(1);
    expect(
      gravityMultiplierFor(toggleMutator(createMutatorSettings(), "lowGravity")),
    ).toBe(TUNING.MUTATOR_LOW_GRAVITY_MULTIPLIER);
    expect(gravityMultiplierFor(true)).toBe(TUNING.MUTATOR_LOW_GRAVITY_MULTIPLIER);
    expect(gravityMultiplierFor(false)).toBe(1);
  });
});

describe("mirroredAxis", () => {
  it("flips -1 and 1, keeps 0, and passes everything through when off", () => {
    expect(mirroredAxis(-1, true)).toBe(1);
    expect(mirroredAxis(1, true)).toBe(-1);
    expect(mirroredAxis(0, true)).toBe(0);
    expect(mirroredAxis(-1, false)).toBe(-1);
    expect(mirroredAxis(1, false)).toBe(1);
    expect(mirroredAxis(0, false)).toBe(0);
  });
});

describe("stepWorld forwarding (low gravity)", () => {
  const DT = TUNING.SIM_DT;

  function jumpMetrics(useMutator: boolean): { apex: number; stepsToApex: number } {
    const world = createWorldState(createRoom1WorldDef());
    const body = createBodyState();
    body.x = world.def.spawn.x;
    body.y = world.def.spawn.y;
    const idle: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };
    stepWorld(world, body, idle, DT);
    stepWorld(world, body, idle, DT);
    expect(body.grounded).toBe(true);

    const options = useMutator
      ? { gravityMultiplier: gravityMultiplierFor(true) }
      : undefined;
    const startY = body.y;
    let apex = 0;
    let stepsToApex = 0;
    for (let i = 0; i < 300; i++) {
      stepWorld(
        world,
        body,
        { axis: 0, jumpHeld: true, jumpPressed: i === 0 },
        DT,
        options,
      );
      const height = body.y - startY;
      if (height > apex) {
        apex = height;
        stepsToApex = i + 1;
      }
      if (i > 0 && body.grounded) break;
    }
    return { apex, stepsToApex };
  }

  it("held jump apex and time-to-apex each exceed baseline by >= 20%", () => {
    const baseline = jumpMetrics(false);
    const lowGravity = jumpMetrics(true);
    expect(lowGravity.apex).toBeGreaterThanOrEqual(baseline.apex * 1.2);
    expect(lowGravity.stepsToApex).toBeGreaterThanOrEqual(
      baseline.stepsToApex * 1.2,
    );
  });
});
