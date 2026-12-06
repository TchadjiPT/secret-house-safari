import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { computeBoundsTree, disposeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import { FURNITURE, HIDING_SPOTS, INITIAL_DOORS, INITIAL_PICKUPS, WALL_SEGMENTS } from './levelData';
import type { DoorDef, PickupDef } from './types';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.BufferGeometry.prototype.disposeBoundsTree = disposeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

export interface DoorVisual {
  def: DoorDef;
  pivot: THREE.Group;
  mesh: THREE.Mesh;
  openProgress: number;
}

export interface PickupVisual {
  def: PickupDef;
  root: THREE.Group;
  ring: THREE.Mesh;
}

export interface CharacterRig {
  root: THREE.Group;
  torso: THREE.Object3D | null;
  head: THREE.Object3D | null;
  leftArm: THREE.Object3D | null;
  rightArm: THREE.Object3D | null;
  leftLeg: THREE.Object3D | null;
  rightLeg: THREE.Object3D | null;
}

export interface WorldVisuals {
  sightBlockers: THREE.Object3D[];
  doorVisuals: Map<string, DoorVisual>;
  pickupVisuals: Map<string, PickupVisual>;
  hideSpotRings: Map<string, THREE.Mesh>;
  models: Map<string, THREE.Group>;
  rainPoints: THREE.Points;
  lightningLight: THREE.DirectionalLight;
  hemiLight: THREE.HemisphereLight;
  sunLight: THREE.DirectionalLight;
  warmFills: THREE.PointLight[];
  bedroomBeacon: THREE.Mesh;
  escapeBeacon: THREE.Group;
}

export function extractRig(sceneRoot: THREE.Object3D): CharacterRig {
  const root = new THREE.Group();
  root.add(sceneRoot);
  return {
    root,
    torso: sceneRoot.getObjectByName('torso_pivot') ?? null,
    head: sceneRoot.getObjectByName('head_pivot') ?? null,
    leftArm: sceneRoot.getObjectByName('left_arm_pivot') ?? null,
    rightArm: sceneRoot.getObjectByName('right_arm_pivot') ?? null,
    leftLeg: sceneRoot.getObjectByName('left_leg_pivot') ?? null,
    rightLeg: sceneRoot.getObjectByName('right_leg_pivot') ?? null,
  };
}

async function loadTiledTex(
  loader: THREE.TextureLoader,
  url: string,
  repX: number,
  repY: number,
  isColor: boolean
): Promise<THREE.Texture> {
  const tex = await loader.loadAsync(url);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repX, repY);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.anisotropy = 4;
  return tex;
}

export async function buildWorld(scene: THREE.Scene): Promise<WorldVisuals> {
  const texLoader = new THREE.TextureLoader();
  const gltfLoader = new GLTFLoader();

  // Lighting: rich warm indoor/outdoor lighting
  const hemiLight = new THREE.HemisphereLight(0xfff5e4, 0x5c4738, 1.35);
  scene.add(hemiLight);

  const sunLight = new THREE.DirectionalLight(0xfff1d6, 2.3);
  sunLight.position.set(12, 22, 10);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.near = 2;
  sunLight.shadow.camera.far = 56;
  sunLight.shadow.camera.left = -16;
  sunLight.shadow.camera.right = 16;
  sunLight.shadow.camera.top = 18;
  sunLight.shadow.camera.bottom = -16;
  sunLight.shadow.bias = -0.0008;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Warm indoor ceiling fill lights
  const warmFill1 = new THREE.PointLight(0xffdfb0, 14, 18, 1.5);
  warmFill1.position.set(0, 3.2, -2);
  scene.add(warmFill1);

  const warmFill2 = new THREE.PointLight(0xffe6c2, 12, 16, 1.5);
  warmFill2.position.set(8, 3.2, -2);
  scene.add(warmFill2);

  const warmFill3 = new THREE.PointLight(0xffe0ad, 10, 14, 1.5);
  warmFill3.position.set(-8, 3.0, -6);
  scene.add(warmFill3);

  const warmFill4 = new THREE.PointLight(0xffd79e, 10, 14, 1.5);
  warmFill4.position.set(-8, 3.0, 2);
  scene.add(warmFill4);

  const warmFills = [warmFill1, warmFill2, warmFill3, warmFill4];

  const lightningLight = new THREE.DirectionalLight(0xcbe5ff, 0);
  lightningLight.position.set(-10, 20, 16);
  scene.add(lightningLight);

  // Load all textures in parallel
  const [
    woodTex,
    woodNorm,
    woodRough,
    tileTex,
    grassTex,
    patioTex,
    patioNorm,
    patioRough,
    rugTex,
    wallTex,
    fenceTex,
  ] = await Promise.all([
    loadTiledTex(texLoader, 'assets/textures/wood_floor.png', 5, 5, true),
    loadTiledTex(texLoader, 'assets/textures/wood_floor_normal.png', 5, 5, false),
    loadTiledTex(texLoader, 'assets/textures/wood_floor_roughness.png', 5, 5, false),
    loadTiledTex(texLoader, 'assets/textures/kitchen_tile.png', 3.5, 6, true),
    loadTiledTex(texLoader, 'assets/textures/grass_lawn.png', 7, 4, true),
    loadTiledTex(texLoader, 'assets/textures/patio_stone.png', 5, 1.5, true),
    loadTiledTex(texLoader, 'assets/textures/patio_stone_normal.png', 5, 1.5, false),
    loadTiledTex(texLoader, 'assets/textures/patio_stone_roughness.png', 5, 1.5, false),
    loadTiledTex(texLoader, 'assets/textures/rug_pattern.png', 1, 1, true),
    loadTiledTex(texLoader, 'assets/textures/wall_plaster.png', 4, 1, true),
    loadTiledTex(texLoader, 'assets/textures/fence_wood.png', 6, 1, true),
  ]);

  const floorGroup = new THREE.Group();
  scene.add(floorGroup);

  const addFloor = (w: number, d: number, x: number, z: number, y: number, mat: THREE.Material) => {
    const geo = new THREE.PlaneGeometry(w, d);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y, z);
    mesh.receiveShadow = true;
    floorGroup.add(mesh);
    return mesh;
  };

  const woodMat = new THREE.MeshStandardMaterial({
    map: woodTex,
    normalMap: woodNorm,
    roughnessMap: woodRough,
    roughness: 0.72,
    metalness: 0.04,
  });
  const tileMat = new THREE.MeshStandardMaterial({ map: tileTex, roughness: 0.42, metalness: 0.05 });
  const grassMat = new THREE.MeshStandardMaterial({ map: grassTex, roughness: 0.92, metalness: 0.0 });
  const patioMat = new THREE.MeshStandardMaterial({
    map: patioTex,
    normalMap: patioNorm,
    roughnessMap: patioRough,
    roughness: 0.85,
  });
  const rugMat = new THREE.MeshStandardMaterial({ map: rugTex, roughness: 0.95 });

  addFloor(16, 16, -4, -2, 0, woodMat);
  addFloor(8, 16, 8, -2, 0, tileMat);
  addFloor(30, 12, 0, 12, -0.01, grassMat);
  addFloor(15, 2.8, 2.5, 7.4, 0.015, patioMat);
  addFloor(5.2, 5.2, 0, -0.8, 0.02, rugMat);
  addFloor(3.2, 2.8, -7.8, -6.0, 0.02, rugMat);
  addFloor(3.6, 3.2, -7.8, 2.0, 0.02, rugMat);

  // Safe Zone Beacon in Kid's Bedroom
  const beaconGeo = new THREE.RingGeometry(0.9, 1.15, 32);
  const beaconMat = new THREE.MeshBasicMaterial({
    color: 0x34d399,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.55,
  });
  const bedroomBeacon = new THREE.Mesh(beaconGeo, beaconMat);
  bedroomBeacon.rotation.x = -Math.PI / 2;
  bedroomBeacon.position.set(-7.8, 0.035, -6.0);
  scene.add(bedroomBeacon);

  // Mission 6 Grand Escape Gate Beacon (North Backyard)
  const escapeBeacon = new THREE.Group();
  escapeBeacon.position.set(0, 0, 15.0);
  const escRing = new THREE.Mesh(
    new THREE.RingGeometry(0.95, 1.3, 32),
    new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    })
  );
  escRing.rotation.x = -Math.PI / 2;
  escRing.position.y = 0.04;
  escapeBeacon.add(escRing);

  const escPillarGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.8, 12);
  const escPillarMat = new THREE.MeshStandardMaterial({
    color: 0xfbbf24,
    emissive: 0xf59e0b,
    emissiveIntensity: 0.7,
    roughness: 0.3,
  });
  for (const sx of [-1.0, 1.0]) {
    const post = new THREE.Mesh(escPillarGeo, escPillarMat);
    post.position.set(sx, 0.9, 0.5);
    escapeBeacon.add(post);
  }
  const arch = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.16, 0.16), escPillarMat);
  arch.position.set(0, 1.82, 0.5);
  escapeBeacon.add(arch);
  escapeBeacon.visible = false;
  scene.add(escapeBeacon);

  // Walls & Fences
  const sightBlockers: THREE.Object3D[] = [];
  const plasterMat = new THREE.MeshStandardMaterial({ map: wallTex, roughness: 0.86 });
  const fenceMat = new THREE.MeshStandardMaterial({ map: fenceTex, roughness: 0.82 });
  const trimMat = new THREE.MeshStandardMaterial({ color: 0x7c4f2b, roughness: 0.55 });

  for (const w of WALL_SEGMENTS) {
    const geo = new THREE.BoxGeometry(w.w, w.h, w.d);
    geo.computeBoundsTree();
    const isFence = w.id.startsWith('fence_');
    const mat = isFence ? fenceMat : plasterMat;
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(w.x, w.h / 2, w.z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    scene.add(mesh);

    if (!isFence) {
      const trimGeo = new THREE.BoxGeometry(w.w + 0.02, 0.14, w.d + 0.02);
      const trim = new THREE.Mesh(trimGeo, trimMat);
      trim.position.set(w.x, 0.071, w.z);
      scene.add(trim);
    }

    if (w.blocksSight) {
      sightBlockers.push(mesh);
    }
  }

  // Doors
  const doorVisuals = new Map<string, DoorVisual>();
  for (const d of INITIAL_DOORS) {
    const pivot = new THREE.Group();
    const hingeX = d.axis === 'x' ? d.x - d.width / 2 : d.x;
    const hingeZ = d.axis === 'z' ? d.z - d.width / 2 : d.z;
    pivot.position.set(hingeX, 0, hingeZ);

    const doorGeo =
      d.axis === 'x'
        ? new THREE.BoxGeometry(d.width, 2.15, 0.14)
        : new THREE.BoxGeometry(0.14, 2.15, d.width);
    doorGeo.computeBoundsTree();

    const isStudy = d.id === 'door_study';
    const doorMat = new THREE.MeshStandardMaterial({
      color: isStudy ? 0x7c4327 : 0x5ba4a4,
      roughness: 0.48,
    });
    const mesh = new THREE.Mesh(doorGeo, doorMat);
    mesh.position.set(d.axis === 'x' ? d.width / 2 : 0, 1.075, d.axis === 'z' ? d.width / 2 : 0);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    pivot.add(mesh);

    const brassMat = new THREE.MeshStandardMaterial({ color: 0xfbbf24, metalness: 0.8, roughness: 0.25 });
    const panelMat = new THREE.MeshStandardMaterial({ color: isStudy ? 0x5c2f1b : 0x3f8484, roughness: 0.55 });
    const panelGeo =
      d.axis === 'x'
        ? new THREE.BoxGeometry(d.width * 0.72, 1.55, 0.18)
        : new THREE.BoxGeometry(0.18, 1.55, d.width * 0.72);
    const panel = new THREE.Mesh(panelGeo, panelMat);
    panel.position.copy(mesh.position);
    pivot.add(panel);

    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.08, 12, 10), brassMat);
    knob.position.set(
      d.axis === 'x' ? d.width * 0.84 : 0.11,
      1.0,
      d.axis === 'z' ? d.width * 0.84 : 0.11
    );
    pivot.add(knob);
    if (isStudy) {
      const knobBack = knob.clone();
      knobBack.position.x = -0.11;
      pivot.add(knobBack);
      const lockPlate = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.28, 0.28), brassMat);
      lockPlate.position.set(0, 1.25, d.width * 0.5);
      pivot.add(lockPlate);
    }

    scene.add(pivot);
    sightBlockers.push(mesh);
    doorVisuals.set(d.id, {
      def: { ...d },
      pivot,
      mesh,
      openProgress: 0,
    });
  }

  // Load all unique GLB models
  const modelNames = new Set<string>([
    'kid_boy.glb',
    'kid_girl.glb',
    'dad.glb',
    'mom.glb',
    'grandma.glb',
    'sibling.glb',
    ...FURNITURE.map((f) => f.model),
    ...INITIAL_PICKUPS.map((p) => p.model),
  ]);

  const models = new Map<string, THREE.Group>();
  await Promise.all(
    Array.from(modelNames).map(async (file) => {
      const gltf = await gltfLoader.loadAsync(`assets/models/${file}`);
      gltf.scene.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          const m = obj as THREE.Mesh;
          m.castShadow = true;
          m.receiveShadow = true;
        }
      });
      models.set(file, gltf.scene);
    })
  );

  // Place Furniture
  for (const f of FURNITURE) {
    const proto = models.get(f.model);
    if (!proto) continue;
    const inst = proto.clone(true);
    inst.position.set(f.x, 0, f.z);
    inst.rotation.y = f.rotY;
    if (f.scale) inst.scale.setScalar(f.scale);
    scene.add(inst);

    if (f.collider?.blocksSight) {
      const boxGeo = new THREE.BoxGeometry(f.collider.w, f.collider.h, f.collider.d);
      boxGeo.computeBoundsTree();
      const boxMesh = new THREE.Mesh(boxGeo, new THREE.MeshBasicMaterial({ visible: false }));
      boxMesh.position.set(f.x, f.collider.h / 2, f.z);
      scene.add(boxMesh);
      sightBlockers.push(boxMesh);
    }
  }

  // Subtle floor markers for interactive Hiding Spots
  const hideSpotRings = new Map<string, THREE.Mesh>();
  for (const spot of HIDING_SPOTS) {
    const rGeo = new THREE.RingGeometry(0.42, 0.56, 24);
    const rMat = new THREE.MeshBasicMaterial({
      color: 0x2dd4bf,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const rMesh = new THREE.Mesh(rGeo, rMat);
    rMesh.rotation.x = -Math.PI / 2;
    rMesh.position.set(spot.entryX, 0.03, spot.entryZ);
    scene.add(rMesh);
    hideSpotRings.set(spot.id, rMesh);
  }

  // Place Pickups
  const pickupVisuals = new Map<string, PickupVisual>();
  for (const p of INITIAL_PICKUPS) {
    const proto = models.get(p.model);
    const root = new THREE.Group();
    root.position.set(p.x, 0.35, p.z);
    if (proto) {
      const mesh = proto.clone(true);
      mesh.scale.setScalar(1.35);
      root.add(mesh);
    }
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.38, 0.5, 24),
      new THREE.MeshBasicMaterial({
        color: p.kind === 'key' ? 0xfbbf24 : p.kind === 'loot' ? 0x34d399 : 0x60a5fa,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.78,
      })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = -0.31;
    root.add(ring);
    scene.add(root);

    pickupVisuals.set(p.id, {
      def: { ...p },
      root,
      ring,
    });
  }

  // Rain particles for Storm missions
  const rainCount = 650;
  const rainPos = new Float32Array(rainCount * 3);
  for (let i = 0; i < rainCount; i++) {
    rainPos[i * 3] = (Math.random() - 0.5) * 28;
    rainPos[i * 3 + 1] = Math.random() * 11 + 0.5;
    rainPos[i * 3 + 2] = 5.8 + Math.random() * 12.2;
  }
  const rainGeo = new THREE.BufferGeometry();
  rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPos, 3));
  const rainMat = new THREE.PointsMaterial({
    color: 0xbbe2ff,
    size: 0.085,
    transparent: true,
    opacity: 0.58,
  });
  const rainPoints = new THREE.Points(rainGeo, rainMat);
  rainPoints.visible = false;
  scene.add(rainPoints);

  return {
    sightBlockers,
    doorVisuals,
    pickupVisuals,
    hideSpotRings,
    models,
    rainPoints,
    lightningLight,
    hemiLight,
    sunLight,
    warmFills,
    bedroomBeacon,
    escapeBeacon,
  };
}
