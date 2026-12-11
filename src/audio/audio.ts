import type { WorldEvent } from "../physics/world";

/**
 * Procedural WebAudio for Tandem (issue #7): synthesized SFX, a looping
 * carnival oom-pah tune and speechSynthesis voice barks. Zero audio assets,
 * zero network, zero dependencies. The AudioContext is created lazily inside
 * unlock() on the first user gesture, so the first frame draws before any
 * audio exists; a gesture-free unlock() only records the intent (#18) so
 * Chrome never logs its AudioContext warning. Every entry point is a silent
 * no-op when audio (or storage, or speech) is unavailable.
 *
 * Audio polish gate (#17): ships synth-only. `BUNDLED_AUDIO_FILES` is empty
 * on purpose — see `CREDITS`. Clips may join only after passing the licence
 * gate, and the synthesized fallback below always remains.
 */

export const DEFAULT_VOLUME = 0.8;
/** Gate #17 ships synth-only: no bundled clips, so no runtime clip loading exists to fail. */
export const BUNDLED_AUDIO_FILES: readonly string[] = [];
export const AUDIO_SOURCE = "synth-only" as const;
export type AudioSource = typeof AUDIO_SOURCE;
export const MUSIC_BPM = 132;
export const MUSIC_STEP_COUNT = 32;
const MUSIC_GAIN = 0.45;
const SFX_GAIN = 0.9;
const VOLUME_STORAGE_KEY = "tandem.audio.volume";
const MUTED_STORAGE_KEY = "tandem.audio.muted";
const BARK_THROTTLE_MS = 1000;

/** Chord roots per bar (midi): C - F - C - G, 8 eighth-note steps per bar. */
const CHORD_ROOTS = [48, 53, 48, 55];
/** Major-chord stab intervals above the root. */
const CHORD_INTERVALS = [0, 4, 7];

/** Sparse carnival melody over the 32-step loop (midi notes, null = rest). */
export const MUSIC_MELODY: (number | null)[] = [
  72, null, 76, null, 79, 76, 72, null,
  77, null, 81, null, 79, 77, 74, null,
  72, null, 76, null, 79, 84, 79, 76,
  79, null, 74, null, 71, 74, 79, null,
];

/** "muted" means zero effective gain — muted or volume 0 (issue #33). */
export type MusicState = "idle" | "running" | "muted" | "unavailable";

export interface AudioSnapshot {
  unlocked: boolean;
  /** True while a gesture-free unlock waits for the first gesture (#18). */
  unlockPending: boolean;
  available: boolean;
  muted: boolean;
  volume: number;
  /** Effective master gain: 0 while muted or at volume 0, otherwise the volume. */
  masterGain: number;
  musicPlaying: boolean;
  /** "muted" when effective gain is 0 — muted or volume 0 (issue #33). */
  musicState: MusicState;
  ctxState: string;
  audioSource: AudioSource;
  synthOnly: boolean;
  bundledAudioAssets: string[];
}

export interface StorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface AudioDeps {
  /** AudioContext constructor (real one resolved lazily by default). */
  AudioContext?: unknown;
  audioContextConstructor?: unknown;
  /**
   * Whether a real user gesture has activated the page (issue #18):
   * Chrome warns on every AudioContext creation/resume without one, so
   * a programmatic unlock is deferred until this reports true. When
   * omitted, `navigator.userActivation` is consulted; where that API
   * is absent (fake/non-browser contexts that cannot warn) creation
   * is allowed, preserving the legacy behaviour.
   */
  hasUserActivation?: () => boolean;
  speechSynthesis?: unknown;
  SpeechSynthesisUtterance?: unknown;
  storage?: StorageLike | null;
  /** v1 save settings (issue #8); when provided they win over legacy keys. */
  initialSettings?: { volume: number; muted: boolean };
  setInterval?: (callback: () => void, ms: number) => unknown;
  clearInterval?: (id: unknown) => void;
  now?: () => number;
}

export interface AudioSystem {
  /** Monotonic event log ("boing", "splat", "bark", "AGAIN!", ...). */
  events: string[];
  unlock: () => void;
  playBoing: () => void;
  playSplat: () => void;
  playPop: () => void;
  playDing: () => void;
  playConfettiHiss: () => void;
  bark: (text: string) => void;
  handleWorldEvent: (
    event: WorldEvent,
    options?: { suppressDeathBark?: boolean },
  ) => void;
  setMuted: (muted: boolean) => void;
  toggleMute: () => boolean;
  setVolume: (volume: number) => void;
  getState: () => AudioSnapshot;
  getAudioState: () => AudioSnapshot;
  startMusic: () => void;
  stopMusic: () => void;
  /** Resolves once close() settles; never rejects. */
  dispose: () => Promise<void>;
  subscribe: (listener: (snapshot: AudioSnapshot) => void) => () => void;
}

export interface AudioControlsHandle {
  dispose: () => void;
}

// --- Minimal structural WebAudio shapes (real nodes cast in, fakes cast in) -

interface AudioParamLike {
  value: number;
  setValueAtTime?: (value: number, time: number) => void;
  exponentialRampToValueAtTime?: (value: number, time: number) => void;
  linearRampToValueAtTime?: (value: number, time: number) => void;
}

interface GainLike {
  gain: AudioParamLike;
  connect: (destination: unknown) => void;
  disconnect?: () => void;
}

interface OscillatorLike {
  type: string;
  frequency: AudioParamLike;
  connect: (destination: unknown) => void;
  start: (time?: number) => void;
  stop?: (time?: number) => void;
}

interface BufferSourceLike {
  buffer: unknown;
  connect: (destination: unknown) => void;
  start: (time?: number) => void;
  stop?: (time?: number) => void;
}

interface FilterLike {
  type: string;
  frequency: AudioParamLike;
  Q?: AudioParamLike;
  connect: (destination: unknown) => void;
}

interface AudioBufferLike {
  getChannelData: (channel: number) => Float32Array;
}

interface AudioContextLike {
  currentTime: number;
  destination: unknown;
  state?: string;
  sampleRate?: number;
  createGain: () => GainLike;
  createOscillator: () => OscillatorLike;
  createBufferSource: () => BufferSourceLike;
  createBuffer: (channels: number, length: number, sampleRate: number) => AudioBufferLike;
  createBiquadFilter: () => FilterLike;
  resume?: () => unknown;
  close?: () => unknown;
}

function clampVolume(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function setParam(param: AudioParamLike, value: number): void {
  try {
    param.value = value;
  } catch {
    // A read-only fake param must never break playback.
  }
}

function ramp(param: AudioParamLike, method: "exponential" | "linear", value: number, time: number): void {
  try {
    if (method === "exponential" && param.exponentialRampToValueAtTime) {
      param.exponentialRampToValueAtTime(Math.max(0.0001, value), time);
    } else if (method === "linear" && param.linearRampToValueAtTime) {
      param.linearRampToValueAtTime(value, time);
    } else {
      param.value = value;
    }
  } catch {
    // Ignore broken params; scheduling continues.
  }
}

function setAt(param: AudioParamLike, value: number, time: number): void {
  try {
    if (param.setValueAtTime) param.setValueAtTime(value, time);
    else param.value = value;
  } catch {
    // Ignore broken params; scheduling continues.
  }
}

export function createAudioSystem(deps: AudioDeps = {}): AudioSystem {
  const events: string[] = [];
  const listeners = new Set<(snapshot: AudioSnapshot) => void>();
  const lastBarkAt = new Map<string, number>();

  const storage: StorageLike | null = (() => {
    if (deps.storage !== undefined) return deps.storage;
    try {
      const candidate = (globalThis as { localStorage?: StorageLike }).localStorage;
      return candidate ?? null;
    } catch {
      return null;
    }
  })();

  const readStorage = (key: string): string | null => {
    try {
      return storage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  };
  const writeStorage = (key: string, value: string): void => {
    try {
      storage?.setItem(key, value);
    } catch {
      // Throwing/absent storage must never surface an error.
    }
  };

  let volume = DEFAULT_VOLUME;
  let muted: boolean;
  if (deps.initialSettings !== undefined) {
    const initialVolume = deps.initialSettings.volume;
    volume =
      typeof initialVolume === "number" && Number.isFinite(initialVolume)
        ? clampVolume(initialVolume)
        : DEFAULT_VOLUME;
    muted = deps.initialSettings.muted === true;
  } else {
    const storedVolume = Number(readStorage(VOLUME_STORAGE_KEY));
    if (readStorage(VOLUME_STORAGE_KEY) !== null && Number.isFinite(storedVolume)) {
      volume = clampVolume(storedVolume);
    }
    muted = readStorage(MUTED_STORAGE_KEY) === "true";
  }
  let rememberedVolume = volume > 0 ? volume : DEFAULT_VOLUME;

  let ctx: AudioContextLike | null = null;
  let masterGainNode: GainLike | null = null;
  let musicGainNode: GainLike | null = null;
  let sfxGainNode: GainLike | null = null;
  let noiseBuffer: AudioBufferLike | null = null;
  let unlocked = false;
  let unlockPending = false;
  let available = true;
  let unlockAttempted = false;
  let disposed = false;
  let musicPlaying = false;
  let musicTimer: unknown = null;
  let nextNoteTime = 0;
  let currentStep = 0;

  const now = (): number => {
    try {
      return deps.now ? deps.now() : Date.now();
    } catch {
      return Date.now();
    }
  };

  const setIntervalFn =
    deps.setInterval ??
    ((callback: () => void, ms: number) => globalThis.setInterval(callback, ms));
  const clearIntervalFn =
    deps.clearInterval ??
    ((id: unknown) => globalThis.clearInterval(id as ReturnType<typeof setInterval>));

  function effectiveGain(): number {
    return muted ? 0 : volume;
  }

  function snapshot(): AudioSnapshot {
    const ctxState = ctx?.state ?? (unlockAttempted && !ctx ? "unavailable" : "idle");
    const musicState: MusicState = !available
      ? "unavailable"
      : !unlocked
        ? "idle"
        : effectiveGain() <= 0
          ? "muted"
          : musicPlaying
            ? "running"
            : "idle";
    return {
      unlocked,
      unlockPending,
      available,
      muted,
      volume,
      masterGain: effectiveGain(),
      musicPlaying,
      musicState,
      ctxState,
      audioSource: AUDIO_SOURCE,
      synthOnly: BUNDLED_AUDIO_FILES.length === 0,
      // Copy, never the constant itself, so a snapshot cannot alias it.
      bundledAudioAssets: [...BUNDLED_AUDIO_FILES],
    };
  }

  function notify(): void {
    const state = snapshot();
    for (const listener of [...listeners]) {
      try {
        listener(state);
      } catch {
        // UI listeners must not break audio state changes.
      }
    }
  }

  function applyGain(): void {
    if (masterGainNode) setParam(masterGainNode.gain, effectiveGain());
  }

  function persist(): void {
    writeStorage(VOLUME_STORAGE_KEY, String(volume));
    writeStorage(MUTED_STORAGE_KEY, String(muted));
  }

  // --- Synthesis helpers ----------------------------------------------------

  function getNoiseBuffer(context: AudioContextLike): AudioBufferLike | null {
    if (noiseBuffer) return noiseBuffer;
    try {
      const sampleRate = context.sampleRate ?? 44100;
      const buffer = context.createBuffer(1, Math.floor(sampleRate * 0.3), sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      noiseBuffer = buffer;
      return buffer;
    } catch {
      return null;
    }
  }

  interface ToneOptions {
    type?: string;
    /** [offsetSeconds, frequencyHz] envelope points, first point at offset 0. */
    points: [number, number][];
    peak: number;
    duration: number;
    at?: number;
    destination?: GainLike;
    attack?: number;
  }

  function tone(options: ToneOptions): void {
    if (!ctx || disposed) return;
    const context = ctx;
    const at = options.at ?? context.currentTime;
    const osc = context.createOscillator();
    osc.type = options.type ?? "sine";
    const [first] = options.points;
    setAt(osc.frequency, first[1], at + first[0]);
    for (const [offset, frequency] of options.points.slice(1)) {
      ramp(osc.frequency, "exponential", frequency, at + offset);
    }
    const gain = context.createGain();
    const attack = options.attack ?? 0.01;
    setAt(gain.gain, 0.0001, at);
    ramp(gain.gain, "linear", options.peak, at + attack);
    ramp(gain.gain, "exponential", 0.0001, at + options.duration);
    osc.connect(gain);
    gain.connect(options.destination ?? sfxGainNode ?? context.destination);
    osc.start(at);
    osc.stop?.(at + options.duration + 0.05);
  }

  interface NoiseOptions {
    filterType: string;
    freqFrom: number;
    freqTo: number;
    peak: number;
    duration: number;
    at?: number;
    destination?: GainLike;
    attack?: number;
  }

  function noiseBurst(options: NoiseOptions): void {
    if (!ctx || disposed) return;
    const context = ctx;
    const buffer = getNoiseBuffer(context);
    if (!buffer) return;
    const at = options.at ?? context.currentTime;
    const source = context.createBufferSource();
    source.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.type = options.filterType;
    setAt(filter.frequency, options.freqFrom, at);
    ramp(filter.frequency, "exponential", options.freqTo, at + options.duration);
    const gain = context.createGain();
    const attack = options.attack ?? 0.01;
    setAt(gain.gain, 0.0001, at);
    ramp(gain.gain, "linear", options.peak, at + attack);
    ramp(gain.gain, "exponential", 0.0001, at + options.duration);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(options.destination ?? sfxGainNode ?? context.destination);
    source.start(at);
    source.stop?.(at + options.duration + 0.05);
  }

  // --- SFX (each logs its exact name before touching the context) -----------

  function playBoing(): void {
    events.push("boing");
    if (!ctx || disposed) return;
    try {
      tone({
        type: "sine",
        points: [
          [0, 150],
          [0.08, 420],
          [0.33, 170],
        ],
        peak: 0.5,
        duration: 0.33,
      });
    } catch {
      // Audio failures are silent by design.
    }
  }

  function playSplat(): void {
    events.push("splat");
    if (!ctx || disposed) return;
    try {
      noiseBurst({
        filterType: "lowpass",
        freqFrom: 900,
        freqTo: 200,
        peak: 0.55,
        duration: 0.28,
      });
      tone({
        type: "sine",
        points: [
          [0, 130],
          [0.22, 45],
        ],
        peak: 0.5,
        duration: 0.25,
      });
    } catch {
      // Audio failures are silent by design.
    }
  }

  function playPop(): void {
    events.push("pop");
    if (!ctx || disposed) return;
    try {
      tone({
        type: "sine",
        points: [
          [0, 620],
          [0.07, 140],
        ],
        peak: 0.45,
        duration: 0.1,
      });
    } catch {
      // Audio failures are silent by design.
    }
  }

  function playDing(): void {
    events.push("ding");
    if (!ctx || disposed) return;
    try {
      tone({
        type: "sine",
        points: [[0, 1318.5]],
        peak: 0.4,
        duration: 0.6,
      });
      tone({
        type: "sine",
        points: [[0, 1975]],
        peak: 0.15,
        duration: 0.45,
      });
    } catch {
      // Audio failures are silent by design.
    }
  }

  function playConfettiHiss(): void {
    events.push("confetti-hiss");
    if (!ctx || disposed) return;
    try {
      noiseBurst({
        filterType: "highpass",
        freqFrom: 3000,
        freqTo: 3000,
        peak: 0.25,
        duration: 0.35,
        attack: 0.02,
      });
    } catch {
      // Audio failures are silent by design.
    }
  }

  // --- Barks (speechSynthesis, always logged) --------------------------------

  /** Resolved at call time so injected fakes / replaced globals are honored. */
  function resolveSpeechSynthesis(): unknown {
    return (
      deps.speechSynthesis ??
      (globalThis as { speechSynthesis?: unknown }).speechSynthesis
    );
  }

  /**
   * Flush any queued/speaking bark so muting is instant silence (#32):
   * speech bypasses masterGainNode, so zeroing gain alone cannot stop an
   * utterance already handed to speak(). Missing/broken speech APIs are
   * silent no-ops, matching bark().
   */
  function cancelSpeech(): void {
    try {
      const synth = resolveSpeechSynthesis();
      if (!synth) return;
      const cancel = (synth as { cancel?: unknown }).cancel;
      if (typeof cancel !== "function") return;
      (cancel as (this: unknown) => void).call(synth);
    } catch {
      // Missing/broken speech APIs are silent no-ops, matching bark().
    }
  }

  function bark(text: string): void {
    events.push("bark");
    events.push(text);
    if (disposed) return;
    try {
      // Muted / volume 0: the log already recorded the bark; do not speak
      // (and do not consume the throttle slot, so unmuting restores speech).
      const gain = effectiveGain();
      if (gain <= 0) return;
      const at = now();
      const last = lastBarkAt.get(text);
      if (last !== undefined && at - last < BARK_THROTTLE_MS) return;
      lastBarkAt.set(text, at);

      const synth = resolveSpeechSynthesis();
      const UtteranceCtor =
        deps.SpeechSynthesisUtterance ??
        (globalThis as { SpeechSynthesisUtterance?: unknown }).SpeechSynthesisUtterance;
      if (!synth || typeof UtteranceCtor !== "function") return;
      const speak = (synth as { speak?: unknown }).speak;
      if (typeof speak !== "function") return;
      const utterance = new (UtteranceCtor as new (text: string) => {
        rate?: number;
        pitch?: number;
        volume?: number;
      })(text);
      utterance.rate = 1.1;
      utterance.pitch = 1.2;
      try {
        utterance.volume = gain;
      } catch {
        // A read-only fake/impl volume must not silence the bark.
      }
      (speak as (this: unknown, utterance: unknown) => void).call(synth, utterance);
    } catch {
      // Missing/broken speech APIs are silent no-ops; the log already recorded.
    }
  }

  // --- Music: lookahead-scheduled procedural oom-pah loop --------------------

  function scheduleStep(step: number, at: number): void {
    if (!ctx || !musicGainNode) return;
    const bar = Math.floor(step / 8) % CHORD_ROOTS.length;
    const root = CHORD_ROOTS[bar];
    const stepInBar = step % 8;
    const eighth = 60 / MUSIC_BPM / 2;

    const note = (midi: number, duration: number, peak: number, type: string) => {
      tone({
        type,
        points: [[0, midiToFrequency(midi)]],
        peak,
        duration,
        at,
        destination: musicGainNode ?? undefined,
        attack: 0.01,
      });
    };

    // "Oom": bass on beats 1 and 3.
    if (stepInBar === 0 || stepInBar === 4) note(root, eighth * 1.8, 0.5, "triangle");
    // "Pah": chord stab on beats 2 and 4.
    if (stepInBar === 2 || stepInBar === 6) {
      for (const interval of CHORD_INTERVALS) {
        note(root + 12 + interval, eighth * 0.9, 0.18, "triangle");
      }
    }
    const melody = MUSIC_MELODY[step];
    if (melody !== null && melody !== undefined) {
      note(melody, eighth * 1.6, 0.16, "triangle");
    }
  }

  function musicTick(): void {
    if (!ctx || !musicPlaying || disposed) return;
    try {
      // Resync after any scheduling gap (hidden tab, sleep, resume) so
      // missed steps are not burst-scheduled with start times in the past.
      if (nextNoteTime < ctx.currentTime) {
        nextNoteTime = ctx.currentTime + 0.05;
      }
      const eighth = 60 / MUSIC_BPM / 2;
      while (nextNoteTime < ctx.currentTime + 0.12) {
        scheduleStep(currentStep, nextNoteTime);
        nextNoteTime += eighth;
        currentStep = (currentStep + 1) % MUSIC_STEP_COUNT;
      }
    } catch {
      // Scheduler failures must not surface as console errors.
    }
  }

  function startMusic(): void {
    if (!ctx || musicPlaying || disposed) return;
    try {
      currentStep = 0;
      nextNoteTime = ctx.currentTime + 0.05;
      musicTimer = setIntervalFn(musicTick, 25);
      musicPlaying = true;
      events.push("music-start");
      musicTick();
      notify();
    } catch {
      musicPlaying = false;
    }
  }

  function stopMusic(): void {
    if (musicTimer !== null) {
      try {
        clearIntervalFn(musicTimer);
      } catch {
        // Ignore broken interval handles.
      }
      musicTimer = null;
    }
    if (musicPlaying) events.push("music-stop");
    musicPlaying = false;
    notify();
  }

  // --- Unlock: lazy, idempotent AudioContext creation -------------------------

  function resolveContextConstructor(): unknown {
    const injected = deps.AudioContext ?? deps.audioContextConstructor;
    if (injected !== undefined) return injected;
    const globals = globalThis as unknown as Record<string, unknown>;
    return globals.AudioContext ?? globals.webkitAudioContext;
  }

  /**
   * Whether creating/resuming a context now is gesture-backed (#18).
   * Chrome logs a warning for every gesture-free creation or resume —
   * fatal to the zero-warning gate — so programmatic unlocks defer.
   * An injected dep wins; otherwise `navigator.userActivation` (sticky
   * or transient) decides, and absence of the API defers to the
   * legacy allow (fakes/old engines cannot emit the warning).
   */
  function hasActivation(): boolean {
    try {
      if (deps.hasUserActivation) return deps.hasUserActivation() === true;
      const nav = (globalThis as { navigator?: unknown }).navigator as
        | { userActivation?: { isActive?: boolean; hasBeenActive?: boolean } }
        | undefined;
      const activation = nav?.userActivation;
      if (!activation) return true;
      return activation.isActive === true || activation.hasBeenActive === true;
    } catch {
      return true;
    }
  }

  function resumeQuietly(context: AudioContextLike): void {
    try {
      const result = context.resume?.();
      if (result && typeof (result as { catch?: unknown }).catch === "function") {
        (result as Promise<unknown>).catch(() => {});
      }
    } catch {
      // Resume failures are silent; state stays observable via ctxState.
    }
  }

  function unlock(): void {
    if (disposed) return;
    if (ctx) {
      // Resuming a suspended context without a gesture re-warns every
      // call (#18); only resume when gesture-backed or already running.
      if (hasActivation() || ctx.state !== "suspended") resumeQuietly(ctx);
      return;
    }
    if (unlockAttempted) return;
    if (!hasActivation()) {
      // Gesture-free programmatic unlock (e.g. a probe's evaluate call):
      // remember the intent and create the context on the first real
      // gesture instead of warning. Gesture handlers call unlock()
      // again, which creates it then.
      if (!unlockPending) {
        unlockPending = true;
        notify();
      }
      return;
    }
    unlockAttempted = true;
    unlockPending = false;
    try {
      const Ctor = resolveContextConstructor();
      if (typeof Ctor !== "function") {
        available = false;
        unlocked = true;
        notify();
        return;
      }
      const context = new (Ctor as new () => AudioContextLike)();
      ctx = context;
      masterGainNode = context.createGain();
      setParam(masterGainNode.gain, effectiveGain());
      masterGainNode.connect(context.destination);
      musicGainNode = context.createGain();
      setParam(musicGainNode.gain, MUSIC_GAIN);
      musicGainNode.connect(masterGainNode);
      sfxGainNode = context.createGain();
      setParam(sfxGainNode.gain, SFX_GAIN);
      sfxGainNode.connect(masterGainNode);
      unlocked = true;
      available = true;
      // Creation was gesture-backed above, so resuming here cannot warn.
      resumeQuietly(context);
      notify();
      startMusic();
    } catch {
      ctx = null;
      available = false;
      unlocked = true;
      notify();
    }
  }

  // --- Mute / volume ------------------------------------------------------------

  function setMuted(next: boolean): void {
    const wasAudible = effectiveGain() > 0;
    muted = Boolean(next);
    if (!muted && volume <= 0) volume = rememberedVolume;
    if (muted && volume > 0) rememberedVolume = volume;
    persist();
    applyGain();
    if (wasAudible && effectiveGain() <= 0) cancelSpeech();
    notify();
  }

  function toggleMute(): boolean {
    setMuted(!muted);
    return muted;
  }

  function setVolume(next: number): void {
    if (typeof next !== "number" || !Number.isFinite(next)) return;
    const wasAudible = effectiveGain() > 0;
    volume = clampVolume(next);
    if (volume > 0) {
      rememberedVolume = volume;
      if (muted) muted = false;
    }
    persist();
    applyGain();
    if (wasAudible && effectiveGain() <= 0) cancelSpeech();
    notify();
  }

  // --- World events ---------------------------------------------------------------
  // emitDeath in world.ts fires death+splat+respawn in the same step, so the
  // death arm alone covers sound and bark; splat/respawn are explicit no-ops
  // here to avoid triple-firing. Callers whose bot partner will bark on the
  // same death pass suppressDeathBark so only the bot bark queues (#48);
  // the splat SFX is never suppressed.

  function handleWorldEvent(
    event: WorldEvent,
    options?: { suppressDeathBark?: boolean },
  ): void {
    switch (event.type) {
      case "spring":
        playBoing();
        bark("WHEE!");
        break;
      case "death":
        playSplat();
        if (!options?.suppressDeathBark) {
          if (event.cause === "fall") bark("NOOO!");
          bark("AGAIN!");
        }
        break;
      case "checkpoint":
        playPop();
        break;
      case "star":
        playDing();
        break;
      case "crumble-fall":
        playPop();
        break;
      case "cannon":
        playConfettiHiss();
        break;
      case "swap":
        playPop();
        bark("SWAP!");
        break;
      case "splat":
      case "respawn":
        break;
    }
  }

  async function dispose(): Promise<void> {
    if (disposed) return;
    // Clear before stopMusic() notifies: that notification is the last
    // snapshot subscribers receive before listeners are cleared.
    unlockPending = false;
    stopMusic();
    disposed = true;
    listeners.clear();
    try {
      await ctx?.close?.();
    } catch {
      // Ignore close failures, synchronous or asynchronous: dispose
      // never rejects, so fire-and-forget callers cannot leak an
      // unhandled rejection.
    }
  }

  function subscribe(listener: (snapshot: AudioSnapshot) => void): () => void {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }

  return {
    events,
    unlock,
    playBoing,
    playSplat,
    playPop,
    playDing,
    playConfettiHiss,
    bark,
    handleWorldEvent,
    setMuted,
    toggleMute,
    setVolume,
    getState: snapshot,
    getAudioState: snapshot,
    startMusic,
    stopMusic,
    dispose,
    subscribe,
  };
}

// --- Controls ---------------------------------------------------------------------

function requiredAudioElement(doc: Document, id: string): HTMLElement {
  const element = doc.getElementById(id);
  if (!element) throw new Error(`audio element missing: #${id}`);
  return element;
}

/** Wires #audio-mute / #audio-volume; syncs from any source via subscribe. */
export function mountAudioControls(
  audio: AudioSystem,
  doc: Document = document,
): AudioControlsHandle {
  const muteButton = requiredAudioElement(doc, "audio-mute") as HTMLButtonElement;
  const volumeInput = requiredAudioElement(doc, "audio-volume") as HTMLInputElement;

  const sync = (): void => {
    const state = audio.getState();
    muteButton.textContent = state.muted ? "Unmute" : "Mute";
    muteButton.setAttribute("aria-pressed", String(state.muted));
    volumeInput.value = String(Math.round(state.volume * 100));
  };

  const onClick = (): void => {
    audio.unlock();
    audio.toggleMute();
    // A focused button would swallow a later Space jump press.
    muteButton.blur?.();
    sync();
  };

  const onVolume = (): void => {
    const value = Number(volumeInput.value);
    if (Number.isFinite(value)) audio.setVolume(value / 100);
    sync();
  };

  muteButton.addEventListener("click", onClick);
  volumeInput.addEventListener("input", onVolume);
  volumeInput.addEventListener("change", onVolume);
  const unsubscribe = audio.subscribe(sync);
  sync();

  return {
    dispose: () => {
      unsubscribe();
      muteButton.removeEventListener?.("click", onClick);
      volumeInput.removeEventListener?.("input", onVolume);
      volumeInput.removeEventListener?.("change", onVolume);
    },
  };
}
