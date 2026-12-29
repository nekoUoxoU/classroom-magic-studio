import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useTouchUi } from './useMobileLayout';
import { Keyboard, Pause, Play, Plus, Redo2, Repeat, SkipBack, Undo2, X } from 'lucide-react';
import {
  ANIMATION_MAX_SEC,
  CUE_LABELS,
  KEY_MIN_GAP_SEC,
  type CameraAnimation,
  type CameraPathKind,
} from '../studio/cameraAnimation';
import { setSecondsToNext, shiftItems, type TrackItem } from '../studio/timelineEdit';
import { NumberField, SMALL_BUTTON } from './panelControls';
import type { CameraAnimationsStore } from './useCameraAnimations';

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
  onUndo: () => void;
  onRedo: () => void;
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

/** A press that moves less than this is a click (px). */
const CLICK_PX = 4;
/** Height of the row with the seconds, where dragging moves the playhead (px). */
const RULER_PX = 20;

/** Timeline under the view: playhead, camera keys, zoom moves and cues, all in seconds. */
export const CameraAnimationDock: React.FC<DockProps> = ({
  store,
  getStatus,
  onSeek,
  onPlayPause,
  onAddKey,
  onUndo,
  onRedo,
  loop,
  onToggleLoop,
  keyCapture,
  onToggleKeyCapture,
  onClose,
}) => {
  const { current: animation, selected, setSelected, update } = store;
  /** On a phone the view can be narrower than the window: what is left out follows the view. */
  const touch = useTouchUi();
  /** While several things are dragged, the scale stays even if the route gets longer. */
  const [heldScale, setHeldScale] = useState<number | null>(null);
  const duration = heldScale ?? animation.duration;
  /** Several things chosen together; a single one is `selected`. */
  const [picked, setPicked] = useState<TrackItem[]>([]);
  /** The frame being drawn around things (px in the timeline). */
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  /** The key whose seconds to the next one are being edited. */
  const [gapOf, setGapOf] = useState<string | null>(null);
  useEffect(() => {
    if (selected) setPicked([]);
  }, [selected]);
  useEffect(() => {
    setPicked([]);
    setGapOf(null);
  }, [animation.id]);
  const busy = picked.length > 0 || gapOf !== null;
  useEffect(() => {
    if (!busy) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setPicked([]);
      setGapOf(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy]);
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

  const choose = (items: TrackItem[]) => {
    setSelected(items.length === 1 ? items[0] : null);
    setPicked(items.length > 1 ? items : []);
  };
  const chosen = picked.length > 0 ? picked : selected ? [selected] : [];
  const has = (items: TrackItem[], id: string) => items.some((x) => x.id === id);

  /** On the seconds: moves the playhead. Below: a frame around things, or a plain click. */
  const pressRef = useRef<
    { mode: 'scrub' } | { mode: 'frame'; x: number; y: number; gap: string | null; keep: TrackItem[]; moved: boolean } | null
  >(null);
  const press = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    // The seconds field gives up the focus, and so takes over what was typed.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    e.currentTarget.setPointerCapture(e.pointerId);
    setGapOf(null);
    const r = e.currentTarget.getBoundingClientRect();
    if (e.clientY - r.top < RULER_PX) {
      pressRef.current = { mode: 'scrub' };
      seekRef.current = timeAt(e.clientX);
      return;
    }
    const segment = (e.target as HTMLElement).closest<HTMLElement>('[data-gap]');
    pressRef.current = {
      mode: 'frame',
      x: e.clientX - r.left,
      y: e.clientY - r.top,
      gap: segment?.dataset.gap ?? null,
      keep: e.shiftKey ? chosen : [],
      moved: false,
    };
  };
  const pressMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pressRef.current;
    if (!p) return;
    if (p.mode === 'scrub') {
      seekRef.current = timeAt(e.clientX);
      return;
    }
    const area = e.currentTarget;
    const r = area.getBoundingClientRect();
    const [x, y] = [e.clientX - r.left, e.clientY - r.top];
    if (!p.moved && Math.hypot(x - p.x, y - p.y) < CLICK_PX) return;
    p.moved = true;
    const next = {
      x0: Math.max(0, Math.min(x, p.x)),
      y0: Math.max(0, Math.min(y, p.y)),
      x1: Math.min(r.width, Math.max(x, p.x)),
      y1: Math.min(r.height, Math.max(y, p.y)),
    };
    setBox(next);
    const inside = [...area.querySelectorAll<HTMLElement>('[data-track]')].filter((el) => {
      const b = el.getBoundingClientRect();
      return (
        b.right - r.left >= next.x0 && b.left - r.left <= next.x1 && b.bottom - r.top >= next.y0 && b.top - r.top <= next.y1
      );
    });
    const found = inside.map((el) => ({ track: el.dataset.track, id: el.dataset.id }) as TrackItem);
    choose([...p.keep, ...found.filter((f) => !has(p.keep, f.id))]);
  };
  const pressEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = pressRef.current;
    pressRef.current = null;
    setBox(null);
    if (p?.mode !== 'frame' || p.moved || e.type === 'pointercancel') return;
    setPicked([]);
    if (p.gap) setGapOf(p.gap);
    else seekRef.current = timeAt(e.clientX);
  };

  const dragRef = useRef<{
    item: TrackItem;
    grab: number;
    resize: boolean;
    moved: boolean;
    /** Several things move together: what they are, and the route and place it began with. */
    group: { items: TrackItem[]; route: CameraAnimation; x: number; time: number } | null;
  } | null>(null);
  const startDrag = (e: React.PointerEvent, item: TrackItem, time: number, resize = false) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    setGapOf(null);
    if ((e.shiftKey || e.ctrlKey || e.metaKey) && !resize) {
      choose(has(chosen, item.id) ? chosen.filter((x) => x.id !== item.id) : [...chosen, item]);
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const group =
      !resize && has(picked, item.id) ? { items: picked, route: animation, x: e.clientX, time } : null;
    dragRef.current = { item, grab: timeAt(e.clientX) - time, resize, moved: false, group };
    if (group) setHeldScale(duration);
    else setSelected(item);
  };
  const drag = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    e.stopPropagation();
    if (d.group) {
      const { items, route, x, time } = d.group;
      if (!d.moved && Math.abs(e.clientX - x) < CLICK_PX) return;
      d.moved = true;
      const width = areaRef.current?.clientWidth || 1;
      const to = snap(time + ((e.clientX - x) / width) * duration, e.altKey);
      update(() => shiftItems(route, items, to - time));
      return;
    }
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
    setHeldScale(null);
    if (d.moved) return;
    seekRef.current = time; // a plain click shows that moment
    setSelected(d.item);
  };
  const dragProps = (item: TrackItem, time: number) => ({
    'data-track': item.track,
    'data-id': item.id,
    onPointerDown: (e: React.PointerEvent) => startDrag(e, item, time),
    onPointerMove: drag,
    onPointerUp: (e: React.PointerEvent) => endDrag(e, time),
    onPointerCancel: () => {
      dragRef.current = null;
      setHeldScale(null);
    },
  });

  const pct = (t: number) => `${(t / duration) * 100}%`;
  const isSelected = (id: string) => has(chosen, id);
  const count = picked.filter((x) =>
    [...animation.keys, ...animation.zooms, ...animation.cues].some((y) => y.id === x.id),
  ).length;
  const step = labelStep(duration);
  const seconds = Array.from({ length: Math.floor(duration) + 1 }, (_, i) => i);

  return (
    <section
      aria-label="カメラアニメーションのタイムライン"
      className="absolute inset-x-0 bottom-0 z-10 flex flex-col overflow-x-clip border-t border-white/10 bg-[#10131a] px-3 pb-2 pt-1.5 select-none"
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
        <span className={touch ? 'hidden @min-[560px]:block' : 'hidden sm:block'}>
          <IconButton label="くり返し再生" pressed={loop} onClick={onToggleLoop}>
            <Repeat className="h-4 w-4" aria-hidden="true" />
          </IconButton>
        </span>
        <div className="ml-1 whitespace-nowrap font-mono-tabular text-xs text-zinc-400">
          <span ref={timeRef} id="animation-time" className="text-sm font-semibold text-zinc-100">
            0.00
          </span>{' '}
          <span className={touch ? 'hidden @min-[560px]:inline' : undefined}>
            / {animation.duration.toFixed(1)} 秒
          </span>
        </div>
        {count > 1 && (
          <button
            type="button"
            title="選んだものをドラッグすると、まとめて動きます（Escで解除）"
            onClick={() => setPicked([])}
            className={`${SMALL_BUTTON} ml-2`}
          >
            {count}個<span className={touch ? 'hidden @min-[560px]:inline' : undefined}>を選択中</span>
            <X className="h-3 w-3" aria-label="選択を解除" />
          </button>
        )}
        <div className="flex-1" />
        {/* Without a keyboard there is no Ctrl+Z, so touch screens get buttons. */}
        {touch && (
          <>
            <IconButton
              label={store.undoLabel ? `一つ戻る（${store.undoLabel}）` : '一つ戻る'}
              disabled={store.undoLabel === null}
              onClick={onUndo}
            >
              <Undo2 className="h-5 w-5" aria-hidden="true" />
            </IconButton>
            <IconButton
              label={store.redoLabel ? `やり直す（${store.redoLabel}）` : 'やり直す'}
              disabled={store.redoLabel === null}
              onClick={onRedo}
            >
              <Redo2 className="h-5 w-5" aria-hidden="true" />
            </IconButton>
          </>
        )}
        <button
          type="button"
          onClick={onToggleKeyCapture}
          aria-pressed={keyCapture}
          aria-label="キーで演出を打ち込む"
          title="オンの間は、再生しながら Space・Enter・K・L・M を押した瞬間に、その演出がタイムラインに入ります"
          className={`${touch ? 'hidden @min-[560px]:flex' : 'hidden sm:flex'} h-8 items-center gap-1.5 rounded-md border px-2.5 text-xs whitespace-nowrap cursor-pointer ${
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
          className={`${touch && count > 1 ? 'hidden @min-[560px]:flex' : 'flex'} h-8 shrink-0 items-center gap-1 rounded-md border border-[#e5a93c]/60 bg-[#e5a93c]/14 px-2.5 text-xs font-semibold text-[#f3c46b] hover:bg-[#e5a93c]/25 whitespace-nowrap cursor-pointer`}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>
            <span className={touch ? 'hidden @min-[560px]:inline' : undefined}>この構図を</span>追加
          </span>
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
          onPointerDown={press}
          onPointerMove={pressMove}
          onPointerUp={pressEnd}
          onPointerCancel={pressEnd}
          className="relative mr-3 min-w-0 flex-1 cursor-pointer touch-none"
        >
          <div
            className="absolute inset-x-0 top-0 cursor-ew-resize"
            style={{ height: RULER_PX }}
            title="ドラッグで再生位置を動かす"
          />
          {seconds.map((s) => (
            <React.Fragment key={s}>
              <div
                className={`absolute top-5 bottom-0 w-px ${s % step === 0 ? 'bg-white/12' : 'bg-white/5'}`}
                style={{ left: pct(s) }}
              />
              {s % step === 0 && (
                <span
                  className="pointer-events-none absolute top-0 -translate-x-1/2 font-mono-tabular text-[10px] text-zinc-500"
                  style={{ left: pct(s) }}
                >
                  {s}
                </span>
              )}
            </React.Fragment>
          ))}

          <div className="absolute inset-x-0 top-5 h-9">
            <CameraSegments animation={animation} pct={pct} open={gapOf} onOpen={setGapOf} />
            {animation.keys.map((k, i) => (
              <button
                key={k.id}
                type="button"
                data-key-index={i}
                aria-label={`カメラ ${i + 1}（${k.time.toFixed(1)}秒）`}
                title={`カメラ ${i + 1} · ${k.time.toFixed(1)}秒（ドラッグで時刻を変更）`}
                {...dragProps({ track: 'key', id: k.id }, k.time)}
                className={`absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 timeline-key rotate-45 rounded-[3px] border cursor-ew-resize touch-none ${
                  isSelected(k.id)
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
                  isSelected(z.id)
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
                  className={`timeline-cue absolute flex h-4 items-center rounded-r border-l-2 px-1 text-[10px] leading-none whitespace-nowrap cursor-ew-resize touch-none ${
                    isSelected(c.id) ? 'bg-white/30 text-white' : 'bg-white/10 text-zinc-200'
                  }`}
                  style={{ left: pct(c.time), top: 1 + row * 17, borderColor: label.color }}
                >
                  {label.shortJa}
                </button>
              );
            })}
          </div>

          {box && (
            <div
              className="pointer-events-none absolute rounded-sm border border-[#e5a93c] bg-[#e5a93c]/15"
              style={{ left: box.x0, top: box.y0, width: box.x1 - box.x0, height: box.y1 - box.y0 }}
            />
          )}
          <GapEditor animation={animation} keyId={gapOf} pct={pct} update={update} onClose={() => setGapOf(null)} />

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

/** Seconds between two camera keys, above the stretch that was clicked. */
const GapEditor: React.FC<{
  animation: CameraAnimation;
  keyId: string | null;
  pct: (t: number) => string;
  update: CameraAnimationsStore['update'];
  onClose: () => void;
}> = ({ animation, keyId, pct, update, onClose }) => {
  const [withEffects, setWithEffects] = useState(true);
  const i = animation.keys.findIndex((k) => k.id === keyId);
  const next = animation.keys[i + 1];
  if (i < 0 || !next) return null;
  const { id, time } = animation.keys[i];
  const seconds = Math.round((next.time - time) * 100) / 100;
  const max = Math.round((seconds + ANIMATION_MAX_SEC - animation.duration) * 100) / 100;
  const set = (value: number) => update((a) => setSecondsToNext(a, id, value, withEffects), true);
  return (
    <div
      role="dialog"
      aria-label={`${i + 1}から${i + 2}までの秒数`}
      onPointerDown={(e) => e.stopPropagation()}
      className="absolute z-20 w-60 -translate-x-1/2 cursor-default space-y-2 rounded-lg border border-[#e5a93c]/60 bg-[#171b24] p-2.5 shadow-xl"
      style={{
        left: `clamp(7rem, ${pct((time + next.time) / 2)}, calc(100% - 7rem))`,
        bottom: `calc(100% - ${RULER_PX}px)`,
      }}
    >
      <div className="flex items-center justify-between text-xs font-semibold text-zinc-100">
        {i + 1} → {i + 2} の秒数
        <button type="button" aria-label="閉じる" onClick={onClose} className="rounded p-0.5 text-zinc-400 hover:text-white cursor-pointer">
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
      <div className="flex items-center justify-between gap-1.5">
        <button type="button" className={SMALL_BUTTON} disabled={seconds <= KEY_MIN_GAP_SEC} onClick={() => set(seconds - 0.5)}>
          −0.5
        </button>
        <NumberField
          key={id}
          autoFocus
          label={`${i + 1}から${i + 2}までの秒数の数値`}
          unit="秒"
          value={seconds}
          min={KEY_MIN_GAP_SEC}
          max={max}
          onCommit={set}
        />
        <button type="button" className={SMALL_BUTTON} disabled={seconds >= max} onClick={() => set(seconds + 0.5)}>
          +0.5
        </button>
      </div>
      <label className="flex items-center gap-1.5 text-[11px] text-zinc-300 cursor-pointer">
        <input
          type="checkbox"
          checked={withEffects}
          onChange={(e) => setWithEffects(e.target.checked)}
          className="accent-[#e5a93c]"
        />
        アップと演出も一緒にずらす
      </label>
    </div>
  );
};

const CameraSegments: React.FC<{
  animation: CameraAnimation;
  pct: (t: number) => string;
  open: string | null;
  onOpen: (keyId: string) => void;
}> = ({ animation, pct, open, onOpen }) => (
  <>
    {animation.keys.slice(0, -1).map((k, i) => {
      const next = animation.keys[i + 1];
      const seconds = (next.time - k.time).toFixed(1);
      return (
        <button
          key={k.id}
          type="button"
          data-gap={k.id}
          aria-label={`${i + 1}から${i + 2}まで ${seconds}秒（押して変更）`}
          title={`${seconds}秒（押して秒数を変更）`}
          // With the mouse, the timeline tells a click from a frame being drawn.
          onClick={(e) => e.detail === 0 && onOpen(k.id)}
          className={`absolute top-1/2 flex h-5 -translate-y-1/2 items-center justify-center overflow-hidden whitespace-nowrap text-[9px] text-[#f0cf94] cursor-pointer ${
            k.path === 'cut' ? 'border-y border-dashed border-white/15' : 'bg-[#e5a93c]/25'
          } ${open === k.id ? 'ring-1 ring-[#e5a93c] ring-inset' : 'hover:bg-[#e5a93c]/40'}`}
          style={{ left: pct(k.time), width: pct(next.time - k.time) }}
        >
          {PATH_SHORT[k.path]} {seconds}秒
        </button>
      );
    })}
  </>
);

const IconButton: React.FC<{
  label: string;
  pressed?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, pressed, disabled, onClick, children }) => (
  <button
    type="button"
    aria-label={label}
    aria-pressed={pressed}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-md cursor-pointer disabled:cursor-not-allowed disabled:opacity-35 ${
      pressed ? 'bg-[#e5a93c]/20 text-[#f3c46b]' : 'text-zinc-300 hover:bg-white/8'
    }`}
  >
    {children}
  </button>
);
