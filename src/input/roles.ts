import type { BotObservation, BotPartner } from "../bot/botPartner";
import type { RoleInput } from "../physics/body";
import {
  consumeHopPressed,
  hopHeld,
  steerAxis,
  type KeyboardState,
} from "./keyboard";

export type { RoleInput };

export type RoleId = "steer" | "hop";
export type PlayerId = 1 | 2;
export type InputSourceKind = "human" | "bot" | "script";

export const INPUT_SOURCE_KINDS: readonly InputSourceKind[] = [
  "human",
  "bot",
  "script",
];

/**
 * Who drives a role (PRD §10 seam). The `bot` kind delegates to an
 * injected bot partner when one is wired (see createRoleSource);
 * `script` walks `frames` through a (possibly injected) `ScriptPlayback`.
 */
export type InputSource =
  | { kind: "human"; player: PlayerId }
  | { kind: "bot" }
  | { kind: "script"; frames: RoleInput[] };

export interface RoleAssignments {
  steer: InputSource;
  hop: InputSource;
  soloBoth: boolean;
}

const IDLE: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };

export function createRoleAssignments(): RoleAssignments {
  return { steer: { kind: "bot" }, hop: { kind: "bot" }, soloBoth: false };
}

/** Solo-both means one player owns both roles, however they got there. */
function recomputeSoloBoth(assignments: RoleAssignments): void {
  const { steer, hop } = assignments;
  assignments.soloBoth =
    steer.kind === "human" &&
    hop.kind === "human" &&
    steer.player === hop.player;
}

/**
 * Claims an unclaimed (bot) role for a human. Repeat claims are no-ops.
 * Press order encodes party intent on a shared keyboard: a STEER claim
 * always assigns P1, while a HOP claim assigns P1 when STEER is already
 * human P1 (the same person continuing, so A then Space is solo-both
 * P1/P1) and P2 otherwise (Space then A is 2P, and reclaiming HOP after
 * a swap that left P2 on STEER is solo-both P2/P2).
 */
export function claimRole(
  assignments: RoleAssignments,
  role: RoleId,
): InputSource {
  const current = assignments[role];
  if (current.kind === "human") {
    recomputeSoloBoth(assignments);
    return current;
  }

  if (role === "steer") {
    assignments.steer = { kind: "human", player: 1 };
  } else {
    const steer = assignments.steer;
    assignments.hop = {
      kind: "human",
      player: steer.kind === "human" && steer.player === 1 ? 1 : 2,
    };
  }
  recomputeSoloBoth(assignments);
  return assignments[role];
}

/** Deep-enough copy: sources are flat, except script frame arrays. */
function cloneInputSource(source: InputSource): InputSource {
  return source.kind === "script"
    ? { kind: "script", frames: source.frames.map((frame) => ({ ...frame })) }
    : { ...source };
}

export function cloneRoleAssignments(
  assignments: RoleAssignments,
): RoleAssignments {
  return {
    steer: cloneInputSource(assignments.steer),
    hop: cloneInputSource(assignments.hop),
    soloBoth: assignments.soloBoth,
  };
}

/**
 * Claims a role and snapshots `baseline` (the restart owners) only when
 * the claim actually changed that role's owner. Every keydown during play
 * routes here, and a role that is already human is a no-op claim —
 * refreshing the baseline then would bake post-swap owners into it.
 */
export function claimRoleWithBaseline(
  assignments: RoleAssignments,
  role: RoleId,
  baseline: RoleAssignments,
): RoleAssignments {
  const before = assignments[role];
  const beforePlayer = before.kind === "human" ? before.player : null;
  claimRole(assignments, role);
  const after = assignments[role];
  const afterPlayer = after.kind === "human" ? after.player : null;
  if (before.kind === after.kind && beforePlayer === afterPlayer) {
    return baseline;
  }
  return cloneRoleAssignments(assignments);
}

/**
 * Exchanges STEER/HOP ownership mid-run (issue #11): the InputSource objects
 * swap roles, so who drives each role changes while the physical keymap
 * for STEER/HOP (sampled by role in createRoleSource) stays put.
 */
export function swapRoleAssignments(
  assignments: RoleAssignments,
): RoleAssignments {
  const steer = cloneInputSource(assignments.hop);
  const hop = cloneInputSource(assignments.steer);
  assignments.steer = steer;
  assignments.hop = hop;
  recomputeSoloBoth(assignments);
  return assignments;
}

export type PartyComposition = "solo-both" | "2p" | "solo+bot" | "bot-both";

/**
 * Party composition derived from role owners (issue #13), never from the
 * stored `soloBoth` flag: both roles human under one player is solo-both,
 * human under two players is 2P, exactly one human role is solo+bot, and
 * no human role (bot or script) is bot-both.
 */
export function compositionFor(
  assignments: RoleAssignments,
): PartyComposition {
  const { steer, hop } = assignments;
  if (steer.kind === "human" && hop.kind === "human") {
    return steer.player === hop.player ? "solo-both" : "2p";
  }
  if (steer.kind === "human" || hop.kind === "human") return "solo+bot";
  return "bot-both";
}

/** Short owner tag for HUD/state surfaces: `P1` / `P2` / `BOT` / `SCRIPT`. */
export function sourceOwnerLabel(source: InputSource): string {
  if (source.kind === "human") return `P${source.player}`;
  return source.kind === "bot" ? "BOT" : "SCRIPT";
}

export interface RoleSource {
  kind: InputSourceKind;
  role: RoleId;
  sample: (observation?: BotObservation) => RoleInput;
}

/**
 * Long-lived script playback state, owned by the caller like
 * `BotPartner`: hold one playback per role across role-source rebuilds
 * (claims/swaps) so playback continues instead of restarting, and call
 * `reset()` only when a restart is intended. Frames are snapshotted at
 * construction and every `sample()` returns a fresh copy, so neither
 * the caller's array nor a consumer mutating a sampled frame can affect
 * playback.
 */
export interface ScriptPlayback {
  readonly index: number;
  sample: () => RoleInput;
  reset: () => void;
}

export function createScriptPlayback(
  frames: readonly RoleInput[],
): ScriptPlayback {
  const snapshot = frames.map((frame) => ({ ...frame }));
  let index = 0;
  return {
    get index() {
      return index;
    },
    sample: () =>
      index < snapshot.length ? { ...snapshot[index++] } : { ...IDLE },
    reset: () => {
      index = 0;
    },
  };
}

/** Builds the sampler that drives one role from its input source. */
export function createRoleSource(
  role: RoleId,
  source: InputSource,
  keyboard?: KeyboardState,
  botPartner?: BotPartner,
  scriptPlayback?: ScriptPlayback,
): RoleSource {
  if (source.kind === "human" && !keyboard) {
    throw new Error(
      `createRoleSource: human source for ${role} (P${source.player}) requires a KeyboardState`,
    );
  }

  if (source.kind === "script") {
    const playback = scriptPlayback ?? createScriptPlayback(source.frames);
    return {
      kind: "script",
      role,
      sample: () => playback.sample(),
    };
  }

  if (source.kind === "human" && keyboard) {
    if (role === "steer") {
      return {
        kind: "human",
        role,
        sample: () => ({
          axis: steerAxis(keyboard),
          jumpHeld: false,
          jumpPressed: false,
        }),
      };
    }
    return {
      kind: "human",
      role,
      sample: () => ({
        axis: 0,
        jumpHeld: hopHeld(keyboard),
        jumpPressed: consumeHopPressed(keyboard),
      }),
    };
  }

  if (source.kind === "bot" && botPartner) {
    return {
      kind: "bot",
      role,
      sample: (observation?: BotObservation) =>
        observation ? botPartner.sample(observation) : { ...IDLE },
    };
  }

  // Bot without a partner: idle.
  return { kind: source.kind, role, sample: () => ({ ...IDLE }) };
}

/** Merges the two role samplers into the single input the body consumes. */
export function combineRoleInputs(steer: RoleInput, hop: RoleInput): RoleInput {
  return {
    axis: steer.axis,
    jumpHeld: hop.jumpHeld,
    jumpPressed: hop.jumpPressed,
  };
}

/**
 * Takes the jump edge out of a sampled input for one debug snapshot:
 * returns the edge value and a copy with `jumpPressed` cleared (the
 * source input is never mutated; an already-clear input is returned
 * as-is). Consumers that poll faster than the 60 Hz sim step — e.g.
 * `__tandem.getState()` at high display rates — therefore see each
 * edge in exactly one snapshot instead of `true` until the next step.
 */
export function consumeJumpPressed(input: RoleInput): {
  jumpPressed: boolean;
  input: RoleInput;
} {
  if (!input.jumpPressed) return { jumpPressed: false, input };
  return { jumpPressed: true, input: { ...input, jumpPressed: false } };
}
