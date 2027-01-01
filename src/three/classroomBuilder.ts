import * as THREE from 'three';
import { applyEmberCandleGlow } from './emberCandleGlow';
import { applyCandleSunPenumbra } from './candleSunPenumbra';
import { applyFloorSunSheen } from './floorSunSheen';
import {
  CLASSROOM_DIMENSIONS,
  DESK_DIMENSIONS,
  RITUAL_DESK_POS,
  computeClassroomDeskGrid,
  computeStudentChairPose,
  computeStudentDeskPose,
} from '../studio/presets';
import { RITUAL_CHAIR_LOCAL_POS, RITUAL_CHAIR_ROTATION_Y } from '../studio/ritualPlacement';
import { computeCandleCornerPlacements } from '../studio/magic';
import {
  type CandleLifecycleRuntime,
  createInitialCandleRuntime,
} from '../studio/candles';
import {
  WINDOW_BAY_CENTERS_Z,
  WINDOW_GEOMETRY_SPEC,
  WINDOW_BAY_CENTER_Y,
  WINDOW_PIER_SPECS,
} from '../studio/windAndWindow';
import { computeWallPillarSpecs } from '../studio/wallPillars';
import { buildCorridorWallBoards, type CorridorWallRig } from './corridorWallBuilder';
import {
  CURTAIN_COUNT_DEFAULT,
  CURTAIN_GAP_DEFAULTS_CM,
  CURTAIN_PANEL_CENTER_Y,
  CURTAIN_TRACK_OFFSET_X,
  CURTAIN_WALL_OFFSET_X,
  CURTAIN_PANEL_HEIGHT,
  computeCurtainLayoutKey,
  computeCurtainPanelSpecs,
  curtainGapsFromCm,
  type CurtainGaps,
  type CurtainPanelSpec,
} from '../studio/curtainLayout';
import {
  buildCurtainPanelMesh,
  createCurtainMaterials,
  type CurtainSunUniforms,
  type CurtainClothUniforms,
  type CurtainWindUniforms,
} from './curtainRig';
import { RitualPaperRig } from './RitualPaperRig';
import {
  type SchoolPropsRig,
  buildFrontWallSchoolProps,
} from './schoolPropBuilder';
import {
  type RearEquipmentRig,
  buildRearClassroomEquipment,
} from './rearEquipmentBuilder';
import { buildRealisticCandleFlame } from './candleFlameBuilder';
import {
  type ClassroomClutterRig,
  buildClassroomClutter,
} from './classroomClutterBuilder';
import { type TextureBundle, createFallbackMagicCircleCanvas } from './textures';

export interface SlotAnchor {
  defaultGroup: THREE.Group;
  customAnchor: THREE.Group;
  isRitual?: boolean;
  baseZ?: number;
}

export interface CandleRig {
  group: THREE.Group;
  defaultBodyGroup: THREE.Group;
  customBodyAnchor: THREE.Group;
  /** Brass dish, apart from the candle body so that a replacement model can stand on it. */
  saucer: THREE.Mesh;
  waxMaterial: THREE.MeshStandardMaterial;
  flameGroup: THREE.Group;
  flameScalePivot: THREE.Group;
  innerFlame: THREE.Mesh;
  outerFlame: THREE.Mesh;
  outerMaterial: THREE.ShaderMaterial;
  innerMaterial: THREE.ShaderMaterial;
  wickMaterial: THREE.ShaderMaterial;
  smokePoints: THREE.Mesh;
  smokeMaterial: THREE.ShaderMaterial;
  wickTipPos: THREE.Vector3;
  haloSprite: THREE.Sprite;
  light: THREE.PointLight;
  defaultLightPos: THREE.Vector3;
  laggedTiltX: number;
  laggedTiltZ: number;
  baseIntensityFactor: number;
  phaseOffset: number;
  baseY: number;
  runtime: CandleLifecycleRuntime;
}

export interface WindowBayRig {
  bayIndex: number;
  leftSash: THREE.Group;
  rightSash: THREE.Group;
}

export const DESK_WOOD_ROUGHNESS = 0.88;

export interface ClassroomRig {
  root: THREE.Group;
  otherDesksGroup: THREE.Group;
  ritualDeskGroup: THREE.Group;
  /**
   * Parent of ritualPropsGroup (paper + candles). It sits at the origin of whichever desk the
   * props are on: the ritual desk by default, or a student desk holder. Position / rotation
   * stay 0 for now; a future on-desk nudge would set them here.
   */
  ritualPropsMount: THREE.Group;
  ritualPropsGroup: THREE.Group;
  ritualChairGroup: THREE.Group;
  /** Holder group (floor origin, per-desk shift / tilt) of the student desk at (col, row); null for the ritual desk. */
  getDeskHolder: (col: number, row: number) => THREE.Group | null;
  /** Holder group of the student chair belonging to the desk at (col, row); null for the ritual desk. */
  getChairHolder: (col: number, row: number) => THREE.Group | null;
  curtainsGroup: THREE.Group;
  curtainPanels: THREE.Object3D[];
  curtainSlots: SlotAnchor[];
  curtainSunUniforms: CurtainSunUniforms;
  curtainWindUniforms: CurtainWindUniforms;
  curtainClothUniforms: CurtainClothUniforms;
  /** Desk tops, chair seats and backrests. */
  deskWoodMaterial: THREE.MeshStandardMaterial;
  curtainMaterial: THREE.MeshPhysicalMaterial;
  /**
   * Rebuilds the default curtain panels for a new count / gaps (1-8 panels on the 4 windows).
   * curtainPanels / curtainSlots are updated in place; custom curtain assets must be re-applied.
   */
  rebuildCurtainPanels: (count: number, gaps: CurtainGaps) => void;
  /** Layout the curtain panels are currently built with (key + one spec per panel). */
  curtainLayout: { key: string; specs: CurtainPanelSpec[] };
  windowBays: WindowBayRig[];
  windowSlots: SlotAnchor[];
  schoolProps: SchoolPropsRig;
  rearEquipment: RearEquipmentRig;
  corridorWall: CorridorWallRig;
  /** 深夜「非常灯の緑」: hidden (and out of the shaders) in every other light. */
  exitGlow: { group: THREE.Group; light: THREE.SpotLight };
  clutter: ClassroomClutterRig;
  chalkboardSlot: SlotAnchor;
  deskSlots: SlotAnchor[];
  chairSlots: SlotAnchor[];
  chalkboardMesh: THREE.Mesh;
  windowGlassMaterials: THREE.MeshPhysicalMaterial[];
  ceilingTubeMaterial: THREE.MeshStandardMaterial;
  ceilingFillLights: THREE.PointLight[];
  ritualPaperRig: RitualPaperRig;
  paperMesh: THREE.Mesh;
  paperMaterial: THREE.MeshStandardMaterial;
  magicCircleMesh: THREE.Mesh;
  magicCircleMaterial: THREE.MeshStandardMaterial;
  candles: CandleRig[];
  dispose: () => void;
}

function createFlameTeardropGeometry(radius: number, height: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(radius * 0.68, height * 0.14),
    new THREE.Vector2(radius, height * 0.34),
    new THREE.Vector2(radius * 0.76, height * 0.58),
    new THREE.Vector2(radius * 0.34, height * 0.82),
    new THREE.Vector2(0.0, height),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

function createCandlePillarGeometry(radius: number, height: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(radius * 1.04, 0),
    new THREE.Vector2(radius * 1.02, height * 0.12),
    new THREE.Vector2(radius, height * 0.85),
    new THREE.Vector2(radius * 0.96, height * 0.98),
    new THREE.Vector2(radius * 0.72, height * 0.96),
    new THREE.Vector2(radius * 0.3, height * 0.91),
    new THREE.Vector2(0, height * 0.9),
  ];
  return new THREE.LatheGeometry(pts, 18);
}

function createSaucerGeometry(radius: number): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [
    new THREE.Vector2(0, 0),
    new THREE.Vector2(radius * 0.68, 0),
    new THREE.Vector2(radius * 0.86, 0.003),
    new THREE.Vector2(radius, 0.0085),
    new THREE.Vector2(radius * 0.94, 0.0095),
    new THREE.Vector2(radius * 0.74, 0.0045),
    new THREE.Vector2(0, 0.0035),
  ];
  return new THREE.LatheGeometry(pts, 20);
}

export function buildClassroomScene(
  textures: TextureBundle,
  _isSoftwareGl: boolean,
  maxAnisotropy = 4,
): ClassroomRig {
  const root = new THREE.Group();
  root.name = 'ClassroomRoot';

  const disposables: Array<{ dispose: () => void }> = [];
  const track = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };

  const { width: roomW, depth: roomD, height: roomH } = CLASSROOM_DIMENSIONS;
  const halfW = roomW / 2; // 4.3
  const halfD = roomD / 2; // 5.2

  // Shared Architectural Materials (PBR: base color, normal, roughness, metalness, AO)
  const floorMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.floorMap,
      normalMap: textures.floorNormalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: textures.floorRoughnessMap,
      roughness: 0.92,
      metalness: 0.04,
      aoMap: textures.floorAoMap,
      aoMapIntensity: 0.78,
      envMapIntensity: 0.85,
    }),
  );
  applyFloorSunSheen(floorMat);

  const wallPlasterMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.wallMap,
      normalMap: textures.wallNormalMap,
      normalScale: new THREE.Vector2(0.28, 0.28),
      roughness: 0.88,
      metalness: 0.0,
    }),
  );

  const wainscotWoodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x9c744c,
      map: textures.deskMap,
      normalMap: textures.deskNormalMap,
      normalScale: new THREE.Vector2(0.3, 0.3),
      roughnessMap: textures.deskRoughnessMap,
      roughness: 0.95,
      metalness: 0.04,
      envMapIntensity: 0.65,
    }),
  );

  const trimWoodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6f4e31,
      roughness: 0.58,
      metalness: 0.04,
    }),
  );

  const ceilingMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.ceilingMap,
      roughness: 0.92,
      metalness: 0.0,
    }),
  );

  const aluminumFrameMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xaab0b6,
      roughness: 0.3,
      metalness: 0.84,
      envMapIntensity: 1.05,
    }),
  );

  const darkMetalMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x2c3138,
      roughness: 0.38,
      metalness: 0.8,
    }),
  );

  const deskWoodMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.deskMap,
      normalMap: textures.deskNormalMap,
      normalScale: new THREE.Vector2(0.35, 0.35),
      roughnessMap: textures.deskRoughnessMap,
      roughness: DESK_WOOD_ROUGHNESS,
      metalness: 0.03,
      envMapIntensity: 0.72,
    }),
  );

  const deskSteelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x6d747d,
      roughness: 0.32,
      metalness: 0.82,
      envMapIntensity: 0.95,
    }),
  );

  const rubberMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x1c1e22,
      roughness: 0.92,
      metalness: 0.02,
    }),
  );

  const contactShadowMat = track(
    new THREE.MeshBasicMaterial({
      map: textures.contactShadowMap,
      transparent: true,
      opacity: 0.28,
      depthWrite: false,
    }),
  );

  // =========================================================================
  // 1. FLOOR, CEILING & WALLS (Solid shell blocks overhead sun except windows)
  // =========================================================================
  const floorGeo = track(new THREE.PlaneGeometry(roomW, roomD));
  floorGeo.setAttribute('uv1', floorGeo.attributes.uv.clone());
  const floorMesh = new THREE.Mesh(floorGeo, floorMat);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.receiveShadow = true;
  root.add(floorMesh);

  const ceilingGeo = track(new THREE.PlaneGeometry(roomW, roomD));
  const ceilingMesh = new THREE.Mesh(ceilingGeo, ceilingMat);
  ceilingMesh.rotation.x = Math.PI / 2;
  ceilingMesh.position.y = roomH;
  ceilingMesh.receiveShadow = true;
  root.add(ceilingMesh);

  // Solid upper roof slab ensures sunlight ONLY enters through the 4 left window bays
  const roofSlab = new THREE.Mesh(
    track(new THREE.BoxGeometry(roomW + 0.6, 0.16, roomD + 0.6)),
    wallPlasterMat,
  );
  roofSlab.position.set(0, roomH + 0.09, 0);
  roofSlab.castShadow = true;
  roofSlab.receiveShadow = false;
  root.add(roofSlab);

  // Structural ceiling beams (5 beams across width)
  const beamGeo = track(new THREE.BoxGeometry(roomW, 0.16, 0.22));
  for (const bz of [-4.6, -2.3, 0.0, 2.3, 4.6]) {
    const beam = new THREE.Mesh(beamGeo, wallPlasterMat);
    beam.position.set(0, roomH - 0.08, bz);
    beam.castShadow = true;
    beam.receiveShadow = true;
    root.add(beam);
  }

  // Front Wall (z = -halfD)
  const frontWall = new THREE.Mesh(track(new THREE.BoxGeometry(roomW, roomH, 0.14)), wallPlasterMat);
  frontWall.position.set(0, roomH / 2, -halfD - 0.07);
  frontWall.castShadow = true;
  frontWall.receiveShadow = true;
  root.add(frontWall);

  // Front Wall Wainscot
  const frontWainscot = new THREE.Mesh(track(new THREE.BoxGeometry(roomW, 1.0, 0.03)), wainscotWoodMat);
  frontWainscot.position.set(0, 0.5, -halfD + 0.015);
  frontWainscot.receiveShadow = true;
  root.add(frontWainscot);

  // Back Wall (z = +halfD)
  const backWall = new THREE.Mesh(track(new THREE.BoxGeometry(roomW, roomH, 0.14)), wallPlasterMat);
  backWall.position.set(0, roomH / 2, halfD + 0.07);
  backWall.castShadow = true;
  backWall.receiveShadow = true;
  root.add(backWall);

  // Back Wall Student Cubby Lockers
  const lockerCabinet = new THREE.Group();
  const lockerBody = new THREE.Mesh(track(new THREE.BoxGeometry(8.2, 1.02, 0.38)), wainscotWoodMat);
  lockerBody.position.set(0.1, 0.51, halfD - 0.19);
  lockerBody.castShadow = true;
  lockerBody.receiveShadow = true;
  lockerCabinet.add(lockerBody);

  const lockerTopTrim = new THREE.Mesh(track(new THREE.BoxGeometry(8.26, 0.035, 0.42)), trimWoodMat);
  lockerTopTrim.position.set(0.1, 1.035, halfD - 0.19);
  lockerTopTrim.castShadow = true;
  lockerTopTrim.receiveShadow = true;
  lockerCabinet.add(lockerTopTrim);

  // Cubby vertical dividers
  const dividerGeo = track(new THREE.BoxGeometry(0.02, 0.92, 0.03));
  for (let i = 0; i <= 12; i++) {
    const div = new THREE.Mesh(dividerGeo, trimWoodMat);
    div.position.set(-3.9 + i * 0.65, 0.52, halfD - 0.375);
    div.receiveShadow = true;
    lockerCabinet.add(div);
  }
  root.add(lockerCabinet);

  // Rear Area Large School Equipment (cork bulletin board, cleaning locker, open storage shelf)
  const rearEquipment = buildRearClassroomEquipment(
    maxAnisotropy,
    track,
    {
      wainscotWoodMat,
      trimWoodMat,
      deskWoodMat,
      aluminumFrameMat,
      darkMetalMat,
    },
    halfD,
  );
  root.add(rearEquipment.root);

  // Corridor wall boards: plain side chalkboard (front half) & green bulletin board (rear half)
  const corridorWall = buildCorridorWallBoards(textures, maxAnisotropy, track, {
    trimWoodMat,
    aluminumFrameMat,
    darkMetalMat,
  });
  root.add(corridorWall.root);

  // Classroom Clutter & Lived-in Student Props (Desk side bags, umbrella stand, trash cans, spare chairs, etc.)
  const clutter = buildClassroomClutter(track, {
    wainscotWoodMat,
    trimWoodMat,
    deskWoodMat,
    aluminumFrameMat,
    darkMetalMat,
  });
  root.add(clutter.root);

  // Right Corridor Wall (x = +halfW)
  const rightWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.14, roomH, roomD)), wallPlasterMat);
  rightWall.position.set(halfW + 0.07, roomH / 2, 0);
  rightWall.castShadow = true;
  rightWall.receiveShadow = true;
  root.add(rightWall);

  const rightWainscot = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 1.02, roomD)), wainscotWoodMat);
  rightWainscot.position.set(halfW - 0.015, 0.51, 0);
  rightWainscot.receiveShadow = true;
  root.add(rightWainscot);

  // Corridor Sliding Doors (2 doors along right wall)
  const frostedGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdce4ea,
      roughness: 0.42,
      metalness: 0.02,
      transparent: true,
      opacity: 0.65,
    }),
  );
  // White painted door leaf (frame + lower panel). A calm off-white a shade below the wall
  // plaster (#e6e1d6, roughness 0.88) with a similar matte finish, so the door sits in the wall
  // instead of glowing, while the small tone step keeps its outline and panel readable.
  const doorWhiteMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xdedad0,
      roughness: 0.8,
      metalness: 0.0,
      envMapIntensity: 0.85,
    }),
  );
  // 深夜「非常灯の緑」: the exit sign in the corridor shines through the window of the front door
  const exitGlowGroup = new THREE.Group();
  exitGlowGroup.visible = false;
  const exitLight = new THREE.SpotLight(0x4dffb4, 10, 11, 0.95, 0.7, 1.4);
  // Behind the wall; the shadow starts inside the room, so the door itself does not block it
  exitLight.position.set(halfW + 0.3, 2.25, -4.5);
  exitLight.target.position.set(0, 0, -1.2);
  exitLight.castShadow = true;
  exitLight.shadow.mapSize.set(1024, 1024);
  exitLight.shadow.camera.near = 0.55;
  exitLight.shadow.bias = -0.001;
  exitLight.shadow.autoUpdate = false;
  const exitHalo = new THREE.PointLight(0x4dffb4, 0.7, 3.4, 1.4);
  exitHalo.position.set(halfW - 0.75, 1.75, -4.4);
  // The lit pane, just in front of the door leaf (its own glass is inside the leaf): brightest near the sign above
  const paneGeo = track(new THREE.PlaneGeometry(0.94, 0.96, 1, 4));
  const paneColors: number[] = [];
  const paneTop = new THREE.Color(0x4df0a8);
  for (let i = 0; i < paneGeo.attributes.position.count; i++) {
    const level = 0.22 + 0.68 * paneGeo.attributes.uv.getY(i) ** 1.6;
    paneColors.push(paneTop.r * level, paneTop.g * level, paneTop.b * level);
  }
  paneGeo.setAttribute('color', new THREE.Float32BufferAttribute(paneColors, 3));
  const exitPane = new THREE.Mesh(paneGeo, track(new THREE.MeshBasicMaterial({ vertexColors: true })));
  exitPane.position.set(halfW - 0.067, 1.58, -4.5);
  exitPane.rotation.y = -Math.PI / 2;
  exitPane.userData.excludeFromAO = true;
  exitGlowGroup.add(exitLight, exitLight.target, exitHalo, exitPane);
  root.add(exitGlowGroup);
  const exitGlow = { group: exitGlowGroup, light: exitLight };

  for (const dz of [-4.5, 4.5]) {
    const doorGroup = new THREE.Group();
    doorGroup.position.set(halfW - 0.02, 0, dz);

    const frame = new THREE.Mesh(track(new THREE.BoxGeometry(0.08, 2.24, 1.28)), doorWhiteMat);
    frame.position.set(0, 1.12, 0);
    // Receive the same sun shadow as the surrounding wall; without it the light door leaf is
    // lit by the full evening sun and glows while the wall around it is in shade.
    frame.receiveShadow = true;
    doorGroup.add(frame);

    const panel = new THREE.Mesh(track(new THREE.BoxGeometry(0.05, 1.0, 1.14)), doorWhiteMat);
    panel.position.set(-0.02, 0.52, 0);
    panel.receiveShadow = true;
    doorGroup.add(panel);

    const doorGlass = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 1.05, 1.02)), frostedGlassMat);
    doorGlass.position.set(-0.02, 1.58, 0);
    doorGlass.userData.excludeFromAO = true;
    doorGroup.add(doorGlass);

    const handle = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.14, 0.025)), aluminumFrameMat);
    handle.position.set(-0.055, 1.02, 0.44);
    doorGroup.add(handle);

    root.add(doorGroup);
  }

  // =========================================================================
  // 2. LEFT WINDOW WALL & GLASS PANES (x = -halfW = -4.3)
  // =========================================================================
  const windowWallGroup = new THREE.Group();
  const winWallX = -halfW;

  // Lower wall under windows (y = 0..0.92)
  const lowerWinWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.92, roomD)), wallPlasterMat);
  lowerWinWall.position.set(winWallX - 0.09, 0.46, 0);
  lowerWinWall.castShadow = true;
  lowerWinWall.receiveShadow = true;
  windowWallGroup.add(lowerWinWall);

  const lowerWinWainscot = new THREE.Mesh(track(new THREE.BoxGeometry(0.03, 0.9, roomD)), wainscotWoodMat);
  lowerWinWainscot.position.set(winWallX + 0.015, 0.45, 0);
  lowerWinWainscot.receiveShadow = true;
  windowWallGroup.add(lowerWinWainscot);

  // Wooden Window Sill (y = 0.92)
  const sillMesh = new THREE.Mesh(track(new THREE.BoxGeometry(0.28, 0.04, roomD)), trimWoodMat);
  sillMesh.position.set(winWallX - 0.02, 0.93, 0);
  sillMesh.castShadow = true;
  sillMesh.receiveShadow = true;
  windowWallGroup.add(sillMesh);

  // Upper transom header wall (y = 2.68..3.2)
  const upperWinWall = new THREE.Mesh(track(new THREE.BoxGeometry(0.18, 0.54, roomD)), wallPlasterMat);
  upperWinWall.position.set(winWallX - 0.09, 2.93, 0);
  upperWinWall.castShadow = true;
  upperWinWall.receiveShadow = true;
  windowWallGroup.add(upperWinWall);

  // Structural piers around the 4 window bays: the two end piers and the wide centre pier. The two
  // windows on each side of the centre meet frame to frame; each pier meets the bay frames.
  for (const pierSpec of WINDOW_PIER_SPECS) {
    const pier = new THREE.Mesh(track(new THREE.BoxGeometry(0.22, 1.76, pierSpec.width)), wallPlasterMat);
    pier.position.set(winWallX - 0.09, 1.81, pierSpec.z);
    pier.castShadow = true;
    pier.receiveShadow = true;
    windowWallGroup.add(pier);
  }

  // 4 Window Bays with Aluminum Outer Frames, Upper Fixed Transom & Dual-Track Sliding Sashes
  const windowGlassMaterials: THREE.MeshPhysicalMaterial[] = [];
  const bayCenters = WINDOW_BAY_CENTERS_Z;
  const bayWidth = WINDOW_GEOMETRY_SPEC.bayWidth;
  const bayHeight = WINDOW_GEOMETRY_SPEC.bayHeight;
  const bayCenterY = WINDOW_BAY_CENTER_Y;

  const glassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xdff0ff,
      roughness: 0.05,
      metalness: 0.1,
      ior: 1.52,
      reflectivity: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      transparent: true,
      opacity: 0.24,
      envMapIntensity: 1.45,
      depthWrite: false,
    }),
  );
  windowGlassMaterials.push(glassMat);

  const trackGrooveMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4048,
      roughness: 0.55,
      metalness: 0.65,
    }),
  );

  const sashH = 1.22;
  const sashW = WINDOW_GEOMETRY_SPEC.sashWidth;
  const sashCenterY = -0.208;
  const transomCenterY = 0.635;
  const transomH = 0.402;

  const horizRailGeo = track(new THREE.BoxGeometry(0.072, 0.045, bayWidth));
  const vertRailGeo = track(new THREE.BoxGeometry(0.072, bayHeight, 0.042));
  const transomBarGeo = track(new THREE.BoxGeometry(0.072, 0.036, bayWidth));
  const upperMullionGeo = track(new THREE.BoxGeometry(0.042, transomH, 0.034));
  const upperGlassGeo = track(new THREE.PlaneGeometry(bayWidth - 0.08, transomH - 0.02));
  const trackStripGeo = track(new THREE.BoxGeometry(0.008, 0.006, bayWidth - 0.08));

  const sashHorizGeo = track(new THREE.BoxGeometry(0.022, 0.034, sashW));
  const sashVertGeo = track(new THREE.BoxGeometry(0.022, sashH - 0.068, 0.034));
  const sashLatchGeo = track(new THREE.BoxGeometry(0.014, 0.046, 0.014));
  const sashGlassGeo = track(new THREE.PlaneGeometry(sashW - 0.062, sashH - 0.062));

  const windowBays: WindowBayRig[] = [];
  const windowSlots: SlotAnchor[] = [];
  for (let bayIndex = 0; bayIndex < bayCenters.length; bayIndex++) {
    const bz = bayCenters[bayIndex];
    const bayWrapper = new THREE.Group();
    bayWrapper.position.set(winWallX - 0.06, bayCenterY, bz);

    const bay = new THREE.Group();
    bay.name = `ClassroomWindowBay_${bayIndex}`;

    // Outer frame rails cast crisp frame shadows
    const topRail = new THREE.Mesh(horizRailGeo, aluminumFrameMat);
    topRail.position.y = bayHeight / 2 - 0.02;
    topRail.castShadow = true;
    bay.add(topRail);

    const botRail = new THREE.Mesh(horizRailGeo, aluminumFrameMat);
    botRail.position.y = -bayHeight / 2 + 0.02;
    botRail.castShadow = true;
    bay.add(botRail);

    // Parallel dual sliding tracks along bottom rail & transom underside
    for (const tx of [-WINDOW_GEOMETRY_SPEC.trackOffsetX, WINDOW_GEOMETRY_SPEC.trackOffsetX]) {
      const botTrack = new THREE.Mesh(trackStripGeo, trackGrooveMat);
      botTrack.position.set(tx, -bayHeight / 2 + 0.045, 0);
      bay.add(botTrack);

      const topTrack = new THREE.Mesh(trackStripGeo, trackGrooveMat);
      topTrack.position.set(tx, 0.402, 0);
      bay.add(topTrack);
    }

    const leftRail = new THREE.Mesh(vertRailGeo, aluminumFrameMat);
    leftRail.position.z = -bayWidth / 2 + 0.02;
    leftRail.castShadow = true;
    bay.add(leftRail);

    const rightRail = new THREE.Mesh(vertRailGeo, aluminumFrameMat);
    rightRail.position.z = bayWidth / 2 - 0.02;
    rightRail.castShadow = true;
    bay.add(rightRail);

    // Upper fixed transom bar, center mullion & fixed upper glass (classic Japanese school window)
    const transomBar = new THREE.Mesh(transomBarGeo, aluminumFrameMat);
    transomBar.position.y = 0.42;
    transomBar.castShadow = true;
    bay.add(transomBar);

    const upperMullion = new THREE.Mesh(upperMullionGeo, aluminumFrameMat);
    upperMullion.position.set(0, transomCenterY, 0);
    upperMullion.castShadow = true;
    bay.add(upperMullion);

    const upperGlass = new THREE.Mesh(upperGlassGeo, glassMat);
    upperGlass.position.set(0, transomCenterY, 0);
    upperGlass.rotation.y = Math.PI / 2;
    upperGlass.renderOrder = 4;
    upperGlass.userData.excludeFromAO = true;
    bay.add(upperGlass);

    // Helper to build a complete sliding sash (frame + latch + integrated glass pane)
    const createSlidingSash = (isLeft: boolean): THREE.Group => {
      const sash = new THREE.Group();
      const sTop = new THREE.Mesh(sashHorizGeo, aluminumFrameMat);
      sTop.position.y = sashH / 2 - 0.017;
      sTop.castShadow = true;
      sash.add(sTop);

      const sBot = new THREE.Mesh(sashHorizGeo, aluminumFrameMat);
      sBot.position.y = -sashH / 2 + 0.017;
      sBot.castShadow = true;
      sash.add(sBot);

      const sLeft = new THREE.Mesh(sashVertGeo, aluminumFrameMat);
      sLeft.position.z = -sashW / 2 + 0.017;
      sLeft.castShadow = true;
      sash.add(sLeft);

      const sRight = new THREE.Mesh(sashVertGeo, aluminumFrameMat);
      sRight.position.z = sashW / 2 - 0.017;
      sRight.castShadow = true;
      sash.add(sRight);

      // Subtle sash lock latch on inner meeting stile
      const latch = new THREE.Mesh(sashLatchGeo, trackGrooveMat);
      latch.position.set(
        isLeft ? 0.012 : -0.012,
        0.04,
        isLeft ? sashW / 2 - 0.022 : -sashW / 2 + 0.022,
      );
      sash.add(latch);

      const pane = new THREE.Mesh(sashGlassGeo, glassMat);
      pane.rotation.y = Math.PI / 2;
      pane.renderOrder = 4;
      pane.userData.excludeFromAO = true;
      sash.add(pane);

      return sash;
    };

    const leftSash = createSlidingSash(true);
    leftSash.name = `WindowLeftSash_${bayIndex}`;
    leftSash.position.set(
      -WINDOW_GEOMETRY_SPEC.trackOffsetX,
      sashCenterY,
      -WINDOW_GEOMETRY_SPEC.closedSashOffsetZ,
    );
    bay.add(leftSash);

    const rightSash = createSlidingSash(false);
    rightSash.name = `WindowRightSash_${bayIndex}`;
    rightSash.position.set(
      WINDOW_GEOMETRY_SPEC.trackOffsetX,
      sashCenterY,
      WINDOW_GEOMETRY_SPEC.closedSashOffsetZ,
    );
    bay.add(rightSash);

    windowBays.push({ bayIndex, leftSash, rightSash });

    const customWinAnchor = new THREE.Group();
    // Bottom-center of bay opening sits at -bayHeight / 2 locally
    customWinAnchor.position.y = -bayHeight / 2;
    bayWrapper.add(bay);
    bayWrapper.add(customWinAnchor);
    windowWallGroup.add(bayWrapper);

    windowSlots.push({ defaultGroup: bay, customAnchor: customWinAnchor });
  }
  root.add(windowWallGroup);

  // =========================================================================
  // 3. CURTAINS & CURTAIN TRACK
  // =========================================================================
  const curtainsGroup = new THREE.Group();
  const curtainTrack = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.04, 0.03, roomD - 0.6)),
    aluminumFrameMat,
  );
  curtainTrack.position.set(winWallX + CURTAIN_TRACK_OFFSET_X, 2.71, 0);
  curtainsGroup.add(curtainTrack);

  const curtainMats = createCurtainMaterials(textures);
  track(curtainMats.material);
  track(curtainMats.depthMaterial);
  track(curtainMats.aoNormalMaterial);
  track(curtainMats.depthFirstMaterial);

  const runnerGeo = track(new THREE.BoxGeometry(0.012, 0.02, 0.012));
  const runnerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x45484e,
      roughness: 0.52,
      metalness: 0.45,
    }),
  );

  const curtainPanels: THREE.Object3D[] = [];
  const curtainSlots: SlotAnchor[] = [];
  // Panel geometries are owned here (not in `disposables`) so a rebuild can free them
  const curtainPanelGeometries: THREE.BufferGeometry[] = [];
  const curtainLayout: { key: string; specs: CurtainPanelSpec[] } = { key: '', specs: [] };

  const buildCurtainPanels = (count: number, gaps: CurtainGaps): void => {
    for (const panel of curtainPanels) curtainsGroup.remove(panel);
    for (const geo of curtainPanelGeometries) geo.dispose();
    curtainPanels.length = 0;
    curtainSlots.length = 0;
    curtainPanelGeometries.length = 0;

    // Panels are assigned to the 4 windows (1 or 2 per window); each keeps its own closed width.
    const specs = computeCurtainPanelSpecs(count, gaps);
    curtainLayout.key = computeCurtainLayoutKey(count, gaps);
    curtainLayout.specs = specs;

    for (const spec of specs) {
      const slotWrapper = new THREE.Group();
      slotWrapper.rotation.y = Math.PI / 2;
      slotWrapper.position.set(winWallX + CURTAIN_WALL_OFFSET_X + spec.depthOffset, CURTAIN_PANEL_CENTER_Y, spec.fixedEdgeZ);
      slotWrapper.userData.curtainSpec = spec;

      const defaultWrap = new THREE.Group();
      const { panelMesh, geometry, hookXs } = buildCurtainPanelMesh(
        spec.index,
        textures,
        _isSoftwareGl,
        {
          material: curtainMats.material,
          depthMaterial: curtainMats.depthMaterial,
          aoNormalMaterial: curtainMats.aoNormalMaterial,
          depthFirstMaterial: curtainMats.depthFirstMaterial,
        },
        spec.width,
      );
      // Each panel keeps its own geometry: it carries the panel's wind slot and gust seed
      curtainPanelGeometries.push(geometry);
      defaultWrap.add(panelMesh);

      for (const hx of hookXs) {
        const runner = new THREE.Mesh(runnerGeo, runnerMat);
        runner.position.set(hx, CURTAIN_PANEL_HEIGHT * 0.5 + 0.004, 0.006);
        defaultWrap.add(runner);
      }

      const customCurtainAnchor = new THREE.Group();
      // Bottom-center of curtain panel
      customCurtainAnchor.position.y = -CURTAIN_PANEL_HEIGHT / 2;

      slotWrapper.add(defaultWrap);
      slotWrapper.add(customCurtainAnchor);
      curtainPanels.push(slotWrapper);
      curtainSlots.push({
        defaultGroup: defaultWrap,
        customAnchor: customCurtainAnchor,
        baseZ: spec.fixedEdgeZ,
      });
      curtainsGroup.add(slotWrapper);
    }
  };
  buildCurtainPanels(CURTAIN_COUNT_DEFAULT, curtainGapsFromCm(CURTAIN_GAP_DEFAULTS_CM));
  root.add(curtainsGroup);

  // =========================================================================
  // 3b. STRUCTURAL WALL PILLARS (3 on the window wall, 3 on the corridor wall)
  // =========================================================================
  // Floor-to-ceiling plaster pilasters in both corners and the middle of each long wall,
  // let 1cm into the wall and meeting the ceiling beams. Layout lives in studio/wallPillars.
  const wallPillarsGroup = new THREE.Group();
  wallPillarsGroup.name = 'WallPillarsGroup';
  for (const pillarSpec of computeWallPillarSpecs()) {
    for (const seg of pillarSpec.segments) {
      const pillar = new THREE.Mesh(
        track(
          new THREE.BoxGeometry(seg.xMax - seg.xMin, seg.yMax - seg.yMin, seg.zMax - seg.zMin),
        ),
        wallPlasterMat,
      );
      pillar.name = `WallPillar_${pillarSpec.id}`;
      pillar.position.set(
        (seg.xMin + seg.xMax) / 2,
        (seg.yMin + seg.yMax) / 2,
        (seg.zMin + seg.zMax) / 2,
      );
      pillar.castShadow = true;
      pillar.receiveShadow = true;
      wallPillarsGroup.add(pillar);
    }
  }
  root.add(wallPillarsGroup);

  // =========================================================================
  // 4. FRONT CHALKBOARD, PLATFORM, CLOCK & TEACHER PODIUM
  // =========================================================================
  const frontSet = new THREE.Group();

  // Raised wooden platform. Deepened from 1.25m to 1.60m toward the room: the chalkboard-side
  // edge stays at -halfD + 0.055 and the front edge moves to -halfD + 1.655, so there is
  // room for a teacher between the chalkboard and the desk. Width and height unchanged.
  const platformMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.4, 0.12, 1.6)),
    wainscotWoodMat,
  );
  platformMesh.position.set(0, 0.06, -halfD + 0.855);
  platformMesh.receiveShadow = true;
  platformMesh.castShadow = true;
  frontSet.add(platformMesh);

  // Chalkboard Assembly (8 parts) wrapped in slot anchor
  const chalkboardRoot = new THREE.Group();
  chalkboardRoot.position.set(0, 1.62, -halfD + 0.04);

  const chalkboardGroup = new THREE.Group();

  const cbMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: textures.chalkboardWithNotesMap,
      roughnessMap: textures.chalkboardRoughnessMap,
      roughness: 0.82,
      metalness: 0.02,
    }),
  );

  const chalkboardMesh = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.4, 1.24, 0.028)),
    cbMat,
  );
  chalkboardMesh.receiveShadow = true;
  chalkboardGroup.add(chalkboardMesh);

  // Frame rails
  const cbHFrame = track(new THREE.BoxGeometry(4.48, 0.045, 0.05));
  const cbVFrame = track(new THREE.BoxGeometry(0.045, 1.32, 0.05));
  const cbTop = new THREE.Mesh(cbHFrame, trimWoodMat);
  cbTop.position.set(0, 0.64, 0.008);
  chalkboardGroup.add(cbTop);

  const cbBot = new THREE.Mesh(cbHFrame, trimWoodMat);
  cbBot.position.set(0, -0.64, 0.008);
  chalkboardGroup.add(cbBot);

  const cbLeft = new THREE.Mesh(cbVFrame, trimWoodMat);
  cbLeft.position.set(-2.22, 0, 0.008);
  chalkboardGroup.add(cbLeft);

  const cbRight = new THREE.Mesh(cbVFrame, trimWoodMat);
  cbRight.position.set(2.22, 0, 0.008);
  chalkboardGroup.add(cbRight);

  // Chalk tray + eraser + chalk sticks
  const chalkTray = new THREE.Mesh(
    track(new THREE.BoxGeometry(4.44, 0.032, 0.11)),
    aluminumFrameMat,
  );
  chalkTray.position.set(0, -0.665, 0.055);
  chalkTray.castShadow = true;
  chalkboardGroup.add(chalkTray);

  const eraserBody = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.14, 0.035, 0.055)),
    darkMetalMat,
  );
  eraserBody.position.set(-0.65, -0.635, 0.07);
  chalkboardGroup.add(eraserBody);

  const chalkWhiteMat = track(new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.9 }));
  const chalkGeo = track(new THREE.CylinderGeometry(0.006, 0.006, 0.065, 8));
  for (let i = 0; i < 3; i++) {
    const stick = new THREE.Mesh(chalkGeo, chalkWhiteMat);
    stick.rotation.z = Math.PI / 2;
    stick.rotation.y = (i - 1) * 0.18;
    stick.position.set(-0.32 + i * 0.09, -0.642, 0.075);
    chalkboardGroup.add(stick);
  }

  const customChalkboardAnchor = new THREE.Group();
  customChalkboardAnchor.position.set(0, -0.66, 0.02);
  chalkboardRoot.add(chalkboardGroup);
  chalkboardRoot.add(customChalkboardAnchor);
  frontSet.add(chalkboardRoot);

  const chalkboardSlot: SlotAnchor = {
    defaultGroup: chalkboardGroup,
    customAnchor: customChalkboardAnchor,
  };

  // Front-wall school props: upgraded analog wall clock, PA speakers,
  // left/right bulletin boards, layered notices, timetable & contact whiteboard
  const schoolProps = buildFrontWallSchoolProps(
    textures,
    maxAnisotropy,
    track,
    {
      trimWoodMat,
      aluminumFrameMat,
      darkMetalMat,
    },
    -halfD,
  );
  frontSet.add(schoolProps.root);

  root.add(frontSet);

  // =========================================================================
  // 5. CEILING FLUORESCENT FIXTURES & CLASSROOM ARTIFICIAL LIGHTING
  // =========================================================================
  const ceilingTubeMaterial = track(
    new THREE.MeshStandardMaterial({
      color: 0xf4f7fb,
      emissive: new THREE.Color(0xdbe8ff),
      emissiveIntensity: 0.0,
      roughness: 0.25,
      metalness: 0.1,
    }),
  );

  const fixtureHousingGeo = track(new THREE.BoxGeometry(0.24, 0.06, 1.32));
  const tubeGeo = track(new THREE.CylinderGeometry(0.018, 0.018, 1.24, 12));
  const rodGeo = track(new THREE.CylinderGeometry(0.008, 0.008, 0.22, 8));

  for (const fx of [-2.0, 2.0]) {
    for (const fz of [-3.6, -1.2, 1.2, 3.6]) {
      const fixGroup = new THREE.Group();
      fixGroup.position.set(fx, roomH - 0.22, fz);

      const housing = new THREE.Mesh(fixtureHousingGeo, aluminumFrameMat);
      fixGroup.add(housing);

      for (const rz of [-0.48, 0.48]) {
        const rod = new THREE.Mesh(rodGeo, aluminumFrameMat);
        rod.position.set(0, 0.12, rz);
        fixGroup.add(rod);
      }

      for (const tx of [-0.055, 0.055]) {
        const tube = new THREE.Mesh(tubeGeo, ceilingTubeMaterial);
        tube.rotation.x = Math.PI / 2;
        tube.position.set(tx, -0.032, 0);
        fixGroup.add(tube);
      }
      root.add(fixGroup);
    }
  }

  // Three balanced overhead classroom lights (within overall PointLight budget)
  const ceilingFillLights: THREE.PointLight[] = [];
  for (const lz of [-3.2, 0.0, 3.2]) {
    const cLight = new THREE.PointLight(0xeef4ff, 0, 14, 1.5);
    cLight.position.set(0, roomH - 0.45, lz);
    root.add(cLight);
    ceilingFillLights.push(cLight);
  }

  // =========================================================================
  // 6. STUDENT DESKS & CHAIRS (COMPOSITE MULTI-PART MODELS)
  // =========================================================================
  const { width: dW, depth: dD, height: dH, topThickness: dT } = DESK_DIMENSIONS;

  const deskTopGeo = track(new THREE.BoxGeometry(dW, dT, dD));
  const deskTrimGeo = track(new THREE.BoxGeometry(dW + 0.006, dT * 0.72, dD + 0.006));
  const deskCubbyGeo = track(new THREE.BoxGeometry(dW - 0.08, 0.012, dD - 0.08));
  const deskSideWallGeo = track(new THREE.BoxGeometry(0.012, 0.09, dD - 0.08));
  const deskLegGeo = track(new THREE.CylinderGeometry(0.013, 0.012, dH - dT, 10));
  const deskFootGeo = track(new THREE.CylinderGeometry(0.015, 0.016, 0.025, 10));
  const deskStretcherGeo = track(new THREE.CylinderGeometry(0.01, 0.01, dD - 0.12, 8));
  const deskBackBarGeo = track(new THREE.CylinderGeometry(0.01, 0.01, dW - 0.09, 8));
  const deskHookGeo = track(new THREE.TorusGeometry(0.016, 0.004, 6, 12, Math.PI * 1.4));
  const deskShadowGeo = track(new THREE.PlaneGeometry(dW * 1.35, dD * 1.45));

  function createSchoolDesk(_isHero: boolean): THREE.Group {
    const g = new THREE.Group();

    // 1. Wood desktop
    const top = new THREE.Mesh(deskTopGeo, deskWoodMat);
    top.position.y = dH - dT / 2;
    top.castShadow = true;
    top.receiveShadow = true;
    g.add(top);

    // 2. Subtle edge banding trim
    const banding = new THREE.Mesh(deskTrimGeo, trimWoodMat);
    banding.position.y = dH - dT * 0.62;
    banding.castShadow = true;
    banding.receiveShadow = true;
    g.add(banding);

    // 3. Under-desk steel book shelf + side rails
    const shelf = new THREE.Mesh(deskCubbyGeo, deskSteelMat);
    shelf.position.y = dH - 0.125;
    shelf.castShadow = true;
    shelf.receiveShadow = true;
    g.add(shelf);

    for (const sx of [-(dW - 0.08) / 2, (dW - 0.08) / 2]) {
      const side = new THREE.Mesh(deskSideWallGeo, deskSteelMat);
      side.position.set(sx, dH - 0.08, 0);
      side.castShadow = true;
      side.receiveShadow = true;
      g.add(side);
    }

    // 4. Four tubular steel legs + rubber feet (all desks cast crisp leg shadows)
    const lx = dW / 2 - 0.045;
    const lz = dD / 2 - 0.055;
    const legH = dH - dT;
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const leg = new THREE.Mesh(deskLegGeo, deskSteelMat);
        leg.position.set(sx * lx, legH / 2, sz * lz);
        leg.castShadow = true;
        leg.receiveShadow = true;
        g.add(leg);

        const foot = new THREE.Mesh(deskFootGeo, rubberMat);
        foot.position.set(sx * lx, 0.0125, sz * lz);
        foot.castShadow = true;
        foot.receiveShadow = true;
        g.add(foot);
      }
      // Side stretcher
      const stretcher = new THREE.Mesh(deskStretcherGeo, deskSteelMat);
      stretcher.rotation.x = Math.PI / 2;
      stretcher.position.set(sx * lx, 0.19, 0);
      stretcher.castShadow = true;
      stretcher.receiveShadow = true;
      g.add(stretcher);
    }

    // 5. Rear crossbar
    const backBar = new THREE.Mesh(deskBackBarGeo, deskSteelMat);
    backBar.rotation.z = Math.PI / 2;
    backBar.position.set(0, 0.19, -lz);
    backBar.castShadow = true;
    backBar.receiveShadow = true;
    g.add(backBar);

    // 6. Side bag hook
    const hook = new THREE.Mesh(deskHookGeo, aluminumFrameMat);
    hook.rotation.y = Math.PI / 2;
    hook.position.set(dW / 2 + 0.008, dH - 0.08, 0);
    g.add(hook);

    // 7. Ground contact shadow disc
    const shadow = new THREE.Mesh(deskShadowGeo, contactShadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    shadow.userData.excludeFromAO = true;
    g.add(shadow);

    return g;
  }

  const chairSeatGeo = track(new THREE.BoxGeometry(0.4, 0.022, 0.39));
  const chairBackGeo = track(new THREE.BoxGeometry(0.4, 0.19, 0.022));
  const chairLegFrontGeo = track(new THREE.CylinderGeometry(0.011, 0.011, 0.43, 8));
  const chairLegBackGeo = track(new THREE.CylinderGeometry(0.011, 0.011, 0.77, 8));
  const chairCrossGeo = track(new THREE.CylinderGeometry(0.009, 0.009, 0.36, 8));
  const chairShadowGeo = track(new THREE.PlaneGeometry(0.55, 0.55));

  function createSchoolChair(): THREE.Group {
    const g = new THREE.Group();

    const seat = new THREE.Mesh(chairSeatGeo, deskWoodMat);
    seat.position.set(0, 0.43, 0);
    seat.castShadow = true;
    seat.receiveShadow = true;
    g.add(seat);

    const backrest = new THREE.Mesh(chairBackGeo, deskWoodMat);
    backrest.position.set(0, 0.71, 0.185);
    backrest.rotation.x = -0.06;
    backrest.castShadow = true;
    backrest.receiveShadow = true;
    g.add(backrest);

    for (const sx of [-0.18, 0.18]) {
      const fLeg = new THREE.Mesh(chairLegFrontGeo, deskSteelMat);
      fLeg.position.set(sx, 0.215, -0.17);
      fLeg.castShadow = true;
      fLeg.receiveShadow = true;
      g.add(fLeg);

      const bLeg = new THREE.Mesh(chairLegBackGeo, deskSteelMat);
      bLeg.position.set(sx, 0.385, 0.175);
      bLeg.castShadow = true;
      bLeg.receiveShadow = true;
      g.add(bLeg);

      const sideBar = new THREE.Mesh(chairCrossGeo, deskSteelMat);
      sideBar.rotation.x = Math.PI / 2;
      sideBar.position.set(sx, 0.41, 0);
      sideBar.castShadow = true;
      g.add(sideBar);
    }

    const cross = new THREE.Mesh(chairCrossGeo, deskSteelMat);
    cross.rotation.z = Math.PI / 2;
    cross.position.set(0, 0.16, 0.175);
    cross.castShadow = true;
    g.add(cross);

    const shadow = new THREE.Mesh(chairShadowGeo, contactShadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.004;
    shadow.userData.excludeFromAO = true;
    g.add(shadow);

    return g;
  }

  const otherDesksGroup = new THREE.Group();
  otherDesksGroup.name = 'OtherDesksGroup';

  // Teacher's Desk on Front Platform
  // Placed so its 0.65m-deep top leaves 0.84m to the chalk tray (front face z = -halfD + 0.15)
  // for the teacher to stand, while its front edge (-halfD + 1.64) stays 1.5cm inside the
  // platform's front edge (-halfD + 1.655), so it sits fully on the 0.12m platform. About
  // 1.07m remains to the front row of student desks (front edge z = -3.69).
  const teacherDesk = new THREE.Group();
  teacherDesk.position.set(0, 0.12, -halfD + 1.315);
  const tTop = new THREE.Mesh(track(new THREE.BoxGeometry(1.2, 0.03, 0.65)), trimWoodMat);
  tTop.position.y = 0.74;
  tTop.castShadow = true;
  tTop.receiveShadow = true;
  teacherDesk.add(tTop);
  const tBody = new THREE.Mesh(track(new THREE.BoxGeometry(1.12, 0.71, 0.58)), wainscotWoodMat);
  tBody.position.y = 0.355;
  tBody.castShadow = true;
  tBody.receiveShadow = true;
  teacherDesk.add(tBody);
  otherDesksGroup.add(teacherDesk);

  // 35 Student Desks Grid (5 Columns x 7 Rows = 35 Desks & 35 Chairs)
  const deskSpots = computeClassroomDeskGrid();

  const ritualDeskGroup = new THREE.Group();
  ritualDeskGroup.name = 'RitualDeskGroup';
  ritualDeskGroup.position.set(RITUAL_DESK_POS.x, 0, RITUAL_DESK_POS.z);

  const deskSlots: SlotAnchor[] = [];
  const chairSlots: SlotAnchor[] = [];
  const deskHolders = new Map<string, THREE.Group>();
  const chairHolders = new Map<string, THREE.Group>();
  const deskHolderKey = (col: number, row: number) => `${col},${row}`;

  const ritualChairGroup = new THREE.Group();
  ritualChairGroup.name = 'RitualChairGroup';
  ritualChairGroup.position.set(
    RITUAL_DESK_POS.x + RITUAL_CHAIR_LOCAL_POS.x,
    0,
    RITUAL_DESK_POS.z + RITUAL_CHAIR_LOCAL_POS.z,
  );
  ritualChairGroup.rotation.y = RITUAL_CHAIR_ROTATION_Y;
  const ritualDefaultChair = createSchoolChair();
  const ritualCustomChair = new THREE.Group();
  ritualChairGroup.add(ritualDefaultChair);
  ritualChairGroup.add(ritualCustomChair);
  chairSlots.push({
    defaultGroup: ritualDefaultChair,
    customAnchor: ritualCustomChair,
    isRitual: true,
  });
  root.add(ritualChairGroup);

  for (const spot of deskSpots) {
    if (spot.isRitual) {
      const heroDesk = createSchoolDesk(true);
      const customHeroDesk = new THREE.Group();
      ritualDeskGroup.add(heroDesk);
      ritualDeskGroup.add(customHeroDesk);
      deskSlots.push({
        defaultGroup: heroDesk,
        customAnchor: customHeroDesk,
        isRitual: true,
      });
    } else {
      const deskPose = computeStudentDeskPose(spot.col, spot.row);

      const deskHolder = new THREE.Group();
      deskHolder.name = `StudentDeskHolder_c${spot.col}_r${spot.row}`;
      deskHolder.userData.deskCol = spot.col;
      deskHolder.userData.deskRow = spot.row;
      deskHolder.position.set(deskPose.x, 0, deskPose.z);
      deskHolder.rotation.y = deskPose.rotationY;
      deskHolder.userData.basePosition = [deskHolder.position.x, 0, deskHolder.position.z];
      const desk = createSchoolDesk(false);
      const customDesk = new THREE.Group();
      deskHolder.add(desk);
      deskHolder.add(customDesk);
      otherDesksGroup.add(deskHolder);
      deskHolders.set(deskHolderKey(spot.col, spot.row), deskHolder);
      deskSlots.push({ defaultGroup: desk, customAnchor: customDesk });

      const chairHolder = new THREE.Group();
      const chairPose = computeStudentChairPose(spot.col, spot.row);
      chairHolder.position.set(chairPose.x, 0, chairPose.z);
      chairHolder.rotation.y = chairPose.rotationY;
      chairHolder.userData.basePosition = [chairHolder.position.x, 0, chairHolder.position.z];
      const chair = createSchoolChair();
      const customChair = new THREE.Group();
      chairHolder.add(chair);
      chairHolder.add(customChair);
      chairHolder.name = `StudentChairHolder_c${spot.col}_r${spot.row}`;
      chairHolder.userData.deskCol = spot.col;
      chairHolder.userData.deskRow = spot.row;
      otherDesksGroup.add(chairHolder);
      chairHolders.set(deskHolderKey(spot.col, spot.row), chairHolder);
      chairSlots.push({ defaultGroup: chair, customAnchor: customChair });
    }
  }
  root.add(otherDesksGroup);
  root.add(ritualDeskGroup);

  // =========================================================================
  // 7. RITUAL PROPS ON THE RITUAL DESK: 14:9 PARCHMENT PAPER + MAGIC CIRCLE + 4 CANDLES
  // =========================================================================
  const deskTopY = dH; // 0.74m
  const ritualPropsMount = new THREE.Group();
  ritualPropsMount.name = 'RitualPropsMount';
  ritualDeskGroup.add(ritualPropsMount);
  const ritualPropsGroup = new THREE.Group();
  ritualPropsGroup.name = 'RitualPropsGroup';
  ritualPropsMount.add(ritualPropsGroup);

  const fallbackCircleCanvas = createFallbackMagicCircleCanvas();
  const ritualPaperRig = track(
    new RitualPaperRig(
      deskTopY,
      textures.paperShadowMap,
      fallbackCircleCanvas,
      maxAnisotropy,
    ),
  );
  ritualPaperRig.attachTo(ritualPropsGroup);
  // The circle light's candle shadows also fall on the (ritual) desk top.
  ritualPaperRig.addCandleShadowReceiver(deskWoodMat, 'desk-wood');
  const { paperMesh, paperMaterial, magicCircleMesh, magicCircleMaterial } = ritualPaperRig;

  // 4 Corner Candles seated on 14:9 parchment corners
  const candles: CandleRig[] = [];
  const defaultCandleSpots = computeCandleCornerPlacements(1.0, 0.0024, 0.38, 'normal');
  const candleHeights = [0.082, 0.074, 0.078, 0.086];
  const cornerCoords: Array<[number, number, number]> = defaultCandleSpots.map(
    (spot, idx) => [spot.x, spot.z, candleHeights[idx] ?? 0.08],
  );

  const saucerGeo = track(createSaucerGeometry(0.026));
  const saucerMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8f7445,
      roughness: 0.34,
      metalness: 0.78,
    }),
  );
  const candleShadowGeo = track(new THREE.CircleGeometry(0.042, 18));

  cornerCoords.forEach(([cx, cz, waxHeight], idx) => {
    const cGroup = new THREE.Group();
    const yOffset = defaultCandleSpots[idx]?.yOffset ?? 0.0024;
    cGroup.position.set(cx, deskTopY + yOffset, cz);

    const defaultBodyGroup = new THREE.Group();
    const customBodyAnchor = new THREE.Group();

    // Contact shadow disc under saucer
    const cShadow = new THREE.Mesh(candleShadowGeo, contactShadowMat);
    cShadow.rotation.x = -Math.PI / 2;
    cShadow.position.y = 0.0005;
    cShadow.userData.excludeFromAO = true;
    cGroup.add(cShadow);

    // 1. Brass dish saucer
    const saucer = new THREE.Mesh(saucerGeo, saucerMat);
    saucer.castShadow = true;
    saucer.receiveShadow = true;
    cGroup.add(saucer);

    // 2. Wax pillar (slightly translucent warm wax feel, with a glossy sheen on top)
    const waxMat = track(
      new THREE.MeshPhysicalMaterial({
        color: 0xf3ead8,
        roughness: 0.28,
        metalness: 0.02,
        ior: 1.7,
        clearcoat: 0.35,
        clearcoatRoughness: 0.08,
        envMapIntensity: 1.5,
        emissive: new THREE.Color(0xff9b3d),
        emissiveIntensity: 0.08,
      }),
    );
    const pillarGeo = track(createCandlePillarGeometry(0.0135, waxHeight));
    applyEmberCandleGlow(waxMat);
    applyCandleSunPenumbra(waxMat);
    const pillar = new THREE.Mesh(pillarGeo, waxMat);
    pillar.position.y = 0.003;
    pillar.castShadow = true;
    pillar.receiveShadow = true;
    defaultBodyGroup.add(pillar);

    // 3. Realistic Candle Flame Bundle (curved charred wick, custom shader flame with translucent blue root & incandescent core, synchronized halo)
    const flameBundle = buildRealisticCandleFlame(track, textures.flameHaloMap, waxHeight, idx);
    defaultBodyGroup.add(flameBundle.wick);

    cGroup.add(defaultBodyGroup);
    cGroup.add(customBodyAnchor);
    cGroup.add(flameBundle.flameGroup);
    cGroup.add(flameBundle.smokePoints);

    // 4. Calibrated Warm PointLight per candle
    const pointLight = new THREE.PointLight(0xff9b3d, 0.18, 3.6, 1.45);
    const defaultLightPos = new THREE.Vector3(0, flameBundle.baseY + 0.055, 0);
    pointLight.position.copy(defaultLightPos);
    cGroup.add(pointLight);

    ritualPropsGroup.add(cGroup);

    candles.push({
      group: cGroup,
      defaultBodyGroup,
      customBodyAnchor,
      saucer,
      waxMaterial: waxMat,
      flameGroup: flameBundle.flameGroup,
      flameScalePivot: flameBundle.flameScalePivot,
      innerFlame: flameBundle.innerFlame,
      outerFlame: flameBundle.outerFlame,
      outerMaterial: flameBundle.outerMaterial,
      innerMaterial: flameBundle.innerMaterial,
      wickMaterial: flameBundle.wickMaterial,
      smokePoints: flameBundle.smokePoints,
      smokeMaterial: flameBundle.smokeMaterial,
      wickTipPos: flameBundle.wickTipPos,
      haloSprite: flameBundle.haloSprite,
      light: pointLight,
      defaultLightPos,
      laggedTiltX: 0,
      laggedTiltZ: 0,
      baseIntensityFactor: 0.92 + (idx % 3) * 0.06,
      phaseOffset: idx * 1.67,
      baseY: flameBundle.baseY,
      runtime: createInitialCandleRuntime(true, idx),
    });
  });

  return {
    root,
    otherDesksGroup,
    ritualDeskGroup,
    ritualPropsMount,
    ritualPropsGroup,
    ritualChairGroup,
    getDeskHolder: (col: number, row: number) => deskHolders.get(deskHolderKey(col, row)) ?? null,
    getChairHolder: (col: number, row: number) => chairHolders.get(deskHolderKey(col, row)) ?? null,
    curtainsGroup,
    curtainPanels,
    curtainSlots,
    curtainSunUniforms: curtainMats.sunUniforms,
    curtainWindUniforms: curtainMats.windUniforms,
    curtainClothUniforms: curtainMats.clothUniforms,
    deskWoodMaterial: deskWoodMat,
    curtainMaterial: curtainMats.material,
    rebuildCurtainPanels: buildCurtainPanels,
    curtainLayout,
    windowBays,
    windowSlots,
    schoolProps,
    rearEquipment,
    corridorWall,
    exitGlow,
    clutter,
    chalkboardSlot,
    deskSlots,
    chairSlots,
    chalkboardMesh,
    windowGlassMaterials,
    ceilingTubeMaterial,
    ceilingFillLights,
    ritualPaperRig,
    paperMesh,
    paperMaterial,
    magicCircleMesh,
    magicCircleMaterial,
    candles,
    dispose: () => {
      for (const d of disposables) {
        d.dispose();
      }
      for (const geo of curtainPanelGeometries) geo.dispose();
    },
  };
}
