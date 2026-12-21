import { describe, expect, it, vi } from "vitest";
import type { BotObservation, BotPartner } from "../bot/botPartner";
import type { RoleInput } from "../physics/body";
import { createKeyboardState, keyDownState, keyUpState } from "./keyboard";
import {
  claimRole,
  claimRoleWithBaseline,
  cloneRoleAssignments,
  compositionFor,
  combineRoleInputs,
  consumeJumpPressed,
  createRoleAssignments,
  createRoleSource,
  createScriptPlayback,
  INPUT_SOURCE_KINDS,
  sourceOwnerLabel,
  swapRoleAssignments,
  type InputSourceKind,
} from "./roles";

const idle: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };

describe("source kinds", () => {
  it("exports the human / bot / script kinds", () => {
    const kinds: InputSourceKind[] = ["human", "bot", "script"];
    expect(kinds).toEqual(["human", "bot", "script"]);
    expect(INPUT_SOURCE_KINDS).toEqual(["human", "bot", "script"]);
  });
});

describe("claim state machine", () => {
  it("starts both roles as bot", () => {
    const assignments = createRoleAssignments();
    expect(assignments.steer).toEqual({ kind: "bot" });
    expect(assignments.hop).toEqual({ kind: "bot" });
    expect(assignments.soloBoth).toBe(false);
  });

  it("claiming STEER makes it human P1", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    expect(assignments.steer).toEqual({ kind: "human", player: 1 });
    expect(assignments.hop).toEqual({ kind: "bot" });
    expect(assignments.soloBoth).toBe(false);
  });

  it("claiming HOP with no prior claim makes it human P2", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    expect(assignments.hop).toEqual({ kind: "human", player: 2 });
    expect(assignments.soloBoth).toBe(false);
  });

  it("STEER then HOP is solo-both: STEER is P1, HOP is P1", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    claimRole(assignments, "hop");
    expect(assignments.steer).toEqual({ kind: "human", player: 1 });
    expect(assignments.hop).toEqual({ kind: "human", player: 1 });
    expect(assignments.soloBoth).toBe(true);
  });

  it("press order differs: steer-first is P1/P1 solo-both, hop-first is 2P", () => {
    const steerFirst = createRoleAssignments();
    claimRole(steerFirst, "steer");
    claimRole(steerFirst, "hop");
    const hopFirst = createRoleAssignments();
    claimRole(hopFirst, "hop");
    claimRole(hopFirst, "steer");
    expect(steerFirst).toEqual({
      steer: { kind: "human", player: 1 },
      hop: { kind: "human", player: 1 },
      soloBoth: true,
    });
    expect(hopFirst).toEqual({
      steer: { kind: "human", player: 1 },
      hop: { kind: "human", player: 2 },
      soloBoth: false,
    });
    expect(steerFirst).not.toEqual(hopFirst);
  });

  it("HOP then STEER is ordinary 2P, not solo", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    expect(assignments.hop).toEqual({ kind: "human", player: 2 });
    expect(assignments.steer).toEqual({ kind: "human", player: 1 });
    expect(assignments.soloBoth).toBe(false);
  });

  it("post-swap STEER-bot/HOP-P1: claiming STEER is solo-both for P1", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    swapRoleAssignments(assignments);
    expect(assignments.steer).toEqual({ kind: "bot" });
    expect(assignments.hop).toEqual({ kind: "human", player: 1 });
    claimRole(assignments, "steer");
    expect(assignments.steer).toEqual({ kind: "human", player: 1 });
    expect(assignments.hop).toEqual({ kind: "human", player: 1 });
    expect(assignments.soloBoth).toBe(true);
  });

  it("post-swap STEER-P2/HOP-bot: claiming HOP is solo-both for P2", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    swapRoleAssignments(assignments);
    expect(assignments.steer).toEqual({ kind: "human", player: 2 });
    expect(assignments.hop).toEqual({ kind: "bot" });
    claimRole(assignments, "hop");
    expect(assignments.steer).toEqual({ kind: "human", player: 2 });
    expect(assignments.hop).toEqual({ kind: "human", player: 2 });
    expect(assignments.soloBoth).toBe(true);
  });

  it("re-claiming a claimed role is a no-op", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    claimRole(assignments, "hop");
    expect(assignments.hop).toEqual({ kind: "human", player: 2 });
    expect(assignments.soloBoth).toBe(false);

    const both = createRoleAssignments();
    claimRole(both, "steer");
    claimRole(both, "hop");
    claimRole(both, "hop");
    claimRole(both, "steer");
    expect(both.hop).toEqual({ kind: "human", player: 1 });
    expect(both.steer).toEqual({ kind: "human", player: 1 });
    expect(both.soloBoth).toBe(true);
  });
});

describe("claimRoleWithBaseline (restart owners)", () => {
  it("no-op keypress after a swap does not corrupt the restart baseline", () => {
    const assignments = createRoleAssignments();
    let baseline = cloneRoleAssignments(assignments);
    baseline = claimRoleWithBaseline(assignments, "hop", baseline);
    baseline = claimRoleWithBaseline(assignments, "steer", baseline);
    swapRoleAssignments(assignments);
    expect(assignments.steer).toEqual({ kind: "human", player: 2 });
    expect(assignments.hop).toEqual({ kind: "human", player: 1 });
    // Ordinary play taps both owned roles: no-op claims, baseline intact.
    baseline = claimRoleWithBaseline(assignments, "hop", baseline);
    baseline = claimRoleWithBaseline(assignments, "steer", baseline);
    // Restart restores the baseline (pre-swap) owners.
    const restored = cloneRoleAssignments(baseline);
    expect(restored.steer).toEqual({ kind: "human", player: 1 });
    expect(restored.hop).toEqual({ kind: "human", player: 2 });
    expect(restored.soloBoth).toBe(false);
  });

  it("steer then hop via baseline claims bakes P1/P1 solo-both, surviving swap no-ops", () => {
    const assignments = createRoleAssignments();
    let baseline = cloneRoleAssignments(assignments);
    baseline = claimRoleWithBaseline(assignments, "steer", baseline);
    baseline = claimRoleWithBaseline(assignments, "hop", baseline);
    expect(baseline.steer).toEqual({ kind: "human", player: 1 });
    expect(baseline.hop).toEqual({ kind: "human", player: 1 });
    expect(baseline.soloBoth).toBe(true);
    swapRoleAssignments(assignments);
    baseline = claimRoleWithBaseline(assignments, "steer", baseline);
    baseline = claimRoleWithBaseline(assignments, "hop", baseline);
    const restored = cloneRoleAssignments(baseline);
    expect(restored.steer).toEqual({ kind: "human", player: 1 });
    expect(restored.hop).toEqual({ kind: "human", player: 1 });
    expect(restored.soloBoth).toBe(true);
  });

  it("a genuine claim of an unclaimed role refreshes the baseline", () => {
    const assignments = createRoleAssignments();
    let baseline = cloneRoleAssignments(assignments);
    baseline = claimRoleWithBaseline(assignments, "steer", baseline);
    swapRoleAssignments(assignments);
    expect(assignments.steer).toEqual({ kind: "bot" });
    expect(assignments.hop).toEqual({ kind: "human", player: 1 });
    baseline = claimRoleWithBaseline(assignments, "steer", baseline);
    expect(baseline.steer).toEqual({ kind: "human", player: 1 });
    expect(baseline.hop).toEqual({ kind: "human", player: 1 });
    expect(baseline.soloBoth).toBe(true);
  });
});

describe("compositionFor (issue #13)", () => {
  it("no claims is bot-both", () => {
    expect(compositionFor(createRoleAssignments())).toBe("bot-both");
  });

  it("STEER only is solo+bot", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    expect(compositionFor(assignments)).toBe("solo+bot");
  });

  it("HOP only is solo+bot", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    expect(compositionFor(assignments)).toBe("solo+bot");
  });

  it("STEER then HOP is solo-both", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    claimRole(assignments, "hop");
    expect(compositionFor(assignments)).toBe("solo-both");
  });

  it("HOP then STEER is 2p", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    expect(compositionFor(assignments)).toBe("2p");
  });

  it("post-swap solo-both stays solo-both and post-swap 2p stays 2p", () => {
    const solo = {
      steer: { kind: "human" as const, player: 1 as const },
      hop: { kind: "human" as const, player: 1 as const },
      soloBoth: true,
    };
    swapRoleAssignments(solo);
    expect(compositionFor(solo)).toBe("solo-both");

    const twoP = createRoleAssignments();
    claimRole(twoP, "hop");
    claimRole(twoP, "steer");
    swapRoleAssignments(twoP);
    expect(compositionFor(twoP)).toBe("2p");
  });

  it("script sources count as non-human", () => {
    const assignments = {
      steer: { kind: "human" as const, player: 1 as const },
      hop: { kind: "script" as const, frames: [] },
      soloBoth: false,
    };
    expect(compositionFor(assignments)).toBe("solo+bot");
    expect(
      compositionFor({
        steer: { kind: "script", frames: [] },
        hop: { kind: "script", frames: [] },
        soloBoth: false,
      }),
    ).toBe("bot-both");
  });
});

describe("role sources", () => {
  it("human STEER samples the steer axis", () => {
    const keyboard = createKeyboardState();
    const source = createRoleSource(
      "steer",
      { kind: "human", player: 1 },
      keyboard,
    );
    expect(source.kind).toBe("human");
    expect(source.sample()).toEqual(idle);
    keyDownState(keyboard, { code: "KeyD" });
    expect(source.sample()).toEqual({ axis: 1, jumpHeld: false, jumpPressed: false });
    keyUpState(keyboard, { code: "KeyD" });
    expect(source.sample()).toEqual(idle);
  });

  it("human HOP samples held state and consumes the jump edge once", () => {
    const keyboard = createKeyboardState();
    const source = createRoleSource(
      "hop",
      { kind: "human", player: 2 },
      keyboard,
    );
    keyDownState(keyboard, { code: "Space" });
    expect(source.sample()).toEqual({ axis: 0, jumpHeld: true, jumpPressed: true });
    expect(source.sample()).toEqual({ axis: 0, jumpHeld: true, jumpPressed: false });
    keyUpState(keyboard, { code: "Space" });
    expect(source.sample()).toEqual(idle);
  });

  it("bot source without a partner samples idle", () => {
    const source = createRoleSource("hop", { kind: "bot" }, createKeyboardState());
    expect(source.kind).toBe("bot");
    expect(source.sample()).toEqual(idle);
    expect(source.sample()).toEqual(idle);
  });

  it("human STEER source without a keyboard throws", () => {
    expect(() =>
      createRoleSource("steer", { kind: "human", player: 1 }),
    ).toThrow(
      "createRoleSource: human source for steer (P1) requires a KeyboardState",
    );
  });

  it("human HOP source with an undefined keyboard throws", () => {
    expect(() =>
      createRoleSource("hop", { kind: "human", player: 2 }, undefined),
    ).toThrow(
      "createRoleSource: human source for hop (P2) requires a KeyboardState",
    );
  });

  it("human source without a keyboard throws even when a bot partner is supplied", () => {
    const partner = {
      role: "steer",
      waypointIndex: 0,
      clock: 0,
      sample: vi.fn(() => idle),
      handleWorldEvent: vi.fn(),
      clearJumpTimers: vi.fn(),
      reset: vi.fn(),
    } satisfies BotPartner;
    expect(() =>
      createRoleSource("steer", { kind: "human", player: 1 }, undefined, partner),
    ).toThrow(
      "createRoleSource: human source for steer (P1) requires a KeyboardState",
    );
    expect(partner.sample).not.toHaveBeenCalled();
  });

  it("bot source without a keyboard or partner still samples idle", () => {
    const source = createRoleSource("hop", { kind: "bot" });
    expect(source.kind).toBe("bot");
    expect(source.sample()).toEqual(idle);
  });

  it("bot source with a partner delegates when given an observation", () => {
    const partnerOutput: RoleInput = { axis: 0, jumpHeld: true, jumpPressed: true };
    const partner = {
      role: "hop",
      waypointIndex: 0,
      clock: 0,
      sample: vi.fn(() => partnerOutput),
      handleWorldEvent: vi.fn(),
      clearJumpTimers: vi.fn(),
      reset: vi.fn(),
    } satisfies BotPartner;
    const source = createRoleSource(
      "hop",
      { kind: "bot" },
      createKeyboardState(),
      partner,
    );
    expect(source.kind).toBe("bot");
    // Without an observation the source idles and never calls the partner.
    expect(source.sample()).toEqual(idle);
    expect(partner.sample).not.toHaveBeenCalled();
    const observation = { dt: 1 / 60 } as BotObservation;
    expect(source.sample(observation)).toEqual(partnerOutput);
    expect(partner.sample).toHaveBeenCalledWith(observation);
  });

  it("script source yields frames in order, then idles", () => {
    const frames: RoleInput[] = [
      { axis: 1, jumpHeld: false, jumpPressed: false },
      { axis: 0, jumpHeld: true, jumpPressed: true },
    ];
    const source = createRoleSource("steer", { kind: "script", frames });
    expect(source.kind).toBe("script");
    expect(source.sample()).toEqual(frames[0]);
    expect(source.sample()).toEqual(frames[1]);
    expect(source.sample()).toEqual(idle);
    expect(source.sample()).toEqual(idle);
  });

  it("script playback continues across a rebuilt role source", () => {
    const frames: RoleInput[] = [
      { axis: 1, jumpHeld: false, jumpPressed: false },
      { axis: 0, jumpHeld: true, jumpPressed: false },
      { axis: -1, jumpHeld: false, jumpPressed: true },
    ];
    const playback = createScriptPlayback(frames);
    const scriptSource = { kind: "script" as const, frames };
    const firstSource = createRoleSource(
      "steer",
      scriptSource,
      undefined,
      undefined,
      playback,
    );
    expect(firstSource.sample()).toEqual(frames[0]);
    expect(firstSource.sample()).toEqual(frames[1]);
    expect(playback.index).toBe(2);
    // A claim/swap rebuild must not restart playback from frame 0.
    const rebuiltSource = createRoleSource(
      "steer",
      scriptSource,
      undefined,
      undefined,
      playback,
    );
    expect(rebuiltSource.sample()).toEqual(frames[2]);
    expect(playback.index).toBe(3);
    expect(rebuiltSource.sample()).toEqual(idle);
  });

  it("script playback reset restarts from the first frame", () => {
    const frames: RoleInput[] = [
      { axis: 1, jumpHeld: false, jumpPressed: false },
      { axis: -1, jumpHeld: true, jumpPressed: true },
    ];
    const playback = createScriptPlayback(frames);
    const source = createRoleSource(
      "hop",
      { kind: "script", frames },
      undefined,
      undefined,
      playback,
    );
    expect(source.sample()).toEqual(frames[0]);
    expect(source.sample()).toEqual(frames[1]);
    playback.reset();
    expect(playback.index).toBe(0);
    expect(source.sample()).toEqual(frames[0]);
  });

  it("mutating a sampled frame cannot corrupt stored script frames", () => {
    const frames: RoleInput[] = [
      { axis: 1, jumpHeld: false, jumpPressed: false },
      { axis: -1, jumpHeld: true, jumpPressed: true },
    ];
    const originals = frames.map((frame) => ({ ...frame }));
    const playback = createScriptPlayback(frames);
    const source = createRoleSource(
      "steer",
      { kind: "script", frames },
      undefined,
      undefined,
      playback,
    );
    const sampled = source.sample();
    sampled.axis = 99;
    sampled.jumpHeld = true;
    sampled.jumpPressed = true;
    expect(frames).toEqual(originals);
    playback.reset();
    const resampled = source.sample();
    expect(resampled).toEqual(originals[0]);
    expect(resampled).not.toBe(sampled);
    // The no-playback fallback copies on sample too.
    const plainSource = createRoleSource("steer", { kind: "script", frames });
    const plainSampled = plainSource.sample();
    plainSampled.axis = 99;
    expect(frames).toEqual(originals);
  });

  it("mutating the caller's frames after construction cannot affect playback", () => {
    const frames: RoleInput[] = [
      { axis: 1, jumpHeld: false, jumpPressed: false },
    ];
    const playback = createScriptPlayback(frames);
    frames[0].axis = 99;
    frames[0].jumpHeld = true;
    frames.push({ axis: -1, jumpHeld: true, jumpPressed: true });
    expect(playback.sample()).toEqual({
      axis: 1,
      jumpHeld: false,
      jumpPressed: false,
    });
    expect(playback.sample()).toEqual(idle);
  });

  it("independent script playbacks from the same frames advance independently", () => {
    const frames: RoleInput[] = [
      { axis: 1, jumpHeld: false, jumpPressed: false },
      { axis: -1, jumpHeld: false, jumpPressed: false },
    ];
    const first = createScriptPlayback(frames);
    const second = createScriptPlayback(frames);
    expect(first.sample()).toEqual(frames[0]);
    expect(first.sample()).toEqual(frames[1]);
    expect(first.index).toBe(2);
    expect(second.index).toBe(0);
    expect(second.sample()).toEqual(frames[0]);
  });
});

describe("swapRoleAssignments", () => {
  it("exchanges P1/P2 human owners between STEER and HOP", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    swapRoleAssignments(assignments);
    expect(assignments.steer).toEqual({ kind: "human", player: 2 });
    expect(assignments.hop).toEqual({ kind: "human", player: 1 });
    expect(assignments.soloBoth).toBe(false);
  });

  it("exchanges a human owner with the bot", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    swapRoleAssignments(assignments);
    expect(assignments.steer).toEqual({ kind: "bot" });
    expect(assignments.hop).toEqual({ kind: "human", player: 1 });
    expect(assignments.soloBoth).toBe(false);
  });

  it("exchanges bot and script, preserving script frames", () => {
    const frames: RoleInput[] = [
      { axis: 1, jumpHeld: false, jumpPressed: false },
      { axis: 0, jumpHeld: true, jumpPressed: true },
    ];
    const assignments = {
      steer: { kind: "bot" as const },
      hop: { kind: "script" as const, frames },
      soloBoth: false,
    };
    swapRoleAssignments(assignments);
    expect(assignments.steer).toEqual({ kind: "script", frames });
    expect(assignments.hop).toEqual({ kind: "bot" });
  });

  it("solo-both P1/P1 stays soloBoth after swap", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    claimRole(assignments, "hop");
    swapRoleAssignments(assignments);
    expect(assignments.steer).toEqual({ kind: "human", player: 1 });
    expect(assignments.hop).toEqual({ kind: "human", player: 1 });
    expect(assignments.soloBoth).toBe(true);
  });

  it("a double swap restores the original owners", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    swapRoleAssignments(assignments);
    swapRoleAssignments(assignments);
    expect(assignments.steer).toEqual({ kind: "human", player: 1 });
    expect(assignments.hop).toEqual({ kind: "human", player: 2 });
    expect(assignments.soloBoth).toBe(false);
  });

  it("clone is independent: script frames array is copied", () => {
    const assignments = {
      steer: { kind: "script" as const, frames: [{ ...idle }] },
      hop: { kind: "human" as const, player: 2 as const },
      soloBoth: false,
    };
    const clone = cloneRoleAssignments(assignments);
    if (clone.steer.kind === "script") clone.steer.frames.push({ ...idle });
    clone.hop = { kind: "bot" };
    expect(assignments.steer.kind).toBe("script");
    if (assignments.steer.kind === "script") {
      expect(assignments.steer.frames).toHaveLength(1);
    }
    expect(assignments.hop).toEqual({ kind: "human", player: 2 });
    expect(clone.soloBoth).toBe(assignments.soloBoth);
  });

  it("clone is deep: mutating a cloned frame leaves the original unchanged", () => {
    const assignments = {
      steer: {
        kind: "script" as const,
        frames: [{ axis: 1, jumpHeld: false, jumpPressed: false }],
      },
      hop: { kind: "human" as const, player: 2 as const },
      soloBoth: false,
    };
    const clone = cloneRoleAssignments(assignments);
    if (clone.steer.kind === "script") {
      clone.steer.frames[0].axis = 99;
      clone.steer.frames[0].jumpHeld = true;
      clone.steer.frames[0].jumpPressed = true;
    }
    expect(assignments.steer.frames[0]).toEqual({
      axis: 1,
      jumpHeld: false,
      jumpPressed: false,
    });
  });

  it("sourceOwnerLabel tags every source kind", () => {
    expect(sourceOwnerLabel({ kind: "human", player: 1 })).toBe("P1");
    expect(sourceOwnerLabel({ kind: "human", player: 2 })).toBe("P2");
    expect(sourceOwnerLabel({ kind: "bot" })).toBe("BOT");
    expect(sourceOwnerLabel({ kind: "script", frames: [] })).toBe("SCRIPT");
  });
});

describe("combineRoleInputs", () => {
  it("takes the axis from STEER and the jump fields from HOP", () => {
    const combined = combineRoleInputs(
      { axis: -1, jumpHeld: false, jumpPressed: false },
      { axis: 1, jumpHeld: true, jumpPressed: true },
    );
    expect(combined).toEqual({ axis: -1, jumpHeld: true, jumpPressed: true });
  });
});

describe("consumeJumpPressed", () => {
  it("reports an edge exactly once across repeated polls between steps", () => {
    let stored: RoleInput = { axis: 1, jumpHeld: true, jumpPressed: true };
    const polls: boolean[] = [];
    for (let i = 0; i < 4; i++) {
      const taken = consumeJumpPressed(stored);
      polls.push(taken.jumpPressed);
      stored = taken.input;
    }
    expect(polls).toEqual([true, false, false, false]);
    expect(stored).toEqual({ axis: 1, jumpHeld: true, jumpPressed: false });
  });

  it("does not mutate the sampled input", () => {
    const sampled: RoleInput = { axis: -1, jumpHeld: true, jumpPressed: true };
    const taken = consumeJumpPressed(sampled);
    expect(taken.jumpPressed).toBe(true);
    expect(sampled).toEqual({ axis: -1, jumpHeld: true, jumpPressed: true });
    expect(taken.input).toEqual({
      axis: -1,
      jumpHeld: true,
      jumpPressed: false,
    });
    expect(taken.input).not.toBe(sampled);
  });

  it("reports `false` for an idle input and a fresh edge after a cleared one", () => {
    const idleInput: RoleInput = { axis: 0, jumpHeld: false, jumpPressed: false };
    const idleTaken = consumeJumpPressed(idleInput);
    expect(idleTaken.jumpPressed).toBe(false);
    expect(idleTaken.input).toEqual(idleInput);

    const cleared = consumeJumpPressed({
      axis: 0,
      jumpHeld: true,
      jumpPressed: true,
    }).input;
    const fresh = consumeJumpPressed({ ...cleared, jumpPressed: true });
    expect(fresh.jumpPressed).toBe(true);
    expect(fresh.input).toEqual({
      axis: 0,
      jumpHeld: true,
      jumpPressed: false,
    });
  });
});
