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

/** Room par line for the results card and map tiles (#120). */
export function parText(seconds: number): string {
  return `PAR: ${formatRunTime(seconds)}`;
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

/** Versus score line (#15), always P1-first: `VERSUS · P1 1-0 P2 · ROUND 2`. */
export function versusScoreText(p1: number, p2: number, round: number): string {
  return `VERSUS · P1 ${p1}-${p2} P2 · ROUND ${round}`;
}

/** Match result line (#15): `P1 WINS 3-1` (P2 wins read `P2 WINS 1-3`). */
export function matchResultText(
  winner: 1 | 2,
  p1: number,
  p2: number,
): string {
  return `P${winner} WINS ${p1}-${p2}`;
}

/** Single-round banner line (#15): `ROUND 2: P1 WINS 1-0`. */
export function roundWinText(
  player: 1 | 2,
  round: number,
  p1: number,
  p2: number,
): string {
  return `ROUND ${round}: P${player} WINS ${p1}-${p2}`;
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
  /** Advances the swap banner's hide countdown by unpaused frame seconds. */
  tickSwapBanner: (deltaSeconds: number) => void;
  hideSwapBanner: () => void;
  isSwapBannerVisible: () => boolean;
  /** Versus score line text; empty hides the element. */
  setVersusScore: (text: string) => void;
  /** Versus banner; sticky banners (match result) never auto-hide. */
  showVersusBanner: (text: string, sticky?: boolean) => void;
  hideVersusBanner: () => void;
  isVersusBannerVisible: () => boolean;
  /** Flips the lobby toggle between `VERSUS RACE` and `EXIT VERSUS`. */
  setVersusToggleLabel: (active: boolean) => void;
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
  // Versus elements are optional here so older fake docs keep mounting;
  // the real page always ships them.
  const versusElement = doc.getElementById("hud-versus");
  const versusBanner = doc.getElementById("versus-banner");
  const versusToggleElement = doc.getElementById("versus-toggle");

  let swapElapsedSeconds = 0;
  let swapVisible = false;
  let versusTimer: ReturnType<typeof setTimeout> | null = null;
  let versusVisible = false;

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
      swapElapsedSeconds = 0;
      swapVisible = true;
    },
    tickSwapBanner(deltaSeconds: number) {
      if (!swapVisible || !(deltaSeconds > 0)) return;
      swapElapsedSeconds += deltaSeconds;
      if (swapElapsedSeconds >= TUNING.SWAP_BANNER_TIME) {
        hud.hideSwapBanner();
      }
    },
    hideSwapBanner() {
      swapElapsedSeconds = 0;
      swapVisible = false;
      swapBanner.setAttribute("hidden", "");
      swapBanner.classList.remove("swap-banner-show");
    },
    isSwapBannerVisible() {
      return swapVisible;
    },
    setVersusScore(text: string) {
      if (!versusElement) return;
      setTextIfChanged(versusElement, text);
      if (text) {
        versusElement.removeAttribute("hidden");
      } else {
        versusElement.setAttribute("hidden", "");
      }
    },
    showVersusBanner(text: string, sticky = false) {
      if (!versusBanner) return;
      versusBanner.textContent = text;
      versusBanner.removeAttribute("hidden");
      versusBanner.classList.remove("versus-banner-show");
      void versusBanner.offsetWidth;
      versusBanner.classList.add("versus-banner-show");
      if (versusTimer !== null) clearTimeout(versusTimer);
      versusVisible = true;
      // Sticky (match-result) banners stay until explicitly hidden.
      versusTimer = sticky
        ? null
        : setTimeout(
            () => hud.hideVersusBanner(),
            TUNING.VERSUS_BANNER_TIME * 1000,
          );
    },
    hideVersusBanner() {
      if (versusTimer !== null) {
        clearTimeout(versusTimer);
        versusTimer = null;
      }
      versusVisible = false;
      if (!versusBanner) return;
      versusBanner.setAttribute("hidden", "");
      versusBanner.classList.remove("versus-banner-show");
    },
    isVersusBannerVisible() {
      return versusVisible;
    },
    setVersusToggleLabel(active: boolean) {
      if (!versusToggleElement) return;
      setTextIfChanged(
        versusToggleElement,
        active ? "EXIT VERSUS" : "VERSUS RACE",
      );
      versusToggleElement.setAttribute("aria-pressed", String(active));
    },
  };

  hud.update({ deaths: 0, timeSeconds: 0, stars: 0 });
  return hud;
}
