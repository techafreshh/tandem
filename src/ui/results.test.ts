import { describe, expect, it } from "vitest";
import { rankForRun } from "./results";

describe("rankForRun", () => {
  it("every tier contains CERTIFIED DISASTER", () => {
    for (const deaths of [0, 1, 2, 3, 5, 6, 20]) {
      expect(rankForRun(deaths)).toContain("CERTIFIED DISASTER");
    }
  });

  it("tiers differ at the boundaries", () => {
    expect(rankForRun(0)).toBe("CERTIFIED DISASTER");
    expect(rankForRun(1)).toBe("CERTIFIED DISASTER JR.");
    expect(rankForRun(2)).toBe(rankForRun(1));
    expect(rankForRun(3)).toBe("CERTIFIED DISASTER (MENTORING EDITION)");
    expect(rankForRun(5)).toBe(rankForRun(3));
    expect(rankForRun(6)).toBe(
      "CERTIFIED DISASTER (REPEAT OFFENDER)",
    );
    const tiers = new Set([0, 1, 3, 6].map(rankForRun));
    expect(tiers.size).toBe(4);
  });
});
