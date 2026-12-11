import { TUNING } from "../config/tuning";

/**
 * Party mutator vocabulary (issue #16): the four post-campaign toggles
 * offered from the pause menu. Pure data/helpers only — the save layer
 * owns the unlock flag, physics owns the per-step options, and main
 * owns the session toggles. Active settings are session-only flavour:
 * they are never persisted into `tandem.v1`.
 */

export type MutatorId =
  | "lowGravity"
  | "slipperyFloor"
  | "mirroredControls"
  | "giantHead";

export interface MutatorSettings {
  lowGravity: boolean;
  slipperyFloor: boolean;
  mirroredControls: boolean;
  giantHead: boolean;
}

export interface MutatorDef {
  id: MutatorId;
  label: string;
}

export const MUTATOR_DEFS: readonly MutatorDef[] = [
  { id: "lowGravity", label: "Low Gravity" },
  { id: "slipperyFloor", label: "Slippery Floor" },
  { id: "mirroredControls", label: "Mirrored Controls" },
  { id: "giantHead", label: "Giant Head" },
];

export function createMutatorSettings(): MutatorSettings {
  return {
    lowGravity: false,
    slipperyFloor: false,
    mirroredControls: false,
    giantHead: false,
  };
}

/**
 * Resolves an id, its kebab-case form, or its display label (any case)
 * to a MutatorId; anything else resolves to null. Runtime callers such
 * as the `__tandem` debug surface may hand us untyped strings.
 */
export function resolveMutatorId(candidate: unknown): MutatorId | null {
  if (typeof candidate !== "string") return null;
  const normalized = candidate.trim().toLowerCase();
  for (const def of MUTATOR_DEFS) {
    const kebab = def.id.replace(/[A-Z]/g, (ch) => `-${ch.toLowerCase()}`);
    if (
      normalized === def.id.toLowerCase() ||
      normalized === kebab ||
      normalized === def.label.toLowerCase()
    ) {
      return def.id;
    }
  }
  return null;
}

export function toggleMutator(
  settings: MutatorSettings,
  id: MutatorId | string,
): MutatorSettings {
  const resolved = resolveMutatorId(id) ?? (id as MutatorId);
  const next = createMutatorSettings();
  for (const def of MUTATOR_DEFS) {
    next[def.id] = settings?.[def.id] === true;
  }
  if (resolveMutatorId(resolved) !== null) {
    next[resolved] = !next[resolved];
  }
  return next;
}

export function setMutatorEnabled(
  settings: MutatorSettings,
  id: MutatorId | string,
  enabled: boolean,
): MutatorSettings {
  const resolved = resolveMutatorId(id) ?? (id as MutatorId);
  const next = createMutatorSettings();
  for (const def of MUTATOR_DEFS) {
    next[def.id] = settings?.[def.id] === true;
  }
  if (resolveMutatorId(resolved) !== null) {
    next[resolved] = enabled === true;
  }
  return next;
}

export function hasAnyMutator(settings: MutatorSettings): boolean {
  return MUTATOR_DEFS.some((def) => settings?.[def.id] === true);
}

/** Gravity multiplier for a settings object (or a bare lowGravity flag). */
export function gravityMultiplierFor(
  settings: MutatorSettings | boolean,
): number {
  const enabled =
    typeof settings === "boolean" ? settings : settings?.lowGravity === true;
  return enabled ? TUNING.MUTATOR_LOW_GRAVITY_MULTIPLIER : 1;
}

/** Inverts the STEER axis when enabled; 0 and disabled pass through. */
export function mirroredAxis(
  axis: -1 | 0 | 1,
  enabled: boolean,
): -1 | 0 | 1 {
  if (!enabled || axis === 0) return axis;
  return axis === 1 ? -1 : 1;
}
