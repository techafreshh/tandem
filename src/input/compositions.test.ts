import { describe, expect, it } from "vitest";
import { createBotObservation, createBotPartner } from "../bot/botPartner";
import { TUNING } from "../config/tuning";
import {
  createBodyState,
  resetBodyForRestart,
  type BodyState,
} from "../physics/body";
import { createWorldState, stepWorld } from "../physics/world";
import { ROOM_DEFS, worldDefForRoom } from "../rooms/roomDefs";
import {
  createKeyboardState,
  keyDownState,
  keyUpState,
} from "./keyboard";
import {
  claimRole,
  combineRoleInputs,
  compositionFor,
  createRoleAssignments,
  createRoleSource,
  type RoleAssignments,
  type RoleId,
  type RoleSource,
} from "./roles";

/**
 * Issue #13: every party composition completes Room 1 through the same
 * per-step loop `main.ts` runs — both roles sampled via
 * `createRoleSource`, human roles driven by a real `KeyboardState`, bot
 * roles by a `createBotPartner`, deaths routed to bot partners only.
 */

const DT = TUNING.SIM_DT;
const room1 = ROOM_DEFS[0];
/** Grounded body-centre x where the scripted human HOP presses Space. */
const HOP_APPROACH_X = -1.0;
const HOP_HOLD_STEPS = 20;
const MAX_STEPS = 3600;

interface CompositionRun {
  body: BodyState;
  assignments: RoleAssignments;
  steerSource: RoleSource;
  hopSource: RoleSource;
  steps: number;
}

function runComposition(claims: readonly RoleId[]): CompositionRun {
  const assignments = createRoleAssignments();
  for (const role of claims) claimRole(assignments, role);

  const keyboard = createKeyboardState();
  const humanSteer = assignments.steer.kind === "human";
  const humanHop = assignments.hop.kind === "human";
  if (humanSteer) keyDownState(keyboard, { code: "KeyD" });

  const steerPartner = createBotPartner("steer");
  const hopPartner = createBotPartner("hop");
  const steerSource = createRoleSource(
    "steer",
    assignments.steer,
    keyboard,
    steerPartner,
  );
  const hopSource = createRoleSource(
    "hop",
    assignments.hop,
    keyboard,
    hopPartner,
  );

  const world = createWorldState(worldDefForRoom(room1));
  const body = createBodyState();
  resetBodyForRestart(body, world.def.spawn);

  let spaceDown = false;
  let spacePressStep = -1;
  let steps = 0;
  for (let step = 0; step < MAX_STEPS && !body.clear; step++) {
    steps = step + 1;

    // Scripted human HOP: press Space at the gap approach, hold briefly,
    // release, and retry on every later grounded sample past the threshold.
    if (humanHop) {
      if (spaceDown && step - spacePressStep >= HOP_HOLD_STEPS) {
        keyUpState(keyboard, { code: "Space" });
        spaceDown = false;
      }
      if (!spaceDown && body.grounded && body.x >= HOP_APPROACH_X) {
        keyDownState(keyboard, { code: "Space" });
        spaceDown = true;
        spacePressStep = step;
      }
    }

    const observation = createBotObservation(
      world,
      body,
      room1.botWaypoints,
      DT,
    );
    const input = combineRoleInputs(
      steerSource.sample(observation),
      hopSource.sample(observation),
    );
    const events = stepWorld(world, body, input, DT);
    for (const event of events) {
      if (event.type !== "death") continue;
      // Mirror main.ts: the first active bot partner barks, the second
      // only drops its jump timers.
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
        }
      }
    }
  }

  return { body, assignments, steerSource, hopSource, steps };
}

describe("party compositions complete Room 1 (issue #13)", () => {
  it("solo-both: A then Space claims, one human drives both roles to the door", () => {
    const run = runComposition(["steer", "hop"]);
    expect(run.assignments.soloBoth).toBe(true);
    expect(compositionFor(run.assignments)).toBe("solo-both");
    expect(run.steerSource.kind).toBe("human");
    expect(run.hopSource.kind).toBe("human");
    expect(run.body.clear).toBe(true);
    expect(run.steps).toBeLessThanOrEqual(MAX_STEPS);
  });

  it("solo+bot with human STEER: bot HOP partner completes Room 1", () => {
    const run = runComposition(["steer"]);
    expect(compositionFor(run.assignments)).toBe("solo+bot");
    expect(run.steerSource.kind).toBe("human");
    expect(run.hopSource.kind).toBe("bot");
    expect(run.body.clear).toBe(true);
    expect(run.steps).toBeLessThanOrEqual(MAX_STEPS);
  });

  it("solo+bot with human HOP: bot STEER partner completes Room 1", () => {
    const run = runComposition(["hop"]);
    expect(compositionFor(run.assignments)).toBe("solo+bot");
    expect(run.steerSource.kind).toBe("bot");
    expect(run.hopSource.kind).toBe("human");
    expect(run.body.clear).toBe(true);
    expect(run.steps).toBeLessThanOrEqual(MAX_STEPS);
  });

  it("2P: Space then A claims, both roles human (bot fills neither)", () => {
    const run = runComposition(["hop", "steer"]);
    expect(compositionFor(run.assignments)).toBe("2p");
    expect(run.assignments.soloBoth).toBe(false);
    expect(run.steerSource.kind).toBe("human");
    expect(run.hopSource.kind).toBe("human");
    expect(run.body.clear).toBe(true);
    expect(run.steps).toBeLessThanOrEqual(MAX_STEPS);
  });
});
