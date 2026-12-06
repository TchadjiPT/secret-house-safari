import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { AudioEngine } from './audio';
import { HudManager } from './hud';
import {
  buildStaticColliders,
  getMissionDef,
  getRoomAndSurface,
  HIDING_SPOTS,
  HOUSE_BOUNDS,
  INITIAL_DOORS,
  NPC_CONFIGS,
  type NpcConfig,
} from './levelData';
import {
  loadProgress,
  registerAutoSave,
  resetProgress,
  saveProgress,
  setTouchControls,
  type SavedProgress,
} from './platform';
import type {
  CharacterChoice,
  ColliderBox,
  CoverZone,
  GameHandle,
  GameState,
  HidingSpot,
  InventoryItem,
  MissionId,
  MissionSummary,
  NpcSnapshot,
} from './types';
import { buildWorld, extractRig, type CharacterRig, type WorldVisuals } from './worldBuilder';

interface NpcRuntime {
  cfg: NpcConfig;
  rig: CharacterRig;
  conePivot: THREE.Group;
  coneMat: THREE.MeshBasicMaterial;
  hearingRing: THREE.Mesh;
  hearingMat: THREE.MeshBasicMaterial;
  stunGroup: THREE.Group;
  x: number;
  z: number;
  yaw: number;
  wpIndex: number;
  awareness: number;
  state: 'patrol' | 'investigate' | 'chase' | 'cooldown' | 'stunned';
  targetX: number;
  targetZ: number;
  investigateTimer: number;
  cooldownTimer: number;
  stunTimer: number;
  stepTimer: number;
  humTimer: number;
  walkPhase: number;
}

interface ActiveDistraction {
  x: number;
  z: number;
  timer: number;
  mesh: THREE.Group;
  ring: THREE.Mesh;
  soundTimer: number;
}

interface SoundRipple {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  age: number;
  maxAge: number;
  maxRadius: number;
}

interface DustParticle {
  mesh: THREE.Mesh;
  mat: THREE.MeshBasicMaterial;
  vx: number;
  vy: number;
  vz: number;
  age: number;
  maxAge: number;
}

const STUDY_CODE: [number, number, number] = [2, 4, 7];

const REFLEX_KEYS: { code: string; label: string }[] = [
  { code: 'Space', label: 'SPACE' },
  { code: 'KeyE', label: 'E' },
  { code: 'KeyF', label: 'F' },
];

export class SecretHouseSafari {
  private canvas: HTMLCanvasElement;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private timer = new THREE.Timer();
  private audio = new AudioEngine();
  private hud: HudManager;
  private world!: WorldVisuals;

  private staticColliders: ColliderBox[] = [];
  private coverZones: CoverZone[] = [];
  private raycaster = new THREE.Raycaster();

  private playerRigBoy!: CharacterRig;
  private playerRigGirl!: CharacterRig;
  private activePlayerRig!: CharacterRig;

  private npcs: NpcRuntime[] = [];
  private distractions: ActiveDistraction[] = [];
  private ripples: SoundRipple[] = [];
  private dustParticles: DustParticle[] = [];
  private dustGeo = new THREE.SphereGeometry(0.065, 8, 6);

  private keys = new Set<string>();
  private camYaw = Math.PI / 2;
  private camDist = 5.4;
  private camPitch = 0.62;
  private currentFov = 52;
  private currentDistOffset = 0;
  private draggingCam = false;
  private lastPointerX = 0;
  private lastPointerY = 0;

  private playerStepTimer = 0;
  private playerWalkPhase = 0;
  private excuseTimer = 0;
  private pendingLockDoorId: string | null = null;
  private lightningTimer = 6.0;
  private lightningFlash = 0;
  private simAccumulator = 0;

  private missionStartScore = 0;
  private missionCaughtCount = 0;
  private missionReflexCount = 0;
  private missionExcuseCount = 0;
  private momExcusesThisMission = 0;
  private speedMult = 1.0;
  private awarenessMult = 1.0;

  private progress!: SavedProgress;
  private unsubscribeAutoSave: (() => void) | null = null;

  public state: GameState;
  private worldReady = false;
  private pendingStartMission: MissionId | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x9bd2f5);
    this.scene.fog = new THREE.Fog(0x9bd2f5, 22, 46);

    this.camera = new THREE.PerspectiveCamera(52, 16 / 9, 0.2, 90);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(800, 600), 0.24, 0.5, 0.92);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    const built = buildStaticColliders();
    this.staticColliders = built.colliders;
    this.coverZones = built.covers;

    this.state = this.createInitialState('boy');

    this.hud = new HudManager({
      onSelectCharacter: (c) => this.selectCharacter(c),
      onStart: () => this.startGame(),
      onContinue: () => this.continueGame(),
      onStartMission: (m) => this.startMission(m),
      onResetSave: () => void this.handleResetSave(),
      onToggleMute: () => {
        this.audio.unlock();
        return this.audio.toggleMute();
      },
      onTogglePause: () => this.togglePause(),
      onSelectSlot: (idx) => {
        this.state.selectedSlot = idx;
        this.audio.playSfx('ui_click', 0.5);
      },
      onUseGadget: () => this.useSelectedGadget(),
      onInteract: () => this.tryInteract(),
      onReflexTap: () => this.resolveReflex(true),
      onExcusePick: (good) => this.resolveExcuse(good),
      onLockAttempt: (digits) => this.resolveLockAttempt(digits),
      onLockCancel: () => this.cancelLockModal(),
      onMissionNext: () => this.advanceFromMissionComplete(),
      onMissionReplay: () => this.replayFromMissionComplete(),
      onEndPrimary: () => this.handleEndPrimary(),
      onEndSecondary: () => this.returnToTitle(),
    });
  }

  private createInitialState(character: CharacterChoice): GameState {
    return {
      screen: 'title',
      mission: 1,
      totalMissions: 6,
      missionStepIndex: 0,
      missionTitle: 'Kitchen Raid',
      missionObjective: 'Sneak to the Kitchen, grab the Cookie & Patio Key, then return to your Bedroom!',
      character,
      score: 0,
      lives: 3,
      caughtCount: 0,
      excusesPassed: 0,
      reflexEscapes: 0,
      dadReflexLeft: 1,
      elapsedSeconds: 0,
      missionElapsedSeconds: 0,
      thunderstormActive: false,
      roomName: "Kid's Bedroom",
      cluesFound: 0,
      cluesRequired: 0,
      reflex: null,
      lastMissionSummary: null,
      player: {
        x: -7.2,
        y: 0,
        z: -6.0,
        yaw: Math.PI / 2,
        crouching: false,
        hidden: true,
        hidingInSpotId: null,
        hidingLabel: null,
        moving: false,
        noiseRadius: 0,
        surface: 'wood',
        invulnTimer: 0,
        speedBurstTimer: 0,
      },
      inventory: [
        { id: 'windup_toy', name: 'Wind-up Toy', icon: '🤖', kind: 'distraction', count: 2 },
        { id: 'marble', name: 'Marble', icon: '🔮', kind: 'distraction', count: 3 },
        null,
        null,
      ],
      selectedSlot: 0,
      npcs: [],
    };
  }

  public async init(): Promise<void> {
    this.bindInputs();
    this.handleResize();
    this.updateCamera(true);
    this.registerDebugHandle();
    requestAnimationFrame((t) => this.loop(t));

    this.progress = await loadProgress();
    this.state.character = this.progress.preferredCharacter;
    this.hud.setCharacterSelection(this.state.character);
    this.hud.updateSaveUI(this.progress);

    this.unsubscribeAutoSave = registerAutoSave(() => ({
      ...this.progress,
      preferredCharacter: this.state.character,
      currentMission: this.state.mission,
    }));
    window.addEventListener('beforeunload', () => {
      this.unsubscribeAutoSave?.();
    });

    this.world = await buildWorld(this.scene);

    const boyProto = this.world.models.get('kid_boy.glb')!;
    const girlProto = this.world.models.get('kid_girl.glb')!;
    this.playerRigBoy = extractRig(boyProto.clone(true));
    this.playerRigGirl = extractRig(girlProto.clone(true));
    this.scene.add(this.playerRigBoy.root);
    this.scene.add(this.playerRigGirl.root);
    this.applyCharacterVisibility();

    this.spawnNpcs();
    this.worldReady = true;
    if (this.pendingStartMission) {
      const m = this.pendingStartMission;
      this.pendingStartMission = null;
      this.startMission(m, true);
    } else {
      this.resetWorldForMission(1, true);
    }
    this.updateCamera(true);
  }

  private applyCharacterVisibility(): void {
    const isBoy = this.state.character === 'boy';
    this.playerRigBoy.root.visible = isBoy;
    this.playerRigGirl.root.visible = !isBoy;
    this.activePlayerRig = isBoy ? this.playerRigBoy : this.playerRigGirl;
    this.activePlayerRig.root.position.set(this.state.player.x, 0, this.state.player.z);
    this.activePlayerRig.root.rotation.y = this.state.player.yaw;
  }

  private spawnNpcs(): void {
    for (const cfg of NPC_CONFIGS) {
      const proto = this.world.models.get(cfg.model);
      if (!proto) continue;
      const rig = extractRig(proto.clone(true));
      rig.root.position.set(cfg.waypoints[0].x, 0, cfg.waypoints[0].z);
      this.scene.add(rig.root);

      const fovRad = (cfg.visionFovDeg * Math.PI) / 180;
      const coneGeo = new THREE.CircleGeometry(cfg.visionRange, 22, -Math.PI / 2 - fovRad / 2, fovRad);
      const coneMat = new THREE.MeshBasicMaterial({
        color: 0xfacc15,
        transparent: true,
        opacity: 0.21,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const coneMesh = new THREE.Mesh(coneGeo, coneMat);
      coneMesh.rotation.x = -Math.PI / 2;

      // Crisp outer rim arc for sightline clarity
      const rimGeo = new THREE.RingGeometry(
        cfg.visionRange - 0.14,
        cfg.visionRange,
        22,
        1,
        -Math.PI / 2 - fovRad / 2,
        fovRad
      );
      const rimMat = new THREE.MeshBasicMaterial({
        color: 0xfef08a,
        transparent: true,
        opacity: 0.45,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const rimMesh = new THREE.Mesh(rimGeo, rimMat);
      rimMesh.rotation.x = -Math.PI / 2;
      rimMesh.position.y = 0.005;

      const conePivot = new THREE.Group();
      conePivot.position.set(cfg.waypoints[0].x, 0.04, cfg.waypoints[0].z);
      conePivot.add(coneMesh, rimMesh);
      this.scene.add(conePivot);

      // Subtle hearing ring (strongest on Mom)
      const hGeo = new THREE.RingGeometry(cfg.hearingRange - 0.08, cfg.hearingRange, 40);
      const hMat = new THREE.MeshBasicMaterial({
        color: cfg.role === 'mom' ? 0x5eead4 : 0xfde68a,
        transparent: true,
        opacity: cfg.role === 'mom' ? 0.14 : 0.0,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
      const hearingRing = new THREE.Mesh(hGeo, hMat);
      hearingRing.rotation.x = -Math.PI / 2;
      hearingRing.position.set(cfg.waypoints[0].x, 0.032, cfg.waypoints[0].z);
      this.scene.add(hearingRing);

      // Floating 3D dizzy stars group when stunned
      const stunGroup = new THREE.Group();
      const starGeo = new THREE.OctahedronGeometry(0.085, 0);
      const starMat = new THREE.MeshBasicMaterial({ color: 0xfbbf24 });
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3;
        const star = new THREE.Mesh(starGeo, starMat);
        star.position.set(Math.cos(ang) * 0.34, 0, Math.sin(ang) * 0.34);
        stunGroup.add(star);
      }
      stunGroup.position.set(cfg.waypoints[0].x, 1.85, cfg.waypoints[0].z);
      stunGroup.visible = false;
      this.scene.add(stunGroup);

      this.npcs.push({
        cfg,
        rig,
        conePivot,
        coneMat,
        hearingRing,
        hearingMat: hMat,
        stunGroup,
        x: cfg.waypoints[0].x,
        z: cfg.waypoints[0].z,
        yaw: 0,
        wpIndex: 1,
        awareness: 0,
        state: 'patrol',
        targetX: cfg.waypoints[1].x,
        targetZ: cfg.waypoints[1].z,
        investigateTimer: 0,
        cooldownTimer: 0,
        stunTimer: 0,
        stepTimer: 0.2,
        humTimer: 2.5 + Math.random() * 2.5,
        walkPhase: Math.random() * Math.PI * 2,
      });
    }
  }

  private resetWorldForMission(mission: MissionId, fullReset: boolean): void {
    const mDef = getMissionDef(mission);
    this.state.mission = mission;
    this.state.missionStepIndex = 0;
    this.state.missionElapsedSeconds = 0;
    this.state.dadReflexLeft = 1;
    this.state.reflex = null;
    this.state.cluesFound = 0;
    this.state.cluesRequired = mission === 4 ? 3 : 0;

    this.speedMult = mDef.speedMult;
    this.awarenessMult = mDef.awarenessMult;
    this.missionCaughtCount = 0;
    this.missionReflexCount = 0;
    this.missionExcuseCount = 0;
    this.momExcusesThisMission = 0;

    if (fullReset) {
      this.state.score = 0;
      this.state.lives = 3;
      this.state.caughtCount = 0;
      this.state.excusesPassed = 0;
      this.state.reflexEscapes = 0;
      this.state.elapsedSeconds = 0;
      this.state.inventory = [
        { id: 'windup_toy', name: 'Wind-up Toy', icon: '🤖', kind: 'distraction', count: 2 },
        { id: 'marble', name: 'Marble', icon: '🔮', kind: 'distraction', count: 3 },
        null,
        null,
      ];
    } else {
      this.state.inventory[2] = null;
      this.state.inventory[3] = null;
      // Replenish at least 2 toys/marbles each mission so player always has tactical options
      if (!this.state.inventory[0] || this.state.inventory[0].count < 2) {
        this.state.inventory[0] = { id: 'windup_toy', name: 'Wind-up Toy', icon: '🤖', kind: 'distraction', count: 2 };
      }
      if (!this.state.inventory[1] || this.state.inventory[1].count < 2) {
        this.state.inventory[1] = { id: 'marble', name: 'Marble', icon: '🔮', kind: 'distraction', count: 2 };
      }
    }

    if (mission === 5) {
      this.state.inventory[2] = { id: 'study_key', name: 'Study Key', icon: '🔑', kind: 'key', count: 1 };
    }
    this.missionStartScore = this.state.score;

    // Place player safely in Kid's Bedroom
    this.state.player.x = -7.2;
    this.state.player.y = 0;
    this.state.player.z = -6.0;
    this.state.player.yaw = Math.PI / 2;
    this.state.player.crouching = false;
    this.state.player.hidingInSpotId = null;
    this.state.player.hidingLabel = null;
    this.state.player.invulnTimer = 0;
    this.state.player.speedBurstTimer = 0;
    this.camYaw = Math.PI / 2;

    // Reset doors per mission
    for (const def of INITIAL_DOORS) {
      const dv = this.world.doorVisuals.get(def.id);
      if (!dv) continue;
      if (mission === 1 || mission === 3) {
        dv.def.locked = true;
        dv.openProgress = 0;
      } else if (mission === 2 || mission === 4 || mission === 5) {
        const isPatio = def.id.startsWith('door_patio');
        dv.def.locked = !isPatio;
        dv.openProgress = isPatio ? 1 : 0;
      } else {
        // Mission 6: Grand Escape — all house doors open
        dv.def.locked = false;
        dv.openProgress = 1;
      }
      dv.pivot.rotation.y = dv.openProgress * 1.45;
    }

    // Reset pickups for this mission
    for (const pv of this.world.pickupVisuals.values()) {
      const allowed = !pv.def.missions || pv.def.missions.includes(mission);
      pv.def.collected = !allowed;
      pv.root.visible = allowed;
    }

    // Escape gate beacon only in Mission 6
    this.world.escapeBeacon.visible = mission === 6;

    // Reset NPCs
    for (const npc of this.npcs) {
      npc.x = npc.cfg.waypoints[0].x;
      npc.z = npc.cfg.waypoints[0].z;
      npc.wpIndex = 1;
      npc.awareness = 0;
      npc.state = 'patrol';
      npc.cooldownTimer = 0;
      npc.stunTimer = 0;
      npc.investigateTimer = 0;
      npc.stunGroup.visible = false;
      npc.conePivot.visible = true;
    }

    // Clear active distractions
    for (const d of this.distractions) {
      this.scene.remove(d.mesh);
    }
    this.distractions = [];

    // Apply mission atmosphere & lighting
    this.applyAtmosphere(mDef.atmosphere, mDef.storm);

    this.updateMissionText();
    this.syncVisuals();
  }

  private applyAtmosphere(atm: string, storm: boolean): void {
    this.state.thunderstormActive = storm;
    this.world.rainPoints.visible = storm;
    this.audio.setStormMode(storm);

    if (atm === 'morning') {
      this.scene.background = new THREE.Color(0x9bd2f5);
      this.scene.fog = new THREE.Fog(0x9bd2f5, 22, 46);
      this.world.hemiLight.intensity = 1.35;
      this.world.sunLight.intensity = 2.3;
      this.world.sunLight.color.setHex(0xfff1d6);
      for (const l of this.world.warmFills) l.intensity = 12;
    } else if (atm === 'afternoon') {
      this.scene.background = new THREE.Color(0xa6d8f0);
      this.scene.fog = new THREE.Fog(0xa6d8f0, 22, 46);
      this.world.hemiLight.intensity = 1.28;
      this.world.sunLight.intensity = 2.35;
      this.world.sunLight.color.setHex(0xffe0a3);
      for (const l of this.world.warmFills) l.intensity = 11;
    } else if (atm === 'dusk') {
      this.scene.background = new THREE.Color(0x46547a);
      this.scene.fog = new THREE.Fog(0x46547a, 18, 42);
      this.world.hemiLight.intensity = 1.0;
      this.world.sunLight.intensity = 1.2;
      this.world.sunLight.color.setHex(0xffb57d);
      for (const l of this.world.warmFills) l.intensity = 22;
    } else if (atm === 'night') {
      this.scene.background = new THREE.Color(0x1f2b47);
      this.scene.fog = new THREE.Fog(0x1f2b47, 17, 40);
      this.world.hemiLight.intensity = 0.88;
      this.world.sunLight.intensity = 0.82;
      this.world.sunLight.color.setHex(0xa8c5ff);
      for (const l of this.world.warmFills) l.intensity = 24;
    } else {
      // Storm or Finale
      this.scene.background = new THREE.Color(0x233152);
      this.scene.fog = new THREE.Fog(0x233152, 17, 41);
      this.world.hemiLight.intensity = 0.94;
      this.world.sunLight.intensity = 0.98;
      this.world.sunLight.color.setHex(0xb8d0ff);
      for (const l of this.world.warmFills) l.intensity = 21;
    }
  }

  private updateMissionText(): void {
    const m = this.state.mission;
    const mDef = getMissionDef(m);
    this.state.missionTitle = mDef.title;

    const lootId = this.state.inventory[3]?.id;
    const keyId = this.state.inventory[2]?.id;

    if (m === 1) {
      if (lootId !== 'midnight_cookie' && keyId !== 'patio_key') {
        this.state.missionObjective = 'Sneak to the Kitchen to grab the Cookie & Patio Key!';
      } else if (lootId !== 'midnight_cookie') {
        this.state.missionObjective = 'Grab the Chocolate Chip Cookie from the Kitchen counter!';
      } else if (keyId !== 'patio_key') {
        this.state.missionObjective = 'Grab the Patio Key on the Kitchen counter!';
      } else {
        this.state.missionObjective = "Return to your Kid's Bedroom safe zone!";
      }
    } else if (m === 2) {
      if (lootId !== 'flashlight') {
        this.state.missionObjective = 'Slip through the Patio into the Garden Shed to grab your Flashlight!';
      } else {
        this.state.missionObjective = "Dash back to your Kid's Bedroom with the Flashlight!";
      }
    } else if (m === 3) {
      if (keyId !== 'study_key') {
        const patioLocked = this.world.doorVisuals.get('door_patio_main')?.def.locked &&
          this.world.doorVisuals.get('door_patio_kitchen')?.def.locked;
        if (keyId !== 'patio_key' && patioLocked) {
          this.state.missionObjective = 'Grab the Patio Key by the Dining Table & unlock a Patio Door!';
        } else if (patioLocked) {
          this.state.missionObjective = 'Unlock a Patio Door & sneak to the Garden Shed for the Study Key!';
        } else {
          this.state.missionObjective = 'Sneak to the Backyard Garden Shed to grab the Study Key!';
        }
      } else if (lootId !== 'midnight_cookie') {
        this.state.missionObjective = 'Grab a Midnight Cookie in the Kitchen, or return to Bedroom!';
      } else {
        this.state.missionObjective = "Return to your Kid's Bedroom with the Study Key & Snack!";
      }
    } else if (m === 4) {
      if (this.state.cluesFound < this.state.cluesRequired) {
        this.state.missionObjective = `Gather Secret Clues (${this.state.cluesFound}/${this.state.cluesRequired}) from Kitchen, Living Room & Garden!`;
      } else {
        this.state.missionObjective = "All 3 Clues found! Return to Kid's Bedroom to decode the lock!";
      }
    } else if (m === 5) {
      const studyDoor = this.world.doorVisuals.get('door_study');
      if (studyDoor?.def.locked) {
        this.state.missionObjective = "Unlock Parents' Study (West Living Room) & crack code 2-4-7!";
      } else if (lootId !== 'masterpiece') {
        this.state.missionObjective = "Grab the Masterpiece Drawing from the Parents' Study easel!";
      } else {
        this.state.missionObjective = "Return to Kid's Bedroom with the Masterpiece!";
      }
    } else {
      if (lootId !== 'escape_pack' && keyId !== 'gate_key') {
        this.state.missionObjective = "Grab the Escape Pack (Living Bookshelf) & Gate Key (Study Desk)!";
      } else if (lootId !== 'escape_pack') {
        this.state.missionObjective = 'Grab the Escape Pack by the Living Room Bookshelf!';
      } else if (keyId !== 'gate_key') {
        this.state.missionObjective = "Grab the Gate Key from the Parents' Study Desk!";
      } else {
        this.state.missionObjective = 'Sprint through the Backyard Garden to the Golden Exit Gate (North)!';
      }
    }
  }

  public selectCharacter(choice: CharacterChoice): void {
    this.state.character = choice;
    this.applyCharacterVisibility();
    this.audio.playSfx('ui_click', 0.55);
    if (this.progress) {
      this.progress.preferredCharacter = choice;
      void saveProgress(this.progress);
      this.hud.updateSaveUI(this.progress);
    }
  }

  public startGame(): void {
    this.startMission(1, true);
  }

  public continueGame(): void {
    const m = this.progress?.currentMission ?? 1;
    this.startMission(m, true);
  }

  public startMission(mission: MissionId, fullReset = true): void {
    this.audio.unlock();
    this.audio.playSfx('ui_click', 0.7);
    if (!this.worldReady) {
      this.pendingStartMission = mission;
      this.hud.closeMissionSelect();
      this.hud.showToast(`Loading Mission ${mission}...`);
      return;
    }
    this.hud.closeMissionSelect();
    this.hud.closeMissionCompleteModal();
    this.hud.hideEndModal();
    this.resetWorldForMission(mission, fullReset);
    this.state.screen = 'playing';
    setTouchControls(true);

    if (this.progress) {
      this.progress.currentMission = mission;
      this.progress.hasSave = true;
      void saveProgress(this.progress);
      this.hud.updateSaveUI(this.progress);
    }

    const mDef = getMissionDef(mission);
    this.hud.showToast(`Mission ${mission}: ${mDef.title}!`);
  }

  private async handleResetSave(): Promise<void> {
    this.audio.playSfx('ui_click', 0.6);
    this.progress = await resetProgress();
    this.state.character = this.progress.preferredCharacter;
    this.hud.setCharacterSelection(this.state.character);
    this.applyCharacterVisibility();
    this.hud.updateSaveUI(this.progress);
    this.hud.showToast('Save data cleared!');
  }

  public togglePause(): void {
    if (this.state.screen === 'playing') {
      this.pause();
    } else if (this.state.screen === 'paused') {
      this.resume();
    }
  }

  public pause(): void {
    if (this.state.screen !== 'playing') return;
    this.state.screen = 'paused';
    setTouchControls(false);
    this.hud.showEndModal('paused', 'Game Paused', `Mission ${this.state.mission}: ${this.state.missionTitle}`);
  }

  public resume(): void {
    if (this.state.screen !== 'paused') return;
    this.state.screen = 'playing';
    setTouchControls(true);
    this.hud.hideEndModal();
  }

  private returnToTitle(): void {
    this.hud.hideEndModal();
    this.hud.closeExcuseModal();
    this.hud.closeLockModal();
    this.hud.closeMissionCompleteModal();
    this.resetWorldForMission(1, true);
    this.state.screen = 'title';
    setTouchControls(false);
    if (this.progress) {
      this.hud.updateSaveUI(this.progress);
    }
  }

  private handleEndPrimary(): void {
    this.audio.playSfx('ui_click', 0.6);
    if (this.state.screen === 'paused') {
      this.resume();
    } else if (this.state.screen === 'caught') {
      this.hud.hideEndModal();
      this.resetWorldForMission(this.state.mission, false);
      this.state.screen = 'playing';
      setTouchControls(true);
    } else if (this.state.screen === 'victory') {
      this.startGame();
    }
  }

  private advanceFromMissionComplete(): void {
    this.audio.playSfx('ui_click', 0.65);
    this.hud.closeMissionCompleteModal();
    const cur = this.state.mission;
    if (cur < 6) {
      const next = (cur + 1) as MissionId;
      this.resetWorldForMission(next, false);
      this.state.screen = 'playing';
      setTouchControls(true);
      this.hud.showToast(`Mission ${next}: ${getMissionDef(next).title}!`);
    } else {
      this.state.screen = 'victory';
      setTouchControls(false);
      this.hud.showEndModal(
        'victory',
        'Grand Safari Complete!',
        `You beat all 6 Missions! Total Score: ${this.state.score} • Total Time: ${Math.round(this.state.elapsedSeconds)}s`
      );
    }
  }

  private replayFromMissionComplete(): void {
    this.audio.playSfx('ui_click', 0.6);
    this.hud.closeMissionCompleteModal();
    this.resetWorldForMission(this.state.mission, false);
    this.state.screen = 'playing';
    setTouchControls(true);
  }

  private bindInputs(): void {
    window.addEventListener('keydown', (e) => {
      this.audio.unlock();
      const code = e.code;
      this.keys.add(code);

      if (this.state.screen === 'reflex' && this.state.reflex?.active) {
        if (code === 'Space') e.preventDefault();
        if (code === this.state.reflex.targetKey) {
          this.resolveReflex(true);
        } else if (
          !code.startsWith('KeyW') &&
          !code.startsWith('KeyA') &&
          !code.startsWith('KeyS') &&
          !code.startsWith('KeyD') &&
          !code.startsWith('Arrow') &&
          !code.startsWith('Shift')
        ) {
          // Small penalty on wrong non-movement button mash
          this.state.reflex.remaining = Math.max(0.05, this.state.reflex.remaining - 0.25);
          this.audio.playSfx('lock_tick', 0.5);
        }
        return;
      }

      if (this.state.screen === 'playing') {
        if (code === 'Space') {
          e.preventDefault();
          this.tryInteract();
        } else if (code === 'KeyE') {
          this.useSelectedGadget();
        } else if (code === 'Digit1') {
          this.state.selectedSlot = 0;
          this.useSelectedGadget();
        } else if (code === 'Digit2') {
          this.state.selectedSlot = 1;
          this.useSelectedGadget();
        } else if (code === 'Digit3') {
          this.state.selectedSlot = 2;
        } else if (code === 'Digit4') {
          this.state.selectedSlot = 3;
        } else if (code === 'Escape') {
          this.togglePause();
        }
      } else if (this.state.screen === 'excuse') {
        if (code === 'Digit1' || code === 'Digit2' || code === 'Digit3') {
          const idx = Number(code.replace('Digit', '')) - 1;
          const btns = document.querySelectorAll<HTMLButtonElement>('#excuse-options .excuse-btn');
          btns[idx]?.click();
        }
      } else if (this.state.screen === 'lock') {
        if (code === 'Enter') {
          document.getElementById('btn-lock-try')?.click();
        } else if (code === 'Escape') {
          this.cancelLockModal();
        }
      }
    });

    window.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
    });

    this.canvas.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      this.draggingCam = true;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.draggingCam) return;
      const dx = e.clientX - this.lastPointerX;
      const dy = e.clientY - this.lastPointerY;
      this.lastPointerX = e.clientX;
      this.lastPointerY = e.clientY;
      this.camYaw -= dx * 0.007;
      this.camPitch = Math.max(0.32, Math.min(1.05, this.camPitch + dy * 0.005));
    });

    window.addEventListener('pointerup', () => {
      this.draggingCam = false;
    });

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        this.camDist = Math.max(3.6, Math.min(9.5, this.camDist + e.deltaY * 0.004));
      },
      { passive: true }
    );

    window.addEventListener('resize', () => this.handleResize());
    this.canvas.addEventListener('webglcontextlost', (e) => e.preventDefault());
  }

  private handleResize(): void {
    const parent = this.canvas.parentElement ?? document.body;
    const w = Math.max(300, parent.clientWidth);
    const h = Math.max(200, parent.clientHeight);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.composer.setSize(w, h);
    this.bloomPass.setSize(w, h);
  }

  private loop(nowMs: number): void {
    this.timer.update(nowMs);
    const dt = Math.min(0.05, Math.max(0, this.timer.getDelta()));

    if (this.worldReady) {
      if (this.state.screen === 'playing') {
        this.simAccumulator += dt;
        const fixed = 1 / 60;
        while (this.simAccumulator >= fixed) {
          this.stepSimulation(fixed);
          this.simAccumulator -= fixed;
        }
        this.stepVisualEffects(dt);
      } else if (this.state.screen === 'reflex' && this.state.reflex?.active) {
        this.state.reflex.remaining -= dt;
        if (this.state.reflex.remaining <= 0) {
          this.resolveReflex(false);
        }
        this.stepVisualEffects(dt * 0.15);
      } else if (this.state.screen === 'excuse') {
        this.excuseTimer -= dt;
        this.hud.updateExcuseTimer(Math.max(0, this.excuseTimer));
        if (this.excuseTimer <= 0) {
          this.resolveExcuse(false);
        }
      } else if (this.state.screen === 'title') {
        this.camYaw = Math.PI * 0.5 + Math.sin(nowMs * 0.00035) * 0.25;
        this.stepVisualEffects(dt);
      }
    }

    this.updateCamera(!this.worldReady, dt);
    this.projectNpcMarkers();
    this.hud.update(this.state, this.camYaw);
    this.composer.render();
    requestAnimationFrame((t) => this.loop(t));
  }

  public sim(seconds: number): void {
    if (!this.worldReady) return;
    const steps = Math.max(1, Math.round(seconds * 60));
    const dt = 1 / 60;
    for (let i = 0; i < steps; i++) {
      if (this.state.screen === 'playing') {
        this.stepSimulation(dt);
      } else if (this.state.screen === 'reflex' && this.state.reflex?.active) {
        this.state.reflex.remaining -= dt;
        if (this.state.reflex.remaining <= 0) {
          this.resolveReflex(false);
        }
      }
    }
    this.syncVisuals();
    this.projectNpcMarkers();
    this.hud.update(this.state, this.camYaw);
  }

  private stepSimulation(dt: number): void {
    this.state.elapsedSeconds += dt;
    this.state.missionElapsedSeconds += dt;

    if (this.state.player.invulnTimer > 0) {
      this.state.player.invulnTimer = Math.max(0, this.state.player.invulnTimer - dt);
    }
    if (this.state.player.speedBurstTimer > 0) {
      this.state.player.speedBurstTimer = Math.max(0, this.state.player.speedBurstTimer - dt);
    }

    // Camera keyboard rotation (Q / R)
    if (this.keys.has('KeyQ')) this.camYaw += 2.0 * dt;
    if (this.keys.has('KeyR')) this.camYaw -= 2.0 * dt;

    const hidingSpot = this.state.player.hidingInSpotId
      ? HIDING_SPOTS.find((s) => s.id === this.state.player.hidingInSpotId) ?? null
      : null;

    if (hidingSpot) {
      // Smoothly tuck player inside hiding spot
      this.state.player.x += (hidingSpot.hideX - this.state.player.x) * Math.min(1, dt * 10);
      this.state.player.z += (hidingSpot.hideZ - this.state.player.z) * Math.min(1, dt * 10);
      this.state.player.moving = false;
      this.state.player.crouching = true;
      this.state.player.hidden = true;
      this.state.player.noiseRadius = 0;
    } else {
      // Hardware Gamepad support
      let moveX = 0;
      let moveZ = 0;
      let gpCrouch = false;
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const pad of pads) {
        if (!pad) continue;
        if (Math.abs(pad.axes[0] ?? 0) > 0.2) moveX += pad.axes[0];
        if (Math.abs(pad.axes[1] ?? 0) > 0.2) moveZ += pad.axes[1];
        if (pad.buttons[1]?.pressed) gpCrouch = true;
        break;
      }

      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveZ -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveZ += 1;
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveX -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveX += 1;

      const crouching =
        gpCrouch || this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.keys.has('KeyC');
      this.state.player.crouching = crouching;

      const mag = Math.hypot(moveX, moveZ);
      this.state.player.moving = mag > 0.05;

      if (mag > 0.05) {
        const nx = moveX / mag;
        const nz = moveZ / mag;
        const fwdX = Math.sin(this.camYaw);
        const fwdZ = Math.cos(this.camYaw);
        const rightX = -Math.cos(this.camYaw);
        const rightZ = Math.sin(this.camYaw);

        const worldX = fwdX * -nz + rightX * nx;
        const worldZ = fwdZ * -nz + rightZ * nx;

        const burstMult = this.state.player.speedBurstTimer > 0 ? 1.42 : 1.0;
        const speed = (crouching ? 2.6 : 4.4) * burstMult;
        this.movePlayerWithCollisions(worldX * speed * dt, worldZ * speed * dt);
        this.state.player.yaw = Math.atan2(worldX, worldZ);

        this.playerWalkPhase += dt * (crouching ? 7.5 : 12.5) * burstMult;
        this.playerStepTimer -= dt;
        if (this.playerStepTimer <= 0) {
          this.playerStepTimer = (crouching ? 0.44 : 0.28) / burstMult;
          this.audio.playPlayerFootstep(this.state.player.surface, crouching);
          if (!crouching && this.state.player.surface !== 'rug') {
            this.spawnRipple(this.state.player.x, this.state.player.z, 2.5, 0xfbbf24);
          }
          const dustColor =
            this.state.player.speedBurstTimer > 0
              ? 0x38bdf8
              : this.state.player.surface === 'grass'
                ? 0x86efac
                : 0xfde68a;
          this.spawnDustBurst(this.state.player.x, this.state.player.z, crouching ? 1 : 2, dustColor);
        }
      } else {
        this.playerWalkPhase = 0;
        this.playerStepTimer = 0.08;
      }

      const zone = getRoomAndSurface(this.state.player.x, this.state.player.z);
      this.state.roomName = zone.roomName;
      this.state.player.surface = zone.surface;

      const nearCover = this.coverZones.some(
        (c) => Math.hypot(this.state.player.x - c.x, this.state.player.z - c.z) <= c.radius
      );
      this.state.player.hidden = zone.isSafe || (crouching && nearCover);

      if (!this.state.player.moving) {
        this.state.player.noiseRadius = 0;
      } else {
        const baseNoise = crouching ? 1.8 : 7.8;
        this.state.player.noiseRadius = zone.surface === 'rug' ? baseNoise * 0.48 : baseNoise;
      }
    }

    const zone = getRoomAndSurface(this.state.player.x, this.state.player.z);
    this.state.roomName = zone.roomName;
    this.state.player.surface = zone.surface;

    // Update spatial audio listener
    this.audio.updateListener(
      this.state.player.x,
      1.2,
      this.state.player.z,
      Math.sin(this.camYaw),
      Math.cos(this.camYaw)
    );

    // Animate doors smoothly
    for (const dv of this.world.doorVisuals.values()) {
      const target = dv.def.locked ? 0 : 1;
      dv.openProgress += (target - dv.openProgress) * Math.min(1, dt * 7);
      dv.pivot.rotation.y = dv.openProgress * 1.45;
    }

    this.updateDistractions(dt);
    this.updateNpcs(dt, zone.isSafe);
    this.checkPickupsAndMissionProgress();
    this.updateInteractPrompt();

    this.state.npcs = this.npcs.map<NpcSnapshot>((n) => ({
      id: n.cfg.id,
      role: n.cfg.role,
      name: n.cfg.name,
      x: n.x,
      z: n.z,
      yaw: n.yaw,
      awareness: n.awareness,
      state: n.state,
      stunTimer: n.stunTimer,
      screenX: 0,
      screenY: 0,
      screenVisible: false,
    }));

    const maxAw = this.npcs.reduce((m, n) => Math.max(m, n.awareness), 0);
    this.audio.setAlertIntensity(maxAw);

    this.syncVisuals();
  }

  private movePlayerWithCollisions(dx: number, dz: number): void {
    const r = 0.34;
    const nx = Math.max(HOUSE_BOUNDS.minX, Math.min(HOUSE_BOUNDS.maxX, this.state.player.x + dx));
    let nz = this.state.player.z;

    if (!this.collidesAt(nx, nz, r)) {
      this.state.player.x = nx;
    }
    nz = Math.max(HOUSE_BOUNDS.minZ, Math.min(HOUSE_BOUNDS.maxZ, this.state.player.z + dz));
    if (!this.collidesAt(this.state.player.x, nz, r)) {
      this.state.player.z = nz;
    }
  }

  private collidesAt(x: number, z: number, r: number): boolean {
    for (const c of this.staticColliders) {
      if (x + r > c.minX && x - r < c.maxX && z + r > c.minZ && z - r < c.maxZ) {
        return true;
      }
    }
    for (const dv of this.world.doorVisuals.values()) {
      if (!dv.def.locked) continue;
      const hw = dv.def.axis === 'x' ? dv.def.width / 2 : 0.22;
      const hd = dv.def.axis === 'z' ? dv.def.width / 2 : 0.22;
      if (
        x + r > dv.def.x - hw &&
        x - r < dv.def.x + hw &&
        z + r > dv.def.z - hd &&
        z - r < dv.def.z + hd
      ) {
        return true;
      }
    }
    return false;
  }

  private updateDistractions(dt: number): void {
    for (let i = this.distractions.length - 1; i >= 0; i--) {
      const d = this.distractions[i];
      d.timer -= dt;
      d.soundTimer -= dt;
      d.mesh.rotation.y += dt * 6;
      if (d.soundTimer <= 0) {
        d.soundTimer = 1.6;
        this.audio.playSpatialSfx('toy_rattle', d.x, 0.3, d.z, 0.78);
        this.spawnRipple(d.x, d.z, 5.5, 0x38bdf8);
      }
      if (d.timer <= 0) {
        this.scene.remove(d.mesh);
        this.distractions.splice(i, 1);
      }
    }
  }

  private updateNpcs(dt: number, playerInSafeRoom: boolean): void {
    const px = this.state.player.x;
    const pz = this.state.player.z;
    const tuckedInSpot = Boolean(this.state.player.hidingInSpotId);

    for (const npc of this.npcs) {
      // Stunned state from a Reflex Escape!
      if (npc.stunTimer > 0) {
        npc.stunTimer = Math.max(0, npc.stunTimer - dt);
        npc.awareness = 0;
        npc.state = 'stunned';
        npc.stunGroup.visible = true;
        npc.stunGroup.position.set(npc.x, 1.85, npc.z);
        npc.stunGroup.rotation.y += dt * 5.5;
        npc.conePivot.visible = false;
        if (npc.stunTimer <= 0) {
          npc.stunGroup.visible = false;
          npc.conePivot.visible = true;
          npc.cooldownTimer = 1.4;
          npc.state = 'cooldown';
        }
        continue;
      }

      if (npc.cooldownTimer > 0) {
        npc.cooldownTimer = Math.max(0, npc.cooldownTimer - dt);
        npc.awareness = 0;
        npc.state = 'cooldown';
      }

      let luredBy: ActiveDistraction | null = null;
      const lureRadius = npc.cfg.role === 'sibling' ? 12.5 : npc.cfg.role === 'dad' ? 6.0 : 9.0;
      for (const d of this.distractions) {
        if (Math.hypot(d.x - npc.x, d.z - npc.z) <= lureRadius) {
          luredBy = d;
          break;
        }
      }

      const dist = Math.hypot(px - npc.x, pz - npc.z);
      let seesPlayer = false;
      let hearsPlayer = false;

      const immune = playerInSafeRoom || tuckedInSpot || this.state.player.invulnTimer > 0;
      if (npc.cooldownTimer <= 0 && !immune) {
        const effVision = this.state.player.hidden ? 2.1 : npc.cfg.visionRange;
        if (dist <= effVision) {
          const toPlayerYaw = Math.atan2(px - npc.x, pz - npc.z);
          const angleDiff = Math.abs(this.wrapAngle(toPlayerYaw - npc.yaw));
          const halfFov = ((npc.cfg.visionFovDeg * Math.PI) / 180) * 0.5;
          const inCone = angleDiff <= halfFov;
          const inPeripheral = dist <= npc.cfg.peripheralRange;

          if ((inCone || inPeripheral) && this.hasLineOfSight(npc.x, npc.z, px, pz)) {
            seesPlayer = true;
          }
        }

        const effectiveNoise = this.state.player.noiseRadius;
        if (effectiveNoise > 0 && dist <= Math.min(npc.cfg.hearingRange, effectiveNoise)) {
          hearsPlayer = true;
        }
      }

      if (seesPlayer && !luredBy) {
        const prev = npc.awareness;
        const rate = (dist < 3.0 ? 1.05 : 0.52) * this.awarenessMult;
        npc.awareness = Math.min(1, npc.awareness + rate * dt);
        if (prev < 0.25 && npc.awareness >= 0.25) {
          this.audio.playSfx('alert_notice', 0.65);
        }
        npc.targetX = px;
        npc.targetZ = pz;
        npc.state = npc.awareness >= 0.45 ? 'chase' : 'investigate';
      } else if (luredBy) {
        npc.awareness = Math.max(0, npc.awareness - 0.5 * dt);
        npc.state = 'investigate';
        npc.targetX = luredBy.x;
        npc.targetZ = luredBy.z;
      } else if (hearsPlayer) {
        const hearRate = (npc.cfg.role === 'mom' ? 0.58 : 0.34) * this.awarenessMult;
        npc.awareness = Math.min(0.85, npc.awareness + hearRate * dt);
        npc.state = 'investigate';
        npc.targetX = px;
        npc.targetZ = pz;
        npc.investigateTimer = 2.5;
      } else {
        npc.awareness = Math.max(0, npc.awareness - 0.36 * dt);
        if (npc.state === 'chase' && npc.awareness < 0.2) {
          npc.state = 'investigate';
          npc.investigateTimer = 2.0;
        }
      }

      // Trigger caught / excuse / reflex escape!
      if (npc.awareness >= 1.0 && npc.cooldownTimer <= 0 && !immune) {
        if (npc.cfg.role === 'sibling') {
          if (dist <= 1.3) {
            this.handleCaughtBy(npc);
            return;
          }
        } else {
          this.handleCaughtBy(npc);
          return;
        }
      }

      // Movement toward target / patrol waypoint
      let goalX = npc.cfg.waypoints[npc.wpIndex].x;
      let goalZ = npc.cfg.waypoints[npc.wpIndex].z;
      let moveSpeed = npc.cfg.speed * this.speedMult;

      if (npc.state === 'chase') {
        goalX = npc.targetX;
        goalZ = npc.targetZ;
        moveSpeed = npc.cfg.chaseSpeed * this.speedMult;
      } else if (npc.state === 'investigate') {
        goalX = npc.targetX;
        goalZ = npc.targetZ;
        moveSpeed = npc.cfg.speed * 1.12 * this.speedMult;
        if (!luredBy && Math.hypot(goalX - npc.x, goalZ - npc.z) < 0.6) {
          npc.investigateTimer -= dt;
          if (npc.investigateTimer <= 0) {
            npc.state = 'patrol';
          }
        }
      }

      const dx = goalX - npc.x;
      const dz = goalZ - npc.z;
      const dGoal = Math.hypot(dx, dz);

      if (dGoal > 0.25) {
        const vx = (dx / dGoal) * moveSpeed * dt;
        const vz = (dz / dGoal) * moveSpeed * dt;
        if (!this.collidesAt(npc.x + vx, npc.z, 0.32)) npc.x += vx;
        if (!this.collidesAt(npc.x, npc.z + vz, 0.32)) npc.z += vz;

        const targetYaw = Math.atan2(dx, dz);
        const diff = this.wrapAngle(targetYaw - npc.yaw);
        npc.yaw = this.wrapAngle(npc.yaw + diff * Math.min(1, dt * 8));
        npc.walkPhase += dt * moveSpeed * 4.2;

        npc.stepTimer -= dt;
        if (npc.stepTimer <= 0) {
          npc.stepTimer = npc.cfg.stepInterval / (moveSpeed / npc.cfg.speed);
          if (npc.cfg.role === 'dad') {
            this.audio.playSpatialSfx('step_heavy', npc.x, 0.2, npc.z, 0.95);
            this.spawnRipple(npc.x, npc.z, 1.8, 0xf97316);
          } else {
            this.audio.playSpatialSfx('step_wood', npc.x, 0.2, npc.z, 0.38);
          }
        }
      } else if (npc.state === 'patrol') {
        npc.wpIndex = (npc.wpIndex + 1) % npc.cfg.waypoints.length;
      }

      if (npc.cfg.role === 'grandma') {
        npc.humTimer -= dt;
        if (npc.humTimer <= 0) {
          npc.humTimer = 4.5 + Math.random() * 2.5;
          this.audio.playSpatialSfx('grandma_hum', npc.x, 1.4, npc.z, 0.72);
          this.spawnRipple(npc.x, npc.z, 2.2, 0x5eead4);
        }
      }

      // Vision cone & hearing ring feedback
      if (npc.state === 'chase' || npc.awareness > 0.65) {
        npc.coneMat.color.setHex(0xef4444);
        npc.coneMat.opacity = 0.34;
        npc.hearingMat.opacity = npc.cfg.role === 'mom' ? 0.26 : 0.14;
      } else if (npc.state === 'investigate' || npc.awareness > 0.2) {
        npc.coneMat.color.setHex(0xf97316);
        npc.coneMat.opacity = 0.26;
        npc.hearingMat.opacity = npc.cfg.role === 'mom' ? 0.24 : 0.12;
      } else {
        npc.coneMat.color.setHex(0xfacc15);
        npc.coneMat.opacity = 0.17;
        npc.hearingMat.opacity = npc.cfg.role === 'mom' ? 0.12 : 0.0;
      }
    }
  }

  private hasLineOfSight(x0: number, z0: number, x1: number, z1: number): boolean {
    const start = new THREE.Vector3(x0, 1.25, z0);
    const end = new THREE.Vector3(x1, this.state.player.crouching ? 0.62 : 0.98, z1);
    const dir = end.clone().sub(start);
    const dist = dir.length();
    if (dist < 0.05) return true;
    dir.normalize();
    this.raycaster.set(start, dir);
    this.raycaster.far = dist;
    const hits = this.raycaster.intersectObjects(this.world.sightBlockers, false);
    return hits.length === 0;
  }

  private handleCaughtBy(npc: NpcRuntime): void {
    // 1. Mother: distinct Excuse challenge
    if (npc.cfg.role === 'mom') {
      this.audio.playSfx('alert_notice', 0.8);
      this.state.screen = 'excuse';
      setTouchControls(false);
      this.excuseTimer = this.momExcusesThisMission === 0 ? 6.5 : 4.2;
      this.momExcusesThisMission += 1;
      const hasLoot = Boolean(this.state.inventory[3]);
      this.hud.openExcuseModal(this.state.roomName, hasLoot);
      npc.cooldownTimer = 4.5;
      npc.awareness = 0;
      return;
    }

    // 2. Father: High-stakes 1-per-mission tight Reflex Escape (1.15s)
    if (npc.cfg.role === 'dad') {
      if (this.state.dadReflexLeft > 0) {
        this.triggerReflexEscape(
          npc,
          1.15,
          { code: 'Space', label: 'SPACE' },
          'Dad reached out! Press [SPACE] or Tap fast to slip away (1x/mission)!'
        );
        return;
      }
      this.triggerBusted(npc);
      return;
    }

    // 3. Elder Sibling: Dodgeable chase Reflex Escape (1.45s)
    if (npc.cfg.role === 'sibling') {
      const key = REFLEX_KEYS[Math.floor(Math.random() * REFLEX_KEYS.length)];
      this.triggerReflexEscape(
        npc,
        1.45,
        key,
        `Alex is lunging! Press [${key.label}] or Tap to juke & stun!`
      );
      return;
    }

    // 4. Grandma: Gentle Reflex Escape (1.55s)
    const key = REFLEX_KEYS[Math.floor(Math.random() * REFLEX_KEYS.length)];
    this.triggerReflexEscape(
      npc,
      1.55,
      key,
      `Grandma spotted you! Press [${key.label}] or Tap to duck past!`
    );
  }

  private triggerReflexEscape(
    npc: NpcRuntime,
    duration: number,
    key: { code: string; label: string },
    promptText: string
  ): void {
    this.audio.playSfx('reflex_trigger', 0.85);
    this.state.screen = 'reflex';
    setTouchControls(false);
    this.state.reflex = {
      active: true,
      npcId: npc.cfg.id,
      npcName: npc.cfg.name,
      npcRole: npc.cfg.role,
      promptText,
      targetKey: key.code,
      targetKeyLabel: key.label,
      remaining: duration,
      duration,
    };
  }

  private resolveReflex(success: boolean): void {
    const reflex = this.state.reflex;
    this.state.reflex = null;
    if (!reflex) return;

    const npc = this.npcs.find((n) => n.cfg.id === reflex.npcId);
    if (!success) {
      if (npc) {
        this.triggerBusted(npc);
      } else {
        this.state.screen = 'caught';
        this.hud.showEndModal('caught', 'Busted!', 'Your reflex window ran out!');
      }
      return;
    }

    this.audio.playSfx('reflex_success', 0.9);
    this.state.reflexEscapes += 1;
    this.missionReflexCount += 1;

    if (reflex.npcRole === 'dad') {
      this.state.dadReflexLeft = Math.max(0, this.state.dadReflexLeft - 1);
    }

    const pts = reflex.npcRole === 'dad' ? 120 : reflex.npcRole === 'sibling' ? 100 : 90;
    this.state.score += pts;

    if (npc) {
      npc.stunTimer = reflex.npcRole === 'dad' ? 2.5 : reflex.npcRole === 'sibling' ? 2.8 : 3.0;
      npc.state = 'stunned';
      npc.awareness = 0;
      npc.stunGroup.visible = true;
      this.spawnDustBurst(npc.x, npc.z, 8, 0xfbbf24);
    }

    this.state.player.invulnTimer = 2.4;
    this.state.player.speedBurstTimer = 2.2;
    this.spawnDustBurst(this.state.player.x, this.state.player.z, 8, 0x38bdf8);

    this.state.screen = 'playing';
    setTouchControls(true);
    this.hud.showToast(`Reflex Escape! Stunned ${reflex.npcName.split(' ')[0]} (+${pts} pts) & Sprint Burst!`);
  }

  private triggerBusted(npc: NpcRuntime): void {
    this.state.caughtCount += 1;
    this.missionCaughtCount += 1;
    this.audio.playSfx('caught', 0.85);
    this.state.screen = 'caught';
    setTouchControls(false);
    const msg =
      npc.cfg.role === 'dad'
        ? "Dad caught you! You only get 1 Dad Reflex Escape per mission — watch his heavy footsteps!"
        : npc.cfg.role === 'sibling'
          ? 'Alex caught up and tattled! Time your Reflex Dodge or toss a Wind-up Toy (E)!'
          : 'Grandma noticed you right beside her! Hide in wardrobes or bushes when she nears.';
    this.hud.showEndModal('caught', `Caught by ${npc.cfg.name}!`, msg);
  }

  private resolveExcuse(good: boolean): void {
    this.hud.closeExcuseModal();
    if (good) {
      this.audio.playSfx('excuse_pass', 0.8);
      this.state.excusesPassed += 1;
      this.missionExcuseCount += 1;
      this.state.score += 100;
      this.state.player.invulnTimer = 1.6;
      this.state.screen = 'playing';
      setTouchControls(true);
      this.hud.showToast('Whew! Mom bought your excuse (+100 pts)!');
    } else {
      this.state.caughtCount += 1;
      this.missionCaughtCount += 1;
      this.audio.playSfx('caught', 0.85);
      this.state.screen = 'caught';
      setTouchControls(false);
      this.hud.showEndModal(
        'caught',
        "Mom Didn't Buy It!",
        'Pick a realistic excuse that fits the room you are in!'
      );
    }
  }

  private checkPickupsAndMissionProgress(): void {
    const px = this.state.player.x;
    const pz = this.state.player.z;

    for (const pv of this.world.pickupVisuals.values()) {
      if (pv.def.collected || !pv.root.visible) continue;
      if (Math.hypot(px - pv.def.x, pz - pv.def.z) <= 1.2) {
        this.collectPickup(pv.def.id);
      }
    }

    const m = this.state.mission;
    const lootId = this.state.inventory[3]?.id;
    const keyId = this.state.inventory[2]?.id;

    // Mission 6 finishes at the North Garden Escape Gate!
    if (m === 6) {
      if (lootId === 'escape_pack' && keyId === 'gate_key' && Math.hypot(px - 0, pz - 15.0) <= 1.7) {
        this.completeCurrentMission(750);
      }
      return;
    }

    // Missions 1..5 finish by returning to Kid's Bedroom safe zone
    const inBedroom = px < -4.8 && pz < -2.4;
    if (!inBedroom) return;

    if (m === 1 && lootId === 'midnight_cookie' && keyId === 'patio_key') {
      this.completeCurrentMission(250);
    } else if (m === 2 && lootId === 'flashlight') {
      this.completeCurrentMission(350);
    } else if (m === 3 && keyId === 'study_key') {
      this.completeCurrentMission(lootId === 'midnight_cookie' ? 500 : 400);
    } else if (m === 4 && this.state.cluesFound >= this.state.cluesRequired) {
      this.completeCurrentMission(500);
    } else if (m === 5 && lootId === 'masterpiece') {
      this.completeCurrentMission(650);
    }
  }

  private completeCurrentMission(bonusPts: number): void {
    const m = this.state.mission;
    const mDef = getMissionDef(m);
    this.audio.playSfx('mission_win', 0.9);
    this.state.score += bonusPts;

    const elapsed = Math.max(1, Math.round(this.state.missionElapsedSeconds));
    let stars = 1;
    if (elapsed <= mDef.parTimeSec && this.missionCaughtCount === 0) {
      stars = 3;
    } else if (elapsed <= mDef.parTimeSec * 1.45 || this.missionCaughtCount === 0) {
      stars = 2;
    }
    if (stars >= 2) {
      setTimeout(() => this.audio.playSfx('star_earn', 0.7), 220);
    }

    const scoreEarned = this.state.score - this.missionStartScore;
    const summary: MissionSummary = {
      missionId: m,
      missionTitle: mDef.title,
      elapsedSec: elapsed,
      stars,
      scoreEarned,
      reflexEscapes: this.missionReflexCount,
      excusesPassed: this.missionExcuseCount,
      caughtCount: this.missionCaughtCount,
    };
    this.state.lastMissionSummary = summary;

    // Save progression cleanly!
    if (this.progress) {
      const prev = this.progress.missions[m] ?? { completed: false, bestTimeSec: null, bestScore: 0, stars: 0 };
      this.progress.missions[m] = {
        completed: true,
        bestTimeSec: prev.bestTimeSec === null ? elapsed : Math.min(prev.bestTimeSec, elapsed),
        bestScore: Math.max(prev.bestScore, scoreEarned),
        stars: Math.max(prev.stars, stars),
      };
      this.progress.unlockedMission = Math.max(
        this.progress.unlockedMission,
        Math.min(6, m + 1)
      ) as MissionId;
      this.progress.currentMission = Math.min(6, m + 1) as MissionId;
      this.progress.bestTotalScore = Math.max(this.progress.bestTotalScore, this.state.score);
      this.progress.hasSave = true;
      void saveProgress(this.progress);
      this.hud.updateSaveUI(this.progress);
    }

    this.state.screen = 'mission_complete';
    setTouchControls(false);
    this.hud.showMissionCompleteModal(summary);
  }

  private collectPickup(pickupId: string): void {
    const pv = this.world.pickupVisuals.get(pickupId);
    if (!pv || pv.def.collected) return;
    pv.def.collected = true;
    pv.root.visible = false;
    this.audio.playSfx('pickup', 0.78);
    this.state.score += 75;

    if (pv.def.itemId === 'recon_clue') {
      this.state.cluesFound += 1;
      const clueItem: InventoryItem = {
        id: 'recon_clue',
        name: `Clues (${this.state.cluesFound}/${this.state.cluesRequired})`,
        icon: '📄',
        kind: 'loot',
        count: this.state.cluesFound,
      };
      this.state.inventory[3] = clueItem;
      this.hud.showToast(`Found ${pv.def.name} (${this.state.cluesFound}/${this.state.cluesRequired})!`);
      this.updateMissionText();
      return;
    }

    const item: InventoryItem = {
      id: pv.def.itemId,
      name: pv.def.name,
      icon: pv.def.icon,
      kind: pv.def.kind,
      count: 1,
    };

    if (item.kind === 'distraction') {
      const existing = this.state.inventory[0];
      if (existing && existing.id === item.id) {
        existing.count += 1;
      } else {
        this.state.inventory[0] = item;
      }
    } else if (item.kind === 'key') {
      this.state.inventory[2] = item;
    } else {
      this.state.inventory[3] = item;
    }

    this.hud.showToast(`Picked up ${item.icon} ${item.name}!`);
    this.updateMissionText();
  }

  private findNearbyHidingSpot(px: number, pz: number): HidingSpot | null {
    let best: HidingSpot | null = null;
    let bestDist = Infinity;
    for (const spot of HIDING_SPOTS) {
      const d = Math.hypot(px - spot.entryX, pz - spot.entryZ);
      if (d <= spot.radius && d < bestDist) {
        best = spot;
        bestDist = d;
      }
    }
    return best;
  }

  private updateInteractPrompt(): void {
    if (this.state.player.hidingInSpotId) {
      this.hud.setInteractPrompt(`Exit ${this.state.player.hidingLabel ?? 'Hiding Spot'}`, true);
      return;
    }

    const px = this.state.player.x;
    const pz = this.state.player.z;

    for (const pv of this.world.pickupVisuals.values()) {
      if (!pv.def.collected && pv.root.visible && Math.hypot(px - pv.def.x, pz - pv.def.z) < 1.8) {
        this.hud.setInteractPrompt(`Pick up ${pv.def.name}`);
        return;
      }
    }

    for (const dv of this.world.doorVisuals.values()) {
      if (dv.def.locked && Math.hypot(px - dv.def.x, pz - dv.def.z) < 2.2) {
        this.hud.setInteractPrompt(`Unlock ${dv.def.label}`);
        return;
      }
    }

    const spot = this.findNearbyHidingSpot(px, pz);
    if (spot) {
      this.hud.setInteractPrompt(`Hide: ${spot.label}`, true);
      return;
    }

    this.hud.setInteractPrompt(null);
  }

  public tryInteract(): void {
    if (this.state.screen !== 'playing') return;

    // Exit hiding spot if currently inside one
    if (this.state.player.hidingInSpotId) {
      const spot = HIDING_SPOTS.find((s) => s.id === this.state.player.hidingInSpotId);
      if (spot) {
        this.state.player.x = spot.entryX;
        this.state.player.z = spot.entryZ;
      }
      this.state.player.hidingInSpotId = null;
      this.state.player.hidingLabel = null;
      this.state.player.crouching = false;
      this.audio.playSfx('hide_in', 0.65, 1.15);
      this.spawnDustBurst(this.state.player.x, this.state.player.z, 4, 0x2dd4bf);
      this.hud.showToast('Stepped out of cover!');
      this.updateInteractPrompt();
      return;
    }

    const px = this.state.player.x;
    const pz = this.state.player.z;

    for (const pv of this.world.pickupVisuals.values()) {
      if (!pv.def.collected && pv.root.visible && Math.hypot(px - pv.def.x, pz - pv.def.z) < 2.0) {
        this.collectPickup(pv.def.id);
        return;
      }
    }

    for (const dv of this.world.doorVisuals.values()) {
      if (dv.def.locked && Math.hypot(px - dv.def.x, pz - dv.def.z) < 2.4) {
        const keySlot = this.state.inventory[2];
        if (dv.def.requiresKey && keySlot?.id !== dv.def.requiresKey) {
          this.audio.playSfx('ui_click', 0.6);
          this.hud.showToast(`Locked! Need the ${dv.def.requiresKey === 'study_key' ? 'Study Key' : 'Patio Key'}!`);
          return;
        }
        if (dv.def.requiresLockPuzzle) {
          this.audio.playSfx('lock_tick', 0.7);
          this.pendingLockDoorId = dv.def.id;
          this.state.screen = 'lock';
          setTouchControls(false);
          this.hud.openLockModal();
          return;
        }
        dv.def.locked = false;
        this.audio.playSfx('door_unlock', 0.8);
        this.hud.showToast(`Unlocked ${dv.def.label}!`);
        this.updateMissionText();
        return;
      }
    }

    // Enter interactive hiding spot!
    const spot = this.findNearbyHidingSpot(px, pz);
    if (spot) {
      this.state.player.hidingInSpotId = spot.id;
      this.state.player.hidingLabel = spot.label;
      this.state.player.hidden = true;
      this.audio.playSfx('hide_in', 0.72, 0.95);
      this.spawnDustBurst(spot.entryX, spot.entryZ, 5, 0x2dd4bf);
      this.hud.showToast(`Hidden inside ${spot.label}! Press [Space] to exit.`);
      this.updateInteractPrompt();
    }
  }

  private resolveLockAttempt(digits: [number, number, number]): void {
    this.audio.playSfx('lock_tick', 0.7);
    if (digits[0] === STUDY_CODE[0] && digits[1] === STUDY_CODE[1] && digits[2] === STUDY_CODE[2]) {
      this.hud.closeLockModal();
      const dv = this.pendingLockDoorId ? this.world.doorVisuals.get(this.pendingLockDoorId) : null;
      if (dv) dv.def.locked = false;
      this.pendingLockDoorId = null;
      this.audio.playSfx('door_unlock', 0.9);
      this.state.score += 150;
      this.state.screen = 'playing';
      setTouchControls(true);
      this.hud.showToast("Parents' Study Unlocked! (+150) Grab the Masterpiece!");
      this.updateMissionText();
    } else {
      this.hud.showToast('Wrong combo! Check the Sticky Note clue: 2 • 4 • 7');
    }
  }

  private cancelLockModal(): void {
    this.hud.closeLockModal();
    this.pendingLockDoorId = null;
    this.state.screen = 'playing';
    setTouchControls(true);
  }

  public useSelectedGadget(): void {
    if (this.state.screen !== 'playing') return;
    if (this.state.player.hidingInSpotId) {
      this.hud.showToast('Exit your hiding spot before tossing a gadget!');
      return;
    }
    const slotIdx = this.state.selectedSlot <= 1 ? this.state.selectedSlot : 0;
    const item = this.state.inventory[slotIdx];
    if (!item || item.kind !== 'distraction' || item.count <= 0) {
      this.hud.showToast('No distraction gadgets left in that slot!');
      return;
    }

    item.count -= 1;
    if (item.count <= 0) {
      this.state.inventory[slotIdx] = null;
    }

    const dropX = this.state.player.x + Math.sin(this.state.player.yaw) * 0.9;
    const dropZ = this.state.player.z + Math.cos(this.state.player.yaw) * 0.9;
    const proto = this.world.models.get('item_toy.glb');
    const group = new THREE.Group();
    group.position.set(dropX, 0.15, dropZ);
    if (proto) {
      group.add(proto.clone(true));
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.45, 0.56, 24),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, side: THREE.DoubleSide, transparent: true, opacity: 0.7 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.11;
    group.add(ring);
    this.scene.add(group);

    this.distractions.push({
      x: dropX,
      z: dropZ,
      timer: 7.5,
      mesh: group,
      ring,
      soundTimer: 0.05,
    });
    this.hud.showToast(`Deployed ${item.name} distraction!`);
  }

  private spawnRipple(x: number, z: number, maxRadius: number, colorHex: number): void {
    const geo = new THREE.RingGeometry(0.2, 0.3, 28);
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, 0.035, z);
    this.scene.add(mesh);
    this.ripples.push({ mesh, mat, age: 0, maxAge: 0.75, maxRadius });
  }

  private spawnDustBurst(x: number, z: number, count: number, colorHex: number): void {
    for (let i = 0; i < count; i++) {
      const mat = new THREE.MeshBasicMaterial({
        color: colorHex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      });
      const mesh = new THREE.Mesh(this.dustGeo, mat);
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.5 + Math.random() * 1.1;
      mesh.position.set(x + Math.cos(ang) * 0.14, 0.08, z + Math.sin(ang) * 0.14);
      this.scene.add(mesh);
      this.dustParticles.push({
        mesh,
        mat,
        vx: Math.cos(ang) * spd,
        vy: 0.8 + Math.random() * 0.9,
        vz: Math.sin(ang) * spd,
        age: 0,
        maxAge: 0.42 + Math.random() * 0.18,
      });
    }
  }

  private stepVisualEffects(dt: number): void {
    const t = performance.now() * 0.0025;
    for (const pv of this.world.pickupVisuals.values()) {
      if (!pv.root.visible) continue;
      pv.root.position.y = 0.32 + Math.sin(t + pv.def.x) * 0.08;
      pv.root.rotation.y += dt * 1.6;
    }

    this.world.bedroomBeacon.scale.setScalar(1 + Math.sin(t * 2) * 0.06);
    if (this.world.escapeBeacon.visible) {
      this.world.escapeBeacon.children[0].scale.setScalar(1 + Math.sin(t * 3) * 0.08);
    }

    // Pulse nearby hiding spot ring
    for (const spot of HIDING_SPOTS) {
      const ring = this.world.hideSpotRings.get(spot.id);
      if (!ring) continue;
      const d = Math.hypot(this.state.player.x - spot.entryX, this.state.player.z - spot.entryZ);
      const mat = ring.material as THREE.MeshBasicMaterial;
      if (d <= spot.radius) {
        mat.opacity = 0.72;
        ring.scale.setScalar(1.12 + Math.sin(t * 4) * 0.08);
      } else {
        mat.opacity = 0.24;
        ring.scale.setScalar(1.0);
      }
    }

    // Expanding sound ripples
    for (let i = this.ripples.length - 1; i >= 0; i--) {
      const r = this.ripples[i];
      r.age += dt;
      const p = r.age / r.maxAge;
      if (p >= 1) {
        this.scene.remove(r.mesh);
        r.mesh.geometry.dispose();
        r.mat.dispose();
        this.ripples.splice(i, 1);
      } else {
        const s = 1 + p * r.maxRadius * 3.0;
        r.mesh.scale.setScalar(s);
        r.mat.opacity = (1 - p) * 0.6;
      }
    }

    // Footstep dust & burst particles
    for (let i = this.dustParticles.length - 1; i >= 0; i--) {
      const p = this.dustParticles[i];
      p.age += dt;
      const k = p.age / p.maxAge;
      if (k >= 1) {
        this.scene.remove(p.mesh);
        p.mat.dispose();
        this.dustParticles.splice(i, 1);
      } else {
        p.mesh.position.x += p.vx * dt;
        p.mesh.position.y += p.vy * dt;
        p.mesh.position.z += p.vz * dt;
        p.mesh.scale.setScalar(1 - k * 0.65);
        p.mat.opacity = (1 - k) * 0.72;
      }
    }

    // Thunderstorm rain & lightning flashes
    if (this.state.thunderstormActive) {
      const posAttr = this.world.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < posAttr.count; i++) {
        let y = posAttr.getY(i) - dt * 15;
        if (y < 0.2) y = 11.5;
        posAttr.setY(i, y);
      }
      posAttr.needsUpdate = true;

      this.lightningTimer -= dt;
      if (this.lightningTimer <= 0) {
        this.lightningTimer = 5.5 + Math.random() * 5.5;
        this.lightningFlash = 1.0;
        this.audio.playSfx('thunder_crack', 0.85);
      }
      if (this.lightningFlash > 0) {
        this.lightningFlash = Math.max(0, this.lightningFlash - dt * 3.8);
        this.world.lightningLight.intensity = this.lightningFlash * 5.2;
      } else {
        this.world.lightningLight.intensity = 0;
      }
    } else {
      this.world.lightningLight.intensity = 0;
    }
  }

  private syncVisuals(): void {
    const p = this.state.player;
    const spot = p.hidingInSpotId ? HIDING_SPOTS.find((s) => s.id === p.hidingInSpotId) : null;

    if (spot) {
      this.activePlayerRig.root.visible = spot.kind !== 'wardrobe';
      this.activePlayerRig.root.scale.setScalar(0.68);
      this.activePlayerRig.root.position.set(p.x, spot.kind === 'bed' ? -0.35 : -0.22, p.z);
    } else {
      this.activePlayerRig.root.visible = true;
      this.activePlayerRig.root.scale.setScalar(1.0);
      this.activePlayerRig.root.position.set(p.x, p.crouching ? -0.14 : 0, p.z);
    }

    this.activePlayerRig.root.rotation.y = p.yaw;
    this.animateRig(this.activePlayerRig, p.moving ? this.playerWalkPhase : 0, p.crouching);

    for (const npc of this.npcs) {
      npc.rig.root.position.set(npc.x, 0, npc.z);
      npc.rig.root.rotation.y = npc.yaw;
      npc.conePivot.position.set(npc.x, 0.04, npc.z);
      npc.conePivot.rotation.y = npc.yaw;
      npc.hearingRing.position.set(npc.x, 0.032, npc.z);
      this.animateRig(npc.rig, npc.state === 'stunned' ? 0 : npc.walkPhase, false);
      if (npc.rig.torso) {
        npc.rig.torso.rotation.z = npc.state === 'stunned' ? Math.sin(performance.now() * 0.018) * 0.2 : 0;
      }
    }

    this.world.sunLight.position.set(p.x + 12, 22, p.z + 10);
    this.world.sunLight.target.position.set(p.x, 0, p.z);
  }

  private animateRig(rig: CharacterRig, phase: number, crouching: boolean): void {
    const swing = phase === 0 ? 0 : Math.sin(phase) * 0.55;
    if (rig.leftLeg) rig.leftLeg.rotation.x = swing;
    if (rig.rightLeg) rig.rightLeg.rotation.x = -swing;
    if (rig.leftArm) rig.leftArm.rotation.x = -swing * 0.75;
    if (rig.rightArm) rig.rightArm.rotation.x = swing * 0.75;
    if (rig.torso) rig.torso.rotation.x = crouching ? 0.34 : 0.0;
    if (rig.head) rig.head.rotation.x = crouching ? -0.25 : 0.0;
  }

  private projectNpcMarkers(): void {
    const w = this.canvas.clientWidth || 1280;
    const h = this.canvas.clientHeight || 720;
    const v = new THREE.Vector3();

    for (let i = 0; i < this.npcs.length; i++) {
      const npc = this.npcs[i];
      const snap = this.state.npcs[i];
      if (!snap) continue;
      v.set(npc.x, 2.05, npc.z).project(this.camera);
      const visible = v.z >= -1 && v.z <= 1;
      snap.screenVisible = visible;
      snap.screenX = (v.x * 0.5 + 0.5) * w;
      snap.screenY = (-v.y * 0.5 + 0.5) * h;
    }
  }

  private updateCamera(snap = false, dt = 0.016): void {
    // Dynamic FOV & distance offset based on stealth / sprint / hiding / reflex
    let targetFov = 52;
    let targetDistOffset = 0;
    if (this.state.screen === 'reflex') {
      targetFov = 43;
      targetDistOffset = -1.1;
    } else if (this.state.player.hidingInSpotId) {
      targetFov = 45;
      targetDistOffset = -1.25;
    } else if (this.state.player.speedBurstTimer > 0) {
      targetFov = 60;
      targetDistOffset = 0.55;
    } else if (this.state.player.crouching) {
      targetFov = 48;
      targetDistOffset = -0.45;
    }

    const lerpK = snap ? 1 : Math.min(1, dt * 7);
    const nextFov = this.currentFov + (targetFov - this.currentFov) * lerpK;
    if (Math.abs(nextFov - this.currentFov) > 0.02) {
      this.currentFov = nextFov;
      this.camera.fov = nextFov;
      this.camera.updateProjectionMatrix();
    }
    this.currentDistOffset += (targetDistOffset - this.currentDistOffset) * lerpK;

    const spot = this.state.player.hidingInSpotId
      ? HIDING_SPOTS.find((s) => s.id === this.state.player.hidingInSpotId) ?? null
      : null;

    const effDist = Math.max(2.4, this.camDist + this.currentDistOffset);
    const px = spot ? spot.entryX : this.state.player.x;
    const pz = spot ? spot.entryZ : this.state.player.z;
    const target = new THREE.Vector3(px, spot ? 1.05 : 1.15, pz);

    let useYaw = this.camYaw;
    if (spot && (spot.kind === 'wardrobe' || spot.kind === 'bed')) {
      const outX = spot.entryX - spot.hideX;
      const outZ = spot.entryZ - spot.hideZ;
      if (Math.hypot(outX, outZ) > 0.1) {
        const peekYaw = Math.atan2(-outX, -outZ);
        const diff = this.wrapAngle(peekYaw - useYaw);
        if (Math.abs(diff) > 0.35) {
          this.camYaw = this.wrapAngle(this.camYaw + diff * Math.min(1, dt * 9));
          useYaw = this.camYaw;
        }
      }
    }

    const horiz = Math.cos(this.camPitch) * effDist;
    const vert = Math.sin(this.camPitch) * effDist + 0.85;
    const ideal = new THREE.Vector3(
      px - Math.sin(useYaw) * horiz,
      vert,
      pz - Math.cos(useYaw) * horiz
    );

    const dir = ideal.clone().sub(target);
    const maxLen = dir.length();
    if (maxLen > 0.1 && this.world?.sightBlockers) {
      dir.normalize();
      this.raycaster.set(target, dir);
      this.raycaster.far = maxLen;
      const hits = this.raycaster.intersectObjects(this.world.sightBlockers, false);
      if (hits.length > 0 && hits[0].distance < maxLen) {
        const pull = Math.max(1.9, hits[0].distance - 0.35);
        ideal.copy(target).addScaledVector(dir, pull);
      }
    }

    if (snap) {
      this.camera.position.copy(ideal);
    } else {
      this.camera.position.lerp(ideal, 0.25);
    }
    this.camera.lookAt(target);
  }

  private wrapAngle(a: number): number {
    while (a > Math.PI) a -= Math.PI * 2;
    while (a < -Math.PI) a += Math.PI * 2;
    return a;
  }

  private registerDebugHandle(): void {
    const handle: GameHandle = {
      state: this.state,
      sim: (seconds: number) => this.sim(seconds),
      pause: () => this.pause(),
      resume: () => this.resume(),
      startGame: () => this.startGame(),
      startMission: (m: MissionId) => this.startMission(m, true),
      selectCharacter: (c: CharacterChoice) => this.selectCharacter(c),
      moveTo: (x: number, z: number) => {
        this.state.player.x = x;
        this.state.player.z = z;
        if (this.worldReady) {
          this.syncVisuals();
        }
      },
      setMission: (m: MissionId) => {
        if (!this.worldReady) {
          this.pendingStartMission = m;
          return;
        }
        this.resetWorldForMission(m, false);
        this.updateCamera(true);
      },
    };
    window.game = handle;
  }
}
