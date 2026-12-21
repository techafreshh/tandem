import { describe, expect, it } from "vitest";
import { TUNING } from "../config/tuning";
import { createBodyState, type RoleInput } from "../physics/body";
import { createWorldState, stepWorld, worldSnapshot } from "../physics/world";
import { CAMPAIGN_ROOMS, ROOM_DEFS, worldDefForRoom } from "./roomDefs";

const EXPECTED_NAMES = [
  "Meet your hands",
  "Trust fall",
  "Springs",
  "The long jump",
  "Crumbles",
  "Cannon alley",
  "SWAP!",
  "Escalator",
  "The gauntlet",
  "Finale",
];

function pointInRect(x: number, y: number, rect: (typeof ROOM_DEFS)[number]["door"]): boolean {
  return x >= rect.minX && x <= rect.maxX && y >= rect.minY && y <= rect.maxY;
}

/** Gaps between consecutive ground-level (top y=0) static platforms. */
function groundGaps(room: (typeof ROOM_DEFS)[number]): number[] {
  const tops = room.platforms
    .filter((platform) => platform.kind === "static" && platform.rect.maxY === 0)
    .map((platform) => platform.rect)
    .sort((a, b) => a.minX - b.minX);
  const gaps: number[] = [];
  for (let i = 1; i < tops.length; i++) {
    gaps.push(tops[i].minX - tops[i - 1].maxX);
  }
  return gaps;
}

describe("ROOM_DEFS data contract (issue #10)", () => {
  it("holds exactly the 10 PRD rooms in order, aliased by CAMPAIGN_ROOMS", () => {
    expect(ROOM_DEFS).toHaveLength(10);
    expect(CAMPAIGN_ROOMS).toBe(ROOM_DEFS);
    expect(ROOM_DEFS.map((room) => room.index)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
    expect(ROOM_DEFS.map((room) => room.roomNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(ROOM_DEFS.map((room) => room.name)).toEqual(EXPECTED_NAMES);
  });

  it("has exactly 3 stars per room, 30 in total, with unique ids", () => {
    const allIds = ROOM_DEFS.flatMap((room) => room.stars.map((star) => star.id));
    expect(allIds).toHaveLength(30);
    expect(new Set(allIds).size).toBe(30);
    for (const room of ROOM_DEFS) expect(room.stars).toHaveLength(3);
  });

  it("gives every room a real door, par in [30, 60], and bot waypoints to the door", () => {
    for (const room of ROOM_DEFS) {
      expect(Number.isFinite(room.door.minX)).toBe(true);
      expect(room.door.maxX - room.door.minX).toBeCloseTo(1.2, 5);
      expect(room.door.maxY - room.door.minY).toBeCloseTo(2.6, 5);
      expect(room.bounds?.minX).toBe(-8);
      expect(room.door.minX).toBeGreaterThanOrEqual(room.bounds!.minX);
      expect(room.door.maxX).toBeLessThanOrEqual(room.bounds!.maxX);

      expect(room.parSeconds).toBeGreaterThanOrEqual(30);
      expect(room.parSeconds).toBeLessThanOrEqual(60);

      expect(room.botWaypoints.length).toBeGreaterThanOrEqual(3);
      for (const point of room.botWaypoints) {
        expect(Number.isFinite(point.x)).toBe(true);
        expect(Number.isFinite(point.y)).toBe(true);
      }
      for (let i = 1; i < room.botWaypoints.length; i++) {
        expect(room.botWaypoints[i].x).toBeGreaterThan(room.botWaypoints[i - 1].x);
      }
      const last = room.botWaypoints[room.botWaypoints.length - 1];
      expect(pointInRect(last.x, last.y, room.door)).toBe(true);
    }
  });

  it("spawns every room on ground at the shipped spawn", () => {
    for (const room of ROOM_DEFS) {
      expect(room.spawn.x).toBeCloseTo(-6, 5);
      const under = room.platforms.find(
        (platform) =>
          room.spawn.x >= platform.rect.minX &&
          room.spawn.x <= platform.rect.maxX &&
          Math.abs(platform.rect.maxY - (room.spawn.y - 0.45)) < 0.01,
      );
      expect(under, `${room.name} spawn ground`).toBeDefined();
      // No star sits inside the spawn body: a fresh room starts at 0/3.
      for (const star of room.stars) {
        const overlapsSpawn =
          Math.abs(star.x - room.spawn.x) < 0.8 &&
          Math.abs(star.y - room.spawn.y) < 0.8;
        expect(overlapsSpawn, `${star.id} overlaps spawn`).toBe(false);
      }
    }
  });

  it("tilts only Room 2, gently (#102)", () => {
    for (const room of ROOM_DEFS) {
      expect(Number.isFinite(room.cameraTiltDegrees), room.name).toBe(true);
    }
    expect(ROOM_DEFS[1].name).toBe("Trust fall");
    expect(ROOM_DEFS[1].cameraTiltDegrees).toBe(3);
    expect(ROOM_DEFS[1].cameraTiltDegrees).toBeLessThan(5);
    expect(ROOM_DEFS[1].cameraTiltDegrees).toBeGreaterThan(0);
    for (const [index, room] of ROOM_DEFS.entries()) {
      if (index !== 1) expect(room.cameraTiltDegrees, room.name).toBe(0);
    }
  });

  it("gives rooms 1-8 one mid-room checkpoint and The gauntlet/Finale two each", () => {
    expect(ROOM_DEFS.map((room) => room.checkpoints.length)).toEqual([
      1, 1, 1, 1, 1, 1, 1, 1, 2, 2,
    ]);
  });

  it("keeps every course element inside the room bounds (#120)", () => {
    for (const room of ROOM_DEFS) {
      const bounds = room.bounds!;
      expect(bounds.maxX - bounds.minX, room.name).toBeGreaterThan(16);
      for (const platform of room.platforms) {
        expect(platform.rect.minX, `${room.name} ${platform.id}`).toBeGreaterThanOrEqual(bounds.minX);
        expect(platform.rect.maxX, `${room.name} ${platform.id}`).toBeLessThanOrEqual(bounds.maxX);
      }
      for (const spike of room.spikes) {
        expect(spike.rect.minX, `${room.name} ${spike.id}`).toBeGreaterThanOrEqual(bounds.minX);
        expect(spike.rect.maxX, `${room.name} ${spike.id}`).toBeLessThanOrEqual(bounds.maxX);
      }
      for (const point of [...room.stars, ...room.botWaypoints, ...room.checkpoints.map((c) => c.respawn)]) {
        expect(point.x, `${room.name} point x`).toBeGreaterThanOrEqual(bounds.minX);
        expect(point.x, `${room.name} point x`).toBeLessThanOrEqual(bounds.maxX);
      }
    }
  });

  it("never respawns a body into spikes at any checkpoint (Room 10 regression)", () => {
    const idle: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };
    let exercised = 0;
    for (const room of ROOM_DEFS) {
      for (const checkpoint of room.checkpoints) {
        exercised++;
        const world = createWorldState(worldDefForRoom(room));
        const body = createBodyState();
        body.x = checkpoint.respawn.x;
        body.y = checkpoint.respawn.y;
        body.respawnX = checkpoint.respawn.x;
        body.respawnY = checkpoint.respawn.y;
        for (let i = 0; i < 10; i++) stepWorld(world, body, idle, TUNING.SIM_DT);
        expect(body.deaths, `${room.name} ${checkpoint.id} respawn`).toBe(0);
        expect(world.counters.spikeDeaths, `${room.name} ${checkpoint.id} respawn`).toBe(0);
      }
    }
    expect(exercised).toBeGreaterThanOrEqual(3);
  });

  it("puts swap triggers only in rooms 7, 9, and 10 (#11 consumes them)", () => {
    const counts = ROOM_DEFS.map((room) => room.swapAtX.length);
    expect(counts[0]).toBe(0);
    expect(counts[1]).toBe(0);
    expect(counts[2]).toBe(0);
    expect(counts[3]).toBe(0);
    expect(counts[4]).toBe(0);
    expect(counts[5]).toBe(0);
    expect(counts[6]).toBeGreaterThanOrEqual(1);
    expect(counts[7]).toBe(0);
    expect(counts[8]).toBeGreaterThanOrEqual(1);
    expect(counts[9]).toBeGreaterThanOrEqual(2);
    for (const room of ROOM_DEFS) {
      expect(room.swapTriggers).toBe(room.swapAtX);
      for (const x of room.swapAtX) {
        expect(Number.isFinite(x)).toBe(true);
        expect(x).toBeGreaterThanOrEqual(-8);
        expect(x).toBeLessThanOrEqual(8);
      }
    }
  });

  it("meets each room's signature minimums from the PRD table", () => {
    const kinds = (index: number) => ROOM_DEFS[index].platforms.map((p) => p.kind);

    // 2 Trust fall: descending ledges after spawn (a raised platform exists).
    expect(ROOM_DEFS[1].platforms.some((p) => p.rect.maxY > 0)).toBe(true);
    // 3 Springs: at least two springs.
    expect(ROOM_DEFS[2].springs.length).toBeGreaterThanOrEqual(2);
    // 4 The long jump: one ground gap of at least 4 tiles.
    expect(Math.max(...groundGaps(ROOM_DEFS[3]))).toBeGreaterThanOrEqual(4);
    // 5 Crumbles: at least three crumbling platforms.
    expect(kinds(4).filter((kind) => kind === "crumbling").length).toBeGreaterThanOrEqual(3);
    // 6 Cannon alley: at least two cannons.
    expect(ROOM_DEFS[5].cannons.length).toBeGreaterThanOrEqual(2);
    // 7 SWAP!: a ground-level gap and a spring.
    expect(Math.max(...groundGaps(ROOM_DEFS[6]))).toBeGreaterThan(0);
    expect(ROOM_DEFS[6].springs.length).toBeGreaterThanOrEqual(1);
    // 8 Escalator: at least two movers, at least one vertical.
    const movers = ROOM_DEFS[7].platforms.filter((p) => p.kind === "moving");
    expect(movers.length).toBeGreaterThanOrEqual(2);
    expect(movers.some((p) => p.axis === "y")).toBe(true);
    // 9 The gauntlet: every toy kind combined.
    expect(kinds(8)).toContain("crumbling");
    expect(kinds(8)).toContain("moving");
    expect(ROOM_DEFS[8].springs.length).toBeGreaterThanOrEqual(1);
    expect(ROOM_DEFS[8].spikes.length).toBeGreaterThanOrEqual(1);
    expect(ROOM_DEFS[8].cannons.length).toBeGreaterThanOrEqual(1);
    // 10 Finale: crumbling + moving + spring + cannons, two swaps.
    expect(kinds(9)).toContain("crumbling");
    expect(kinds(9)).toContain("moving");
    expect(ROOM_DEFS[9].springs.length).toBeGreaterThanOrEqual(1);
    expect(ROOM_DEFS[9].cannons.length).toBeGreaterThanOrEqual(2);
    expect(ROOM_DEFS[9].swapAtX).toHaveLength(2);
  });

  it("spreads each room's 3 stars along the course (#128)", () => {
    for (const room of ROOM_DEFS) {
      const sorted = [...room.stars].sort((a, b) => a.x - b.x);
      expect(sorted).toHaveLength(3);
      const [first, middle, last] = sorted;
      expect(middle.x, `${room.name} star order`).toBeGreaterThan(first.x);
      expect(last.x, `${room.name} star order`).toBeGreaterThan(middle.x);
      expect(first.x, `${room.name} opening star`).toBeLessThan(20);
      const bounds = room.bounds!;
      const middleFraction = (middle.x - bounds.minX) / (room.door.minX - bounds.minX);
      expect(middleFraction, `${room.name} mid star fraction`).toBeGreaterThanOrEqual(0.25);
      expect(middleFraction, `${room.name} mid star fraction`).toBeLessThanOrEqual(0.75);
      expect(last.x, `${room.name} late star`).toBeGreaterThan(room.door.minX - 20);
      expect(middle.x - first.x, `${room.name} opening-to-mid gap`).toBeGreaterThan(40);
      expect(last.x - middle.x, `${room.name} mid-to-late gap`).toBeGreaterThan(40);
      for (const star of sorted) {
        if (star.x <= 20) continue;
        expect(star.y, star.id).toBe(1);
        const ground = room.platforms.find(
          (platform) =>
            platform.kind === "static" &&
            platform.rect.maxY === 0 &&
            star.x >= platform.rect.minX &&
            star.x <= platform.rect.maxX,
        );
        expect(ground, `${star.id} grounded`).toBeDefined();
      }
    }
  });

  it("never places a star centre inside a platform or spike rect", () => {
    for (const room of ROOM_DEFS) {
      for (const star of room.stars) {
        expect(star.x).toBeGreaterThanOrEqual(room.bounds!.minX);
        expect(star.x).toBeLessThanOrEqual(room.bounds!.maxX);
        expect(star.y).toBeGreaterThanOrEqual(0);
        for (const platform of room.platforms) {
          expect(pointInRect(star.x, star.y, platform.rect), `${star.id} in ${platform.id}`).toBe(false);
        }
        for (const spike of room.spikes) {
          expect(pointInRect(star.x, star.y, spike.rect), `${star.id} in ${spike.id}`).toBe(false);
        }
      }
    }
  });

  it("round-trips through worldDefForRoom and loads into a world state", () => {
    for (const room of ROOM_DEFS) {
      const def = worldDefForRoom(room);
      expect(def.name).toBe(room.name);
      expect(def.platforms).toBe(room.platforms);
      expect(def.spikes).toBe(room.spikes);
      expect(def.springs).toBe(room.springs);
      expect(def.checkpoints).toBe(room.checkpoints);
      expect(def.cannons).toBe(room.cannons);
      expect(def.stars).toBe(room.stars);
      expect(def.swapAtX).toBe(room.swapAtX);
      expect(def.spawn).toBe(room.spawn);
      expect(def.door).toBe(room.door);
      expect("parSeconds" in def).toBe(false);
      expect("botWaypoints" in def).toBe(false);
      expect("cameraTiltDegrees" in def).toBe(false);

      const world = createWorldState(def);
      const snapshot = worldSnapshot(world);
      expect(snapshot.name).toBe(room.name);
      expect(snapshot.stars).toHaveLength(3);
      expect(snapshot.starsTotal).toBe(3);
      expect(snapshot.swapAtX).toEqual(room.swapAtX);
      expect(snapshot.door.x).toBeCloseTo((room.door.minX + room.door.maxX) / 2, 5);
    }
  });
});
