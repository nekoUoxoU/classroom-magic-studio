import React, { useEffect, useRef, useState } from 'react';
import type { LoadModelOptions } from '../three/loaders/modelLoaders';
import { Camera, Eye, EyeOff, PanelRightClose, PanelRightOpen, RectangleHorizontal } from 'lucide-react';
import { CAMERA_MODE_LABELS, TIME_OF_DAY_PRESETS } from '../studio/presets';
import type { MagicBurnRuntimeState } from '../studio/magicBurn';
import type {
  MagicExportConfig,
  MagicExportProgressState,
} from '../studio/magicExportTypes';
import type {
  AssetMaterialOverride,
  CameraBookmark,
  CameraMode,
  CameraPose,
  ImportedAssetMeta,
  MagicBurnAction,
  PlacedAssetInstance,
  SkyboxAssetMeta,
  CandleFlameOffset,
  SlotAdjustmentMap,
  SlotReplacementMap,
  StudioState,
} from '../studio/types';
import { SHORTCUT_HINTS } from '../studio/shortcuts';
import { StudioEngine } from '../three/StudioEngine';

export interface StudioEngineApi {
  setCameraMode: (mode: CameraMode, instant?: boolean) => void;
  goToBookmark: (bookmark: CameraBookmark) => void;
  getCurrentPose: () => CameraPose | null;
  captureSnapshot: () => string | null;
  triggerMagicAppear: () => void;
  triggerMagicBurnAction: (action: MagicBurnAction) => void;
  triggerMagicFlash: () => void;
  triggerThunder: () => boolean;
  /** Camera animation, recording and the held zoom keys (see StudioEngine). */
  animation: Pick<
    StudioEngine,
    | 'setAnimation'
    | 'playAnimation'
    | 'pauseAnimation'
    | 'seekAnimation'
    | 'exitAnimation'
    | 'setAnimationCursor'
    | 'setAnimationLoop'
    | 'getAnimationStatus'
    | 'fireAnimationCue'
    | 'getToggleState'
    | 'setViewFrame'
    | 'recordAnimation'
    | 'cancelRecording'
    | 'setZoomInput'
    | 'setWalkInput'
  >;
  playMagicBurn: () => void;
  pauseMagicBurn: () => void;
  replayMagicBurn: () => void;
  exportMagicAnimation: (
    config: MagicExportConfig,
    onProgress: (state: MagicExportProgressState) => void,
  ) => Promise<MagicExportProgressState>;
  cancelMagicExport: () => void;
  importModelFiles: (
    files: FileList | File[],
    options?: LoadModelOptions,
  ) => Promise<ImportedAssetMeta>;
  /** Whether this engine has the model in memory. */
  hasModel: (assetId: string) => boolean;
  updateAssetMaterial: (assetId: string, override: AssetMaterialOverride) => void;
  removeImportedAsset: (assetId: string) => void;
  focusOnInstance: (instanceId: string) => void;
  canDroop: (assetId: string) => boolean;
  focusOnPoster: (posterId: string) => void;
  loadSkyboxFile: (
    file: File,
  ) => Promise<{ meta: SkyboxAssetMeta; buffer: ArrayBuffer | null }>;
  loadSkyboxUrl: (
    url: string,
  ) => Promise<{ meta: SkyboxAssetMeta; buffer: ArrayBuffer }>;
  restoreSkyboxRecord: (
    meta: SkyboxAssetMeta,
    buffer: ArrayBuffer,
  ) => Promise<SkyboxAssetMeta>;
  removeSkyboxAsset: (assetId: string) => void;
}

interface StudioViewportProps {
  state: StudioState;
  placedInstances: PlacedAssetInstance[];
  slotReplacements: SlotReplacementMap;
  slotAdjustments?: SlotAdjustmentMap;
  candleFlameOffset?: CandleFlameOffset;
  candleSaucer?: boolean;
  isPanelOpen: boolean;
  onTogglePanel: () => void;
  onSelectCameraMode: (mode: CameraMode) => void;
  onUserCameraMove: () => void;
  onEngineReady: (api: StudioEngineApi) => void;
  onPaperImageError: (msg: string) => void;
  onMagicImageError: (msg: string) => void;
  onMagicBurnChange: (burnState: MagicBurnRuntimeState) => void;
  /** Panel along the bottom edge (the animation timeline); hides the hints there. */
  dock?: React.ReactNode;
  /** Phone layout: large icons on top, and the panel opens from the bar below. */
  mobile?: boolean;
  /** Phone only: everything but the picture is put away. */
  uiHidden?: boolean;
  onToggleUi?: () => void;
  /** Phone only: buttons over the picture. */
  mobileControls?: React.ReactNode;
}

const MOBILE_ICON =
  'pointer-events-auto flex h-11 w-11 items-center justify-center rounded-xl border disabled:opacity-40';

const WIDESCREEN_STORAGE_KEY = 'classroom-studio-lock-16-9';

function loadWidescreenLock(): boolean {
  try {
    return window.localStorage.getItem(WIDESCREEN_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

const CAMERA_MODES: CameraMode[] = ['overhead', 'angle', 'closeup', 'free'];

export const StudioViewport: React.FC<StudioViewportProps> = ({
  state,
  placedInstances,
  slotReplacements,
  slotAdjustments,
  candleFlameOffset,
  candleSaucer = true,
  isPanelOpen,
  onTogglePanel,
  onSelectCameraMode,
  onUserCameraMove,
  onEngineReady,
  onPaperImageError,
  onMagicImageError,
  onMagicBurnChange,
  dock,
  mobile = false,
  uiHidden = false,
  onToggleUi,
  mobileControls,
}) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<StudioEngine | null>(null);
  const initialStateRef = useRef<StudioState>(state);
  const callbacksRef = useRef({
    onUserCameraMove,
    onEngineReady,
    onPaperImageError,
    onMagicImageError,
    onMagicBurnChange,
  });
  callbacksRef.current = {
    onUserCameraMove,
    onEngineReady,
    onPaperImageError,
    onMagicImageError,
    onMagicBurnChange,
  };

  const [contextLost, setContextLost] = useState(false);
  const [mouseOrbit, setMouseOrbit] = useState(false);
  // Keeps the 3D view at 16:9 whatever the window size (black bars fill the rest).
  const [widescreen, setWidescreen] = useState(loadWidescreenLock);
  // With the timeline open, the recording's own frame decides the shape instead.
  const widescreenShown = widescreen && !dock;
  useEffect(() => {
    try {
      window.localStorage.setItem(WIDESCREEN_STORAGE_KEY, widescreen ? '1' : '0');
    } catch {
      // Private mode etc.: the button still works, it is just not remembered.
    }
  }, [widescreen]);

  // Mount WebGLRenderer & Three.js scene exactly once
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const engine = new StudioEngine(container, initialStateRef.current, {
      onCameraUserMove: () => callbacksRef.current.onUserCameraMove(),
      onPaperImageError: (msg) => callbacksRef.current.onPaperImageError(msg),
      onMagicImageError: (msg) => callbacksRef.current.onMagicImageError(msg),
      onMagicBurnChange: (burnState) =>
        callbacksRef.current.onMagicBurnChange(burnState),
      onContextLost: (lost) => setContextLost(lost),
      onMouseOrbitChange: (active) => setMouseOrbit(active),
    });

    engineRef.current = engine;
    (window as unknown as { __STUDIO_ENGINE__?: StudioEngine }).__STUDIO_ENGINE__ = engine;
    callbacksRef.current.onEngineReady({
      setCameraMode: (mode, instant) => engine.setCameraMode(mode, instant),
      goToBookmark: (bookmark) => engine.goToBookmark(bookmark),
      getCurrentPose: () => engine.getCurrentCameraPose(),
      captureSnapshot: () => engine.captureSnapshot(),
      triggerMagicAppear: () => engine.triggerMagicAppearAnimation(),
      triggerMagicBurnAction: (action) => engine.triggerMagicBurnAction(action),
      triggerMagicFlash: () => engine.triggerMagicFlash(),
      triggerThunder: () => engine.triggerThunderNow(),
      animation: engine,
      playMagicBurn: () => engine.playMagicBurn(),
      pauseMagicBurn: () => engine.pauseMagicBurn(),
      replayMagicBurn: () => engine.replayMagicBurn(),
      exportMagicAnimation: (config, onProgress) =>
        engine.exportMagicAnimation(config, onProgress),
      cancelMagicExport: () => engine.cancelMagicExport(),
      importModelFiles: (files, options) => engine.importModelFiles(files, options),
      hasModel: (assetId) => engine.hasModel(assetId),
      updateAssetMaterial: (assetId, override) =>
        engine.updateAssetMaterial(assetId, override),
      removeImportedAsset: (assetId) => engine.removeImportedAsset(assetId),
      focusOnInstance: (instanceId) => engine.focusOnInstance(instanceId),
      canDroop: (assetId) => engine.canDroop(assetId),
      focusOnPoster: (posterId) => engine.focusOnPoster(posterId),
      loadSkyboxFile: (file) => engine.loadSkyboxFile(file),
      loadSkyboxUrl: (url) => engine.loadSkyboxUrl(url),
      restoreSkyboxRecord: (meta, buffer) =>
        engine.restoreSkyboxRecord(meta, buffer),
      removeSkyboxAsset: (assetId) => engine.removeSkyboxAsset(assetId),
    });

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Push React state updates to StudioEngine without recreating the canvas
  useEffect(() => {
    engineRef.current?.applyState(state);
  }, [state]);

  useEffect(() => {
    engineRef.current?.syncPlacedInstances(placedInstances);
  }, [placedInstances]);

  useEffect(() => {
    engineRef.current?.syncSlotReplacements(slotReplacements);
    // Re-apply tweaks after a replacement so new copies get them too.
    if (slotAdjustments) engineRef.current?.syncSlotAdjustments(slotAdjustments);
  }, [slotReplacements]);

  useEffect(() => {
    engineRef.current?.syncCandleFlameOffset(candleFlameOffset);
  }, [candleFlameOffset]);

  useEffect(() => {
    engineRef.current?.syncCandleSaucer(candleSaucer);
  }, [candleSaucer]);

  useEffect(() => {
    if (slotAdjustments) engineRef.current?.syncSlotAdjustments(slotAdjustments);
  }, [slotAdjustments]);

  // Trigger resize when panel collapses/expands
  useEffect(() => {
    const t = window.setTimeout(() => {
      engineRef.current?.handleResize();
    }, 50);
    return () => window.clearTimeout(t);
  }, [isPanelOpen]);

  const handleCaptureFrame = () => {
    const dataUrl = engineRef.current?.captureSnapshot();
    if (!dataUrl) return;
    const link = document.createElement('a');
    link.href = dataUrl;
    link.download = `classroom-studio-${state.environment.timeOfDay}-${state.camera.mode}.png`;
    link.click();
  };

  const todPreset = TIME_OF_DAY_PRESETS[state.environment.timeOfDay];

  return (
    <div className={`relative flex-1 min-w-0 h-full overflow-hidden [container-type:size] ${
        widescreenShown ? 'bg-black' : 'bg-[#090b0f]'
      }`}
    >
      {/* Isolated WebGL Mount Container */}
      <div
        ref={mountRef}
        className={`absolute cursor-grab active:cursor-grabbing ${
          widescreenShown
            ? 'top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 aspect-video w-[min(100cqw,calc(100cqh*16/9))]'
            : 'inset-0 w-full h-full'
        }`}
        aria-label="3D教室スタジオ ビューポート"
      />

      {contextLost && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#0b0d10]/95 p-6 text-center">
          <div className="max-w-sm border border-white/10 bg-[#13161d] p-6 rounded-lg">
            <p className="text-sm font-semibold text-zinc-100">
              WebGLコンテキストが中断されました
            </p>
            <p className="mt-2 text-xs text-zinc-400">
              ブラウザの描画リソース復旧を待機しています。復旧しない場合はページを再読み込みしてください。
            </p>
          </div>
        </div>
      )}

      {mobile && !dock && (
        <div className="mobile-top pointer-events-none absolute z-10 flex gap-2">
          {!uiHidden && (
            <>
              <button
                type="button"
                onClick={handleCaptureFrame}
                aria-label="静止画撮影"
                className={`${MOBILE_ICON} border-white/10 bg-[#10131a]/88 text-zinc-100`}
              >
                <Camera className="h-5 w-5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setWidescreen((v) => !v)}
                aria-pressed={widescreen}
                aria-label="画面を16:9に固定"
                className={`${MOBILE_ICON} text-[13px] font-semibold ${
                  widescreen
                    ? 'border-[#e5a93c] bg-[#e5a93c] text-zinc-950'
                    : 'border-white/10 bg-[#10131a]/88 text-zinc-100'
                }`}
              >
                16:9
              </button>
            </>
          )}
          <button
            type="button"
            id="mobile-hide-ui"
            onClick={onToggleUi}
            aria-pressed={uiHidden}
            aria-label={uiHidden ? 'ボタンを表示' : 'ボタンを隠す'}
            className={`${MOBILE_ICON} ml-auto border-white/10 text-zinc-100 ${
              uiHidden ? 'bg-[#10131a]/45 opacity-70' : 'bg-[#10131a]/88'
            }`}
          >
            {uiHidden ? (
              <Eye className="h-5 w-5" aria-hidden="true" />
            ) : (
              <EyeOff className="h-5 w-5" aria-hidden="true" />
            )}
          </button>
        </div>
      )}
      {mobile && !uiHidden && mobileControls}

      {/* Top Overlay Header Bar (solid/rgba surface, zero backdrop-blur) */}
      {!mobile && (
      <header className="pointer-events-none absolute top-0 left-0 right-0 z-10 flex items-center justify-between gap-3 px-4 py-3">
        <div className="pointer-events-auto flex items-center gap-4 bg-[#10131a]/92 border border-white/10 rounded-lg px-3.5 py-2">
          <h1 className="text-sm font-bold tracking-wider text-zinc-100 whitespace-nowrap shrink-0">
            CLASSROOM STUDIO
          </h1>
          <span className="hidden sm:inline text-xs text-zinc-400 whitespace-nowrap shrink-0 font-mono-tabular">
            {todPreset.labelJa} {todPreset.timeHint} · FOV {state.camera.fov}°
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2 shrink-0">
          {/* Quick Camera Mode Switcher */}
          <nav
            aria-label="撮影カメラモード"
            className="hidden md:flex items-center gap-1 bg-[#10131a]/92 border border-white/10 rounded-lg p-1"
          >
            {CAMERA_MODES.map((mode) => {
              const active = state.camera.mode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  onClick={() => onSelectCameraMode(mode)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#e5a93c] text-zinc-950 font-semibold'
                      : 'text-zinc-300 hover:text-white hover:bg-white/8'
                  }`}
                >
                  {CAMERA_MODE_LABELS[mode].labelJa}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleCaptureFrame}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-100 bg-[#10131a]/92 border border-white/10 rounded-lg hover:bg-[#1c212c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="現在のアングルを静止画として書き出し"
          >
            <Camera className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span className="hidden sm:inline">静止画撮影</span>
          </button>

          <button
            type="button"
            id="widescreen-lock"
            onClick={() => setWidescreen((v) => !v)}
            aria-pressed={widescreen}
            disabled={Boolean(dock)}
            aria-label="画面を16:9に固定"
            className={`flex items-center gap-1.5 px-3 py-2 text-xs font-medium border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 ${
              widescreen
                ? 'bg-[#e5a93c] text-zinc-950 border-[#e5a93c]'
                : 'text-zinc-100 bg-[#10131a]/92 border-white/10 hover:bg-[#1c212c]'
            }`}
            title={
              dock
                ? 'カメラ動画の表示中は、録画の枠の形で表示します'
                : widescreen
                ? '16:9の固定を解除して、画面いっぱいに表示'
                : '3D画面を常に16:9に固定（静止画も16:9になります）'
            }
          >
            <RectangleHorizontal
              className={`w-3.5 h-3.5 ${widescreen ? '' : 'text-[#e5a93c]'}`}
              aria-hidden="true"
            />
            <span>16:9</span>
          </button>

          <button
            type="button"
            onClick={onTogglePanel}
            aria-expanded={isPanelOpen}
            aria-label={isPanelOpen ? '設定パネルを閉じる' : '設定パネルを開く'}
            className="flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-100 bg-[#10131a]/92 border border-white/10 rounded-lg hover:bg-[#1c212c] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {isPanelOpen ? (
              <PanelRightClose className="w-4 h-4 text-zinc-300" aria-hidden="true" />
            ) : (
              <PanelRightOpen className="w-4 h-4 text-[#e5a93c]" aria-hidden="true" />
            )}
            <span className="hidden lg:inline">
              {isPanelOpen ? 'パネルを隠す' : '設定を開く'}
            </span>
          </button>
        </div>
      </header>
      )}

      {/* Bottom-Left Subtle Camera Control Legend (desktop) */}
      <div
        className={`pointer-events-none absolute bottom-3 left-4 z-10 hidden ${dock || mobile ? '' : 'sm:flex'} items-center gap-2 bg-[#10131a]/88 border border-white/8 rounded-md px-3 py-1.5 text-[11px] text-zinc-300`}
      >
        {(mouseOrbit
          ? ['マウス移動: 回転', 'スクロール: ズーム', '右クリック / Esc: 終了']
          : [
              '左ドラッグ: 回転',
              'スクロール: ズーム',
              '右ドラッグ: 平行移動',
              '右クリック: ボタンを押さずに回転',
            ]
        ).map((label, i) => (
          <React.Fragment key={label}>
            {i > 0 && (
              <span aria-hidden="true" className="text-zinc-600">
                ·
              </span>
            )}
            <span>{label}</span>
          </React.Fragment>
        ))}
      </div>

      {/* Keyboard shortcuts (desktop) */}
      {!dock && !mobile && (
        <ul className="pointer-events-none absolute bottom-12 left-4 z-10 hidden md:flex items-center gap-3 bg-[#10131a]/88 border border-white/8 rounded-md px-3 py-1.5 text-[11px] text-zinc-300">
          {SHORTCUT_HINTS.map((h) => (
            <li key={h.keys} className="flex items-center gap-1.5 whitespace-nowrap">
              <kbd className="rounded border border-white/15 bg-white/8 px-1 font-mono text-[10px] text-zinc-100">
                {h.keys}
              </kbd>
              {h.label}
            </li>
          ))}
        </ul>
      )}

      {/* Performance meter (frames per second); tap to hide / show */}
      {!dock && !mobile && <PerfMeter engineRef={engineRef} />}
      {dock}
    </div>
  );
};

/** Small frame-rate readout in the bottom-right corner (never part of any export). */
const PerfMeter: React.FC<{ engineRef: React.RefObject<StudioEngine | null> }> = ({ engineRef }) => {
  const [stats, setStats] = useState<{
    fps: number;
    frameMs: number;
    renderScale: number;
    lightweight: boolean;
  } | null>(null);
  const [shown, setShown] = useState(true);
  useEffect(() => {
    const id = window.setInterval(() => {
      const s = engineRef.current?.getPerfStats();
      if (s && s.fps > 0) setStats(s);
    }, 500);
    return () => window.clearInterval(id);
  }, [engineRef]);
  return (
    <button
      type="button"
      id="perf-meter"
      title="描画速度と描画解像度（クリックで表示切替）。解像度は魔法陣の演出中に負荷が高いときだけ下がります（軽量化オン時）"
      onClick={() => setShown((v) => !v)}
      className={`absolute bottom-3 right-4 z-10 hidden md:block rounded-md border border-white/8 bg-[#10131a]/88 px-2.5 py-1 font-mono text-[11px] text-zinc-300 cursor-pointer ${
        shown ? '' : 'opacity-40'
      }`}
    >
      {shown
        ? stats
          ? `${stats.fps.toFixed(0)} FPS · ${stats.frameMs.toFixed(1)} ms · ${
              stats.lightweight ? `解像度 ${Math.round(stats.renderScale * 100)}%` : '軽量化オフ'
            }`
          : '-- FPS'
        : 'FPS'}
    </button>
  );
};
