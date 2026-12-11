import { describe, expect, it } from "vitest";
import {
  SAVE_KEY,
  createFreshSave,
  createSaveStore,
  isCampaignComplete,
  loadSave,
  persistSave,
  sanitizeSave,
  type SaveStorageLike,
} from "./save";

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

function seededSave(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    stars: [2, 0, 0, 0, 0, 0, 0, 0, 0, 0],
    bestTimes: [42, null, null, null, null, null, null, null, null, null],
    settings: { volume: 0.3, muted: false },
    unlocks: { mutators: true },
    ...overrides,
  });
}

describe("save key and fresh shape", () => {
  it("key string is exactly tandem.v1 and writes land only under it", () => {
    expect(SAVE_KEY).toBe("tandem.v1");
    const storage = makeFakeStorage();
    const store = createSaveStore(storage);
    store.updateSettings({ volume: 0.5, muted: true });
    expect([...storage.map.keys()]).toEqual(["tandem.v1"]);
  });

  it("fresh/missing storage yields defaults with exact keys and lengths 10/10", () => {
    const save = loadSave(makeFakeStorage());
    expect(Object.keys(save)).toEqual(["stars", "bestTimes", "settings", "unlocks"]);
    expect(save.stars).toHaveLength(10);
    expect(save.stars).toEqual(new Array(10).fill(0));
    expect(save.bestTimes).toHaveLength(10);
    expect(save.bestTimes).toEqual(new Array(10).fill(null));
    expect(typeof save.settings.volume).toBe("number");
    expect(save.settings.volume).toBe(0.8);
    expect(save.settings.muted).toBe(false);
    expect(typeof save.unlocks.mutators).toBe("boolean");
    expect(save.unlocks.mutators).toBe(false);
  });

  it("two fresh saves have independent arrays", () => {
    const a = createFreshSave();
    const b = createFreshSave();
    a.stars[0] = 3;
    a.settings.volume = 0.1;
    expect(b.stars[0]).toBe(0);
    expect(b.settings.volume).toBe(0.8);
  });

  it("get() returns a deep copy", () => {
    const store = createSaveStore(makeFakeStorage());
    const snapshot = store.get();
    snapshot.stars[0] = 3;
    snapshot.settings.volume = 0;
    expect(store.get().stars[0]).toBe(0);
    expect(store.get().settings.volume).toBe(0.8);
  });
});

describe("corrupt data never crashes", () => {
  it("{invalid json -> fresh without throwing, next write produces valid tandem.v1", () => {
    const storage = makeFakeStorage({ "tandem.v1": "{invalid json" });
    let store!: ReturnType<typeof createSaveStore>;
    expect(() => {
      store = createSaveStore(storage);
    }).not.toThrow();
    expect(store.hadSavedData).toBe(false);
    expect(store.get().stars).toEqual(new Array(10).fill(0));
    // Load must not write at boot.
    expect(storage.map.get("tandem.v1")).toBe("{invalid json");
    store.updateSettings({ volume: 0.3, muted: false });
    const parsed = JSON.parse(storage.map.get("tandem.v1")!);
    expect(parsed.stars).toHaveLength(10);
    expect(parsed.bestTimes).toHaveLength(10);
    expect(parsed.settings.volume).toBe(0.3);
    expect(typeof parsed.unlocks.mutators).toBe("boolean");
  });

  it.each(["null", "42", '"x"', "[]", "true"])(
    "non-object JSON %s -> fresh save",
    (raw) => {
      expect(sanitizeSave(JSON.parse(raw))).toEqual(createFreshSave());
      expect(loadSave(makeFakeStorage({ "tandem.v1": raw }))).toEqual(
        createFreshSave(),
      );
    },
  );

  it("null/undefined/primitive candidates -> fresh save", () => {
    expect(sanitizeSave(null)).toEqual(createFreshSave());
    expect(sanitizeSave(undefined)).toEqual(createFreshSave());
    expect(sanitizeSave(42)).toEqual(createFreshSave());
    expect(sanitizeSave("tandem")).toEqual(createFreshSave());
  });
});

describe("absent vs corrupt v1 (#36)", () => {
  it("absent key -> neither flag, fresh settings", () => {
    const store = createSaveStore(makeFakeStorage());
    expect(store.hadSavedData).toBe(false);
    expect(store.hadCorruptData).toBe(false);
    expect(store.get().settings).toEqual({ volume: 0.8, muted: false });
  });

  it("unparseable v1 -> corrupt only, fresh save, no boot write", () => {
    const storage = makeFakeStorage({ "tandem.v1": "{invalid json" });
    const store = createSaveStore(storage);
    expect(store.hadSavedData).toBe(false);
    expect(store.hadCorruptData).toBe(true);
    expect(store.get()).toEqual(createFreshSave());
    expect(storage.map.get("tandem.v1")).toBe("{invalid json");
  });

  it.each(["null", "42", '"x"', "[]", "true", ""])(
    "non-object/unparseable root %j -> corrupt only, fresh save",
    (raw) => {
      const store = createSaveStore(makeFakeStorage({ "tandem.v1": raw }));
      expect(store.hadSavedData).toBe(false);
      expect(store.hadCorruptData).toBe(true);
      expect(store.get()).toEqual(createFreshSave());
    },
  );

  it("plain-object partially corrupt save -> saved, not corrupt; fields sanitized", () => {
    const storage = makeFakeStorage({
      "tandem.v1": JSON.stringify({
        stars: [2, 1, 0, 0, 0, 0, 0, 0, 0, 0],
        bestTimes: [42, null, null, null, null, null, null, null, null, null],
        settings: { volume: "bad", muted: false },
        unlocks: { mutators: false },
      }),
    });
    const store = createSaveStore(storage);
    expect(store.hadSavedData).toBe(true);
    expect(store.hadCorruptData).toBe(false);
    expect(store.get().stars.slice(0, 2)).toEqual([2, 1]);
    expect(store.get().bestTimes[0]).toBe(42);
    expect(store.get().settings.volume).toBe(0.8);
  });

  it("valid seeded save -> saved, not corrupt", () => {
    const store = createSaveStore(makeFakeStorage({ "tandem.v1": seededSave() }));
    expect(store.hadSavedData).toBe(true);
    expect(store.hadCorruptData).toBe(false);
  });

  it("throwing storage and null storage -> neither flag (absent)", () => {
    const throwing: SaveStorageLike = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const fromThrowing = createSaveStore(throwing);
    expect(fromThrowing.hadSavedData).toBe(false);
    expect(fromThrowing.hadCorruptData).toBe(false);
    const fromNull = createSaveStore(null);
    expect(fromNull.hadSavedData).toBe(false);
    expect(fromNull.hadCorruptData).toBe(false);
  });

  it("corrupt store recovers on next genuine write as a valid save", () => {
    const storage = makeFakeStorage({ "tandem.v1": "{invalid json" });
    const store = createSaveStore(storage);
    expect(store.hadCorruptData).toBe(true);
    store.updateSettings({ volume: 0.3, muted: false });
    const parsed = JSON.parse(storage.map.get("tandem.v1")!);
    expect(parsed.settings).toEqual({ volume: 0.3, muted: false });
    const second = createSaveStore(storage);
    expect(second.hadSavedData).toBe(true);
    expect(second.hadCorruptData).toBe(false);
    expect(second.get().settings.volume).toBe(0.3);
  });
});

describe("per-field sanitization", () => {
  it("short stars padded, long truncated", () => {
    expect(sanitizeSave({ stars: [1, 2] }).stars).toEqual([1, 2, 0, 0, 0, 0, 0, 0, 0, 0]);
    const long = sanitizeSave({ stars: new Array(15).fill(1) });
    expect(long.stars).toHaveLength(10);
    expect(long.stars).toEqual(new Array(10).fill(1));
  });

  it("string/negative/over-max star entries clamped or zeroed", () => {
    expect(sanitizeSave({ stars: ["2", -1, 99, 2.6, Number.NaN] }).stars.slice(0, 5)).toEqual([
      0, 0, 3, 3, 0,
    ]);
  });

  it("bestTimes negative/string entries become null, valid kept", () => {
    const save = sanitizeSave({ bestTimes: [12.5, -1, "9", 0] });
    expect(save.bestTimes.slice(0, 4)).toEqual([12.5, null, null, 0]);
    expect(save.bestTimes).toHaveLength(10);
  });

  it("volume: numeric string not coerced, out-of-range clamped", () => {
    expect(sanitizeSave({ settings: { volume: "0.3" } }).settings.volume).toBe(0.8);
    expect(sanitizeSave({ settings: { volume: 2 } }).settings.volume).toBe(1);
    expect(sanitizeSave({ settings: { volume: -1 } }).settings.volume).toBe(0);
    expect(sanitizeSave({ settings: { volume: 0.3 } }).settings.volume).toBe(0.3);
  });

  it("muted/mutators require strict true; missing unlocks -> false; extra fields dropped", () => {
    const save = sanitizeSave({
      settings: { volume: 0.5, muted: "true" },
      extra: "drop me",
    }) as unknown as Record<string, unknown>;
    expect(save.settings).toEqual({ volume: 0.5, muted: false });
    expect(save.unlocks).toEqual({ mutators: false });
    expect("extra" in save).toBe(false);
    expect(sanitizeSave({ unlocks: { mutators: true } }).unlocks.mutators).toBe(true);
    expect(sanitizeSave({ unlocks: { mutators: 1 } }).unlocks.mutators).toBe(false);
  });

  it("partially corrupt save preserves valid earned stars", () => {
    const save = sanitizeSave({
      stars: [2, 1],
      bestTimes: [42],
      settings: { volume: "bad", muted: false },
    });
    expect(save.stars.slice(0, 2)).toEqual([2, 1]);
    expect(save.bestTimes[0]).toBe(42);
    expect(save.settings.volume).toBe(0.8);
  });
});

describe("round-trip and store writes", () => {
  it("valid seeded save round-trips through a second store unchanged", () => {
    const storage = makeFakeStorage({ "tandem.v1": seededSave() });
    const first = createSaveStore(storage);
    expect(first.hadSavedData).toBe(true);
    expect(first.get().stars[0]).toBe(2);
    expect(first.get().bestTimes[0]).toBe(42);
    expect(first.get().settings).toEqual({ volume: 0.3, muted: false });
    expect(first.get().unlocks.mutators).toBe(true);
    first.updateSettings({ volume: 0.3, muted: false });
    const second = createSaveStore(storage);
    expect(second.get()).toEqual(first.get());
    expect(JSON.parse(storage.map.get("tandem.v1")!)).toEqual(first.get());
  });

  it("updateSettings on a seeded store preserves seeded stars/bestTimes", () => {
    const storage = makeFakeStorage({ "tandem.v1": seededSave() });
    const store = createSaveStore(storage);
    store.updateSettings({ volume: 0.9, muted: true });
    const parsed = JSON.parse(storage.map.get("tandem.v1")!);
    expect(parsed.stars[0]).toBe(2);
    expect(parsed.bestTimes[0]).toBe(42);
    expect(parsed.settings).toEqual({ volume: 0.9, muted: true });
    expect(parsed.unlocks.mutators).toBe(true);
  });

  it("updateSettings with persist:false does not write", () => {
    const storage = makeFakeStorage();
    const store = createSaveStore(storage);
    store.updateSettings({ volume: 0.4, muted: false }, { persist: false });
    expect(storage.map.has("tandem.v1")).toBe(false);
    expect(store.get().settings.volume).toBe(0.4);
  });

  it("persistSave sanitizes and returns success; loadSave reads it back", () => {
    const storage = makeFakeStorage();
    const dirty = {
      stars: [9],
      bestTimes: [],
      settings: { volume: 5, muted: true },
      unlocks: { mutators: false },
    } as unknown as ReturnType<typeof createFreshSave>;
    expect(persistSave(dirty, storage)).toBe(true);
    const loaded = loadSave(storage);
    expect(loaded.stars[0]).toBe(3);
    expect(loaded.settings.volume).toBe(1);
  });
});

describe("recordRoomClear", () => {
  it("keeps max stars and min positive time, persists to storage", () => {
    const storage = makeFakeStorage({ "tandem.v1": seededSave() });
    const store = createSaveStore(storage);
    // Lower stars / slower time must not regress saved progress.
    store.recordRoomClear(0, 1, 99);
    let parsed = JSON.parse(storage.map.get("tandem.v1")!);
    expect(parsed.stars[0]).toBe(2);
    expect(parsed.bestTimes[0]).toBe(42);
    // Better stars/time replace.
    store.recordRoomClear(0, 3, 30);
    parsed = JSON.parse(storage.map.get("tandem.v1")!);
    expect(parsed.stars[0]).toBe(3);
    expect(parsed.bestTimes[0]).toBe(30);
    // A fresh room gets its first entry.
    store.recordRoomClear(1, 1, 12.5);
    parsed = JSON.parse(storage.map.get("tandem.v1")!);
    expect(parsed.stars[1]).toBe(1);
    expect(parsed.bestTimes[1]).toBe(12.5);
  });

  it("out-of-range index is a no-op without writing", () => {
    const storage = makeFakeStorage();
    const store = createSaveStore(storage);
    store.recordRoomClear(10, 3, 1);
    store.recordRoomClear(-1, 3, 1);
    store.recordRoomClear(1.5, 3, 1);
    expect(storage.map.has("tandem.v1")).toBe(false);
    expect(store.get().stars).toEqual(new Array(10).fill(0));
  });

  it("invalid time does not store a best time but still saves stars, and vice versa", () => {
    const storage = makeFakeStorage();
    const store = createSaveStore(storage);
    store.recordRoomClear(2, 2, Number.NaN);
    expect(store.get().stars[2]).toBe(2);
    expect(store.get().bestTimes[2]).toBe(null);
    store.recordRoomClear(2, 0, 15);
    expect(store.get().stars[2]).toBe(2);
    expect(store.get().bestTimes[2]).toBe(15);
  });
});

describe("campaign-complete mutator derivation (#16)", () => {
  const emptyTimes = () => new Array(10).fill(null);

  it("finale best time recorded derives mutators true in sanitizeSave", () => {
    const bestTimes = emptyTimes();
    bestTimes[9] = 123.4;
    const save = sanitizeSave({ bestTimes, unlocks: { mutators: false } });
    expect(save.unlocks.mutators).toBe(true);
    expect(isCampaignComplete(save)).toBe(true);
  });

  it("finale stars > 0 derives mutators true in sanitizeSave", () => {
    const stars = new Array(10).fill(0);
    stars[9] = 2;
    const save = sanitizeSave({ stars });
    expect(save.unlocks.mutators).toBe(true);
    expect(isCampaignComplete(save)).toBe(true);
  });

  it("only room 1 cleared does not derive mutators", () => {
    const stars = new Array(10).fill(0);
    stars[0] = 3;
    const bestTimes = emptyTimes();
    bestTimes[0] = 42;
    const save = sanitizeSave({ stars, bestTimes });
    expect(save.unlocks.mutators).toBe(false);
    expect(isCampaignComplete(save)).toBe(false);
    expect(isCampaignComplete(createFreshSave())).toBe(false);
  });

  it("boot-rewrites a seeded completed save whose stored flag is false", () => {
    const bestTimes = emptyTimes();
    bestTimes[0] = 42;
    bestTimes[9] = 300;
    const stars = new Array(10).fill(0);
    stars[0] = 2;
    stars[9] = 1;
    const storage = makeFakeStorage({
      "tandem.v1": JSON.stringify({
        stars,
        bestTimes,
        settings: { volume: 0.3, muted: true },
        unlocks: { mutators: false },
      }),
    });
    const store = createSaveStore(storage);
    expect(store.get().unlocks.mutators).toBe(true);
    const raw = JSON.parse(storage.map.get("tandem.v1")!);
    expect(raw.unlocks.mutators).toBe(true);
    expect(raw.stars).toEqual(stars);
    expect(raw.bestTimes).toEqual(bestTimes);
    expect(raw.settings).toEqual({ volume: 0.3, muted: true });
    expect(createSaveStore(storage).get().unlocks.mutators).toBe(true);
  });

  it("recordRoomClear on the finale persists unlocks.mutators true", () => {
    const storage = makeFakeStorage();
    const store = createSaveStore(storage);
    store.recordRoomClear(9, 3, 200);
    expect(store.get().unlocks.mutators).toBe(true);
    expect(JSON.parse(storage.map.get("tandem.v1")!).unlocks.mutators).toBe(true);
    expect(createSaveStore(storage).get().unlocks.mutators).toBe(true);
  });
});

describe("mutator runs never overwrite saved progress (#16)", () => {
  it("mutatorRun leaves stars/bestTimes and raw storage unchanged (room 1)", () => {
    const storage = makeFakeStorage({ "tandem.v1": seededSave() });
    const store = createSaveStore(storage);
    const rawBefore = storage.map.get("tandem.v1");
    const result = store.recordRoomClear(0, 3, 1, { mutatorRun: true });
    expect(result.stars[0]).toBe(2);
    expect(result.bestTimes[0]).toBe(42);
    expect(store.get().stars[0]).toBe(2);
    expect(store.get().bestTimes[0]).toBe(42);
    expect(storage.map.get("tandem.v1")).toBe(rawBefore);
  });

  it("mutatorRun on the finale has no unlock side-effect and writes nothing", () => {
    const storage = makeFakeStorage();
    const store = createSaveStore(storage);
    store.recordRoomClear(9, 3, 10, { mutatorRun: true });
    expect(store.get().stars[9]).toBe(0);
    expect(store.get().bestTimes[9]).toBe(null);
    expect(store.get().unlocks.mutators).toBe(false);
    expect(storage.map.has("tandem.v1")).toBe(false);
  });
});

describe("throwing / absent storage never throws", () => {
  const throwing: SaveStorageLike = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };

  it("throwing getItem/setItem storage", () => {
    expect(() => {
      const store = createSaveStore(throwing);
      store.updateSettings({ volume: 0.2, muted: true });
      store.recordRoomClear(0, 3, 10);
      loadSave(throwing);
      persistSave(createFreshSave(), throwing);
    }).not.toThrow();
    const store = createSaveStore(throwing);
    expect(store.get()).toEqual(createFreshSave());
    // In-memory updates still apply even though persistence failed.
    store.updateSettings({ volume: 0.2, muted: true });
    expect(store.get().settings).toEqual({ volume: 0.2, muted: true });
  });

  it("createSaveStore(null) works in-memory", () => {
    const store = createSaveStore(null);
    expect(store.hadSavedData).toBe(false);
    store.updateSettings({ volume: 0.3, muted: false });
    store.recordRoomClear(0, 2, 20);
    expect(store.get().settings.volume).toBe(0.3);
    expect(store.get().stars[0]).toBe(2);
    expect(loadSave(null)).toEqual(createFreshSave());
    expect(persistSave(createFreshSave(), null)).toBe(false);
  });
});
