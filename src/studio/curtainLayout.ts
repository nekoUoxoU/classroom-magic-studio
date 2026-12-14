import { DEFAULT_CURTAIN_SPEC } from './curtain';
import { WINDOW_BAY_CENTERS_Z } from './windAndWindow';

/**
 * Layout of the window-side curtain panels on the single curtain track (x = -4.76).
 *
 * The original classroom had 6 panels of 1.18m, centred on the 6 structural piers
 * (z = ±5.75, ±3.45, ±1.15). The layout below reproduces exactly that for the defaults and
 * spreads any other count/width evenly between the same outer edges (z = ±6.34).
 */

/** 5 window bays: at least one panel at each end of the window run. */
export const CURTAIN_COUNT_MIN = 2;
/** Two panels per window bay plus the two end piers. Also the shader's per-panel array size. */
export const CURTAIN_COUNT_MAX = 12;
export const CURTAIN_COUNT_DEFAULT = 6;

export const CURTAIN_WIDTH_MIN = 0.6;
export const CURTAIN_WIDTH_MAX = 2.0;
export const CURTAIN_WIDTH_DEFAULT = DEFAULT_CURTAIN_SPEC.width; // 1.18m

/** Outer edge of the end panels (z = ±6.34): 5.75 + 1.18 / 2, inside the front/back walls. */
export const CURTAIN_LAYOUT_HALF_SPAN = 5.75 + CURTAIN_WIDTH_DEFAULT / 2;

/** Half of a window bay's clear opening (frame width 1.96m). */
const WINDOW_BAY_HALF_WIDTH = 0.98;

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export interface CurtainLayoutSettings {
  curtainCount: number;
  curtainWidth: number;
}

/** Clamps count (integer) and width (metres) to their ranges; missing/invalid values fall back to defaults. */
export function clampCurtainLayout(
  count: number | undefined,
  width: number | undefined,
): CurtainLayoutSettings {
  const c = Number.isFinite(count) ? Math.round(count as number) : CURTAIN_COUNT_DEFAULT;
  const w = Number.isFinite(width) ? (width as number) : CURTAIN_WIDTH_DEFAULT;
  return {
    curtainCount: clamp(c, CURTAIN_COUNT_MIN, CURTAIN_COUNT_MAX),
    curtainWidth: clamp(w, CURTAIN_WIDTH_MIN, CURTAIN_WIDTH_MAX),
  };
}

/** Widest panel that still fits `count` panels side by side within the track span. */
export function computeMaxCurtainWidthForCount(count: number): number {
  const { curtainCount } = clampCurtainLayout(count, CURTAIN_WIDTH_DEFAULT);
  return Math.min(CURTAIN_WIDTH_MAX, (2 * CURTAIN_LAYOUT_HALF_SPAN) / curtainCount);
}

/**
 * Width actually built: the requested width, reduced if `count` panels of that width would
 * overlap each other on the single track (all panels hang on the same plane).
 */
export function computeEffectiveCurtainWidth(count: number, width: number): number {
  const layout = clampCurtainLayout(count, width);
  return Math.min(layout.curtainWidth, computeMaxCurtainWidthForCount(layout.curtainCount));
}

/** Panel centres along the window wall (z), evenly spaced, outer edges at ±CURTAIN_LAYOUT_HALF_SPAN. */
export function computeCurtainPanelCentersZ(count: number, width: number): number[] {
  const { curtainCount } = clampCurtainLayout(count, width);
  const w = computeEffectiveCurtainWidth(curtainCount, width);
  if (curtainCount === 1) return [0];
  const endZ = CURTAIN_LAYOUT_HALF_SPAN - w / 2;
  const pitch = (2 * endZ) / (curtainCount - 1);
  return Array.from({ length: curtainCount }, (_, i) => -endZ + i * pitch);
}

/**
 * Fold count and horizontal mesh resolution scaled with the panel width, so a wider or narrower
 * panel keeps the same fold spacing and cloth detail as the default 1.18m panel (7 folds, 78 cols).
 */
export function computeCurtainMeshDetail(
  width: number,
  baseSegX: number,
): { pleats: number; segX: number } {
  const ratio = width / CURTAIN_WIDTH_DEFAULT;
  return {
    pleats: Math.max(3, Math.round(DEFAULT_CURTAIN_SPEC.pleats * ratio)),
    segX: Math.max(24, Math.round(baseSegX * ratio)),
  };
}

/**
 * Window openness felt by a curtain panel hanging at `panelZ`: the same rule as the original
 * per-pier mapping (end panels follow the end bay, a panel between two bays mixes both with a
 * directional bias), generalised to any panel position.
 */
export function computeCurtainWindowOpennessAtZ(
  bayOpenness: readonly number[],
  panelZ: number,
  directionDeg = 0,
): number {
  const centers = WINDOW_BAY_CENTERS_Z;
  const last = centers.length - 1;
  const open = (i: number) => clamp(bayOpenness[i] ?? 0, 0, 1);

  if (panelZ <= centers[0]) return open(0);
  if (panelZ >= centers[last]) return open(last);

  // Bay directly behind the panel centre: the panel follows that window
  let back = 1;
  while (back < last && centers[back] < panelZ) back++;
  const front = back - 1;

  const frontBay = open(front);
  const backBay = open(back);
  // Panel centre inside a bay opening and away from the pier: it hangs in front of that window only
  const inFront = Math.abs(panelZ - centers[front]) < WINDOW_BAY_HALF_WIDTH - 0.25;
  const inBack = Math.abs(panelZ - centers[back]) < WINDOW_BAY_HALF_WIDTH - 0.25;
  if (inFront && !inBack) return frontBay;
  if (inBack && !inFront) return backBay;

  const dirShift = clamp(directionDeg / 65, -1, 1) * 0.18;
  const weightedAvg = frontBay * (0.5 + dirShift) + backBay * (0.5 - dirShift);
  const dominant = Math.max(frontBay, backBay);
  return clamp(dominant * 0.55 + weightedAvg * 0.45, 0, 1);
}
