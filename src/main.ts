import { TUNING } from "./config/tuning";
import {
  createBodyState,
  stepBody,
  type BodyState,
  type RoleInput,
} from "./physics/body";
import { updateBlobVisual } from "./render/blob";
import { updateCarnivalBackground } from "./render/carnival";
import { createScene } from "./render/scene";

declare global {
  interface Window {
    __tandem: {
      getState: () => BodyState & {
        simSteps: number;
        simStep: number;
        simStepCount: number;
        steps: number;
        tick: number;
        blobScaleX: number;
        blobScaleY: number;
        scaleX: number;
        scaleY: number;
        pupilOffsetX: number;
        pupilOffsetY: number;
      };
      getRenderState: () => {
        blobScaleX: number;
        blobScaleY: number;
        scaleX: number;
        scaleY: number;
        pupilOffsetX: number;
        pupilOffsetY: number;
        canvasWidth: number;
        canvasHeight: number;
        canvasClientWidth: number;
        canvasClientHeight: number;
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

// --- Boot + main loop ------------------------------------------------------

const state: BodyState = createBodyState();

const { canvas, renderer, scene, camera, blob, carnival } = createScene();
const roomClearElement = document.getElementById("room-clear");
attachInput(document.getElementById("press-to-play"));

function renderFields() {
  return {
    blobScaleX: blob.group.scale.x,
    blobScaleY: blob.group.scale.y,
    scaleX: blob.group.scale.x,
    scaleY: blob.group.scale.y,
    pupilOffsetX: blob.pupilOffsetX,
    pupilOffsetY: blob.pupilOffsetY,
  };
}

window.__tandem = {
  getState: () => ({
    ...state,
    ...renderFields(),
    simSteps: state.stepCount,
    simStep: state.stepCount,
    simStepCount: state.stepCount,
    steps: state.stepCount,
    tick: state.stepCount,
  }),
  getRenderState: () => ({
    ...renderFields(),
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    canvasClientWidth: canvas.clientWidth,
    canvasClientHeight: canvas.clientHeight,
  }),
  getStepCount: () => state.stepCount,
};

let lastTime = performance.now();
let accumulator = 0;
let elapsed = 0;
let wasClear = false;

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
    stepBody(state, input, TUNING.SIM_DT);
    accumulator -= TUNING.SIM_DT;
    firstStep = false;
  }

  elapsed += frameSeconds;
  updateBlobVisual(blob, state, peekAxis(), frameSeconds);
  updateCarnivalBackground(carnival, state.x, elapsed);

  if (state.clear && !wasClear) {
    roomClearElement?.removeAttribute("hidden");
  }
  wasClear = state.clear;

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
