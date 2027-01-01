import React, { useEffect, useState } from 'react';
import { Check, Copy, RotateCcw } from 'lucide-react';

export const SMALL_BUTTON =
  'flex items-center justify-center gap-1 rounded-md border border-white/10 bg-[#171b24] px-2 py-1.5 text-[11px] text-zinc-200 hover:border-white/25 hover:text-white cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed';

/** Number typed by hand; taken over on Enter or when leaving the field. */
export const NumberField: React.FC<{
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  /** Offers a button back to this value while the number differs from it. */
  defaultValue?: number;
  autoFocus?: boolean;
  onCommit: (value: number) => void;
}> = ({ label, unit, value, min, max, defaultValue, autoFocus, onCommit }) => {
  const [text, setText] = useState<string | null>(null);
  const commit = () => {
    const n = parseFloat(text ?? '');
    if (Number.isFinite(n) && n !== value) onCommit(Math.min(max, Math.max(min, n)));
    setText(null);
  };
  return (
    <span className="flex shrink-0 items-center gap-1 text-[11px] text-zinc-400">
      <input
        type="number"
        aria-label={label}
        autoFocus={autoFocus}
        onFocus={autoFocus ? (e) => e.currentTarget.select() : undefined}
        value={text ?? String(value)}
        min={min}
        max={max}
        step={0.1}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.stopPropagation(); // with the field left, Enter would also run its shortcut
          e.currentTarget.blur();
        }}
        className="number-plain w-14 rounded-md border border-white/12 bg-[#0d1016] px-1.5 py-1 text-right font-mono-tabular text-xs text-zinc-100 focus:border-[#e5a93c] focus:outline-none"
      />
      {unit}
      {defaultValue !== undefined && value !== defaultValue && (
        <button
          type="button"
          aria-label={`${label}を初期値（${defaultValue}${unit}）に戻す`}
          title={`初期値（${defaultValue}${unit}）に戻す`}
          onClick={() => onCommit(defaultValue)}
          className="rounded p-1 text-[#f5ca73] hover:bg-white/8 cursor-pointer"
        >
          <RotateCcw className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </span>
  );
};

/** Copies `text`; says so on the button for a moment. */
export const CopyButton: React.FC<{ text: string; label: string; showLabel?: boolean }> = ({
  text,
  label,
  showLabel = false,
}) => {
  const [result, setResult] = useState<'done' | 'failed' | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), 1800);
    return () => window.clearTimeout(timer);
  }, [result]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setResult('done');
    } catch {
      setResult('failed');
    }
  };
  const said = result === 'done' ? 'コピーしました' : result === 'failed' ? 'コピーできませんでした' : label;
  return (
    <button
      type="button"
      aria-label={said}
      title={said}
      onClick={() => void copy()}
      className={
        showLabel
          ? SMALL_BUTTON
          : 'shrink-0 rounded p-1 text-zinc-500 hover:bg-white/8 hover:text-white cursor-pointer'
      }
    >
      {result === 'done' ? (
        <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
      ) : (
        <Copy className={`h-3.5 w-3.5 ${result === 'failed' ? 'text-rose-300' : ''}`} aria-hidden="true" />
      )}
      {showLabel && said}
    </button>
  );
};

interface MiniToggleProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}

export const MiniToggle: React.FC<MiniToggleProps> = ({
  id,
  label,
  description,
  checked,
  onChange,
}) => (
  <div className="flex items-center justify-between gap-3 py-1.5">
    <div className="min-w-0">
      <label
        htmlFor={id}
        className="block text-xs font-medium text-zinc-100 cursor-pointer"
      >
        {label}
      </label>
      {description && (
        <p className="text-[11px] text-zinc-400 mt-0.5">{description}</p>
      )}
    </div>
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e5a93c] ${
        checked
          ? 'bg-[#e5a93c] border-[#e5a93c]'
          : 'bg-zinc-800 border-white/15'
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white transition-transform ${
          checked ? 'translate-x-6' : 'translate-x-1'
        }`}
      />
    </button>
  </div>
);
