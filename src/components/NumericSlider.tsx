import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, Minus, Pencil, Plus } from 'lucide-react';
import {
  formatNumber,
  numberText,
  parseNumber,
  sameNumber,
  stepNumber,
  type NumericFormat,
} from '../studio/numericInput';
import { useTouchUi } from './useMobileLayout';

interface NumericSliderProps extends NumericFormat {
  id: string;
  label: string;
  value: number;
  step: number;
  /** Where a click on the number goes back to. Missing = the number is not clickable. */
  defaultValue?: number;
  size?: 'sm' | 'md';
  /** What the number means, shown small after the label. */
  note?: string;
  disabled?: boolean;
  /** Dimmed, but usable: has no effect at the moment. */
  muted?: boolean;
  /** Words at the two ends of the track. */
  ends?: [string, string];
  /** Track in equal ratios instead of equal steps (magnifications); needs min > 0. */
  logScale?: boolean;
  onChange: (value: number) => void;
}

const ICON_BUTTON =
  'flex items-center justify-center rounded text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer focus-visible:outline-1 focus-visible:outline-[#e5a93c]';

/**
 * Slider whose number can also be set exactly: click it to go back to the initial value (again to
 * undo that), type it (pencil, or just type while the slider has the focus), or step it with ↑ ↓.
 * Give it a `key` per edited object, so that nothing is carried over to the next one.
 */
export const NumericSlider: React.FC<NumericSliderProps> = ({
  id,
  label,
  value,
  step,
  defaultValue,
  size = 'sm',
  note,
  disabled = false,
  muted = false,
  ends,
  logScale = false,
  onChange,
  ...format
}) => {
  const touch = useTouchUi();
  const sliderRef = useRef<HTMLInputElement>(null);
  const fieldRef = useRef<HTMLInputElement>(null);
  /** Text being typed; null = not typing. */
  const [draft, setDraft] = useState<string | null>(null);
  /** The last reset, until the value is changed in another way. */
  const [lastReset, setLastReset] = useState<{ from: number; to: number } | null>(null);
  const cancelled = useRef(false);
  const typing = draft !== null;
  const atDefault = defaultValue !== undefined && sameNumber(value, defaultValue);
  // The initial value can change too (time of day): then there is nothing to go back to.
  const beforeReset = atDefault && lastReset?.to === defaultValue ? lastReset.from : null;

  const focusSlider = () => sliderRef.current?.focus({ preventScroll: true });
  const change = (next: number) => {
    setLastReset(null);
    if (!sameNumber(next, value)) onChange(next);
  };
  const stepBy = (delta: number) => {
    // Steps from what is typed so far, if that is a number.
    const from = draft === null ? value : (parseNumber(draft, format) ?? value);
    const next = stepNumber(from, delta, format);
    if (typing) setDraft(numberText(next, format));
    change(next);
  };
  const resetOrRestore = () => {
    if (defaultValue === undefined) return;
    if (beforeReset !== null) {
      onChange(beforeReset);
      setLastReset(null);
    } else if (!atDefault) {
      onChange(defaultValue);
      setLastReset({ from: value, to: defaultValue });
    }
    focusSlider();
  };
  const commit = () => {
    if (draft === null || cancelled.current) return;
    // Left as it was: keep the digits the display does not show.
    const next = draft === numberText(value, format) ? null : parseNumber(draft, format);
    if (next !== null) change(next);
    setDraft(null);
  };

  useEffect(() => {
    const field = fieldRef.current;
    if (!typing || !field) return;
    field.focus({ preventScroll: true });
    // Opened with the pencil: typing replaces the number. Opened by a digit: go on after it.
    if (field.value === numberText(value, format)) field.select();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [typing]);

  // Handled keys stop here, so they do not also run the studio's own shortcuts.
  const onArrowKey = (e: React.KeyboardEvent): boolean => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return false;
    if (e.ctrlKey || e.metaKey || e.altKey || e.nativeEvent.isComposing) return false;
    e.preventDefault();
    e.stopPropagation();
    stepBy((e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1));
    return true;
  };
  const onSliderKey = (e: React.KeyboardEvent) => {
    if (onArrowKey(e) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (!/^[0-9.-]$/.test(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    setDraft(e.key);
  };
  const onFieldKey = (e: React.KeyboardEvent) => {
    if (onArrowKey(e) || e.nativeEvent.isComposing) return;
    if (e.key !== 'Enter' && e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    cancelled.current = e.key === 'Escape';
    focusSlider(); // leaving the field takes the number over, unless cancelled
    cancelled.current = false;
    setDraft(null);
  };

  const track = logScale
    ? { min: Math.log2(format.min), max: Math.log2(format.max), step: 0.01, value: Math.log2(value) }
    : { min: format.min, max: format.max, step, value };
  const onSlide = (position: number) =>
    change(logScale ? stepNumber(Math.round(Math.pow(2, position) / step) * step, 0, format) : position);

  const text = size === 'md' ? 'text-xs' : 'text-[11px]';
  const shown = formatNumber(value, format);
  const resetHint = beforeReset !== null
    ? `押すと元の値（${formatNumber(beforeReset, format)}）に戻します`
    : atDefault
      ? '初期値です'
      : defaultValue === undefined
        ? undefined
        : `押すと初期値（${formatNumber(defaultValue, format)}）に戻します`;

  const stepButton = (dir: 1 | -1) => {
    const Icon = touch ? (dir > 0 ? Plus : Minus) : dir > 0 ? ChevronUp : ChevronDown;
    return (
      <button
        key={dir}
        type="button"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => {
          stepBy(dir * step * (e.shiftKey ? 10 : 1));
          if (!typing) focusSlider();
        }}
        title={`${dir > 0 ? '増やす（↑キー' : '減らす（↓キー'}、Shift で10倍）`}
        aria-label={`${label} を${dir > 0 ? '増やす' : '減らす'}`}
        className={
          touch
            ? 'flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/8 text-zinc-200 active:bg-white/20'
            : `${ICON_BUTTON} h-5 w-5`
        }
      >
        <Icon className={touch ? 'h-4 w-4' : 'h-3.5 w-3.5'} aria-hidden="true" />
      </button>
    );
  };
  const slider = (
    <input
      ref={sliderRef}
      id={id}
      type="range"
      {...track}
      aria-valuetext={shown}
      disabled={disabled}
      onChange={(e) => onSlide(parseFloat(e.target.value))}
      onKeyDown={onSliderKey}
      className="studio-slider min-w-0"
    />
  );
  const end = (i: 0 | 1) => ends && <span className="shrink-0 text-[10px] text-zinc-400">{ends[i]}</span>;

  return (
    <div
      data-slider=""
      className={`${size === 'md' ? 'py-2' : 'py-1'} ${
        disabled ? 'opacity-45 pointer-events-none' : muted ? 'opacity-65' : ''
      }`}
    >
      <div className={`flex items-center justify-between gap-1 ${size === 'md' ? 'mb-1.5' : 'mb-0.5'}`}>
        <label htmlFor={id} className={`${text} min-w-0 font-medium text-zinc-200`}>
          {label}
          {note && <span className="ml-1.5 text-[10px] font-normal text-zinc-400">{note}</span>}
        </label>
        <div className="flex shrink-0 items-center">
          {typing ? (
            <input
              ref={fieldRef}
              id={`${id}-field`}
              type="text"
              // The iPhone number pad has no minus key.
              inputMode={format.min < 0 ? 'text' : 'decimal'}
              autoComplete="off"
              aria-label={`${label} の数値`}
              title="Enter で決定、Esc で取り消し、↑↓ で増減（Shift で10倍）"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={onFieldKey}
              onBlur={commit}
              className={`${text} h-5 w-16 rounded border border-[#e5a93c] bg-[#0d1016] px-1 text-right font-mono-tabular text-zinc-100 focus:outline-none`}
            />
          ) : defaultValue === undefined ? (
            <span className={`${text} px-1 font-mono-tabular text-zinc-300`}>{shown}</span>
          ) : (
            <button
              id={`${id}-reset`}
              type="button"
              disabled={disabled}
              onClick={resetOrRestore}
              title={resetHint}
              aria-label={`${label} ${shown}、${resetHint}`}
              className={`${text} h-5 rounded px-1 font-mono-tabular cursor-pointer hover:bg-white/10 focus-visible:outline-1 focus-visible:outline-[#e5a93c] ${
                atDefault ? 'text-zinc-300' : 'text-[#f5ca73] underline decoration-dotted underline-offset-2'
              }`}
            >
              {shown}
            </button>
          )}
          <button
            type="button"
            disabled={disabled}
            // Keeps the field from closing (and opening again) under the click.
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => (typing ? fieldRef.current?.focus() : setDraft(numberText(value, format)))}
            title="数値を入力"
            aria-label={`${label} を数値で入力`}
            className={touch ? `${ICON_BUTTON} -mr-2 h-9 w-9` : `${ICON_BUTTON} h-5 w-5`}
          >
            <Pencil className="h-3 w-3" aria-hidden="true" />
          </button>
          {!touch && ([1, -1] as const).map(stepButton)}
        </div>
      </div>
      {touch ? (
        <div className="flex items-center gap-2.5">
          {stepButton(-1)}
          {end(0)}
          {slider}
          {end(1)}
          {stepButton(1)}
        </div>
      ) : (
        <div className="flex items-center gap-2">
          {end(0)}
          {slider}
          {end(1)}
        </div>
      )}
    </div>
  );
};
