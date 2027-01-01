import type { MagicBurnColorId } from './magicBurnPalette';
import type { CurtainColorId } from './curtainLight';
import type { AssetZone, ModelFormat } from './modelFiles';
import type { MakaiSkySettings } from './makaiSky';
import type { WeatherSettings } from './weather';
/** 'makai' (魔界) is a sixth, otherworldly "time": red sky, black moon, night-level light. */
export type TimeOfDay = 'morning' | 'day' | 'evening' | 'night' | 'midnight' | 'makai';

export type CameraMode = 'overhead' | 'angle' | 'closeup' | 'free';

export type QualityPreset = 'LOW' | 'MEDIUM' | 'HIGH' | 'ULTRA';

export type InspectorTab =
  | 'SCENE'
  | 'CAMERA'
  | 'ANIMATION'
  | 'LIGHTING'
  | 'CANDLES'
  | 'MAGIC'
  | 'ENVIRONMENT'
  | 'EXTERIOR'
  | 'SKYBOX'
  | 'ASSET MANAGER';

export type ReplacementSlot =
  | 'studentDesk'
  | 'studentChair'
  | 'candle'
  | 'chalkboard'
  | 'window'
  | 'curtain'
  | 'exteriorBuilding'
  | 'exteriorTree';

export interface AssetStats {
  triangles: number;
  meshCount: number;
  textureCount: number;
  maxTextureSize: number;
  dimensions: [number, number, number];
  pbrChannels: {
    baseColor: boolean;
    roughness: boolean;
    metalness: boolean;
    normalMap: boolean;
    emissiveMap: boolean;
  };
}

export interface AssetMaterialOverride {
  colorTint: string;
  roughnessFactor: number; // 0.0 - 2.0 (1.0 = original)
  metalnessFactor: number; // 0.0 - 2.0 (1.0 = original)
  normalScale: number; // 0.0 - 3.0 (1.0 = original)
  emissiveFactor: number; // 0.0 - 3.0 (1.0 = original)
}

export interface ImportedAssetMeta {
  id: string;
  name: string;
  format: ModelFormat;
  fileSizeBytes: number;
  previewUrl: string | null;
  /** Textures the model referenced but that were not among the selected files. */
  missingTextures?: string[];
  /** Applied file-unit → metre factor (FBX in cm = 0.01). */
  unitScale?: number;
  author: string;
  license: string;
  notes: string;
  stats: AssetStats;
  materialOverride: AssetMaterialOverride;
  createdAt: number;
}

export interface AssetTransform {
  position: [number, number, number];
  rotationDeg: [number, number, number];
  scale: number;
  /** Plants in a vase: how far the blossom nods towards the model's +X (degrees). Missing = cannot. */
  droopDeg?: number;
  /** Plants in a vase: soft light on the plant alone (0-1). Goes along with droopDeg. */
  flowerLight?: number;
}

export interface PlacedAssetInstance {
  id: string;
  assetId: string;
  label: string;
  transform: AssetTransform;
  /** Where and how big it was placed: what a click on a number goes back to. */
  initialTransform?: AssetTransform;
  visible: boolean;
  /** 'exterior' = building outside the window wall (no shadows, kept clear of the wall). Missing = interior. */
  zone?: AssetZone;
}

export type SlotReplacementMap = Record<ReplacementSlot, string | null>;

/** User tweaks on top of the automatic fit of a replacement model (applied to every copy). */
export interface SlotAdjustment {
  rotationDeg: number; // around Y, 0-359
  scale: number; // multiplier on the automatic fit, 0.25-3
  offsetY: number; // m, -0.5..0.5
}

export type SlotAdjustmentMap = Partial<Record<ReplacementSlot, SlotAdjustment>>;

/** Where the flame sits on a replacement candle model, relative to the automatic spot (top centre of the model). Metres. */
export interface CandleFlameOffset {
  x: number; // left / right, -0.05..0.05
  y: number; // height, -0.15..0.15
  z: number; // front / back, -0.05..0.05
}

export interface Vec3Tuple {
  0: number;
  1: number;
  2: number;
}

export interface CameraBookmark {
  id: string;
  name: string;
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
  createdAt: number;
}

export interface SceneSettings {
  showOtherDesks: boolean;
  showCurtains: boolean;
  curtainOpenness: number; // 0 (closed) to 1 (open)
  /** Number of window-side curtain panels (1-8, one or two per window). Optional: missing = 8; older 2-12 are clamped. */
  curtainCount?: number;
  /** No longer used (panel widths follow the windows); kept so older settings still load. */
  curtainWidth?: number;
  /** Curtain colour. Optional: missing = 'linen' (the former colour). */
  curtainColor?: CurtainColorId;
  /** 遮光率 0..1: cloth look, sun shadow and room daylight. Optional: missing = 0.45 (the former look). */
  curtainBlackout?: number;
  /** Gaps left when closed (cm): between a window's two panels, at the frame edges, under the hem. 0 = sealed. */
  curtainGapCenterCm?: number;
  curtainGapEdgeCm?: number;
  curtainGapHemCm?: number;
  /** Extra light-shaft strength while closed curtains darken the room (0-2, default 1). */
  curtainGapLightBoost?: number;
  chalkboardNotesVisible: boolean;
  showRitualChair: boolean;
  /** Ritual set (desk, paper, candles, chair) offset left/right in metres (-0.5 to 0.5). Optional: older settings stay at 0. */
  ritualOffsetX?: number;
  /** Ritual set offset front/back in metres (-0.4 to 0.4). Optional: older settings stay at 0. */
  ritualOffsetZ?: number;
  /**
   * Desk the ritual props (paper + 4 candles) sit on, without moving any desk or chair:
   * the ritual desk (default) or one of its four grid neighbours. Optional: older settings
   * stay on the ritual desk.
   */
  ritualPropsDesk?: RitualPropsDeskChoice;
  /**
   * Show the ritual props (paper / magic circle + 4 candles) wherever they are placed.
   * Hiding them keeps their placement and the burn / spin progress. Optional: older
   * settings show them.
   */
  showRitualProps?: boolean;
}

/** Where the ritual props sit: the ritual desk or the neighbouring desk in that direction. */
export type RitualPropsDeskChoice = 'ritual' | 'front' | 'back' | 'window' | 'corridor';

export type WindStrengthPreset = 'weak' | 'medium' | 'strong' | 'storm';

export interface WindowSettings {
  isOpen: boolean;
  openness: number; // 0 (closed) to 1 (fully open)
  animationSpeed: number; // 0.25 to 3.0
  /** Per-window openness of the 4 windows (front to back); null = all follow `openness`. */
  individualOpenness: [number, number, number, number] | null;
}

export interface CurtainWindSettings {
  enabled: boolean;
  strength: number; // 0 to 4.0
  speed: number; // 0.2 to 2.5
  directionDeg: number; // -65 to +65 relative to perpendicular window inflow
}

export interface SchoolPropsSettings {
  showClock: boolean;
  showSpeakers: boolean;
  showBulletinBoards: boolean;
  showNotices: boolean;
  showOtherEquipment: boolean;
  showRearBulletinBoard: boolean;
  showCleaningLocker: boolean;
  showOpenStorageShelf: boolean;
  /** Plain side chalkboard on the corridor wall, front of the middle pillar. Optional: missing = shown. */
  showCorridorChalkboard?: boolean;
  /** Green bulletin board on the corridor wall, behind the middle pillar. Optional: missing = shown. */
  showCorridorBulletinBoard?: boolean;
  // 教室の小物・生活感
  showClutterMaster: boolean;
  showStudentBelongings: boolean;
  showSchoolEquipment: boolean;
  showRearLockerProps: boolean;
  showOtherDailyProps: boolean;
}

export interface CameraSettings {
  mode: CameraMode;
  fov: number; // 20 - 85
  damping: number; // 0.02 - 0.2
  activeBookmarkId: string | null;
  /**
   * Camera filter ①: the frame is multiplied with black towards its edges, clear towards
   * the centre (live preview / snapshots only, never the magic-circle PNG export).
   */
  filterVignetteEnabled?: boolean;
  /** Darkness at the edges, 0 (none) - 1 (black). */
  filterVignetteOpacity?: number;
  /** Size of the clear centre (0 = none, 1 = reaches the frame's edge midpoints). */
  filterVignetteRadius?: number;
  /** Width of the soft transition. */
  filterVignetteSoftness?: number;
  /** 'ellipse' follows the frame's aspect; 'circle' is round. */
  filterVignetteShape?: 'ellipse' | 'circle';
  /** How much bright light (candle flames) shines through the filter, 0 (none) - 1. */
  filterVignettePierce?: number;
  /** Cinema camera (off by default): background blur, warm glow and film grain, each 0 - 1. */
  cinemaEnabled?: boolean;
  cinemaBlur?: number;
  cinemaGlow?: number;
  cinemaGrain?: number;
  /** What stays sharp: 'auto' = the ritual desk while it is near and in view, else the middle. */
  cinemaFocus?: 'auto' | 'center';
}

export interface LightingSettings {
  qualityPreset: QualityPreset;
  /**
   * Light-weight rendering (default on; missing = on): dynamic resolution while the camera
   * moves / the frame rate drops, half-resolution AO and light shafts, unlit lights skipped.
   * Snapshots and exports always render at full quality.
   */
  performanceBoost?: boolean;
  // Classroom ceiling lights
  ceilingLightsOn: boolean;
  ceilingIntensity: number; // 0 - 2.4
  ceilingWarmth: number; // 0 (cool daylight) - 1 (warm tungsten)
  // Directional sunlight entering through left windows
  sunIntensity: number; // 0 - 6.0
  sunColor: string;
  sunElevationDeg: number; // 4 - 75
  sunAzimuthDeg: number; // -55 to 55
  // Shadows
  shadowsEnabled: boolean;
  shadowQuality: QualityPreset;
  shadowDarkness: number; // 0.1 - 1.0
  shadowSoftness: number; // 0.5 - 5.0
  // Volumetric lighting (God rays + floating dust)
  volumetricEnabled: boolean;
  volumetricIntensity: number; // 0 - 2.0
  volumetricColor: string;
  volumetricDensity: number; // 0.1 - 2.0
  dustAmount: number; // 0 - 1.5
  // Ambient Occlusion
  aoEnabled: boolean;
  aoIntensity: number; // 0 - 2.0
  aoRadius: number; // 0.15 - 1.2
  // Post-processing & color grading
  bloomEnabled: boolean;
  bloomStrength: number; // 0 - 1.2
  exposure: number; // 0.45 - 2.0
  contrast: number; // 0.75 - 1.45
  colorTone: number; // -1.0 (cool) to +1.0 (warm)
}

export interface CandleSettings {
  lit: boolean;
  individualLit: [boolean, boolean, boolean, boolean];
  intensity: number; // 0 - 3.0
  flickerSpeed: number; // 0 - 2.0
  warmth: number; // 0 - 1
  waxColor: string;
  flameScale: number; // 0.5 - 1.5
  transitionAnimationEnabled: boolean;
  smokeEnabled: boolean;
  igniteDurationSec: number; // 0.10 - 1.80 (default 0.24s)
  extinguishDurationSec: number; // 0.20 - 1.50 (default ~0.50s)
  smokeDensity: number; // 0.1 - 2.0 (default 1.0)
  smokeDurationSec: number; // 1.0 - 10.0 (default 5.6s)
  smokeRiseCm: number; // how high the smoke climbs, 10 - 60 (default 30cm)
}

export type PaperEdgeStyle = 'normal' | 'deckle' | 'torn' | 'charred';

/** How the custom paper image is fitted to the sheet before scaling. */
export type PaperImageFit = 'cover' | 'contain';

export type MagicBurnDirection =
  | 'left-to-right'
  | 'right-to-left'
  | 'top-to-bottom'
  | 'bottom-to-top'
  | 'center-out';

export type MagicBurnAction = 'appear' | 'disappear';

/** What the magic circle's spin does once the appear animation has completed. */
export type MagicSpinAfterAppear = 'continue' | 'stop';

export type MagicBurnPlaybackStatus = 'idle' | 'playing' | 'paused' | 'completed';

export interface MagicSettings {
  // Paper geometry & surface settings (14:9 fixed aspect ratio)
  paperTextureUrl: string | null;
  paperTextureName: string | null;
  paperTint: string;
  paperAging: number; // 0 - 1.0 (stains, foxing, uneven discoloration)
  paperRoughness: number; // 0.15 - 1.0 (smooth to coarse fiber)
  paperThickness: number; // 0.0008 - 0.006 meters
  paperEdgeStyle: PaperEdgeStyle;
  paperCurl: number; // 0 - 1.0 (corner & edge lift)
  paperSize: number; // 0.65 - 1.30 uniform scale preserving 14:9

  // Custom paper image placement. Transparent parts of the image (and the area outside it)
  // have no paper at all.
  paperImageFit: PaperImageFit; // 'cover' fills the sheet (previous behaviour), 'contain' shows the whole image
  paperImageScaleX: number; // 0.2 - 3.0 (equal X / Y keeps the image's aspect ratio)
  paperImageScaleY: number; // 0.2 - 3.0
  paperImageAspectLocked: boolean;
  paperImageOffsetX: number; // -0.5 - 0.5 of the sheet width
  paperImageOffsetY: number; // -0.5 - 0.5 of the sheet depth
  // White background removal for images without transparency
  paperWhiteKeyEnabled: boolean;
  paperWhiteKeyThreshold: number; // 0 - 0.6 (distance from pure white still treated as background)
  paperWhiteKeySoftness: number; // 0 - 0.3 (soft boundary ramp)
  paperWhiteKeyEdgeOnly: boolean; // only white connected to the image border (keeps enclosed white text)

  // Magic circle overlay settings (independent layer)
  visible: boolean;
  customImageUrl: string | null;
  customImageName: string | null;
  circleColor: string | null; // null = original ink/image color, or hex override
  circleScale: number; // 0.35 - 1.25
  circleOffsetX: number; // -0.45 - 0.45
  circleOffsetY: number; // -0.45 - 0.45
  circleRotationDeg: number; // -180 - 180
  circleOpacity: number; // 0 - 1.0
  glowIntensity: number; // 0 - 2.5
  glowColor: string;
  animationEnabled: boolean;
  /** 'continue': keep spinning after appear completes; 'stop': hold the angle reached at completion. */
  spinAfterAppear: MagicSpinAfterAppear;
  /** Spin speed in degrees per second, clockwise (0 - 180, default 45). 0 = no spin. */
  spinSpeedDegPerSec: number;
  /** Ease-in time when the spin starts, seconds (0 - 3, default 0.8). 0 = constant speed from the start. */
  spinEaseInSec: number;
  /** Ease-out time when the spin stops, seconds (0 - 3, default 0.8). 0 = instant stop. */
  spinEaseOutSec: number;

  // Burn Away appear / disappear transition settings
  burnDirection: MagicBurnDirection;
  burnSpeed: number; // 0.25 - 2.5
  burnEdgeWidth: number; // 0.02 - 0.22
  burnIrregularity: number; // 0.0 - 1.0
  burnGlowEnabled: boolean;
  circleGlowEnabled: boolean;
  /** Colour of the appear and disappear burn (front, afterglow, char). Optional: older settings use the original red-orange. */
  burnColor?: MagicBurnColorId;
  /** Spin while the appear animation plays (default on). Off: no spin until the appear completes. */
  spinOnAppear?: boolean;

  // Magic circle light on its surroundings (a real light at the circle centre)
  /** Steady light on the surroundings, following the glow / appear / burn. Default off. */
  circleLightEnabled: boolean;
  circleLightIntensity: number; // 0 - 3 (default 1)
  /** The circle light (steady and flash) casts shadows (candles etc.). */
  circleLightShadows: boolean;

  // "発動" button: centre flash + sparks (runtime only; these are only its strengths)
  flashStrength: number; // 0 - 3 (default 1); also lights the surroundings with the steady light off
  sparkAmount: number; // 0 - 5 (default 1 = 72 sparks per press)
  sparkSpeed: number; // 0.1 - 3 (default 1): how fast the flash and the sparks play
  sparkLife: number; // 0.1 - 2 (default 1): how long the sparks live (not the flash)
  flashSize: number; // 0.3 - 2.5 (default 1): size of the flash glow on the paper
  bloomEmberBrightness: number; // 1 - 15 (default 7): core brightness of bloom embers (x normal)
  emberSize: number; // 0.3 - 3 (default 1): overall size of the embers on screen
  emberTrail: number; // 0 - 2 (default 1): motion-trail length of fast embers
  emberDepthEnabled: boolean; // default true: near embers become soft bokeh, far ones crisp
  emberCandleGlow: number; // 0 - 3 (default 1): how strongly the embers light the candle wax
  emberRangeCm: number; // 0 = auto (follows the circle), else 0.2 - 40: radius the sparks roam within (cm)
  circleCandleGloss: number; // 0 - 1 (default 0.85): sharpness of that reflection (like low wax roughness)
  circleCandleReflect: number; // 0 - 3 (default 1): the circle's appear / flash light reflected on the candle wax
  emberStreakEnabled: boolean; // default false: draw sparks as short bright streaks (2D-style) instead of round embers
  emberFineEnabled: boolean; // default false: fine, bursting sparks (fineSparks.ts) instead of embers or streaks
  emberFineFloat: number; // 0 - 1 (default 0): share of the fine sparks that float round the circle
  emberRimEnabled: boolean; // default true: faint dark rim round each ember core (sets it off from bright paper)
  emberSpreadEnabled: boolean; // default true: born across ~45% of the circle radius (off = one spot at the centre)
  emberStaggerEnabled: boolean; // default true: a burst's embers appear over ~0.35 s, not all at once
  emberPopEnabled: boolean; // default true: embers flash brightly for a moment just after birth
  bloomEmberShare: number; // 0 - 5 (default 1, share capped at 100%): multiplier on the automatic bloom-ember share
}

/** 夕方の雰囲気 (see EVENING_STYLES). */
export type EveningStyle = 'beams' | 'silhouette' | 'afterglow' | 'clouds' | 'plain';

/** 深夜の雰囲気 (see MIDNIGHT_STYLES). */
export type MidnightStyle = 'candlelight' | 'coppermoon' | 'silver' | 'exitlight' | 'thunder' | 'plain';

export interface EnvironmentSettings {
  timeOfDay: TimeOfDay;
  /** 夕方 only. Undefined = plain. */
  eveningStyle?: EveningStyle;
  /** 深夜 only. Undefined = plain. */
  midnightStyle?: MidnightStyle;
  sunIntensityMultiplier: number; // 0.2 - 2.0
  fogDensity: number; // 0 - 0.06
  windowReflection: number; // 0.1 - 1.0
  /** 朝 only: 夜明けの青と金 (cool shade, pale gold sun). Can be combined with morningLeaves. */
  morningDawn?: boolean;
  /** 朝 only: 木漏れ日 (thin beams through swaying leaves; no leaf shade on surfaces). */
  morningLeaves?: boolean;
  /** 朝 only: distinct rays reaching deep into the room. Undefined = on. */
  morningRays?: boolean;
  /** How distinct the rays are, 0.1 - 2 (default 1). */
  morningRaysAmount?: number;
  /** With morningDawn: also move the sun to a dawn position. Undefined = off. */
  morningDawnSun?: boolean;
  /** How far the sun moves towards that position, 0.1 - 1 (default 1). */
  morningDawnSunAmount?: number;
  /** 朝 only: glare of the sun on the floor, 0 (matt) - 2 (default 1). */
  morningFloorGlare?: number;
  /** 夜 only: 月光の筋 (moonbeams between the curtains, low full moon in the window). */
  nightMoonbeams?: boolean;
  /** How strong the moonbeams are, 0.1 - 2 (default 1). */
  nightMoonbeamsAmount?: number;
  /** 夜 only: 雲間の月 (clouds cross the moon and the room dims and brightens with them). */
  nightClouds?: boolean;
  /** 夜 only: 蝋燭の灯りと月の青 (a darker, deep blue room around warmer, stronger candles). */
  nightCandles?: boolean;
  /** 夜 only: 星降る夜 (Milky Way, more stars, a smaller moon). */
  nightStars?: boolean;
}

/** The switches of 夜の雰囲気. */
export type NightSwitches = Pick<
  EnvironmentSettings,
  'nightMoonbeams' | 'nightMoonbeamsAmount' | 'nightClouds' | 'nightCandles' | 'nightStars'
>;

/** The switches of 朝の雰囲気. */
export type MorningSwitches = Pick<
  EnvironmentSettings,
  | 'morningDawn'
  | 'morningLeaves'
  | 'morningRays'
  | 'morningRaysAmount'
  | 'morningDawnSun'
  | 'morningDawnSunAmount'
  | 'morningFloorGlare'
>;

export interface ExteriorSkySettings {
  skyColorOverride: string | null;
  cloudsEnabled: boolean;
  cloudAmount: number; // 0 - 2.0 (above 1.0 the gaps close until the sky is overcast)
  cloudThickness: number; // 0 (thin, bright) - 1.0 (thick, dark); 0.5 = the plain clouds
}

export interface ExteriorTreeSettings {
  selectedTreeId: string; // 'builtin:mixed' | 'builtin:zelkova' | 'builtin:cedar' | 'builtin:sakura'
  count: number; // 0 - 64
  heightScale: number; // 0.5 - 2.2
  sizeScale: number; // 0.5 - 2.0
  spacing: number; // 2.2 - 8.0
  distanceFromWindow: number; // 4.0 - 22.0
  leafColor: string;
  leafDensity: number; // 0.2 - 1.5
}

export interface ExteriorWindSettings {
  enabled: boolean;
  speed: number; // 0 - 3.0
  strength: number; // 0 - 4.0
  directionDeg: number; // 0 - 360
}

export interface ExteriorAtmosphereSettings {
  fogEnabled: boolean;
  hazeStrength: number; // 0 - 0.06
  hazeColorOverride: string | null;
  farVisibility: number; // 0.2 - 1.5
}

export type SkyboxFormat = 'hdr' | 'exr' | 'jpg' | 'png' | 'webp';

export type SkyboxKind = 'hdri' | 'ldr';

export type SkyboxResolutionTier = '1K' | '2K' | '4K';

export type BackgroundRenderMode = 'procedural' | 'skybox';

export interface SkyboxAssetMeta {
  id: string;
  name: string;
  format: SkyboxFormat;
  kind: SkyboxKind;
  sourceType: 'file' | 'url';
  sourceUrl?: string;
  fileSizeBytes: number;
  width: number;
  height: number;
  previewDataUrl: string | null;
  createdAt: number;
}

export type TimeOfDaySkyboxMap = Record<TimeOfDay, string | null>;

export interface SkyboxSettings {
  backgroundMode: BackgroundRenderMode;
  keepProceduralForeground: boolean;
  timeOfDayAssets: TimeOfDaySkyboxMap;
  resolutionTier: SkyboxResolutionTier;
  // Background display settings (independent from lighting & camera)
  backgroundBrightness: number; // 0.0 - 3.0
  backgroundRotationDeg: number; // 0 - 360
  backgroundScale: number; // 0.6 - 2.0
  backgroundBlurriness: number; // 0.0 - 1.0
  backgroundExposure: number; // 0.2 - 2.5
  backgroundTone: number; // -1.0 (cool) to +1.0 (warm)
  // Independent HDRI environment lighting (IBL)
  envLightingEnabled: boolean;
  envIntensity: number; // 0.0 - 2.5
  envColorTint: string;
  envRotationDeg: number; // 0 - 360
}

/** Distant mountain ridges seen through the windows. */
export interface ExteriorMountainSettings {
  /** Height of both ridge layers, measured from the ground (0.5-2.0, 1 = the original height). */
  heightScale: number;
}

/** Placement tweaks for an imported model that replaces the building outside the windows. */
export interface ExteriorBuildingSettings {
  rotationDeg: number; // 0-359, around Y
  scale: number; // multiplier on the automatic fit (0.25-4)
  offsetX: number; // m, + = towards the classroom (kept clear of the wall)
  offsetZ: number; // m, along the window wall
  offsetY: number; // m
}

export interface ExteriorSettings {
  sky: ExteriorSkySettings;
  trees: ExteriorTreeSettings;
  wind: ExteriorWindSettings;
  atmosphere: ExteriorAtmosphereSettings;
  /** Optional: older settings use the defaults. */
  building?: ExteriorBuildingSettings;
  /** Mountain ridges. Optional: missing = the original height (100%). */
  mountains?: ExteriorMountainSettings;
  /** 魔界 sky, moon and clouds (used only while 魔界 is selected). Optional: missing = defaults. */
  makai?: MakaiSkySettings;
}

// ---------------------------------------------------------------------------
// Posters (掲示物) that can be added, moved and removed
// ---------------------------------------------------------------------------

export type PosterKind =
  | 'kofuneMap'
  | 'schoolMap'
  | 'yearCalendar'
  | 'annualEvents'
  | 'trafficSafety'
  | 'colorPoster';

/** Wall areas posters can go on (see studio/posters/layout.ts for their sizes). */
export type PosterSurfaceId =
  | 'corridorBoard'
  | 'rearWallLeft'
  | 'rearAboveShelf'
  | 'rearBoard'
  | 'frontLeftBoard'
  | 'frontRightBoard';

export type PosterPinStyle =
  | 'pushpinRed'
  | 'pushpinBlue'
  | 'pushpinYellow'
  | 'pushpinGreen'
  | 'magnet'
  | 'tape';

/** 'auto' = 標準 on phones/tablets, 高 otherwise. */
export type PosterQuality = 'auto' | 'high' | 'standard';

/** Where an image poster's picture comes from. Missing = the built-in default image. */
export type PosterImageSource =
  | { type: 'builtin' }
  | { type: 'uploaded'; id: string; name: string; width: number; height: number };

export interface PlacedPoster {
  id: string;
  kind: PosterKind;
  /** Design number for kinds with several designs (カラフルなポスター). */
  variant: number;
  surface: PosterSurfaceId;
  /** Centre offset from the surface centre in metres: + = to the viewer's right / up. */
  du: number;
  dv: number;
  /** Size multiplier on the kind's paper size (0.5-1.5). */
  scale: number;
  /** Small tilt in degrees (-5..5). */
  rotationDeg: number;
  pin: PosterPinStyle;
  visible: boolean;
  /** Image posters only (小船町の地図). */
  image?: PosterImageSource;
}

export interface PosterSettings {
  items: PlacedPoster[];
  quality: PosterQuality;
}

export interface StudioState {
  scene: SceneSettings;
  schoolProps: SchoolPropsSettings;
  windows: WindowSettings;
  curtainWind: CurtainWindSettings;
  camera: CameraSettings;
  lighting: LightingSettings;
  candles: CandleSettings;
  magic: MagicSettings;
  environment: EnvironmentSettings;
  exterior: ExteriorSettings;
  skybox: SkyboxSettings;
  /** Posters added on the walls and boards. Optional: missing = the default layout. */
  posters?: PosterSettings;
  /** Weather (independent of the time of day). Optional: missing = no weather. */
  weather?: WeatherSettings;
}

export interface TimeOfDayPreset {
  id: TimeOfDay;
  labelJa: string;
  labelEn: string;
  timeHint: string;
  skyTopColor: string;
  skyHorizonColor: string;
  skyBottomColor: string;
  sunDiscColor: string;
  sunDiscIntensity: number;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunElevationDeg: number;
  sunAzimuthDeg: number;
  sunPosition: [number, number, number];
  volumetricColor: string;
  volumetricIntensity: number;
  hemiSkyColor: string;
  hemiGroundColor: string;
  hemiIntensity: number;
  windowFillColor: string;
  windowFillIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
  shadowDarknessNote: string;
  defaultCeilingLightsOn: boolean;
  /** Strength of the reflected environment light, where it differs from the time of day's. */
  environmentLight?: number;
  /** Colour of the light that varnish and metal reflect (default: neutral white). */
  reflectionTint?: string;
}

export interface CameraPose {
  position: [number, number, number];
  target: [number, number, number];
  fov: number;
}
