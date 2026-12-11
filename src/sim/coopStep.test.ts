import { describe, expect, it, vi } from "vitest";
import type { BotObservation, BotPartner } from "../bot/botPartner";
import {
  createBodyState,
  resetBodyForRestart,
  type BodyState,
  type RoleInput,
} from "../physics/body";
import {
  createWorldState,
  type WorldEvent,
  type WorldState,
} from "../physics/world";
import { ROOM_DEFS, worldDefForRoom } from "../rooms/roomDefs";
import type {
  RoleAssignments,
  RoleSource,
} from "../input/roles";
import { routeDeathToBotPartners, stepCoopWorld } from "./coopStep";

const room1 = ROOM_DEFS[0];
const swapRoom = ROOM_DEFS[6];

const IDLE: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };

const deathEvent: WorldEvent = {
  type: "death",
  cause: "fall",
  x: 0,
  y: 0,
  deaths: 1,
  respawnX: -6,
  respawnY: 0.45,
};

function fakePartner(role: "steer" | "hop"): BotPartner {
  return {
    role,
    waypointIndex: 0,
    clock: 0,
    sample: vi.fn(() => IDLE),
    handleWorldEvent: vi.fn(),
    clearJumpTimers: vi.fn(),
    reset: vi.fn(),
  } satisfies BotPartner;
}

function roomSetup(room: (typeof ROOM_DEFS)[number]): {
  world: WorldState;
  body: BodyState;
} {
  const world = createWorldState(worldDefForRoom(room));
  const body = createBodyState();
  resetBodyForRestart(body, world.def.spawn);
  return { world, body };
}

function fakeSource(
  role: "steer" | "hop",
  kind: RoleSource["kind"],
  input: RoleInput,
): RoleSource {
  return {
    kind,
    role,
    sample: vi.fn(() => input),
  } satisfies RoleSource;
}

function assignments(
  steer: RoleAssignments["steer"],
  hop: RoleAssignments["hop"],
): RoleAssignments {
  return { steer, hop, soloBoth: false };
}

describe("routeDeathToBotPartners", () => {
  it("both bot: STEER barks, HOP only drops its jump timers", () => {
    const steerPartner = fakePartner("steer");
    const hopPartner = fakePartner("hop");
    const handled = routeDeathToBotPartners(
      deathEvent,
      assignments({ kind: "bot" }, { kind: "bot" }),
      steerPartner,
      hopPartner,
    );
    expect(handled).toBe(true);
    expect(steerPartner.handleWorldEvent).toHaveBeenCalledTimes(1);
    expect(steerPartner.handleWorldEvent).toHaveBeenCalledWith(deathEvent);
    expect(steerPartner.clearJumpTimers).not.toHaveBeenCalled();
    expect(hopPartner.clearJumpTimers).toHaveBeenCalledTimes(1);
    expect(hopPartner.handleWorldEvent).not.toHaveBeenCalled();
  });

  it("HOP-only bot: HOP handles the death", () => {
    const steerPartner = fakePartner("steer");
    const hopPartner = fakePartner("hop");
    const handled = routeDeathToBotPartners(
      deathEvent,
      assignments({ kind: "human", player: 1 }, { kind: "bot" }),
      steerPartner,
      hopPartner,
    );
    expect(handled).toBe(true);
    expect(hopPartner.handleWorldEvent).toHaveBeenCalledTimes(1);
    expect(hopPartner.handleWorldEvent).toHaveBeenCalledWith(deathEvent);
    expect(steerPartner.handleWorldEvent).not.toHaveBeenCalled();
    expect(hopPartner.clearJumpTimers).not.toHaveBeenCalled();
  });

  it("STEER-only bot: STEER handles the death", () => {
    const steerPartner = fakePartner("steer");
    const hopPartner = fakePartner("hop");
    const handled = routeDeathToBotPartners(
      deathEvent,
      assignments({ kind: "bot" }, { kind: "human", player: 2 }),
      steerPartner,
      hopPartner,
    );
    expect(handled).toBe(true);
    expect(steerPartner.handleWorldEvent).toHaveBeenCalledTimes(1);
    expect(steerPartner.handleWorldEvent).toHaveBeenCalledWith(deathEvent);
    expect(hopPartner.handleWorldEvent).not.toHaveBeenCalled();
    expect(hopPartner.clearJumpTimers).not.toHaveBeenCalled();
  });

  it("both human: neither partner is called", () => {
    const steerPartner = fakePartner("steer");
    const hopPartner = fakePartner("hop");
    const handled = routeDeathToBotPartners(
      deathEvent,
      assignments({ kind: "human", player: 1 }, { kind: "human", player: 2 }),
      steerPartner,
      hopPartner,
    );
    expect(handled).toBe(false);
    expect(steerPartner.handleWorldEvent).not.toHaveBeenCalled();
    expect(steerPartner.clearJumpTimers).not.toHaveBeenCalled();
    expect(hopPartner.handleWorldEvent).not.toHaveBeenCalled();
    expect(hopPartner.clearJumpTimers).not.toHaveBeenCalled();
  });

  it("non-death event with both bot: no calls, returns false", () => {
    const steerPartner = fakePartner("steer");
    const hopPartner = fakePartner("hop");
    const starEvent: WorldEvent = {
      type: "star",
      starId: "s1",
      x: 0,
      y: 0,
      stars: 1,
    };
    const handled = routeDeathToBotPartners(
      starEvent,
      assignments({ kind: "bot" }, { kind: "bot" }),
      steerPartner,
      hopPartner,
    );
    expect(handled).toBe(false);
    expect(steerPartner.handleWorldEvent).not.toHaveBeenCalled();
    expect(steerPartner.clearJumpTimers).not.toHaveBeenCalled();
    expect(hopPartner.handleWorldEvent).not.toHaveBeenCalled();
    expect(hopPartner.clearJumpTimers).not.toHaveBeenCalled();
  });
});

describe("stepCoopWorld", () => {
  it("samples both sources from the identical shared observation and steps the body", () => {
    const { world, body } = roomSetup(room1);
    const steerInput: RoleInput = {
      axis: 1,
      jumpHeld: false,
      jumpPressed: false,
    };
    const hopInput: RoleInput = {
      axis: 0,
      jumpHeld: true,
      jumpPressed: true,
    };
    const steerSource = fakeSource("steer", "bot", steerInput);
    const hopSource = fakeSource("hop", "bot", hopInput);

    const result = stepCoopWorld({
      world,
      body,
      assignments: assignments({ kind: "bot" }, { kind: "bot" }),
      steerSource,
      hopSource,
      steerPartner: fakePartner("steer"),
      hopPartner: fakePartner("hop"),
      options: { waypoints: room1.botWaypoints },
    });

    const steerObs = vi.mocked(steerSource.sample).mock.calls[0]?.[0] as
      | BotObservation
      | undefined;
    const hopObs = vi.mocked(hopSource.sample).mock.calls[0]?.[0] as
      | BotObservation
      | undefined;
    expect(steerObs).toBeDefined();
    expect(hopObs).toBe(steerObs);
    expect(result.steerInput).toEqual(steerInput);
    expect(result.hopInput).toEqual(hopInput);
    expect(result.input).toEqual({
      axis: 1,
      jumpHeld: true,
      jumpPressed: true,
    });
    expect(body.stepCount).toBe(1);
    expect(result.swapped).toBe(false);
  });

  it("mirrors the STEER axis when mirrorSteerAxis is set, and passes through otherwise", () => {
    const steerInput: RoleInput = {
      axis: 1,
      jumpHeld: false,
      jumpPressed: false,
    };
    const hopInput: RoleInput = {
      axis: 0,
      jumpHeld: false,
      jumpPressed: false,
    };

    const mirroredSetup = roomSetup(room1);
    const mirrored = stepCoopWorld({
      world: mirroredSetup.world,
      body: mirroredSetup.body,
      assignments: assignments({ kind: "bot" }, { kind: "bot" }),
      steerSource: fakeSource("steer", "bot", steerInput),
      hopSource: fakeSource("hop", "bot", hopInput),
      steerPartner: fakePartner("steer"),
      hopPartner: fakePartner("hop"),
      options: { waypoints: room1.botWaypoints, mirrorSteerAxis: true },
    });
    expect(mirrored.steerInput.axis).toBe(-1);
    expect(mirrored.input.axis).toBe(-1);

    const plainSetup = roomSetup(room1);
    const plain = stepCoopWorld({
      world: plainSetup.world,
      body: plainSetup.body,
      assignments: assignments({ kind: "bot" }, { kind: "bot" }),
      steerSource: fakeSource("steer", "bot", steerInput),
      hopSource: fakeSource("hop", "bot", hopInput),
      steerPartner: fakePartner("steer"),
      hopPartner: fakePartner("hop"),
      options: { waypoints: room1.botWaypoints },
    });
    expect(plain.steerInput.axis).toBe(1);
    expect(plain.input.axis).toBe(1);
  });

  it("exchanges assignments on swap, firing onEvent before onSwap with botWillBark true", () => {
    const { world, body } = roomSetup(swapRoom);
    body.x = 0.5;
    const current = assignments(
      { kind: "bot" },
      { kind: "human", player: 2 },
    );
    const order: string[] = [];
    let steerKindAtSwap: RoleAssignments["steer"]["kind"] | undefined;
    let botWillBarkSeen: boolean | undefined;

    const result = stepCoopWorld({
      world,
      body,
      assignments: current,
      steerSource: fakeSource("steer", "bot", IDLE),
      hopSource: fakeSource("hop", "human", IDLE),
      steerPartner: fakePartner("steer"),
      hopPartner: fakePartner("hop"),
      options: {
        waypoints: swapRoom.botWaypoints,
        onEvent: (event, info) => {
          order.push(`event:${event.type}`);
          if (event.type === "swap") botWillBarkSeen = info.botWillBark;
        },
        onSwap: () => {
          order.push("swap");
          steerKindAtSwap = current.steer.kind;
        },
      },
    });

    expect(result.swapped).toBe(true);
    expect(current.steer).toEqual({ kind: "human", player: 2 });
    expect(current.hop).toEqual({ kind: "bot" });
    // Exchange had already happened when onSwap ran.
    expect(steerKindAtSwap).toBe("human");
    const swapEventIndex = order.indexOf("event:swap");
    const onSwapIndex = order.indexOf("swap");
    expect(swapEventIndex).toBeGreaterThanOrEqual(0);
    expect(onSwapIndex).toBeGreaterThan(swapEventIndex);
    expect(botWillBarkSeen).toBe(true);
    expect(result.events.some((event) => event.type === "swap")).toBe(true);
  });
});
