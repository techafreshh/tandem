import {
  createBotObservation,
  createBotPartner,
} from "../bot/botPartner";
import { TUNING } from "../config/tuning";
import {
  combineRoleInputs,
  createRoleAssignments,
  createRoleSource,
  createScriptPlayback,
  swapRoleAssignments,
  type RoleAssignments,
  type RoleSource,
} from "../input/roles";
import {
  createBodyState,
  resetBodyForRestart,
  type BodyState,
  type RoleInput,
} from "../physics/body";
import { createWorldState, stepWorld, type WorldState } from "../physics/world";
import { ROOM_DEFS, worldDefForRoom, type RoomDef } from "../rooms/roomDefs";

/**
 * Scripted-input verification runner (issue #14): proves every room is
 * completable by a recorded `ScriptSource` frame pair, replayed through
 * the real sim. Generation is bot-assisted; replay is the gate. Runs
 * headlessly on fresh world/body state — no scene, save, audio, or HUD.
 */

export const VERIFY_REPEATS = 3;
export const VERIFY_MAX_STEPS = 3600;

export type VerifyGeneration = "bot" | "none";

export interface RecordedScript {
  steerFrames: RoleInput[];
  hopFrames: RoleInput[];
  steps: number;
  deaths: number;
  swaps: number;
  clear: boolean;
  generation: VerifyGeneration;
}

export interface VerifyRoomResult {
  roomIndex: number;
  roomNumber: number;
  name: string;
  pass: boolean;
  passes: number;
  generation: VerifyGeneration;
  steps: number;
  deaths: number;
  expectedSwaps: number;
  swaps: number;
  swapVerified: boolean;
}

export interface VerifyReport {
  rooms: VerifyRoomResult[];
  passedRooms: number;
  passedRepeats: number;
}

export interface ReplayResult {
  clear: boolean;
  steps: number;
  deaths: number;
  swaps: number;
  swapVerified: boolean;
  clearStep: number;
  lastSwapStep: number;
}

function freshRun(room: RoomDef): { world: WorldState; body: BodyState } {
  const world = createWorldState(worldDefForRoom(room));
  const body = createBodyState();
  resetBodyForRestart(body, world.def.spawn);
  return { world, body };
}

/**
 * Records a bot-both run as role-addressed frames, mirroring the
 * per-step loop in `main.ts`: one shared observation per step, death
 * routing to the bot partners, and source rebuilds on swap events.
 * Partners are silent (no `onBark`) so recording never touches audio.
 */
export function recordBotScript(room: RoomDef): RecordedScript {
  const { world, body } = freshRun(room);
  const assignments = createRoleAssignments();
  const steerPartner = createBotPartner("steer");
  const hopPartner = createBotPartner("hop");
  let steerSource: RoleSource = createRoleSource(
    "steer",
    assignments.steer,
    undefined,
    steerPartner,
  );
  let hopSource: RoleSource = createRoleSource(
    "hop",
    assignments.hop,
    undefined,
    hopPartner,
  );

  const steerFrames: RoleInput[] = [];
  const hopFrames: RoleInput[] = [];
  let steps = 0;
  let swaps = 0;

  for (let step = 0; step < VERIFY_MAX_STEPS && !body.clear; step++) {
    steps = step + 1;
    const observation = createBotObservation(
      world,
      body,
      room.botWaypoints,
      TUNING.SIM_DT,
    );
    const steerInput = steerSource.sample(observation);
    const hopInput = hopSource.sample(observation);
    steerFrames.push({
      axis: steerInput.axis,
      jumpHeld: false,
      jumpPressed: false,
    });
    hopFrames.push({
      axis: 0,
      jumpHeld: hopInput.jumpHeld,
      jumpPressed: hopInput.jumpPressed,
    });
    const input = combineRoleInputs(steerInput, hopInput);
    const events = stepWorld(world, body, input, TUNING.SIM_DT);
    for (const event of events) {
      if (event.type === "death") {
        // Mirror `main.ts`: the first active bot partner handles the
        // death, the second only drops its jump timers.
        let barked = false;
        if (assignments.steer.kind === "bot") {
          steerPartner.handleWorldEvent(event);
          barked = true;
        }
        if (assignments.hop.kind === "bot") {
          if (barked) {
            hopPartner.clearJumpTimers();
          } else {
            hopPartner.handleWorldEvent(event);
          }
        }
      }
      if (event.type === "swap") {
        swaps++;
        swapRoleAssignments(assignments);
        steerSource = createRoleSource(
          "steer",
          assignments.steer,
          undefined,
          steerPartner,
        );
        hopSource = createRoleSource(
          "hop",
          assignments.hop,
          undefined,
          hopPartner,
        );
      }
    }
  }

  return {
    steerFrames,
    hopFrames,
    steps,
    deaths: body.deaths,
    swaps,
    clear: body.clear,
    generation: "bot",
  };
}

/**
 * Bot recording only — no fallback. A room the live bot cannot clear
 * records as an honest FAIL (`generation: "none"`), never through a
 * hand-tuned script the live bot-both play could not reproduce.
 */
export function recordScript(room: RoomDef): RecordedScript {
  const bot = recordBotScript(room);
  if (bot.clear) return bot;
  return { ...bot, generation: "none" };
}

function framesMatch(
  frames: readonly RoleInput[] | null,
  expected: readonly RoleInput[],
): boolean {
  if (frames === null || frames.length !== expected.length) return false;
  return frames.every(
    (frame, index) =>
      frame.axis === expected[index].axis &&
      frame.jumpHeld === expected[index].jumpHeld &&
      frame.jumpPressed === expected[index].jumpPressed,
  );
}

function scriptFrames(
  assignments: RoleAssignments,
  role: "steer" | "hop",
): RoleInput[] | null {
  const source = assignments[role];
  return source.kind === "script" ? source.frames : null;
}

/**
 * Replays a recorded script through real `ScriptSource`s on fresh
 * state. Frames are role-addressed, so sources are not rebuilt on
 * swap; instead the runner asserts the assignments' script frames
 * exchange sides at each swap event (flipped for a second trigger).
 * Playbacks are long-lived per role (one per role, held across any
 * rebuild), mirroring the bot partners in `recordBotScript`.
 */
export function replayScript(
  room: RoomDef,
  script: RecordedScript,
): ReplayResult {
  const { world, body } = freshRun(room);
  const assignments: RoleAssignments = {
    steer: { kind: "script", frames: script.steerFrames },
    hop: { kind: "script", frames: script.hopFrames },
    soloBoth: false,
  };
  const steerPlayback = createScriptPlayback(script.steerFrames);
  const hopPlayback = createScriptPlayback(script.hopFrames);
  const steerSource = createRoleSource(
    "steer",
    assignments.steer,
    undefined,
    undefined,
    steerPlayback,
  );
  const hopSource = createRoleSource(
    "hop",
    assignments.hop,
    undefined,
    undefined,
    hopPlayback,
  );

  let expectedSteer = script.steerFrames;
  let expectedHop = script.hopFrames;
  let steps = 0;
  let swaps = 0;
  let clearStep = 0;
  let lastSwapStep = -1;
  let assignmentsExchangedCorrectly = true;

  const frameCount = script.steerFrames.length;
  for (let step = 0; step < frameCount && !body.clear; step++) {
    steps = step + 1;
    const input = combineRoleInputs(
      steerSource.sample(),
      hopSource.sample(),
    );
    const events = stepWorld(world, body, input, TUNING.SIM_DT);
    if (body.clear) clearStep = steps;
    for (const event of events) {
      if (event.type !== "swap") continue;
      swaps++;
      lastSwapStep = steps;
      const beforeOk =
        framesMatch(scriptFrames(assignments, "steer"), expectedSteer) &&
        framesMatch(scriptFrames(assignments, "hop"), expectedHop);
      swapRoleAssignments(assignments);
      const afterOk =
        framesMatch(scriptFrames(assignments, "steer"), expectedHop) &&
        framesMatch(scriptFrames(assignments, "hop"), expectedSteer);
      if (!beforeOk || !afterOk) assignmentsExchangedCorrectly = false;
      const previousSteer = expectedSteer;
      expectedSteer = expectedHop;
      expectedHop = previousSteer;
    }
  }

  const expectedSwaps = room.swapAtX.length;
  const swapVerified =
    body.clear &&
    swaps === expectedSwaps &&
    assignmentsExchangedCorrectly &&
    clearStep > lastSwapStep;

  return {
    clear: body.clear,
    steps,
    deaths: body.deaths,
    swaps,
    swapVerified,
    clearStep,
    lastSwapStep,
  };
}

/** Records each room once and replays it `VERIFY_REPEATS` times; a room passes only if every replay clears. */
export function runVerifySuite(
  rooms: readonly RoomDef[] = ROOM_DEFS,
): VerifyReport {
  const results: VerifyRoomResult[] = [];
  let passedRepeats = 0;

  for (const room of rooms) {
    const script = recordScript(room);
    const expectedSwaps = room.swapAtX.length;

    if (!script.clear) {
      results.push({
        roomIndex: room.index,
        roomNumber: room.roomNumber,
        name: room.name,
        pass: false,
        passes: 0,
        generation: "none",
        steps: script.steps,
        deaths: script.deaths,
        expectedSwaps,
        swaps: script.swaps,
        swapVerified: false,
      });
      continue;
    }

    const replays: ReplayResult[] = [];
    for (let repeat = 0; repeat < VERIFY_REPEATS; repeat++) {
      replays.push(replayScript(room, script));
    }
    const passes = replays.filter(
      (replay) =>
        replay.clear &&
        (expectedSwaps === 0 || replay.swapVerified),
    ).length;
    passedRepeats += passes;
    const first = replays[0];

    results.push({
      roomIndex: room.index,
      roomNumber: room.roomNumber,
      name: room.name,
      pass: passes === VERIFY_REPEATS,
      passes,
      generation: script.generation,
      steps: first?.steps ?? script.steps,
      deaths: first?.deaths ?? script.deaths,
      expectedSwaps,
      swaps: first?.swaps ?? script.swaps,
      swapVerified:
        replays.length > 0 && replays.every((replay) => replay.swapVerified),
    });
  }

  return {
    rooms: results,
    passedRooms: results.filter((result) => result.pass).length,
    passedRepeats,
  };
}

export function verifyRoomLine(result: VerifyRoomResult): string {
  const status = result.pass ? "PASS" : "FAIL";
  const base = `VERIFY Room ${result.roomNumber} ${result.name}: ${status} ${result.passes}/${VERIFY_REPEATS} steps=${result.steps} deaths=${result.deaths} via=${result.generation}`;
  if (result.expectedSwaps > 0 && result.swapVerified) {
    return `${base} SWAP VERIFIED swaps=${result.swaps}/${result.expectedSwaps}`;
  }
  if (result.expectedSwaps > 0) {
    return `${base} SWAP NOT VERIFIED swaps=${result.swaps}/${result.expectedSwaps}`;
  }
  return base;
}

export function verifyReportLines(report: VerifyReport): string[] {
  const totalRooms = report.rooms.length;
  const totalRepeats = totalRooms * VERIFY_REPEATS;
  const roomsWord =
    totalRooms > 0 && report.passedRooms === totalRooms ? "PASS" : "FAIL";
  const repeatsWord =
    totalRepeats > 0 && report.passedRepeats === totalRepeats
      ? "PASS"
      : "FAIL";
  return [
    ...report.rooms.map(verifyRoomLine),
    `VERIFY: ${report.passedRooms}/${totalRooms} ${roomsWord}`,
    `VERIFY REPEATS: ${report.passedRepeats}/${totalRepeats} ${repeatsWord}`,
  ];
}

export interface VerifyPerfSample {
  roomNumber: number;
  /** Average rendered-frame duration over the sample window, ms. */
  avgFrameMs: number;
  /** Frames included in the average. */
  frames: number;
}

/**
 * The #18 perf line: one grep-friendly line carrying the average
 * frame time and its fps twin in both spellings probes look for.
 * Sampled by main.ts from real requestAnimationFrame deltas while
 * the bot plays the room live (see `?verify=1` handling there).
 */
export function formatVerifyPerfLine(sample: VerifyPerfSample): string {
  const avgFrameMs = Math.max(0.01, sample.avgFrameMs);
  const fps = 1000 / avgFrameMs;
  const avgText = avgFrameMs.toFixed(2);
  const fpsText = fps.toFixed(1);
  return (
    `PERF Room ${sample.roomNumber}: avgFrameMs=${avgText} ` +
    `frameTimeMs=${avgText} fps=${fpsText} avgFps=${fpsText} ` +
    `frames=${sample.frames}`
  );
}

export function isVerifyRequested(search: string): boolean {
  return new URLSearchParams(search).get("verify") === "1";
}

function requiredElement(doc: Document, id: string): HTMLElement {
  const element = doc.getElementById(id);
  if (!element) throw new Error(`verify element missing: #${id}`);
  return element;
}

/** Mounts the report into `#verify-output` via `textContent` only. */
export function mountVerifyReport(
  report: VerifyReport,
  doc: Document = document,
): void {
  const element = requiredElement(doc, "verify-output");
  element.textContent = verifyReportLines(report).join("\n");
  element.removeAttribute("hidden");
}
