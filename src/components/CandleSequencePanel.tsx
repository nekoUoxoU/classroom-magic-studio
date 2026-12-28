import React from 'react';
import { NumericSlider } from './NumericSlider';
import {
  ArrowDown,
  ArrowUp,
  ListOrdered,
  Pause,
  Play,
  RotateCcw,
  Shuffle,
  Square,
} from 'lucide-react';
import { CANDLE_CORNER_LABELS } from '../studio/candles';
import {
  type CandleGaps,
  type CandleSequenceAction,
  type CandleSequenceMode,
  type CandleSequencePlan,
  type CandleSequenceSettings,
  type CandleSequenceStatus,
  DEFAULT_CANDLE_ORDER,
  DEFAULT_CANDLE_SEQUENCE_SETTINGS,
  moveCandleOrderItem,
  toggleIndividualSelection,
} from '../studio/candleSequence';

export interface CandleSequencePlaybackState {
  status: CandleSequenceStatus;
  plan: CandleSequencePlan | null;
  executedCount: number;
  elapsedMs: number;
  totalDurationMs: number;
}

interface CandleSequencePanelProps {
  settings: CandleSequenceSettings;
  playback: CandleSequencePlaybackState;
  individualLit: [boolean, boolean, boolean, boolean];
  onUpdateSettings: (patch: Partial<CandleSequenceSettings>) => void;
  onPlay: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  onReplay: () => void;
}

const MODE_OPTIONS: Array<{
  id: CandleSequenceMode;
  label: string;
  desc: string;
}> = [
  { id: 'all', label: '一斉', desc: '全蝋燭を同時操作' },
  { id: 'sequential', label: '順番', desc: '指定順に一本ずつ' },
  { id: 'random', label: 'ランダム', desc: '毎回異なる順序・間隔' },
  { id: 'individual', label: '個別', desc: '選択した蝋燭のみ' },
];

const SHORT_CORNER_NAMES = [
  '#1 左奥',
  '#2 右奥',
  '#3 左手前',
  '#4 右手前',
] as const;

const STATUS_LABEL: Record<CandleSequenceStatus, string> = {
  idle: '待機中',
  playing: '再生中',
  paused: '一時停止',
  completed: '完了',
};

const GAP_GROUPS = [
  { key: 'igniteGapsSec', action: 'ignite', label: '点火の間隔' },
  { key: 'extinguishGapsSec', action: 'extinguish', label: '消火の間隔' },
] as const;

export const CandleSequencePanel: React.FC<CandleSequencePanelProps> = ({
  settings,
  playback,
  individualLit,
  onUpdateSettings,
  onPlay,
  onPause,
  onResume,
  onStop,
  onReplay,
}) => {
  const isPlaying = playback.status === 'playing';
  const isPaused = playback.status === 'paused';
  const hasSelection =
    settings.mode !== 'individual' || settings.individualSelected.some(Boolean);

  const togglePerGap = (perGapIntervals: boolean) => {
    const patch: Partial<CandleSequenceSettings> = { perGapIntervals };
    if (perGapIntervals) {
      // Gaps nobody has set yet start from the common interval, so nothing changes by itself.
      const untouched = (key: 'igniteGapsSec' | 'extinguishGapsSec') =>
        settings[key].every((sec, i) => sec === DEFAULT_CANDLE_SEQUENCE_SETTINGS[key][i]);
      const same = (sec: number): CandleGaps => [sec, sec, sec];
      if (untouched('igniteGapsSec')) patch.igniteGapsSec = same(settings.igniteIntervalSec);
      if (untouched('extinguishGapsSec')) patch.extinguishGapsSec = same(settings.extinguishIntervalSec);
    }
    onUpdateSettings(patch);
  };

  /** Candles that take part, in every mode with fixed intervals. */
  const sequenceLength =
    settings.mode === 'individual'
      ? settings.individualSelected.filter(Boolean).length
      : settings.order.length;

  const planSteps = playback.plan?.steps ?? [];
  const totalSteps = planSteps.length;
  const progressPct =
    playback.status === 'completed'
      ? 100
      : playback.totalDurationMs > 0
        ? Math.min(
            100,
            Math.round((playback.elapsedMs / playback.totalDurationMs) * 100),
          )
        : totalSteps > 0
          ? Math.round((playback.executedCount / totalSteps) * 100)
          : 0;

  // Map candleIndex -> step number & execution status when a plan exists (or configured sequential order)
  const stepInfoByCandle = new Map<
    number,
    { orderNum: number; executed: boolean }
  >();
  if (playback.plan && playback.plan.steps.length > 0) {
    playback.plan.steps.forEach((step, idx) => {
      stepInfoByCandle.set(step.candleIndex, {
        orderNum: idx + 1,
        executed: idx < playback.executedCount,
      });
    });
  } else if (settings.mode === 'sequential') {
    settings.order.forEach((candleIdx, idx) => {
      stepInfoByCandle.set(candleIdx, { orderNum: idx + 1, executed: false });
    });
  } else if (settings.mode === 'individual') {
    let seqNum = 1;
    settings.order.forEach((candleIdx) => {
      if (settings.individualSelected[candleIdx]) {
        stepInfoByCandle.set(candleIdx, { orderNum: seqNum++, executed: false });
      }
    });
  }

  return (
    <div
      className="pt-3 border-t border-white/10 space-y-3"
      data-testid="candle-sequence-panel"
    >
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-zinc-200 flex items-center gap-1.5">
          <ListOrdered className="w-3.5 h-3.5 text-[#e5a93c]" aria-hidden="true" />
          <span>点火・消火タイミング制御（シーケンス）</span>
        </h3>
        <span
          className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border ${
            isPlaying
              ? 'bg-[#e5a93c]/20 border-[#e5a93c]/70 text-[#f3c66c]'
              : isPaused
                ? 'bg-sky-500/15 border-sky-400/50 text-sky-300'
                : playback.status === 'completed'
                  ? 'bg-emerald-500/15 border-emerald-400/50 text-emerald-300'
                  : 'bg-[#171b24] border-white/10 text-zinc-400'
          }`}
          data-testid="candle-sequence-status"
        >
          {STATUS_LABEL[playback.status]}
        </span>
      </div>

      {/* Action Target: Ignite / Extinguish */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-zinc-300">
          実行動作
        </span>
        <div className="grid grid-cols-2 gap-1.5">
          {(
            [
              { id: 'ignite', label: 'シーケンス点火' },
              { id: 'extinguish', label: 'シーケンス消火' },
            ] as Array<{ id: CandleSequenceAction; label: string }>
          ).map((act) => {
            const active = settings.action === act.id;
            return (
              <button
                key={act.id}
                type="button"
                aria-pressed={active}
                onClick={() => onUpdateSettings({ action: act.id })}
                className={`py-1.5 px-2 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                    : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {act.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Operation Mode */}
      <div className="space-y-1.5">
        <span className="block text-[11px] font-medium text-zinc-300">
          操作方式
        </span>
        <div className="grid grid-cols-4 gap-1">
          {MODE_OPTIONS.map((m) => {
            const active = settings.mode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                title={m.desc}
                onClick={() => onUpdateSettings({ mode: m.id })}
                className={`py-1.5 px-1 rounded-md border text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-[#e5a93c] border-[#e5a93c] text-zinc-950'
                    : 'bg-[#171b24] border-white/10 text-zinc-300 hover:border-white/25 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Spatial 2x2 Layout Reference + Selection/Order Badges */}
      <div className="p-2.5 rounded-lg bg-[#0d1016] border border-white/10 space-y-2">
        <div className="flex items-center justify-between text-[10px] text-zinc-400">
          <span>蝋燭の配置図（黒板側が奥）</span>
          {settings.mode === 'individual' && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    individualSelected: [true, true, true, true],
                  })
                }
                className="text-zinc-300 hover:text-white underline cursor-pointer"
              >
                全選択
              </button>
              <span>·</span>
              <button
                type="button"
                onClick={() =>
                  onUpdateSettings({
                    individualSelected: [false, false, false, false],
                  })
                }
                className="text-zinc-300 hover:text-white underline cursor-pointer"
              >
                全解除
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-2 gap-1.5">
          {[0, 1, 2, 3].map((candleIdx) => {
            const isLit = individualLit[candleIdx];
            const isSelected = settings.individualSelected[candleIdx];
            const info = stepInfoByCandle.get(candleIdx);
            const isIndividual = settings.mode === 'individual';

            if (isIndividual) {
              return (
                <button
                  key={candleIdx}
                  type="button"
                  aria-label={`${CANDLE_CORNER_LABELS[candleIdx]}を対象に${isSelected ? '除外' : '選択'}`}
                  aria-pressed={isSelected}
                  onClick={() =>
                    onUpdateSettings({
                      individualSelected: toggleIndividualSelection(
                        settings.individualSelected,
                        candleIdx,
                      ),
                    })
                  }
                  className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded border text-left transition-colors cursor-pointer ${
                    isSelected
                      ? 'bg-[#e5a93c]/16 border-[#e5a93c]/70 text-zinc-100'
                      : 'bg-[#171b24] border-white/10 text-zinc-400 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isLit ? 'bg-amber-400' : 'bg-zinc-600'
                      }`}
                    />
                    <span className="text-[11px] font-medium truncate">
                      {SHORT_CORNER_NAMES[candleIdx]}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono-tabular shrink-0">
                    {isSelected && info ? `${info.orderNum}番` : '対象外'}
                  </span>
                </button>
              );
            }

            return (
              <div
                key={candleIdx}
                className={`flex items-center justify-between gap-1 px-2 py-1.5 rounded border ${
                  info?.executed
                    ? 'bg-emerald-500/12 border-emerald-400/50 text-zinc-100'
                    : 'bg-[#171b24] border-white/10 text-zinc-200'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full shrink-0 ${
                      isLit ? 'bg-amber-400' : 'bg-zinc-600'
                    }`}
                  />
                  <span className="text-[11px] font-medium truncate">
                    {SHORT_CORNER_NAMES[candleIdx]}
                  </span>
                </div>
                <span className="text-[10px] font-mono-tabular text-zinc-400 shrink-0">
                  {settings.mode === 'all'
                    ? info?.executed
                      ? '済'
                      : '同時'
                    : info
                      ? `${info.orderNum}番${info.executed ? '✓' : ''}`
                      : '—'}
                </span>
              </div>
            );
          })}
        </div>

        {!hasSelection && (
          <p className="text-[11px] text-amber-300">
            対象の蝋燭を1本以上選択してください。
          </p>
        )}
      </div>

      {/* Sequential Order Editor */}
      {settings.mode === 'sequential' && (
        <div className="p-2.5 rounded-lg bg-[#0d1016] border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold text-zinc-300">
              操作順の指定
            </span>
            <button
              type="button"
              onClick={() =>
                onUpdateSettings({
                  order: [...DEFAULT_CANDLE_ORDER] as [
                    number,
                    number,
                    number,
                    number,
                  ],
                })
              }
              className="text-[10px] text-zinc-400 hover:text-zinc-200 underline cursor-pointer"
            >
              順番を初期化
            </button>
          </div>
          <div className="space-y-1">
            {settings.order.map((candleIdx, pos) => {
              const label = CANDLE_CORNER_LABELS[candleIdx];
              const stepInfo = stepInfoByCandle.get(candleIdx);
              return (
                <div
                  key={`${candleIdx}-${pos}`}
                  className="flex items-center justify-between gap-2 px-2 py-1 rounded bg-[#171b24] border border-white/8"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[10px] font-mono-tabular font-semibold px-1.5 py-0.5 rounded bg-[#e5a93c]/16 text-[#f3c66c] shrink-0">
                      {pos + 1}番目
                    </span>
                    <span className="text-[11px] text-zinc-200 truncate">
                      {label}
                    </span>
                    {stepInfo?.executed && (
                      <span className="text-[10px] text-emerald-300 shrink-0">
                        実行済
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      disabled={pos === 0}
                      aria-label={`${label}の順番を前へ`}
                      onClick={() =>
                        onUpdateSettings({
                          order: moveCandleOrderItem(settings.order, pos, -1),
                        })
                      }
                      className="p-1 rounded border border-white/10 text-zinc-300 hover:border-white/30 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ArrowUp className="w-3 h-3" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      disabled={pos === settings.order.length - 1}
                      aria-label={`${label}の順番を後ろへ`}
                      onClick={() =>
                        onUpdateSettings({
                          order: moveCandleOrderItem(settings.order, pos, 1),
                        })
                      }
                      className="p-1 rounded border border-white/10 text-zinc-300 hover:border-white/30 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <ArrowDown className="w-3 h-3" aria-hidden="true" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Timing Sliders */}
      <div className="p-2.5 rounded-lg bg-[#0d1016] border border-white/10 space-y-0.5">
        <span className="block text-[11px] font-semibold text-zinc-300 mb-1">
          時間差の設定
        </span>

        <NumericSlider
          id="slider-seq-initial-delay"
          label="最初の点火・消火までの待機"
          decimals={2}
          unit="秒"
          defaultValue={DEFAULT_CANDLE_SEQUENCE_SETTINGS.initialDelaySec}
          value={settings.initialDelaySec}
          min={0}
          max={5.0}
          step={0.01}
          onChange={(v) => onUpdateSettings({ initialDelaySec: v })}
        />

        {settings.mode === 'all' && (
          <p className="text-[10px] text-zinc-400 pt-1">
            一斉モードでは待機時間経過後にすべての蝋燭が同時に動作します。
          </p>
        )}

        {(settings.mode === 'sequential' || settings.mode === 'individual') && (
          <>
            <label className="flex items-center gap-2 py-1 text-[11px] text-zinc-300 cursor-pointer">
              <input
                type="checkbox"
                checked={settings.perGapIntervals}
                onChange={(e) => togglePerGap(e.target.checked)}
                className="accent-[#e5a93c]"
              />
              <span>間隔を1本ごとに変える</span>
            </label>
            {settings.perGapIntervals ? (
              GAP_GROUPS.map(({ key, action, label }) => (
                <div key={key} className="pt-1">
                  <span className="block text-[11px] font-semibold text-zinc-300">{label}</span>
                  {settings[key].slice(0, Math.max(0, sequenceLength - 1)).map((sec, gap) => (
                    <NumericSlider
                      key={gap}
                      id={`slider-seq-${action}-gap-${gap}`}
                      label={`${gap + 1}本目 → ${gap + 2}本目`}
                      note={sec <= 0 ? '同時' : undefined}
                      decimals={2}
                      unit="秒"
                      defaultValue={DEFAULT_CANDLE_SEQUENCE_SETTINGS[key][gap]}
                      value={sec}
                      min={0}
                      max={5.0}
                      step={0.01}
                      muted={settings.action !== action}
                      onChange={(v) => {
                        const gaps: CandleGaps = [...settings[key]];
                        gaps[gap] = v;
                        onUpdateSettings({ [key]: gaps });
                      }}
                    />
                  ))}
                </div>
              ))
            ) : (
              <>
              <NumericSlider
                id="slider-seq-ignite-interval"
                label="蝋燭同士の点火間隔"
                note={settings.igniteIntervalSec <= 0 ? '一斉' : undefined}
                decimals={2}
                unit="秒"
                defaultValue={DEFAULT_CANDLE_SEQUENCE_SETTINGS.igniteIntervalSec}
                value={settings.igniteIntervalSec}
                min={0}
                max={5.0}
                step={0.01}
                muted={settings.action !== 'ignite'}
                onChange={(v) => onUpdateSettings({ igniteIntervalSec: v })}
              />
              <NumericSlider
                id="slider-seq-extinguish-interval"
                label="蝋燭同士の消火間隔"
                note={settings.extinguishIntervalSec <= 0 ? '一斉' : undefined}
                decimals={2}
                unit="秒"
                defaultValue={DEFAULT_CANDLE_SEQUENCE_SETTINGS.extinguishIntervalSec}
                value={settings.extinguishIntervalSec}
                min={0}
                max={5.0}
                step={0.01}
                muted={settings.action !== 'extinguish'}
                onChange={(v) => onUpdateSettings({ extinguishIntervalSec: v })}
              />
              </>
            )}
          </>
        )}

        {settings.mode === 'random' && (
          <>
            <div className="flex items-center gap-1 text-[10px] text-zinc-400 pt-0.5 pb-1">
              <Shuffle className="w-3 h-3 text-[#e5a93c]" aria-hidden="true" />
              <span>ランダムな順序と間隔で動作（0秒設定時は一斉動作）</span>
            </div>
            <NumericSlider
              id="slider-seq-random-min"
              label="ランダム最小間隔"
              decimals={2}
              unit="秒"
              defaultValue={DEFAULT_CANDLE_SEQUENCE_SETTINGS.randomMinIntervalSec}
              value={settings.randomMinIntervalSec}
              min={0}
              max={5.0}
              step={0.01}
              onChange={(v) => onUpdateSettings({ randomMinIntervalSec: v })}
            />
            <NumericSlider
              id="slider-seq-random-max"
              label="ランダム最大間隔"
              note={settings.randomMaxIntervalSec <= 0 ? '一斉' : undefined}
              decimals={2}
              unit="秒"
              defaultValue={DEFAULT_CANDLE_SEQUENCE_SETTINGS.randomMaxIntervalSec}
              value={settings.randomMaxIntervalSec}
              min={0}
              max={5.0}
              step={0.01}
              onChange={(v) => onUpdateSettings({ randomMaxIntervalSec: v })}
            />
          </>
        )}
      </div>

      {/* Playback Controls & Progress */}
      <div className="p-2.5 rounded-lg bg-[#0d1016] border border-white/10 space-y-2.5">
        <div className="grid grid-cols-3 gap-1.5">
          <button
            type="button"
            disabled={!hasSelection || isPlaying || isPaused}
            onClick={onPlay}
            className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border border-[#e5a93c] bg-[#e5a93c] text-zinc-950 text-[11px] font-semibold hover:bg-[#eeb955] transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Play className="w-3 h-3" aria-hidden="true" />
            <span>再生</span>
          </button>

          {isPaused ? (
            <button
              type="button"
              onClick={onResume}
              className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border border-sky-400/70 bg-sky-500/20 text-sky-200 text-[11px] font-semibold hover:bg-sky-500/30 transition-colors cursor-pointer"
            >
              <Play className="w-3 h-3" aria-hidden="true" />
              <span>再開</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!isPlaying}
              onClick={onPause}
              className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border border-white/12 bg-[#171b24] text-zinc-200 text-[11px] font-semibold hover:border-white/25 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Pause className="w-3 h-3" aria-hidden="true" />
              <span>一時停止</span>
            </button>
          )}

          <button
            type="button"
            disabled={!isPlaying && !isPaused}
            onClick={onStop}
            className="flex items-center justify-center gap-1 py-1.5 px-2 rounded-md border border-white/12 bg-[#171b24] text-zinc-200 text-[11px] font-semibold hover:border-rose-400/50 hover:text-rose-200 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
          >
            <Square className="w-3 h-3" aria-hidden="true" />
            <span>停止</span>
          </button>
        </div>

        <button
          type="button"
          disabled={!hasSelection}
          onClick={onReplay}
          className="w-full flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-md border border-white/12 bg-[#171b24] text-zinc-200 text-[11px] font-medium hover:border-white/25 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
        >
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          <span>最初から再生</span>
        </button>

        {/* Playback Progress Bar & Counters */}
        <div className="space-y-1 pt-0.5">
          <div className="flex items-center justify-between text-[10px] font-mono-tabular text-zinc-400">
            <span data-testid="candle-sequence-progress-steps">
              進行: {playback.executedCount}/{totalSteps || (settings.mode === 'individual' ? settings.individualSelected.filter(Boolean).length : 4)} 本
            </span>
            <span data-testid="candle-sequence-progress-time">
              {(playback.elapsedMs / 1000).toFixed(2)}s /{' '}
              {(playback.totalDurationMs / 1000).toFixed(2)}s
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
            <div
              className="h-full bg-[#e5a93c] transition-[width] duration-75"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
