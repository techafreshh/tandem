import { describe, expect, it, vi } from "vitest";
import { TUNING } from "../config/tuning";
import {
  createBodyState,
  resetBodyForRestart,
  type BodyState,
} from "../physics/body";
import { createWorldState, stepWorld, type WorldEvent } from "../physics/world";
import { ROOM_DEFS, worldDefForRoom } from "../rooms/roomDefs";
import { createBotObservation, createBotPartner, mulberry32 } from "./botPartner";

const DT = TUNING.SIM_DT;
const room1 = ROOM_DEFS[0];
const room3 = ROOM_DEFS[2];

function room1Setup(): { world: ReturnType<typeof createWorldState>; body: BodyState } {
  const world = createWorldState(worldDefForRoom(room1));
  const body = createBodyState();
  resetBodyForRestart(body, world.def.spawn);
  return { world, body };
}

function observe(
  world: ReturnType<typeof createWorldState>,
  body: BodyState,
) {
  return createBotObservation(world, body, room1.botWaypoints, DT);
}

function room3Setup(): { world: ReturnType<typeof createWorldState>; body: BodyState } {
  const world = createWorldState(worldDefForRoom(room3));
  const body = createBodyState();
  resetBodyForRestart(body, world.def.spawn);
  return { world, body };
}

function observeRoom3(
  world: ReturnType<typeof createWorldState>,
  body: BodyState,
) {
  return createBotObservation(world, body, room3.botWaypoints, DT);
}

describe("mulberry32", () => {
  it("is deterministic for a fixed seed and stays in [0, 1)", () => {
    const a = mulberry32(1337);
    const b = mulberry32(1337);
    for (let i = 0; i < 20; i++) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe("STEER bot partner", () => {
  it("heads east from spawn and never emits jump fields", () => {
    const { world, body } = room1Setup();
    const steer = createBotPartner("steer");
    const first = steer.sample(observe(world, body));
    expect(first.axis).toBe(1);
    expect(first.jumpHeld).toBe(false);
    expect(first.jumpPressed).toBe(false);
  });

  it("corrects west when placed east of the final waypoint", () => {
    const { world, body } = room1Setup();
    const finalWaypoint = room1.botWaypoints[room1.botWaypoints.length - 1];
    body.x = finalWaypoint.x + 1;
    body.y = 0.45;
    body.grounded = true;
    const steer = createBotPartner("steer");
    const axes = new Set<number>();
    for (let step = 0; step < 180; step++) {
      axes.add(steer.sample(observe(world, body)).axis);
    }
    expect(axes.has(-1)).toBe(true);
    expect(axes.has(1)).toBe(false);
  });

  it("wobbles near a ledge: axis is not perfectly constant over 5 s", () => {
    const { world, body } = room1Setup();
    // Grounded just west of Room 1's gap ledge (support ends at x=0.5),
    // away from any waypoint target.
    body.x = -0.4;
    body.y = 0.45;
    body.grounded = true;
    const steer = createBotPartner("steer");
    const axes = new Set<number>();
    for (let step = 0; step < 5 * 60; step++) {
      axes.add(steer.sample(observe(world, body)).axis);
    }
    expect(axes.size).toBeGreaterThanOrEqual(2);
    expect(axes.has(0) || axes.has(-1)).toBe(true);
  });

  it("holds axis 0 during a spring rise toward an overhead ledge (Room 3)", () => {
    const { world, body } = room3Setup();
    // Right-spring launch point: rising at spring velocity under the
    // right ledge's west face, aiming for its top.
    body.x = 3.55;
    body.y = 0.59;
    body.vy = TUNING.SPRING_VELOCITY;
    body.grounded = false;
    const steer = createBotPartner("steer");
    expect(steer.sample(observeRoom3(world, body)).axis).toBe(0);

    // Negative control: an ordinary jump velocity must not latch.
    body.vy = 13.8;
    const jumpSteer = createBotPartner("steer");
    expect(jumpSteer.sample(observeRoom3(world, body)).axis).toBe(1);

    // Negative control: spring velocity while grounded at open sky
    // must not hold either (grounding clears the latch).
    body.x = 1.0;
    body.y = 0.45;
    body.vy = TUNING.SPRING_VELOCITY;
    body.grounded = true;
    const groundedSteer = createBotPartner("steer");
    expect(groundedSteer.sample(observeRoom3(world, body)).axis).toBe(1);
  });

  it("both-bot run clears Room 3 Springs within 60 s sim time", () => {
    const { world, body } = room3Setup();
    const steer = createBotPartner("steer");
    const hop = createBotPartner("hop");
    let steps = 0;
    for (let step = 0; step < 3600 && !body.clear; step++) {
      steps = step + 1;
      const observation = observeRoom3(world, body);
      const steerInput = steer.sample(observation);
      const hopInput = hop.sample(observation);
      const events = stepWorld(
        world,
        body,
        {
          axis: steerInput.axis,
          jumpHeld: hopInput.jumpHeld,
          jumpPressed: hopInput.jumpPressed,
        },
        DT,
      );
      for (const event of events) {
        if (event.type === "death") {
          steer.handleWorldEvent(event);
          hop.clearJumpTimers();
        }
      }
    }
    expect(body.clear).toBe(true);
    expect(steps).toBeLessThanOrEqual(3600);
  });
});

describe("HOP bot partner", () => {
  it("never emits an axis", () => {
    const { world, body } = room1Setup();
    const hop = createBotPartner("hop");
    for (let step = 0; step < 60; step++) {
      expect(hop.sample(observe(world, body)).axis).toBe(0);
    }
  });

  it("jumps with a human-scale reaction delay and completes Room 1", () => {
    const { world, body } = room1Setup();
    const hop = createBotPartner("hop");
    const constantSteer = { axis: 1 } as const;
    // Sensor trigger point: the body centre position where the leading
    // edge plus lookahead first reaches Room 1's gap edge (x=0.5).
    const triggerX =
      0.5 - TUNING.BODY_HALF_W - TUNING.BOT_LOOKAHEAD_TILES;

    let triggerStep: number | null = null;
    let jumpStep: number | null = null;
    let steps = 0;
    for (let step = 0; step < 3600 && !body.clear; step++) {
      steps = step + 1;
      const wasGrounded = body.grounded;
      const xBefore = body.x;
      const hopInput = hop.sample(observe(world, body));
      if (
        triggerStep === null &&
        wasGrounded &&
        xBefore >= triggerX &&
        jumpStep === null
      ) {
        triggerStep = step;
      }
      const events = stepWorld(
        world,
        body,
        {
          axis: constantSteer.axis,
          jumpHeld: hopInput.jumpHeld,
          jumpPressed: hopInput.jumpPressed,
        },
        DT,
      );
      for (const event of events) {
        if (event.type === "death") hop.handleWorldEvent(event);
      }
      if (triggerStep !== null && jumpStep === null && body.vy > 0) {
        jumpStep = step;
      }
    }

    expect(triggerStep).not.toBeNull();
    expect(jumpStep).not.toBeNull();
    const delay = ((jumpStep as number) - (triggerStep as number)) * DT;
    expect(delay).toBeGreaterThanOrEqual(0.12);
    expect(delay).toBeLessThanOrEqual(0.25);
    expect(body.clear).toBe(true);
    expect(steps).toBeLessThanOrEqual(3600);
  });

  it("retries the gap when a short first jump lands before it and steering resumes", () => {
    const { world, body } = room1Setup();
    const hop = createBotPartner("hop");
    let axis: -1 | 0 | 1 = 1;
    let releaseSteer = false;
    let airborneAfterJump = false;
    let landingStep: number | null = null;
    let landingX = Number.NaN;
    let secondJumpStep: number | null = null;

    for (let step = 0; step < 3600 && !body.clear; step++) {
      if (releaseSteer) axis = 0;
      if (airborneAfterJump && body.grounded && landingStep === null) {
        landingStep = step;
        landingX = body.x;
        axis = 1;
        releaseSteer = false;
      }
      if (!body.grounded && landingStep === null && releaseSteer) {
        airborneAfterJump = true;
      }
      const hopInput = hop.sample(observe(world, body));
      if (hopInput.jumpPressed && landingStep === null) {
        releaseSteer = true;
      }
      const events = stepWorld(
        world,
        body,
        { axis, jumpHeld: hopInput.jumpHeld, jumpPressed: hopInput.jumpPressed },
        DT,
      );
      for (const event of events) {
        if (event.type === "death") hop.handleWorldEvent(event);
      }
      if (
        landingStep !== null &&
        secondJumpStep === null &&
        step > landingStep &&
        body.vy > 0
      ) {
        secondJumpStep = step;
      }
    }

    expect(landingStep).not.toBeNull();
    // The short (steer-released) jump lands back west of the gap edge.
    expect(landingX).toBeLessThan(0.5);
    expect(secondJumpStep).not.toBeNull();
    const delay = ((secondJumpStep as number) - (landingStep as number)) * DT;
    expect(delay).toBeGreaterThanOrEqual(0.12);
    expect(delay).toBeLessThanOrEqual(0.25);
    expect(body.clear).toBe(true);
  });

  it("both-bot run also completes Room 1 within 60 s sim time", () => {
    const { world, body } = room1Setup();
    const steer = createBotPartner("steer");
    const hop = createBotPartner("hop");
    let steps = 0;
    for (let step = 0; step < 3600 && !body.clear; step++) {
      steps = step + 1;
      const observation = observe(world, body);
      const steerInput = steer.sample(observation);
      const hopInput = hop.sample(observation);
      const events = stepWorld(
        world,
        body,
        {
          axis: steerInput.axis,
          jumpHeld: hopInput.jumpHeld,
          jumpPressed: hopInput.jumpPressed,
        },
        DT,
      );
      for (const event of events) {
        if (event.type === "death") {
          // Mirror main.ts both-bot routing: one bark, timers cleared
          // on both partners.
          steer.handleWorldEvent(event);
          hop.clearJumpTimers();
        }
      }
    }
    expect(body.clear).toBe(true);
    expect(steps).toBeLessThanOrEqual(3600);
  });

  it("both-bot death: exactly one bark and the HOP pending jump is cleared", () => {
    const { world, body } = room1Setup();
    const steerBark = vi.fn();
    const hopBark = vi.fn();
    const steer = createBotPartner("steer", { onBark: steerBark });
    const hop = createBotPartner("hop", { onBark: hopBark });

    // Schedule a HOP jump: grounded just inside the gap sensor window.
    body.x = -1.6;
    body.y = 0.45;
    body.grounded = true;
    body.vx = 8;
    expect(hop.sample(observe(world, body)).jumpPressed).toBe(false);

    const death: WorldEvent = {
      type: "death",
      cause: "fall",
      x: 0,
      y: 0,
      deaths: 1,
      respawnX: -6,
      respawnY: 0.45,
    };
    // Route exactly as main.ts does when both roles are bot.
    steer.handleWorldEvent(death);
    hop.clearJumpTimers();
    expect(steerBark).toHaveBeenCalledTimes(1);
    expect(hopBark).not.toHaveBeenCalled();

    // At spawn the cleared pending jump must never fire.
    body.x = world.def.spawn.x;
    body.y = world.def.spawn.y;
    body.vx = 0;
    body.vy = 0;
    body.grounded = true;
    for (let step = 0; step < 60; step++) {
      const input = hop.sample(observe(world, body));
      expect(input.jumpPressed).toBe(false);
      expect(input.jumpHeld).toBe(false);
      stepWorld(world, body, { axis: 0, jumpHeld: false, jumpPressed: false }, DT);
    }

    // The sensor is rearmed: back at the gap window a fresh jump is
    // scheduled and fires inside the reaction band.
    body.x = -1.6;
    body.y = 0.45;
    body.grounded = true;
    let jumpStep: number | null = null;
    for (let step = 0; step < 60 && jumpStep === null; step++) {
      const input = hop.sample(observe(world, body));
      stepWorld(
        world,
        body,
        { axis: 1, jumpHeld: input.jumpHeld, jumpPressed: input.jumpPressed },
        DT,
      );
      if (input.jumpPressed) jumpStep = step;
    }
    expect(jumpStep).not.toBeNull();
    const delay = (jumpStep as number) * DT;
    expect(delay).toBeGreaterThanOrEqual(0.12);
    expect(delay).toBeLessThanOrEqual(0.25);
    expect(body.vy).toBeGreaterThan(0);
  });

  it("barks exactly once per death event and ignores splat/respawn", () => {
    const onBark = vi.fn();
    const hop = createBotPartner("hop", { onBark });
    const death: WorldEvent = {
      type: "death",
      cause: "fall",
      x: 0,
      y: 0,
      deaths: 1,
      respawnX: -6,
      respawnY: 0.45,
    };
    hop.handleWorldEvent({ type: "splat", cause: "fall", x: 0, y: 0, deaths: 1 });
    hop.handleWorldEvent({ type: "respawn", x: -6, y: 0.45, cause: "fall" });
    expect(onBark).not.toHaveBeenCalled();
    hop.handleWorldEvent(death);
    expect(onBark).toHaveBeenCalledTimes(1);
    expect(["OUCH!", "SPLAT!", "MY BAD!"]).toContain(onBark.mock.calls[0][0]);
  });

  it("death rearms the sensor: a respawn at the gap window jumps again in-band", () => {
    const { world, body } = room1Setup();
    const hop = createBotPartner("hop");
    body.x = -1.6;
    body.y = 0.45;
    body.grounded = true;
    body.vx = 8;
    // Schedule (disarming the sensor), then die before the jump fires.
    hop.sample(observe(world, body));
    hop.handleWorldEvent({
      type: "death",
      cause: "fall",
      x: 0,
      y: 0,
      deaths: 1,
      respawnX: -1.6,
      respawnY: 0.45,
    });

    let jumpStep: number | null = null;
    for (let step = 0; step < 60 && jumpStep === null; step++) {
      const input = hop.sample(observe(world, body));
      stepWorld(
        world,
        body,
        { axis: 1, jumpHeld: input.jumpHeld, jumpPressed: input.jumpPressed },
        DT,
      );
      if (input.jumpPressed) jumpStep = step;
    }
    expect(jumpStep).not.toBeNull();
    const delay = (jumpStep as number) * DT;
    expect(delay).toBeGreaterThanOrEqual(0.12);
    expect(delay).toBeLessThanOrEqual(0.25);
  });

  it("reset restores spawn-heading behaviour", () => {
    const { world, body } = room1Setup();
    const steer = createBotPartner("steer");
    body.x = 3;
    steer.sample(observe(world, body));
    expect(steer.waypointIndex).toBeGreaterThan(0);
    steer.reset();
    expect(steer.clock).toBe(0);
    expect(steer.waypointIndex).toBe(0);
    body.x = world.def.spawn.x;
    body.y = world.def.spawn.y;
    expect(steer.sample(observe(world, body)).axis).toBe(1);
  });
});
