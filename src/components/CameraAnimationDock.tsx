import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Keyboard, Pause, Play, Plus, Repeat, SkipBack, X } from 'lucide-react';
import {
  CUE_LABELS,
  type CameraAnimation,
  type CameraPathKind,
} from '../studio/cameraAnimation';
import type { CameraAnimationsStore, TrackItem } from './useCameraAnimations';

export const DOCK_HEIGHT_PX = 188;

export interface AnimationStatus {
  active: boolean;
  playing: boolean;
  time: number;
}

interface DockProps {
  store: CameraAnimationsStore;
  getStatus: () => AnimationStatus;
  onSeek: (time: number) => void;
  onPlayPause: () => void;
  onAddKey: () => void;
  loop: boolean;
  onToggleLoop: () => void;
  keyCapture: boolean;
  onToggleKeyCapture: () => void;
  onClose: () => void;
}

const PATH_SHORT: Record<CameraPathKind, string> = {
  smooth: '曲線',
  straight: '直線',
  orbit: '回り込み',
  cut: 'カット',
};

/** Whole-second steps that leave room for the labels. */
function labelStep(duration: number): number {
  return [1, 2, 5, 10, 15, 30, 60].find((s) => duration / s <= 12) ?? 60;
}

const snap = (t: number, free: boolean) => (free ? Math.round(t * 100) / 100 : Math.round(t * 10) / 10);

/** Timeline under the view: playhead, camera keys, zoom moves and cues, all in seconds. */
export const CameraAnimationDock: React.FC<DockProps> = ({
  store,
  getStatus,
  onSeek,
  onPlayPause,
  onAddKey,
  loop,
  onToggleLoop,
  keyCapture,
  onToggleKeyCapture,
  onClose,
}) => {
  const { current: animation, selected, setSelected, update } = store;
  const { duration } = animation;
  const areaRef = useRef<HTMLDivElement>(null);
  const headRef = useRef<HTMLDivElement>(null);
  const timeRef = useRef<HTMLSpanElement>(null);
  const seekRef = useRef<number | null>(null);
  const [playing, setPlaying] = useState(false);

  // The playhead follows the engine directly; React only hears about play / pause.
  useEffect(() => {
    let id = 0;
    const follow = () => {
      if (seekRef.current !== null) {
        onSeek(seekRef.current);
        seekRef.current = null;
      }
      const s = getStatus();
      if (headRef.current) headRef.current.style.left = `${(Math.min(s.time, duration) / duration) * 100}%`;
      if (timeRef.current) timeRef.current.textContent = s.time.toFixed(2);
      setPlaying(s.playing);
      id = requestAnimationFrame(follow);
    };
    id = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(id);
  }, [duration, getStatus, onSeek]);

  const timeAt = useCallback(
    (clientX: number) => {
      const r = areaRef.current?.getBoundingClientRect();
      if (!r || r.width === 0) return 0;
      return Math.min(duration, Math.max(0, ((clientX - r.left) / r.width) * duration));
    },
    [duration],
  );

  const scrub = (e: React.PointerEvent) => {
    if (e.type === 'pointerdown') {
      if (e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
    } else if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
    seekRef.current = timeAt(e.clientX);
  };

  const dragRef = useRef<{ item: TrackItem; grab: number; resize: boolean; moved: boolean } | null>(null);
  const startDrag = (e: React.PointerEvent, item: TrackItem, time: number, resize = false) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { item, grab: timeAt(e.clientX) - time, resize, moved: false };
    setSelected(item);
  };
  const drag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();
    const t = Math.max(0, snap(timeAt(e.clientX) - d.grab, e.altKey));
    d.moved = true;
    const { id, track } = d.item;
    update((a) => {
      if (track === 'key') return { ...a, keys: a.keys.map((k) => (k.id === id ? { ...k, time: t } : k)) };
      if (track === 'cue') return { ...a, cues: a.cues.map((c) => (c.id === id ? { ...c, time: t } : c)) };
      return {
        ...a,
        zooms: a.zooms.map((z) =>
          z.id !== id ? z : d.resize ? { ...z, duration: Math.max(0, snap(t - z.time, e.altKey)) } : { ...z, time: t },
        ),
      };
    });
  };
  const endDrag = (e: React.PointerEvent, time: number) => {
    const d = dragRef.current;
    if (!d) return;
    e.stopPropagation();
    dragRef.current = null;
    if (!d.moved) seekRef.current = time; // a plain click shows that moment
  };
  const dragProps = (item: TrackItem, time: number) => ({
    onPointerDown: (e: React.PointerEvent) => startDrag(e, item, time),
    onPointerMove: drag,
    onPointerUp: (e: React.PointerEvent) => endDrag(e, time),
    onPointerCancel: () => (dragRef.current = null),
  });

  const pct = (t: number) => `${(t / duration) * 100}%`;
  const isSelected = (track: TrackItem['track'], id: string) =>
    selected?.track === track && selected.id === id;
  const step = labelStep(duration);
  const seconds = Array.from({ length: Math.floor(duration) + 1 }, (_, i) => i);

  return (
    <section
      aria-label="カメラアニメーションのタイムライン"
      className="absolute inset-x-0 bottom-0 z-10 flex flex-col border-t border-white/10 bg-[#10131a] px-3 pb-2 pt-1.5 select-none"
      style={{ height: DOCK_HEIGHT_PX }}
    >
      <div className="flex h-9 shrink-0 items-center gap-1.5">
        <IconButton label="最初に戻る" onClick={() => (seekRef.current = 0)}>
          <SkipBack className="h-4 w-4" aria-hidden="true" />
        </IconButton>
        <button
          type="button"
          onClick={onPlayPause}
          disabled={animation.keys.length === 0 && animation.cues.length === 0}
          aria-label={playing ? '一時停止' : '再生'}
          title={`${playing ? '一時停止' : '再生'}（Pキー）`}
          className="flex h-8 w-10 shrink-0 items-center justify-center rounded-md bg-[#e5a93c] text-zinc-950 hover:bg-[#eeb955] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
        >
          {playing ? <Pause className="h-4 w-4" aria-hidden="true" /> : <Play className="h-4 w-4" aria-hidden="true" />}
        </button>
        <span className="hidden sm:block">
          <IconButton label="くり返し再生" pressed={loop} onClick={onToggleLoop}>
            <Repeat className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </span>
        <div className="ml-1 whitespace-nowrap font-mono-tabular text-xs text-zinc-400">
          <span ref={timeRef} id="animation-time" className="text-sm font-semibold text-zinc-100">
            0.00
          </span>{' '}
          / {duration.toFixed(1)} 秒
        </div>
        <div className="flex-1" />
        <button
          type="button"
          onClick={onToggleKeyCapture}
          aria-pressed={keyCapture}
          aria-label="キーで演出を打ち込む"
          title="オンの間は、再生しながら Space・Enter・K・L・M を押した瞬間に、その演出がタイムラインに入ります"
          className={`hidden sm:flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs whitespace-nowrap cursor-pointer ${
            keyCapture
              ? 'border-rose-400/70 bg-rose-500/20 text-rose-100'
              : 'border-white/10 text-zinc-300 hover:bg-white/8'
          }`}
        >
          <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="hidden lg:inline">キーで演出を打ち込む</span>
        </button>
        <button
          type="button"
          onClick={onAddKey}
          aria-label="この構図を追加"
          title="今見えている構図を、カメラの通過点としてタイムラインに追加します"
          className="flex h-8 items-center gap-1 rounded-md border border-[#e5a93c]/60 bg-[#e5a93c]/14 px-2.5 text-xs font-semibold text-[#f3c46b] hover:bg-[#e5a93c]/25 whitespace-nowrap cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>この構図を追加</span>
        </button>
        <IconButton label="タイムラインを閉じる" onClick={onClose}>
          <X className="h-4 w-4" aria-hidden="true" />
        </IconButton>
      </div>

      <div className="mt-1 flex min-h-0 flex-1">
        <div className="flex w-14 shrink-0 flex-col text-[11px] text-zinc-400">
          <span className="h-5" />
          <span className="flex h-9 items-center">カメラ</span>
          <span className="flex h-8 items-center">アップ</span>
          <span className="flex h-9 items-center">演出</span>
        </div>
        <div
          ref={areaRef}
          id="animation-timeline"
          onPointerDown={scrub}
          onPointerMove={scrub}
          className="relative mr-3 min-w-0 flex-1 cursor-pointer touch-none"
        >
          {seconds.map((s) => (
            <React.Fragment key={s}>
              <div
                className={`absolute top-5 bottom-0 w-px ${s % step === 0 ? 'bg-white/12' : 'bg-white/5'}`}
                style={{ left: pct(s) }}
              />
              {s % step === 0 && (
                <span
                  className="absolute top-0 -translate-x-1/2 font-mono-tabular text-[10px] text-zinc-500"
                  style={{ left: pct(s) }}
                >
                  {s}
                </span>
              )}
            </React.Fragment>
          ))}

          <div className="absolute inset-x-0 top-5 h-9">
            <CameraSegments animation={animation} pct={pct} />
            {animation.keys.map((k, i) => (
              <button
                key={k.id}
                type="button"
                data-key-index={i}
                aria-label={`カメラ ${i + 1}（${k.time.toFixed(1)}秒）`}
                title={`カメラ ${i + 1} · ${k.time.toFixed(1)}秒（ドラッグで時刻を変更）`}
                {...dragProps({ track: 'key', id: k.id }, k.time)}
                className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[3px] border cursor-ew-resize touch-none ${
                  isSelected('key', k.id)
                    ? 'border-white bg-[#ffd27a]'
                    : 'border-[#14171d] bg-[#e5a93c] hover:bg-[#ffd27a]'
                }`}
                style={{ left: pct(k.time) }}
              />
            ))}
          </div>

          <div className="absolute inset-x-0 top-14 h-8">
            {animation.zooms.map((z) => (
              <div
                key={z.id}
                role="button"
                tabIndex={-1}
                aria-label={`${z.zoom >= 1 ? 'アップ' : 'ルーズ'} ${z.zoom.toFixed(1)}倍（${z.time.toFixed(1)}秒から）`}
                title={`${z.time.toFixed(1)}秒から${z.duration.toFixed(1)}秒かけて ${z.zoom.toFixed(1)}倍（ドラッグで移動、右端で長さ）`}
                {...dragProps({ track: 'zoom', id: z.id }, z.time)}
                className={`absolute top-1 bottom-1 flex min-w-9 items-center overflow-hidden rounded border px-1 text-[10px] whitespace-nowrap cursor-ew-resize touch-none ${
                  isSelected('zoom', z.id)
                    ? 'border-white bg-sky-500/50 text-white'
                    : 'border-sky-400/50 bg-sky-500/25 text-sky-100'
                }`}
                style={{ left: pct(z.time), width: pct(Math.min(z.duration, duration - z.time)) }}
              >
                ×{z.zoom.toFixed(1)}
                <span
                  onPointerDown={(e) => startDrag(e, { track: 'zoom', id: z.id }, 0, true)}
                  onPointerMove={drag}
                  onPointerUp={(e) => endDrag(e, z.time)}
                  className="absolute inset-y-0 right-0 w-2 cursor-col-resize bg-sky-300/40"
                />
              </div>
            ))}
          </div>

          <div className="absolute inset-x-0 top-[88px] h-9">
            {animation.cues.map((c, i) => {
              const label = CUE_LABELS[c.kind];
              // Neighbours close in time alternate between two rows so both stay readable.
              const row = i > 0 && c.time - animation.cues[i - 1].time < duration * 0.06 ? i % 2 : 0;
              return (
                <button
                  key={c.id}
                  type="button"
                  title={`${label.labelJa} · ${c.time.toFixed(1)}秒（ドラッグで時刻を変更）`}
                  {...dragProps({ track: 'cue', id: c.id }, c.time)}
                  className={`absolute flex h-4 items-center rounded-r border-l-2 px-1 text-[10px] leading-none whitespace-nowrap cursor-ew-resize touch-none ${
                    isSelected('cue', c.id) ? 'bg-white/30 text-white' : 'bg-white/10 text-zinc-200'
                  }`}
                  style={{ left: pct(c.time), top: 1 + row * 17, borderColor: label.color }}
                >
                  {label.shortJa}
                </button>
              );
            })}
          </div>

          <div ref={headRef} className="pointer-events-none absolute top-0 bottom-0 w-0">
            <div className="absolute top-3.5 -translate-x-1/2 border-x-[5px] border-t-[7px] border-x-transparent border-t-rose-400" />
            <div className="absolute top-4 bottom-0 w-px bg-rose-400" />
          </div>

          {animation.keys.length === 0 && (
            <p className="pointer-events-none absolute inset-x-0 top-7 text-center text-[11px] text-zinc-400">
              視点を決めて「この構図を追加」を押すと、そこが開始位置になります
            </p>
          )}
        </div>
      </div>
    </section>
  );
};

const CameraSegments: React.FC<{ animation: CameraAnimation; pct: (t: number) => string }> = ({
  animation,
  pct,
}) => (
  <>
    {animation.keys.slice(0, -1).map((k, i) => {
      const next = animation.keys[i + 1];
      return (
        <div
          key={k.id}
          className={`pointer-events-none absolute top-1/2 flex h-3.5 -translate-y-1/2 items-center justify-center overflow-hidden text-[9px] text-[#f0cf94] ${
            k.path === 'cut' ? 'border-y border-dashed border-white/15' : 'bg-[#e5a93c]/25'
          }`}
          style={{ left: pct(k.time), width: pct(next.time - k.time) }}
        >
          {PATH_SHORT[k.path]}
        </div>
      );
    })}
  </>
);

const IconButton: React.FC<{
  label: string;
  pressed?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, pressed, onClick, children }) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={pressed}
    title={label}
    onClick={onClick}
    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md cursor-pointer ${
      pressed ? 'bg-[#e5a93c]/20 text-[#f3c46b]' : 'text-zinc-300 hover:bg-white/8'
    }`}
  >
    {children}
  </button>
);
