import { describe, expect, it, vi } from "vitest";
import * as THREE from "three";
import { TUNING } from "../config/tuning";
import { createBodyState } from "../physics/body";
import { createWorldState, stepWorld } from "../physics/world";
import { createRoom1WorldDef } from "../rooms/hazards";
import {
  resetVersusCrumblesOnDeath,
  syncVersusCrumbles,
} from "../versus/versus";
import { ACCENT_COLORS, CARNIVAL_COLORS } from "./carnival";
import { disposeGroup } from "./scene";
import { createToysVisual, updateToysVisual } from "./toys";

const DT = TUNING.SIM_DT;
const idle = { axis: 0 as const, jumpHeld: false, jumpPressed: false };

function allNames(group: THREE.Object3D): string[] {
  const names: string[] = [];
  group.traverse((object) => names.push(object.name));
  return names;
}

describe("toys visual", () => {
  it("builds a named mesh for every toy", () => {
    const world = createWorldState(createRoom1WorldDef());
    const toys = createToysVisual(world);
    const names = allNames(toys.group);
    expect(names).toContain("platform-ground-0");
    expect(names).toContain("platform-crumble-bridge");
    expect(names).toContain("platform-mover-elevated");
    expect(names).toContain("spikes-spikes-left");
    expect(names).toContain("spring-spring-right");
    expect(names).toContain("spring-pad-spring-right");
    expect(names).toContain("checkpoint-checkpoint-right");
    expect(names).toContain("cannon-cannon-right");
    expect(names).toContain("confetti-pool");
    for (const star of world.def.stars) {
      expect(names).toContain(`star-${star.id}`);
    }
  });

  it("syncs the mover mesh to the moving rect", () => {
    const world = createWorldState(createRoom1WorldDef());
    const body = createBodyState();
    const toys = createToysVisual(world);
    const moverGroup = toys.platformGroups.get("mover-elevated");
    if (!moverGroup) throw new Error("mover group missing");
    const startX = moverGroup.position.x;
    for (let i = 0; i < 30; i++) stepWorld(world, body, idle, DT);
    updateToysVisual(toys, world, DT);
    const mover = world.platforms.find((platform) => platform.id === "mover-elevated");
    if (!mover) throw new Error("mover missing");
    expect(moverGroup.position.x).toBeCloseTo(
      (mover.rect.minX + mover.rect.maxX) / 2,
      5,
    );
    expect(moverGroup.position.x).not.toBeCloseTo(startX, 1);
  });

  it("compresses the spring coil on a spring event", () => {
    const world = createWorldState(createRoom1WorldDef());
    const toys = createToysVisual(world);
    toys.handleEvent({
      type: "spring",
      springId: "spring-right",
      x: 3,
      y: 0.5,
      velocity: 17,
    });
    updateToysVisual(toys, world, DT);
    const coil = toys.springCoils.get("spring-right");
    expect(coil?.scale.y).toBeLessThan(0.8);
  });

  it("bursts pooled confetti on a cannon event", () => {
    const world = createWorldState(createRoom1WorldDef());
    const toys = createToysVisual(world);
    toys.handleEvent({
      type: "cannon",
      cannonId: "cannon-right",
      x: 5.95,
      y: 0.55,
      angle: Math.PI * 0.72,
      volley: 1,
      count: 26,
    });
    expect(toys.confetti.activeCount()).toBe(26);
    updateToysVisual(toys, world, DT);
    expect(toys.confetti.activeCount()).toBeGreaterThan(0);
  });

  it("disposes the confetti instanced mesh with the group on room switch (#41)", () => {
    const world = createWorldState(createRoom1WorldDef());
    const toys = createToysVisual(world);
    const confettiDispose = vi.spyOn(toys.confettiMesh, "dispose");
    const geometryDispose = vi.spyOn(toys.confettiMesh.geometry, "dispose");
    disposeGroup(toys.group);
    expect(confettiDispose).toHaveBeenCalledTimes(1);
    expect(geometryDispose).toHaveBeenCalledTimes(1);

    // A fresh room load (as loadRoomWorld does) is not poisoned by
    // disposing the previous room's visuals.
    const nextWorld = createWorldState(createRoom1WorldDef());
    const nextToys = createToysVisual(nextWorld);
    updateToysVisual(nextToys, nextWorld, DT);
    nextToys.handleEvent({
      type: "cannon",
      cannonId: "cannon-right",
      x: 5.95,
      y: 0.55,
      angle: Math.PI * 0.72,
      volley: 1,
      count: 26,
    });
    updateToysVisual(nextToys, nextWorld, DT);
    expect(nextToys.confetti.activeCount()).toBeGreaterThan(0);
  });

  it("colors active confetti from the shared accent cycle", () => {
    const world = createWorldState(createRoom1WorldDef());
    const toys = createToysVisual(world);
    toys.handleEvent({
      type: "cannon",
      cannonId: "cannon-right",
      x: 5.95,
      y: 0.55,
      angle: Math.PI * 0.72,
      volley: 1,
      count: 26,
    });
    updateToysVisual(toys, world, DT);
    expect(toys.confetti.activeCount()).toBeGreaterThan(0);
    if (!toys.confettiMesh.instanceColor) throw new Error("instanceColor missing");
    const array = toys.confettiMesh.instanceColor.array as unknown as Float32Array;
    for (const [index, particle] of toys.confetti.particles.entries()) {
      if (!particle.active) continue;
      const expected = new THREE.Color(
        ACCENT_COLORS[particle.colorIndex % ACCENT_COLORS.length],
      );
      expect(array[index * 3]).toBeCloseTo(expected.r, 5);
      expect(array[index * 3 + 1]).toBeCloseTo(expected.g, 5);
      expect(array[index * 3 + 2]).toBeCloseTo(expected.b, 5);
    }
  });

  it("initializes every confetti instance white before the first burst (#113)", () => {
    const world = createWorldState(createRoom1WorldDef());
    const toys = createToysVisual(world);
    expect(toys.confettiMesh.instanceColor).not.toBeNull();
    if (!toys.confettiMesh.instanceColor) throw new Error("instanceColor missing");
    const array = toys.confettiMesh.instanceColor.array as unknown as Float32Array;
    expect(array).toHaveLength(toys.confetti.capacity * 3);
    const expected = new THREE.Color(CARNIVAL_COLORS.white);
    for (let i = 0; i < toys.confetti.capacity; i++) {
      expect(array[i * 3]).toBeCloseTo(expected.r, 5);
      expect(array[i * 3 + 1]).toBeCloseTo(expected.g, 5);
      expect(array[i * 3 + 2]).toBeCloseTo(expected.b, 5);
    }
  });

  it("stops rewriting confetti instances once the pool drains (#18)", () => {
    const world = createWorldState(createRoom1WorldDef());
    const toys = createToysVisual(world);
    const burst = (): void => {
      toys.handleEvent({
        type: "cannon",
        cannonId: "cannon-right",
        x: 5.95,
        y: 0.55,
        angle: Math.PI * 0.72,
        volley: 1,
        count: 26,
      });
    };
    burst();
    updateToysVisual(toys, world, DT);
    for (let i = 0; i < 200 && toys.confetti.activeCount() > 0; i++) {
      updateToysVisual(toys, world, 0.1);
    }
    expect(toys.confetti.activeCount()).toBe(0);
    updateToysVisual(toys, world, DT); // final clearing pass

    const array = toys.confettiMesh.instanceMatrix.array as Float32Array;
    array[0] = 999;
    updateToysVisual(toys, world, DT);
    expect(array[0]).toBe(999); // clean pool: rewrite skipped

    burst();
    updateToysVisual(toys, world, DT);
    expect(array[0]).not.toBe(999); // active pool rewrites again
  });

  it("lights the checkpoint flag when the checkpoint activates", () => {
    const world = createWorldState(createRoom1WorldDef());
    const body = createBodyState();
    const toys = createToysVisual(world);
    const flag = toys.checkpointFlags.get("checkpoint-right");
    if (!flag) throw new Error("flag missing");
    const inactive = flag.material.color.getHex();
    body.x = 5.35;
    body.y = TUNING.BODY_HALF_H;
    stepWorld(world, body, idle, DT);
    updateToysVisual(toys, world, DT);
    expect(flag.material.color.getHex()).not.toBe(inactive);
  });

  it("hides a star mesh after collection and leaves the others live", () => {
    const world = createWorldState(createRoom1WorldDef());
    const body = createBodyState();
    const toys = createToysVisual(world);
    expect(toys.starGroups.size).toBe(3);
    for (const group of toys.starGroups.values()) expect(group.visible).toBe(true);

    body.x = 4;
    body.y = TUNING.BODY_HALF_H;
    const events = stepWorld(world, body, idle, DT);
    for (const event of events) toys.handleEvent(event);
    updateToysVisual(toys, world, DT);

    expect(toys.starGroups.get("r1-star-ground")?.visible).toBe(false);
    expect(toys.starGroups.get("r1-star-gap")?.visible).toBe(true);
    expect(toys.starGroups.get("r1-star-elevated")?.visible).toBe(true);
  });

  it("lights the checkpoint flag from the twin world only (#62)", () => {
    const world = createWorldState(createRoom1WorldDef());
    const twinWorld = createWorldState(createRoom1WorldDef());
    const twinBody = createBodyState();
    const toys = createToysVisual(world);
    const flag = toys.checkpointFlags.get("checkpoint-right");
    if (!flag) throw new Error("flag missing");

    twinBody.x = 5.35;
    twinBody.y = TUNING.BODY_HALF_H;
    stepWorld(twinWorld, twinBody, idle, DT);
    expect(twinWorld.activeCheckpointId).toBe("checkpoint-right");
    expect(world.activeCheckpointId).toBeNull();

    // Without the twin, P1's world has not crossed it: flag stays grey.
    updateToysVisual(toys, world, DT);
    expect(flag.material.color.getHex()).toBe(0xb0bec5);

    // Render-time union lights it, while respawn state stays per-body.
    updateToysVisual(toys, world, DT, twinWorld);
    expect(flag.material.color.getHex()).toBe(CARNIVAL_COLORS.lime);
    expect(world.activeCheckpointId).toBeNull();
  });

  it("drops the crumble mesh when only P2 stood on it (#62)", () => {
    const world = createWorldState(createRoom1WorldDef());
    const p2World = createWorldState(createRoom1WorldDef());
    const body = createBodyState();
    const p2Body = createBodyState();
    const toys = createToysVisual(world);
    const crumbleGroup = toys.platformGroups.get("crumble-bridge");
    if (!crumbleGroup) throw new Error("crumble group missing");
    const startY = crumbleGroup.position.y;

    p2Body.x = 1.25;
    p2Body.y = TUNING.BODY_HALF_H;
    p2Body.grounded = true;
    p2Body.groundPlatformId = "crumble-bridge";
    for (let i = 0; i < 45; i++) {
      const events1 = stepWorld(world, body, idle, DT);
      const events2 = stepWorld(p2World, p2Body, idle, DT);
      resetVersusCrumblesOnDeath(world, p2World, [...events1, ...events2]);
      syncVersusCrumbles(world, p2World);
    }
    updateToysVisual(toys, world, DT);
    expect(crumbleGroup.position.y).toBeLessThan(startY);
  });

  it("drops the crumble mesh with the falling platform", () => {
    const world = createWorldState(createRoom1WorldDef());
    const body = createBodyState();
    const toys = createToysVisual(world);
    const crumbleGroup = toys.platformGroups.get("crumble-bridge");
    if (!crumbleGroup) throw new Error("crumble group missing");
    const startY = crumbleGroup.position.y;
    body.x = 1.25;
    body.y = TUNING.BODY_HALF_H;
    body.grounded = true;
    body.groundPlatformId = "crumble-bridge";
    for (let i = 0; i < 45; i++) stepWorld(world, body, idle, DT);
    updateToysVisual(toys, world, DT);
    expect(crumbleGroup.position.y).toBeLessThan(startY);
  });
});
