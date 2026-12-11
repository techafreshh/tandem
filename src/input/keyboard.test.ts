import { describe, expect, it } from "vitest";
import {
  clearKeyboardState,
  consumeHopPressed,
  createKeyboardState,
  hopHeld,
  keyDownState,
  keyUpState,
  roleForCode,
  steerAxis,
} from "./keyboard";

describe("locked co-op key map", () => {
  it.each(["KeyA", "KeyD", "ArrowLeft", "ArrowRight"])(
    "%s claims STEER",
    (code) => {
      const state = createKeyboardState();
      expect(keyDownState(state, { code }).claimedRole).toBe("steer");
      expect(roleForCode(code)).toBe("steer");
    },
  );

  it.each(["Space", "ArrowUp"])("%s claims HOP", (code) => {
    const state = createKeyboardState();
    expect(keyDownState(state, { code }).claimedRole).toBe("hop");
    expect(roleForCode(code)).toBe("hop");
  });

  it("unmapped codes claim nothing", () => {
    const state = createKeyboardState();
    expect(keyDownState(state, { code: "KeyX" }).claimedRole).toBeNull();
    expect(roleForCode("KeyX")).toBeNull();
  });
});

describe("held keys", () => {
  it("repeat keydowns neither claim nor re-queue a jump edge", () => {
    const state = createKeyboardState();
    keyDownState(state, { code: "Space" });
    expect(consumeHopPressed(state)).toBe(true);
    expect(keyDownState(state, { code: "Space", repeat: true }).claimedRole).toBeNull();
    expect(consumeHopPressed(state)).toBe(false);
    keyDownState(state, { code: "KeyA", repeat: true });
    expect(keyDownState(state, { code: "KeyA", repeat: true }).claimedRole).toBeNull();
  });

  it("A+D held together cancels the axis to 0", () => {
    const state = createKeyboardState();
    keyDownState(state, { code: "KeyA" });
    expect(steerAxis(state)).toBe(-1);
    keyDownState(state, { code: "KeyD" });
    expect(steerAxis(state)).toBe(0);
    keyUpState(state, { code: "KeyD" });
    expect(steerAxis(state)).toBe(-1);
    keyUpState(state, { code: "KeyA" });
    expect(steerAxis(state)).toBe(0);
  });

  it("arrow keys steer and ArrowUp holds hop", () => {
    const state = createKeyboardState();
    keyDownState(state, { code: "ArrowRight" });
    expect(steerAxis(state)).toBe(1);
    keyDownState(state, { code: "ArrowUp" });
    expect(hopHeld(state)).toBe(true);
    expect(consumeHopPressed(state)).toBe(true);
  });

  it("blur clears held keys and the queued jump edge", () => {
    const state = createKeyboardState();
    keyDownState(state, { code: "KeyD" });
    keyDownState(state, { code: "Space" });
    clearKeyboardState(state);
    expect(steerAxis(state)).toBe(0);
    expect(hopHeld(state)).toBe(false);
    expect(consumeHopPressed(state)).toBe(false);
    expect(state.heldCodes.size).toBe(0);
  });
});

describe("key-only fallback", () => {
  it("maps synthetic key-only events", () => {
    const state = createKeyboardState();
    expect(keyDownState(state, { key: "a" })).toMatchObject({
      code: "KeyA",
      claimedRole: "steer",
    });
    expect(keyDownState(state, { key: " " })).toMatchObject({
      code: "Space",
      claimedRole: "hop",
    });
    expect(steerAxis(state)).toBe(-1);
    expect(hopHeld(state)).toBe(true);
    keyUpState(state, { key: "A" });
    expect(steerAxis(state)).toBe(0);
  });
});
