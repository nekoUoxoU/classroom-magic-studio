import React, { useRef } from 'react';
import { Check, Crosshair, MousePointer2, Undo2 } from 'lucide-react';
import { keyDistance, moveKeyToDistance, type CameraKey, type KeyFraming, type Vec3 } from '../studio/cameraAnimation';
import { NumberField, SMALL_BUTTON } from './panelControls';

interface KeyEditorProps {
  cameraKey: CameraKey;
  /** The magic circle, to aim at. */
  circle: Vec3;
  onChange: (framing: Partial<KeyFraming>) => void;
  onUseView: () => void;
  onDone: () => void;
}

/** Position, distance and angle of view of one key; the picture follows every change. */
export const CameraKeyEditor: React.FC<KeyEditorProps> = ({
  cameraKey: key,
  circle,
  onChange,
  onUseView,
  onDone,
}) => {
  const before = useRef<KeyFraming>({ position: key.position, target: key.target, fov: key.fov });
  const [x, y, z] = key.position;
  return (
    <div className="mt-2 space-y-2.5 border-t border-white/8 pt-2">
      <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-zinc-300">
        <MousePointer2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#e5a93c]" aria-hidden="true" />
        画面をマウスで動かし、良い構図になったら「見えている位置に決定」を押します。
      </p>
      <button
        type="button"
        onClick={onUseView}
        className="flex w-full items-center justify-center gap-1.5 rounded-md bg-[#e5a93c] py-1.5 text-xs font-semibold text-zinc-950 hover:bg-[#eeb955] cursor-pointer"
      >
        <Check className="h-3.5 w-3.5" aria-hidden="true" />
        見えている位置に決定
      </button>
      <p className="text-[11px] text-zinc-400">細かく調整（見ている場所はそのまま）</p>
      <Slider label="横の位置" ends={['窓側', '廊下側']} unit="m" value={x} min={-4.6} max={4.6} onChange={(v) => onChange({ position: [v, y, z] })} />
      <Slider label="前後の位置" ends={['黒板側', '後ろ側']} unit="m" value={z} min={-6} max={6} onChange={(v) => onChange({ position: [x, y, v] })} />
      <Slider label="高さ" ends={['低い', '高い']} unit="m" value={y} min={0.26} max={3} onChange={(v) => onChange({ position: [x, v, z] })} />
      <Slider label="見ている場所までの距離" ends={['近い', '遠い']} unit="m" value={keyDistance(key)} min={0.2} max={9} onChange={(v) => onChange({ position: moveKeyToDistance(key, v) })} />
      <Slider label="画角" ends={['望遠', '広角']} unit="°" value={key.fov} min={15} max={90} step={1} onChange={(fov) => onChange({ fov })} />
      <div className="grid grid-cols-3 gap-1.5">
        <button type="button" className={SMALL_BUTTON} onClick={() => onChange({ target: circle })}>
          <Crosshair className="h-3.5 w-3.5 text-[#e5a93c]" aria-hidden="true" />
          陣に向ける
        </button>
        <button type="button" className={SMALL_BUTTON} onClick={() => onChange(before.current)}>
          <Undo2 className="h-3.5 w-3.5" aria-hidden="true" />
          元に戻す
        </button>
        <button type="button" className={SMALL_BUTTON} onClick={onDone}>
          閉じる
        </button>
      </div>
    </div>
  );
};

const Slider: React.FC<{
  label: string;
  ends: [string, string];
  unit: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (value: number) => void;
}> = ({ label, ends, unit, value, min, max, step = 0.01, onChange }) => {
  const shown = Math.round(value * 100) / 100;
  return (
    <div>
      <div className="flex items-center justify-between text-[11px] text-zinc-300">
        <span>{label}</span>
        <NumberField label={`${label}の数値`} unit={unit} value={shown} min={min} max={max} onCommit={onChange} />
      </div>
      <div className="mt-1 flex items-center gap-2 text-[10px] text-zinc-400">
        <span className="shrink-0">{ends[0]}</span>
        <input
          type="range"
          aria-label={label}
          className="studio-slider min-w-0"
          min={min}
          max={max}
          step={step}
          value={shown}
          onChange={(e) => onChange(parseFloat(e.target.value))}
        />
        <span className="shrink-0">{ends[1]}</span>
      </div>
    </div>
  );
};
