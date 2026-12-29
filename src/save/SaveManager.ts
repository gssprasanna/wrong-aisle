import { DEFAULT_SETTINGS, ENDING_IDS, type EndingId, type GameSettings, type SaveData } from "../game/contracts";

const KEY = "wrong-aisle.save.v1";
const ENDINGS: readonly EndingId[] = ENDING_IDS;

/** Ranges from contracts.ts. */
const RANGES = {
  masterVolume: [0, 1],
  mouseSensitivity: [0.2, 2],
  fov: [60, 90],
  brightness: [0.6, 1.6],
} as const;

function clampNum(v: unknown, key: keyof typeof RANGES): number {
  const [lo, hi] = RANGES[key];
  return typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : DEFAULT_SETTINGS[key];
}

/** SaveData plus fields added later. Old saves lack them and load with the default, so the version stays 1. */
export type StoredSave = SaveData & { seenHowTo: boolean };

/** Turn any value into valid settings; bad fields fall back to the default. */
export function sanitizeSettings(raw: unknown): GameSettings {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return {
    masterVolume: clampNum(o.masterVolume, "masterVolume"),
    mouseSensitivity: clampNum(o.mouseSensitivity, "mouseSensitivity"),
    fov: clampNum(o.fov, "fov"),
    brightness: clampNum(o.brightness, "brightness"),
    effects: typeof o.effects === "boolean" ? o.effects : DEFAULT_SETTINGS.effects,
  };
}

/** Turn any parsed JSON into valid SaveData. Wrong version or shape gives defaults. */
export function sanitizeSave(raw: unknown): StoredSave {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : null;
  if (!o || o.version !== 1) return { version: 1, settings: { ...DEFAULT_SETTINGS }, endingsFound: [], seenHowTo: false };
  const found = Array.isArray(o.endingsFound) ? o.endingsFound : [];
  return {
    version: 1,
    settings: sanitizeSettings(o.settings),
    endingsFound: ENDINGS.filter((e) => found.includes(e)),
    seenHowTo: o.seenHowTo === true,
  };
}

function defaultStorage(): Storage | null {
  try {
    return globalThis.localStorage ?? null; // the getter itself throws when blocked
  } catch {
    return null;
  }
}

/** Reads and writes SaveData under one localStorage key. Never throws. */
export class SaveManager {
  private data: StoredSave;

  constructor(
    private readonly storage: Storage | null = defaultStorage(),
    private readonly key = KEY,
  ) {
    this.data = this.read();
  }

  get settings(): GameSettings {
    return { ...this.data.settings };
  }

  get endingsFound(): EndingId[] {
    return [...this.data.endingsFound];
  }

  updateSettings(partial: Partial<GameSettings>): GameSettings {
    this.data.settings = sanitizeSettings({ ...this.data.settings, ...partial });
    this.write();
    return this.settings;
  }

  addEnding(id: EndingId): void {
    if (!ENDINGS.includes(id) || this.data.endingsFound.includes(id)) return;
    this.data.endingsFound = ENDINGS.filter((e) => e === id || this.data.endingsFound.includes(e));
    this.write();
  }

  reset(): void {
    this.data = sanitizeSave(null);
    try {
      this.storage?.removeItem(this.key);
    } catch {
      /* storage blocked: memory copy is still reset */
    }
  }

  /** True once the How to play screen has been shown before the first shift. */
  get seenHowTo(): boolean {
    return this.data.seenHowTo;
  }

  markHowToSeen(): void {
    if (this.data.seenHowTo) return;
    this.data.seenHowTo = true;
    this.write();
  }

  private read(): StoredSave {
    try {
      const text = this.storage?.getItem(this.key);
      return sanitizeSave(text ? JSON.parse(text) : null);
    } catch {
      return sanitizeSave(null);
    }
  }

  private write(): void {
    try {
      this.storage?.setItem(this.key, JSON.stringify(this.data));
    } catch {
      /* private mode or quota: keep playing with the in-memory copy */
    }
  }
}
