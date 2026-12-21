import { CAMPAIGN_ROOMS, type CampaignRoomDef } from "../rooms/roomDefs";
import type { SaveV1 } from "../save/save";
import { formatRunTime, parText } from "./hud";
import type { GameMode } from "./pause";

export interface MapTile {
  roomIndex: number;
  roomNumber: number;
  name: string;
  stars: number;
  bestTime: number | null;
  /** Room par in seconds, shown on the tile (#120). */
  parSeconds: number;
  locked: boolean;
}

export interface MapCallbacks {
  onStartRoom: (roomIndex: number) => void;
  onToggleMap: () => void;
}

export interface CampaignMap {
  show: (save: SaveV1) => void;
  hide: () => void;
  isOpen: () => boolean;
  setOpenButtonVisible: (visible: boolean) => void;
}

/**
 * Lobby/map-only visibility for the "Campaign map" button (#38):
 * visible on the map screen or in the lobby (#98); hidden in
 * pause, results, and in-run play.
 */
export function isMapOpenVisible(mode: GameMode): boolean {
  return mode === "lobby" || mode === "map";
}

function clampStars(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.min(3, Math.max(0, Math.round(value)));
}

function validBestTime(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0
    ? value
    : null;
}

/**
 * Unlock state is derived from saved progress, never stored: room 0 is
 * always open; room i opens once room i-1 was cleared (a best time was
 * recorded or at least one star was earned).
 */
export function isRoomUnlocked(save: SaveV1, roomIndex: number): boolean {
  if (!Number.isInteger(roomIndex)) return false;
  if (roomIndex < 0 || roomIndex >= CAMPAIGN_ROOMS.length) return false;
  if (roomIndex === 0) return true;
  const previousStars = save?.stars?.[roomIndex - 1];
  if (typeof previousStars === "number" && Number.isFinite(previousStars) && previousStars > 0) {
    return true;
  }
  return validBestTime(save?.bestTimes?.[roomIndex - 1]) !== null;
}

export function buildMapTiles(
  save: SaveV1,
  rooms: readonly CampaignRoomDef[] = CAMPAIGN_ROOMS,
): MapTile[] {
  return rooms.map((room) => ({
    roomIndex: room.index,
    roomNumber: room.index + 1,
    name: room.name,
    stars: clampStars(save?.stars?.[room.index]),
    bestTime: validBestTime(save?.bestTimes?.[room.index]),
    parSeconds: room.parSeconds,
    locked: !isRoomUnlocked(save, room.index),
  }));
}

export function starGlyphs(stars: number): string {
  const earned = clampStars(stars);
  return "★".repeat(earned) + "☆".repeat(3 - earned);
}

export function formatBestTime(bestTime: number | null | undefined): string {
  const valid = validBestTime(bestTime);
  return valid === null ? "--:--" : formatRunTime(valid);
}

export function tileAriaLabel(tile: MapTile): string {
  const base = `Room ${tile.roomNumber}: ${tile.name}, ${tile.stars} of 3 stars, best time ${formatBestTime(tile.bestTime)}, par ${formatRunTime(tile.parSeconds)}`;
  return tile.locked ? `${base}, locked` : base;
}

function requiredElement(doc: Document, id: string): HTMLElement {
  const element = doc.getElementById(id);
  if (!element) throw new Error(`map element missing: #${id}`);
  return element;
}

function textSpan(doc: Document, className: string, text: string): HTMLSpanElement {
  const span = doc.createElement("span");
  span.className = className;
  span.textContent = text;
  return span;
}

/** Wires the campaign map panel and the lobby "Campaign map" button. */
export function mountMap(
  callbacks: MapCallbacks,
  doc: Document = document,
): CampaignMap {
  const panel = requiredElement(doc, "campaign-map");
  const tilesContainer = requiredElement(doc, "campaign-map-tiles");
  const openButton = requiredElement(doc, "map-open");

  openButton.addEventListener("click", () => {
    // A hidden button must not discard a run via a stale/programmatic click (#38).
    // The button toggles: main decides open (lobby) vs close to lobby (map) by mode (#124).
    if (openButton.hasAttribute("hidden")) return;
    callbacks.onToggleMap();
  });

  let open = false;

  return {
    show(save: SaveV1) {
      const tiles = buildMapTiles(save);
      tilesContainer.replaceChildren();
      let firstUnlocked: HTMLButtonElement | null = null;

      for (const tile of tiles) {
        const button = doc.createElement("button");
        button.type = "button";
        button.className = tile.locked ? "map-tile is-locked" : "map-tile";
        button.dataset.roomIndex = String(tile.roomIndex);
        button.setAttribute("aria-label", tileAriaLabel(tile));
        if (tile.locked) button.disabled = true;

        const parts: Array<HTMLSpanElement> = [
          textSpan(doc, "map-tile-number", String(tile.roomNumber)),
          textSpan(doc, "map-tile-name", tile.name),
          textSpan(doc, "map-tile-stars", starGlyphs(tile.stars)),
          textSpan(doc, "map-tile-time", formatBestTime(tile.bestTime)),
          textSpan(doc, "map-tile-par", parText(tile.parSeconds)),
        ];
        if (tile.locked) {
          parts.push(textSpan(doc, "map-tile-lock", "🔒 LOCKED"));
        }
        parts.forEach((span, index) => {
          if (index > 0) button.appendChild(doc.createTextNode(" "));
          button.appendChild(span);
        });

        button.addEventListener("click", () => {
          if (tile.locked) return;
          callbacks.onStartRoom(tile.roomIndex);
        });

        tilesContainer.appendChild(button);
        if (!tile.locked && firstUnlocked === null) firstUnlocked = button;
      }

      panel.removeAttribute("hidden");
      open = true;
      firstUnlocked?.focus();
    },
    hide() {
      open = false;
      panel.setAttribute("hidden", "");
      // A hidden focused button would swallow a later Space jump press.
      if (panel.contains(doc.activeElement)) {
        (doc.activeElement as HTMLElement).blur();
      }
    },
    isOpen: () => open,
    setOpenButtonVisible(visible: boolean) {
      if (visible) {
        // Showing never steals focus.
        openButton.removeAttribute("hidden");
      } else {
        openButton.setAttribute("hidden", "");
        // A hidden focused button would swallow a later Space jump press.
        if (doc.activeElement === openButton) {
          openButton.blur();
        }
      }
    },
  };
}
