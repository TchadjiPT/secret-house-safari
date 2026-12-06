import type {
  ColliderBox,
  CoverZone,
  DoorDef,
  HidingSpot,
  MissionDef,
  MissionId,
  NpcRole,
  PickupDef,
  Rect2D,
  SurfaceType,
} from './types';

export interface FurniturePlacement {
  id: string;
  model: string;
  x: number;
  z: number;
  rotY: number;
  scale?: number;
  collider?: { w: number; d: number; h: number; blocksSight: boolean };
  coverRadius?: number;
  coverLabel?: string;
}

export interface RoomZone extends Rect2D {
  name: string;
  surface: SurfaceType;
  isSafeZone?: boolean;
}

export interface WallSegment {
  id: string;
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  color: number;
  blocksSight: boolean;
  isExterior?: boolean;
}

export interface NpcConfig {
  id: string;
  role: NpcRole;
  name: string;
  model: string;
  speed: number;
  chaseSpeed: number;
  visionRange: number;
  visionFovDeg: number;
  hearingRange: number;
  peripheralRange: number;
  waypoints: { x: number; z: number }[];
  stepInterval: number;
}

export const MISSIONS: MissionDef[] = [
  {
    id: 1,
    title: 'Kitchen Raid',
    subtitle: 'Grab the Cookie & Patio Key from the Kitchen counters.',
    atmosphere: 'morning',
    atmosphereLabel: 'Morning',
    parTimeSec: 50,
    speedMult: 1.0,
    awarenessMult: 1.0,
    storm: false,
  },
  {
    id: 2,
    title: 'Garden Dash',
    subtitle: 'Slip past patrols to fetch your Flashlight from the Garden Shed.',
    atmosphere: 'afternoon',
    atmosphereLabel: 'Afternoon',
    parTimeSec: 55,
    speedMult: 1.08,
    awarenessMult: 1.05,
    storm: false,
  },
  {
    id: 3,
    title: 'Midnight Snack & Key Hunt',
    subtitle: 'Unlock the Patio at dusk, snag the Cookie, and claim the Study Key from the Shed.',
    atmosphere: 'dusk',
    atmosphereLabel: 'Dusk',
    parTimeSec: 65,
    speedMult: 1.15,
    awarenessMult: 1.14,
    storm: false,
  },
  {
    id: 4,
    title: 'Study & House Recon',
    subtitle: 'Gather 3 Secret Clues in moonlit quiet while Mom listens closely.',
    atmosphere: 'night',
    atmosphereLabel: 'Night',
    parTimeSec: 75,
    speedMult: 1.22,
    awarenessMult: 1.22,
    storm: false,
  },
  {
    id: 5,
    title: 'Thunderstorm Art Heist',
    subtitle: "Crack the Parents' Study padlock during a storm and recover the Masterpiece!",
    atmosphere: 'storm',
    atmosphereLabel: 'Storm',
    parTimeSec: 75,
    speedMult: 1.3,
    awarenessMult: 1.3,
    storm: true,
  },
  {
    id: 6,
    title: 'Grand Midnight Escape',
    subtitle: 'High alert! Grab your Escape Pack & Gate Key, then sprint to the Garden Exit!',
    atmosphere: 'finale',
    atmosphereLabel: 'Finale',
    parTimeSec: 70,
    speedMult: 1.38,
    awarenessMult: 1.38,
    storm: true,
  },
];

export function getMissionDef(id: MissionId): MissionDef {
  return MISSIONS.find((m) => m.id === id) ?? MISSIONS[0];
}

export const HOUSE_BOUNDS: Rect2D = {
  minX: -11.6,
  maxX: 11.6,
  minZ: -9.6,
  maxZ: 15.6,
};

export const ROOM_ZONES: RoomZone[] = [
  { name: "Kid's Bedroom", minX: -12, maxX: -4, minZ: -10, maxZ: -2, surface: 'wood', isSafeZone: true },
  { name: "Parents' Study", minX: -12, maxX: -4, minZ: -2, maxZ: 6, surface: 'wood' },
  { name: 'Living Room Rug', minX: -2.6, maxX: 2.6, minZ: -3.4, maxZ: 1.8, surface: 'rug' },
  { name: 'Hallway & Living Room', minX: -4, maxX: 4, minZ: -10, maxZ: 6, surface: 'wood' },
  { name: 'Kitchen', minX: 4, maxX: 12, minZ: -10, maxZ: 6, surface: 'tile' },
  { name: 'Garden Patio', minX: -5, maxX: 10, minZ: 6, maxZ: 8.8, surface: 'patio' },
  { name: 'Backyard Garden', minX: -12, maxX: 12, minZ: 6, maxZ: 16, surface: 'grass' },
];

export function getRoomAndSurface(x: number, z: number): { roomName: string; surface: SurfaceType; isSafe: boolean } {
  for (const r of ROOM_ZONES) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      return {
        roomName: r.name === 'Living Room Rug' ? 'Hallway & Living Room' : r.name,
        surface: r.surface,
        isSafe: Boolean(r.isSafeZone && x < -4.7),
      };
    }
  }
  return { roomName: 'Backyard Garden', surface: 'grass', isSafe: false };
}

export const WALL_SEGMENTS: WallSegment[] = [
  // Exterior South wall (Z = -10)
  { id: 'w_ext_south', x: 0, z: -10, w: 24.2, d: 0.3, h: 2.4, color: 0xf4ead8, blocksSight: true, isExterior: true },
  // Exterior West wall (X = -12)
  { id: 'w_ext_west', x: -12, z: -2, w: 0.3, d: 16.2, h: 2.4, color: 0xf4ead8, blocksSight: true, isExterior: true },
  // Exterior East wall (X = 12)
  { id: 'w_ext_east', x: 12, z: -2, w: 0.3, d: 16.2, h: 2.4, color: 0xf4ead8, blocksSight: true, isExterior: true },

  // North house exterior wall (Z = 6) with 2 garden exits: Living Patio Door (X in [-1.2, 1.2]) & Kitchen Patio Door (X in [6.8, 9.2])
  { id: 'w_house_n1', x: -6.6, z: 6, w: 10.8, d: 0.3, h: 2.4, color: 0xf4ead8, blocksSight: true, isExterior: true },
  { id: 'w_house_n2', x: 4.0, z: 6, w: 5.6, d: 0.3, h: 2.4, color: 0xf4ead8, blocksSight: true, isExterior: true },
  { id: 'w_house_n3', x: 10.6, z: 6, w: 2.8, d: 0.3, h: 2.4, color: 0xf4ead8, blocksSight: true, isExterior: true },

  // Divider between Kid's Bedroom (Z < -2) and Parents' Study (Z > -2)
  { id: 'w_bed_study', x: -8, z: -2, w: 8.0, d: 0.25, h: 2.2, color: 0xefe3ce, blocksSight: true },

  // Divider at X = -4 between (Bedroom / Study) and Hallway:
  // Bedroom doorway at Z in [-7.2, -4.8], Study doorway at Z in [0.8, 3.2]
  { id: 'w_west_1', x: -4, z: -8.6, w: 0.25, d: 2.8, h: 2.2, color: 0xefe3ce, blocksSight: true },
  { id: 'w_west_2', x: -4, z: -2.0, w: 0.25, d: 5.6, h: 2.2, color: 0xefe3ce, blocksSight: true },
  { id: 'w_west_3', x: -4, z: 4.6, w: 0.25, d: 2.8, h: 2.2, color: 0xefe3ce, blocksSight: true },

  // Divider at X = 4 between Living Room and Kitchen:
  // Two wide archways at Z in [-5.2, -2.4] and Z in [1.4, 4.0]
  { id: 'w_east_1', x: 4, z: -7.6, w: 0.25, d: 4.8, h: 2.2, color: 0xefe3ce, blocksSight: true },
  { id: 'w_east_2', x: 4, z: -0.5, w: 0.25, d: 3.8, h: 2.2, color: 0xefe3ce, blocksSight: true },
  { id: 'w_east_3', x: 4, z: 5.0, w: 0.25, d: 2.0, h: 2.2, color: 0xefe3ce, blocksSight: true },

  // Garden wooden fences around Backyard (Z = 6..16)
  { id: 'fence_west', x: -12, z: 11, w: 0.25, d: 10.2, h: 1.5, color: 0x9c6b3b, blocksSight: true, isExterior: true },
  { id: 'fence_east', x: 12, z: 11, w: 0.25, d: 10.2, h: 1.5, color: 0x9c6b3b, blocksSight: true, isExterior: true },
  { id: 'fence_north', x: 0, z: 16, w: 24.2, d: 0.25, h: 1.5, color: 0x9c6b3b, blocksSight: true, isExterior: true },
];

export const INITIAL_DOORS: DoorDef[] = [
  {
    id: 'door_patio_main',
    label: 'Garden Patio Door',
    x: 0,
    z: 6,
    width: 2.4,
    axis: 'x',
    locked: true,
    requiresKey: 'patio_key',
  },
  {
    id: 'door_patio_kitchen',
    label: 'Kitchen Back Door',
    x: 8,
    z: 6,
    width: 2.4,
    axis: 'x',
    locked: true,
    requiresKey: 'patio_key',
  },
  {
    id: 'door_study',
    label: "Parents' Study Door",
    x: -4,
    z: 2.0,
    width: 2.4,
    axis: 'z',
    locked: true,
    requiresKey: 'study_key',
    requiresLockPuzzle: true,
  },
];

export const FURNITURE: FurniturePlacement[] = [
  // Kid's Bedroom
  { id: 'bed_kid', model: 'bed.glb', x: -10.0, z: -8.1, rotY: 0, collider: { w: 1.45, d: 2.15, h: 0.9, blocksSight: false } },
  { id: 'desk_kid', model: 'desk_set.glb', x: -10.2, z: -3.5, rotY: Math.PI / 2, collider: { w: 1.1, d: 1.55, h: 0.9, blocksSight: false } },
  { id: 'shelf_kid', model: 'bookshelf.glb', x: -5.6, z: -9.3, rotY: 0, collider: { w: 1.3, d: 0.5, h: 1.9, blocksSight: true } },
  { id: 'plant_kid', model: 'potted_plant.glb', x: -5.0, z: -2.9, rotY: 0, collider: { w: 0.6, d: 0.6, h: 0.9, blocksSight: false } },

  // Hallway & Living Room
  {
    id: 'sofa_living',
    model: 'sofa.glb',
    x: 0,
    z: -2.3,
    rotY: Math.PI,
    collider: { w: 2.45, d: 1.0, h: 0.95, blocksSight: true },
    coverRadius: 1.75,
    coverLabel: 'Behind Sofa',
  },
  {
    id: 'coffee_living',
    model: 'coffee_table.glb',
    x: 0,
    z: -0.2,
    rotY: 0,
    collider: { w: 1.35, d: 0.78, h: 0.5, blocksSight: false },
    coverRadius: 1.3,
    coverLabel: 'By Coffee Table',
  },
  { id: 'tv_living', model: 'tv_console.glb', x: 0, z: 1.8, rotY: 0, collider: { w: 1.9, d: 0.6, h: 1.2, blocksSight: true } },
  { id: 'shelf_living', model: 'bookshelf.glb', x: 0.2, z: -9.3, rotY: 0, collider: { w: 1.35, d: 0.5, h: 1.9, blocksSight: true } },
  { id: 'wardrobe_hall', model: 'wardrobe.glb', x: -3.45, z: -3.3, rotY: Math.PI / 2, collider: { w: 0.72, d: 1.25, h: 1.95, blocksSight: true } },
  { id: 'plant_liv1', model: 'potted_plant.glb', x: -3.2, z: -9.0, rotY: 0.4, collider: { w: 0.6, d: 0.6, h: 0.9, blocksSight: false } },
  { id: 'plant_liv2', model: 'potted_plant.glb', x: 3.1, z: 5.0, rotY: 1.2, collider: { w: 0.6, d: 0.6, h: 0.9, blocksSight: false } },

  // Kitchen
  { id: 'counter_1', model: 'kitchen_counter.glb', x: 10.9, z: -5.4, rotY: -Math.PI / 2, collider: { w: 0.85, d: 2.25, h: 0.95, blocksSight: false } },
  { id: 'counter_2', model: 'kitchen_counter.glb', x: 10.9, z: 1.2, rotY: -Math.PI / 2, collider: { w: 0.85, d: 2.25, h: 0.95, blocksSight: false } },
  { id: 'fridge', model: 'fridge.glb', x: 10.9, z: -8.6, rotY: -Math.PI / 2, collider: { w: 0.9, d: 0.95, h: 1.9, blocksSight: true } },
  { id: 'wardrobe_kitchen', model: 'wardrobe.glb', x: 4.55, z: -0.5, rotY: Math.PI / 2, collider: { w: 0.72, d: 1.25, h: 1.95, blocksSight: true } },
  {
    id: 'dining_table',
    model: 'dining_table.glb',
    x: 7.4,
    z: -2.0,
    rotY: 0,
    collider: { w: 2.1, d: 2.1, h: 0.8, blocksSight: false },
    coverRadius: 1.75,
    coverLabel: 'Under Dining Table',
  },
  { id: 'plant_kit', model: 'potted_plant.glb', x: 5.0, z: 4.9, rotY: 0.8, collider: { w: 0.6, d: 0.6, h: 0.9, blocksSight: false } },

  // Parents' Study
  { id: 'desk_study', model: 'desk_set.glb', x: -9.8, z: 4.4, rotY: Math.PI, collider: { w: 1.55, d: 1.1, h: 0.9, blocksSight: false } },
  { id: 'shelf_study', model: 'bookshelf.glb', x: -6.2, z: 5.3, rotY: Math.PI, collider: { w: 1.35, d: 0.5, h: 1.9, blocksSight: true } },
  { id: 'wardrobe_study', model: 'wardrobe.glb', x: -6.2, z: -1.35, rotY: 0, collider: { w: 1.25, d: 0.72, h: 1.95, blocksSight: true } },
  { id: 'easel_study', model: 'study_easel.glb', x: -10.3, z: 0.3, rotY: Math.PI / 2, collider: { w: 0.9, d: 0.9, h: 1.5, blocksSight: false } },
  { id: 'plant_study', model: 'potted_plant.glb', x: -4.9, z: 4.9, rotY: 0.3, collider: { w: 0.6, d: 0.6, h: 0.9, blocksSight: false } },

  // Garden Bushes (Interactive Hiding Spots & Cover!) & Shed & Trees
  {
    id: 'bush_1',
    model: 'garden_bush.glb',
    x: -7.2,
    z: 10.8,
    rotY: 0.4,
    collider: { w: 1.2, d: 1.2, h: 1.0, blocksSight: true },
    coverRadius: 1.75,
    coverLabel: 'Garden Hedge',
  },
  {
    id: 'bush_2',
    model: 'garden_bush.glb',
    x: -1.8,
    z: 11.8,
    rotY: 1.7,
    collider: { w: 1.2, d: 1.2, h: 1.0, blocksSight: true },
    coverRadius: 1.75,
    coverLabel: 'Garden Hedge',
  },
  {
    id: 'bush_3',
    model: 'garden_bush.glb',
    x: 3.4,
    z: 10.2,
    rotY: 2.3,
    collider: { w: 1.2, d: 1.2, h: 1.0, blocksSight: true },
    coverRadius: 1.75,
    coverLabel: 'Garden Hedge',
  },
  {
    id: 'bush_4',
    model: 'garden_bush.glb',
    x: 3.2,
    z: 14.3,
    rotY: 0.9,
    collider: { w: 1.2, d: 1.2, h: 1.0, blocksSight: true },
    coverRadius: 1.75,
    coverLabel: 'Garden Hedge',
  },
  {
    id: 'bush_5',
    model: 'garden_bush.glb',
    x: -9.2,
    z: 14.2,
    rotY: 2.8,
    collider: { w: 1.2, d: 1.2, h: 1.0, blocksSight: true },
    coverRadius: 1.75,
    coverLabel: 'Garden Hedge',
  },
  { id: 'garden_shed', model: 'garden_shed.glb', x: 8.6, z: 13.8, rotY: Math.PI, collider: { w: 2.6, d: 1.5, h: 2.2, blocksSight: true } },
  { id: 'tree_1', model: 'tree_oak.glb', x: -10.3, z: 14.6, rotY: 0.5, scale: 1.1, collider: { w: 0.8, d: 0.8, h: 2.4, blocksSight: true } },
  { id: 'tree_2', model: 'tree_oak.glb', x: 10.6, z: 8.6, rotY: 1.8, scale: 0.95, collider: { w: 0.8, d: 0.8, h: 2.4, blocksSight: true } },
  { id: 'tree_3', model: 'tree_oak.glb', x: -10.3, z: 8.2, rotY: 2.6, scale: 0.95, collider: { w: 0.8, d: 0.8, h: 2.4, blocksSight: true } },
];

export const HIDING_SPOTS: HidingSpot[] = [
  {
    id: 'hide_bed_kid',
    label: "Under Kid's Bed",
    kind: 'bed',
    entryX: -8.6,
    entryZ: -8.1,
    hideX: -9.85,
    hideZ: -8.1,
    radius: 1.75,
  },
  {
    id: 'hide_wardrobe_hall',
    label: 'Hallway Wardrobe',
    kind: 'wardrobe',
    entryX: -2.4,
    entryZ: -3.3,
    hideX: -3.45,
    hideZ: -3.3,
    radius: 1.75,
  },
  {
    id: 'hide_wardrobe_kitchen',
    label: 'Kitchen Wardrobe',
    kind: 'wardrobe',
    entryX: 5.5,
    entryZ: -0.5,
    hideX: 4.55,
    hideZ: -0.5,
    radius: 1.75,
  },
  {
    id: 'hide_wardrobe_study',
    label: 'Study Wardrobe',
    kind: 'wardrobe',
    entryX: -6.2,
    entryZ: -0.4,
    hideX: -6.2,
    hideZ: -1.35,
    radius: 1.75,
  },
  {
    id: 'hide_bush_1',
    label: 'West Garden Bush',
    kind: 'bush',
    entryX: -7.2,
    entryZ: 10.8,
    hideX: -7.2,
    hideZ: 10.8,
    radius: 1.85,
  },
  {
    id: 'hide_bush_2',
    label: 'Center Garden Bush',
    kind: 'bush',
    entryX: -1.8,
    entryZ: 11.8,
    hideX: -1.8,
    hideZ: 11.8,
    radius: 1.85,
  },
  {
    id: 'hide_bush_3',
    label: 'East Garden Bush',
    kind: 'bush',
    entryX: 3.4,
    entryZ: 10.2,
    hideX: 3.4,
    hideZ: 10.2,
    radius: 1.85,
  },
  {
    id: 'hide_bush_5',
    label: 'Oak Tree Bush',
    kind: 'bush',
    entryX: -9.2,
    entryZ: 14.2,
    hideX: -9.2,
    hideZ: 14.2,
    radius: 1.85,
  },
];

export const INITIAL_PICKUPS: PickupDef[] = [
  // Mission 1: Kitchen Raid
  {
    id: 'pk_cookie',
    itemId: 'midnight_cookie',
    name: 'Cookie',
    icon: '🍪',
    kind: 'loot',
    model: 'item_cookie.glb',
    x: 9.7,
    z: -5.4,
    missions: [1, 3],
    collected: false,
  },
  {
    id: 'pk_patio_key',
    itemId: 'patio_key',
    name: 'Patio Key',
    icon: '🗝️',
    kind: 'key',
    model: 'item_key.glb',
    x: 9.7,
    z: 1.2,
    missions: [1],
    collected: false,
  },

  // Mission 2: Garden Dash
  {
    id: 'pk_flashlight',
    itemId: 'flashlight',
    name: 'Flashlight',
    icon: '🔦',
    kind: 'loot',
    model: 'item_flashlight.glb',
    x: 8.6,
    z: 12.2,
    missions: [2],
    collected: false,
  },

  // Mission 3: Midnight Snack & Key Hunt
  {
    id: 'pk_m3_patio_key',
    itemId: 'patio_key',
    name: 'Patio Key',
    icon: '🗝️',
    kind: 'key',
    model: 'item_key.glb',
    x: 5.7,
    z: -2.0,
    missions: [3],
    collected: false,
  },
  {
    id: 'pk_study_key',
    itemId: 'study_key',
    name: 'Study Key',
    icon: '🔑',
    kind: 'key',
    model: 'item_key.glb',
    x: 8.6,
    z: 12.2,
    missions: [3],
    collected: false,
  },

  // Mission 4: Study & House Recon (3 Clues)
  {
    id: 'pk_clue_1',
    itemId: 'recon_clue',
    name: 'Kitchen Clue',
    icon: '📄',
    kind: 'loot',
    model: 'item_clue.glb',
    x: 9.7,
    z: -5.4,
    missions: [4],
    collected: false,
  },
  {
    id: 'pk_clue_2',
    itemId: 'recon_clue',
    name: 'Living Clue',
    icon: '📄',
    kind: 'loot',
    model: 'item_clue.glb',
    x: 0.2,
    z: -8.0,
    missions: [4],
    collected: false,
  },
  {
    id: 'pk_clue_3',
    itemId: 'recon_clue',
    name: 'Garden Clue',
    icon: '📄',
    kind: 'loot',
    model: 'item_clue.glb',
    x: -6.8,
    z: 12.4,
    missions: [4],
    collected: false,
  },

  // Mission 5: Thunderstorm Art Heist
  {
    id: 'pk_masterpiece',
    itemId: 'masterpiece',
    name: 'Masterpiece',
    icon: '🎨',
    kind: 'loot',
    model: 'item_masterpiece.glb',
    x: -9.3,
    z: 0.3,
    missions: [5],
    collected: false,
  },

  // Mission 6: Grand Midnight Escape
  {
    id: 'pk_escape_pack',
    itemId: 'escape_pack',
    name: 'Escape Pack',
    icon: '🎒',
    kind: 'loot',
    model: 'item_backpack.glb',
    x: 0.2,
    z: -8.0,
    missions: [6],
    collected: false,
  },
  {
    id: 'pk_gate_key',
    itemId: 'gate_key',
    name: 'Gate Key',
    icon: '🗝️',
    kind: 'key',
    model: 'item_key.glb',
    x: -8.3,
    z: 4.4,
    missions: [6],
    collected: false,
  },

  // Distraction Toys across missions
  {
    id: 'pk_toy_hall',
    itemId: 'windup_toy',
    name: 'Wind-up Toy',
    icon: '🤖',
    kind: 'distraction',
    model: 'item_toy.glb',
    x: 2.3,
    z: -8.3,
    collected: false,
  },
  {
    id: 'pk_toy_garden',
    itemId: 'windup_toy',
    name: 'Wind-up Toy',
    icon: '🤖',
    kind: 'distraction',
    model: 'item_toy.glb',
    x: -2.0,
    z: 13.4,
    collected: false,
  },
  {
    id: 'pk_toy_study',
    itemId: 'windup_toy',
    name: 'Wind-up Toy',
    icon: '🤖',
    kind: 'distraction',
    model: 'item_toy.glb',
    x: -7.8,
    z: 2.3,
    missions: [5, 6],
    collected: false,
  },
];

export const NPC_CONFIGS: NpcConfig[] = [
  {
    id: 'npc_dad',
    role: 'dad',
    name: 'Dad',
    model: 'dad.glb',
    speed: 1.75,
    chaseSpeed: 2.55,
    visionRange: 9.2,
    visionFovDeg: 68,
    hearingRange: 5.5,
    peripheralRange: 1.6,
    stepInterval: 0.56,
    waypoints: [
      { x: 2.4, z: 3.6 },
      { x: 2.4, z: -5.4 },
      { x: -2.2, z: -5.4 },
      { x: -2.2, z: 3.6 },
    ],
  },
  {
    id: 'npc_mom',
    role: 'mom',
    name: 'Mom',
    model: 'mom.glb',
    speed: 1.85,
    chaseSpeed: 2.6,
    visionRange: 7.4,
    visionFovDeg: 58,
    hearingRange: 9.2,
    peripheralRange: 1.8,
    stepInterval: 0.46,
    waypoints: [
      { x: 8.6, z: -3.8 },
      { x: 5.4, z: -4.2 },
      { x: 2.6, z: -4.2 },
      { x: 2.6, z: 2.8 },
      { x: 5.4, z: 2.8 },
      { x: 9.2, z: 2.8 },
    ],
  },
  {
    id: 'npc_grandma',
    role: 'grandma',
    name: 'Grandma',
    model: 'grandma.glb',
    speed: 1.25,
    chaseSpeed: 1.7,
    visionRange: 6.5,
    visionFovDeg: 42,
    hearingRange: 5.0,
    peripheralRange: 2.5,
    stepInterval: 0.65,
    waypoints: [
      { x: 5.8, z: 4.5 },
      { x: 7.8, z: 7.4 },
      { x: -1.8, z: 7.4 },
      { x: -2.2, z: 4.2 },
      { x: 5.4, z: 4.2 },
    ],
  },
  {
    id: 'npc_sibling',
    role: 'sibling',
    name: 'Alex (Sibling)',
    model: 'sibling.glb',
    speed: 2.45,
    chaseSpeed: 3.7,
    visionRange: 7.6,
    visionFovDeg: 64,
    hearingRange: 6.5,
    peripheralRange: 1.9,
    stepInterval: 0.36,
    waypoints: [
      { x: -1.2, z: 9.6 },
      { x: 5.6, z: 10.8 },
      { x: 0.2, z: 13.6 },
      { x: -5.4, z: 11.4 },
      { x: -0.2, z: 4.4 },
      { x: -2.5, z: -7.8 },
      { x: 0.2, z: -7.8 },
      { x: -2.2, z: 4.4 },
    ],
  },
];

export function buildStaticColliders(): { colliders: ColliderBox[]; covers: CoverZone[] } {
  const colliders: ColliderBox[] = [];
  const covers: CoverZone[] = [];

  for (const w of WALL_SEGMENTS) {
    colliders.push({
      id: w.id,
      minX: w.x - w.w / 2,
      maxX: w.x + w.w / 2,
      minZ: w.z - w.d / 2,
      maxZ: w.z + w.d / 2,
      height: w.h,
      blocksSight: w.blocksSight,
    });
  }

  for (const f of FURNITURE) {
    if (f.collider) {
      colliders.push({
        id: f.id,
        minX: f.x - f.collider.w / 2,
        maxX: f.x + f.collider.w / 2,
        minZ: f.z - f.collider.d / 2,
        maxZ: f.z + f.collider.d / 2,
        height: f.collider.h,
        blocksSight: f.collider.blocksSight,
      });
    }
    if (f.coverRadius && f.coverLabel) {
      covers.push({
        id: f.id,
        label: f.coverLabel,
        x: f.x,
        z: f.z,
        radius: f.coverRadius,
      });
    }
  }

  return { colliders, covers };
}
