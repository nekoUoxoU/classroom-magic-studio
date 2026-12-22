import React from 'react';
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

const Row: React.FC<{
  id: string;
  label: string;
  valueText: string;
  value: number;
  range: readonly [number, number];
  step: number;
  onChange: (v: number) => void;
}> = ({ id, label, valueText, value, range, step, onChange }) => (
  <div className="py-1">
    <div className="flex items-center justify-between mb-1">
      <label htmlFor={id} className="text-xs font-medium text-zinc-200">
        {label}
      </label>
      <span className="text-xs text-zinc-300 font-mono-tabular">{valueText}</span>
    </div>
    <input
      id={id}
      type="range"
      min={range[0]}
      max={range[1]}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="studio-slider"
    />
  </div>
);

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
        <Row id="makai-grad" label="深紅になる高さ" valueText={pct(m.gradientHeight)} value={m.gradientHeight} range={R.gradientHeight} step={0.01} onChange={(v) => onChange({ gradientHeight: v })} />
        <Row id="makai-veil" label="不穏なゆらぎ" valueText={pct(m.veil)} value={m.veil} range={R.veil} step={0.05} onChange={(v) => onChange({ veil: v })} />
      </Sub>

      <Sub title="教室">
        <Row id="makai-room-brightness" label="教室の明るさ" valueText={pct(m.roomBrightness)} value={m.roomBrightness} range={R.roomBrightness} step={0.05} onChange={(v) => onChange({ roomBrightness: v })} />
        <Row id="makai-room-tint" label="教室の赤み" valueText={pct(m.roomTint)} value={m.roomTint} range={R.roomTint} step={0.05} onChange={(v) => onChange({ roomTint: v })} />
      </Sub>

      <Sub title="黒い月">
        <Row id="makai-moon-az" label="方位（左右）" valueText={`${Math.round(m.moon.azimuthDeg)}°`} value={m.moon.azimuthDeg} range={R.moon.azimuthDeg} step={1} onChange={(v) => moon({ azimuthDeg: v })} />
        <Row id="makai-moon-el" label="高さ" valueText={`${Math.round(m.moon.elevationDeg)}°`} value={m.moon.elevationDeg} range={R.moon.elevationDeg} step={1} onChange={(v) => moon({ elevationDeg: v })} />
        <Row id="makai-moon-size" label="大きさ（半径）" valueText={`${m.moon.radiusDeg.toFixed(1)}°`} value={m.moon.radiusDeg} range={R.moon.radiusDeg} step={0.1} onChange={(v) => moon({ radiusDeg: v })} />
        <ColorRow label="月の色" value={m.moon.bodyColor} onChange={(v) => moon({ bodyColor: v })} />
        <ColorRow label="輪郭の色" value={m.moon.rimColor} onChange={(v) => moon({ rimColor: v })} />
        <Row id="makai-moon-rim" label="輪郭の明るさ" valueText={pct(m.moon.rimIntensity)} value={m.moon.rimIntensity} range={R.moon.rimIntensity} step={0.05} onChange={(v) => moon({ rimIntensity: v })} />
        <Row id="makai-moon-rimw" label="輪郭の幅" valueText={pct(m.moon.rimWidth)} value={m.moon.rimWidth} range={R.moon.rimWidth} step={0.005} onChange={(v) => moon({ rimWidth: v })} />
        <Row id="makai-moon-glow" label="外側のにじみ" valueText={pct(m.moon.glow)} value={m.moon.glow} range={R.moon.glow} step={0.05} onChange={(v) => moon({ glow: v })} />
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
        <Row id="makai-cloud-stretch" label="横への伸び" valueText={`×${m.clouds.stretch.toFixed(1)}`} value={m.clouds.stretch} range={R.clouds.stretch} step={0.1} onChange={(v) => clouds({ stretch: v })} />
        <Row id="makai-cloud-low" label="高さの帯（下端）" valueText={pct(m.clouds.bandLow)} value={m.clouds.bandLow} range={R.clouds.bandLow} step={0.01} onChange={(v) => clouds({ bandLow: v })} />
        <Row id="makai-cloud-high" label="高さの帯（上端）" valueText={pct(m.clouds.bandHigh)} value={m.clouds.bandHigh} range={R.clouds.bandHigh} step={0.01} onChange={(v) => clouds({ bandHigh: v })} />
        <Row id="makai-cloud-cover" label="雲の多さ（上乗せ）" valueText={`+${pct(m.clouds.cover)}`} value={m.clouds.cover} range={R.clouds.cover} step={0.05} onChange={(v) => clouds({ cover: v })} />
        <Row id="makai-cloud-horizon" label="地平線の色の混ざり" valueText={pct(m.clouds.horizonBlend)} value={m.clouds.horizonBlend} range={R.clouds.horizonBlend} step={0.05} onChange={(v) => clouds({ horizonBlend: v })} />
        <Row id="makai-cloud-opacity" label="不透明度" valueText={pct(m.clouds.opacity)} value={m.clouds.opacity} range={R.clouds.opacity} step={0.05} onChange={(v) => clouds({ opacity: v })} />
        <Row id="makai-cloud-speed" label="流れる速さ" valueText={`×${m.clouds.speed.toFixed(2)}`} value={m.clouds.speed} range={R.clouds.speed} step={0.05} onChange={(v) => clouds({ speed: v })} />
      </Sub>
    </div>
  );
};
