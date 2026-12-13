import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Globe,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import { TIME_OF_DAY_ORDER, TIME_OF_DAY_PRESETS } from '../studio/presets';
import {
  DEFAULT_SKYBOX_SETTINGS,
  SKYBOX_RESOLUTION_LABELS,
  formatFileSize,
} from '../studio/skybox';
import type {
  SkyboxAssetMeta,
  SkyboxResolutionTier,
  SkyboxSettings,
  TimeOfDay,
} from '../studio/types';

interface SkyboxPanelProps {
  timeOfDay: TimeOfDay;
  skybox: SkyboxSettings;
  assets: SkyboxAssetMeta[];
  isLoading: boolean;
  loadError: string | null;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  onUpdateSkybox: (patch: Partial<SkyboxSettings>) => void;
  onUploadFile: (file: File) => void;
  onLoadFromUrl: (url: string) => void;
  onAssignAssetToTime: (tod: TimeOfDay, assetId: string | null) => void;
  onApplyAssetToAllTimes: (assetId: string) => void;
  onRemoveAsset: (assetId: string) => void;
  onClearError: () => void;
}

const ENV_TINT_SWATCHES = [
  { label: '標準', color: '#ffffff' },
  { label: '暖陽', color: '#ffd9b3' },
  { label: '蒼空', color: '#b8d7ff' },
  { label: '夕紫', color: '#e5b8ff' },
];

const RESOLUTION_TIERS: SkyboxResolutionTier[] = ['1K', '2K', '4K'];

interface RangeFieldProps {
  id: string;
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  disabled?: boolean;
  onChange: (v: number) => void;
}

const RangeField: React.FC<RangeFieldProps> = ({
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
    <div className="flex items-center justify-between mb-1.5">
      <label htmlFor={id} className="text-xs font-medium text-zinc-200">
        {label}
      </label>
      <span className="text-xs text-zinc-300 font-mono-tabular">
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

export const SkyboxPanel: React.FC<SkyboxPanelProps> = ({
  timeOfDay,
  skybox,
  assets,
  isLoading,
  loadError,
  onSelectTimeOfDay,
  onUpdateSkybox,
  onUploadFile,
  onLoadFromUrl,
  onAssignAssetToTime,
  onApplyAssetToAllTimes,
  onRemoveAsset,
  onClearError,
}) => {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const hdriInputRef = useRef<HTMLInputElement | null>(null);
  const [urlInput, setUrlInput] = useState('');

  const currentTodPreset = TIME_OF_DAY_PRESETS[timeOfDay];
  const activeAssetId = skybox.timeOfDayAssets[timeOfDay];
  const activeAsset = assets.find((a) => a.id === activeAssetId) ?? null;
  const isSkyboxMode = skybox.backgroundMode === 'skybox';
  const isUsingExternalSkybox = isSkyboxMode && activeAsset !== null;
  const isHdriActive = isUsingExternalSkybox && activeAsset.kind === 'hdri';

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadFile(file);
    }
    e.target.value = '';
  };

  const handleUrlSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onLoadFromUrl(urlInput);
  };

  const handleResetDisplayAndIbl = () => {
    onUpdateSkybox({
      backgroundBrightness: DEFAULT_SKYBOX_SETTINGS.backgroundBrightness,
      backgroundRotationDeg: DEFAULT_SKYBOX_SETTINGS.backgroundRotationDeg,
      backgroundScale: DEFAULT_SKYBOX_SETTINGS.backgroundScale,
      backgroundBlurriness: DEFAULT_SKYBOX_SETTINGS.backgroundBlurriness,
      backgroundExposure: DEFAULT_SKYBOX_SETTINGS.backgroundExposure,
      backgroundTone: DEFAULT_SKYBOX_SETTINGS.backgroundTone,
      envLightingEnabled: DEFAULT_SKYBOX_SETTINGS.envLightingEnabled,
      envIntensity: DEFAULT_SKYBOX_SETTINGS.envIntensity,
      envColorTint: DEFAULT_SKYBOX_SETTINGS.envColorTint,
      envRotationDeg: DEFAULT_SKYBOX_SETTINGS.envRotationDeg,
    });
  };

  return (
    <section className="space-y-5" aria-label="外部Skybox・HDRI設定">
      {/* 1. Background Mode Toggle & Coexistence */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>窓の外の背景モード</span>
          </h3>
          <span className="text-[10px] font-mono-tabular text-zinc-400">
            {isUsingExternalSkybox
              ? activeAsset.kind === 'hdri'
                ? 'HDRI 稼働中'
                : 'Skybox 稼働中'
              : 'プロシージャル'}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateSkybox({ backgroundMode: 'procedural' })}
            className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              skybox.backgroundMode === 'procedural'
                ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
            }`}
          >
            既存背景 (自動生成)
          </button>
          <button
            type="button"
            onClick={() => onUpdateSkybox({ backgroundMode: 'skybox' })}
            className={`px-2.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              skybox.backgroundMode === 'skybox'
                ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
            }`}
          >
            外部 Skybox / HDRI
          </button>
        </div>

        <div className="flex items-center justify-between gap-3 py-1">
          <label
            htmlFor="toggle-skybox-keep-foreground"
            className="text-[11px] text-zinc-300 cursor-pointer"
          >
            校庭・樹木（EXTERIOR）を前景に残す
          </label>
          <button
            id="toggle-skybox-keep-foreground"
            type="button"
            role="switch"
            aria-checked={skybox.keepProceduralForeground}
            onClick={() =>
              onUpdateSkybox({
                keepProceduralForeground: !skybox.keepProceduralForeground,
              })
            }
            className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              skybox.keepProceduralForeground
                ? 'bg-[#e5a93c] border-[#e5a93c]'
                : 'bg-zinc-800 border-white/15'
            }`}
          >
            <span
              className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                skybox.keepProceduralForeground ? 'translate-x-4' : 'translate-x-1'
              }`}
            />
          </button>
        </div>
      </div>

      {/* 2. Time-of-Day Slot Assignment */}
      <div className="pt-3 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>時間帯ごとの素材割り当て</span>
          </h3>
          <span className="text-[11px] text-[#e5a93c] font-medium">
            現在: {currentTodPreset.labelJa}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1">
          {TIME_OF_DAY_ORDER.map((tod) => {
            const preset = TIME_OF_DAY_PRESETS[tod];
            const isSelected = timeOfDay === tod;
            const slotAssetId = skybox.timeOfDayAssets[tod];
            const slotAsset = slotAssetId
              ? assets.find((a) => a.id === slotAssetId)
              : null;
            return (
              <button
                key={tod}
                type="button"
                onClick={() => onSelectTimeOfDay(tod)}
                className={`py-1.5 px-1 rounded-md border text-center transition-colors cursor-pointer ${
                  isSelected
                    ? 'bg-[#e5a93c]/18 border-[#e5a93c] text-white'
                    : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25'
                }`}
              >
                <div className="text-[11px] font-semibold">{preset.labelJa}</div>
                <div className="mt-1 flex items-center justify-center">
                  <span
                    className={`inline-block px-1 py-0.5 rounded text-[9px] font-medium ${
                      slotAsset
                        ? slotAsset.kind === 'hdri'
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-sky-500/20 text-sky-300'
                        : 'bg-white/5 text-zinc-500'
                    }`}
                  >
                    {slotAsset
                      ? slotAsset.kind === 'hdri'
                        ? 'HDRI'
                        : '画像'
                      : '自動'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {isSkyboxMode && !activeAsset && (
          <div className="rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200 leading-relaxed">
            時間帯「{currentTodPreset.labelJa}」には外部素材が未登録のため、既存のプロシージャル背景に自動フォールバックしています。
          </div>
        )}
      </div>

      {/* 3. Upload & URL Loader */}
      <div className="pt-3 border-t border-white/10 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>素材を読み込む（{currentTodPreset.labelJa}に登録）</span>
          </h3>
        </div>

        <input
          ref={imageInputRef}
          type="file"
          accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
          className="sr-only"
          aria-label="パノラマ画像アップロード"
          onChange={handleFileChange}
        />
        <input
          ref={hdriInputRef}
          type="file"
          accept=".hdr,.exr"
          className="sr-only"
          aria-label="HDRIファイルアップロード"
          onChange={handleFileChange}
        />

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isLoading}
            onClick={() => imageInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-lg border border-white/12 bg-[#171b24] hover:border-[#e5a93c]/60 hover:bg-[#1c212c] text-zinc-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <ImageIcon className="w-4 h-4 text-sky-400" aria-hidden="true" />
            <span className="text-[11px] font-semibold">パノラマ画像</span>
            <span className="text-[10px] text-zinc-400">JPG / PNG / WebP</span>
          </button>

          <button
            type="button"
            disabled={isLoading}
            onClick={() => hdriInputRef.current?.click()}
            className="flex flex-col items-center justify-center gap-1 px-2 py-2.5 rounded-lg border border-white/12 bg-[#171b24] hover:border-[#e5a93c]/60 hover:bg-[#1c212c] text-zinc-100 transition-colors cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4 text-emerald-400" aria-hidden="true" />
            <span className="text-[11px] font-semibold">HDRI / EXR</span>
            <span className="text-[10px] text-zinc-400">.hdr / .exr (2:1)</span>
          </button>
        </div>

        {/* URL Loader */}
        <form onSubmit={handleUrlSubmit} className="space-y-1.5">
          <label
            htmlFor="skybox-url-input"
            className="text-[11px] font-medium text-zinc-300 flex items-center gap-1"
          >
            <Link2 className="w-3 h-3 text-zinc-400" aria-hidden="true" />
            <span>外部URLから読み込み（CORS対応）</span>
          </label>
          <div className="flex gap-1.5">
            <input
              id="skybox-url-input"
              type="url"
              value={urlInput}
              onChange={(e) => {
                setUrlInput(e.target.value);
                if (loadError) onClearError();
              }}
              placeholder="https://example.com/sky_2k.hdr"
              className="flex-1 min-w-0 bg-[#0d1016] border border-white/12 rounded-md px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-500 focus:outline-none focus:border-[#e5a93c]"
            />
            <button
              type="submit"
              disabled={isLoading}
              className="px-3 py-1.5 text-xs font-semibold bg-[#e5a93c] text-zinc-950 rounded-md hover:bg-[#eeb955] transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              読込
            </button>
          </div>
        </form>

        {/* Loading indicator */}
        {isLoading && (
          <div
            role="status"
            className="flex items-center gap-2 rounded-md border border-[#e5a93c]/35 bg-[#e5a93c]/10 px-3 py-2 text-xs text-[#f5c86b]"
          >
            <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" aria-hidden="true" />
            <span>Skybox / HDRIをデコード・環境光生成中...</span>
          </div>
        )}

        {/* Error banner */}
        {loadError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-[11px] text-rose-200 leading-relaxed"
          >
            <AlertCircle className="w-3.5 h-3.5 text-rose-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="flex-1 min-w-0">
              <p>{loadError}</p>
            </div>
          </div>
        )}

        {/* Active Asset Preview Card */}
        {activeAsset && (
          <div className="rounded-lg border border-white/12 bg-[#171b24] p-2.5 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-semibold text-zinc-100 truncate">
                {activeAsset.name}
              </span>
              <span
                className={`px-1.5 py-0.5 rounded text-[10px] font-semibold shrink-0 ${
                  activeAsset.kind === 'hdri'
                    ? 'bg-emerald-500/20 text-emerald-300'
                    : 'bg-sky-500/20 text-sky-300'
                }`}
              >
                {activeAsset.kind === 'hdri' ? 'HDRI（背景+環境光）' : '通常画像（背景）'}
              </span>
            </div>

            {activeAsset.previewDataUrl && (
              <div className="relative w-full aspect-[2/1] rounded overflow-hidden border border-white/10 bg-black">
                <img
                  src={activeAsset.previewDataUrl}
                  alt={`${activeAsset.name} プレビュー`}
                  className="w-full h-full object-cover"
                />
              </div>
            )}

            <div className="flex items-center justify-between text-[10px] text-zinc-400 font-mono-tabular">
              <span>
                {activeAsset.format.toUpperCase()} · {activeAsset.width}×{activeAsset.height}
              </span>
              <span>{formatFileSize(activeAsset.fileSizeBytes)}</span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() => onApplyAssetToAllTimes(activeAsset.id)}
                className="py-1.5 px-2 text-[11px] font-medium rounded border border-white/12 bg-[#0d1016] text-zinc-200 hover:border-[#e5a93c]/60 hover:text-white cursor-pointer"
              >
                全時間帯に適用
              </button>
              <button
                type="button"
                onClick={() => onAssignAssetToTime(timeOfDay, null)}
                className="py-1.5 px-2 text-[11px] font-medium rounded border border-white/12 bg-[#0d1016] text-zinc-300 hover:border-rose-400/60 hover:text-rose-300 cursor-pointer"
              >
                {currentTodPreset.labelJa}から外す
              </button>
            </div>
          </div>
        )}
      </div>

      {/* 4. Saved Asset Library */}
      {assets.length > 0 && (
        <div className="pt-3 border-t border-white/10 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
              <span>保存済み素材ライブラリ ({assets.length})</span>
            </h3>
          </div>

          <div className="space-y-1.5 max-h-52 overflow-y-auto studio-scroll pr-1">
            {assets.map((asset) => {
              const isAssignedHere = activeAssetId === asset.id;
              return (
                <div
                  key={asset.id}
                  className={`flex items-center gap-2 p-2 rounded-md border ${
                    isAssignedHere
                      ? 'bg-[#e5a93c]/12 border-[#e5a93c]/60'
                      : 'bg-[#171b24] border-white/10'
                  }`}
                >
                  {asset.previewDataUrl ? (
                    <img
                      src={asset.previewDataUrl}
                      alt=""
                      className="w-14 h-7 rounded object-cover border border-white/10 shrink-0 bg-black"
                    />
                  ) : (
                    <div className="w-14 h-7 rounded border border-white/10 shrink-0 bg-zinc-900 flex items-center justify-center text-[9px] text-zinc-500">
                      {asset.format.toUpperCase()}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="text-[11px] font-medium text-zinc-100 truncate">
                      {asset.name}
                    </div>
                    <div className="text-[10px] text-zinc-400 font-mono-tabular">
                      {asset.kind === 'hdri' ? 'HDRI' : '画像'} · {asset.width}×{asset.height}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onAssignAssetToTime(timeOfDay, asset.id)}
                    title={`${currentTodPreset.labelJa}に適用`}
                    className={`px-2 py-1 rounded text-[10px] font-semibold shrink-0 cursor-pointer ${
                      isAssignedHere
                        ? 'bg-[#e5a93c] text-zinc-950'
                        : 'bg-[#0d1016] border border-white/15 text-zinc-200 hover:border-[#e5a93c]'
                    }`}
                  >
                    {isAssignedHere ? (
                      <span className="flex items-center gap-1">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        使用中
                      </span>
                    ) : (
                      '適用'
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => onRemoveAsset(asset.id)}
                    aria-label={`「${asset.name}」を削除`}
                    className="p-1.5 text-zinc-400 hover:text-rose-400 rounded cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 5. Resolution Quality Tier */}
      <div className="pt-3 border-t border-white/10 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-zinc-200">
            読み込み解像度上限（負荷調整）
          </span>
          <span className="text-[10px] font-mono-tabular text-[#e5a93c]">
            {SKYBOX_RESOLUTION_LABELS[skybox.resolutionTier].label}
          </span>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {RESOLUTION_TIERS.map((tier) => {
            const active = skybox.resolutionTier === tier;
            return (
              <button
                key={tier}
                type="button"
                onClick={() => onUpdateSkybox({ resolutionTier: tier })}
                className={`py-1.5 px-1.5 rounded-md border text-center cursor-pointer transition-colors ${
                  active
                    ? 'bg-[#e5a93c]/18 border-[#e5a93c] text-white'
                    : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25'
                }`}
              >
                <div className="text-[11px] font-semibold">{tier}</div>
                <div className="text-[9px] text-zinc-400">
                  {SKYBOX_RESOLUTION_LABELS[tier].desc}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 6. Background Display Settings (Independent of IBL & Camera) */}
      <div className="pt-3 border-t border-white/10 space-y-1">
        <h3 className="text-xs font-semibold text-zinc-200 mb-1">
          Skybox背景の表示設定（カメラ・環境光から独立）
        </h3>
        <RangeField
          id="slider-skybox-brightness"
          label="背景の明るさ"
          valueText={skybox.backgroundBrightness.toFixed(2)}
          value={skybox.backgroundBrightness}
          min={0.0}
          max={3.0}
          step={0.05}
          disabled={!isUsingExternalSkybox}
          onChange={(v) => onUpdateSkybox({ backgroundBrightness: v })}
        />
        <RangeField
          id="slider-skybox-rotation"
          label="背景の回転角度"
          valueText={`${Math.round(skybox.backgroundRotationDeg)}°`}
          value={skybox.backgroundRotationDeg}
          min={0}
          max={360}
          step={1}
          disabled={!isUsingExternalSkybox}
          onChange={(v) => onUpdateSkybox({ backgroundRotationDeg: v })}
        />
        <RangeField
          id="slider-skybox-scale"
          label="背景の表示スケール"
          valueText={`${skybox.backgroundScale.toFixed(2)}x`}
          value={skybox.backgroundScale}
          min={0.6}
          max={2.0}
          step={0.02}
          disabled={!isUsingExternalSkybox}
          onChange={(v) => onUpdateSkybox({ backgroundScale: v })}
        />
        <RangeField
          id="slider-skybox-blur"
          label="背景のぼかし"
          valueText={`${Math.round(skybox.backgroundBlurriness * 100)}%`}
          value={skybox.backgroundBlurriness}
          min={0.0}
          max={1.0}
          step={0.02}
          disabled={!isUsingExternalSkybox}
          onChange={(v) => onUpdateSkybox({ backgroundBlurriness: v })}
        />
        <RangeField
          id="slider-skybox-exposure"
          label="背景の露出"
          valueText={skybox.backgroundExposure.toFixed(2)}
          value={skybox.backgroundExposure}
          min={0.2}
          max={2.5}
          step={0.05}
          disabled={!isUsingExternalSkybox}
          onChange={(v) => onUpdateSkybox({ backgroundExposure: v })}
        />
        <RangeField
          id="slider-skybox-tone"
          label="背景の色調（寒色 ↔ 暖色）"
          valueText={`${skybox.backgroundTone >= 0 ? '+' : ''}${skybox.backgroundTone.toFixed(2)}`}
          value={skybox.backgroundTone}
          min={-1.0}
          max={1.0}
          step={0.05}
          disabled={!isUsingExternalSkybox}
          onChange={(v) => onUpdateSkybox({ backgroundTone: v })}
        />
      </div>

      {/* 7. Independent HDRI Environment Lighting (IBL) */}
      <div className="pt-3 border-t border-white/10 space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <Sparkles className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>HDRI 環境光・反射 (IBL)</span>
          </h3>
          <span className="text-[10px] text-zinc-400">背景表示と独立</span>
        </div>

        {isUsingExternalSkybox && !isHdriActive && (
          <p className="text-[11px] text-zinc-400 bg-[#171b24] border border-white/8 rounded px-2.5 py-2">
            現在は通常画像のため背景表示のみ適用されています。環境光（IBL）を使うには .hdr または .exr を読み込んでください。
          </p>
        )}

        <div className="flex items-center justify-between gap-3 py-1">
          <label
            htmlFor="toggle-hdri-ibl"
            className="text-xs font-medium text-zinc-100 cursor-pointer"
          >
            HDRIの環境光を教室に反映
          </label>
          <button
            id="toggle-hdri-ibl"
            type="button"
            role="switch"
            aria-checked={skybox.envLightingEnabled}
            onClick={() =>
              onUpdateSkybox({ envLightingEnabled: !skybox.envLightingEnabled })
            }
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
              skybox.envLightingEnabled
                ? 'bg-[#e5a93c] border-[#e5a93c]'
                : 'bg-zinc-800 border-white/15'
            }`}
          >
            <span
              className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
                skybox.envLightingEnabled ? 'translate-x-6' : 'translate-x-1'
              }`}
            />
          </button>
        </div>

        <RangeField
          id="slider-env-intensity"
          label="環境光の強さ"
          valueText={skybox.envIntensity.toFixed(2)}
          value={skybox.envIntensity}
          min={0.0}
          max={2.5}
          step={0.05}
          disabled={!isHdriActive || !skybox.envLightingEnabled}
          onChange={(v) => onUpdateSkybox({ envIntensity: v })}
        />

        <RangeField
          id="slider-env-rotation"
          label="環境光の回転角度"
          valueText={`${Math.round(skybox.envRotationDeg)}°`}
          value={skybox.envRotationDeg}
          min={0}
          max={360}
          step={1}
          disabled={!isHdriActive || !skybox.envLightingEnabled}
          onChange={(v) => onUpdateSkybox({ envRotationDeg: v })}
        />

        <div
          className={`space-y-1.5 ${
            !isHdriActive || !skybox.envLightingEnabled
              ? 'opacity-45 pointer-events-none'
              : ''
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-200">
              環境光の色味
            </span>
            <input
              type="color"
              aria-label="環境光の色味"
              value={skybox.envColorTint}
              onChange={(e) => onUpdateSkybox({ envColorTint: e.target.value })}
              className="w-7 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
            />
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {ENV_TINT_SWATCHES.map((sw) => (
              <button
                key={sw.color}
                type="button"
                onClick={() => onUpdateSkybox({ envColorTint: sw.color })}
                className={`flex items-center justify-center gap-1 py-1 rounded border text-[10px] cursor-pointer ${
                  skybox.envColorTint.toLowerCase() === sw.color.toLowerCase()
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
        </div>
      </div>

      {/* 8. Reset */}
      <div className="pt-3 border-t border-white/10">
        <button
          type="button"
          onClick={handleResetDisplayAndIbl}
          className="w-full flex items-center justify-center gap-1.5 py-2 px-3 text-xs font-medium rounded-lg border border-white/12 bg-[#171b24] text-zinc-300 hover:border-white/25 hover:text-white transition-colors cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
          <span>表示・環境光パラメータを初期化</span>
        </button>
      </div>
    </section>
  );
};
