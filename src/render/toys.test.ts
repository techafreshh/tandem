import { describe, expect, it } from "vitest";
import * as THREE from "three";
import { TUNING } from "../config/tuning";
import { createBodyState } from "../physics/body";
import { createWorldState, stepWorld } from "../physics/world";
import { createRoom1WorldDef } from "../rooms/hazards";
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
