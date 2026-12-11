import { describe, expect, it } from "vitest";
import {
  attachKeyboard,
  clearKeyboardState,
  consumeHopPressed,
  consumeVersusJumpPressed,
  createKeyboardState,
  hopHeld,
  isMuteToggleCode,
  isVersusToggleCode,
  isPauseToggleCode,
  isStartCode,
  keyCodeFor,
  keyDownState,
  keyUpState,
  roleForCode,
  steerAxis,
  versusAxis,
  versusJumpHeld,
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

describe("pause toggle codes", () => {
  it("Escape and KeyP are pause toggles, others are not", () => {
    expect(isPauseToggleCode("Escape")).toBe(true);
    expect(isPauseToggleCode("KeyP")).toBe(true);
    expect(isPauseToggleCode("KeyA")).toBe(false);
    expect(isPauseToggleCode("Space")).toBe(false);
    expect(isPauseToggleCode("")).toBe(false);
  });

  it("maps Escape / p key-only events and claims no role", () => {
    const state = createKeyboardState();
    expect(keyCodeFor({ key: "Escape" })).toBe("Escape");
    expect(keyCodeFor({ key: "p" })).toBe("KeyP");
    expect(keyCodeFor({ key: "P" })).toBe("KeyP");
    expect(keyDownState(state, { key: "Escape" }).claimedRole).toBeNull();
    expect(keyDownState(state, { key: "p" }).claimedRole).toBeNull();
    expect(roleForCode("Escape")).toBeNull();
    expect(roleForCode("KeyP")).toBeNull();
  });
});

describe("attachKeyboard pause toggle", () => {
  it("fires onPauseToggle once per non-repeat Escape/KeyP keydown", () => {
    const listeners = new Map<string, (event: never) => void>();
    const fakeWindow = {
      addEventListener: (type: string, fn: (event: never) => void) =>
        listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    };
    let toggles = 0;
    attachKeyboard(fakeWindow as unknown as Window, createKeyboardState(), {
      onPauseToggle: () => toggles++,
    });
    const keydown = listeners.get("keydown")!;
    const event = (code: string, repeat = false) =>
      ({ code, repeat, preventDefault: () => {} }) as never;
    keydown(event("Escape"));
    expect(toggles).toBe(1);
    keydown(event("Escape", true));
    expect(toggles).toBe(1);
    keydown(event("KeyP"));
    expect(toggles).toBe(2);
    keydown(event("KeyA"));
    expect(toggles).toBe(2);
  });
});

describe("mute toggle codes", () => {
  it("KeyM is the mute toggle, others are not, and it claims no role", () => {
    expect(isMuteToggleCode("KeyM")).toBe(true);
    expect(isMuteToggleCode("KeyA")).toBe(false);
    expect(isMuteToggleCode("Escape")).toBe(false);
    const state = createKeyboardState();
    expect(keyCodeFor({ key: "m" })).toBe("KeyM");
    expect(keyCodeFor({ key: "M" })).toBe("KeyM");
    expect(keyDownState(state, { code: "KeyM" }).claimedRole).toBeNull();
    expect(roleForCode("KeyM")).toBeNull();
  });
});

describe("attachKeyboard mute toggle", () => {
  it("fires onMuteToggle once per non-repeat KeyM keydown", () => {
    const listeners = new Map<string, (event: never) => void>();
    const fakeWindow = {
      addEventListener: (type: string, fn: (event: never) => void) =>
        listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    };
    let toggles = 0;
    attachKeyboard(fakeWindow as unknown as Window, createKeyboardState(), {
      onMuteToggle: () => toggles++,
    });
    const keydown = listeners.get("keydown")!;
    const event = (code: string, repeat = false) =>
      ({ code, repeat, preventDefault: () => {} }) as never;
    keydown(event("KeyM"));
    expect(toggles).toBe(1);
    keydown(event("KeyM", true));
    expect(toggles).toBe(1);
    keydown(event("KeyA"));
    expect(toggles).toBe(1);
  });
});

describe("start code (Enter / PRESS TO PLAY)", () => {
  it("Enter is the start code, others are not, and it claims no role", () => {
    expect(isStartCode("Enter")).toBe(true);
    expect(isStartCode("Space")).toBe(false);
    expect(isStartCode("KeyD")).toBe(false);
    expect(isStartCode("")).toBe(false);
    const state = createKeyboardState();
    expect(keyCodeFor({ key: "Enter" })).toBe("Enter");
    expect(keyDownState(state, { code: "Enter" }).claimedRole).toBeNull();
    expect(keyDownState(state, { key: "Enter" }).claimedRole).toBeNull();
    expect(roleForCode("Enter")).toBeNull();
  });
});

describe("attachKeyboard start", () => {
  it("fires onStart once per non-repeat Enter keydown", () => {
    const listeners = new Map<string, (event: never) => void>();
    const fakeWindow = {
      addEventListener: (type: string, fn: (event: never) => void) =>
        listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    };
    let starts = 0;
    attachKeyboard(fakeWindow as unknown as Window, createKeyboardState(), {
      onStart: () => starts++,
    });
    const keydown = listeners.get("keydown")!;
    const event = (code: string, repeat = false) =>
      ({ code, repeat, preventDefault: () => {} }) as never;
    keydown(event("Enter"));
    expect(starts).toBe(1);
    keydown(event("Enter", true));
    expect(starts).toBe(1);
    keydown(event("KeyA"));
    expect(starts).toBe(1);
    keydown(event("Enter"));
    expect(starts).toBe(2);
  });
});

describe("versus split keymap (#15)", () => {
  it("P1 axis ignores arrows and P2 axis ignores A/D", () => {
    const state = createKeyboardState();
    keyDownState(state, { code: "KeyD" });
    expect(versusAxis(state, 1)).toBe(1);
    expect(versusAxis(state, 2)).toBe(0);
    keyDownState(state, { code: "ArrowLeft" });
    expect(versusAxis(state, 2)).toBe(-1);
    expect(versusAxis(state, 1)).toBe(1);
    keyDownState(state, { code: "KeyA" });
    expect(versusAxis(state, 1)).toBe(0);
    expect(versusAxis(state, 2)).toBe(-1);
  });

  it("W queues only P1's edge; Space/ArrowUp queue only P2's (and legacy)", () => {
    const state = createKeyboardState();
    keyDownState(state, { key: "w" });
    expect(versusJumpHeld(state, 1)).toBe(true);
    expect(versusJumpHeld(state, 2)).toBe(false);
    expect(consumeVersusJumpPressed(state, 1)).toBe(true);
    expect(consumeVersusJumpPressed(state, 1)).toBe(false);
    expect(consumeVersusJumpPressed(state, 2)).toBe(false);
    expect(consumeHopPressed(state)).toBe(false);
    keyUpState(state, { key: "w" });
    keyDownState(state, { code: "Space" });
    expect(versusJumpHeld(state, 2)).toBe(true);
    expect(versusJumpHeld(state, 1)).toBe(false);
    expect(consumeVersusJumpPressed(state, 2)).toBe(true);
    expect(consumeVersusJumpPressed(state, 1)).toBe(false);
    expect(consumeHopPressed(state)).toBe(true);
    keyDownState(state, { code: "ArrowUp" });
    expect(consumeVersusJumpPressed(state, 2)).toBe(true);
    expect(consumeVersusJumpPressed(state, 1)).toBe(false);
  });

  it("clear clears both versus queues", () => {
    const state = createKeyboardState();
    keyDownState(state, { code: "KeyW" });
    keyDownState(state, { code: "Space" });
    clearKeyboardState(state);
    expect(consumeVersusJumpPressed(state, 1)).toBe(false);
    expect(consumeVersusJumpPressed(state, 2)).toBe(false);
  });

  it("KeyV is the versus toggle and claims no co-op role", () => {
    expect(isVersusToggleCode("KeyV")).toBe(true);
    expect(isVersusToggleCode("KeyA")).toBe(false);
    const state = createKeyboardState();
    expect(keyCodeFor({ key: "v" })).toBe("KeyV");
    expect(keyDownState(state, { code: "KeyV" }).claimedRole).toBeNull();
    expect(roleForCode("KeyV")).toBeNull();
  });

  it("attachKeyboard fires onVersusToggle once per non-repeat KeyV", () => {
    const listeners = new Map<string, (event: never) => void>();
    const fakeWindow = {
      addEventListener: (type: string, fn: (event: never) => void) =>
        listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    };
    let toggles = 0;
    attachKeyboard(fakeWindow as unknown as Window, createKeyboardState(), {
      onVersusToggle: () => toggles++,
    });
    const keydown = listeners.get("keydown")!;
    const event = (code: string, repeat = false) =>
      ({ code, repeat, preventDefault: () => {} }) as never;
    keydown(event("KeyV"));
    expect(toggles).toBe(1);
    keydown(event("KeyV", true));
    expect(toggles).toBe(1);
    keydown(event("KeyA"));
    expect(toggles).toBe(1);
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
