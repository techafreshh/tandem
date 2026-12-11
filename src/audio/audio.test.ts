import { describe, expect, it, vi } from "vitest";
import {
  AUDIO_SOURCE,
  BUNDLED_AUDIO_FILES,
  createAudioSystem,
  mountAudioControls,
  MUSIC_MELODY,
  type AudioDeps,
  type AudioSnapshot,
} from "./audio";
import type { WorldEvent } from "../physics/world";
import { createBotPartner } from "../bot/botPartner";

// --- Fakes (cast through unknown; vitest runs in the node environment) ------

class FakeParam {
  value = 0;
  sets: [number, number][] = [];
  exponentials: [number, number][] = [];
  linears: [number, number][] = [];
  setValueAtTime(value: number, time: number): void {
    this.value = value;
    this.sets.push([value, time]);
  }
  exponentialRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.exponentials.push([value, time]);
  }
  linearRampToValueAtTime(value: number, time: number): void {
    this.value = value;
    this.linears.push([value, time]);
  }
}

class FakeGain {
  gain = new FakeParam();
  connections: unknown[] = [];
  connect(destination: unknown): void {
    this.connections.push(destination);
  }
}

class FakeOscillator {
  type = "sine";
  frequency = new FakeParam();
  connections: unknown[] = [];
  startedAt: number[] = [];
  stoppedAt: number[] = [];
  connect(destination: unknown): void {
    this.connections.push(destination);
  }
  start(time = 0): void {
    this.startedAt.push(time);
  }
  stop(time = 0): void {
    this.stoppedAt.push(time);
  }
}

class FakeFilter {
  type = "lowpass";
  frequency = new FakeParam();
  connections: unknown[] = [];
  connect(destination: unknown): void {
    this.connections.push(destination);
  }
}

class FakeBufferSource {
  buffer: unknown = null;
  connections: unknown[] = [];
  startedAt: number[] = [];
  connect(destination: unknown): void {
    this.connections.push(destination);
  }
  start(time = 0): void {
    this.startedAt.push(time);
  }
  stop(): void {}
}

class FakeBuffer {
  data = new Float32Array(1024);
  getChannelData(): Float32Array {
    return this.data;
  }
}

function makeFakeContextClass() {
  const instances: FakeContext[] = [];
  class FakeContext {
    currentTime = 0;
    destination = { kind: "destination" };
    state = "running";
    sampleRate = 44100;
    gains: FakeGain[] = [];
    oscillators: FakeOscillator[] = [];
    sources: FakeBufferSource[] = [];
    filters: FakeFilter[] = [];
    resume = vi.fn(async () => {});
    close = vi.fn(async () => {});
    constructor() {
      instances.push(this);
    }
    createGain(): FakeGain {
      const gain = new FakeGain();
      this.gains.push(gain);
      return gain;
    }
    createOscillator(): FakeOscillator {
      const osc = new FakeOscillator();
      this.oscillators.push(osc);
      return osc;
    }
    createBufferSource(): FakeBufferSource {
      const source = new FakeBufferSource();
      this.sources.push(source);
      return source;
    }
    createBuffer(): FakeBuffer {
      return new FakeBuffer();
    }
    createBiquadFilter(): FakeFilter {
      const filter = new FakeFilter();
      this.filters.push(filter);
      return filter;
    }
  }
  return { FakeContext, instances };
}

type FakeContext = InstanceType<ReturnType<typeof makeFakeContextClass>["FakeContext"]>;

class FakeUtterance {
  rate = 1;
  pitch = 1;
  volume = 1;
  constructor(public text: string) {}
}

function makeFakeSpeech() {
  const spoken: FakeUtterance[] = [];
  const synth = {
    speak: (utterance: FakeUtterance) => {
      spoken.push(utterance);
    },
    cancel: vi.fn(() => {}),
  };
  return { synth, spoken, Utterance: FakeUtterance };
}

function makeFakeStorage(initial: Record<string, string> = {}) {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => {
      map.set(key, value);
    },
  };
}

interface Harness {
  audio: ReturnType<typeof createAudioSystem>;
  ctxClass: ReturnType<typeof makeFakeContextClass>;
  speech: ReturnType<typeof makeFakeSpeech>;
  storage: ReturnType<typeof makeFakeStorage>;
  tick: { current: (() => void) | null };
  nowRef: { value: number };
  deps: AudioDeps;
}

function makeHarness(
  overrides: Partial<AudioDeps> = {},
  storageInit: Record<string, string> = {},
): Harness {
  const ctxClass = makeFakeContextClass();
  const speech = makeFakeSpeech();
  const storage = makeFakeStorage(storageInit);
  const tick: Harness["tick"] = { current: null };
  const nowRef = { value: 10_000 };
  const deps: AudioDeps = {
    AudioContext: ctxClass.FakeContext,
    speechSynthesis: speech.synth,
    SpeechSynthesisUtterance: speech.Utterance,
    storage,
    setInterval: (callback: () => void) => {
      tick.current = callback;
      return 1;
    },
    clearInterval: () => {
      tick.current = null;
    },
    now: () => nowRef.value,
    ...overrides,
  };
  return { audio: createAudioSystem(deps), ctxClass, speech, storage, tick, nowRef, deps };
}

const spring: WorldEvent = { type: "spring", springId: "s1", x: 0, y: 0, velocity: 10 };
const deathSpikes: WorldEvent = {
  type: "death",
  cause: "spikes",
  x: 0,
  y: 0,
  deaths: 1,
  respawnX: 0,
  respawnY: 0,
};
const deathFall: WorldEvent = { ...deathSpikes, cause: "fall" };

// --- Tests -------------------------------------------------------------------

describe("lazy, idempotent unlock", () => {
  it("constructs no context at creation; exactly one across two unlocks", () => {
    const h = makeHarness();
    expect(h.ctxClass.instances).toHaveLength(0);
    expect(h.audio.getState().unlocked).toBe(false);
    expect(h.audio.getState().musicPlaying).toBe(false);
    h.audio.unlock();
    h.audio.unlock();
    expect(h.ctxClass.instances).toHaveLength(1);
    expect(h.audio.getState().unlocked).toBe(true);
    expect(h.audio.getState().musicPlaying).toBe(true);
    expect(h.audio.getState().musicState).toBe("running");
    expect(h.audio.events).toContain("music-start");
    h.audio.dispose();
  });

  it("defers context creation until a gesture is reported (#18)", () => {
    let activated = false;
    const h = makeHarness({ hasUserActivation: () => activated });
    h.audio.unlock();
    h.audio.unlock();
    expect(h.ctxClass.instances).toHaveLength(0);
    const pending = h.audio.getState();
    expect(pending.unlocked).toBe(false);
    expect(pending.unlockPending).toBe(true);
    expect(pending.musicPlaying).toBe(false);
    expect(pending.ctxState).toBe("idle");
    activated = true;
    h.audio.unlock();
    expect(h.ctxClass.instances).toHaveLength(1);
    const unlocked = h.audio.getState();
    expect(unlocked.unlocked).toBe(true);
    expect(unlocked.unlockPending).toBe(false);
    expect(unlocked.musicPlaying).toBe(true);
    h.audio.dispose();
  });

  it("clears unlockPending on dispose while awaiting a gesture", () => {
    let activated = false;
    const h = makeHarness({ hasUserActivation: () => activated });
    const seen: AudioSnapshot[] = [];
    h.audio.subscribe((snapshot) => seen.push(snapshot));
    h.audio.unlock();
    expect(h.audio.getState().unlockPending).toBe(true);
    expect(h.audio.getState().unlocked).toBe(false);
    expect(h.ctxClass.instances).toHaveLength(0);
    h.audio.dispose();
    expect(h.audio.getState().unlockPending).toBe(false);
    expect(seen.at(-1)?.unlockPending).toBe(false);
    activated = true;
    h.audio.unlock();
    expect(h.ctxClass.instances).toHaveLength(0);
    expect(h.audio.getState().unlocked).toBe(false);
    expect(h.audio.getState().unlockPending).toBe(false);
  });

  it("does not resume a suspended context without a gesture (#18)", () => {
    let activated = true;
    const h = makeHarness({ hasUserActivation: () => activated });
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    if (!ctx) throw new Error("context missing");
    ctx.resume.mockClear();
    ctx.state = "suspended";
    activated = false;
    h.audio.unlock();
    expect(ctx.resume).not.toHaveBeenCalled();
    activated = true;
    h.audio.unlock();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    h.audio.dispose();
  });

  it("logs SFX even with no context at all", () => {
    const h = makeHarness();
    h.audio.playBoing();
    expect(h.audio.events).toEqual(["boing"]);
    expect(h.ctxClass.instances).toHaveLength(0);
  });
});

describe("dispose (issue #34)", () => {
  it("resolves only after close() settles", async () => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    if (!ctx) throw new Error("context missing");
    let settled = false;
    let resolveClose: () => void = () => {};
    ctx.close.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          resolveClose = () => {
            settled = true;
            resolve();
          };
        }),
    );
    const done = h.audio.dispose();
    let doneSettled = false;
    void done.then(() => {
      doneSettled = true;
    });
    expect(ctx.close).toHaveBeenCalledTimes(1);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(settled).toBe(false);
    expect(doneSettled).toBe(false);
    resolveClose();
    await done;
    expect(settled).toBe(true);
    expect(doneSettled).toBe(true);
  });

  it("never rejects and leaks no unhandled rejection when close() rejects", async () => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    if (!ctx) throw new Error("context missing");
    ctx.close.mockRejectedValueOnce(new Error("close failed"));
    const leaked: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      leaked.push(reason);
    };
    process.on("unhandledRejection", onUnhandled);
    let done: Promise<void>;
    try {
      // Unawaited, as production fire-and-forget callers will invoke it.
      done = h.audio.dispose();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(leaked).toEqual([]);
    } finally {
      process.off("unhandledRejection", onUnhandled);
    }
    await expect(done!).resolves.toBeUndefined();
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });

  it("never rejects when close() throws synchronously, and disposal still applies", async () => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    if (!ctx) throw new Error("context missing");
    ctx.close.mockImplementationOnce(() => {
      throw new Error("close failed");
    });
    let done!: Promise<void>;
    expect(() => {
      done = h.audio.dispose();
    }).not.toThrow();
    await expect(done).resolves.toBeUndefined();
    h.audio.unlock();
    expect(h.ctxClass.instances).toHaveLength(1);
  });

  it("resolves with no context and with no close method", async () => {
    const neverUnlocked = makeHarness();
    await expect(neverUnlocked.audio.dispose()).resolves.toBeUndefined();

    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    if (!ctx) throw new Error("context missing");
    (ctx as unknown as { close: unknown }).close = undefined;
    await expect(h.audio.dispose()).resolves.toBeUndefined();
  });

  it("is idempotent: close() runs exactly once across repeated dispose()", async () => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    if (!ctx) throw new Error("context missing");
    await h.audio.dispose();
    await h.audio.dispose();
    expect(ctx.close).toHaveBeenCalledTimes(1);
  });
});

describe("distinct synthesized SFX", () => {
  it.each([
    ["playBoing", "boing"],
    ["playSplat", "splat"],
    ["playPop", "pop"],
    ["playDing", "ding"],
    ["playConfettiHiss", "confetti-hiss"],
  ] as const)("each %s pushes %s and schedules sound", (method, name) => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    const oscBefore = ctx.oscillators.length;
    const srcBefore = ctx.sources.length;
    h.audio[method]();
    expect(h.audio.events.at(-1)).toBe(name);
    expect(ctx.oscillators.length + ctx.sources.length).toBeGreaterThan(
      oscBefore + srcBefore,
    );
    h.audio.dispose();
  });

  it("boing's frequency envelope differs from ding's", () => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    const boingStart = ctx.oscillators.length;
    h.audio.playBoing();
    const boingFreqs = ctx.oscillators
      .slice(boingStart)
      .flatMap((osc) => [...osc.frequency.sets.map(([v]) => v), ...osc.frequency.exponentials.map(([v]) => v)]);
    const dingStart = ctx.oscillators.length;
    h.audio.playDing();
    const dingFreqs = ctx.oscillators
      .slice(dingStart)
      .flatMap((osc) => [...osc.frequency.sets.map(([v]) => v), ...osc.frequency.exponentials.map(([v]) => v)]);
    expect(boingFreqs).toContain(420);
    expect(dingFreqs).toContain(1318.5);
    expect(boingFreqs).not.toEqual(dingFreqs);
    h.audio.dispose();
  });
});

describe("world-event mapping", () => {
  it("spring -> boing + WHEE! bark", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.handleWorldEvent(spring);
    expect(h.audio.events).toContain("boing");
    expect(h.audio.events).toContain("bark");
    expect(h.audio.events).toContain("WHEE!");
    expect(h.speech.spoken.map((u) => u.text)).toContain("WHEE!");
    h.audio.dispose();
  });

  it("swap -> pop + SWAP! bark (spoken and logged)", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.handleWorldEvent({
      type: "swap",
      index: 0,
      triggerX: 0,
      x: 0,
      y: 0,
      count: 1,
    });
    expect(h.audio.events).toContain("pop");
    expect(h.audio.events).toContain("bark");
    expect(h.audio.events).toContain("SWAP!");
    expect(h.speech.spoken.map((u) => u.text)).toContain("SWAP!");
    h.audio.dispose();
  });

  it("spikes death -> splat + AGAIN! spoken", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.handleWorldEvent(deathSpikes);
    expect(h.audio.events).toContain("splat");
    expect(h.speech.spoken.map((u) => u.text)).toEqual(["AGAIN!"]);
    h.audio.dispose();
  });

  it("fall death -> NOOO! before AGAIN!", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.handleWorldEvent(deathFall);
    const texts = h.speech.spoken.map((u) => u.text);
    expect(texts).toEqual(["NOOO!", "AGAIN!"]);
    expect(h.audio.events.indexOf("NOOO!")).toBeLessThan(h.audio.events.indexOf("AGAIN!"));
    h.audio.dispose();
  });

  it("death triple (death+splat+respawn) fires exactly one splat and one AGAIN!", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.handleWorldEvent(deathSpikes);
    h.audio.handleWorldEvent({ type: "splat", cause: "spikes", x: 0, y: 0, deaths: 1 });
    h.audio.handleWorldEvent({ type: "respawn", x: 0, y: 0, cause: "spikes" });
    expect(h.audio.events.filter((e) => e === "splat")).toHaveLength(1);
    expect(h.speech.spoken.filter((u) => u.text === "AGAIN!")).toHaveLength(1);
    h.audio.dispose();
  });

  it("fall death with suppressDeathBark -> splat only", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.handleWorldEvent(deathFall, { suppressDeathBark: true });
    expect(h.audio.events).toContain("splat");
    expect(h.audio.events).not.toContain("NOOO!");
    expect(h.audio.events).not.toContain("AGAIN!");
    expect(h.audio.events).not.toContain("bark");
    expect(h.speech.spoken).toEqual([]);
    h.audio.dispose();
  });

  it("spikes death with suppressDeathBark -> splat only", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.handleWorldEvent(deathSpikes, { suppressDeathBark: true });
    expect(h.audio.events).toContain("splat");
    expect(h.audio.events).not.toContain("AGAIN!");
    expect(h.audio.events).not.toContain("bark");
    expect(h.speech.spoken).toEqual([]);
    h.audio.dispose();
  });

  it("suppressDeathBark does not affect non-death barks", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.handleWorldEvent(spring, { suppressDeathBark: true });
    expect(h.audio.events).toContain("boing");
    expect(h.speech.spoken.map((u) => u.text)).toContain("WHEE!");
    h.audio.dispose();
  });

  it("bot-routed fall death queues exactly one speech (the bot bark)", () => {
    const h = makeHarness();
    h.audio.unlock();
    const hop = createBotPartner("hop", { onBark: (t) => h.audio.bark(t) });
    // Mirror the main.ts co-op order: audio first (suppressed), then bot.
    h.audio.handleWorldEvent(deathFall, { suppressDeathBark: true });
    hop.handleWorldEvent(deathFall);
    expect(h.speech.spoken).toHaveLength(1);
    expect(["OUCH!", "SPLAT!", "MY BAD!"]).toContain(h.speech.spoken[0]?.text);
    expect(h.audio.events).toContain("splat");
    expect(h.audio.events).not.toContain("NOOO!");
    expect(h.audio.events).not.toContain("AGAIN!");
    h.audio.dispose();
  });

  it("checkpoint and crumble-fall -> pop; cannon -> confetti-hiss", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.handleWorldEvent({
      type: "checkpoint",
      checkpointId: "c1",
      index: 0,
      x: 0,
      y: 0,
      respawnX: 0,
      respawnY: 0,
    });
    h.audio.handleWorldEvent({ type: "crumble-fall", platformId: "p1", x: 0, y: 0 });
    h.audio.handleWorldEvent({
      type: "cannon",
      cannonId: "k1",
      x: 0,
      y: 0,
      angle: 0,
      volley: 1,
      count: 12,
    });
    expect(h.audio.events.filter((e) => e === "pop")).toHaveLength(2);
    expect(h.audio.events).toContain("confetti-hiss");
    h.audio.dispose();
  });

  it("splat-only event logs nothing new (dedupe)", () => {
    const h = makeHarness();
    h.audio.unlock();
    const before = [...h.audio.events];
    h.audio.handleWorldEvent({ type: "splat", cause: "fall", x: 0, y: 0, deaths: 1 });
    expect(h.audio.events).toEqual(before);
    h.audio.dispose();
  });
});

describe("mute / volume semantics", () => {
  it("masterGain follows volume, mute zeroes it, unmute restores it", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.setVolume(0.4);
    expect(h.audio.getState().masterGain).toBe(0.4);
    expect(h.audio.toggleMute()).toBe(true);
    expect(h.audio.getState().masterGain).toBe(0);
    expect(h.audio.getState().muted).toBe(true);
    expect(h.audio.toggleMute()).toBe(false);
    expect(h.audio.getState().masterGain).toBe(0.4);
    h.audio.dispose();
  });

  it("musicState is muted at volume 0 without muting, and running again when volume returns (#33)", () => {
    const h = makeHarness();
    h.audio.unlock();
    expect(h.audio.getState().musicState).toBe("running");
    h.audio.setVolume(0);
    const silent = h.audio.getState();
    expect(silent.volume).toBe(0);
    expect(silent.muted).toBe(false);
    expect(silent.masterGain).toBe(0);
    expect(silent.musicPlaying).toBe(true);
    expect(silent.musicState).toBe("muted");
    h.audio.setVolume(0.5);
    const restored = h.audio.getState();
    expect(restored.masterGain).toBe(0.5);
    expect(restored.musicState).toBe("running");
    h.audio.dispose();
  });

  it("stopped at volume 0 still reports muted, pinning zero-gain precedence over idle (#33)", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.setVolume(0);
    h.audio.stopMusic();
    const state = h.audio.getState();
    expect(state.musicPlaying).toBe(false);
    expect(state.muted).toBe(false);
    expect(state.volume).toBe(0);
    expect(state.masterGain).toBe(0);
    expect(state.musicState).toBe("muted");
    h.audio.dispose();
  });

  it("clamps volume and ignores NaN", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.setVolume(2);
    expect(h.audio.getState().volume).toBe(1);
    h.audio.setVolume(-1);
    expect(h.audio.getState().volume).toBe(0);
    h.audio.setVolume(Number.NaN);
    expect(h.audio.getState().volume).toBe(0);
    h.audio.dispose();
  });

  it("persists volume and muted; persisted mute starts silent and restores on unmute", () => {
    const h = makeHarness({}, { "tandem.audio.volume": "0.3", "tandem.audio.muted": "true" });
    expect(h.audio.getState().volume).toBe(0.3);
    expect(h.audio.getState().muted).toBe(true);
    h.audio.unlock();
    expect(h.audio.getState().masterGain).toBe(0);
    expect(h.audio.getState().musicState).toBe("muted");
    h.audio.setMuted(false);
    expect(h.audio.getState().masterGain).toBe(0.3);
    h.audio.setVolume(0.6);
    expect(h.storage.map.get("tandem.audio.volume")).toBe("0.6");
    expect(h.storage.map.get("tandem.audio.muted")).toBe("false");
    h.audio.dispose();
  });
});

describe("initialSettings (issue #8 v1 save)", () => {
  it("initialSettings win over legacy storage keys", () => {
    const h = makeHarness(
      { initialSettings: { volume: 0.3, muted: false } },
      { "tandem.audio.volume": "0.9", "tandem.audio.muted": "true" },
    );
    expect(h.audio.getState().volume).toBe(0.3);
    expect(h.audio.getState().muted).toBe(false);
    h.audio.dispose();
  });

  it("clamps initialSettings volume and falls back on non-finite", () => {
    const clamped = makeHarness({ initialSettings: { volume: 2, muted: true } });
    expect(clamped.audio.getState().volume).toBe(1);
    expect(clamped.audio.getState().muted).toBe(true);
    clamped.audio.dispose();
    const fallback = makeHarness({
      initialSettings: { volume: Number.NaN, muted: false },
    });
    expect(fallback.audio.getState().volume).toBe(0.8);
    fallback.audio.dispose();
  });
});

describe("unavailable audio never throws", () => {
  it("throwing context constructor -> unavailable, log still records", () => {
    const h = makeHarness({
      AudioContext: class {
        constructor() {
          throw new Error("no audio");
        }
      },
    });
    expect(() => h.audio.unlock()).not.toThrow();
    expect(h.audio.getState().available).toBe(false);
    expect(h.audio.getState().musicState).toBe("unavailable");
    expect(() => {
      h.audio.playBoing();
      h.audio.playSplat();
      h.audio.bark("AGAIN!");
      h.audio.setMuted(true);
      h.audio.setVolume(0.5);
    }).not.toThrow();
    expect(h.audio.events).toContain("boing");
    expect(h.audio.events).toContain("AGAIN!");
    h.audio.dispose();
  });

  it("missing context constructor -> unavailable without throwing", () => {
    const h = makeHarness({ AudioContext: undefined });
    expect(() => h.audio.unlock()).not.toThrow();
    expect(h.audio.getState().musicState).toBe("unavailable");
    h.audio.dispose();
  });

  it("throwing storage never throws", () => {
    const throwingStorage = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const h = makeHarness({ storage: throwingStorage });
    expect(() => {
      h.audio.setVolume(0.2);
      h.audio.toggleMute();
      h.audio.unlock();
      h.audio.playPop();
    }).not.toThrow();
    h.audio.dispose();
  });
});

describe("music scheduler", () => {
  it("melody spans the 32-step loop", () => {
    expect(MUSIC_MELODY).toHaveLength(32);
  });

  it("tick after a long gap resyncs instead of bursting missed notes in the past", () => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    const tick = h.tick.current;
    expect(tick).not.toBeNull();
    const before = ctx.oscillators.length;
    // Jump the clock far ahead (hidden tab / sleep): the tick must resync
    // nextNoteTime instead of scheduling every missed step in the past.
    ctx.currentTime = 30;
    tick!();
    const burst = ctx.oscillators.slice(before);
    expect(burst.length).toBeLessThan(32);
    expect(burst.every((osc) => osc.startedAt.every((t) => t >= 30))).toBe(true);
    // A second far-future tick behaves the same way.
    const mid = ctx.oscillators.length;
    ctx.currentTime = 60;
    tick!();
    const second = ctx.oscillators.slice(mid);
    expect(second.length).toBeLessThan(32);
    expect(second.every((osc) => osc.startedAt.every((t) => t >= 60))).toBe(true);
    h.audio.stopMusic();
    expect(h.audio.getState().musicPlaying).toBe(false);
    h.audio.dispose();
  });

  it("gradual ticks schedule bass/chord/melody notes and wrap the loop", () => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    const tick = h.tick.current;
    expect(tick).not.toBeNull();
    const eighth = 60 / 132 / 2;
    const before = ctx.oscillators.length;
    // Advance one eighth at a time for more than a full 32-step loop.
    for (let i = 0; i < 40; i++) {
      ctx.currentTime += eighth;
      const atTick = ctx.currentTime;
      const scheduledBefore = ctx.oscillators.length;
      tick!();
      const scheduled = ctx.oscillators.slice(scheduledBefore);
      expect(scheduled.every((osc) => osc.startedAt.every((t) => t >= atTick - eighth))).toBe(true);
    }
    expect(ctx.oscillators.length).toBeGreaterThan(before + 32);
    h.audio.dispose();
  });
});

describe("barks", () => {
  it("throttles the same text within 1000ms but always logs", () => {
    const h = makeHarness();
    h.audio.bark("AGAIN!");
    h.audio.bark("AGAIN!");
    expect(h.speech.spoken).toHaveLength(1);
    expect(h.audio.events.filter((e) => e === "AGAIN!")).toHaveLength(2);
    h.nowRef.value += 1001;
    h.audio.bark("AGAIN!");
    expect(h.speech.spoken).toHaveLength(2);
    expect(h.speech.spoken[0].rate).toBeCloseTo(1.1);
    expect(h.speech.spoken[0].pitch).toBeCloseTo(1.2);
    h.audio.dispose();
  });

  it("muted barks log but do not speak; unmuting restores speech", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.setVolume(0.4);
    h.audio.toggleMute();
    expect(h.audio.getState().masterGain).toBe(0);
    h.audio.bark("AGAIN!");
    expect(h.audio.events).toContain("AGAIN!");
    expect(h.speech.spoken).toHaveLength(0);
    h.audio.toggleMute();
    h.audio.bark("AGAIN!");
    expect(h.speech.spoken.map((u) => u.text)).toEqual(["AGAIN!"]);
    expect(h.speech.spoken[0].volume).toBeCloseTo(0.4);
    h.audio.dispose();
  });

  it("volume 0 barks log but do not speak", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.setVolume(0);
    h.audio.bark("WHEE!");
    expect(h.audio.events).toContain("WHEE!");
    expect(h.speech.spoken).toHaveLength(0);
    h.audio.dispose();
  });

  it("missing speech APIs are silent no-ops (log still records)", () => {
    const h = makeHarness({ speechSynthesis: undefined, SpeechSynthesisUtterance: undefined });
    expect(() => h.audio.bark("WHEE!")).not.toThrow();
    expect(h.audio.events).toContain("WHEE!");
    h.audio.dispose();
  });

  it("muting cancels queued speech exactly once (#32)", () => {
    const h = makeHarness();
    h.audio.unlock();
    h.audio.bark("WHEE!");
    expect(h.speech.spoken).toHaveLength(1);
    h.audio.setMuted(true);
    expect(h.speech.synth.cancel).toHaveBeenCalledTimes(1);
    expect(h.audio.getState().muted).toBe(true);
    expect(h.audio.getState().masterGain).toBe(0);
    h.audio.dispose();
  });

  it("toggleMute to mute cancels once; unmuting does not cancel again", () => {
    const h = makeHarness();
    h.audio.bark("WHEE!");
    expect(h.audio.toggleMute()).toBe(true);
    expect(h.speech.synth.cancel).toHaveBeenCalledTimes(1);
    expect(h.audio.toggleMute()).toBe(false);
    expect(h.speech.synth.cancel).toHaveBeenCalledTimes(1);
    h.audio.dispose();
  });

  it("setVolume(0) while unmuted cancels queued speech exactly once", () => {
    const h = makeHarness();
    h.audio.bark("WHEE!");
    h.audio.setVolume(0);
    expect(h.speech.synth.cancel).toHaveBeenCalledTimes(1);
    expect(h.audio.getState().volume).toBe(0);
    expect(h.audio.getState().masterGain).toBe(0);
    h.audio.dispose();
  });

  it("no spurious cancel when staying audible or already unmuted", () => {
    const h = makeHarness();
    h.audio.bark("WHEE!");
    h.audio.setVolume(0.5);
    h.audio.setMuted(false);
    expect(h.audio.getState().masterGain).toBe(0.5);
    expect(h.speech.synth.cancel).not.toHaveBeenCalled();
    h.audio.dispose();
  });

  it("cancel fires only on the audible->silent transition (#32)", () => {
    const h = makeHarness();
    h.audio.bark("WHEE!");
    h.audio.setMuted(true);
    expect(h.speech.synth.cancel).toHaveBeenCalledTimes(1);
    h.speech.synth.cancel.mockClear();
    h.audio.setMuted(true);
    h.audio.setVolume(0);
    // A bark while silent neither speaks nor needs cancelling: bark()'s
    // gain gate means nothing new can queue while gain is 0.
    h.nowRef.value += 1001;
    h.audio.bark("AGAIN!");
    expect(h.speech.spoken).toHaveLength(1);
    expect(h.speech.synth.cancel).not.toHaveBeenCalled();
    h.audio.dispose();
  });

  it("missing or throwing cancel is a silent no-op; mute/volume still apply", () => {
    const noCancel = makeHarness({
      speechSynthesis: { speak: () => {} },
    });
    expect(() => noCancel.audio.setMuted(true)).not.toThrow();
    expect(noCancel.audio.getState().muted).toBe(true);
    noCancel.audio.dispose();

    const throwing = makeHarness({
      speechSynthesis: {
        speak: () => {},
        cancel: () => {
          throw new Error("cancel broken");
        },
      },
    });
    expect(() => throwing.audio.setMuted(true)).not.toThrow();
    expect(throwing.audio.getState().muted).toBe(true);
    expect(throwing.audio.getState().masterGain).toBe(0);
    // Unmute first so the volume-0 path is again an audible->silent transition.
    throwing.audio.setMuted(false);
    expect(() => throwing.audio.setVolume(0)).not.toThrow();
    expect(throwing.audio.getState().volume).toBe(0);
    throwing.audio.dispose();
  });

  it("cancel resolves speechSynthesis at call time (replaced global is honored)", () => {
    const h = makeHarness({ speechSynthesis: undefined });
    const cancel = vi.fn(() => {});
    const globals = globalThis as { speechSynthesis?: unknown };
    globals.speechSynthesis = { speak: () => {}, cancel };
    try {
      h.audio.setMuted(true);
      expect(cancel).toHaveBeenCalledTimes(1);
    } finally {
      delete globals.speechSynthesis;
    }
    h.audio.dispose();
  });
});

// --- Controls ------------------------------------------------------------------

class FakeElement {
  textContent = "";
  value = "";
  blurCount = 0;
  attributes = new Map<string, string>();
  private listeners = new Map<string, (() => void)[]>();
  addEventListener(type: string, fn: () => void): void {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  removeEventListener(type: string, fn: () => void): void {
    this.listeners.set(
      type,
      (this.listeners.get(type) ?? []).filter((candidate) => candidate !== fn),
    );
  }
  setAttribute(name: string, value: string): void {
    this.attributes.set(name, value);
  }
  blur(): void {
    this.blurCount++;
  }
  dispatch(type: string): void {
    for (const fn of this.listeners.get(type) ?? []) fn();
  }
}

function makeFakeDoc(elements: Record<string, FakeElement>) {
  return {
    getElementById: (id: string) => elements[id] ?? null,
  } as unknown as Document;
}

describe("mountAudioControls", () => {
  it("click mutes, flips label, blurs; slider sets volume; external toggle syncs", () => {
    const h = makeHarness();
    const mute = new FakeElement();
    const volume = new FakeElement();
    const doc = makeFakeDoc({ "audio-mute": mute, "audio-volume": volume });
    mountAudioControls(h.audio, doc);
    expect(mute.textContent).toBe("Mute");
    expect(mute.attributes.get("aria-pressed")).toBe("false");

    mute.dispatch("click");
    expect(h.audio.getState().unlocked).toBe(true);
    expect(h.audio.getState().muted).toBe(true);
    expect(h.audio.getState().masterGain).toBe(0);
    expect(mute.textContent).toBe("Unmute");
    expect(mute.attributes.get("aria-pressed")).toBe("true");
    expect(mute.blurCount).toBe(1);

    // External (__tandem-style) toggle must sync the button via subscribe.
    h.audio.toggleMute();
    expect(mute.textContent).toBe("Mute");
    expect(mute.attributes.get("aria-pressed")).toBe("false");

    volume.value = "25";
    volume.dispatch("input");
    expect(h.audio.getState().volume).toBe(0.25);
    expect(h.audio.getState().masterGain).toBe(0.25);
    h.audio.dispose();
  });

  it("throws a clear error when controls are missing", () => {
    const h = makeHarness();
    expect(() => mountAudioControls(h.audio, makeFakeDoc({}))).toThrow(
      "audio element missing: #audio-mute",
    );
    h.audio.dispose();
  });
});

describe("synth-only gate (issue #17)", () => {
  it("snapshot reports synth-only and matches the gate constants", () => {
    const h = makeHarness();
    const snapshot = h.audio.getState();
    expect(snapshot.audioSource).toBe("synth-only");
    expect(snapshot.audioSource).toBe(AUDIO_SOURCE);
    expect(snapshot.synthOnly).toBe(true);
    expect(snapshot.synthOnly).toBe(BUNDLED_AUDIO_FILES.length === 0);
    expect(snapshot.bundledAudioAssets).toEqual([]);
    expect(snapshot.bundledAudioAssets).toEqual([...BUNDLED_AUDIO_FILES]);
    h.audio.dispose();
  });

  it("snapshot bundled assets are a copy, not the constant", () => {
    const h = makeHarness();
    h.audio.getState().bundledAudioAssets.push("bogus.mp3");
    expect(h.audio.getState().bundledAudioAssets).toEqual([]);
    expect(BUNDLED_AUDIO_FILES).toEqual([]);
    h.audio.dispose();
  });

  it("star world event logs ding and schedules sound", () => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    const before = ctx.oscillators.length + ctx.sources.length;
    expect(() =>
      h.audio.handleWorldEvent({ type: "star", starId: "s1", x: 0, y: 0, stars: 1 }),
    ).not.toThrow();
    expect(h.audio.events).toContain("ding");
    expect(ctx.oscillators.length + ctx.sources.length).toBeGreaterThan(before);
    h.audio.dispose();
  });

  it("missing-assets fallback: SFX and star still trigger, schedule, and never throw", () => {
    const h = makeHarness();
    h.audio.unlock();
    const ctx = h.ctxClass.instances[0];
    const scheduled = () => ctx.oscillators.length + ctx.sources.length;
    const cases: [string, () => void][] = [
      ["boing", () => h.audio.playBoing()],
      ["splat", () => h.audio.playSplat()],
      ["pop", () => h.audio.playPop()],
      [
        "ding",
        () =>
          h.audio.handleWorldEvent({
            type: "star",
            starId: "s1",
            x: 0,
            y: 0,
            stars: 1,
          }),
      ],
    ];
    for (const [name, trigger] of cases) {
      const before = scheduled();
      expect(() => trigger()).not.toThrow();
      expect(h.audio.events).toContain(name);
      expect(scheduled()).toBeGreaterThan(before);
    }
    h.audio.dispose();
  });
});
