import {
  createAudioSystem,
  mountAudioControls,
  type AudioSnapshot,
} from "./audio/audio";
import { createBotObservation, createBotPartner } from "./bot/botPartner";
import { TUNING } from "./config/tuning";
import {
  attachKeyboard,
  clearKeyboardState,
  createKeyboardState,
} from "./input/keyboard";
import {
  claimRoleWithBaseline,
  cloneRoleAssignments,
  combineRoleInputs,
  compositionFor,
  createRoleAssignments,
  createRoleSource,
  sourceOwnerLabel,
  swapRoleAssignments,
  type PartyComposition,
  type RoleSource,
} from "./input/roles";
import {
  createBodyState,
  resetBodyForRestart,
  type BodyState,
  type RoleInput,
} from "./physics/body";
import {
  createWorldState,
  resetWorldState,
  stepWorld,
  worldSnapshot,
  type WorldSnapshot,
} from "./physics/world";
import { updateBlobVisual } from "./render/blob";
import { updateCarnivalBackground } from "./render/carnival";
import { ROOM_DEFS, worldDefForRoom, type RoomDef } from "./rooms/roomDefs";
import { createDoorVisual, createScene, disposeGroup } from "./render/scene";
import { createToysVisual, updateToysVisual, type ToysVisual } from "./render/toys";
import { createSaveStore, type SaveV1 } from "./save/save";
import { mountHud } from "./ui/hud";
import { hudLabelText, mountLobby } from "./ui/lobby";
import { isRoomUnlocked, mountMap } from "./ui/map";
import {
  modeAfterPauseToggle,
  mountPause,
  type GameMode,
} from "./ui/pause";
import { mountResults } from "./ui/results";
import {
  isVerifyRequested,
  mountVerifyReport,
  runVerifySuite,
  verifyReportLines,
} from "./verify/scripted";

declare global {
  interface Window {
    __tandemAudioEvents: string[];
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
        splatActive: boolean;
        splatTimer: number;
        confettiActive: number;
        steerSource: string;
        hopSource: string;
        axis: number;
        inputAxis: number;
        steerAxis: number;
        jumpHeld: boolean;
        jumpPressed: boolean;
        botWaypointIndex: number;
        steerPlayer: number | null;
        hopPlayer: number | null;
        steerOwner: string;
        hopOwner: string;
        rolesSwapped: boolean;
        swapBannerVisible: boolean;
        soloBoth: boolean;
        composition: PartyComposition;
        partyComposition: PartyComposition;
        gameMode: GameMode;
        paused: boolean;
        mapOpen: boolean;
        currentRoomIndex: number;
        roomIndex: number;
        roomNumber: number;
        roomName: string;
        parSeconds: number;
        botWaypoints: { x: number; y: number }[];
        swapAtX: number[];
        swapTriggers: number[];
        starList: WorldSnapshot["stars"];
        collectibles: WorldSnapshot["stars"];
        runTime: number;
        stars: number;
        audioMuted: boolean;
        muted: boolean;
        audioVolume: number;
        volume: number;
        masterGain: number;
        musicPlaying: boolean;
        musicState: AudioSnapshot["musicState"];
        audioUnlocked: boolean;
        unlocked: boolean;
        audioEvents: string[];
        audio: AudioSnapshot;
        save: SaveV1;
        savedStars: number[];
        bestTimes: (number | null)[];
      } & Omit<WorldSnapshot, "stars">;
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
      teleport: (x: number, y: number) => void;
      setBodyPosition: (x: number, y: number) => void;
      debugTeleport: (x: number, y: number) => void;
      resetRun: () => void;
      getWorld: () => WorldSnapshot;
      getPlatforms: () => WorldSnapshot["platforms"];
      getSpikes: () => WorldSnapshot["spikes"];
      getSprings: () => WorldSnapshot["springs"];
      getCheckpoints: () => WorldSnapshot["checkpoints"];
      getCannons: () => WorldSnapshot["cannons"];
      getStars: () => WorldSnapshot["stars"];
      getSave: () => SaveV1;
      getAudioState: () => AudioSnapshot;
      openMap: () => void;
      startRoom: (roomIndex: number) => void;
      toggleMute: () => boolean;
      setMuted: (muted: boolean) => void;
      setVolume: (volume: number) => void;
      unlockAudio: () => void;
    };
  }
}

// --- Boot + main loop ------------------------------------------------------

const state: BodyState = createBodyState();
let world = createWorldState(worldDefForRoom(ROOM_DEFS[0]));

const {
  canvas,
  renderer,
  scene,
  camera,
  blob,
  carnival,
  toys: initialToys,
  door: initialDoor,
} = createScene(world);
let toys: ToysVisual = initialToys;
let doorGroup: ReturnType<typeof createDoorVisual> = initialDoor;

const keyboard = createKeyboardState();
const assignments = createRoleAssignments();
// Owners as of the last lobby claim; a restart restores these pre-swap owners.
let baselineAssignments = cloneRoleAssignments(assignments);
const lobby = mountLobby(assignments);

let mode: GameMode = "room";
let runTimeSeconds = 0;
let starsCollected = 0;
let currentRoomIndex = 0;
let accumulator = 0;
let elapsed = 0;

const hud = mountHud();
const pause = mountPause({
  onResume: () => closePause(),
  onRestart: () => resetRun(),
  onQuit: () => openMap(),
});
const results = mountResults({
  onPlayAgain: () => resetRun(),
  onMap: () => openMap(),
});

// Save store constructs first (issue #8): a real tandem.v1 save wins as
// the audio initial settings; otherwise audio's legacy/default snapshot
// (issue #7 keys) is adopted in memory, still with no boot write.
// Audio constructs no context until the first gesture (unlock below).
const saveStore = createSaveStore();
const savedSettings = saveStore.hadSavedData ? saveStore.get().settings : undefined;
const audio =
  savedSettings !== undefined
    ? createAudioSystem({ initialSettings: savedSettings })
    : createAudioSystem();
if (!saveStore.hadSavedData) {
  const initial = audio.getState();
  saveStore.updateSettings(
    { volume: initial.volume, muted: initial.muted },
    { persist: false },
  );
}
audio.subscribe((snapshot) => {
  saveStore.updateSettings({ volume: snapshot.volume, muted: snapshot.muted });
});
window.__tandemAudioEvents = audio.events;
mountAudioControls(audio);

// Long-lived bot partners (issue #12): one per role for the whole
// session; claims and swaps only rewire which source is active.
const steerBotPartner = createBotPartner("steer", {
  onBark: (text) => audio.bark(text),
});
const hopBotPartner = createBotPartner("hop", {
  onBark: (text) => audio.bark(text),
});
const IDLE_INPUT: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };
let lastSteerInput: RoleInput = { ...IDLE_INPUT };
let lastHopInput: RoleInput = { ...IDLE_INPUT };

const campaignMap = mountMap({
  onStartRoom: (roomIndex) => startRoom(roomIndex),
  onOpenMap: () => openMap(),
});

function closePause(): void {
  mode = "room";
  accumulator = 0;
  clearKeyboardState(keyboard);
  pause.setOpen(false);
}

function handlePauseToggle(): void {
  const next = modeAfterPauseToggle(mode);
  if (next === mode) return;
  if (next === "paused") {
    mode = "paused";
    clearKeyboardState(keyboard);
    accumulator = 0;
    pause.setOpen(true);
  } else {
    closePause();
  }
}

function openMap(): void {
  mode = "map";
  clearKeyboardState(keyboard);
  accumulator = 0;
  pause.setOpen(false);
  results.hide();
  campaignMap.show(saveStore.get());
}

function currentRoom(): RoomDef {
  return ROOM_DEFS[currentRoomIndex] ?? ROOM_DEFS[0];
}

/** Swap the def-dependent visuals (toys + door) for the given room. */
function loadRoomWorld(roomIndex: number): void {
  const room = ROOM_DEFS[roomIndex];
  if (!room) return;
  world = createWorldState(worldDefForRoom(room));
  disposeGroup(toys.group);
  scene.remove(toys.group);
  disposeGroup(doorGroup);
  scene.remove(doorGroup);
  toys = createToysVisual(world);
  scene.add(toys.group);
  steerBotPartner.reset();
  hopBotPartner.reset();
  doorGroup = createDoorVisual(world.def.door);
  scene.add(doorGroup);
}

function startRoom(roomIndex: number): void {
  if (!isRoomUnlocked(saveStore.get(), roomIndex)) return;
  currentRoomIndex = roomIndex;
  campaignMap.hide();
  loadRoomWorld(roomIndex);
  resetRun();
}

function resetRun(): void {
  steerBotPartner.reset();
  hopBotPartner.reset();
  lastSteerInput = { ...IDLE_INPUT };
  lastHopInput = { ...IDLE_INPUT };
  resetWorldState(world, state);
  const restored = cloneRoleAssignments(baselineAssignments);
  assignments.steer = restored.steer;
  assignments.hop = restored.hop;
  assignments.soloBoth = restored.soloBoth;
  rebuildRoleSources();
  lobby.update(assignments);
  hud.hideSwapBanner();
  resetBodyForRestart(state, world.def.spawn);
  runTimeSeconds = 0;
  starsCollected = 0;
  accumulator = 0;
  clearKeyboardState(keyboard);
  pause.setOpen(false);
  campaignMap.hide();
  results.hide();
  mode = "room";
  hud.update({
    deaths: state.deaths,
    timeSeconds: runTimeSeconds,
    stars: starsCollected,
    roomName: currentRoom().name,
    steerLabel: hudLabelText("steer", assignments),
    hopLabel: hudLabelText("hop", assignments),
  });
}

/**
 * Enter = PRESS TO PLAY (issue #13): dismiss the lobby prompt and start
 * a fresh run. `resetRun` restores the claim baseline, so lobby claims
 * (solo-both, 2P, solo+bot) survive the start; paused/map modes ignore
 * Enter so focused buttons there keep their native activation.
 */
function startFromLobby(): void {
  if (mode === "paused" || mode === "map") return;
  lobby.dismissPressToPlay();
  resetRun();
}

let steerSource: RoleSource = createRoleSource(
  "steer",
  assignments.steer,
  keyboard,
  steerBotPartner,
);
let hopSource: RoleSource = createRoleSource(
  "hop",
  assignments.hop,
  keyboard,
  hopBotPartner,
);

function rebuildRoleSources(): void {
  steerSource = createRoleSource(
    "steer",
    assignments.steer,
    keyboard,
    steerBotPartner,
  );
  hopSource = createRoleSource("hop", assignments.hop, keyboard, hopBotPartner);
}

attachKeyboard(window, keyboard, {
  onStart: startFromLobby,
  onPauseToggle: handlePauseToggle,
  onMuteToggle: () => {
    audio.unlock();
    audio.toggleMute();
  },
  onFirstKey: () => {
    lobby.dismissPressToPlay();
    audio.unlock();
  },
  onClaim: (role) => {
    // Keydowns fire onClaim even when the role is already owned (a no-op
    // claim); only a genuine claim may refresh the restart baseline, or
    // ordinary post-swap play would bake the swapped owners into it.
    baselineAssignments = claimRoleWithBaseline(
      assignments,
      role,
      baselineAssignments,
    );
    rebuildRoleSources();
    lobby.update(assignments);
  },
});

window.addEventListener("pointerdown", () => audio.unlock(), { once: true });

function renderFields() {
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

/** Debug/verification seam: place the body cleanly (no events, no deaths). */
function teleportBody(x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  state.x = x;
  state.y = y;
  state.vx = 0;
  state.vy = 0;
  state.grounded = false;
  state.coyote = 0;
  state.jumpBuffer = 0;
  state.boostTimer = 0;
  state.groundPlatformId = null;
}

window.__tandem = {
  getState: () => {
    const snapshot = worldSnapshot(world);
    const audioState = audio.getState();
    const save = saveStore.get();
    const composition = compositionFor(assignments);
    return {
    ...state,
    ...snapshot,
    world: snapshot,
    ...renderFields(),
    simSteps: state.stepCount,
    simStep: state.stepCount,
    simStepCount: state.stepCount,
    steps: state.stepCount,
    tick: state.stepCount,
    steerSource: assignments.steer.kind,
    hopSource: assignments.hop.kind,
    axis: lastSteerInput.axis,
    inputAxis: lastSteerInput.axis,
    steerAxis: lastSteerInput.axis,
    jumpHeld: lastHopInput.jumpHeld,
    jumpPressed: lastHopInput.jumpPressed,
    botWaypointIndex:
      assignments.steer.kind === "bot"
        ? steerBotPartner.waypointIndex
        : assignments.hop.kind === "bot"
          ? hopBotPartner.waypointIndex
          : 0,
    steerPlayer: assignments.steer.kind === "human" ? assignments.steer.player : null,
    hopPlayer: assignments.hop.kind === "human" ? assignments.hop.player : null,
    steerOwner: sourceOwnerLabel(assignments.steer),
    hopOwner: sourceOwnerLabel(assignments.hop),
    rolesSwapped: world.counters.swapEvents % 2 === 1,
    swapBannerVisible: hud.isSwapBannerVisible(),
    soloBoth: assignments.soloBoth,
    composition,
    partyComposition: composition,
    gameMode: mode,
    paused: mode === "paused",
    mapOpen: mode === "map",
    currentRoomIndex,
    roomIndex: currentRoomIndex,
    roomNumber: currentRoomIndex + 1,
    roomName: currentRoom().name,
    parSeconds: currentRoom().parSeconds,
    botWaypoints: currentRoom().botWaypoints.map((point) => ({ ...point })),
    swapAtX: [...currentRoom().swapAtX],
    swapTriggers: [...currentRoom().swapAtX],
    starList: snapshot.stars,
    collectibles: snapshot.stars,
    runTime: runTimeSeconds,
    stars: starsCollected,
    audioMuted: audioState.muted,
    muted: audioState.muted,
    audioVolume: audioState.volume,
    volume: audioState.volume,
    masterGain: audioState.masterGain,
    musicPlaying: audioState.musicPlaying,
    musicState: audioState.musicState,
    audioUnlocked: audioState.unlocked,
    unlocked: audioState.unlocked,
    // Copy: a snapshot handed to a probe must not alias (or be able to
    // forge) the live internal log.
    audioEvents: [...audio.events],
    audio: audioState,
    save,
    savedStars: save.stars,
    bestTimes: save.bestTimes,
    };
  },
  getRenderState: () => ({
    ...renderFields(),
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    canvasClientWidth: canvas.clientWidth,
    canvasClientHeight: canvas.clientHeight,
  }),
  getStepCount: () => state.stepCount,
  teleport: teleportBody,
  setBodyPosition: teleportBody,
  debugTeleport: teleportBody,
  resetRun: () => resetRun(),
  openMap: () => openMap(),
  startRoom: (roomIndex: number) => startRoom(roomIndex),
  getWorld: () => worldSnapshot(world),
  getPlatforms: () => worldSnapshot(world).platforms,
  getSpikes: () => worldSnapshot(world).spikes,
  getSprings: () => worldSnapshot(world).springs,
  getCheckpoints: () => worldSnapshot(world).checkpoints,
  getCannons: () => worldSnapshot(world).cannons,
  getStars: () => worldSnapshot(world).stars,
  getSave: () => saveStore.get(),
  getAudioState: () => audio.getState(),
  toggleMute: () => audio.toggleMute(),
  setMuted: (muted: boolean) => audio.setMuted(muted),
  setVolume: (volume: number) => audio.setVolume(volume),
  unlockAudio: () => audio.unlock(),
};

let lastTime = performance.now();

function animate(now: number): void {
  requestAnimationFrame(animate);

  const frameSeconds = Math.min((now - lastTime) / 1000, 0.25);
  lastTime = now;

  const inRoom = mode === "room";
  if (inRoom) {
    accumulator += frameSeconds;

    // Sample both role sources once per sim step (issue #12): the bot's
    // reaction delay and wobble phase tick at the fixed SIM_DT, not at
    // RAF rate, and a role swap resamples from the new owners on the
    // very next step. Human/script sampling is unchanged in behaviour
    // (keyboard polled per step; the HOP edge is consumed exactly once,
    // by the first step that samples it; lazy sampling inside the loop
    // still avoids consuming a queued edge on frames with no step).
    while (accumulator >= TUNING.SIM_DT) {
      const observation = createBotObservation(
        world,
        state,
        currentRoom().botWaypoints,
        TUNING.SIM_DT,
      );
      const steerInput = steerSource.sample(observation);
      const hopInput = hopSource.sample(observation);
      lastSteerInput = steerInput;
      lastHopInput = hopInput;
      const input = combineRoleInputs(steerInput, hopInput);
      const events = stepWorld(world, state, input, TUNING.SIM_DT);
      for (const event of events) {
        toys.handleEvent(event);
        audio.handleWorldEvent(event);
        if (event.type === "death") {
          // Both active bot partners drop their jump timers on death
          // (so a pending jump cannot fire at the respawn point), but
          // only the first one barks: one bark per death.
          let barked = false;
          if (assignments.steer.kind === "bot") {
            steerBotPartner.handleWorldEvent(event);
            barked = true;
          }
          if (assignments.hop.kind === "bot") {
            if (barked) {
              hopBotPartner.clearJumpTimers();
            } else {
              hopBotPartner.handleWorldEvent(event);
            }
          }
        }
        if (event.type === "star") starsCollected = event.stars;
        if (event.type === "swap") {
          swapRoleAssignments(assignments);
          rebuildRoleSources();
          lobby.update(assignments);
          hud.showSwapBanner();
        }
      }
      accumulator -= TUNING.SIM_DT;
    }

    runTimeSeconds += frameSeconds;
    elapsed += frameSeconds;
  }

  const displayAxis = inRoom ? lastSteerInput.axis : 0;

  updateBlobVisual(blob, state, displayAxis, inRoom ? frameSeconds : 0);
  updateToysVisual(toys, world, inRoom ? frameSeconds : 0);
  updateCarnivalBackground(carnival, state.x, elapsed);

  if (inRoom && state.clear) {
    mode = "results";
    // Progress save trigger: preserve-max stars / preserve-min time.
    saveStore.recordRoomClear(currentRoomIndex, starsCollected, runTimeSeconds);
    results.show({
      timeSeconds: runTimeSeconds,
      deaths: state.deaths,
      stars: starsCollected,
      roomNumber: currentRoomIndex + 1,
    });
  }

  hud.update({
    deaths: state.deaths,
    timeSeconds: runTimeSeconds,
    stars: starsCollected,
    roomName: currentRoom().name,
    steerLabel: hudLabelText("steer", assignments),
    hopLabel: hudLabelText("hop", assignments),
  });

  renderer.render(scene, camera);
}

// Verify mode (issue #14): with `?verify=1`, run the scripted-input
// suite headlessly on fresh sim state before the first frame. It never
// touches the live scene, save store, audio, HUD, or game mode, so
// normal play without the flag is completely unchanged.
function runVerifyMode(): void {
  if (!isVerifyRequested(window.location.search)) return;
  const report = runVerifySuite();
  for (const line of verifyReportLines(report)) {
    console.log(line);
  }
  mountVerifyReport(report);
}

runVerifyMode();
requestAnimationFrame(animate);
