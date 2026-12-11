import { describe, expect, it } from "vitest";
import { CAMPAIGN_ROOMS } from "../rooms/roomDefs";
import { createFreshSave, type SaveV1 } from "../save/save";
import {
  buildMapTiles,
  formatBestTime,
  isRoomUnlocked,
  starGlyphs,
  tileAriaLabel,
} from "./map";

describe("CAMPAIGN_ROOMS", () => {
  it("lists the 10 PRD §7.4 rooms in order", () => {
    expect(CAMPAIGN_ROOMS).toHaveLength(10);
    expect(CAMPAIGN_ROOMS.map((room) => room.index)).toEqual(
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    );
    expect(CAMPAIGN_ROOMS.map((room) => room.name)).toEqual([
      "Meet your hands",
      "Trust fall",
      "Springs",
      "The long jump",
      "Crumbles",
      "Cannon alley",
      "SWAP!",
      "Escalator",
      "The gauntlet",
      "Finale",
    ]);
  });
});

describe("isRoomUnlocked / buildMapTiles", () => {
  it("fresh save: room 1 unlocked, rooms 2-10 locked, no stars or times", () => {
    const save = createFreshSave();
    const tiles = buildMapTiles(save);

    expect(tiles).toHaveLength(10);
    expect(tiles[0].locked).toBe(false);
    for (const tile of tiles.slice(1)) expect(tile.locked).toBe(true);
    for (const tile of tiles) {
      expect(tile.stars).toBe(0);
      expect(tile.bestTime).toBeNull();
      expect(formatBestTime(tile.bestTime)).toBe("--:--");
    }
  });

  it("a best time alone on room 1 unlocks room 2 but not room 3", () => {
    const save = createFreshSave();
    save.bestTimes[0] = 42;

    expect(isRoomUnlocked(save, 1)).toBe(true);
    expect(isRoomUnlocked(save, 2)).toBe(false);
  });

  it("stars alone on room 1 unlock room 2", () => {
    const save = createFreshSave();
    save.stars[0] = 2;

    expect(isRoomUnlocked(save, 1)).toBe(true);
    expect(buildMapTiles(save)[1].locked).toBe(false);
  });

  it("room 10 unlocks only when room 9 is complete", () => {
    const save = createFreshSave();
    expect(isRoomUnlocked(save, 9)).toBe(false);

    save.bestTimes[8] = 90;
    expect(isRoomUnlocked(save, 9)).toBe(true);
  });

  it("out-of-range or non-integer indices are locked", () => {
    const save = createFreshSave();
    for (const index of [-1, 10, 100, 1.5, Number.NaN]) {
      expect(isRoomUnlocked(save, index)).toBe(false);
    }
  });

  it("acceptance shape: 1 star + best time on room 1", () => {
    const save: SaveV1 = createFreshSave();
    save.stars[0] = 1;
    save.bestTimes[0] = 42;
    const tiles = buildMapTiles(save);

    const glyphs = starGlyphs(tiles[0].stars);
    expect(glyphs.split("★")).toHaveLength(2); // exactly one ★
    expect(tiles[0].locked).toBe(false);
    expect(tiles[1].locked).toBe(false);
    expect(tiles[4].locked).toBe(true);
    expect(formatBestTime(tiles[0].bestTime)).toBe("0:42.0");
  });

  it("aria labels mention locked only on locked tiles", () => {
    const save = createFreshSave();
    save.bestTimes[0] = 42;
    const tiles = buildMapTiles(save);

    expect(tileAriaLabel(tiles[0]).toLowerCase()).not.toContain("lock");
    expect(tileAriaLabel(tiles[1]).toLowerCase()).not.toContain("lock");
    expect(tileAriaLabel(tiles[4]).toLowerCase()).toContain("locked");
  });
});

describe("starGlyphs", () => {
  it.each([
    [0, "☆☆☆"],
    [1, "★☆☆"],
    [2, "★★☆"],
    [3, "★★★"],
    [99, "★★★"],
    [-1, "☆☆☆"],
    [Number.NaN, "☆☆☆"],
  ])("%s -> %s", (stars, expected) => {
    expect(starGlyphs(stars)).toBe(expected);
  });
});

describe("formatBestTime", () => {
  it.each([
    [null, "--:--"],
    [undefined, "--:--"],
    [42, "0:42.0"],
    [65.25, "1:05.2"],
    [-5, "--:--"],
    [Number.NaN, "--:--"],
  ])("%s -> %s", (bestTime, expected) => {
    expect(formatBestTime(bestTime as number | null)).toBe(expected);
  });
});
