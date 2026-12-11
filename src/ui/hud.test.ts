import { afterEach, describe, expect, it, vi } from "vitest";
import {
  deathsText,
  formatRunTime,
  mountHud,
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
  ];
  const elements = new Map<string, FakeElement>();
  for (const id of ids) elements.set(id, new FakeElement());
  elements.get("swap-banner")?.setAttribute("hidden", "");
  const doc = {
    getElementById: (id: string) => elements.get(id) ?? null,
  } as unknown as Document;
  return { doc, elements };
}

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

  it("banner stays visible at 1199ms and hides at 1200ms", () => {
    vi.useFakeTimers();
    const { doc, elements } = makeFakeDoc();
    const hud = mountHud(doc);
    hud.showSwapBanner();
    vi.advanceTimersByTime(1199);
    expect(hud.isSwapBannerVisible()).toBe(true);
    expect(elements.get("swap-banner")?.hasAttribute("hidden")).toBe(false);
    vi.advanceTimersByTime(1);
    expect(hud.isSwapBannerVisible()).toBe(false);
    expect(elements.get("swap-banner")?.hasAttribute("hidden")).toBe(true);
  });

  it("re-showing resets the hide timer", () => {
    vi.useFakeTimers();
    const { doc } = makeFakeDoc();
    const hud = mountHud(doc);
    hud.showSwapBanner();
    vi.advanceTimersByTime(1000);
    hud.showSwapBanner();
    vi.advanceTimersByTime(1000);
    expect(hud.isSwapBannerVisible()).toBe(true);
    vi.advanceTimersByTime(200);
    expect(hud.isSwapBannerVisible()).toBe(false);
  });

  it("hideSwapBanner hides immediately and clears the timer", () => {
    vi.useFakeTimers();
    const { doc, elements } = makeFakeDoc();
    const hud = mountHud(doc);
    hud.showSwapBanner();
    hud.hideSwapBanner();
    expect(hud.isSwapBannerVisible()).toBe(false);
    expect(elements.get("swap-banner")?.hasAttribute("hidden")).toBe(true);
    expect(elements.get("swap-banner")?.classList.contains("swap-banner-show")).toBe(false);
    vi.advanceTimersByTime(5000);
    expect(hud.isSwapBannerVisible()).toBe(false);
  });
});
