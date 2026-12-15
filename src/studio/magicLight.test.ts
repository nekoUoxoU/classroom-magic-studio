import assert from 'node:assert/strict';
import test from 'node:test';
import type { MagicBurnRuntimeState } from './magicBurn';
import { clampMagicSettings } from './magic';
import {
  CIRCLE_LIGHT_HEIGHT_M,
  computeBurnEdgeEnvelope,
  computeCircleCentreLocal,
  computeCircleRevealFraction,
  computeCircleShadowMapSize,
  computeFlashCircleLight,
  computeSteadyCircleLight,
  sanitizeCircleLightIntensity,
} from './magicLight';
import { DEFAULT_STUDIO_STATE } from './presets';
import type { MagicSettings } from './types';

const magic = (patch: Partial<MagicSettings> = {}): MagicSettings => ({ ...DEFAULT_STUDIO_STATE.magic, ...patch });
const shown: MagicBurnRuntimeState = { action: 'appear', status: 'completed', progress: 1 };
const hidden: MagicBurnRuntimeState = { action: 'appear', status: 'idle', progress: 0 };

test('defaults: steady light off, intensity 1, shadows on, flash 1, sparks 1', () => {
  const m = DEFAULT_STUDIO_STATE.magic;
  assert.equal(m.circleLightEnabled, false);
  assert.equal(m.circleLightIntensity, 1);
  assert.equal(m.circleLightShadows, true);
  assert.equal(m.flashStrength, 1);
  assert.equal(m.sparkAmount, 1);
  // the existing defaults (feature 2) are untouched
  assert.equal(m.burnDirection, 'left-to-right');
  assert.equal(computeSteadyCircleLight(m, shown, m.glowIntensity), 0);
});

test('settings from older versions get the defaults; values are clamped', () => {
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.circleLightEnabled;
  delete old.circleLightIntensity;
  delete old.circleLightShadows;
  delete old.flashStrength;
  delete old.sparkAmount;
  const c = clampMagicSettings(old as MagicSettings, {});
  assert.equal(c.circleLightEnabled, false);
  assert.equal(c.circleLightIntensity, 1);
  assert.equal(c.circleLightShadows, true);
  assert.equal(c.flashStrength, 1);
  assert.equal(c.sparkAmount, 1);
  const big = clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { circleLightIntensity: 9, flashStrength: -1, sparkAmount: 5 });
  assert.equal(big.circleLightIntensity, 3);
  assert.equal(big.flashStrength, 0);
  assert.equal(big.sparkAmount, 2);
  assert.equal(sanitizeCircleLightIntensity(Number.NaN), 1);
});

test('steady light: on only when enabled and visible, scales with intensity, follows the glow', () => {
  const on = magic({ circleLightEnabled: true });
  const base = computeSteadyCircleLight(on, shown, on.glowIntensity);
  assert.ok(base > 0);
  assert.equal(computeSteadyCircleLight({ ...on, visible: false }, shown, on.glowIntensity), 0);
  assert.equal(computeSteadyCircleLight({ ...on, circleLightIntensity: 0 }, shown, on.glowIntensity), 0);
  assert.ok(Math.abs(computeSteadyCircleLight({ ...on, circleLightIntensity: 2 }, shown, on.glowIntensity) - 2 * base) < 1e-12);
  // brighter glow / pulse peak -> more light; glow off -> no glow light
  assert.ok(computeSteadyCircleLight(on, shown, on.glowIntensity * 1.2) > base);
  assert.equal(computeSteadyCircleLight({ ...on, circleGlowEnabled: false }, shown, 0), 0);
});

test('steady light follows appear / disappear and the burn edge', () => {
  const on = magic({ circleLightEnabled: true, burnGlowEnabled: false });
  const at = (action: 'appear' | 'disappear', progress: number) =>
    computeSteadyCircleLight(on, { action, status: 'playing', progress }, on.glowIntensity);
  assert.equal(computeSteadyCircleLight(on, hidden, on.glowIntensity), 0);
  assert.ok(at('appear', 0.25) < at('appear', 0.5) && at('appear', 0.5) < at('appear', 1));
  assert.ok(at('disappear', 0.25) > at('disappear', 0.75));
  assert.equal(at('disappear', 1), 0);
  // centre-out grows a disc: the lit share is the area
  assert.equal(computeCircleRevealFraction({ action: 'appear', status: 'playing', progress: 0.5 }, 'center-out'), 0.25);
  assert.equal(computeCircleRevealFraction({ action: 'appear', status: 'playing', progress: 0.5 }, 'left-to-right'), 0.5);
  // burn edge adds light only while it is on the circle
  const withEdge = magic({ circleLightEnabled: true });
  const mid: MagicBurnRuntimeState = { action: 'appear', status: 'playing', progress: 0.5 };
  assert.ok(computeSteadyCircleLight(withEdge, mid, 0.12) > computeSteadyCircleLight(on, mid, 0.12));
  assert.equal(computeBurnEdgeEnvelope(shown), 0);
  assert.equal(computeBurnEdgeEnvelope(hidden), 0);
});

test('flash light is independent of the steady light switch', () => {
  assert.equal(computeFlashCircleLight(0), 0);
  assert.ok(computeFlashCircleLight(1) > 0);
  assert.ok(computeFlashCircleLight(2) > computeFlashCircleLight(1));
  assert.ok(computeFlashCircleLight(3) > computeFlashCircleLight(2));
  assert.ok(computeFlashCircleLight(3) < 1.6 * computeFlashCircleLight(1), 'saturates: no white-out at max');
});

test('light sits over the circle centre, above the paper top', () => {
  const paper = { width: 0.448, depth: 0.288 };
  const c = computeCircleCentreLocal({ x: 0.5, y: 0.5 }, paper, 0.7424, CIRCLE_LIGHT_HEIGHT_M);
  assert.deepEqual([c.x, c.z], [0, 0]);
  assert.ok(Math.abs(c.y - (0.7424 + CIRCLE_LIGHT_HEIGHT_M)) < 1e-12);
  // uv.y = 1 is the far edge (-z), uv.x = 1 the right edge (+x)
  const off = computeCircleCentreLocal({ x: 0.75, y: 0.75 }, paper, 0.74, 0);
  assert.ok(Math.abs(off.x - 0.112) < 1e-12 && Math.abs(off.z + 0.072) < 1e-12);
  // the light is below the candle tops (8 cm), so their shadows run long
  assert.ok(CIRCLE_LIGHT_HEIGHT_M < 0.074);
});

test('shadow cube size follows the shadow quality', () => {
  assert.equal(computeCircleShadowMapSize(512), 256);
  assert.equal(computeCircleShadowMapSize(1024), 256);
  assert.equal(computeCircleShadowMapSize(2048), 512);
  assert.equal(computeCircleShadowMapSize(4096), 1024);
});
