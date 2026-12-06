import type { CharacterChoice, MissionId } from './types';

export interface MissionRecord {
  completed: boolean;
  bestTimeSec: number | null;
  bestScore: number;
  stars: number;
}

export interface SavedProgress {
  schemaVersion: number;
  preferredCharacter: CharacterChoice;
  unlockedMission: MissionId;
  currentMission: MissionId;
  bestTotalScore: number;
  missions: Record<number, MissionRecord>;
  hasSave: boolean;
  // Legacy compatibility fields
  bestScore?: number;
  missionsCompleted?: number;
}

const SAVE_KEY = 'safari_save_v1';

export function createDefaultSave(): SavedProgress {
  const missions: Record<number, MissionRecord> = {};
  for (let i = 1; i <= 6; i++) {
    missions[i] = { completed: false, bestTimeSec: null, bestScore: 0, stars: 0 };
  }
  return {
    schemaVersion: 2,
    preferredCharacter: 'boy',
    unlockedMission: 1,
    currentMission: 1,
    bestTotalScore: 0,
    missions,
    hasSave: false,
  };
}

const memFallback = new Map<string, unknown>();

function clampMission(val: unknown, fallback: MissionId): MissionId {
  const n = Number(val);
  if (Number.isFinite(n) && n >= 1 && n <= 6) {
    return Math.round(n) as MissionId;
  }
  return fallback;
}

function hydrateSave(raw: unknown): SavedProgress {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') {
    return def;
  }
  const obj = raw as Partial<SavedProgress>;
  const legacyCompleted = Number.isFinite(obj.missionsCompleted) ? Math.max(0, Number(obj.missionsCompleted)) : 0;
  const legacyBest = Number.isFinite(obj.bestScore) ? Math.max(0, Number(obj.bestScore)) : 0;

  const unlockedFromLegacy = Math.min(6, Math.max(1, legacyCompleted + 1)) as MissionId;
  const unlockedMission = clampMission(obj.unlockedMission, unlockedFromLegacy);
  const currentMission = clampMission(obj.currentMission, unlockedMission);

  const missions: Record<number, MissionRecord> = { ...def.missions };
  if (obj.missions && typeof obj.missions === 'object') {
    for (let i = 1; i <= 6; i++) {
      const rec = obj.missions[i];
      if (rec && typeof rec === 'object') {
        missions[i] = {
          completed: Boolean(rec.completed),
          bestTimeSec: Number.isFinite(rec.bestTimeSec) ? Math.max(1, Number(rec.bestTimeSec)) : null,
          bestScore: Number.isFinite(rec.bestScore) ? Math.max(0, Number(rec.bestScore)) : 0,
          stars: Number.isFinite(rec.stars) ? Math.min(3, Math.max(0, Math.round(Number(rec.stars)))) : 0,
        };
      }
    }
  } else if (legacyCompleted > 0) {
    for (let i = 1; i <= Math.min(3, legacyCompleted); i++) {
      missions[i] = { completed: true, bestTimeSec: null, bestScore: 0, stars: 2 };
    }
  }

  const anyCompleted = Object.values(missions).some((m) => m.completed);
  const hasSave = Boolean(obj.hasSave || anyCompleted || unlockedMission > 1 || legacyBest > 0);

  return {
    schemaVersion: 2,
    preferredCharacter: obj.preferredCharacter === 'girl' ? 'girl' : 'boy',
    unlockedMission,
    currentMission,
    bestTotalScore: Number.isFinite(obj.bestTotalScore)
      ? Math.max(legacyBest, Number(obj.bestTotalScore))
      : legacyBest,
    missions,
    hasSave,
  };
}

export async function loadProgress(): Promise<SavedProgress> {
  const storage = window.pillowfort?.storage;
  try {
    let raw: unknown = null;
    if (storage) {
      raw = await Promise.race([
        storage.get(SAVE_KEY, null),
        new Promise<null>((resolve) => setTimeout(() => resolve(null), 400)),
      ]);
    }
    if (!raw) {
      try {
        const s = window.localStorage.getItem(SAVE_KEY);
        raw = s ? JSON.parse(s) : memFallback.get(SAVE_KEY) ?? null;
      } catch {
        raw = memFallback.get(SAVE_KEY) ?? null;
      }
    }
    return hydrateSave(raw);
  } catch {
    return createDefaultSave();
  }
}

export async function saveProgress(progress: SavedProgress): Promise<void> {
  const storage = window.pillowfort?.storage;
  memFallback.set(SAVE_KEY, progress);
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify(progress));
  } catch {
    // Sandboxed iframe fallback
  }
  try {
    if (storage) {
      await storage.set(SAVE_KEY, progress);
    }
  } catch {
    // Ignore host storage error
  }
}

export async function resetProgress(): Promise<SavedProgress> {
  const fresh = createDefaultSave();
  memFallback.set(SAVE_KEY, fresh);
  try {
    window.localStorage.removeItem(SAVE_KEY);
  } catch {
    // Sandboxed iframe fallback
  }
  try {
    if (window.pillowfort?.storage) {
      await window.pillowfort.storage.delete(SAVE_KEY);
    }
  } catch {
    // Ignore host storage error
  }
  return fresh;
}

export function registerAutoSave(getSnapshot: () => SavedProgress): () => void {
  const storage = window.pillowfort?.storage;
  if (!storage?.onAutoSave) {
    return () => {};
  }
  return storage.onAutoSave(
    () => ({
      [SAVE_KEY]: getSnapshot(),
    }),
    { intervalMs: 10000 }
  );
}

export function setTouchControls(active: boolean): void {
  if (!active) {
    window.pillowfort?.gamepad?.setControls(null);
    return;
  }
  window.pillowfort?.gamepad?.setControls({
    dpad: 'wasd',
    a: { label: 'Act', key: 'Space' },
    b: { label: 'Sneak', key: 'Shift' },
    x: { label: 'Toy', key: 'E' },
    y: { label: 'Cam', key: 'Q' },
    zoom: true,
  });
}
