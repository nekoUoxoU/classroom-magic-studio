import { computeMagicBurnDurationSec, type MagicBurnRuntimeState } from './magicBurn';
import type { MagicSettings, MagicSpinAfterAppear } from './types';

/**
 * Magic circle spin: one clockwise turn every 8 s, sharing the appear animation's timeline.
 *
 * Only the circle's own textures (ink + emissive mask) are rotated, by rotating their
 * sampling coordinates in the shader. The Burn Away front, flames, sparks, the paper and
 * the background stay in paper / screen space and are not affected.
 *
 * After the appear completes the spin either continues ('continue', default) or holds the
 * angle reached at the completion moment ('stop').
 */
export const MAGIC_CIRCLE_SPIN_PERIOD_SEC = 8;

/** Paper width / height (14:9). Paper UVs are converted to paper-height units with it. */
export const MAGIC_PAPER_UV_ASPECT = 14 / 9;

/**
 * Pixel density of the baked circle texture: pixels per paper height. Same density as the
 * former 1120×720 paper-shaped texture, so strokes keep their exact sharpness and width.
 */
export const MAGIC_CIRCLE_TEX_PX_PER_PAPER_HEIGHT = 720;

/** Fully transparent border (px) kept around the circle in its square texture. */
export const MAGIC_CIRCLE_TEX_PADDING_PX = 4;

/** Wraps spin time into [0, period) so it never loses float precision during long sessions. */
export function wrapCircleSpinTime(timeSec: number): number {
  const p = MAGIC_CIRCLE_SPIN_PERIOD_SEC;
  if (!Number.isFinite(timeSec)) return 0;
  return ((timeSec % p) + p) % p;
}

/** Clockwise spin angle in radians for a time on the spin timeline (0 at appear start). */
export function computeCircleSpinAngle(timeSec: number): number {
  return (wrapCircleSpinTime(timeSec) / MAGIC_CIRCLE_SPIN_PERIOD_SEC) * Math.PI * 2;
}

/**
 * Advances the live spin clock alongside the Burn Away runtime (pass the state *before*
 * stepping it by the same dt).
 *  - appear playing: always spins. In 'stop' mode only the time the appear still needs is
 *    added, so the clock lands exactly on the completion moment (no overshoot, no rewind).
 *  - appear completed: spins in 'continue', holds in 'stop'.
 *  - disappear playing: spins in 'continue', holds in 'stop' (the spin already stopped).
 *  - paused / idle / disappear completed (hidden): holds.
 */
export function advanceCircleSpinTime(
  spinTime: number,
  dt: number,
  runtime: MagicBurnRuntimeState,
  mode: MagicSpinAfterAppear = 'continue',
  burnSpeed = 1,
): number {
  if (!(dt > 0)) return spinTime;
  let advance = 0;
  if (runtime.status === 'playing' && runtime.action === 'appear') {
    advance =
      mode === 'stop'
        ? Math.min(dt, Math.max(0, 1 - runtime.progress) * computeMagicBurnDurationSec(burnSpeed))
        : dt;
  } else if (runtime.status === 'playing' && runtime.action === 'disappear') {
    advance = mode === 'stop' ? 0 : dt;
  } else if (runtime.status === 'completed' && runtime.action === 'appear') {
    advance = mode === 'stop' ? 0 : dt;
  }
  return advance > 0 ? wrapCircleSpinTime(spinTime + advance) : spinTime;
}

/** The spin restarts from 0 exactly when an appear animation (re)starts from the beginning. */
export function shouldResetCircleSpin(next: MagicBurnRuntimeState): boolean {
  return next.action === 'appear' && next.status === 'playing' && next.progress <= 0;
}

interface ExportSpinConfig {
  action: 'appear' | 'disappear';
  durationSec: number;
  startProgress: number;
  endProgress: number;
}

/** Length of the full (0→1) transition an export clip is paced at. */
function exportFullTransitionSec(config: ExportSpinConfig): number {
  const span = Math.abs(config.endProgress - config.startProgress);
  return span > 1e-4 ? config.durationSec / span : config.durationSec;
}

/**
 * Spin time at the first frame of an exported clip, on the same timeline as the live preview:
 * a clip starting at progress p begins p × (full transition length) after appear start.
 * Disappear clips continue from where a full appear clip with the same pacing ends.
 */
export function computeExportSpinTimeOffset(config: ExportSpinConfig): number {
  const full = exportFullTransitionSec(config);
  const start = Math.min(1, Math.max(0, config.startProgress));
  const appearOffset = config.action === 'disappear' ? full : 0;
  return wrapCircleSpinTime(appearOffset + start * full);
}

/**
 * Spin time of an exported frame at clip time `timeSec` (frame / fps).
 *  - 'continue': exactly one clockwise turn per 8 s of clip time.
 *  - 'stop': same as 'continue' until the appear completes, then held at that angle;
 *    disappear clips hold the appear-completion angle throughout.
 */
export function computeExportSpinTime(
  config: ExportSpinConfig,
  mode: MagicSpinAfterAppear,
  timeSec: number,
): number {
  if (mode !== 'stop') return computeExportSpinTimeOffset(config) + timeSec;
  const full = exportFullTransitionSec(config);
  if (config.action === 'disappear') return full;
  const start = Math.min(1, Math.max(0, config.startProgress));
  return Math.min(start * full + timeSec, full);
}

/**
 * Circle centre in paper UV space (v up). Mirrors the canvas placement the circle has always
 * used: centre = (0.5 + offsetX × 0.8, 0.5 + offsetY × 0.8) of the sheet, canvas y down.
 */
export function computeCircleSpinPivotUv(
  settings: Pick<MagicSettings, 'circleOffsetX' | 'circleOffsetY'>,
): { x: number; y: number } {
  return {
    x: 0.5 + settings.circleOffsetX * 0.8,
    y: 0.5 - settings.circleOffsetY * 0.8,
  };
}

/**
 * Side (px) of the square circle texture: large enough that the drawn image (drawW × drawH,
 * at any static or spin angle) always fits, plus a transparent border. Rounded up to even.
 */
export function computeCircleTextureSidePx(drawW: number, drawH: number): number {
  const side = Math.ceil(Math.hypot(drawW, drawH)) + MAGIC_CIRCLE_TEX_PADDING_PX * 2;
  return side + (side % 2);
}

/** Side of the square circle texture expressed in paper heights (shader uniform). */
export function computeCircleTextureSpan(sidePx: number): number {
  return sidePx / MAGIC_CIRCLE_TEX_PX_PER_PAPER_HEIGHT;
}

/**
 * Maps a paper UV to the square circle texture's UV, rotated clockwise by `angle` around the
 * circle centre (CPU mirror of the GLSL in RitualPaperRig, used by tests).
 * `span` is the square texture's side in paper heights; its centre is the circle centre.
 */
export function paperUvToCircleTexUv(
  uv: { x: number; y: number },
  pivot: { x: number; y: number },
  angle: number,
  span: number,
): { x: number; y: number } {
  const dx = (uv.x - pivot.x) * MAGIC_PAPER_UV_ASPECT;
  const dy = uv.y - pivot.y;
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return {
    x: (c * dx - s * dy) / span + 0.5,
    y: (s * dx + c * dy) / span + 0.5,
  };
}
