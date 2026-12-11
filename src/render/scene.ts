import * as THREE from "three";
import { DOOR_RECT, PLATFORMS, SPAWN, TUNING } from "../config/tuning";
import { createBlob, type BlobVisual } from "./blob";
import { createCarnivalBackground, type CarnivalBackground } from "./carnival";

export interface GameScene {
  canvas: HTMLCanvasElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  blob: BlobVisual;
  carnival: CarnivalBackground;
}

/** Frames the full room width; height follows the viewport aspect. */
export function fitCamera(
  camera: THREE.OrthographicCamera,
  width: number,
  height: number,
): void {
  const aspect = height > 0 ? width / height : 1;
  const halfWidth = TUNING.VIEW_WIDTH / 2;
  const halfHeight = TUNING.VIEW_WIDTH / aspect / 2;
  camera.left = -halfWidth;
  camera.right = halfWidth;
  camera.top = TUNING.VIEW_CENTER_Y + halfHeight;
  camera.bottom = TUNING.VIEW_CENTER_Y - halfHeight;
  camera.updateProjectionMatrix();
}

export function createScene(): GameScene {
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

  const lime = new THREE.MeshBasicMaterial({ color: 0x7ed321 });
  for (const rect of PLATFORMS) {
    const width = rect.maxX - rect.minX;
    const height = rect.maxY - rect.minY;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(width, height, 1), lime);
    mesh.position.set((rect.minX + rect.maxX) / 2, (rect.minY + rect.maxY) / 2, 0);
    scene.add(mesh);
  }

  const doorGroup = new THREE.Group();
  const doorWidth = DOOR_RECT.maxX - DOOR_RECT.minX;
  const doorHeight = DOOR_RECT.maxY - DOOR_RECT.minY;
  const doorCenterX = (DOOR_RECT.minX + DOOR_RECT.maxX) / 2;
  const doorCenterY = (DOOR_RECT.minY + DOOR_RECT.maxY) / 2;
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
  knob.position.set(doorCenterX + 0.35, doorCenterY - 0.1, 0.55);
  doorGroup.add(frame, panel, knob);
  scene.add(doorGroup);

  const blob = createBlob();
  blob.group.position.set(SPAWN.x, SPAWN.y, 1);
  scene.add(blob.group);

  return { canvas, renderer, scene, camera, blob, carnival };
}
