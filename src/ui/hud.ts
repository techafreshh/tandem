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
}

export interface Hud {
  update: (snapshot: HudSnapshot) => void;
}

function requiredElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`hud element missing: #${id}`);
  return element;
}

function setTextIfChanged(element: HTMLElement, text: string): void {
  if (element.textContent !== text) element.textContent = text;
}

/** Wires the in-room HUD stats (deaths / timer / stars). */
export function mountHud(): Hud {
  const deathsElement = requiredElement("hud-deaths");
  const timeElement = requiredElement("hud-time");
  const starsElement = requiredElement("hud-stars");
  const roomNameElement = document.getElementById("hud-room-name");

  const hud: Hud = {
    update({ deaths, timeSeconds, stars, roomName }: HudSnapshot) {
      setTextIfChanged(deathsElement, deathsText(deaths));
      setTextIfChanged(timeElement, timeText(timeSeconds));
      setTextIfChanged(starsElement, starsText(stars));
      if (roomName !== undefined && roomNameElement) {
        setTextIfChanged(roomNameElement, roomName);
      }
    },
  };

  hud.update({ deaths: 0, timeSeconds: 0, stars: 0 });
  return hud;
}
