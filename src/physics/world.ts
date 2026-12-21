import { resolveWorldBounds, TUNING, type Rect, type SolidRect } from "../config/tuning";
import {
  createRoom1WorldDef,
  type CannonDef,
  type CheckpointDef,
  type PlatformDef,
  type PlatformKind,
  type SpikeDef,
  type SpringDef,
  type StarDef,
  type WorldDef,
} from "../rooms/hazards";
import { killBody, stepBody, type BodyState, type RoleInput } from "./body";

/**
 * Tile-AABB world stepper (issue #6): moving platforms carry their rider,
 * crumbling candy falls after its stand timer, springs launch, spikes
 * splat-respawn, checkpoints move the respawn point, cannons fire visual
 * volleys. Every toy outcome is emitted as a small event for audio / HUD /
 * confetti subscribers, and mirrored in plain counters on the world state.
 */

export type WorldEvent =
  | {
      type: "spring";
      springId: string;
      x: number;
      y: number;
      velocity: number;
    }
  | {
      type: "death";
      cause: "spikes" | "fall";
      x: number;
      y: number;
      deaths: number;
      respawnX: number;
      respawnY: number;
    }
  | {
      type: "splat";
      cause: "spikes" | "fall";
      x: number;
      y: number;
      deaths: number;
    }
  | { type: "respawn"; x: number; y: number; cause: "spikes" | "fall" }
  | {
      type: "checkpoint";
      checkpointId: string;
      index: number;
      x: number;
      y: number;
      respawnX: number;
      respawnY: number;
    }
  | { type: "crumble-fall"; platformId: string; x: number; y: number }
  | {
      type: "swap";
      index: number;
      triggerX: number;
      x: number;
      y: number;
      count: number;
    }
  | { type: "star"; starId: string; x: number; y: number; stars: number }
  | {
      type: "cannon";
      cannonId: string;
      x: number;
      y: number;
      angle: number;
      volley: number;
      count: number;
    };

export type CrumbleState = "idle" | "crumbling" | "falling" | "fallen";

export interface PlatformState {
  def: PlatformDef;
  id: string;
  kind: PlatformKind;
  /** Current rect (movers slide it, fallen crumbles drop it). */
  rect: Rect;
  baseRect: Rect;
  /** Offset along the travel axis for movers this step. */
  deltaX: number;
  deltaY: number;
  offset: number;
  crumbleTimer: number;
  crumbleState: CrumbleState;
  fallVy: number;
  fallenDistance: number;
}

export interface SpringState {
  def: SpringDef;
  cooldown: number;
}

export interface StarState {
  def: StarDef;
  id: string;
  collected: boolean;
}

export interface CannonState {
  def: CannonDef;
  nextVolleyIn: number;
  volleys: number;
}

export interface WorldCounters {
  springEvents: number;
  spikeDeaths: number;
  fallDeaths: number;
  cannonVolleys: number;
  checkpointActivations: number;
  crumbleFalls: number;
  starPickups: number;
  swapEvents: number;
}

export interface WorldState {
  def: WorldDef;
  time: number;
  platforms: PlatformState[];
  springs: SpringState[];
  cannons: CannonState[];
  stars: StarState[];
  respawn: { x: number; y: number };
  activeCheckpointIndex: number;
  activeCheckpointId: string | null;
  firedSwapIndexes: number[];
  counters: WorldCounters;
  lastSpringVelocity: number;
  lastSpringAt: number;
  lastDeathCause: "spikes" | "fall" | null;
  recentEvents: WorldEvent[];
  listeners: ((event: WorldEvent) => void)[];
}

function freshPlatform(def: PlatformDef): PlatformState {
  return {
    def,
    id: def.id,
    kind: def.kind,
    rect: { ...def.rect },
    baseRect: { ...def.rect },
    deltaX: 0,
    deltaY: 0,
    offset: 0,
    crumbleTimer: 0,
    crumbleState: "idle",
    fallVy: 0,
    fallenDistance: 0,
  };
}

export function createWorldState(def: WorldDef = createRoom1WorldDef()): WorldState {
  return {
    def,
    time: 0,
    platforms: def.platforms.map(freshPlatform),
    springs: def.springs.map((springDef) => ({ def: springDef, cooldown: 0 })),
    stars: (def.stars ?? []).map((starDef) => ({
      def: starDef,
      id: starDef.id,
      collected: false,
    })),
    cannons: def.cannons.map((cannonDef) => ({
      def: cannonDef,
      nextVolleyIn: cannonDef.phase ?? cannonDef.period,
      volleys: 0,
    })),
    respawn: { ...def.spawn },
    activeCheckpointIndex: -1,
    activeCheckpointId: null,
    firedSwapIndexes: [],
    counters: {
      springEvents: 0,
      spikeDeaths: 0,
      fallDeaths: 0,
      cannonVolleys: 0,
      checkpointActivations: 0,
      crumbleFalls: 0,
      starPickups: 0,
      swapEvents: 0,
    },
    lastSpringVelocity: 0,
    lastSpringAt: -1,
    lastDeathCause: null,
    recentEvents: [],
    listeners: [],
  };
}

export function resetCrumbles(world: WorldState): void {
  for (const platform of world.platforms) {
    if (platform.kind !== "crumbling") continue;
    platform.rect = { ...platform.baseRect };
    platform.crumbleTimer = 0;
    platform.crumbleState = "idle";
    platform.fallVy = 0;
    platform.fallenDistance = 0;
    platform.deltaX = 0;
    platform.deltaY = 0;
  }
}

/** Restart a run: toys fresh, respawn back at the room start. */
export function resetWorldState(world: WorldState, body?: BodyState): void {
  world.time = 0;
  for (const platform of world.platforms) {
    platform.rect = { ...platform.baseRect };
    platform.deltaX = 0;
    platform.deltaY = 0;
    platform.offset = 0;
    platform.crumbleTimer = 0;
    platform.crumbleState = "idle";
    platform.fallVy = 0;
    platform.fallenDistance = 0;
  }
  for (const spring of world.springs) spring.cooldown = 0;
  for (const star of world.stars ?? []) star.collected = false;
  for (const cannon of world.cannons) {
    cannon.nextVolleyIn = cannon.def.phase ?? cannon.def.period;
    cannon.volleys = 0;
  }
  world.respawn = { ...world.def.spawn };
  world.activeCheckpointIndex = -1;
  world.activeCheckpointId = null;
  world.firedSwapIndexes = [];
  world.counters = {
    springEvents: 0,
    spikeDeaths: 0,
    fallDeaths: 0,
    cannonVolleys: 0,
    checkpointActivations: 0,
    crumbleFalls: 0,
    starPickups: 0,
    swapEvents: 0,
  };
  world.lastSpringVelocity = 0;
  world.lastSpringAt = -1;
  world.lastDeathCause = null;
  world.recentEvents = [];
  if (body) {
    body.respawnX = world.def.spawn.x;
    body.respawnY = world.def.spawn.y;
  }
}

/** Subscribe to toy events (audio/HUD/confetti). Returns an unsubscribe fn. */
export function onWorldEvent(
  world: WorldState,
  listener: (event: WorldEvent) => void,
): () => void {
  world.listeners.push(listener);
  return () => {
    world.listeners = world.listeners.filter((candidate) => candidate !== listener);
  };
}

/** Solids the body collides with right now (fallen crumbles excluded). */
export function currentSolids(world: WorldState): SolidRect[] {
  const solids: SolidRect[] = [];
  for (const platform of world.platforms) {
    if (
      platform.kind === "crumbling" &&
      (platform.crumbleState === "falling" || platform.crumbleState === "fallen")
    ) {
      continue;
    }
    solids.push({ ...platform.rect, id: platform.id, kind: platform.kind });
  }
  return solids;
}

function moverOffset(def: PlatformDef, time: number): number {
  const range = def.range ?? 0;
  if (range <= 0) return 0;
  const cycle = range * 2;
  const phase = (time * (def.speed ?? 0)) % cycle;
  return phase < range ? phase : cycle - phase;
}

function shiftRect(rect: Rect, dx: number, dy: number): Rect {
  return {
    minX: rect.minX + dx,
    maxX: rect.maxX + dx,
    minY: rect.minY + dy,
    maxY: rect.maxY + dy,
  };
}

function bodyOverlaps(
  body: BodyState,
  rect: Rect,
  insetX: number,
  insetY: number,
): boolean {
  return (
    body.x - TUNING.BODY_HALF_W < rect.maxX - insetX &&
    body.x + TUNING.BODY_HALF_W > rect.minX + insetX &&
    body.y - TUNING.BODY_HALF_H < rect.maxY - insetY &&
    body.y + TUNING.BODY_HALF_H > rect.minY + insetY
  );
}

function rectCenter(rect: Rect): { x: number; y: number } {
  return { x: (rect.minX + rect.maxX) / 2, y: (rect.minY + rect.maxY) / 2 };
}

/** Advance movers + falling crumbles; returns per-platform delta this step. */
function stepPlatformMotion(world: WorldState, body: BodyState, dt: number): void {
  for (const platform of world.platforms) {
    platform.deltaX = 0;
    platform.deltaY = 0;
    if (platform.kind === "moving") {
      const nextOffset = moverOffset(platform.def, world.time);
      const delta = nextOffset - platform.offset;
      platform.offset = nextOffset;
      if (platform.def.axis === "y") {
        platform.deltaY = delta;
        platform.rect = shiftRect(platform.rect, 0, delta);
      } else {
        platform.deltaX = delta;
        platform.rect = shiftRect(platform.rect, delta, 0);
      }
      // Carry a rider by exactly the platform's own delta this step.
      if (body.grounded && body.groundPlatformId === platform.id) {
        body.x += platform.deltaX;
        body.y += platform.deltaY;
      }
    } else if (
      platform.kind === "crumbling" &&
      platform.crumbleState === "falling"
    ) {
      platform.fallVy += 24 * dt;
      const dy = -platform.fallVy * dt;
      platform.deltaY = dy;
      platform.rect = shiftRect(platform.rect, 0, dy);
      platform.fallenDistance += -dy;
      if (platform.fallenDistance > 7) platform.crumbleState = "fallen";
    }
  }
}

function emit(
  world: WorldState,
  events: WorldEvent[],
  event: WorldEvent,
): void {
  events.push(event);
  world.recentEvents.push(event);
  if (world.recentEvents.length > 40) world.recentEvents.shift();
  for (const listener of [...world.listeners]) listener(event);
}

function emitDeath(
  world: WorldState,
  events: WorldEvent[],
  body: BodyState,
  cause: "spikes" | "fall",
): void {
  world.lastDeathCause = cause;
  emit(world, events, {
    type: "death",
    cause,
    x: body.x,
    y: body.y,
    deaths: body.deaths,
    respawnX: body.respawnX,
    respawnY: body.respawnY,
  });
  emit(world, events, {
    type: "splat",
    cause,
    x: body.x,
    y: body.y,
    deaths: body.deaths,
  });
  emit(world, events, {
    type: "respawn",
    x: body.x,
    y: body.y,
    cause,
  });
}

/** Optional per-step overrides forwarded to the body (party mutators, #16). */
export interface StepWorldOptions {
  gravityMultiplier?: number;
  slipperyFloor?: boolean;
}

/**
 * One fixed world step: platforms move (carrying riders), the body steps
 * against the live solids, then springs/spikes/checkpoints/crumbles/cannons
 * resolve. Returns the events fired this step.
 */
export function stepWorld(
  world: WorldState,
  body: BodyState,
  input: RoleInput,
  dt: number,
  options: StepWorldOptions = {},
): WorldEvent[] {
  const events: WorldEvent[] = [];
  world.time += dt;

  stepPlatformMotion(world, body, dt);

  const deathsBefore = body.deaths;
  stepBody(body, input, dt, {
    solids: currentSolids(world),
    doorRect: world.def.door,
    gravityMultiplier: options.gravityMultiplier,
    slipperyFloor: options.slipperyFloor,
    worldBounds: resolveWorldBounds(world.def.bounds),
  });
  const diedThisStep = body.deaths > deathsBefore;
  if (diedThisStep) {
    world.counters.fallDeaths += body.deaths - deathsBefore;
    emitDeath(world, events, body, "fall");
    resetCrumbles(world);
  }

  if (!body.clear && !diedThisStep) {
    // Springs: landing on (or walking into) the pad while not rising fires
    // the launch. Velocity is set after the body step so the sampled vy in
    // the same tick is the full launch speed.
    for (const spring of world.springs) {
      spring.cooldown = Math.max(0, spring.cooldown - dt);
      if (spring.cooldown > 0) continue;
      if (body.vy > 0.01) continue;
      if (!bodyOverlaps(body, spring.def.rect, 0.02, 0.02)) continue;
      const velocity = spring.def.velocity ?? TUNING.SPRING_VELOCITY;
      body.vy = velocity;
      body.grounded = false;
      body.groundPlatformId = null;
      body.canCutJump = false;
      body.boostTimer = TUNING.SPRING_BOOST_TIME;
      spring.cooldown = 0.3;
      world.counters.springEvents++;
      world.lastSpringVelocity = velocity;
      world.lastSpringAt = world.time;
      emit(world, events, {
        type: "spring",
        springId: spring.def.id,
        x: body.x,
        y: body.y,
        velocity,
      });
      break;
    }

    // Stars: touch collects exactly once; stays collected after death
    // within a run (only resetWorldState restores it).
    for (const star of world.stars ?? []) {
      if (star.collected) continue;
      const rect: Rect = {
        minX: star.def.x - 0.35,
        maxX: star.def.x + 0.35,
        minY: star.def.y - 0.35,
        maxY: star.def.y + 0.35,
      };
      if (!bodyOverlaps(body, rect, 0, 0)) continue;
      star.collected = true;
      world.counters.starPickups++;
      emit(world, events, {
        type: "star",
        starId: star.def.id,
        x: star.def.x,
        y: star.def.y,
        stars: world.counters.starPickups,
      });
    }

    // Spikes: a forgiving shrunk hitbox; touching them splats instantly.
    for (const spike of world.def.spikes) {
      if (!bodyOverlaps(body, spike.rect, 0.08, 0.1)) continue;
      killBody(body);
      world.counters.spikeDeaths++;
      emitDeath(world, events, body, "spikes");
      resetCrumbles(world);
      break;
    }

    // Checkpoints: crossing one moves the respawn point (forward only).
    world.def.checkpoints.forEach((checkpoint: CheckpointDef, index: number) => {
      if (index <= world.activeCheckpointIndex) return;
      if (!bodyOverlaps(body, checkpoint.rect, 0, 0)) return;
      world.activeCheckpointIndex = index;
      world.activeCheckpointId = checkpoint.id;
      world.respawn = { ...checkpoint.respawn };
      body.respawnX = checkpoint.respawn.x;
      body.respawnY = checkpoint.respawn.y;
      world.counters.checkpointActivations++;
      emit(world, events, {
        type: "checkpoint",
        checkpointId: checkpoint.id,
        index,
        x: body.x,
        y: body.y,
        respawnX: checkpoint.respawn.x,
        respawnY: checkpoint.respawn.y,
      });
    });

    // Role swaps: an unfired trigger fires the first step the body is at
    // or past it, regardless of grounded state or height — swaps happen
    // mid-flight and mid-spring (PRD §7.4), and the positional latch also
    // catches teleport-past arrivals. Fires exactly once per trigger per
    // run: stays fired after death (ownership stays swapped), re-armed
    // only by resetWorldState.
    (world.def.swapAtX ?? []).forEach((triggerX: number, index: number) => {
      if (world.firedSwapIndexes.includes(index)) return;
      if (body.x < triggerX) return;
      world.firedSwapIndexes.push(index);
      world.counters.swapEvents++;
      emit(world, events, {
        type: "swap",
        index,
        triggerX,
        x: body.x,
        y: body.y,
        count: world.counters.swapEvents,
      });
    });

    // Crumbles: stand timer runs only while actually stood on.
    if (body.grounded && body.groundPlatformId !== null) {
      for (const platform of world.platforms) {
        if (platform.kind !== "crumbling") continue;
        if (platform.id !== body.groundPlatformId) continue;
        if (platform.crumbleState === "falling" || platform.crumbleState === "fallen") {
          continue;
        }
        platform.crumbleTimer += dt;
        platform.crumbleState = "crumbling";
        const fallAfter = platform.def.fallAfter ?? TUNING.CRUMBLE_TIME;
        if (platform.crumbleTimer >= fallAfter) {
          platform.crumbleState = "falling";
          platform.fallVy = 0;
          world.counters.crumbleFalls++;
          const center = rectCenter(platform.rect);
          emit(world, events, {
            type: "crumble-fall",
            platformId: platform.id,
            x: center.x,
            y: center.y,
          });
        }
      }
    }
  }

  // Cannons: purely visual timed volleys (confetti subscribers listen).
  for (const cannon of world.cannons) {
    cannon.nextVolleyIn -= dt;
    if (cannon.nextVolleyIn > 0) continue;
    cannon.volleys++;
    cannon.nextVolleyIn = cannon.def.period;
    world.counters.cannonVolleys++;
    emit(world, events, {
      type: "cannon",
      cannonId: cannon.def.id,
      x: cannon.def.x,
      y: cannon.def.y + 0.55,
      angle: cannon.def.angle,
      volley: cannon.volleys,
      count: cannon.def.count ?? 24,
    });
  }

  return events;
}

// --- Plain snapshot for the debug/state surface ----------------------------

export interface PlatformSnapshot {
  id: string;
  kind: PlatformKind;
  type: PlatformKind;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  x: number;
  y: number;
  width: number;
  height: number;
  deltaX: number;
  deltaY: number;
  fallen: boolean;
  crumbleTimer: number;
  crumbleTime: number;
  fallAfter: number;
  state: string;
}

export interface WorldSnapshot {
  bounds: { minX: number; maxX: number };
  name: string;
  time: number;
  respawnX: number;
  respawnY: number;
  respawn: { x: number; y: number };
  activeCheckpointIndex: number;
  activeCheckpointId: string | null;
  checkpointX: number;
  checkpointY: number;
  platforms: PlatformSnapshot[];
  movingPlatforms: PlatformSnapshot[];
  movers: PlatformSnapshot[];
  crumblingPlatforms: PlatformSnapshot[];
  crumbles: PlatformSnapshot[];
  spikes: (SpikeDef & { x: number; y: number; width: number; height: number })[];
  springs: (SpringDef & { x: number; y: number; width: number; height: number; cooldown: number })[];
  checkpoints: (CheckpointDef & {
    index: number;
    x: number;
    y: number;
    active: boolean;
    respawnX: number;
    respawnY: number;
  })[];
  cannons: (CannonDef & { volleys: number; nextVolleyIn: number })[];
  stars: (StarDef & { collected: boolean; active: boolean })[];
  starsCollected: number;
  collectedStars: number;
  starPickups: number;
  starCount: number;
  starsTotal: number;
  swapAtX: number[];
  swapTriggers: number[];
  door: Rect & { x: number; y: number; width: number; height: number };
  springEvents: number;
  springCount: number;
  swapEvents: number;
  swapCount: number;
  firedSwapIndexes: number[];
  spikeDeaths: number;
  fallDeaths: number;
  cannonVolleys: number;
  checkpointActivations: number;
  crumbleFalls: number;
  lastSpringVelocity: number;
  lastDeathCause: string | null;
  events: WorldEvent[];
}

export function worldSnapshot(world: WorldState): WorldSnapshot {
  const platforms: PlatformSnapshot[] = world.platforms.map((platform) => {
    const center = rectCenter(platform.rect);
    const fallen =
      platform.crumbleState === "falling" || platform.crumbleState === "fallen";
    return {
      id: platform.id,
      kind: platform.kind,
      type: platform.kind,
      minX: platform.rect.minX,
      maxX: platform.rect.maxX,
      minY: platform.rect.minY,
      maxY: platform.rect.maxY,
      x: center.x,
      y: center.y,
      width: platform.rect.maxX - platform.rect.minX,
      height: platform.rect.maxY - platform.rect.minY,
      deltaX: platform.deltaX,
      deltaY: platform.deltaY,
      fallen,
      crumbleTimer: platform.crumbleTimer,
      crumbleTime: platform.crumbleTimer,
      fallAfter: platform.def.fallAfter ?? TUNING.CRUMBLE_TIME,
      state:
        platform.kind === "crumbling" ? platform.crumbleState : platform.kind,
    };
  });
  const moving = platforms.filter((platform) => platform.kind === "moving");
  const crumbling = platforms.filter((platform) => platform.kind === "crumbling");
  const activeCheckpoint =
    world.activeCheckpointIndex >= 0
      ? world.def.checkpoints[world.activeCheckpointIndex]
      : undefined;

  return {
    bounds: resolveWorldBounds(world.def.bounds),
    name: world.def.name,
    time: world.time,
    respawnX: world.respawn.x,
    respawnY: world.respawn.y,
    respawn: { ...world.respawn },
    activeCheckpointIndex: world.activeCheckpointIndex,
    activeCheckpointId: world.activeCheckpointId,
    checkpointX: activeCheckpoint
      ? (activeCheckpoint.rect.minX + activeCheckpoint.rect.maxX) / 2
      : world.respawn.x,
    checkpointY: activeCheckpoint
      ? (activeCheckpoint.rect.minY + activeCheckpoint.rect.maxY) / 2
      : world.respawn.y,
    platforms,
    movingPlatforms: moving,
    movers: moving,
    crumblingPlatforms: crumbling,
    crumbles: crumbling,
    spikes: world.def.spikes.map((spike: SpikeDef) => ({
      ...spike,
      rect: { ...spike.rect },
      x: (spike.rect.minX + spike.rect.maxX) / 2,
      y: (spike.rect.minY + spike.rect.maxY) / 2,
      width: spike.rect.maxX - spike.rect.minX,
      height: spike.rect.maxY - spike.rect.minY,
    })),
    springs: world.springs.map((spring) => ({
      ...spring.def,
      rect: { ...spring.def.rect },
      x: (spring.def.rect.minX + spring.def.rect.maxX) / 2,
      y: (spring.def.rect.minY + spring.def.rect.maxY) / 2,
      width: spring.def.rect.maxX - spring.def.rect.minX,
      height: spring.def.rect.maxY - spring.def.rect.minY,
      velocity: spring.def.velocity ?? TUNING.SPRING_VELOCITY,
      cooldown: spring.cooldown,
    })),
    checkpoints: world.def.checkpoints.map(
      (checkpoint: CheckpointDef, index: number) => ({
        ...checkpoint,
        rect: { ...checkpoint.rect },
        index,
        x: (checkpoint.rect.minX + checkpoint.rect.maxX) / 2,
        y: (checkpoint.rect.minY + checkpoint.rect.maxY) / 2,
        active: index === world.activeCheckpointIndex,
        respawnX: checkpoint.respawn.x,
        respawnY: checkpoint.respawn.y,
      }),
    ),
    cannons: world.cannons.map((cannon) => ({
      ...cannon.def,
      volleys: cannon.volleys,
      nextVolleyIn: cannon.nextVolleyIn,
    })),
    stars: (world.stars ?? []).map((star) => ({
      ...star.def,
      collected: star.collected,
      active: !star.collected,
    })),
    starsCollected: world.counters.starPickups,
    collectedStars: world.counters.starPickups,
    starPickups: world.counters.starPickups,
    starCount: (world.stars ?? []).length,
    starsTotal: (world.stars ?? []).length,
    swapAtX: [...(world.def.swapAtX ?? [])],
    swapTriggers: [...(world.def.swapAtX ?? [])],
    door: {
      ...world.def.door,
      x: (world.def.door.minX + world.def.door.maxX) / 2,
      y: (world.def.door.minY + world.def.door.maxY) / 2,
      width: world.def.door.maxX - world.def.door.minX,
      height: world.def.door.maxY - world.def.door.minY,
    },
    springEvents: world.counters.springEvents,
    springCount: world.counters.springEvents,
    swapEvents: world.counters.swapEvents,
    swapCount: world.counters.swapEvents,
    firedSwapIndexes: [...world.firedSwapIndexes],
    spikeDeaths: world.counters.spikeDeaths,
    fallDeaths: world.counters.fallDeaths,
    cannonVolleys: world.counters.cannonVolleys,
    checkpointActivations: world.counters.checkpointActivations,
    crumbleFalls: world.counters.crumbleFalls,
    lastSpringVelocity: world.lastSpringVelocity,
    lastDeathCause: world.lastDeathCause,
    events: [...world.recentEvents],
  };
}
