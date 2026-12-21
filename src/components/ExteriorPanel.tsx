import React, { useRef } from 'react';
import {
  Cloud,
  Compass,
  Loader2,
  Mountain,
  RotateCcw,
  Sparkles,
  Sun,
  Trash2,
  Trees,
  Upload,
  Wind,
} from 'lucide-react';
import {
  BUILTIN_TREE_SPECIES,
  EXTERIOR_TIME_MOODS,
  MOUNTAIN_HEIGHT_RANGE,
  MOUNTAIN_HEIGHT_SKY_HINT,
  resolveExteriorMountains,
} from '../studio/exterior';
import type { MakaiSkyPatch } from '../studio/makaiSky';
import { MakaiSkyPanel } from './MakaiSkyPanel';
import { TIME_OF_DAY_ORDER, TIME_OF_DAY_PRESETS } from '../studio/presets';
import type {
  CustomTreeAssetMeta,
  ExteriorAtmosphereSettings,
  ExteriorMountainSettings,
  ExteriorSettings,
  ExteriorSkySettings,
  ExteriorTreeSettings,
  ExteriorWindSettings,
  TimeOfDay,
} from '../studio/types';

interface ExteriorPanelProps {
  timeOfDay: TimeOfDay;
  exterior: ExteriorSettings;
  customTrees: CustomTreeAssetMeta[];
  isImportingTree: boolean;
  treeImportError: string | null;
  onSelectTimeOfDay: (tod: TimeOfDay) => void;
  onUpdateExterior: (patch: {
    sky?: Partial<ExteriorSkySettings>;
    trees?: Partial<ExteriorTreeSettings>;
    wind?: Partial<ExteriorWindSettings>;
    atmosphere?: Partial<ExteriorAtmosphereSettings>;
    mountains?: Partial<ExteriorMountainSettings>;
    makai?: MakaiSkyPatch;
  }) => void;
  onImportTreeFiles: (files: FileList | File[]) => void;
  onRemoveCustomTree: (treeId: string) => void;
}

const SKY_SWATCHES = [
  { label: '時間帯', color: null as string | null },
  { label: '蒼天', color: '#4c88d4' },
  { label: '茜色', color: '#df6b44' },
  { label: '薄曇', color: '#8f9fb2' },
  { label: '夜空', color: '#13203d' },
];

const LEAF_SWATCHES = [
  { label: '深緑', color: '#486d3b' },
  { label: '新緑', color: '#6ea345' },
  { label: '紅葉', color: '#c45b2c' },
  { label: '桜色', color: '#eab8c6' },
];

function windDirectionLabel(deg: number): string {
  const dirs = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
  const idx = Math.round(((deg % 360) / 45)) % 8;
  return `${Math.round(deg)}° (${dirs[idx]})`;
}

interface MiniSliderProps {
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

const MiniSlider: React.FC<MiniSliderProps> = ({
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
      <span className="text-xs text-zinc-300 font-mono-tabular">{valueText}</span>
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

interface MiniToggleProps {
  id: string;
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

const MiniToggle: React.FC<MiniToggleProps> = ({
  id,
  label,
  checked,
  onChange,
}) => (
  <div className="flex items-center justify-between gap-3 py-1.5">
    <label htmlFor={id} className="text-xs font-medium text-zinc-100 cursor-pointer">
      {label}
    </label>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
        checked ? 'bg-[#e5a93c] border-[#e5a93c]' : 'bg-zinc-800 border-white/15'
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

export const ExteriorPanel: React.FC<ExteriorPanelProps> = ({
  timeOfDay,
  exterior,
  customTrees,
  isImportingTree,
  treeImportError,
  onSelectTimeOfDay,
  onUpdateExterior,
  onImportTreeFiles,
  onRemoveCustomTree,
}) => {
  const treeFileInputRef = useRef<HTMLInputElement | null>(null);
  const todPreset = TIME_OF_DAY_PRESETS[timeOfDay];
  const mountainHeight = resolveExteriorMountains(exterior.mountains).heightScale;
  const todMood = EXTERIOR_TIME_MOODS[timeOfDay];

  const handleTreeFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onImportTreeFiles(e.target.files);
    }
    e.target.value = '';
  };

  return (
    <section className="space-y-5">
      {/* 【SKY】 */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <Sun className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>【SKY】空・雲</span>
          </h3>
          <span className="text-[11px] font-mono-tabular text-zinc-400">
            {todPreset.labelJa} {todPreset.timeHint}
          </span>
        </div>

        {/* Time of Day synchronized switcher */}
        <div className="grid grid-cols-3 gap-1">
          {TIME_OF_DAY_ORDER.map((tod) => {
            const p = TIME_OF_DAY_PRESETS[tod];
            const active = timeOfDay === tod;
            return (
              <button
                key={tod}
                type="button"
                onClick={() => onSelectTimeOfDay(tod)}
                className={`py-1.5 px-1 rounded-md border text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold'
                    : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {p.labelJa}
              </button>
            );
          })}
        </div>

        {timeOfDay === 'makai' && (
          <MakaiSkyPanel
            makai={exterior.makai}
            onChange={(patch) => onUpdateExterior({ makai: patch })}
          />
        )}

        {/* Sky Color Override */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-300">空の色</span>
            <div className="flex items-center gap-2">
              {exterior.sky.skyColorOverride && (
                <button
                  type="button"
                  onClick={() => onUpdateExterior({ sky: { skyColorOverride: null } })}
                  className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
                  title="時間帯の空色に戻す"
                >
                  <RotateCcw className="w-3 h-3" aria-hidden="true" />
                  <span>自動</span>
                </button>
              )}
              <input
                type="color"
                aria-label="空の色"
                value={exterior.sky.skyColorOverride ?? todPreset.skyTopColor}
                onChange={(e) =>
                  onUpdateExterior({ sky: { skyColorOverride: e.target.value } })
                }
                className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
              />
            </div>
          </div>
          <div className="grid grid-cols-5 gap-1">
            {SKY_SWATCHES.map((sw) => {
              const active =
                sw.color === null
                  ? exterior.sky.skyColorOverride === null
                  : exterior.sky.skyColorOverride?.toLowerCase() === sw.color;
              return (
                <button
                  key={sw.label}
                  type="button"
                  onClick={() =>
                    onUpdateExterior({ sky: { skyColorOverride: sw.color } })
                  }
                  className={`flex items-center justify-center gap-1 py-1 rounded border text-[10px] cursor-pointer ${
                    active
                      ? 'border-[#e5a93c] bg-[#e5a93c]/14 text-white'
                      : 'border-white/10 bg-[#171b24] text-zinc-300'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-white/20"
                    style={{
                      background:
                        sw.color ??
                        `linear-gradient(180deg, ${todPreset.skyTopColor}, ${todPreset.skyHorizonColor})`,
                    }}
                  />
                  <span>{sw.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        <MiniToggle
          id="toggle-ext-clouds"
          label="雲の表示"
          checked={exterior.sky.cloudsEnabled}
          onChange={(v) => onUpdateExterior({ sky: { cloudsEnabled: v } })}
        />
        <MiniSlider
          id="slider-ext-cloud-amount"
          label="雲の量"
          valueText={`${Math.round(exterior.sky.cloudAmount * 100)}%`}
          value={exterior.sky.cloudAmount}
          min={0}
          max={1}
          step={0.02}
          disabled={!exterior.sky.cloudsEnabled}
          onChange={(v) => onUpdateExterior({ sky: { cloudAmount: v } })}
        />
      </div>

      {/* 【TREES】 */}
      <div className="pt-3 border-t border-white/10 space-y-2.5">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
            <Trees className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
            <span>【TREES】窓外の樹木</span>
          </h3>
          <span className="text-[11px] font-mono-tabular text-zinc-400">
            {exterior.trees.count} 本
          </span>
        </div>

        {/* Species Selector */}
        <div className="grid grid-cols-2 gap-1.5">
          {BUILTIN_TREE_SPECIES.map((sp) => {
            const active = exterior.trees.selectedTreeId === sp.id;
            return (
              <button
                key={sp.id}
                type="button"
                onClick={() =>
                  onUpdateExterior({
                    trees: {
                      selectedTreeId: sp.id,
                      leafColor: sp.defaultLeafColor,
                    },
                  })
                }
                className={`text-left px-2.5 py-2 rounded-md border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e5a93c]/16 border-[#e5a93c] text-white'
                    : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25'
                }`}
              >
                <div className="text-[11px] font-semibold">{sp.labelJa}</div>
                <div className="text-[10px] text-zinc-400 truncate">{sp.descJa}</div>
              </button>
            );
          })}
        </div>

        {/* External GLB / glTF Tree Model Import & Library */}
        <div className="bg-[#0d1016] border border-white/10 rounded-lg p-2.5 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-medium text-zinc-200">
              外部樹木モデル (GLB / glTF)
            </span>
            <input
              ref={treeFileInputRef}
              type="file"
              accept=".glb,.gltf,.bin,image/*"
              multiple
              onChange={handleTreeFileChange}
              className="hidden"
              aria-label="樹木3Dモデルファイルを選択"
            />
            <button
              type="button"
              onClick={() => treeFileInputRef.current?.click()}
              disabled={isImportingTree}
              className="flex items-center gap-1 px-2.5 py-1 text-[11px] font-semibold bg-[#e5a93c] text-zinc-950 rounded hover:bg-[#eeb955] transition-colors cursor-pointer disabled:opacity-50"
            >
              {isImportingTree ? (
                <Loader2 className="w-3 h-3 animate-spin" aria-hidden="true" />
              ) : (
                <Upload className="w-3 h-3" aria-hidden="true" />
              )}
              <span>モデル追加</span>
            </button>
          </div>

          {treeImportError && (
            <p className="text-[11px] text-rose-400 leading-snug">
              {treeImportError}
            </p>
          )}

          {customTrees.length === 0 ? (
            <p className="text-[10px] text-zinc-400">
              未登録時はフォールバック樹木を自動表示します
            </p>
          ) : (
            <div className="space-y-1">
              {customTrees.map((ct) => {
                const active = exterior.trees.selectedTreeId === ct.id;
                return (
                  <div
                    key={ct.id}
                    className={`flex items-center justify-between gap-2 rounded border px-2 py-1.5 ${
                      active
                        ? 'bg-[#e5a93c]/14 border-[#e5a93c]'
                        : 'bg-[#171b24] border-white/8'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() =>
                        onUpdateExterior({ trees: { selectedTreeId: ct.id } })
                      }
                      className="flex-1 min-w-0 text-left cursor-pointer"
                    >
                      <div className="text-[11px] font-medium text-zinc-100 truncate">
                        {ct.name}
                      </div>
                      <div className="text-[10px] text-zinc-400 font-mono-tabular">
                        {ct.format.toUpperCase()} · {ct.triangles.toLocaleString()} tris
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveCustomTree(ct.id)}
                      aria-label={`樹木モデル「${ct.name}」を削除`}
                      className="p-1 text-zinc-400 hover:text-rose-400 rounded cursor-pointer shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Tree Parameters */}
        <MiniSlider
          id="slider-tree-count"
          label="配置する本数"
          valueText={`${exterior.trees.count} 本`}
          value={exterior.trees.count}
          min={0}
          max={64}
          step={1}
          onChange={(v) => onUpdateExterior({ trees: { count: v } })}
        />
        <MiniSlider
          id="slider-tree-height"
          label="樹木の高さ"
          valueText={`${exterior.trees.heightScale.toFixed(2)}x`}
          value={exterior.trees.heightScale}
          min={0.5}
          max={2.2}
          step={0.05}
          onChange={(v) => onUpdateExterior({ trees: { heightScale: v } })}
        />
        <MiniSlider
          id="slider-tree-size"
          label="樹木のサイズ（枝幅）"
          valueText={`${exterior.trees.sizeScale.toFixed(2)}x`}
          value={exterior.trees.sizeScale}
          min={0.5}
          max={2.0}
          step={0.05}
          onChange={(v) => onUpdateExterior({ trees: { sizeScale: v } })}
        />
        <MiniSlider
          id="slider-tree-spacing"
          label="配置間隔"
          valueText={`${exterior.trees.spacing.toFixed(1)}m`}
          value={exterior.trees.spacing}
          min={2.2}
          max={8.0}
          step={0.2}
          onChange={(v) => onUpdateExterior({ trees: { spacing: v } })}
        />
        <MiniSlider
          id="slider-tree-distance"
          label="窓からの距離"
          valueText={`${exterior.trees.distanceFromWindow.toFixed(1)}m`}
          value={exterior.trees.distanceFromWindow}
          min={4.0}
          max={22.0}
          step={0.5}
          onChange={(v) => onUpdateExterior({ trees: { distanceFromWindow: v } })}
        />

        {/* Leaf Color & Density */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between">
            <span className="text-xs text-zinc-200">葉の色</span>
            <input
              type="color"
              aria-label="葉の色"
              value={exterior.trees.leafColor}
              onChange={(e) =>
                onUpdateExterior({ trees: { leafColor: e.target.value } })
              }
              className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
            />
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {LEAF_SWATCHES.map((sw) => (
              <button
                key={sw.color}
                type="button"
                onClick={() =>
                  onUpdateExterior({ trees: { leafColor: sw.color } })
                }
                className={`flex items-center justify-center gap-1 py-1 rounded border text-[10px] cursor-pointer ${
                  exterior.trees.leafColor.toLowerCase() === sw.color.toLowerCase()
                    ? 'border-[#e5a93c] bg-[#e5a93c]/14 text-white'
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

        <MiniSlider
          id="slider-leaf-density"
          label="葉の密度"
          valueText={`${Math.round(exterior.trees.leafDensity * 100)}%`}
          value={exterior.trees.leafDensity}
          min={0.2}
          max={1.5}
          step={0.05}
          onChange={(v) => onUpdateExterior({ trees: { leafDensity: v } })}
        />
      </div>

      {/* 【MOUNTAINS】 */}
      <div className="pt-3 border-t border-white/10 space-y-1.5">
        <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
          <Mountain className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
          <span>【MOUNTAINS】山並み</span>
        </h3>
        <MiniSlider
          id="slider-mountain-height"
          label="山の高さ"
          valueText={`${Math.round(mountainHeight * 100)}%`}
          value={mountainHeight}
          min={MOUNTAIN_HEIGHT_RANGE.min}
          max={MOUNTAIN_HEIGHT_RANGE.max}
          step={0.05}
          onChange={(v) => onUpdateExterior({ mountains: { heightScale: v } })}
        />
        <div className="flex items-start justify-between gap-2">
          <p className="text-[10px] text-zinc-400 leading-relaxed">
            {mountainHeight > MOUNTAIN_HEIGHT_SKY_HINT
              ? '150%を超えると、魔界の月の下側や夕日が山に隠れることがあります。'
              : '近くの山と遠くの山をまとめて、地面から上の高さを変えます。'}
          </p>
          <button
            type="button"
            onClick={() => onUpdateExterior({ mountains: { heightScale: 1 } })}
            disabled={mountainHeight === 1}
            className="shrink-0 inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-zinc-300 border border-white/15 hover:bg-white/10 disabled:opacity-40"
            title="山の高さを100%に戻す"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            既定に戻す
          </button>
        </div>
      </div>

      {/* 【WIND】 */}
      <div className="pt-3 border-t border-white/10 space-y-1.5">
        <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
          <Wind className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
          <span>【WIND】風・葉の揺れ</span>
        </h3>
        <MiniToggle
          id="toggle-ext-wind"
          label="風のアニメーション"
          checked={exterior.wind.enabled}
          onChange={(v) => onUpdateExterior({ wind: { enabled: v } })}
        />
        <MiniSlider
          id="slider-wind-speed"
          label="風速"
          valueText={`${exterior.wind.speed.toFixed(2)}x`}
          value={exterior.wind.speed}
          min={0}
          max={3.0}
          step={0.05}
          disabled={!exterior.wind.enabled}
          onChange={(v) => onUpdateExterior({ wind: { speed: v } })}
        />
        <MiniSlider
          id="slider-wind-strength"
          label="揺れの強さ"
          valueText={`${exterior.wind.strength.toFixed(2)}`}
          value={exterior.wind.strength}
          min={0}
          max={2.0}
          step={0.05}
          disabled={!exterior.wind.enabled}
          onChange={(v) => onUpdateExterior({ wind: { strength: v } })}
        />
        <MiniSlider
          id="slider-wind-dir"
          label="風向き"
          valueText={windDirectionLabel(exterior.wind.directionDeg)}
          value={exterior.wind.directionDeg}
          min={0}
          max={360}
          step={5}
          disabled={!exterior.wind.enabled}
          onChange={(v) => onUpdateExterior({ wind: { directionDeg: v } })}
        />
      </div>

      {/* 【ATMOSPHERE】 */}
      <div className="pt-3 border-t border-white/10 space-y-2">
        <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
          <Cloud className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
          <span>【ATMOSPHERE】空気遠近感・霞</span>
        </h3>
        <MiniToggle
          id="toggle-ext-fog"
          label="フォグ（空気遠近感）"
          checked={exterior.atmosphere.fogEnabled}
          onChange={(v) => onUpdateExterior({ atmosphere: { fogEnabled: v } })}
        />
        <MiniSlider
          id="slider-haze-strength"
          label="霞の強さ"
          valueText={exterior.atmosphere.hazeStrength.toFixed(3)}
          value={exterior.atmosphere.hazeStrength}
          min={0}
          max={0.06}
          step={0.002}
          disabled={!exterior.atmosphere.fogEnabled}
          onChange={(v) => onUpdateExterior({ atmosphere: { hazeStrength: v } })}
        />
        <div
          className={`flex items-center justify-between py-1 ${
            !exterior.atmosphere.fogEnabled ? 'opacity-45 pointer-events-none' : ''
          }`}
        >
          <span className="text-xs text-zinc-200 flex items-center gap-1.5">
            <Sparkles className="w-3 h-3 text-zinc-400" aria-hidden="true" />
            <span>霞の色</span>
          </span>
          <div className="flex items-center gap-2">
            {exterior.atmosphere.hazeColorOverride && (
              <button
                type="button"
                onClick={() =>
                  onUpdateExterior({ atmosphere: { hazeColorOverride: null } })
                }
                className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" aria-hidden="true" />
                <span>自動</span>
              </button>
            )}
            <input
              type="color"
              aria-label="霞の色"
              value={exterior.atmosphere.hazeColorOverride ?? todMood.hazeColor}
              onChange={(e) =>
                onUpdateExterior({
                  atmosphere: { hazeColorOverride: e.target.value },
                })
              }
              className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
            />
          </div>
        </div>
        <MiniSlider
          id="slider-far-visibility"
          label="遠景の見え方"
          valueText={`${Math.round(exterior.atmosphere.farVisibility * 100)}%`}
          value={exterior.atmosphere.farVisibility}
          min={0.2}
          max={1.5}
          step={0.05}
          disabled={!exterior.atmosphere.fogEnabled}
          onChange={(v) => onUpdateExterior({ atmosphere: { farVisibility: v } })}
        />
        <p className="text-[10px] text-zinc-400 flex items-center gap-1.5 pt-0.5">
          <Compass className="w-3 h-3 text-zinc-500 shrink-0" aria-hidden="true" />
          <span>遠景を下げると遠くの木々と山並みが霞んで奥行きが強調されます</span>
        </p>
      </div>
    </section>
  );
};
