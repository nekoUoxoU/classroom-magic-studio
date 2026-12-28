import { CANDLE_COUNT } from './candles';
import { clamp } from './presets';

export type CandleSequenceMode = 'all' | 'sequential' | 'random' | 'individual';

export type CandleSequenceAction = 'ignite' | 'extinguish';

export type CandleSequenceStatus = 'idle' | 'playing' | 'paused' | 'completed';

/** Seconds between the 1st and 2nd, 2nd and 3rd, 3rd and 4th candle of the sequence. */
export type CandleGaps = [number, number, number];

export interface CandleSequenceSettings {
  mode: CandleSequenceMode;
  action: CandleSequenceAction;
  initialDelaySec: number; // 0.0 - 5.0
  igniteIntervalSec: number; // 0.0 - 5.0
  extinguishIntervalSec: number; // 0.0 - 5.0
  /** A separate interval for every gap (1st to 2nd candle, ...) instead of one for all. */
  perGapIntervals: boolean;
  igniteGapsSec: CandleGaps;
  extinguishGapsSec: CandleGaps;
  randomMinIntervalSec: number; // 0.0 - 5.0
  randomMaxIntervalSec: number; // 0.0 - 5.0
  order: [number, number, number, number];
  individualSelected: [boolean, boolean, boolean, boolean];
}

export interface CandleSequenceStep {
  stepIndex: number;
  candleIndex: number;
  triggerAtMs: number;
  targetLit: boolean;
}

export interface CandleSequencePlan {
  action: CandleSequenceAction;
  mode: CandleSequenceMode;
  steps: CandleSequenceStep[];
  totalDurationMs: number;
}

export const DEFAULT_CANDLE_ORDER: [number, number, number, number] = [0, 1, 2, 3];

export const DEFAULT_CANDLE_SEQUENCE_SETTINGS: CandleSequenceSettings = {
  mode: 'sequential',
  action: 'ignite',
  initialDelaySec: 0.0,
  igniteIntervalSec: 0.45,
  extinguishIntervalSec: 0.45,
  perGapIntervals: false,
  igniteGapsSec: [0.45, 0.45, 0.45],
  extinguishGapsSec: [0.45, 0.45, 0.45],
  randomMinIntervalSec: 0.2,
  randomMaxIntervalSec: 0.9,
  order: [...DEFAULT_CANDLE_ORDER] as [number, number, number, number],
  individualSelected: [true, true, true, true],
};

export function normalizeCandleOrder(
  rawOrder: readonly number[] | undefined,
  candleCount = CANDLE_COUNT,
): [number, number, number, number] {
  const valid: number[] = [];
  const seen = new Set<number>();
  if (Array.isArray(rawOrder)) {
    for (const item of rawOrder) {
      const idx = Math.trunc(item);
      if (
        Number.isFinite(idx) &&
        idx >= 0 &&
        idx < candleCount &&
        !seen.has(idx)
      ) {
        seen.add(idx);
        valid.push(idx);
      }
    }
  }
  for (let i = 0; i < candleCount; i++) {
    if (!seen.has(i)) {
      valid.push(i);
    }
  }
  return valid.slice(0, 4) as [number, number, number, number];
}

/** Gaps within range; ones that are missing (older saved settings) take the common interval. */
function clampGaps(gaps: readonly number[] | undefined, commonSec: number): CandleGaps {
  const at = (i: number) => clamp(gaps?.[i] ?? commonSec, 0, 5.0);
  return [at(0), at(1), at(2)];
}

export function clampCandleSequenceSettings(
  prev: CandleSequenceSettings,
  patch: Partial<CandleSequenceSettings>,
): CandleSequenceSettings {
  const initialDelaySec = clamp(
    patch.initialDelaySec ?? prev.initialDelaySec,
    0,
    5.0,
  );
  const igniteIntervalSec = clamp(
    patch.igniteIntervalSec ?? prev.igniteIntervalSec,
    0,
    5.0,
  );
  const extinguishIntervalSec = clamp(
    patch.extinguishIntervalSec ?? prev.extinguishIntervalSec,
    0,
    5.0,
  );

  let randomMinIntervalSec = clamp(
    patch.randomMinIntervalSec ?? prev.randomMinIntervalSec,
    0,
    5.0,
  );
  let randomMaxIntervalSec = clamp(
    patch.randomMaxIntervalSec ?? prev.randomMaxIntervalSec,
    0,
    5.0,
  );

  if (randomMinIntervalSec > randomMaxIntervalSec) {
    if (patch.randomMinIntervalSec !== undefined && patch.randomMaxIntervalSec === undefined) {
      randomMaxIntervalSec = randomMinIntervalSec;
    } else {
      randomMinIntervalSec = randomMaxIntervalSec;
    }
  }

  const order = patch.order
    ? normalizeCandleOrder(patch.order)
    : ([...prev.order] as [number, number, number, number]);

  const rawSel = patch.individualSelected ?? prev.individualSelected;
  const individualSelected: [boolean, boolean, boolean, boolean] = [
    Boolean(rawSel[0]),
    Boolean(rawSel[1]),
    Boolean(rawSel[2]),
    Boolean(rawSel[3]),
  ];

  return {
    ...prev,
    ...patch,
    initialDelaySec,
    igniteIntervalSec,
    extinguishIntervalSec,
    perGapIntervals: patch.perGapIntervals ?? prev.perGapIntervals ?? false,
    igniteGapsSec: clampGaps(patch.igniteGapsSec ?? prev.igniteGapsSec, igniteIntervalSec),
    extinguishGapsSec: clampGaps(
      patch.extinguishGapsSec ?? prev.extinguishGapsSec,
      extinguishIntervalSec,
    ),
    randomMinIntervalSec,
    randomMaxIntervalSec,
    order,
    individualSelected,
  };
}

export function moveCandleOrderItem(
  order: readonly number[],
  fromPos: number,
  direction: -1 | 1,
): [number, number, number, number] {
  const normalized = normalizeCandleOrder(order);
  const toPos = fromPos + direction;
  if (
    fromPos < 0 ||
    fromPos >= normalized.length ||
    toPos < 0 ||
    toPos >= normalized.length
  ) {
    return normalized;
  }
  const next = [...normalized];
  const tmp = next[fromPos];
  next[fromPos] = next[toPos];
  next[toPos] = tmp;
  return next as [number, number, number, number];
}

export function toggleIndividualSelection(
  prev: readonly boolean[],
  candleIndex: number,
): [boolean, boolean, boolean, boolean] {
  const next: [boolean, boolean, boolean, boolean] = [
    Boolean(prev[0]),
    Boolean(prev[1]),
    Boolean(prev[2]),
    Boolean(prev[3]),
  ];
  if (candleIndex >= 0 && candleIndex < CANDLE_COUNT) {
    next[candleIndex] = !next[candleIndex];
  }
  return next;
}

export function resolveSequenceTargetIndices(
  settings: CandleSequenceSettings,
  candleCount = CANDLE_COUNT,
  rng: () => number = Math.random,
): number[] {
  if (candleCount <= 0) return [];

  const normalizedOrder = normalizeCandleOrder(settings.order, candleCount).slice(
    0,
    candleCount,
  );

  if (settings.mode === 'all') {
    return Array.from({ length: candleCount }, (_, i) => i);
  }

  if (settings.mode === 'sequential') {
    return normalizedOrder;
  }

  if (settings.mode === 'individual') {
    return normalizedOrder.filter((idx) => Boolean(settings.individualSelected[idx]));
  }

  // random: Fisher-Yates shuffle
  const pool = Array.from({ length: candleCount }, (_, i) => i);
  for (let i = pool.length - 1; i > 0; i--) {
    const r = clamp(rng(), 0, 0.9999999);
    const j = Math.floor(r * (i + 1));
    const tmp = pool[i];
    pool[i] = pool[j];
    pool[j] = tmp;
  }
  return pool;
}

export function buildCandleSequencePlan(
  settings: CandleSequenceSettings,
  options?: {
    candleCount?: number;
    rng?: () => number;
    minInitialOffsetMs?: number;
  },
): CandleSequencePlan {
  const candleCount = options?.candleCount ?? CANDLE_COUNT;
  const rng = options?.rng ?? Math.random;
  const targetIndices = resolveSequenceTargetIndices(settings, candleCount, rng);
  const targetLit = settings.action === 'ignite';

  if (candleCount <= 0 || targetIndices.length === 0) {
    return {
      action: settings.action,
      mode: settings.mode,
      steps: [],
      totalDurationMs: 0,
    };
  }

  const baseDelayMs = Math.max(
    options?.minInitialOffsetMs ?? 0,
    Math.round(clamp(settings.initialDelaySec, 0, 5.0) * 1000),
  );

  const steps: CandleSequenceStep[] = [];

  if (settings.mode === 'all') {
    targetIndices.forEach((candleIndex, stepIndex) => {
      steps.push({
        stepIndex,
        candleIndex,
        triggerAtMs: baseDelayMs,
        targetLit,
      });
    });
  } else if (settings.mode === 'sequential' || settings.mode === 'individual') {
    const ignite = settings.action === 'ignite';
    const commonSec = ignite ? settings.igniteIntervalSec : settings.extinguishIntervalSec;
    const gapsSec = settings.perGapIntervals
      ? (ignite ? settings.igniteGapsSec : settings.extinguishGapsSec)
      : null;

    let cursorMs = baseDelayMs;
    targetIndices.forEach((candleIndex, stepIndex) => {
      if (stepIndex > 0) {
        cursorMs += Math.round(clamp(gapsSec?.[stepIndex - 1] ?? commonSec, 0, 5.0) * 1000);
      }
      steps.push({
        stepIndex,
        candleIndex,
        triggerAtMs: cursorMs,
        targetLit,
      });
    });
  } else {
    // random mode: independent min/max interval per gap
    const minMs = Math.round(clamp(settings.randomMinIntervalSec, 0, 5.0) * 1000);
    const maxMs = Math.round(
      clamp(
        Math.max(settings.randomMinIntervalSec, settings.randomMaxIntervalSec),
        0,
        5.0,
      ) * 1000,
    );

    let cursorMs = baseDelayMs;
    targetIndices.forEach((candleIndex, stepIndex) => {
      if (stepIndex > 0) {
        if (maxMs <= 0) {
          cursorMs = baseDelayMs;
        } else if (minMs >= maxMs) {
          cursorMs += minMs;
        } else {
          const r = clamp(rng(), 0, 1);
          cursorMs += Math.round(minMs + r * (maxMs - minMs));
        }
      }
      steps.push({
        stepIndex,
        candleIndex,
        triggerAtMs: cursorMs,
        targetLit,
      });
    });
  }

  const totalDurationMs =
    steps.length > 0 ? steps[steps.length - 1].triggerAtMs : 0;

  return {
    action: settings.action,
    mode: settings.mode,
    steps,
    totalDurationMs,
  };
}

export function collectDueSequenceSteps(
  plan: CandleSequencePlan,
  executedCount: number,
  elapsedMs: number,
): {
  dueSteps: CandleSequenceStep[];
  nextExecutedCount: number;
  completed: boolean;
} {
  const dueSteps: CandleSequenceStep[] = [];
  let cursor = Math.max(0, executedCount);

  while (cursor < plan.steps.length) {
    const step = plan.steps[cursor];
    if (step.triggerAtMs <= elapsedMs + 0.5) {
      dueSteps.push(step);
      cursor += 1;
    } else {
      break;
    }
  }

  return {
    dueSteps,
    nextExecutedCount: cursor,
    completed: cursor >= plan.steps.length,
  };
}

export function applySequenceStepsToIndividualLit(
  currentIndividualLit: readonly boolean[],
  dueSteps: readonly CandleSequenceStep[],
): [boolean, boolean, boolean, boolean] {
  const next: [boolean, boolean, boolean, boolean] = [
    Boolean(currentIndividualLit[0]),
    Boolean(currentIndividualLit[1]),
    Boolean(currentIndividualLit[2]),
    Boolean(currentIndividualLit[3]),
  ];
  for (const step of dueSteps) {
    if (step.candleIndex >= 0 && step.candleIndex < CANDLE_COUNT) {
      next[step.candleIndex] = step.targetLit;
    }
  }
  return next;
}
