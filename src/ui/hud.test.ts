import { describe, expect, it } from "vitest";
import {
  deathsText,
  formatRunTime,
  starsText,
  timeText,
} from "./hud";

describe("formatRunTime", () => {
  it.each([
    [0, "0:00.0"],
    [0.09, "0:00.0"],
    [9.99, "0:09.9"],
    [60, "1:00.0"],
    [65.25, "1:05.2"],
    [600, "10:00.0"],
    [-5, "0:00.0"],
  ])("%s -> %s", (seconds, expected) => {
    expect(formatRunTime(seconds)).toBe(expected);
  });
});

describe("HUD text helpers", () => {
  it("formats the labelled strings the HUD shows", () => {
    expect(timeText(0)).toBe("TIME: 0:00.0");
    expect(deathsText(0)).toBe("DEATHS: 0");
    expect(deathsText(2)).toBe("DEATHS: 2");
    expect(starsText(0)).toBe("STARS: 0/3");
    expect(starsText(2, 3)).toBe("STARS: 2/3");
  });
});
