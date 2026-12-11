import { describe, expect, it } from "vitest";
import { modeAfterPauseToggle } from "./pause";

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
