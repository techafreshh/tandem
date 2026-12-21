import { describe, expect, it } from "vitest";
import { createBotPartner } from "../bot/botPartner";
import {
  createBodyState,
  resetBodyForRestart,
  type BodyState,
} from "../physics/body";
import { createWorldState } from "../physics/world";
import { TUNING } from "../config/tuning";
import { ROOM_DEFS, worldDefForRoom } from "../rooms/roomDefs";
import { stepCoopWorld } from "../sim/coopStep";
import {
  createKeyboardState,
  keyDownState,
  keyUpState,
} from "./keyboard";
import {
  claimRole,
  cloneRoleAssignments,
  compositionFor,
  createRoleAssignments,
  createRoleSource,
  type RoleAssignments,
  type RoleId,
  type RoleSource,
} from "./roles";

/**
 * Issue #13: every party composition completes Room 1 through the
 * shared `stepCoopWorld` harness `main.ts` runs (#55) — both roles
 * sampled via `createRoleSource`, human roles driven by a real
 * `KeyboardState`, bot roles by a `createBotPartner`, deaths routed
 * to bot partners only.
 */

const room1 = ROOM_DEFS[0];
/** Tiles ahead of the body the scripted human HOP probes for support. */
const HOP_LOOKAHEAD_TILES = 1.0;
const HOP_HOLD_STEPS = 20;
const MAX_STEPS = 7200;

interface CompositionRun {
  body: BodyState;
  assignments: RoleAssignments;
  steerSource: RoleSource;
  hopSource: RoleSource;
  steps: number;
}

function runComposition(
  claims: readonly RoleId[],
  seeded?: RoleAssignments,
): CompositionRun {
  const assignments = seeded
    ? cloneRoleAssignments(seeded)
    : createRoleAssignments();
  for (const role of claims) claimRole(assignments, role);

  const keyboard = createKeyboardState();
  const humanSteer = assignments.steer.kind === "human";
  const humanHop = assignments.hop.kind === "human";
  if (humanSteer) keyDownState(keyboard, { code: "KeyD" });

  const steerPartner = createBotPartner("steer");
  const hopPartner = createBotPartner("hop");
  let steerSource = createRoleSource(
    "steer",
    assignments.steer,
    keyboard,
    steerPartner,
  );
  let hopSource = createRoleSource(
    "hop",
    assignments.hop,
    keyboard,
    hopPartner,
  );
  const rebuildSources = (): void => {
    steerSource = createRoleSource(
      "steer",
      assignments.steer,
      keyboard,
      steerPartner,
    );
    hopSource = createRoleSource(
      "hop",
      assignments.hop,
      keyboard,
      hopPartner,
    );
  };

  const world = createWorldState(worldDefForRoom(room1));
  const body = createBodyState();
  resetBodyForRestart(body, world.def.spawn);

  let spaceDown = false;
  let spacePressStep = -1;
  let steps = 0;
  for (let step = 0; step < MAX_STEPS && !body.clear; step++) {
    steps = step + 1;

    // Scripted human HOP: press Space when grounded with no support
    // just ahead of the feet (ledge-aware, any gap on the course),
    // hold briefly, then release until the next unsupported sample.
    if (humanHop) {
      if (spaceDown && step - spacePressStep >= HOP_HOLD_STEPS) {
        keyUpState(keyboard, { code: "Space" });
        spaceDown = false;
      }
      const probeX = body.x + HOP_LOOKAHEAD_TILES;
      const probeY = body.y - TUNING.BODY_HALF_H - 0.05;
      const supportedAhead = world.def.platforms.some(
        (platform) =>
          probeX >= platform.rect.minX &&
          probeX <= platform.rect.maxX &&
          probeY >= platform.rect.minY &&
          probeY <= platform.rect.maxY,
      );
      if (!spaceDown && body.grounded && !supportedAhead) {
        keyDownState(keyboard, { code: "Space" });
        spaceDown = true;
        spacePressStep = step;
      }
    }

    stepCoopWorld({
      world,
      body,
      assignments,
      steerSource,
      hopSource,
      steerPartner,
      hopPartner,
      options: {
        waypoints: room1.botWaypoints,
        onSwap: () => rebuildSources(),
      },
    });
  }

  return { body, assignments, steerSource, hopSource, steps };
}

describe("party compositions complete Room 1 (issue #13)", () => {
  it("solo-both: seeded P1/P1 assignment, one human drives both roles to the door", () => {
    const run = runComposition([], {
      steer: { kind: "human", player: 1 },
      hop: { kind: "human", player: 1 },
      soloBoth: true,
    });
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

  it("2P: A then Space claims, both roles human (bot fills neither)", () => {
    const run = runComposition(["steer", "hop"]);
    expect(compositionFor(run.assignments)).toBe("2p");
    expect(run.assignments.soloBoth).toBe(false);
    expect(run.steerSource.kind).toBe("human");
    expect(run.hopSource.kind).toBe("human");
    expect(run.body.clear).toBe(true);
    expect(run.steps).toBeLessThanOrEqual(MAX_STEPS);
  });
});
