import {
  MUTATOR_DEFS,
  createMutatorSettings,
  type MutatorDef,
  type MutatorId,
  type MutatorSettings,
} from "../mutators/mutators";

export type GameMode = "lobby" | "room" | "paused" | "results" | "map";

/** Esc/P cycles room <-> paused; lobby and results untouched; map -> lobby (#124). */
export function modeAfterPauseToggle(mode: GameMode): GameMode {
  switch (mode) {
    case "room":
      return "paused";
    case "paused":
      return "room";
    case "lobby":
      return "lobby";
    case "results":
      return "results";
    case "map":
      return "lobby";
  }
}

/** A claim in the lobby starts play; claims elsewhere change no mode. */
export function modeAfterClaim(mode: GameMode): GameMode {
  return mode === "lobby" ? "room" : mode;
}

/** EXIT VERSUS returns to the lobby (#125, §7.7); paused/results/map keep their own exits (toggle hidden there). */
export function modeAfterVersusExit(mode: GameMode): GameMode {
  return mode === "room" || mode === "lobby" ? "lobby" : mode;
}

/**
 * Modes that own Enter natively: a focused button keeps browser
 * activation instead of the start handler running (cf. Space, #28).
 * Results is included because `resetRun` hid/blurred the panel before
 * the focused button's click could fire (#54). Lobby is excluded on
 * purpose: Enter there is PRESS TO PLAY and must start play (#98).
 */
export function modeIgnoresStartKey(mode: GameMode): boolean {
  return mode === "paused" || mode === "results" || mode === "map";
}

/** Entry-button label: exact "Mutators" unlocked, lock text when locked. */
export function mutatorsEntryLabel(unlocked: boolean): string {
  return unlocked ? "Mutators" : "Mutators 🔒 LOCKED";
}

/** Toggle label: the exact def label unlocked, lock text appended when locked. */
export function mutatorToggleLabel(
  def: Pick<MutatorDef, "label"> | string,
  unlocked: boolean,
): string {
  const label = typeof def === "string" ? def : def.label;
  return unlocked ? label : `${label} 🔒 LOCKED`;
}

export interface PauseCallbacks {
  onResume: () => void;
  onRestart: () => void;
  onQuit: () => void;
  onMutatorToggle?: (id: MutatorId) => void;
}

export interface PauseMenu {
  setOpen: (open: boolean) => void;
  isOpen: () => boolean;
  setMutatorsUnlocked: (unlocked: boolean) => void;
  syncMutators: (settings: MutatorSettings) => void;
}

const MUTATOR_BUTTON_IDS: Record<MutatorId, string> = {
  lowGravity: "pause-mutator-low-gravity",
  slipperyFloor: "pause-mutator-slippery-floor",
  mirroredControls: "pause-mutator-mirrored-controls",
  giantHead: "pause-mutator-giant-head",
};

function requiredElement(id: string): HTMLElement {
  const element = document.getElementById(id);
  if (!element) throw new Error(`pause element missing: #${id}`);
  return element;
}

/**
 * Wires the pause panel buttons. The mutator entry and its four toggles
 * are always rendered: locked they stay disabled with lock text (the
 * map-tile pattern), unlocked the toggles carry their exact labels and
 * pressed state via `aria-pressed`.
 */
export function mountPause(callbacks: PauseCallbacks): PauseMenu {
  const panel = requiredElement("pause-menu");
  const resumeButton = requiredElement("pause-resume");
  const restartButton = requiredElement("pause-restart");
  const quitButton = requiredElement("pause-quit");
  const mutatorsButton = requiredElement(
    "pause-mutators",
  ) as HTMLButtonElement;
  const mutatorOptions = requiredElement("pause-mutator-options");
  const toggleButtons = new Map<MutatorId, HTMLButtonElement>();
  for (const def of MUTATOR_DEFS) {
    toggleButtons.set(
      def.id,
      requiredElement(MUTATOR_BUTTON_IDS[def.id]) as HTMLButtonElement,
    );
  }

  let open = false;
  let mutatorsUnlocked = false;
  let currentSettings: MutatorSettings = createMutatorSettings();

  const renderMutators = (): void => {
    mutatorsButton.disabled = !mutatorsUnlocked;
    mutatorsButton.textContent = mutatorsEntryLabel(mutatorsUnlocked);
    for (const def of MUTATOR_DEFS) {
      const button = toggleButtons.get(def.id);
      if (!button) continue;
      const enabled = mutatorsUnlocked && currentSettings[def.id] === true;
      button.disabled = !mutatorsUnlocked;
      button.textContent = mutatorToggleLabel(def, mutatorsUnlocked);
      button.setAttribute("aria-pressed", enabled ? "true" : "false");
      button.dataset.enabled = enabled ? "true" : "false";
    }
  };

  resumeButton.addEventListener("click", callbacks.onResume);
  restartButton.addEventListener("click", callbacks.onRestart);
  quitButton.addEventListener("click", callbacks.onQuit);
  // The toggles are already visible; the entry simply (re)shows them so
  // no discovery click is needed before a toggle can be found.
  mutatorsButton.addEventListener("click", () => {
    mutatorOptions.removeAttribute("hidden");
  });
  for (const def of MUTATOR_DEFS) {
    toggleButtons.get(def.id)?.addEventListener("click", () => {
      if (!mutatorsUnlocked) return;
      callbacks.onMutatorToggle?.(def.id);
    });
  }

  renderMutators();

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
    setMutatorsUnlocked(unlocked: boolean) {
      mutatorsUnlocked = unlocked === true;
      renderMutators();
    },
    syncMutators(settings: MutatorSettings) {
      const next = createMutatorSettings();
      for (const def of MUTATOR_DEFS) {
        next[def.id] = settings?.[def.id] === true;
      }
      currentSettings = next;
      renderMutators();
    },
  };
}
