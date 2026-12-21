import { deathsText, parText, starsText, timeText } from "./hud";

/** Comedy rank by death count; every tier keeps the named string. */
export function rankForRun(deaths: number): string {
  if (deaths <= 0) return "CERTIFIED DISASTER";
  if (deaths <= 2) return "CERTIFIED DISASTER JR.";
  if (deaths <= 5) return "CERTIFIED DISASTER (MENTORING EDITION)";
  return "CERTIFIED DISASTER (REPEAT OFFENDER)";
}

export interface ResultsSnapshot {
  timeSeconds: number;
  /** Room par in seconds, shown as `PAR: m:ss.s` (#120). */
  parSeconds: number;
  deaths: number;
  stars: number;
  roomNumber: number;
}

export interface ResultsCard {
  show: (snapshot: ResultsSnapshot) => void;
  hide: () => void;
}

function requiredElement(doc: Document, id: string): HTMLElement {
  const element = doc.getElementById(id);
  if (!element) throw new Error(`results element missing: #${id}`);
  return element;
}

/** Wires the results card; numbers reuse the HUD helpers so they match. */
export function mountResults(
  callbacks: {
    onPlayAgain: () => void;
    onMap?: () => void;
  },
  doc: Document = document,
): ResultsCard {
  const panel = requiredElement(doc, "results-card");
  const titleElement = requiredElement(doc, "results-title");
  const rankElement = requiredElement(doc, "results-rank");
  const timeElement = requiredElement(doc, "results-time");
  const parElement = requiredElement(doc, "results-par");
  const deathsElement = requiredElement(doc, "results-deaths");
  const starsElement = requiredElement(doc, "results-stars");
  const playAgainButton = requiredElement(doc, "results-restart");
  const mapButton = requiredElement(doc, "results-map");

  // Keep hidden === empty so text-presence alone is a result signal (#29).
  const clearFields = (): void => {
    titleElement.textContent = "";
    rankElement.textContent = "";
    timeElement.textContent = "";
    parElement.textContent = "";
    deathsElement.textContent = "";
    starsElement.textContent = "";
  };
  clearFields();

  playAgainButton.addEventListener("click", callbacks.onPlayAgain);
  if (callbacks.onMap) {
    const onMap = callbacks.onMap;
    mapButton.addEventListener("click", () => onMap());
  }

  return {
    show({ timeSeconds, parSeconds, deaths, stars, roomNumber }: ResultsSnapshot) {
      if (!Number.isFinite(roomNumber)) {
        throw new Error("results.show requires a finite roomNumber");
      }
      if (!Number.isFinite(parSeconds) || parSeconds < 0) {
        throw new Error("results.show requires a finite parSeconds >= 0");
      }
      titleElement.textContent = `ROOM ${roomNumber} CLEAR`;
      rankElement.textContent = rankForRun(deaths);
      timeElement.textContent = timeText(timeSeconds);
      parElement.textContent = parText(parSeconds);
      deathsElement.textContent = deathsText(deaths);
      starsElement.textContent = starsText(stars);
      panel.removeAttribute("hidden");
      playAgainButton.focus();
    },
    hide() {
      clearFields();
      panel.setAttribute("hidden", "");
      if (panel.contains(doc.activeElement)) {
        (doc.activeElement as HTMLElement).blur();
      }
    },
  };
}
