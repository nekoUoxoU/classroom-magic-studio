import React, { useState } from 'react';

export const SMALL_BUTTON =
  'flex items-center justify-center gap-1 rounded-md border border-white/10 bg-[#171b24] px-2 py-1.5 text-[11px] text-zinc-200 hover:border-white/25 hover:text-white cursor-pointer whitespace-nowrap disabled:opacity-40 disabled:cursor-not-allowed';

/** Number typed by hand; taken over on Enter or when leaving the field. */
export const NumberField: React.FC<{
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  onCommit: (value: number) => void;
}> = ({ label, unit, value, min, max, onCommit }) => {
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
    </span>
  );
};
