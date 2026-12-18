import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import type { CampaignMap } from "./map";
import type { GameMode } from "./pause";
import { mountScreens, screenVisibilityForMode } from "./screens";

// Repo root is two levels above src/ui/.
const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function readRepoFile(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

const ALL_MODES: GameMode[] = ["lobby", "room", "paused", "results", "map"];

describe("screenVisibilityForMode (#99)", () => {
  it.each([
    ["lobby", { lobbyChrome: true, roomHud: false, versusToggle: true, mapOpen: true }],
    ["room", { lobbyChrome: false, roomHud: true, versusToggle: true, mapOpen: false }],
    ["paused", { lobbyChrome: false, roomHud: false, versusToggle: false, mapOpen: false }],
    ["results", { lobbyChrome: false, roomHud: false, versusToggle: false, mapOpen: false }],
    ["map", { lobbyChrome: false, roomHud: false, versusToggle: false, mapOpen: true }],
  ] as const)("%s -> %o", (mode, expected) => {
    expect(screenVisibilityForMode(mode)).toEqual(expected);
  });
});

// --- Fake DOM (mirrors the hud.test.ts pattern) ----------------------------

class FakeElement {
  textContent = "";
  attributes = new Map<string, string>();
  blur = vi.fn();
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
  contains(other: unknown): boolean {
    return other === (this as unknown);
  }
}

const LOBBY_CHROME_IDS = [
  "title",
  "press-to-play",
  "cabinet-steer-wrap",
  "cabinet-hop-wrap",
  "hint",
];
const ROOM_HUD_IDS = ["hud-stats", "hud-steer", "hud-hop"];

function makeFakeDoc() {
  const ids = [
    ...LOBBY_CHROME_IDS,
    ...ROOM_HUD_IDS,
    "versus-toggle",
    "solo-both",
    "hud-versus",
  ];
  const elements = new Map<string, FakeElement>();
  for (const id of ids) elements.set(id, new FakeElement());
  const doc = {
    activeElement: null as unknown,
    getElementById: (id: string) => elements.get(id) ?? null,
  };
  return { doc: doc as unknown as Document, elements, rawDoc: doc };
}

function makeScreens() {
  const { doc, elements, rawDoc } = makeFakeDoc();
  const setOpenButtonVisible = vi.fn();
  const map = {
    show: vi.fn(),
    hide: vi.fn(),
    isOpen: () => false,
    setOpenButtonVisible,
  } as unknown as CampaignMap;
  const sync = mountScreens({ map, doc });
  return { sync, elements, rawDoc, setOpenButtonVisible };
}

function expectHidden(elements: Map<string, FakeElement>, ids: string[]) {
  for (const id of ids) {
    expect(elements.get(id)?.hasAttribute("hidden"), id).toBe(true);
  }
}

function expectVisible(elements: Map<string, FakeElement>, ids: string[]) {
  for (const id of ids) {
    expect(elements.get(id)?.hasAttribute("hidden"), id).toBe(false);
  }
}

describe("mountScreens sync (#99)", () => {
  it("lobby shows lobby chrome + versus toggle and hides the HUD group", () => {
    const { sync, elements } = makeScreens();
    sync("lobby", { soloBoth: true });
    expectVisible(elements, LOBBY_CHROME_IDS);
    expectHidden(elements, ROOM_HUD_IDS);
    expectVisible(elements, ["versus-toggle", "solo-both"]);
  });

  it("room shows the HUD group + versus toggle and hides lobby chrome", () => {
    const { sync, elements } = makeScreens();
    sync("room", { soloBoth: true });
    expectHidden(elements, LOBBY_CHROME_IDS);
    expectVisible(elements, ROOM_HUD_IDS);
    expectVisible(elements, ["versus-toggle"]);
    // solo-both is lobby-only even when the flag is set.
    expectHidden(elements, ["solo-both"]);
  });

  it("paused/results/map hide everything, including versus toggle and hud-versus", () => {
    const { sync, elements } = makeScreens();
    elements.get("hud-versus")!.textContent = "VERSUS · P1 1-0 P2 · ROUND 2";
    for (const mode of ["paused", "results", "map"] as const) {
      sync(mode, { soloBoth: true });
      expectHidden(elements, LOBBY_CHROME_IDS);
      expectHidden(elements, ROOM_HUD_IDS);
      expectHidden(elements, ["versus-toggle", "solo-both", "hud-versus"]);
    }
  });

  it("solo-both shows only in lobby with the flag set", () => {
    const { sync, elements } = makeScreens();
    sync("lobby", { soloBoth: false });
    expectHidden(elements, ["solo-both"]);
    sync("lobby");
    expectHidden(elements, ["solo-both"]);
    sync("lobby", { soloBoth: true });
    expectVisible(elements, ["solo-both"]);
  });

  it("hud-versus in room is visible iff its score text is non-empty", () => {
    const { sync, elements } = makeScreens();
    const hudVersus = elements.get("hud-versus")!;
    sync("room");
    expectHidden(elements, ["hud-versus"]);
    hudVersus.textContent = "VERSUS · P1 1-0 P2 · ROUND 2";
    sync("room");
    expectVisible(elements, ["hud-versus"]);
    // Text survives a pause (hidden), and resume restores visibility.
    sync("paused");
    expectHidden(elements, ["hud-versus"]);
    sync("room");
    expectVisible(elements, ["hud-versus"]);
    expect(hudVersus.textContent).toBe("VERSUS · P1 1-0 P2 · ROUND 2");
  });

  it("hiding a focused versus toggle blurs it", () => {
    const { sync, elements, rawDoc } = makeScreens();
    const toggle = elements.get("versus-toggle")!;
    rawDoc.activeElement = toggle;
    sync("paused");
    expectHidden(elements, ["versus-toggle"]);
    expect(toggle.blur).toHaveBeenCalledTimes(1);
  });

  it("delegates map-open visibility: lobby/map true, room/paused/results false", () => {
    const { sync, setOpenButtonVisible } = makeScreens();
    for (const mode of ALL_MODES) sync(mode);
    expect(setOpenButtonVisible.mock.calls).toEqual([
      [true],
      [false],
      [false],
      [false],
      [true],
    ]);
  });

  it("throws when a required element is missing", () => {
    const { doc } = makeFakeDoc();
    const sparse = {
      ...doc,
      getElementById: (id: string) => (id === "title" ? null : doc.getElementById(id)),
    } as unknown as Document;
    const map = { setOpenButtonVisible: vi.fn() } as unknown as CampaignMap;
    expect(() => mountScreens({ map, doc: sparse })).toThrow(
      "screens element missing: #title",
    );
  });
});

// --- Source guards: shipped first paint is already lobby-only --------------

describe("index.html screen elements (#99)", () => {
  const html = readRepoFile("index.html");

  function tagWithId(id: string): string {
    return html.match(new RegExp(`<[^>]*id="${id}"[^>]*>`))?.[0] ?? "";
  }

  it("cabinet wrappers carry the ids screens addresses", () => {
    expect(tagWithId("cabinet-steer-wrap")).not.toBe("");
    expect(tagWithId("cabinet-hop-wrap")).not.toBe("");
  });

  it("room-only elements ship hidden; lobby elements ship visible", () => {
    for (const id of ["hud-stats", "hud-steer", "hud-hop", "hint"]) {
      expect(tagWithId(id), id).toContain("hidden");
    }
    for (const id of [
      "title",
      "press-to-play",
      "cabinet-steer-wrap",
      "cabinet-hop-wrap",
      "versus-toggle",
      "map-open",
    ]) {
      expect(tagWithId(id), id).not.toBe("");
      expect(tagWithId(id), id).not.toContain("hidden");
    }
  });

  it("has the grouped [hidden] display:none rule and no dismissed rule", () => {
    for (const selector of [
      "#title[hidden]",
      "#press-to-play[hidden]",
      "#hint[hidden]",
      "#hud-stats[hidden]",
      "#hud-steer[hidden]",
      "#hud-hop[hidden]",
      "#versus-toggle[hidden]",
      ".cabinet[hidden]",
    ]) {
      expect(html, selector).toContain(selector);
    }
    expect(html).toMatch(/\.cabinet\[hidden\]\s*\{\s*display:\s*none;\s*\}/);
    expect(html).not.toContain("dismissed");
  });
});

describe("index.html pressed visuals (#110)", () => {
  const html = readRepoFile("index.html");

  function pressedRule(): { selectors: string; body: string } {
    const m = html.match(/\.panel button\[aria-pressed="true"\]([^{]*)\{([^}]*)\}/);
    if (!m) throw new Error("panel pressed rule not found in index.html");
    return { selectors: m[1], body: m[2] };
  }

  it("versus toggle and mute share the panel pressed rule", () => {
    const { selectors } = pressedRule();
    expect(selectors).toContain('#versus-toggle[aria-pressed="true"]');
    expect(selectors).toContain('#audio-mute[aria-pressed="true"]');
  });

  it("the shared rule inverts background and text color", () => {
    const { body } = pressedRule();
    expect(body).toContain("background: #ff2e88");
    expect(body).toContain("color: #fff8e7");
  });
});
