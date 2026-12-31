import React, { useRef } from 'react';
import { NumericSlider } from './NumericSlider';
import { DEFAULT_STUDIO_STATE } from '../studio/presets';
import {
  FileImage,
  Flame,
  Layers,
  Pause,
  Play,
  RotateCcw,
  ScrollText,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  CIRCLE_COLOR_SWATCHES,
  GLOW_COLOR_SWATCHES,
  PAPER_EDGE_STYLES,
  PAPER_TINT_SWATCHES,
  computePaperDimensions,
  isSupportedImageFile,
} from '../studio/magic';
import {
  BLOOM_EMBER_BRIGHTNESS_MAX,
  BLOOM_EMBER_BRIGHTNESS_MIN,
  BLOOM_EMBER_SHARE_SCALE_MAX,
  EMBER_CANDLE_GLOW_MAX,
  EMBER_SIZE_MAX,
  EMBER_RANGE_CM_MAX,
  EMBER_RANGE_CM_MIN,
  EMBER_RANGE_RADII,
  EMBER_SIZE_MIN,
  EMBER_TRAIL_MAX,
  SPARK_AMOUNT_MAX,
  computeHotEmberShare,
  computeSparkBurstCount,
} from '../studio/magicSparks';
import { computeFineSparkCount } from '../studio/fineSparks';
import {
  MAGIC_BURN_DIRECTIONS,
  type MagicBurnRuntimeState,
  computeCenterOutBurnRadius,
} from '../studio/magicBurn';
import type {
  MagicExportConfig,
  MagicExportProgressState,
} from '../studio/magicExportTypes';
import {
  PAPER_IMAGE_OFFSET_LIMIT,
  PAPER_IMAGE_SCALE_MAX,
  PAPER_IMAGE_SCALE_MIN,
  PAPER_WHITE_KEY_SOFTNESS_MAX,
  PAPER_WHITE_KEY_THRESHOLD_MAX,
} from '../studio/paperImage';
import {
  MAGIC_SPIN_EASE_MAX_SEC,
  MAGIC_SPIN_EASE_MIN_SEC,
  MAGIC_SPIN_SPEED_MAX_DEG,
  MAGIC_SPIN_SPEED_MIN_DEG,
  clampSpinSettings,
} from '../studio/magicSpin';
import {
  MAGIC_BURN_COLOR_DEFAULT,
  MAGIC_BURN_COLOR_IDS,
  MAGIC_BURN_COLOR_LABELS,
  paletteSwatchCss,
} from '../studio/magicBurnPalette';
import type { MagicBurnAction, MagicSettings, PaperImageFit } from '../studio/types';
import { MagicExportSection } from './MagicExportSection';
import { PaperImagePreview } from './PaperImagePreview';

const PAPER_IMAGE_FIT_OPTIONS: Array<{ id: PaperImageFit; labelJa: string; descJa: string }> = [
  { id: 'cover', labelJa: '紙全体を覆う', descJa: '紙いっぱいに広げ、はみ出た部分は切り取ります' },
  { id: 'contain', labelJa: '画像全体を表示', descJa: '画像全体を紙の中に収めます' },
];

/** Placement reset (also applied when a new paper image is loaded). */
const PAPER_IMAGE_PLACEMENT_RESET: Partial<MagicSettings> = {
  paperImageFit: 'cover',
  paperImageScaleX: 1,
  paperImageScaleY: 1,
  paperImageAspectLocked: true,
  paperImageOffsetX: 0,
  paperImageOffsetY: 0,
};

const MAGIC_DEFAULTS = DEFAULT_STUDIO_STATE.magic;

interface MagicPaperPanelProps {
  magic: MagicSettings;
  burnRuntime: MagicBurnRuntimeState;
  onUpdateMagic: (patch: Partial<MagicSettings>) => void;
  onTriggerBurnAction: (action: MagicBurnAction) => void;
  onTriggerFlash: () => void;
  onPlayBurn: () => void;
  onPauseBurn: () => void;
  onReplayBurn: () => void;
  onExportMagicAnimation: (
    config: MagicExportConfig,
    onProgress: (state: MagicExportProgressState) => void,
  ) => Promise<MagicExportProgressState>;
  onCancelMagicExport: () => void;
  onErrorNotice: (msg: string) => void;
}

interface MiniToggleProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const MiniToggle: React.FC<MiniToggleProps> = ({
  id,
  label,
  description,
  checked,
  onChange,
}) => (
  <div className="flex items-center justify-between gap-3 py-1.5">
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="block text-xs font-medium text-zinc-100 cursor-pointer"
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
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e5a93c] ${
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

export const MagicPaperPanel: React.FC<MagicPaperPanelProps> = ({
  magic,
  burnRuntime,
  onUpdateMagic,
  onTriggerBurnAction,
  onTriggerFlash,
  onPlayBurn,
  onPauseBurn,
  onReplayBurn,
  onExportMagicAnimation,
  onCancelMagicExport,
  onErrorNotice,
}) => {
  const paperInputRef = useRef<HTMLInputElement | null>(null);
  const circleInputRef = useRef<HTMLInputElement | null>(null);
  // Missing spin values (older settings) show as the defaults
  const spin = clampSpinSettings(magic);

  const burnStatusLabel =
    burnRuntime.status === 'playing'
      ? '再生中'
      : burnRuntime.status === 'paused'
        ? '停止中'
        : burnRuntime.status === 'completed'
          ? '完了'
          : '待機中';

  const dims = computePaperDimensions(magic.paperSize);
  const autoEmberRangeCm = Math.min(
    EMBER_RANGE_CM_MAX,
    Math.max(EMBER_RANGE_CM_MIN, Math.round(computeCenterOutBurnRadius(magic) * dims.depth * EMBER_RANGE_RADII * 100)),
  );
  const emberRangeAuto = !((magic.emberRangeCm ?? 0) > 0);
  const activeEdgeMeta = PAPER_EDGE_STYLES.find(
    (s) => s.id === magic.paperEdgeStyle,
  );

  const readFileAsDataUrl = (
    file: File,
    onLoaded: (dataUrl: string) => void,
    kindLabel: string,
  ) => {
    if (!isSupportedImageFile(file)) {
      onErrorNotice(
        `${kindLabel}の形式が未対応です（PNG / JPG / JPEG / WebP を選択してください）。`,
      );
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.startsWith('data:')) {
        onLoaded(reader.result);
      } else {
        onErrorNotice(`${kindLabel}の読み込みに失敗しました。`);
      }
    };
    reader.onerror = () => {
      onErrorNotice(`${kindLabel}の読み込み中にエラーが発生しました。`);
    };
    reader.readAsDataURL(file);
  };

  const handlePaperFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    readFileAsDataUrl(
      file,
      (dataUrl) => {
        onUpdateMagic({
          paperTextureUrl: dataUrl,
          paperTextureName: file.name,
          ...PAPER_IMAGE_PLACEMENT_RESET,
        });
      },
      '紙テクスチャ画像',
    );
  };

  const handleCircleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    readFileAsDataUrl(
      file,
      (dataUrl) => {
        onUpdateMagic({
          customImageUrl: dataUrl,
          customImageName: file.name,
          visible: true,
        });
      },
      '魔法陣画像',
    );
  };

  return (
    <section className="space-y-5">
      {/* ======================= */}
      {/* Section 1: 紙の設定       */}
      {/* ======================= */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
            <ScrollText className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>紙の設定</span>
          </h3>
          <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-[#1b202b] border border-white/10 text-zinc-300">
            14:9 固定 ({(dims.width * 100).toFixed(1)}×{(dims.depth * 100).toFixed(1)}cm)
          </span>
        </div>

        {/* Paper Texture Upload */}
        <div className="rounded-lg bg-[#161a23] border border-white/10 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
              <FileImage className="w-3.5 h-3.5 text-zinc-400" aria-hidden="true" />
              <span>紙テクスチャ画像</span>
            </span>
            <span className="text-[10px] text-zinc-400">PNG / JPG / WebP</span>
          </div>
          <p className="text-[11px] text-zinc-400 truncate">
            現在: {magic.paperTextureName ?? 'デフォルト（古びた羊皮紙）'}
          </p>
          <input
            ref={paperInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            onChange={handlePaperFileChange}
            className="hidden"
            aria-label="紙テクスチャ画像を選択"
            data-testid="paper-texture-input"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => paperInputRef.current?.click()}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#1f2533] hover:bg-[#272f40] text-zinc-100 border border-white/15 rounded-md transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
              <span>紙画像を差し替え</span>
            </button>
            {magic.paperTextureUrl && (
              <button
                type="button"
                onClick={() =>
                  onUpdateMagic({
                    paperTextureUrl: null,
                    paperTextureName: null,
                  })
                }
                className="flex items-center justify-center gap-1 px-2.5 py-2 text-xs text-zinc-300 bg-[#12151c] hover:text-white border border-white/12 rounded-md cursor-pointer"
                title="デフォルトの古びた羊皮紙に戻す"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>戻す</span>
              </button>
            )}
          </div>
          {magic.paperTextureUrl && (
            <div
              className="pt-2 mt-1 border-t border-white/10 space-y-2"
              data-testid="paper-image-controls"
            >
              <PaperImagePreview magic={magic} />

              <div className="space-y-1.5">
                <span className="block text-xs font-medium text-zinc-200">配置</span>
                <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="紙画像の配置">
                  {PAPER_IMAGE_FIT_OPTIONS.map((opt) => {
                    const active = magic.paperImageFit === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onUpdateMagic({ paperImageFit: opt.id })}
                        className={`py-1.5 px-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold'
                            : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                        }`}
                        title={opt.descJa}
                      >
                        {opt.labelJa}
                      </button>
                    );
                  })}
                </div>
              </div>

              <MiniToggle
                id="toggle-paper-image-aspect"
                label="縦横比を固定"
                description="元画像の縦横比を保ったまま拡大・縮小します"
                checked={magic.paperImageAspectLocked}
                onChange={(locked) =>
                  onUpdateMagic(
                    locked
                      ? { paperImageAspectLocked: true, paperImageScaleY: magic.paperImageScaleX }
                      : { paperImageAspectLocked: false },
                  )
                }
              />
              {magic.paperImageAspectLocked ? (
                <NumericSlider
                  id="slider-paper-image-scale"
                  label="画像サイズ"
                  size="md"
                  decimals={0}
                  factor={100}
                  unit="%"
                  defaultValue={MAGIC_DEFAULTS.paperImageScaleX}
                  value={magic.paperImageScaleX}
                  min={PAPER_IMAGE_SCALE_MIN}
                  max={PAPER_IMAGE_SCALE_MAX}
                  step={0.01}
                  onChange={(v) => onUpdateMagic({ paperImageScaleX: v, paperImageScaleY: v })}
                />
              ) : (
                <>
                  <NumericSlider
                    id="slider-paper-image-scale-x"
                    label="画像の横幅"
                    size="md"
                    decimals={0}
                    factor={100}
                    unit="%"
                    defaultValue={MAGIC_DEFAULTS.paperImageScaleX}
                    value={magic.paperImageScaleX}
                    min={PAPER_IMAGE_SCALE_MIN}
                    max={PAPER_IMAGE_SCALE_MAX}
                    step={0.01}
                    onChange={(v) => onUpdateMagic({ paperImageScaleX: v })}
                  />
                  <NumericSlider
                    id="slider-paper-image-scale-y"
                    label="画像の高さ"
                    size="md"
                    decimals={0}
                    factor={100}
                    unit="%"
                    defaultValue={MAGIC_DEFAULTS.paperImageScaleY}
                    value={magic.paperImageScaleY}
                    min={PAPER_IMAGE_SCALE_MIN}
                    max={PAPER_IMAGE_SCALE_MAX}
                    step={0.01}
                    onChange={(v) => onUpdateMagic({ paperImageScaleY: v })}
                  />
                </>
              )}
              <NumericSlider
                id="slider-paper-image-offset-x"
                label="位置（左右）"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={MAGIC_DEFAULTS.paperImageOffsetX}
                value={magic.paperImageOffsetX}
                min={-PAPER_IMAGE_OFFSET_LIMIT}
                max={PAPER_IMAGE_OFFSET_LIMIT}
                step={0.01}
                onChange={(v) => onUpdateMagic({ paperImageOffsetX: v })}
              />
              <NumericSlider
                id="slider-paper-image-offset-y"
                label="位置（前後）"
                size="md"
                decimals={0}
                factor={100}
                unit="%"
                defaultValue={MAGIC_DEFAULTS.paperImageOffsetY}
                value={magic.paperImageOffsetY}
                min={-PAPER_IMAGE_OFFSET_LIMIT}
                max={PAPER_IMAGE_OFFSET_LIMIT}
                step={0.01}
                onChange={(v) => onUpdateMagic({ paperImageOffsetY: v })}
              />
              <button
                type="button"
                onClick={() => onUpdateMagic(PAPER_IMAGE_PLACEMENT_RESET)}
                className="w-full flex items-center justify-center gap-1 px-2.5 py-1.5 text-[11px] text-zinc-300 bg-[#12151c] hover:text-white border border-white/12 rounded-md cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>配置とサイズをリセット</span>
              </button>

              <div className="pt-1 border-t border-white/10">
                <MiniToggle
                  id="toggle-paper-white-key"
                  label="白背景を除去"
                  description="透過のない画像の白い背景を「紙のない部分」として抜きます"
                  checked={magic.paperWhiteKeyEnabled}
                  onChange={(v) => onUpdateMagic({ paperWhiteKeyEnabled: v })}
                />
                {magic.paperWhiteKeyEnabled && (
                  <>
                    <NumericSlider
                      id="slider-paper-white-key-threshold"
                      label="白判定のしきい値"
                      size="md"
                      decimals={0}
                      factor={100}
                      unit="%"
                      defaultValue={MAGIC_DEFAULTS.paperWhiteKeyThreshold}
                      value={magic.paperWhiteKeyThreshold}
                      min={0}
                      max={PAPER_WHITE_KEY_THRESHOLD_MAX}
                      step={0.01}
                      onChange={(v) => onUpdateMagic({ paperWhiteKeyThreshold: v })}
                    />
                    <NumericSlider
                      id="slider-paper-white-key-softness"
                      label="境界のなめらかさ"
                      size="md"
                      decimals={0}
                      factor={100}
                      unit="%"
                      defaultValue={MAGIC_DEFAULTS.paperWhiteKeySoftness}
                      value={magic.paperWhiteKeySoftness}
                      min={0}
                      max={PAPER_WHITE_KEY_SOFTNESS_MAX}
                      step={0.01}
                      onChange={(v) => onUpdateMagic({ paperWhiteKeySoftness: v })}
                    />
                    <MiniToggle
                      id="toggle-paper-white-key-edge-only"
                      label="外周につながる白だけ除去"
                      description="画像の内側にある白い文字や模様は残します（オフ：白い部分をすべて除去）"
                      checked={magic.paperWhiteKeyEdgeOnly}
                      onChange={(v) => onUpdateMagic({ paperWhiteKeyEdgeOnly: v })}
                    />
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Paper Color Tone */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">紙の色味</span>
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
              <span>カスタム</span>
              <input
                type="color"
                aria-label="紙の色味カスタム"
                value={magic.paperTint}
                onChange={(e) => onUpdateMagic({ paperTint: e.target.value })}
                className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
              />
            </label>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {PAPER_TINT_SWATCHES.map((sw) => {
              const active =
                magic.paperTint.toLowerCase() === sw.color.toLowerCase();
              return (
                <button
                  key={sw.color}
                  type="button"
                  onClick={() => onUpdateMagic({ paperTint: sw.color })}
                  className={`flex items-center justify-center gap-1 py-1.5 px-1 rounded-md border text-[11px] cursor-pointer transition-colors ${
                    active
                      ? 'border-[#e5a93c] bg-[#e5a93c]/14 text-white'
                      : 'border-white/10 bg-[#171b24] text-zinc-300 hover:border-white/25'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full border border-black/30 shrink-0"
                    style={{ backgroundColor: sw.color }}
                  />
                  <span className="truncate">{sw.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Paper Edge Style */}
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">端の形状</span>
            <span className="text-[11px] text-zinc-400">
              {activeEdgeMeta?.descJa}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {PAPER_EDGE_STYLES.map((style) => {
              const active = magic.paperEdgeStyle === style.id;
              return (
                <button
                  key={style.id}
                  type="button"
                  onClick={() => onUpdateMagic({ paperEdgeStyle: style.id })}
                  className={`py-1.5 px-1 text-[11px] font-medium rounded-md border transition-colors cursor-pointer ${
                    active
                      ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold'
                      : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                  }`}
                >
                  {style.labelJa}
                </button>
              );
            })}
          </div>
        </div>

        {/* Paper Physical & Material Sliders */}
        <div className="space-y-0.5 pt-1">
          <NumericSlider
            id="slider-paper-size"
            label="紙のサイズ（14:9維持）"
            size="md"
            decimals={0}
            factor={100}
            unit="%"
            defaultValue={MAGIC_DEFAULTS.paperSize}
            value={magic.paperSize}
            min={0.65}
            max={1.3}
            step={0.01}
            onChange={(v) => onUpdateMagic({ paperSize: v })}
          />
          <NumericSlider
            id="slider-paper-aging"
            label="経年劣化（シミ・色ムラ・焼け）"
            size="md"
            decimals={0}
            factor={100}
            unit="%"
            defaultValue={MAGIC_DEFAULTS.paperAging}
            value={magic.paperAging}
            min={0}
            max={1}
            step={0.02}
            onChange={(v) => onUpdateMagic({ paperAging: v })}
          />
          <NumericSlider
            id="slider-paper-roughness"
            label="表面の粗さ（繊維の凹凸）"
            size="md"
            decimals={0}
            factor={100}
            unit="%"
            defaultValue={MAGIC_DEFAULTS.paperRoughness}
            value={magic.paperRoughness}
            min={0.15}
            max={1}
            step={0.02}
            onChange={(v) => onUpdateMagic({ paperRoughness: v })}
          />
          <NumericSlider
            id="slider-paper-thickness"
            label="紙の厚み"
            size="md"
            decimals={1}
            factor={1000}
            unit="mm"
            defaultValue={MAGIC_DEFAULTS.paperThickness}
            value={magic.paperThickness}
            min={0.0008}
            max={0.006}
            step={0.0002}
            onChange={(v) => onUpdateMagic({ paperThickness: v })}
          />
          <NumericSlider
            id="slider-paper-curl"
            label="紙の反り（四隅の浮き）"
            size="md"
            decimals={0}
            factor={100}
            unit="%"
            defaultValue={MAGIC_DEFAULTS.paperCurl}
            value={magic.paperCurl}
            min={0}
            max={1}
            step={0.02}
            onChange={(v) => onUpdateMagic({ paperCurl: v })}
          />
        </div>
      </div>

      {/* ======================= */}
      {/* Section 2: 魔法陣の設定    */}
      {/* ======================= */}
      <div className="pt-4 border-t border-white/12 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>魔法陣の設定</span>
          </h3>
          <span className="text-[10px] text-zinc-400 flex items-center gap-1">
            <Layers className="w-3 h-3" aria-hidden="true" />
            <span>独立レイヤー</span>
          </span>
        </div>

        <MiniToggle
          id="toggle-magic-visible"
          label="魔法陣を表示"
          description="非表示にすると無地の紙のみ撮影できます"
          checked={magic.visible}
          onChange={(v) => onUpdateMagic({ visible: v })}
        />

        {/* Magic Circle Image Upload */}
        <div className="rounded-lg bg-[#161a23] border border-white/10 p-3 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-medium text-zinc-200">
              魔法陣画像の差し替え
            </span>
            <span className="text-[10px] text-zinc-400">透過PNG対応</span>
          </div>
          <p className="text-[11px] text-zinc-400 truncate">
            現在: {magic.customImageName ?? '初期魔法陣（デフォルト）'}
          </p>
          <input
            ref={circleInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
            onChange={handleCircleFileChange}
            className="hidden"
            aria-label="魔法陣画像ファイルを選択"
            data-testid="magic-circle-input"
          />
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => circleInputRef.current?.click()}
              className="flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium bg-[#1f2533] hover:bg-[#272f40] text-zinc-100 border border-white/15 rounded-md transition-colors cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
              <span>魔法陣画像をアップロード</span>
            </button>
            {magic.customImageUrl && (
              <button
                type="button"
                onClick={() =>
                  onUpdateMagic({
                    customImageUrl: null,
                    customImageName: null,
                  })
                }
                className="flex items-center justify-center gap-1 px-2.5 py-2 text-xs text-zinc-300 bg-[#12151c] hover:text-white border border-white/12 rounded-md cursor-pointer"
                title="デフォルトの魔法陣に戻す"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                <span>戻す</span>
              </button>
            )}
          </div>
        </div>

        {/* Circle Ink / Line Color */}
        <div
          className={`space-y-2 ${!magic.visible ? 'opacity-45 pointer-events-none' : ''}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">魔法陣の色</span>
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
              <span>指定色</span>
              <input
                type="color"
                aria-label="魔法陣の色カスタム"
                value={magic.circleColor ?? '#281811'}
                onChange={(e) => onUpdateMagic({ circleColor: e.target.value })}
                className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
              />
            </label>
          </div>
          <div className="grid grid-cols-6 gap-1">
            {CIRCLE_COLOR_SWATCHES.map((sw) => {
              const active =
                sw.color === null
                  ? magic.circleColor === null
                  : magic.circleColor?.toLowerCase() === sw.color.toLowerCase();
              return (
                <button
                  key={sw.label}
                  type="button"
                  onClick={() => onUpdateMagic({ circleColor: sw.color })}
                  className={`flex flex-col items-center gap-1 py-1.5 px-1 rounded-md border text-[10px] cursor-pointer transition-colors ${
                    active
                      ? 'border-[#e5a93c] bg-[#e5a93c]/14 text-white'
                      : 'border-white/10 bg-[#171b24] text-zinc-300 hover:border-white/25'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/25"
                    style={{
                      background:
                        sw.color ??
                        'conic-gradient(#d49a3a, #9e1c24, #42a5e8, #281811, #d49a3a)',
                    }}
                  />
                  <span>{sw.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Transform & Blend Controls */}
        <div
          className={`space-y-0.5 ${!magic.visible ? 'opacity-45 pointer-events-none' : ''}`}
        >
          <NumericSlider
            id="slider-magic-scale"
            label="魔法陣の大きさ"
            size="md"
            decimals={0}
            factor={100}
            unit="%"
            defaultValue={MAGIC_DEFAULTS.circleScale}
            value={magic.circleScale}
            min={0.35}
            max={1.25}
            step={0.01}
            disabled={!magic.visible}
            onChange={(v) => onUpdateMagic({ circleScale: v })}
          />
          <NumericSlider
            id="slider-magic-offset-x"
            label="位置 X（左右）"
            size="md"
            decimals={0}
            factor={100}
            unit="%"
            signed
            defaultValue={MAGIC_DEFAULTS.circleOffsetX}
            value={magic.circleOffsetX}
            min={-0.45}
            max={0.45}
            step={0.01}
            disabled={!magic.visible}
            onChange={(v) => onUpdateMagic({ circleOffsetX: v })}
          />
          <NumericSlider
            id="slider-magic-offset-y"
            label="位置 Y（上下）"
            size="md"
            decimals={0}
            factor={100}
            unit="%"
            signed
            defaultValue={MAGIC_DEFAULTS.circleOffsetY}
            value={magic.circleOffsetY}
            min={-0.45}
            max={0.45}
            step={0.01}
            disabled={!magic.visible}
            onChange={(v) => onUpdateMagic({ circleOffsetY: v })}
          />
          <NumericSlider
            id="slider-magic-rotation"
            label="回転角度"
            size="md"
            decimals={0}
            unit="°"
            defaultValue={MAGIC_DEFAULTS.circleRotationDeg}
            value={magic.circleRotationDeg}
            min={-180}
            max={180}
            step={1}
            disabled={!magic.visible}
            onChange={(v) => onUpdateMagic({ circleRotationDeg: v })}
          />
          {(magic.circleOffsetX !== 0 ||
            magic.circleOffsetY !== 0 ||
            magic.circleRotationDeg !== 0) && (
            <div className="pt-1 pb-1">
              <button
                type="button"
                onClick={() =>
                  onUpdateMagic({
                    circleOffsetX: 0,
                    circleOffsetY: 0,
                    circleRotationDeg: 0,
                  })
                }
                className="text-[11px] text-zinc-300 hover:text-white underline underline-offset-2 cursor-pointer"
              >
                位置と回転を中央へリセット
              </button>
            </div>
          )}
          <NumericSlider
            id="slider-magic-opacity"
            label="透明度（不透明度）"
            size="md"
            decimals={0}
            factor={100}
            unit="%"
            defaultValue={MAGIC_DEFAULTS.circleOpacity}
            value={magic.circleOpacity}
            min={0}
            max={1}
            step={0.02}
            disabled={!magic.visible}
            onChange={(v) => onUpdateMagic({ circleOpacity: v })}
          />
          <NumericSlider
            id="slider-magic-glow"
            label="発光強度"
            size="md"
            decimals={2}
            defaultValue={MAGIC_DEFAULTS.glowIntensity}
            value={magic.glowIntensity}
            min={0}
            max={2.5}
            step={0.05}
            disabled={!magic.visible}
            onChange={(v) => onUpdateMagic({ glowIntensity: v })}
          />
        </div>

        {/* Glow Color */}
        <div
          className={`space-y-2 ${!magic.visible ? 'opacity-45 pointer-events-none' : ''}`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">発光色</span>
            <label className="flex items-center gap-1.5 text-[11px] text-zinc-400 cursor-pointer">
              <span>カスタム</span>
              <input
                type="color"
                aria-label="魔法陣の発光色カスタム"
                value={magic.glowColor}
                onChange={(e) => onUpdateMagic({ glowColor: e.target.value })}
                className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
              />
            </label>
          </div>
          <div className="grid grid-cols-5 gap-1.5">
            {GLOW_COLOR_SWATCHES.map((sw) => {
              const active =
                magic.glowColor.toLowerCase() === sw.color.toLowerCase();
              return (
                <button
                  key={sw.color}
                  type="button"
                  onClick={() => onUpdateMagic({ glowColor: sw.color })}
                  className={`flex flex-col items-center gap-1 py-1.5 rounded-md border text-[10px] cursor-pointer ${
                    active
                      ? 'border-[#e5a93c] bg-[#e5a93c]/14 text-white'
                      : 'border-white/10 bg-[#171b24] text-zinc-300'
                  }`}
                >
                  <span
                    className="w-4 h-4 rounded-full border border-white/25"
                    style={{ backgroundColor: sw.color }}
                  />
                  <span>{sw.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Light on the surroundings: a warm light at the circle centre, only with events */}
        <div
          className={`space-y-1 rounded-md border border-white/10 bg-[#11151d] px-2.5 py-2 ${
            !magic.visible ? 'opacity-45 pointer-events-none' : ''
          }`}
        >
          <div className="divide-y divide-white/8">
            <MiniToggle
              id="toggle-circle-light"
              label="出現時に周囲を照らす"
              description="出現のときだけ、暖色の光で紙・机・蝋燭を照らし、ゆっくり消えます（常時点灯はしません）。発動ボタンの閃光と火の粉の光はこの設定に関係なく出ます"
              checked={magic.circleLightEnabled !== false}
              onChange={(v) => onUpdateMagic({ circleLightEnabled: v })}
            />
            <MiniToggle
              id="toggle-circle-light-shadows"
              label="魔法陣の光で影を落とす"
              description="光っている間、蝋燭の濃い影が魔法陣と反対側へ伸びます"
              checked={magic.circleLightShadows !== false}
              onChange={(v) => onUpdateMagic({ circleLightShadows: v })}
            />
          </div>
          <NumericSlider
            id="slider-circle-light-intensity"
            label="周囲への光の強さ"
            size="md"
            decimals={2}
            defaultValue={MAGIC_DEFAULTS.circleLightIntensity}
            value={magic.circleLightIntensity ?? 1}
            min={0}
            max={3}
            step={0.05}
            disabled={!magic.visible}
            onChange={(v) => onUpdateMagic({ circleLightIntensity: v })}
          />
          <NumericSlider
            id="slider-circle-candle-reflect"
            label="蝋燭への光の反射"
            size="md"
            decimals={2}
            unit="倍"
            defaultValue={MAGIC_DEFAULTS.circleCandleReflect}
            value={magic.circleCandleReflect ?? 1}
            min={0}
            max={3}
            step={0.05}
            disabled={!magic.visible}
            onChange={(v) => onUpdateMagic({ circleCandleReflect: v })}
          />
          <NumericSlider
            id="slider-circle-candle-gloss"
            label="反射のツヤ（鋭さ）"
            size="md"
            decimals={2}
            defaultValue={MAGIC_DEFAULTS.circleCandleGloss}
            value={magic.circleCandleGloss ?? 0.85}
            min={0}
            max={1}
            step={0.01}
            disabled={!magic.visible}
            onChange={(v) => onUpdateMagic({ circleCandleGloss: v })}
          />
        </div>

        {/* Burn Away Appear / Disappear Controls */}
        <div
          className={`pt-3 border-t border-white/10 space-y-3 ${
            !magic.visible ? 'opacity-45 pointer-events-none' : ''
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
              <Flame className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
              <span>Burn Away 出現・消失演出</span>
            </h4>
            <span className="text-[10px] font-mono-tabular px-2 py-0.5 rounded bg-[#1b202b] border border-white/10 text-zinc-300">
              {burnRuntime.action === 'appear' ? '出現' : '消失'} · {burnStatusLabel}
            </span>
          </div>

          {/* Direction Selector */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-200">
              進行方向
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              {MAGIC_BURN_DIRECTIONS.map((dir) => {
                const active = magic.burnDirection === dir.id;
                return (
                  <button
                    key={dir.id}
                    type="button"
                    disabled={!magic.visible}
                    onClick={() => onUpdateMagic({ burnDirection: dir.id })}
                    title={dir.shortDesc}
                    className={`py-1.5 px-2 text-xs font-medium rounded-md border transition-colors cursor-pointer ${
                      dir.id === 'center-out' ? 'col-span-2 ' : ''
                    }${
                      active
                        ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold'
                        : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {dir.labelJa}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Burn colour, appear and disappear (burn front / afterglow only; ink, glow, light, sparks unchanged) */}
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-zinc-200">燃焼色（出現・消失）</span>
            <div className="grid grid-cols-3 gap-1" role="group" aria-label="燃焼色（出現・消失）">
              {MAGIC_BURN_COLOR_IDS.map((id) => {
                const active = (magic.burnColor ?? MAGIC_BURN_COLOR_DEFAULT) === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    disabled={!magic.visible}
                    onClick={() => onUpdateMagic({ burnColor: id })}
                    title={MAGIC_BURN_COLOR_LABELS[id]}
                    className={`flex flex-col items-center gap-1 py-1.5 px-1 text-[10px] font-medium rounded-md border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      active
                        ? 'bg-[#2a2416] border-[#e5a93c] text-zinc-100'
                        : 'bg-[#171b24] border-white/10 text-zinc-400 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-white/20"
                      style={{ background: paletteSwatchCss(id) }}
                      aria-hidden="true"
                    />
                    <span className="leading-none whitespace-nowrap">{MAGIC_BURN_COLOR_LABELS[id]}</span>
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-zinc-500 leading-relaxed">
              出現と消失の燃焼（境界・残光・焦げ）の色だけが変わります。魔法陣の線・発光色・周囲の光・火の粉の色は変わりません。
            </p>
          </div>

          <MiniToggle
            id="toggle-magic-spin-on-appear"
            label="出現時に回転する"
            description="OFFにすると出現アニメーション中は回転しません（出現・燃焼の進行は同じ）"
            checked={magic.spinOnAppear !== false}
            onChange={(v) => onUpdateMagic({ spinOnAppear: v })}
          />

          {/* Spin: speed / ease in / ease out (clockwise, fixed). Starts with the appear. */}
          <div className="space-y-0.5">
            <NumericSlider
              id="slider-magic-spin-speed"
              label="回転速度（時計回り）"
              note={
                  spin.speedDegPerSec > 0
                    ? `${(360 / spin.speedDegPerSec).toFixed(1)}秒で1回転`
                    : '回転しない'
                }
              size="md"
              decimals={0}
              unit="°/秒"
              defaultValue={MAGIC_DEFAULTS.spinSpeedDegPerSec}
              value={spin.speedDegPerSec}
              min={MAGIC_SPIN_SPEED_MIN_DEG}
              max={MAGIC_SPIN_SPEED_MAX_DEG}
              step={1}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ spinSpeedDegPerSec: v })}
            />
            <NumericSlider
              id="slider-magic-spin-ease-in"
              label="回転開始のイーズイン"
              size="md"
              decimals={1}
              unit="秒"
              defaultValue={MAGIC_DEFAULTS.spinEaseInSec}
              value={spin.easeInSec}
              min={MAGIC_SPIN_EASE_MIN_SEC}
              max={MAGIC_SPIN_EASE_MAX_SEC}
              step={0.1}
              disabled={!magic.visible || spin.speedDegPerSec <= 0}
              onChange={(v) => onUpdateMagic({ spinEaseInSec: v })}
            />
            <NumericSlider
              id="slider-magic-spin-ease-out"
              label="回転停止のイーズアウト"
              size="md"
              decimals={1}
              unit="秒"
              defaultValue={MAGIC_DEFAULTS.spinEaseOutSec}
              value={spin.easeOutSec}
              min={MAGIC_SPIN_EASE_MIN_SEC}
              max={MAGIC_SPIN_EASE_MAX_SEC}
              step={0.1}
              disabled={!magic.visible || spin.speedDegPerSec <= 0}
              onChange={(v) => onUpdateMagic({ spinEaseOutSec: v })}
            />
          </div>

          {/* Spin after appear: 継続 / 停止 (spin always starts with the appear and runs during it) */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-zinc-200">出現後の回転</span>
            </div>
            <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="出現後の回転">
              {(
                [
                  { id: 'continue', label: '継続' },
                  { id: 'stop', label: '停止' },
                ] as const
              ).map((opt) => {
                const active = magic.spinAfterAppear === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    disabled={!magic.visible}
                    onClick={() => onUpdateMagic({ spinAfterAppear: opt.id })}
                    className={`py-1.5 px-2 text-xs font-medium rounded-md border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                      active
                        ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold'
                        : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
            <p className="text-[10px] text-zinc-500 leading-relaxed">
              {spin.speedDegPerSec <= 0
                ? '回転速度が0°/秒のため回転しません（出現・燃焼・発光は通常どおり動作します）。'
                : magic.spinOnAppear === false
                  ? magic.spinAfterAppear === 'stop'
                    ? '「出現時に回転する」がOFFで出現後も「停止」のため、回転しません。'
                    : '出現中は回転せず、出現が完了した瞬間からイーズインで回り始めます。'
                  : magic.spinAfterAppear === 'stop'
                    ? '出現の開始と同時にイーズインで回り始め、出現が完了する瞬間にイーズアウトで止まります（消失中も止まったまま）。'
                    : '出現の開始と同時にイーズインで回り始め、出現の完了後も回り続けます。'}
              燃焼エフェクトは回転の影響を受けません。
            </p>
          </div>

          {/* Action Buttons: 出現 / 消失 */}
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={!magic.visible}
              onClick={() => onTriggerBurnAction('appear')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-md border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                burnRuntime.action === 'appear' && burnRuntime.status === 'playing'
                  ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                  : 'bg-[#1f2533] hover:bg-[#272f40] border-white/15 text-zinc-100'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
              <span>出現</span>
            </button>
            <button
              type="button"
              disabled={!magic.visible}
              onClick={() => onTriggerBurnAction('disappear')}
              className={`flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-semibold rounded-md border transition-colors cursor-pointer disabled:cursor-not-allowed ${
                burnRuntime.action === 'disappear' && burnRuntime.status === 'playing'
                  ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                  : 'bg-[#1f2533] hover:bg-[#272f40] border-white/15 text-zinc-100'
              }`}
            >
              <Flame className="w-3.5 h-3.5" aria-hidden="true" />
              <span>消失</span>
            </button>
          </div>

          {/* 発動: centre flash + flash light + sparks (any time, any number of times) */}
          <div className="rounded-md border border-[#e5a93c]/25 bg-[#161a22] px-2.5 py-2 space-y-1.5">
            <button
              type="button"
              id="btn-magic-flash"
              disabled={!magic.visible}
              onClick={onTriggerFlash}
              className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 text-sm font-semibold rounded-md border border-[#e5a93c] bg-[#e5a93c]/15 hover:bg-[#e5a93c]/30 active:bg-[#e5a93c]/45 text-[#ffd79a] transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Sparkles className="w-4 h-4" aria-hidden="true" />
              <span>発動（中心発光・火の粉）</span>
            </button>
            <p className="text-[10px] text-zinc-400">
              押すたびに中心が強く光り、周囲を一瞬照らして火花が舞います。「周囲への光」がOFFでも閃光は出ます。回転・燃焼・出現の進行は変わりません。
            </p>
            <NumericSlider
              id="slider-flash-strength"
              label="閃光の強さ"
              size="md"
              decimals={2}
              defaultValue={MAGIC_DEFAULTS.flashStrength}
              value={magic.flashStrength ?? 1}
              min={0}
              max={3}
              step={0.05}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ flashStrength: v })}
            />
            <NumericSlider
              id="slider-flash-size"
              label="閃光の大きさ"
              size="md"
              decimals={2}
              unit="倍"
              defaultValue={MAGIC_DEFAULTS.flashSize}
              value={magic.flashSize ?? 1}
              min={0.3}
              max={2.5}
              step={0.05}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ flashSize: v })}
            />
            <NumericSlider
              id="slider-spark-amount"
              label="火の粉の量"
              note={`${magic.emberFineEnabled === true ? computeFineSparkCount(magic.sparkAmount) : computeSparkBurstCount(magic.sparkAmount)}個`}
              size="md"
              decimals={2}
              unit="倍"
              defaultValue={MAGIC_DEFAULTS.sparkAmount}
              value={magic.sparkAmount ?? 1}
              min={0}
              max={SPARK_AMOUNT_MAX}
              step={0.05}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ sparkAmount: v })}
            />
            <MiniToggle
              id="toggle-ember-range-auto"
              label="火花の範囲を魔法陣に合わせる"
              description="オフにすると、下のスライダーで好きな広さにできます"
              checked={emberRangeAuto}
              onChange={(v) => onUpdateMagic({ emberRangeCm: v ? 0 : autoEmberRangeCm })}
            />
            <NumericSlider
              id="slider-ember-range"
              label="火花の範囲（半径）"
              size="md"
              decimals={1}
              unit="cm"
              note={emberRangeAuto ? '自動' : undefined}
              ends={['狭い', '広い']}
              logScale
              muted={emberRangeAuto}
              defaultValue={autoEmberRangeCm}
              value={emberRangeAuto ? autoEmberRangeCm : (magic.emberRangeCm ?? 0)}
              min={EMBER_RANGE_CM_MIN}
              max={EMBER_RANGE_CM_MAX}
              step={0.1}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ emberRangeCm: v })}
            />
            <NumericSlider
              id="slider-ember-size"
              label="火の粉の大きさ"
              size="md"
              decimals={2}
              unit="倍"
              defaultValue={MAGIC_DEFAULTS.emberSize}
              value={magic.emberSize ?? 1}
              min={EMBER_SIZE_MIN}
              max={EMBER_SIZE_MAX}
              step={0.05}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ emberSize: v })}
            />
            <NumericSlider
              id="slider-bloom-ember-brightness"
              label="ブルームの明るさ"
              size="md"
              decimals={1}
              unit="倍"
              defaultValue={MAGIC_DEFAULTS.bloomEmberBrightness}
              value={magic.bloomEmberBrightness ?? 7}
              min={BLOOM_EMBER_BRIGHTNESS_MIN}
              max={BLOOM_EMBER_BRIGHTNESS_MAX}
              step={0.5}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ bloomEmberBrightness: v })}
            />
            <NumericSlider
              id="slider-bloom-ember-share"
              label="ブルームの割合"
              note={`${Math.round(computeHotEmberShare(magic.sparkAmount, magic.bloomEmberShare) * 100)}%`}
              size="md"
              decimals={2}
              unit="倍"
              defaultValue={MAGIC_DEFAULTS.bloomEmberShare}
              value={magic.bloomEmberShare ?? 1}
              min={0}
              max={BLOOM_EMBER_SHARE_SCALE_MAX}
              step={0.05}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ bloomEmberShare: v })}
            />
            <MiniToggle
              id="toggle-ember-fine"
              label="繊細な火花にする"
              description="細い火花が勢いよく散り、途中ではじけて枝分かれし、金色から赤へ冷めて消えます（「線の火花」より優先）"
              checked={magic.emberFineEnabled === true}
              onChange={(v) => onUpdateMagic({ emberFineEnabled: v })}
            />
            {magic.emberFineEnabled === true && (
              <NumericSlider
                id="slider-ember-fine-float"
                label="宙を舞う割合"
                note="0%：はじけ散る　100%：全部が舞う"
                size="md"
                decimals={0}
                unit="%"
                defaultValue={(MAGIC_DEFAULTS.emberFineFloat ?? 0) * 100}
                value={Math.round((magic.emberFineFloat ?? 0) * 100)}
                min={0}
                max={100}
                step={5}
                disabled={!magic.visible}
                onChange={(v) => onUpdateMagic({ emberFineFloat: v / 100 })}
              />
            )}
            <MiniToggle
              id="toggle-ember-streak"
              label="線の火花にする"
              description="丸い火の粉の代わりに、細く明るい筋の火花が速く散ってすぐ消えます"
              checked={magic.emberStreakEnabled === true}
              onChange={(v) => onUpdateMagic({ emberStreakEnabled: v })}
            />
            <MiniToggle
              id="toggle-ember-rim"
              label="火の粉のまわりを少し暗くする"
              description="芯のまわりの薄い暗い縁。明るい紙の上（真上から）で見やすくなります"
              checked={magic.emberRimEnabled !== false}
              onChange={(v) => onUpdateMagic({ emberRimEnabled: v })}
            />
            <MiniToggle
              id="toggle-ember-spread"
              label="広い範囲から生まれる"
              description="オフにすると魔法陣の中心の一点から生まれます"
              checked={magic.emberSpreadEnabled !== false}
              onChange={(v) => onUpdateMagic({ emberSpreadEnabled: v })}
            />
            <MiniToggle
              id="toggle-ember-stagger"
              label="時間差で現れる"
              description="1回分の火の粉が約0.35秒かけて少しずつ現れます"
              checked={magic.emberStaggerEnabled !== false}
              onChange={(v) => onUpdateMagic({ emberStaggerEnabled: v })}
            />
            <MiniToggle
              id="toggle-ember-pop"
              label="生まれた直後に一瞬強く光る"
              description="出た直後の約0.3秒だけ明るくなります"
              checked={magic.emberPopEnabled === true}
              onChange={(v) => onUpdateMagic({ emberPopEnabled: v })}
            />
            <NumericSlider
              id="slider-ember-trail"
              label="火の粉の尾の長さ"
              size="md"
              decimals={2}
              unit="倍"
              defaultValue={MAGIC_DEFAULTS.emberTrail}
              value={magic.emberTrail ?? 1}
              min={0}
              max={EMBER_TRAIL_MAX}
              step={0.05}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ emberTrail: v })}
            />
            <MiniToggle
              id="toggle-ember-depth"
              label="手前の火の粉をボケさせる"
              description="カメラに近い粒は大きく柔らかく、奥の粒は小さくくっきり"
              checked={magic.emberDepthEnabled !== false}
              onChange={(v) => onUpdateMagic({ emberDepthEnabled: v })}
            />
            <NumericSlider
              id="slider-ember-candle-glow"
              label="蝋燭への映り込み"
              size="md"
              decimals={2}
              unit="倍"
              defaultValue={MAGIC_DEFAULTS.emberCandleGlow}
              value={magic.emberCandleGlow ?? 1}
              min={0}
              max={EMBER_CANDLE_GLOW_MAX}
              step={0.05}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ emberCandleGlow: v })}
            />
          </div>

          {/* Playback Controls: 再生 / 停止 / 最初から再生 */}
          <div className="grid grid-cols-[1fr_1fr_1.45fr] gap-1.5">
            <button
              type="button"
              disabled={!magic.visible || burnRuntime.status === 'playing'}
              onClick={onPlayBurn}
              className="flex items-center justify-center gap-1 py-1.5 px-2 text-xs font-medium rounded-md border border-white/15 bg-[#171b24] hover:bg-[#222836] text-zinc-100 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Play className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" aria-hidden="true" />
              <span>再生</span>
            </button>
            <button
              type="button"
              disabled={!magic.visible || burnRuntime.status !== 'playing'}
              onClick={onPauseBurn}
              className="flex items-center justify-center gap-1 py-1.5 px-2 text-xs font-medium rounded-md border border-white/15 bg-[#171b24] hover:bg-[#222836] text-zinc-100 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <Pause className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" aria-hidden="true" />
              <span>停止</span>
            </button>
            <button
              type="button"
              disabled={!magic.visible}
              onClick={onReplayBurn}
              className="flex items-center justify-center gap-1 py-1.5 px-2 text-[11px] font-medium rounded-md border border-white/15 bg-[#171b24] hover:bg-[#222836] text-zinc-100 transition-colors whitespace-nowrap cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#e5a93c] shrink-0" aria-hidden="true" />
              <span>最初から再生</span>
            </button>
          </div>

          {/* Progress Readout (0..1) */}
          <div className="rounded-md bg-[#0e1118] border border-white/10 px-2.5 py-2 space-y-1.5">
            <div className="flex items-center justify-between text-[11px]">
              <span className="text-zinc-300">進行度 (0〜1)</span>
              <span className="font-mono-tabular text-zinc-200">
                {burnRuntime.progress.toFixed(2)} ({Math.round(burnRuntime.progress * 100)}%)
              </span>
            </div>
            <div className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden">
              <div
                className="h-full bg-[#e5a93c] transition-[width] duration-75"
                style={{ width: `${Math.round(burnRuntime.progress * 100)}%` }}
              />
            </div>
          </div>

          {/* Burn Parameters */}
          <div className="space-y-0.5">
            <NumericSlider
              id="slider-burn-speed"
              label="アニメーション速度"
              size="md"
              decimals={2}
              unit="x"
              defaultValue={MAGIC_DEFAULTS.burnSpeed}
              value={magic.burnSpeed}
              min={0.25}
              max={2.5}
              step={0.05}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ burnSpeed: v })}
            />
            <NumericSlider
              id="slider-burn-edge-width"
              label="燃焼境界の幅"
              size="md"
              decimals={0}
              factor={100}
              unit="%"
              defaultValue={MAGIC_DEFAULTS.burnEdgeWidth}
              value={magic.burnEdgeWidth}
              min={0.02}
              max={0.22}
              step={0.01}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ burnEdgeWidth: v })}
            />
            <NumericSlider
              id="slider-burn-irregularity"
              label="境界の不規則さ"
              size="md"
              decimals={0}
              factor={100}
              unit="%"
              defaultValue={MAGIC_DEFAULTS.burnIrregularity}
              value={magic.burnIrregularity}
              min={0}
              max={1}
              step={0.02}
              disabled={!magic.visible}
              onChange={(v) => onUpdateMagic({ burnIrregularity: v })}
            />
          </div>

          {/* Independent Glow Toggles */}
          <div className="pt-1 border-t border-white/8 divide-y divide-white/8">
            <MiniToggle
              id="toggle-burn-glow"
              label="境界の発光"
              description="OFFにしてもBurn Awayの出現・消失自体は動作します"
              checked={magic.burnGlowEnabled}
              onChange={(v) => onUpdateMagic({ burnGlowEnabled: v })}
            />
            <MiniToggle
              id="toggle-circle-glow"
              label="魔法陣全体の発光"
              description="境界の発光とは独立してON/OFFできます"
              checked={magic.circleGlowEnabled}
              onChange={(v) => onUpdateMagic({ circleGlowEnabled: v })}
            />
            <MiniToggle
              id="toggle-magic-animation"
              label="発光パルス・アニメーション"
              description="有効にすると魔法陣の輝きが呼吸するように明滅します"
              checked={magic.animationEnabled}
              onChange={(v) => onUpdateMagic({ animationEnabled: v })}
            />
          </div>
        </div>
      </div>

      <MagicExportSection
        magic={magic}
        onExport={onExportMagicAnimation}
        onCancelExport={onCancelMagicExport}
        onErrorNotice={onErrorNotice}
      />
    </section>
  );
};
