import * as THREE from "three";
import { resolveWorldBounds, TUNING, type Rect, type WorldBounds } from "../config/tuning";
import { createWorldState, type WorldState } from "../physics/world";
import { createBlob, type BlobVisual } from "./blob";
import { createCarnivalBackground, type CarnivalBackground } from "./carnival";
import { createToysVisual, type ToysVisual } from "./toys";

export interface GameScene {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  blob: BlobVisual;
  carnival: CarnivalBackground;
  world: WorldState;
  toys: ToysVisual;
  door: THREE.Group;
}

/** Frames `viewWidth` tiles; height follows the viewport aspect. */
export function fitCamera(
  camera: THREE.OrthographicCamera,
  width: number,
  height: number,
  viewWidth: number = TUNING.VIEW_WIDTH,
): void {
  const aspect = height > 0 ? width / height : 1;
  const halfWidth = viewWidth / 2;
  const halfHeight = viewWidth / aspect / 2;
  camera.left = -halfWidth;
  camera.right = halfWidth;
  camera.top = TUNING.VIEW_CENTER_Y + halfHeight;
  camera.bottom = TUNING.VIEW_CENTER_Y - halfHeight;
  camera.updateProjectionMatrix();
}

/**
 * Rolls the camera about its Z axis by `tiltDegrees` (render-only,
 * #102) and returns the applied roll in radians. Framing math
 * (`fitCamera`, leader camera) never touches `rotation.z`, so the
 * per-frame call in `main.ts` is the single guarantee the room's
 * tilt survives resize/leader paths.
 */
export function applyCameraTilt(
  camera: THREE.OrthographicCamera,
  tiltDegrees: number,
): number {
  const radians = THREE.MathUtils.degToRad(tiltDegrees);
  camera.rotation.z = radians;
  return radians;
}

/** Live camera fields exposed by both `__tandem` snapshots. */
export interface CameraRenderFields {
  cameraX: number;
  cameraY: number;
  cameraLeft: number;
  cameraRight: number;
  cameraTop: number;
  cameraBottom: number;
  screenWidth: number;
  viewWidth: number;
  /** Camera roll in radians (canonical, = `camera.rotation.z`). */
  cameraTilt: number;
  /** Camera roll in radians. */
  cameraTiltRadians: number;
  /** Camera roll in degrees. */
  cameraTiltDegrees: number;
  /** `camera.rotation.z` in radians. */
  cameraRotation: number;
  /** `camera.rotation.z` in radians. */
  cameraRotationZ: number;
  /** `camera.rotation.z` in degrees. */
  cameraRotationDegrees: number;
  /** Camera roll in radians. */
  tilt: number;
  /** Camera roll in degrees. */
  tiltDegrees: number;
  /** Camera roll in radians. */
  cameraRoll: number;
  /** Camera roll in degrees. */
  cameraRollDegrees: number;
  /** `camera.rotation.z` in radians. */
  rotationZ: number;
}

/**
 * Reads position, frustum, and tilt from the actual camera, so the
 * snapshots report what is rendered that frame (tilt aliases mirror
 * the repo's exhaustive-alias snapshot pattern).
 */
export function cameraRenderFields(
  camera: THREE.OrthographicCamera,
): CameraRenderFields {
  const radians = camera.rotation.z;
  const degrees = THREE.MathUtils.radToDeg(radians);
  const width = camera.right - camera.left;
  return {
    cameraX: camera.position.x,
    cameraY: camera.position.y,
    cameraLeft: camera.left,
    cameraRight: camera.right,
    cameraTop: camera.top,
    cameraBottom: camera.bottom,
    screenWidth: width,
    viewWidth: width,
    cameraTilt: radians,
    cameraTiltRadians: radians,
    cameraTiltDegrees: degrees,
    cameraRotation: radians,
    cameraRotationZ: radians,
    cameraRotationDegrees: degrees,
    tilt: radians,
    tiltDegrees: degrees,
    cameraRoll: radians,
    cameraRollDegrees: degrees,
    rotationZ: radians,
  };
}

export interface LeaderCameraState {
  x: number;
}

export function createLeaderCameraState(initialX = 0): LeaderCameraState {
  return { x: initialX };
}

/**
 * Versus leader-camera target (#15): the midpoint biased halfway toward
 * the leader, clamped so the view never leaves the room `[-8, 8]`.
 */
export function leaderCameraTargetX(
  p1x: number,
  p2x: number,
  viewWidth: number = TUNING.VERSUS_VIEW_WIDTH,
  bounds: WorldBounds = resolveWorldBounds(),
): number {
  const midpoint = (p1x + p2x) / 2;
  const leader = Math.max(p1x, p2x);
  const biased = midpoint + (leader - midpoint) * 0.5;
  const b = resolveWorldBounds(bounds);
  const lo = b.minX + viewWidth / 2;
  const hi = b.maxX - viewWidth / 2;
  if (lo > hi) return (b.minX + b.maxX) / 2;
  return Math.min(Math.max(biased, lo), hi);
}

/**
 * Co-op follow target: the view's left edge sits 2 tiles west of the
 * body, clamped so the view never leaves the room bounds.
 */
export function coopCameraTargetX(
  bodyX: number,
  viewWidth: number = TUNING.VIEW_WIDTH,
  bounds: WorldBounds = resolveWorldBounds(),
): number {
  const b = resolveWorldBounds(bounds);
  const lo = b.minX + viewWidth / 2;
  const hi = b.maxX - viewWidth / 2;
  if (lo > hi) return (b.minX + b.maxX) / 2;
  return Math.min(Math.max(bodyX - 2 + viewWidth / 2, lo), hi);
}

/**
 * Smooths the leader camera toward its target and reframes at the
 * versus width every call, so a viewport resize cannot clobber it.
 */
export function updateLeaderCamera(
  camera: THREE.OrthographicCamera,
  state: LeaderCameraState,
  p1: { x: number },
  p2: { x: number },
  dt: number,
  width: number,
  height: number,
  bounds: WorldBounds = resolveWorldBounds(),
): number {
  const target = leaderCameraTargetX(p1.x, p2.x, TUNING.VERSUS_VIEW_WIDTH, bounds);
  const step = dt > 0 ? 1 - Math.exp(-dt * TUNING.VERSUS_CAMERA_SMOOTHING) : 0;
  state.x += (target - state.x) * step;
  fitCamera(camera, width, height, TUNING.VERSUS_VIEW_WIDTH);
  camera.position.set(state.x, TUNING.VIEW_CENTER_Y, 10);
  return state.x;
}

/**
 * Smooths the co-op camera after the body; snaps instantly when the
 * body is outside the current view (death/checkpoint respawns, restarts).
 */
export function updateFollowCamera(
  camera: THREE.OrthographicCamera,
  state: LeaderCameraState,
  body: { x: number },
  dt: number,
  width: number,
  height: number,
  bounds: WorldBounds = resolveWorldBounds(),
  viewWidth: number = TUNING.VIEW_WIDTH,
): number {
  const target = coopCameraTargetX(body.x, viewWidth, bounds);
  const offscreen = body.x < state.x - viewWidth / 2 || body.x > state.x + viewWidth / 2;
  if (offscreen || !(dt > 0)) {
    state.x = target;
  } else {
    const step = 1 - Math.exp(-dt * TUNING.VERSUS_CAMERA_SMOOTHING);
    state.x += (target - state.x) * step;
  }
  fitCamera(camera, width, height, viewWidth);
  camera.position.set(state.x, TUNING.VIEW_CENTER_Y, 10);
  return state.x;
}

/** Snaps the co-op follow camera straight to its target (room loads). */
export function snapFollowCamera(
  camera: THREE.OrthographicCamera,
  state: LeaderCameraState,
  body: { x: number },
  width: number,
  height: number,
  bounds: WorldBounds = resolveWorldBounds(),
  viewWidth: number = TUNING.VIEW_WIDTH,
): number {
  state.x = coopCameraTargetX(body.x, viewWidth, bounds);
  fitCamera(camera, width, height, viewWidth);
  camera.position.set(state.x, TUNING.VIEW_CENTER_Y, 10);
  return state.x;
}

/** Live blob/toys render fields shared by both `__tandem` snapshots. */
export function blobRenderFields(blob: BlobVisual, toys: ToysVisual) {
  return {
    blobScaleX: blob.group.scale.x,
    blobScaleY: blob.group.scale.y,
    scaleX: blob.group.scale.x,
    scaleY: blob.group.scale.y,
    pupilOffsetX: blob.pupilOffsetX,
    pupilOffsetY: blob.pupilOffsetY,
    splatActive: blob.splatActive,
    splatTimer: blob.splatTimer,
    confettiActive: toys.confetti.activeCount(),
  };
}

/** Snaps the leader camera straight to its target (round resets). */
export function snapLeaderCamera(
  camera: THREE.OrthographicCamera,
  state: LeaderCameraState,
  p1: { x: number },
  p2: { x: number },
  width: number,
  height: number,
  bounds: WorldBounds = resolveWorldBounds(),
): number {
  state.x = leaderCameraTargetX(p1.x, p2.x, TUNING.VERSUS_VIEW_WIDTH, bounds);
  fitCamera(camera, width, height, TUNING.VERSUS_VIEW_WIDTH);
  camera.position.set(state.x, TUNING.VIEW_CENTER_Y, 10);
  return state.x;
}

/**
 * Dispose geometries/materials below a group being replaced on a room
 * switch, including instanced meshes: `InstancedMesh.dispose()` frees
 * the per-instance buffers (`instanceMatrix`/`instanceColor`) that the
 * geometry/material pass does not, and does not touch geometry/material.
 */
export function disposeGroup(group: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const instancedMeshes = new Set<THREE.InstancedMesh>();
  group.traverse((object) => {
    if (object instanceof THREE.InstancedMesh) instancedMeshes.add(object);
    const mesh = object as THREE.Mesh;
    if (mesh.geometry) geometries.add(mesh.geometry);
    const material = mesh.material;
    if (Array.isArray(material)) {
      for (const entry of material) materials.add(entry);
    } else if (material) {
      materials.add(material);
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const instancedMesh of instancedMeshes) instancedMesh.dispose();
}

/** Door frame for a room's door rect; rebuilt when the loaded room changes. */
export function createDoorVisual(doorRect: Rect): THREE.Group {
  const doorGroup = new THREE.Group();
  doorGroup.name = "door";
  const doorWidth = doorRect.maxX - doorRect.minX;
  const doorHeight = doorRect.maxY - doorRect.minY;
  const doorCenterX = (doorRect.minX + doorRect.maxX) / 2;
  const doorCenterY = (doorRect.minY + doorRect.maxY) / 2;
  const frame = new THREE.Mesh(
    new THREE.BoxGeometry(doorWidth, doorHeight, 0.6),
    new THREE.MeshBasicMaterial({ color: 0x29b6f6 }),
  );
  frame.position.set(doorCenterX, doorCenterY, 0);
  const panel = new THREE.Mesh(
    new THREE.BoxGeometry(doorWidth - 0.3, doorHeight - 0.3, 0.2),
    new THREE.MeshBasicMaterial({ color: 0x81d4fa }),
  );
  panel.position.set(doorCenterX, doorCenterY, 0.4);
  const knob = new THREE.Mesh(
    new THREE.CircleGeometry(0.09, 16),
    new THREE.MeshBasicMaterial({ color: 0xffc107 }),
  );
  knob.position.set(doorCenterX + doorWidth / 2 - 0.25, doorCenterY - 0.1, 0.55);
  doorGroup.add(frame, panel, knob);
  return doorGroup;
}

/**
 * True when a WebGL renderer string names a software rasterizer
 * (issue #18): MSAA and >1 backing-store pixels are the two costs
 * such renderers cannot afford at 720p, so the scene drops both
 * there while keeping full quality on real GPUs.
 */
export function isSoftwareWebGLRenderer(
  rendererName: string | null | undefined,
): boolean {
  if (!rendererName) return false;
  const name = rendererName.toLowerCase();
  return (
    name.includes("swiftshader") ||
    name.includes("llvmpipe") ||
    name.includes("softpipe") ||
    name.includes("microsoft basic render")
  );
}

/**
 * Probes the GPU vendor string on a throwaway context (released
 * immediately) so `createScene` can pick its quality tier before the
 * real canvas context exists — antialiasing is a context attribute.
 */
export function detectSoftwareWebGLRenderer(): boolean {
  let gl: WebGLRenderingContext | null = null;
  try {
    const probe = document.createElement("canvas");
    gl = (probe.getContext("webgl2") ??
      probe.getContext("webgl")) as WebGLRenderingContext | null;
    if (!gl) return false;
    const ext = gl.getExtension("WEBGL_debug_renderer_info");
    if (!ext) return false;
    const name = gl.getParameter(ext.UNMASKED_RENDERER_WEBGL);
    return isSoftwareWebGLRenderer(typeof name === "string" ? name : null);
  } catch {
    return false;
  } finally {
    try {
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      // Probe cleanup is best-effort.
    }
  }
}

/**
 * Sizes the drawing buffer AND the canvas CSS box to the viewport so
 * the canvas fills it pixel-exactly on every resize path (#18) — the
 * `100vw/100vh` stylesheet rule is only the pre-JS first paint.
 */
export function syncRendererSize(
  renderer: THREE.WebGLRenderer,
  camera: THREE.OrthographicCamera,
  width: number,
  height: number,
  viewWidth: number = TUNING.VIEW_WIDTH,
): void {
  renderer.setSize(width, height, true);
  fitCamera(camera, width, height, viewWidth);
}

export function createScene(worldState?: WorldState): GameScene {
  const world = worldState ?? createWorldState();
  const canvas = document.getElementById("game-canvas");
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error("game canvas missing");
  }

  // Software rasterizers (SwiftShader/llvmpipe) pay MSAA and extra
  // backing pixels many times over at 720p (#18 measured ~40% frame
  // cost); real GPUs keep antialiasing and up to 2x backing pixels.
  const softwareRenderer = detectSoftwareWebGLRenderer();
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !softwareRenderer,
  });
  renderer.setPixelRatio(
    softwareRenderer ? 1 : Math.min(window.devicePixelRatio || 1, 2),
  );

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xfff3d6);

  const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
  camera.position.set(0, TUNING.VIEW_CENTER_Y, 10);
  camera.lookAt(0, TUNING.VIEW_CENTER_Y, 0);

  syncRendererSize(renderer, camera, window.innerWidth, window.innerHeight);
  const onResize = (): void => {
    syncRendererSize(renderer, camera, window.innerWidth, window.innerHeight);
  };
  window.addEventListener("resize", onResize);
  window.addEventListener("orientationchange", onResize);
  window.visualViewport?.addEventListener("resize", onResize);

  const carnival = createCarnivalBackground();
  scene.add(carnival.group);

  const toys = createToysVisual(world);
  scene.add(toys.group);

  const doorGroup = createDoorVisual(world.def.door);
  scene.add(doorGroup);

  const blob = createBlob();
  blob.group.position.set(world.def.spawn.x, world.def.spawn.y, 1);
  scene.add(blob.group);

  return { canvas, renderer, scene, camera, blob, carnival, world, toys, door: doorGroup };
}
