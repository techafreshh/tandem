import { isMapOpenVisible, type CampaignMap } from "./map";
import type { GameMode } from "./pause";

/**
 * Which screen groups are visible in a mode (#99): exactly one screen's
 * UI at a time, so lobby chrome and the versus toggle can never cover
 * the pause/results/map panels. `#hud-versus` is room-only too, but its
 * final visibility also depends on its score text (see `mountScreens`).
 */
export interface ScreenVisibility {
  lobbyChrome: boolean;
  roomHud: boolean;
  versusToggle: boolean;
  mapOpen: boolean;
}

export function screenVisibilityForMode(mode: GameMode): ScreenVisibility {
  switch (mode) {
    case "lobby":
      return {
        lobbyChrome: true,
        roomHud: false,
        versusToggle: true,
        mapOpen: isMapOpenVisible(mode),
      };
    case "room":
      return {
        lobbyChrome: false,
        roomHud: true,
        versusToggle: true,
        mapOpen: isMapOpenVisible(mode),
      };
    case "paused":
    case "results":
    case "map":
      return {
        lobbyChrome: false,
        roomHud: false,
        versusToggle: false,
        mapOpen: isMapOpenVisible(mode),
      };
  }
}

export interface ScreenSyncOptions {
  soloBoth?: boolean;
}

export interface MountScreensOptions {
  map: CampaignMap;
  doc?: Document;
}

function requiredElement(doc: Document, id: string): HTMLElement {
  const element = doc.getElementById(id);
  if (!element) throw new Error(`screens element missing: #${id}`);
  return element;
}

/** Applies the visibility matrix for `mode`; call at every mode transition. */
export function mountScreens(
  options: MountScreensOptions,
): (mode: GameMode, syncOptions?: ScreenSyncOptions) => void {
  const doc = options.doc ?? document;
  const lobbyChrome = [
    requiredElement(doc, "title"),
    requiredElement(doc, "press-to-play"),
    requiredElement(doc, "cabinet-steer-wrap"),
    requiredElement(doc, "cabinet-hop-wrap"),
    requiredElement(doc, "hint"),
  ];
  const roomHud = [
    requiredElement(doc, "hud-stats"),
    requiredElement(doc, "hud-steer"),
    requiredElement(doc, "hud-hop"),
  ];
  const versusToggle = requiredElement(doc, "versus-toggle");
  const soloBoth = requiredElement(doc, "solo-both");
  // Optional like in mountHud: older fake docs may not ship it.
  const hudVersus = doc.getElementById("hud-versus");

  function setHidden(element: HTMLElement, hidden: boolean): void {
    if (hidden) {
      element.setAttribute("hidden", "");
      // A hidden focused button would swallow a later Space press.
      if (element.contains(doc.activeElement)) {
        (doc.activeElement as HTMLElement).blur();
      }
    } else {
      element.removeAttribute("hidden");
    }
  }

  return (mode, syncOptions) => {
    const vis = screenVisibilityForMode(mode);
    for (const element of lobbyChrome) setHidden(element, !vis.lobbyChrome);
    for (const element of roomHud) setHidden(element, !vis.roomHud);
    setHidden(versusToggle, !vis.versusToggle);
    setHidden(soloBoth, !(vis.lobbyChrome && syncOptions?.soloBoth === true));
    if (hudVersus) {
      // Inside the room hud.setVersusScore owns the toggle from text
      // emptiness; outside, force-hide so it cannot cover other screens.
      setHidden(hudVersus, !(mode === "room" && hudVersus.textContent));
    }
    options.map.setOpenButtonVisible(vis.mapOpen);
  };
}
