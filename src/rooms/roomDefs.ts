import { createRoom1WorldDef, type PlatformDef, type WorldDef } from "./hazards";
import type { Rect } from "../config/tuning";

/**
 * The 10 campaign rooms as data (PRD §7.4, issue #10): one flat `RoomDef`
 * per room — the `WorldDef` geometry plus campaign metadata (`index`,
 * `parSeconds`, `botWaypoints`). Later slices (bot #12, verify
 * #14) consume these same entries instead of hand-coded levels. All rooms
 * fit the shipped 16-unit frame (x in [-8, 8], spawn on ground at x=-6).
 */
export interface RoomDef extends WorldDef {
  index: number;
  roomNumber: number;
  /** Design par time in seconds; every room sits inside the 30-60 band. */
  parSeconds: number;
  /** Body-centre path from spawn to the door (last point inside the door). */
  botWaypoints: { x: number; y: number }[];
  /** Alias of `swapAtX` (same array): x positions of the role-swap triggers. */
  swapTriggers: number[];
  /**
   * Gentle camera roll in degrees (render-only, #102). Room 2's tilt
   * hides its gap from the steerer (PRD §7.4); every other room is 0.
   */
  cameraTiltDegrees: number;
}

export type CampaignRoomDef = RoomDef;

function ground(id: string, minX: number, maxX: number, top = 0): PlatformDef {
  return { id, kind: "static", rect: { minX, maxX, minY: top - 1.2, maxY: top } };
}

function ledge(id: string, minX: number, maxX: number, top: number): PlatformDef {
  return { id, kind: "static", rect: { minX, maxX, minY: top - 0.35, maxY: top } };
}

function crumble(id: string, minX: number, maxX: number, top = 0): PlatformDef {
  return {
    id,
    kind: "crumbling",
    rect: { minX, maxX, minY: top - 0.35, maxY: top },
    fallAfter: 0.6,
  };
}

/** Door rect of the standard 1.2 x 2.6 size standing on `baseY`. */
function doorAt(minX: number, baseY: number): Rect {
  return { minX, maxX: minX + 1.2, minY: baseY, maxY: baseY + 2.6 };
}

function spring(id: string, x: number, surfaceTop = 0): WorldDef["springs"][number] {
  return {
    id,
    rect: { minX: x - 0.3, maxX: x + 0.3, minY: surfaceTop, maxY: surfaceTop + 0.28 },
  };
}

function checkpoint(
  id: string,
  x: number,
  surfaceTop = 0,
): WorldDef["checkpoints"][number] {
  return {
    id,
    rect: { minX: x - 0.3, maxX: x + 0.3, minY: surfaceTop, maxY: surfaceTop + 1.9 },
    respawn: { x, y: surfaceTop + 0.45 },
  };
}

function makeRoom(
  index: number,
  parSeconds: number,
  botWaypoints: RoomDef["botWaypoints"],
  def: WorldDef,
  cameraTiltDegrees = 0,
): RoomDef {
  return {
    ...def,
    index,
    roomNumber: index + 1,
    parSeconds,
    botWaypoints,
    swapTriggers: def.swapAtX,
    cameraTiltDegrees,
  };
}

// Room 1 reuses the shipped #6 course verbatim; only the display name is
// swapped in so boot and map-loaded Room 1 can never drift apart.
const room1 = createRoom1WorldDef();

const RAW_ROOM_DEFS: RoomDef[] = [
  makeRoom(
    0,
    30,
    [
      { x: -6, y: 0.45 },
      { x: 0.2, y: 0.45 },
      { x: 1.5, y: 1.8 },
      { x: 2.8, y: 0.45 },
      { x: 6.9, y: 1.3 },
    ],
    { ...room1, name: "Meet your hands" },
  ),
  makeRoom(
    1,
    35,
    [
      { x: -6, y: 0.45 },
      { x: -3.5, y: 0.45 },
      { x: -1.75, y: 2.45 },
      { x: 1.75, y: 1.65 },
      { x: 6.9, y: 1.3 },
    ],
    {
      name: "Trust fall",
      platforms: [
        ground("r2-ground-left", -8, -4),
        ledge("r2-ledge-high", -3, -0.5, 2),
        ledge("r2-ledge-mid", 0.5, 3, 1.2),
        ground("r2-ground-right", 4, 8),
      ],
      spikes: [],
      springs: [],
      checkpoints: [],
      cannons: [],
      stars: [
        { id: "r2-star-main", x: -4.6, y: 1 },
        { id: "r2-star-gap", x: 3.5, y: 1.3 },
        { id: "r2-star-ledge", x: -1.75, y: 3 },
      ],
      swapAtX: [],
      spawn: { x: -6, y: 0.45 },
      door: doorAt(6.3, 0),
    },
    // #102: the one tilted room — a gentle roll hides the gap.
    3,
  ),
  makeRoom(
    2,
    40,
    [
      { x: -6, y: 0.45 },
      { x: 2.9, y: 0.45 },
      { x: 5.5, y: 3.25 },
      { x: 6.2, y: 4.1 },
    ],
    {
      name: "Springs",
      platforms: [
        ground("r3-ground-left", -8, 0),
        ground("r3-ground-right", 2, 8),
        ledge("r3-ledge-left", -4.6, -2, 2.6),
        ledge("r3-ledge-right", 4, 7, 2.8),
      ],
      spikes: [],
      springs: [spring("r3-spring-left", -3.2), spring("r3-spring-right", 3)],
      checkpoints: [],
      cannons: [],
      stars: [
        { id: "r3-star-gap", x: 1, y: 1.4 },
        { id: "r3-star-left-ledge", x: -3.3, y: 3.6 },
        { id: "r3-star-right-ledge", x: 4.6, y: 3.8 },
      ],
      swapAtX: [],
      spawn: { x: -6, y: 0.45 },
      door: doorAt(5.6, 2.8),
    },
  ),
  makeRoom(
    3,
    40,
    [
      { x: -6, y: 0.45 },
      { x: -1.8, y: 0.45 },
      { x: 0.75, y: 2.2 },
      { x: 3.4, y: 0.45 },
      { x: 6.9, y: 1.3 },
    ],
    {
      name: "The long jump",
      platforms: [
        ground("r4-runway", -8, -1.5),
        ground("r4-ground-right", 3, 8),
        ledge("r4-ledge-right", 4.2, 6.2, 1.8),
      ],
      spikes: [],
      springs: [],
      checkpoints: [],
      cannons: [],
      stars: [
        { id: "r4-star-runway", x: -4.5, y: 1 },
        { id: "r4-star-gap", x: 0.75, y: 1.7 },
        { id: "r4-star-ledge", x: 5.2, y: 2.8 },
      ],
      swapAtX: [],
      spawn: { x: -6, y: 0.45 },
      door: doorAt(6.3, 0),
    },
  ),
  makeRoom(
    4,
    45,
    [
      { x: -6, y: 0.45 },
      { x: -2.75, y: 0.45 },
      { x: -0.1, y: 0.45 },
      { x: 2.7, y: 0.45 },
      { x: 6.9, y: 1.3 },
    ],
    {
      name: "Crumbles",
      platforms: [
        ground("r5-ground-left", -8, -4),
        crumble("r5-crumble-1", -3.5, -2),
        crumble("r5-crumble-2", -1, 0.8),
        crumble("r5-crumble-3", 1.8, 3.6),
        ground("r5-ground-right", 4.2, 8),
        ledge("r5-ledge-elevated", 4.6, 6, 2.2),
      ],
      spikes: [],
      springs: [],
      checkpoints: [],
      cannons: [],
      stars: [
        { id: "r5-star-main", x: -4.6, y: 1 },
        { id: "r5-star-crumbles", x: -0.1, y: 1.2 },
        { id: "r5-star-elevated", x: 5.3, y: 3.2 },
      ],
      swapAtX: [],
      spawn: { x: -6, y: 0.45 },
      door: doorAt(6.3, 0),
    },
  ),
  makeRoom(
    5,
    45,
    [
      { x: -6, y: 0.45 },
      { x: -2.25, y: 1.2 },
      { x: 0.8, y: 1.2 },
      { x: 3.1, y: 1.2 },
      { x: 7.2, y: 1.3 },
    ],
    {
      name: "Cannon alley",
      platforms: [
        ground("r6-ground", -8, 8),
        ledge("r6-ledge-elevated", 4.4, 6.2, 2),
      ],
      spikes: [
        { id: "r6-spikes-1", rect: { minX: -2.6, maxX: -1.9, minY: 0, maxY: 0.5 } },
        { id: "r6-spikes-2", rect: { minX: 0.4, maxX: 1.2, minY: 0, maxY: 0.5 } },
        { id: "r6-spikes-3", rect: { minX: 2.8, maxX: 3.4, minY: 0, maxY: 0.5 } },
      ],
      springs: [],
      checkpoints: [],
      cannons: [
        { id: "r6-cannon-1", x: -4.2, y: 0, angle: 2.4, period: 2.2, phase: 0.8, count: 22 },
        { id: "r6-cannon-2", x: 2, y: 0, angle: 0.9, period: 2.6, phase: 1.6, count: 22 },
      ],
      stars: [
        { id: "r6-star-main", x: -5, y: 1 },
        { id: "r6-star-spikes", x: 0.8, y: 1.4 },
        { id: "r6-star-elevated", x: 5.3, y: 3 },
      ],
      swapAtX: [],
      spawn: { x: -6, y: 0.45 },
      door: doorAt(6.6, 0),
    },
  ),
  makeRoom(
    6,
    50,
    [
      { x: -6, y: 0.45 },
      { x: 0.25, y: 1.6 },
      { x: 2.9, y: 0.45 },
      { x: 5, y: 2.85 },
      { x: 5.6, y: 3.7 },
    ],
    {
      name: "SWAP!",
      platforms: [
        ground("r7-ground-left", -8, -1),
        ground("r7-ground-right", 1.5, 8),
        ledge("r7-ledge-elevated", 3.8, 6.4, 2.4),
      ],
      spikes: [],
      springs: [spring("r7-spring-main", 2.9)],
      checkpoints: [],
      cannons: [],
      stars: [
        { id: "r7-star-main", x: -4.5, y: 1 },
        { id: "r7-star-gap", x: 0.25, y: 1.4 },
        { id: "r7-star-elevated", x: 4.4, y: 3.4 },
      ],
      swapAtX: [0],
      spawn: { x: -6, y: 0.45 },
      door: doorAt(5, 2.4),
    },
  ),
  makeRoom(
    7,
    55,
    [
      { x: -6, y: 0.45 },
      { x: -2.4, y: 2 },
      { x: 0.5, y: 2.75 },
      { x: 3.1, y: 2.75 },
      { x: 6.9, y: 4.1 },
    ],
    {
      name: "Escalator",
      platforms: [
        ground("r8-ground-left", -8, -3.2),
        {
          id: "r8-mover-lift",
          kind: "moving",
          rect: { minX: -2.7, maxX: -1.3, minY: 1.1, maxY: 1.45 },
          axis: "y",
          range: 1.7,
          speed: 1.3,
        },
        ledge("r8-ledge-mid", -0.6, 1.6, 2.3),
        {
          id: "r8-mover-shuttle",
          kind: "moving",
          rect: { minX: 2.2, maxX: 4, minY: 1.95, maxY: 2.3 },
          axis: "x",
          range: 1,
          speed: 1.4,
        },
        ledge("r8-final-platform", 5.2, 8, 2.8),
      ],
      spikes: [],
      springs: [],
      checkpoints: [],
      cannons: [],
      stars: [
        { id: "r8-star-main", x: -4.6, y: 1 },
        { id: "r8-star-lift", x: -2, y: 3.9 },
        { id: "r8-star-final", x: 5.9, y: 3.8 },
      ],
      swapAtX: [],
      spawn: { x: -6, y: 0.45 },
      door: doorAt(6.3, 2.8),
    },
  ),
  makeRoom(
    8,
    60,
    [
      { x: -6, y: 0.45 },
      { x: -2.75, y: 0.45 },
      { x: 1.6, y: 0.45 },
      { x: 2.9, y: 0.45 },
      { x: 4.8, y: 2.85 },
      { x: 7.2, y: 3.7 },
    ],
    {
      name: "The gauntlet",
      platforms: [
        ground("r9-ground-left", -8, -4),
        crumble("r9-crumble-1", -3.5, -2),
        ground("r9-ground-mid", -1.4, 3.2),
        {
          id: "r9-mover-bridge",
          kind: "moving",
          rect: { minX: 3.9, maxX: 5.7, minY: 2.05, maxY: 2.4 },
          axis: "x",
          range: 0.7,
          speed: 1.5,
        },
        ledge("r9-final-platform", 6.2, 8, 2.4),
      ],
      spikes: [
        { id: "r9-spikes-mid", rect: { minX: -0.4, maxX: 0.3, minY: 0, maxY: 0.5 } },
      ],
      springs: [spring("r9-spring-main", 2.9)],
      checkpoints: [checkpoint("r9-checkpoint-mid", 1.6)],
      cannons: [
        { id: "r9-cannon-main", x: -7.1, y: 0, angle: 2.2, period: 2.4, phase: 1, count: 24 },
      ],
      stars: [
        { id: "r9-star-main", x: -4.7, y: 1 },
        { id: "r9-star-crumble", x: -2.75, y: 1.3 },
        { id: "r9-star-mover", x: 5, y: 3.4 },
      ],
      swapAtX: [0.8],
      spawn: { x: -6, y: 0.45 },
      door: doorAt(6.6, 2.4),
    },
  ),
  makeRoom(
    9,
    60,
    [
      { x: -6, y: 0.45 },
      { x: -3.8, y: 0.45 },
      { x: -1.75, y: 0.45 },
      { x: -0.6, y: 0.45 },
      { x: 2.6, y: 0.45 },
      { x: 4.4, y: 3 },
      { x: 7.1, y: 4.1 },
    ],
    {
      name: "Finale",
      platforms: [
        ground("r10-ground-left", -8, -5),
        crumble("r10-crumble-1", -4.5, -3.1),
        crumble("r10-crumble-2", -2.5, -1),
        ground("r10-ground-mid", -0.5, 3),
        {
          id: "r10-mover-lift",
          kind: "moving",
          rect: { minX: 3.7, maxX: 5.1, minY: 1.3, maxY: 1.65 },
          axis: "y",
          range: 1.5,
          speed: 1.4,
        },
        ledge("r10-final-platform", 5.9, 8, 2.8),
      ],
      spikes: [
        { id: "r10-spikes-mid", rect: { minX: 0.2, maxX: 0.9, minY: 0, maxY: 0.5 } },
      ],
      springs: [spring("r10-spring-main", 2.6)],
      // Respawn body must clear r10-spikes-mid (x 0.2-0.9): at x=-0.6 the
      // body's right edge is -0.15, west of the spike hitbox and shrunk edge.
      checkpoints: [checkpoint("r10-checkpoint-mid", -0.6)],
      cannons: [
        { id: "r10-cannon-left", x: -6.9, y: 0, angle: 2.6, period: 2.4, phase: 0.6, count: 24 },
        { id: "r10-cannon-mid", x: 1.5, y: 0, angle: 1.2, period: 2.8, phase: 1.8, count: 24 },
      ],
      stars: [
        { id: "r10-star-main", x: -3.8, y: 1.2 },
        { id: "r10-star-crumble", x: -1.75, y: 1.3 },
        { id: "r10-star-final", x: 6.3, y: 3.8 },
      ],
      swapAtX: [-2.2, 2.4],
      spawn: { x: -6, y: 0.45 },
      door: doorAt(6.5, 2.8),
    },
  ),
];

/** All 10 campaign rooms in PRD §7.4 order (index 0-9). */
export const ROOM_DEFS: readonly RoomDef[] = RAW_ROOM_DEFS;

/** Back-compatible alias: the map and its tests consume this name. */
export const CAMPAIGN_ROOMS: readonly RoomDef[] = ROOM_DEFS;

/** The `WorldDef` fields of a room, for `createWorldState`. */
export function worldDefForRoom(room: RoomDef): WorldDef {
  return {
    name: room.name,
    platforms: room.platforms,
    spikes: room.spikes,
    springs: room.springs,
    checkpoints: room.checkpoints,
    cannons: room.cannons,
    stars: room.stars,
    swapAtX: room.swapAtX,
    spawn: room.spawn,
    door: room.door,
  };
}
