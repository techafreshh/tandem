/** Horizontal world extents a room lives inside (camera + body clamp). */
export interface WorldBounds {
  minX: number;
  maxX: number;
}

export const DEFAULT_WORLD_BOUNDS: WorldBounds = { minX: -8, maxX: 8 };

/** Fills missing/invalid bound fields with the legacy [-8, 8] frame. */
export function resolveWorldBounds(bounds?: Partial<WorldBounds> | null): WorldBounds {
  const minX = bounds?.minX;
  const maxX = bounds?.maxX;
  return {
    minX: typeof minX === "number" && Number.isFinite(minX) ? minX : DEFAULT_WORLD_BOUNDS.minX,
    maxX: typeof maxX === "number" && Number.isFinite(maxX) ? maxX : DEFAULT_WORLD_BOUNDS.maxX,
  };
}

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
  // World toys (issue #6): spring launch, splat visibility window, and the
  // default crumble timer. All must land speeds/times inside the PRD bands
  // (spring >= +12 tiles/s, respawn shown <= 0.5 s, crumble <= 1.0 s).
  SPRING_VELOCITY: 17,
  SPRING_BOOST_TIME: 0.35,
  SPLAT_TIME: 0.4,
  CRUMBLE_TIME: 0.6,
  CANNON_PERIOD: 2.4,
  // Role-swap banner stays readable well past the 0.8 s minimum.
  SWAP_BANNER_TIME: 1.2,
  // Versus race mode (#15): an 8-tile leader-camera view (half the co-op
  // frame) so a trailer can actually fall >1.5 screens behind the leader
  // inside a 16-tile room, a 1.0 s star speed burst at 1.5x run speed,
  // bubble-wrap beyond 1.5 screens, and a best-of-5 match (first to 3).
  VERSUS_VIEW_WIDTH: 8,
  VERSUS_STAR_BURST_TIME: 1.0,
  VERSUS_SPEED_MULTIPLIER: 1.5,
  VERSUS_BUBBLE_WRAP_SCREENS: 1.5,
  VERSUS_WIN_SCORE: 3,
  VERSUS_BANNER_TIME: 2.0,
  VERSUS_CAMERA_SMOOTHING: 6,
  // Campaign head start in versus (#101, PRD §7.6): the richer player
  // begins a round exactly this many tiles ahead — flat, not per star.
  VERSUS_HEAD_START_TILES: 1,
  // Party mutators (#16, post-campaign flavour only): low gravity at
  // 0.5x both gravities roughly doubles jump apex and time-to-apex
  // (acceptance needs only +20%), slippery floor eases grounded vx
  // toward its target at 24 tiles/s^2 (a full-speed release coasts
  // ~1.3 tiles instead of stopping in one step), and giant head
  // scales the whole blob group by 1.8x.
  MUTATOR_LOW_GRAVITY_MULTIPLIER: 0.5,
  MUTATOR_SLIPPERY_ACCELERATION: 24,
  MUTATOR_GIANT_HEAD_SCALE: 1.8,
  // Bot partner (#12): fills whichever role a human left unclaimed. The
  // reaction delay must stay inside the 0.12-0.25 s acceptance band, so
  // the sampled range is clamped tighter ([0.15, 0.21]) to leave margin
  // for an external probe's trigger-point definition.
  BOT_LOOKAHEAD_TILES: 1.75,
  BOT_REACTION_MIN_SECONDS: 0.15,
  BOT_REACTION_MAX_SECONDS: 0.21,
  BOT_JUMP_HOLD_MIN_SECONDS: 0.3,
  BOT_JUMP_HOLD_MAX_SECONDS: 0.45,
  BOT_WOBBLE_AMPLITUDE_TILES: 0.55,
  BOT_WOBBLE_PERIOD_SECONDS: 1.7,
  BOT_WOBBLE_DEADZONE_TILES: 0.18,
  BOT_HESITATION_PERIOD_SECONDS: 2.9,
  BOT_HESITATION_SECONDS: 0.22,
  BOT_WAYPOINT_REACH_TILES: 0.45,
  BOT_LEDGE_SLOW_TILES: 1.1,
  BOT_LEDGE_WALK_SECONDS: 0.55,
  BOT_LEDGE_PAUSE_SECONDS: 0.35,
  BOT_FOOT_SUPPORT_TOLERANCE_TILES: 0.4,
  BOT_BLOCKED_STEP_TILES: 0.65,
  BOT_BLOCKED_HEIGHT_TILES: 0.45,
  BOT_WAYPOINT_JUMP_HEIGHT_TILES: 0.55,
  BOT_WAYPOINT_JUMP_MIN_TILES: 0.3,
  BOT_WAYPOINT_JUMP_MAX_TILES: 2.4,
  BOT_HIGH_TARGET_TILES: 1.2,
  BOT_SPRING_CANCEL_VY: 1.2,
  // HOP rearm cooldown (#12 repair): counted from when a jump was
  // scheduled/fired, so a jump's airtime normally elapses it before
  // landing and the retry delay stays the reaction band above. Must
  // stay >= BOT_REACTION_MAX_SECONDS so a just-fired jump cannot rearm
  // while its hold is still the reason the sensor is quiet.
  BOT_REARM_COOLDOWN_SECONDS: 0.25,
} as const;

/** Room 1: flat ground with one gap (x 0.5..2.5). */
export const PLATFORMS: Rect[] = [
  { minX: -8, maxX: 0.5, minY: -1.2, maxY: 0 },
  { minX: 2.5, maxX: 8, minY: -1.2, maxY: 0 },
];

export const DOOR_RECT: Rect = { minX: 6.3, maxX: 7.5, minY: 0, maxY: 2.6 };

/** Body centre at spawn; feet rest on the ground top (y = 0). */
export const SPAWN = { x: -6, y: TUNING.BODY_HALF_H } as const;

/** A solid the body collides with, tagged so movers/crumbles can find riders. */
export interface SolidRect extends Rect {
  id?: string;
  kind?: string;
}
