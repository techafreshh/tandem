import { describe, expect, it } from "vitest";
import { MUTATOR_DEFS } from "../mutators/mutators";
import {
  modeAfterPauseToggle,
  modeIgnoresStartKey,
  mutatorToggleLabel,
  mutatorsEntryLabel,
} from "./pause";

describe("modeAfterPauseToggle", () => {
  it("cycles room -> paused -> room", () => {
    expect(modeAfterPauseToggle("room")).toBe("paused");
    expect(modeAfterPauseToggle("paused")).toBe("room");
  });

  it("leaves results unchanged", () => {
    expect(modeAfterPauseToggle("results")).toBe("results");
  });

  it("leaves map unchanged", () => {
    expect(modeAfterPauseToggle("map")).toBe("map");
  });
});

describe("modeIgnoresStartKey (#54)", () => {
  it("lets the start handler run in room mode", () => {
    expect(modeIgnoresStartKey("room")).toBe(false);
  });

  it("ignores Enter in paused, results, and map so focused buttons keep native activation", () => {
    expect(modeIgnoresStartKey("paused")).toBe(true);
    expect(modeIgnoresStartKey("results")).toBe(true);
    expect(modeIgnoresStartKey("map")).toBe(true);
  });
});

describe("mutator labels (#16)", () => {
  it("entry label is exact when unlocked and carries lock text when locked", () => {
    expect(mutatorsEntryLabel(true)).toBe("Mutators");
    expect(mutatorsEntryLabel(true)).not.toContain("🔒");
    const locked = mutatorsEntryLabel(false);
    expect(locked).toContain("Mutators");
    expect(locked).toContain("🔒");
    expect(locked).toContain("LOCKED");
  });

  it("toggle labels are exact when unlocked, lock text appended when locked", () => {
    for (const def of MUTATOR_DEFS) {
      expect(mutatorToggleLabel(def, true)).toBe(def.label);
      const locked = mutatorToggleLabel(def, false);
      expect(locked).toContain(def.label);
      expect(locked).toContain("🔒 LOCKED");
    }
  });
});
