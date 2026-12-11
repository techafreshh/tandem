import { createBotObservation, type BotPartner } from "../bot/botPartner";
import { TUNING } from "../config/tuning";
import {
  combineRoleInputs,
  swapRoleAssignments,
  type RoleAssignments,
  type RoleSource,
} from "../input/roles";
import { mirroredAxis } from "../mutators/mutators";
import type { BodyState, RoleInput } from "../physics/body";
import {
  stepWorld,
  type StepWorldOptions,
  type WorldEvent,
  type WorldState,
} from "../physics/world";

/**
 * Shared co-op per-step harness (issue #55): the loop `animate()` in
 * `main.ts` runs every sim tick, extracted so tests and verification
 * exercise the same wiring instead of re-implementing it. One shared
 * observation per step, sampling STEER then HOP from it, death routing
 * to the bot partners, and swap exchanges — callers keep owning their
 * role sources (and rebuild them from `onSwap`, at the next-step
 * boundary, which is the earliest point a rebuild can matter).
 */

export interface CoopStepOptions {
  waypoints: readonly { x: number; y: number }[];
  dt?: number;
  /**
   * Mirrored Controls (#16): invert the sampled STEER axis once, whoever
   * owns the role, so axis fields report the direction actually
   * travelled. Defaults off.
   */
  mirrorSteerAxis?: boolean;
  worldOptions?: StepWorldOptions;
  /**
   * Called for each event in step order, before death routing / swap
   * exchange for that event. `botWillBark` is whether an active bot
   * partner will bark at a death this step (either role bot-owned).
   */
  onEvent?: (event: WorldEvent, info: { botWillBark: boolean }) => void;
  /**
   * Called after a swap has exchanged the assignments; rebuild role
   * sources here so the next step samples from the new owners.
   */
  onSwap?: (event: Extract<WorldEvent, { type: "swap" }>) => void;
}

export interface CoopStepArgs {
  world: WorldState;
  body: BodyState;
  assignments: RoleAssignments;
  steerSource: RoleSource;
  hopSource: RoleSource;
  steerPartner: BotPartner;
  hopPartner: BotPartner;
  options: CoopStepOptions;
}

export interface CoopStepResult {
  /** Effective STEER input (mirrored when `mirrorSteerAxis` is set). */
  steerInput: RoleInput;
  hopInput: RoleInput;
  /** The combined input actually stepped. */
  input: RoleInput;
  events: WorldEvent[];
  /** Whether a swap event fired (and exchanged assignments) this step. */
  swapped: boolean;
}

/**
 * Routes a death to the bot partners (#48): both active partners drop
 * their jump timers, but only the first barks — one bark per death, so
 * the bot bark is the sole speech queued. Returns true iff an active
 * bot partner handled (barked at) this death; false for non-death
 * events and human-only deaths.
 */
export function routeDeathToBotPartners(
  event: WorldEvent,
  assignments: RoleAssignments,
  steerPartner: BotPartner,
  hopPartner: BotPartner,
): boolean {
  if (event.type !== "death") return false;
  let barked = false;
  if (assignments.steer.kind === "bot") {
    steerPartner.handleWorldEvent(event);
    barked = true;
  }
  if (assignments.hop.kind === "bot") {
    if (barked) {
      hopPartner.clearJumpTimers();
    } else {
      hopPartner.handleWorldEvent(event);
      barked = true;
    }
  }
  return barked;
}

/**
 * One co-op sim step: build one observation, sample both role sources
 * from it (issue #12: sampled once per fixed step, so bot reaction
 * delay and wobble tick at SIM_DT, not at frame rate), combine, step
 * the world, then dispatch events in order — `onEvent`, death routing,
 * and swap exchange (+ `onSwap`).
 */
export function stepCoopWorld(args: CoopStepArgs): CoopStepResult {
  const { world, body, assignments, steerSource, hopSource } = args;
  const { steerPartner, hopPartner, options } = args;
  const dt = options.dt ?? TUNING.SIM_DT;

  const observation = createBotObservation(
    world,
    body,
    options.waypoints,
    dt,
  );
  const sampledSteer = steerSource.sample(observation);
  const hopInput = hopSource.sample(observation);
  const steerInput: RoleInput = options.mirrorSteerAxis
    ? { ...sampledSteer, axis: mirroredAxis(sampledSteer.axis, true) }
    : sampledSteer;
  const input = combineRoleInputs(steerInput, hopInput);
  const events = stepWorld(world, body, input, dt, options.worldOptions);

  // Invariant under a same-step swap (exchanging the two sources does
  // not change the OR), and a death and a swap never come from the same
  // stepWorld call — so computing this once is identical to per-event.
  const botWillBark =
    assignments.steer.kind === "bot" || assignments.hop.kind === "bot";
  let swapped = false;
  for (const event of events) {
    options.onEvent?.(event, { botWillBark });
    if (event.type === "death") {
      routeDeathToBotPartners(event, assignments, steerPartner, hopPartner);
    }
    if (event.type === "swap") {
      swapRoleAssignments(assignments);
      swapped = true;
      options.onSwap?.(event);
    }
  }

  return { steerInput, hopInput, input, events, swapped };
}
