export type GameMode = "room" | "paused" | "results" | "map";

/** Esc/P cycles room <-> paused; results and map are left alone. */
export function modeAfterPauseToggle(mode: GameMode): GameMode {
  switch (mode) {
    case "room":
      return "paused";
    case "paused":
      return "room";
    case "results":
      return "results";
    case "map":
      return "map";
  }
}

export interface PauseCallbacks {
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
}

export interface PauseMenu {
  setOpen: (open: boolean) => void;
  isOpen: () => boolean;
}

function requiredElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`pause element missing: #${id}`);
  return element;
}

/** Wires the pause panel buttons; Mutators stays disabled with no handler. */
export function mountPause(callbacks: PauseCallbacks): PauseMenu {
  const panel = requiredElement("pause-menu");
  const resumeButton = requiredElement("pause-resume");
  const restartButton = requiredElement("pause-restart");
  const quitButton = requiredElement("pause-quit");

  resumeButton.addEventListener("click", callbacks.onResume);
  restartButton.addEventListener("click", callbacks.onRestart);
  quitButton.addEventListener("click", callbacks.onQuit);

  let open = false;

  return {
    setOpen(next: boolean) {
      open = next;
      if (next) {
        panel.removeAttribute("hidden");
        resumeButton.focus();
      } else {
        panel.setAttribute("hidden", "");
        // A hidden focused button would swallow a later Space jump press.
        if (panel.contains(document.activeElement)) {
          (document.activeElement as HTMLElement).blur();
        }
      }
    },
    isOpen: () => open,
  };
}
