import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { CAMPAIGN_ROOMS } from "../rooms/roomDefs";
import { createFreshSave, type SaveV1 } from "../save/save";
import {
  buildMapTiles,
  formatBestTime,
  isMapOpenVisible,
  isRoomUnlocked,
  mountMap,
  starGlyphs,
  tileAriaLabel,
} from "./map";
import type { GameMode } from "./pause";

// Repo root is two levels above src/ui/.
const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function readRepoFile(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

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

  it("tiles carry the room par from the room data (#120)", () => {
    const tiles = buildMapTiles(createFreshSave());
    expect(tiles.map((tile) => tile.parSeconds)).toEqual(
      CAMPAIGN_ROOMS.map((room) => room.parSeconds),
    );
    for (const tile of tiles) {
      expect(tile.parSeconds).toBeGreaterThanOrEqual(30);
      expect(tile.parSeconds).toBeLessThanOrEqual(60);
    }
    expect(tileAriaLabel(tiles[0])).toContain("par 0:45.0");
    expect(tileAriaLabel(tiles[4])).toContain("locked");
    expect(tileAriaLabel(tiles[4])).toContain(
      `par ${formatBestTime(tiles[4].parSeconds)}`,
    );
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

describe("isMapOpenVisible (#38, #98)", () => {
  it.each([
    ["lobby", true],
    ["room", false],
    ["paused", false],
    ["results", false],
    ["map", true],
  ] as Array<[GameMode, boolean]>)("%s -> %s", (mode, expected) => {
    expect(isMapOpenVisible(mode)).toBe(expected);
  });
});

// --- Fake DOM (mirrors results.test.ts) ------------------------------------

class FakeElement {
  textContent = "";
  className = "";
  dataset: Record<string, string> = {};
  type = "";
  attributes = new Map<string, string>();
  listeners = new Map<string, Array<() => void>>();
  focused = false;
  blurred = false;
  children = new Set<FakeElement>();
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  addEventListener(type: string, listener: () => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(listener);
    this.listeners.set(type, list);
  }
  dispatch(type: string): void {
    for (const listener of this.listeners.get(type) ?? []) listener();
  }
  focus(): void {
    this.focused = true;
  }
  blur(): void {
    this.blurred = true;
    this.focused = false;
  }
  contains(other: unknown): boolean {
    return other instanceof FakeElement && this.children.has(other);
  }
  appendChild(child: FakeElement): FakeElement {
    this.children.add(child);
    return child;
  }
  replaceChildren(): void {
    this.children.clear();
  }
}

function makeFakeDoc() {
  const ids = ["campaign-map", "campaign-map-tiles", "map-open"];
  const elements = new Map<string, FakeElement>();
  for (const id of ids) elements.set(id, new FakeElement());
  elements.get("campaign-map")!.setAttribute("hidden", "");
  const docObject = {
    getElementById: (id: string) => elements.get(id) ?? null,
    activeElement: null as unknown,
    createElement: () => new FakeElement(),
    createTextNode: (text: string) => {
      const node = new FakeElement();
      node.textContent = text;
      return node;
    },
  };
  const doc = docObject as unknown as Document;
  return {
    doc,
    elements,
    setActiveElement(element: FakeElement | null): void {
      docObject.activeElement = element;
    },
  };
}

describe("mountMap open-button visibility (#38)", () => {
  it("mount leaves the button without hidden (visible in the lobby)", () => {
    const { doc, elements } = makeFakeDoc();
    mountMap({ onStartRoom: vi.fn(), onToggleMap: vi.fn() }, doc);
    expect(elements.get("map-open")?.hasAttribute("hidden")).toBe(false);
  });

  it("setOpenButtonVisible(false) hides and blurs a focused button", () => {
    const { doc, elements, setActiveElement } = makeFakeDoc();
    const map = mountMap({ onStartRoom: vi.fn(), onToggleMap: vi.fn() }, doc);
    const button = elements.get("map-open")!;
    button.focus();
    setActiveElement(button);
    map.setOpenButtonVisible(false);
    expect(button.hasAttribute("hidden")).toBe(true);
    expect(button.blurred).toBe(true);
    expect(button.focused).toBe(false);
  });

  it("setOpenButtonVisible(true) removes hidden and does not focus", () => {
    const { doc, elements } = makeFakeDoc();
    const map = mountMap({ onStartRoom: vi.fn(), onToggleMap: vi.fn() }, doc);
    const button = elements.get("map-open")!;
    map.setOpenButtonVisible(false);
    expect(button.hasAttribute("hidden")).toBe(true);
    map.setOpenButtonVisible(true);
    expect(button.hasAttribute("hidden")).toBe(false);
    expect(button.focused).toBe(false);
  });

  it("a click while hidden never toggles; each visible click toggles once (#124)", () => {
    const { doc, elements } = makeFakeDoc();
    const onToggleMap = vi.fn();
    const map = mountMap({ onStartRoom: vi.fn(), onToggleMap }, doc);
    const button = elements.get("map-open")!;
    map.setOpenButtonVisible(false);
    button.dispatch("click");
    expect(onToggleMap).not.toHaveBeenCalled();
    map.setOpenButtonVisible(true);
    button.dispatch("click");
    expect(onToggleMap).toHaveBeenCalledTimes(1);
    button.dispatch("click");
    expect(onToggleMap).toHaveBeenCalledTimes(2);
  });
});

describe("mountMap par on tiles (#120)", () => {
  it("renders a PAR span after the best-time span on every tile", () => {
    const { doc, elements } = makeFakeDoc();
    const map = mountMap({ onStartRoom: vi.fn(), onToggleMap: vi.fn() }, doc);
    map.show(createFreshSave());
    const tilesContainer = elements.get("campaign-map-tiles")!;
    expect(tilesContainer.children.size).toBe(10);
    const first = [...tilesContainer.children][0];
    const parSpan = [...first.children].find(
      (child) => child.className === "map-tile-par",
    );
    expect(parSpan?.textContent).toBe("PAR: 0:45.0");
    expect(first.attributes.get("aria-label")).toContain("par 0:45.0");
  });
});

// --- Source guard (#38): shipped button visible, hidden rule exists --------

describe("index.html map-open button (#38)", () => {
  const html = readRepoFile("index.html");

  it("has a #map-open[hidden] display:none rule", () => {
    expect(html).toMatch(/#map-open\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
  });

  it("ships the button without hidden so the lobby shows it on first paint", () => {
    const tag = html.match(/<button[^>]*id="map-open"[^>]*>/)?.[0] ?? "";
    expect(tag).not.toBe("");
    expect(tag).not.toContain("hidden");
  });
});
