import { describe, expect, it } from "vitest";
import { MUTATOR_DEFS } from "../mutators/mutators";
import {
  modeAfterClaim,
  modeAfterPauseToggle,
  modeAfterVersusExit,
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

  it("map -> lobby (#124): Esc/P returns to the lobby", () => {
    expect(modeAfterPauseToggle("map")).toBe("lobby");
  });

  it("leaves the lobby unchanged so Esc/P cannot start an unclaimed run (#98)", () => {
    expect(modeAfterPauseToggle("lobby")).toBe("lobby");
  });
});

describe("modeAfterClaim (#98)", () => {
  it("a lobby claim starts play", () => {
    expect(modeAfterClaim("lobby")).toBe("room");
  });

  it("claims in every other mode change nothing", () => {
    expect(modeAfterClaim("room")).toBe("room");
    expect(modeAfterClaim("paused")).toBe("paused");
    expect(modeAfterClaim("results")).toBe("results");
    expect(modeAfterClaim("map")).toBe("map");
  });
});

describe("modeAfterVersusExit (#125)", () => {
  it("room -> lobby: EXIT VERSUS leaves the match for the lobby", () => {
    expect(modeAfterVersusExit("room")).toBe("lobby");
  });

  it("lobby -> lobby: exiting versus already in the lobby stays there", () => {
    expect(modeAfterVersusExit("lobby")).toBe("lobby");
  });

  it("leaves paused, results, and map unchanged (toggle hidden; each owns its exit)", () => {
    expect(modeAfterVersusExit("paused")).toBe("paused");
    expect(modeAfterVersusExit("results")).toBe("results");
    expect(modeAfterVersusExit("map")).toBe("map");
  });
});

describe("modeIgnoresStartKey (#54)", () => {
  it("lets the start handler run in room mode", () => {
    expect(modeIgnoresStartKey("room")).toBe(false);
  });

  it("lets Enter start play from the lobby (#98)", () => {
    expect(modeIgnoresStartKey("lobby")).toBe(false);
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
