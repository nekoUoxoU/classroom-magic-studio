import React, { useMemo, useRef, useState } from 'react';
import { Crosshair, Eye, EyeOff, ImageUp, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { POSTER_KINDS, POSTER_KIND_ORDER } from '../studio/posters/catalog';
import {
  POSTER_OVERLAP_WARN,
  POSTER_SCALE_RANGE,
  POSTER_SURFACES,
  POSTER_SURFACE_ORDER,
  POSTER_TILT_RANGE,
  overlapRatio,
} from '../studio/posters/layout';
import {
  POSTER_PIN_STYLES,
  createPoster,
  defaultPosterSettings,
  placedPosterRect,
  placedPosterSize,
  updatePoster,
} from '../studio/posters/settings';
import {
  checkPosterImageFile,
  prunePosterImages,
  savePosterImage,
} from '../studio/posters/posterImageStore';
import { readImageSize } from '../three/posterTextures/posterCanvases';
import type {
  PlacedPoster,
  PosterKind,
  PosterPinStyle,
  PosterQuality,
  PosterSettings,
  PosterSurfaceId,
} from '../studio/types';

interface PosterPanelProps {
  posters: PosterSettings;
  onChange: (next: PosterSettings) => void;
  onFocusPoster: (id: string) => void;
}

const QUALITY_OPTIONS: { id: PosterQuality; label: string; hint: string }[] = [
  { id: 'auto', label: '自動', hint: 'スマホ・タブレットは標準、パソコンは高' },
  { id: 'high', label: '高', hint: '大判の掲示物も細かい文字まで読みやすい' },
  { id: 'standard', label: '標準', hint: 'メモリを約半分に抑える（スマホ向け）' },
];

function posterLabel(p: PlacedPoster): string {
  const def = POSTER_KINDS[p.kind];
  const v = def.variantLabelsJa?.[p.variant];
  return v ? `${def.labelJa}「${v}」` : def.labelJa;
}

const selectCls =
  'w-full rounded bg-zinc-900/80 border border-white/15 px-2 py-1 text-xs text-zinc-100 focus:outline-none focus:border-[#e5a93c]/70';
const smallBtn =
  'inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] text-zinc-200 border border-white/15 hover:bg-white/10 disabled:opacity-40';

const Slider: React.FC<{
  id: string;
  label: string;
  valueText: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (v: number) => void;
}> = ({ id, label, valueText, value, min, max, step, onChange }) => (
  <div className="py-1">
    <div className="flex items-center justify-between mb-1">
      <label htmlFor={id} className="text-[11px] font-medium text-zinc-200">
        {label}
      </label>
      <span className="text-[11px] text-zinc-300 font-mono-tabular">{valueText}</span>
    </div>
    <input
      id={id}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      onChange={(e) => onChange(parseFloat(e.target.value))}
      className="studio-slider"
    />
  </div>
);

/** SCENE tab: posters on the boards and walls (add, move, remove, replace the map picture). */
export const PosterPanel: React.FC<PosterPanelProps> = ({ posters, onChange, onFocusPoster }) => {
  const [newKind, setNewKind] = useState<PosterKind>('colorPoster');
  const [newVariant, setNewVariant] = useState(0);
  const [newSurface, setNewSurface] = useState<PosterSurfaceId>('corridorBoard');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; error?: boolean } | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const selected = posters.items.find((p) => p.id === selectedId) ?? null;

  const overlapping = useMemo(() => {
    const ids = new Set<string>();
    const list = posters.items.filter((p) => p.visible);
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        if (list[i].surface !== list[j].surface) continue;
        if (overlapRatio(placedPosterRect(list[i]), placedPosterRect(list[j])) > POSTER_OVERLAP_WARN) {
          ids.add(list[i].id);
          ids.add(list[j].id);
        }
      }
    }
    return ids;
  }, [posters.items]);

  const setItems = (items: PlacedPoster[]) => onChange({ ...posters, items });
  const patchSelected = (patch: Partial<PlacedPoster>) => {
    if (!selected) return;
    setItems(posters.items.map((p) => (p.id === selected.id ? updatePoster(p, patch) : p)));
  };

  const keepImageIds = (items: PlacedPoster[]) =>
    new Set(
      items.flatMap((p) => (p.image && p.image.type === 'uploaded' ? [p.image.id] : [])),
    );

  const handleAdd = () => {
    const { poster, crowded } = createPoster(newKind, newVariant, newSurface, posters.items);
    setItems([...posters.items, poster]);
    setSelectedId(poster.id);
    setMessage(
      crowded
        ? { text: `${POSTER_SURFACES[newSurface].labelJa}に空きがないため、中央に重ねて貼りました。位置を調整してください。` }
        : { text: `${posterLabel(poster)}を貼りました。` },
    );
  };

  const handleRemove = (id: string) => {
    const items = posters.items.filter((p) => p.id !== id);
    setItems(items);
    if (selectedId === id) setSelectedId(null);
    void prunePosterImages(keepImageIds(items));
  };

  const handleUpload = async (file: File) => {
    if (!selected) return;
    const problem = checkPosterImageFile(file);
    if (problem) {
      setMessage({ text: problem, error: true });
      return;
    }
    setUploading(true);
    try {
      const { width, height } = await readImageSize(file);
      const id = `img-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`;
      const stored = await savePosterImage({
        id,
        name: file.name,
        type: file.type,
        width,
        height,
        blob: file,
        createdAt: Date.now(),
      });
      const items = posters.items.map((p) =>
        p.id === selected.id
          ? updatePoster(p, { image: { type: 'uploaded', id, name: file.name, width, height } })
          : p,
      );
      setItems(items);
      void prunePosterImages(keepImageIds(items).add(id));
      setMessage({
        text: stored
          ? `地図の画像を「${file.name}」（${width}×${height}）に差し替えました。`
          : `地図の画像を差し替えました。ただしこのブラウザでは画像を保存できないため、再読み込みすると既定の地図に戻ります。`,
        error: !stored,
      });
    } catch {
      setMessage({ text: '画像を読み込めませんでした。壊れていないPNG・JPEG・WebPを選んでください。', error: true });
    } finally {
      setUploading(false);
    }
  };

  const handleResetImage = () => {
    if (!selected) return;
    const items = posters.items.map((p) =>
      p.id === selected.id ? updatePoster(p, { image: { type: 'builtin' } }) : p,
    );
    setItems(items);
    void prunePosterImages(keepImageIds(items));
    setMessage({ text: '既定の小船町の地図に戻しました。' });
  };

  const handleResetLayout = () => {
    const next = { ...defaultPosterSettings(), quality: posters.quality };
    onChange(next);
    setSelectedId(null);
    void prunePosterImages(new Set());
    setMessage({ text: '掲示物を既定の配置に戻しました。' });
  };

  const kindDef = POSTER_KINDS[newKind];
  const surface = selected ? POSTER_SURFACES[selected.surface] : null;
  const size = selected ? placedPosterSize(selected) : null;
  const uRange = surface && size ? Math.max(0, (surface.uMax - surface.uMin - size.width) / 2) : 0;
  const vRange = surface && size ? Math.max(0, (surface.vMax - surface.vMin - size.height) / 2) : 0;

  return (
    <div className="pt-2 border-t border-white/10 space-y-2" data-poster-count={posters.items.length}>
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold text-zinc-200">掲示物</h3>
        <button type="button" className={smallBtn} onClick={handleResetLayout} title="掲示物を既定の8枚・既定の位置に戻す">
          <RotateCcw className="w-3 h-3" aria-hidden="true" />
          既定の配置に戻す
        </button>
      </div>
      <p className="text-[10px] text-zinc-400 leading-relaxed">
        配置はこのブラウザに保存されます。掲示板を非表示にすると、その掲示板の掲示物も隠れます。
      </p>

      {/* Add */}
      <div className="rounded border border-white/10 p-2 space-y-1.5 bg-white/[0.02]">
        <div className="grid grid-cols-2 gap-1.5">
          <label className="text-[10px] text-zinc-400 space-y-0.5">
            <span>種類</span>
            <select
              aria-label="追加する掲示物の種類"
              className={selectCls}
              value={newKind}
              onChange={(e) => {
                setNewKind(e.target.value as PosterKind);
                setNewVariant(0);
              }}
            >
              {POSTER_KIND_ORDER.map((k) => (
                <option key={k} value={k}>
                  {POSTER_KINDS[k].labelJa}
                </option>
              ))}
            </select>
          </label>
          <label className="text-[10px] text-zinc-400 space-y-0.5">
            <span>貼る場所</span>
            <select
              aria-label="掲示物を貼る場所"
              className={selectCls}
              value={newSurface}
              onChange={(e) => setNewSurface(e.target.value as PosterSurfaceId)}
            >
              {POSTER_SURFACE_ORDER.map((s) => (
                <option key={s} value={s}>
                  {POSTER_SURFACES[s].labelJa}
                </option>
              ))}
            </select>
          </label>
        </div>
        {kindDef.variantLabelsJa && (
          <label className="block text-[10px] text-zinc-400 space-y-0.5">
            <span>デザイン</span>
            <select
              aria-label="ポスターのデザイン"
              className={selectCls}
              value={newVariant}
              onChange={(e) => setNewVariant(Number(e.target.value))}
            >
              {kindDef.variantLabelsJa.map((label, i) => (
                <option key={label} value={i}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-zinc-400">
            {kindDef.paper}判・{kindDef.descJa}
          </span>
          <button
            type="button"
            onClick={handleAdd}
            className="shrink-0 inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium text-zinc-900 bg-[#e5a93c] hover:bg-[#f0b955]"
          >
            <Plus className="w-3 h-3" aria-hidden="true" />
            追加
          </button>
        </div>
      </div>

      {message && (
        <p
          role="status"
          className={`text-[10px] leading-relaxed ${message.error ? 'text-rose-300' : 'text-emerald-300'}`}
        >
          {message.text}
        </p>
      )}

      {/* List */}
      <ul className="space-y-1" aria-label="貼ってある掲示物">
        {posters.items.map((p) => (
          <li key={p.id}>
            <div
              className={`flex items-center gap-1 rounded px-1.5 py-1 border ${
                p.id === selectedId ? 'border-[#e5a93c]/60 bg-[#e5a93c]/10' : 'border-white/8 hover:bg-white/5'
              }`}
            >
              <button
                type="button"
                className="flex-1 min-w-0 text-left"
                onClick={() => setSelectedId(p.id === selectedId ? null : p.id)}
                aria-expanded={p.id === selectedId}
              >
                <span className={`block truncate text-[11px] ${p.visible ? 'text-zinc-100' : 'text-zinc-500'}`}>
                  {posterLabel(p)}
                </span>
                <span className="block truncate text-[10px] text-zinc-500">
                  {POSTER_SURFACES[p.surface].labelJa}
                  {overlapping.has(p.id) && <span className="text-amber-300">・他と大きく重なっています</span>}
                </span>
              </button>
              <button
                type="button"
                className="p-1 text-zinc-400 hover:text-zinc-100"
                onClick={() => setItems(posters.items.map((x) => (x.id === p.id ? { ...x, visible: !x.visible } : x)))}
                aria-label={p.visible ? `${posterLabel(p)}を隠す` : `${posterLabel(p)}を表示`}
                title={p.visible ? '隠す' : '表示'}
              >
                {p.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
              </button>
              <button
                type="button"
                className="p-1 text-zinc-400 hover:text-zinc-100"
                onClick={() => onFocusPoster(p.id)}
                aria-label={`${posterLabel(p)}にカメラを合わせる`}
                title="カメラを合わせる"
              >
                <Crosshair className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                className="p-1 text-zinc-400 hover:text-rose-300"
                onClick={() => handleRemove(p.id)}
                aria-label={`${posterLabel(p)}を削除`}
                title="削除"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>

            {p.id === selectedId && selected && surface && size && (
              <div className="mt-1 ml-1 pl-2 border-l border-[#e5a93c]/40 space-y-1">
                <label className="block text-[10px] text-zinc-400 space-y-0.5">
                  <span>貼る場所</span>
                  <select
                    aria-label="選んだ掲示物の場所"
                    className={selectCls}
                    value={selected.surface}
                    onChange={(e) => {
                      const s = e.target.value as PosterSurfaceId;
                      const others = posters.items.filter((x) => x.id !== selected.id);
                      const moved = createPoster(selected.kind, selected.variant, s, others).poster;
                      patchSelected({ surface: s, du: moved.du, dv: moved.dv });
                    }}
                  >
                    {POSTER_SURFACE_ORDER.map((s) => (
                      <option key={s} value={s}>
                        {POSTER_SURFACES[s].labelJa}
                      </option>
                    ))}
                  </select>
                </label>
                <Slider
                  id={`poster-du-${p.id}`}
                  label="左右"
                  valueText={`${selected.du >= 0 ? '+' : ''}${(selected.du * 100).toFixed(0)} cm`}
                  value={selected.du}
                  min={-uRange}
                  max={uRange}
                  step={0.01}
                  onChange={(v) => patchSelected({ du: v })}
                />
                <Slider
                  id={`poster-dv-${p.id}`}
                  label="上下"
                  valueText={`${selected.dv >= 0 ? '+' : ''}${(selected.dv * 100).toFixed(0)} cm`}
                  value={selected.dv}
                  min={-vRange}
                  max={vRange}
                  step={0.01}
                  onChange={(v) => patchSelected({ dv: v })}
                />
                <Slider
                  id={`poster-scale-${p.id}`}
                  label="大きさ"
                  valueText={`${Math.round(selected.scale * 100)}%（${(size.width * 100).toFixed(0)}×${(size.height * 100).toFixed(0)} cm）`}
                  value={selected.scale}
                  min={POSTER_SCALE_RANGE.min}
                  max={POSTER_SCALE_RANGE.max}
                  step={0.05}
                  onChange={(v) => patchSelected({ scale: v })}
                />
                <Slider
                  id={`poster-tilt-${p.id}`}
                  label="傾き"
                  valueText={`${selected.rotationDeg.toFixed(1)}°`}
                  value={selected.rotationDeg}
                  min={POSTER_TILT_RANGE.min}
                  max={POSTER_TILT_RANGE.max}
                  step={0.1}
                  onChange={(v) => patchSelected({ rotationDeg: v })}
                />
                <label className="block text-[10px] text-zinc-400 space-y-0.5">
                  <span>留め方</span>
                  <select
                    aria-label="留め方"
                    className={selectCls}
                    value={selected.pin}
                    onChange={(e) => patchSelected({ pin: e.target.value as PosterPinStyle })}
                  >
                    {POSTER_PIN_STYLES.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.labelJa}
                      </option>
                    ))}
                  </select>
                </label>
                {POSTER_KINDS[selected.kind].imageBased && (
                  <div className="pt-1 space-y-1">
                    <p className="text-[10px] text-zinc-400">
                      地図の画像:{' '}
                      {selected.image?.type === 'uploaded'
                        ? `${selected.image.name}（${selected.image.width}×${selected.image.height}）`
                        : '既定の地図（2048×1448）'}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        className={smallBtn}
                        disabled={uploading}
                        onClick={() => fileRef.current?.click()}
                      >
                        <ImageUp className="w-3 h-3" aria-hidden="true" />
                        {uploading ? '読み込み中…' : '画像を差し替える'}
                      </button>
                      <button
                        type="button"
                        className={smallBtn}
                        disabled={uploading || selected.image?.type !== 'uploaded'}
                        onClick={handleResetImage}
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        既定の地図に戻す
                      </button>
                    </div>
                    <p className="text-[10px] text-zinc-500 leading-relaxed">
                      PNG・JPEG・WebP（20MBまで）。縦横比はそのまま、長辺は画質に合わせて縮小します。
                    </p>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      aria-label="地図の画像ファイル"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = '';
                        if (f) void handleUpload(f);
                      }}
                    />
                  </div>
                )}
              </div>
            )}
          </li>
        ))}
        {posters.items.length === 0 && (
          <li className="text-[10px] text-zinc-500">掲示物はありません。上の「追加」から貼れます。</li>
        )}
      </ul>

      {/* Quality */}
      <div className="space-y-1">
        <span className="text-[11px] font-medium text-zinc-200">掲示物の画質</span>
        <div className="grid grid-cols-3 gap-1" role="radiogroup" aria-label="掲示物の画質">
          {QUALITY_OPTIONS.map((q) => (
            <button
              key={q.id}
              type="button"
              role="radio"
              aria-checked={posters.quality === q.id}
              title={q.hint}
              onClick={() => onChange({ ...posters, quality: q.id })}
              className={`rounded px-1 py-1 text-[11px] border ${
                posters.quality === q.id
                  ? 'border-[#e5a93c]/70 bg-[#e5a93c]/15 text-zinc-50'
                  : 'border-white/12 text-zinc-300 hover:bg-white/5'
              }`}
            >
              {q.label}
            </button>
          ))}
        </div>
        <p className="text-[10px] text-zinc-500 leading-relaxed">
          {QUALITY_OPTIONS.find((q) => q.id === posters.quality)?.hint}
        </p>
      </div>
    </div>
  );
};
