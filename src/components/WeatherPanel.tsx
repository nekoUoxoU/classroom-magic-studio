import React from 'react';
import { CloudLightning, Zap } from 'lucide-react';
import {
  THUNDER_RANGES,
  WEATHER_LABELS,
  WEATHER_ORDER,
  resolveWeather,
  thunderFlashColorFor,
  type ThunderSettings,
  type WeatherSettings,
  type WeatherType,
} from '../studio/weather';
import type { TimeOfDay } from '../studio/types';

interface WeatherPanelProps {
  timeOfDay: TimeOfDay;
  weather: WeatherSettings | undefined;
  onUpdateWeather: (patch: { type?: WeatherType; thunder?: Partial<ThunderSettings> }) => void;
  onTriggerThunder: () => void;
}

interface RowProps {
  id: string;
  label: string;
  valueText: string;
  value: number;
  range: readonly [number, number];
  step: number;
  onChange: (v: number) => void;
}

const Row: React.FC<RowProps> = ({ id, label, valueText, value, range, step, onChange }) => (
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

/** 天気 (directly under 時間帯 in the ENVIRONMENT tab): なし / 雷 and the thunder controls. */
export const WeatherPanel: React.FC<WeatherPanelProps> = ({
  timeOfDay,
  weather,
  onUpdateWeather,
  onTriggerThunder,
}) => {
  const w = resolveWeather(weather);
  const t = w.thunder;
  const r = THUNDER_RANGES;
  const isMakai = timeOfDay === 'makai';
  const activeColor = thunderFlashColorFor(timeOfDay, t);
  const set = (patch: Partial<ThunderSettings>) => onUpdateWeather({ thunder: patch });

  const colorRow = (
    key: 'flashColor' | 'flashColorMakai',
    label: string,
    inUse: boolean,
  ) => (
    <div className="flex items-center justify-between py-1">
      <span className="text-xs text-zinc-200 flex items-center gap-1.5">
        {label}
        {inUse && (
          <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#e5a93c]/20 text-[#e5a93c] font-semibold">
            使用中
          </span>
        )}
      </span>
      <input
        type="color"
        aria-label={label}
        value={t[key]}
        onChange={(e) => set({ [key]: e.target.value })}
        className="w-6 h-5 rounded border border-white/20 bg-transparent cursor-pointer"
      />
    </div>
  );

  return (
    <div className="space-y-2 pt-1" data-testid="weather-panel">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
        <CloudLightning className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
        <span>天気（時間帯とは独立）</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {WEATHER_ORDER.map((type) => {
          const active = w.type === type;
          return (
            <button
              key={type}
              type="button"
              data-weather={type}
              onClick={() => onUpdateWeather({ type })}
              className={`px-3 py-2 rounded-lg border text-left transition-colors cursor-pointer ${
                active
                  ? 'bg-[#e5a93c]/16 border-[#e5a93c] text-white'
                  : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
              }`}
            >
              <div className="text-xs font-semibold">{WEATHER_LABELS[type].labelJa}</div>
              <div className="text-[10px] text-zinc-400">{WEATHER_LABELS[type].descJa}</div>
            </button>
          );
        })}
      </div>

      {w.type === 'thunder' && (
        <div className="rounded-lg border border-white/10 bg-[#11141b] px-3 py-2 space-y-0.5">
          <button
            type="button"
            onClick={onTriggerThunder}
            className="w-full mb-1.5 flex items-center justify-center gap-1.5 py-1.5 rounded-md border border-[#e5a93c]/60 text-[#e5a93c] text-xs font-semibold hover:bg-[#e5a93c]/10 cursor-pointer"
          >
            <Zap className="w-3.5 h-3.5" aria-hidden="true" />
            今すぐ光らせる
          </button>
          <Row
            id="thunder-interval-min"
            label="間隔（最短）"
            valueText={`${t.intervalMinSec.toFixed(1)} 秒`}
            value={t.intervalMinSec}
            range={r.intervalMinSec}
            step={0.5}
            onChange={(v) => set({ intervalMinSec: v, intervalMaxSec: Math.max(v, t.intervalMaxSec) })}
          />
          <Row
            id="thunder-interval-max"
            label="間隔（最長）"
            valueText={`${t.intervalMaxSec.toFixed(1)} 秒`}
            value={t.intervalMaxSec}
            range={r.intervalMaxSec}
            step={0.5}
            onChange={(v) => set({ intervalMaxSec: v, intervalMinSec: Math.min(v, t.intervalMinSec) })}
          />
          <Row
            id="thunder-intensity"
            label="強さ"
            valueText={`${Math.round(t.intensity * 100)}%`}
            value={t.intensity}
            range={r.intensity}
            step={0.05}
            onChange={(v) => set({ intensity: v })}
          />
          <Row
            id="thunder-decay"
            label="減衰の速さ（消えるまでの目安）"
            valueText={`${t.decaySec.toFixed(2)} 秒`}
            value={t.decaySec}
            range={r.decaySec}
            step={0.01}
            onChange={(v) => set({ decaySec: v })}
          />
          <Row
            id="thunder-multi"
            label="連続して瞬く確率"
            valueText={`${Math.round(t.multiFlashChance * 100)}%`}
            value={t.multiFlashChance}
            range={r.multiFlashChance}
            step={0.05}
            onChange={(v) => set({ multiFlashChance: v })}
          />
          <Row
            id="thunder-max-flashes"
            label="最大の連続回数"
            valueText={`${t.maxFlashes} 回`}
            value={t.maxFlashes}
            range={r.maxFlashes}
            step={1}
            onChange={(v) => set({ maxFlashes: v })}
          />
          <Row
            id="thunder-sky"
            label="空への影響"
            valueText={`${Math.round(t.skyAmount * 100)}%`}
            value={t.skyAmount}
            range={r.skyAmount}
            step={0.05}
            onChange={(v) => set({ skyAmount: v })}
          />
          <Row
            id="thunder-room"
            label="室内への影響"
            valueText={`${Math.round(t.roomAmount * 100)}%`}
            value={t.roomAmount}
            range={r.roomAmount}
            step={0.05}
            onChange={(v) => set({ roomAmount: v })}
          />
          <div className="pt-1.5 mt-1 border-t border-white/10">
            {colorRow('flashColor', '閃光の色（朝〜深夜）', !isMakai)}
            {colorRow('flashColorMakai', '閃光の色（魔界）', isMakai)}
            <p className="text-[10px] text-zinc-500 leading-relaxed pt-0.5">
              使う色は時間帯で自動で切り替わります（いまの色:{' '}
              <span className="font-mono-tabular">{activeColor}</span>）。
            </p>
          </div>
        </div>
      )}
    </div>
  );
};
