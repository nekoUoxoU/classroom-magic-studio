import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CANDLE_COUNT,
  applyCandleTargetLit,
  clampCandleSettings,
  createInitialCandleRuntime,
  evaluateCandleVisuals,
  setSingleCandleLit,
  stepCandleLifecycle,
} from './candles';
import { DEFAULT_STUDIO_STATE } from './presets';

test('default candle settings initialize with 4 lit candles and crisp ignite/extinguish timings', () => {
  const c = DEFAULT_STUDIO_STATE.candles;
  assert.equal(c.lit, true);
  assert.deepEqual(c.individualLit, [true, true, true, true]);
  assert.equal(c.transitionAnimationEnabled, true);
  assert.equal(c.smokeEnabled, true);
  assert.equal(c.igniteDurationSec, 0.24);
  assert.equal(c.extinguishDurationSec, 0.18);
  assert.equal(c.smokeDensity, 1.0);
  assert.ok(c.smokeDurationSec >= 2.0 && c.smokeDurationSec <= 3.0);
});

test('clampCandleSettings synchronizes lit and individualLit cleanly', () => {
  const base = DEFAULT_STUDIO_STATE.candles;
  const allOff = clampCandleSettings(base, { lit: false });
  assert.equal(allOff.lit, false);
  assert.deepEqual(allOff.individualLit, [false, false, false, false]);

  const oneOn = setSingleCandleLit(allOff, 2, true);
  assert.equal(oneOn.lit, true);
  assert.deepEqual(oneOn.individualLit, [false, false, true, false]);

  const clamped = clampCandleSettings(base, {
    igniteDurationSec: 5.0,
    extinguishDurationSec: 0.01,
    smokeDurationSec: 12.0,
    smokeDensity: -1,
    flameScale: 3.0,
  });
  assert.equal(clamped.igniteDurationSec, 1.8);
  assert.equal(clamped.extinguishDurationSec, 0.1);
  assert.equal(clamped.smokeDurationSec, 5.0);
  assert.equal(clamped.smokeDensity, 0.1);
  assert.equal(clamped.flameScale, 1.5);
});

test('ignition pops in at full height from void -> brief burst -> settles quickly to calm flicker', () => {
  const settings = DEFAULT_STUDIO_STATE.candles;
  let rt = createInitialCandleRuntime(false, 0);
  assert.equal(rt.phase, 'unlit');

  // Seeded rng (< 0.5 -> joltDir -1)
  rt = applyCandleTargetLit(rt, true, settings, () => 0.22);
  assert.equal(rt.phase, 'igniting');
  assert.equal(rt.progress, 0);
  assert.ok(Math.abs(rt.eventSeed - 0.22) < 1e-6);

  // Instantaneous emergence at ~0.04s (p ~ 0.17): already full height (never grows from 0)
  // and puffed out wider than the calm flame
  rt = stepCandleLifecycle(rt, 0.04, settings);
  const s1 = evaluateCandleVisuals(rt, settings.smokeEnabled);
  assert.equal(s1.flameVisible, true);
  assert.ok(s1.flameScaleY > 0.85, `expected full-height pop-in, got ${s1.flameScaleY}`);
  assert.ok(s1.flameAlpha > 0.65, 'flame should appear almost instantly');
  assert.ok(s1.turbulence > 0.6, 'turbulence peaks right after pop-in');
  assert.ok(s1.lightFactor > 0.45, 'light snaps in immediately with flame');
  assert.ok(s1.flameScaleXZ > 1.2, `expected a brief outward burst, got ${s1.flameScaleXZ}`);
  assert.ok(s1.flameScaleY >= 1.0, 'burst never shrinks the flame from below');
  assert.equal(s1.smokeVisible, false);

  // Another candle with a different random seed exhibits distinct turbulence motion
  let rtAlt = applyCandleTargetLit(createInitialCandleRuntime(false, 1), true, settings, () => 0.81);
  rtAlt = stepCandleLifecycle(rtAlt, 0.04, settings);
  const sAlt = evaluateCandleVisuals(rtAlt, settings.smokeEnabled);
  assert.notEqual(s1.eventSeed, sAlt.eventSeed);
  assert.notEqual(s1.windBend, sAlt.windBend);

  // By ~0.14s (p ~ 0.58) the burst has mostly settled back toward the calm flame
  rt = stepCandleLifecycle(rt, 0.10, settings);
  const s2 = evaluateCandleVisuals(rt, settings.smokeEnabled);
  assert.equal(rt.phase, 'igniting');
  assert.ok(s2.turbulence < s1.turbulence);
  assert.ok(Math.abs(s2.flameScaleXZ - 1) < 0.08, `expected settling, got ${s2.flameScaleXZ}`);
  assert.ok(s2.flameScaleY > 0.9);
  assert.ok(s2.lightFactor > 0.95);

  // Settles cleanly by the default 0.24s into normal calm flicker
  rt = stepCandleLifecycle(rt, 0.11, settings);
  assert.equal(rt.phase, 'lit');
  const sEnd = evaluateCandleVisuals(rt, settings.smokeEnabled);
  assert.equal(sEnd.flameScaleY, 1);
  assert.equal(sEnd.flameScaleXZ, 1);
  assert.equal(sEnd.turbulence, 0);
  assert.equal(sEnd.windBend, 0);
  assert.equal(sEnd.lightFactor, 1);
  assert.equal(sEnd.flickerBlend, 1);
  assert.equal(sEnd.smokeVisible, false);
});

test('extinguish blows flame sideways in ~0.18s -> wispy dissolve -> brief ember & wind-drifted smoke', () => {
  const settings = DEFAULT_STUDIO_STATE.candles;

  // Deterministic rng sequence: rng < 0.5 => windSign = -1, strength ~ 0.78 + 0.8 * 0.44 = 1.132
  const seq = [0.2, 0.8, 0.45];
  let idx = 0;
  let rtLeft = createInitialCandleRuntime(true, 1);
  rtLeft = applyCandleTargetLit(rtLeft, false, settings, () => seq[idx++ % seq.length]);
  assert.equal(rtLeft.phase, 'extinguishing');
  assert.equal(rtLeft.windSign, -1);
  assert.ok(rtLeft.windStrength > 1.0);

  // Opposite wind direction when rng >= 0.5 => windSign = +1
  const rtRight = applyCandleTargetLit(createInitialCandleRuntime(true, 2), false, settings, () => 0.75);
  assert.equal(rtRight.windSign, 1);

  // Step 1 (~0.05s = p ~0.278): sudden strong lateral gust bends & stretches downwind
  rtLeft = stepCandleLifecycle(rtLeft, 0.05, settings);
  const e1 = evaluateCandleVisuals(rtLeft, settings.smokeEnabled);
  assert.ok(e1.windBend < -0.015, `expected strong leftward windBend, got ${e1.windBend}`);
  assert.ok(e1.windStretch > 1.05, 'flame stretches sleekly downwind');
  assert.ok(e1.flameScaleY >= 1.0, 'flame does not slowly shrink vertically');
  assert.ok(e1.turbulence > 0.4);
  assert.ok(e1.lightOffsetX < -0.008, 'point light follows downwind bend (mid-flame, smaller than the tip)');
  assert.ok(e1.lightOffsetX > e1.windBend, 'light moves less than the whipping tip');
  assert.equal(e1.smokeVisible, false);

  // Step 2 (~0.12s = p ~0.667): blue base blown away, deeper stretch & start of air dissolve
  rtLeft = stepCandleLifecycle(rtLeft, 0.07, settings);
  const e2 = evaluateCandleVisuals(rtLeft, settings.smokeEnabled);
  assert.ok(e2.blueBoost < 0.05, 'blue root strips off early');
  assert.ok(e2.windStretch > 1.25);
  assert.ok(e2.dissolve > 0.05);

  // Step 3 (~0.16s = p ~0.889): wispy dissolve into air & independent downwind smoke starts
  rtLeft = stepCandleLifecycle(rtLeft, 0.04, settings);
  const e3 = evaluateCandleVisuals(rtLeft, settings.smokeEnabled);
  assert.ok(e3.dissolve > 0.75);
  assert.ok(e3.flameAlpha < 0.35);
  assert.ok(e3.lightFactor < 0.25);
  assert.equal(rtLeft.smokeActive, true);
  assert.equal(e3.smokeVisible, true);
  assert.equal(e3.smokeWindSign, rtLeft.windSign);
  assert.equal(e3.smokeWindStrength, rtLeft.windStrength);

  // By ~0.19s (> 0.18s): flame & light completely gone; brief red wick ember remains independently
  rtLeft = stepCandleLifecycle(rtLeft, 0.03, settings);
  assert.equal(rtLeft.phase, 'unlit');
  assert.equal(rtLeft.emberActive, true);
  const eUnlit = evaluateCandleVisuals(rtLeft, settings.smokeEnabled);
  assert.equal(eUnlit.flameVisible, false);
  assert.equal(eUnlit.lightFactor, 0);
  assert.equal(eUnlit.haloFactor, 0);
  assert.ok(eUnlit.wickEmberGlow > 0.3, 'brief red ember remains on wick tip right after blow-out');
  assert.equal(eUnlit.smokeVisible, true);

  // After ~0.26s: wick ember cools completely while smoke continues drifting downwind
  rtLeft = stepCandleLifecycle(rtLeft, 0.26, settings);
  assert.equal(rtLeft.emberActive, false);
  const eCooled = evaluateCandleVisuals(rtLeft, settings.smokeEnabled);
  assert.equal(eCooled.wickEmberGlow, 0);
  assert.equal(eCooled.smokeVisible, true);

  // After smoke duration expires (~2.5s): smoke stops completely
  rtLeft = stepCandleLifecycle(rtLeft, 2.6, settings);
  assert.equal(rtLeft.smokeActive, false);
  const eDone = evaluateCandleVisuals(rtLeft, settings.smokeEnabled);
  assert.equal(eDone.smokeVisible, false);
});

test('transitionAnimationEnabled=false switches immediately and smokeEnabled=false hides smoke', () => {
  const instantSettings = clampCandleSettings(DEFAULT_STUDIO_STATE.candles, {
    transitionAnimationEnabled: false,
    smokeEnabled: false,
  });

  let rt = createInitialCandleRuntime(true, 0);
  rt = applyCandleTargetLit(rt, false, instantSettings);
  assert.equal(rt.phase, 'unlit');
  assert.equal(rt.smokeActive, false);

  rt = applyCandleTargetLit(rt, true, instantSettings);
  assert.equal(rt.phase, 'lit');

  // With transition OFF and smoke ON, extinguish jumps straight to unlit while emitting smoke
  const smokeOnlySettings = clampCandleSettings(DEFAULT_STUDIO_STATE.candles, {
    transitionAnimationEnabled: false,
    smokeEnabled: true,
  });
  rt = applyCandleTargetLit(rt, false, smokeOnlySettings);
  assert.equal(rt.phase, 'unlit');
  assert.equal(rt.smokeActive, true);
  assert.equal(evaluateCandleVisuals(rt, true).smokeVisible, true);
});

test('re-igniting clears active smoke and ember immediately so burning candles never emit smoke', () => {
  const settings = DEFAULT_STUDIO_STATE.candles;
  let rt = createInitialCandleRuntime(true, 0);
  rt = applyCandleTargetLit(rt, false, settings);
  rt = stepCandleLifecycle(rt, 0.2, settings);
  assert.equal(rt.smokeActive, true);
  assert.equal(rt.emberActive, true);

  rt = applyCandleTargetLit(rt, true, settings);
  assert.equal(rt.phase, 'igniting');
  assert.equal(rt.smokeActive, false);
  assert.equal(rt.emberActive, false);
  assert.equal(evaluateCandleVisuals(rt, true).smokeVisible, false);
  assert.equal(CANDLE_COUNT, 4);
});
