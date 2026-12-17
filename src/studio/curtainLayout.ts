import { DEFAULT_CURTAIN_SPEC } from './curtain';
import {
  WINDOW_BAY_CENTERS_Z,
  WINDOW_BAY_COUNT,
  WINDOW_GEOMETRY_SPEC,
  windowSideHasPier,
} from './windAndWindow';

/**
 * Window-side curtains: 1-8 panels assigned to the 4 windows (one or two per window).
 *
 * All panels hang on the single track in front of the window wall. Each panel has a fixed
 * "stack" edge (where it gathers when opened) and a leading edge that travels along the track.
 * Closed, every assigned window is covered from frame to frame, the outer edges overlapping the
 * piers, so light only comes in through the gaps the user leaves (centre / edges / hem).
 *
 * Coordinates: z along the window wall (metres, front = blackboard side is negative).
 */

export const CURTAIN_COUNT_MIN = 1;
/** Two panels per window. Also the shader's per-panel array size. */
export const CURTAIN_COUNT_MAX = 8;
export const CURTAIN_COUNT_DEFAULT = 8;

/** Order in which windows receive a panel (window indices, front to back = 0..3): centre out, alternating. */
export const CURTAIN_WINDOW_ORDER = [1, 2, 0, 3] as const;

/** How far a closed panel's outer edge reaches over the pier next to the window (metres). */
export const CURTAIN_PIER_OVERLAP = 0.28;
/**
 * Where two windows meet frame to frame (no pier), each closed panel reaches this far past its
 * own bay so the neighbouring windows' curtains overlap slightly instead of leaving a slit.
 */
export const CURTAIN_SHARED_FRAME_OVERLAP = 0.03;
/** Extra depth for the outer windows' curtains so they never z-fight with the inner windows'. */
export const CURTAIN_OUTER_WINDOW_DEPTH_OFFSET = 0.006;
/** With no centre gap, the two panels of a window overlap by this much on each side of the centre. */
export const CURTAIN_MEETING_OVERLAP = 0.02;
/** Panels of a pair hang this much apart in depth so the overlapping cloth never z-fights. */
export const CURTAIN_PAIR_DEPTH_OFFSET = 0.012;
/** Width of the gathered stack relative to the closed width (= the former 1 − 0.68 at full open). */
export const CURTAIN_OPEN_GATHER = 0.68;

/** Gap limits (centimetres). */
export const CURTAIN_GAP_CENTER_MAX_CM = 5;
export const CURTAIN_GAP_EDGE_MAX_CM = 5;
export const CURTAIN_GAP_HEM_MAX_CM = 10;
export const CURTAIN_GAP_DEFAULTS_CM = { center: 1.5, edge: 1.0, hem: 3.0 } as const;

/**
 * Distance of the curtain track / cloth from the window wall surface into the room. Kept in front
 * of the wall pillars (WALL_PILLAR_PROTRUSION 0.17) so folds never cut into them.
 */
export const CURTAIN_TRACK_OFFSET_X = 0.21;
export const CURTAIN_WALL_OFFSET_X = 0.22;

/** Curtain panel hang: centre y, height, top / bottom (metres). */
export const CURTAIN_PANEL_CENTER_Y = 1.77;
export const CURTAIN_PANEL_HEIGHT = DEFAULT_CURTAIN_SPEC.height;
export const CURTAIN_TOP_Y = CURTAIN_PANEL_CENTER_Y + CURTAIN_PANEL_HEIGHT / 2;
export const CURTAIN_FULL_BOTTOM_Y = CURTAIN_PANEL_CENTER_Y - CURTAIN_PANEL_HEIGHT / 2;
/** Top of the window sill: a hem gap is measured from here. */
export const WINDOW_SILL_TOP_Y = 0.95;

const BAY_HALF = WINDOW_GEOMETRY_SPEC.bayWidth / 2;
const CLEAR_HALF = WINDOW_GEOMETRY_SPEC.frameClearWidth / 2;

/** Stack side of a single panel: inner windows gather toward the centre pier, outer ones toward the ends. */
const SINGLE_STACK_DIR: readonly number[] = [-1, 1, -1, 1];

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function finiteOr(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** 1-8 panels; missing values default to 8 and older settings (2-12) are clamped. */
export function clampCurtainCount(count: unknown): number {
  return clamp(Math.round(finiteOr(count, CURTAIN_COUNT_DEFAULT)), CURTAIN_COUNT_MIN, CURTAIN_COUNT_MAX);
}

/** Panels per window (index 0 = blackboard side): centre windows first, then outwards. */
export function computeCurtainsPerWindow(count: unknown): number[] {
  const n = clampCurtainCount(count);
  const per = new Array<number>(WINDOW_BAY_COUNT).fill(0);
  for (let i = 0; i < n; i++) {
    per[CURTAIN_WINDOW_ORDER[i % WINDOW_BAY_COUNT]] += 1;
  }
  return per;
}

export interface CurtainGaps {
  /** Gap left between the two panels of a window when closed (metres). */
  center: number;
  /** Gap left between a closed panel's outer edge and the window frame (metres). */
  edge: number;
  /** Gap between the hem and the window sill (metres); 0 = the hem hangs below the sill. */
  hem: number;
}

export function clampCurtainGapsCm(
  centerCm: unknown,
  edgeCm: unknown,
  hemCm: unknown,
): { center: number; edge: number; hem: number } {
  return {
    center: clamp(finiteOr(centerCm, CURTAIN_GAP_DEFAULTS_CM.center), 0, CURTAIN_GAP_CENTER_MAX_CM),
    edge: clamp(finiteOr(edgeCm, CURTAIN_GAP_DEFAULTS_CM.edge), 0, CURTAIN_GAP_EDGE_MAX_CM),
    hem: clamp(finiteOr(hemCm, CURTAIN_GAP_DEFAULTS_CM.hem), 0, CURTAIN_GAP_HEM_MAX_CM),
  };
}

export function curtainGapsFromCm(cm: { center: number; edge: number; hem: number }): CurtainGaps {
  return { center: cm.center / 100, edge: cm.edge / 100, hem: cm.hem / 100 };
}

export interface CurtainPanelSpec {
  /** Panel index (sorted along z); also its wind-weight slot. */
  index: number;
  windowIndex: number;
  role: 'single' | 'front' | 'back';
  /** Edge that stays put on the track (the panel gathers against it when opened). */
  fixedEdgeZ: number;
  /** Leading edge position when fully closed. */
  closedLeadZ: number;
  /** Closed (= cloth) width in metres. */
  width: number;
  /** +1 if the leading edge lies at larger z than the fixed edge, −1 otherwise. */
  dir: 1 | -1;
  /** Depth offset into the room (metres), separating the panels of a pair. */
  depthOffset: number;
}

/**
 * Outer edge of a window's curtain coverage on one side: over the pier (or, where two windows
 * meet, just past the shared frame), or inside the frame by the edge gap.
 */
function outerEdgeZ(w: number, cz: number, side: -1 | 1, edgeGap: number): number {
  const overlap = windowSideHasPier(w, side) ? CURTAIN_PIER_OVERLAP : CURTAIN_SHARED_FRAME_OVERLAP;
  const reach = edgeGap > 1e-4 ? CLEAR_HALF - edgeGap : BAY_HALF + overlap;
  return cz + side * reach;
}

/** Layout of every panel for a count and gaps, sorted along the wall. */
export function computeCurtainPanelSpecs(count: unknown, gaps: CurtainGaps): CurtainPanelSpec[] {
  const per = computeCurtainsPerWindow(count);
  const out: Omit<CurtainPanelSpec, 'index'>[] = [];
  const centerGap = Math.max(0, gaps.center);
  const meet = centerGap > 1e-4 ? -centerGap / 2 : CURTAIN_MEETING_OVERLAP;
  for (let w = 0; w < WINDOW_BAY_COUNT; w++) {
    const cz = WINDOW_BAY_CENTERS_Z[w];
    const outerDepth = w === 0 || w === WINDOW_BAY_COUNT - 1 ? CURTAIN_OUTER_WINDOW_DEPTH_OFFSET : 0;
    if (per[w] === 1) {
      const stack = SINGLE_STACK_DIR[w] as -1 | 1;
      const fixedEdgeZ = outerEdgeZ(w, cz, stack, gaps.edge);
      const closedLeadZ = outerEdgeZ(w, cz, (-stack) as -1 | 1, gaps.edge);
      out.push({
        windowIndex: w,
        role: 'single',
        fixedEdgeZ,
        closedLeadZ,
        width: Math.abs(closedLeadZ - fixedEdgeZ),
        dir: closedLeadZ > fixedEdgeZ ? 1 : -1,
        depthOffset: outerDepth,
      });
    } else if (per[w] === 2) {
      const frontFixed = outerEdgeZ(w, cz, -1, gaps.edge);
      const frontLead = cz + meet;
      const backFixed = outerEdgeZ(w, cz, 1, gaps.edge);
      const backLead = cz - meet;
      out.push({
        windowIndex: w,
        role: 'front',
        fixedEdgeZ: frontFixed,
        closedLeadZ: frontLead,
        width: frontLead - frontFixed,
        dir: 1,
        depthOffset: outerDepth,
      });
      out.push({
        windowIndex: w,
        role: 'back',
        fixedEdgeZ: backFixed,
        closedLeadZ: backLead,
        width: backFixed - backLead,
        dir: -1,
        depthOffset: CURTAIN_PAIR_DEPTH_OFFSET + outerDepth,
      });
    }
  }
  return out.map((s, index) => ({ ...s, index }));
}

/** Width of the drawn panel at an openness (0 closed .. 1 open), relative to its closed width. */
export function computeCurtainWidthScale(openness: number): number {
  return 1 - clamp(openness, 0, 1) * CURTAIN_OPEN_GATHER;
}

/**
 * Where a panel hangs at an openness: its fixed edge stays on the track, the leading edge moves
 * toward it, so the cloth gathers against one side instead of shrinking around its centre.
 */
export function computeCurtainPanelPlacement(
  spec: CurtainPanelSpec,
  openness: number,
): { centerZ: number; widthScale: number; leadZ: number } {
  const widthScale = computeCurtainWidthScale(openness);
  const visible = spec.width * widthScale;
  return {
    centerZ: spec.fixedEdgeZ + spec.dir * (visible / 2),
    widthScale,
    leadZ: spec.fixedEdgeZ + spec.dir * visible,
  };
}

/**
 * Folds get deeper as the cloth gathers (the cloth keeps its length); kept small enough that the
 * window-side fold crests stay clear of the sill.
 */
export function computeCurtainGatherDepthScale(widthScale: number): number {
  return Math.min(1.35, 1 / Math.sqrt(Math.max(0.05, widthScale)));
}

/**
 * Vertical placement for a hem gap: 0 keeps the full-length panel (hem below the sill); a gap
 * raises the hem to the sill top plus the gap, shortening the panel from below.
 */
export function computeCurtainHemPlacement(hemGap: number): { scaleY: number; centerY: number; bottomY: number } {
  const bottomY = hemGap > 1e-4 ? WINDOW_SILL_TOP_Y + hemGap : CURTAIN_FULL_BOTTOM_Y;
  const height = CURTAIN_TOP_Y - bottomY;
  return {
    scaleY: height / CURTAIN_PANEL_HEIGHT,
    centerY: (CURTAIN_TOP_Y + bottomY) / 2,
    bottomY,
  };
}

/** Clear opening of a window along the wall. */
export function windowClearSpan(windowIndex: number): [number, number] {
  const cz = WINDOW_BAY_CENTERS_Z[windowIndex];
  return [cz - CLEAR_HALF, cz + CLEAR_HALF];
}

/**
 * Fraction (0..1) of each window's clear opening covered by curtains at an openness (union of
 * the panels' spans, along the wall).
 */
export function computeWindowCurtainCoverage(
  specs: readonly CurtainPanelSpec[],
  openness: number,
): number[] {
  const cover = new Array<number>(WINDOW_BAY_COUNT).fill(0);
  for (let w = 0; w < WINDOW_BAY_COUNT; w++) {
    const [a, b] = windowClearSpan(w);
    const spans = specs
      .filter((s) => s.windowIndex === w)
      .map((s) => {
        const p = computeCurtainPanelPlacement(s, openness);
        const lo = Math.min(s.fixedEdgeZ, p.leadZ);
        const hi = Math.max(s.fixedEdgeZ, p.leadZ);
        return [Math.max(a, lo), Math.min(b, hi)] as [number, number];
      })
      .filter(([lo, hi]) => hi > lo)
      .sort((x, y) => x[0] - y[0]);
    let covered = 0;
    let curLo = -Infinity;
    let curHi = -Infinity;
    for (const [lo, hi] of spans) {
      if (lo > curHi) {
        if (curHi > curLo) covered += curHi - curLo;
        curLo = lo;
        curHi = hi;
      } else {
        curHi = Math.max(curHi, hi);
      }
    }
    if (curHi > curLo) covered += curHi - curLo;
    cover[w] = clamp(covered / (b - a), 0, 1);
  }
  return cover;
}

/**
 * Fold count and horizontal mesh resolution scaled with the panel width, so a wider or narrower
 * panel keeps the same fold spacing and cloth detail as the default 1.18m panel (7 folds, 78 cols).
 */
export function computeCurtainMeshDetail(
  width: number,
  baseSegX: number,
): { pleats: number; segX: number } {
  const ratio = width / DEFAULT_CURTAIN_SPEC.width;
  return {
    pleats: Math.max(3, Math.round(DEFAULT_CURTAIN_SPEC.pleats * ratio)),
    segX: Math.max(24, Math.round(baseSegX * ratio)),
  };
}

/** Identity of everything that changes the panel geometry / layout (a change rebuilds the panels). */
export function computeCurtainLayoutKey(count: unknown, gaps: CurtainGaps): string {
  return `${clampCurtainCount(count)}|${gaps.center.toFixed(4)}|${gaps.edge.toFixed(4)}`;
}
