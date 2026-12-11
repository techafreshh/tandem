import { deathsText, starsText, timeText } from "./hud";

/** Comedy rank by death count; every tier keeps the named string. */
export function rankForRun(deaths: number): string {
  if (deaths <= 0) return "CERTIFIED DISASTER";
  if (deaths <= 2) return "CERTIFIED DISASTER JR.";
  if (deaths <= 5) return "CERTIFIED DISASTER (MENTORING EDITION)";
  return "CERTIFIED DISASTER (REPEAT OFFENDER)";
}

export interface ResultsSnapshot {
  timeSeconds: number;
  deaths: number;
  stars: number;
}

export interface ResultsCard {
  show: (snapshot: ResultsSnapshot) => void;
  hide: () => void;
}

function requiredElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`results element missing: #${id}`);
  return element;
}

/** Wires the results card; numbers reuse the HUD helpers so they match. */
export function mountResults(callbacks: {
  onPlayAgain: () => void;
}): ResultsCard {
  const panel = requiredElement("results-card");
  const rankElement = requiredElement("results-rank");
  const timeElement = requiredElement("results-time");
  const deathsElement = requiredElement("results-deaths");
  const starsElement = requiredElement("results-stars");
  const playAgainButton = requiredElement("results-restart");

  playAgainButton.addEventListener("click", callbacks.onPlayAgain);

  return {
    show({ timeSeconds, deaths, stars }: ResultsSnapshot) {
      rankElement.textContent = rankForRun(deaths);
      timeElement.textContent = timeText(timeSeconds);
      deathsElement.textContent = deathsText(deaths);
      starsElement.textContent = starsText(stars);
      panel.removeAttribute("hidden");
      playAgainButton.focus();
    },
    hide() {
      panel.setAttribute("hidden", "");
      if (panel.contains(document.activeElement)) {
        (document.activeElement as HTMLElement).blur();
      }
    },
  };
}
