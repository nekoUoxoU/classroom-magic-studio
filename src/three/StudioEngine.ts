import { PosterRig } from './posterRig';
import { resolvePosterSettings } from '../studio/posters/settings';
import { resolvePosterTier } from '../studio/posters/catalog';
import { POSTER_SURFACES, posterCameraPose } from '../studio/posters/layout';
import { SMALL_PROP_MAX_PLACED_SIZE, SMALL_PROP_MAX_SIZE, setSmallPropAo } from './smallPropAo';
import { receiveFlowerLight, setFlowerLight } from './flowerLight';
import { applyFlowerWind, createFlowerWindUniforms, flowerDepthMaterial, setFlowerSway } from './flowerWind';
import { buildLightProp, droopGeometry, findVaseRim, type LightProp, type VaseRim } from './smallPropMesh';
import { placedPosterRect } from '../studio/posters/settings';
import * as THREE from 'three';
import { EXTERIOR_MAX_NEAR_X, computeExteriorPushX, type AssetZone } from '../studio/modelFiles';
import { resolveExteriorBuilding } from '../studio/exterior';
import type { LoadModelOptions } from './loaders/modelLoaders';
import { MouseOrbit } from './MouseOrbit';
import { StudioOrbitControls } from './StudioOrbitControls';
import { InstancedMirror, MIRRORED_LAYER } from './InstancedMirror';
import { installSmoothShadowFilter } from './smoothShadowFilter';
import { SunShadowCache, type SunShadowPlan } from './SunShadowCache';
import {
  DEFAULT_SLOT_REPLACEMENTS,
  ADJUSTABLE_SLOTS,
  chairYawFromBackrest,
  computeSlotFitScale,
  DEFAULT_CANDLE_FLAME_OFFSET,
  resolveCandleFlameOffset,
  resolveSlotAdjustment,
} from '../studio/assets';
import {
  QUALITY_CONFIGS,
  SUN_TARGET_CENTER,
  computeSunPosition,
} from '../studio/lighting';
import {
  DEFAULT_MAGIC_CIRCLE_URL,
  DESK_DIMENSIONS,
  computeCameraPoseForMode,
  getEnvironmentPreset,
  normalizeFov,
  resolveCameraVignette,
} from '../studio/presets';
import { syncCandleSunPenumbra } from './candleSunPenumbra';
import { moonElevationDeg, type MoonlitSky } from '../studio/nightSky';
import { createRoomReflections } from './roomReflections';
import { floorSunUniforms } from './floorSunSheen';
import { candleSmokeFrame, candleSmokeLook } from '../studio/candleSmokeLook';
import { resolveMidnightStyle } from '../studio/midnight';
import { getCinematicLook, resolveCinemaCamera, resolveMorningStyle, resolveNightStyle, type CinemaCamera } from '../studio/cinematic';
import { computeEffectiveFogDensity } from '../studio/exterior';
import { computeRitualFramingOffset } from '../studio/ritualProps';
import { placeRitualDeskOffset, placeRitualProps } from './ritualPropsPlacement';
import {
  applyCandleTargetLit,
  createInitialCandleRuntime,
  evaluateCandleVisuals,
  stepCandleLifecycle,
} from '../studio/candles';
import {
  FLAME_LIGHT_SAMPLE_HEIGHT,
  FLAME_LIGHT_TILT_GAIN,
  FLAME_LIGHT_FLICKER_GAIN,
  flameBreath,
  flameFlutter,
  flameSpineOffset,
} from '../studio/flameNoise';
import { resolveActiveSkyboxAssetId } from '../studio/skybox';
import type { SparkSettings } from '../studio/sparkSettings';
import { resolveWeather, thunderFlashColorFor, type WeatherSettings } from '../studio/weather';
import { resolveMakaiSky } from '../studio/makaiSky';
import {
  THUNDER_LIGHT_GAIN,
  createThunderRuntime,
  stepThunder,
  thunderFlashDirection,
  triggerThunderNow,
  type ThunderRuntime,
} from '../studio/thunder';
import {
  clampCurtainCount,
  computeCurtainGatherDepthScale,
  computeCurtainHemPlacement,
  computeCurtainLayoutKey,
  computeCurtainPanelPlacement,
  computeCurtainWidthScale,
  computeWindowCurtainCoverage,
  type CurtainGaps,
  type CurtainPanelSpec,
} from '../studio/curtainLayout';
import {
  CURTAIN_COLORS,
  clampCurtainBlackout,
  computeCurtainClothParams,
  computeCurtainRoomDimming,
  computeDaylightScales,
  computeGapShaftBoost,
  resolveCurtainColorId,
  resolveCurtainGaps,
} from '../studio/curtainLight';
import {
  WINDOW_BAY_COUNT,
  computeSlidingSashPositions,
  computeWindowWindCoupling,
  getTargetBayOpenness,
  stepWindowOpenness,
} from '../studio/windAndWindow';
import {
  type MagicBurnRuntimeState,
  createInitialMagicBurnRuntime,
  evaluateMagicBurnVisibility,
} from '../studio/magicBurn';
import type {
  AssetMaterialOverride,
  CameraBookmark,
  CameraMode,
  CameraPose,
  ImportedAssetMeta,
  MagicBurnAction,
  PlacedAssetInstance,
  ReplacementSlot,
  CandleFlameOffset,
  SlotAdjustment,
  SlotAdjustmentMap,
  SkyboxAssetMeta,
  SlotReplacementMap,
  StudioState,
} from '../studio/types';
import {
  createDynResState,
  dynResScale,
  resetDynRes,
  stepDynRes,
} from '../studio/dynamicResolution';
import { NO_WALK, walk, walkVelocity, type WalkInput } from '../studio/cameraWalk';
import { AnimationDirector, type AnimationHost } from '../studio/animationDirector';
import { FocusTrack, LiveFocus, focusDistanceOf, type FocusReading } from '../studio/cinemaFocus';
import {
  applyZoomToFov,
  sampleCamera,
  seededRandom,
  type CameraAnimation,
  type CameraSample,
  type CueAction,
  type CueKind,
  type ResolvedStart,
} from '../studio/cameraAnimation';
import type { CandleSequenceSettings } from '../studio/candleSequence';
import {
  recordFrames,
  renderSizeFor,
  type RecordOptions,
  type RecordProgress,
  type RecordResult,
} from './AnimationRecorder';
import { AssetLibrary } from './AssetLibrary';
import { ExteriorSystem } from './ExteriorSystem';
import { LeafShadowCanopy } from './LeafShadowCanopy';
import { PostProcessPipeline } from './PostProcessPipeline';
import { SkyboxSystem } from './SkyboxSystem';
import { VolumetricRig } from './VolumetricRig';
import { loadCandleSmokeTexture, setCandleSmokeRise } from './candleSmoke';
import { DESK_WOOD_ROUGHNESS, type CandleRig, type ClassroomRig, type SlotAnchor, buildClassroomScene } from './classroomBuilder';
import {
  type TextureBundle,
  createStudioTextures,
} from './textures';
import { MagicExportEngine } from './MagicExportEngine';
import type {
  MagicExportConfig,
  MagicExportProgressState,
} from '../studio/magicExportTypes';

// Pre-allocated scratch objects to guarantee zero GC inside animation loop
const _tmpVec3A = new THREE.Vector3();
const _tmpVec3B = new THREE.Vector3();
const _flameSpine = { x: 0, z: 0 };
const _tmpMat4 = new THREE.Matrix4();
const _tmpColorA = new THREE.Color();
const _tmpColorB = new THREE.Color();

function detectSoftwareWebGL(): boolean {
  try {
    const probeCanvas = document.createElement('canvas');
    const gl = probeCanvas.getContext('webgl2') || probeCanvas.getContext('webgl');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

export interface StudioEngineCallbacks {
  onCameraUserMove?: () => void;
  /** Button-free orbiting (right click) was entered or left. */
  onMouseOrbitChange?: (active: boolean) => void;
  onMagicImageError?: (msg: string) => void;
  onPaperImageError?: (msg: string) => void;
  onMagicBurnChange?: (burnState: MagicBurnRuntimeState) => void;
  onContextLost?: (lost: boolean) => void;
  /** The camera animation took over the view, or handed it back. */
  onAnimationActiveChange?: (active: boolean) => void;
}

/** Where the picture goes inside the viewport while a camera animation is edited. */
export interface ViewFrame {
  /** Width / height of the output. */
  aspect: number;
  /** Space kept free for the header and the timeline (CSS px). */
  insetTop: number;
  insetBottom: number;
}

/** Scene values a camera animation controls while it is shown (over the user's settings). */
interface AnimationOverlay {
  individualLit: [boolean, boolean, boolean, boolean];
  ceilingOn: boolean;
  /** Lightning comes from the timeline only, never at random. */
  scriptedThunder: boolean;
  /** The route says whether the circle is there: shown even while its tab has it switched off. */
  circleChosen: boolean;
}

/** Zoom speed of the held ↑ / ↓ key, in wheel notches per second, and how softly it starts. */
const KEY_ZOOM_NOTCHES_PER_SEC = 9;
const KEY_ZOOM_SMOOTH_SEC = 0.16;
/** How softly walking with W A S D starts and stops. */
const KEY_WALK_SMOOTH_SEC = 0.12;
/** How far ahead of the camera a surface is looked for when moving in (m). */
const SURFACE_RANGE_M = 4;
/** The cinema camera focuses no further than this (m). */
const FOCUS_RANGE_M = 14;
const FOCUS_CATCH_UP_MS = 8;
/** Same random numbers for every playback, so a recording matches the preview. */
const ANIMATION_SEED = 20261223;

const _flashColor = new THREE.Color();
const _flashTmp = new THREE.Color();

/** Built-in candle saucer (createSaucerGeometry): height of its floor and radius of the flat part. */
const SAUCER_FLOOR_M = 0.0035;
const SAUCER_FLAT_RADIUS_M = 0.018;

/** Share of the light bouncing around the room that is left with this much 日差し. */
const cloudyEnv = (sun: number) => 0.6 + 0.4 * sun;

export class StudioEngine {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: StudioOrbitControls;
  private mouseOrbit: MouseOrbit;
  private readonly surfaceRaycaster = new THREE.Raycaster();
  private pmremEnv: THREE.WebGLRenderTarget;
  /** pmremEnv in the colours of the evening styles, made when first needed. */
  private readonly tintedEnvs = new Map<string, THREE.WebGLRenderTarget>();
  private textures: TextureBundle;
  private classroom: ClassroomRig;
  private exteriorSystem: ExteriorSystem;
  private readonly leafCanopy = new LeafShadowCanopy();
  private skyboxSystem: SkyboxSystem;
  private volumetricRig: VolumetricRig;
  private postProcess: PostProcessPipeline;
  private assetLibrary: AssetLibrary;
  private placedAssetsGroup: THREE.Group;
  /** Imported buildings outside the window wall: no shadow casting, excluded from AO. */
  private exteriorAssetsGroup: THREE.Group;
  private placedEntries = new Map<
    string,
    {
      root: THREE.Group;
      assetId: string;
      zone: AssetZone;
      size: number;
      smallAo: boolean;
      /** Meshes drawn from the light copy, in the order of its parts (empty = the model as imported). */
      lightMeshes: THREE.Mesh[];
      droopDeg: number;
      flowerLight: number;
      /** The light meshes have geometries of their own instead of the shared upright ones. */
      ownGeometry: boolean;
      /** The light meshes that sway in the wind (the flower, not its vase). */
      swaying: Set<THREE.Mesh>;
    }
  >();
  private readonly flowerWind = createFlowerWindUniforms();
  /** Lighter copy and vase rim of each small prop, shared by everything placed from that model. */
  private smallProps = new Map<string, { light: LightProp | null; rim: VaseRim | null }>();
  private appliedSlotAssets: SlotReplacementMap = { ...DEFAULT_SLOT_REPLACEMENTS };
  private isSoftwareGl: boolean;
  private callbacks: StudioEngineCallbacks;

  // Lighting rig
  private sunLight: THREE.DirectionalLight;
  private sunDirVec = new THREE.Vector3(-0.9, 0.25, 0.1).normalize();
  private hemiLight: THREE.HemisphereLight;
  private windowFillLight: THREE.PointLight;
  private ambientLight: THREE.AmbientLight;
  private fog: THREE.FogExp2;
  private currentShadowMapSize = 2048;
  /** Normal pixel ratio for the quality preset (before the dynamic resolution scale). */
  private currentPixelRatio = 1;
  /** Light-weight mode (dynamic resolution, half-res AO / shafts, unlit lights skipped). */
  private lightweight = true;
  private readonly dynRes = createDynResState();
  /** Pixel ratio the renderer currently uses (= currentPixelRatio x dynamic scale). */
  private appliedPixelRatio = 1;

  // Camera transition state
  private transitionActive = false;
  private transitionTargetPos = new THREE.Vector3();
  private transitionTargetLook = new THREE.Vector3();
  private transitionTargetFov = 40;

  // ↑ / ↓ zoom: -1 out, 0 released, 1 in; the speed eases towards it.
  private zoomInput = 0;
  private zoomSpeed = 0;
  private walkInput: WalkInput = NO_WALK;
  private walkSpeed = { x: 0, z: 0 };
  private surfaceHit: { origin: THREE.Vector3; dir: THREE.Vector3; distance: number | null } | null = null;

  // Camera animation
  private director: AnimationDirector | null = null;
  private overlay: AnimationOverlay | null = null;
  /** The studio as it was before the animation took over; null = the animation is not shown. */
  private beforeAnimation: ReturnType<StudioEngine['captureSceneRuntime']> | null = null;
  private animationRandom: () => number = Math.random;
  private shownZoom = 1;
  private viewFrame: ViewFrame | null = null;
  private recording: { cancelled: boolean } | null = null;
  /** Exterior time simulated since the last drawn frame (its clocks just add up). */
  private pendingExteriorDt = 0;
  /** A single strike asked for while the weather is not thunder. */
  private singleStrike = false;

  // Loop & lifecycle
  /** The user's settings; `state` is these plus what a camera animation overrides. */
  private userState: StudioState;
  private state: StudioState;
  /** False until the ritual set offset has been applied once (constructor). */
  private ritualSetPlaced = false;
  /** Desk the ritual props were last placed on ('ritual' or 'col,row'); null before the first apply. */
  private ritualPropsDeskKey: string | null = null;
  private bayCurrentOpenness: number[];
  private curtainWindElapsedSec = 0;
  private curtainWindEnvelope = 0;
  private frameId = 0;
  private disposed = false;
  private lastTimeMs = performance.now();
  private elapsedSimSec = 0;
  private elapsedWallSec = 0;
  /** Sun shadow map: redrawn only when something it sees changed (see updateSunShadowPlan). */
  private sunShadowDirty = true;
  private readonly posterRig: PosterRig;
  private readonly phoneLike: boolean = detectPhoneLike();
  /** How much closed blackout curtains dim the room's daylight (0..1). */
  private curtainDimming = 0;
  // Weather / lightning. The flash lives only here (never in React state); every frame the
  // lights are written as "base from applyState + flash", so nothing can build up or linger.
  private weather: WeatherSettings = resolveWeather(undefined);
  private thunderRt: ThunderRuntime | null = null;
  private thunderLevel = 0;
  /** 夜の雰囲気: what the sky draws, and the moonlight its clouds let through (1 = all). */
  private moonlitSky: MoonlitSky | null = null;
  private moonlight = 1;
  private lightBaseReady = false;
  /** 日差し the clouds let through, as it is contained in lightBase (1 = all). */
  private cloudSun = 1;
  private readonly lightBase = {
    sunIntensity: 0,
    sunColor: new THREE.Color(),
    hemiIntensity: 0,
    hemiColor: new THREE.Color(),
    fillIntensity: 0,
    fillColor: new THREE.Color(),
    ambientIntensity: 0,
    ambientColor: new THREE.Color(),
    envIntensity: 0,
    daylightHemi: 1,
    daylightFill: 1,
    daylightAmbient: 1,
    daylightEnv: 1,
  };
  /** Light-shaft multiplier while the room is dimmed by curtains. */
  private curtainShaftBoost = 1;
  private sunShadowSum = Number.NaN;
  private sunShadowFrame = 0;
  private sunShadowAcc = 0;
  private sunShadowCount = 0;
  /** Visible casters the wind sways (curtains, trees), collected with the checksum. */
  private readonly sunShadowMoving: THREE.Mesh[] = [];
  private readonly sunShadowCache: SunShadowCache;
  /** Draws the students' desks and chairs (not the ritual ones) part by part, all copies at once. */
  private readonly deskMirror: InstancedMirror;
  /** Live frame rate for the on-screen meter (wall-clock, averaged over ~1 s). */
  private perfWindowStartMs = performance.now();
  private perfWindowFrames = 0;
  private perfFps = 0;
  private perfFrameMs = 0;
  private resizeObserver: ResizeObserver;
  private lastNotifiedMagicBurn: MagicBurnRuntimeState =
    createInitialMagicBurnRuntime();
  private lastMagicBurnNotifyMs = 0;

  constructor(
    container: HTMLElement,
    initialState: StudioState,
    callbacks: StudioEngineCallbacks = {},
  ) {
    this.container = container;
    (window as unknown as { __STUDIO_ENGINE__?: StudioEngine }).__STUDIO_ENGINE__ = this;
    this.state = initialState;
    this.userState = initialState;
    this.bayCurrentOpenness = Array.from({ length: WINDOW_BAY_COUNT }, (_, i) =>
      getTargetBayOpenness(initialState.windows, i),
    );
    this.curtainWindEnvelope = initialState.curtainWind.enabled
      ? initialState.curtainWind.strength
      : 0;
    this.callbacks = callbacks;
    this.isSoftwareGl = detectSoftwareWebGL();

    const width = Math.max(1, container.clientWidth);
    const height = Math.max(1, container.clientHeight);
    const qCfg =
      QUALITY_CONFIGS[initialState.lighting.qualityPreset] ?? QUALITY_CONFIGS.HIGH;

    this.renderer = new THREE.WebGLRenderer({
      antialias: !this.isSoftwareGl,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = initialState.lighting.exposure;
    this.currentPixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio, qCfg.pixelRatioCap);
    this.renderer.setPixelRatio(this.currentPixelRatio);
    this.appliedPixelRatio = this.currentPixelRatio;
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = initialState.lighting.shadowsEnabled;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;

    const canvas = this.renderer.domElement;
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('data-testid', 'studio-webgl-canvas');
    container.appendChild(canvas);

    canvas.addEventListener('webglcontextlost', this.handleContextLost);
    canvas.addEventListener('webglcontextrestored', this.handleContextRestored);

    installSmoothShadowFilter();
    this.scene = new THREE.Scene();

    // Studio RoomEnvironment reflections (for wood floor, steel desk legs, aluminum frames & glass)
    this.pmremEnv = createRoomReflections(this.renderer);
    this.scene.environment = this.pmremEnv.texture;
    this.scene.environmentIntensity = 0.55;

    // Fog matched to time-of-day horizon
    const envPreset = getEnvironmentPreset(initialState.environment);
    this.fog = new THREE.FogExp2(envPreset.fogColor, initialState.environment.fogDensity);
    this.scene.fog = this.fog;

    // Camera & OrbitControls
    const initPose = computeCameraPoseForMode(
      initialState.camera.mode,
      initialState.camera.fov,
      computeRitualFramingOffset(initialState.scene),
    );
    this.camera = new THREE.PerspectiveCamera(initPose.fov, width / height, 0.05, 155);
    this.camera.position.set(...initPose.position);

    this.controls = new StudioOrbitControls(this.camera, canvas, {
      surfaceDistance: (origin, dir) => this.firstSurfaceDistance(origin, dir),
    });
    this.controls.target.set(...initPose.target);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = initialState.camera.damping;
    this.controls.screenSpacePanning = true;
    this.controls.minDistance = 0.25;
    this.controls.maxDistance = 10.8;
    this.controls.maxPolarAngle = Math.PI * 0.88;
    this.controls.mouseButtons = {
      LEFT: THREE.MOUSE.ROTATE,
      MIDDLE: THREE.MOUSE.DOLLY,
      RIGHT: THREE.MOUSE.PAN,
    };
    this.controls.update();

    this.controls.addEventListener('start', () => {
      if (this.transitionActive) {
        this.transitionActive = false;
      }
      // Grabbing the view while an animation is shown: carry on from right there.
      this.exitAnimation();
      this.callbacks.onCameraUserMove?.();
    });
    this.mouseOrbit = new MouseOrbit(this.camera, this.controls, canvas, (active) =>
      this.callbacks.onMouseOrbitChange?.(active),
    );

    // Procedural PBR Textures & Classroom Geometry
    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.textures = createStudioTextures(maxAniso);
    this.classroom = buildClassroomScene(this.textures, this.isSoftwareGl, maxAniso);
    this.scene.add(this.classroom.root);
    this.posterRig = new PosterRig(maxAniso, () => {
      this.sunShadowDirty = true;
    });
    this.classroom.root.add(this.posterRig.root);

    // Independent Exterior Scenery (Sky Shader, Clouds, Trees, Wind, Ridges)
    this.exteriorSystem = new ExteriorSystem(maxAniso, this.isSoftwareGl);
    this.scene.add(this.exteriorSystem.root);

    // External Equirectangular Skybox & HDRI IBL System
    this.skyboxSystem = new SkyboxSystem(this.renderer, maxAniso);
    this.scene.add(this.skyboxSystem.skyboxMesh);

    // Floating sunlit dust motes
    this.volumetricRig = new VolumetricRig(this.textures.dustSpriteMap);
    this.scene.add(this.volumetricRig.points);

    // External 3D Asset Library & Placed Instances Container
    this.assetLibrary = new AssetLibrary(this.renderer, this.pmremEnv.texture);
    this.placedAssetsGroup = new THREE.Group();
    this.placedAssetsGroup.name = 'PlacedAssetsGroup';
    this.scene.add(this.placedAssetsGroup);
    this.exteriorAssetsGroup = new THREE.Group();
    this.exteriorAssetsGroup.name = 'ExteriorBuildingsGroup';
    this.scene.add(this.exteriorAssetsGroup);

    // Primary Exterior DirectionalLight (sole shadow caster for high performance & crisp window bands)
    const sCfg =
      QUALITY_CONFIGS[initialState.lighting.shadowQuality] ?? QUALITY_CONFIGS.HIGH;
    this.currentShadowMapSize = this.isSoftwareGl
      ? Math.min(1024, sCfg.shadowMapSize)
      : sCfg.shadowMapSize;

    this.sunLight = new THREE.DirectionalLight(
      initialState.lighting.sunColor,
      initialState.lighting.sunIntensity,
    );
    this.sunLight.castShadow = initialState.lighting.shadowsEnabled;
    this.sunLight.shadow.mapSize.set(
      this.currentShadowMapSize,
      this.currentShadowMapSize,
    );
    this.sunLight.shadow.camera.near = 4;
    this.sunLight.shadow.camera.far = 38;
    // Orthographic shadow frustum wrapped closely around expanded classroom interior
    this.sunLight.shadow.camera.left = -7.4;
    this.sunLight.shadow.camera.right = 7.4;
    this.sunLight.shadow.camera.top = 6.2;
    this.sunLight.shadow.camera.bottom = -6.2;
    syncCandleSunPenumbra(this.sunLight);
    this.sunLight.shadow.bias = -0.00025;
    this.sunLight.shadow.normalBias = 0.014;
    this.sunLight.shadow.radius = initialState.lighting.shadowSoftness;
    this.sunLight.shadow.intensity = initialState.lighting.shadowDarkness;
    this.sunLight.target.position.set(...SUN_TARGET_CENTER);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);
    this.sunShadowCache = new SunShadowCache(this.renderer, this.sunLight);

    this.hemiLight = new THREE.HemisphereLight(
      envPreset.hemiSkyColor,
      envPreset.hemiGroundColor,
      envPreset.hemiIntensity,
    );
    this.scene.add(this.hemiLight);

    this.windowFillLight = new THREE.PointLight(
      envPreset.windowFillColor,
      envPreset.windowFillIntensity,
      14,
      1.3,
    );
    this.windowFillLight.position.set(-4.0, 1.85, 0.0);
    this.scene.add(this.windowFillLight);

    this.ambientLight = new THREE.AmbientLight(
      envPreset.ambientColor,
      envPreset.ambientIntensity,
    );
    this.scene.add(this.ambientLight);

    // Post-processing composer (GTAO -> Shadow-Raymarched Volumetric Rays -> Bloom -> ACES Output -> Grading)
    this.postProcess = new PostProcessPipeline(
      this.renderer,
      this.scene,
      this.camera,
      this.sunLight,
      width,
      height,
    );
    this.postProcess.setDust(this.volumetricRig);
    this.postProcess.setFlames(
      this.classroom.candles.map((c) => c.outerFlame as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>),
    );

    // Apply initial state (initializes 14:9 parchment paper, magic circle, sliding windows, wind & lights)
    this.applyState(initialState);
    this.updateWindowsAndCurtainWind(0);

    this.deskMirror = new InstancedMirror(() =>
      [...this.classroom.deskSlots, ...this.classroom.chairSlots]
        .filter((s) => !s.isRitual)
        .flatMap((s) => [s.defaultGroup, s.customAnchor]),
    );
    this.scene.add(this.deskMirror.root);
    this.updateDeskMirror();

    loadCandleSmokeTexture((texture) => {
      if (this.disposed) {
        texture.dispose();
        return;
      }
      this.renderer.initTexture(texture); // upload now, not on the first blow-out
      for (const c of this.classroom.candles) c.smokeMaterial.uniforms.uFrames.value = texture;
      this.smokeTexture = texture;
    });

    // Pre-compile shaders on GPU, hidden effects (smoke, embers, flash) included, so nothing
    // stutters on the first frame or when an effect first appears
    if (!this.isSoftwareGl) {
      // Also with the room lights switched the other way, so the first L press does not stall.
      const lamps = this.classroom.ceilingFillLights;
      const shown = lamps.map((l) => l.visible);
      if (this.lightweight) {
        lamps.forEach((l, i) => (l.visible = !shown[i]));
        this.postProcess.compileScene();
        lamps.forEach((l, i) => (l.visible = shown[i]));
      }
      this.postProcess.compileScene();
    }

    this.resizeObserver = new ResizeObserver(() =>
      this.viewFrame ? this.setViewFrame(this.viewFrame) : this.handleResize(),
    );
    this.resizeObserver.observe(this.container);

    this.lastTimeMs = performance.now();
    this.tick();
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.callbacks.onContextLost?.(true);
  };

  private handleContextRestored = () => {
    this.callbacks.onContextLost?.(false);
    // Poster canvases were shrunk after upload, so draw them again.
    this.posterRig.rebuildTextures();
    this.leafCanopy.invalidate();
    this.lastTimeMs = performance.now();
    this.tick();
  };

  /** Size of the picture on the page (CSS px): the whole viewport, or the output frame in it. */
  private viewSize(): { width: number; height: number; left: number; top: number } {
    const cw = Math.max(1, this.container.clientWidth);
    const ch = Math.max(1, this.container.clientHeight);
    const f = this.viewFrame;
    if (!f) return { width: cw, height: ch, left: 0, top: 0 };
    const room = Math.max(80, ch - f.insetTop - f.insetBottom);
    const width = Math.max(1, Math.round(Math.min(cw, room * f.aspect)));
    const height = Math.max(1, Math.round(width / f.aspect));
    return {
      width,
      height,
      left: Math.round((cw - width) / 2),
      top: Math.round(f.insetTop + (room - height) / 2),
    };
  }

  /** Shows the picture in the shape of the video (null = fill the viewport). */
  public setViewFrame(frame: ViewFrame | null): void {
    this.viewFrame = frame;
    const { width, height, left, top } = this.viewSize();
    const style = this.renderer.domElement.style;
    style.position = frame ? 'absolute' : '';
    style.left = frame ? `${left}px` : '';
    style.top = frame ? `${top}px` : '';
    style.width = frame ? `${width}px` : '100%';
    style.height = frame ? `${height}px` : '100%';
    this.handleResize();
  }

  public handleResize(): void {
    if (this.disposed || this.recording) return;
    const { width, height } = this.viewSize();
    const qCfg =
      QUALITY_CONFIGS[this.state.lighting.qualityPreset] ?? QUALITY_CONFIGS.HIGH;
    const nextPixelRatio = this.isSoftwareGl
      ? 1
      : Math.min(window.devicePixelRatio, qCfg.pixelRatioCap);

    const effectiveRatio = nextPixelRatio * this.currentRenderScale();
    const canvas = this.renderer.domElement;
    const targetW = Math.floor(width * effectiveRatio);
    const targetH = Math.floor(height * effectiveRatio);
    if (
      canvas.width === targetW &&
      canvas.height === targetH &&
      this.currentPixelRatio === nextPixelRatio &&
      this.appliedPixelRatio === effectiveRatio
    ) {
      return;
    }

    this.currentPixelRatio = nextPixelRatio;
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.applyPixelRatio(width, height, effectiveRatio);
    this.renderCurrentFrame(0);
  }

  /** Dynamic resolution scale in effect (1 when the light-weight mode is off). */
  private currentRenderScale(): number {
    return this.lightweight ? dynResScale(this.dynRes) : 1;
  }

  /**
   * Resizes the drawing buffer and the post-processing targets. The canvas keeps its CSS
   * size (the browser scales the image), so nothing on the page moves or flickers.
   */
  private applyPixelRatio(width: number, height: number, ratio: number): void {
    this.appliedPixelRatio = ratio;
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(width, height, false);
    this.postProcess.setSize(width, height, ratio);
  }

  /** Applies the dynamic resolution level after it changed (no extra frame is drawn). */
  private applyRenderScale(): void {
    const { width, height } = this.viewSize();
    const ratio = this.currentPixelRatio * this.currentRenderScale();
    if (ratio === this.appliedPixelRatio) return;
    this.applyPixelRatio(width, height, ratio);
  }

  /** Embers, the flash or an appear / disappear animation are running. */
  private magicEffectsActive(): boolean {
    const rig = this.classroom.ritualPaperRig;
    return rig.countLiveSparks() > 0 || rig.getFlashValue() > 0 || rig.getBurnState().status === 'playing';
  }

  /**
   * Light-weight mode: lights whose intensity is 0 are taken out of the shaders' light loop
   * (a one-off shader update when a light turns on / off, e.g. on a preset change). The
   * magic circle light is not touched: it stays in, so a flash never causes a recompile.
   * Neither are the candle lights, so lighting / putting out a candle never does either.
   */
  private syncUnlitLights(): void {
    // While thunder is on, the lights the flash raises stay in the shaders even at 0, so a
    // flash never causes a shader recompile (only switching thunder on / off can).
    const thunderOn = this.weather.type === 'thunder';
    const flashLit = new Set<THREE.Light>([this.windowFillLight, this.hemiLight, this.ambientLight]);
    const managed: THREE.Light[] = [
      ...this.classroom.ceilingFillLights,
      this.windowFillLight,
      this.hemiLight,
      this.ambientLight,
    ];
    for (const l of managed) {
      l.visible = this.lightweight
        ? l.intensity > 1e-6 ||
          (thunderOn && flashLit.has(l)) ||
          // While an animation is shown they stay in, so a light cue never stalls it.
          this.overlay !== null
        : true;
    }
  }

  private applyWeather(w: WeatherSettings | undefined): void {
    this.weather = resolveWeather(w);
    if (this.weather.type !== 'thunder') {
      // Off: drop everything at once; the next frame writes the plain base values.
      if (this.singleStrike) return;
      this.thunderRt = null;
      this.thunderLevel = 0;
    } else if (!this.thunderRt || this.singleStrike) {
      this.singleStrike = false;
      this.thunderRt = createThunderRuntime(this.weather.thunder, (Math.random() * 0xffffffff) >>> 0);
    }
  }

  /** One strike right now, also when the weather is not thunder. False while one is still bright. */
  public triggerThunderNow(): boolean {
    if (!this.thunderRt) {
      this.thunderRt = createThunderRuntime(this.weather.thunder, (Math.random() * 0xffffffff) >>> 0);
      this.singleStrike = true;
    }
    const ok = triggerThunderNow(this.thunderRt, this.weather.thunder);
    if (this.singleStrike || this.overlay?.scriptedThunder) {
      this.thunderRt.nextStrikeAt = Number.POSITIVE_INFINITY;
    }
    this.thunderLevel = this.thunderRt.level;
    return ok;
  }

  private stepThunderBy(dt: number): void {
    if (!this.thunderRt) {
      this.thunderLevel = 0;
      return;
    }
    if (dt <= 0) return;
    this.thunderLevel = stepThunder(this.thunderRt, dt, this.weather.thunder);
    if (this.singleStrike && this.thunderRt.pulses.length === 0) {
      this.singleStrike = false;
      this.thunderRt = null;
      this.thunderLevel = 0;
    }
  }

  /** Current flash level 0..1 (for checks). */
  public getThunderLevel(): number {
    return this.thunderLevel;
  }

  /** Takes the light the clouds keep out from the base lights; the sky's own glow fades less. */
  private shadeLightBase(): void {
    const next = this.exteriorSystem.getSunThroughClouds(this.state.exterior);
    const last = this.cloudSun;
    if (!this.lightBaseReady || next === last) return;
    const lb = this.lightBase;
    lb.sunIntensity *= next / last;
    lb.fillIntensity *= (0.4 + 0.6 * next) / (0.4 + 0.6 * last);
    lb.hemiIntensity *= (0.6 + 0.4 * next) / (0.6 + 0.4 * last);
    lb.envIntensity *= cloudyEnv(next) / cloudyEnv(last);
    this.cloudSun = next;
  }

  /**
   * Writes the room lights as base + flash. Called every frame; with no flash this writes
   * exactly the base values, so turning thunder off or changing the time of day can never
   * leave light behind. Colours are mixed by light amount (base colour → flash colour).
   */
  private applyThunderLight(flashHex: string): void {
    if (!this.lightBaseReady) return;
    const base = this.lightBase;
    // A cloud in front of the moon takes its light away, and some of the glow of the sky with it
    const moon = this.moonlight;
    const lb =
      moon === 1
        ? base
        : {
            ...base,
            sunIntensity: base.sunIntensity * moon,
            fillIntensity: base.fillIntensity * (0.4 + 0.6 * moon),
            hemiIntensity: base.hemiIntensity * (0.6 + 0.4 * moon),
          };
    const t = this.weather.thunder;
    const f = this.thunderLevel * t.intensity * t.roomAmount * getCinematicLook(this.state.environment).flashRoomGain;
    if (f <= 0) {
      this.sunLight.intensity = lb.sunIntensity;
      this.sunLight.color.copy(lb.sunColor);
      this.hemiLight.intensity = lb.hemiIntensity;
      this.hemiLight.color.copy(lb.hemiColor);
      this.windowFillLight.intensity = lb.fillIntensity;
      this.windowFillLight.color.copy(lb.fillColor);
      this.ambientLight.intensity = lb.ambientIntensity;
      this.ambientLight.color.copy(lb.ambientColor);
      this.scene.environmentIntensity = lb.envIntensity;
      return;
    }
    _flashColor.set(flashHex);
    const mixInto = (light: THREE.Light, base: number, baseColor: THREE.Color, add: number) => {
      const total = base + add;
      light.intensity = total;
      if (total > 1e-6) {
        light.color.copy(baseColor).multiplyScalar(base / total).add(_flashTmp.copy(_flashColor).multiplyScalar(add / total));
      }
    };
    const G = THUNDER_LIGHT_GAIN;
    // The sun's light already passes the curtains through their shadow; the indirect lights
    // are dimmed by closed blackout curtains like their base values.
    mixInto(this.sunLight, lb.sunIntensity, lb.sunColor, G.sun * f);
    mixInto(this.windowFillLight, lb.fillIntensity, lb.fillColor, G.windowFill * f * lb.daylightFill);
    mixInto(this.hemiLight, lb.hemiIntensity, lb.hemiColor, G.hemi * f * lb.daylightHemi);
    mixInto(this.ambientLight, lb.ambientIntensity, lb.ambientColor, G.ambient * f * lb.daylightAmbient);
    this.scene.environmentIntensity = lb.envIntensity + G.environment * f * lb.daylightEnv;
  }

  public triggerMagicAppearAnimation(): void {
    this.triggerMagicBurnAction('appear');
  }

  public getMagicBurnState(): MagicBurnRuntimeState {
    return this.classroom.ritualPaperRig.getBurnState();
  }

  public getMagicCircleMaps(): {
    circleMap: THREE.CanvasTexture | null;
    emissiveMaskMap: THREE.CanvasTexture | null;
    normalMap: THREE.CanvasTexture | null;
  } {
    return this.classroom.ritualPaperRig.getMagicCircleMaps();
  }

  private exportEngine: MagicExportEngine | null = null;

  public async exportMagicAnimation(
    config: MagicExportConfig,
    onProgress: (state: MagicExportProgressState) => void,
  ): Promise<MagicExportProgressState> {
    if (!this.exportEngine) {
      this.exportEngine = new MagicExportEngine();
    }
    const maps = this.getMagicCircleMaps();
    return this.exportEngine.export(config, this.state.magic, maps, onProgress);
  }

  public cancelMagicExport(): void {
    this.exportEngine?.cancel();
  }

  public triggerMagicBurnAction(action: MagicBurnAction): MagicBurnRuntimeState {
    const next = this.classroom.ritualPaperRig.triggerBurnAction(action);
    this.notifyMagicBurnImmediate(next);
    this.renderCurrentFrame(0);
    return next;
  }

  public playMagicBurn(): MagicBurnRuntimeState {
    const next = this.classroom.ritualPaperRig.playBurn();
    this.notifyMagicBurnImmediate(next);
    this.renderCurrentFrame(0);
    return next;
  }

  public pauseMagicBurn(): MagicBurnRuntimeState {
    const next = this.classroom.ritualPaperRig.pauseBurn();
    this.notifyMagicBurnImmediate(next);
    this.renderCurrentFrame(0);
    return next;
  }

  public replayMagicBurn(): MagicBurnRuntimeState {
    const next = this.classroom.ritualPaperRig.replayBurn();
    this.notifyMagicBurnImmediate(next);
    this.renderCurrentFrame(0);
    return next;
  }

  private notifyMagicBurnImmediate(next: MagicBurnRuntimeState): void {
    this.lastNotifiedMagicBurn = next;
    this.lastMagicBurnNotifyMs = performance.now();
    this.callbacks.onMagicBurnChange?.(next);
  }

  private maybeNotifyMagicBurn(next: MagicBurnRuntimeState): void {
    const changedPhase =
      next.status !== this.lastNotifiedMagicBurn.status ||
      next.action !== this.lastNotifiedMagicBurn.action;
    const now = performance.now();
    if (
      changedPhase ||
      (next.status === 'playing' && now - this.lastMagicBurnNotifyMs >= 110) ||
      (next.status !== 'playing' &&
        Math.abs(next.progress - this.lastNotifiedMagicBurn.progress) > 0.001)
    ) {
      this.notifyMagicBurnImmediate(next);
    }
  }

  public applyState(nextState: StudioState): void {
    const before = this.userState;
    this.userState = nextState;
    // Only what can stand in the camera's way or change the focus mode
    if (
      nextState.scene !== before.scene ||
      nextState.schoolProps !== before.schoolProps ||
      nextState.windows !== before.windows ||
      nextState.camera !== before.camera ||
      nextState.magic !== before.magic ||
      nextState.exterior !== before.exterior
    ) {
      this.focusTrack = null;
    }
    this.applyEffectiveState(this.withOverlay(nextState));
  }

  private applyEffectiveState(nextState: StudioState): void {
    const prevQuality = this.state.lighting.qualityPreset;
    this.state = nextState;
    this.sunShadowDirty = true;

    // 1. SCENE controls
    this.applyRitualSetOffset(nextState);
    // After the set offset: places the props and sets which desks / chairs / props are shown
    // (show other desks, show ritual chair, show ritual props).
    this.applyRitualPropsPlacement(nextState);
    this.classroom.curtainsGroup.visible = nextState.scene.showCurtains;

    // Curtains: 1-8 panels on the 4 windows (older settings: count clamped, width ignored)
    const curtainGaps = resolveCurtainGaps(nextState.scene);
    const curtainLayoutKey = computeCurtainLayoutKey(nextState.scene.curtainCount, curtainGaps);
    if (curtainLayoutKey !== this.classroom.curtainLayout.key) {
      this.classroom.rebuildCurtainPanels(clampCurtainCount(nextState.scene.curtainCount), curtainGaps);
      // New slot anchors: put a replaced curtain asset back on every panel
      if (this.appliedSlotAssets.curtain) {
        this.applySlotReplacement('curtain', this.appliedSlotAssets.curtain);
      }
    }
    this.placeCurtainPanels(nextState.scene.curtainOpenness, curtainGaps);
    this.applyCurtainLight(nextState);

    const cbMat = this.classroom.chalkboardMesh.material as THREE.MeshStandardMaterial;
    const desiredCbMap = nextState.scene.chalkboardNotesVisible
      ? this.textures.chalkboardWithNotesMap
      : this.textures.chalkboardCleanMap;
    if (cbMat.map !== desiredCbMap) {
      cbMat.map = desiredCbMap;
      cbMat.needsUpdate = true;
    }

    // 1b. FRONT-WALL & REAR-AREA SCHOOL PROPS & EQUIPMENT VISIBILITY
    const sp = nextState.schoolProps;
    this.classroom.schoolProps.clockGroup.visible = sp.showClock;
    this.classroom.schoolProps.speakersGroup.visible = sp.showSpeakers;
    this.classroom.schoolProps.bulletinBoardsGroup.visible = sp.showBulletinBoards;
    this.classroom.schoolProps.noticesGroup.visible =
      sp.showBulletinBoards && sp.showNotices;
    this.classroom.schoolProps.otherEquipmentGroup.visible = sp.showOtherEquipment;
    this.classroom.rearEquipment.rearBulletinBoardGroup.visible =
      sp.showRearBulletinBoard;
    this.classroom.rearEquipment.cleaningLockerGroup.visible =
      sp.showCleaningLocker;
    this.classroom.rearEquipment.openStorageShelfGroup.visible =
      sp.showOpenStorageShelf;
    this.classroom.corridorWall.chalkboardGroup.visible = sp.showCorridorChalkboard !== false;
    this.classroom.corridorWall.bulletinBoardGroup.visible =
      sp.showCorridorBulletinBoard !== false;

    // 1b'. POSTERS (shared textures; quality tier from the poster settings + device)
    const posters = resolvePosterSettings(nextState.posters);
    this.posterRig.sync(
      posters,
      resolvePosterTier(posters.quality, { phoneLike: this.phoneLike }),
      sp,
    );

    // 1c. CLASSROOM CLUTTER & LIVED-IN PROPS (Master + 4 Subcategories)
    const cm = sp.showClutterMaster;
    this.classroom.clutter.root.visible = cm;
    this.classroom.clutter.studentBelongingsGroup.visible = cm && sp.showStudentBelongings;
    this.classroom.clutter.schoolEquipmentGroup.visible = cm && sp.showSchoolEquipment;
    this.classroom.clutter.rearLockerPropsGroup.visible = cm && sp.showRearLockerProps;
    this.classroom.clutter.otherDailyPropsGroup.visible = cm && sp.showOtherDailyProps;

    // 2. CAMERA settings
    this.controls.dampingFactor = nextState.camera.damping;
    const desiredFov = normalizeFov(nextState.camera.fov);
    if (this.beforeAnimation) {
      // The animation sets the field of view.
    } else if (!this.transitionActive && Math.abs(this.camera.fov - desiredFov) > 0.1) {
      this.camera.fov = desiredFov;
      this.camera.updateProjectionMatrix();
    } else if (this.transitionActive) {
      this.transitionTargetFov = desiredFov;
    }

    // 3. QUALITY & SHADOW RESOLUTION
    const qCfg =
      QUALITY_CONFIGS[nextState.lighting.qualityPreset] ?? QUALITY_CONFIGS.HIGH;
    const shadowCfg =
      QUALITY_CONFIGS[nextState.lighting.shadowQuality] ?? qCfg;
    const targetShadowSize = this.isSoftwareGl
      ? Math.min(1024, shadowCfg.shadowMapSize)
      : shadowCfg.shadowMapSize;

    if (targetShadowSize !== this.currentShadowMapSize) {
      this.currentShadowMapSize = targetShadowSize;
      this.sunLight.shadow.mapSize.set(targetShadowSize, targetShadowSize);
      if (this.sunLight.shadow.map) {
        this.sunLight.shadow.map.dispose();
        this.sunLight.shadow.map = null;
      }
      this.sunLight.shadow.needsUpdate = true;
    }

    const nextLightweight = nextState.lighting.performanceBoost !== false;
    const lightweightChanged = nextLightweight !== this.lightweight;
    if (lightweightChanged) {
      this.lightweight = nextLightweight;
      resetDynRes(this.dynRes);
    }
    this.postProcess.setHalfResolutionEffects(this.lightweight && !this.recording);
    if (prevQuality !== nextState.lighting.qualityPreset || lightweightChanged) {
      this.handleResize();
    }

    // 4. ENVIRONMENT, SUNLIGHT & NATURAL WINDOW LIGHTING
    const preset = getEnvironmentPreset(nextState.environment);
    const sunMult = nextState.environment.sunIntensityMultiplier;
    const sunPos = computeSunPosition(
      nextState.lighting.sunElevationDeg,
      nextState.lighting.sunAzimuthDeg,
      SUN_TARGET_CENTER,
      18,
    );

    this.sunDirVec
      .set(
        sunPos[0] - SUN_TARGET_CENTER[0],
        sunPos[1] - SUN_TARGET_CENTER[1],
        sunPos[2] - SUN_TARGET_CENTER[2],
      )
      .normalize();

    const night = resolveNightStyle(nextState.environment);
    const midnight = resolveMidnightStyle(nextState.environment);
    if (midnight.moon) {
      const { sunElevationDeg, sunAzimuthDeg } = nextState.lighting;
      const { heightShare, radius, tint, stars } = midnight.moon;
      const [x, y, z] = computeSunPosition(sunElevationDeg * (heightShare ?? 1), sunAzimuthDeg, [0, 0, 0], 1);
      const direction = { x, y: heightShare === null ? -1 : y, z };
      this.moonlitSky = { direction, clouds: false, stars: false, radius, tint, starGain: stars };
    } else if (night.moonlit) {
      const { sunElevationDeg, sunAzimuthDeg } = nextState.lighting;
      const [x, y, z] = computeSunPosition(moonElevationDeg(sunElevationDeg), sunAzimuthDeg, [0, 0, 0], 1);
      this.moonlitSky = { direction: { x, y, z }, clouds: night.clouds, stars: night.stars };
    } else {
      this.moonlitSky = null;
    }

    this.classroom.exitGlow.group.visible = midnight.exitLight === true;

    this.fog.color.set(
      nextState.exterior.atmosphere.hazeColorOverride ?? preset.fogColor,
    );
    this.fog.density = computeEffectiveFogDensity(nextState.exterior.atmosphere);
    this.scene.fog = nextState.exterior.atmosphere.fogEnabled ? this.fog : null;
    if (
      JSON.stringify(resolveExteriorBuilding(nextState.exterior.building)) !==
      this.appliedExteriorBuildingKey
    ) {
      this.applyExteriorBuildingTransform(nextState.exterior.building);
    }

    this.sunLight.color.set(nextState.lighting.sunColor);
    const look = getCinematicLook(nextState.environment);
    this.sunLight.intensity = nextState.lighting.sunIntensity * sunMult * look.sunGain;
    this.classroom.deskWoodMaterial.roughness = DESK_WOOD_ROUGHNESS + look.woodMatte;
    floorSunUniforms.uFloorSunLit.value = look.floorSunLit;
    floorSunUniforms.uFloorSunGlare.value.set(...look.floorSunGlare);
    this.sunLight.position.set(...sunPos);
    this.sunLight.target.position.set(...SUN_TARGET_CENTER);
    this.sunLight.castShadow = nextState.lighting.shadowsEnabled;
    this.sunLight.shadow.radius = nextState.lighting.shadowSoftness;
    this.sunLight.shadow.intensity = nextState.lighting.shadowDarkness;

    this.hemiLight.color.set(preset.hemiSkyColor);
    this.hemiLight.groundColor.set(preset.hemiGroundColor);
    // Closed blackout curtains dim the daylight that comes in through the windows
    const daylight = computeDaylightScales(this.curtainDimming);
    this.hemiLight.intensity = preset.hemiIntensity * (0.65 + 0.35 * sunMult) * daylight.hemi;

    this.windowFillLight.color.set(nextState.lighting.sunColor);
    this.windowFillLight.intensity =
      preset.windowFillIntensity * (0.65 + 0.35 * sunMult) * daylight.windowFill;

    this.ambientLight.color.set(preset.ambientColor);
    this.ambientLight.intensity = preset.ambientIntensity * daylight.ambient;

    // 魔界: 「教室の明るさ」 scales the room light (sun, hemi, window fill, ambient; env in syncSkybox)
    if (nextState.environment.timeOfDay === 'makai') {
      const rb = resolveMakaiSky(nextState.exterior.makai).roomBrightness;
      this.sunLight.intensity *= rb;
      this.hemiLight.intensity *= rb;
      this.windowFillLight.intensity *= rb;
      this.ambientLight.intensity *= rb;
    }

    // Weather: keep the base values the lightning adds onto (see applyThunderLight)
    this.applyWeather(nextState.weather);
    const lb = this.lightBase;
    lb.sunIntensity = this.sunLight.intensity;
    lb.sunColor.copy(this.sunLight.color);
    lb.hemiIntensity = this.hemiLight.intensity;
    lb.hemiColor.copy(this.hemiLight.color);
    lb.fillIntensity = this.windowFillLight.intensity;
    lb.fillColor.copy(this.windowFillLight.color);
    lb.ambientIntensity = this.ambientLight.intensity;
    lb.ambientColor.copy(this.ambientLight.color);
    lb.daylightHemi = daylight.hemi;
    lb.daylightFill = daylight.windowFill;
    lb.daylightAmbient = daylight.ambient;
    lb.daylightEnv = daylight.environment;
    this.lightBaseReady = true;
    this.cloudSun = 1; // the values above are without clouds, see shadeLightBase

    this.syncSkyboxAndEnvironment();

    for (const gMat of this.classroom.windowGlassMaterials) {
      gMat.envMapIntensity = 0.4 + nextState.environment.windowReflection * 1.6;
      gMat.reflectivity = 0.2 + nextState.environment.windowReflection * 0.8;
    }

    // 5. CLASSROOM ARTIFICIAL LIGHTING & EXPOSURE
    this.renderer.toneMappingExposure = nextState.lighting.exposure * look.exposureGain;
    this.renderer.shadowMap.enabled = nextState.lighting.shadowsEnabled;

    _tmpColorA.setHex(0xe2eeff);
    _tmpColorB.setHex(0xffe0b2);
    _tmpColorA.lerp(_tmpColorB, nextState.lighting.ceilingWarmth);

    const ceilOn = nextState.lighting.ceilingLightsOn;
    const ceilInt = ceilOn ? nextState.lighting.ceilingIntensity : 0;
    this.classroom.ceilingTubeMaterial.emissive.copy(_tmpColorA);
    this.classroom.ceilingTubeMaterial.emissiveIntensity = ceilOn
      ? 1.15 + ceilInt * 0.65
      : 0.0;

    for (const cl of this.classroom.ceilingFillLights) {
      cl.color.copy(_tmpColorA);
      cl.intensity = ceilInt * 3.8;
    }
    this.syncUnlitLights();

    // 6. CANDLES (per-candle ignition/extinguish transitions, wax & light sync)
    _tmpColorA.setHex(0xffb56b);
    _tmpColorB.setHex(0xff6b1a);
    _tmpColorA.lerp(_tmpColorB, nextState.candles.warmth);

    this.classroom.candles.forEach((c, idx) => {
      c.waxMaterial.color.set(nextState.candles.waxColor);
      c.waxMaterial.emissive.copy(_tmpColorA);
      c.light.color.copy(_tmpColorA);
      (c.haloSprite.material as THREE.SpriteMaterial).color.copy(_tmpColorA);

      const targetLit = nextState.candles.individualLit[idx] ?? nextState.candles.lit;
      c.runtime = applyCandleTargetLit(c.runtime, targetLit, nextState.candles, this.animationRandom);
    });
    this.updateCandleFlicker(0);

    // 7. MAGIC CIRCLE & 14:9 PARCHMENT PAPER
    this.classroom.ritualPaperRig.syncState(
      nextState.magic,
      this.classroom.candles,
      DEFAULT_MAGIC_CIRCLE_URL,
      (msg) => this.callbacks.onPaperImageError?.(msg),
      (msg) => this.callbacks.onMagicImageError?.(msg),
    );
    // Magic circle light: any state change (set moved, candles, paper...) rebuilds its
    // candle shadow decals once.
    this.classroom.ritualPaperRig.markCircleShadowDirty();

    if (this.classroom.ritualPaperRig.getBurnState().status === 'paused') {
      this.renderCurrentFrame(0);
    }
  }

  /**
   * "発動": centre flash + light flash + sparks, all at once. Independent of the steady
   * circle light setting; changes no state, burn progress or spin.
   */
  public triggerMagicFlash(own?: SparkSettings): void {
    this.classroom.ritualPaperRig.triggerFlash(this.state.magic, own);
  }

  public setCameraMode(mode: CameraMode, instant = false): void {
    const pose = computeCameraPoseForMode(
      mode,
      this.state.camera.fov,
      computeRitualFramingOffset(this.state.scene),
    );
    this.moveCameraToPose(pose, instant);
  }

  /**
   * Applies the desk position adjustment (ritual set offset) to the desk the props are on
   * (see placeRitualDeskOffset): the ritual desk and chair while the props are on it, or the
   * neighbouring desk and its chair holding the props. When the camera is in one of the
   * ritual-desk framings (not free, no bookmark), the framing follows the ritual set.
   */
  private applyRitualSetOffset(nextState: StudioState): void {
    const deskGroup = this.classroom.ritualDeskGroup;
    const prevX = deskGroup.position.x;
    const prevZ = deskGroup.position.z;
    const offset = placeRitualDeskOffset(this.classroom, nextState.scene);
    const moved =
      Math.abs(deskGroup.position.x - prevX) > 1e-6 || Math.abs(deskGroup.position.z - prevZ) > 1e-6;
    if (!moved) {
      this.ritualSetPlaced = true;
      return;
    }

    // The constructor's initial camera pose already includes the offset.
    const isInitialApply = !this.ritualSetPlaced;
    this.ritualSetPlaced = true;
    const cam = nextState.camera;
    // The fixed framings look at the desk the props are on; while that is the ritual desk
    // this is exactly the ritual set offset (unchanged behaviour). When the props sit on a
    // neighbouring desk, the ritual desk returning home leaves the framing where it is.
    const framing = computeRitualFramingOffset(nextState.scene);
    const framingFollowsSet = Math.abs(framing.x - offset.x) < 1e-9 && Math.abs(framing.z - offset.z) < 1e-9;
    if (framingFollowsSet && !isInitialApply && cam.mode !== 'free' && cam.activeBookmarkId === null) {
      this.moveCameraToPose(computeCameraPoseForMode(cam.mode, cam.fov, framing), true);
    }
  }

  /**
   * Puts the ritual props on the chosen desk and applies "show other desks" (see
   * placeRitualProps). The fixed camera framings follow the props like they follow the ritual
   * set offset (never in free mode or while a bookmark is active).
   */
  private applyRitualPropsPlacement(nextState: StudioState): void {
    const key = placeRitualProps(this.classroom, nextState.scene);
    const isInitialApply = this.ritualPropsDeskKey === null;
    const changed = this.ritualPropsDeskKey !== key;
    this.ritualPropsDeskKey = key;
    if (!changed || isInitialApply) return;
    const cam = nextState.camera;
    if (cam.mode !== 'free' && cam.activeBookmarkId === null) {
      this.moveCameraToPose(
        computeCameraPoseForMode(cam.mode, cam.fov, computeRitualFramingOffset(nextState.scene)),
        true,
      );
    }
  }

  public goToBookmark(bookmark: CameraBookmark, instant = false): void {
    this.moveCameraToPose(
      {
        position: bookmark.position,
        target: bookmark.target,
        fov: bookmark.fov,
      },
      instant,
    );
  }

  public moveCameraToPose(pose: CameraPose, instant = false): void {
    this.exitAnimation();
    this.mouseOrbit.stop();
    if (instant || this.isSoftwareGl) {
      this.transitionActive = false;
      this.camera.position.set(...pose.position);
      this.controls.target.set(...pose.target);
      this.camera.fov = normalizeFov(pose.fov);
      this.camera.updateProjectionMatrix();
      this.controls.update();
      this.clampCameraInsideRoom();
      this.liveFocus.reset(); // a cut: nothing to pull from
      this.renderCurrentFrame(0);
      return;
    }

    this.transitionTargetPos.set(...pose.position);
    this.transitionTargetLook.set(...pose.target);
    this.transitionTargetFov = normalizeFov(pose.fov);
    this.transitionActive = true;
  }

  public getCurrentCameraPose(): CameraPose {
    return {
      position: [
        this.camera.position.x,
        this.camera.position.y,
        this.camera.position.z,
      ],
      target: [
        this.controls.target.x,
        this.controls.target.y,
        this.controls.target.z,
      ],
      // Without the animation's own アップ / ルーズ, which is not part of the framing.
      fov: Math.round(
        this.beforeAnimation ? applyZoomToFov(this.camera.fov, 1 / this.shownZoom) : this.camera.fov,
      ),
    };
  }

  public captureSnapshot(): string {
    // Snapshots always use the full resolution (never the dynamic one) and full-resolution
    // AO / light shafts, i.e. the same quality as without the light-weight mode.
    if (this.currentRenderScale() !== 1) {
      resetDynRes(this.dynRes);
      this.applyRenderScale();
    }
    if (this.lightweight) this.postProcess.setHalfResolutionEffects(false);
    this.renderCurrentFrame();
    const url = this.renderer.domElement.toDataURL('image/png');
    if (this.lightweight) this.postProcess.setHalfResolutionEffects(true);
    return url;
  }

  public getCanvasElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  public async importModelFiles(
    files: FileList | File[],
    options: LoadModelOptions = {},
  ): Promise<ImportedAssetMeta> {
    return this.assetLibrary.importFiles(files, options);
  }

  public hasModel(assetId: string): boolean {
    return this.assetLibrary.getRecord(assetId) !== undefined;
  }

  private syncSkyboxAndEnvironment(): void {
    const activeAssetId = resolveActiveSkyboxAssetId(
      this.state.skybox,
      this.state.environment.timeOfDay,
    );
    if (activeAssetId) {
      void this.skyboxSystem
        .ensureTierLoaded(activeAssetId, this.state.skybox.resolutionTier)
        .then(() => {
          if (!this.disposed) {
            this.applySkyboxSyncImmediate();
          }
        });
    }
    this.applySkyboxSyncImmediate();
  }

  /** Lit ceiling lamps are reflected in their own colour, so they keep the plain room. */
  private roomReflections(): THREE.WebGLRenderTarget {
    const tint = getEnvironmentPreset(this.state.environment).reflectionTint;
    if (!tint || this.state.lighting.ceilingLightsOn) return this.pmremEnv;
    let env = this.tintedEnvs.get(tint);
    if (!env) this.tintedEnvs.set(tint, (env = createRoomReflections(this.renderer, tint)));
    return env;
  }

  private applySkyboxSyncImmediate(): void {
    const activeAssetId = resolveActiveSkyboxAssetId(
      this.state.skybox,
      this.state.environment.timeOfDay,
    );
    const skySync = this.skyboxSystem.sync(
      activeAssetId,
      this.state.skybox,
      this.camera.position,
    );
    this.exteriorSystem.setExternalSkyboxActive(
      skySync.skyboxVisible,
      this.state.skybox.keepProceduralForeground,
    );

    const envByTod: Record<string, number> = {
      morning: 0.24,
      day: 0.42,
      evening: 0.24,
      night: 0.14,
      midnight: 0.08,
      makai: 0.075,
    };
    const baseTodEnv =
      (getEnvironmentPreset(this.state.environment).environmentLight ??
        envByTod[this.state.environment.timeOfDay] ??
        0.24) *
      (this.state.environment.timeOfDay === 'makai'
        ? resolveMakaiSky(this.state.exterior.makai).roomBrightness
        : 1);
    const ceilingBoost = this.state.lighting.ceilingLightsOn ? 0.24 : 0;

    if (
      skySync.skyboxVisible &&
      skySync.activeKind === 'hdri' &&
      skySync.hdriEnvTexture &&
      this.state.skybox.envLightingEnabled
    ) {
      this.scene.environment = skySync.hdriEnvTexture;
      this.scene.environmentRotation.set(
        0,
        THREE.MathUtils.degToRad(this.state.skybox.envRotationDeg),
        0,
      );
      this.scene.environmentIntensity = Math.min(
        3.0,
        this.state.skybox.envIntensity * (0.45 + 0.55 * (baseTodEnv / 0.42)) *
          computeDaylightScales(this.curtainDimming).environment +
          ceilingBoost,
      );
    } else {
      this.scene.environment = this.roomReflections().texture;
      this.scene.environmentRotation.set(0, 0, 0);
      this.scene.environmentIntensity = Math.min(
        0.75,
        baseTodEnv * computeDaylightScales(this.curtainDimming).environment + ceilingBoost,
      );
    }
    this.lightBase.envIntensity = this.scene.environmentIntensity * cloudyEnv(this.cloudSun);
  }

  public async loadSkyboxFile(file: File): Promise<{
    meta: SkyboxAssetMeta;
    buffer: ArrayBuffer | null;
  }> {
    const meta = await this.skyboxSystem.loadFromFile(
      file,
      this.state.skybox.resolutionTier,
    );
    return { meta, buffer: this.skyboxSystem.getAssetBuffer(meta.id) };
  }

  public async loadSkyboxUrl(url: string): Promise<{
    meta: SkyboxAssetMeta;
    buffer: ArrayBuffer;
  }> {
    return this.skyboxSystem.loadFromUrl(url, this.state.skybox.resolutionTier);
  }

  public async restoreSkyboxRecord(
    meta: SkyboxAssetMeta,
    buffer: ArrayBuffer,
  ): Promise<SkyboxAssetMeta> {
    const restored = await this.skyboxSystem.restoreStoredRecord(
      meta,
      buffer,
      this.state.skybox.resolutionTier,
    );
    this.syncSkyboxAndEnvironment();
    return restored;
  }

  public removeSkyboxAsset(assetId: string): void {
    this.skyboxSystem.removeAsset(assetId);
    this.syncSkyboxAndEnvironment();
  }

  public updateAssetMaterial(
    assetId: string,
    override: AssetMaterialOverride,
  ): void {
    this.assetLibrary.applyMaterialOverride(assetId, override);
    if (this.appliedSlotAssets.exteriorTree === assetId) this.exteriorSystem.refreshTreeModelMaterials();
  }

  public removeImportedAsset(assetId: string): void {
    for (const [instId, entry] of Array.from(this.placedEntries.entries())) {
      if (entry.assetId === assetId) this.removePlacedEntry(instId);
    }

    const nextSlots: SlotReplacementMap = { ...this.appliedSlotAssets };
    let slotsChanged = false;
    for (const slot of Object.keys(nextSlots) as ReplacementSlot[]) {
      if (nextSlots[slot] === assetId) {
        nextSlots[slot] = null;
        slotsChanged = true;
      }
    }
    if (slotsChanged) {
      this.syncSlotReplacements(nextSlots);
    }

    this.smallProps.get(assetId)?.light?.parts.forEach((p) => p.geometry.dispose());
    this.smallProps.delete(assetId);
    this.assetLibrary.removeAsset(assetId);
  }

  private removePlacedEntry(instId: string): void {
    const entry = this.placedEntries.get(instId);
    if (!entry) return;
    entry.root.removeFromParent();
    if (entry.ownGeometry) entry.lightMeshes.forEach((m) => m.geometry.dispose());
    this.placedEntries.delete(instId);
  }

  private smallPropFor(assetId: string, model: THREE.Object3D): { light: LightProp | null; rim: VaseRim | null } {
    let prop = this.smallProps.get(assetId);
    if (!prop) {
      prop = { light: buildLightProp(model), rim: findVaseRim(model) };
      this.smallProps.set(assetId, prop);
    }
    return prop;
  }

  /** Whether the model is a small plant in a vase, whose blossom can be made to nod. */
  public canDroop(assetId: string): boolean {
    const model = this.assetLibrary.cloneTemplate(assetId);
    if (!model) return false;
    const size = new THREE.Box3().setFromObject(model).getSize(new THREE.Vector3());
    if (Math.max(size.x, size.y, size.z) > SMALL_PROP_MAX_SIZE) return false;
    const { light, rim } = this.smallPropFor(assetId, model);
    return light !== null && rim !== null;
  }

  public syncPlacedInstances(instances: PlacedAssetInstance[]): void {
    const activeIds = new Set(instances.map((i) => i.id));
    for (const instId of Array.from(this.placedEntries.keys())) {
      if (!activeIds.has(instId)) this.removePlacedEntry(instId);
    }

    let exteriorChanged = false;
    for (const inst of instances) {
      const zone = inst.zone ?? 'interior';
      let entry = this.placedEntries.get(inst.id);
      if (entry && (entry.assetId !== inst.assetId || entry.zone !== zone)) {
        this.removePlacedEntry(inst.id);
        entry = undefined;
      }

      if (!entry) {
        const clone = this.assetLibrary.cloneTemplate(inst.assetId);
        if (!clone) continue;
        const wrapper = new THREE.Group();
        wrapper.name = `PlacedAsset_${inst.id}`;
        const bounds = new THREE.Box3().setFromObject(clone).getSize(new THREE.Vector3());
        const size = Math.max(bounds.x, bounds.y, bounds.z);
        const light =
          zone === 'interior' && size <= SMALL_PROP_MAX_SIZE ? this.smallPropFor(inst.assetId, clone).light : null;
        const lightMeshes = (light?.parts ?? []).map((part) => {
          const mesh = new THREE.Mesh(part.geometry, part.material);
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          return mesh;
        });
        if (light) wrapper.add(...lightMeshes);
        else wrapper.add(clone);
        if (zone === 'exterior') {
          // Buildings are big: casting into the sun shadow map would cost a lot and
          // could darken the classroom. They still receive shadows and skip GTAO
          // like the rest of the exterior.
          wrapper.traverse((obj) => {
            obj.userData.excludeFromAO = true;
            const mesh = obj as THREE.Mesh;
            if (mesh.isMesh) {
              mesh.castShadow = false;
              mesh.receiveShadow = true;
            }
          });
          this.exteriorAssetsGroup.add(wrapper);
        } else {
          this.placedAssetsGroup.add(wrapper);
        }
        entry = {
          root: wrapper,
          assetId: inst.assetId,
          zone,
          size,
          smallAo: false,
          lightMeshes,
          droopDeg: 0,
          flowerLight: 0,
          ownGeometry: false,
          swaying: new Set(),
        };
        this.placedEntries.set(inst.id, entry);
      }

      const [px, py, pz] = inst.transform.position;
      const [rx, ry, rz] = inst.transform.rotationDeg;
      entry.root.position.set(px, py, pz);
      entry.root.rotation.set(
        THREE.MathUtils.degToRad(rx),
        THREE.MathUtils.degToRad(ry),
        THREE.MathUtils.degToRad(rz),
      );
      entry.root.scale.setScalar(inst.transform.scale);
      entry.root.visible = inst.visible;
      const droopDeg = inst.transform.droopDeg ?? 0;
      const flowerLight = inst.transform.flowerLight ?? 0;
      const prop = this.smallProps.get(inst.assetId);
      if (
        (!entry.ownGeometry || droopDeg !== entry.droopDeg || flowerLight !== entry.flowerLight) &&
        prop?.light &&
        prop.rim &&
        entry.lightMeshes.length > 0
      ) {
        const { light, rim } = prop;
        const { ownGeometry, swaying } = entry;
        const reshape = droopDeg !== entry.droopDeg || !ownGeometry;
        entry.lightMeshes.forEach((mesh, i) => {
          const upright = light.parts[i].geometry;
          if (reshape) {
            if (ownGeometry) mesh.geometry.dispose();
            mesh.geometry = droopGeometry(upright, rim, droopDeg);
            if (setFlowerSway(mesh.geometry, upright, rim)) {
              const { material } = light.parts[i];
              applyFlowerWind(material, this.flowerWind);
              mesh.customDepthMaterial = flowerDepthMaterial(material, this.flowerWind);
              swaying.add(mesh);
            }
          }
          setFlowerLight(mesh.geometry, upright, rim, flowerLight);
          receiveFlowerLight(light.parts[i].material);
        });
        if (reshape) this.sunShadowDirty = true;
        if (!ownGeometry) setSmallPropAo(entry.root, entry.smallAo, swaying, this.flowerWind);
        entry.ownGeometry = true;
        entry.droopDeg = droopDeg;
        entry.flowerLight = flowerLight;
      }
      const smallAo =
        zone === 'interior' &&
        entry.size <= SMALL_PROP_MAX_SIZE &&
        entry.size * inst.transform.scale <= SMALL_PROP_MAX_PLACED_SIZE;
      if (smallAo !== entry.smallAo) {
        entry.smallAo = smallAo;
        setSmallPropAo(entry.root, smallAo, entry.swaying, this.flowerWind);
      }
      if (zone === 'exterior') {
        // Keep the building's nearest point outside the window wall whatever the
        // rotation and scale (the position slider alone cannot guarantee that).
        entry.root.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(entry.root);
        if (!box.isEmpty()) entry.root.position.x += computeExteriorPushX(box.max.x);
        exteriorChanged = true;
      }
    }
    if (exteriorChanged) this.sunShadowDirty = true;
  }

  private appliedExteriorBuildingKey = '';
  private applyExteriorBuildingTransform(source = this.state.exterior.building): void {
    const b = resolveExteriorBuilding(source);
    this.appliedExteriorBuildingKey = JSON.stringify(b);
    this.exteriorSystem.setCampusBuildingTransform(b, EXTERIOR_MAX_NEAR_X);
  }

  public syncSlotReplacements(slots: SlotReplacementMap): void {
    const slotKeys: ReplacementSlot[] = [
      'studentDesk',
      'studentChair',
      'candle',
      'chalkboard',
      'window',
      'curtain',
      'exteriorBuilding',
      'exteriorTree',
    ];

    for (const slot of slotKeys) {
      const nextAssetId = slots[slot] ?? null;
      if (nextAssetId === this.appliedSlotAssets[slot]) continue;
      // Not read yet: keep what is shown, and do not count it as applied, so the next sync tries again.
      if (nextAssetId && !this.hasModel(nextAssetId)) continue;
      this.applySlotReplacement(slot, nextAssetId);
      this.appliedSlotAssets[slot] = nextAssetId;
    }
  }

  private clearGroupChildren(group: THREE.Group): void {
    while (group.children.length > 0) {
      group.remove(group.children[0]);
    }
  }

  private applyGenericSlots(
    slotAnchors: SlotAnchor[],
    slotType: ReplacementSlot,
    assetId: string | null,
    options: { rotateWidthToZ?: boolean; disableTransparentShadows?: boolean } = {},
  ): { applied: boolean; scale?: [number, number, number]; dims?: [number, number, number] } {
    this.deskMirror.invalidate();
    const record = assetId ? this.assetLibrary.getRecord(assetId) : undefined;
    if (!record) {
      for (const s of slotAnchors) {
        this.clearGroupChildren(s.customAnchor);
        s.defaultGroup.visible = true;
      }
      return { applied: false };
    }

    const dims = record.meta.stats.dimensions;
    const scale = computeSlotFitScale(dims, slotType);

    const chairYaw = slotType === 'studentChair' ? this.detectChairYaw(record.templateScene, dims) : 0;

    for (const s of slotAnchors) {
      this.clearGroupChildren(s.customAnchor);
      const clone = this.assetLibrary.cloneTemplate(record.meta.id);
      if (!clone) {
        s.defaultGroup.visible = true;
        continue;
      }

      if (options.rotateWidthToZ) {
        clone.rotation.y = dims[0] >= dims[2] ? Math.PI / 2 : 0;
      }
      if (slotType === 'studentChair') clone.rotation.y = chairYaw;
      if (slotType === 'curtain') {
        clone.rotation.y = dims[2] > dims[0] ? Math.PI / 2 : 0;
      }
      if (slotType === 'chalkboard') {
        clone.position.z = (dims[2] * scale[2]) / 2;
      }
      if (options.disableTransparentShadows) {
        clone.traverse((obj) => {
          const mesh = obj as THREE.Mesh;
          if (!mesh.isMesh) return;
          const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          const hasGlass = mats.some(
            (m) => m && ((m as THREE.Material).transparent || (m as THREE.MeshPhysicalMaterial).transmission > 0.1),
          );
          if (hasGlass) {
            mesh.castShadow = false;
          }
        });
      }

      clone.scale.set(scale[0], scale[1], scale[2]);
      // User tweaks (rotation / size / height) live on a wrapper so they never fight the fit.
      const adjust = new THREE.Group();
      adjust.name = 'SlotAdjust';
      adjust.add(clone);
      this.applyAdjustmentTo(adjust, resolveSlotAdjustment(this.slotAdjustments[slotType]));
      s.customAnchor.add(adjust);
      s.defaultGroup.visible = false;
    }

    if (slotType === 'studentDesk') this.deskFit = { dims, scale };
    return { applied: true, scale, dims };
  }

  /** Finds which way a chair model faces from where its upper quarter (the backrest) sits. */
  private detectChairYaw(template: THREE.Object3D, dims: [number, number, number]): number {
    template.updateMatrixWorld(true);
    const v = new THREE.Vector3();
    let n = 0;
    let sumX = 0;
    let sumZ = 0;
    template.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      const pos = mesh.isMesh ? mesh.geometry.attributes.position : undefined;
      if (!pos) return;
      const step = Math.max(1, Math.floor(pos.count / 5000));
      for (let i = 0; i < pos.count; i += step) {
        v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
        if (v.y < dims[1] * 0.75) continue;
        n += step;
        sumX += v.x * step;
        sumZ += v.z * step;
      }
    });
    return n === 0 ? 0 : chairYawFromBackrest(sumX / n, sumZ / n, dims);
  }

  private slotAdjustments: SlotAdjustmentMap = {};
  private deskFit: { dims: [number, number, number]; scale: [number, number, number] } | null = null;

  private applyAdjustmentTo(group: THREE.Object3D, a: SlotAdjustment): void {
    group.rotation.set(0, THREE.MathUtils.degToRad(a.rotationDeg), 0);
    group.scale.setScalar(a.scale);
    group.position.set(0, a.offsetY, 0);
  }

  private slotAnchorsFor(slot: ReplacementSlot): SlotAnchor[] {
    switch (slot) {
      case 'studentDesk':
        return this.classroom.deskSlots;
      case 'studentChair':
        return this.classroom.chairSlots;
      case 'chalkboard':
        return [this.classroom.chalkboardSlot];
      case 'window':
        return this.classroom.windowSlots;
      case 'curtain':
        return this.classroom.curtainSlots;
      default:
        return [];
    }
  }

  /** Keeps the ritual set on top of a resized / raised replacement desk. */
  private updateCustomDeskTop(): void {
    const rig = this.classroom.ritualPaperRig;
    if (!this.appliedSlotAssets.studentDesk || !this.deskFit) return;
    const a = resolveSlotAdjustment(this.slotAdjustments.studentDesk);
    const { dims, scale } = this.deskFit;
    const customTopY = Math.max(0.15, dims[1] * scale[1] * a.scale + a.offsetY);
    this.classroom.ritualPropsGroup.position.y = customTopY - DESK_DIMENSIONS.height;
    const quarterTurn = Math.round(a.rotationDeg / 90) % 2 === 1;
    const w = dims[0] * scale[0] * a.scale;
    const d = dims[2] * scale[2] * a.scale;
    rig.setCandleShadowDeskSize(quarterTurn ? d : w, quarterTurn ? w : d);
    rig.markCircleShadowDirty();
  }

  /** Applies rotation / size / height tweaks to every copy of a replaced object. */
  public syncSlotAdjustments(map: SlotAdjustmentMap): void {
    for (const slot of ADJUSTABLE_SLOTS) {
      const next = resolveSlotAdjustment(map[slot]);
      const prev = resolveSlotAdjustment(this.slotAdjustments[slot]);
      if (
        next.rotationDeg === prev.rotationDeg &&
        next.scale === prev.scale &&
        next.offsetY === prev.offsetY
      ) {
        continue;
      }
      this.slotAdjustments = { ...this.slotAdjustments, [slot]: next };
      for (const s of this.slotAnchorsFor(slot)) {
        for (const child of s.customAnchor.children) {
          if (child.name === 'SlotAdjust') this.applyAdjustmentTo(child, next);
        }
      }
      if (slot === 'studentDesk') this.updateCustomDeskTop();
      this.sunShadowDirty = true;
    }
  }

  private applySlotReplacement(
    slot: ReplacementSlot,
    assetId: string | null,
  ): void {
    if (slot === 'studentDesk') {
      const res = this.applyGenericSlots(
        this.classroom.deskSlots,
        'studentDesk',
        assetId,
      );
      const rig = this.classroom.ritualPaperRig;
      if (res.applied && res.scale && res.dims) {
        // The custom desk receives the circle light's candle shadows too, clipped to its top.
        for (const s of this.classroom.deskSlots) {
          rig.addCandleShadowReceiversFrom(s.customAnchor, 'custom-desk');
        }
        this.appliedSlotAssets.studentDesk = assetId;
        this.updateCustomDeskTop();
      } else {
        this.deskFit = null;
        this.classroom.ritualPropsGroup.position.y = 0;
        rig.setCandleShadowDeskSize(null, null);
      }
      rig.markCircleShadowDirty();
      return;
    }

    if (slot === 'studentChair') {
      this.applyGenericSlots(this.classroom.chairSlots, 'studentChair', assetId);
      return;
    }

    if (slot === 'chalkboard') {
      this.applyGenericSlots(
        [this.classroom.chalkboardSlot],
        'chalkboard',
        assetId,
      );
      return;
    }

    if (slot === 'window') {
      this.applyGenericSlots(this.classroom.windowSlots, 'window', assetId, {
        rotateWidthToZ: true,
        disableTransparentShadows: true,
      });
      return;
    }

    if (slot === 'exteriorTree') {
      const record = assetId ? this.assetLibrary.getRecord(assetId) : undefined;
      this.exteriorSystem.setTreeModel(record?.templateScene ?? null);
      this.sunShadowDirty = true;
      return;
    }

    if (slot === 'exteriorBuilding') {
      const record = assetId ? this.assetLibrary.getRecord(assetId) : undefined;
      const clone = record ? this.assetLibrary.cloneTemplate(record.meta.id) : null;
      if (!record || !clone) {
        this.exteriorSystem.setCampusBuildingModel(null);
      } else {
        const dims = record.meta.stats.dimensions;
        const scale = computeSlotFitScale(dims, 'exteriorBuilding');
        const holder = new THREE.Group();
        holder.name = `CampusBuilding_${record.meta.id}`;
        // Long side along the window wall (Z), like the built-in wing.
        clone.rotation.y = dims[0] > dims[2] ? Math.PI / 2 : 0;
        clone.scale.set(scale[0], scale[1], scale[2]);
        holder.add(clone);
        this.exteriorSystem.setCampusBuildingModel(holder);
      }
      this.applyExteriorBuildingTransform();
      this.sunShadowDirty = true;
      return;
    }

    if (slot === 'curtain') {
      this.applyGenericSlots(this.classroom.curtainSlots, 'curtain', assetId, {
        rotateWidthToZ: false,
      });
      return;
    }

    if (slot === 'candle') {
      const record = assetId ? this.assetLibrary.getRecord(assetId) : undefined;
      this.classroom.candles.forEach((c, idx) => {
        this.clearGroupChildren(c.customBodyAnchor);
        c.customBodyAnchor.position.y = 0; // measured without the saucer, see placeCandleFlame
        this.candleCustomTopY[idx] = null;
        this.candleCustomRadius[idx] = 0;
        const clone = record ? this.assetLibrary.cloneTemplate(record.meta.id) : null;
        if (!record || !clone) {
          c.defaultBodyGroup.visible = true;
          this.placeCandleFlame(c, idx);
          return;
        }

        const dims = record.meta.stats.dimensions;
        const scale = computeSlotFitScale(dims, 'candle');
        clone.scale.set(scale[0], scale[1], scale[2]);
        c.customBodyAnchor.add(clone);
        c.defaultBodyGroup.visible = false;

        // Top of the model in the candle's own space (works when the model's origin is not at its base).
        c.group.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(c.customBodyAnchor);
        let topY = dims[1] * scale[1];
        if (!box.isEmpty()) {
          box.applyMatrix4(new THREE.Matrix4().copy(c.group.matrixWorld).invert());
          topY = box.max.y;
          const width = Math.max(box.max.x - box.min.x, box.max.z - box.min.z);
          this.candleCustomRadius[idx] = width / 2;
        }
        // A model with its own wick gets the flame around the wick, as deep as on the built-in
        // candle; otherwise the flame stands on the top of the model.
        let hasWick = false;
        clone.traverse((o) => {
          hasWick ||= /wick|芯/i.test(o.name);
        });
        this.candleCustomTopY[idx] = Math.max(0.025, topY) + (hasWick ? c.baseY - c.wickTipPos.y : 0.002);
        this.placeCandleFlame(c, idx);
      });
    }
  }

  /** Flame spot on each replacement candle model (null = the built-in candle). */
  private candleCustomTopY: (number | null)[] = [];
  private candleCustomRadius: number[] = [];
  /** Whether replacement candle models stand on the built-in saucer. */
  private candleSaucer = true;
  private candleFlameOffset: CandleFlameOffset = { ...DEFAULT_CANDLE_FLAME_OFFSET };

  /** Puts the flame, its smoke and its light on the wick: the built-in candle, or a replacement model plus the user's offset. */
  private placeCandleFlame(c: CandleRig, idx: number): void {
    const topY = this.candleCustomTopY[idx] ?? null;
    const o = topY === null ? DEFAULT_CANDLE_FLAME_OFFSET : this.candleFlameOffset;
    const onSaucer = topY !== null && this.candleSaucer;
    c.saucer.visible = topY === null || onSaucer;
    // A model wider than the flat middle of the saucer gets a wider saucer.
    const spread = onSaucer ? Math.max(1, (this.candleCustomRadius[idx] ?? 0) / SAUCER_FLAT_RADIUS_M) : 1;
    c.saucer.scale.set(spread, 1, spread);
    const lift = onSaucer ? SAUCER_FLOOR_M : 0;
    c.customBodyAnchor.position.y = lift;
    const flameY = (topY ?? c.baseY) + lift + o.y;
    c.flameGroup.position.set(o.x, flameY, o.z);
    c.smokePoints.position.set(
      c.wickTipPos.x + o.x,
      flameY + (c.wickTipPos.y - c.baseY),
      c.wickTipPos.z + o.z,
    );
    c.light.position.set(c.defaultLightPos.x + o.x, flameY + (c.defaultLightPos.y - c.baseY), c.defaultLightPos.z + o.z);
    this.classroom.ritualPaperRig.markCircleShadowDirty();
  }

  /** Shows or hides the saucer under replacement candle models (the built-in candle always has it). */
  public syncCandleSaucer(show: boolean): void {
    if (show === this.candleSaucer) return;
    this.candleSaucer = show;
    this.classroom.candles.forEach((c, idx) => this.placeCandleFlame(c, idx));
    this.sunShadowDirty = true;
  }

  /** Moves the flame on replacement candle models (no effect on the built-in candle). */
  public syncCandleFlameOffset(offset: Partial<CandleFlameOffset> | undefined): void {
    const next = resolveCandleFlameOffset(offset);
    const prev = this.candleFlameOffset;
    if (next.x === prev.x && next.y === prev.y && next.z === prev.z) return;
    this.candleFlameOffset = next;
    this.classroom.candles.forEach((c, idx) => this.placeCandleFlame(c, idx));
  }

  /** Point the camera straight at a poster. */
  public focusOnPoster(posterId: string): void {
    const item = resolvePosterSettings(this.state.posters).items.find((p) => p.id === posterId);
    if (!item) return;
    const fov = this.state.camera.fov;
    this.moveCameraToPose(
      posterCameraPose(POSTER_SURFACES[item.surface], placedPosterRect(item), fov, this.camera.aspect),
    );
  }

  public focusOnInstance(instanceId: string): void {
    const entry = this.placedEntries.get(instanceId);
    if (!entry) return;
    entry.root.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(entry.root);
    const center = new THREE.Vector3();
    const size = new THREE.Vector3();
    if (box.isEmpty()) {
      center.copy(entry.root.position);
      size.set(0.5, 0.5, 0.5);
    } else {
      box.getCenter(center);
      box.getSize(size);
    }

    const radius = Math.max(0.25, size.length() * 0.72);
    // A model by the back wall has no space behind it for the camera: look from the room side.
    const [dx, dy, dz] = center.z + radius * 1.35 > 5.95 ? [0.55, 0.5, -1.7] : [1.15, 0.75, 1.35];
    const camPos: [number, number, number] = [
      THREE.MathUtils.clamp(center.x + radius * dx, -4.55, 4.55),
      THREE.MathUtils.clamp(center.y + radius * dy, 0.35, 2.95),
      THREE.MathUtils.clamp(center.z + radius * dz, -5.95, 5.95),
    ];
    this.moveCameraToPose(
      {
        position: camPos,
        target: [
          THREE.MathUtils.clamp(center.x, -4.5, 4.5),
          THREE.MathUtils.clamp(center.y, 0.1, 2.9),
          THREE.MathUtils.clamp(center.z, -6.2, 6.2),
        ],
        fov: this.state.camera.fov,
      },
      false,
    );
  }

  /**
   * Distance to the first visible, opaque surface along a ray (used so zooming in close
   * stops in front of the desk instead of passing through it). Effects (additive or
   * non-depth-writing materials), points and sprites are ignored.
   */
  private firstSurfaceDistance(origin: THREE.Vector3, dir: THREE.Vector3): number | null {
    // A held key asks every frame while moving straight ahead: measure once and count down.
    const last = this.zoomInput !== 0 || this.zoomSpeed !== 0 ? this.surfaceHit : null;
    if (last && last.dir.dot(dir) > 0.999999) {
      _tmpVec3A.subVectors(origin, last.origin);
      const ahead = _tmpVec3A.dot(dir);
      const inRange = last.distance !== null || ahead < SURFACE_RANGE_M / 2;
      if (inRange && _tmpVec3A.addScaledVector(dir, -ahead).lengthSq() < 1e-8) {
        return last.distance === null ? null : last.distance - ahead;
      }
    }
    const distance = this.raycastSurface(origin, dir);
    this.surfaceHit = { origin: origin.clone(), dir: dir.clone(), distance };
    return distance;
  }

  private raycastSurface(origin: THREE.Vector3, dir: THREE.Vector3, far = SURFACE_RANGE_M): number | null {
    const rc = this.surfaceRaycaster;
    rc.set(origin, dir);
    rc.layers.enable(MIRRORED_LAYER);
    rc.camera = this.camera; // sprites / lines need it to raycast
    rc.near = 0;
    rc.far = far;
    const hits = rc.intersectObjects(this.scene.children, true);
    for (const hit of hits) {
      const obj = hit.object as THREE.Mesh;
      if (!obj.isMesh) continue;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      if (mats.every((m) => !m || !m.visible || m.blending === THREE.AdditiveBlending || !m.depthWrite)) {
        continue;
      }
      let visible = true;
      for (let o: THREE.Object3D | null = obj; o; o = o.parent) {
        if (!o.visible) {
          visible = false;
          break;
        }
      }
      if (visible) return hit.distance;
    }
    return null;
  }

  private readonly liveFocus = new LiveFocus();
  /** Focus along the current camera animation; null = to be worked out (again). */
  private focusTrack: FocusTrack | null = null;
  private animation: CameraAnimation | null = null;
  private readonly focusProbe = new THREE.PerspectiveCamera();

  /** Eases the cinema camera's focus (see cinemaFocus.ts). dt = 0 leaves the lens as it is. */
  private updateCinemaFocus(cinema: CinemaCamera, dt: number): void {
    let distance: number;
    if (this.beforeAnimation && this.director && this.animation) {
      const animation = this.animation;
      this.focusTrack ??= new FocusTrack((time) => {
        const probe = this.focusProbe;
        const sample = sampleCamera(animation, time);
        probe.copy(this.camera, false);
        if (sample) this.poseCamera(probe, sample);
        return this.readFocus(probe, cinema.focus);
      });
      const time = this.director.currentTime;
      // Editing a paused animation starts the track over with every change: catch up over a
      // few frames, so sliders stay responsive.
      const canWait = !this.director.isPlaying && !this.recording;
      if (canWait && !this.focusTrack.prepare(time, FOCUS_CATCH_UP_MS)) return;
      const state = this.focusTrack.at(time);
      this.liveFocus.continueFrom(state); // the camera stays there when the animation is left
      distance = focusDistanceOf(state);
    } else {
      distance = this.liveFocus.update(dt, () => this.readFocus(this.camera, cinema.focus));
    }
    this.postProcess.setFocus(distance);
  }

  /** What a camera should keep sharp: the ritual paper when near, else the middle of the frame. */
  private readFocus(cam: THREE.PerspectiveCamera, mode: CinemaCamera['focus']): FocusReading {
    cam.updateMatrixWorld();
    const forward = cam.getWorldDirection(_tmpVec3B);
    if (mode === 'auto') {
      const paper = this.classroom.ritualPaperRig.paperMesh.getWorldPosition(_tmpVec3A);
      const distance = paper.dot(forward) - cam.position.dot(forward);
      paper.project(cam);
      if (distance > cam.near && distance < 2.6 && Math.abs(paper.x) < 1 && Math.abs(paper.y) < 1) {
        return { distance: Math.max(0.15, distance), paper: true };
      }
    }
    const distance = this.raycastSurface(cam.position, forward, FOCUS_RANGE_M) ?? FOCUS_RANGE_M;
    return { distance: Math.max(0.15, distance), paper: false };
  }

  private poseCamera(cam: THREE.PerspectiveCamera, sample: CameraSample): void {
    this.clampInsideRoom(cam.position.set(...sample.position));
    _tmpVec3A.set(...sample.target);
    _tmpVec3B.set(...sample.up);
    _tmpMat4.lookAt(cam.position, _tmpVec3A, _tmpVec3B);
    cam.quaternion.setFromRotationMatrix(_tmpMat4);
    cam.fov = sample.fov;
    cam.updateProjectionMatrix();
  }

  private clampCameraInsideRoom(): void {
    this.controls.target.x = THREE.MathUtils.clamp(this.controls.target.x, -4.5, 4.5);
    this.controls.target.y = THREE.MathUtils.clamp(this.controls.target.y, 0.1, 2.9);
    this.controls.target.z = THREE.MathUtils.clamp(this.controls.target.z, -6.2, 6.2);

    this.clampInsideRoom(this.camera.position);
  }

  private clampInsideRoom(position: THREE.Vector3): void {
    position.x = THREE.MathUtils.clamp(position.x, -4.65, 4.65);
    position.y = THREE.MathUtils.clamp(position.y, 0.24, 3.04);
    position.z = THREE.MathUtils.clamp(position.z, -6.1, 6.1);
  }

  private smokeTexture: THREE.Texture | null = null;

  private updateCandleFlicker(dt: number): void {
    const candlesCfg = this.state.candles;

    // Fast-path skip when every candle is completely unlit, ember cooled, and all smoke dissipated
    const anyWorkNeeded =
      dt === 0 ||
      this.classroom.candles.some(
        (c) =>
          c.runtime.phase !== 'unlit' ||
          c.runtime.smokeActive ||
          c.runtime.emberActive,
      );
    if (!anyWorkNeeded) return;

    const { flameGain, candleGain } = getCinematicLook(this.state.environment);
    const speed = candlesCfg.flickerSpeed;
    const anyFlameRunning = this.classroom.candles.some(
      (c) => c.runtime.phase !== 'unlit',
    );
    if (dt > 0 && anyFlameRunning) {
      this.elapsedSimSec += dt;
    }

    const t = this.elapsedSimSec;
    const baseInt = candlesCfg.intensity;
    const warmth = candlesCfg.warmth;
    const alphaLag = dt > 0 ? 1.0 - Math.exp(-6.0 * dt) : 1.0;
    const smokeLook = candleSmokeLook(this.state.environment.timeOfDay, this.state.lighting.ceilingLightsOn);

    for (const [candleIdx, c] of this.classroom.candles.entries()) {
      const wasActive =
        c.runtime.phase !== 'unlit' ||
        c.runtime.smokeActive ||
        c.runtime.emberActive;
      if (dt > 0 && wasActive) {
        c.runtime = stepCandleLifecycle(c.runtime, dt, candlesCfg);
      }

      const visuals = evaluateCandleVisuals(c.runtime, candlesCfg.smokeEnabled);

      // Update wick ember glow (0 when cooled unlit, 1 when steady lit, peaks briefly on ignite/blow-out)
      if (c.wickMaterial?.uniforms) {
        c.wickMaterial.uniforms.uEmberGlow.value = visuals.wickEmberGlow;
      }

      // Independent smoke (hidden once dissolved, and until its picture has loaded)
      const smokeFrame =
        visuals.smokeVisible && this.smokeTexture ? candleSmokeFrame(visuals.smokeNormalizedAge, candleIdx) : null;
      c.smokePoints.visible = smokeFrame !== null;
      if (smokeFrame !== null) {
        const u = c.smokeMaterial.uniforms;
        u.uFrame.value = smokeFrame;
        u.uDensity.value = candlesCfg.smokeDensity;
        setCandleSmokeRise(c.smokeMaterial, candlesCfg.smokeRiseCm);
        u.uEmber.value = 0.16 + 0.84 * Math.exp(-c.runtime.smokeElapsedSec * 0.55);
        u.uLight.value.set(...smokeLook.light);
        u.uShade.value.set(...smokeLook.shade);
        u.uGlow.value.set(...smokeLook.glow);
        u.uLightDir.value.subVectors(this.sunLight.position, this.sunLight.target.position).setY(0).normalize();
      }

      // Skip flame & light math when flame is completely unlit
      if (c.runtime.phase === 'unlit') {
        c.flameGroup.visible = false;
        c.light.intensity = 0; // stays visible, see below
        c.waxMaterial.emissiveIntensity = 0;
        c.laggedTiltX = 0;
        c.laggedTiltZ = 0;
        c.light.position.x = c.defaultLightPos.x + c.flameGroup.position.x;
        c.light.position.z = c.defaultLightPos.z + c.flameGroup.position.z;
        continue;
      }

      // Shared flame noise (same functions as the flame shader): light tilt follows the
      // flame's centre line, brightness follows its breathing / flutter.
      const animT = t * speed;
      const animOn = speed > 0.01;
      const spine = flameSpineOffset(FLAME_LIGHT_SAMPLE_HEIGHT, animT, candleIdx, _flameSpine);

      // Update shader uniforms on realistic flame materials
      if (c.outerMaterial?.uniforms) {
        const u = c.outerMaterial.uniforms;
        u.uTime.value = t;
        u.uFlickerSpeed.value = speed;
        u.uIntensity.value = baseInt;
        u.uGain.value = flameGain;
        u.uWarmth.value = warmth;
        u.uScaleY.value = visuals.flameScaleY;
        u.uScaleXZ.value = visuals.flameScaleXZ;
        u.uFlickerBlend.value = visuals.flickerBlend;
        u.uWindBend.value = visuals.windBend;
        u.uWindStretch.value = visuals.windStretch;
        u.uTurbulence.value = visuals.turbulence;
        u.uEventSeed.value = visuals.eventSeed;
        u.uFlameAlpha.value = visuals.flameAlpha;
        u.uBlueBoost.value = visuals.blueBoost;
        u.uCoolShift.value = visuals.coolShift;
        u.uDissolve.value = visuals.dissolve;
      }
      if (c.innerMaterial?.uniforms) {
        const u = c.innerMaterial.uniforms;
        u.uTime.value = t;
        u.uFlickerSpeed.value = speed;
        u.uIntensity.value = baseInt;
        u.uGain.value = flameGain;
        u.uScaleY.value = visuals.flameScaleY;
        u.uScaleXZ.value = visuals.flameScaleXZ;
        u.uFlickerBlend.value = visuals.flickerBlend;
        u.uWindBend.value = visuals.windBend;
        u.uWindStretch.value = visuals.windStretch;
        u.uTurbulence.value = visuals.turbulence;
        u.uEventSeed.value = visuals.eventSeed;
        u.uCoreAlpha.value = visuals.innerCoreAlpha;
        u.uDissolve.value = visuals.dissolve;
      }

      // Root of flame stays anchored on wick; flameScale preserves aspect ratio without scaling candle/wick/smoke
      c.flameGroup.visible = visuals.flameVisible;
      // flameScale is applied about the flame root on the wick (pivot), so the root stays on the wick at any size.
      const flameScale = candlesCfg.flameScale;
      c.flameScalePivot.scale.setScalar(flameScale);
      c.flameGroup.rotation.set(0, 0, 0);

      // Flame tilt & sway for light emission coupling (instant response during wind blow-out & ignition jolt)
      const activeTiltX =
        (animOn ? spine.x * FLAME_LIGHT_TILT_GAIN : 0) * visuals.flickerBlend +
        visuals.lightOffsetX;
      const activeTiltZ =
        (animOn ? spine.z * FLAME_LIGHT_TILT_GAIN : 0) * visuals.flickerBlend +
        visuals.lightOffsetZ;

      const effectiveLag =
        c.runtime.phase === 'lit' ? alphaLag : Math.min(1.0, alphaLag * 2.8);
      c.laggedTiltX = THREE.MathUtils.lerp(c.laggedTiltX, activeTiltX, effectiveLag);
      c.laggedTiltZ = THREE.MathUtils.lerp(c.laggedTiltZ, activeTiltZ, effectiveLag);

      // Shift light position in direction of tilt / wind gust
      // Light keeps its place relative to the flame when flameScale changes: its rest
      // position is scaled about the same root pivot as the flame, and so is the sway.
      const pivot = c.flameScalePivot.position;
      const restY = c.defaultLightPos.y - c.baseY;
      c.light.position.x =
        c.flameGroup.position.x + pivot.x + (c.defaultLightPos.x - pivot.x) * flameScale + c.laggedTiltX * 2.5 * flameScale;
      c.light.position.y = c.flameGroup.position.y + pivot.y + (restY - pivot.y) * flameScale;
      c.light.position.z =
        c.flameGroup.position.z + pivot.z + (c.defaultLightPos.z - pivot.z) * flameScale + c.laggedTiltZ * 2.5 * flameScale;

      // Organic multi-harmonic gentle luminosity variation in sync with flame draft
      const flicker =
        (animOn
          ? (0.75 * flameBreath(animT, candleIdx) + 0.45 * flameFlutter(animT, candleIdx)) *
            FLAME_LIGHT_FLICKER_GAIN
          : 0) * visuals.flickerBlend;

      const swayMag = Math.sqrt(activeTiltX * activeTiltX + activeTiltZ * activeTiltZ);
      const swayIntensityMod = 1.0 + (swayMag * 28.0 - 0.05) * 0.35 * visuals.flickerBlend;

      // Never toggle light.visible: a different number of lights makes three.js recompile
      // every lit shader, which froze the view at each ignition / extinction. An unlit
      // candle's light stays in the shaders with intensity 0 (same image).
      const lightVisible = visuals.lightFactor > 0.002;
      c.light.intensity = lightVisible
        ? Math.max(
            0.0,
            baseInt *
              candleGain *
              0.18 *
              c.baseIntensityFactor *
              (0.96 + flicker * 0.85) *
              swayIntensityMod *
              visuals.lightFactor,
          )
        : 0;

      c.waxMaterial.emissiveIntensity =
        (0.06 + baseInt * 0.06) * Math.min(1.15, visuals.lightFactor);

      const haloMat = c.haloSprite.material as THREE.SpriteMaterial;
      haloMat.opacity = THREE.MathUtils.clamp(
        (0.15 + baseInt * 0.06 + flicker * 0.25) * visuals.haloFactor,
        0.0,
        0.36,
      );
    }
  }

  private updateWindowsAndCurtainWind(dt: number): void {
    const { windows, curtainWind, scene } = this.state;

    // 1. Smoothly slide each of the 5 double-sash windows along parallel tracks
    for (const bay of this.classroom.windowBays) {
      const target = getTargetBayOpenness(windows, bay.bayIndex);
      const current =
        dt > 0
          ? stepWindowOpenness(
              this.bayCurrentOpenness[bay.bayIndex] ?? target,
              target,
              windows.animationSpeed,
              dt,
            )
          : target;
      this.bayCurrentOpenness[bay.bayIndex] = current;

      const { leftSashZ, rightSashZ } = computeSlidingSashPositions(current);
      bay.leftSash.position.z = leftSashZ;
      bay.rightSash.position.z = rightSashZ;
    }

    // 2. Smoothly damp curtain wind envelope and couple each panel to adjacent window openings
    const targetStrength = curtainWind.enabled ? curtainWind.strength : 0;
    if (dt > 0) {
      const diff = targetStrength - this.curtainWindEnvelope;
      if (Math.abs(diff) < 0.002) {
        this.curtainWindEnvelope = targetStrength;
      } else {
        const alpha = 1 - Math.exp(-3.4 * dt);
        this.curtainWindEnvelope += diff * alpha;
      }
    }

    if (dt > 0 && this.curtainWindEnvelope > 0.002) {
      this.curtainWindElapsedSec += dt * curtainWind.speed;
    }
    this.updateFlowerWind();

    const windUniforms = this.classroom.curtainWindUniforms;
    const isWindVisible =
      scene.showCurtains &&
      (curtainWind.enabled || this.curtainWindEnvelope > 0.002);

    if (!isWindVisible || this.curtainWindEnvelope <= 0.002) {
      if (!curtainWind.enabled) {
        this.curtainWindEnvelope = 0;
      }
      windUniforms.uWindActive.value = 0;
      windUniforms.uWindStrength.value = 0;
      return;
    }

    const weights = windUniforms.uPanelWindWeights.value;
    const panels = this.classroom.curtainPanels;
    for (let i = 0; i < panels.length && i < weights.length; i++) {
      // Each panel sways with the window it is assigned to
      const spec = panels[i].userData.curtainSpec as CurtainPanelSpec | undefined;
      const localOpen = spec ? (this.bayCurrentOpenness[spec.windowIndex] ?? 0) : 0;
      weights[i] = computeWindowWindCoupling(localOpen);
    }

    windUniforms.uWindActive.value = 1;
    windUniforms.uWindTime.value = this.curtainWindElapsedSec;
    windUniforms.uWindStrength.value = this.curtainWindEnvelope;
    windUniforms.uWindDirRad.value = THREE.MathUtils.degToRad(
      curtainWind.directionDeg,
    );
    windUniforms.uCurtainWidthScale.value = computeCurtainWidthScale(scene.curtainOpenness);
  }

  /** The wind of the curtains on flowers in the room: through the open windows, whether or not curtains hang there. */
  private updateFlowerWind(): void {
    const { uFlowerWindTime, uFlowerWindStrength, uFlowerWindDir } = this.flowerWind;
    const bays = this.bayCurrentOpenness;
    const reach = bays.reduce((sum, open) => sum + computeWindowWindCoupling(open), 0) / Math.max(1, bays.length);
    uFlowerWindTime.value = this.curtainWindElapsedSec;
    uFlowerWindStrength.value = this.curtainWindEnvelope > 0.002 ? this.curtainWindEnvelope * reach : 0;
    const dir = THREE.MathUtils.degToRad(this.state.curtainWind.directionDeg);
    uFlowerWindDir.value.set(Math.cos(dir), Math.sin(dir));
  }

  /**
   * Curtain colour and blackout: cloth look and shadow coverage (uniforms), and how much the
   * covered windows dim the room's daylight. Only runs on a state change.
   */
  private applyCurtainLight(nextState: StudioState): void {
    const scene = nextState.scene;
    const blackout = clampCurtainBlackout(scene.curtainBlackout);
    const colorSpec = CURTAIN_COLORS[resolveCurtainColorId(scene.curtainColor)];
    const mat = this.classroom.curtainMaterial;
    mat.color.set(colorSpec.color);
    mat.sheen = colorSpec.sheen;
    mat.sheenColor.set(colorSpec.sheenColor);
    mat.roughness = colorSpec.roughness;
    const cloth = computeCurtainClothParams(blackout);
    mat.opacity = cloth.opacity;
    const cu = this.classroom.curtainClothUniforms;
    cu.uCurtainBlackout.value = blackout;
    cu.uCurtainOpaqueMix.value = cloth.opaqueMix;
    cu.uCurtainTransmission.value = cloth.transmission;
    if (colorSpec.transmitColor) {
      cu.uCurtainTransmitColor.value.setRGB(...colorSpec.transmitColor);
      cu.uCurtainTransmitMix.value = 1;
    } else {
      cu.uCurtainTransmitMix.value = 0;
    }
    const coverage = computeWindowCurtainCoverage(this.classroom.curtainLayout.specs, scene.curtainOpenness);
    this.curtainDimming = computeCurtainRoomDimming(coverage, blackout, scene.showCurtains);
    this.curtainShaftBoost = computeGapShaftBoost(this.curtainDimming, scene.curtainGapLightBoost);
    cu.uCurtainEdgeGlow.value = 0.22 * this.curtainDimming;
  }

  /**
   * Places every curtain panel for an openness: the fixed (stack) edge stays on the track and
   * the leading edge moves, the folds deepen as the cloth gathers, and the hem follows the gap.
   */
  private placeCurtainPanels(openness: number, gaps: CurtainGaps): void {
    const hem = computeCurtainHemPlacement(gaps.hem);
    for (const panel of this.classroom.curtainPanels) {
      const spec = panel.userData.curtainSpec as CurtainPanelSpec | undefined;
      if (!spec) continue;
      const placement = computeCurtainPanelPlacement(spec, openness);
      panel.scale.set(placement.widthScale, hem.scaleY, computeCurtainGatherDepthScale(placement.widthScale));
      panel.position.z = placement.centerZ;
      panel.position.y = hem.centerY;
    }
  }

  /** World matrices first: the mirror and the shadow checksum both read them. */
  private updateDeskMirror(): void {
    this.scene.updateMatrixWorld();
    this.camera.updateMatrixWorld();
    this.deskMirror.update(this.camera);
  }

  private renderCurrentFrame(dt = 0): void {
    const qCfg =
      QUALITY_CONFIGS[this.state.lighting.qualityPreset] ?? QUALITY_CONFIGS.HIGH;
    const shadowsActive =
      this.state.lighting.shadowsEnabled && this.renderer.shadowMap.enabled;
    const preset = getEnvironmentPreset(this.state.environment);
    const sunDiscIntensity =
      preset.sunDiscIntensity *
      Math.min(1.5, Math.max(0.25, this.state.environment.sunIntensityMultiplier));

    const burnState = this.classroom.ritualPaperRig.updateAnimation(
      dt,
      this.state.magic,
    );
    if (dt > 0) {
      this.maybeNotifyMagicBurn(burnState);
    }

    // Lightning: one flash level per frame raises the sky and the existing lights
    // (no extra lights, meshes or particles). A snapshot renders with dt = 0, so it shows
    // the flash exactly as it is at that moment.
    this.stepThunderBy(dt);
    this.shadeLightBase();
    const flashHex = thunderFlashColorFor(this.state.environment.timeOfDay, this.weather.thunder);
    this.moonlight = this.exteriorSystem.getMoonlightLevel(this.state.exterior, this.moonlitSky);
    this.applyThunderLight(flashHex);
    let look = getCinematicLook(this.state.environment);
    const flash = this.thunderLevel * this.weather.thunder.intensity;
    const skyFlash = flash * this.weather.thunder.skyAmount * look.flashSkyGain;
    if (flash > 0 && look.flashShaftGain > 0) {
      const shafts = flash * this.weather.thunder.roomAmount * look.flashShaftGain;
      look = { ...look, shaftGain: look.shaftGain + shafts };
    }

    // Sync sun direction, color, and intensity for backlit curtain translucency
    this.classroom.curtainSunUniforms.uSunDir.value.copy(this.sunDirVec);
    this.classroom.curtainSunUniforms.uSunColor.value.copy(this.sunLight.color);
    this.classroom.curtainSunUniforms.uSunIntensity.value = this.sunLight.intensity;

    // Keep infinite Skybox centered on camera so perspective/angle switches never shift or stretch it
    this.skyboxSystem.skyboxMesh.position.copy(this.camera.position);

    this.exteriorSystem.update(
      dt + this.pendingExteriorDt,
      this.state.exterior,
      this.state.environment,
      this.sunDirVec,
      this.state.lighting.sunColor,
      sunDiscIntensity,
      skyFlash > 0 && this.thunderRt
        ? { level: skyFlash, colorHex: flashHex, dir: thunderFlashDirection(this.thunderRt) }
        : null,
      look.skyGain,
      this.moonlitSky,
    );

    this.leafCanopy.update(
      resolveMorningStyle(this.state.environment).leaves,
      dt + this.pendingExteriorDt,
      this.state.exterior.wind,
    );
    this.pendingExteriorDt = 0;
    this.volumetricRig.update({
      elapsedSec: this.elapsedWallSec,
      enabled: this.state.lighting.volumetricEnabled,
      dustAmount: Math.min(1.5, this.state.lighting.dustAmount * look.dustGain),
      maxCountForTier: qCfg.dustCount,
      color: this.state.lighting.volumetricColor,
      intensity: this.state.lighting.volumetricIntensity,
      // The size really drawn: with the dynamic resolution, motes must shrink along with the image
      pixelRatio: this.recording ? this.currentPixelRatio : this.appliedPixelRatio,
      sunLight: this.sunLight,
      shadowsActive,
    });

    this.postProcess.setCameraFilter(resolveCameraVignette(this.state.camera));
    this.postProcess.setRedTint(
      this.state.environment.timeOfDay === 'makai' ? resolveMakaiSky(this.state.exterior.makai).roomTint : 0,
    );
    this.postProcess.volumetricBoost = this.curtainShaftBoost * this.moonlight;
    const cinema = resolveCinemaCamera(this.state.camera);
    if (cinema.enabled) this.updateCinemaFocus(cinema, dt);
    else this.liveFocus.reset();
    this.postProcess.volumetricBoost *= this.cloudSun;
    this.postProcess.syncSettings(
      this.state.lighting,
      this.sunDirVec,
      this.elapsedWallSec,
      shadowsActive,
      look,
      cinema,
    );
    // The frame renders the scene more than once (beauty pass, GTAO normals, ...). With
    // shadowMap.autoUpdate every one of those renders redrew every shadow map (the sun's has
    // ~1,200 casters). Draw the shadow maps at most once per frame, and only when something
    // they see has changed; while only the wind sways curtains / trees, every 3rd frame and
    // only those (the rest comes from SunShadowCache).
    const shadowMap = this.renderer.shadowMap;
    const prevAutoUpdate = shadowMap.autoUpdate;
    shadowMap.autoUpdate = false;
    this.updateDeskMirror();
    this.leafCanopy.renderMask(this.renderer, this.sunLight);
    this.postProcess.leafMask = this.leafCanopy.mask;
    const shadowPlan = shadowsActive ? this.updateSunShadowPlan() : 'none';
    this.sunShadowCache.prepare(shadowPlan, this.sunShadowMoving);
    shadowMap.needsUpdate = shadowPlan !== 'none';
    if (shadowPlan === 'all') this.classroom.exitGlow.light.shadow.needsUpdate = true;
    try {
      this.postProcess.render();
    } finally {
      shadowMap.autoUpdate = prevAutoUpdate;
    }
  }

  private readonly accumulateShadowCaster = (o: THREE.Object3D): void => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh || !mesh.castShadow) return;
    // Copies: their originals are counted, and their data also changes with the view.
    if (mesh.parent === this.deskMirror.root) return;
    if (SunShadowCache.isMoving(mesh)) this.sunShadowMoving.push(mesh);
    const e = mesh.matrixWorld.elements;
    const k = ++this.sunShadowCount;
    let v = e[12] * 1.3 + e[13] * 1.7 + e[14] * 1.1 + e[0] + e[5] * 0.7 + e[10] * 0.9 + e[2] * 0.3 + e[8] * 0.5;
    v += mesh.geometry.id * 0.001;
    const inst = mesh as THREE.Mesh & { isInstancedMesh?: boolean; count?: number; instanceMatrix?: THREE.BufferAttribute };
    if (inst.isInstancedMesh) v += (inst.count ?? 0) * 0.01 + (inst.instanceMatrix?.version ?? 0) * 0.1;
    this.sunShadowAcc += v * (1 + (k % 97) * 0.013);
  };

  /**
   * What of the sun shadow map must be redrawn this frame. Everything: after any state change,
   * when a shadow caster moved / appeared / disappeared, or when the sun or its shadow settings
   * changed (cheap checksum of their world matrices). Only the swaying casters: every 3rd frame
   * while wind moves the curtains, trees or flowers (vertex animation the checksum cannot see).
   */
  private updateSunShadowPlan(): SunShadowPlan {
    this.sunShadowAcc = 0;
    this.sunShadowCount = 0;
    this.sunShadowMoving.length = 0;
    this.scene.traverseVisible(this.accumulateShadowCaster);
    const sun = this.sunLight;
    const se = sun.matrixWorld.elements;
    const te = sun.target.matrixWorld.elements;
    const sc = sun.shadow.camera;
    const sum =
      this.sunShadowAcc +
      this.sunShadowCount * 7.1 +
      se[12] * 3.1 + se[13] * 3.7 + se[14] * 4.3 +
      te[12] * 5.3 + te[13] * 5.9 + te[14] * 6.1 +
      sun.shadow.mapSize.x * 0.37 +
      (sc.left - sc.right) * 2.3 + (sc.top - sc.bottom) * 2.9 + sc.near * 1.9 + sc.far * 0.7 +
      (sun.castShadow ? 11 : 0);
    const all =
      this.sunShadowDirty ||
      sun.shadow.map === null ||
      this.sunShadowCache.empty ||
      sum !== this.sunShadowSum;
    this.sunShadowSum = sum;
    this.sunShadowDirty = false;
    this.sunShadowFrame = (this.sunShadowFrame + 1) % 3;
    const curtainWind =
      this.classroom.curtainWindUniforms.uWindActive.value > 0 && this.state.scene.showCurtains;
    const treeWind =
      this.state.exterior.wind.enabled &&
      this.state.exterior.wind.strength > 0 &&
      this.state.exterior.trees.count > 0;
    const flowerWind =
      this.flowerWind.uFlowerWindStrength.value > 0 &&
      Array.from(this.placedEntries.values()).some((e) => e.root.visible && e.swaying.size > 0);
    if (all) return 'all';
    // Every frame of a recording gets its own shadows.
    return (curtainWind || treeWind || flowerWind) && (this.sunShadowFrame === 0 || this.recording) ? 'moving' : 'none';
  }

  /** On-screen performance meter: frames per second and average frame time (ms). */
  public getPerfStats(): { fps: number; frameMs: number; renderScale: number; lightweight: boolean } {
    return {
      fps: this.perfFps,
      frameMs: this.perfFrameMs,
      renderScale: this.currentRenderScale(),
      lightweight: this.lightweight,
    };
  }

  private afterDraw(cb: () => void): void {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    const sync = gl.fenceSync ? gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0) : null;
    gl.flush();
    if (!sync) {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const poll = () => {
      if (this.disposed) {
        gl.deleteSync(sync);
        return;
      }
      const status = gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (status === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  /** ↑ / ↓ held: 1 = move in (アップ), -1 = move out (ルーズ), 0 = released. */
  public setZoomInput(input: -1 | 0 | 1): void {
    if (this.recording && input !== 0) return;
    if (input !== 0 && this.zoomInput === 0) this.takeCameraByKey();
    this.zoomInput = input;
  }

  /** W A S D held; nothing held = NO_WALK. */
  public setWalkInput(input: WalkInput): void {
    const moves = input.x !== 0 || input.z !== 0;
    if (this.recording && moves) return;
    if (moves && this.walkInput.x === 0 && this.walkInput.z === 0) this.takeCameraByKey();
    this.walkInput = input;
  }

  /** A key starts moving the camera: go on from what is shown, whatever moved it before. */
  private takeCameraByKey(): void {
    this.exitAnimation();
    this.transitionActive = false;
    this.surfaceHit = null;
    this.callbacks.onCameraUserMove?.();
  }

  private stepKeyZoom(dt: number): void {
    const wanted = this.zoomInput * KEY_ZOOM_NOTCHES_PER_SEC;
    this.zoomSpeed += (wanted - this.zoomSpeed) * (1 - Math.exp(-dt / KEY_ZOOM_SMOOTH_SEC));
    if (this.zoomInput === 0 && Math.abs(this.zoomSpeed) < 0.05) this.zoomSpeed = 0;
    if (this.zoomSpeed !== 0) this.controls.zoomByNotches(this.zoomSpeed * dt);
  }

  private stepKeyWalk(dt: number): void {
    const speed = this.walkSpeed;
    if (this.transitionActive) {
      speed.x = speed.z = 0;
      return;
    }
    // The camera's right-hand side; level, since the view never rolls.
    const right = _tmpVec3A.setFromMatrixColumn(this.camera.matrix, 0);
    const wanted = walkVelocity(this.walkInput, right);
    const follow = 1 - Math.exp(-dt / KEY_WALK_SMOOTH_SEC);
    speed.x += (wanted.x - speed.x) * follow;
    speed.z += (wanted.z - speed.z) * follow;
    if (wanted.x === 0 && wanted.z === 0 && Math.hypot(speed.x, speed.z) < 0.01) {
      speed.x = speed.z = 0;
      return;
    }
    const { position, target } = walk(
      this.camera.position.toArray(),
      this.controls.target.toArray(),
      { x: speed.x * dt, z: speed.z * dt },
    );
    this.camera.position.set(...position);
    this.controls.target.set(...target);
  }

  // ------------------------------------------------------------ camera animation

  private withOverlay(state: StudioState): StudioState {
    const o = this.overlay;
    if (!o) return state;
    return {
      ...state,
      candles: { ...state.candles, individualLit: [...o.individualLit] },
      lighting: { ...state.lighting, ceilingLightsOn: o.ceilingOn },
      magic: o.circleChosen ? { ...state.magic, visible: true } : state.magic,
      weather: o.scriptedThunder ? { ...resolveWeather(state.weather), type: 'thunder' } : state.weather,
    };
  }

  private captureSceneRuntime() {
    return {
      candles: this.classroom.candles.map((c) => c.runtime),
      ritual: this.classroom.ritualPaperRig.captureRuntime(),
      individualLit: this.state.candles.individualLit,
      elapsedSimSec: this.elapsedSimSec,
      elapsedWallSec: this.elapsedWallSec,
      curtainWindElapsedSec: this.curtainWindElapsedSec,
      exterior: this.exteriorSystem.getClocks(),
    };
  }

  private readonly animationHost: AnimationHost = {
    resetScene: (start: ResolvedStart, usesThunder: boolean) => {
      const before = this.beforeAnimation;
      if (!before) return;
      const lit = start.candlesLit;
      const user = this.userState;
      this.overlay = {
        individualLit: lit === null ? [...user.candles.individualLit] : [lit, lit, lit, lit],
        ceilingOn: start.ceilingOn ?? user.lighting.ceilingLightsOn,
        scriptedThunder: usesThunder,
        circleChosen: start.circleChosen,
      };
      const random = seededRandom(ANIMATION_SEED);
      this.animationRandom = random;
      const rig = this.classroom.ritualPaperRig;
      rig.random = random;
      rig.resetRuntime(start.circleShown ?? !evaluateMagicBurnVisibility(before.ritual.burn).isCompletelyHidden);
      this.classroom.candles.forEach((c, i) => {
        c.runtime = createInitialCandleRuntime(this.overlay?.individualLit[i] ?? false, i);
        c.laggedTiltX = 0;
        c.laggedTiltZ = 0;
      });
      this.elapsedSimSec = before.elapsedSimSec;
      this.elapsedWallSec = before.elapsedWallSec;
      this.curtainWindElapsedSec = before.curtainWindElapsedSec;
      this.exteriorSystem.setClocks(before.exterior);
      this.pendingExteriorDt = 0;
      this.singleStrike = false;
      this.thunderLevel = 0;
      const weather = resolveWeather(this.withOverlay(user).weather);
      this.thunderRt =
        weather.type === 'thunder' ? createThunderRuntime(weather.thunder, ANIMATION_SEED) : null;
      if (this.thunderRt && usesThunder) this.thunderRt.nextStrikeAt = Number.POSITIVE_INFINITY;
      this.applyEffectiveState(this.withOverlay(user));
    },

    applyAction: (action: CueAction) => {
      const o = this.overlay;
      if (!o) return;
      switch (action.type) {
        case 'candle': {
          const c = this.classroom.candles[action.index];
          o.individualLit[action.index] = action.lit;
          this.state = this.withOverlay(this.userState);
          c.runtime = applyCandleTargetLit(c.runtime, action.lit, this.state.candles, this.animationRandom);
          break;
        }
        case 'ceiling':
          o.ceilingOn = action.on;
          this.applyEffectiveState(this.withOverlay(this.userState));
          break;
        case 'magicBurn':
          this.classroom.ritualPaperRig.triggerBurnAction(action.action);
          break;
        case 'magicFlash':
          this.triggerMagicFlash(action.sparks);
          break;
        case 'thunder':
          this.triggerThunderNow();
          break;
      }
    },

    stepScene: (dt: number) => {
      this.elapsedWallSec += dt;
      this.updateCandleFlicker(dt);
      this.updateWindowsAndCurtainWind(dt);
      this.classroom.ritualPaperRig.updateAnimation(dt, this.state.magic);
      this.stepThunderBy(dt);
      this.pendingExteriorDt += dt;
    },

    applyCamera: (sample: CameraSample) => {
      this.controls.target.set(...sample.target);
      this.poseCamera(this.camera, sample);
      this.clampCameraInsideRoom();
      this.shownZoom = sample.zoom;
    },
  };

  /** Hands over the (edited) animation. It is only shown once played or scrubbed. */
  public setAnimation(animation: CameraAnimation | null, candles: CandleSequenceSettings): void {
    if (this.recording) return;
    this.animation = animation;
    this.focusTrack = null;
    if (!animation) {
      this.exitAnimation();
      this.director = null;
    } else if (this.director && this.director.animationId === animation.id) {
      this.director.setAnimation(animation, candles, this.beforeAnimation !== null);
    } else {
      this.exitAnimation();
      this.director = new AnimationDirector(this.animationHost, animation, candles);
    }
  }

  private enterAnimation(): void {
    if (this.beforeAnimation) return;
    this.mouseOrbit.stop(); // the animation moves the camera now
    this.transitionActive = false;
    this.zoomSpeed = 0;
    this.walkSpeed = { x: 0, z: 0 };
    this.beforeAnimation = this.captureSceneRuntime();
    this.focusTrack = null;
    this.shownZoom = 1;
    this.director?.invalidate();
    this.callbacks.onAnimationActiveChange?.(true);
  }

  /** Back to the live studio; the camera stays where the animation left it. */
  public exitAnimation(): void {
    const before = this.beforeAnimation;
    if (!before || this.recording) return;
    this.director?.pause();
    this.beforeAnimation = null;
    this.overlay = null;
    this.animationRandom = Math.random;
    const rig = this.classroom.ritualPaperRig;
    rig.random = Math.random;
    rig.restoreRuntime(before.ritual);
    this.classroom.candles.forEach((c, i) => {
      c.runtime = before.candles[i];
    });
    this.singleStrike = false;
    this.thunderRt = null;
    this.thunderLevel = 0;
    this.applyEffectiveState(this.userState);
    this.controls.update();
    this.callbacks.onAnimationActiveChange?.(false);
  }

  public playAnimation(): void {
    if (!this.director || this.recording) return;
    this.enterAnimation();
    this.director.play();
  }

  public pauseAnimation(): void {
    this.director?.pause();
  }

  public setAnimationLoop(loop: boolean): void {
    this.director?.setLoop(loop);
  }

  /** Shows the animation at a time (s). */
  public seekAnimation(time: number): void {
    if (!this.director || this.recording) return;
    this.enterAnimation();
    this.director.seek(time);
  }

  /** Moves the time cursor without showing the animation. */
  public setAnimationCursor(time: number): void {
    if (!this.beforeAnimation) this.director?.setCursor(time);
  }

  public getAnimationStatus(): { active: boolean; playing: boolean; time: number } {
    return {
      active: this.beforeAnimation !== null,
      playing: this.director?.isPlaying ?? false,
      time: this.director?.currentTime ?? 0,
    };
  }

  /** Shows an effect during playback without adding it to the animation. */
  public fireAnimationCue(kind: CueKind): void {
    this.director?.fireOnce(kind);
  }

  /** What a toggle key would switch: the circle and the room lights as they are right now. */
  public getToggleState(): { circleShown: boolean; ceilingOn: boolean } {
    const burn = this.classroom.ritualPaperRig.getBurnState();
    return {
      circleShown: burn.action === 'appear' && burn.progress + (burn.status === 'playing' ? 1 : 0) > 0,
      ceilingOn: this.state.lighting.ceilingLightsOn,
    };
  }

  /**
   * Renders the animation frame by frame at the output size and encodes it. Not real time:
   * every frame gets as long as it needs, so the video is smooth on any computer.
   */
  public async recordAnimation(
    options: RecordOptions,
    onProgress: (p: RecordProgress) => void,
  ): Promise<RecordResult> {
    const director = this.director;
    if (!director || this.recording) throw new Error('録画を始められませんでした。');
    const wasShown = this.beforeAnimation !== null;
    const cursor = director.currentTime;
    this.enterAnimation();
    director.pause();
    const job = { cancelled: false };
    this.recording = job;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.controls.enabled = false;

    const view = this.viewSize();
    const gl = this.renderer.getContext();
    const { width, height } = renderSizeFor(options, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number);
    const livePixelRatio = this.currentPixelRatio;
    try {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(width, height, false);
      this.postProcess.setSize(width, height, 1);
      const bloomHeight = Math.min(height, Math.round(view.height * livePixelRatio));
      this.postProcess.setBloomSize(Math.round((bloomHeight * width) / height), bloomHeight);
      this.postProcess.setHalfResolutionEffects(false);
      this.currentPixelRatio = height / view.height; // dust size
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      this.focusTrack = null;
      director.setCursor(0);
      director.seek(0);
      return await recordFrames(this.renderer.domElement, options, director.duration, {
        renderAt: (time) => {
          director.advanceTo(time);
          this.renderCurrentFrame(0);
        },
        isCancelled: () => job.cancelled || this.disposed,
        onProgress,
      });
    } finally {
      this.recording = null;
      if (!this.disposed) {
        this.controls.enabled = true;
        this.currentPixelRatio = livePixelRatio;
        this.appliedPixelRatio = 0; // forces handleResize to restore the live size
        this.postProcess.setHalfResolutionEffects(this.lightweight);
        this.handleResize();
        if (wasShown) director.seek(cursor);
        else this.exitAnimation();
        this.lastTimeMs = performance.now();
        this.tick();
      }
    }
  }

  public cancelRecording(): void {
    if (this.recording) this.recording.cancelled = true;
  }

  private tick = (): void => {
    if (this.disposed || this.recording) return;

    const now = performance.now();
    const maxDt = this.isSoftwareGl ? 0.10 : 0.05;
    const wallDt = Math.max(0.001, (now - this.lastTimeMs) / 1000);
    const dt = Math.min(maxDt, wallDt);
    this.lastTimeMs = now;
    this.elapsedWallSec += dt;
    this.perfWindowFrames++;
    const perfSpan = now - this.perfWindowStartMs;
    if (perfSpan >= 1000) {
      this.perfFps = (this.perfWindowFrames * 1000) / perfSpan;
      this.perfFrameMs = perfSpan / this.perfWindowFrames;
      this.perfWindowFrames = 0;
      this.perfWindowStartMs = now;
    }

    if (this.transitionActive) {
      const k = 7.5;
      const alpha = 1 - Math.exp(-k * dt);

      _tmpVec3A.copy(this.camera.position).lerp(this.transitionTargetPos, alpha);
      _tmpVec3B.copy(this.controls.target).lerp(this.transitionTargetLook, alpha);

      this.camera.position.copy(_tmpVec3A);
      this.controls.target.copy(_tmpVec3B);

      if (Math.abs(this.camera.fov - this.transitionTargetFov) > 0.05) {
        this.camera.fov = THREE.MathUtils.lerp(
          this.camera.fov,
          this.transitionTargetFov,
          alpha,
        );
        this.camera.updateProjectionMatrix();
      }

      const posDist = this.camera.position.distanceToSquared(this.transitionTargetPos);
      const lookDist = this.controls.target.distanceToSquared(this.transitionTargetLook);
      if (posDist < 0.00004 && lookDist < 0.00004) {
        this.camera.position.copy(this.transitionTargetPos);
        this.controls.target.copy(this.transitionTargetLook);
        this.camera.fov = this.transitionTargetFov;
        this.camera.updateProjectionMatrix();
        this.transitionActive = false;
      }
    }

    const animationShown = this.beforeAnimation !== null;
    if (animationShown) {
      // Real time even on a slow frame, so the preview keeps the timing of the video.
      this.elapsedWallSec -= dt;
      this.director?.advance(Math.min(0.5, wallDt));
    } else {
      this.stepKeyZoom(dt);
      this.stepKeyWalk(dt);
      this.controls.update();
      this.clampCameraInsideRoom();
      this.updateCandleFlicker(dt);
      this.updateWindowsAndCurtainWind(dt);
    }
    // Dynamic resolution (light-weight mode): lower while the frame rate drops
    // during the magic effects, full again once they end. Never lowered by camera moves.
    if (this.lightweight) {
      // Wall-clock time (the animation dt is capped), so its timers are real seconds.
      const changed = stepDynRes(this.dynRes, {
        dt: wallDt,
        effectsActive: this.magicEffectsActive(),
      });
      if (changed) this.applyRenderScale();
    }
    this.renderCurrentFrame(animationShown ? 0 : dt);

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose(): void {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    window.clearTimeout(this.frameId);
    this.resizeObserver.disconnect();
    this.mouseOrbit.dispose();
    this.controls.dispose();

    const canvas = this.renderer.domElement;
    canvas.removeEventListener('webglcontextlost', this.handleContextLost);
    canvas.removeEventListener('webglcontextrestored', this.handleContextRestored);

    this.deskMirror.dispose();
    this.sunShadowCache.dispose();
    this.postProcess.dispose();
    this.volumetricRig.dispose();
    this.exteriorSystem.dispose();
    this.leafCanopy.dispose();
    this.posterRig.dispose();
    this.skyboxSystem.dispose();
    this.assetLibrary.dispose();
    this.placedEntries.clear();
    this.pmremEnv.dispose();
    for (const env of this.tintedEnvs.values()) env.dispose();
    this.textures.dispose();
    this.smokeTexture?.dispose();
    this.classroom.dispose();
    this.renderer.dispose();

    if (canvas.parentElement === this.container) {
      this.container.removeChild(canvas);
    }
  }
}

/** Phones and small tablets get the lighter poster textures in 'auto'. */
function detectPhoneLike(): boolean {
  if (typeof window === 'undefined') return false;
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
  const small = Math.min(window.screen?.width ?? 9999, window.screen?.height ?? 9999) <= 820;
  return coarse || small;
}
