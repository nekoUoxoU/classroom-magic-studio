import React, { useEffect, useState } from 'react';
import { Clapperboard, Download } from 'lucide-react';
import {
  bitrateFor,
  frameCount,
  saveBlob,
  type RecordOptions,
  type RecordProgress,
  type RecordResult,
} from '../three/AnimationRecorder';

export type OutputShape = 'wide' | 'tall' | 'square';
export const OUTPUT_SHAPES: Record<OutputShape, { label: string; ratio: [number, number] }> = {
  wide: { label: '横長 16:9', ratio: [16, 9] },
  tall: { label: '縦長 9:16', ratio: [9, 16] },
  square: { label: '正方形 1:1', ratio: [1, 1] },
};
export const aspectOf = (shape: OutputShape) =>
  OUTPUT_SHAPES[shape].ratio[0] / OUTPUT_SHAPES[shape].ratio[1];

const SHORT_SIDES = [1080, 1440, 2160] as const;

export function outputSize(shape: OutputShape, shortSide: number): { width: number; height: number } {
  const aspect = aspectOf(shape);
  const even = (v: number) => Math.round(v / 2) * 2;
  return aspect >= 1
    ? { width: even(shortSide * aspect), height: shortSide }
    : { width: shortSide, height: even(shortSide / aspect) };
}

export interface RecordSectionProps {
  name: string;
  durationSec: number;
  canRecord: boolean;
  shape: OutputShape;
  onChangeShape: (shape: OutputShape) => void;
  onRecord: (options: RecordOptions, onProgress: (p: RecordProgress) => void) => Promise<RecordResult>;
  onCancel: () => void;
}

const safeFileName = (name: string) => name.replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 60) || 'classroom';

const clock = (sec: number) =>
  sec >= 60 ? `${Math.floor(sec / 60)}分${Math.round(sec % 60)}秒` : `${Math.ceil(sec)}秒`;

/** Recording: picks the output, shows progress over the whole page, then the finished video. */
export const RecordSection: React.FC<RecordSectionProps> = ({
  name,
  durationSec,
  canRecord,
  shape,
  onChangeShape,
  onRecord,
  onCancel,
}) => {
  const [format, setFormat] = useState<'mp4' | 'png'>('mp4');
  const [shortSide, setShortSide] = useState<number>(1080);
  const [fps, setFps] = useState(60);
  const [best, setBest] = useState(true);
  const [progress, setProgress] = useState<RecordProgress | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; error: boolean } | null>(null);
  const [video, setVideo] = useState<{ url: string; blob: Blob; name: string } | null>(null);
  useEffect(() => () => void (video && URL.revokeObjectURL(video.url)), [video]);

  const { width, height } = outputSize(shape, shortSide);
  const frames = frameCount(durationSec, fps);
  const bitrate = bitrateFor(width, height, fps, best);
  const sizeMb =
    format === 'mp4' ? (bitrate * durationSec) / 8e6 : (width * height * 1.4 * frames) / 1e6;

  const start = async () => {
    setBusy(true);
    setProgress(null);
    setMessage(null);
    setVideo(null);
    try {
      const result = await onRecord(
        {
          format,
          width,
          height,
          fps,
          supersample: best ? 2 : 1,
          bitrate,
          name: safeFileName(`${name}_${width}x${height}_${fps}fps`),
        },
        setProgress,
      );
      setMessage({ text: result.summary, error: false });
      if (result.file) {
        saveBlob(result.file.blob, result.file.name);
        if (format === 'mp4') {
          setVideo({ ...result.file, url: URL.createObjectURL(result.file.blob) });
        }
      }
    } catch (err) {
      setMessage({ text: err instanceof Error ? err.message : '録画に失敗しました。', error: true });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2.5 border-t border-white/10 pt-3">
      <h3 className="flex items-center gap-1.5 text-xs font-semibold text-zinc-200">
        <Clapperboard className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
        録画（動画として保存）
      </h3>
      <Segments
        label="保存形式"
        value={format}
        options={[
          ['mp4', 'MP4動画'],
          ['png', 'PNG連番'],
        ]}
        onChange={setFormat}
      />
      <Segments
        label="画面の形"
        value={shape}
        options={(Object.keys(OUTPUT_SHAPES) as OutputShape[]).map((s) => [s, OUTPUT_SHAPES[s].label])}
        onChange={onChangeShape}
      />
      <Segments
        label="解像度"
        value={shortSide}
        options={SHORT_SIDES.map((s) => [s, s === 1080 ? 'フルHD' : s === 1440 ? '2.5K' : '4K'])}
        onChange={setShortSide}
      />
      <Segments
        label="なめらかさ"
        value={fps}
        options={[24, 30, 60].map((f) => [f, `${f}fps`])}
        onChange={setFps}
      />
      <Segments
        label="画質"
        value={best}
        options={[
          [true, '最高'],
          [false, '標準（速い）'],
        ]}
        onChange={setBest}
      />
      <p className="text-[11px] leading-relaxed text-zinc-400">
        {width}×{height}・{frames}コマ・約{sizeMb >= 1000 ? `${(sizeMb / 1000).toFixed(1)}GB` : `${Math.max(1, Math.round(sizeMb))}MB`}
        。1コマずつ描いてから保存するので、パソコンが重くても映像はカクつきません。
      </p>
      <button
        type="button"
        id="btn-record-animation"
        disabled={!canRecord || busy}
        onClick={() => void start()}
        className="flex w-full items-center justify-center gap-1.5 rounded-md bg-rose-500 py-2 text-xs font-semibold text-white hover:bg-rose-400 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
      >
        録画する
      </button>
      {!canRecord && (
        <p className="text-[11px] text-zinc-400">カメラの通過点を1つ以上追加すると録画できます。</p>
      )}
      {message && (
        <p role="status" className={`text-[11px] leading-relaxed ${message.error ? 'text-rose-300' : 'text-emerald-300'}`}>
          {message.text}
        </p>
      )}
      {video && (
        <div className="space-y-1.5">
          <video src={video.url} controls loop playsInline className="w-full rounded-md bg-black" />
          <button
            type="button"
            onClick={() => saveBlob(video.blob, video.name)}
            className="flex w-full items-center justify-center gap-1.5 rounded-md border border-white/10 bg-[#171b24] py-1.5 text-[11px] text-zinc-200 hover:border-white/25 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            もう一度保存する
          </button>
        </div>
      )}

      {busy && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/25 pb-10">
          <div
            role="dialog"
            aria-label="録画中"
            className="w-[min(420px,92vw)] rounded-xl border border-white/15 bg-[#12151c] p-4 shadow-2xl"
          >
            <div className="flex items-baseline justify-between text-xs text-zinc-200">
              <span className="font-semibold">
                {progress ? `録画中 ${progress.frame} / ${progress.totalFrames}コマ` : '録画の準備中…'}
              </span>
              <span className="text-zinc-400">
                {progress?.remainingSec != null && `残り約${clock(progress.remainingSec)}`}
              </span>
            </div>
            <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div
                className="h-full bg-rose-400"
                style={{ width: `${progress ? (progress.frame / progress.totalFrames) * 100 : 0}%` }}
              />
            </div>
            <button
              type="button"
              onClick={onCancel}
              className="mt-3 w-full rounded-md border border-white/12 py-1.5 text-xs text-zinc-200 hover:bg-white/8 cursor-pointer"
            >
              中止する
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

function Segments<T extends string | number | boolean>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<[T, string]>;
  onChange: (value: T) => void;
}) {
  return (
    <div className="flex items-center gap-2">
      <span className="w-16 shrink-0 text-[11px] text-zinc-400">{label}</span>
      <div role="radiogroup" aria-label={label} className="flex min-w-0 flex-1 gap-1">
        {options.map(([v, text]) => (
          <button
            key={String(v)}
            type="button"
            role="radio"
            aria-checked={v === value}
            onClick={() => onChange(v)}
            className={`min-w-0 flex-1 rounded-md border px-1 py-1.5 text-[11px] whitespace-nowrap cursor-pointer ${
              v === value
                ? 'border-[#e5a93c] bg-[#e5a93c]/16 text-zinc-100'
                : 'border-white/10 bg-[#171b24] text-zinc-300 hover:border-white/25'
            }`}
          >
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}
