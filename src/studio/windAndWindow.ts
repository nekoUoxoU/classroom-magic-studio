import type {
  CurtainWindSettings,
  WindStrengthPreset,
  WindowSettings,
} from './types';

/**
 * Window wall layout (z along the wall, metres). Exactly 4 window bays, two on each side of the
 * centre pier, between the two end piers. The two windows on each side sit frame to frame (no
 * pier between them). Along the wall, from the front (blackboard) end:
 *   end wall 0.82 | bay 2.64 | bay 2.64 | centre pier 0.60 | bay 2.64 | bay 2.64 | end wall 0.82
 * The run of windows keeps its former outer ends (z = ±5.58); the end walls reach the room
 * corners (z = ±6.4), so there is no opening beyond the last windows.
 */
export const WINDOW_BAY_COUNT = 4;
/** Width of the pier (and of the floor-to-ceiling wall pillar) in the middle of the wall. */
export const WINDOW_CENTER_PIER_WIDTH = 0.6;
/** Half length of the window wall (room depth 12.8 m / 2): the end piers fill up to here. */
export const WINDOW_WALL_HALF_LENGTH = 6.4;
/** Width of the solid wall at both ends of the window run (from the run's end to the room corner). */
export const WINDOW_END_PIER_WIDTH = WINDOW_WALL_HALF_LENGTH - 5.58;
/** Outer end of the window run (unchanged from the former 5-bay layout). */
export const WINDOW_RUN_HALF_SPAN = 5.58;
/** Two bays fill each half of the run between the centre pier and the end pier: 2.64 m. */
export const WINDOW_BAY_WIDTH = (WINDOW_RUN_HALF_SPAN - WINDOW_CENTER_PIER_WIDTH / 2) / 2;

const INNER_BAY_CENTER = WINDOW_CENTER_PIER_WIDTH / 2 + WINDOW_BAY_WIDTH / 2; // 1.62
const OUTER_BAY_CENTER = INNER_BAY_CENTER + WINDOW_BAY_WIDTH; // 4.26

export const WINDOW_BAY_CENTERS_Z = [
  -OUTER_BAY_CENTER,
  -INNER_BAY_CENTER,
  INNER_BAY_CENTER,
  OUTER_BAY_CENTER,
] as const;

/** Structural piers between / around the bays (centre z and width). */
export const WINDOW_PIER_SPECS: ReadonlyArray<{ z: number; width: number }> = [
  { z: -(WINDOW_RUN_HALF_SPAN + WINDOW_END_PIER_WIDTH / 2), width: WINDOW_END_PIER_WIDTH },
  { z: 0, width: WINDOW_CENTER_PIER_WIDTH },
  { z: WINDOW_RUN_HALF_SPAN + WINDOW_END_PIER_WIDTH / 2, width: WINDOW_END_PIER_WIDTH },
];

/** Aluminium frame rail inset on each side of a bay (frame clear width = bay width − 0.08). */
const FRAME_INSET = 0.04;
/** The two sashes overlap by 3 cm at the bay centre when closed. */
const SASH_MEETING_OVERLAP = 0.03;
const FRAME_CLEAR_WIDTH = WINDOW_BAY_WIDTH - 2 * FRAME_INSET;
const SASH_WIDTH = (FRAME_CLEAR_WIDTH + SASH_MEETING_OVERLAP) / 2;
const CLOSED_SASH_OFFSET = (FRAME_CLEAR_WIDTH - SASH_WIDTH) / 2;

export const WINDOW_GEOMETRY_SPEC = {
  bayWidth: WINDOW_BAY_WIDTH,
  bayHeight: 1.72,
  frameClearWidth: FRAME_CLEAR_WIDTH,
  sashWidth: SASH_WIDTH,
  // Closed center offsets so outer stiles meet frame edges and inner stiles overlap 3cm at z = 0
  closedSashOffsetZ: CLOSED_SASH_OFFSET,
  // Max horizontal slide per sash (stops stacked cleanly at z = 0 inside frame rails)
  maxSlideOffsetZ: CLOSED_SASH_OFFSET,
  trackOffsetX: 0.015,
} as const;

/** Vertical centre of the window bays and the opening's bottom / top (y, metres). */
export const WINDOW_BAY_CENTER_Y = 1.8;

/**
 * Whether a bay's side (−1 = toward the blackboard, +1 = toward the back) borders a pier
 * (true) or the neighbouring window's frame (false).
 */
export function windowSideHasPier(bayIndex: number, side: -1 | 1): boolean {
  // Bays 0,1 | centre pier | bays 2,3: bays 0 and 3 border an end pier on their outer side,
  // bays 1 and 2 border the centre pier on their inner side.
  if (bayIndex === 0) return side === -1;
  if (bayIndex === 1) return side === 1;
  if (bayIndex === 2) return side === -1;
  return side === 1;
}

export type WindowOpennessTuple = [number, number, number, number];

/**
 * Per-window openness from settings of any age: 4 values as is; the former 5-window layout
 * maps its end windows to the end windows and averages the middle three into the inner two.
 */
export function normalizeIndividualOpenness(
  raw: readonly number[] | null | undefined,
): WindowOpennessTuple | null {
  if (!raw) return null;
  const v = (i: number) => clampVal(Number(raw[i] ?? 0), 0, 1);
  if (raw.length >= 5) {
    return [v(0), (v(1) + v(2)) / 2, (v(2) + v(3)) / 2, v(4)];
  }
  return [v(0), v(1), v(2), v(3)];
}

export const WIND_STRENGTH_PRESETS: Record<
  WindStrengthPreset,
  { labelJa: string; strength: number }
> = {
  weak: { labelJa: '弱い', strength: 0.38 },
  medium: { labelJa: '中', strength: 0.85 },
  strong: { labelJa: '強い', strength: 1.55 },
  storm: { labelJa: '暴風', strength: 3.2 },
};

/** Upper limit of the curtain wind strength (was 2.0; above ~2 the hem streams into the room). */
export const CURTAIN_WIND_STRENGTH_MAX = 4.0;

export const WIND_STRENGTH_PRESET_ORDER: readonly WindStrengthPreset[] = ['weak', 'medium', 'strong', 'storm'];

function clampVal(v: number, min: number, max: number): number {
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

export function clampWindowSettings(
  current: WindowSettings,
  patch: Partial<WindowSettings>,
): WindowSettings {
  const nextIndividual =
    patch.individualOpenness !== undefined
      ? patch.individualOpenness === null
        ? null
        : normalizeIndividualOpenness(patch.individualOpenness)
      : normalizeIndividualOpenness(current.individualOpenness);

  let nextOpenness =
    patch.openness !== undefined
      ? clampVal(patch.openness, 0, 1)
      : current.openness;

  let nextIsOpen =
    patch.isOpen !== undefined ? Boolean(patch.isOpen) : current.isOpen;

  if (patch.openness !== undefined && patch.isOpen === undefined) {
    nextIsOpen = nextOpenness > 0.005;
  } else if (patch.isOpen !== undefined && patch.openness === undefined) {
    if (!nextIsOpen) {
      nextOpenness = 0;
    } else if (nextOpenness <= 0.005) {
      nextOpenness = 1;
    }
  }

  return {
    isOpen: nextIsOpen,
    openness: nextOpenness,
    animationSpeed: clampVal(
      patch.animationSpeed ?? current.animationSpeed,
      0.25,
      3.0,
    ),
    individualOpenness: nextIndividual,
  };
}

export function clampCurtainWindSettings(
  current: CurtainWindSettings,
  patch: Partial<CurtainWindSettings>,
): CurtainWindSettings {
  return {
    enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : current.enabled,
    strength: clampVal(patch.strength ?? current.strength, 0, CURTAIN_WIND_STRENGTH_MAX),
    speed: clampVal(patch.speed ?? current.speed, 0.2, 2.5),
    directionDeg: clampVal(patch.directionDeg ?? current.directionDeg, -65, 65),
  };
}

export function getTargetBayOpenness(
  windows: WindowSettings,
  bayIndex: number,
): number {
  if (bayIndex < 0 || bayIndex >= WINDOW_BAY_COUNT) {
    return clampVal(windows.openness, 0, 1);
  }
  const individual = normalizeIndividualOpenness(windows.individualOpenness);
  if (individual) {
    return individual[bayIndex];
  }
  return clampVal(windows.openness, 0, 1);
}

/**
 * Computes left & right sash center Z positions inside a window bay.
 * Left sash starts on the -Z side and slides +Z; right sash starts on +Z and slides -Z.
 * Both remain strictly within the outer frame clear bounds (± frameClearWidth / 2).
 */
export function computeSlidingSashPositions(openness: number): {
  leftSashZ: number;
  rightSashZ: number;
  clearGapEachSide: number;
} {
  const o = clampVal(openness, 0, 1);
  const slide = o * WINDOW_GEOMETRY_SPEC.maxSlideOffsetZ;
  const leftSashZ = -WINDOW_GEOMETRY_SPEC.closedSashOffsetZ + slide;
  const rightSashZ = WINDOW_GEOMETRY_SPEC.closedSashOffsetZ - slide;
  return {
    leftSashZ,
    rightSashZ,
    clearGapEachSide: slide,
  };
}

/**
 * Frame-rate independent smooth damping step for sliding window sashes.
 */
export function stepWindowOpenness(
  current: number,
  target: number,
  speed: number,
  dt: number,
): number {
  const safeDt = Math.max(0, Math.min(0.1, dt));
  const safeTarget = clampVal(target, 0, 1);
  const diff = safeTarget - current;
  if (Math.abs(diff) < 0.0008) {
    return safeTarget;
  }
  const k = 3.2 * clampVal(speed, 0.25, 3.0);
  const alpha = 1 - Math.exp(-k * safeDt);
  return clampVal(current + diff * alpha, 0, 1);
}

/**
 * Coupling curve from local window openness (0..1) to curtain wind amplitude multiplier.
 * - Closed window (0): tiny residual draft (0.025) so curtains stay virtually still.
 * - Slightly open (0.25): soft flutter (~0.35).
 * - Fully open (1.0): full wind inflow (1.0).
 */
export function computeWindowWindCoupling(localWindowOpenness: number): number {
  const o = clampVal(localWindowOpenness, 0, 1);
  if (o <= 0.001) return 0.025;
  return 0.025 + 0.975 * Math.pow(o, 0.78);
}

export function matchWindStrengthPreset(
  strength: number,
): WindStrengthPreset | null {
  for (const key of WIND_STRENGTH_PRESET_ORDER) {
    if (Math.abs(strength - WIND_STRENGTH_PRESETS[key].strength) < 0.06) {
      return key;
    }
  }
  return null;
}
