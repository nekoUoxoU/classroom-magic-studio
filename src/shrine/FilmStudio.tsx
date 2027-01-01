import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { createRoot } from 'react-dom/client';
import { ArrowDown, ArrowUp, Camera, Cloud, Copy, Crosshair, FilePlus2, Merge, Plus, Redo2, Sparkles, Sun, Trash2, Undo2, X } from 'lucide-react';
import { CameraAnimationDock } from '../components/CameraAnimationDock';
import { NumericSlider } from '../components/NumericSlider';
import { NumberField, SMALL_BUTTON } from '../components/panelControls';
import { RecordSection, aspectOf, type OutputShape } from '../components/RecordSection';
import { TouchUiContext } from '../components/useMobileLayout';
import {
  ANIMATION_MAX_SEC,
  ANIMATION_MIN_SEC,
  EASE_AMOUNT_MAX,
  EASING_LABELS,
  ORBIT_LABELS,
  PATH_LABELS,
  ZOOM_MAX,
  ZOOM_MIN,
  createAnimation,
  createKey,
  easeAmountFrom,
  easeAmountMatters,
  mergeWithNext,
  moveKeyInOrder,
  newAnimationId,
  roundTime,
  timeForNewKey,
  type CameraKey,
  type ZoomMove,
} from '../studio/cameraAnimation';
import { CLOUD_CHANGE_MAX_SEC, CLOUD_LABELS, addCloud, cloudsOf, newCloud, skyAt, type CloudCue, type CloudKind } from './clouds';
import { Film } from './film';
import { climbRoute, descendRoute } from './routes';
import { LookSection } from './LookSection';
import { lookOf, sameLook, withLook, type Look } from './look';
import type { Stage } from './stage';
import { useShrineRoutes } from './useShrineRoutes';
import '../index.css';

/** カメラ動画 of the shrine: the classroom's timeline and recorder with a panel for this place. */

const SELECT = 'w-full min-w-0 rounded-md border border-white/12 bg-[#0d1016] px-2 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-[#e5a93c]';
const ICON = 'shrink-0 rounded p-1 text-zinc-400 hover:bg-white/8 hover:text-white cursor-pointer disabled:opacity-30 disabled:pointer-events-none';

const FilmStudio: React.FC<{ stage: Stage; onClose: () => void }> = ({ stage, onClose }) => {
  const [notice, setNotice] = useState('');
  const store = useShrineRoutes(useCallback(() => setNotice('ブラウザに保存できませんでした。ページを閉じるとルートが消えます。'), []));
  const { current: animation, animations, selected, setSelected, update } = store;

  const [look, setLook] = useState(stage.look);
  useEffect(() => {
    stage.onLook = () => setLook(stage.look());
    return () => {
      stage.onLook = null;
    };
  }, [stage]);
  const saved = lookOf(animation);
  /** The look that the last call-up replaced. */
  const [replaced, setReplaced] = useState<Look | null>(null);
  const callUp = (wanted: Look | null) => {
    if (!wanted || sameLook(wanted, stage.look())) return;
    setReplaced(stage.look());
    stage.setLook(wanted);
  };
  /** Opening a route brings its look along, as in the classroom. */
  const open = (id: string) => {
    store.select(id);
    const route = animations.find((a) => a.id === id);
    if (route) callUp(lookOf(route));
  };
  const [film] = useState(() => new Film(stage));
  useEffect(() => () => film.close(), [film]);
  useEffect(() => film.setAnimation(animation), [film, animation]);

  const [shape, setShape] = useState<OutputShape>('wide');
  useEffect(() => stage.shape(aspectOf(shape)), [stage, shape]);
  useEffect(() => () => stage.shape(null), [stage]);
  const [loop, setLoop] = useState(false);
  film.loop = loop;
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => setConfirmDelete(false), [animation.id]);

  const { undo, redo } = store;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && e.target.closest('input:not([type=range]), select, textarea')) return;
      const command = e.ctrlKey || e.metaKey;
      if (command && e.code === 'KeyZ') e.shiftKey ? redo() : undo();
      else if (command && e.code === 'KeyY') redo();
      else if (!command && !e.altKey && !e.repeat && e.code === 'KeyP') film.playPause();
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [film, undo, redo]);

  // Picking something on the timeline brings its settings into view.
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (selected) panel.current?.querySelector(`[data-item="${selected.id}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selected?.id]);

  const addKey = () => {
    const time = timeForNewKey(animation, film.status().time);
    const key = createKey(stage.pose(), time);
    update((a) => ({ ...a, duration: Math.max(a.duration, time), keys: [...a.keys, key] }), true);
    setSelected({ track: 'key', id: key.id });
    // The view stays free to look for the next framing; the playhead waits on this one.
    window.setTimeout(() => {
      film.seek(time);
      film.leave();
    });
  };
  const editKey = (id: string, change: Partial<CameraKey>, ownStep = false) =>
    update((a) => ({ ...a, keys: a.keys.map((k) => (k.id === id ? { ...k, ...change } : k)) }), ownStep);
  const editZoom = (id: string, change: Partial<ZoomMove>) =>
    update((a) => ({ ...a, zooms: a.zooms.map((z) => (z.id === id ? { ...z, ...change } : z)) }));
  const show = (id: string, time: number) => {
    setSelected({ track: 'key', id });
    film.seek(time);
  };
  const addZoom = () => {
    const zoom: ZoomMove = { id: newAnimationId('zoom'), time: roundTime(film.status().time), duration: 1.5, zoom: 1.5, easing: 'auto' };
    update((a) => ({ ...a, zooms: [...a.zooms, zoom] }), true);
    setSelected({ track: 'zoom', id: zoom.id });
  };
  const clouds = cloudsOf(animation);
  const turnCloudsOn = () => look.effects.clouds || stage.setLook({ ...look, effects: { ...look.effects, clouds: true } });
  const placeCloud = (kind: CloudKind) => {
    const cloud = newCloud(kind, film.status().time);
    update((a) => addCloud(a, cloud), true);
    setSelected({ track: 'cue', id: cloud.id });
    turnCloudsOn();
  };
  const editCloud = (id: string, change: Partial<Omit<CloudCue, 'kind'>>) =>
    update((a) => ({ ...a, cues: a.cues.map((c) => (c.id === id ? { ...c, ...change } : c)) }));
  const item = (id: string) =>
    `rounded-lg border p-2.5 ${selected?.id === id ? 'border-[#e5a93c]/70 bg-[#e5a93c]/8' : 'border-white/8 bg-[#171b24]'}`;

  return (
    <>
      <div className="film-dock @container">
        <CameraAnimationDock
          store={store}
          getStatus={film.status}
          onSeek={film.seek}
          onPlayPause={film.playPause}
          onAddKey={addKey}
          onUndo={undo}
          onRedo={redo}
          loop={loop}
          onToggleLoop={() => setLoop((v) => !v)}
          keyCapture={false}
          onToggleKeyCapture={() => {}}
          onClose={onClose}
        />
        <CloudBand clouds={clouds} duration={animation.duration} />
      </div>
      <aside ref={panel} aria-label="カメラ動画" className="film-panel studio-scroll space-y-5 text-zinc-100">
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold">カメラ動画</h2>
            <button type="button" aria-label="カメラ動画を閉じる" className={ICON} onClick={onClose}>
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          {notice && <p role="status" className="text-[11px] text-rose-300">{notice}</p>}
          <div className="flex gap-1.5">
            <select aria-label="編集するルート" value={animation.id} onChange={(e) => open(e.target.value)} className={SELECT}>
              {animations.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}（{a.duration.toFixed(1)}秒）
                </option>
              ))}
            </select>
            <button type="button" className={SMALL_BUTTON} onClick={() => store.add(createAnimation(`カメラ ${animations.length + 1}`))}>
              <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
              新規
            </button>
          </div>
          <input aria-label="ルートの名前" type="text" maxLength={40} value={animation.name} onChange={(e) => update((a) => ({ ...a, name: e.target.value }))} className={SELECT} />
          <div className="grid grid-cols-2 gap-1.5">
            {([['石段をのぼる見本', climbRoute], ['梢から降りる見本', descendRoute]] as const).map(([label, make]) => (
              <button key={label} type="button" className={SMALL_BUTTON} onClick={() => store.add(make())}>
                <Sparkles className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
                {label}
              </button>
            ))}
            <button type="button" className={SMALL_BUTTON} onClick={store.duplicate}>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              複製
            </button>
            <button
              type="button"
              className={`${SMALL_BUTTON} ${confirmDelete ? 'border-rose-400/70 text-rose-200' : ''}`}
              onClick={() => (confirmDelete ? store.remove() : setConfirmDelete(true))}
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              {confirmDelete ? '本当に削除' : '削除'}
            </button>
            <button type="button" className={SMALL_BUTTON} disabled={store.undoLabel === null} onClick={undo}>
              <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
              一つ戻る Ctrl+Z
            </button>
            <button type="button" className={SMALL_BUTTON} disabled={store.redoLabel === null} onClick={redo}>
              <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
              やり直す Ctrl+Y
            </button>
          </div>
          <div className="flex items-center justify-between text-xs">
            <span>全体の長さ</span>
            <NumberField label="全体の長さ" unit="秒" value={animation.duration} min={ANIMATION_MIN_SEC} max={ANIMATION_MAX_SEC} onCommit={(duration) => update((a) => ({ ...a, duration }))} />
          </div>
        </div>

        <LookSection
          saved={saved}
          same={saved !== null && sameLook(saved, look)}
          onSave={() => {
            update((a) => withLook(a, stage.look()), true);
            setReplaced(null);
          }}
          onApply={() => callUp(saved)}
          onRemove={() => update((a) => withLook(a, null), true)}
          onRevert={
            replaced &&
            (() => {
              stage.setLook(replaced);
              setReplaced(null);
            })
          }
        />

        <div className="space-y-2 border-t border-white/10 pt-3">
          <h3 className="text-xs font-semibold">カメラの通過点</h3>
          <p className="text-[11px] leading-relaxed text-zinc-400">視点を動かして「この構図を追加」を押すと、順につながります。</p>
          {animation.keys.map((k, i) => {
            const last = i === animation.keys.length - 1;
            return (
              <div key={k.id} data-item={k.id} className={item(k.id)}>
                <div className="flex items-center gap-1">
                  <button type="button" title="この瞬間を表示" onClick={() => show(k.id, k.time)} className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-semibold cursor-pointer">
                    <Crosshair className="h-3.5 w-3.5 shrink-0 text-[#e5a93c]" aria-hidden="true" />
                    {i + 1}. {i === 0 ? '開始' : last ? '停止' : '通過'}
                  </button>
                  <NumberField label={`通過点${i + 1}の時刻`} unit="秒" value={k.time} min={0} max={ANIMATION_MAX_SEC} onCommit={(time) => editKey(k.id, { time })} />
                  <button type="button" aria-label="順番を一つ前へ" className={ICON} disabled={i === 0} onClick={() => update((a) => moveKeyInOrder(a, k.id, 'earlier'), true)}>
                    <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="順番を一つ後ろへ" className={ICON} disabled={last} onClick={() => update((a) => moveKeyInOrder(a, k.id, 'later'), true)}>
                    <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button type="button" aria-label="この通過点を削除" className={ICON} onClick={() => update((a) => ({ ...a, keys: a.keys.filter((x) => x.id !== k.id) }), true)}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <button
                  type="button"
                  className={`${SMALL_BUTTON} mt-2 w-full`}
                  onClick={() => {
                    const { position, target, fov } = createKey(stage.pose(), k.time);
                    editKey(k.id, { position, target, fov }, true);
                    setSelected({ track: 'key', id: k.id });
                  }}
                >
                  <Camera className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
                  今見えている構図に置き換える
                </button>
                {!last && (
                  <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-white/8 pt-2">
                    <Choice label="次までの動き" value={k.path} options={PATH_LABELS} onChange={(path) => editKey(k.id, { path })} />
                    {k.path !== 'cut' && <Choice label="速さ" value={k.easing} options={EASING_LABELS} onChange={(easing) => editKey(k.id, { easing })} />}
                    {k.path === 'orbit' && <Choice label="回る向き" value={k.orbitDirection} options={ORBIT_LABELS} onChange={(orbitDirection) => editKey(k.id, { orbitDirection })} />}
                    {easeAmountMatters(animation.keys, i) && (
                      <div className="col-span-2">
                        <NumericSlider
                          id={`slider-ease-${k.id}`}
                          label="イージングの度合い"
                          ends={['一定', '強い']}
                          decimals={0}
                          factor={100}
                          unit="%"
                          defaultValue={1}
                          value={k.easeAmount ?? 1}
                          min={0}
                          max={EASE_AMOUNT_MAX}
                          step={0.05}
                          onChange={(v) => editKey(k.id, { easeAmount: easeAmountFrom(v).easeAmount })}
                        />
                      </div>
                    )}
                    <button type="button" className={`${SMALL_BUTTON} col-span-2`} title="2つの通過点を、その中間の位置で1つにします" onClick={() => update((a) => mergeWithNext(a, k.id, k.path === 'cut' ? 'first' : 'middle'), true)}>
                      <Merge className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
                      次の通過点と結合
                    </button>
                  </div>
                )}
              </div>
            );
          })}
          <button type="button" onClick={addKey} className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#e5a93c] py-2 text-xs font-semibold text-zinc-950 hover:bg-[#eeb955] cursor-pointer">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            {animation.keys.length === 0 ? '今の構図を開始位置にする' : 'この構図を追加'}
          </button>
        </div>

        <div className="space-y-2 border-t border-white/10 pt-3">
          <h3 className="text-xs font-semibold">アップ・ルーズ</h3>
          {animation.zooms.map((z) => (
            <div key={z.id} data-item={z.id} className={`${item(z.id)} space-y-2`}>
              <div className="flex items-center justify-between gap-1.5">
                <NumberField label="ズームの開始時刻" unit="秒から" value={z.time} min={0} max={animation.duration} onCommit={(time) => editZoom(z.id, { time })} />
                <NumberField label="ズームにかける時間" unit="秒" value={z.duration} min={0} max={60} onCommit={(duration) => editZoom(z.id, { duration })} />
                <button type="button" aria-label="このズームを削除" className={ICON} onClick={() => update((a) => ({ ...a, zooms: a.zooms.filter((x) => x.id !== z.id) }), true)}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <NumericSlider id={`slider-zoom-${z.id}`} label="ズームの倍率" ends={['ルーズ', 'アップ']} logScale decimals={2} unit="倍" defaultValue={1.5} value={z.zoom} min={ZOOM_MIN} max={ZOOM_MAX} step={0.05} onChange={(zoom) => editZoom(z.id, { zoom })} />
              <Choice label="速さ" value={z.easing} options={EASING_LABELS} onChange={(easing) => editZoom(z.id, { easing })} />
            </div>
          ))}
          <button type="button" className={`${SMALL_BUTTON} w-full`} onClick={addZoom}>
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            再生位置にアップ / ルーズを追加
          </button>
        </div>

        <div className="space-y-2 border-t border-white/10 pt-3">
          <h3 className="text-xs font-semibold">雲間の光</h3>
          <p className="text-[11px] leading-relaxed text-zinc-400">
            {clouds.length === 0
              ? '今は雲が自動で流れています。再生位置を決めて下のボタンを押すと、その時刻に明るさが変わります。'
              : `最初は${clouds[0].kind === 'cloudDark' ? '明るい' : '暗い'}状態から始まります。すべて削除すると、自動に戻ります。`}
          </p>
          {clouds.length > 0 && !look.effects.clouds && (
            <button type="button" className={`${SMALL_BUTTON} w-full border-amber-300/60 text-amber-200`} onClick={turnCloudsOn}>
              「雲間の光」がOFFです。押すとONになります
            </button>
          )}
          {clouds.map((c) => (
            <div key={c.id} data-item={c.id} className={`${item(c.id)} space-y-2`}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  title="この瞬間を表示"
                  onClick={() => {
                    setSelected({ track: 'cue', id: c.id });
                    film.seek(c.time);
                  }}
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-semibold cursor-pointer"
                >
                  {c.kind === 'cloudDark' ? <Cloud className="h-3.5 w-3.5 shrink-0 text-[#8fa6d8]" aria-hidden="true" /> : <Sun className="h-3.5 w-3.5 shrink-0 text-[#ffe08a]" aria-hidden="true" />}
                  {CLOUD_LABELS[c.kind]}
                </button>
                <NumberField label={`${CLOUD_LABELS[c.kind]}時刻`} unit="秒から" value={c.time} min={0} max={animation.duration} onCommit={(time) => editCloud(c.id, { time })} />
                <button type="button" aria-label="この明暗の変化を削除" className={ICON} onClick={() => update((a) => ({ ...a, cues: a.cues.filter((x) => x.id !== c.id) }), true)}>
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span>変わるのにかける時間</span>
                <NumberField label="変わるのにかける時間" unit="秒" value={c.duration} min={0} max={CLOUD_CHANGE_MAX_SEC} onCommit={(duration) => editCloud(c.id, { duration })} />
              </div>
            </div>
          ))}
          <div className="grid grid-cols-2 gap-1.5">
            <button type="button" className={SMALL_BUTTON} onClick={() => placeCloud('cloudDark')}>
              <Cloud className="h-3.5 w-3.5 text-[#8fa6d8]" aria-hidden="true" />
              ここで暗くする
            </button>
            <button type="button" className={SMALL_BUTTON} onClick={() => placeCloud('cloudBright')}>
              <Sun className="h-3.5 w-3.5 text-[#ffe08a]" aria-hidden="true" />
              ここで明るくする
            </button>
          </div>
        </div>

        <p className="text-[11px] leading-relaxed text-zinc-400">時間帯・演出・シネマカメラは、画面のボタンで選んだものがそのまま録画に入ります。</p>
        <RecordSection
          name={animation.name}
          durationSec={animation.duration}
          canRecord={animation.keys.length > 0}
          shape={shape}
          onChangeShape={setShape}
          onRecord={(options, onProgress) => film.record(options, onProgress)}
          onCancel={film.cancelRecording}
        />
      </aside>
    </>
  );
};

/** A strip along the timeline that shows when it is dark and when it is bright. */
function CloudBand({ clouds, duration }: { clouds: CloudCue[]; duration: number }) {
  const [timeline, setTimeline] = useState<HTMLElement | null>(null);
  useEffect(() => setTimeline(document.getElementById('animation-timeline')), []);
  if (!timeline || clouds.length === 0) return null;
  const stops = Array.from({ length: 121 }, (_, i) => {
    const { from, to, progress } = skyAt(clouds, (i / 120) * duration)!;
    const light = Math.round((from + (to - from) * progress) * 100);
    return `color-mix(in srgb, #ffe08a ${light}%, #2c3a5c) ${(i / 1.2).toFixed(2)}%`;
  });
  return createPortal(
    <div className="pointer-events-none absolute inset-x-0 h-1 rounded-sm" style={{ top: 122, background: `linear-gradient(90deg, ${stops.join(',')})` }} />,
    timeline,
  );
}

function Choice<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: Record<T, string>; onChange: (value: T) => void }) {
  return (
    <label className="block min-w-0 text-[10px] text-zinc-400">
      {label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)} className={`${SELECT} mt-1 px-1.5 text-[11px]`}>
        {(Object.keys(options) as T[]).map((id) => (
          <option key={id} value={id}>
            {options[id]}
          </option>
        ))}
      </select>
    </label>
  );
}

/** Opens the studio in `host`; gives back what closes it. */
export function openFilmStudio(host: HTMLElement, stage: Stage, onClose: () => void): () => void {
  const root = createRoot(host);
  root.render(
    <TouchUiContext.Provider value={window.matchMedia('(pointer: coarse)').matches}>
      <FilmStudio stage={stage} onClose={onClose} />
    </TouchUiContext.Provider>,
  );
  return () => root.unmount();
}
