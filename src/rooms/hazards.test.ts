import { describe, expect, it } from "vitest";
import { TUNING } from "../config/tuning";
import {
  createConfettiPool,
  createRoom1WorldDef,
} from "./hazards";

describe("room 1 toy data", () => {
  it("carries one of every toy kind with sane timing", () => {
    const def = createRoom1WorldDef();
    expect(def.platforms.some((platform) => platform.kind === "moving")).toBe(true);
    expect(def.platforms.some((platform) => platform.kind === "crumbling")).toBe(true);
    expect(def.platforms.some((platform) => platform.kind === "static")).toBe(true);
    expect(def.spikes.length).toBeGreaterThan(0);
    expect(def.springs.length).toBeGreaterThan(0);
    expect(def.checkpoints.length).toBeGreaterThan(0);
    expect(def.cannons.length).toBeGreaterThan(0);

    const crumble = def.platforms.find((platform) => platform.kind === "crumbling");
    expect(crumble?.fallAfter).toBeLessThanOrEqual(1.0);
    const spring = def.springs[0];
    expect(spring?.velocity ?? TUNING.SPRING_VELOCITY).toBeGreaterThanOrEqual(12);
    for (const cannon of def.cannons) {
      expect(cannon.period).toBeGreaterThan(0);
    }
  });
});

describe("confetti pool", () => {
  it("spawns, flies, and expires particles", () => {
    const pool = createConfettiPool(32);
    expect(pool.activeCount()).toBe(0);
    pool.spawnBurst(0, 1, Math.PI / 2, 10, 6);
    expect(pool.activeCount()).toBe(10);
    const before = pool.particles
      .filter((particle) => particle.active)
      .map((particle) => particle.y);
    pool.update(0.05);
    expect(pool.activeCount()).toBe(10);
    const after = pool.particles
      .filter((particle) => particle.active)
      .map((particle) => particle.y);
    expect(Math.max(...after)).toBeGreaterThan(Math.max(...before));
    pool.update(2);
    expect(pool.activeCount()).toBe(0);
  });

  it("never exceeds capacity and reuses its particle objects", () => {
    const pool = createConfettiPool(8);
    const slots = [...pool.particles];
    pool.spawnBurst(0, 0, 0, 40, 5);
    expect(pool.particles).toHaveLength(8);
    expect(pool.activeCount()).toBe(8);
    pool.update(2);
    pool.spawnBurst(0, 0, 0, 8, 5);
    expect(pool.activeCount()).toBe(8);
    // Same preallocated objects, recycled across bursts.
    expect(pool.particles[0]).toBe(slots[0]);
    expect(pool.particles[7]).toBe(slots[7]);
  });
});
