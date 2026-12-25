/** Reading, stepping and showing the numbers next to the sliders. Values are in scene units. */
export interface NumericFormat {
  min: number;
  max: number;
  /** Digits after the decimal point, as shown. Typed values are rounded to this. */
  decimals: number;
  /** Shown number = value × factor (100 shows metres as cm). */
  factor?: number;
  unit?: string;
  /** Show "+" on positive values and 0. */
  signed?: boolean;
  /** Angles: go round past the ends instead of stopping there. */
  wrap?: boolean;
}

/** Drops what the display would not show, without floating point leftovers. */
function roundToShown(value: number, f: NumericFormat): number {
  const factor = f.factor ?? 1;
  return Number((Number((value * factor).toFixed(f.decimals)) / factor).toFixed(9)) + 0;
}

export function limitNumber(value: number, f: NumericFormat): number {
  if (f.wrap && (value < f.min || value > f.max)) {
    return ((((value - f.min) % 360) + 360) % 360) + f.min;
  }
  return Math.min(f.max, Math.max(f.min, value));
}

/** The bare number as shown, without sign prefix or unit: what the text field starts with. */
export function numberText(value: number, f: NumericFormat): string {
  return (roundToShown(value, f) * (f.factor ?? 1)).toFixed(f.decimals);
}

export function formatNumber(value: number, f: NumericFormat): string {
  const text = numberText(value, f);
  return `${f.signed && !text.startsWith('-') ? '+' : ''}${text}${f.unit ?? ''}`;
}

/** Typed text to a value. Full-width digits and a trailing unit are fine; null when it is no number. */
export function parseNumber(text: string, f: NumericFormat): number | null {
  const plain = text.normalize('NFKC').replace(/[−–—ー‐]/g, '-').replace(/。/g, '.').trim();
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+))\s*([^\d\s.,+-]*)$/.exec(plain);
  if (!match) return null;
  return limitNumber(roundToShown(Number(match[1]) / (f.factor ?? 1), f), f);
}

export function stepNumber(value: number, delta: number, f: NumericFormat): number {
  return limitNumber(roundToShown(value + delta, f), f);
}

export function sameNumber(a: number, b: number): boolean {
  return Math.abs(a - b) < 1e-6;
}
