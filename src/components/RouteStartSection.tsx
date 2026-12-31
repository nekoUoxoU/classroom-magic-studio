import React from 'react';
import {
  resolveStart,
  type AnimationStart,
  type CameraAnimation,
  type StartChoice,
} from '../studio/cameraAnimation';
import { SMALL_BUTTON } from './panelControls';

interface Row {
  field: keyof AnimationStart;
  label: string;
  on: string;
  off: string;
  /** What 自動 comes to when a first effect decides it. */
  shown: string;
  hidden: string;
}

const ROWS: Row[] = [
  {
    field: 'circle',
    label: '魔法陣',
    on: '出しておく',
    off: '消しておく',
    shown: '出ている',
    hidden: '消えている',
  },
  {
    field: 'candles',
    label: '蝋燭',
    on: 'つけておく',
    off: '消しておく',
    shown: 'ついている',
    hidden: '消えている',
  },
  {
    field: 'ceiling',
    label: '電気',
    on: 'つけておく',
    off: '消しておく',
    shown: 'ついている',
    hidden: '消えている',
  },
];

/** The first circle effect asks for what is already there, so the circle would jump. */
function circleJump({ start, cues }: CameraAnimation): string | null {
  const first = cues.find((c) => c.kind === 'magicAppear' || c.kind === 'magicDisappear');
  if (start.circle === 'on' && first?.kind === 'magicAppear') {
    return '最初の魔法陣の演出が「出現」なので、その瞬間に一度消えてから出てきます。出したままにするなら、その「出現」を削除してください。';
  }
  if (start.circle === 'off' && first?.kind === 'magicDisappear') {
    return '最初の魔法陣の演出が「消滅」なので、その瞬間に一度現れてから消えます。消したままにするなら、その「消滅」を削除してください。';
  }
  return null;
}

/** Whether the circle, the candles and the room lights are there when the video begins. */
export const RouteStartSection: React.FC<{
  animation: CameraAnimation;
  onChange: (field: keyof AnimationStart, choice: StartChoice) => void;
}> = ({ animation, onChange }) => {
  const resolved = resolveStart(animation);
  const auto: Record<keyof AnimationStart, boolean | null> = {
    circle: resolved.circleShown,
    candles: resolved.candlesLit,
    ceiling: resolved.ceilingOn,
  };
  const jump = circleJump(animation);
  return (
    <div id="route-start" className="space-y-2 rounded-lg border border-white/8 bg-[#171b24] p-2.5">
      <h3 className="text-xs font-semibold text-zinc-100">動画が始まるときの状態</h3>
      {ROWS.map(({ field, label, on, off, shown, hidden }) => {
        const value = animation.start[field];
        const options: Array<[StartChoice, string]> = [
          ['on', on],
          ['off', off],
          ['auto', '自動'],
        ];
        return (
          <div key={field} role="group" aria-label={`動画が始まるときの${label}`} className="space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="w-10 shrink-0 text-[11px] text-zinc-300">{label}</span>
              {options.map(([choice, text]) => (
                <button
                  key={choice}
                  type="button"
                  aria-pressed={value === choice}
                  onClick={() => onChange(field, choice)}
                  className={`${SMALL_BUTTON} min-w-0 ${choice === 'auto' ? 'shrink-0' : 'flex-1'} ${
                    value === choice ? 'border-[#e5a93c]! bg-[#e5a93c]/20! text-[#f3c46b]!' : ''
                  }`}
                >
                  {text}
                </button>
              ))}
            </div>
            {value === 'auto' && (
              <p className="pl-[46px] text-[10px] text-zinc-400">
                {auto[field] === null
                  ? '今の画面のまま始まります'
                  : `最初の演出に合わせて「${auto[field] ? shown : hidden}」から始まります`}
              </p>
            )}
          </div>
        );
      })}
      {jump && (
        <p role="status" className="text-[11px] leading-relaxed text-amber-200">
          {jump}
        </p>
      )}
      <p className="text-[11px] leading-relaxed text-zinc-400">
        選ぶと0秒の画面を表示します。再生と録画の両方に効き、ルートと一緒に保存されます。
      </p>
    </div>
  );
};
