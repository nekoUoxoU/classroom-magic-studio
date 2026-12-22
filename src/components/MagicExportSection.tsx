import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  CircleAlert,
  CircleCheck,
  Download,
  FileArchive,
  Film,
  ImagePlay,
  LoaderCircle,
  Video,
  WandSparkles,
} from 'lucide-react';
import {
  DEFAULT_MAGIC_GIF_OPTIONS,
  MAGIC_GIF_COLOR_OPTIONS,
  MAGIC_GIF_DITHER_MODES,
  MAGIC_GIF_MATTE_SWATCHES,
  MAGIC_GIF_MAX_FPS,
  MAGIC_GIF_SCALE_OPTIONS,
  clampMagicGifOptions,
  computeGifScaledSize,
  generateGifFileName,
  type MagicGifOptions,
} from '../studio/gifExport';
import {
  GifConversionCancelled,
  convertPngZipToGif,
} from '../studio/gifFromPngZip';
import { MAGIC_BURN_DIRECTIONS } from '../studio/magicBurn';
import {
  clampExportConfig,
  detectWebmAlphaSupport,
  formatFileSize,
  formatTimeRemaining,
} from '../studio/magicExport';
import {
  applyMagicExportConfigPatch,
  getMagicExportPhaseLabel,
  isMagicExportRunning,
  summarizeMagicExport,
  type MagicExportOutputKind,
} from '../studio/magicExportSection';
import {
  DEFAULT_MAGIC_EXPORT_CONFIG,
  INITIAL_MAGIC_EXPORT_PROGRESS,
  MAGIC_EXPORT_FPS_OPTIONS,
  MAGIC_EXPORT_PRESETS,
  type MagicExportConfig,
  type MagicExportFormat,
  type MagicExportProgressState,
  type MagicExportResolutionPreset,
} from '../studio/magicExportTypes';
import type { MagicBurnAction, MagicSettings } from '../studio/types';

export interface MagicExportSectionProps {
  magic: MagicSettings;
  onExport: (
    config: MagicExportConfig,
    onProgress: (state: MagicExportProgressState) => void,
  ) => Promise<MagicExportProgressState>;
  onCancelExport: () => void;
  onErrorNotice: (msg: string) => void;
}

const ACCENT_ACTIVE =
  'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold';
const ACCENT_IDLE =
  'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white';

interface ExportSliderProps {
  id: string;
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (val: number) => void;
}

const ExportSlider: React.FC<ExportSliderProps> = ({
  id,
  label,
  valueText,
  value,
  min,
  max,
  step,
  disabled = false,
  onChange,
}) => (
  <div className={`py-1.5 ${disabled ? 'opacity-45 pointer-events-none' : ''}`}>
    <div className="flex items-center justify-between gap-2 mb-1.5">
      <label htmlFor={id} className="text-xs font-medium text-zinc-200">
        {label}
      </label>
      <span className="text-[11px] text-zinc-300 font-mono-tabular whitespace-nowrap">
        {valueText}
      </span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="studio-slider"
    />
  </div>
);

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const MagicExportSection: React.FC<MagicExportSectionProps> = ({
  magic,
  onExport,
  onCancelExport,
  onErrorNotice,
}) => {
  const [config, setConfig] = useState<MagicExportConfig>(
    DEFAULT_MAGIC_EXPORT_CONFIG,
  );
  const [progress, setProgress] = useState<MagicExportProgressState>(
    INITIAL_MAGIC_EXPORT_PROGRESS,
  );
  const [cancelRequested, setCancelRequested] = useState(false);
  // GIF is built from the PNG-ZIP export, so config.format stays 'png-zip' while it is chosen.
  const [gifMode, setGifMode] = useState(false);
  const [gifOptions, setGifOptions] = useState<MagicGifOptions>(
    DEFAULT_MAGIC_GIF_OPTIONS,
  );
  const [gifInfo, setGifInfo] = useState<string | null>(null);
  const gifCancelRef = useRef(false);
  const [widthDraft, setWidthDraft] = useState(String(config.customWidth));
  const [heightDraft, setHeightDraft] = useState(String(config.customHeight));

  const webmCapability = useMemo(() => detectWebmAlphaSupport(), []);
  const summary = summarizeMagicExport(config);
  const running = isMagicExportRunning(progress.phase);

  const mountedRef = useRef(true);
  const runningRef = useRef(false);
  const cancelRef = useRef(onCancelExport);
  cancelRef.current = onCancelExport;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      // Do not leave an offscreen render running after the panel goes away.
      if (runningRef.current) {
        gifCancelRef.current = true;
        cancelRef.current();
      }
    };
  }, []);

  // Keep the editable size fields in step with the clamped config values.
  useEffect(() => {
    setWidthDraft(String(config.customWidth));
    setHeightDraft(String(config.customHeight));
  }, [config.customWidth, config.customHeight]);

  const update = useCallback((patch: Partial<MagicExportConfig>) => {
    setConfig((prev) => applyMagicExportConfigPatch(prev, patch));
  }, []);

  const commitCustomSize = () => {
    const w = parseInt(widthDraft, 10);
    const h = parseInt(heightDraft, 10);
    const next = applyMagicExportConfigPatch(config, {
      customWidth: Number.isFinite(w) ? w : config.customWidth,
      customHeight: Number.isFinite(h) ? h : config.customHeight,
    });
    setConfig(next);
    setWidthDraft(String(next.customWidth));
    setHeightDraft(String(next.customHeight));
  };

  /** Second stage of a GIF export: the PNG ZIP from the engine becomes a looping transparent GIF. */
  const convertZipResultToGif = async (
    zipState: MagicExportProgressState,
    finalConfig: MagicExportConfig,
  ): Promise<MagicExportProgressState> => {
    const base: MagicExportProgressState = {
      ...zipState,
      outputBlob: null,
      outputFileName: '',
      outputFileSizeBytes: 0,
    };
    if (!zipState.outputBlob) {
      return { ...base, phase: 'error', errorMessage: 'PNG連番の生成結果が空でした。' };
    }
    const startElapsed = zipState.elapsedSec;
    const t0 = performance.now();
    let lastPercent = 60;
    try {
      const gif = await convertPngZipToGif(zipState.outputBlob, {
        fps: finalConfig.fps,
        options: gifOptions,
        isCancelled: () => gifCancelRef.current,
        onProgress: ({ done, total }) => {
          lastPercent = 60 + (done / total) * 40;
          if (!mountedRef.current) return;
          const gifSec = (performance.now() - t0) / 1000;
          setProgress({
            ...base,
            phase: 'encoding',
            currentFrame: done,
            totalFrames: total,
            percent: lastPercent,
            elapsedSec: startElapsed + gifSec,
            estimatedRemainingSec: (gifSec / done) * (total - done),
          });
        },
      });
      const name = generateGifFileName(finalConfig.action, gif.width, gif.height, gif.fps);
      if (mountedRef.current) {
        setGifInfo(
          `${gif.width}×${gif.height}px · ${gif.frameCount}フレーム · ${gif.fps}fps · ${gif.durationSec.toFixed(2)}秒 · 無限ループ`,
        );
      }
      return {
        ...base,
        phase: 'completed',
        currentFrame: gif.frameCount,
        totalFrames: gif.frameCount,
        percent: 100,
        elapsedSec: startElapsed + (performance.now() - t0) / 1000,
        estimatedRemainingSec: 0,
        outputBlob: gif.blob,
        outputFileName: name,
        outputFileSizeBytes: gif.blob.size,
      };
    } catch (err) {
      if (err instanceof GifConversionCancelled) {
        return {
          ...base,
          phase: 'cancelled',
          percent: lastPercent,
          elapsedSec: startElapsed + (performance.now() - t0) / 1000,
          estimatedRemainingSec: 0,
        };
      }
      throw err;
    }
  };

  const handleExport = async () => {
    if (runningRef.current) return;
    const asGif = gifMode;
    const finalConfig = clampExportConfig(
      asGif ? { ...config, format: 'png-zip' } : config,
    );
    const { totalFrames } = summarizeMagicExport(finalConfig);

    runningRef.current = true;
    gifCancelRef.current = false;
    setCancelRequested(false);
    setGifInfo(null);
    setProgress({
      ...INITIAL_MAGIC_EXPORT_PROGRESS,
      phase: 'rendering',
      totalFrames,
    });

    let result: MagicExportProgressState;
    try {
      // For GIF the PNG-ZIP stage fills the first 60% of the bar.
      const pngShare = asGif ? 0.6 : 1;
      result = await onExport(finalConfig, (state) => {
        if (!mountedRef.current) return;
        if (pngShare === 1 || state.phase === 'cancelled' || state.phase === 'error') {
          setProgress(state);
          return;
        }
        setProgress({
          ...state,
          // The ZIP is only an intermediate step: do not show "completed" yet.
          phase: state.phase === 'completed' ? 'encoding' : state.phase,
          percent: state.percent * pngShare,
          outputBlob: null,
        });
      });
      if (asGif && result.phase === 'completed') {
        result = await convertZipResultToGif(result, finalConfig);
      }
    } catch (err) {
      const detail = err instanceof Error && err.message ? err.message : '';
      result = {
        ...INITIAL_MAGIC_EXPORT_PROGRESS,
        phase: 'error',
        totalFrames,
        errorMessage: detail
          ? `書き出し中にエラーが発生しました: ${detail}`
          : '書き出し中にエラーが発生しました。',
      };
    } finally {
      runningRef.current = false;
    }

    if (!mountedRef.current) return;
    setProgress(result);
    setCancelRequested(false);

    if (result.phase === 'error') {
      onErrorNotice(result.errorMessage ?? '書き出しに失敗しました。');
    } else if (result.phase === 'completed') {
      if (result.outputBlob && result.outputBlob.size > 0) {
        downloadBlob(result.outputBlob, result.outputFileName);
      } else {
        onErrorNotice('書き出し結果が空でした。設定を変えて再度お試しください。');
      }
    }
  };

  const handleCancel = () => {
    if (!runningRef.current) return;
    setCancelRequested(true);
    gifCancelRef.current = true;
    onCancelExport();
  };

  const handleRedownload = () => {
    if (progress.outputBlob) {
      downloadBlob(progress.outputBlob, progress.outputFileName);
    }
  };

  const setFormat = (format: MagicExportFormat) => {
    setGifMode(false);
    update({ format });
  };
  const selectGif = () => {
    setGifMode(true);
    update({ format: 'png-zip' });
  };
  const updateGif = (patch: Partial<MagicGifOptions>) =>
    setGifOptions((prev) => clampMagicGifOptions({ ...prev, ...patch }));
  const setAction = (action: MagicBurnAction) => update({ action });

  const directionLabel =
    MAGIC_BURN_DIRECTIONS.find((d) => d.id === magic.burnDirection)?.labelJa ??
    magic.burnDirection;
  // Mirrors MagicExportEngine's bloomActive condition.
  const bloomAvailable =
    magic.burnGlowEnabled ||
    (magic.circleGlowEnabled && magic.glowIntensity > 0.01);
  const activePreset = MAGIC_EXPORT_PRESETS.find(
    (p) => p.id === config.resolutionPreset,
  );
  const outputKind: MagicExportOutputKind = gifMode
    ? 'gif'
    : config.format === 'webm'
      ? 'webm'
      : 'png-zip';
  const webmSelected = outputKind === 'webm';
  const pngSelected = outputKind === 'png-zip';
  const gifMaxSize = computeGifScaledSize(
    summary.width,
    summary.height,
    gifOptions.scalePercent,
  );
  const gifFrameCount =
    config.fps > MAGIC_GIF_MAX_FPS
      ? Math.ceil(summary.totalFrames / Math.ceil(config.fps / MAGIC_GIF_MAX_FPS))
      : summary.totalFrames;
  const showProgressCard = progress.phase !== 'idle';

  return (
    <div className="pt-3 border-t border-white/10 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <h4 className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
          <Film className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" aria-hidden="true" />
          <span>2D透過アニメーション書き出し</span>
        </h4>
        <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-[#1b202b] border border-white/10 text-zinc-300 text-right">
          背景透過 · アルファ保持
        </span>
      </div>
      <p className="text-[11px] text-zinc-400 leading-relaxed">
        紙・机・教室を除外し、魔法陣本体とBurn Away燃焼・発光だけを背景透過2D素材として書き出します（現在の設定を反映）。
      </p>
      <p className="text-[10px] text-zinc-500 font-mono-tabular">
        反映中: 進行方向 {directionLabel} · 魔法陣発光{' '}
        {magic.circleGlowEnabled ? 'ON' : 'OFF'} · 燃焼発光{' '}
        {magic.burnGlowEnabled ? 'ON' : 'OFF'}
      </p>

      <fieldset disabled={running} className="space-y-3 disabled:opacity-60">
        {/* Output format */}
        <div className="space-y-1.5">
          <span className="block text-xs font-medium text-zinc-200">出力形式</span>
          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              aria-pressed={pngSelected}
              onClick={() => setFormat('png-zip')}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-1 text-[11px] leading-tight text-center rounded-md border transition-colors cursor-pointer ${
                pngSelected ? ACCENT_ACTIVE : ACCENT_IDLE
              }`}
            >
              <FileArchive className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>透過PNG連番 (ZIP)</span>
            </button>
            <button
              type="button"
              aria-pressed={webmSelected}
              disabled={!webmCapability.supported}
              title={webmCapability.supported ? undefined : webmCapability.noteJa}
              onClick={() => setFormat('webm')}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-1 text-[11px] leading-tight text-center rounded-md border transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                webmSelected ? ACCENT_ACTIVE : ACCENT_IDLE
              }`}
            >
              <Video className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>WebM 動画</span>
            </button>
            <button
              type="button"
              aria-pressed={gifMode}
              onClick={selectGif}
              className={`flex flex-col items-center justify-center gap-1 py-2 px-1 text-[11px] leading-tight text-center rounded-md border transition-colors cursor-pointer ${
                gifMode ? ACCENT_ACTIVE : ACCENT_IDLE
              }`}
            >
              <ImagePlay className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>透過GIF</span>
            </button>
          </div>
          {(webmSelected || !webmCapability.supported) && (
            <p className="text-[10px] text-zinc-400 leading-relaxed">
              {webmCapability.noteJa}
            </p>
          )}
        </div>

        {gifMode && (
          <div className="space-y-2.5 rounded-md border border-white/10 bg-[#11141b] p-2.5">
            <p className="text-[10px] text-zinc-400 leading-relaxed">
              GIFは各ピクセルが「完全に透明」か「不透明」のどちらかしか持てないため、半透明のグローはそのままでは保持できません。背景色は焼き込まず、しきい値未満を透明、それ以上を不透明にするので、白・黒・カラーなどどんな背景にも重ねられます。完全な半透明が必要な場合は「透過PNG連番 (ZIP)」をご利用ください。
            </p>

            <ExportSlider
              id="slider-magic-gif-threshold"
              label="透明度のしきい値"
              valueText={`${gifOptions.alphaThreshold} / 255`}
              value={gifOptions.alphaThreshold}
              min={1}
              max={254}
              step={1}
              onChange={(v) => updateGif({ alphaThreshold: v })}
            />
            <p className="text-[10px] text-zinc-500 -mt-1">
              この値未満の画素は常に完全透明になります。低くするとグローの裾まで残し、高くすると輪郭寄りだけを残します。
            </p>

            <div className="space-y-1.5">
              <span className="block text-xs font-medium text-zinc-200">
                ディザ（半透明の網点表現）
              </span>
              <div className="grid grid-cols-3 gap-1.5">
                {MAGIC_GIF_DITHER_MODES.map((m) => {
                  const disabled = m.id === 'full' && gifOptions.matteEnabled;
                  const active = gifOptions.dither === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={active}
                      disabled={disabled}
                      onClick={() => updateGif({ dither: m.id })}
                      className={`py-1 rounded-md border text-[11px] ${
                        disabled
                          ? 'border-white/5 bg-[#171b24] text-zinc-600 cursor-not-allowed'
                          : active
                            ? 'border-[#e5a93c] bg-[#e5a93c]/14 text-white cursor-pointer'
                            : 'border-white/10 bg-[#171b24] text-zinc-300 cursor-pointer'
                      }`}
                    >
                      {m.label}
                    </button>
                  );
                })}
              </div>
              <p className="text-[10px] text-zinc-500">
                {gifOptions.dither === 'off'
                  ? 'しきい値以上はすべて不透明。輪郭はくっきりしますが、グローの裾が段差になりやすくなります。'
                  : gifOptions.dither === 'edge'
                    ? 'しきい値〜その2倍の範囲だけを網点にして境界をなじませ、それより濃い部分は不透明のまま残します。線はくっきり、縁は自然になります（おすすめ）。'
                    : '半透明部分全体を透明度に応じた密度の網点で残します。どんな背景でも平均して元のグローに近く見えますが、半透明の線も点線状になります。'}
              </p>
            </div>

            <label className="flex items-start gap-2 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={gifOptions.matteEnabled}
                onChange={(e) => updateGif({ matteEnabled: e.target.checked })}
                className="accent-[#e5a93c] mt-0.5"
              />
              <span>
                背景色と合成する（任意・特定の背景専用）
                <span className="block text-[10px] text-zinc-500">
                  半透明部分を指定色と混ぜて不透明にします。その色の背景でだけ自然に見え、他の背景では縁が浮きます。
                </span>
              </span>
            </label>

            {gifOptions.matteEnabled && (
            <div className="space-y-1.5 pl-5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-200">
                  合成する背景色
                </span>
                <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
                  <span>カスタム</span>
                  <input
                    type="color"
                    aria-label="GIFグローの合成背景色"
                    value={gifOptions.matteColor}
                    onChange={(e) => updateGif({ matteColor: e.target.value })}
                    className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
                  />
                </label>
              </div>
              <div className="grid grid-cols-4 gap-1.5">
                {MAGIC_GIF_MATTE_SWATCHES.map((sw) => {
                  const active = gifOptions.matteColor === sw.color;
                  return (
                    <button
                      key={sw.color}
                      type="button"
                      aria-pressed={active}
                      onClick={() => updateGif({ matteColor: sw.color })}
                      className={`flex items-center justify-center gap-1 py-1 rounded-md border text-[10px] cursor-pointer ${
                        active
                          ? 'border-[#e5a93c] bg-[#e5a93c]/14 text-white'
                          : 'border-white/10 bg-[#171b24] text-zinc-300'
                      }`}
                    >
                      <span
                        className="w-3 h-3 rounded-full border border-white/30"
                        style={{ backgroundColor: sw.color }}
                      />
                      <span>{sw.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-200">縮小率</span>
                <div className="grid grid-cols-4 gap-1">
                  {MAGIC_GIF_SCALE_OPTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      aria-pressed={gifOptions.scalePercent === s}
                      onClick={() => updateGif({ scalePercent: s })}
                      className={`py-1.5 text-[10px] rounded-md border transition-colors cursor-pointer ${
                        gifOptions.scalePercent === s ? ACCENT_ACTIVE : ACCENT_IDLE
                      }`}
                    >
                      {s}%
                    </button>
                  ))}
                </div>
              </div>
              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-200">色数</span>
                <div className="grid grid-cols-3 gap-1">
                  {MAGIC_GIF_COLOR_OPTIONS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-pressed={gifOptions.maxColors === c}
                      onClick={() => updateGif({ maxColors: c })}
                      className={`py-1.5 text-[10px] rounded-md border transition-colors cursor-pointer ${
                        gifOptions.maxColors === c ? ACCENT_ACTIVE : ACCENT_IDLE
                      }`}
                    >
                      {c}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={gifOptions.cropToContent}
                onChange={(e) => updateGif({ cropToContent: e.target.checked })}
                className="accent-[#e5a93c]"
              />
              <span>描画のない余白を切り抜く（ファイルサイズ削減）</span>
            </label>

            <p className="text-[10px] text-zinc-400 font-mono-tabular">
              GIF: 最大 {gifMaxSize.width}×{gifMaxSize.height}px · {gifFrameCount}
              フレーム · 無限ループ
            </p>
            {config.fps > MAGIC_GIF_MAX_FPS && (
              <p className="text-[10px] text-zinc-400 leading-relaxed">
                GIFは{MAGIC_GIF_MAX_FPS}fpsを超える速度を正しく再生できないため、
                {config.fps}fpsは1フレームおきに{config.fps / Math.ceil(config.fps / MAGIC_GIF_MAX_FPS)}
                fpsで書き出します（再生時間は同じです）。
              </p>
            )}
          </div>
        )}

        {/* Action + FPS */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-200">
              アニメーション方向
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  ['appear', '出現'],
                  ['disappear', '消失'],
                ] as const
              ).map(([action, label]) => (
                <button
                  key={action}
                  type="button"
                  aria-pressed={config.action === action}
                  onClick={() => setAction(action)}
                  className={`py-1.5 px-1 text-xs rounded-md border transition-colors cursor-pointer ${
                    config.action === action ? ACCENT_ACTIVE : ACCENT_IDLE
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-200">
              フレームレート
            </span>
            <div className="grid grid-cols-3 gap-1">
              {MAGIC_EXPORT_FPS_OPTIONS.map((opt) => (
                <button
                  key={opt.fps}
                  type="button"
                  aria-pressed={config.fps === opt.fps}
                  title={opt.descJa}
                  onClick={() => update({ fps: opt.fps })}
                  className={`py-1.5 px-0.5 text-[11px] rounded-md border transition-colors cursor-pointer ${
                    config.fps === opt.fps ? ACCENT_ACTIVE : ACCENT_IDLE
                  }`}
                >
                  {opt.fps}fps
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Resolution */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="select-magic-export-resolution"
              className="text-xs font-medium text-zinc-200"
            >
              解像度プリセット
            </label>
            <span className="text-[10px] text-zinc-400 font-mono-tabular">
              {summary.width}×{summary.height}px
            </span>
          </div>
          <select
            id="select-magic-export-resolution"
            value={config.resolutionPreset}
            onChange={(e) =>
              update({
                resolutionPreset: e.target.value as MagicExportResolutionPreset,
              })
            }
            className="w-full bg-[#0d1016] border border-white/12 rounded px-2 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-[#e5a93c]"
          >
            {MAGIC_EXPORT_PRESETS.map((p) => (
              <option key={p.id} value={p.id}>
                {p.labelJa}
              </option>
            ))}
          </select>
          {activePreset && (
            <p className="text-[10px] text-zinc-400">{activePreset.aspectDesc}</p>
          )}

          {config.resolutionPreset === 'custom' && (
            <div className="space-y-2 rounded-md border border-white/10 bg-[#11141b] p-2">
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1 text-[11px] text-zinc-300">
                  <span>幅 (px)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label="カスタム幅 (px)"
                    min={config.keepAspectRatio ? 398 : 256}
                    max={config.keepAspectRatio ? 3360 : 3840}
                    step={2}
                    value={widthDraft}
                    onChange={(e) => setWidthDraft(e.target.value)}
                    onBlur={commitCustomSize}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCustomSize();
                    }}
                    className="w-full bg-[#0d1016] border border-white/12 rounded px-2 py-1 text-xs text-zinc-100 font-mono-tabular focus:outline-none focus:border-[#e5a93c]"
                  />
                </label>
                <label className="space-y-1 text-[11px] text-zinc-300">
                  <span>高さ (px)</span>
                  <input
                    type="number"
                    inputMode="numeric"
                    aria-label="カスタム高さ (px)"
                    min={256}
                    max={2160}
                    step={2}
                    value={heightDraft}
                    disabled={config.keepAspectRatio}
                    onChange={(e) => setHeightDraft(e.target.value)}
                    onBlur={commitCustomSize}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') commitCustomSize();
                    }}
                    className="w-full bg-[#0d1016] border border-white/12 rounded px-2 py-1 text-xs text-zinc-100 font-mono-tabular focus:outline-none focus:border-[#e5a93c] disabled:opacity-50"
                  />
                </label>
              </div>
              <label className="flex items-center gap-2 text-[11px] text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={config.keepAspectRatio}
                  onChange={(e) => update({ keepAspectRatio: e.target.checked })}
                  className="accent-[#e5a93c]"
                />
                <span>元比率 (14:9) を維持する</span>
              </label>
            </div>
          )}
        </div>

        {/* Progress range */}
        <div className="grid grid-cols-2 gap-3">
          <ExportSlider
            id="slider-magic-export-start"
            label="開始進行度"
            valueText={config.startProgress.toFixed(2)}
            value={config.startProgress}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => update({ startProgress: v })}
          />
          <ExportSlider
            id="slider-magic-export-end"
            label="終了進行度"
            valueText={config.endProgress.toFixed(2)}
            value={config.endProgress}
            min={0}
            max={1}
            step={0.01}
            onChange={(v) => update({ endProgress: v })}
          />
        </div>

        <ExportSlider
          id="slider-magic-export-speed"
          label="再生速度（書き出し尺に反映）"
          valueText={`${config.playbackSpeed.toFixed(2)}x`}
          value={config.playbackSpeed}
          min={0.25}
          max={2.5}
          step={0.05}
          onChange={(v) => update({ playbackSpeed: v })}
        />
        <ExportSlider
          id="slider-magic-export-duration"
          label="アニメーション時間"
          valueText={`${config.durationSec.toFixed(1)} 秒 · ${summary.totalFrames}フレーム`}
          value={config.durationSec}
          min={0.3}
          max={10}
          step={0.1}
          onChange={(v) => update({ durationSec: v })}
        />
        <ExportSlider
          id="slider-magic-export-margin"
          label="周囲の余白（発光・火花切れ防止）"
          valueText={`${Math.round(config.marginPercent)}%`}
          value={config.marginPercent}
          min={5}
          max={35}
          step={1}
          onChange={(v) => update({ marginPercent: v })}
        />
        <ExportSlider
          id="slider-magic-export-halo"
          label="透過ブルーム発光の広がり"
          valueText={`${Math.round(config.haloSpread * 100)}%`}
          value={config.haloSpread}
          min={0}
          max={1}
          step={0.01}
          onChange={(v) => update({ haloSpread: v })}
        />
        {!bloomAvailable && (
          <p className="text-[10px] text-zinc-400 leading-relaxed">
            魔法陣発光と燃焼発光がどちらも無効のため、ブルームは書き出しに適用されません。
          </p>
        )}
      </fieldset>

      {/* Export / Cancel */}
      {/* Distinct keys: the two buttons must not share a DOM node, or the
          colour transition fades the export button in from the cancel style. */}
      {running ? (
        <button
          key="cancel-export"
          type="button"
          onClick={handleCancel}
          disabled={cancelRequested}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-md border border-white/15 bg-[#1f2533] hover:bg-[#272f40] text-zinc-100 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-wait"
        >
          <Ban className="w-3.5 h-3.5" aria-hidden="true" />
          <span>{cancelRequested ? 'キャンセル中…' : '書き出しをキャンセル'}</span>
        </button>
      ) : (
        <button
          key="start-export"
          type="button"
          onClick={handleExport}
          className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 text-xs font-semibold rounded-md border border-[#e5a93c] bg-[#e5a93c] hover:bg-[#f0b84d] text-zinc-950 transition-colors cursor-pointer"
        >
          <WandSparkles className="w-3.5 h-3.5" aria-hidden="true" />
          <span>
            {webmSelected
              ? `透過WebM動画を書き出す (${summary.totalFrames}フレーム)`
              : gifMode
                ? `透過GIFを書き出す (${gifFrameCount}フレーム)`
                : `透過2D素材を書き出す (${summary.totalFrames}枚)`}
          </span>
        </button>
      )}

      {/* Progress / Result */}
      {showProgressCard && (
        <div
          role="status"
          aria-live="polite"
          className={`rounded-md border p-3 space-y-2 ${
            progress.phase === 'error'
              ? 'border-red-400/40 bg-red-950/30'
              : 'border-white/10 bg-[#11141b]'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-xs font-semibold text-zinc-100">
              {running && (
                <LoaderCircle
                  className="w-3.5 h-3.5 text-[#e5a93c] animate-spin"
                  aria-hidden="true"
                />
              )}
              {progress.phase === 'completed' && (
                <CircleCheck className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
              )}
              {progress.phase === 'error' && (
                <CircleAlert className="w-3.5 h-3.5 text-red-300" aria-hidden="true" />
              )}
              <span>{getMagicExportPhaseLabel(progress.phase, outputKind)}</span>
            </span>
            <span className="text-[11px] text-zinc-300 font-mono-tabular">
              {Math.round(progress.percent)}%
            </span>
          </div>
          <div
            className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden"
            role="progressbar"
            aria-label="書き出し進捗"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(progress.percent)}
          >
            <div
              className={`h-full rounded-full transition-[width] duration-150 ${
                progress.phase === 'error' ? 'bg-red-400' : 'bg-[#e5a93c]'
              }`}
              style={{ width: `${Math.max(0, Math.min(100, progress.percent))}%` }}
            />
          </div>

          {progress.totalFrames > 0 && progress.phase !== 'error' && (
            <p className="text-[10px] text-zinc-400 font-mono-tabular">
              {gifMode && progress.phase === 'encoding'
                ? `GIF変換 ${progress.currentFrame}/${progress.totalFrames}（解析→書き込み）`
                : `${progress.currentFrame}/${progress.totalFrames} フレーム`}{' '}
              · 経過{' '}
              {progress.elapsedSec.toFixed(1)}秒
              {running && ` · 残り ${formatTimeRemaining(progress.estimatedRemainingSec)}`}
            </p>
          )}

          {progress.phase === 'completed' && progress.outputBlob && (
            <div className="space-y-1.5">
              <p className="text-[10px] text-zinc-300 font-mono-tabular break-all">
                {progress.outputFileName} · {formatFileSize(progress.outputFileSizeBytes)}
              </p>
              {gifInfo && progress.outputFileName.endsWith('.gif') && (
                <p className="text-[10px] text-zinc-400 font-mono-tabular">{gifInfo}</p>
              )}
              <button
                type="button"
                onClick={handleRedownload}
                className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 text-xs font-medium rounded-md border border-white/15 bg-[#171b24] hover:bg-[#222836] text-zinc-100 transition-colors cursor-pointer"
              >
                <Download className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
                <span>もう一度ダウンロード</span>
              </button>
            </div>
          )}

          {progress.phase === 'error' && progress.errorMessage && (
            <p className="text-[11px] text-red-200 leading-relaxed">
              {progress.errorMessage}
            </p>
          )}
        </div>
      )}
    </div>
  );
};
