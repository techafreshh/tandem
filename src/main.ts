import {
  createAudioSystem,
  mountAudioControls,
  type AudioSnapshot,
} from "./audio/audio";
import { createBotPartner } from "./bot/botPartner";
import { resolveWorldBounds, TUNING } from "./config/tuning";
import {
  attachKeyboard,
  clearKeyboardState,
  consumeVersusJumpPressed,
  createKeyboardState,
  versusAxis,
  versusJumpHeld,
} from "./input/keyboard";
import {
  claimRoleWithBaseline,
  cloneRoleAssignments,
  consumeJumpPressed,
  compositionFor,
  createRoleAssignments,
  createRoleSource,
  sourceOwnerLabel,
  type PartyComposition,
  type RoleSource,
} from "./input/roles";
import {
  createBodyState,
  resetBodyForRestart,
  speedMultiplier,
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
import { createBlob, updateBlobVisual } from "./render/blob";
import { updateCarnivalBackground } from "./render/carnival";
import { ROOM_DEFS, worldDefForRoom, type RoomDef } from "./rooms/roomDefs";
import {
  applyCameraTilt,
  blobRenderFields,
  cameraRenderFields,
  createDoorVisual,
  createLeaderCameraState,
  createScene,
  disposeGroup,
  fitCamera,
  snapLeaderCamera, snapFollowCamera,
  syncRendererSize,
  updateLeaderCamera, updateFollowCamera,
  type CameraRenderFields,
} from "./render/scene";
import { createToysVisual, updateToysVisual, type ToysVisual } from "./render/toys";
import { createSaveStore, type SaveV1 } from "./save/save";
import { stepCoopWorld } from "./sim/coopStep";
import {
  matchResultText,
  mountHud,
  roundWinText,
  versusScoreText,
} from "./ui/hud";
import { hudLabelText, mountLobby } from "./ui/lobby";
import { isRoomUnlocked, mountMap } from "./ui/map";
import {
  modeAfterClaim, modeAfterVersusExit,
  modeAfterPauseToggle,
  modeIgnoresStartKey,
  mountPause,
  type GameMode,
} from "./ui/pause";
import { mountScreens, screenVisibilityForMode } from "./ui/screens";
import {
  createMutatorSettings,
  gravityMultiplierFor,
  hasAnyMutator,
  resolveMutatorId,
  setMutatorEnabled,
  toggleMutator,
  type MutatorId,
  type MutatorSettings,
} from "./mutators/mutators";
import { mountResults } from "./ui/results";
import {
  applyBubbleWrap,
  attributedStarCount,
  bubbleWrapFor,
  clearCollectedStarIds,
  createVersusMatch,
  leaderPlayer,
  nextRound,
  recordBubbleWrap,
  recordRoundWin,
  recordStar, versusHeadStartSpawn,
  replayRound,
  resetVersusCrumblesOnDeath,
  syncVersusCrumbles,
  syncVersusStars,
  type BubbleWrapEvent,
  type VersusEvent,
  type VersusPlayer,
} from "./versus/versus";
import {
  formatVerifyPerfLine,
  isVerifyRequested,
  mountVerifyReport,
  runVerifySuite,
  verifyReportLines,
} from "./verify/scripted";

interface VersusBodySnapshot extends BodyState {
  player: VersusPlayer;
  index: number;
  speedMultiplier: number;
  stars: number;
  starPickups: number;
}

interface VersusStateSnapshot {
  active: boolean;
  inVersus: boolean;
  round: number;
  roundNumber: number;
  scores: { p1: number; p2: number };
  scoreP1: number;
  scoreP2: number;
  score: string;
  leader: VersusPlayer;
  leaderPlayer: VersusPlayer;
  winner: VersusPlayer | null;
  matchWinner: VersusPlayer | null;
  resultText: string | null;
  roundDecided: boolean;
  roundWinner: VersusPlayer | null;
  bubbleWrapCount: number;
  lastBubbleWrap: BubbleWrapEvent | null;
  events: VersusEvent[];
  stars: { p1: number; p2: number };
  p1: VersusBodySnapshot;
  p2: VersusBodySnapshot;
  bodies: VersusBodySnapshot[];
}

declare global {
  interface Window {
    __tandemAudioEvents: string[];
    __tandem: {
      getState: () => BodyState & CameraRenderFields & {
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
        // One-snapshot-per-edge: true in exactly one getState() snapshot
        // per sim-step edge; later polls read false until the next step
        // samples a new edge.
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
        inLobby: boolean;
        paused: boolean;
        mapOpen: boolean;
        currentRoomIndex: number;
        roomIndex: number;
        roomNumber: number;
        roomName: string;
        parSeconds: number; roomBounds: { minX: number; maxX: number };
        botWaypoints: { x: number; y: number }[];
        swapAtX: number[];
        swapTriggers: number[];
        starList: WorldSnapshot["stars"];
        collectibles: WorldSnapshot["stars"];
        world: WorldSnapshot;
        p2World: WorldSnapshot;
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
        audioUnlockPending: boolean;
        unlockPending: boolean;
        fps: number;
        avgFps: number;
        frameTimeMs: number;
        avgFrameTimeMs: number;
        perfFrames: number;
        perf: PerfSnapshot;
        audioEvents: string[];
        audioSource: AudioSnapshot["audioSource"];
        synthOnly: boolean;
        bundledAudioAssets: string[];
        audio: AudioSnapshot;
        save: SaveV1;
        savedStars: number[];
        bestTimes: (number | null)[];
        versusActive: boolean;
        inVersus: boolean;
        isVersus: boolean;
        versus: VersusStateSnapshot;
        versusMatch: VersusStateSnapshot;
        versusScores: { p1: number; p2: number };
        scores: { p1: number; p2: number };
        scoreP1: number;
        scoreP2: number;
        matchScore: string;
        versusScore: string;
        round: number;
        versusRound: number;
        matchRound: number;
        leader: VersusPlayer;
        leaderPlayer: VersusPlayer;
        winner: VersusPlayer | null;
        matchWinner: VersusPlayer | null;
        resultText: string | null;
        matchResultText: string | null;
        bubbleWrapCount: number;
        bubbleWrap: BubbleWrapEvent | null;
        lastBubbleWrap: BubbleWrapEvent | null;
        p1Body: VersusBodySnapshot;
        p2Body: VersusBodySnapshot;
        player1: VersusBodySnapshot;
        player2: VersusBodySnapshot;
        p1: VersusBodySnapshot;
        p2: VersusBodySnapshot;
        bodies: VersusBodySnapshot[];
        players: VersusBodySnapshot[];
        p1X: number;
        p1Y: number;
        p2X: number;
        p2Y: number;
        versusViewWidth: number;
        speedMultiplier: number;
        p1SpeedMultiplier: number;
        p2SpeedMultiplier: number;
        p1Axis: number;
        p2Axis: number;
        p1JumpHeld: boolean;
        p2JumpHeld: boolean;
        p1JumpPressed: boolean;
        p2JumpPressed: boolean;
        mutators: MutatorSettings;
        activeMutators: MutatorSettings;
        mutatorSettings: MutatorSettings;
        mutatorsUnlocked: boolean;
        mutatorsLocked: boolean;
        lowGravity: boolean;
        slipperyFloor: boolean;
        mirroredControls: boolean;
        giantHead: boolean;
        gravityMultiplier: number;
        headScale: number;
        giantHeadScale: number;
      } & Omit<WorldSnapshot, "stars">;
      getRenderState: () => CameraRenderFields & {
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
        versusActive: boolean;
        inVersus: boolean;
        leader: VersusPlayer;
        p1X: number;
        p1Y: number;
        p2X: number;
        p2Y: number;
        p2Visible: boolean;
        player2Visible: boolean;
        p2BlobScaleX: number;
        p2BlobScaleY: number;
        p2SplatActive: boolean;
        p2SplatTimer: number;
        p1SplatActive: boolean;
        p1SplatTimer: number;
        giantHead: boolean;
        headScale: number;
        giantHeadScale: number;
      };
      getStepCount: () => number;
      teleport: (x: number, y: number) => void;
      setBodyPosition: (x: number, y: number) => void;
      debugTeleport: (x: number, y: number) => void;
      teleportPlayer: (player: number | string, x: number, y: number) => void;
      setPlayerPosition: (player: number | string, x: number, y: number) => void;
      teleportP1: (x: number, y: number) => void;
      teleportP2: (x: number, y: number) => void;
      setP1Position: (x: number, y: number) => void;
      setP2Position: (x: number, y: number) => void;
      movePlayer: (player: number | string, x: number, y: number) => void;
      startVersus: () => void;
      startVersusRound: () => void;
      toggleVersus: () => void;
      exitVersus: () => void;
      stopVersus: () => void;
      endVersus: () => void;
      getVersusState: () => VersusStateSnapshot;
      resetRun: () => void;
      getWorld: () => WorldSnapshot;
      getP2World: () => WorldSnapshot;
      getPlatforms: () => WorldSnapshot["platforms"];
      getSpikes: () => WorldSnapshot["spikes"];
      getSprings: () => WorldSnapshot["springs"];
      getCheckpoints: () => WorldSnapshot["checkpoints"];
      getCannons: () => WorldSnapshot["cannons"];
      getStars: () => WorldSnapshot["stars"];
      getSave: () => SaveV1;
      getAudioState: () => AudioSnapshot;
      getPerf: () => PerfSnapshot;
      openMap: () => void;
      startRoom: (roomIndex: number) => void;
      toggleMute: () => boolean;
      setMuted: (muted: boolean) => void;
      setVolume: (volume: number) => void;
      unlockAudio: () => void;
      getMutators: () => MutatorSettings;
      getMutatorSettings: () => MutatorSettings;
      setMutator: (id: MutatorId, enabled: boolean) => MutatorSettings;
      toggleMutator: (id: MutatorId) => MutatorSettings;
      openPause: () => void;
      closePause: () => void;
      togglePause: () => void;
    };
  }
}

// --- Boot + main loop ------------------------------------------------------

const state: BodyState = createBodyState();
let world = createWorldState(worldDefForRoom(ROOM_DEFS[0]));
// Versus (#15): a complete second body in its own twin world (see
// versus.ts); stepped verbatim by the unchanged stepWorld.
const p2State: BodyState = createBodyState();
let p2World = createWorldState(worldDefForRoom(ROOM_DEFS[0]));
let inVersus = false;
let versusMatch = createVersusMatch();
const leaderCam = createLeaderCameraState();
let lastP1Input: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };
let lastP2Input: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };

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
const p2Blob = createBlob({ name: "player2", bodyColor: 0x29b6f6 });
p2Blob.group.position.set(p2World.def.spawn.x, p2World.def.spawn.y, 1);
p2Blob.group.visible = false;
scene.add(p2Blob.group);

const keyboard = createKeyboardState();
const assignments = createRoleAssignments();
// Owners as of the last lobby claim; a restart restores these pre-swap owners.
let baselineAssignments = cloneRoleAssignments(assignments);
const lobby = mountLobby(assignments);

let mode: GameMode = "lobby";
let runTimeSeconds = 0;
let starsCollected = 0;
let currentRoomIndex = 0;
let accumulator = 0;
let elapsed = 0;
// Party mutators (#16): session-only toggles, never persisted; they
// survive restarts/room changes until switched off or reload.
let activeMutators: MutatorSettings = createMutatorSettings();

const hud = mountHud();
const pause = mountPause({
  onResume: () => closePause(),
  onRestart: () => {
    // A decided match cannot be round-reset (stepping stays frozen
    // under the sticky result banner), so restart starts a rematch.
    if (inVersus && versusMatch.winner) startVersus();
    else if (inVersus) resetVersusRound(true);
    else resetRun();
  },
  onQuit: () => openMap(),
  onMutatorToggle: (id) => { applyMutatorToggle(id); },
});
const results = mountResults({
  onPlayAgain: () => {
    if (inVersus && versusMatch.winner) startVersus();
    else resetRun();
  },
  onMap: () => openMap(),
});

// Save store constructs first (issue #8): a real tandem.v1 save wins as
// the audio initial settings; a corrupt v1 save also wins, with its
// fresh defaults (PRD §9, #36) — legacy keys are ignored, never
// resurrected. Only when v1 is absent is audio's legacy/default
// snapshot (issue #7 keys) adopted in memory, still with no boot write.
// Audio constructs no context until the first gesture (unlock below).
const saveStore = createSaveStore();
const savedSettings =
  saveStore.hadSavedData || saveStore.hadCorruptData
    ? saveStore.get().settings
    : undefined;
const audio =
  savedSettings !== undefined
    ? createAudioSystem({ initialSettings: savedSettings })
    : createAudioSystem();
if (!saveStore.hadSavedData && !saveStore.hadCorruptData) {
  const initial = audio.getState();
  saveStore.updateSettings(
    { volume: initial.volume, muted: initial.muted },
    { persist: false },
  );
}
audio.subscribe((snapshot) => {
  saveStore.updateSettings({ volume: snapshot.volume, muted: snapshot.muted });
});
syncPauseMutators();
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
  onToggleMap: () => (mode === "map" ? closeMapToLobby() : openMap()),
});

const syncScreens = mountScreens({ map: campaignMap });

syncScreens(mode, { soloBoth: assignments.soloBoth });

/** Pushes the save unlock flag + session toggles into the pause UI. */
function syncPauseMutators(): void {
  pause.setMutatorsUnlocked(saveStore.get().unlocks.mutators === true);
  pause.syncMutators(activeMutators);
}

/** Toggles are inert while locked; returns the (unchanged) settings. */
function applyMutatorToggle(idInput: MutatorId | string): MutatorSettings {
  if (saveStore.get().unlocks.mutators !== true) return { ...activeMutators };
  const id = resolveMutatorId(idInput);
  if (id === null) return { ...activeMutators };
  activeMutators = toggleMutator(activeMutators, id);
  syncPauseMutators();
  return { ...activeMutators };
}

function applyMutatorSet(idInput: MutatorId | string, enabled: boolean): MutatorSettings {
  if (saveStore.get().unlocks.mutators !== true) return { ...activeMutators };
  const id = resolveMutatorId(idInput);
  if (id === null) return { ...activeMutators };
  activeMutators = setMutatorEnabled(activeMutators, id, enabled === true);
  syncPauseMutators();
  return { ...activeMutators };
}

function settleTransition(): void {
  clearKeyboardState(keyboard);
  accumulator = 0;
  syncScreens(mode, { soloBoth: assignments.soloBoth });
}

function closePause(): void {
  if (mode !== "paused") return;
  mode = "room";
  pause.setOpen(false);
  settleTransition();
}

function handlePauseToggle(): void {
  const next = modeAfterPauseToggle(mode);
  if (next === mode) return;
  if (next === "paused") {
    mode = "paused";
    // Re-sync at open so a finished campaign unlocks mutators immediately.
    syncPauseMutators();
    pause.setOpen(true);
    settleTransition();
  } else if (mode === "map") closeMapToLobby(); else closePause();
}

function closeMapToLobby(): void {
  if (mode !== "map") return;
  mode = "lobby";
  campaignMap.hide();
  settleTransition();
}

function openMap(): void {
  exitVersus();
  mode = "map";
  pause.setOpen(false);
  hud.hideSwapBanner();
  results.hide();
  campaignMap.show(saveStore.get());
  settleTransition();
}

function currentRoom(): RoomDef {
  return ROOM_DEFS[currentRoomIndex] ?? ROOM_DEFS[0];
}

/** Swap the def-dependent visuals (toys + door) for the given room. */
function loadRoomWorld(roomIndex: number): void {
  const room = ROOM_DEFS[roomIndex];
  if (!room) return;
  world = createWorldState(worldDefForRoom(room));
  p2World = createWorldState(worldDefForRoom(room));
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
  // #102: correct synchronously after a room load, before the next frame.
  applyCameraTilt(camera, room.cameraTiltDegrees);
  snapFollowCamera(camera, leaderCam, room.spawn, window.innerWidth, window.innerHeight, resolveWorldBounds(room.bounds));
}

/** EXIT VERSUS lands in the lobby (#125, §7.7): hides P2, restores camera/HUD, resets clock; match kept. Internal callers overwrite mode same-tick. */
function exitVersus(): void {
  if (!inVersus) return;
  inVersus = false;
  p2Blob.group.visible = false;
  snapFollowCamera(camera, leaderCam, world.def.spawn, window.innerWidth, window.innerHeight, resolveWorldBounds(currentRoom().bounds));
  hud.setVersusScore(""); hud.hideVersusBanner(); hud.setVersusToggleLabel(false);
  mode = modeAfterVersusExit(mode);
  if (mode === "lobby") { runTimeSeconds = 0; starsCollected = 0; }
  settleTransition();
}

/** Round reset: both bodies/worlds fresh at spawn; match scores kept. */
function resetVersusRound(snapCamera: boolean): void {
  // Worlds re-arm below; also pause-restart, which skips nextRound/replayRound.
  const campaignStars = saveStore.get().stars;
  clearCollectedStarIds(versusMatch);
  resetWorldState(world, state);
  resetBodyForRestart(state, versusHeadStartSpawn(world.def.spawn, 1, campaignStars, resolveWorldBounds(currentRoom().bounds)));
  resetWorldState(p2World, p2State);
  resetBodyForRestart(p2State, versusHeadStartSpawn(p2World.def.spawn, 2, campaignStars, resolveWorldBounds(currentRoom().bounds)));
  lastP1Input = { axis: 0, jumpHeld: false, jumpPressed: false };
  lastP2Input = { axis: 0, jumpHeld: false, jumpPressed: false };
  lastSteerInput = { ...lastP1Input };
  lastHopInput = { ...lastP1Input };
  runTimeSeconds = 0;
  starsCollected = 0;
  accumulator = 0;
  clearKeyboardState(keyboard);
  hud.hideSwapBanner();
  pause.setOpen(false);
  results.hide();
  campaignMap.hide();
  mode = "room";
  hud.setVersusScore(
    versusScoreText(
      versusMatch.scores.p1,
      versusMatch.scores.p2,
      versusMatch.round,
    ),
  );
  if (snapCamera) {
    snapLeaderCamera(
      camera,
      leaderCam,
      state,
      p2State,
      window.innerWidth,
      window.innerHeight, resolveWorldBounds(currentRoom().bounds),
    );
  }
  syncScreens(mode, { soloBoth: assignments.soloBoth });
}

/** Starts a fresh best-of-5 versus match on the loaded campaign room. */
function startVersus(): void {
  pause.setOpen(false);
  campaignMap.hide();
  results.hide();
  mode = "room";
  versusMatch = createVersusMatch();
  inVersus = true;
  hud.hideVersusBanner();
  loadRoomWorld(currentRoomIndex);
  resetVersusRound(true);
  p2Blob.group.visible = true;
  hud.setVersusToggleLabel(true);
}

/**
 * Restart the current round only, preserving scores/round (#61).
 * A decided match rematches; outside versus starts a fresh match.
 */
function startVersusRound(): void {
  if (inVersus && !versusMatch.winner) {
    replayRound(versusMatch);
    hud.hideVersusBanner();
    resetVersusRound(true);
    return;
  }
  startVersus();
}

function toggleVersus(): void {
  if (inVersus) exitVersus();
  else startVersus();
}

/**
 * One versus sim step (#15): split-keymap inputs, twin worlds stepped
 * verbatim with stars union-synced between them, then bubble-wrap and
 * the round/match decision. Swap events are dropped (complete bodies
 * have no roles to swap) and cannon confetti only fires from P1's world.
 */
function stepVersusTick(dt: number): void {
  if (versusMatch.winner) return;
  const p1Input: RoleInput = {
    axis: versusAxis(keyboard, 1),
    jumpHeld: versusJumpHeld(keyboard, 1),
    jumpPressed: consumeVersusJumpPressed(keyboard, 1),
  };
  const p2Input: RoleInput = {
    axis: versusAxis(keyboard, 2),
    jumpHeld: versusJumpHeld(keyboard, 2),
    jumpPressed: consumeVersusJumpPressed(keyboard, 2),
  };
  lastP1Input = p1Input;
  lastP2Input = p2Input;
  // Top-level axis/jump state mirrors P1, as in co-op.
  lastSteerInput = p1Input;
  lastHopInput = p1Input;

  const events1 = stepWorld(world, state, p1Input, dt);
  for (const event of events1) {
    if (event.type === "swap") continue;
    toys.handleEvent(event);
    audio.handleWorldEvent(event);
    if (event.type === "star") {
      if (recordStar(versusMatch, 1, event.starId, event.x, event.y)) {
        state.burstTimer = TUNING.VERSUS_STAR_BURST_TIME;
      }
    }
  }
  starsCollected = world.counters.starPickups;

  syncVersusStars(world, p2World);

  const events2 = stepWorld(p2World, p2State, p2Input, dt);
  for (const event of events2) {
    if (event.type === "swap") continue;
    if (event.type !== "cannon") {
      toys.handleEvent(event);
      audio.handleWorldEvent(event);
    }
    if (event.type === "star") {
      if (recordStar(versusMatch, 2, event.starId, event.x, event.y)) {
        p2State.burstTimer = TUNING.VERSUS_STAR_BURST_TIME;
      }
    }
  }
  // A death in either world restores crumbles in both (#62) before
  // the final sync, so the other world cannot re-impose its falling
  // copy on the respawned player's world.
  resetVersusCrumblesOnDeath(world, p2World, [...events1, ...events2]);
  syncVersusStars(world, p2World);
  // Crumbles sync once per tick, only here after both steps (unlike
  // stars): a mid-tick sync would let P2's step advance the copied
  // falling rect a second time in the same tick.
  syncVersusCrumbles(world, p2World);
  starsCollected = world.counters.starPickups;

  const wrap = bubbleWrapFor(state, p2State, undefined, resolveWorldBounds(currentRoom().bounds));
  if (wrap) {
    applyBubbleWrap(wrap.player === 1 ? state : p2State, wrap);
    recordBubbleWrap(versusMatch, wrap);
    audio.playPop();
  }

  const p1Clear = state.clear;
  const p2Clear = p2State.clear;
  if (p1Clear && p2Clear) {
    const round = versusMatch.round;
    replayRound(versusMatch);
    hud.showVersusBanner(
      `DRAW · ROUND ${round} REPLAY · ${versusMatch.score}`,
      false,
    );
    resetVersusRound(true);
    return;
  }
  if (!p1Clear && !p2Clear) return;

  const winnerPlayer: VersusPlayer = p1Clear ? 1 : 2;
  const finishedRound = versusMatch.round;
  const outcome = recordRoundWin(versusMatch, winnerPlayer);
  if (outcome.ignored) return;
  if (outcome.matchOver) {
    hud.showVersusBanner(
      matchResultText(
        winnerPlayer,
        versusMatch.scores.p1,
        versusMatch.scores.p2,
      ),
      true,
    );
    hud.setVersusScore(
      versusScoreText(
        versusMatch.scores.p1,
        versusMatch.scores.p2,
        versusMatch.round,
      ),
    );
    // Match decided: bodies freeze at the door (stepVersusTick guards).
    return;
  }
  hud.showVersusBanner(
    roundWinText(
      winnerPlayer,
      finishedRound,
      versusMatch.scores.p1,
      versusMatch.scores.p2,
    ),
    false,
  );
  nextRound(versusMatch);
  resetVersusRound(true);
}

function startRoom(roomIndex: number): void {
  if (!isRoomUnlocked(saveStore.get(), roomIndex)) return;
  exitVersus();
  currentRoomIndex = roomIndex;
  campaignMap.hide();
  loadRoomWorld(roomIndex);
  resetRun();
}

function resetRun(): void {
  exitVersus();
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
  syncScreens(mode, { soloBoth: assignments.soloBoth });
}

/**
 * Enter = PRESS TO PLAY (issue #13): start a fresh run (the funnels
 * dismiss the prompt). `resetRun` restores the claim baseline, so lobby claims
 * (solo-both, 2P, solo+bot) survive the start; paused/map/results modes
 * ignore Enter so focused buttons there keep their native activation
 * (results would otherwise hide/blur the panel before the click, #54).
 */
function startFromLobby(): void {
  if (modeIgnoresStartKey(mode)) return;
  if (inVersus && versusMatch.winner) {
    startVersus();
    return;
  }
  if (inVersus) {
    resetVersusRound(true);
    return;
  }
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

const versusToggleButton = document.getElementById("versus-toggle");
versusToggleButton?.addEventListener("click", () => {
  if (versusToggleButton?.hasAttribute("hidden")) return;
  audio.unlock();
  toggleVersus();
  // A focused button would swallow a later Space jump press (P2's hop).
  versusToggleButton.blur?.();
});

attachKeyboard(window, keyboard, {
  onStart: startFromLobby,
  onVersusToggle: () => {
    if (screenVisibilityForMode(mode).versusToggle) toggleVersus();
  },
  onPauseToggle: handlePauseToggle,
  onMuteToggle: () => {
    audio.unlock();
    audio.toggleMute();
  },
  onFirstKey: () => {
    audio.unlock();
  },
  onClaim: (role) => {
    // Versus bodies are complete: the physical keys are movement now,
    // so lobby claims stay suppressed while a match is active (#15).
    if (inVersus) return;
    // Keydowns fire onClaim even for no-op claims; only a genuine claim may
    // refresh the restart baseline, or post-swap play would bake swapped owners in.
    baselineAssignments = claimRoleWithBaseline(
      assignments,
      role,
      baselineAssignments,
    );
    rebuildRoleSources();
    lobby.update(assignments);
    const wasLobby = mode === "lobby";
    mode = modeAfterClaim(mode);
    if (wasLobby) { syncScreens(mode, { soloBoth: assignments.soloBoth }); }
  },
});

window.addEventListener("pointerdown", () => audio.unlock(), { once: true });

/** Debug/verification seam: place a body cleanly (no events, no deaths). */
function teleportBodyFor(body: BodyState, x: number, y: number): void {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  body.x = x;
  body.y = y;
  body.vx = 0;
  body.vy = 0;
  body.grounded = false;
  body.coyote = 0;
  body.jumpBuffer = 0;
  body.canCutJump = false;
  body.prevJumpHeld = false;
  body.boostTimer = 0;
  body.burstTimer = 0;
  body.groundPlatformId = null;
}

function teleportBody(x: number, y: number): void {
  teleportBodyFor(state, x, y);
}

function teleportPlayerBody(
  player: number | string,
  x: number,
  y: number,
): void {
  const isP2 =
    player === 2 ||
    player === "2" ||
    player === "p2" ||
    player === "P2" ||
    player === "player2" ||
    player === "Player2";
  teleportBodyFor(isP2 ? p2State : state, x, y);
}

/**
 * P1-world snapshot for the debug surface. In versus, checkpoint
 * `active` flags mirror the rendered flag union (#62): a flag lit
 * by either racer reads active here too. This is observability
 * only — simulation and respawn points stay per-world (see
 * `p2World`), so the furthest checkpoint either body crossed is
 * reported as the active one without moving P1's respawn.
 */
function renderedWorldSnapshot(): WorldSnapshot {
  const snapshot = worldSnapshot(world);
  if (!inVersus) return snapshot;
  const twin = worldSnapshot(p2World);
  const twinActiveById = new Map(
    twin.checkpoints.map((checkpoint) => [checkpoint.id, checkpoint.active]),
  );
  snapshot.checkpoints = snapshot.checkpoints.map((checkpoint) => ({
    ...checkpoint,
    active: checkpoint.active || twinActiveById.get(checkpoint.id) === true,
  }));
  if (twin.activeCheckpointIndex > snapshot.activeCheckpointIndex) {
    const furthest = snapshot.checkpoints.find(
      (checkpoint) => checkpoint.index === twin.activeCheckpointIndex,
    );
    if (furthest) {
      snapshot.activeCheckpointIndex = furthest.index;
      snapshot.activeCheckpointId = furthest.id;
      snapshot.checkpointX = furthest.x;
      snapshot.checkpointY = furthest.y;
    }
  }
  return snapshot;
}

function bodySnapshot(
  body: BodyState,
  player: VersusPlayer,
  bodyWorld: typeof world,
): VersusBodySnapshot {
  const stars = attributedStarCount(
    versusMatch,
    player,
    bodyWorld.counters.starPickups,
    inVersus,
  );
  return {
    ...body,
    player,
    index: player - 1,
    speedMultiplier: speedMultiplier(body),
    stars,
    starPickups: stars,
  };
}

function versusSnapshot(): VersusStateSnapshot {
  const leader = leaderPlayer(state.x, p2State.x);
  const p1 = bodySnapshot(state, 1, world);
  const p2 = bodySnapshot(p2State, 2, p2World);
  return {
    active: inVersus,
    inVersus,
    round: versusMatch.round,
    roundNumber: versusMatch.round,
    scores: { ...versusMatch.scores },
    scoreP1: versusMatch.scores.p1,
    scoreP2: versusMatch.scores.p2,
    score: versusMatch.score,
    leader,
    leaderPlayer: leader,
    winner: versusMatch.winner,
    matchWinner: versusMatch.winner,
    resultText: versusMatch.resultText,
    roundDecided: versusMatch.roundDecided,
    roundWinner: versusMatch.roundWinner,
    bubbleWrapCount: versusMatch.bubbleWrapCount,
    lastBubbleWrap: versusMatch.lastBubbleWrap
      ? { ...versusMatch.lastBubbleWrap }
      : null,
    events: versusMatch.events.map((event) => ({ ...event })),
    stars: { ...versusMatch.stars },
    p1,
    p2,
    bodies: [p1, p2],
  };
}

window.__tandem = {
  getState: () => {
    // Capture all three edges before writing any cleared latch back:
    // in versus the top-level latch and P1's latch alias the same object.
    const hopPress = consumeJumpPressed(lastHopInput);
    const p1Press = consumeJumpPressed(lastP1Input);
    const p2Press = consumeJumpPressed(lastP2Input);
    lastHopInput = hopPress.input;
    lastP1Input = p1Press.input;
    lastP2Input = p2Press.input;
    const snapshot = renderedWorldSnapshot();
    const audioState = audio.getState();
    const save = saveStore.get();
    const composition = compositionFor(assignments);
    const vs = versusSnapshot();
    const perf = perfSnapshot();
    return {
    ...state,
    ...snapshot,
    world: snapshot,
    p2World: worldSnapshot(p2World),
    ...blobRenderFields(blob, toys),
    // Versus-aware cameraX/cameraY/screenWidth overrides below still win.
    ...cameraRenderFields(camera),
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
    jumpPressed: hopPress.jumpPressed,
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
    inLobby: mode === "lobby",
    paused: mode === "paused",
    mapOpen: mode === "map",
    currentRoomIndex,
    roomIndex: currentRoomIndex,
    roomNumber: currentRoomIndex + 1,
    roomName: currentRoom().name,
    parSeconds: currentRoom().parSeconds, roomBounds: resolveWorldBounds(currentRoom().bounds),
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
    audioUnlockPending: audioState.unlockPending,
    unlockPending: audioState.unlockPending,
    fps: perf.fps,
    avgFps: perf.avgFps,
    frameTimeMs: perf.frameTimeMs,
    avgFrameTimeMs: perf.avgFrameTimeMs,
    perfFrames: perf.frames,
    perf,
    // Copy: a snapshot handed to a probe must not alias (or be able to
    // forge) the live internal log.
    audioEvents: [...audio.events],
    audioSource: audioState.audioSource,
    synthOnly: audioState.synthOnly,
    bundledAudioAssets: [...audioState.bundledAudioAssets],
    audio: audioState,
    save,
    savedStars: save.stars,
    bestTimes: save.bestTimes,
    // Party mutators (#16): session toggles + effective physics/render
    // values (versus is unaffected, so its multiplier reads 1).
    mutators: { ...activeMutators },
    activeMutators: { ...activeMutators },
    mutatorSettings: { ...activeMutators },
    mutatorsUnlocked: save.unlocks.mutators === true,
    mutatorsLocked: save.unlocks.mutators !== true,
    lowGravity: activeMutators.lowGravity,
    slipperyFloor: activeMutators.slipperyFloor,
    mirroredControls: activeMutators.mirroredControls,
    giantHead: activeMutators.giantHead,
    gravityMultiplier: inVersus ? 1 : gravityMultiplierFor(activeMutators),
    headScale: blob.headScale,
    giantHeadScale: blob.headScale,
    // Versus (#15): added after the world snapshot spread so neither the
    // body nor the world fields above can clobber the match surface.
    versusActive: inVersus,
    inVersus,
    isVersus: inVersus,
    versus: vs,
    versusMatch: vs,
    versusScores: { ...versusMatch.scores },
    scores: { ...versusMatch.scores },
    scoreP1: versusMatch.scores.p1,
    scoreP2: versusMatch.scores.p2,
    matchScore: versusMatch.score,
    versusScore: versusMatch.score,
    round: versusMatch.round,
    versusRound: versusMatch.round,
    matchRound: versusMatch.round,
    leader: vs.leader,
    leaderPlayer: vs.leader,
    winner: versusMatch.winner,
    matchWinner: versusMatch.winner,
    resultText: versusMatch.resultText,
    matchResultText: versusMatch.resultText,
    bubbleWrapCount: versusMatch.bubbleWrapCount,
    bubbleWrap: vs.lastBubbleWrap,
    lastBubbleWrap: vs.lastBubbleWrap,
    p1Body: vs.p1,
    p2Body: vs.p2,
    player1: vs.p1,
    player2: vs.p2,
    p1: vs.p1,
    p2: vs.p2,
    bodies: vs.bodies,
    players: vs.bodies,
    p1X: state.x,
    p1Y: state.y,
    p2X: p2State.x,
    p2Y: p2State.y,
    cameraX: inVersus ? leaderCam.x : camera.position.x,
    cameraY: camera.position.y,
    screenWidth: inVersus ? TUNING.VERSUS_VIEW_WIDTH : TUNING.VIEW_WIDTH,
    viewWidth: inVersus ? TUNING.VERSUS_VIEW_WIDTH : TUNING.VIEW_WIDTH,
    versusViewWidth: TUNING.VERSUS_VIEW_WIDTH,
    speedMultiplier: speedMultiplier(state),
    p1SpeedMultiplier: vs.p1.speedMultiplier,
    p2SpeedMultiplier: vs.p2.speedMultiplier,
    p1Axis: lastP1Input.axis,
    p2Axis: lastP2Input.axis,
    p1JumpHeld: lastP1Input.jumpHeld,
    p2JumpHeld: lastP2Input.jumpHeld,
    p1JumpPressed: p1Press.jumpPressed,
    p2JumpPressed: p2Press.jumpPressed,
    };
  },
  getRenderState: () => ({
    ...blobRenderFields(blob, toys),
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    canvasClientWidth: canvas.clientWidth,
    canvasClientHeight: canvas.clientHeight,
    ...cameraRenderFields(camera),
    versusActive: inVersus,
    inVersus,
    leader: leaderPlayer(state.x, p2State.x),
    p1X: state.x,
    p1Y: state.y,
    p2X: p2State.x,
    p2Y: p2State.y,
    p2Visible: p2Blob.group.visible,
    player2Visible: p2Blob.group.visible,
    p2BlobScaleX: p2Blob.group.scale.x,
    p2BlobScaleY: p2Blob.group.scale.y,
    p2SplatActive: p2Blob.splatActive,
    p2SplatTimer: p2Blob.splatTimer,
    p1SplatActive: blob.splatActive,
    p1SplatTimer: blob.splatTimer,
    giantHead: !inVersus && activeMutators.giantHead,
    headScale: blob.headScale,
    giantHeadScale: blob.headScale,
  }),
  getStepCount: () => state.stepCount,
  teleport: teleportBody,
  setBodyPosition: teleportBody,
  debugTeleport: teleportBody,
  teleportPlayer: teleportPlayerBody,
  setPlayerPosition: teleportPlayerBody,
  movePlayer: teleportPlayerBody,
  teleportP1: (x: number, y: number) => teleportBodyFor(state, x, y),
  teleportP2: (x: number, y: number) => teleportBodyFor(p2State, x, y),
  setP1Position: (x: number, y: number) => teleportBodyFor(state, x, y),
  setP2Position: (x: number, y: number) => teleportBodyFor(p2State, x, y),
  startVersus,
  startVersusRound,
  toggleVersus,
  exitVersus,
  stopVersus: exitVersus,
  endVersus: exitVersus,
  getVersusState: () => versusSnapshot(),
  resetRun: () => resetRun(),
  openMap: () => openMap(),
  startRoom: (roomIndex: number) => startRoom(roomIndex),
  getWorld: () => renderedWorldSnapshot(),
  getP2World: () => worldSnapshot(p2World),
  getPlatforms: () => worldSnapshot(world).platforms,
  getSpikes: () => worldSnapshot(world).spikes,
  getSprings: () => worldSnapshot(world).springs,
  getCheckpoints: () => renderedWorldSnapshot().checkpoints,
  getCannons: () => worldSnapshot(world).cannons,
  getStars: () => worldSnapshot(world).stars,
  getSave: () => saveStore.get(),
  getAudioState: () => audio.getState(),
  getPerf: () => perfSnapshot(),
  toggleMute: () => audio.toggleMute(),
  setMuted: (muted: boolean) => audio.setMuted(muted),
  setVolume: (volume: number) => audio.setVolume(volume),
  unlockAudio: () => audio.unlock(),
  getMutators: () => ({ ...activeMutators }),
  getMutatorSettings: () => ({ ...activeMutators }),
  setMutator: (id: MutatorId, enabled: boolean) => applyMutatorSet(id, enabled),
  toggleMutator: (id: MutatorId) => applyMutatorToggle(id),
  openPause: () => {
    if (mode === "room") handlePauseToggle();
  },
  closePause: () => closePause(),
  togglePause: () => handlePauseToggle(),
};

let lastTime = performance.now();

// Rolling rendered-frame tracker (issue #18): a ring buffer of the
// last 180 RAF deltas backing the fps/frame-time reads on
// `__tandem.getState()`, `__tandem.getPerf()`, and the `?verify=1`
// PERF line. Deltas over 250 ms are tab-hidden gaps, not gameplay
// frames, so they are excluded rather than poisoning the average.
const FRAME_SAMPLE_CAPACITY = 180;
const frameSamples = new Float64Array(FRAME_SAMPLE_CAPACITY);
let frameSampleCount = 0;
let frameSampleIndex = 0;
let frameSampleSum = 0;
let lastViewportWidth = window.innerWidth;
let lastViewportHeight = window.innerHeight;

function recordFrameDelta(deltaMs: number): void {
  if (!(deltaMs > 0) || deltaMs > 250) return;
  if (frameSampleCount < FRAME_SAMPLE_CAPACITY) {
    frameSampleCount += 1;
  } else {
    frameSampleSum -= frameSamples[frameSampleIndex];
  }
  frameSamples[frameSampleIndex] = deltaMs;
  frameSampleSum += deltaMs;
  frameSampleIndex = (frameSampleIndex + 1) % FRAME_SAMPLE_CAPACITY;
}

interface PerfSnapshot {
  fps: number;
  avgFps: number;
  frameTimeMs: number;
  avgFrameTimeMs: number;
  frames: number;
}

function perfSnapshot(): PerfSnapshot {
  if (frameSampleCount === 0) {
    return { fps: 0, avgFps: 0, frameTimeMs: 0, avgFrameTimeMs: 0, frames: 0 };
  }
  const avgFrameTimeMs = frameSampleSum / frameSampleCount;
  const fps = 1000 / avgFrameTimeMs;
  return {
    fps,
    avgFps: fps,
    frameTimeMs: avgFrameTimeMs,
    avgFrameTimeMs,
    frames: frameSampleCount,
  };
}

function animate(now: number): void {
  requestAnimationFrame(animate);

  const frameDeltaMs = now - lastTime;
  recordFrameDelta(frameDeltaMs);
  const frameSeconds = Math.min(frameDeltaMs / 1000, 0.25);
  lastTime = now;

  // Resize safety net (#18): the scene's resize listener covers the
  // common paths, but a missed event (device-metrics override,
  // visual-viewport-only change) must never leave a stale buffer.
  // Two integer compares per frame; the sync itself runs on change.
  if (
    window.innerWidth !== lastViewportWidth ||
    window.innerHeight !== lastViewportHeight
  ) {
    lastViewportWidth = window.innerWidth;
    lastViewportHeight = window.innerHeight;
    syncRendererSize(
      renderer,
      camera,
      lastViewportWidth,
      lastViewportHeight,
      inVersus ? TUNING.VERSUS_VIEW_WIDTH : TUNING.VIEW_WIDTH,
    );
  }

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
      if (inVersus) {
        // Versus steps the twin worlds with the split keymaps; once the
        // match is decided this is a no-op and the bodies stay frozen.
        if (!versusMatch.winner) stepVersusTick(TUNING.SIM_DT);
        accumulator -= TUNING.SIM_DT;
        continue;
      }
      // Sample both role sources once per sim step from one shared
      // observation (see stepCoopWorld); the returned steer input is
      // already mirrored when the mutator is on, so `__tandem` axis
      // fields and pupil gaze report the direction actually travelled.
      const { steerInput, hopInput } = stepCoopWorld({
        world,
        body: state,
        assignments,
        steerSource,
        hopSource,
        steerPartner: steerBotPartner,
        hopPartner: hopBotPartner,
        options: {
          waypoints: currentRoom().botWaypoints,
          mirrorSteerAxis: activeMutators.mirroredControls,
          worldOptions: {
            gravityMultiplier: gravityMultiplierFor(activeMutators),
            slipperyFloor: activeMutators.slipperyFloor,
          },
          onEvent: (event, { botWillBark }) => {
            toys.handleEvent(event);
            audio.handleWorldEvent(event, {
              suppressDeathBark: botWillBark,
            });
            if (event.type === "star") starsCollected = event.stars;
          },
          onSwap: () => {
            rebuildRoleSources();
            lobby.update(assignments);
            hud.showSwapBanner();
          },
        },
      });
      lastSteerInput = steerInput;
      lastHopInput = hopInput;
      accumulator -= TUNING.SIM_DT;
    }

    runTimeSeconds += frameSeconds;
    elapsed += frameSeconds;
    hud.tickSwapBanner(frameSeconds);
  }

  const displayAxis = inRoom ? lastSteerInput.axis : 0;

  updateBlobVisual(
    blob,
    { ...state, giantHead: !inVersus && activeMutators.giantHead },
    displayAxis,
    inRoom ? frameSeconds : 0,
  );
  if (inVersus) {
    updateBlobVisual(
      p2Blob,
      p2State,
      inRoom ? lastP2Input.axis : 0,
      inRoom ? frameSeconds : 0,
    );
    updateLeaderCamera(
      camera,
      leaderCam,
      state,
      p2State,
      inRoom ? frameSeconds : 0,
      window.innerWidth,
      window.innerHeight, resolveWorldBounds(currentRoom().bounds),
    );
  }
  if (!inVersus) updateFollowCamera(camera, leaderCam, state, inRoom ? frameSeconds : 0, window.innerWidth, window.innerHeight, resolveWorldBounds(currentRoom().bounds));
  updateToysVisual(
    toys,
    world,
    inRoom ? frameSeconds : 0,
    inVersus ? p2World : undefined,
  );
  updateCarnivalBackground(carnival, camera.position.x, elapsed);

  if (inRoom && !inVersus && state.clear) {
    mode = "results";
    hud.hideSwapBanner();
    // Progress save trigger: preserve-max stars / preserve-min time.
    // A mutator run (#16) writes nothing — stars/best times stay put.
    saveStore.recordRoomClear(currentRoomIndex, starsCollected, runTimeSeconds, {
      mutatorRun: hasAnyMutator(activeMutators),
    });
    syncPauseMutators();
    results.show({
      timeSeconds: runTimeSeconds, parSeconds: currentRoom().parSeconds,
      deaths: state.deaths,
      stars: starsCollected,
      roomNumber: currentRoomIndex + 1,
    });
    syncScreens(mode, { soloBoth: assignments.soloBoth });
  }

  if (inVersus && mode === "room") {
    hud.setVersusScore(
      versusScoreText(
        versusMatch.scores.p1,
        versusMatch.scores.p2,
        versusMatch.round,
      ),
    );
  }
  hud.update({
    deaths: state.deaths,
    timeSeconds: runTimeSeconds,
    stars: starsCollected,
    roomName: currentRoom().name,
    steerLabel: inVersus
      ? "P1 = A/D STEER · W JUMP"
      : hudLabelText("steer", assignments),
    hopLabel: inVersus
      ? "P2 = ARROWS STEER · SPACE JUMP"
      : hudLabelText("hop", assignments),
  });

  // #102: re-assert the room's roll every frame so no camera path
  // (fit/resize/lookAt/leader) can silently level Room 2.
  applyCameraTilt(camera, currentRoom().cameraTiltDegrees);
  renderer.render(scene, camera);
}

// Verify mode (issue #14): with `?verify=1`, run the scripted-input
// suite headlessly on fresh sim state before the first frame. The suite
// itself never touches the live scene, save store, audio, HUD, or game
// mode; afterwards (#18) the perf sampler loads Room 9 live for its
// measurement. Normal play without the flag is completely unchanged.
function runVerifyMode(): void {
  if (!isVerifyRequested(window.location.search)) return;
  const report = runVerifySuite();
  for (const line of verifyReportLines(report)) {
    console.log(line);
  }
  mountVerifyReport(report);
  sampleVerifyPerf();
}

/**
 * Perf sampling for `?verify=1` (issue #18): load Room 9 — the
 * densest room — into the live scene (the suite above already ran
 * headlessly and is unaffected), let the default bot-both
 * composition play it, and report real RAF deltas as one PERF line
 * to the console and the verify-output element once ~120 steady-state
 * frames (past a 0.5 s warmup) are collected. Loads the room directly
 * (not via `startRoom`, whose unlock gate would block a fresh save).
 * Sampling failures are swallowed: the verify report must never be
 * broken by its own measurement.
 */
function sampleVerifyPerf(): void {
  try {
    const roomIndex = 8; // Room 9, the frame-budget room.
    currentRoomIndex = roomIndex;
    loadRoomWorld(roomIndex);
    resetRun();
    const deltas: number[] = [];
    let lastSample = performance.now();
    const startedAt = lastSample;
    const collect = (now: number): void => {
      const delta = now - lastSample;
      lastSample = now;
      const elapsed = now - startedAt;
      // The first ~0.5 s pays shader compilation and room-load
      // hitches; the perf line measures steady-state gameplay.
      if (elapsed > 500 && delta > 0 && delta <= 250) deltas.push(delta);
      if ((deltas.length >= 120 && elapsed >= 2500) || elapsed >= 6000) {
        if (deltas.length > 0) {
          const avg =
            deltas.reduce((sum, value) => sum + value, 0) / deltas.length;
          const line = formatVerifyPerfLine({
            roomNumber: 9,
            avgFrameMs: avg,
            frames: deltas.length,
          });
          console.log(line);
          const element = document.getElementById("verify-output");
          if (element) {
            element.textContent = `${element.textContent}\n${line}`;
          }
        }
        return;
      }
      requestAnimationFrame(collect);
    };
    requestAnimationFrame(collect);
  } catch {
    // Perf sampling is advisory; the VERIFY lines above are the report.
  }
}

// Versus autostart (`?versus=1`, mirroring `?verify=1`): fresh match on
// the loaded room before the first frame.
function isVersusRequested(search: string): boolean {
  return new URLSearchParams(search).get("versus") === "1";
}

/**
 * Offline shell registration (issue #18, production builds only):
 * the precaching service worker (public/sw.js) lets a reload with
 * the network disabled still boot from cache. Registration failures
 * (insecure contexts, unsupported browsers) are silent — the game
 * simply keeps its online-only behaviour there.
 */
function registerOfflineShell(): void {
  try {
    const metaEnv = (
      import.meta as unknown as { env?: { PROD?: boolean } }
    ).env;
    if (metaEnv?.PROD !== true) return;
    if (!("serviceWorker" in navigator)) return;
    const workerUrl = new URL("sw.js", window.location.href).href;
    void navigator.serviceWorker.register(workerUrl).catch(() => {});
  } catch {
    // Offline support is progressive enhancement only.
  }
}

registerOfflineShell();
runVerifyMode();
if (isVersusRequested(window.location.search)) startVersus();
requestAnimationFrame(animate);
