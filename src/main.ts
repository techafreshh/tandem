import * as THREE from "three";
import { DOOR_RECT, PLATFORMS, SPAWN, TUNING } from "./config/tuning";
import {
  createBodyState,
  stepBody,
  type BodyState,
  type RoleInput,
} from "./physics/body";

declare global {
  interface Window {
    __tandem: {
      getState: () => BodyState & {
        simSteps: number;
        simStep: number;
        simStepCount: number;
        steps: number;
        tick: number;
      };
      getStepCount: () => number;
    };
  }
}

// --- Input -----------------------------------------------------------------

const PREVENT_DEFAULT_CODES = new Set([
  "Space",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
]);

const heldCodes = new Set<string>();
let jumpPressedQueued = false;

function keyCode(event: KeyboardEvent): string {
  if (event.code) return event.code;
  // Fallback for synthetic events that only set `key`.
  switch (event.key) {
    case "a":
    case "A":
      return "KeyA";
    case "d":
    case "D":
      return "KeyD";
    case " ":
    case "Spacebar":
      return "Space";
    case "ArrowLeft":
    case "ArrowRight":
    case "ArrowUp":
    case "ArrowDown":
      return event.key;
    default:
      return "";
  }
}

function isJumpCode(code: string): boolean {
  return code === "Space" || code === "ArrowUp";
}

function peekAxis(): -1 | 0 | 1 {
  const right = heldCodes.has("KeyD") || heldCodes.has("ArrowRight") ? 1 : 0;
  const left = heldCodes.has("KeyA") || heldCodes.has("ArrowLeft") ? 1 : 0;
  return (right - left) as -1 | 0 | 1;
}

function peekJumpHeld(): boolean {
  return heldCodes.has("Space") || heldCodes.has("ArrowUp");
}

function readInput(): RoleInput {
  const input: RoleInput = {
    axis: peekAxis(),
    jumpHeld: peekJumpHeld(),
    jumpPressed: jumpPressedQueued,
  };
  jumpPressedQueued = false;
  return input;
}

function attachInput(pressToPlay: HTMLElement | null): void {
  window.addEventListener("keydown", (event) => {
    const code = keyCode(event);
    if (!code) return;
    if (PREVENT_DEFAULT_CODES.has(code)) event.preventDefault();
    pressToPlay?.classList.add("dismissed");
    if (!event.repeat && isJumpCode(code)) jumpPressedQueued = true;
    heldCodes.add(code);
  });
  window.addEventListener("keyup", (event) => {
    const code = keyCode(event);
    if (!code) return;
    if (PREVENT_DEFAULT_CODES.has(code)) event.preventDefault();
    heldCodes.delete(code);
  });
  window.addEventListener("blur", () => {
    heldCodes.clear();
    jumpPressedQueued = false;
  });
}

// --- Scene -----------------------------------------------------------------

function createScene(): {
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  blob: THREE.Group;
  pupils: THREE.Mesh[];
} {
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

  const fitCamera = (): void => {
    const aspect =
      window.innerHeight > 0 ? window.innerWidth / window.innerHeight : 1;
    const halfWidth = TUNING.VIEW_WIDTH / 2;
    const halfHeight = TUNING.VIEW_WIDTH / aspect / 2;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = TUNING.VIEW_CENTER_Y + halfHeight;
    camera.bottom = TUNING.VIEW_CENTER_Y - halfHeight;
    camera.updateProjectionMatrix();
  };
  fitCamera();
  window.addEventListener("resize", () => {
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    fitCamera();
  });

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

  const blob = new THREE.Group();
  blob.name = "player";
  blob.position.set(SPAWN.x, SPAWN.y, 1);
  const body = new THREE.Mesh(
    new THREE.CircleGeometry(TUNING.BODY_HALF_W, 32),
    new THREE.MeshBasicMaterial({ color: 0xff2e88 }),
  );
  blob.add(body);

  const pupils: THREE.Mesh[] = [];
  const eyeWhite = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const pupilMaterial = new THREE.MeshBasicMaterial({ color: 0x26221c });
  for (const eyeX of [-0.16, 0.16]) {
    const eye = new THREE.Mesh(new THREE.CircleGeometry(0.11, 24), eyeWhite);
    eye.position.set(eyeX, 0.12, 0.1);
    blob.add(eye);
    const pupil = new THREE.Mesh(new THREE.CircleGeometry(0.05, 24), pupilMaterial);
    pupil.position.set(eyeX, 0.12, 0.2);
    pupil.userData.baseX = eyeX;
    pupil.userData.baseY = 0.12;
    blob.add(pupil);
    pupils.push(pupil);
  }
  scene.add(blob);

  return { renderer, scene, camera, blob, pupils };
}

// --- Boot + main loop ------------------------------------------------------

const state: BodyState = createBodyState();

const { renderer, scene, camera, blob, pupils } = createScene();
const roomClearElement = document.getElementById("room-clear");
attachInput(document.getElementById("press-to-play"));

window.__tandem = {
  getState: () => ({
    ...state,
    simSteps: state.stepCount,
    simStep: state.stepCount,
    simStepCount: state.stepCount,
    steps: state.stepCount,
    tick: state.stepCount,
  }),
  getStepCount: () => state.stepCount,
};

let lastTime = performance.now();
let accumulator = 0;
let squashTimer = 0;
let wasClear = false;

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function animate(now: number): void {
  requestAnimationFrame(animate);

  const frameSeconds = Math.min((now - lastTime) / 1000, 0.25);
  lastTime = now;
  accumulator += frameSeconds;

  let firstStep = true;
  while (accumulator >= TUNING.SIM_DT) {
    const input: RoleInput = firstStep
      ? readInput()
      : {
          axis: peekAxis(),
          jumpHeld: peekJumpHeld(),
          jumpPressed: false,
        };
    const wasGrounded = state.grounded;
    const vyBefore = state.vy;
    stepBody(state, input, TUNING.SIM_DT);
    if (!wasGrounded && state.grounded && vyBefore < -3) {
      squashTimer = 0.12;
    }
    accumulator -= TUNING.SIM_DT;
    firstStep = false;
  }

  if (squashTimer > 0) {
    squashTimer = Math.max(0, squashTimer - frameSeconds);
  }

  blob.position.set(state.x, state.y, 1);
  const lookX = peekAxis() * 0.03;
  const lookY = clamp(state.vy * 0.004, -0.03, 0.03);
  for (const pupil of pupils) {
    pupil.position.set(
      (pupil.userData.baseX as number) + lookX,
      (pupil.userData.baseY as number) + lookY,
      0.2,
    );
  }
  const stretch = clamp(state.vy / 14, -1, 1) * 0.12;
  const squash = squashTimer > 0 ? 0.18 * (squashTimer / 0.12) : 0;
  const scaleY = clamp(1 + stretch - squash, 0.8, 1.2);
  const scaleX = clamp(1 - (scaleY - 1) * 0.5, 0.9, 1.1);
  blob.scale.set(scaleX, scaleY, 1);

  if (state.clear && !wasClear) {
    roomClearElement?.removeAttribute("hidden");
  }
  wasClear = state.clear;

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
