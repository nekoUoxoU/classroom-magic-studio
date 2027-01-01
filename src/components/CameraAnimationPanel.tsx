import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Copy,
  Crosshair,
  FilePlus2,
  GripVertical,
  Merge,
  Move3d,
  Plus,
  Redo2,
  Sparkles,
  Trash2,
  Undo2,
} from 'lucide-react';
import {
  ANIMATION_MAX_SEC,
  ANIMATION_MIN_SEC,
  CUE_KINDS,
  CUE_LABELS,
  EASE_AMOUNT_MAX,
  NEW_ANIMATION_SEC,
  EASING_LABELS,
  ORBIT_LABELS,
  PATH_LABELS,
  ZOOM_MAX,
  ZOOM_MIN,
  createAnimation,
  easeAmountFrom,
  easeAmountMatters,
  mergeWithNext,
  moveKeyInOrder,
  newAnimationId,
  reframeKey,
  roundTime,
  samplePath,
  type AnimationCue,
  type CameraAnimation,
  type CameraEasing,
  type CameraKey,
  type CameraPathKind,
  type CueKind,
  type KeyFraming,
  type MergePlace,
  type OrbitDirection,
  type Vec3,
} from '../studio/cameraAnimation';
import { CLASSROOM_DESK_COLUMNS, CLASSROOM_DESK_ROWS, RITUAL_DESK_POS } from '../studio/presets';
import type { AnimationStatus } from './CameraAnimationDock';
import { CameraKeyEditor } from './CameraKeyEditor';
import { NumericSlider } from './NumericSlider';
import { NumberField, SMALL_BUTTON } from './panelControls';
import { RouteStartSection } from './RouteStartSection';
import { RouteTransfer } from './RouteTransfer';
import { RecordSection, type RecordSectionProps } from './RecordSection';
import { sanitizeSparkLife, sanitizeSparkSpeed } from '../studio/magicSparks';
import { sparkSettingsOf } from '../studio/sparkSettings';
import type { MagicSettings } from '../studio/types';
import { SparkCueSettings } from './SparkCueSettings';
import type { CameraAnimationsStore } from './useCameraAnimations';

interface PanelProps {
  store: CameraAnimationsStore;
  getStatus: () => AnimationStatus;
  onSeek: (time: number) => void;
  onAddKey: () => void;
  onOverwriteKey: (id: string) => void;
  /** The magic circle (m). */
  circle: Vec3;
  onAddSample: () => void;
  /** Settings of the magic tab. */
  magic: MagicSettings;
  /** The AI chat and the automatic timing. */
  ai: React.ReactNode;
  scene: React.ReactNode;
  record: RecordSectionProps;
}

/** Magnification of a newly added zoom. */
const NEW_ZOOM = 1.5;
/** At the usual speed and life: how long after its start a burst shows best (s), and by when it is over. */
const BURST_SHOWS_SEC = 0.6;
const BURST_LASTS_SEC = 3.5;
/** How long a newly added zoom takes (s). */
const NEW_ZOOM_SEC = 1.5;

const SELECT =
  'w-full min-w-0 rounded-md border border-white/12 bg-[#0d1016] px-2 py-1.5 text-xs text-zinc-100 focus:outline-none focus:border-[#e5a93c]';

/** Settings of the camera animation: routes, framings, アップ/ルーズ, cues, start and recording. */
export const CameraAnimationPanel: React.FC<PanelProps> = ({
  store,
  getStatus,
  onSeek,
  onAddKey,
  onOverwriteKey,
  circle,
  onAddSample,
  magic,
  ai,
  scene,
  record,
}) => {
  const { animations, current: animation, selected, setSelected, update } = store;
  const [confirmDelete, setConfirmDelete] = useState(false);
  useEffect(() => setConfirmDelete(false), [animation.id]);

  // Picking something on the timeline brings its settings into view.
  const listRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selected) return;
    listRef.current
      ?.querySelector(`[data-item="${selected.id}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selected?.id]);

  const editKey = (id: string, patch: Partial<CameraKey>) =>
    update((a) => ({ ...a, keys: a.keys.map((k) => (k.id === id ? { ...k, ...patch } : k)) }));

  const [editingKey, setEditingKey] = useState<string | null>(null);
  const openKey = (id: string, scrollToIt: boolean) => {
    const k = animation.keys.find((x) => x.id === id);
    if (!k) return;
    if (scrollToIt) setSelected({ track: 'key', id });
    setEditingKey(id);
    onSeek(k.time);
  };
  /** Changes a framing with its moment on screen, so the picture shows the change. */
  const reframe = (id: string, change: Partial<KeyFraming>) => {
    const k = animation.keys.find((x) => x.id === id);
    if (!k) return;
    const status = getStatus();
    if (!status.active || status.playing || Math.abs(status.time - k.time) > 0.005) onSeek(k.time);
    update((a) => reframeKey(a, id, change));
  };

  const [draggedKey, setDraggedKey] = useState<string | null>(null);
  const [dropOn, setDropOn] = useState<string | null>(null);
  const reorder = (id: string, place: Parameters<typeof moveKeyInOrder>[2]) => {
    const moved = moveKeyInOrder(animation, id, place);
    if (moved === animation) return;
    update(() => moved, true);
    setSelected({ track: 'key', id });
  };
  /** The key whose merging with the next one is being chosen. */
  const [merging, setMerging] = useState<string | null>(null);
  const merge = (id: string, place: MergePlace) => {
    const merged = mergeWithNext(animation, id, place);
    update(() => merged, true);
    setMerging(null);
    setEditingKey(null);
    setSelected({ track: 'key', id });
  };
  const endDrag = () => {
    setDraggedKey(null);
    setDropOn(null);
  };

  const addZoom = () => {
    const id = newAnimationId('zoom');
    const time = roundTime(getStatus().time);
    update((a) => ({ ...a, zooms: [...a.zooms, { id, time, duration: NEW_ZOOM_SEC, zoom: NEW_ZOOM, easing: 'auto' }] }));
    setSelected({ track: 'zoom', id });
  };
  const addCue = (kind: CueKind) => {
    const id = newAnimationId('cue');
    const time = roundTime(getStatus().time);
    update((a) => ({ ...a, cues: [...a.cues, { id, time, kind }] }));
    setSelected({ track: 'cue', id });
  };
  const bursts = animation.cues.filter((c) => c.kind === 'magicFlash');
  const [openBurst, setOpenBurst] = useState<string | null>(null);
  const burstBefore = (c: AnimationCue) => {
    const before = bursts[bursts.indexOf(c) - 1];
    return before ? (before.sparks ?? sparkSettingsOf(magic)) : null;
  };
  /** Puts a burst on screen, so that a change of its settings can be seen. */
  const showBurst = (c: AnimationCue) => {
    const status = getStatus();
    const { sparkSpeed, sparkLife } = c.sparks ?? magic;
    const speed = sanitizeSparkSpeed(sparkSpeed) / sanitizeSparkLife(sparkLife);
    const since = (status.time - c.time) * speed;
    if (status.playing || (status.active && since > 0.1 && since < BURST_LASTS_SEC)) return;
    onSeek(Math.min(animation.duration, c.time + BURST_SHOWS_SEC / speed));
  };
  const itemClass = (id: string) =>
    `rounded-lg border p-2.5 ${
      selected?.id === id ? 'border-[#e5a93c]/70 bg-[#e5a93c]/8' : 'border-white/8 bg-[#171b24]'
    }`;

  return (
    <section className="space-y-5" ref={listRef}>
      <div className="space-y-2">
        <Heading>カメラルート（自動で保存されます）</Heading>
        <div className="flex gap-1.5">
          <select
            aria-label="編集するルート"
            value={animation.id}
            onChange={(e) => store.select(e.target.value)}
            className={SELECT}
          >
            {animations.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}（{a.duration.toFixed(1)}秒）
              </option>
            ))}
          </select>
          <button
            type="button"
            className={SMALL_BUTTON}
            onClick={() => store.add(createAnimation(`カメラ ${animations.length + 1}`))}
          >
            <FilePlus2 className="h-3.5 w-3.5" aria-hidden="true" />
            新規
          </button>
        </div>
        <input
          aria-label="ルートの名前"
          type="text"
          maxLength={40}
          value={animation.name}
          onChange={(e) => update((a) => ({ ...a, name: e.target.value }))}
          className={SELECT}
        />
        <div className="grid grid-cols-3 gap-1.5">
          <button type="button" className={SMALL_BUTTON} onClick={onAddSample}>
            <Sparkles className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
            見本を作る
          </button>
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
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            className={SMALL_BUTTON}
            disabled={store.undoLabel === null}
            title={store.undoLabel ? `${store.undoLabel}を元に戻す（Ctrl+Z）` : undefined}
            onClick={store.undo}
          >
            <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
            一つ戻る Ctrl+Z
          </button>
          <button
            type="button"
            className={SMALL_BUTTON}
            disabled={store.redoLabel === null}
            title={store.redoLabel ? `${store.redoLabel}をやり直す（Ctrl+Y）` : undefined}
            onClick={store.redo}
          >
            <Redo2 className="h-3.5 w-3.5" aria-hidden="true" />
            やり直す Ctrl+Y
          </button>
        </div>
        {scene}
        <RouteTransfer store={store} />
        <div className="flex items-center justify-between gap-2 text-xs text-zinc-200">
          <span>全体の長さ</span>
          <NumberField
            label="全体の長さ"
            unit="秒"
            defaultValue={NEW_ANIMATION_SEC}
            value={animation.duration}
            min={ANIMATION_MIN_SEC}
            max={ANIMATION_MAX_SEC}
            onCommit={(duration) => update((a) => ({ ...a, duration }))}
          />
        </div>
        <RouteStartSection
          animation={animation}
          onChange={(field, choice) => {
            update((a) => ({ ...a, start: { ...a.start, [field]: choice } }), true);
            onSeek(0); // shows what the video begins with
          }}
        />
      </div>

      {ai}

      <div className="space-y-2 border-t border-white/10 pt-3">
        <Heading>上から見たルート</Heading>
        <RouteMap
          animation={animation}
          getStatus={getStatus}
          editing={editingKey}
          onPick={(id) => openKey(id, false)}
          onReframe={reframe}
        />
        <p className="text-[11px] leading-relaxed text-zinc-400">
          番号の点をドラッグすると、カメラの位置が動きます。＋は、選んだ点のカメラが見ている場所です。
        </p>
      </div>

      <div className="space-y-2 border-t border-white/10 pt-3">
        <Heading>カメラの通過点</Heading>
        <p className="text-[11px] leading-relaxed text-zinc-400">
          最初が開始位置、最後が停止位置です。視点を動かして追加するだけでつながります。順番は、矢印か左端のつまみのドラッグで入れ替えられます。
        </p>
        {animation.keys.map((k, i) => {
          const last = i === animation.keys.length - 1;
          return (
            <div
              key={k.id}
              data-item={k.id}
              className={`${itemClass(k.id)} ${draggedKey === k.id ? 'opacity-50' : ''} ${
                dropOn === k.id && draggedKey !== k.id ? 'outline-2 outline-[#e5a93c]' : ''
              }`}
              onDragOver={(e) => {
                if (!draggedKey) return;
                e.preventDefault();
                setDropOn(k.id);
              }}
              onDrop={(e) => {
                if (!draggedKey) return;
                e.preventDefault();
                reorder(draggedKey, { placeOf: k.id });
                endDrag();
              }}
            >
              <div className="flex items-center gap-1">
                <span
                  draggable
                  title="ドラッグして順番を入れ替え"
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = 'move';
                    e.dataTransfer.setData('text/plain', k.id);
                    setDraggedKey(k.id);
                  }}
                  onDragEnd={endDrag}
                  className="-ml-1 shrink-0 cursor-grab text-zinc-500 hover:text-zinc-200"
                >
                  <GripVertical className="h-4 w-4" aria-hidden="true" />
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setSelected({ track: 'key', id: k.id });
                    onSeek(k.time);
                  }}
                  title="この瞬間を表示"
                  className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-xs font-semibold text-zinc-100 cursor-pointer"
                >
                  <Crosshair className="h-3.5 w-3.5 shrink-0 text-[#e5a93c]" aria-hidden="true" />
                  {i + 1}. {i === 0 ? '開始' : last ? '停止' : '通過'}
                </button>
                <NumberField
                  label={`通過点${i + 1}の時刻`}
                  unit="秒"
                  value={k.time}
                  min={0}
                  max={ANIMATION_MAX_SEC}
                  onCommit={(time) => editKey(k.id, { time })}
                />
                <RowButton label="順番を一つ前へ" disabled={i === 0} onClick={() => reorder(k.id, 'earlier')}>
                  <ArrowUp className="h-3.5 w-3.5" aria-hidden="true" />
                </RowButton>
                <RowButton label="順番を一つ後ろへ" disabled={last} onClick={() => reorder(k.id, 'later')}>
                  <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                </RowButton>
                <RowButton
                  label="この通過点を削除"
                  onClick={() => update((a) => ({ ...a, keys: a.keys.filter((x) => x.id !== k.id) }))}
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </RowButton>
              </div>
              {editingKey === k.id ? (
                <CameraKeyEditor
                  cameraKey={k}
                  circle={circle}
                  onChange={(change) => reframe(k.id, change)}
                  onUseView={() => onOverwriteKey(k.id)}
                  onDone={() => setEditingKey(null)}
                />
              ) : (
                <button type="button" className={`${SMALL_BUTTON} mt-2 w-full`} onClick={() => openKey(k.id, true)}>
                  <Move3d className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
                  カメラの位置を編集
                </button>
              )}
              {!last && (
                <div className="mt-2 grid grid-cols-2 gap-1.5 border-t border-white/8 pt-2">
                  <Choice<CameraPathKind>
                    label="次までの動き"
                    value={k.path}
                    options={PATH_LABELS}
                    onChange={(path) => editKey(k.id, { path })}
                  />
                  {k.path !== 'cut' && (
                    <Choice<CameraEasing>
                      label="速さ"
                      value={k.easing}
                      options={EASING_LABELS}
                      onChange={(easing) => editKey(k.id, { easing })}
                    />
                  )}
                  {easeAmountMatters(animation.keys, i) && (
                    <EaseAmount
                      id={k.id}
                      value={k.easeAmount}
                      onChange={(easeAmount) => editKey(k.id, { easeAmount })}
                    />
                  )}
                  {k.path === 'orbit' && (
                    <Choice<OrbitDirection>
                      label="回る向き"
                      value={k.orbitDirection}
                      options={ORBIT_LABELS}
                      onChange={(orbitDirection) => editKey(k.id, { orbitDirection })}
                    />
                  )}
                  <button
                    type="button"
                    aria-expanded={merging === k.id}
                    className={`${SMALL_BUTTON} col-span-2`}
                    onClick={() => setMerging(merging === k.id ? null : k.id)}
                  >
                    <Merge className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
                    次の通過点と結合
                  </button>
                  {merging === k.id && (
                    <div className="col-span-2 space-y-1">
                      <p className="text-[10px] text-zinc-400">1つにまとめたあとの、カメラの位置</p>
                      <div className="grid grid-cols-3 gap-1.5">
                        <button type="button" className={SMALL_BUTTON} onClick={() => merge(k.id, 'first')}>
                          {i + 1}の位置
                        </button>
                        <button
                          type="button"
                          className={SMALL_BUTTON}
                          disabled={k.path === 'cut'}
                          title={k.path === 'cut' ? 'カットの間には中間がありません' : '軌道の上の、ちょうど中間の時刻の位置'}
                          onClick={() => merge(k.id, 'middle')}
                        >
                          中間
                        </button>
                        <button type="button" className={SMALL_BUTTON} onClick={() => merge(k.id, 'second')}>
                          {i + 2}の位置
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
        <button
          type="button"
          onClick={onAddKey}
          className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#e5a93c] py-2 text-xs font-semibold text-zinc-950 hover:bg-[#eeb955] cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          {animation.keys.length === 0 ? '今の構図を開始位置にする' : 'この構図を追加'}
        </button>
      </div>

      <div className="space-y-2 border-t border-white/10 pt-3">
        <Heading>アップ・ルーズ</Heading>
        {animation.zooms.map((z) => (
          <div key={z.id} data-item={z.id} className={itemClass(z.id)}>
            <div className="flex items-center gap-1.5">
              <span className="flex-1 text-xs font-semibold text-zinc-100">
                {z.zoom > 1.005 ? 'アップ' : z.zoom < 0.995 ? 'ルーズ' : '等倍に戻す'}
              </span>
              <NumberField
                label="ズームの開始時刻"
                unit="秒から"
                value={z.time}
                min={0}
                max={animation.duration}
                onCommit={(time) =>
                  update((a) => ({ ...a, zooms: a.zooms.map((x) => (x.id === z.id ? { ...x, time } : x)) }))
                }
              />
              <NumberField
                label="ズームにかける時間"
                unit="秒"
                defaultValue={NEW_ZOOM_SEC}
                value={z.duration}
                min={0}
                max={60}
                onCommit={(d) =>
                  update((a) => ({
                    ...a,
                    zooms: a.zooms.map((x) => (x.id === z.id ? { ...x, duration: d } : x)),
                  }))
                }
              />
              <RowButton
                label="このズームを削除"
                onClick={() => update((a) => ({ ...a, zooms: a.zooms.filter((x) => x.id !== z.id) }))}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </RowButton>
            </div>
            <div className="mt-1.5">
              <NumericSlider
                id={`slider-zoom-${z.id}`}
                label="ズームの倍率"
                ends={['ルーズ', 'アップ']}
                logScale
                decimals={2}
                unit="倍"
                defaultValue={NEW_ZOOM}
                value={z.zoom}
                min={ZOOM_MIN}
                max={ZOOM_MAX}
                step={0.05}
                onChange={(zoom) =>
                  update((a) => ({ ...a, zooms: a.zooms.map((x) => (x.id === z.id ? { ...x, zoom } : x)) }))
                }
              />
            </div>
            <div className="mt-2">
              <Choice<CameraEasing>
                label="速さ"
                value={z.easing}
                options={EASING_LABELS}
                onChange={(easing) =>
                  update((a) => ({ ...a, zooms: a.zooms.map((x) => (x.id === z.id ? { ...x, easing } : x)) }))
                }
              />
              {z.easing !== 'linear' && (
                <div className="mt-2">
                  <EaseAmount
                    id={z.id}
                    value={z.easeAmount}
                    onChange={(easeAmount) =>
                      update((a) => ({
                        ...a,
                        zooms: a.zooms.map((x) => (x.id === z.id ? { ...x, easeAmount } : x)),
                      }))
                    }
                  />
                </div>
              )}
            </div>
          </div>
        ))}
        <button type="button" className={`${SMALL_BUTTON} w-full`} onClick={addZoom}>
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          再生位置にアップ / ルーズを追加
        </button>
      </div>

      <div className="space-y-2 border-t border-white/10 pt-3">
        <Heading>演出のタイミング</Heading>
        {animation.cues.map((c) => (
          <div key={c.id} data-item={c.id} className={`${itemClass(c.id)} py-1.5`}>
            <div className="flex items-center gap-1.5">
              <span className="h-3 w-1 rounded" style={{ background: CUE_LABELS[c.kind].color }} />
              <select
                aria-label="演出の種類"
                value={c.kind}
                onChange={(e) =>
                  update((a) => ({
                    ...a,
                    cues: a.cues.map((x) => (x.id === c.id ? { ...x, kind: e.target.value as CueKind } : x)),
                  }))
                }
                className={`${SELECT} flex-1`}
              >
                {CUE_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {CUE_LABELS[kind].labelJa}
                  </option>
                ))}
              </select>
              <NumberField
                label="演出の時刻"
                unit="秒"
                value={c.time}
                min={0}
                max={animation.duration}
                onCommit={(time) =>
                  update((a) => ({ ...a, cues: a.cues.map((x) => (x.id === c.id ? { ...x, time } : x)) }))
                }
              />
              <RowButton
                label="この演出を削除"
                onClick={() => update((a) => ({ ...a, cues: a.cues.filter((x) => x.id !== c.id) }))}
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </RowButton>
            </div>
            {c.kind === 'magicFlash' && (
              <SparkCueSettings
                cueId={c.id}
                number={bursts.indexOf(c) + 1}
                sparks={c.sparks}
                previous={burstBefore(c)}
                magic={magic}
                open={openBurst === c.id}
                onToggleOpen={() => {
                  setSelected({ track: 'cue', id: c.id });
                  setOpenBurst(openBurst === c.id ? null : c.id);
                  if (openBurst !== c.id) showBurst(c);
                }}
                onChange={(sparks, ownStep) => {
                  showBurst(c);
                  update(
                    (a) => ({
                      ...a,
                      cues: a.cues.map((x) => {
                        if (x.id !== c.id) return x;
                        const { sparks: _old, ...rest } = x;
                        return sparks ? { ...rest, sparks } : rest;
                      }),
                    }),
                    ownStep,
                  );
                }}
              />
            )}
          </div>
        ))}
        <div>
          <p className="mb-1.5 text-[11px] text-zinc-400">再生位置に追加：</p>
          <div className="grid grid-cols-2 gap-1.5">
            {CUE_KINDS.map((kind) => (
              <button key={kind} type="button" className={`${SMALL_BUTTON} justify-start`} onClick={() => addCue(kind)}>
                <span className="h-3 w-1 rounded" style={{ background: CUE_LABELS[kind].color }} />
                {CUE_LABELS[kind].labelJa}
              </button>
            ))}
          </div>
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-400">
          蝋燭の順番と間隔はCANDLESタブ、魔法陣の速さは紙・魔法陣タブの設定で動きます。火花も同じタブの設定で出ますが、1回ごとに変えることもできます。
        </p>
      </div>

      <RecordSection {...record} />
    </section>
  );
};

const Heading: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <h3 className="text-xs font-semibold text-zinc-200">{children}</h3>
);

const RowButton: React.FC<{
  label: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
}> = ({ label, disabled, onClick, children }) => (
  <button
    type="button"
    aria-label={label}
    title={label}
    disabled={disabled}
    onClick={onClick}
    className="shrink-0 rounded p-1 text-zinc-400 hover:bg-white/8 hover:text-white cursor-pointer disabled:opacity-30 disabled:pointer-events-none"
  >
    {children}
  </button>
);

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Record<T, string>;
  onChange: (value: T) => void;
  key?: React.Key;
}) {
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

/** How pronounced the easing is: 0% = steady speed, 100% = as usual. */
const EaseAmount: React.FC<{
  id: string;
  value: number | undefined;
  onChange: (value: number | undefined) => void;
}> = ({ id, value = 1, onChange }) => (
  <div className="col-span-2">
    <NumericSlider
      id={`slider-ease-${id}`}
      label="イージングの度合い"
      ends={['一定', '強い']}
      decimals={0}
      factor={100}
      unit="%"
      defaultValue={1}
      value={value}
      min={0}
      max={EASE_AMOUNT_MAX}
      step={0.05}
      onChange={(v) => onChange(easeAmountFrom(v).easeAmount)}
    />
  </div>
);

// Room outline seen from above (m): windows on the left, chalkboard at the top.
const ROOM_HALF_X = 4.8;
const ROOM_HALF_Z = 6.3;

/** Floor plan with the path, a dot per second and the camera at the playhead. */
const RouteMap: React.FC<{
  animation: CameraAnimation;
  getStatus: () => AnimationStatus;
  editing: string | null;
  onPick: (id: string) => void;
  onReframe: (id: string, change: Partial<KeyFraming>) => void;
}> = ({ animation, getStatus, editing, onPick, onReframe }) => {
  const svgRef = useRef<SVGSVGElement>(null);
  /** Dragging a camera, or the spot it looks at; `grab`: from the pointer to the point (m). */
  const dragRef = useRef<{ id: string; field: 'position' | 'target'; grab: [number, number] } | null>(null);
  const floorPoint = (e: React.PointerEvent): [number, number] | null => {
    const matrix = svgRef.current?.getScreenCTM();
    if (!matrix) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    return [p.x, p.y];
  };
  const dragProps = (k: CameraKey, field: 'position' | 'target') => ({
    onPointerDown: (e: React.PointerEvent) => {
      const p = floorPoint(e);
      if (e.button !== 0 || !p) return;
      e.preventDefault();
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { id: k.id, field, grab: [k[field][0] - p[0], k[field][2] - p[1]] };
      if (editing !== k.id) onPick(k.id);
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = dragRef.current;
      const p = floorPoint(e);
      if (!d || !p || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
      const limit = field === 'position' ? [4.6, 6] : [4.8, 6.3];
      const x = Math.min(limit[0], Math.max(-limit[0], p[0] + d.grab[0]));
      const z = Math.min(limit[1], Math.max(-limit[1], p[1] + d.grab[1]));
      onReframe(d.id, { [field]: [x, k[field][1], z] });
    },
    onPointerUp: () => (dragRef.current = null),
    onPointerCancel: () => (dragRef.current = null),
    className: 'cursor-move touch-none',
  });
  const edited = animation.keys.find((k) => k.id === editing);
  const markerRef = useRef<SVGGElement>(null);
  const readoutRef = useRef<HTMLParagraphElement>(null);
  const { path, seconds } = useMemo(() => {
    const points: string[] = [];
    const end = animation.keys.at(-1)?.time ?? 0;
    const n = Math.min(400, Math.max(1, Math.ceil(end * 10)));
    for (let i = 0; i <= n && animation.keys.length > 1; i++) {
      const p = samplePath(animation, (end * i) / n);
      if (p) points.push(`${p.position[0].toFixed(3)},${p.position[2].toFixed(3)}`);
    }
    const everySec = Math.max(1, Math.ceil(animation.duration / 30));
    const dots = [];
    for (let t = 0; t <= animation.duration && animation.keys.length > 0; t += everySec) {
      const p = samplePath(animation, t);
      if (p) dots.push({ t, p });
    }
    return { path: points.join(' '), seconds: dots };
  }, [animation]);

  useEffect(() => {
    let id = 0;
    const follow = () => {
      const { time } = getStatus();
      const p = samplePath(animation, time);
      const marker = markerRef.current;
      if (marker) {
        marker.style.display = p ? '' : 'none';
        if (p) {
          const angle = (Math.atan2(p.target[2] - p.position[2], p.target[0] - p.position[0]) * 180) / Math.PI;
          marker.setAttribute('transform', `translate(${p.position[0]} ${p.position[2]}) rotate(${angle})`);
        }
      }
      if (readoutRef.current) {
        readoutRef.current.textContent = p ? describePose(time, p) : 'まだ通過点がありません';
      }
      id = requestAnimationFrame(follow);
    };
    id = requestAnimationFrame(follow);
    return () => cancelAnimationFrame(id);
  }, [animation, getStatus]);

  return (
    <div>
      <svg
        ref={svgRef}
        viewBox={`${-ROOM_HALF_X} ${-ROOM_HALF_Z} ${ROOM_HALF_X * 2} ${ROOM_HALF_Z * 2}`}
        role="img"
        aria-label="教室を上から見たカメラの通り道"
        className="mx-auto h-80 rounded-md bg-[#0d1016]"
      >
        <rect x={-2.2} y={-6.2} width={4.4} height={0.14} fill="#3f6b57" />
        <text x={0} y={-5.65} fontSize={0.34} fill="#71717a" textAnchor="middle">
          黒板
        </text>
        <text x={-4.35} y={0} fontSize={0.34} fill="#71717a" textAnchor="middle" transform="rotate(-90 -4.35 0)">
          窓
        </text>
        {CLASSROOM_DESK_ROWS.flatMap((z) =>
          CLASSROOM_DESK_COLUMNS.map((x) => {
            const ritual = x === RITUAL_DESK_POS.x && z === RITUAL_DESK_POS.z;
            return (
              <rect
                key={`${x},${z}`}
                x={x - 0.34}
                y={z - 0.24}
                width={0.68}
                height={0.48}
                rx={0.05}
                fill={ritual ? '#7a3b22' : '#1d222d'}
              />
            );
          }),
        )}
        <polyline points={path} fill="none" stroke="#e5a93c" strokeWidth={0.07} opacity={0.8} />
        {seconds.map(({ t, p }) => {
          const [x, , z] = p.position;
          const dx = p.target[0] - x;
          const dz = p.target[2] - z;
          const l = Math.hypot(dx, dz) || 1;
          return (
            <g key={t}>
              <line x1={x} y1={z} x2={x + (dx / l) * 0.32} y2={z + (dz / l) * 0.32} stroke="#f3c46b" strokeWidth={0.04} />
              <circle cx={x} cy={z} r={0.08} fill="#f3c46b" />
              {t % 5 === 0 && t > 0 && (
                <text x={x + 0.14} y={z - 0.14} fontSize={0.34} fill="#e4e4e7">
                  {t}秒
                </text>
              )}
            </g>
          );
        })}
        {edited && (
          <line
            x1={edited.position[0]}
            y1={edited.position[2]}
            x2={edited.target[0]}
            y2={edited.target[2]}
            stroke="#7dd3fc"
            strokeWidth={0.04}
            strokeDasharray="0.12 0.1"
          />
        )}
        <g ref={markerRef} className="pointer-events-none">
          <path d="M0 0 L0.9 -0.42 L0.9 0.42 Z" fill="#fb7185" opacity={0.35} />
          <circle r={0.15} fill="#fb7185" />
        </g>
        {animation.keys.map((k, i) => (
          <g key={k.id} aria-label={`通過点${i + 1}の位置`} {...dragProps(k, 'position')}>
            <circle cx={k.position[0]} cy={k.position[2]} r={0.42} fill="transparent" />
            <circle
              cx={k.position[0]}
              cy={k.position[2]}
              r={0.25}
              fill={k.id === editing ? '#7dd3fc' : '#e5a93c'}
              stroke="#0d1016"
              strokeWidth={0.05}
            />
            <text x={k.position[0]} y={k.position[2] + 0.12} fontSize={0.34} fontWeight={700} fill="#0d1016" textAnchor="middle">
              {i + 1}
            </text>
          </g>
        ))}
        {edited && (
          <g aria-label="見ている場所" {...dragProps(edited, 'target')}>
            <circle cx={edited.target[0]} cy={edited.target[2]} r={0.24} fill="transparent" />
            <path
              d={`M${edited.target[0] - 0.22} ${edited.target[2]}h0.44M${edited.target[0]} ${edited.target[2] - 0.22}v0.44`}
              stroke="#7dd3fc"
              strokeWidth={0.09}
            />
          </g>
        )}
      </svg>
      <p ref={readoutRef} className="mt-1.5 text-center font-mono-tabular text-[11px] text-zinc-300" />
    </div>
  );
};

function describePose(time: number, p: NonNullable<ReturnType<typeof samplePath>>): string {
  const [x, y, z] = p.position;
  const dx = p.target[0] - x;
  const dz = p.target[2] - z;
  const flat = Math.hypot(dx, dz);
  const down = Math.round((Math.atan2(y - p.target[1], flat) * 180) / Math.PI);
  const sides = ['黒板', '黒板と廊下の間', '廊下', '後ろと廊下の間', '後ろ', '後ろと窓の間', '窓', '黒板と窓の間'];
  const heading = (Math.atan2(dx, -dz) * 180) / Math.PI;
  const side = sides[Math.round(((heading + 360) % 360) / 45) % 8];
  const tilt = down > 80 ? '真下' : `${side}の方`;
  const angle = down > 80 ? '' : down >= 1 ? `・下向き${down}°` : down <= -1 ? `・上向き${-down}°` : '';
  return `${time.toFixed(1)}秒：高さ${y.toFixed(2)}m・${tilt}${angle}`;
}
