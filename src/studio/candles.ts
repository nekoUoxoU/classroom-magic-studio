import { clamp } from './presets';
import type { CandleSettings } from './types';

export const CANDLE_COUNT = 4;

export const CANDLE_CORNER_LABELS = [
  '蝋燭 #1（左奥）',
  '蝋燭 #2（右奥）',
  '蝋燭 #3（左手前）',
  '蝋燭 #4（右手前）',
] as const;

export type CandleLifecyclePhase =
  | 'unlit'
  | 'igniting'
  | 'lit'
  | 'extinguishing';

export interface CandleLifecycleRuntime {
  phase: CandleLifecyclePhase;
  progress: number; // 0..1 inside igniting or extinguishing
  eventSeed: number; // 0..1 randomized per ignition/extinguish event
  windSign: 1 | -1; // randomized left/right blow direction
  windStrength: number; // ~0.78..1.22 randomized wind intensity
  emberActive: boolean;
  emberElapsedSec: number;
  emberDurationSec: number;
  smokeTriggeredInExtinguish: boolean;
  smokeActive: boolean;
  smokeElapsedSec: number;
  smokeDurationSec: number;
  smokeWindSign: 1 | -1;
  smokeWindStrength: number;
}

export interface CandleFrameVisualParams {
  flameVisible: boolean;
  flameScaleY: number;
  flameScaleXZ: number;
  flameAlpha: number;
  innerCoreAlpha: number;
  blueBoost: number;
  coolShift: number;
  dissolve: number;
  windBend: number;
  windStretch: number;
  turbulence: number;
  eventSeed: number;
  flickerBlend: number;
  wickEmberGlow: number;
  lightFactor: number;
  haloFactor: number;
  lightOffsetX: number;
  lightOffsetZ: number;
  smokeVisible: boolean;
  smokeNormalizedAge: number;
  smokeWindSign: 1 | -1;
  smokeWindStrength: number;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  if (edge0 === edge1) return x < edge0 ? 0 : 1;
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

export function createInitialCandleRuntime(
  lit: boolean,
  index: number,
): CandleLifecycleRuntime {
  const defaultSign: 1 | -1 = index % 2 === 0 ? 1 : -1;
  return {
    phase: lit ? 'lit' : 'unlit',
    progress: lit ? 1 : 0,
    eventSeed: ((index * 0.37 + 0.19) % 1),
    windSign: defaultSign,
    windStrength: 1.0,
    emberActive: false,
    emberElapsedSec: 0,
    emberDurationSec: 0.24,
    smokeTriggeredInExtinguish: false,
    smokeActive: false,
    smokeElapsedSec: 0,
    smokeDurationSec: 2.5,
    smokeWindSign: defaultSign,
    smokeWindStrength: 1.0,
  };
}

export function clampCandleSettings(
  prev: CandleSettings,
  patch: Partial<CandleSettings>,
): CandleSettings {
  let nextIndividual: [boolean, boolean, boolean, boolean] = [
    ...prev.individualLit,
  ] as [boolean, boolean, boolean, boolean];

  if (patch.individualLit) {
    nextIndividual = [
      Boolean(patch.individualLit[0]),
      Boolean(patch.individualLit[1]),
      Boolean(patch.individualLit[2]),
      Boolean(patch.individualLit[3]),
    ];
  } else if (patch.lit !== undefined) {
    const v = Boolean(patch.lit);
    nextIndividual = [v, v, v, v];
  }

  const derivedLit = nextIndividual.some(Boolean);

  return {
    ...prev,
    ...patch,
    individualLit: nextIndividual,
    lit: patch.individualLit !== undefined ? derivedLit : (patch.lit ?? derivedLit),
    intensity: clamp(patch.intensity ?? prev.intensity, 0.2, 3.0),
    flickerSpeed: clamp(patch.flickerSpeed ?? prev.flickerSpeed, 0, 2.0),
    warmth: clamp(patch.warmth ?? prev.warmth, 0, 1),
    flameScale: clamp(patch.flameScale ?? prev.flameScale, 0.5, 1.5),
    igniteDurationSec: clamp(
      patch.igniteDurationSec ?? prev.igniteDurationSec,
      0.1,
      1.8,
    ),
    extinguishDurationSec: clamp(
      patch.extinguishDurationSec ?? prev.extinguishDurationSec,
      0.1,
      1.5,
    ),
    smokeDensity: clamp(patch.smokeDensity ?? prev.smokeDensity, 0.1, 2.0),
    smokeDurationSec: clamp(
      patch.smokeDurationSec ?? prev.smokeDurationSec,
      1.0,
      5.0,
    ),
  };
}

export function setSingleCandleLit(
  prev: CandleSettings,
  index: number,
  lit: boolean,
): CandleSettings {
  const nextIndividual: [boolean, boolean, boolean, boolean] = [
    ...prev.individualLit,
  ] as [boolean, boolean, boolean, boolean];
  if (index >= 0 && index < CANDLE_COUNT) {
    nextIndividual[index] = lit;
  }
  return clampCandleSettings(prev, { individualLit: nextIndividual });
}

/**
 * Transitions a candle's runtime state when its target lit state changes.
 * Assigns randomized turbulence/wind direction & strength per event.
 */
export function applyCandleTargetLit(
  runtime: CandleLifecycleRuntime,
  targetLit: boolean,
  settings: CandleSettings,
  rng: () => number = Math.random,
): CandleLifecycleRuntime {
  const next = { ...runtime };

  if (targetLit) {
    if (next.phase === 'unlit' || next.phase === 'extinguishing') {
      // Stop smoke & residual ember immediately when igniting
      next.smokeActive = false;
      next.smokeElapsedSec = 0;
      next.smokeTriggeredInExtinguish = false;
      next.emberActive = false;
      next.emberElapsedSec = 0;

      next.eventSeed = clamp(rng(), 0, 0.9999);

      if (settings.transitionAnimationEnabled) {
        next.phase = 'igniting';
        next.progress = 0;
      } else {
        next.phase = 'lit';
        next.progress = 1;
      }
    }
  } else {
    if (next.phase === 'lit' || next.phase === 'igniting') {
      const windSign: 1 | -1 = rng() < 0.5 ? -1 : 1;
      const windStrength = 0.78 + clamp(rng(), 0, 1) * 0.44;
      next.eventSeed = clamp(rng(), 0, 0.9999);
      next.windSign = windSign;
      next.windStrength = windStrength;

      if (settings.transitionAnimationEnabled) {
        next.phase = 'extinguishing';
        next.progress = 0;
        next.smokeTriggeredInExtinguish = false;
        next.emberActive = false;
        next.emberElapsedSec = 0;
      } else {
        next.phase = 'unlit';
        next.progress = 0;
        next.smokeTriggeredInExtinguish = true;
        next.emberActive = true;
        next.emberElapsedSec = 0;
        if (settings.smokeEnabled) {
          next.smokeActive = true;
          next.smokeElapsedSec = 0;
          next.smokeDurationSec = settings.smokeDurationSec;
          next.smokeWindSign = windSign;
          next.smokeWindStrength = windStrength;
        }
      }
    }
  }

  return next;
}

/**
 * Advances one candle's ignition/extinguish transition, brief wick ember, and independent smoke simulation.
 */
export function stepCandleLifecycle(
  runtime: CandleLifecycleRuntime,
  dt: number,
  settings: CandleSettings,
): CandleLifecycleRuntime {
  const next = { ...runtime };

  if (next.phase === 'igniting') {
    const dur = Math.max(0.08, settings.igniteDurationSec);
    next.progress = Math.min(1, next.progress + dt / dur);
    if (next.progress >= 1) {
      next.phase = 'lit';
      next.progress = 1;
    }
  } else if (next.phase === 'extinguishing') {
    const dur = Math.max(0.08, settings.extinguishDurationSec);
    next.progress = Math.min(1, next.progress + dt / dur);

    // Spawn independent lingering smoke right as flame dissolves into air
    if (next.progress >= 0.85 && !next.smokeTriggeredInExtinguish) {
      next.smokeTriggeredInExtinguish = true;
      if (settings.smokeEnabled) {
        next.smokeActive = true;
        next.smokeElapsedSec = 0;
        next.smokeDurationSec = settings.smokeDurationSec;
        next.smokeWindSign = next.windSign;
        next.smokeWindStrength = next.windStrength;
      }
    }

    if (next.progress >= 1) {
      next.phase = 'unlit';
      next.progress = 0;
      next.emberActive = true;
      next.emberElapsedSec = 0;
      if (!next.smokeTriggeredInExtinguish && settings.smokeEnabled) {
        next.smokeTriggeredInExtinguish = true;
        next.smokeActive = true;
        next.smokeElapsedSec = 0;
        next.smokeDurationSec = settings.smokeDurationSec;
        next.smokeWindSign = next.windSign;
        next.smokeWindStrength = next.windStrength;
      }
    }
  }

  // Brief glowing red wick ember after blow-out (independent of flame visibility)
  if (next.emberActive) {
    next.emberElapsedSec += dt;
    if (next.emberElapsedSec >= next.emberDurationSec) {
      next.emberActive = false;
      next.emberElapsedSec = 0;
    }
  }

  // Independent smoke lifecycle (stops completely once dissipated or smoke disabled)
  if (next.smokeActive) {
    if (!settings.smokeEnabled) {
      next.smokeActive = false;
      next.smokeElapsedSec = 0;
    } else {
      next.smokeDurationSec = settings.smokeDurationSec;
      next.smokeElapsedSec += dt;
      if (next.smokeElapsedSec >= next.smokeDurationSec) {
        next.smokeActive = false;
        next.smokeElapsedSec = 0;
      }
    }
  }

  return next;
}

/**
 * Evaluates visual parameters for flame, wick ember, point light, and smoke.
 *
 * Ignite (total ~0.24s):
 *   - 0.00..0.10: Sudden pop-in from void at full flame height (NO growth from 0), brief wick tip pulse
 *   - 0.00..0.60: Short outward burst around the wick with contour turbulence, then a slight contraction
 *   - 0.35..1.00: Quick handoff into calm normal candle flicker
 *
 * Extinguish (total ~0.18s):
 *   - 0.00..0.45: Gust hits; the upper flame whips downwind (root stays on the wick) with an overshoot
 *   - 0.05..0.80: Violent flutter while drawn out long and thin downwind & losing blue root
 *   - 0.60..1.00: Fizzles out fast: collapses into the wick and tears away from the tip
 *   - Post-1.00: Brief red ember on wick tip (~0.24s) + independent smoke rising straight up
 */
export function evaluateCandleVisuals(
  runtime: CandleLifecycleRuntime,
  smokeEnabled: boolean,
): CandleFrameVisualParams {
  const smokeVisible =
    smokeEnabled &&
    runtime.smokeActive &&
    runtime.phase !== 'lit' &&
    runtime.phase !== 'igniting';
  const smokeNormalizedAge = smokeVisible
    ? clamp(runtime.smokeElapsedSec / Math.max(0.2, runtime.smokeDurationSec), 0, 1)
    : 0;

  if (runtime.phase === 'lit') {
    return {
      flameVisible: true,
      flameScaleY: 1,
      flameScaleXZ: 1,
      flameAlpha: 1,
      innerCoreAlpha: 1,
      blueBoost: 1,
      coolShift: 0,
      dissolve: 0,
      windBend: 0,
      windStretch: 1,
      turbulence: 0,
      eventSeed: runtime.eventSeed,
      flickerBlend: 1,
      wickEmberGlow: 1,
      lightFactor: 1,
      haloFactor: 1,
      lightOffsetX: 0,
      lightOffsetZ: 0,
      smokeVisible,
      smokeNormalizedAge,
      smokeWindSign: runtime.smokeWindSign,
      smokeWindStrength: runtime.smokeWindStrength,
    };
  }

  if (runtime.phase === 'unlit') {
    const emberProgress = runtime.emberActive
      ? clamp(runtime.emberElapsedSec / Math.max(0.05, runtime.emberDurationSec), 0, 1)
      : 1;
    const wickEmberGlow = runtime.emberActive
      ? Math.pow(1 - emberProgress, 1.35) * 1.15
      : 0;

    return {
      flameVisible: false,
      flameScaleY: 1,
      flameScaleXZ: 1,
      flameAlpha: 0,
      innerCoreAlpha: 0,
      blueBoost: 0,
      coolShift: 0,
      dissolve: 1,
      windBend: 0,
      windStretch: 1,
      turbulence: 0,
      eventSeed: runtime.eventSeed,
      flickerBlend: 0,
      wickEmberGlow,
      lightFactor: 0,
      haloFactor: 0,
      lightOffsetX: 0,
      lightOffsetZ: 0,
      smokeVisible,
      smokeNormalizedAge,
      smokeWindSign: runtime.smokeWindSign,
      smokeWindStrength: runtime.smokeWindStrength,
    };
  }

  const p = clamp(runtime.progress, 0, 1);
  const seed = runtime.eventSeed;

  if (runtime.phase === 'igniting') {
    // Short pop: the flame appears at full height out of thin air around the wick (never
    // grows up from the bottom), bursts outward for an instant, then settles quickly.
    // Scaling is about the wick tip, so the burst visibly comes from the wick.
    const tipFlash = Math.sin(smoothstep(0.0, 0.3, p) * Math.PI) * 0.58;
    const wickEmberGlow = smoothstep(0.0, 0.05, p) * 1.0 + tipFlash;

    const flameVisible = p >= 0.01;
    const flameAlpha = smoothstep(0.0, 0.1, p);
    const innerCoreAlpha = smoothstep(0.02, 0.18, p);
    const blueBoost = 1.0 + (1.0 - smoothstep(0.05, 0.5, p)) * 0.4;

    // Burst: peaks right after the pop (~p 0.08) and is gone by p 0.6, with a slight
    // contraction afterwards so it reads as a puff, not a fade.
    const burst = smoothstep(0.0, 0.08, p) * (1.0 - smoothstep(0.08, 0.6, p));
    const rebound = Math.sin(smoothstep(0.42, 0.88, p) * Math.PI);
    const flameScaleXZ = 1.0 + 0.42 * burst - 0.05 * rebound;
    const flameScaleY =
      1.0 + 0.16 * burst - 0.04 * rebound + (seed - 0.5) * 0.06 * burst;

    // Brief contour turbulence during the burst only
    const turbulence = smoothstep(0.0, 0.06, p) * (1.0 - smoothstep(0.2, 0.8, p));
    const joltDir = seed < 0.5 ? -1 : 1;
    const joltWave =
      Math.sin(p * 24.0 + seed * 19.0) * 0.65 +
      Math.cos(p * 39.0 + seed * 11.0) * 0.35;
    const windBend = joltDir * 0.005 * joltWave * turbulence;

    const flickerBlend = smoothstep(0.35, 1.0, p);

    // Light snaps on with the flame and flares with the burst
    const lightFactor = clamp(smoothstep(0.0, 0.08, p) * (1.0 + 0.3 * burst), 0, 1.3);
    const haloFactor = clamp(smoothstep(0.0, 0.1, p) * (1.0 + 0.35 * burst), 0, 1.35);
    const lightOffsetX = windBend * 1.4;
    const lightOffsetZ = Math.sin(p * 21.0 + seed * 29.0) * 0.004 * turbulence;

    return {
      flameVisible,
      flameScaleY,
      flameScaleXZ,
      flameAlpha,
      innerCoreAlpha,
      blueBoost,
      coolShift: 0,
      dissolve: 0,
      windBend,
      windStretch: 1,
      turbulence,
      eventSeed: seed,
      flickerBlend,
      wickEmberGlow,
      lightFactor,
      haloFactor,
      lightOffsetX,
      lightOffsetZ,
      smokeVisible: false,
      smokeNormalizedAge: 0,
      smokeWindSign: runtime.smokeWindSign,
      smokeWindStrength: runtime.smokeWindStrength,
    };
  }

  // phase === 'extinguishing' (sharp ~0.18s wind blow-out)
  // 1. Gust hits: the upper flame whips downwind with a brief overshoot (the shader bends
  //    it as a shape; the root stays on the wick).
  const gust = smoothstep(0.0, 0.22, p);
  const whipOvershoot = Math.sin(smoothstep(0.0, 0.45, p) * Math.PI);
  const windBend =
    runtime.windSign *
    runtime.windStrength *
    (0.016 * gust + 0.006 * whipOvershoot + 0.006 * smoothstep(0.45, 0.8, p));

  // 2. Violent flutter while the flame is drawn out long and thin downwind
  const turbulence =
    Math.sin(smoothstep(0.02, 0.8, p) * Math.PI) * 1.25 * runtime.windStrength;
  const windStretch = 1.0 + 0.4 * smoothstep(0.05, 0.55, p);
  const flickerBlend = 1.0 - smoothstep(0.0, 0.18, p);

  // 3. Then it fizzles out fast: collapses into the wick (scaling is about the wick tip),
  //    tears away from the tip and cools (no slow shrink, no rigid tilt)
  const collapse = smoothstep(0.62, 0.97, p);
  const flameScaleY = (1.0 + 0.1 * smoothstep(0.1, 0.5, p)) * (1.0 - 0.75 * collapse);
  const flameScaleXZ =
    Math.max(0.6, 1.0 - 0.3 * smoothstep(0.05, 0.6, p)) * (1.0 - 0.5 * collapse);

  // Blue reaction root blows away early as flame tears off the wick
  const blueBoost = 1.0 - smoothstep(0.08, 0.42, p);
  const innerCoreAlpha = 1.0 - smoothstep(0.14, 0.6, p);

  const dissolve = smoothstep(0.5, 1.0, p);
  const coolShift = smoothstep(0.45, 0.95, p) * 0.7;
  const flameAlpha = 1.0 - smoothstep(0.7, 0.99, p);
  const flameVisible = p < 0.99;

  // Wick tip warms slightly as flame departs, handing off to emberActive at unlit
  const wickEmberGlow = 1.0 + smoothstep(0.65, 1.0, p) * 0.25;

  // Point light sits mid-flame, where the bend is smaller than at the tip, and snaps off
  // with the flame
  const lightFactor = Math.max(0, 1.0 - smoothstep(0.5, 0.92, p));
  const haloFactor = Math.max(0, 1.0 - smoothstep(0.46, 0.9, p));
  const lightOffsetX = windBend * 0.5;
  const lightOffsetZ = Math.sin(seed * 18.0) * 0.004 * gust;

  return {
    flameVisible,
    flameScaleY,
    flameScaleXZ,
    flameAlpha,
    innerCoreAlpha,
    blueBoost,
    coolShift,
    dissolve,
    windBend,
    windStretch,
    turbulence,
    eventSeed: seed,
    flickerBlend,
    wickEmberGlow,
    lightFactor,
    haloFactor,
    lightOffsetX,
    lightOffsetZ,
    smokeVisible,
    smokeNormalizedAge,
    smokeWindSign: runtime.smokeWindSign,
    smokeWindStrength: runtime.smokeWindStrength,
  };
}
