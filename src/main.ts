import { TUNING } from "./config/tuning";
import {
  attachKeyboard,
  createKeyboardState,
  steerAxis,
} from "./input/keyboard";
import {
  claimRole,
  combineRoleInputs,
  createRoleAssignments,
  createRoleSource,
  type RoleSource,
} from "./input/roles";
import {
  createBodyState,
  stepBody,
  type BodyState,
  type RoleInput,
} from "./physics/body";
import { updateBlobVisual } from "./render/blob";
import { updateCarnivalBackground } from "./render/carnival";
import { createScene } from "./render/scene";
import { mountLobby } from "./ui/lobby";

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
        steerSource: string;
        hopSource: string;
        soloBoth: boolean;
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

// --- Boot + main loop ------------------------------------------------------

const state: BodyState = createBodyState();

const { canvas, renderer, scene, camera, blob, carnival } = createScene();
const roomClearElement = document.getElementById("room-clear");

const keyboard = createKeyboardState();
const assignments = createRoleAssignments();
const lobby = mountLobby(assignments);

let steerSource: RoleSource = createRoleSource(
  "steer",
  assignments.steer,
  keyboard,
);
let hopSource: RoleSource = createRoleSource("hop", assignments.hop, keyboard);

function rebuildRoleSources(): void {
  steerSource = createRoleSource("steer", assignments.steer, keyboard);
  hopSource = createRoleSource("hop", assignments.hop, keyboard);
}

attachKeyboard(window, keyboard, {
  onFirstKey: () => lobby.dismissPressToPlay(),
  onClaim: (role) => {
    claimRole(assignments, role);
    rebuildRoleSources();
    lobby.update(assignments);
  },
});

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
    steerSource: assignments.steer.kind,
    hopSource: assignments.hop.kind,
    soloBoth: assignments.soloBoth,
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

  // Sample both role sources once per stepping frame; the first step
  // consumes the HOP jump edge, later steps reuse axis/held unchanged.
  // Sampling lazily inside the loop preserves the previous behaviour of
  // not consuming a queued jump edge on frames that run no step.
  let frameInput: RoleInput | null = null;
  while (accumulator >= TUNING.SIM_DT) {
    let input: RoleInput;
    if (frameInput === null) {
      frameInput = combineRoleInputs(steerSource.sample(), hopSource.sample());
      input = frameInput;
    } else {
      input = { ...frameInput, jumpPressed: false };
    }
    stepBody(state, input, TUNING.SIM_DT);
    accumulator -= TUNING.SIM_DT;
  }

  const displayAxis =
    frameInput !== null
      ? frameInput.axis
      : assignments.steer.kind === "human"
        ? steerAxis(keyboard)
        : 0;

  elapsed += frameSeconds;
  updateBlobVisual(blob, state, displayAxis, frameSeconds);
  updateCarnivalBackground(carnival, state.x, elapsed);

  if (state.clear && !wasClear) {
    roomClearElement?.removeAttribute("hidden");
  }
  wasClear = state.clear;

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
