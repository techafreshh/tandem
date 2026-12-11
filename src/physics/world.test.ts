import { describe, expect, it } from "vitest";
import { TUNING } from "../config/tuning";
import { createRoom1WorldDef } from "../rooms/hazards";
import { createBodyState, resetBodyForRestart, type RoleInput } from "./body";
import {
  createWorldState,
  currentSolids,
  onWorldEvent,
  resetWorldState,
  stepWorld,
  worldSnapshot,
  type WorldEvent,
  type WorldState,
} from "./world";

const DT = TUNING.SIM_DT;
const idle: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };

function setup() {
  const world = createWorldState(createRoom1WorldDef());
  const body = createBodyState();
  return { world, body };
}

function stepN(
  world: WorldState,
  body: ReturnType<typeof createBodyState>,
  count: number,
  input: RoleInput = idle,
): WorldEvent[] {
  const events: WorldEvent[] = [];
  for (let i = 0; i < count; i++) events.push(...stepWorld(world, body, input, DT));
  return events;
}

describe("spikes", () => {
  it("splat-respawns at the start within 0.5 s with deaths +1", () => {
    const { world, body } = setup();
    body.x = -7.3;
    body.y = TUNING.BODY_HALF_H;
    const events = stepWorld(world, body, idle, DT);

    expect(body.deaths).toBe(1);
    expect(body.x).toBeCloseTo(-6, 5);
    expect(body.y).toBeCloseTo(TUNING.BODY_HALF_H, 5);
    expect(world.time).toBeLessThanOrEqual(0.5);
    expect(body.splatTimer).toBeGreaterThan(0);
    expect(body.splatTimer).toBeLessThanOrEqual(0.5);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "death", cause: "spikes" }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ type: "splat", cause: "spikes" }),
    );
    expect(events).toContainEqual(
      expect.objectContaining({ type: "respawn", cause: "spikes" }),
    );

    stepN(world, body, 30);
    expect(body.splatTimer).toBe(0);
    expect(body.deaths).toBe(1);
  });

  it("does not kill a body that jumps clear over the spikes", () => {
    const { world, body } = setup();
    body.x = -7.3;
    body.y = 1.6;
    body.vy = 4;
    stepWorld(world, body, idle, DT);
    expect(body.deaths).toBe(0);
  });
});

describe("springs", () => {
  it("launches a landing body at >= +12 tiles/s and emits a spring event", () => {
    const { world, body } = setup();
    const heard: WorldEvent[] = [];
    onWorldEvent(world, (event) => heard.push(event));

    body.x = 3.0;
    body.y = 1.4;
    let fired: WorldEvent | undefined;
    let vyAtFire = 0;
    for (let i = 0; i < 90 && !fired; i++) {
      const events = stepWorld(world, body, idle, DT);
      fired = events.find((event) => event.type === "spring");
      if (fired) vyAtFire = body.vy;
    }
    expect(fired).toEqual(
      expect.objectContaining({ type: "spring", velocity: expect.any(Number) }),
    );
    expect(vyAtFire).toBeGreaterThanOrEqual(12);
    expect(world.counters.springEvents).toBe(1);
    expect(world.lastSpringVelocity).toBeGreaterThanOrEqual(12);
    expect(heard).toContainEqual(fired);

    // The boost keeps the rise gentle even with no jump held.
    stepWorld(world, body, idle, DT);
    expect(body.vy).toBeGreaterThan(12);
  });
});

describe("moving platforms", () => {
  it("carries an idling body by the platform delta (within 0.2 tiles)", () => {
    const { world, body } = setup();
    const mover = world.platforms.find((platform) => platform.id === "mover-elevated");
    expect(mover).toBeDefined();
    if (!mover) return;

    const startCenter = (mover.rect.minX + mover.rect.maxX) / 2;
    body.x = startCenter;
    body.y = mover.rect.maxY + TUNING.BODY_HALF_H;
    body.grounded = true;
    body.groundPlatformId = mover.id;
    const startX = body.x;

    let maxError = 0;
    for (let i = 0; i < 60; i++) {
      stepWorld(world, body, idle, DT);
      const platformDelta =
        (mover.rect.minX + mover.rect.maxX) / 2 - startCenter;
      const bodyDelta = body.x - startX;
      maxError = Math.max(maxError, Math.abs(bodyDelta - platformDelta));
      expect(body.grounded).toBe(true);
      expect(body.groundPlatformId).toBe(mover.id);
    }
    expect(maxError).toBeLessThan(0.2);
    expect(body.deaths).toBe(0);
  });
});

describe("crumbling platforms", () => {
  it("falls after its stand timer (<= 1.0 s) and stops colliding", () => {
    const { world, body } = setup();
    const crumble = world.platforms.find(
      (platform) => platform.id === "crumble-bridge",
    );
    expect(crumble).toBeDefined();
    if (!crumble) return;

    body.x = 1.25;
    body.y = TUNING.BODY_HALF_H;
    body.grounded = true;
    body.groundPlatformId = crumble.id;

    let fellAtStep = -1;
    const events: WorldEvent[] = [];
    for (let i = 1; i <= 60; i++) {
      events.push(...stepWorld(world, body, idle, DT));
      if (i === 18) {
        // 0.3 s stood on: shaking but still solid under the body.
        expect(crumble.crumbleState).toBe("crumbling");
        expect(body.y).toBeCloseTo(TUNING.BODY_HALF_H, 3);
        expect(currentSolids(world).some((solid) => solid.id === crumble.id)).toBe(true);
      }
      if (crumble.crumbleState === "falling" && fellAtStep < 0) {
        fellAtStep = i;
        break;
      }
    }
    expect(fellAtStep).toBeGreaterThan(0);
    expect(fellAtStep * DT).toBeLessThanOrEqual(1.0);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "crumble-fall", platformId: crumble.id }),
    );
    expect(currentSolids(world).some((solid) => solid.id === crumble.id)).toBe(false);

    // No longer collides: the body drops through where the candy was.
    const yBefore = body.y;
    stepN(world, body, 5);
    expect(body.y).toBeLessThan(yBefore);
  });

  it("restores on death and on reset", () => {
    const { world, body } = setup();
    const crumble = world.platforms.find(
      (platform) => platform.id === "crumble-bridge",
    );
    if (!crumble) throw new Error("crumble missing");
    crumble.crumbleState = "fallen";
    crumble.rect.minY -= 5;
    crumble.rect.maxY -= 5;

    resetWorldState(world, body);
    resetBodyForRestart(body);
    expect(crumble.crumbleState).toBe("idle");
    expect(crumble.rect.maxY).toBe(0);
    expect(currentSolids(world).some((solid) => solid.id === crumble.id)).toBe(true);
  });
});

describe("checkpoints", () => {
  it("moves the respawn point; a later death respawns at the checkpoint", () => {
    const { world, body } = setup();
    body.x = 5.35;
    body.y = TUNING.BODY_HALF_H;
    const events = stepWorld(world, body, idle, DT);
    expect(events).toContainEqual(
      expect.objectContaining({ type: "checkpoint", checkpointId: "checkpoint-right" }),
    );
    expect(world.activeCheckpointId).toBe("checkpoint-right");
    expect(body.respawnX).toBeCloseTo(5.35, 5);

    // Touch the spikes: respawn must be the checkpoint, not the room start.
    body.x = -7.3;
    body.y = TUNING.BODY_HALF_H;
    stepWorld(world, body, idle, DT);
    expect(body.deaths).toBe(1);
    expect(Math.abs(body.x - 5.35)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(body.y - TUNING.BODY_HALF_H)).toBeLessThanOrEqual(0.5);
  });
});

describe("cannons", () => {
  it("fires timed volleys and never kills", () => {
    const { world, body } = setup();
    const events = stepN(world, body, 150);
    const volleys = events.filter((event) => event.type === "cannon");
    expect(volleys.length).toBeGreaterThanOrEqual(1);
    expect(world.counters.cannonVolleys).toBeGreaterThanOrEqual(1);
    expect(body.deaths).toBe(0);

    stepN(world, body, 150);
    expect(world.counters.cannonVolleys).toBeGreaterThanOrEqual(2);

    // Standing in the cannon itself is decoration only.
    body.x = 5.95;
    body.y = TUNING.BODY_HALF_H;
    stepN(world, body, 20);
    expect(body.deaths).toBe(0);
  });
});

describe("stars", () => {
  it("collects exactly once: one event, counter +1, no re-fire, reset restores", () => {
    const { world, body } = setup();
    body.x = 4;
    body.y = TUNING.BODY_HALF_H;
    const events = stepWorld(world, body, idle, DT);
    expect(events.filter((event) => event.type === "star")).toEqual([
      expect.objectContaining({ type: "star", starId: "r1-star-ground", stars: 1 }),
    ]);
    expect(world.counters.starPickups).toBe(1);
    const snapshot = worldSnapshot(world);
    expect(snapshot.starsCollected).toBe(1);
    expect(snapshot.starPickups).toBe(1);
    expect(snapshot.stars.find((star) => star.id === "r1-star-ground")).toEqual(
      expect.objectContaining({ collected: true, active: false }),
    );
    expect(snapshot.stars.filter((star) => star.collected)).toHaveLength(1);

    const again = stepN(world, body, 30);
    expect(again.filter((event) => event.type === "star")).toHaveLength(0);
    expect(world.counters.starPickups).toBe(1);

    resetWorldState(world, body);
    expect(world.counters.starPickups).toBe(0);
    expect(worldSnapshot(world).starsCollected).toBe(0);
    expect(world.stars.every((star) => !star.collected)).toBe(true);

    body.x = 4;
    body.y = TUNING.BODY_HALF_H;
    const recollected = stepWorld(world, body, idle, DT);
    expect(recollected.filter((event) => event.type === "star")).toHaveLength(1);
    expect(world.counters.starPickups).toBe(1);
  });

  it("stays collected after a death within the run", () => {
    const { world, body } = setup();
    body.x = 4;
    body.y = TUNING.BODY_HALF_H;
    stepWorld(world, body, idle, DT);
    expect(world.counters.starPickups).toBe(1);

    body.x = -7.3;
    body.y = TUNING.BODY_HALF_H;
    stepWorld(world, body, idle, DT);
    expect(body.deaths).toBe(1);
    expect(world.counters.starPickups).toBe(1);
    expect(world.stars.find((star) => star.id === "r1-star-ground")?.collected).toBe(true);
  });
});

describe("world snapshot + door", () => {
  it("exposes every toy kind for black-box observers", () => {
    const { world } = setup();
    const snapshot = worldSnapshot(world);
    expect(snapshot.platforms.map((platform) => platform.kind)).toContain("moving");
    expect(snapshot.platforms.map((platform) => platform.kind)).toContain("crumbling");
    expect(snapshot.platforms.map((platform) => platform.kind)).toContain("static");
    expect(snapshot.spikes).toHaveLength(1);
    expect(snapshot.springs).toHaveLength(1);
    expect(snapshot.checkpoints).toHaveLength(1);
    expect(snapshot.cannons).toHaveLength(1);
    expect(snapshot.movingPlatforms).toHaveLength(1);
    expect(snapshot.crumbles).toHaveLength(1);
    expect(snapshot.respawnX).toBeCloseTo(-6, 5);
    expect(snapshot.stars).toHaveLength(3);
    expect(snapshot.starsCollected).toBe(0);
    expect(snapshot.swapAtX).toEqual([]);
  });

  it("still clears at the door", () => {
    const { world, body } = setup();
    body.x = 6.9;
    body.y = 1.3;
    stepWorld(world, body, idle, DT);
    expect(body.clear).toBe(true);
  });
});
