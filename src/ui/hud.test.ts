import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deathsText,
  formatRunTime,
  matchResultText,
  mountHud,
  parText,
  roundWinText,
  starsText,
  timeText,
  versusScoreText,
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
    expect(parText(0)).toBe("PAR: 0:00.0");
    expect(parText(45)).toBe("PAR: 0:45.0");
    expect(parText(65.25)).toBe("PAR: 1:05.2");
    expect(deathsText(0)).toBe("DEATHS: 0");
    expect(deathsText(2)).toBe("DEATHS: 2");
    expect(starsText(0)).toBe("STARS: 0/3");
    expect(starsText(2, 3)).toBe("STARS: 2/3");
  });
});

// --- Fake DOM (mirrors the mountAudioControls fake-doc pattern) -------------

class FakeElement {
  textContent = "";
  offsetWidth = 100;
  attributes = new Map<string, string>();
  classes = new Set<string>();
  classList = {
    add: (name: string) => {
      this.classes.add(name);
    },
    remove: (name: string) => {
      this.classes.delete(name);
    },
    contains: (name: string) => this.classes.has(name),
  };
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  removeAttribute(name: string): void {
    this.attributes.delete(name);
  }
  hasAttribute(name: string): boolean {
    return this.attributes.has(name);
  }
}

function makeFakeDoc() {
  const ids = [
    "hud-deaths",
    "hud-time",
    "hud-stars",
    "hud-room-name",
    "hud-steer",
    "hud-hop",
    "swap-banner",
    "hud-versus",
    "versus-banner",
    "versus-toggle",
  ];
  const elements = new Map<string, FakeElement>();
  for (const id of ids) elements.set(id, new FakeElement());
  elements.get("swap-banner")?.setAttribute("hidden", "");
  elements.get("versus-banner")?.setAttribute("hidden", "");
  elements.get("hud-versus")?.setAttribute("hidden", "");
  const doc = {
    getElementById: (id: string) => elements.get(id) ?? null,
  } as unknown as Document;
  return { doc, elements };
}

describe("versus HUD text (#15)", () => {
  it("formats score, round-win, and match-result strings", () => {
    expect(versusScoreText(1, 0, 2)).toBe("VERSUS · P1 1-0 P2 · ROUND 2");
    expect(roundWinText(1, 2, 1, 0)).toBe("ROUND 2: P1 WINS 1-0");
    const result = matchResultText(1, 3, 1);
    expect(result).toBe("P1 WINS 3-1");
    expect(result).toContain("P1 WINS");
    expect(result).toContain("3-");
    expect(matchResultText(2, 1, 3)).toBe("P2 WINS 1-3");
  });

  it("setVersusScore writes text and toggles visibility", () => {
    const { doc, elements } = makeFakeDoc();
    const hud = mountHud(doc);
    const el = elements.get("hud-versus")!;
    hud.setVersusScore(versusScoreText(2, 1, 3));
    expect(el.textContent).toBe("VERSUS · P1 2-1 P2 · ROUND 3");
    expect(el.hasAttribute("hidden")).toBe(false);
    hud.setVersusScore("");
    expect(el.hasAttribute("hidden")).toBe(true);
  });

  it("sticky banner survives, timed banner hides, toggle label flips", () => {
    vi.useFakeTimers();
    const { doc, elements } = makeFakeDoc();
    const hud = mountHud(doc);
    const banner = elements.get("versus-banner")!;
    hud.showVersusBanner(matchResultText(1, 3, 1), true);
    expect(banner.textContent).toBe("P1 WINS 3-1");
    expect(hud.isVersusBannerVisible()).toBe(true);
    vi.advanceTimersByTime(10000);
    expect(hud.isVersusBannerVisible()).toBe(true);
    expect(banner.hasAttribute("hidden")).toBe(false);
    hud.hideVersusBanner();
    expect(hud.isVersusBannerVisible()).toBe(false);
    hud.showVersusBanner(roundWinText(2, 1, 0, 1));
    vi.advanceTimersByTime(1999);
    expect(hud.isVersusBannerVisible()).toBe(true);
    vi.advanceTimersByTime(1);
    expect(hud.isVersusBannerVisible()).toBe(false);
    const toggle = elements.get("versus-toggle")!;
    hud.setVersusToggleLabel(true);
    expect(toggle.textContent).toBe("EXIT VERSUS");
    hud.setVersusToggleLabel(false);
    expect(toggle.textContent).toBe("VERSUS RACE");
  });
});

describe("mountHud role labels + swap banner", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("update writes steer/hop labels when provided", () => {
    const { doc, elements } = makeFakeDoc();
    const hud = mountHud(doc);
    hud.update({
      deaths: 1,
      timeSeconds: 2,
      stars: 0,
      steerLabel: "you = STEER (P2)",
      hopLabel: "you = HOP (P1)",
    });
    expect(elements.get("hud-steer")?.textContent).toBe("you = STEER (P2)");
    expect(elements.get("hud-hop")?.textContent).toBe("you = HOP (P1)");
  });

  it("showSwapBanner un-hides with exact SWAP! text and reports visible", () => {
    const { doc, elements } = makeFakeDoc();
    const hud = mountHud(doc);
    const banner = elements.get("swap-banner");
    expect(banner?.hasAttribute("hidden")).toBe(true);
    expect(hud.isSwapBannerVisible()).toBe(false);
    hud.showSwapBanner();
    expect(banner?.textContent).toBe("SWAP!");
    expect(banner?.hasAttribute("hidden")).toBe(false);
    expect(banner?.classList.contains("swap-banner-show")).toBe(true);
    expect(hud.isSwapBannerVisible()).toBe(true);
  });

  it("banner stays visible at 1.199s of ticks and hides past 1.2s", () => {
    const { doc, elements } = makeFakeDoc();
    const hud = mountHud(doc);
    hud.showSwapBanner();
    hud.tickSwapBanner(1.199);
    expect(hud.isSwapBannerVisible()).toBe(true);
    expect(elements.get("swap-banner")?.hasAttribute("hidden")).toBe(false);
    hud.tickSwapBanner(0.002);
    expect(hud.isSwapBannerVisible()).toBe(false);
    expect(elements.get("swap-banner")?.hasAttribute("hidden")).toBe(true);
  });

  it("pausing (no ticks) freezes the countdown and preserves the remainder", () => {
    const { doc } = makeFakeDoc();
    const hud = mountHud(doc);
    hud.showSwapBanner();
    hud.tickSwapBanner(0.7);
    // Paused: main stops calling tick, so wall-clock passage expires nothing.
    hud.tickSwapBanner(0.499);
    expect(hud.isSwapBannerVisible()).toBe(true);
    // Resume: only the ~0.5s remainder runs, not a fresh 1.2s window.
    hud.tickSwapBanner(0.002);
    expect(hud.isSwapBannerVisible()).toBe(false);
  });

  it("re-showing resets the accumulated time", () => {
    const { doc } = makeFakeDoc();
    const hud = mountHud(doc);
    hud.showSwapBanner();
    hud.tickSwapBanner(1.0);
    hud.showSwapBanner();
    hud.tickSwapBanner(1.0);
    expect(hud.isSwapBannerVisible()).toBe(true);
    hud.tickSwapBanner(0.21);
    expect(hud.isSwapBannerVisible()).toBe(false);
  });

  it("hideSwapBanner hides immediately, ticking while hidden is a no-op, and resets accumulation", () => {
    const { doc, elements } = makeFakeDoc();
    const hud = mountHud(doc);
    hud.showSwapBanner();
    hud.tickSwapBanner(1.0);
    hud.hideSwapBanner();
    expect(hud.isSwapBannerVisible()).toBe(false);
    expect(elements.get("swap-banner")?.hasAttribute("hidden")).toBe(true);
    expect(elements.get("swap-banner")?.classList.contains("swap-banner-show")).toBe(false);
    hud.tickSwapBanner(10);
    expect(hud.isSwapBannerVisible()).toBe(false);
    hud.showSwapBanner();
    hud.tickSwapBanner(1.19);
    expect(hud.isSwapBannerVisible()).toBe(true);
  });

  it("tickSwapBanner ignores zero, negative, and NaN deltas", () => {
    const { doc } = makeFakeDoc();
    const hud = mountHud(doc);
    hud.showSwapBanner();
    hud.tickSwapBanner(0);
    hud.tickSwapBanner(-1);
    hud.tickSwapBanner(NaN);
    expect(hud.isSwapBannerVisible()).toBe(true);
  });
});
