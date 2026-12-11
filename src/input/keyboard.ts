import type { RoleId } from "./roles";

export const PREVENT_DEFAULT_CODES = new Set([
  "Space",
  "ArrowLeft",
  "ArrowRight",
  "ArrowUp",
  "ArrowDown",
]);

/** Minimal shape shared by real KeyboardEvents and synthetic test events. */
export interface KeyEventLike {
  code?: string;
  key?: string;
  repeat?: boolean;
}

export interface KeyboardState {
  heldCodes: Set<string>;
  jumpPressedQueued: boolean;
  /** Versus (#15): queued jump edges per complete body. */
  p1JumpPressedQueued: boolean;
  p2JumpPressedQueued: boolean;
}

export function createKeyboardState(): KeyboardState {
  return {
    heldCodes: new Set<string>(),
    jumpPressedQueued: false,
    p1JumpPressedQueued: false,
    p2JumpPressedQueued: false,
  };
}

export function keyCodeFor(event: KeyEventLike): string {
  // Numpad Enter collapses to the canonical Enter code (#53).
  if (event.code) return event.code === "NumpadEnter" ? "Enter" : event.code;
  // Fallback for synthetic events that only set `key`.
  switch (event.key) {
    case "a":
    case "A":
      return "KeyA";
    case "d":
    case "D":
      return "KeyD";
    case "w":
    case "W":
      return "KeyW";
    case "v":
    case "V":
      return "KeyV";
    case " ":
    case "Spacebar":
      return "Space";
    case "Escape":
      return "Escape";
    case "p":
    case "P":
      return "KeyP";
    case "m":
    case "M":
      return "KeyM";
    case "Enter":
      return "Enter";
    case "ArrowLeft":
    case "ArrowRight":
    case "ArrowUp":
    case "ArrowDown":
      return event.key;
    default:
      return "";
  }
}

export function isPauseToggleCode(code: string): boolean {
  return code === "Escape" || code === "KeyP";
}

/** Main or numpad Enter is the PRESS TO PLAY start key (issues #13, #53). */
export function isStartCode(code: string): boolean {
  return code === "Enter" || code === "NumpadEnter";
}

export function isMuteToggleCode(code: string): boolean {
  return code === "KeyM";
}

/** V toggles versus race mode (#15). */
export function isVersusToggleCode(code: string): boolean {
  return code === "KeyV";
}

export function isJumpCode(code: string): boolean {
  return code === "Space" || code === "ArrowUp";
}

/** Locked co-op map: STEER A/D (+arrows), HOP Space (ArrowUp keeps its jump). */
export function roleForCode(code: string): RoleId | null {
  switch (code) {
    case "KeyA":
    case "KeyD":
    case "ArrowLeft":
    case "ArrowRight":
      return "steer";
    case "Space":
    case "ArrowUp":
      return "hop";
    default:
      return null;
  }
}

export interface KeyDownResult {
  code: string;
  /** Role claimed by this keydown, or null for repeats/unmapped keys. */
  claimedRole: RoleId | null;
}

export function keyDownState(
  state: KeyboardState,
  event: KeyEventLike,
): KeyDownResult {
  const code = keyCodeFor(event);
  if (!code) return { code: "", claimedRole: null };
  if (!event.repeat && isJumpCode(code)) {
    state.jumpPressedQueued = true;
    state.p2JumpPressedQueued = true;
  }
  if (!event.repeat && code === "KeyW") state.p1JumpPressedQueued = true;
  state.heldCodes.add(code);
  return { code, claimedRole: event.repeat ? null : roleForCode(code) };
}

export function keyUpState(state: KeyboardState, event: KeyEventLike): string {
  const code = keyCodeFor(event);
  if (!code) return "";
  state.heldCodes.delete(code);
  return code;
}

export function clearKeyboardState(state: KeyboardState): void {
  state.heldCodes.clear();
  state.jumpPressedQueued = false;
  state.p1JumpPressedQueued = false;
  state.p2JumpPressedQueued = false;
}

/** Versus steering: P1 owns A/D, P2 owns the arrows (never merged). */
export function versusAxis(state: KeyboardState, player: 1 | 2): -1 | 0 | 1 {
  const leftCode = player === 1 ? "KeyA" : "ArrowLeft";
  const rightCode = player === 1 ? "KeyD" : "ArrowRight";
  const right = state.heldCodes.has(rightCode) ? 1 : 0;
  const left = state.heldCodes.has(leftCode) ? 1 : 0;
  return (right - left) as -1 | 0 | 1;
}

/** Versus jump level: P1 holds W, P2 holds ArrowUp/Space. */
export function versusJumpHeld(state: KeyboardState, player: 1 | 2): boolean {
  return player === 1
    ? state.heldCodes.has("KeyW")
    : state.heldCodes.has("Space") || state.heldCodes.has("ArrowUp");
}

/** Returns and clears one versus body's queued jump edge. */
export function consumeVersusJumpPressed(
  state: KeyboardState,
  player: 1 | 2,
): boolean {
  if (player === 1) {
    const pressed = state.p1JumpPressedQueued;
    state.p1JumpPressedQueued = false;
    return pressed;
  }
  const pressed = state.p2JumpPressedQueued;
  state.p2JumpPressedQueued = false;
  return pressed;
}

export function steerAxis(state: KeyboardState): -1 | 0 | 1 {
  const right = state.heldCodes.has("KeyD") || state.heldCodes.has("ArrowRight") ? 1 : 0;
  const left = state.heldCodes.has("KeyA") || state.heldCodes.has("ArrowLeft") ? 1 : 0;
  return (right - left) as -1 | 0 | 1;
}

export function hopHeld(state: KeyboardState): boolean {
  return state.heldCodes.has("Space") || state.heldCodes.has("ArrowUp");
}

/** Returns and clears the queued jump edge (consumed by the first step). */
export function consumeHopPressed(state: KeyboardState): boolean {
  const pressed = state.jumpPressedQueued;
  state.jumpPressedQueued = false;
  return pressed;
}

export interface KeyboardCallbacks {
  onClaim?: (role: RoleId) => void;
  onFirstKey?: () => void;
  onPauseToggle?: () => void;
  onMuteToggle?: () => void;
  onStart?: () => void;
  onVersusToggle?: () => void;
}

/**
 * True when `element` is (or is inside) an enabled `<button>`.
 * Duck-typed so plain-object test fakes and missing targets never throw.
 */
function isButtonLike(element: unknown): boolean {
  if (!element || typeof element !== "object") return false;
  const candidate = element as {
    tagName?: unknown;
    closest?: unknown;
    disabled?: unknown;
  };
  let button: unknown = null;
  if (candidate.tagName === "BUTTON") {
    button = element;
  } else if (typeof candidate.closest === "function") {
    button = (candidate.closest as (selector: string) => unknown).call(
      element,
      "button",
    );
  }
  if (!button || typeof button !== "object") return false;
  return (button as { disabled?: unknown }).disabled !== true;
}

/**
 * Space on a focused button must keep native activation (arm on keydown,
 * click on keyup) instead of becoming a hop (#28). Real events target the
 * button; window-dispatched synthetics fall back to `activeElement`.
 */
function spaceActivatesButton(event: KeyboardEvent, target: Window): boolean {
  return (
    isButtonLike(event.target) || isButtonLike(target.document?.activeElement)
  );
}

/** Thin DOM wiring: all state logic lives in the pure functions above. */
export function attachKeyboard(
  target: Window,
  state: KeyboardState,
  callbacks: KeyboardCallbacks = {},
): () => void {
  const onKeyDown = (event: KeyboardEvent): void => {
    const code = keyCodeFor(event);
    if (!code) return;
    // Space on a focused button activates it natively; it is not a hop (#28).
    if (code === "Space" && spaceActivatesButton(event, target)) return;
    const { claimedRole } = keyDownState(state, event);
    if (PREVENT_DEFAULT_CODES.has(code)) event.preventDefault();
    callbacks.onFirstKey?.();
    if (claimedRole) callbacks.onClaim?.(claimedRole);
    if (!event.repeat && isPauseToggleCode(code)) callbacks.onPauseToggle?.();
    if (!event.repeat && isMuteToggleCode(code)) callbacks.onMuteToggle?.();
    if (!event.repeat && isStartCode(code)) callbacks.onStart?.();
    if (!event.repeat && isVersusToggleCode(code)) callbacks.onVersusToggle?.();
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    const code = keyCodeFor(event);
    if (!code) return;
    // Skip preventDefault for Space on a button so the native click fires,
    // but still clear any stale held Space (focus may have moved mid-press).
    const activatesButton =
      code === "Space" && spaceActivatesButton(event, target);
    if (PREVENT_DEFAULT_CODES.has(code) && !activatesButton) {
      event.preventDefault();
    }
    keyUpState(state, event);
  };
  const onBlur = (): void => clearKeyboardState(state);

  target.addEventListener("keydown", onKeyDown);
  target.addEventListener("keyup", onKeyUp);
  target.addEventListener("blur", onBlur);
  return () => {
    target.removeEventListener("keydown", onKeyDown);
    target.removeEventListener("keyup", onKeyUp);
    target.removeEventListener("blur", onBlur);
  };
}
