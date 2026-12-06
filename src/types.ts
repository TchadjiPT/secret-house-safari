export type CharacterChoice = 'boy' | 'girl';
export type GameScreen =
  | 'title'
  | 'playing'
  | 'paused'
  | 'excuse'
  | 'lock'
  | 'reflex'
  | 'mission_complete'
  | 'caught'
  | 'victory';
export type MissionId = 1 | 2 | 3 | 4 | 5 | 6;
export type MissionAtmosphere = 'morning' | 'afternoon' | 'dusk' | 'night' | 'storm' | 'finale';
export type NpcRole = 'dad' | 'mom' | 'grandma' | 'sibling';
export type SurfaceType = 'wood' | 'rug' | 'tile' | 'patio' | 'grass';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Rect2D {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface ColliderBox extends Rect2D {
  id: string;
  height: number;
  blocksSight: boolean;
  isDoor?: boolean;
  doorId?: string;
}

export interface CoverZone {
  id: string;
  label: string;
  x: number;
  z: number;
  radius: number;
}

export interface HidingSpot {
  id: string;
  label: string;
  kind: 'wardrobe' | 'bed' | 'bush';
  entryX: number;
  entryZ: number;
  hideX: number;
  hideZ: number;
  radius: number;
}

export interface DoorDef {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  axis: 'x' | 'z';
  locked: boolean;
  requiresKey?: 'patio_key' | 'study_key' | 'gate_key';
  requiresLockPuzzle?: boolean;
}

export interface InventoryItem {
  id: string;
  name: string;
  icon: string;
  kind: 'distraction' | 'key' | 'loot';
  count: number;
}

export interface PickupDef {
  id: string;
  itemId: string;
  name: string;
  icon: string;
  kind: 'distraction' | 'key' | 'loot';
  model: string;
  x: number;
  z: number;
  missions?: MissionId[];
  collected: boolean;
}

export interface MissionDef {
  id: MissionId;
  title: string;
  subtitle: string;
  atmosphere: MissionAtmosphere;
  atmosphereLabel: string;
  parTimeSec: number;
  speedMult: number;
  awarenessMult: number;
  storm: boolean;
}

export interface NpcSnapshot {
  id: string;
  role: NpcRole;
  name: string;
  x: number;
  z: number;
  yaw: number;
  awareness: number; // 0..1
  state: 'patrol' | 'investigate' | 'chase' | 'cooldown' | 'stunned';
  stunTimer: number;
  screenX: number;
  screenY: number;
  screenVisible: boolean;
}

export interface ReflexState {
  active: boolean;
  npcId: string;
  npcName: string;
  npcRole: NpcRole;
  promptText: string;
  targetKey: string;
  targetKeyLabel: string;
  remaining: number;
  duration: number;
}

export interface MissionSummary {
  missionId: MissionId;
  missionTitle: string;
  elapsedSec: number;
  stars: number;
  scoreEarned: number;
  reflexEscapes: number;
  excusesPassed: number;
  caughtCount: number;
}

export interface GameState {
  screen: GameScreen;
  mission: MissionId;
  totalMissions: number;
  missionStepIndex: number;
  missionTitle: string;
  missionObjective: string;
  character: CharacterChoice;
  score: number;
  lives: number;
  caughtCount: number;
  excusesPassed: number;
  reflexEscapes: number;
  dadReflexLeft: number;
  elapsedSeconds: number;
  missionElapsedSeconds: number;
  thunderstormActive: boolean;
  roomName: string;
  cluesFound: number;
  cluesRequired: number;
  reflex: ReflexState | null;
  lastMissionSummary: MissionSummary | null;
  player: {
    x: number;
    y: number;
    z: number;
    yaw: number;
    crouching: boolean;
    hidden: boolean;
    hidingInSpotId: string | null;
    hidingLabel: string | null;
    moving: boolean;
    noiseRadius: number;
    surface: SurfaceType;
    invulnTimer: number;
    speedBurstTimer: number;
  };
  inventory: (InventoryItem | null)[];
  selectedSlot: number;
  npcs: NpcSnapshot[];
}

export interface GameHandle {
  state: GameState;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startGame(): void;
  startMission(mission: MissionId): void;
  selectCharacter(choice: CharacterChoice): void;
  moveTo(x: number, z: number): void;
  setMission(mission: MissionId): void;
}

declare global {
  interface Window {
    game?: GameHandle;
    pillowfort?: {
      storage?: {
        get<T = unknown>(key: string, defaultValue?: T): Promise<T | null>;
        set<T>(key: string, value: T): Promise<T>;
        delete(key: string): Promise<void>;
        onAutoSave?(
          cb: (reason: string) => Record<string, unknown> | void,
          opts?: { intervalMs?: number }
        ): () => void;
      };
      gamepad?: {
        setControls(controls: unknown): void;
      };
      multiplayer?: unknown;
    };
  }
}
