import { EVENING_STYLES, EVENING_STYLE_ORDER } from '../studio/evening';
import React, { useRef, useState } from 'react';
import { MobileSheetHeader, useSheetSliders } from './MobileControls';
import type { MobileLayout } from '../studio/mobileLayout';
import { NumericSlider } from './NumericSlider';
import type { ModelUnitMode } from '../studio/modelFiles';
import { resolveCinemaCamera } from '../studio/cinematic';
import { resolveExteriorBuilding } from '../studio/exterior';
import type { ModelLoadProgress } from '../three/loaders/modelLoaders';
import {
  Bookmark,
  Flame,
  Lightbulb,
  Sliders,
  Sun,
  Trash2,
  Video,
  Wind,
} from 'lucide-react';
import { QUALITY_PRESET_ORDER } from '../studio/lighting';
import {
  CAMERA_MODE_LABELS,
  TIME_OF_DAY_ORDER,
  TIME_OF_DAY_PRESETS,
  getEnvironmentPreset,
} from '../studio/presets';
import { getInitialSettings } from '../studio/initialSettings';
import {
  WIND_STRENGTH_PRESETS,
  WIND_STRENGTH_PRESET_ORDER,
  CURTAIN_WIND_STRENGTH_MAX,
  WINDOW_BAY_COUNT,
  normalizeIndividualOpenness,
  getTargetBayOpenness,
  matchWindStrengthPreset,
} from '../studio/windAndWindow';
import { CANDLE_CORNER_LABELS, setSingleCandleLit } from '../studio/candles';
import {
  CURTAIN_COUNT_MAX,
  CURTAIN_COUNT_MIN,
  CURTAIN_GAP_CENTER_MAX_CM,
  CURTAIN_GAP_EDGE_MAX_CM,
  CURTAIN_GAP_HEM_MAX_CM,
  clampCurtainCount,
  clampCurtainGapsCm,
  computeCurtainsPerWindow,
} from '../studio/curtainLayout';
import {
  CURTAIN_COLORS,
  CURTAIN_COLOR_IDS,
  clampCurtainBlackout,
  resolveCurtainColorId,
} from '../studio/curtainLight';
import {
  RITUAL_OFFSET_LIMIT_X,
  RITUAL_OFFSET_LIMIT_Z,
  getRitualOffset,
  isRitualOffsetZero,
} from '../studio/ritualPlacement';
import {
  RITUAL_PROPS_DESK_LABELS,
  getNeighbourDeskCell,
  getRitualPropsDesk,
} from '../studio/ritualProps';
import {
  MORNING_DAWN_SUN_RANGE,
  MORNING_FLOOR_GLARE_RANGE,
  MORNING_RAYS_RANGE,
  NIGHT_MOONBEAMS_RANGE,
  resolveAmount,
} from '../studio/cinematic';
import type { RitualPropsDeskChoice } from '../studio/types';
import type { CandleSequenceSettings } from '../studio/candleSequence';
import type { MagicBurnRuntimeState } from '../studio/magicBurn';
import type {
  MagicExportConfig,
  MagicExportProgressState,
} from '../studio/magicExportTypes';
import {
  CandleSequencePanel,
  type CandleSequencePlaybackState,
} from './CandleSequencePanel';
import type {
  AssetMaterialOverride,
  AssetTransform,
  CameraBookmark,
  CameraMode,
  CurtainWindSettings,
  ExteriorAtmosphereSettings,
  ExteriorMountainSettings,
  ExteriorBuildingSettings,
  ExteriorSkySettings,
  ExteriorTreeSettings,
  ExteriorWindSettings,
  ImportedAssetMeta,
  InspectorTab,
  MagicBurnAction,
  PlacedAssetInstance,
  QualityPreset,
  ReplacementSlot,
  SlotAdjustment,
  CandleFlameOffset,
  SlotAdjustmentMap,
  SchoolPropsSettings,
  PosterSettings,
  SkyboxAssetMeta,
  SkyboxSettings,
  SlotReplacementMap,
  StudioState,
  EveningStyle,
  MorningSwitches,
  NightSwitches,
  TimeOfDay,
  WindStrengthPreset,
  WindowSettings,
} from '../studio/types';
import type { SlotModelHistory } from '../studio/modelChoice';
import { AssetManagerPanel } from './AssetManagerPanel';
import { ExteriorPanel } from './ExteriorPanel';
import { PosterPanel } from './PosterPanel';
import { resolvePosterSettings } from '../studio/posters/settings';
import { WeatherPanel } from './WeatherPanel';
import type { ThunderSettings, WeatherType } from '../studio/weather';
import type { MakaiSkyPatch } from '../studio/makaiSky';
import { MagicPaperPanel } from './MagicPaperPanel';
import { SkyboxPanel } from './SkyboxPanel';

interface StudioInspectorProps {
  state: StudioState;
  activeTab: InspectorTab;
  bookmarks: CameraBookmark[];
  isOpen: boolean;
  onCloseMobile: () => void;
  onChangeTab: (tab: InspectorTab) => void;
  onUpdateScene: (patch: Partial<StudioState['scene']>) => void;
  onUpdateSchoolProps: (patch: Partial<SchoolPropsSettings>) => void;
  onUpdatePosters: (next: PosterSettings) => void;
  onFocusPoster: (id: string) => void;
  onUpdateWindows: (patch: Partial<WindowSettings>) => void;
  onUpdateCurtainWind: (patch: Partial<CurtainWindSettings>) => void;
  onUpdateCamera: (patch: Partial<StudioState['camera']>) => void;
  onSelectCameraMode: (mode: CameraMode) => void;
  onSaveBookmark: (name: string) => void;
  onRecallBookmark: (bookmark: CameraBookmark) => void;
  onDeleteBookmark: (id: string) => void;
  onUpdateLighting: (patch: Partial<StudioState['lighting']>) => void;
  onUpdateCandles: (patch: Partial<StudioState['candles']>) => void;
  candleSequenceSettings: CandleSequenceSettings;
  candleSequencePlayback: CandleSequencePlaybackState;
  onUpdateCandleSequence: (patch: Partial<CandleSequenceSettings>) => void;
  onPlayCandleSequence: () => void;
  onPauseCandleSequence: () => void;
  onResumeCandleSequence: () => void;
  onStopCandleSequence: () => void;
  onReplayCandleSequence: () => void;
  onUpdateMagic: (patch: Partial<StudioState['magic']>) => void;
  magicBurnRuntime: MagicBurnRuntimeState;
  onTriggerMagicBurnAction: (action: MagicBurnAction) => void;
  onTriggerMagicFlash: () => void;
  onPlayMagicBurn: () => void;
  onPauseMagicBurn: () => void;
  onReplayMagicBurn: () => void;
  onExportMagicAnimation: (
    config: MagicExportConfig,
    onProgress: (state: MagicExportProgressState) => void,
  ) => Promise<MagicExportProgressState>;
  onCancelMagicExport: () => void;
  onErrorNotice: (msg: string) => void;
  onUpdateEnvironment: (patch: Partial<StudioState['environment']>) => void;
  onSelectEveningStyle: (style: EveningStyle) => void;
  onUpdateMorningStyle: (
    patch: MorningSwitches,
  ) => void;
  onUpdateNightStyle: (patch: NightSwitches) => void;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  onUpdateWeather: (patch: { type?: WeatherType; thunder?: Partial<ThunderSettings> }) => void;
  onTriggerThunder: () => void;
  // Exterior props
  isImportingTree: boolean;
  treeImportError: string | null;
  onUpdateExterior: (patch: {
    sky?: Partial<ExteriorSkySettings>;
    trees?: Partial<ExteriorTreeSettings>;
    wind?: Partial<ExteriorWindSettings>;
    atmosphere?: Partial<ExteriorAtmosphereSettings>;
    building?: Partial<ExteriorBuildingSettings>;
    mountains?: Partial<ExteriorMountainSettings>;
    makai?: MakaiSkyPatch;
  }) => void;
  onImportTreeFiles: (files: FileList | File[]) => void;
  // Asset Manager props
  assets: ImportedAssetMeta[];
  placedInstances: PlacedAssetInstance[];
  slotReplacements: SlotReplacementMap;
  selectedAssetId: string | null;
  selectedInstanceId: string | null;
  isImportingAsset: boolean;
  assetImportError: string | null;
  assetImportProgress?: ModelLoadProgress | null;
  onImportModelFiles: (files: FileList | File[], options?: { unitMode: ModelUnitMode }) => void;
  onSelectAsset: (assetId: string | null) => void;
  onUpdateAssetMeta: (
    assetId: string,
    patch: Partial<Pick<ImportedAssetMeta, 'author' | 'license' | 'notes'>>,
  ) => void;
  onUpdateAssetMaterial: (
    assetId: string,
    patch: Partial<AssetMaterialOverride>,
  ) => void;
  onResetAssetMaterial: (assetId: string) => void;
  onRemoveAsset: (assetId: string) => void;
  onPlaceInstance: (assetId: string, mode: 'floor' | 'ritualDesk' | 'rearShelf' | 'exterior') => void;
  onSelectInstance: (instanceId: string | null) => void;
  onMoveInstanceOnShelf: (instanceId: string, x: number) => void;
  onUpdateInstanceTransform: (
    instanceId: string,
    patch: Partial<AssetTransform>,
  ) => void;
  onToggleInstanceVisibility: (instanceId: string) => void;
  onFocusInstance: (instanceId: string) => void;
  onRemoveInstance: (instanceId: string) => void;
  onReplaceSlot: (slot: ReplacementSlot, assetId: string | null) => void;
  loadingSlots?: Partial<Record<ReplacementSlot, string>>;
  slotHistory?: SlotModelHistory;
  slotAdjustments?: SlotAdjustmentMap;
  onAdjustSlot?: (slot: ReplacementSlot, patch: Partial<SlotAdjustment> | null) => void;
  candleFlameOffset?: CandleFlameOffset;
  /** Whether the replacement candle model stands on the built-in saucer. */
  candleSaucer?: boolean;
  onToggleCandleSaucer?: (show: boolean) => void;
  onAdjustCandleFlame?: (patch: Partial<CandleFlameOffset> | null) => void;
  // Skybox & HDRI props
  skyboxAssets: SkyboxAssetMeta[];
  isSkyboxLoading: boolean;
  skyboxError: string | null;
  onUpdateSkybox: (patch: Partial<SkyboxSettings>) => void;
  onUploadSkyboxFile: (file: File) => void;
  onLoadSkyboxUrl: (url: string) => void;
  onAssignSkyboxToTime: (tod: TimeOfDay, assetId: string | null) => void;
  onApplySkyboxToAllTimes: (assetId: string) => void;
  onRemoveSkyboxAsset: (assetId: string) => void;
  onClearSkyboxError: () => void;
  /** Content of the ANIMATION tab. */
  animationPanel: React.ReactNode;
  /** On a phone the panel is a sheet from below (or beside the view when held sideways). */
  mobileLayout?: MobileLayout;
}

const TABS: Array<{ id: InspectorTab; label: string; colSpan?: number }> = [
  { id: 'SCENE', label: 'SCENE' },
  { id: 'CAMERA', label: 'CAMERA' },
  { id: 'ANIMATION', label: 'カメラ動画' },
  { id: 'LIGHTING', label: 'LIGHTING' },
  { id: 'CANDLES', label: 'CANDLES' },
  { id: 'MAGIC', label: '紙・魔法陣' },
  { id: 'ENVIRONMENT', label: 'ENVIRONMENT' },
  { id: 'EXTERIOR', label: 'EXTERIOR' },
  { id: 'SKYBOX', label: '環境・Skybox' },
  { id: 'ASSET MANAGER', label: 'ASSET MANAGER' },
];

const TAB_SUBTITLES: Record<InspectorTab, string> = {
  SCENE: '教室・家具・備品',
  CAMERA: 'カメラアングル・登録',
  ANIMATION: 'カメラアニメーション・録画',
  LIGHTING: '太陽光・シャドウ・光の筋・AO・映像効果',
  CANDLES: '儀式用蝋燭（4本）',
  MAGIC: '14:9 羊皮紙・質感・魔法陣レイヤー',
  ENVIRONMENT: '時間帯・窓外の自然光',
  EXTERIOR: '空・雲・窓外の樹木・風・空気遠近感',
  SKYBOX: '外部 Skybox・HDRI 背景・環境光 (IBL)',
  'ASSET MANAGER': 'GLB/glTF/FBX 外部モデル・屋外の建物',
};

const SUN_COLOR_SWATCHES = [
  { label: '夕陽', color: '#ff8a47' },
  { label: '朝光', color: '#ffdcb8' },
  { label: '昼白', color: '#fff6e5' },
  { label: '月光', color: '#7ea6e0' },
];

const VOL_COLOR_SWATCHES = [
  { label: '琥珀', color: '#ff9c54' },
  { label: '柔光', color: '#ffe2be' },
  { label: '白昼', color: '#fff5de' },
  { label: '蒼月', color: '#7aa7e8' },
];

const WAX_SWATCHES = [
  { label: '生成り', color: '#f3ead8' },
  { label: '純白', color: '#f8f7f2' },
  { label: '深紅', color: '#8f1d24' },
  { label: '漆黒', color: '#242329' },
];

interface ToggleRowProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({
  id,
  label,
  description,
  checked,
  disabled = false,
  onChange,
}) => (
  <div
    className={`flex items-center justify-between gap-3 py-2 ${
      disabled ? 'opacity-45' : ''
    }`}
  >
    <div className="min-w-0">
      <label
        htmlFor={id}
        className={`block text-xs font-medium text-zinc-100 ${
          disabled ? 'cursor-not-allowed' : 'cursor-pointer'
        }`}
      >
        {label}
      </label>
      {description && (
        <p className="text-[11px] text-zinc-400 mt-0.5">{description}</p>
      )}
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e5a93c] ${
        disabled ? 'cursor-not-allowed' : 'cursor-pointer'
      } ${
        checked
          ? 'bg-[#e5a93c] border-[#e5a93c]'
          : 'bg-zinc-800 border-white/15'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);

export const StudioInspector: React.FC<StudioInspectorProps> = ({
  state,
  activeTab,
  bookmarks,
  isOpen,
  onCloseMobile,
  onChangeTab,
  onUpdateScene,
  onUpdateSchoolProps,
  onUpdatePosters,
  onFocusPoster,
  onUpdateWindows,
  onUpdateCurtainWind,
  onUpdateCamera,
  onSelectCameraMode,
  onSaveBookmark,
  onRecallBookmark,
  onDeleteBookmark,
  onUpdateLighting,
  onUpdateCandles,
  candleSequenceSettings,
  candleSequencePlayback,
  onUpdateCandleSequence,
  onPlayCandleSequence,
  onPauseCandleSequence,
  onResumeCandleSequence,
  onStopCandleSequence,
  onReplayCandleSequence,
  onUpdateMagic,
  magicBurnRuntime,
  onTriggerMagicBurnAction,
  onTriggerMagicFlash,
  onPlayMagicBurn,
  onPauseMagicBurn,
  onReplayMagicBurn,
  onExportMagicAnimation,
  onCancelMagicExport,
  onErrorNotice,
  onUpdateEnvironment,
  onUpdateMorningStyle,
  onUpdateNightStyle,
  onSelectEveningStyle,
  onSelectTimeOfDay,
  onUpdateWeather,
  onTriggerThunder,
  isImportingTree,
  treeImportError,
  onUpdateExterior,
  onImportTreeFiles,
  assets,
  placedInstances,
  slotReplacements,
  selectedAssetId,
  selectedInstanceId,
  isImportingAsset,
  assetImportError,
  assetImportProgress = null,
  onImportModelFiles,
  onSelectAsset,
  onUpdateAssetMeta,
  onUpdateAssetMaterial,
  onResetAssetMaterial,
  onRemoveAsset,
  onPlaceInstance,
  onSelectInstance,
  onUpdateInstanceTransform,
  onMoveInstanceOnShelf,
  onToggleInstanceVisibility,
  onFocusInstance,
  onRemoveInstance,
  onReplaceSlot,
  loadingSlots,
  slotHistory,
  slotAdjustments,
  onAdjustSlot,
  candleFlameOffset,
  candleSaucer = true,
  onToggleCandleSaucer,
  onAdjustCandleFlame,
  skyboxAssets,
  isSkyboxLoading,
  skyboxError,
  onUpdateSkybox,
  onUploadSkyboxFile,
  onLoadSkyboxUrl,
  onAssignSkyboxToTime,
  onApplySkyboxToAllTimes,
  onRemoveSkyboxAsset,
  onClearSkyboxError,
  animationPanel,
  mobileLayout = null,
}) => {
  const [bookmarkName, setBookmarkName] = useState('');
  const cinema = resolveCinemaCamera(state.camera);
  const [showIndividualWindows, setShowIndividualWindows] = useState(false);
  const sheetRef = useRef<HTMLElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [tallSheet, setTallSheet] = useState(false);
  // The timeline keeps its own picture frame, so the view stays as it is there.
  useSheetSliders(sheetRef, isOpen && mobileLayout !== null, activeTab !== 'ANIMATION');

  if (!isOpen) return null;
  const mobile = mobileLayout !== null;

  // Missing curtain values (older settings) show as the defaults (8 panels, linen, 45%)
  const curtainCount = clampCurtainCount(state.scene.curtainCount);
  const curtainsPerWindow = computeCurtainsPerWindow(curtainCount);
  const curtainColor = resolveCurtainColorId(state.scene.curtainColor);
  const curtainBlackout = clampCurtainBlackout(state.scene.curtainBlackout);
  const curtainGapsCm = clampCurtainGapsCm(
    state.scene.curtainGapCenterCm,
    state.scene.curtainGapEdgeCm,
    state.scene.curtainGapHemCm,
  );
  const curtainGapBoost = Number.isFinite(state.scene.curtainGapLightBoost)
    ? (state.scene.curtainGapLightBoost as number)
    : 1;
  // Missing offsets (older settings) show as the original position
  const initial = getInitialSettings(state.environment);
  const ritualOffset = getRitualOffset(state.scene);
  const ritualPropsDesk = getRitualPropsDesk(state.scene);

  const handleBookmarkSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveBookmark(bookmarkName);
    setBookmarkName('');
  };

  const currentTodPreset = getEnvironmentPreset(state.environment);

  return (
    <aside
      ref={sheetRef}
      aria-label="スタジオ設定パネル"
      data-tall={tallSheet}
      data-timeline={activeTab === 'ANIMATION'}
      className={`shrink-0 bg-[#12151c] border-white/10 flex flex-col ${
        mobileLayout === null
          ? 'w-[340px] h-full border-l'
          : `studio-sheet z-20 ${mobileLayout === 'portrait' ? 'w-full rounded-t-2xl' : 'h-full border-l'}`
      }`}
    >
      {mobile ? (
        <MobileSheetHeader
          layout={mobileLayout}
          activeTab={activeTab}
          onChangeTab={onChangeTab}
          tall={tallSheet}
          onChangeTall={setTallSheet}
          onClose={onCloseMobile}
          scrollRef={scrollRef}
        />
      ) : (
      <>
      {/* Inspector Header */}
      <div className="px-4 pt-3.5 pb-3 border-b border-white/10 flex items-center justify-between gap-2">
        <div>
          <h2 className="text-xs font-semibold tracking-wider text-zinc-100">
            STUDIO INSPECTOR
          </h2>
          <p className="text-[11px] text-zinc-400 mt-0.5">
            {TAB_SUBTITLES[activeTab]}
          </p>
        </div>
      </div>

      {/* 8-Tab Navigation Grid */}
      <div
        role="tablist"
        aria-label="設定カテゴリ"
        className="grid grid-cols-3 gap-1 p-2 bg-[#0d1016] border-b border-white/10"
      >
        {TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          const spanClass = tab.colSpan === 2 ? 'col-span-2' : '';
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isSelected}
              onClick={() => onChangeTab(tab.id)}
              className={`${spanClass} px-2 py-2 text-[11px] font-semibold tracking-wide rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                isSelected
                  ? 'bg-[#e5a93c] text-zinc-950'
                  : 'text-zinc-300 hover:text-white hover:bg-white/8'
              }`}
            >
              {tab.label}
              {tab.id === 'ASSET MANAGER' && assets.length > 0
                ? ` (${assets.length})`
                : ''}
            </button>
          );
        })}
      </div>

      </>
      )}

      {/* Scrollable Tab Content */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto studio-scroll px-4 py-4 space-y-5">
        {activeTab === 'SCENE' && (
          <section className="space-y-4">
            <div>
              <h3 className="text-xs font-semibold text-zinc-200 mb-2">
                教室の家具・オブジェクト
              </h3>
              <div className="divide-y divide-white/8">
                <ToggleRow
                  id="toggle-other-desks"
                  label="周囲の生徒用机と椅子を表示"
                  description="非表示にすると儀式用の机のみ撮影できます"
                  checked={state.scene.showOtherDesks}
                  onChange={(v) => onUpdateScene({ showOtherDesks: v })}
                />
                <ToggleRow
                  id="toggle-ritual-chair"
                  label="儀式用机の椅子を表示"
                  description="儀式セットが置かれている机の椅子に適用されます"
                  checked={state.scene.showRitualChair}
                  onChange={(v) => onUpdateScene({ showRitualChair: v })}
                />
                <ToggleRow
                  id="toggle-ritual-props"
                  label="儀式セット（紙と蝋燭）を表示"
                  description="非表示にしても置き場所や出現・燃焼の進み具合はそのままです"
                  checked={state.scene.showRitualProps !== false}
                  onChange={(v) => onUpdateScene({ showRitualProps: v })}
                />
                <ToggleRow
                  id="toggle-chalkboard-notes"
                  label="黒板の板書を表示"
                  checked={state.scene.chalkboardNotesVisible}
                  onChange={(v) => onUpdateScene({ chalkboardNotesVisible: v })}
                />
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-200">儀式セットの位置</h3>
              <p className="text-[11px] text-zinc-400">
                机・魔法陣の紙・蝋燭・椅子を一緒に移動します（周囲の机と重ならない範囲）。
              </p>
              <NumericSlider
                id="slider-ritual-offset-x"
                label="左右（窓側 − / 廊下側 +）"
                size="md"
                decimals={2}
                unit=" m"
                signed
                defaultValue={0}
                value={ritualOffset.x}
                min={-RITUAL_OFFSET_LIMIT_X}
                max={RITUAL_OFFSET_LIMIT_X}
                step={0.01}
                onChange={(v) => onUpdateScene({ ritualOffsetX: v })}
              />
              <NumericSlider
                id="slider-ritual-offset-z"
                label="前後（黒板側 − / 後方 +）"
                size="md"
                decimals={2}
                unit=" m"
                signed
                defaultValue={0}
                value={ritualOffset.z}
                min={-RITUAL_OFFSET_LIMIT_Z}
                max={RITUAL_OFFSET_LIMIT_Z}
                step={0.01}
                onChange={(v) => onUpdateScene({ ritualOffsetZ: v })}
              />
              {!isRitualOffsetZero(ritualOffset) && (
                <button
                  type="button"
                  onClick={() => onUpdateScene({ ritualOffsetX: 0, ritualOffsetZ: 0 })}
                  className="text-[11px] text-zinc-300 hover:text-white underline underline-offset-2 cursor-pointer"
                >
                  元の位置へ戻す
                </button>
              )}
              {ritualPropsDesk !== 'ritual' && (
                <p className="text-[10px] text-amber-300/80">
                  紙と蝋燭がある{RITUAL_PROPS_DESK_LABELS[ritualPropsDesk]}の机と椅子を、紙と蝋燭ごと動かします。
                </p>
              )}
            </div>

            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-200">紙と蝋燭だけを隣の机へ</h3>
              <p className="text-[11px] text-zinc-400">
                魔法陣の紙と4本の蝋燭を、並びを保ったまま隣の机の上へ移します。机と椅子は動きません。
              </p>
              <div
                className="grid grid-cols-3 gap-1.5 max-w-[260px] mx-auto"
                role="group"
                aria-label="紙と蝋燭を置く机"
              >
                {(
                  [
                    null,
                    'front',
                    null,
                    'window',
                    'ritual',
                    'corridor',
                    null,
                    'back',
                    null,
                  ] as Array<RitualPropsDeskChoice | null>
                ).map((choice, i) => {
                  if (!choice) return <div key={`gap-${i}`} />;
                  const active = ritualPropsDesk === choice;
                  const available = choice === 'ritual' || getNeighbourDeskCell(choice) !== null;
                  const label = choice === 'ritual' ? '儀式机に戻す' : RITUAL_PROPS_DESK_LABELS[choice];
                  return (
                    <button
                      key={choice}
                      type="button"
                      id={`btn-ritual-props-desk-${choice}`}
                      aria-pressed={active}
                      disabled={!available}
                      onClick={() => onUpdateScene({ ritualPropsDesk: choice })}
                      className={`py-1.5 px-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold'
                          : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-zinc-500 text-center">
                {ritualPropsDesk === 'ritual'
                  ? '現在: 儀式机の上'
                  : `現在: ${RITUAL_PROPS_DESK_LABELS[ritualPropsDesk]}の机の上`}
              </p>
            </div>

            <div className="pt-2 border-t border-white/10">
              <h3 className="text-xs font-semibold text-zinc-200 mb-2">
                黒板周辺の学校設備・掲示物
              </h3>
              <div className="divide-y divide-white/8">
                <ToggleRow
                  id="toggle-school-clock"
                  label="時計"
                  description="黒板上の丸型壁掛けアナログ時計"
                  checked={state.schoolProps.showClock}
                  onChange={(v) => onUpdateSchoolProps({ showClock: v })}
                />
                <ToggleRow
                  id="toggle-school-speakers"
                  label="スピーカー"
                  description="黒板左右上の校内放送用スピーカー"
                  checked={state.schoolProps.showSpeakers}
                  onChange={(v) => onUpdateSchoolProps({ showSpeakers: v })}
                />
                <ToggleRow
                  id="toggle-school-boards"
                  label="掲示板"
                  description="黒板左右のコルク・布製掲示板"
                  checked={state.schoolProps.showBulletinBoards}
                  onChange={(v) => onUpdateSchoolProps({ showBulletinBoards: v })}
                />
                <ToggleRow
                  id="toggle-school-notices"
                  label="掲示物"
                  description="行事予定表・学級目標・ポスター等の貼付物"
                  checked={state.schoolProps.showNotices}
                  disabled={!state.schoolProps.showBulletinBoards}
                  onChange={(v) => onUpdateSchoolProps({ showNotices: v })}
                />
                <ToggleRow
                  id="toggle-school-other"
                  label="その他の学校設備"
                  description="時間割表・連絡ボード・チョーク箱・定規等"
                  checked={state.schoolProps.showOtherEquipment}
                  onChange={(v) => onUpdateSchoolProps({ showOtherEquipment: v })}
                />
              </div>
            </div>

            <div className="pt-2 border-t border-white/10">
              <h3 className="text-xs font-semibold text-zinc-200 mb-2">
                後方エリアの大型備品
              </h3>
              <div className="divide-y divide-white/8">
                <ToggleRow
                  id="toggle-rear-bulletin-board"
                  label="後方掲示板を表示"
                  description="背面壁の木枠コルク掲示板・時間割・行事掲示物"
                  checked={state.schoolProps.showRearBulletinBoard}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showRearBulletinBoard: v })
                  }
                />
                <ToggleRow
                  id="toggle-cleaning-locker"
                  label="掃除用具入れを表示"
                  description="縦長ロッカー・ほうき・モップ・ちりとり・バケツ"
                  checked={state.schoolProps.showCleaningLocker}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showCleaningLocker: v })
                  }
                />
                <ToggleRow
                  id="toggle-open-storage-shelf"
                  label="オープン収納棚を表示"
                  description="木製区画棚・ファイル・教材・収納箱"
                  checked={state.schoolProps.showOpenStorageShelf}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showOpenStorageShelf: v })
                  }
                />
              </div>
            </div>

            <div className="pt-2 border-t border-white/10">
              <h3 className="text-xs font-semibold text-zinc-200 mb-2">
                廊下側の壁の学校設備
              </h3>
              <div className="divide-y divide-white/8">
                <ToggleRow
                  id="toggle-corridor-chalkboard"
                  label="廊下側の黒板を表示"
                  description="中央の柱より前側の、何も書いていない黒板"
                  checked={state.schoolProps.showCorridorChalkboard !== false}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showCorridorChalkboard: v })
                  }
                />
                <ToggleRow
                  id="toggle-corridor-bulletin-board"
                  label="廊下側の掲示板を表示"
                  description="中央の柱より後ろ側の、緑色の掲示板"
                  checked={state.schoolProps.showCorridorBulletinBoard !== false}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showCorridorBulletinBoard: v })
                  }
                />
              </div>
            </div>

            <PosterPanel
              posters={resolvePosterSettings(state.posters)}
              onChange={onUpdatePosters}
              onFocusPoster={onFocusPoster}
            />

            <div className="pt-2 border-t border-white/10">
              <div className="flex items-center justify-between mb-2">
                <h3 className="text-xs font-semibold text-zinc-200">
                  教室の小物・生活感
                </h3>
                <span className="text-[10px] text-zinc-400">
                  バッグ・学校備品・ロッカー荷物
                </span>
              </div>
              <div className="divide-y divide-white/8">
                <ToggleRow
                  id="toggle-clutter-master"
                  label="小物をすべて表示"
                  description="教室全体の追加小物・生活感アイテムを一括オン/オフ"
                  checked={state.schoolProps.showClutterMaster}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showClutterMaster: v })
                  }
                />
                <ToggleRow
                  id="toggle-student-belongings"
                  label="生徒の荷物"
                  description="机横フックのリュック・スクールバッグ・手提げ・傘"
                  checked={state.schoolProps.showStudentBelongings}
                  disabled={!state.schoolProps.showClutterMaster}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showStudentBelongings: v })
                  }
                />
                <ToggleRow
                  id="toggle-school-equipment"
                  label="学校備品"
                  description="教室隅のゴミ箱（分別式）・傘立て・予備の椅子"
                  checked={state.schoolProps.showSchoolEquipment}
                  disabled={!state.schoolProps.showClutterMaster}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showSchoolEquipment: v })
                  }
                />
                <ToggleRow
                  id="toggle-rear-locker-props"
                  label="後方ロッカー周辺の小物"
                  description="ロッカー内の荷物・部活バッグ・段ボール箱"
                  checked={state.schoolProps.showRearLockerProps}
                  disabled={!state.schoolProps.showClutterMaster}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showRearLockerProps: v })
                  }
                />
                <ToggleRow
                  id="toggle-other-daily-props"
                  label="その他の日用品"
                  description="壁際備品・出席簿トレイ・折りたたみ脚立"
                  checked={state.schoolProps.showOtherDailyProps}
                  disabled={!state.schoolProps.showClutterMaster}
                  onChange={(v) =>
                    onUpdateSchoolProps({ showOtherDailyProps: v })
                  }
                />
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <h3 className="text-xs font-semibold text-zinc-200">
                窓際カーテン
              </h3>
              <ToggleRow
                id="toggle-curtains"
                label="カーテンを表示"
                checked={state.scene.showCurtains}
                onChange={(v) => onUpdateScene({ showCurtains: v })}
              />
              <NumericSlider
                id="slider-curtain-open"
                label="カーテンの開き具合"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.scene.curtainOpenness}
                value={state.scene.curtainOpenness}
                min={0}
                max={1}
                step={0.02}
                disabled={!state.scene.showCurtains}
                onChange={(v) => onUpdateScene({ curtainOpenness: v })}
              />
              <NumericSlider
                id="slider-curtain-count"
                label="カーテンの枚数"
                size="md"
                decimals={0}
                unit="枚"
                defaultValue={initial.scene.curtainCount}
                value={curtainCount}
                min={CURTAIN_COUNT_MIN}
                max={CURTAIN_COUNT_MAX}
                step={1}
                disabled={!state.scene.showCurtains}
                onChange={(v) => onUpdateScene({ curtainCount: Math.round(v) })}
              />
              <p className="text-[11px] text-zinc-400">
                窓ごとの枚数（黒板側から）: {curtainsPerWindow.map((n) => (n === 0 ? 'なし' : `${n}枚`)).join(' ・ ')}
                。1〜4枚は1窓に1枚、5〜8枚は1窓に2枚まで、中央の窓から割り当てます。
              </p>
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-200">カーテンの色</span>
                <div className="grid grid-cols-6 gap-1" role="group" aria-label="カーテンの色">
                  {CURTAIN_COLOR_IDS.map((id) => {
                    const active = curtainColor === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        aria-pressed={active}
                        disabled={!state.scene.showCurtains}
                        onClick={() => onUpdateScene({ curtainColor: id })}
                        title={CURTAIN_COLORS[id].labelJa}
                        className={`flex flex-col items-center gap-1 py-1.5 px-0.5 text-[10px] rounded-md border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                          active
                            ? 'bg-[#2a2416] border-[#e5a93c] text-zinc-100'
                            : 'bg-[#171b24] border-white/10 text-zinc-400 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-white/25"
                          style={{ background: CURTAIN_COLORS[id].color }}
                          aria-hidden="true"
                        />
                        <span className="leading-none whitespace-nowrap">{CURTAIN_COLORS[id].labelJa}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <NumericSlider
                id="slider-curtain-blackout"
                label="遮光率"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.scene.curtainBlackout}
                value={curtainBlackout}
                min={0}
                max={1}
                step={0.01}
                disabled={!state.scene.showCurtains}
                onChange={(v) => onUpdateScene({ curtainBlackout: v })}
              />
              <p className="text-[11px] text-zinc-400">
                低いほど光が布を透け、高いほど外光と影をしっかり遮ります（45%が従来のカーテン）。閉めるほど教室全体も暗くなります。
              </p>
              <details className="rounded-md border border-white/10 bg-[#141821] px-2.5 py-2">
                <summary className="text-xs font-medium text-zinc-200 cursor-pointer select-none">
                  隙間の光
                </summary>
                <div className="pt-2 space-y-2">
                  <NumericSlider
                    id="slider-curtain-gap-center"
                    label="合わせ目の隙間（2枚の窓）"
                    size="md"
                    decimals={1}
                    unit=" cm"
                    defaultValue={initial.scene.curtainGapCenterCm}
                    value={curtainGapsCm.center}
                    min={0}
                    max={CURTAIN_GAP_CENTER_MAX_CM}
                    step={0.5}
                    disabled={!state.scene.showCurtains}
                    onChange={(v) => onUpdateScene({ curtainGapCenterCm: v })}
                  />
                  <NumericSlider
                    id="slider-curtain-gap-edge"
                    label="窓枠側の隙間"
                    size="md"
                    decimals={1}
                    unit=" cm"
                    defaultValue={initial.scene.curtainGapEdgeCm}
                    value={curtainGapsCm.edge}
                    min={0}
                    max={CURTAIN_GAP_EDGE_MAX_CM}
                    step={0.5}
                    disabled={!state.scene.showCurtains}
                    onChange={(v) => onUpdateScene({ curtainGapEdgeCm: v })}
                  />
                  <NumericSlider
                    id="slider-curtain-gap-hem"
                    label="裾の隙間"
                    size="md"
                    decimals={1}
                    unit=" cm"
                    defaultValue={initial.scene.curtainGapHemCm}
                    value={curtainGapsCm.hem}
                    min={0}
                    max={CURTAIN_GAP_HEM_MAX_CM}
                    step={0.5}
                    disabled={!state.scene.showCurtains}
                    onChange={(v) => onUpdateScene({ curtainGapHemCm: v })}
                  />
                  <NumericSlider
                    id="slider-curtain-gap-boost"
                    label="隙間の光の強さ"
                    size="md"
                    decimals={2}
                    defaultValue={initial.scene.curtainGapLightBoost}
                    value={curtainGapBoost}
                    min={0}
                    max={2}
                    step={0.05}
                    disabled={!state.scene.showCurtains}
                    onChange={(v) => onUpdateScene({ curtainGapLightBoost: v })}
                  />
                  <p className="text-[11px] text-zinc-400">
                    閉めたときに残す隙間です。0にすると窓枠の外まで覆い、隙間からの光は入りません。
                    光の筋は太陽の向き（時間帯）に沿って差し込みます。
                  </p>
                </div>
              </details>
            </div>

            {/* Sliding Classroom Windows */}
            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-200">
                  窓の開閉（引き違い窓）
                </h3>
                <span className="text-[11px] font-mono-tabular text-zinc-400">
                  {state.windows.individualOpenness
                    ? '個別設定'
                    : `${Math.round(state.windows.openness * 100)}%`}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    onUpdateWindows({
                      isOpen: true,
                      openness: 1,
                      individualOpenness: null,
                    })
                  }
                  className={`py-1.5 px-2.5 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                    !state.windows.individualOpenness && state.windows.openness >= 0.99
                      ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                      : 'bg-[#171b24] border-white/12 text-zinc-200 hover:border-white/25 hover:text-white'
                  }`}
                >
                  窓を開ける
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onUpdateWindows({
                      isOpen: false,
                      openness: 0,
                      individualOpenness: null,
                    })
                  }
                  className={`py-1.5 px-2.5 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                    !state.windows.individualOpenness && state.windows.openness <= 0.01
                      ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                      : 'bg-[#171b24] border-white/12 text-zinc-200 hover:border-white/25 hover:text-white'
                  }`}
                >
                  窓を閉じる
                </button>
              </div>

              <NumericSlider
                id="slider-window-openness"
                label="開口率（一括）"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.windows.openness}
                value={state.windows.openness}
                min={0}
                max={1}
                step={0.02}
                onChange={(v) =>
                  onUpdateWindows({
                    openness: v,
                    isOpen: v > 0.005,
                    individualOpenness: null,
                  })
                }
              />

              <NumericSlider
                id="slider-window-speed"
                label="スライド開閉速度"
                size="md"
                decimals={2}
                unit="x"
                defaultValue={initial.windows.animationSpeed}
                value={state.windows.animationSpeed}
                min={0.25}
                max={3.0}
                step={0.05}
                onChange={(v) => onUpdateWindows({ animationSpeed: v })}
              />

              <div className="pt-0.5">
                <button
                  type="button"
                  aria-expanded={showIndividualWindows}
                  onClick={() => setShowIndividualWindows((v) => !v)}
                  className="text-[11px] text-zinc-400 hover:text-zinc-200 underline underline-offset-2 cursor-pointer"
                >
                  {showIndividualWindows
                    ? '個別ウィンドウ調整を閉じる'
                    : '各窓を個別に調整する（5箇所）'}
                </button>
              </div>

              {showIndividualWindows && (
                <div className="p-2.5 rounded-lg bg-[#0d1016] border border-white/10 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-zinc-300">
                      前側 #1 〜 廊下側奥 #5
                    </span>
                    {state.windows.individualOpenness && (
                      <button
                        type="button"
                        onClick={() =>
                          onUpdateWindows({ individualOpenness: null })
                        }
                        className="text-[10px] text-[#e5a93c] hover:underline cursor-pointer"
                      >
                        一括連動に戻す
                      </button>
                    )}
                  </div>
                  {Array.from({ length: WINDOW_BAY_COUNT }, (_, idx) => {
                    const val = getTargetBayOpenness(state.windows, idx);
                    return (
                      <NumericSlider
                        key={idx}
                        id={`slider-window-bay-${idx}`}
                        label={`窓 #${idx + 1}${idx === 0 ? '（黒板側）' : idx === WINDOW_BAY_COUNT - 1 ? '（後側）' : ''}`}
                        size="md"
                        decimals={0}
                        factor={100}
                        unit="%"
                        defaultValue={initial.windows.openness}
                        value={val}
                        min={0}
                        max={1}
                        step={0.02}
                        onChange={(v) => {
                          const base: [number, number, number, number] =
                            normalizeIndividualOpenness(state.windows.individualOpenness) ?? [
                              state.windows.openness,
                              state.windows.openness,
                              state.windows.openness,
                              state.windows.openness,
                            ];
                          base[idx] = v;
                          const avg = (base[0] + base[1] + base[2] + base[3]) / 4;
                          onUpdateWindows({
                            individualOpenness: base,
                            openness: avg,
                            isOpen: base.some((x) => x > 0.005),
                          });
                        }}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Window-Coupled Curtain Wind Animation */}
            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
                  <span>カーテンの風アニメーション</span>
                </h3>
                <span className="text-[11px] text-zinc-400">
                  {state.curtainWind.enabled ? 'ON' : 'OFF'}
                </span>
              </div>

              <ToggleRow
                id="toggle-curtain-wind"
                label="風で揺らす"
                description="窓の開閉量に応じて揺れの強さが連動します。花瓶に挿した花も一緒に揺れます"
                checked={state.curtainWind.enabled}
                onChange={(v) => onUpdateCurtainWind({ enabled: v })}
              />

              <div className="space-y-1">
                <span className="text-xs text-zinc-300">風の強さプリセット</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {WIND_STRENGTH_PRESET_ORDER.map(
                    (presetKey) => {
                      const preset = WIND_STRENGTH_PRESETS[presetKey];
                      const active =
                        state.curtainWind.enabled &&
                        matchWindStrengthPreset(state.curtainWind.strength) ===
                          presetKey;
                      return (
                        <button
                          key={presetKey}
                          type="button"
                          disabled={!state.curtainWind.enabled}
                          onClick={() =>
                            onUpdateCurtainWind({
                              enabled: true,
                              strength: preset.strength,
                            })
                          }
                          className={`py-1.5 px-2 rounded-md border text-xs font-medium transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                            active
                              ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold'
                              : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          {preset.labelJa}
                        </button>
                      );
                    },
                  )}
                </div>
              </div>

              <NumericSlider
                id="slider-curtain-wind-strength"
                label="風の強さ"
                size="md"
                decimals={2}
                defaultValue={initial.curtainWind.strength}
                value={state.curtainWind.strength}
                min={0}
                max={CURTAIN_WIND_STRENGTH_MAX}
                step={0.05}
                disabled={!state.curtainWind.enabled}
                onChange={(v) => onUpdateCurtainWind({ strength: v })}
              />

              <NumericSlider
                id="slider-curtain-wind-speed"
                label="風の揺れ速度"
                size="md"
                decimals={2}
                unit="x"
                defaultValue={initial.curtainWind.speed}
                value={state.curtainWind.speed}
                min={0.2}
                max={2.5}
                step={0.05}
                disabled={!state.curtainWind.enabled}
                onChange={(v) => onUpdateCurtainWind({ speed: v })}
              />

              <NumericSlider
                id="slider-curtain-wind-dir"
                label="風の向き"
                note={
                  Math.abs(state.curtainWind.directionDeg) < 3
                    ? '正面'
                    : state.curtainWind.directionDeg < 0
                      ? '黒板側'
                      : '教室奥'
                }
                size="md"
                decimals={0}
                unit="°"
                defaultValue={initial.curtainWind.directionDeg}
                value={state.curtainWind.directionDeg}
                min={-65}
                max={65}
                step={5}
                disabled={!state.curtainWind.enabled}
                onChange={(v) => onUpdateCurtainWind({ directionDeg: v })}
              />

              <p className="text-[11px] text-zinc-400">
                {!state.scene.showCurtains
                  ? 'カーテンが非表示になっています。'
                  : !state.curtainWind.enabled
                    ? '風アニメーション停止中（静止状態へ戻ります）。'
                    : !state.windows.isOpen && state.windows.openness <= 0.01
                      ? '窓が閉じているため、カーテンはほぼ静止しています。'
                      : '開いた窓から吹き込む風に合わせてカーテンが揺れています。'}
              </p>
            </div>
          </section>
        )}

        {activeTab === 'CAMERA' && (
          <section className="space-y-5">
            <div>
              <h3 className="text-xs font-semibold text-zinc-200 mb-2.5 flex items-center gap-1.5">
                <Video className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
                <span>撮影モード</span>
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {(['overhead', 'angle', 'closeup', 'free'] as CameraMode[]).map(
                  (mode) => {
                    const active = state.camera.mode === mode;
                    const meta = CAMERA_MODE_LABELS[mode];
                    return (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => onSelectCameraMode(mode)}
                        className={`text-left px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#e5a93c]/16 border-[#e5a93c] text-zinc-100'
                            : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <div className="text-xs font-semibold">{meta.labelJa}</div>
                        <div className="text-[10px] text-zinc-400 mt-0.5 line-clamp-1">
                          {meta.shortDesc}
                        </div>
                      </button>
                    );
                  },
                )}
              </div>
            </div>

            <div className="pt-3 border-t border-white/10 space-y-1">
              <NumericSlider
                id="slider-camera-fov"
                label="画角 (FOV)"
                size="md"
                decimals={0}
                unit="°"
                defaultValue={initial.camera.fov}
                value={state.camera.fov}
                min={18}
                max={85}
                step={1}
                onChange={(v) => onUpdateCamera({ fov: v })}
              />
              <NumericSlider
                id="slider-camera-damping"
                label="カメラ操作の滑らかさ"
                size="md"
                decimals={2}
                defaultValue={initial.camera.damping}
                value={state.camera.damping}
                min={0.02}
                max={0.2}
                step={0.01}
                onChange={(v) => onUpdateCamera({ damping: v })}
              />
            </div>

            {/* Cinema camera: lens blur, warm glow, film grain (preview / snapshots only) */}
            <div className="pt-3 border-t border-white/10 space-y-1">
              <h3 className="text-xs font-semibold text-zinc-200">シネマカメラ</h3>
              <ToggleRow
                id="toggle-cinema-camera"
                label="シネマカメラを使う"
                description="背景のぼけ・光のにじみ・フィルムの粒子を加えます。魔法陣のPNG書き出しには入りません"
                checked={cinema.enabled}
                onChange={(v) => onUpdateCamera({ cinemaEnabled: v })}
              />
              <ToggleRow
                id="toggle-cinema-focus-center"
                label="ピントを常に画面の中央に合わせる"
                description="オフのときは、儀式の机が近くに写っていれば机に、なければ画面の中央に合います"
                checked={cinema.focus === 'center'}
                disabled={!cinema.enabled}
                onChange={(v) => onUpdateCamera({ cinemaFocus: v ? 'center' : 'auto' })}
              />
              {(
                [
                  ['cinemaBlur', '背景のぼけ', cinema.blur],
                  ['cinemaGlow', '光のにじみ', cinema.glow],
                  ['cinemaGrain', 'フィルムの粒子', cinema.grain],
                ] as const
              ).map(([key, label, value]) => (
                <NumericSlider
                  key={key}
                  id={`slider-${key}`}
                  label={label}
                  size="md"
                  decimals={0}
                  factor={100}
                  unit="%"
                  defaultValue={initial.camera[key]}
                  value={value}
                  min={0}
                  max={1}
                  step={0.01}
                  disabled={!cinema.enabled}
                  onChange={(v) => onUpdateCamera({ [key]: v })}
                />
              ))}
            </div>

            {/* Camera filter ①: darken the frame towards its edges (preview / snapshots only) */}
            <div className="pt-3 border-t border-white/10 space-y-1">
              <h3 className="text-xs font-semibold text-zinc-200">カメラフィルター①（周辺を暗く）</h3>
              <ToggleRow
                id="toggle-camera-filter-vignette"
                label="フィルター①を使う"
                description="画面の外側ほど黒く、中心ほど透明になります。魔法陣のPNG書き出しには入りません"
                checked={state.camera.filterVignetteEnabled === true}
                onChange={(v) => onUpdateCamera({ filterVignetteEnabled: v })}
              />
              <NumericSlider
                id="slider-camera-filter-opacity"
                label="濃さ"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.camera.filterVignetteOpacity}
                value={state.camera.filterVignetteOpacity ?? 0.75}
                min={0}
                max={1}
                step={0.01}
                disabled={state.camera.filterVignetteEnabled !== true}
                onChange={(v) => onUpdateCamera({ filterVignetteOpacity: v })}
              />
              <NumericSlider
                id="slider-camera-filter-radius"
                label="中心の透明な範囲"
                size="md"
                decimals={2}
                defaultValue={initial.camera.filterVignetteRadius}
                value={state.camera.filterVignetteRadius ?? 0.45}
                min={0}
                max={1.2}
                step={0.01}
                disabled={state.camera.filterVignetteEnabled !== true}
                onChange={(v) => onUpdateCamera({ filterVignetteRadius: v })}
              />
              <NumericSlider
                id="slider-camera-filter-softness"
                label="境目のぼかし"
                size="md"
                decimals={2}
                defaultValue={initial.camera.filterVignetteSoftness}
                value={state.camera.filterVignetteSoftness ?? 0.7}
                min={0.02}
                max={1.5}
                step={0.01}
                disabled={state.camera.filterVignetteEnabled !== true}
                onChange={(v) => onUpdateCamera({ filterVignetteSoftness: v })}
              />
              <NumericSlider
                id="slider-camera-filter-pierce"
                label="光の貫通"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.camera.filterVignettePierce}
                value={state.camera.filterVignettePierce ?? 0.8}
                min={0}
                max={1}
                step={0.01}
                disabled={state.camera.filterVignetteEnabled !== true}
                onChange={(v) => onUpdateCamera({ filterVignettePierce: v })}
              />
              <ToggleRow
                id="toggle-camera-filter-round"
                label="真円にする"
                description="オフのときは画面の縦横比に合わせた楕円になります"
                checked={state.camera.filterVignetteShape === 'circle'}
                disabled={state.camera.filterVignetteEnabled !== true}
                onChange={(v) => onUpdateCamera({ filterVignetteShape: v ? 'circle' : 'ellipse' })}
              />
            </div>

            <div className="pt-3 border-t border-white/10 space-y-3">
              <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
                <span>カメラアングル登録・呼び出し</span>
              </h3>

              <form onSubmit={handleBookmarkSubmit} className="flex gap-2">
                <label htmlFor="bookmark-name-input" className="sr-only">
                  アングル名
                </label>
                <input
                  id="bookmark-name-input"
                  type="text"
                  value={bookmarkName}
                  onChange={(e) => setBookmarkName(e.target.value)}
                  placeholder="アングル名（省略可）"
                  maxLength={32}
                  className="flex-1 min-w-0 bg-[#0d1016] border border-white/12 rounded-md px-2.5 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#e5a93c]"
                />
                <button
                  type="submit"
                  className="px-3 py-2 text-xs font-semibold bg-[#e5a93c] text-zinc-950 rounded-md hover:bg-[#eeb955] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  現在位置を登録
                </button>
              </form>

              <div className="space-y-1.5">
                {bookmarks.map((bm) => {
                  const isActive = state.camera.activeBookmarkId === bm.id;
                  return (
                    <div
                      key={bm.id}
                      className={`flex items-center justify-between gap-2 rounded-md border px-2.5 py-2 ${
                        isActive
                          ? 'bg-[#e5a93c]/12 border-[#e5a93c]/60'
                          : 'bg-[#171b24] border-white/8'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => onRecallBookmark(bm)}
                        className="flex-1 min-w-0 text-left cursor-pointer"
                      >
                        <div className="text-xs font-medium text-zinc-100 truncate">
                          {bm.name}
                        </div>
                        <div className="text-[10px] text-zinc-400 font-mono-tabular mt-0.5">
                          FOV {bm.fov}° · ({bm.position[0].toFixed(1)}, {bm.position[1].toFixed(1)}, {bm.position[2].toFixed(1)})
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteBookmark(bm.id)}
                        aria-label={`「${bm.name}」を削除`}
                        className="p-1.5 text-zinc-400 hover:text-rose-400 rounded transition-colors cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'ANIMATION' && animationPanel}

        {activeTab === 'LIGHTING' && (
          <section className="space-y-5">
            {/* Quality Preset */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Sliders className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
                  <span>描画品質プリセット</span>
                </span>
                <span className="text-[11px] font-mono-tabular text-[#e5a93c]">
                  {state.lighting.qualityPreset}
                </span>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {QUALITY_PRESET_ORDER.map((q) => {
                  const active = state.lighting.qualityPreset === q;
                  return (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onUpdateLighting({ qualityPreset: q })}
                      className={`py-1.5 px-1 text-[11px] font-semibold rounded-md border transition-colors whitespace-nowrap cursor-pointer ${
                        active
                          ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                          : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                      }`}
                    >
                      {q}
                    </button>
                  );
                })}
              </div>
              <ToggleRow
                id="toggle-performance-boost"
                label="描画の軽量化"
                description="魔法陣の演出中に重いときだけ解像度を下げ（終わると元に戻ります）、陰影（AO）と光の筋を半分の解像度で計算し、明るさ0の照明を計算から外します。スクリーンショットと書き出しは従来の画質のままです"
                checked={state.lighting.performanceBoost !== false}
                onChange={(v) => onUpdateLighting({ performanceBoost: v })}
              />
            </div>

            {/* Sunlight */}
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <div className="flex items-center justify-between mb-1">
                <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Sun className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
                  <span>太陽光（窓からの自然光）</span>
                </h3>
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                  <span>色</span>
                  <input
                    type="color"
                    aria-label="太陽光の色"
                    value={state.lighting.sunColor}
                    onChange={(e) => onUpdateLighting({ sunColor: e.target.value })}
                    className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
                  />
                </label>
              </div>
              <div className="grid grid-cols-4 gap-1.5 pb-1">
                {SUN_COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.color}
                    type="button"
                    onClick={() => onUpdateLighting({ sunColor: sw.color })}
                    className={`flex items-center justify-center gap-1 py-1 rounded border text-[10px] cursor-pointer ${
                      state.lighting.sunColor.toLowerCase() === sw.color.toLowerCase()
                        ? 'border-[#e5a93c] bg-[#e5a93c]/12 text-white'
                        : 'border-white/10 bg-[#171b24] text-zinc-300'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/20"
                      style={{ backgroundColor: sw.color }}
                    />
                    <span>{sw.label}</span>
                  </button>
                ))}
              </div>
              <NumericSlider
                id="slider-sun-intensity"
                label="太陽光の強さ"
                size="md"
                decimals={2}
                defaultValue={initial.lighting.sunIntensity}
                value={state.lighting.sunIntensity}
                min={0}
                max={6.0}
                step={0.1}
                onChange={(v) => onUpdateLighting({ sunIntensity: v })}
              />
              <NumericSlider
                id="slider-sun-elevation"
                label="太陽光の角度（高度）"
                size="md"
                decimals={0}
                unit="°"
                defaultValue={initial.lighting.sunElevationDeg}
                value={state.lighting.sunElevationDeg}
                min={4}
                max={75}
                step={1}
                onChange={(v) => onUpdateLighting({ sunElevationDeg: v })}
              />
              <NumericSlider
                id="slider-sun-azimuth"
                label="太陽光の方向（左右角）"
                size="md"
                decimals={0}
                unit="°"
                signed
                defaultValue={initial.lighting.sunAzimuthDeg}
                value={state.lighting.sunAzimuthDeg}
                min={-55}
                max={55}
                step={1}
                onChange={(v) => onUpdateLighting({ sunAzimuthDeg: v })}
              />
            </div>

            {/* Shadows */}
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <h3 className="text-xs font-semibold text-zinc-200">シャドウ</h3>
              <ToggleRow
                id="toggle-shadows"
                label="高品質シャドウを有効化"
                checked={state.lighting.shadowsEnabled}
                onChange={(v) => onUpdateLighting({ shadowsEnabled: v })}
              />
              <div className={`space-y-1.5 ${!state.lighting.shadowsEnabled ? 'opacity-45 pointer-events-none' : ''}`}>
                <div className="flex items-center justify-between text-[11px] text-zinc-300">
                  <span>シャドウマップ品質</span>
                  <span className="font-mono-tabular text-zinc-400">
                    {state.lighting.shadowQuality}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {QUALITY_PRESET_ORDER.map((sq: QualityPreset) => {
                    const active = state.lighting.shadowQuality === sq;
                    return (
                      <button
                        key={sq}
                        type="button"
                        onClick={() => onUpdateLighting({ shadowQuality: sq })}
                        className={`py-1 text-[10px] font-semibold rounded border cursor-pointer ${
                          active
                            ? 'bg-[#e5a93c]/20 border-[#e5a93c] text-[#f5c86b]'
                            : 'bg-[#171b24] border-white/10 text-zinc-400 hover:text-white'
                        }`}
                      >
                        {sq}
                      </button>
                    );
                  })}
                </div>
              </div>
              <NumericSlider
                id="slider-shadow-darkness"
                label="影の濃さ"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.lighting.shadowDarkness}
                value={state.lighting.shadowDarkness}
                min={0.1}
                max={1.0}
                step={0.05}
                disabled={!state.lighting.shadowsEnabled}
                onChange={(v) => onUpdateLighting({ shadowDarkness: v })}
              />
              <NumericSlider
                id="slider-shadow-softness"
                label="影の柔らかさ"
                size="md"
                decimals={1}
                defaultValue={initial.lighting.shadowSoftness}
                value={state.lighting.shadowSoftness}
                min={0.5}
                max={5.0}
                step={0.1}
                disabled={!state.lighting.shadowsEnabled}
                onChange={(v) => onUpdateLighting({ shadowSoftness: v })}
              />
            </div>

            {/* Volumetric Lighting */}
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
                  <Wind className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
                  <span>Volumetric Lighting（光の筋・埃）</span>
                </h3>
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                  <span>色</span>
                  <input
                    type="color"
                    aria-label="光の筋の色"
                    value={state.lighting.volumetricColor}
                    onChange={(e) => onUpdateLighting({ volumetricColor: e.target.value })}
                    className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
                  />
                </label>
              </div>
              <ToggleRow
                id="toggle-volumetric"
                label="窓からの光の筋を表示"
                checked={state.lighting.volumetricEnabled}
                onChange={(v) => onUpdateLighting({ volumetricEnabled: v })}
              />
              <div className={`grid grid-cols-4 gap-1.5 pb-1 ${!state.lighting.volumetricEnabled ? 'opacity-45 pointer-events-none' : ''}`}>
                {VOL_COLOR_SWATCHES.map((sw) => (
                  <button
                    key={sw.color}
                    type="button"
                    onClick={() => onUpdateLighting({ volumetricColor: sw.color })}
                    className={`flex items-center justify-center gap-1 py-1 rounded border text-[10px] cursor-pointer ${
                      state.lighting.volumetricColor.toLowerCase() === sw.color.toLowerCase()
                        ? 'border-[#e5a93c] bg-[#e5a93c]/12 text-white'
                        : 'border-white/10 bg-[#171b24] text-zinc-300'
                    }`}
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-white/20"
                      style={{ backgroundColor: sw.color }}
                    />
                    <span>{sw.label}</span>
                  </button>
                ))}
              </div>
              <NumericSlider
                id="slider-vol-intensity"
                label="光の筋の強さ"
                size="md"
                decimals={2}
                defaultValue={initial.lighting.volumetricIntensity}
                value={state.lighting.volumetricIntensity}
                min={0}
                max={2.0}
                step={0.05}
                disabled={!state.lighting.volumetricEnabled}
                onChange={(v) => onUpdateLighting({ volumetricIntensity: v })}
              />
              <NumericSlider
                id="slider-vol-density"
                label="光の筋の濃さ"
                size="md"
                decimals={2}
                defaultValue={initial.lighting.volumetricDensity}
                value={state.lighting.volumetricDensity}
                min={0.1}
                max={2.0}
                step={0.05}
                disabled={!state.lighting.volumetricEnabled}
                onChange={(v) => onUpdateLighting({ volumetricDensity: v })}
              />
              <NumericSlider
                id="slider-dust-amount"
                label="空気中の埃の量"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.lighting.dustAmount}
                value={state.lighting.dustAmount}
                min={0}
                max={1.5}
                step={0.05}
                disabled={!state.lighting.volumetricEnabled}
                onChange={(v) => onUpdateLighting({ dustAmount: v })}
              />
            </div>

            {/* Ambient Occlusion */}
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <h3 className="text-xs font-semibold text-zinc-200">
                Ambient Occlusion（接地・陰影）
              </h3>
              <ToggleRow
                id="toggle-ao"
                label="スクリーンスペース AO (GTAO)"
                checked={state.lighting.aoEnabled}
                onChange={(v) => onUpdateLighting({ aoEnabled: v })}
              />
              <NumericSlider
                id="slider-ao-intensity"
                label="AO の強さ"
                size="md"
                decimals={2}
                defaultValue={initial.lighting.aoIntensity}
                value={state.lighting.aoIntensity}
                min={0}
                max={2.0}
                step={0.05}
                disabled={!state.lighting.aoEnabled}
                onChange={(v) => onUpdateLighting({ aoIntensity: v })}
              />
              <NumericSlider
                id="slider-ao-radius"
                label="AO の範囲"
                size="md"
                decimals={2}
                unit="m"
                defaultValue={initial.lighting.aoRadius}
                value={state.lighting.aoRadius}
                min={0.15}
                max={1.2}
                step={0.03}
                disabled={!state.lighting.aoEnabled}
                onChange={(v) => onUpdateLighting({ aoRadius: v })}
              />
            </div>

            {/* Classroom Ceiling Fluorescent Lights */}
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Lightbulb className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
                <span>教室の天井照明</span>
              </div>
              <ToggleRow
                id="toggle-ceiling-lights"
                label="天井蛍光灯を点灯"
                description="オフにすると窓の外光と蝋燭の陰影が際立ちます"
                checked={state.lighting.ceilingLightsOn}
                onChange={(v) => onUpdateLighting({ ceilingLightsOn: v })}
              />
              <NumericSlider
                id="slider-ceiling-intensity"
                label="蛍光灯の明るさ"
                size="md"
                decimals={2}
                defaultValue={initial.lighting.ceilingIntensity}
                value={state.lighting.ceilingIntensity}
                min={0.1}
                max={2.4}
                step={0.05}
                disabled={!state.lighting.ceilingLightsOn}
                onChange={(v) => onUpdateLighting({ ceilingIntensity: v })}
              />
              <NumericSlider
                id="slider-ceiling-warmth"
                label="照明の色温度（昼白色 ↔ 電球色）"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.lighting.ceilingWarmth}
                value={state.lighting.ceilingWarmth}
                min={0}
                max={1}
                step={0.05}
                disabled={!state.lighting.ceilingLightsOn}
                onChange={(v) => onUpdateLighting({ ceilingWarmth: v })}
              />
            </div>

            {/* Post-Processing & Cinema Color Grading */}
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <h3 className="text-xs font-semibold text-zinc-200">
                映像効果（Bloom・トーンマッピング）
              </h3>
              <ToggleRow
                id="toggle-bloom"
                label="Bloom（光のにじみ）"
                checked={state.lighting.bloomEnabled}
                onChange={(v) => onUpdateLighting({ bloomEnabled: v })}
              />
              <NumericSlider
                id="slider-bloom-strength"
                label="Bloom の強さ"
                size="md"
                decimals={2}
                defaultValue={initial.lighting.bloomStrength}
                value={state.lighting.bloomStrength}
                min={0}
                max={1.2}
                step={0.02}
                disabled={!state.lighting.bloomEnabled}
                onChange={(v) => onUpdateLighting({ bloomStrength: v })}
              />
              <NumericSlider
                id="slider-exposure"
                label="露出 (Exposure)"
                size="md"
                decimals={2}
                defaultValue={initial.lighting.exposure}
                value={state.lighting.exposure}
                min={0.45}
                max={2.0}
                step={0.05}
                onChange={(v) => onUpdateLighting({ exposure: v })}
              />
              <NumericSlider
                id="slider-contrast"
                label="コントラスト"
                size="md"
                decimals={2}
                defaultValue={initial.lighting.contrast}
                value={state.lighting.contrast}
                min={0.75}
                max={1.45}
                step={0.02}
                onChange={(v) => onUpdateLighting({ contrast: v })}
              />
              <NumericSlider
                id="slider-color-tone"
                label="色調（寒色 ↔ 暖色）"
                size="md"
                decimals={2}
                signed
                defaultValue={initial.lighting.colorTone}
                value={state.lighting.colorTone}
                min={-1.0}
                max={1.0}
                step={0.05}
                onChange={(v) => onUpdateLighting({ colorTone: v })}
              />
            </div>
          </section>
        )}

        {activeTab === 'CANDLES' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
                <Flame className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
                <span>紙の四隅の蝋燭（4本）</span>
              </div>
              <span className="text-[11px] font-mono-tabular text-zinc-400">
                {state.candles.individualLit.filter(Boolean).length}/4 点灯
              </span>
            </div>

            {/* All Candles Ignite / Extinguish */}
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateCandles({
                    lit: true,
                    individualLit: [true, true, true, true],
                  })
                }
                className={`py-2 px-2.5 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                  state.candles.individualLit.every(Boolean)
                    ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                    : 'bg-[#171b24] border-white/12 text-zinc-200 hover:border-white/25 hover:text-white'
                }`}
              >
                すべて点火
              </button>
              <button
                type="button"
                onClick={() =>
                  onUpdateCandles({
                    lit: false,
                    individualLit: [false, false, false, false],
                  })
                }
                className={`py-2 px-2.5 rounded-md border text-xs font-semibold transition-colors cursor-pointer ${
                  state.candles.individualLit.every((v) => !v)
                    ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                    : 'bg-[#171b24] border-white/12 text-zinc-200 hover:border-white/25 hover:text-white'
                }`}
              >
                すべて消火
              </button>
            </div>

            {/* Individual Candle Ignite / Extinguish */}
            <div className="p-2.5 rounded-lg bg-[#0d1016] border border-white/10 space-y-2">
              <span className="block text-[11px] font-semibold text-zinc-300">
                個別の蝋燭操作
              </span>
              <div className="space-y-1.5">
                {CANDLE_CORNER_LABELS.map((label, idx) => {
                  const isLit = state.candles.individualLit[idx] ?? state.candles.lit;
                  return (
                    <div
                      key={label}
                      className="flex items-center justify-between gap-2 py-1 border-b border-white/6 last:border-b-0"
                    >
                      <span className="text-[11px] text-zinc-200 truncate">
                        {label}
                      </span>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          aria-label={`${label}を点火`}
                          aria-pressed={isLit}
                          onClick={() =>
                            onUpdateCandles(
                              setSingleCandleLit(state.candles, idx, true),
                            )
                          }
                          className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                            isLit
                              ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold'
                              : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          点火
                        </button>
                        <button
                          type="button"
                          aria-label={`${label}を消火`}
                          aria-pressed={!isLit}
                          onClick={() =>
                            onUpdateCandles(
                              setSingleCandleLit(state.candles, idx, false),
                            )
                          }
                          className={`px-2 py-1 text-[11px] font-medium rounded border transition-colors cursor-pointer ${
                            !isLit
                              ? 'bg-zinc-200 border-zinc-200 text-zinc-950 font-semibold'
                              : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          消火
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Timed Candle Ignition / Extinguish Sequence */}
            <CandleSequencePanel
              settings={candleSequenceSettings}
              playback={candleSequencePlayback}
              individualLit={state.candles.individualLit}
              onUpdateSettings={onUpdateCandleSequence}
              onPlay={onPlayCandleSequence}
              onPause={onPauseCandleSequence}
              onResume={onResumeCandleSequence}
              onStop={onStopCandleSequence}
              onReplay={onReplayCandleSequence}
            />

            {/* Ignition / Extinguish Animation & Smoke Settings */}
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <h3 className="text-xs font-semibold text-zinc-200">
                点火・消火アニメーションと煙
              </h3>

              <ToggleRow
                id="toggle-candle-transition-anim"
                label="点火・消火アニメーション"
                description="虚空からの瞬間発火・風吹き消え・立ち昇る煙を演出します"
                checked={state.candles.transitionAnimationEnabled}
                onChange={(v) =>
                  onUpdateCandles({ transitionAnimationEnabled: v })
                }
              />

              <NumericSlider
                id="slider-candle-ignite-speed"
                label="点火速度（所要時間）"
                size="md"
                decimals={2}
                unit="秒"
                defaultValue={initial.candles.igniteDurationSec}
                value={state.candles.igniteDurationSec}
                min={0.1}
                max={1.8}
                step={0.02}
                disabled={!state.candles.transitionAnimationEnabled}
                onChange={(v) => onUpdateCandles({ igniteDurationSec: v })}
              />

              <NumericSlider
                id="slider-candle-extinguish-speed"
                label="消火速度（所要時間）"
                size="md"
                decimals={2}
                unit="秒"
                defaultValue={initial.candles.extinguishDurationSec}
                value={state.candles.extinguishDurationSec}
                min={0.1}
                max={1.5}
                step={0.02}
                disabled={!state.candles.transitionAnimationEnabled}
                onChange={(v) => onUpdateCandles({ extinguishDurationSec: v })}
              />

              <ToggleRow
                id="toggle-candle-smoke"
                label="煙のエフェクト"
                description="消火時に芯の先から絹の帯のような煙がゆれて昇り、薄くほどけて消えます"
                checked={state.candles.smokeEnabled}
                onChange={(v) => onUpdateCandles({ smokeEnabled: v })}
              />

              <NumericSlider
                id="slider-candle-smoke-density"
                label="煙の濃さ"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.candles.smokeDensity}
                value={state.candles.smokeDensity}
                min={0.1}
                max={2.0}
                step={0.05}
                disabled={!state.candles.smokeEnabled}
                onChange={(v) => onUpdateCandles({ smokeDensity: v })}
              />

              <NumericSlider
                id="slider-candle-smoke-rise"
                label="煙が昇る高さ"
                size="md"
                decimals={0}
                unit="cm"
                defaultValue={initial.candles.smokeRiseCm}
                value={state.candles.smokeRiseCm}
                min={10}
                max={60}
                step={1}
                disabled={!state.candles.smokeEnabled}
                onChange={(v) => onUpdateCandles({ smokeRiseCm: v })}
              />

              <NumericSlider
                id="slider-candle-smoke-duration"
                label="煙の持続時間"
                size="md"
                decimals={1}
                unit="秒"
                defaultValue={initial.candles.smokeDurationSec}
                value={state.candles.smokeDurationSec}
                min={1.0}
                max={10.0}
                step={0.1}
                disabled={!state.candles.smokeEnabled}
                onChange={(v) => onUpdateCandles({ smokeDurationSec: v })}
              />
            </div>

            {/* Existing Flame Controls */}
            <div className="pt-3 border-t border-white/10 space-y-1">
              <h3 className="text-xs font-semibold text-zinc-200 mb-1">
                炎の表現・光量
              </h3>

              <NumericSlider
                id="slider-candle-intensity"
                label="炎の光量"
                size="md"
                decimals={2}
                defaultValue={initial.candles.intensity}
                value={state.candles.intensity}
                min={0.2}
                max={3.0}
                step={0.05}
                disabled={!state.candles.individualLit.some(Boolean)}
                onChange={(v) => onUpdateCandles({ intensity: v })}
              />

              <NumericSlider
                id="slider-candle-flicker"
                label="炎の揺らぎ速度"
                size="md"
                decimals={1}
                unit="x"
                defaultValue={initial.candles.flickerSpeed}
                value={state.candles.flickerSpeed}
                min={0}
                max={2.0}
                step={0.1}
                disabled={!state.candles.individualLit.some(Boolean)}
                onChange={(v) => onUpdateCandles({ flickerSpeed: v })}
              />

              <NumericSlider
                id="slider-candle-warmth"
                label="炎の色温度"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.candles.warmth}
                value={state.candles.warmth}
                min={0}
                max={1}
                step={0.05}
                disabled={!state.candles.individualLit.some(Boolean)}
                onChange={(v) => onUpdateCandles({ warmth: v })}
              />

              <NumericSlider
                id="slider-candle-scale"
                label="炎のサイズ"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.candles.flameScale}
                value={state.candles.flameScale}
                min={0.5}
                max={1.5}
                step={0.05}
                disabled={!state.candles.individualLit.some(Boolean)}
                onChange={(v) => onUpdateCandles({ flameScale: v })}
              />
            </div>

            <div className="pt-3 border-t border-white/10">
              <span className="block text-xs font-medium text-zinc-200 mb-2.5">
                蝋（ワックス）の色
              </span>
              <div className="grid grid-cols-4 gap-2">
                {WAX_SWATCHES.map((sw) => {
                  const active = state.candles.waxColor === sw.color;
                  return (
                    <button
                      key={sw.color}
                      type="button"
                      onClick={() => onUpdateCandles({ waxColor: sw.color })}
                      className={`flex flex-col items-center gap-1.5 py-2 px-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                        active
                          ? 'border-[#e5a93c] bg-[#e5a93c]/12 text-white'
                          : 'border-white/10 bg-[#171b24] text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      <span
                        className="w-5 h-5 rounded-full border border-white/25"
                        style={{ backgroundColor: sw.color }}
                      />
                      <span>{sw.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {activeTab === 'MAGIC' && (
          <MagicPaperPanel
            magic={state.magic}
            burnRuntime={magicBurnRuntime}
            onUpdateMagic={onUpdateMagic}
            onTriggerBurnAction={onTriggerMagicBurnAction}
            onTriggerFlash={onTriggerMagicFlash}
            onPlayBurn={onPlayMagicBurn}
            onPauseBurn={onPauseMagicBurn}
            onReplayBurn={onReplayMagicBurn}
            onExportMagicAnimation={onExportMagicAnimation}
            onCancelMagicExport={onCancelMagicExport}
            onErrorNotice={onErrorNotice}
          />
        )}

        {activeTab === 'ENVIRONMENT' && (
          <section className="space-y-4">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
              <Sun className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
              <span>時間帯（空・自然光・影が連動）</span>
            </div>

            <div className="grid grid-cols-1 gap-1.5">
              {TIME_OF_DAY_ORDER.map((tod) => {
                const preset = TIME_OF_DAY_PRESETS[tod];
                const active = state.environment.timeOfDay === tod;
                return (
                  <button
                    key={tod}
                    type="button"
                    onClick={() => onSelectTimeOfDay(tod)}
                    className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg border transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#e5a93c]/16 border-[#e5a93c] text-white'
                        : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className="w-5 h-5 rounded-md border border-white/20 shrink-0"
                        style={{
                          background: `linear-gradient(180deg, ${preset.skyTopColor} 0%, ${preset.skyHorizonColor} 100%)`,
                        }}
                      />
                      <div className="text-left">
                        <div className="text-xs font-semibold">
                          {preset.labelJa}
                          <span className="ml-1.5 text-[11px] font-normal text-zinc-400">
                            {preset.labelEn}
                          </span>
                        </div>
                      </div>
                    </div>
                    <span className="text-xs text-zinc-400 font-mono-tabular">
                      {preset.timeHint}
                    </span>
                  </button>
                );
              })}
            </div>

            {state.environment.timeOfDay === 'morning' && (
              <div className="pt-2 border-t border-white/10 space-y-1">
                <h3 className="text-xs font-semibold text-zinc-200">朝の雰囲気</h3>
                <ToggleRow
                  id="toggle-morning-rays"
                  label="くっきりした光の筋"
                  description="窓から部屋の奥まで、光の筋を何本もはっきり差し込ませます"
                  checked={state.environment.morningRays !== false}
                  onChange={(v) => onUpdateMorningStyle({ morningRays: v })}
                />
                {state.environment.morningRays !== false && (
                  <div className="ml-3 pl-2 border-l border-white/10">
                    <NumericSlider
                      id="slider-morning-rays"
                      label="光の筋のくっきり度"
                      decimals={0}
                      factor={100}
                      unit="%"
                      defaultValue={MORNING_RAYS_RANGE.initial}
                      value={resolveAmount(state.environment.morningRaysAmount, MORNING_RAYS_RANGE)}
                      min={MORNING_RAYS_RANGE.min}
                      max={MORNING_RAYS_RANGE.max}
                      step={0.05}
                      onChange={(v) => onUpdateMorningStyle({ morningRaysAmount: v })}
                    />
                  </div>
                )}
                <ToggleRow
                  id="toggle-morning-dawn"
                  label="夜明けの青と金"
                  description="陰を深い青、日差しを淡い金色にします"
                  checked={state.environment.morningDawn === true}
                  onChange={(v) => onUpdateMorningStyle({ morningDawn: v })}
                />
                {state.environment.morningDawn === true && (
                  <div className="ml-3 pl-2 border-l border-white/10">
                    <ToggleRow
                      id="toggle-morning-dawn-sun"
                      label="光の向きも変える"
                      description="太陽を低くして、夜明けらしい横からの光にします"
                      checked={state.environment.morningDawnSun === true}
                      onChange={(v) => onUpdateMorningStyle({ morningDawnSun: v })}
                    />
                    {state.environment.morningDawnSun === true && (
                      <NumericSlider
                        id="slider-morning-dawn-sun"
                        label="向きを変える度合い"
                        decimals={0}
                        factor={100}
                        unit="%"
                        defaultValue={MORNING_DAWN_SUN_RANGE.initial}
                        value={resolveAmount(state.environment.morningDawnSunAmount, MORNING_DAWN_SUN_RANGE)}
                        min={MORNING_DAWN_SUN_RANGE.min}
                        max={MORNING_DAWN_SUN_RANGE.max}
                        step={0.05}
                        onChange={(v) => onUpdateMorningStyle({ morningDawnSunAmount: v })}
                      />
                    )}
                  </div>
                )}
                <ToggleRow
                  id="toggle-morning-leaves"
                  label="木漏れ日"
                  description="葉の間から差す細い光の筋を加えます。外の風に合わせて揺れます"
                  checked={state.environment.morningLeaves === true}
                  onChange={(v) => onUpdateMorningStyle({ morningLeaves: v })}
                />
                <NumericSlider
                  id="slider-morning-floor-glare"
                  label="床の照り返し"
                  decimals={0}
                  factor={100}
                  unit="%"
                  defaultValue={MORNING_FLOOR_GLARE_RANGE.initial}
                  value={resolveAmount(state.environment.morningFloorGlare, MORNING_FLOOR_GLARE_RANGE)}
                  min={MORNING_FLOOR_GLARE_RANGE.min}
                  max={MORNING_FLOOR_GLARE_RANGE.max}
                  step={0.05}
                  onChange={(v) => onUpdateMorningStyle({ morningFloorGlare: v })}
                />
                <p className="text-[11px] text-zinc-400 px-1">
                  「夜明けの青と金」と「木漏れ日」は、両方オフで「朝日の光芒」、両方オンで青と金の中に細い光の筋が差します。この2つを切り替えると、太陽の強さと色は標準に戻ります。「木漏れ日」は光の向きも変わります。
                </p>
              </div>
            )}

            {state.environment.timeOfDay === 'night' && (
              <div className="pt-2 border-t border-white/10 space-y-1">
                <h3 className="text-xs font-semibold text-zinc-200">夜の雰囲気</h3>
                <ToggleRow
                  id="toggle-night-moonbeams"
                  label="月光の筋"
                  description="窓の満月から、青白い光の筋をカーテンの間に差し込ませます"
                  checked={state.environment.nightMoonbeams === true}
                  onChange={(v) => onUpdateNightStyle({ nightMoonbeams: v })}
                />
                {state.environment.nightMoonbeams === true && (
                  <div className="ml-3 pl-2 border-l border-white/10">
                    <NumericSlider
                      id="slider-night-moonbeams"
                      label="月光の筋の強さ"
                      decimals={0}
                      factor={100}
                      unit="%"
                      defaultValue={NIGHT_MOONBEAMS_RANGE.initial}
                      value={resolveAmount(state.environment.nightMoonbeamsAmount, NIGHT_MOONBEAMS_RANGE)}
                      min={NIGHT_MOONBEAMS_RANGE.min}
                      max={NIGHT_MOONBEAMS_RANGE.max}
                      step={0.05}
                      onChange={(v) => onUpdateNightStyle({ nightMoonbeamsAmount: v })}
                    />
                  </div>
                )}
                <ToggleRow
                  id="toggle-night-clouds"
                  label="雲間の月"
                  description="雲が月を横切るたびに、教室がゆっくり暗くなり、また明るくなります"
                  checked={state.environment.nightClouds === true}
                  onChange={(v) => onUpdateNightStyle({ nightClouds: v })}
                />
                <ToggleRow
                  id="toggle-night-candles"
                  label="蝋燭の灯りと月の青"
                  description="教室を深い青に沈め、蝋燭の暖かい灯りを際立たせます"
                  checked={state.environment.nightCandles === true}
                  onChange={(v) => onUpdateNightStyle({ nightCandles: v })}
                />
                <ToggleRow
                  id="toggle-night-stars"
                  label="星降る夜"
                  description="天の川とたくさんの星を出し、月を少し小さくします"
                  checked={state.environment.nightStars === true}
                  onChange={(v) => onUpdateNightStyle({ nightStars: v })}
                />
                <p className="text-[11px] text-zinc-400 px-1">
                  4つは自由に組み合わせられます。全部オフにすると、以前の夜の光に戻ります。「雲間の月」は、EXTERIORタブで雲をオフにしていると動きません。
                </p>
              </div>
            )}

            {state.environment.timeOfDay === 'evening' && (
              <div className="pt-2 border-t border-white/10 space-y-1.5">
                <h3 className="text-xs font-semibold text-zinc-200">夕方の雰囲気</h3>
                <div className="grid gap-1.5" role="radiogroup" aria-label="夕方の雰囲気">
                  {EVENING_STYLE_ORDER.map((id) => {
                    const style = EVENING_STYLES[id];
                    const colors = getEnvironmentPreset({ timeOfDay: 'evening', eveningStyle: id });
                    const active = (state.environment.eveningStyle ?? 'plain') === id;
                    return (
                      <button
                        key={id}
                        id={`evening-style-${id}`}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        onClick={() => onSelectEveningStyle(id)}
                        className={`flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#e5a93c]/16 border-[#e5a93c] text-white'
                            : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                        }`}
                      >
                        <span
                          className="w-5 h-5 rounded-md border border-white/20 shrink-0"
                          style={{
                            background: `linear-gradient(180deg, ${colors.skyTopColor} 0%, ${colors.skyHorizonColor} 100%)`,
                          }}
                        />
                        <span>
                          <span className="block text-xs font-semibold">{style.labelJa}</span>
                          <span className="block text-[11px] text-zinc-400">{style.description}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <p className="text-[11px] text-zinc-400 px-1">
                  切り替えると、太陽の強さ・色・向きは選んだ雰囲気の標準になります。カーテンは、手で変えていなければ一緒に変わります。
                </p>
              </div>
            )}

            <WeatherPanel
              timeOfDay={state.environment.timeOfDay}
              weather={state.weather}
              onUpdateWeather={onUpdateWeather}
              onTriggerThunder={onTriggerThunder}
            />

            <p className="text-[11px] text-zinc-400 px-1">
              演出トーン: {currentTodPreset.shadowDarknessNote}
            </p>

            <div className="pt-2 border-t border-white/10 space-y-1">
              <NumericSlider
                id="slider-sun-mult"
                label="窓から差し込む外光の強さ"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.environment.sunIntensityMultiplier}
                value={state.environment.sunIntensityMultiplier}
                min={0.2}
                max={2.0}
                step={0.05}
                onChange={(v) =>
                  onUpdateEnvironment({ sunIntensityMultiplier: v })
                }
              />
              <NumericSlider
                id="slider-fog-density"
                label="空気感・フォグ濃度"
                size="md"
                decimals={3}
                defaultValue={initial.environment.fogDensity}
                value={state.environment.fogDensity}
                min={0}
                max={0.05}
                step={0.002}
                onChange={(v) => onUpdateEnvironment({ fogDensity: v })}
              />
              <NumericSlider
                id="slider-win-reflection"
                label="窓ガラスの反射"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={initial.environment.windowReflection}
                value={state.environment.windowReflection}
                min={0.05}
                max={1.0}
                step={0.05}
                onChange={(v) => onUpdateEnvironment({ windowReflection: v })}
              />
            </div>
          </section>
        )}

        {activeTab === 'EXTERIOR' && (
          <ExteriorPanel
            environment={state.environment}
            exterior={state.exterior}
            treeModelName={
              assets.find((a) => a.id === (loadingSlots?.exteriorTree ?? slotReplacements.exteriorTree))?.name ?? null
            }
            onOpenTreeModels={() => {
              onChangeTab('ASSET MANAGER');
              requestAnimationFrame(() =>
                document.getElementById('slot-card-exteriorTree')?.scrollIntoView({ block: 'center' }),
              );
            }}
            onSelectTimeOfDay={onSelectTimeOfDay}
            onUpdateExterior={onUpdateExterior}
          />
        )}

        {activeTab === 'SKYBOX' && (
          <SkyboxPanel
            timeOfDay={state.environment.timeOfDay}
            skybox={state.skybox}
            assets={skyboxAssets}
            isLoading={isSkyboxLoading}
            loadError={skyboxError}
            onSelectTimeOfDay={onSelectTimeOfDay}
            onUpdateSkybox={onUpdateSkybox}
            onUploadFile={onUploadSkyboxFile}
            onLoadFromUrl={onLoadSkyboxUrl}
            onAssignAssetToTime={onAssignSkyboxToTime}
            onApplyAssetToAllTimes={onApplySkyboxToAllTimes}
            onRemoveAsset={onRemoveSkyboxAsset}
            onClearError={onClearSkyboxError}
          />
        )}

        {activeTab === 'ASSET MANAGER' && (
          <AssetManagerPanel
            assets={assets}
            placedInstances={placedInstances}
            slotReplacements={slotReplacements}
            selectedAssetId={selectedAssetId}
            selectedInstanceId={selectedInstanceId}
            isImporting={isImportingAsset}
            importError={assetImportError}
            importProgress={assetImportProgress}
            onImportFiles={onImportModelFiles}
            exteriorBuilding={resolveExteriorBuilding(state.exterior.building)}
            onUpdateExteriorBuilding={(patch) => onUpdateExterior({ building: patch })}
            treeSpeciesId={state.exterior.trees.selectedTreeId}
            onPickTreeSpecies={(sp) => {
              onReplaceSlot('exteriorTree', null);
              onUpdateExterior({ trees: { selectedTreeId: sp.id, leafColor: sp.defaultLeafColor } });
            }}
            isImportingTree={isImportingTree}
            treeImportError={treeImportError}
            onImportTreeFiles={onImportTreeFiles}
            onSelectAsset={onSelectAsset}
            onUpdateAssetMeta={onUpdateAssetMeta}
            onUpdateAssetMaterial={onUpdateAssetMaterial}
            onResetAssetMaterial={onResetAssetMaterial}
            onRemoveAsset={onRemoveAsset}
            onPlaceInstance={onPlaceInstance}
            onSelectInstance={onSelectInstance}
            onUpdateInstanceTransform={onUpdateInstanceTransform}
            onMoveInstanceOnShelf={onMoveInstanceOnShelf}
            onToggleInstanceVisibility={onToggleInstanceVisibility}
            onFocusInstance={onFocusInstance}
            onRemoveInstance={onRemoveInstance}
            onReplaceSlot={onReplaceSlot}
            loadingSlots={loadingSlots}
            slotHistory={slotHistory}
            slotAdjustments={slotAdjustments}
            onAdjustSlot={onAdjustSlot}
            candleFlameOffset={candleFlameOffset}
            candleSaucer={candleSaucer}
            onToggleCandleSaucer={onToggleCandleSaucer}
            onAdjustCandleFlame={onAdjustCandleFlame}
          />
        )}
      </div>
    </aside>
  );
};
