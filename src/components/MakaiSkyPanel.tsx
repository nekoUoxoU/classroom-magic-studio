import React from 'react';
import { NumericSlider } from './NumericSlider';
import { Moon, RotateCcw } from 'lucide-react';
import {
  DEFAULT_MAKAI_SKY,
  MAKAI_SKY_RANGES,
  resolveMakaiSky,
  type MakaiSkyPatch,
  type MakaiSkySettings,
} from '../studio/makaiSky';

interface MakaiSkyPanelProps {
  makai: MakaiSkySettings | undefined;
  onChange: (patch: MakaiSkyPatch) => void;
}

const ColorRow: React.FC<{ label: string; value: string; onChange: (v: string) => void }> = ({
  label,
  value,
  onChange,
}) => (
  <div className="flex items-center justify-between py-1">
    <span className="text-xs text-zinc-200">{label}</span>
    <input
      type="color"
      aria-label={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
    />
  </div>
);

const Sub: React.FC<{ title: string; children: React.ReactNode }> = ({ title, children }) => (
  <div className="pt-1.5 mt-1 border-t border-white/10">
    <div className="text-[11px] font-semibold text-zinc-400 mb-0.5">{title}</div>
    {children}
  </div>
);

/** 「魔界の空」: shown in EXTERIOR 【SKY】 only while 魔界 is selected. */
export const MakaiSkyPanel: React.FC<MakaiSkyPanelProps> = ({ makai, onChange }) => {
  const m = resolveMakaiSky(makai);
  const R = MAKAI_SKY_RANGES;
  const moon = (p: MakaiSkyPatch['moon']) => onChange({ moon: p });
  const clouds = (p: MakaiSkyPatch['clouds']) => onChange({ clouds: p });
  const pct = (v: number) => `${Math.round(v * 100)}%`;

  return (
    <div className="rounded-lg border border-[#b3261e]/40 bg-[#1a0f10] px-3 py-2" data-testid="makai-sky-panel">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-zinc-100 flex items-center gap-1.5">
          <Moon className="w-3.5 h-3.5 text-[#ff5a3a]" aria-hidden="true" />
          魔界の空
        </span>
        <button
          type="button"
          onClick={() => onChange(DEFAULT_MAKAI_SKY)}
          className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 cursor-pointer"
          title="魔界の空・月・雲を初期値に戻す"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>初期値に戻す</span>
        </button>
      </div>

      <Sub title="空">
        <ColorRow label="天頂の色（濃い深紅）" value={m.topColor} onChange={(v) => onChange({ topColor: v })} />
        <ColorRow label="地平線の色（明るい赤橙）" value={m.horizonColor} onChange={(v) => onChange({ horizonColor: v })} />
        <NumericSlider
          id="makai-grad"
          label="深紅になる高さ"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.gradientHeight}
          value={m.gradientHeight}
          min={R.gradientHeight[0]}
          max={R.gradientHeight[1]}
          step={0.01}
          onChange={(v) => onChange({ gradientHeight: v })}
        />
        <NumericSlider
          id="makai-veil"
          label="不穏なゆらぎ"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.veil}
          value={m.veil}
          min={R.veil[0]}
          max={R.veil[1]}
          step={0.05}
          onChange={(v) => onChange({ veil: v })}
        />
      </Sub>

      <Sub title="教室">
        <NumericSlider
          id="makai-room-brightness"
          label="教室の明るさ"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.roomBrightness}
          value={m.roomBrightness}
          min={R.roomBrightness[0]}
          max={R.roomBrightness[1]}
          step={0.05}
          onChange={(v) => onChange({ roomBrightness: v })}
        />
        <NumericSlider
          id="makai-room-tint"
          label="教室の赤み"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.roomTint}
          value={m.roomTint}
          min={R.roomTint[0]}
          max={R.roomTint[1]}
          step={0.05}
          onChange={(v) => onChange({ roomTint: v })}
        />
      </Sub>

      <Sub title="黒い月">
        <NumericSlider
          id="makai-moon-az"
          label="方位（左右）"
          size="md"
          decimals={0}
          unit="°"
          defaultValue={DEFAULT_MAKAI_SKY.moon.azimuthDeg}
          value={m.moon.azimuthDeg}
          min={R.moon.azimuthDeg[0]}
          max={R.moon.azimuthDeg[1]}
          step={1}
          onChange={(v) => moon({ azimuthDeg: v })}
        />
        <NumericSlider
          id="makai-moon-el"
          label="高さ"
          size="md"
          decimals={0}
          unit="°"
          defaultValue={DEFAULT_MAKAI_SKY.moon.elevationDeg}
          value={m.moon.elevationDeg}
          min={R.moon.elevationDeg[0]}
          max={R.moon.elevationDeg[1]}
          step={1}
          onChange={(v) => moon({ elevationDeg: v })}
        />
        <NumericSlider
          id="makai-moon-size"
          label="大きさ（半径）"
          size="md"
          decimals={1}
          unit="°"
          defaultValue={DEFAULT_MAKAI_SKY.moon.radiusDeg}
          value={m.moon.radiusDeg}
          min={R.moon.radiusDeg[0]}
          max={R.moon.radiusDeg[1]}
          step={0.1}
          onChange={(v) => moon({ radiusDeg: v })}
        />
        <ColorRow label="月の色" value={m.moon.bodyColor} onChange={(v) => moon({ bodyColor: v })} />
        <ColorRow label="輪郭の色" value={m.moon.rimColor} onChange={(v) => moon({ rimColor: v })} />
        <NumericSlider
          id="makai-moon-rim"
          label="輪郭の明るさ"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.moon.rimIntensity}
          value={m.moon.rimIntensity}
          min={R.moon.rimIntensity[0]}
          max={R.moon.rimIntensity[1]}
          step={0.05}
          onChange={(v) => moon({ rimIntensity: v })}
        />
        <NumericSlider
          id="makai-moon-rimw"
          label="輪郭の幅"
          size="md"
          decimals={1}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.moon.rimWidth}
          value={m.moon.rimWidth}
          min={R.moon.rimWidth[0]}
          max={R.moon.rimWidth[1]}
          step={0.005}
          onChange={(v) => moon({ rimWidth: v })}
        />
        <NumericSlider
          id="makai-moon-glow"
          label="外側のにじみ"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.moon.glow}
          value={m.moon.glow}
          min={R.moon.glow[0]}
          max={R.moon.glow[1]}
          step={0.05}
          onChange={(v) => moon({ glow: v })}
        />
        <div className="flex items-center justify-between py-1">
          <span className="text-xs text-zinc-200">雲との前後</span>
          <div className="flex gap-1">
            {[
              { v: true, label: '雲より手前' },
              { v: false, label: '雲の奥' },
            ].map((o) => (
              <button
                key={o.label}
                type="button"
                onClick={() => moon({ inFrontOfClouds: o.v })}
                className={`px-2 py-0.5 rounded border text-[11px] cursor-pointer ${
                  m.moon.inFrontOfClouds === o.v
                    ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950 font-semibold'
                    : 'bg-[#171b24] border-white/10 text-zinc-300'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
      </Sub>

      <Sub title="雲（量は上の「雲の量」、流れは風の設定と共通）">
        <ColorRow label="雲の色（明るい側）" value={m.clouds.color} onChange={(v) => clouds({ color: v })} />
        <ColorRow label="雲の色（影側）" value={m.clouds.shadeColor} onChange={(v) => clouds({ shadeColor: v })} />
        <NumericSlider
          id="makai-cloud-stretch"
          label="横への伸び"
          size="md"
          decimals={1}
          unit="倍"
          defaultValue={DEFAULT_MAKAI_SKY.clouds.stretch}
          value={m.clouds.stretch}
          min={R.clouds.stretch[0]}
          max={R.clouds.stretch[1]}
          step={0.1}
          onChange={(v) => clouds({ stretch: v })}
        />
        <NumericSlider
          id="makai-cloud-low"
          label="高さの帯（下端）"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.clouds.bandLow}
          value={m.clouds.bandLow}
          min={R.clouds.bandLow[0]}
          max={R.clouds.bandLow[1]}
          step={0.01}
          onChange={(v) => clouds({ bandLow: v })}
        />
        <NumericSlider
          id="makai-cloud-high"
          label="高さの帯（上端）"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.clouds.bandHigh}
          value={m.clouds.bandHigh}
          min={R.clouds.bandHigh[0]}
          max={R.clouds.bandHigh[1]}
          step={0.01}
          onChange={(v) => clouds({ bandHigh: v })}
        />
        <NumericSlider
          id="makai-cloud-cover"
          label="雲の多さ（上乗せ）"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          signed
          defaultValue={DEFAULT_MAKAI_SKY.clouds.cover}
          value={m.clouds.cover}
          min={R.clouds.cover[0]}
          max={R.clouds.cover[1]}
          step={0.05}
          onChange={(v) => clouds({ cover: v })}
        />
        <NumericSlider
          id="makai-cloud-horizon"
          label="地平線の色の混ざり"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.clouds.horizonBlend}
          value={m.clouds.horizonBlend}
          min={R.clouds.horizonBlend[0]}
          max={R.clouds.horizonBlend[1]}
          step={0.05}
          onChange={(v) => clouds({ horizonBlend: v })}
        />
        <NumericSlider
          id="makai-cloud-opacity"
          label="不透明度"
          size="md"
          decimals={0}
          factor={100}
          unit="%"
          defaultValue={DEFAULT_MAKAI_SKY.clouds.opacity}
          value={m.clouds.opacity}
          min={R.clouds.opacity[0]}
          max={R.clouds.opacity[1]}
          step={0.05}
          onChange={(v) => clouds({ opacity: v })}
        />
        <NumericSlider
          id="makai-cloud-speed"
          label="流れる速さ"
          size="md"
          decimals={2}
          unit="倍"
          defaultValue={DEFAULT_MAKAI_SKY.clouds.speed}
          value={m.clouds.speed}
          min={R.clouds.speed[0]}
          max={R.clouds.speed[1]}
          step={0.05}
          onChange={(v) => clouds({ speed: v })}
        />
      </Sub>
    </div>
  );
};
