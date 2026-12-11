/**
 * localStorage save schema v1 (issue #8, PRD §9/§10): stars, best times,
 * settings, unlocks under one versioned key. Sole owner of `tandem.v1`
 * storage access. Parsing is defensive per-field: a corrupt save must
 * never crash the game or wipe legitimately saved progress, and storage
 * failures are silent (no console errors). Storage text is authored
 * values only; nothing here ever reaches innerHTML.
 */

export const SAVE_KEY = "tandem.v1";
export const SAVE_ROOM_COUNT = 10;
export const SAVE_STAR_MAX = 3;
export const SAVE_DEFAULT_VOLUME = 0.8;

export interface SaveV1 {
  stars: number[]; // length 10, each 0..3
  bestTimes: (number | null)[]; // length 10
  settings: { volume: number; muted: boolean };
  unlocks: { mutators: boolean };
}

export interface SaveStorageLike {
  getItem: (key: string) => string | null;
  setItem: (key: string, value: string) => void;
}

export interface SaveStore {
  readonly hadSavedData: boolean;
  readonly hadCorruptData: boolean;
  get(): SaveV1;
  updateSettings(
    settings: { volume: number; muted: boolean },
    options?: { persist?: boolean },
  ): SaveV1;
  recordRoomClear(
    roomIndex: number,
    stars: number,
    timeSeconds: number,
    options?: { mutatorRun?: boolean },
  ): SaveV1;
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function createFreshSave(): SaveV1 {
  return {
    stars: new Array<number>(SAVE_ROOM_COUNT).fill(0),
    bestTimes: new Array<number | null>(SAVE_ROOM_COUNT).fill(null),
    settings: { volume: SAVE_DEFAULT_VOLUME, muted: false },
    unlocks: { mutators: false },
  };
}

/**
 * Campaign completion is derived, never stored on its own: clearing
 * the finale (room index 9 — stars earned or a best time recorded)
 * completes the campaign via the map unlock chain, which unlocks the
 * party mutators. Defensive like `isRoomUnlocked` in ui/map.ts.
 */
export function isCampaignComplete(
  save: Pick<SaveV1, "stars" | "bestTimes">,
): boolean {
  const finaleStars = save?.stars?.[SAVE_ROOM_COUNT - 1];
  if (
    typeof finaleStars === "number" &&
    Number.isFinite(finaleStars) &&
    finaleStars > 0
  ) {
    return true;
  }
  const finaleTime = save?.bestTimes?.[SAVE_ROOM_COUNT - 1];
  return typeof finaleTime === "number" && Number.isFinite(finaleTime);
}

function sanitizeStars(candidate: unknown): number[] {
  const source = Array.isArray(candidate) ? candidate : [];
  const stars: number[] = [];
  for (let i = 0; i < SAVE_ROOM_COUNT; i++) {
    const entry = source[i];
    stars.push(
      typeof entry === "number" && Number.isFinite(entry)
        ? clamp(Math.round(entry), 0, SAVE_STAR_MAX)
        : 0,
    );
  }
  return stars;
}

function sanitizeBestTimes(candidate: unknown): (number | null)[] {
  const source = Array.isArray(candidate) ? candidate : [];
  const bestTimes: (number | null)[] = [];
  for (let i = 0; i < SAVE_ROOM_COUNT; i++) {
    const entry = source[i];
    bestTimes.push(
      typeof entry === "number" && Number.isFinite(entry) && entry >= 0 ? entry : null,
    );
  }
  return bestTimes;
}

/**
 * Per-field sanitization: valid fields survive a partially corrupt save;
 * only an unparseable/non-object root yields a completely fresh save.
 * Unknown fields are dropped and output key order is fixed so
 * JSON.stringify emits exactly the issue's shape (no `version` field —
 * the version lives in the key).
 */
export function sanitizeSave(candidate: unknown): SaveV1 {
  if (!isPlainRecord(candidate)) return createFreshSave();

  const rawSettings = isPlainRecord(candidate.settings) ? candidate.settings : {};
  const rawUnlocks = isPlainRecord(candidate.unlocks) ? candidate.unlocks : {};

  const rawVolume = rawSettings.volume;
  const volume =
    typeof rawVolume === "number" && Number.isFinite(rawVolume)
      ? clamp(rawVolume, 0, 1)
      : SAVE_DEFAULT_VOLUME;

  const stars = sanitizeStars(candidate.stars);
  const bestTimes = sanitizeBestTimes(candidate.bestTimes);

  return {
    stars,
    bestTimes,
    settings: {
      volume,
      muted: rawSettings.muted === true,
    },
    unlocks: {
      // Stored flag wins, and a completed campaign derives it (#16) so
      // a save seeded with finale progress reloads with mutators open.
      mutators:
        rawUnlocks.mutators === true || isCampaignComplete({ stars, bestTimes }),
    },
  };
}

function cloneSave(save: SaveV1): SaveV1 {
  return {
    stars: [...save.stars],
    bestTimes: [...save.bestTimes],
    settings: { volume: save.settings.volume, muted: save.settings.muted },
    unlocks: { mutators: save.unlocks.mutators },
  };
}

function resolveDefaultStorage(): SaveStorageLike | null {
  try {
    const candidate = (globalThis as { localStorage?: SaveStorageLike }).localStorage;
    return candidate ?? null;
  } catch {
    return null;
  }
}

function resolveStorage(storage?: SaveStorageLike | null): SaveStorageLike | null {
  if (storage !== undefined) return storage;
  return resolveDefaultStorage();
}

export function loadSave(storage?: SaveStorageLike | null): SaveV1 {
  const resolved = resolveStorage(storage);
  if (!resolved) return createFreshSave();
  let raw: string | null = null;
  try {
    raw = resolved.getItem(SAVE_KEY);
  } catch {
    return createFreshSave();
  }
  if (raw === null) return createFreshSave();
  try {
    return sanitizeSave(JSON.parse(raw) as unknown);
  } catch {
    return createFreshSave();
  }
}

/** Sanitizes before writing; returns false on absent/throwing storage. */
export function persistSave(save: SaveV1, storage?: SaveStorageLike | null): boolean {
  const resolved = resolveStorage(storage);
  if (!resolved) return false;
  try {
    resolved.setItem(SAVE_KEY, JSON.stringify(sanitizeSave(save)));
    return true;
  } catch {
    return false;
  }
}

export function createSaveStore(storage?: SaveStorageLike | null): SaveStore {
  const resolved = resolveStorage(storage);

  // Read once; never write at boot (a valid fresh save appears on the
  // next genuine write) — with one exception (#16): a parseable save
  // whose finale progress derives the mutator unlock while the stored
  // flag is not true is persisted once, sanitized, so the derived
  // `unlocks.mutators: true` is what a reload reads from tandem.v1.
  // Fresh and corrupt saves still write nothing at boot. Three
  // states: hadSavedData only when a parseable plain-object v1 was
  // stored; hadCorruptData only when a v1 value was present but
  // unusable (unparseable or a non-object root) — a corrupt save
  // resets to fresh defaults (PRD §9) rather than adopting any
  // legacy snapshot; both false when absent (or storage unavailable/
  // throwing), the only case where legacy migration applies.
  let hadSavedData = false;
  let hadCorruptData = false;
  let needsDerivedUnlockPersist = false;
  let current: SaveV1 = createFreshSave();
  if (resolved) {
    let raw: string | null = null;
    try {
      raw = resolved.getItem(SAVE_KEY);
    } catch {
      raw = null;
    }
    if (raw !== null) {
      try {
        const parsed = JSON.parse(raw) as unknown;
        if (isPlainRecord(parsed)) {
          hadSavedData = true;
          current = sanitizeSave(parsed);
          const rawUnlocks = isPlainRecord(parsed.unlocks)
            ? parsed.unlocks
            : {};
          if (current.unlocks.mutators && rawUnlocks.mutators !== true) {
            needsDerivedUnlockPersist = true;
          }
        } else {
          hadCorruptData = true;
        }
      } catch {
        // Corrupt JSON: keep the fresh in-memory save.
        hadCorruptData = true;
      }
    }
  }

  const persist = (): void => {
    persistSave(current, resolved);
  };

  if (needsDerivedUnlockPersist) persist();

  return {
    hadSavedData,
    hadCorruptData,
    get(): SaveV1 {
      return cloneSave(current);
    },
    updateSettings(
      settings: { volume: number; muted: boolean },
      options?: { persist?: boolean },
    ): SaveV1 {
      const sanitized = sanitizeSave({
        stars: current.stars,
        bestTimes: current.bestTimes,
        settings,
        unlocks: current.unlocks,
      });
      current = sanitized;
      if (options?.persist !== false) persist();
      return cloneSave(current);
    },
    recordRoomClear(
      roomIndex: number,
      stars: number,
      timeSeconds: number,
      options?: { mutatorRun?: boolean },
    ): SaveV1 {
      // Mutator runs are local flavour (#16): they must never overwrite
      // saved stars/best times or trigger the unlock side-effect.
      if (options?.mutatorRun === true) return cloneSave(current);
      if (
        Number.isInteger(roomIndex) &&
        roomIndex >= 0 &&
        roomIndex < SAVE_ROOM_COUNT
      ) {
        const earned =
          typeof stars === "number" && Number.isFinite(stars)
            ? clamp(Math.round(stars), 0, SAVE_STAR_MAX)
            : 0;
        if (earned > current.stars[roomIndex]) current.stars[roomIndex] = earned;
        if (
          typeof timeSeconds === "number" &&
          Number.isFinite(timeSeconds) &&
          timeSeconds >= 0
        ) {
          const existing = current.bestTimes[roomIndex];
          if (existing === null || timeSeconds < existing) {
            current.bestTimes[roomIndex] = timeSeconds;
          }
        }
        if (roomIndex === SAVE_ROOM_COUNT - 1 || isCampaignComplete(current)) {
          current.unlocks.mutators = true;
        }
        persist();
      }
      return cloneSave(current);
    },
  };
}
