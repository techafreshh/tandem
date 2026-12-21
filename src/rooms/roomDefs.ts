import type { WorldDef } from "./hazards";
import { buildCampaignRooms } from "./courses";

/**
 * The 10 campaign rooms (PRD §7.4, issues #10/#120). The long-course
 * geometry lives in `src/rooms/courses.ts`, composed through
 * `src/rooms/courseBuilder.ts`; this module owns the `RoomDef` shape
 * and the campaign list itself. Every room is a long eastward course
 * inside its own `bounds` (spawn on ground at x=-6, door at the far
 * east), sized so the bot clears it inside the 30-60s par band.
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

/** All 10 campaign rooms in PRD §7.4 order (index 0-9). */
export const ROOM_DEFS: readonly RoomDef[] = buildCampaignRooms();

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
    bounds: room.bounds,
  };
}
