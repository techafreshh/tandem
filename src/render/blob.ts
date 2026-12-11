import * as THREE from "three";
import { TUNING } from "../config/tuning";

/** Pupil travel limits; pupil edge (offset + radius) stays inside the eye white. */
export const PUPIL_MAX_OFFSET_X = 0.055;
export const PUPIL_MAX_OFFSET_Y = 0.035;

/** Jump stretch envelope: held flat, then eased back to neutral. */
export const JUMP_PLATEAU_SCALE_Y = 1.16;
export const JUMP_PLATEAU_TIME = 0.16;
export const JUMP_RECOVER_TIME = 0.1;

/** Landing squash envelope: held flat, then eased back to neutral. */
export const LAND_PLATEAU_SCALE_Y = 0.78;
export const LAND_PLATEAU_TIME = 0.16;
export const LAND_RECOVER_TIME = 0.12;

/** Splat envelope: flat-and-wide with popped eyes, easing back to alive. */
export const SPLAT_FLAT_SCALE_Y = 0.42;
export const SPLAT_WIDE_SCALE_X = 1.5;
export const SPLAT_EYE_POP = 1.55;

/** Minimal pose the visual layer reads from the physics body each frame. */
export interface BlobPose {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  /** Seconds of splat remaining (physics-owned); absent/0 = no splat. */
  splatTimer?: number;
  /** Party mutator (#16): pose the whole blob at giant-head scale. */
  giantHead?: boolean;
}

export interface BlobVisual {
  group: THREE.Group;
  body: THREE.Mesh;
  eyes: THREE.Mesh[];
  pupils: THREE.Mesh[];
  feet: THREE.Mesh[];
  eyeCenters: { x: number; y: number }[];
  pupilOffsetX: number;
  pupilOffsetY: number;
  prevGrounded: boolean;
  prevVy: number;
  splatActive: boolean;
  splatTimer: number;
  /** Current giant-head group multiplier (1 unless the mutator is on). */
  headScale: number;
  jumpAge: number;
  landAge: number;
  runPhase: number;
}

const EYE_RADIUS = 0.13;
const PUPIL_RADIUS = 0.06;
const FEET_BASE_Y = -0.4;

export interface CreateBlobOptions {
  name?: string;
  bodyColor?: number;
}

export function createBlob(options: CreateBlobOptions = {}): BlobVisual {
  const group = new THREE.Group();
  group.name = options.name ?? "player";

  // One shared unit circle, scaled per mesh, keeps every round part cheap.
  // 24 segments (#18): the body's ~36 px silhouette hides the facets.
  const unitCircle = new THREE.CircleGeometry(1, 24);
  const bodyMaterial = new THREE.MeshBasicMaterial({
    color: options.bodyColor ?? 0xff2e88,
  });
  const inkMaterial = new THREE.MeshBasicMaterial({ color: 0x26221c });
  const eyeWhiteMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });

  const body = new THREE.Mesh(unitCircle, bodyMaterial);
  body.name = "blob-body";
  body.scale.set(TUNING.BODY_HALF_W, TUNING.BODY_HALF_H, 1);
  body.position.set(0, 0, 0);
  group.add(body);

  const feet: THREE.Mesh[] = [];
  for (const [index, footX] of [-0.24, 0.24].entries()) {
    const foot = new THREE.Mesh(unitCircle, inkMaterial);
    foot.name = index === 0 ? "foot-left" : "foot-right";
    foot.scale.set(0.21, 0.1, 1);
    foot.position.set(footX, FEET_BASE_Y, 0.05);
    foot.userData.baseX = footX;
    foot.userData.baseY = FEET_BASE_Y;
    group.add(foot);
    feet.push(foot);
  }

  const eyes: THREE.Mesh[] = [];
  const pupils: THREE.Mesh[] = [];
  const eyeCenters: { x: number; y: number }[] = [];
  for (const [index, eyeX] of [-0.17, 0.17].entries()) {
    const eyeCenter = { x: eyeX, y: 0.14 };
    eyeCenters.push(eyeCenter);

    const eye = new THREE.Mesh(unitCircle, eyeWhiteMaterial);
    eye.name = index === 0 ? "eye-left" : "eye-right";
    eye.scale.set(EYE_RADIUS, EYE_RADIUS, 1);
    eye.position.set(eyeCenter.x, eyeCenter.y, 0.1);
    group.add(eye);
    eyes.push(eye);

    const pupil = new THREE.Mesh(unitCircle, inkMaterial);
    pupil.name = index === 0 ? "pupil-left" : "pupil-right";
    pupil.scale.set(PUPIL_RADIUS, PUPIL_RADIUS, 1);
    pupil.position.set(eyeCenter.x, eyeCenter.y, 0.2);
    pupil.userData.baseX = eyeCenter.x;
    pupil.userData.baseY = eyeCenter.y;
    group.add(pupil);
    pupils.push(pupil);
  }

  return {
    group,
    body,
    eyes,
    pupils,
    feet,
    eyeCenters,
    pupilOffsetX: 0,
    pupilOffsetY: 0,
    prevGrounded: false,
    prevVy: 0,
    splatActive: false,
    splatTimer: 0,
    headScale: 1,
    jumpAge: Number.POSITIVE_INFINITY,
    landAge: Number.POSITIVE_INFINITY,
    runPhase: 0,
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/** Flat plateau at `plateauScale`, then a linear ease back to 1. */
function plateauScale(
  age: number,
  plateauTime: number,
  recoverTime: number,
  plateauScaleValue: number,
): number {
  if (age < plateauTime) return plateauScaleValue;
  const recoverAge = age - plateauTime;
  if (recoverAge >= recoverTime) return 1;
  const t = recoverAge / recoverTime;
  return plateauScaleValue + (1 - plateauScaleValue) * t;
}

export function updateBlobVisual(
  visual: BlobVisual,
  pose: BlobPose,
  axis: number,
  dt: number,
): void {
  const clampedAxis = clamp(axis, -1, 1);
  const step = Math.max(dt, 0);

  // Event-age envelopes guarantee the jump/land thresholds hold for the
  // whole first 0.15 s, where a purely velocity-based stretch decays away.
  if (!pose.grounded && pose.vy >= 8 && visual.prevVy < 8) {
    visual.jumpAge = 0;
    // A (buffered) takeoff supersedes a landing squash still in its window.
    visual.landAge = Number.POSITIVE_INFINITY;
  }
  if (pose.grounded && !visual.prevGrounded && visual.prevVy < -2) {
    visual.landAge = 0;
  }

  let scaleY: number;
  if (pose.vy > 0) {
    scaleY = 1 + clamp(pose.vy / 14, 0, 1) * 0.12;
  } else {
    scaleY = 1 + clamp(-pose.vy / 20, 0, 1) * 0.1;
  }
  scaleY = Math.max(
    scaleY,
    plateauScale(
      visual.jumpAge,
      JUMP_PLATEAU_TIME,
      JUMP_RECOVER_TIME,
      JUMP_PLATEAU_SCALE_Y,
    ),
  );
  // Applied last so squash always wins on the landing frame. An expired
  // landing envelope must not cap the scale (plateauScale would return 1).
  if (visual.landAge < LAND_PLATEAU_TIME + LAND_RECOVER_TIME) {
    scaleY = Math.min(
      scaleY,
      plateauScale(
        visual.landAge,
        LAND_PLATEAU_TIME,
        LAND_RECOVER_TIME,
        LAND_PLATEAU_SCALE_Y,
      ),
    );
  }
  scaleY = clamp(scaleY, 0.74, 1.2);
  let scaleX = clamp(1 - (scaleY - 1) * 0.5, 0.85, 1.1);

  // Splat (death respawn pop) overrides squash/stretch: flattened wide
  // with popped eyes while the physics splat timer runs down.
  const splatRemaining = clamp(
    (pose.splatTimer ?? 0) / TUNING.SPLAT_TIME,
    0,
    1,
  );
  visual.splatTimer = pose.splatTimer ?? 0;
  visual.splatActive = splatRemaining > 0;
  const eyePop = visual.splatActive
    ? 1 + (SPLAT_EYE_POP - 1) * splatRemaining
    : 1;
  if (visual.splatActive) {
    const progress = 1 - splatRemaining;
    scaleY = SPLAT_FLAT_SCALE_Y + (1 - SPLAT_FLAT_SCALE_Y) * progress;
    scaleX = SPLAT_WIDE_SCALE_X + (1 - SPLAT_WIDE_SCALE_X) * progress;
  }
  for (const eye of visual.eyes) {
    eye.scale.set(EYE_RADIUS * eyePop, EYE_RADIUS * eyePop, 1);
  }

  // Giant head (#16) multiplies the finished envelope scale so the
  // jump/land/splat envelopes keep working at the bigger size.
  visual.headScale = pose.giantHead === true ? TUNING.MUTATOR_GIANT_HEAD_SCALE : 1;
  visual.group.position.set(pose.x, pose.y, 1);
  visual.group.scale.set(scaleX * visual.headScale, scaleY * visual.headScale, 1);

  // Pupils track the held steer axis directly (no smoothing lag), plus a
  // small vertical drift with vertical velocity.
  visual.pupilOffsetX = clampedAxis * PUPIL_MAX_OFFSET_X;
  visual.pupilOffsetY = clamp(pose.vy * 0.0025, -PUPIL_MAX_OFFSET_Y, PUPIL_MAX_OFFSET_Y);
  for (const [index, pupil] of visual.pupils.entries()) {
    const center = visual.eyeCenters[index];
    pupil.position.set(
      center.x + visual.pupilOffsetX,
      center.y + visual.pupilOffsetY,
      0.2,
    );
  }

  // Alternate foot bob while running on the ground; feet rest otherwise.
  if (pose.grounded && clampedAxis !== 0) {
    visual.runPhase += step * Math.abs(pose.vx) * 1.8;
  }
  for (const [index, foot] of visual.feet.entries()) {
    const baseY = foot.userData.baseY as number;
    const bob =
      pose.grounded && clampedAxis !== 0
        ? Math.sin(visual.runPhase + index * Math.PI) * 0.035
        : 0;
    foot.position.y = baseY + bob;
  }

  if (Number.isFinite(visual.jumpAge)) visual.jumpAge += step;
  if (Number.isFinite(visual.landAge)) visual.landAge += step;
  visual.prevGrounded = pose.grounded;
  visual.prevVy = pose.vy;
}
