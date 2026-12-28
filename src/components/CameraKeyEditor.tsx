import React, { useRef } from 'react';
import { Check, Crosshair, MousePointer2, Undo2 } from 'lucide-react';
import { keyDistance, moveKeyToDistance, type CameraKey, type KeyFraming, type Vec3 } from '../studio/cameraAnimation';
import { NumericSlider } from './NumericSlider';
import { SMALL_BUTTON } from './panelControls';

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
  const initial = before.current;
  const id = (name: string) => `slider-key-${name}-${key.id}`;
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
      <NumericSlider
        id={id('x')}
        label="横の位置"
        ends={['窓側', '廊下側']}
        unit="m"
        decimals={2}
        defaultValue={initial.position[0]}
        value={x}
        min={-4.6}
        max={4.6}
        step={0.01}
        onChange={(v) => onChange({ position: [v, y, z] })}
      />
      <NumericSlider
        id={id('z')}
        label="前後の位置"
        ends={['黒板側', '後ろ側']}
        unit="m"
        decimals={2}
        defaultValue={initial.position[2]}
        value={z}
        min={-6}
        max={6}
        step={0.01}
        onChange={(v) => onChange({ position: [x, y, v] })}
      />
      <NumericSlider
        id={id('y')}
        label="高さ"
        ends={['低い', '高い']}
        unit="m"
        decimals={2}
        defaultValue={initial.position[1]}
        value={y}
        min={0.26}
        max={3}
        step={0.01}
        onChange={(v) => onChange({ position: [x, v, z] })}
      />
      <NumericSlider
        id={id('distance')}
        label="見ている場所までの距離"
        ends={['近い', '遠い']}
        unit="m"
        decimals={2}
        defaultValue={keyDistance(initial)}
        value={keyDistance(key)}
        min={0.2}
        max={9}
        step={0.01}
        onChange={(v) => onChange({ position: moveKeyToDistance(key, v) })}
      />
      <NumericSlider
        id={id('fov')}
        label="画角"
        ends={['望遠', '広角']}
        unit="°"
        decimals={1}
        defaultValue={initial.fov}
        value={key.fov}
        min={15}
        max={90}
        step={1}
        onChange={(fov) => onChange({ fov })}
      />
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
