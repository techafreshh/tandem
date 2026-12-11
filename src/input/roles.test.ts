import { describe, expect, it } from "vitest";
import type { RoleInput } from "../physics/body";
import { createKeyboardState, keyDownState, keyUpState } from "./keyboard";
import {
  claimRole,
  combineRoleInputs,
  createRoleAssignments,
  createRoleSource,
  INPUT_SOURCE_KINDS,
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

  it("STEER then HOP is solo-both for P1", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "steer");
    claimRole(assignments, "hop");
    expect(assignments.steer).toEqual({ kind: "human", player: 1 });
    expect(assignments.hop).toEqual({ kind: "human", player: 1 });
    expect(assignments.soloBoth).toBe(true);
  });

  it("HOP then STEER is ordinary 2P, not solo", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    expect(assignments.hop).toEqual({ kind: "human", player: 2 });
    expect(assignments.steer).toEqual({ kind: "human", player: 1 });
    expect(assignments.soloBoth).toBe(false);
  });

  it("re-claiming a claimed role is a no-op", () => {
    const assignments = createRoleAssignments();
    claimRole(assignments, "hop");
    claimRole(assignments, "steer");
    claimRole(assignments, "hop");
    expect(assignments.hop).toEqual({ kind: "human", player: 2 });
    expect(assignments.soloBoth).toBe(false);

    const solo = createRoleAssignments();
    claimRole(solo, "steer");
    claimRole(solo, "hop");
    claimRole(solo, "hop");
    claimRole(solo, "steer");
    expect(solo.hop).toEqual({ kind: "human", player: 1 });
    expect(solo.steer).toEqual({ kind: "human", player: 1 });
    expect(solo.soloBoth).toBe(true);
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

  it("bot source samples idle", () => {
    const source = createRoleSource("hop", { kind: "bot" }, createKeyboardState());
    expect(source.kind).toBe("bot");
    expect(source.sample()).toEqual(idle);
    expect(source.sample()).toEqual(idle);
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
