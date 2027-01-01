import React from 'react';
import { Check, RotateCcw, Save, Undo2, Unlink } from 'lucide-react';
import { SMALL_BUTTON } from '../components/panelControls';
import type { Look } from './look';
import { TIMES } from './times';

/** What a look is made of, in a few words. */
function describe({ time, effects, cinema }: Look): string {
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  return [
    TIMES[time].label,
    effects.lanterns && '石灯籠の灯り',
    effects.mist && `霧 ${percent(effects.mistiness)}`,
    effects.clouds && '雲間の光',
    effects.rain && (effects.drops ? '雨上がり' : '雨上がり（雨粒なし）'),
    effects.blue && `青み ${percent(effects.blueness)}`,
    cinema.enabled && 'シネマカメラ',
  ]
    .filter(Boolean)
    .join('・');
}

/** Keeps the look with the open route and brings it back, with the same buttons as in the classroom. */
export const LookSection: React.FC<{
  /** What the open route keeps; null = nothing yet. */
  saved: Look | null;
  /** The picture looks just like that now. */
  same: boolean;
  onSave: () => void;
  onApply: () => void;
  onRemove: () => void;
  /** Back to the look from before the last call-up; null when there was none. */
  onRevert: (() => void) | null;
}> = ({ saved, same, onSave, onApply, onRemove, onRevert }) => (
  <section aria-label="このルートの演出" className="space-y-1.5 rounded-lg border border-white/8 bg-[#171b24] p-2.5">
    <h3 className="text-xs font-semibold">このルートの演出</h3>
    {saved ? (
      <>
        <p className="text-[11px] leading-relaxed text-zinc-300">保存済み：{describe(saved)}</p>
        <p role="status" className="flex items-start gap-1 text-[11px] leading-relaxed text-zinc-400">
          {same && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />}
          {same ? '今の画面と同じ設定です。' : '今の画面とは違います。再生と録画には、今の画面の設定が使われます。'}
        </p>
      </>
    ) : (
      <p className="text-[11px] leading-relaxed text-zinc-400">
        時間帯・演出・シネマカメラの設定を、まとめて保存します。次にこのルートを選ぶと、同じ設定に戻ります。
      </p>
    )}
    {!same && (
      <button
        type="button"
        onClick={onSave}
        className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#e5a93c] py-2 text-xs font-semibold text-zinc-950 hover:bg-[#eeb955] cursor-pointer"
      >
        <Save className="h-3.5 w-3.5" aria-hidden="true" />
        {saved ? '今の設定で保存し直す' : '今の設定をこのルートに保存'}
      </button>
    )}
    {saved && !same && (
      <button type="button" className={`${SMALL_BUTTON} w-full`} onClick={onApply}>
        <RotateCcw className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
        保存した設定を呼び出す
      </button>
    )}
    {onRevert && (
      <button type="button" className={`${SMALL_BUTTON} w-full`} onClick={onRevert}>
        <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
        呼び出す前の設定に戻す
      </button>
    )}
    {saved && (
      <button type="button" className={`${SMALL_BUTTON} w-full`} onClick={onRemove}>
        <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
        設定の保存をやめる（ルートは残ります）
      </button>
    )}
  </section>
);
