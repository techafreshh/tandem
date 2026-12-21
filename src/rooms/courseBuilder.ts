import type {
  CannonDef,
  CheckpointDef,
  PlatformDef,
  SpikeDef,
  SpringDef,
  StarDef,
} from "./hazards";
import type { Rect } from "../config/tuning";

/**
 * Sequential builder for the long campaign courses (issue #120).
 *
 * A course is composed eastward: `cursorX` is the east end of the
 * surface the body currently arrives on (`top` is that surface's
 * height, 0 for ground). Each motif starts and ends on flat ground
 * (top 0) unless it says otherwise, uses only section dimensions
 * copied from the rooms that originally verified under the bot
 * (flat gaps ≤ 3.5 tiles, spikes ≤ 0.8 wide with ≥ 2 tiles of flat
 * before them, springs/movers/crumbles as in the original rooms),
 * and emits the bot waypoints its traversal needs (approach, apex,
 * landing) in strictly eastward order.
 */
export class CourseBuilder {
  readonly platforms: PlatformDef[] = [];
  readonly spikes: SpikeDef[] = [];
  readonly springs: SpringDef[] = [];
  readonly checkpoints: CheckpointDef[] = [];
  readonly cannons: CannonDef[] = [];
  readonly stars: StarDef[] = [];
  readonly botWaypoints: { x: number; y: number }[] = [];
  cursorX: number;
  top = 0;
  door: Rect | null = null;

  private readonly counters = new Map<string, number>();

  constructor(
    private readonly prefix: string,
    startX = -8,
  ) {
    this.cursorX = startX;
    this.waypoint(-6, 0.45);
  }

  private id(kind: string): string {
    const next = (this.counters.get(kind) ?? 0) + 1;
    this.counters.set(kind, next);
    return `${this.prefix}-${kind}-${next}`;
  }

  /** Appends a waypoint; x must increase so the bot never walks west. */
  waypoint(x: number, y: number): this {
    const last = this.botWaypoints[this.botWaypoints.length - 1];
    if (!last || x > last.x) this.botWaypoints.push({ x, y });
    return this;
  }

  /** Teleports the composition cursor (opening stretches use absolutes). */
  at(x: number, top = 0): this {
    this.cursorX = x;
    this.top = top;
    return this;
  }

  platform(minX: number, maxX: number, top: number, kind: PlatformDef["kind"] = "static"): this {
    if (maxX <= minX) return this;
    const thickness = kind === "crumbling" || top > 0 ? 0.35 : 1.2;
    this.platforms.push({
      id: this.id(kind),
      kind,
      rect: { minX, maxX, minY: top - thickness, maxY: top },
    });
    return this;
  }

  groundAt(minX: number, maxX: number, top = 0): this {
    return this.platform(minX, maxX, top);
  }

  ledgeAt(minX: number, maxX: number, top: number): this {
    return this.platform(minX, maxX, top);
  }

  crumbleAt(minX: number, maxX: number, top = 0): this {
    return this.platform(minX, maxX, top, "crumbling");
  }

  /**
   * Fail-safe lower track at `top - 0.9` under an obstacle: a body
   * that misses its jump lands here and hops back up at the next
   * platform face instead of dying. The bot's steer pauses make any
   * single jump timing unreliable over dozens of repeats; the dip
   * keeps every miss recoverable (still costs time, never a life).
   */
  dipAt(minX: number, maxX: number, top = 0): this {
    return this.platform(minX, maxX, top - 0.9);
  }

  moverAt(rect: Rect, axis: "x" | "y", range: number, speed: number): this {
    this.platforms.push({ id: this.id("moving"), kind: "moving", rect, axis, range, speed });
    return this;
  }

  spikeAt(minX: number, width: number, top = 0): this {
    this.spikes.push({
      id: this.id("spikes"),
      rect: { minX, maxX: minX + width, minY: top, maxY: top + 0.5 },
    });
    return this;
  }

  springAt(x: number, top = 0): this {
    this.springs.push({
      id: this.id("spring"),
      rect: { minX: x - 0.3, maxX: x + 0.3, minY: top, maxY: top + 0.28 },
    });
    return this;
  }

  cannonAt(x: number, y = 0, angle = 2.4, period = 2.4, phase = 1): this {
    this.cannons.push({ id: this.id("cannon"), x, y, angle, period, phase, count: 22 });
    return this;
  }

  checkpointAt(x: number, top = 0): this {
    this.checkpoints.push({
      id: this.id("checkpoint"),
      rect: { minX: x - 0.3, maxX: x + 0.3, minY: top, maxY: top + 1.9 },
      respawn: { x, y: top + 0.45 },
    });
    return this;
  }

  starAt(x: number, y: number): this {
    this.stars.push({ id: this.id("star"), x, y });
    return this;
  }

  /** Extends the arrival surface east by `len`, waypoints its end. */
  flat(len: number): this {
    const from = this.cursorX;
    this.platform(from, from + len, this.top);
    this.cursorX = from + len;
    this.waypoint(this.cursorX - 0.5, this.top + 0.45);
    return this;
  }

  /**
   * Flat gap of `gapW`, then a long landing flat of `landLen`. The
   * bot's gap sensor times the jump; an apex waypoint would trigger
   * it early (waypoint backstop) and overshoot the pad, so only the
   * long jump passes `apexY` (its hold needs the raised target).
   */
  gapJump(gapW = 2.5, landLen = 5, apexY?: number): this {
    const edge = this.cursorX;
    this.dipAt(edge - 0.5, edge + gapW + 2.5, this.top);
    if (apexY !== undefined) this.waypoint(edge + gapW / 2, apexY);
    this.waypoint(edge + gapW + 0.35, this.top + 0.45);
    this.cursorX = edge + gapW;
    return this.flat(landLen);
  }

  /** The Room 4 long jump: a 4.5-tile gap with a high apex waypoint. */
  longGap(): this {
    return this.gapJump(4.5, 5, 2.2);
  }

  /**
   * Spike strip on continuous ground (the caller flats before and
   * after, ≥ 7 tiles of landing run). Continuous ground keeps the
   * bot at full speed through the jump (no ledge-slow zone at a
   * ground edge), and the apex waypoint gives the hop its long
   * hold. This is the original Room 6 pattern, spaced out.
   */
  spikeStrip(width = 0.55): this {
    const start = this.cursorX;
    this.platform(start, start + width, this.top);
    this.spikeAt(start, width, this.top);
    this.waypoint(start + width / 2, this.top + 1.2);
    this.waypoint(start + width + 0.35, this.top + 0.45);
    this.cursorX = start + width;
    return this;
  }

  /**
   * Spring launch from ground up to a ledge, then a drop back to
   * ground east of the ledge. Ground runs continuously underneath,
   * so a missed launch walks under the ledge instead of dying.
   */
  springLedge(ledgeTop = 2.8): this {
    const s = this.cursorX + 2.2;
    this.platform(this.cursorX, s + 8.2, 0);
    this.springAt(s, 0);
    this.platform(s + 1, s + 4, ledgeTop);
    this.waypoint(s - 0.1, 0.45);
    this.waypoint(s + 2.5, ledgeTop + 0.45);
    this.waypoint(s + 4.45, 0.45);
    this.cursorX = s + 8.2;
    this.top = 0;
    return this;
  }

  /** Spring launch onto a ledge that carries the finish door. */
  springLedgeDoor(ledgeTop = 2.8): Rect {
    const s = this.cursorX + 2.2;
    this.platform(this.cursorX, s + 6, 0);
    this.springAt(s, 0);
    this.platform(s + 1, s + 4.6, ledgeTop);
    this.waypoint(s - 0.1, 0.45);
    this.waypoint(s + 2.5, ledgeTop + 0.45);
    this.cursorX = s + 2.8;
    return this.finishDoor(ledgeTop);
  }

  /** A run of crumbles over a pit, then a flat landing. */
  crumbleRun(count = 3, width = 1.6, gap = 0.6): this {
    const lastEnd = this.cursorX + 0.5 + count * width + (count - 1) * gap;
    this.dipAt(this.cursorX - 0.5, lastEnd + 0.6 + 2.5, 0);
    let x = this.cursorX + 0.5;
    for (let i = 0; i < count; i++) {
      this.crumbleAt(x, x + width, 0);
      this.waypoint(x + width / 2, 0.45);
      x += width + gap;
    }
    this.cursorX = x - gap + 0.6;
    this.top = 0;
    return this.flat(5);
  }

  /**
   * Lift + shuttle ride on the Room 8 pattern, with ground running
   * underneath the whole contraption as a fail-safe.
   */
  moverRide(): this {
    const b = this.cursorX;
    this.platform(b, b + 15, 0);
    this.moverAt({ minX: b + 0.5, maxX: b + 1.9, minY: 1.1, maxY: 1.45 }, "y", 1.7, 1.3);
    this.platform(b + 2.6, b + 4.8, 2.3);
    this.moverAt({ minX: b + 5.4, maxX: b + 7.2, minY: 1.95, maxY: 2.3 }, "x", 1, 1.4);
    this.platform(b + 7.8, b + 11, 2.8);
    this.waypoint(b + 1.2, 2.0);
    this.waypoint(b + 3.7, 2.75);
    this.waypoint(b + 6.3, 2.75);
    this.waypoint(b + 9.4, 3.25);
    this.waypoint(b + 11.45, 0.45);
    this.cursorX = b + 15;
    this.top = 0;
    return this;
  }

  /**
   * Finish door standing on `baseTop`: extends a platform under it
   * from the cursor and drops the final waypoint inside the door.
   */
  finishDoor(baseTop = 0): Rect {
    const minX = this.cursorX;
    this.platform(minX, minX + 2.0, baseTop);
    const door: Rect = { minX, maxX: minX + 1.2, minY: baseTop, maxY: baseTop + 2.6 };
    this.waypoint(minX + 0.6, baseTop + 1.3);
    this.door = door;
    this.cursorX = door.maxX;
    this.top = baseTop;
    return door;
  }
}
