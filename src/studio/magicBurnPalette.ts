import type { MagicBurnAction } from './types';

/**
 * Colour palettes of the magic circle's Burn Away effect (appear and disappear).
 *
 * Each palette keeps the same five-step gradation as the original hard-coded burn colours
 * (shader-space RGB, the values are fed to the shader unchanged):
 *  - char:  burnt band just behind the front (diffuse)
 *  - trail: faint smoulder on the ink behind the front (diffuse)
 *  - crest: ember crest on the front (diffuse)
 *  - deep / mid / core: emissive fire from the outer glow to the hottest core
 *
 * Only the burn front / afterglow uses these: the circle's ink, its glow colour, the light on
 * the surroundings, the flash and the sparks keep their own colours. To add a colour, add an
 * id to MAGIC_BURN_COLOR_IDS and an entry to MAGIC_BURN_PALETTES (and a label in the panel).
 */

export type Rgb = readonly [number, number, number];

export interface MagicBurnPalette {
  char: Rgb;
  trail: Rgb;
  crest: Rgb;
  deep: Rgb;
  mid: Rgb;
  core: Rgb;
}

export const MAGIC_BURN_COLOR_IDS = ['redOrange', 'crimson', 'orange', 'blue', 'green', 'purple'] as const;
export type MagicBurnColorId = (typeof MAGIC_BURN_COLOR_IDS)[number];

/** Default = the original burn colours, exactly. */
export const MAGIC_BURN_COLOR_DEFAULT: MagicBurnColorId = 'redOrange';

export const MAGIC_BURN_PALETTES: Record<MagicBurnColorId, MagicBurnPalette> = {
  // The original colours (unchanged values)
  redOrange: {
    char: [0.09, 0.04, 0.02],
    trail: [0.18, 0.07, 0.025],
    crest: [0.96, 0.44, 0.1],
    deep: [0.95, 0.18, 0.02],
    mid: [1.0, 0.54, 0.1],
    core: [1.0, 0.88, 0.52],
  },
  // Vivid scarlet: redder and a little darker than red-orange. The hottest core only
  // leans to amber (never white) so it does not blow out under bloom/tone mapping.
  crimson: {
    char: [0.07, 0.015, 0.012],
    trail: [0.16, 0.03, 0.025],
    crest: [0.72, 0.1, 0.06],
    deep: [0.42, 0.02, 0.015],
    mid: [0.72, 0.07, 0.04],
    core: [0.88, 0.24, 0.07],
  },
  orange: {
    char: [0.1, 0.05, 0.02],
    trail: [0.19, 0.09, 0.03],
    crest: [0.98, 0.56, 0.14],
    deep: [1.0, 0.32, 0.03],
    mid: [1.0, 0.64, 0.14],
    core: [1.0, 0.9, 0.6],
  },
  blue: {
    char: [0.03, 0.04, 0.08],
    trail: [0.05, 0.08, 0.18],
    crest: [0.25, 0.55, 0.98],
    deep: [0.05, 0.16, 0.95],
    mid: [0.24, 0.58, 1.0],
    core: [0.7, 0.88, 1.0],
  },
  green: {
    char: [0.03, 0.07, 0.03],
    trail: [0.05, 0.15, 0.05],
    crest: [0.3, 0.85, 0.25],
    deep: [0.05, 0.62, 0.1],
    mid: [0.28, 0.8, 0.25],
    core: [0.82, 1.0, 0.7],
  },
  purple: {
    char: [0.06, 0.03, 0.08],
    trail: [0.13, 0.05, 0.18],
    crest: [0.72, 0.35, 0.98],
    deep: [0.55, 0.08, 0.95],
    mid: [0.8, 0.4, 1.0],
    core: [0.95, 0.82, 1.0],
  },
};

export const MAGIC_BURN_COLOR_LABELS: Record<MagicBurnColorId, string> = {
  redOrange: '赤（赤橙）',
  crimson: '真紅',
  orange: 'オレンジ',
  blue: '青',
  green: '緑',
  purple: '紫',
};

export function isMagicBurnColorId(v: unknown): v is MagicBurnColorId {
  return typeof v === 'string' && (MAGIC_BURN_COLOR_IDS as readonly string[]).includes(v);
}

/** Unknown / missing values (older settings) fall back to the original colours. */
export function resolveMagicBurnColorId(v: unknown): MagicBurnColorId {
  return isMagicBurnColorId(v) ? v : MAGIC_BURN_COLOR_DEFAULT;
}

/**
 * Palette used for a burn. The same colour is used for both the appear and the disappear
 * burn (the action is kept in the signature so callers stay explicit).
 */
export function resolveMagicBurnPalette(
  colorId: unknown,
  _action: MagicBurnAction,
): MagicBurnPalette {
  return MAGIC_BURN_PALETTES[resolveMagicBurnColorId(colorId)];
}

/** Rec. 709 luminance, used to keep every palette about as bright as the original. */
export function rgbLuminance(c: Rgb): number {
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
}

/** CSS colour of a palette's crest, for swatches in the UI. */
export function paletteSwatchCss(id: MagicBurnColorId): string {
  const p = MAGIC_BURN_PALETTES[id];
  const toHex = (v: number) =>
    Math.round(Math.min(1, Math.max(0, v)) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(p.mid[0])}${toHex(p.mid[1])}${toHex(p.mid[2])}`;
}
