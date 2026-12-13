import type {
  CurtainWindSettings,
  WindStrengthPreset,
  WindowSettings,
} from './types';

export const WINDOW_BAY_COUNT = 5;
export const CURTAIN_PANEL_COUNT = 6;

export const WINDOW_BAY_CENTERS_Z = [-4.6, -2.3, 0.0, 2.3, 4.6] as const;
export const CURTAIN_PANEL_CENTERS_Z = [-5.75, -3.45, -1.15, 1.15, 3.45, 5.75] as const;

export const WINDOW_GEOMETRY_SPEC = {
  bayWidth: 1.96,
  bayHeight: 1.72,
  frameClearWidth: 1.88,
  sashWidth: 0.955,
  // Closed center offsets so outer stiles meet frame edges and inner stiles overlap 3cm at z = 0
  closedSashOffsetZ: 0.4625,
  // Max horizontal slide per sash (stops stacked cleanly at z = 0 inside frame rails)
  maxSlideOffsetZ: 0.4625,
  trackOffsetX: 0.015,
} as const;

export const WIND_STRENGTH_PRESETS: Record<
  WindStrengthPreset,
  { labelJa: string; strength: number }
> = {
  weak: { labelJa: '弱い', strength: 0.38 },
  medium: { labelJa: '中', strength: 0.85 },
  strong: { labelJa: '強い', strength: 1.55 },
};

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
        : ([
            clampVal(patch.individualOpenness[0] ?? 0, 0, 1),
            clampVal(patch.individualOpenness[1] ?? 0, 0, 1),
            clampVal(patch.individualOpenness[2] ?? 0, 0, 1),
            clampVal(patch.individualOpenness[3] ?? 0, 0, 1),
            clampVal(patch.individualOpenness[4] ?? 0, 0, 1),
          ] as [number, number, number, number, number])
      : current.individualOpenness;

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
    strength: clampVal(patch.strength ?? current.strength, 0, 2.0),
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
  if (windows.individualOpenness) {
    return clampVal(windows.individualOpenness[bayIndex], 0, 1);
  }
  return clampVal(windows.openness, 0, 1);
}

/**
 * Computes left & right sash center Z positions inside a window bay.
 * Left sash starts on the -Z side and slides +Z; right sash starts on +Z and slides -Z.
 * Both remain strictly within the outer frame clear bounds [-0.94, +0.94].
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
 * Maps the 5 window bays to each of the 6 structural-pier curtain panels.
 * End panels (#0 front, #5 back) couple directly to bay #0 / #4; interior panels
 * respond predominantly to whichever adjacent bay is open, with directional bias.
 */
export function computeCurtainPanelWindowOpenness(
  bayOpenness: readonly number[],
  panelIndex: number,
  directionDeg = 0,
): number {
  if (panelIndex <= 0) {
    return clampVal(bayOpenness[0] ?? 0, 0, 1);
  }
  if (panelIndex >= CURTAIN_PANEL_COUNT - 1) {
    return clampVal(bayOpenness[WINDOW_BAY_COUNT - 1] ?? 0, 0, 1);
  }
  const frontBay = clampVal(bayOpenness[panelIndex - 1] ?? 0, 0, 1);
  const backBay = clampVal(bayOpenness[panelIndex] ?? 0, 0, 1);
  // Positive directionDeg pushes airflow toward +Z (back of classroom), giving frontBay extra influence
  const dirShift = clampVal(directionDeg / 65, -1, 1) * 0.18;
  const weightedAvg = frontBay * (0.5 + dirShift) + backBay * (0.5 - dirShift);
  const dominant = Math.max(frontBay, backBay);
  return clampVal(dominant * 0.55 + weightedAvg * 0.45, 0, 1);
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
  for (const key of ['weak', 'medium', 'strong'] as WindStrengthPreset[]) {
    if (Math.abs(strength - WIND_STRENGTH_PRESETS[key].strength) < 0.06) {
      return key;
    }
  }
  return null;
}
