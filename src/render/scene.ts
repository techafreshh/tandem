import * as THREE from "three";
import { TUNING, type Rect } from "../config/tuning";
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
): number {
  const midpoint = (p1x + p2x) / 2;
  const leader = Math.max(p1x, p2x);
  const biased = midpoint + (leader - midpoint) * 0.5;
  const lo = -8 + viewWidth / 2;
  const hi = 8 - viewWidth / 2;
  if (lo > hi) return 0;
  return Math.min(Math.max(biased, lo), hi);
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
): number {
  const target = leaderCameraTargetX(p1.x, p2.x);
  const step = dt > 0 ? 1 - Math.exp(-dt * TUNING.VERSUS_CAMERA_SMOOTHING) : 0;
  state.x += (target - state.x) * step;
  fitCamera(camera, width, height, TUNING.VERSUS_VIEW_WIDTH);
  camera.position.set(state.x, TUNING.VIEW_CENTER_Y, 10);
  return state.x;
}

/** Snaps the leader camera straight to its target (round resets). */
export function snapLeaderCamera(
  camera: THREE.OrthographicCamera,
  state: LeaderCameraState,
  p1: { x: number },
  p2: { x: number },
  width: number,
  height: number,
): number {
  state.x = leaderCameraTargetX(p1.x, p2.x);
  fitCamera(camera, width, height, TUNING.VERSUS_VIEW_WIDTH);
  camera.position.set(state.x, TUNING.VIEW_CENTER_Y, 10);
  return state.x;
}

/** Dispose geometries/materials below a group being replaced on a room switch. */
export function disposeGroup(group: THREE.Object3D): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  group.traverse((object) => {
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
    new THREE.CircleGeometry(0.09, 24),
    new THREE.MeshBasicMaterial({ color: 0xffc107 }),
  );
  knob.position.set(doorCenterX + doorWidth / 2 - 0.25, doorCenterY - 0.1, 0.55);
  doorGroup.add(frame, panel, knob);
  return doorGroup;
}

export function createScene(worldState?: WorldState): GameScene {
  const world = worldState ?? createWorldState();
  const canvas = document.getElementById("game-canvas");
  if (!(canvas instanceof HTMLCanvasElement)) {
    throw new Error("game canvas missing");
  }

  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xfff3d6);

  const camera = new THREE.OrthographicCamera(-8, 8, 8, -8, 0.1, 100);
  camera.position.set(0, TUNING.VIEW_CENTER_Y, 10);
  camera.lookAt(0, TUNING.VIEW_CENTER_Y, 0);

  fitCamera(camera, window.innerWidth, window.innerHeight);
  window.addEventListener("resize", () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    fitCamera(camera, window.innerWidth, window.innerHeight);
  });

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
