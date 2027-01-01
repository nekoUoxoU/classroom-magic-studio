import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { splitModelSelection, type ModelUnitMode } from './studio/modelFiles';
import type { ModelLoadProgress } from './three/loaders/modelLoaders';
import { StudioInspector } from './components/StudioInspector';
import { MobileEffects, MobileNav } from './components/MobileControls';
import { TouchUiContext, readMobileLayout, useMobileLayout } from './components/useMobileLayout';
import {
  CameraAnimationDock,
  DOCK_HEIGHT_PX,
  type AnimationStatus,
} from './components/CameraAnimationDock';
import { CameraAnimationPanel } from './components/CameraAnimationPanel';
import { aspectOf, type OutputShape, type RecordSectionProps } from './components/RecordSection';
import { CameraAiSection } from './components/CameraAiSection';
import { useCameraAi } from './components/useCameraAi';
import { RouteSceneSection } from './components/RouteSceneSection';
import { useRouteScene } from './components/useRouteScene';
import {
  captureRouteModels,
  findRouteModels,
  placeRouteModels,
  sameRouteModels,
  withRouteTweaks,
  type RouteModels,
  type RouteSlotModel,
} from './studio/routeModels';
import { useCameraAnimations } from './components/useCameraAnimations';
import { useStudioShortcuts } from './components/useStudioShortcuts';
import {
  CUE_LABELS,
  createKey,
  createSampleAnimation,
  newAnimationId,
  normalizeAnimation,
  reframeKey,
  roundTime,
  sampleZoom,
  timeForNewKey,
  type CueKind,
} from './studio/cameraAnimation';
import { computeRitualFramingOffset } from './studio/ritualProps';
import { prepareLazyParts } from './studio/lazyParts';
import type { ShortcutAction } from './studio/shortcuts';
import { type StudioEngineApi, StudioViewport } from './components/StudioViewport';
import {
  DEFAULT_MATERIAL_OVERRIDE,
  resolveCandleFlameOffset,
  resolveSlotAdjustment,
  DEFAULT_SLOT_REPLACEMENTS,
  clampMaterialOverride,
  clampTransform,
  clearAssetFromReplacements,
  createPlacedInstance,
  createRearShelfInstance,
  DEFAULT_DROOP_DEG,
  DEFAULT_FLOWER_LIGHT,
  isOnRearShelf,
  moveToRearShelfX,
} from './studio/assets';
import {
  activeSlotAdjustments,
  addToHistory,
  candleSaucerFor,
  emptyModelChoice,
  flameOffsetFor,
  loadModelChoice,
  sanitizeModelChoice,
  saveModelChoice,
  slotAdjustmentFor,
  tweakKey,
  type ModelTweaks,
  type SlotModelHistory,
} from './studio/modelChoice';
import {
  deleteModel,
  filePathOf,
  loadModelFiles,
  loadModelMetas,
  saveModel,
  updateModelMeta,
} from './studio/modelLibraryStorage';
import { loadIntoHost } from './studio/modelLoads';
import {
  DEFAULT_BOOKMARKS,
  DEFAULT_STUDIO_STATE,
  TIME_OF_DAY_PRESETS,
  computeCameraPoseForMode,
  createCameraBookmark,
} from './studio/presets';
import { patchWeather, type ThunderSettings, type WeatherType } from './studio/weather';
import type { MakaiSkyPatch } from './studio/makaiSky';
import { curtainsForEnvironment } from './studio/cinematic';
import { weatherForEnvironment } from './studio/midnight';
import { getRitualOffset } from './studio/ritualPlacement';
import {
  applyQualityPresetPatch,
  clampLightingPatch,
  getMorningStyleLightingPatch,
  getNightStyleLightingPatch,
  getTimeOfDayLightingPatch,
} from './studio/lighting';
import {
  clampExteriorSettings,
  getTimeOfDayExteriorPatch,
} from './studio/exterior';
import { clampMagicSettings } from './studio/magic';
import {
  type MagicBurnRuntimeState,
  createInitialMagicBurnRuntime,
} from './studio/magicBurn';
import {
  INITIAL_MAGIC_EXPORT_PROGRESS,
  type MagicExportConfig,
  type MagicExportProgressState,
} from './studio/magicExportTypes';
import { CANDLE_COUNT, clampCandleSettings } from './studio/candles';
import {
  type CandleSequencePlan,
  type CandleSequenceSettings,
  type CandleSequenceStatus,
  DEFAULT_CANDLE_SEQUENCE_SETTINGS,
  applySequenceStepsToIndividualLit,
  buildCandleSequencePlan,
  clampCandleSequenceSettings,
  collectDueSequenceSteps,
  resolveSequenceTargetIndices,
} from './studio/candleSequence';
import type { CandleSequencePlaybackState } from './components/CandleSequencePanel';
import { clampSchoolPropsSettings } from './studio/schoolProps';
import { loadSavedPosterSettings, savePosterSettings } from './studio/posters/settings';
import {
  clampCurtainWindSettings,
  clampWindowSettings,
} from './studio/windAndWindow';
import {
  assignSkyboxToAllTimes,
  clampSkyboxSettings,
  removeAssetFromTimeSlots,
  resolveActiveSkyboxAssetId,
} from './studio/skybox';
import {
  deleteSkyboxRecordFromDb,
  loadAllSkyboxRecordsFromDb,
  loadSavedSkyboxSettings,
  saveSkyboxRecordToDb,
  saveSkyboxSettings,
} from './studio/skyboxStorage';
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
  ReplacementSlot,
  CandleFlameOffset,
  SlotAdjustment,
  SchoolPropsSettings,
  SkyboxAssetMeta,
  SkyboxSettings,
  SlotReplacementMap,
  StudioState,
  EveningStyle,
  MidnightStyle,
  MorningSwitches,
  NightSwitches,
  TimeOfDay,
  WindowSettings,
} from './studio/types';

const BOOKMARKS_STORAGE_KEY = 'classroom-studio-camera-bookmarks-v1';

function loadSavedBookmarks(): CameraBookmark[] {
  try {
    const raw = window.localStorage.getItem(BOOKMARKS_STORAGE_KEY);
    if (!raw) return DEFAULT_BOOKMARKS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_BOOKMARKS;
    return parsed;
  } catch {
    return DEFAULT_BOOKMARKS;
  }
}

/** Height of the phone's effect buttons above the timeline (px). */
const MOBILE_CAPTURE_ROOM_PX = 128;

export default function App() {
  const [state, setState] = useState<StudioState>(() => ({
    ...DEFAULT_STUDIO_STATE,
    skybox: loadSavedSkyboxSettings(),
    posters: loadSavedPosterSettings(),
  }));
  const [activeTab, setActiveTab] = useState<InspectorTab>('CAMERA');
  const mobileLayout = useMobileLayout();
  const mobile = mobileLayout !== null;
  const [isPanelOpen, setIsPanelOpen] = useState(() => readMobileLayout() === null);
  /** Phone: only the picture (and a button to come back). */
  const [uiHidden, setUiHidden] = useState(false);
  const [bookmarks, setBookmarks] = useState<CameraBookmark[]>(() =>
    loadSavedBookmarks(),
  );
  const [notice, setNotice] = useState<string | null>(null);

  // Asset Manager state
  const [assets, setAssets] = useState<ImportedAssetMeta[]>([]);
  const [placedInstances, setPlacedInstances] = useState<PlacedAssetInstance[]>([]);
  const [slotReplacements, setSlotReplacements] = useState<SlotReplacementMap>(
    DEFAULT_SLOT_REPLACEMENTS,
  );
  const [selectedAssetId, setSelectedAssetId] = useState<string | null>(null);
  const [selectedInstanceId, setSelectedInstanceId] = useState<string | null>(null);
  const [isImportingAsset, setIsImportingAsset] = useState(false);
  const [assetImportError, setAssetImportError] = useState<string | null>(null);
  const [assetImportProgress, setAssetImportProgress] = useState<ModelLoadProgress | null>(null);

  const [isImportingTree, setIsImportingTree] = useState(false);
  const [treeImportError, setTreeImportError] = useState<string | null>(null);

  // Skybox & HDRI state
  const [skyboxAssets, setSkyboxAssets] = useState<SkyboxAssetMeta[]>([]);
  const [isSkyboxLoading, setIsSkyboxLoading] = useState(false);
  const [skyboxError, setSkyboxError] = useState<string | null>(null);

  // Candle timing sequence state
  const [candleSequenceSettings, setCandleSequenceSettings] =
    useState<CandleSequenceSettings>(DEFAULT_CANDLE_SEQUENCE_SETTINGS);
  const [candleSequencePlayback, setCandleSequencePlayback] =
    useState<CandleSequencePlaybackState>({
      status: 'idle',
      plan: null,
      executedCount: 0,
      elapsedMs: 0,
      totalDurationMs: 0,
    });
  const [magicBurnRuntime, setMagicBurnRuntime] =
    useState<MagicBurnRuntimeState>(() => createInitialMagicBurnRuntime());

  const engineApiRef = useRef<StudioEngineApi | null>(null);

  // Posters are kept in localStorage (layout only; uploaded pictures live in IndexedDB).
  const postersSaveRef = useRef(state.posters);
  useEffect(() => {
    if (postersSaveRef.current === state.posters) return;
    postersSaveRef.current = state.posters;
    if (state.posters) savePosterSettings(state.posters);
  }, [state.posters]);
  const candleLitRef = useRef(state.candles.individualLit);
  candleLitRef.current = state.candles.individualLit;

  const seqTimerRef = useRef<number | null>(null);
  const seqRunIdRef = useRef(0);
  const seqRuntimeRef = useRef<{
    plan: CandleSequencePlan;
    executedCount: number;
    accumulatedMs: number;
    resumeTimestampMs: number;
    status: CandleSequenceStatus;
  } | null>(null);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        BOOKMARKS_STORAGE_KEY,
        JSON.stringify(bookmarks),
      );
    } catch {
      // Ignore storage quota errors cleanly
    }
  }, [bookmarks]);

  useEffect(() => {
    saveSkyboxSettings(state.skybox);
  }, [state.skybox]);

  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(t);
  }, [notice]);

  const clearSequenceTimer = useCallback(() => {
    if (seqTimerRef.current !== null) {
      window.clearTimeout(seqTimerRef.current);
      seqTimerRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      seqRunIdRef.current += 1;
      clearSequenceTimer();
    };
  }, [clearSequenceTimer]);

  const handleStopCandleSequence = useCallback(() => {
    seqRunIdRef.current += 1;
    clearSequenceTimer();
    seqRuntimeRef.current = null;
    setCandleSequencePlayback({
      status: 'idle',
      plan: null,
      executedCount: 0,
      elapsedMs: 0,
      totalDurationMs: 0,
    });
  }, [clearSequenceTimer]);

  const runSequenceTick = useCallback(
    (runId: number) => {
      if (seqRunIdRef.current !== runId) return;
      const rt = seqRuntimeRef.current;
      if (!rt || rt.status !== 'playing') return;

      const elapsedMs =
        rt.accumulatedMs + Math.max(0, performance.now() - rt.resumeTimestampMs);
      const { dueSteps, nextExecutedCount, completed } = collectDueSequenceSteps(
        rt.plan,
        rt.executedCount,
        elapsedMs,
      );

      if (dueSteps.length > 0) {
        rt.executedCount = nextExecutedCount;
        setState((prev) => ({
          ...prev,
          candles: clampCandleSettings(prev.candles, {
            individualLit: applySequenceStepsToIndividualLit(
              prev.candles.individualLit,
              dueSteps,
            ),
          }),
        }));
      }

      if (completed) {
        rt.status = 'completed';
        clearSequenceTimer();
        setCandleSequencePlayback({
          status: 'completed',
          plan: rt.plan,
          executedCount: nextExecutedCount,
          elapsedMs: rt.plan.totalDurationMs,
          totalDurationMs: rt.plan.totalDurationMs,
        });
        return;
      }

      setCandleSequencePlayback({
        status: 'playing',
        plan: rt.plan,
        executedCount: nextExecutedCount,
        elapsedMs: Math.min(elapsedMs, rt.plan.totalDurationMs),
        totalDurationMs: rt.plan.totalDurationMs,
      });

      const nextStep = rt.plan.steps[nextExecutedCount];
      const remainingToNext = nextStep
        ? Math.max(0, nextStep.triggerAtMs - elapsedMs)
        : 40;
      const tickDelayMs = Math.min(45, Math.max(12, Math.ceil(remainingToNext)));
      seqTimerRef.current = window.setTimeout(() => {
        runSequenceTick(runId);
      }, tickDelayMs);
    },
    [clearSequenceTimer],
  );

  const startCandleSequence = useCallback(
    (replayFromStart: boolean) => {
      seqRunIdRef.current += 1;
      const runId = seqRunIdRef.current;
      clearSequenceTimer();

      const targetIndices = resolveSequenceTargetIndices(
        candleSequenceSettings,
        CANDLE_COUNT,
      );
      if (targetIndices.length === 0) {
        seqRuntimeRef.current = null;
        setCandleSequencePlayback({
          status: 'idle',
          plan: null,
          executedCount: 0,
          elapsedMs: 0,
          totalDurationMs: 0,
        });
        return;
      }

      const targetLit = candleSequenceSettings.action === 'ignite';
      const currentLit = candleLitRef.current;
      const allAlreadyInTargetState = targetIndices.every(
        (idx) => currentLit[idx] === targetLit,
      );
      const needsReset = replayFromStart || allAlreadyInTargetState;

      if (needsReset) {
        const resetLit: [boolean, boolean, boolean, boolean] = [
          ...currentLit,
        ] as [boolean, boolean, boolean, boolean];
        for (const idx of targetIndices) {
          resetLit[idx] = !targetLit;
        }
        setState((prev) => ({
          ...prev,
          candles: clampCandleSettings(prev.candles, {
            individualLit: resetLit,
          }),
        }));
      }

      const plan = buildCandleSequencePlan(candleSequenceSettings, {
        candleCount: CANDLE_COUNT,
        minInitialOffsetMs: needsReset ? 140 : 0,
      });

      if (plan.steps.length === 0) {
        seqRuntimeRef.current = null;
        return;
      }

      seqRuntimeRef.current = {
        plan,
        executedCount: 0,
        accumulatedMs: 0,
        resumeTimestampMs: performance.now(),
        status: 'playing',
      };

      // Defer tick to next event loop turn when a state reset happened so React commits the starting state cleanly
      if (needsReset) {
        setCandleSequencePlayback({
          status: 'playing',
          plan,
          executedCount: 0,
          elapsedMs: 0,
          totalDurationMs: plan.totalDurationMs,
        });
        seqTimerRef.current = window.setTimeout(() => {
          runSequenceTick(runId);
        }, 30);
      } else {
        runSequenceTick(runId);
      }
    },
    [candleSequenceSettings, clearSequenceTimer, runSequenceTick],
  );

  const handlePauseCandleSequence = useCallback(() => {
    const rt = seqRuntimeRef.current;
    if (!rt || rt.status !== 'playing') return;
    rt.accumulatedMs += Math.max(0, performance.now() - rt.resumeTimestampMs);
    rt.status = 'paused';
    seqRunIdRef.current += 1;
    clearSequenceTimer();
    setCandleSequencePlayback({
      status: 'paused',
      plan: rt.plan,
      executedCount: rt.executedCount,
      elapsedMs: Math.min(rt.accumulatedMs, rt.plan.totalDurationMs),
      totalDurationMs: rt.plan.totalDurationMs,
    });
  }, [clearSequenceTimer]);

  const handleResumeCandleSequence = useCallback(() => {
    const rt = seqRuntimeRef.current;
    if (!rt || rt.status !== 'paused') return;
    seqRunIdRef.current += 1;
    const runId = seqRunIdRef.current;
    rt.resumeTimestampMs = performance.now();
    rt.status = 'playing';
    runSequenceTick(runId);
  }, [runSequenceTick]);

  const handleUpdateCandleSequence = useCallback(
    (patch: Partial<CandleSequenceSettings>) => {
      if (
        seqRuntimeRef.current &&
        (seqRuntimeRef.current.status === 'playing' ||
          seqRuntimeRef.current.status === 'paused')
      ) {
        handleStopCandleSequence();
      }
      setCandleSequenceSettings((prev) =>
        clampCandleSequenceSettings(prev, patch),
      );
    },
    [handleStopCandleSequence],
  );

  const handleEngineReady = useCallback((api: StudioEngineApi) => {
    if (engineApiRef.current) setEngineRestarts((n) => n + 1);
    engineApiRef.current = api;
    setEngineReady(true);
    void loadAllSkyboxRecordsFromDb().then(async (records) => {
      if (records.length === 0) return;
      const restoredMetas: SkyboxAssetMeta[] = [];
      for (const rec of records) {
        try {
          const meta = await api.restoreSkyboxRecord(rec.meta, rec.buffer);
          restoredMetas.push(meta);
        } catch {
          // Skip corrupted cached asset without breaking app startup
        }
      }
      if (restoredMetas.length > 0) {
        setSkyboxAssets(restoredMetas);
      }
    });
  }, []);

  const handleSelectCameraMode = useCallback((mode: CameraMode) => {
    setState((prev) => ({
      ...prev,
      camera: {
        ...prev.camera,
        mode,
        activeBookmarkId: null,
      },
    }));
    engineApiRef.current?.setCameraMode(mode, false);
  }, []);

  const handleUserCameraMove = useCallback(() => {
    setState((prev) => {
      if (prev.camera.mode === 'free' && prev.camera.activeBookmarkId === null) {
        return prev;
      }
      return {
        ...prev,
        camera: {
          ...prev.camera,
          mode: 'free',
          activeBookmarkId: null,
        },
      };
    });
  }, []);

  const handleSaveBookmark = useCallback(
    (name: string) => {
      const pose =
        engineApiRef.current?.getCurrentPose() ??
        computeCameraPoseForMode(
          state.camera.mode,
          state.camera.fov,
          getRitualOffset(state.scene),
        );
      const bm = createCameraBookmark(name, pose, bookmarks.length);
      setBookmarks((prev) => [bm, ...prev]);
      setState((prev) => ({
        ...prev,
        camera: {
          ...prev.camera,
          activeBookmarkId: bm.id,
        },
      }));
    },
    [bookmarks.length, state.camera.fov, state.camera.mode, state.scene],
  );

  const handleRecallBookmark = useCallback((bookmark: CameraBookmark) => {
    setState((prev) => ({
      ...prev,
      camera: {
        ...prev.camera,
        fov: bookmark.fov,
        mode: 'free',
        activeBookmarkId: bookmark.id,
      },
    }));
    engineApiRef.current?.goToBookmark(bookmark);
  }, []);

  const handleDeleteBookmark = useCallback((id: string) => {
    setBookmarks((prev) => prev.filter((b) => b.id !== id));
    setState((prev) => ({
      ...prev,
      camera: {
        ...prev.camera,
        activeBookmarkId:
          prev.camera.activeBookmarkId === id ? null : prev.camera.activeBookmarkId,
      },
    }));
  }, []);

  const handleSelectTimeOfDay = useCallback((tod: TimeOfDay) => {
    const preset = TIME_OF_DAY_PRESETS[tod];
    setState((prev) => ({
      ...prev,
      scene: curtainsForEnvironment(prev.scene, prev.environment, { ...prev.environment, timeOfDay: tod }),
      lighting: clampLightingPatch(
        prev.lighting,
        getTimeOfDayLightingPatch({ ...prev.environment, timeOfDay: tod }),
      ),
      environment: {
        ...prev.environment,
        timeOfDay: tod,
        fogDensity: preset.fogDensity,
      },
      exterior: getTimeOfDayExteriorPatch(tod, prev.exterior),
      weather: weatherForEnvironment(prev.weather, prev.environment, { ...prev.environment, timeOfDay: tod }),
    }));
  }, []);

  /** Switches of 朝の雰囲気, with the sun sliders each of them sets. */
  const handleUpdateMorningStyle = useCallback(
    (patch: MorningSwitches) => {
      setState((prev) => {
        const environment = { ...prev.environment, ...patch };
        return {
          ...prev,
          environment,
          lighting:
            environment.timeOfDay === 'morning'
              ? clampLightingPatch(prev.lighting, getMorningStyleLightingPatch(environment, patch))
              : prev.lighting,
        };
      });
    },
    [],
  );

  /** Switches of 夜の雰囲気, with the light each of them sets. */
  const handleUpdateNightStyle = useCallback((patch: NightSwitches) => {
    setState((prev) => {
      const environment = { ...prev.environment, ...patch };
      return {
        ...prev,
        environment,
        lighting:
          environment.timeOfDay === 'night'
            ? clampLightingPatch(prev.lighting, getNightStyleLightingPatch(prev.environment, environment, patch))
            : prev.lighting,
      };
    });
  }, []);

  /** 夕方の雰囲気, with the curtains and sun sliders it sets. */
  const handleSelectEveningStyle = useCallback((eveningStyle: EveningStyle) => {
    setState((prev) => {
      const environment = { ...prev.environment, eveningStyle };
      return {
        ...prev,
        environment,
        scene: curtainsForEnvironment(prev.scene, prev.environment, environment),
        lighting:
          environment.timeOfDay === 'evening'
            ? clampLightingPatch(prev.lighting, getTimeOfDayLightingPatch(environment))
            : prev.lighting,
      };
    });
  }, []);

  /** 深夜の雰囲気, with the curtains, sun sliders and weather it sets. */
  const handleSelectMidnightStyle = useCallback((midnightStyle: MidnightStyle) => {
    setState((prev) => {
      const environment = { ...prev.environment, midnightStyle };
      return {
        ...prev,
        environment,
        scene: curtainsForEnvironment(prev.scene, prev.environment, environment),
        lighting:
          environment.timeOfDay === 'midnight'
            ? clampLightingPatch(prev.lighting, getTimeOfDayLightingPatch(environment))
            : prev.lighting,
        weather: weatherForEnvironment(prev.weather, prev.environment, environment),
      };
    });
  }, []);

  const handleUpdateExterior = useCallback(
    (patch: {
      sky?: Partial<ExteriorSkySettings>;
      trees?: Partial<ExteriorTreeSettings>;
      wind?: Partial<ExteriorWindSettings>;
      atmosphere?: Partial<ExteriorAtmosphereSettings>;
      building?: Partial<ExteriorBuildingSettings>;
      mountains?: Partial<ExteriorMountainSettings>;
      makai?: MakaiSkyPatch;
    }) => {
      setState((prev) => {
        const nextExterior = clampExteriorSettings(prev.exterior, patch);
        return {
          ...prev,
          exterior: nextExterior,
          environment:
            patch.atmosphere?.hazeStrength !== undefined
              ? { ...prev.environment, fogDensity: nextExterior.atmosphere.hazeStrength }
              : prev.environment,
        };
      });
    },
    [],
  );

  const handleUpdateSkybox = useCallback((patch: Partial<SkyboxSettings>) => {
    setState((prev) => ({
      ...prev,
      skybox: clampSkyboxSettings(prev.skybox, patch),
    }));
  }, []);

  const handleUploadSkyboxFile = useCallback(
    async (file: File) => {
      const api = engineApiRef.current;
      if (!api) return;
      setIsSkyboxLoading(true);
      setSkyboxError(null);
      try {
        const { meta, buffer } = await api.loadSkyboxFile(file);
        if (buffer) {
          void saveSkyboxRecordToDb(meta, buffer);
        }
        setSkyboxAssets((prev) => [meta, ...prev]);
        setState((prev) => ({
          ...prev,
          skybox: clampSkyboxSettings(prev.skybox, {
            backgroundMode: 'skybox',
            timeOfDayAssets: {
              ...prev.skybox.timeOfDayAssets,
              [prev.environment.timeOfDay]: meta.id,
            },
          }),
        }));
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? `${err.message}（現在の背景は維持されています）`
            : 'Skyboxの読み込みに失敗しました（現在の背景は維持されています）。';
        setSkyboxError(msg);
      } finally {
        setIsSkyboxLoading(false);
      }
    },
    [],
  );

  const handleLoadSkyboxUrl = useCallback(async (url: string) => {
    const api = engineApiRef.current;
    if (!api) return;
    setIsSkyboxLoading(true);
    setSkyboxError(null);
    try {
      const { meta, buffer } = await api.loadSkyboxUrl(url);
      void saveSkyboxRecordToDb(meta, buffer);
      setSkyboxAssets((prev) => [meta, ...prev]);
      setState((prev) => ({
        ...prev,
        skybox: clampSkyboxSettings(prev.skybox, {
          backgroundMode: 'skybox',
          timeOfDayAssets: {
            ...prev.skybox.timeOfDayAssets,
            [prev.environment.timeOfDay]: meta.id,
          },
        }),
      }));
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'URLからのSkybox読み込みに失敗しました（現在の背景は維持されています）。';
      setSkyboxError(msg);
    } finally {
      setIsSkyboxLoading(false);
    }
  }, []);

  const handleAssignSkyboxToTime = useCallback(
    (tod: TimeOfDay, assetId: string | null) => {
      setState((prev) => ({
        ...prev,
        skybox: clampSkyboxSettings(prev.skybox, {
          backgroundMode: assetId ? 'skybox' : prev.skybox.backgroundMode,
          timeOfDayAssets: {
            ...prev.skybox.timeOfDayAssets,
            [tod]: assetId,
          },
        }),
      }));
    },
    [],
  );

  const handleApplySkyboxToAllTimes = useCallback((assetId: string) => {
    setState((prev) => ({
      ...prev,
      skybox: clampSkyboxSettings(prev.skybox, {
        backgroundMode: 'skybox',
        timeOfDayAssets: assignSkyboxToAllTimes(assetId),
      }),
    }));
  }, []);

  const handleRemoveSkyboxAsset = useCallback((assetId: string) => {
    engineApiRef.current?.removeSkyboxAsset(assetId);
    void deleteSkyboxRecordFromDb(assetId);
    setSkyboxAssets((prev) => prev.filter((a) => a.id !== assetId));
    setState((prev) => ({
      ...prev,
      skybox: clampSkyboxSettings(prev.skybox, {
        timeOfDayAssets: removeAssetFromTimeSlots(
          prev.skybox.timeOfDayAssets,
          assetId,
        ),
      }),
    }));
  }, []);

  /** Models being read into the engine. What it already holds, only the engine knows. */
  const modelLoadsRef = useRef(new Map<string, Promise<boolean>>());
  const ensureModelLoaded = useCallback((meta: ImportedAssetMeta): Promise<boolean> => {
    const running = modelLoadsRef.current.get(meta.id);
    if (running) return running;
    const load = loadIntoHost(
      meta.id,
      () => engineApiRef.current,
      async (api) => {
        const stored = await loadModelFiles(meta.id);
        if (!stored) throw new Error('保存したファイルが見つかりません。もう一度読み込んでください。');
        await api.importModelFiles(stored.files, { unitMode: stored.unitMode, restore: meta });
      },
    )
      .then(() => true)
      .catch((err) => {
        const message = `「${meta.name}」を表示できませんでした（今のモデルのままです）: ${err instanceof Error ? err.message : '不明なエラー'}`;
        setAssetImportError(message);
        setNotice(message); // the message in the panel can be scrolled out of sight
        return false;
      })
      .finally(() => modelLoadsRef.current.delete(meta.id));
    modelLoadsRef.current.set(meta.id, load);
    return load;
  }, []);

  /** Adds models to the library (and this browser's storage). Returns what loaded and what went wrong. */
  const importModels = useCallback(async (files: FileList | File[], unitMode: ModelUnitMode) => {
    const metas: ImportedAssetMeta[] = [];
    const errors: string[] = [];
    const api = engineApiRef.current;
    if (!api) return { metas, errors };
    for (const group of splitModelSelection(Array.from(files), filePathOf)) {
      setAssetImportProgress({ stage: 'parse', ratio: null });
      try {
        const meta = await api.importModelFiles(group, { unitMode, onProgress: setAssetImportProgress });
        setAssets((prev) => [meta, ...prev]);
        metas.push(meta);
        if (!(await saveModel(meta, group, unitMode))) {
          errors.push(`「${meta.name}」は使えますが、このブラウザに保存できなかったため、再読み込みすると消えます。`);
        }
      } catch (err) {
        const reason = err instanceof Error && err.message ? `: ${err.message}` : '。';
        errors.push(`3Dモデルの読み込みに失敗しました（既存の教室モデルは維持されています）${reason}`);
      }
    }
    setAssetImportProgress(null);
    return { metas, errors };
  }, []);

  const handleImportModelFiles = useCallback(
    async (files: FileList | File[], options?: { unitMode: ModelUnitMode }) => {
      setIsImportingAsset(true);
      setAssetImportError(null);
      setNotice(null);
      const { metas, errors } = await importModels(files, options?.unitMode ?? 'auto');
      if (metas.length > 0) setSelectedAssetId(metas[metas.length - 1].id);
      if (errors.length > 0) setAssetImportError(errors.join(' '));
      setIsImportingAsset(false);
    },
    [importModels],
  );

  const handleUpdateAssetMeta = useCallback(
    (
      assetId: string,
      patch: Partial<Pick<ImportedAssetMeta, 'author' | 'license' | 'notes'>>,
    ) => {
      setAssets((prev) =>
        prev.map((a) => (a.id === assetId ? { ...a, ...patch } : a)),
      );
    },
    [],
  );

  const handleUpdateAssetMaterial = useCallback(
    (assetId: string, patch: Partial<AssetMaterialOverride>) => {
      const current = assets.find((a) => a.id === assetId);
      if (!current) return;
      const nextOverride = clampMaterialOverride(patch, current.materialOverride);
      engineApiRef.current?.updateAssetMaterial(assetId, nextOverride);
      setAssets((prev) =>
        prev.map((a) =>
          a.id === assetId ? { ...a, materialOverride: nextOverride } : a,
        ),
      );
    },
    [assets],
  );

  const handleResetAssetMaterial = useCallback((assetId: string) => {
    const reset = { ...DEFAULT_MATERIAL_OVERRIDE };
    engineApiRef.current?.updateAssetMaterial(assetId, reset);
    setAssets((prev) =>
      prev.map((a) =>
        a.id === assetId ? { ...a, materialOverride: reset } : a,
      ),
    );
  }, []);

  const handleRemoveAsset = useCallback((assetId: string) => {
    engineApiRef.current?.removeImportedAsset(assetId);
    savedMetasRef.current.delete(assetId);
    void deleteModel(assetId);
    setAssets((prev) => prev.filter((a) => a.id !== assetId));
    setPlacedInstances((prev) => prev.filter((i) => i.assetId !== assetId));
    setSlotReplacements((prev) => clearAssetFromReplacements(prev, assetId));
    setSelectedAssetId((prev) => (prev === assetId ? null : prev));
  }, []);

  const handlePlaceInstance = useCallback(
    async (assetId: string, mode: 'floor' | 'ritualDesk' | 'rearShelf' | 'exterior') => {
      const asset = assets.find((a) => a.id === assetId);
      if (!asset || !(await ensureModelLoaded(asset))) return;
      const sameAssetCount = placedInstances.filter(
        (i) => i.assetId === assetId,
      ).length;
      const inst =
        mode === 'rearShelf'
          ? createRearShelfInstance(asset, placedInstances, engineApiRef.current?.canDroop(asset.id))
          : createPlacedInstance(asset, sameAssetCount, mode, getRitualOffset(state.scene));
      setPlacedInstances((prev) => [...prev, { ...inst, initialTransform: inst.transform }]);
      setSelectedInstanceId(inst.id);
    },
    [assets, ensureModelLoaded, placedInstances, state.scene],
  );

  const handleUpdateInstanceTransform = useCallback(
    (instanceId: string, patch: Partial<AssetTransform>) => {
      setPlacedInstances((prev) =>
        prev.map((inst) =>
          inst.id === instanceId
            ? {
                ...inst,
                transform: clampTransform({ ...inst.transform, ...patch }, inst.zone),
              }
            : inst,
        ),
      );
    },
    [],
  );

  const handleMoveInstanceOnShelf = useCallback((instanceId: string, x: number) => {
    setPlacedInstances((prev) => prev.map((i) => (i.id === instanceId ? moveToRearShelfX(i, x) : i)));
  }, []);

  const handleToggleInstanceVisibility = useCallback((instanceId: string) => {
    setPlacedInstances((prev) =>
      prev.map((inst) =>
        inst.id === instanceId ? { ...inst, visible: !inst.visible } : inst,
      ),
    );
  }, []);

  const handleFocusInstance = useCallback((instanceId: string) => {
    setSelectedInstanceId(instanceId);
    engineApiRef.current?.focusOnInstance(instanceId);
  }, []);

  const handleRemoveInstance = useCallback((instanceId: string) => {
    setPlacedInstances((prev) => prev.filter((i) => i.id !== instanceId));
    setSelectedInstanceId((prev) => (prev === instanceId ? null : prev));
  }, []);

  const [slotHistory, setSlotHistory] = useState<SlotModelHistory>({});
  const [modelTweaks, setModelTweaks] = useState<ModelTweaks>(() => emptyModelChoice().tweaks);

  /** Model being read for each slot. A later pick for the same slot wins. */
  const [loadingSlots, setLoadingSlots] = useState<Partial<Record<ReplacementSlot, string>>>({});
  const slotPickRef = useRef<Partial<Record<ReplacementSlot, number>>>({});
  const pickSlotModel = useCallback(
    async (slot: ReplacementSlot, meta: ImportedAssetMeta | null) => {
      const pick = (slotPickRef.current[slot] ?? 0) + 1;
      slotPickRef.current[slot] = pick;
      setLoadingSlots((prev) => ({ ...prev, [slot]: meta?.id }));
      const ok = !meta || (await ensureModelLoaded(meta));
      if (slotPickRef.current[slot] !== pick) return;
      setLoadingSlots((prev) => ({ ...prev, [slot]: undefined }));
      if (!ok) return;
      setSlotReplacements((prev) => ({ ...prev, [slot]: meta?.id ?? null }));
      if (meta) setSlotHistory((prev) => addToHistory(prev, slot, meta.id));
    },
    [ensureModelLoaded],
  );
  const handleReplaceSlot = useCallback(
    (slot: ReplacementSlot, assetId: string | null) => {
      setAssetImportError(null);
      void pickSlotModel(slot, assets.find((a) => a.id === assetId) ?? null);
    },
    [assets, pickSlotModel],
  );

  const handleImportTreeFiles = useCallback(
    async (files: FileList | File[]) => {
      setIsImportingTree(true);
      setTreeImportError(null);
      const { metas, errors } = await importModels(files, 'auto');
      if (metas.length > 0) await pickSlotModel('exteriorTree', metas[0]);
      if (errors.length > 0) setTreeImportError(errors.join(' '));
      setIsImportingTree(false);
    },
    [importModels, pickSlotModel],
  );

  // Bring back the saved models and the last choice, then keep both saved.
  const [modelsRestored, setModelsRestored] = useState(false);
  useEffect(() => {
    void (async () => {
      const metas = await loadModelMetas();
      const choice = loadModelChoice((id) => metas.some((m) => m.id === id));
      setAssets((prev) => [...prev, ...metas.filter((m) => !prev.some((p) => p.id === m.id))]);
      setSlotHistory(choice.history);
      setModelTweaks(choice.tweaks);
      if (choice.exteriorBuilding) handleUpdateExterior({ building: choice.exteriorBuilding });
      await Promise.all(
        (Object.keys(choice.replacements) as ReplacementSlot[]).map((slot) => {
          const meta = metas.find((m) => m.id === choice.replacements[slot]);
          // Skip objects the user already switched while the list was loading.
          return meta && !slotPickRef.current[slot] ? pickSlotModel(slot, meta) : undefined;
        }),
      );
      const readable = new Set<string>();
      await Promise.all(
        metas
          .filter((m) => choice.placed.some((i) => i.assetId === m.id))
          .map(async (m) => {
            if (await ensureModelLoaded(m)) readable.add(m.id);
          }),
      );
      const restored = choice.placed
        .filter((i) => readable.has(i.assetId))
        .map((i) =>
          // Flowers put on the shelf before they could nod.
          i.transform.droopDeg === undefined && isOnRearShelf(i) && engineApiRef.current?.canDroop(i.assetId)
            ? { ...i, transform: { ...i.transform, droopDeg: DEFAULT_DROOP_DEG, flowerLight: DEFAULT_FLOWER_LIGHT } }
            : i,
        )
        // Saved before the initial values were kept: count from how it stands now.
        .map((i) => ({ ...i, initialTransform: i.initialTransform ?? i.transform }));
      setPlacedInstances((prev) => [...restored.filter((r) => !prev.some((p) => p.id === r.id)), ...prev]);
      setModelsRestored(true);
    })();
  }, [ensureModelLoaded, handleUpdateExterior, pickSlotModel]);

  // A new engine took over while the page stayed open: give it the models that are in use.
  const [engineRestarts, setEngineRestarts] = useState(0);
  const modelsInUse = useRef<ImportedAssetMeta[]>([]);
  modelsInUse.current = assets.filter(
    (a) => Object.values(slotReplacements).includes(a.id) || placedInstances.some((i) => i.assetId === a.id),
  );
  useEffect(() => {
    if (engineRestarts === 0) return;
    void Promise.all(modelsInUse.current.map(ensureModelLoaded)).then(() => {
      // Same choice, handed over again now that the engine can show it.
      setSlotReplacements((prev) => ({ ...prev }));
      setPlacedInstances((prev) => [...prev]);
    });
  }, [engineRestarts, ensureModelLoaded]);

  const exteriorBuildingSettings = state.exterior.building;
  useEffect(() => {
    if (!modelsRestored) return;
    saveModelChoice(
      sanitizeModelChoice(
        {
          replacements: slotReplacements,
          history: slotHistory,
          tweaks: modelTweaks,
          exteriorBuilding: exteriorBuildingSettings,
          placed: placedInstances,
          placedVersion: 6,
        },
        (id) => assets.some((a) => a.id === id),
      ),
    );
  }, [modelsRestored, assets, slotReplacements, slotHistory, modelTweaks, exteriorBuildingSettings, placedInstances]);

  // Credits and material edits, written once the user pauses.
  const savedMetasRef = useRef(new Map<string, ImportedAssetMeta>());
  useEffect(() => {
    const t = window.setTimeout(() => {
      for (const a of assets) {
        const prev = savedMetasRef.current.get(a.id);
        savedMetasRef.current.set(a.id, a);
        if (prev && prev !== a) void updateModelMeta(a);
      }
    }, 400);
    return () => window.clearTimeout(t);
  }, [assets]);

  const candleModelId = slotReplacements.candle;
  const candleFlameOffset = useMemo(
    () => flameOffsetFor(modelTweaks, candleModelId),
    [modelTweaks, candleModelId],
  );
  const handleAdjustCandleFlame = useCallback(
    (patch: Partial<CandleFlameOffset> | null) => {
      if (!candleModelId) return;
      setModelTweaks((prev) => ({
        ...prev,
        flames: {
          ...prev.flames,
          [candleModelId]: resolveCandleFlameOffset(
            patch === null ? undefined : { ...prev.flames[candleModelId], ...patch },
          ),
        },
      }));
    },
    [candleModelId],
  );

  const candleSaucer = candleSaucerFor(modelTweaks, candleModelId);
  const handleToggleCandleSaucer = useCallback(
    (show: boolean) => {
      if (!candleModelId) return;
      setModelTweaks((prev) => ({ ...prev, saucers: { ...prev.saucers, [candleModelId]: show } }));
    },
    [candleModelId],
  );

  const slotAdjustments = useMemo(
    () => activeSlotAdjustments(modelTweaks, slotReplacements),
    [modelTweaks, slotReplacements],
  );
  const handleAdjustSlot = useCallback(
    (slot: ReplacementSlot, patch: Partial<SlotAdjustment> | null) => {
      const assetId = slotReplacements[slot];
      if (!assetId) return;
      setModelTweaks((prev) => ({
        ...prev,
        slots: {
          ...prev.slots,
          [tweakKey(slot, assetId)]: resolveSlotAdjustment(
            patch === null ? undefined : { ...slotAdjustmentFor(prev, slot, assetId), ...patch },
          ),
        },
      }));
    },
    [slotReplacements],
  );

  const handlePaperImageError = useCallback((msg: string) => {
    setState((prev) => ({
      ...prev,
      magic: {
        ...prev.magic,
        paperTextureUrl: null,
        paperTextureName: null,
      },
    }));
    setNotice(msg);
  }, []);

  const handleMagicImageError = useCallback((msg: string) => {
    setState((prev) => ({
      ...prev,
      magic: {
        ...prev.magic,
        customImageUrl: null,
        customImageName: null,
      },
    }));
    setNotice(msg);
  }, []);

  const handleTriggerMagicBurnAction = useCallback((action: MagicBurnAction) => {
    engineApiRef.current?.triggerMagicBurnAction(action);
  }, []);

  const handleTriggerMagicFlash = useCallback(() => {
    engineApiRef.current?.triggerMagicFlash();
  }, []);

  const handleTriggerThunder = useCallback(() => {
    engineApiRef.current?.triggerThunder();
  }, []);

  const handleUpdateWeather = useCallback(
    (patch: { type?: WeatherType; thunder?: Partial<ThunderSettings> }) => {
      setState((prev) => ({ ...prev, weather: patchWeather(prev.weather, patch) }));
    },
    [],
  );

  const handlePlayMagicBurn = useCallback(() => {
    engineApiRef.current?.playMagicBurn();
  }, []);

  const handlePauseMagicBurn = useCallback(() => {
    engineApiRef.current?.pauseMagicBurn();
  }, []);

  const handleReplayMagicBurn = useCallback(() => {
    engineApiRef.current?.replayMagicBurn();
  }, []);

  const handleExportMagicAnimation = useCallback(
    async (
      config: MagicExportConfig,
      onProgress: (progressState: MagicExportProgressState) => void,
    ): Promise<MagicExportProgressState> => {
      const api = engineApiRef.current;
      if (!api) {
        return {
          ...INITIAL_MAGIC_EXPORT_PROGRESS,
          phase: 'error',
          errorMessage: '3Dエンジンの初期化を待ってから再度お試しください。',
        };
      }
      return api.exportMagicAnimation(config, onProgress);
    },
    [],
  );

  const handleCancelMagicExport = useCallback(() => {
    engineApiRef.current?.cancelMagicExport();
  }, []);

  // ---- Camera animation (ANIMATION tab) ----
  const animationStore = useCameraAnimations(
    useCallback(() => setNotice('カメラルートをこのブラウザに保存できませんでした。'), []),
  );
  const { current: animation, update: updateAnimation } = animationStore;
  const animationTabOpen = activeTab === 'ANIMATION';
  const [animationLoop, setAnimationLoop] = useState(false);
  const [keyCapture, setKeyCapture] = useState(false);
  const [outputShape, setOutputShape] = useState<OutputShape>('wide');
  const [engineReady, setEngineReady] = useState(false);
  useEffect(() => {
    if (!engineReady) return;
    // Once the studio itself has settled.
    const timer = window.setTimeout(prepareLazyParts, animationTabOpen ? 0 : 5000);
    return () => window.clearTimeout(timer);
  }, [engineReady, animationTabOpen]);

  // Hand the open animation to the engine, and show the picture in the shape of the video.
  useEffect(() => {
    const api = engineApiRef.current?.animation;
    if (!engineReady || !api) return;
    api.setAnimation(animationTabOpen ? animation : null, candleSequenceSettings);
    api.setAnimationLoop(animationLoop);
  }, [engineReady, animationTabOpen, animation, candleSequenceSettings, animationLoop]);
  useEffect(() => {
    const api = engineApiRef.current?.animation;
    if (!engineReady || !api) return;
    api.setViewFrame(
      animationTabOpen
        ? {
            aspect: aspectOf(outputShape),
            insetTop: mobile ? 8 : 60,
            // On a phone held upright, the effect buttons sit between the picture and the timeline.
            insetBottom:
              DOCK_HEIGHT_PX + (mobileLayout === 'portrait' && !isPanelOpen ? MOBILE_CAPTURE_ROOM_PX : 6),
          }
        : null,
    );
    if (!animationTabOpen) setKeyCapture(false);
  }, [engineReady, animationTabOpen, outputShape, mobile, mobileLayout, isPanelOpen]);

  const getAnimationStatus = useCallback(
    (): AnimationStatus =>
      engineApiRef.current?.animation.getAnimationStatus() ?? { active: false, playing: false, time: 0 },
    [],
  );
  const handleSeekAnimation = useCallback((time: number) => {
    engineApiRef.current?.animation.seekAnimation(time);
  }, []);
  const handlePlayPauseAnimation = useCallback(() => {
    const api = engineApiRef.current?.animation;
    if (!api) return;
    if (api.getAnimationStatus().playing) api.pauseAnimation();
    else api.playAnimation();
  }, []);

  /** Registers the framing on screen as a camera key, at the playhead or after the last key. */
  const handleAddCameraKey = useCallback(() => {
    const api = engineApiRef.current;
    const pose = api?.getCurrentPose();
    if (!api || !pose) return;
    const key = createKey(pose, timeForNewKey(animation, getAnimationStatus().time));
    const next = normalizeAnimation({ ...animation, keys: [...animation.keys, key] });
    updateAnimation(() => next);
    animationStore.setSelected({ track: 'key', id: key.id });
    // The engine learns about the new key right away, so the cursor can move onto it.
    api.animation.setAnimation(next, candleSequenceSettings);
    api.animation.setAnimationCursor(key.time);
  }, [animation, animationStore, candleSequenceSettings, getAnimationStatus, updateAnimation]);

  const handleOverwriteCameraKey = useCallback(
    (id: string) => {
      const pose = engineApiRef.current?.getCurrentPose();
      if (!pose) return;
      updateAnimation((a) => {
        const k = a.keys.find((x) => x.id === id);
        // Where アップ / ルーズ is at work, the view on screen has it in its angle already.
        const zoomed = k !== undefined && Math.abs(sampleZoom(a.zooms, k.time) - 1) > 0.005;
        const { position, target, fov } = pose;
        return reframeKey(a, id, zoomed ? { position, target } : { position, target, fov });
      });
      setNotice('通過点を今の視点に更新しました');
    },
    [updateAnimation],
  );

  const cameraAi = useCameraAi(
    animationStore,
    useCallback(() => engineApiRef.current?.getCurrentPose() ?? null, []),
    useCallback(() => engineApiRef.current?.animation.getToggleState() ?? null, []),
    computeRitualFramingOffset(state.scene),
  );
  const handlePlayFromStart = useCallback(() => {
    const api = engineApiRef.current?.animation;
    api?.seekAnimation(0);
    api?.playAnimation();
  }, []);

  const routeModels = useMemo(
    () => (modelsRestored ? captureRouteModels(slotReplacements, modelTweaks, placedInstances, assets) : undefined),
    [modelsRestored, slotReplacements, modelTweaks, placedInstances, assets],
  );
  const applyRouteModels = async (wanted: RouteModels, isLatest: () => boolean) => {
    const known = findRouteModels(wanted, assets, placedInstances);
    const picksBefore = { ...slotPickRef.current };
    const readable = await Promise.all(known.map((m) => m && ensureModelLoaded(m)));
    if (!isLatest()) return;
    const found = known.map((m, i) => (readable[i] ? m : null));
    const materials = new Map(found.flatMap((m, i) => (m && wanted.used[i].material ? [[m.id, wanted.used[i].material]] : [])));
    materials.forEach((material, id) => engineApiRef.current?.updateAssetMaterial(id, material));
    setAssets((prev) => prev.map((a) => (materials.has(a.id) ? { ...a, materialOverride: materials.get(a.id)! } : a)));
    setModelTweaks((prev) => withRouteTweaks(prev, wanted, found));
    for (const [slot, saved] of Object.entries(wanted.slots ?? {}) as Array<[ReplacementSlot, RouteSlotModel | null]>) {
      if (slotPickRef.current[slot] !== picksBefore[slot]) continue; // picked by hand while the models were read
      const model = saved && found[saved.model];
      // An object whose model is not in this browser stays as it is.
      if (!saved || model) void pickSlotModel(slot, model);
    }
    setPlacedInstances((prev) => placeRouteModels(prev, wanted, found));
    const missing = wanted.used.filter((_, i) => !found[i]).map((m) => m.name);
    if (missing.length > 0) {
      setNotice(
        `このルートのモデル「${missing.join('」「')}」がこのブラウザに無いため、表示できません。ASSET MANAGER で読み込んでから、ルートの設定を呼び出してください。`,
      );
    }
  };
  /** Waits until the models of this browser are there. */
  const [wantedModels, setWantedModels] = useState<RouteModels | null>(null);
  const modelCallUps = useRef(0);
  useEffect(() => {
    if (!wantedModels || !modelsRestored) return;
    const call = ++modelCallUps.current;
    setWantedModels(null);
    void applyRouteModels(wantedModels, () => call === modelCallUps.current);
  });

  const { openingStore, ...routeScene } = useRouteScene({
    store: animationStore,
    state,
    setState,
    candleSequence: candleSequenceSettings,
    setCandleSequence: setCandleSequenceSettings,
    models: routeModels,
    sameModels: useCallback(
      (saved: RouteModels) => routeModels !== undefined && sameRouteModels(saved, routeModels, assets),
      [routeModels, assets],
    ),
    onModels: useCallback((wanted: RouteModels | null) => {
      modelCallUps.current++;
      setWantedModels(wanted);
    }, []),
    ready: engineReady && animationTabOpen && modelsRestored,
    beforeChange: useCallback(() => {
      handleStopCandleSequence();
      engineApiRef.current?.animation.exitAnimation();
    }, [handleStopCandleSequence]),
    onNotice: setNotice,
  });

  // ---- Keyboard shortcuts ----
  const runEffectShortcut = (action: ShortcutAction) => {
    const api = engineApiRef.current;
    if (!api) return;
    const toggles = api.animation.getToggleState();
    const kinds: Partial<Record<ShortcutAction, CueKind>> = {
      sparks: 'magicFlash',
      candleSequence:
        candleSequenceSettings.action === 'ignite' ? 'candlesIgnite' : 'candlesExtinguish',
      thunder: 'thunder',
      ceiling: toggles.ceilingOn ? 'ceilingOff' : 'ceilingOn',
      magicCircle: toggles.circleShown ? 'magicDisappear' : 'magicAppear',
    };
    const kind = kinds[action];
    if (!kind) return;

    const status = getAnimationStatus();
    if (keyCapture) {
      const time = roundTime(status.time);
      updateAnimation((a) => ({ ...a, cues: [...a.cues, { id: newAnimationId('cue'), kind, time }] }), true);
      setNotice(`${time.toFixed(1)}秒に「${CUE_LABELS[kind].labelJa}」を入れました`);
      return;
    }
    // While an animation plays, the effect joins in once; while it is paused, go back to live.
    if (status.playing) {
      api.animation.fireAnimationCue(kind);
      return;
    }
    api.animation.exitAnimation();

    switch (action) {
      case 'sparks':
        if (!state.magic.visible) setNotice('魔法陣が非表示のため、火花は出ません');
        api.triggerMagicFlash();
        break;
      case 'candleSequence':
        if (candleSequencePlayback.status === 'paused') handleResumeCandleSequence();
        else startCandleSequence(candleSequencePlayback.status === 'playing');
        break;
      case 'thunder':
        api.triggerThunder();
        break;
      case 'ceiling':
        setState((prev) => ({
          ...prev,
          lighting: { ...prev.lighting, ceilingLightsOn: !prev.lighting.ceilingLightsOn },
        }));
        break;
      case 'magicCircle': {
        // Read again: leaving the animation brought the live circle back.
        const shown = state.magic.visible && api.animation.getToggleState().circleShown;
        if (!state.magic.visible) {
          setState((prev) => ({ ...prev, magic: clampMagicSettings(prev.magic, { visible: true }) }));
        }
        api.triggerMagicBurnAction(shown ? 'disappear' : 'appear');
        break;
      }
    }
  };

  /** Ctrl+Z / Ctrl+Y and the buttons on the timeline: one edit of the route back or forward. */
  const stepRouteHistory = (back: boolean) => {
    if (isRecording) return;
    const label = back ? animationStore.undoLabel : animationStore.redoLabel;
    const what = back ? '元に戻しました' : 'やり直しました';
    setNotice(label ? `${what}（${label}）` : back ? 'これ以上は戻せません' : 'やり直すものがありません');
    if (back) animationStore.undo();
    else animationStore.redo();
  };

  useStudioShortcuts(
    (action) => {
      if (isRecording) return;
      switch (action) {
        case 'cameraOverhead':
          return handleSelectCameraMode('overhead');
        case 'cameraAngle':
          return handleSelectCameraMode('angle');
        case 'cameraCloseup':
          return handleSelectCameraMode('closeup');
        case 'cameraFree':
          return handleSelectCameraMode('free');
        case 'togglePanel':
          return setIsPanelOpen((o) => !o);
        case 'undo':
        case 'redo':
          return animationTabOpen ? stepRouteHistory(action === 'undo') : undefined;
        case 'playAnimation':
          return animationTabOpen ? handlePlayPauseAnimation() : undefined;
        default:
          return runEffectShortcut(action);
      }
    },
    (input) => engineApiRef.current?.animation.setZoomInput(input),
    (input) => engineApiRef.current?.animation.setWalkInput(input),
  );

  const [isRecording, setIsRecording] = useState(false);
  const handleRecord: RecordSectionProps['onRecord'] = async (options, onProgress) => {
    const api = engineApiRef.current?.animation;
    if (!api) throw new Error('3Dエンジンの初期化を待ってから再度お試しください。');
    setIsRecording(true);
    try {
      return await api.recordAnimation(options, onProgress);
    } finally {
      setIsRecording(false);
    }
  };

  const activeReplacedSlots = (
    Object.keys(slotReplacements) as ReplacementSlot[]
  )
    .filter((k) => Boolean(slotReplacements[k]))
    .join(',');

  const activeSkyboxAssetId = resolveActiveSkyboxAssetId(
    state.skybox,
    state.environment.timeOfDay,
  );
  const activeSkyboxAsset = activeSkyboxAssetId
    ? skyboxAssets.find((a) => a.id === activeSkyboxAssetId) ?? null
    : null;

  return (
    <TouchUiContext.Provider value={mobile}>
    <main
      className={`relative flex w-screen h-dvh overflow-hidden bg-[#090b0f] ${
        mobile ? 'mobile-ui' : ''
      } ${mobileLayout === 'portrait' ? 'flex-col' : ''}`}
      data-mobile-layout={mobileLayout ?? undefined}
      data-time-of-day={state.environment.timeOfDay}
      data-camera-mode={state.camera.mode}
      data-candles-lit={String(state.candles.lit)}
      data-candles-individual={state.candles.individualLit
        .map((b) => (b ? '1' : '0'))
        .join('')}
      data-candles-anim={String(state.candles.transitionAnimationEnabled)}
      data-candles-smoke={String(state.candles.smokeEnabled)}
      data-candles-seq-status={candleSequencePlayback.status}
      data-candles-seq-mode={candleSequenceSettings.mode}
      data-ceiling-lights={String(state.lighting.ceilingLightsOn)}
      data-quality-preset={state.lighting.qualityPreset}
      data-volumetric={String(state.lighting.volumetricEnabled)}
      data-ao={String(state.lighting.aoEnabled)}
      data-bloom={String(state.lighting.bloomEnabled)}
      data-tree-species={state.exterior.trees.selectedTreeId}
      data-tree-count={String(state.exterior.trees.count)}
      data-clouds-enabled={String(state.exterior.sky.cloudsEnabled)}
      data-wind-enabled={String(state.exterior.wind.enabled)}
      data-fog-enabled={String(state.exterior.atmosphere.fogEnabled)}
      data-bg-mode={state.skybox.backgroundMode}
      data-skybox-active={String(Boolean(activeSkyboxAsset))}
      data-skybox-kind={activeSkyboxAsset?.kind ?? 'none'}
      data-skybox-ibl={String(
        Boolean(
          activeSkyboxAsset?.kind === 'hdri' && state.skybox.envLightingEnabled,
        ),
      )}
      data-panel-open={String(isPanelOpen)}
      data-imported-assets-count={String(assets.length)}
      data-placed-instances-count={String(placedInstances.length)}
      data-replaced-slots={activeReplacedSlots}
      data-paper-edge={state.magic.paperEdgeStyle}
      data-paper-size={state.magic.paperSize.toFixed(2)}
      data-magic-visible={String(state.magic.visible)}
      data-magic-burn-action={magicBurnRuntime.action}
      data-magic-burn-status={magicBurnRuntime.status}
      data-magic-burn-progress={magicBurnRuntime.progress.toFixed(2)}
      data-magic-burn-dir={state.magic.burnDirection}
      data-magic-burn-glow={String(state.magic.burnGlowEnabled)}
      data-magic-circle-glow={String(state.magic.circleGlowEnabled)}
      data-window-open={String(state.windows.isOpen)}
      data-window-openness={state.windows.openness.toFixed(2)}
      data-curtain-wind-enabled={String(state.curtainWind.enabled)}
      data-curtain-wind-strength={state.curtainWind.strength.toFixed(2)}
      data-school-clock={String(state.schoolProps.showClock)}
      data-school-speakers={String(state.schoolProps.showSpeakers)}
      data-school-boards={String(state.schoolProps.showBulletinBoards)}
      data-school-notices={String(state.schoolProps.showNotices)}
      data-school-other={String(state.schoolProps.showOtherEquipment)}
      data-rear-board={String(state.schoolProps.showRearBulletinBoard)}
      data-cleaning-locker={String(state.schoolProps.showCleaningLocker)}
      data-open-shelf={String(state.schoolProps.showOpenStorageShelf)}
      data-clutter-master={String(state.schoolProps.showClutterMaster)}
      data-student-belongings={String(state.schoolProps.showStudentBelongings)}
      data-school-equipment={String(state.schoolProps.showSchoolEquipment)}
      data-rear-locker-props={String(state.schoolProps.showRearLockerProps)}
      data-other-daily-props={String(state.schoolProps.showOtherDailyProps)}
    >
      <StudioViewport
        state={state}
        placedInstances={placedInstances}
        slotReplacements={slotReplacements}
        slotAdjustments={slotAdjustments}
        candleFlameOffset={candleFlameOffset}
        candleSaucer={candleSaucer}
        isPanelOpen={isPanelOpen}
        onTogglePanel={() => setIsPanelOpen((o) => !o)}
        onSelectCameraMode={handleSelectCameraMode}
        onUserCameraMove={handleUserCameraMove}
        onEngineReady={handleEngineReady}
        onPaperImageError={handlePaperImageError}
        onMagicImageError={handleMagicImageError}
        onMagicBurnChange={setMagicBurnRuntime}
        mobile={mobile}
        uiHidden={uiHidden}
        onToggleUi={() => {
          setUiHidden((v) => !v);
          setIsPanelOpen(false);
        }}
        mobileControls={
          (!isPanelOpen || (mobileLayout === 'landscape' && !animationTabOpen)) && (
            <MobileEffects
              layout={mobileLayout}
              bottom={animationTabOpen ? DOCK_HEIGHT_PX : 0}
              onEffect={(action) => {
                if (!isRecording) runEffectShortcut(action);
              }}
              capture={
                animationTabOpen
                  ? { on: keyCapture, onToggle: () => setKeyCapture((v) => !v) }
                  : undefined
              }
            />
          )
        }
        dock={
          animationTabOpen && (
            <CameraAnimationDock
              store={animationStore}
              getStatus={getAnimationStatus}
              onSeek={handleSeekAnimation}
              onPlayPause={handlePlayPauseAnimation}
              onAddKey={handleAddCameraKey}
              onUndo={() => stepRouteHistory(true)}
              onRedo={() => stepRouteHistory(false)}
              loop={animationLoop}
              onToggleLoop={() => setAnimationLoop((v) => !v)}
              keyCapture={keyCapture}
              onToggleKeyCapture={() => setKeyCapture((v) => !v)}
              onClose={() => setActiveTab('CAMERA')}
            />
          )
        }
      />

      <StudioInspector
        state={state}
        activeTab={activeTab}
        bookmarks={bookmarks}
        isOpen={isPanelOpen && !(mobile && uiHidden)}
        mobileLayout={mobileLayout}
        onCloseMobile={() => setIsPanelOpen(false)}
        onChangeTab={setActiveTab}
        onUpdateScene={(patch) =>
          setState((prev) => ({ ...prev, scene: { ...prev.scene, ...patch } }))
        }
        onUpdatePosters={(posters) => setState((prev) => ({ ...prev, posters }))}
        onFocusPoster={(id) => engineApiRef.current?.focusOnPoster(id)}
        onUpdateSchoolProps={(patch) =>
          setState((prev) => ({
            ...prev,
            schoolProps: clampSchoolPropsSettings(prev.schoolProps, patch),
          }))
        }
        onUpdateWindows={(patch) =>
          setState((prev) => ({
            ...prev,
            windows: clampWindowSettings(prev.windows, patch),
          }))
        }
        onUpdateCurtainWind={(patch) =>
          setState((prev) => ({
            ...prev,
            curtainWind: clampCurtainWindSettings(prev.curtainWind, patch),
          }))
        }
        onUpdateCamera={(patch) =>
          setState((prev) => ({ ...prev, camera: { ...prev.camera, ...patch } }))
        }
        onSelectCameraMode={handleSelectCameraMode}
        onSaveBookmark={handleSaveBookmark}
        onRecallBookmark={handleRecallBookmark}
        onDeleteBookmark={handleDeleteBookmark}
        onUpdateLighting={(patch) =>
          setState((prev) => {
            const expandedPatch =
              patch.qualityPreset !== undefined
                ? { ...applyQualityPresetPatch(patch.qualityPreset), ...patch }
                : patch;
            return {
              ...prev,
              lighting: clampLightingPatch(prev.lighting, expandedPatch),
            };
          })
        }
        onUpdateCandles={(patch) => {
          if (patch.lit !== undefined || patch.individualLit !== undefined) {
            handleStopCandleSequence();
          }
          setState((prev) => ({
            ...prev,
            candles: clampCandleSettings(prev.candles, patch),
          }));
        }}
        candleSequenceSettings={candleSequenceSettings}
        candleSequencePlayback={candleSequencePlayback}
        onUpdateCandleSequence={handleUpdateCandleSequence}
        onPlayCandleSequence={() => startCandleSequence(false)}
        onPauseCandleSequence={handlePauseCandleSequence}
        onResumeCandleSequence={handleResumeCandleSequence}
        onStopCandleSequence={handleStopCandleSequence}
        onReplayCandleSequence={() => startCandleSequence(true)}
        onUpdateMagic={(patch) =>
          setState((prev) => ({
            ...prev,
            magic: clampMagicSettings(prev.magic, patch),
          }))
        }
        magicBurnRuntime={magicBurnRuntime}
        onTriggerMagicBurnAction={handleTriggerMagicBurnAction}
        onTriggerMagicFlash={handleTriggerMagicFlash}
        onPlayMagicBurn={handlePlayMagicBurn}
        onPauseMagicBurn={handlePauseMagicBurn}
        onReplayMagicBurn={handleReplayMagicBurn}
        onExportMagicAnimation={handleExportMagicAnimation}
        onCancelMagicExport={handleCancelMagicExport}
        onErrorNotice={(msg) => setNotice(msg)}
        onUpdateMorningStyle={handleUpdateMorningStyle}
        onUpdateNightStyle={handleUpdateNightStyle}
        onSelectEveningStyle={handleSelectEveningStyle}
        onSelectMidnightStyle={handleSelectMidnightStyle}
        onUpdateEnvironment={(patch) =>
          setState((prev) => ({
            ...prev,
            environment: { ...prev.environment, ...patch },
            exterior:
              patch.fogDensity !== undefined
                ? clampExteriorSettings(prev.exterior, {
                    atmosphere: { hazeStrength: patch.fogDensity },
                  })
                : prev.exterior,
          }))
        }
        onSelectTimeOfDay={handleSelectTimeOfDay}
        onUpdateWeather={handleUpdateWeather}
        onTriggerThunder={handleTriggerThunder}
        isImportingTree={isImportingTree}
        treeImportError={treeImportError}
        onUpdateExterior={handleUpdateExterior}
        onImportTreeFiles={handleImportTreeFiles}
        assets={assets}
        placedInstances={placedInstances}
        slotReplacements={slotReplacements}
        selectedAssetId={selectedAssetId}
        selectedInstanceId={selectedInstanceId}
        isImportingAsset={isImportingAsset}
        assetImportError={assetImportError}
        assetImportProgress={assetImportProgress}
        onImportModelFiles={handleImportModelFiles}
        onSelectAsset={setSelectedAssetId}
        onUpdateAssetMeta={handleUpdateAssetMeta}
        onUpdateAssetMaterial={handleUpdateAssetMaterial}
        onResetAssetMaterial={handleResetAssetMaterial}
        onRemoveAsset={handleRemoveAsset}
        onPlaceInstance={handlePlaceInstance}
        onSelectInstance={setSelectedInstanceId}
        onUpdateInstanceTransform={handleUpdateInstanceTransform}
        onMoveInstanceOnShelf={handleMoveInstanceOnShelf}
        onToggleInstanceVisibility={handleToggleInstanceVisibility}
        onFocusInstance={handleFocusInstance}
        onRemoveInstance={handleRemoveInstance}
        onReplaceSlot={handleReplaceSlot}
        loadingSlots={loadingSlots}
        slotHistory={slotHistory}
        slotAdjustments={slotAdjustments}
        onAdjustSlot={handleAdjustSlot}
        candleFlameOffset={candleFlameOffset}
        candleSaucer={candleSaucer}
        onToggleCandleSaucer={handleToggleCandleSaucer}
        onAdjustCandleFlame={handleAdjustCandleFlame}
        skyboxAssets={skyboxAssets}
        isSkyboxLoading={isSkyboxLoading}
        skyboxError={skyboxError}
        onUpdateSkybox={handleUpdateSkybox}
        onUploadSkyboxFile={handleUploadSkyboxFile}
        onLoadSkyboxUrl={handleLoadSkyboxUrl}
        onAssignSkyboxToTime={handleAssignSkyboxToTime}
        onApplySkyboxToAllTimes={handleApplySkyboxToAllTimes}
        onRemoveSkyboxAsset={handleRemoveSkyboxAsset}
        onClearSkyboxError={() => setSkyboxError(null)}
        animationPanel={
          <CameraAnimationPanel
            store={openingStore}
            getStatus={getAnimationStatus}
            onSeek={handleSeekAnimation}
            onAddKey={handleAddCameraKey}
            onOverwriteKey={handleOverwriteCameraKey}
            magic={state.magic}
            circle={computeCameraPoseForMode('overhead', 40, computeRitualFramingOffset(state.scene)).target}
            onAddSample={() =>
              animationStore.add(createSampleAnimation(computeRitualFramingOffset(state.scene)))
            }
            scene={<RouteSceneSection {...routeScene} />}
            ai={<CameraAiSection store={animationStore} ai={cameraAi} onPlayFromStart={handlePlayFromStart} />}
            record={{
              name: animation.name,
              durationSec: animation.duration,
              canRecord: animation.keys.length > 0,
              shape: outputShape,
              onChangeShape: setOutputShape,
              onRecord: handleRecord,
              onCancel: () => engineApiRef.current?.animation.cancelRecording(),
            }}
          />
        }
      />

      {mobile && !uiHidden && (
        <MobileNav
          layout={mobileLayout}
          activeTab={activeTab}
          isOpen={isPanelOpen}
          onOpenTab={(tab) => {
            setActiveTab(tab);
            setIsPanelOpen(true);
          }}
          onClose={() => setIsPanelOpen(false)}
        />
      )}

      {notice && (
        <div
          role="status"
          className="fixed bottom-4 left-1/2 -translate-x-1/2 z-40 bg-[#1a1e28] border border-rose-500/40 text-zinc-100 text-xs px-4 py-2 rounded-lg"
          style={
            mobile
              ? { top: mobileLayout === 'landscape' ? 12 : 'calc(64px + env(safe-area-inset-top))', bottom: 'auto', width: 'max-content', maxWidth: '88vw' }
              : animationTabOpen
                ? { bottom: DOCK_HEIGHT_PX + 14 }
                : undefined
          }
        >
          {notice}
        </div>
      )}
    </main>
    </TouchUiContext.Provider>
  );
}
