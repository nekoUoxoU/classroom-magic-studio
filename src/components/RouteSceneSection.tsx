import React from 'react';
import { Check, RotateCcw, Save, Undo2, Unlink } from 'lucide-react';
import { TIME_OF_DAY_PRESETS } from '../studio/presets';
import { routeModelNames } from '../studio/routeModels';
import type { RouteScene } from '../studio/routeScene';
import { SMALL_BUTTON } from './panelControls';

export interface RouteSceneControls {
  /** What the open route keeps; null = nothing yet. */
  saved: RouteScene | null;
  /** The studio looks just like that now. */
  same: boolean;
  onSave: () => void;
  onApply: () => void;
  onRemove: () => void;
  /** Back to the settings from before the last call-up; null when there was none. */
  onRevert: (() => void) | null;
}

/** Keeps all settings of the studio with the open route, and brings them back. */
export const RouteSceneSection: React.FC<RouteSceneControls> = ({
  saved,
  same,
  onSave,
  onApply,
  onRemove,
  onRevert,
}) => (
  <div className="space-y-1.5 rounded-lg border border-white/8 bg-[#171b24] p-2.5">
    <p className="text-xs font-semibold text-zinc-100">このルートの設定</p>
    {saved && (
      <p role="status" className="flex items-start gap-1 text-[11px] leading-relaxed text-zinc-300">
        {same && <Check className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-300" aria-hidden="true" />}
        <span>
          保存済み（{TIME_OF_DAY_PRESETS[saved.environment.timeOfDay].labelJa}）。
          {same
            ? '今の画面と同じ設定です。'
            : '今の画面の設定とは違います。再生と録画には、今の画面の設定が使われます。'}
        </span>
      </p>
    )}
    {saved && (
      <p className="text-[11px] leading-relaxed text-zinc-400 break-words">
        {saved.models?.slots
          ? `読み込んだモデル: ${routeModelNames(saved.models).join('、') || 'なし（標準のまま）'}。質感（色・ツヤなど）もこのルートに保存しています。`
          : '読み込んだ机・椅子・花などは、まだこのルートに保存されていません。'}
      </p>
    )}
    {!(saved?.models?.slots && same) && (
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
    {saved ? (
      <button type="button" className={`${SMALL_BUTTON} w-full`} onClick={onRemove}>
        <Unlink className="h-3.5 w-3.5" aria-hidden="true" />
        設定の保存をやめる（ルートは残ります）
      </button>
    ) : (
      <p className="text-[11px] leading-relaxed text-zinc-400">
        時間帯・光・カーテン・風・魔法陣・火花・蝋燭・天気・掲示物・読み込んだ机や椅子や花など（質感も）を、まとめて保存します。次にこのルートを選ぶと、同じ設定に戻ります。
      </p>
    )}
  </div>
);
