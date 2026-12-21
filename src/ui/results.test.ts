import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { mountResults, rankForRun, type ResultsSnapshot } from "./results";

// Repo root is two levels above src/ui/.
const REPO_ROOT = fileURLToPath(new URL("../../", import.meta.url));

function readRepoFile(relativePath: string): string {
  return readFileSync(join(REPO_ROOT, relativePath), "utf8");
}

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

// --- Source guard (#29): hidden results card ships empty -------------------

describe("index.html results card (#29)", () => {
  const html = readRepoFile("index.html");
  const start = html.indexOf('id="results-card"');
  const end = html.indexOf('id="results-restart"');
  const segment = start >= 0 && end > start ? html.slice(start, end) : "";

  it("is hidden with all six dynamic fields empty", () => {
    expect(segment).toContain("hidden");
    expect(segment).toContain('<div id="results-title" class="panel-title"></div>');
    expect(segment).toContain('<div id="results-rank"></div>');
    expect(segment).toContain('<div id="results-time" class="panel-stat"></div>');
    expect(segment).toContain('<div id="results-par" class="panel-stat"></div>');
    expect(segment).toContain('<div id="results-deaths" class="panel-stat"></div>');
    expect(segment).toContain('<div id="results-stars" class="panel-stat"></div>');
  });

  it("carries no live-looking default stats", () => {
    for (const stale of [
      "CERTIFIED DISASTER",
      "ROOM 1 CLEAR",
      "TIME: 0:00.0",
      "PAR: 0:00.0",
      "DEATHS: 0",
      "STARS: 0/3",
    ]) {
      expect(segment).not.toContain(stale);
    }
  });
});

// --- Source guard (#39): roomNumber is required, not optional ------------

describe("results.ts roomNumber field (#39)", () => {
  const source = readRepoFile("src/ui/results.ts");

  it("declares roomNumber as required and rejects non-finite values", () => {
    expect(source).toContain("roomNumber: number;");
    expect(source).not.toContain("roomNumber?:");
    expect(source).toContain("results.show requires a finite roomNumber");
  });

  it("declares parSeconds as required and rejects invalid values (#120)", () => {
    expect(source).toContain("parSeconds: number;");
    expect(source).not.toContain("parSeconds?:");
    expect(source).toContain("results.show requires a finite parSeconds >= 0");
  });
});

// --- Fake DOM (mirrors hud.test.ts, extended for buttons/focus) ------------

class FakeElement {
  textContent = "";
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
}

function makeFakeDoc() {
  const ids = [
    "results-card",
    "results-title",
    "results-rank",
    "results-time",
    "results-par",
    "results-deaths",
    "results-stars",
    "results-restart",
    "results-map",
  ];
  const elements = new Map<string, FakeElement>();
  for (const id of ids) elements.set(id, new FakeElement());
  // Seed stale defaults a pre-#29 page would carry.
  elements.get("results-card")?.setAttribute("hidden", "");
  elements.get("results-title")!.textContent = "ROOM 1 CLEAR";
  elements.get("results-rank")!.textContent = "CERTIFIED DISASTER";
  elements.get("results-time")!.textContent = "TIME: 0:00.0";
  elements.get("results-par")!.textContent = "PAR: 0:00.0";
  elements.get("results-deaths")!.textContent = "DEATHS: 0";
  elements.get("results-stars")!.textContent = "STARS: 0/3";
  const panel = elements.get("results-card")!;
  for (const id of ["results-restart", "results-map"]) {
    panel.children.add(elements.get(id)!);
  }
  const doc = {
    getElementById: (id: string) => elements.get(id) ?? null,
    activeElement: null,
  } as unknown as Document;
  return { doc, elements };
}

const fieldIds = [
  "results-title",
  "results-rank",
  "results-time",
  "results-par",
  "results-deaths",
  "results-stars",
];

describe("mountResults hidden-means-empty (#29)", () => {
  it("clears stale fields at mount, shows real values, clears again on hide", () => {
    const { doc, elements } = makeFakeDoc();
    const card = mountResults({ onPlayAgain: vi.fn(), onMap: vi.fn() }, doc);

    for (const id of fieldIds) {
      expect(elements.get(id)?.textContent).toBe("");
    }

    card.show({ timeSeconds: 65.25, parSeconds: 45, deaths: 2, stars: 2, roomNumber: 3 });
    const panel = elements.get("results-card")!;
    expect(panel.hasAttribute("hidden")).toBe(false);
    expect(elements.get("results-title")?.textContent).toBe("ROOM 3 CLEAR");
    expect(elements.get("results-rank")?.textContent).toBe(
      "CERTIFIED DISASTER JR.",
    );
    expect(elements.get("results-time")?.textContent).toBe("TIME: 1:05.2");
    expect(elements.get("results-par")?.textContent).toBe("PAR: 0:45.0");
    expect(elements.get("results-deaths")?.textContent).toBe("DEATHS: 2");
    expect(elements.get("results-stars")?.textContent).toBe("STARS: 2/3");

    card.hide();
    expect(panel.hasAttribute("hidden")).toBe(true);
    for (const id of fieldIds) {
      expect(elements.get(id)?.textContent).toBe("");
    }
  });

  it("show always overwrites the title with the new room (#39)", () => {
    const { doc, elements } = makeFakeDoc();
    const card = mountResults({ onPlayAgain: vi.fn() }, doc);
    card.show({ timeSeconds: 10, parSeconds: 30, deaths: 1, stars: 1, roomNumber: 3 });
    expect(elements.get("results-title")?.textContent).toBe("ROOM 3 CLEAR");
    card.show({ timeSeconds: 65.25, parSeconds: 50, deaths: 2, stars: 2, roomNumber: 7 });
    expect(elements.get("results-title")?.textContent).toBe("ROOM 7 CLEAR");
    expect(elements.get("results-rank")?.textContent).toBe(
      "CERTIFIED DISASTER JR.",
    );
    expect(elements.get("results-time")?.textContent).toBe("TIME: 1:05.2");
    expect(elements.get("results-par")?.textContent).toBe("PAR: 0:50.0");
    expect(elements.get("results-deaths")?.textContent).toBe("DEATHS: 2");
    expect(elements.get("results-stars")?.textContent).toBe("STARS: 2/3");
  });

  it("show without a finite roomNumber throws and leaves the shown card untouched (#39)", () => {
    const { doc, elements } = makeFakeDoc();
    const card = mountResults({ onPlayAgain: vi.fn() }, doc);
    card.show({ timeSeconds: 65.25, parSeconds: 45, deaths: 2, stars: 2, roomNumber: 3 });
    expect(() =>
      card.show({
        timeSeconds: 0,
        deaths: 0,
        stars: 0,
        roomNumber: 4,
      } as unknown as ResultsSnapshot),
    ).toThrow("results.show requires a finite parSeconds >= 0");
    expect(() =>
      card.show({ timeSeconds: 0, parSeconds: 45, deaths: 0, stars: 0, roomNumber: Number.NaN }),
    ).toThrow("results.show requires a finite roomNumber");
    expect(elements.get("results-title")?.textContent).toBe("ROOM 3 CLEAR");
    expect(elements.get("results-card")?.hasAttribute("hidden")).toBe(false);
    expect(elements.get("results-rank")?.textContent).toBe(
      "CERTIFIED DISASTER JR.",
    );
    expect(elements.get("results-time")?.textContent).toBe("TIME: 1:05.2");
    expect(elements.get("results-par")?.textContent).toBe("PAR: 0:45.0");
    expect(elements.get("results-deaths")?.textContent).toBe("DEATHS: 2");
    expect(elements.get("results-stars")?.textContent).toBe("STARS: 2/3");
  });

  it("show with an invalid parSeconds throws before any mutation (#120)", () => {
    const { doc, elements } = makeFakeDoc();
    const card = mountResults({ onPlayAgain: vi.fn() }, doc);
    card.show({ timeSeconds: 65.25, parSeconds: 45, deaths: 2, stars: 2, roomNumber: 3 });
    for (const parSeconds of [Number.NaN, -1, Number.POSITIVE_INFINITY]) {
      expect(() =>
        card.show({ timeSeconds: 0, parSeconds, deaths: 0, stars: 0, roomNumber: 9 }),
      ).toThrow("results.show requires a finite parSeconds >= 0");
    }
    expect(elements.get("results-title")?.textContent).toBe("ROOM 3 CLEAR");
    expect(elements.get("results-time")?.textContent).toBe("TIME: 1:05.2");
    expect(elements.get("results-par")?.textContent).toBe("PAR: 0:45.0");
    expect(elements.get("results-card")?.hasAttribute("hidden")).toBe(false);
  });

  it("play-again button still fires onPlayAgain", () => {
    const { doc, elements } = makeFakeDoc();
    const onPlayAgain = vi.fn();
    mountResults({ onPlayAgain }, doc);
    elements.get("results-restart")?.dispatch("click");
    expect(onPlayAgain).toHaveBeenCalledTimes(1);
  });
});
