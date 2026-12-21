import {
  DOOR_RECT,
  PLATFORMS,
  SPAWN,
  TUNING,
  type Rect,
  type WorldBounds,
} from "../config/tuning";

/**
 * Data-driven hazard/toy definitions (issue #6). Pure data + the pooled
 * confetti simulation; `src/physics/world.ts` owns the runtime stepping and
 * `src/render/toys.ts` owns the meshes. Rooms later swap `WorldDef` values
 * without touching either system.
 */

export type PlatformKind = "static" | "moving" | "crumbling";

export interface PlatformDef {
  id: string;
  kind: PlatformKind;
  rect: Rect;
  /** Moving platforms only: travel axis. */
  axis?: "x" | "y";
  /** Moving platforms only: peak-to-peak distance from `rect` along `axis`. */
  range?: number;
  /** Moving platforms only: travel speed in tiles/s. */
  speed?: number;
  /** Crumbling platforms only: seconds stood on before it falls (≤ 1.0). */
  fallAfter?: number;
}

export interface SpikeDef {
  id: string;
  rect: Rect;
}

export interface SpringDef {
  id: string;
  rect: Rect;
  /** Launch speed in tiles/s; defaults to TUNING.SPRING_VELOCITY. */
  velocity?: number;
}

export interface CheckpointDef {
  id: string;
  rect: Rect;
  /** Body centre at respawn once this checkpoint has been crossed. */
  respawn: { x: number; y: number };
}

export interface StarDef {
  id: string;
  /** Star centre in world units; collection tests a 0.7x0.7 rect here. */
  x: number;
  y: number;
}

export interface CannonDef {
  id: string;
  x: number;
  y: number;
  /** Barrel direction in radians (0 = +x), confetti burst centreline. */
  angle: number;
  period: number;
  /** Seconds until the first volley; volleys repeat every `period`. */
  phase?: number;
  count?: number;
}

export interface WorldDef {
  name: string;
  platforms: PlatformDef[];
  spikes: SpikeDef[];
  springs: SpringDef[];
  checkpoints: CheckpointDef[];
  cannons: CannonDef[];
  stars: StarDef[];
  /** X positions of the role-swap triggers (rooms 7/9/10; consumed by `stepWorld`). */
  swapAtX: number[];
  spawn: { x: number; y: number };
  door: Rect;
  /** Horizontal extents; omitted = legacy [-8, 8] (unit-test fixtures). */
  bounds?: WorldBounds;
}

/**
 * Legacy toys fixture (no longer the campaign Room 1, which
 * `src/rooms/courses.ts` builds): a toys course over the original run:
 * the main ground path stays clear (gap jump, then door), while spikes sit
 * just left of spawn, a candy crumble bridges the gap at ground level, a
 * spring + moving platform float over the right ground, and the checkpoint
 * guarding the door makes post-checkpoint deaths respawn beside it.
 */
export function createRoom1WorldDef(): WorldDef {
  return {
    name: "room-1",
    platforms: [
      ...PLATFORMS.map((rect, index) => ({
        id: `ground-${index}`,
        kind: "static" as PlatformKind,
        rect: { ...rect },
      })),
      {
        id: "crumble-bridge",
        kind: "crumbling",
        rect: { minX: 0.5, maxX: 2.0, minY: -0.35, maxY: 0 },
        fallAfter: TUNING.CRUMBLE_TIME,
      },
      {
        id: "mover-elevated",
        kind: "moving",
        rect: { minX: 3.55, maxX: 5.35, minY: 2.0, maxY: 2.35 },
        axis: "x",
        range: 0.9,
        speed: 1.5,
      },
    ],
    spikes: [
      {
        id: "spikes-left",
        rect: { minX: -7.7, maxX: -6.95, minY: 0, maxY: 0.5 },
      },
    ],
    springs: [
      {
        id: "spring-right",
        rect: { minX: 2.7, maxX: 3.3, minY: 0, maxY: 0.28 },
        velocity: TUNING.SPRING_VELOCITY,
      },
    ],
    checkpoints: [
      {
        id: "checkpoint-right",
        rect: { minX: 5.05, maxX: 5.65, minY: 0, maxY: 1.9 },
        respawn: { x: 5.35, y: TUNING.BODY_HALF_H },
      },
    ],
    cannons: [
      {
        id: "cannon-right",
        x: 5.95,
        y: 0,
        angle: Math.PI * 0.72,
        period: TUNING.CANNON_PERIOD,
        phase: 1.2,
        count: 26,
      },
    ],
    stars: [
      { id: "r1-star-gap", x: 1.5, y: 1.4 },
      { id: "r1-star-ground", x: 4, y: 1 },
      { id: "r1-star-elevated", x: 4.45, y: 3.4 },
    ],
    swapAtX: [],
    spawn: { x: SPAWN.x, y: SPAWN.y },
    door: { ...DOOR_RECT },
  };
}

// --- Pooled confetti -------------------------------------------------------
// Fixed-capacity pool: bursts reuse dead slots (and wrap over the oldest
// slot when saturated) so volleys never allocate mid-frame.

export interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  rotation: number;
  spin: number;
  colorIndex: number;
  active: boolean;
}

export interface ConfettiPool {
  capacity: number;
  particles: ConfettiParticle[];
  spawnBurst: (
    x: number,
    y: number,
    angle: number,
    count?: number,
    speed?: number,
  ) => void;
  update: (dt: number) => void;
  activeCount: () => number;
}

export function createConfettiPool(capacity = 240): ConfettiPool {
  const particles: ConfettiParticle[] = Array.from({ length: capacity }, () => ({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    life: 0,
    maxLife: 1,
    rotation: 0,
    spin: 0,
    colorIndex: 0,
    active: false,
  }));
  let cursor = 0;

  function nextSlot(): ConfettiParticle {
    for (let i = 0; i < capacity; i++) {
      const index = (cursor + i) % capacity;
      if (!particles[index].active) {
        cursor = (index + 1) % capacity;
        return particles[index];
      }
    }
    const particle = particles[cursor];
    cursor = (cursor + 1) % capacity;
    return particle;
  }

  return {
    capacity,
    particles,
    spawnBurst(x, y, angle, count = 24, speed = 6) {
      for (let i = 0; i < count; i++) {
        const particle = nextSlot();
        const spread = angle + (Math.random() - 0.5) * 1.1;
        const velocity = speed * (0.55 + Math.random() * 0.8);
        particle.x = x;
        particle.y = y;
        particle.vx = Math.cos(spread) * velocity;
        particle.vy = Math.sin(spread) * velocity;
        particle.maxLife = 0.7 + Math.random() * 0.6;
        particle.life = particle.maxLife;
        particle.rotation = Math.random() * Math.PI * 2;
        particle.spin = (Math.random() - 0.5) * 14;
        particle.colorIndex = Math.floor(Math.random() * 5);
        particle.active = true;
      }
    },
    update(dt) {
      const step = Math.max(0, dt);
      for (const particle of particles) {
        if (!particle.active) continue;
        particle.life -= step;
        if (particle.life <= 0) {
          particle.active = false;
          continue;
        }
        particle.vy -= 6.5 * step;
        particle.vx *= Math.max(0, 1 - 1.6 * step);
        particle.vy *= Math.max(0, 1 - 0.7 * step);
        particle.x += particle.vx * step;
        particle.y += particle.vy * step;
        particle.rotation += particle.spin * step;
      }
    },
    activeCount() {
      let count = 0;
      for (const particle of particles) {
        if (particle.active) count++;
      }
      return count;
    },
  };
}
