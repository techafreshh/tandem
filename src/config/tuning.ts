export interface Rect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export const TUNING = {
  SIM_DT: 1 / 60,
  RUN_SPEED: 8,
  JUMP_VELOCITY: 14.3,
  GRAVITY_RISE: 30,
  GRAVITY_FALL: 45,
  MAX_FALL_SPEED: 20,
  JUMP_CUT_MULTIPLIER: 0.45,
  // Released-jump rise gravity: makes a tap fall short even when the
  // press+release edges collapse into a single sim step (no cut edge seen).
  JUMP_RELEASE_GRAVITY_MULTIPLIER: 2.5,
  COYOTE_TIME: 0.10,
  JUMP_BUFFER_TIME: 0.12,
  BODY_HALF_W: 0.45,
  BODY_HALF_H: 0.45,
  VIEW_WIDTH: 16,
  VIEW_CENTER_Y: 1.0,
  KILL_Y: -3.5,
} as const;

/** Room 1: flat ground with one gap (x 0.5..2.5). */
export const PLATFORMS: Rect[] = [
  { minX: -8, maxX: 0.5, minY: -1.2, maxY: 0 },
  { minX: 2.5, maxX: 8, minY: -1.2, maxY: 0 },
];

export const DOOR_RECT: Rect = { minX: 6.3, maxX: 7.5, minY: 0, maxY: 2.6 };

/** Body centre at spawn; feet rest on the ground top (y = 0). */
export const SPAWN = { x: -6, y: TUNING.BODY_HALF_H } as const;
