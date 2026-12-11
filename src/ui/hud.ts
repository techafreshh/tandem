import { TUNING } from "../config/tuning";

export const ROOM_STAR_TOTAL = 3;

/** Floor to tenths as `m:ss.s` (minutes unpadded, seconds zero-padded). */
export function formatRunTime(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const tenths = Math.floor(clamped * 10);
  const minutes = Math.floor(tenths / 600);
  const remainder = tenths % 600;
  const secs = Math.floor(remainder / 10);
  const tenth = remainder % 10;
  return `${minutes}:${String(secs).padStart(2, "0")}.${tenth}`;
}

export function timeText(seconds: number): string {
  return `TIME: ${formatRunTime(seconds)}`;
}

export function deathsText(deaths: number): string {
  return `DEATHS: ${deaths}`;
}

export function starsText(
  stars: number,
  total: number = ROOM_STAR_TOTAL,
): string {
  return `STARS: ${stars}/${total}`;
}

export interface HudSnapshot {
  deaths: number;
  timeSeconds: number;
  stars: number;
  /** Display name of the loaded room; rendered when provided. */
  roomName?: string;
  /** Owner labels for the STEER/HOP role readouts; rendered when provided. */
  steerLabel?: string;
  hopLabel?: string;
}

export interface Hud {
  update: (snapshot: HudSnapshot) => void;
  showSwapBanner: () => void;
  hideSwapBanner: () => void;
  isSwapBannerVisible: () => boolean;
}

function requiredElement(doc: Document, id: string): HTMLElement {
  const element = doc.getElementById(id);
  if (!element) throw new Error(`hud element missing: #${id}`);
  return element;
}

function setTextIfChanged(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** Wires the in-room HUD stats (deaths / timer / stars) + swap banner. */
export function mountHud(doc: Document = document): Hud {
  const deathsElement = requiredElement(doc, "hud-deaths");
  const timeElement = requiredElement(doc, "hud-time");
  const starsElement = requiredElement(doc, "hud-stars");
  const roomNameElement = doc.getElementById("hud-room-name");
  const steerElement = doc.getElementById("hud-steer");
  const hopElement = doc.getElementById("hud-hop");
  const swapBanner = requiredElement(doc, "swap-banner");

  let swapTimer: ReturnType<typeof setTimeout> | null = null;
  let swapVisible = false;

  const hud: Hud = {
    update({ deaths, timeSeconds, stars, roomName, steerLabel, hopLabel }: HudSnapshot) {
      setTextIfChanged(deathsElement, deathsText(deaths));
      setTextIfChanged(timeElement, timeText(timeSeconds));
      setTextIfChanged(starsElement, starsText(stars));
      if (roomName !== undefined && roomNameElement) {
        setTextIfChanged(roomNameElement, roomName);
      }
      if (steerLabel !== undefined && steerElement) {
        setTextIfChanged(steerElement, steerLabel);
      }
      if (hopLabel !== undefined && hopElement) {
        setTextIfChanged(hopElement, hopLabel);
      }
    },
    showSwapBanner() {
      swapBanner.textContent = "SWAP!";
      swapBanner.removeAttribute("hidden");
      // Restart the pop animation on re-show.
      swapBanner.classList.remove("swap-banner-show");
      void swapBanner.offsetWidth;
      swapBanner.classList.add("swap-banner-show");
      if (swapTimer !== null) clearTimeout(swapTimer);
      swapVisible = true;
      swapTimer = setTimeout(() => hud.hideSwapBanner(), TUNING.SWAP_BANNER_TIME * 1000);
    },
    hideSwapBanner() {
      if (swapTimer !== null) {
        clearTimeout(swapTimer);
        swapTimer = null;
      }
      swapVisible = false;
      swapBanner.setAttribute("hidden", "");
      swapBanner.classList.remove("swap-banner-show");
    },
    isSwapBannerVisible() {
      return swapVisible;
    },
  };

  hud.update({ deaths: 0, timeSeconds: 0, stars: 0 });
  return hud;
}
