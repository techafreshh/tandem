import { CourseBuilder } from "./courseBuilder";
import type { RoomDef } from "./roomDefs";
import type { WorldDef } from "./hazards";

/**
 * The 10 campaign courses (PRD §4/§7.4, issue #120): each room keeps
 * its original opening stretch (including its role-swap triggers),
 * repeats its proven motifs eastward on a long course, plants a
 * mid-room checkpoint on flat ground, and finishes at a door at the
 * far east. Its 3 stars sit one in the opening, one mid-course, and
 * one late (issue #128), so every stretch carries a star incentive.
 * Bot clear times land in the 30-60s band (measured by
 * `src/verify/scripted.test.ts`); `parSeconds` is set from those
 * measurements in `PAR_SECONDS`.
 */
// Measured bot clear times (src/verify/scripted.test.ts band 30-60s):
// 42.8, 41.6, 43.8, 40.9, 45.5, 47.2, 47.2, 45.5, 44.8, 48.9 — par is
// clamp(ceil((clear + 2) / 5) * 5, 30, 60) for each measured clear.
const PAR_SECONDS = [45, 45, 50, 45, 50, 50, 50, 50, 50, 55];

function midCheckpoint(b: CourseBuilder): void {
  b.flat(3);
  b.checkpointAt(b.cursorX - 1.5);
}

function finish(
  b: CourseBuilder,
  index: number,
  name: string,
  swapAtX: number[],
  cameraTiltDegrees = 0,
): RoomDef {
  const door = b.door;
  if (!door) throw new Error(`room ${index + 1} has no finish door`);
  const def: WorldDef = {
    name,
    platforms: b.platforms,
    spikes: b.spikes,
    springs: b.springs,
    checkpoints: b.checkpoints,
    cannons: b.cannons,
    stars: b.stars,
    swapAtX,
    spawn: { x: -6, y: 0.45 },
    door,
    bounds: { minX: -8, maxX: door.maxX + 2.2 },
  };
  return {
    ...def,
    index,
    roomNumber: index + 1,
    parSeconds: PAR_SECONDS[index],
    botWaypoints: b.botWaypoints,
    swapTriggers: swapAtX,
    cameraTiltDegrees,
  };
}

function spikeCycle(b: CourseBuilder, width = 0.55): void {
  b.flat(3);
  b.spikeStrip(width);
  b.flat(7.5);
}

function room1(): RoomDef {
  const b = new CourseBuilder("r1");
  b.groundAt(-8, 0.5, 0);
  b.crumbleAt(0.5, 2, 0);
  b.groundAt(2.5, 13, 0);
  b.dipAt(0, 5);
  b.springAt(3);
  b.moverAt({ minX: 3.55, maxX: 5.35, minY: 2.0, maxY: 2.35 }, "x", 0.9, 1.5);
  b.cannonAt(5.95, 0, Math.PI * 0.72, 2.4, 1.2);
  b.starAt(4, 1);
  b.waypoint(0.2, 0.45).waypoint(1.5, 1.8).waypoint(2.8, 0.45);
  b.at(13, 0);
  // Gap-jump repeats only: the composition-script probe drives Room 1
  // with timed hops that only know how to clear gaps.
  const gaps = [2.2, 2.8, 2.5, 3.2];
  for (let i = 0; i < 30; i++) {
    if (i === 15) midCheckpoint(b);
    b.gapJump(gaps[i % gaps.length]);
    if (i === 15) b.starAt(b.cursorX - 2.5, 1);
    if (i === 29) b.starAt(b.cursorX - 2.5, 1);
  }
  b.finishDoor(0);
  return finish(b, 0, "Meet your hands", []);
}

function room2(): RoomDef {
  const b = new CourseBuilder("r2");
  b.groundAt(-8, -4, 0);
  b.ledgeAt(-3, -0.5, 2);
  b.ledgeAt(0.5, 3, 1.2);
  b.groundAt(4, 8, 0);
  b.dipAt(-4, 6);
  b.starAt(-4.6, 1);
  b.waypoint(-3.5, 0.45).waypoint(-1.75, 2.45).waypoint(1.75, 1.65).waypoint(5, 0.45);
  b.at(8, 0);
  for (let i = 0; i < 12; i++) {
    if (i === 6) midCheckpoint(b);
    b.gapJump(2.5);
    b.springLedge(2.8);
    if (i === 6) b.starAt(b.cursorX - 2.5, 1);
    if (i === 11) b.starAt(b.cursorX - 2.5, 1);
  }
  b.finishDoor(0);
  return finish(b, 1, "Trust fall", [], 3);
}

function room3(): RoomDef {
  const b = new CourseBuilder("r3");
  b.groundAt(-8, 0, 0);
  b.groundAt(2, 8, 0);
  b.dipAt(-0.5, 4.5);
  b.ledgeAt(-4.6, -2, 2.6);
  b.springAt(-3.2);
  b.ledgeAt(4, 7, 2.8);
  b.springAt(3);
  b.starAt(1, 1.4);
  b.waypoint(2.9, 0.45).waypoint(5.5, 3.25);
  b.groundAt(6.4, 11, 0);
  b.waypoint(7.6, 0.45);
  b.at(11, 0);
  for (let i = 0; i < 12; i++) {
    if (i === 6) midCheckpoint(b);
    b.springLedge(2.8);
    b.gapJump(2.5);
    if (i === 6) b.starAt(b.cursorX - 2.5, 1);
    if (i === 11) b.starAt(b.cursorX - 2.5, 1);
  }
  b.springLedgeDoor(2.8);
  return finish(b, 2, "Springs", []);
}

function room4(): RoomDef {
  const b = new CourseBuilder("r4");
  b.groundAt(-8, -1.5, 0);
  b.groundAt(3, 8, 0);
  b.ledgeAt(4.2, 6.2, 1.8);
  b.dipAt(-2, 5.5);
  b.starAt(-4.5, 1);
  b.waypoint(-1.8, 0.45).waypoint(0.75, 2.2).waypoint(3.4, 0.45).waypoint(6.5, 0.45);
  b.at(8, 0);
  for (let i = 0; i < 13; i++) {
    if (i === 6) midCheckpoint(b);
    b.longGap();
    b.gapJump(2.8);
    if (i === 6) b.starAt(b.cursorX - 2.5, 1);
    if (i === 12) b.starAt(b.cursorX - 2.5, 1);
  }
  b.finishDoor(0);
  return finish(b, 3, "The long jump", []);
}

function room5(): RoomDef {
  const b = new CourseBuilder("r5");
  b.groundAt(-8, -4, 0);
  b.crumbleAt(-3.5, -2, 0);
  b.crumbleAt(-1, 0.8, 0);
  b.crumbleAt(1.8, 3.6, 0);
  b.groundAt(4.2, 8, 0);
  b.ledgeAt(4.6, 6, 2.2);
  b.dipAt(-4.5, 6.7);
  b.starAt(-4.6, 1);
  b.waypoint(-2.75, 0.45).waypoint(-0.1, 0.45).waypoint(2.7, 0.45).waypoint(6.5, 0.45);
  b.at(8, 0);
  for (let i = 0; i < 13; i++) {
    if (i === 6) midCheckpoint(b);
    b.crumbleRun(3);
    b.gapJump(2.5);
    if (i === 6) b.starAt(b.cursorX - 2.5, 1);
    if (i === 12) b.starAt(b.cursorX - 2.5, 1);
  }
  b.finishDoor(0);
  return finish(b, 4, "Crumbles", []);
}

function room6(): RoomDef {
  const b = new CourseBuilder("r6");
  b.groundAt(-8, 8, 0);
  b.ledgeAt(4.4, 6.2, 2);
  b.spikeAt(-2.6, 0.7).spikeAt(0.4, 0.8).spikeAt(2.8, 0.6);
  b.cannonAt(-4.2, 0, 2.4, 2.2, 0.8);
  b.cannonAt(2, 0, 0.9, 2.6, 1.6);
  b.starAt(-5, 1);
  b.waypoint(-2.25, 1.2).waypoint(0.8, 1.2).waypoint(3.1, 1.2).waypoint(7.2, 1.3);
  b.at(8, 0);
  for (let i = 0; i < 11; i++) {
    if (i === 6) midCheckpoint(b);
    b.flat(3);
    b.cannonAt(b.cursorX - 1, 0, 1.1, 2.6, 0.5);
    b.gapJump(2.8);
    b.flat(2);
    b.cannonAt(b.cursorX - 1, 0, 1.1, 2.6, 0.5);
    b.gapJump(2.5);
    if (i === 6) b.starAt(b.cursorX - 2.5, 1);
    if (i === 10) b.starAt(b.cursorX - 2.5, 1);
  }
  b.finishDoor(0);
  return finish(b, 5, "Cannon alley", []);
}

function room7(): RoomDef {
  const b = new CourseBuilder("r7");
  b.groundAt(-8, -1, 0);
  b.groundAt(1.5, 8, 0);
  b.dipAt(-1.5, 4);
  b.ledgeAt(3.8, 6.4, 2.4);
  b.springAt(2.9);
  b.starAt(-4.5, 1);
  b.waypoint(0.25, 1.6).waypoint(2.9, 0.45).waypoint(5, 2.85);
  b.groundAt(5.8, 11, 0);
  b.waypoint(7.2, 0.45);
  b.at(11, 0);
  for (let i = 0; i < 13; i++) {
    if (i === 6) midCheckpoint(b);
    b.gapJump(2.5);
    b.springLedge(2.8);
    if (i === 6) b.starAt(b.cursorX - 2.5, 1);
    if (i === 12) b.starAt(b.cursorX - 2.5, 1);
  }
  b.springLedgeDoor(2.4);
  return finish(b, 6, "SWAP!", [0]);
}

function room8(): RoomDef {
  const b = new CourseBuilder("r8");
  b.groundAt(-8, -3.2, 0);
  b.moverAt({ minX: -2.7, maxX: -1.3, minY: 1.1, maxY: 1.45 }, "y", 1.7, 1.3);
  b.ledgeAt(-0.6, 1.6, 2.3);
  b.moverAt({ minX: 2.2, maxX: 4, minY: 1.95, maxY: 2.3 }, "x", 1, 1.4);
  b.ledgeAt(5.2, 8, 2.8);
  b.groundAt(-3.2, 11, 0);
  b.starAt(-4.6, 1);
  b.waypoint(-3.5, 0.45).waypoint(-2.4, 2).waypoint(0.5, 2.75);
  b.waypoint(3.1, 2.75).waypoint(6.9, 3.25).waypoint(8.2, 0.45);
  b.at(11, 0);
  for (let i = 0; i < 10; i++) {
    if (i === 5) midCheckpoint(b);
    b.moverRide();
    b.gapJump(2.5);
    if (i === 5) b.starAt(b.cursorX - 2.5, 1);
    if (i === 9) b.starAt(b.cursorX - 2.5, 1);
  }
  b.springLedgeDoor(2.8);
  return finish(b, 7, "Escalator", []);
}

function room9(): RoomDef {
  const b = new CourseBuilder("r9");
  b.groundAt(-8, -4, 0);
  b.crumbleAt(-3.5, -2, 0);
  b.groundAt(-1.4, -0.4, 0);
  b.groundAt(0.3, 3.2, 0);
  b.dipAt(-4.5, 2.8);
  b.spikeAt(-0.4, 0.7);
  b.springAt(2.9);
  b.moverAt({ minX: 3.9, maxX: 5.7, minY: 2.05, maxY: 2.4 }, "x", 0.7, 1.5);
  b.ledgeAt(6.2, 8, 2.4);
  b.groundAt(3.2, 12, 0);
  b.checkpointAt(1.6);
  b.cannonAt(-7.1, 0, 2.2, 2.4, 1);
  b.starAt(-4.7, 1);
  b.waypoint(-2.75, 0.45).waypoint(1.6, 0.45);
  b.waypoint(2.9, 0.45).waypoint(4.8, 2.85).waypoint(8.4, 0.45);
  b.at(12, 0);
  for (let i = 0; i < 6; i++) {
    b.gapJump(2.5);
    b.springLedge(2.8);
    if (i === 3) midCheckpoint(b);
    b.crumbleRun(3);
    spikeCycle(b);
    if (i === 2) b.starAt(b.cursorX - 2.5, 1);
    if (i === 5) b.starAt(b.cursorX - 2.5, 1);
  }
  b.springLedgeDoor(2.4);
  return finish(b, 8, "The gauntlet", [0.8]);
}

function room10(): RoomDef {
  const b = new CourseBuilder("r10");
  b.groundAt(-8, -5, 0);
  b.crumbleAt(-4.5, -3.1, 0);
  b.crumbleAt(-2.5, -1, 0);
  b.groundAt(-1.4, 0.2, 0);
  b.groundAt(0.9, 3, 0);
  b.dipAt(-5.5, 3.4);
  b.spikeAt(0.2, 0.7);
  b.springAt(2.6);
  b.moverAt({ minX: 3.7, maxX: 5.1, minY: 1.3, maxY: 1.65 }, "y", 1.5, 1.4);
  b.ledgeAt(5.9, 8, 2.8);
  b.groundAt(3, 12, 0);
  b.checkpointAt(1.6);
  b.cannonAt(-6.9, 0, 2.6, 2.4, 0.6);
  b.cannonAt(1.5, 0, 1.2, 2.8, 1.8);
  b.starAt(-3.8, 1.2);
  b.waypoint(-3.8, 0.45).waypoint(-1.75, 0.45).waypoint(-0.6, 0.45);
  b.waypoint(2.6, 0.45).waypoint(4.4, 3).waypoint(7.1, 3.25);
  b.waypoint(8.6, 0.45);
  b.at(12, 0);
  for (let i = 0; i < 6; i++) {
    b.crumbleRun(3);
    b.gapJump(2.8);
    if (i === 3) midCheckpoint(b);
    b.springLedge(2.8);
    b.flat(3);
    b.cannonAt(b.cursorX - 1, 0, 1.1, 2.6, 0.5);
    b.gapJump(2.8);
    if (i === 2) b.starAt(b.cursorX - 2.5, 1);
    if (i === 5) b.starAt(b.cursorX - 2.5, 1);
  }
  b.springLedgeDoor(2.8);
  return finish(b, 9, "Finale", [-2.2, 2.4]);
}

/** All 10 long campaign courses in PRD §7.4 order. */
export function buildCampaignRooms(): RoomDef[] {
  return [
    room1(),
    room2(),
    room3(),
    room4(),
    room5(),
    room6(),
    room7(),
    room8(),
    room9(),
    room10(),
  ];
}
