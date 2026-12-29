import assert from 'node:assert/strict';
import test from 'node:test';
import type { MagicBurnRuntimeState } from './magicBurn';
import { clampMagicSettings } from './magic';
import {
  CANDLE_SHADOW_MAX,
  CIRCLE_LIGHT_APPEAR_CD,
  CIRCLE_LIGHT_APPEAR_FADE_FROM,
  CIRCLE_LIGHT_APPEAR_RELEASE_SEC,
  CIRCLE_LIGHT_COLOR_HEX,
  CIRCLE_LIGHT_HEIGHT_M,
  CIRCLE_LIGHT_INTENSITY_MAX,
  CIRCLE_LIGHT_MAX_CD,
  type CircleLightInputs,
  candleShadowHalfWidthAt,
  combineCircleLight,
  computeAppearLightLevel,
  computeCandleShadowDarkness,
  computeCandleShadowStrip,
  computeCircleCentreLocal,
  computeCircleLightTarget,
  computeEmberCircleLight,
  computeFlashCircleLight,
  sanitizeCircleLightIntensity,
  smoothCircleLight,
} from './magicLight';
import { DEFAULT_STUDIO_STATE } from './presets';
import type { MagicSettings } from './types';

const magic = (patch: Partial<MagicSettings> = {}): MagicSettings => ({ ...DEFAULT_STUDIO_STATE.magic, ...patch });
const shown: MagicBurnRuntimeState = { action: 'appear', status: 'completed', progress: 1 };
const hidden: MagicBurnRuntimeState = { action: 'appear', status: 'idle', progress: 0 };
const inputs = (patch: Partial<CircleLightInputs> = {}): CircleLightInputs => ({
  visible: true,
  appearLightEnabled: true,
  intensity: 1,
  burn: hidden,
  sinceAppearDoneSec: 0,
  flash: 0,
  emberGlowSum: 0,
  ...patch,
});

test('defaults: appear light on (event-driven), intensity 1, shadows on, flash 1, sparks 1', () => {
  const m = DEFAULT_STUDIO_STATE.magic;
  assert.equal(m.circleLightEnabled, true);
  assert.equal(m.circleLightIntensity, 1);
  assert.equal(m.circleLightShadows, true);
  assert.equal(m.flashStrength, 1);
  assert.equal(m.sparkAmount, 1);
  // the existing defaults (feature 2) are untouched
  assert.equal(m.burnDirection, 'left-to-right');
  // event-driven: nothing at rest, even with the circle shown
  assert.equal(computeCircleLightTarget(inputs({ burn: shown, sinceAppearDoneSec: 99 })), 0);
});

test('settings from older versions get the defaults; values are clamped', () => {
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.circleLightEnabled;
  delete old.circleLightIntensity;
  delete old.circleLightShadows;
  delete old.flashStrength;
  delete old.sparkAmount;
  const c = clampMagicSettings(old as MagicSettings, {});
  assert.equal(c.circleLightEnabled, true);
  assert.equal(c.circleLightIntensity, 1);
  assert.equal(c.circleLightShadows, true);
  assert.equal(c.flashStrength, 1);
  assert.equal(c.sparkAmount, 1);
  const big = clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { circleLightIntensity: 9, flashStrength: -1, sparkAmount: 9 });
  assert.equal(big.circleLightIntensity, 3);
  assert.equal(big.flashStrength, 0);
  assert.equal(big.sparkAmount, 5);
  assert.equal(sanitizeCircleLightIntensity(Number.NaN), 1);
});

test('light colour is a fixed warm red-orange', () => {
  const hex = parseInt(CIRCLE_LIGHT_COLOR_HEX.slice(1), 16);
  const r = hex >> 16;
  const g = (hex >> 8) & 255;
  const b = hex & 255;
  assert.ok(r === 255 && g < 0.45 * r && b < 0.2 * r);
});

test('appear light: rises with the appear, fades before it ends, off after; never for disappear / rest', () => {
  const at = (progress: number) => computeAppearLightLevel({ action: 'appear', status: 'playing', progress }, 0);
  assert.equal(at(0), 0);
  assert.ok(at(0.1) > 0 && at(0.1) < at(0.3));
  assert.equal(at(0.6), 1);
  assert.equal(at(CIRCLE_LIGHT_APPEAR_FADE_FROM), 1);
  assert.ok(at(0.85) < 0.6 && at(0.85) > 0, 'already fading');
  assert.ok(at(0.97) < 0.05, 'nearly gone by the end');
  assert.equal(computeAppearLightLevel(shown, 0), 0);
  assert.equal(computeAppearLightLevel({ action: 'disappear', status: 'playing', progress: 0.5 }, 0), 0);
  assert.equal(computeAppearLightLevel(hidden, 0), 0);
  // the switch turns the appear part off, but not the flash / ember part
  const mid: MagicBurnRuntimeState = { action: 'appear', status: 'playing', progress: 0.5 };
  assert.ok(computeCircleLightTarget(inputs({ burn: mid })) > 0);
  assert.equal(computeCircleLightTarget(inputs({ burn: mid, appearLightEnabled: false })), 0);
  assert.ok(computeCircleLightTarget(inputs({ appearLightEnabled: false, flash: 1 })) > 0);
  assert.ok(computeCircleLightTarget(inputs({ appearLightEnabled: false, emberGlowSum: 30 })) > 0);
  assert.equal(computeCircleLightTarget(inputs({ visible: false, flash: 1 })), 0);
  assert.equal(computeCircleLightTarget(inputs({ intensity: 0, flash: 1 })), 0);
});

test('overlapping events saturate (no spike); the intensity slider scales it', () => {
  const mid: MagicBurnRuntimeState = { action: 'appear', status: 'playing', progress: 0.9 };
  const all = computeCircleLightTarget(inputs({ burn: mid, flash: 3, emberGlowSum: 500 }));
  assert.ok(all < CIRCLE_LIGHT_MAX_CD);
  const flashOnly = computeCircleLightTarget(inputs({ flash: 1 }));
  assert.ok(Math.abs(computeCircleLightTarget(inputs({ flash: 1, intensity: 2 })) - 2 * flashOnly) < 1e-12);
  assert.ok(computeCircleLightTarget(inputs({ burn: mid, flash: 3, emberGlowSum: 500, intensity: 9 })) <
    CIRCLE_LIGHT_INTENSITY_MAX * CIRCLE_LIGHT_MAX_CD);
  assert.ok(computeEmberCircleLight(0) === 0 && computeEmberCircleLight(1e6) <= 0.2 + 1e-12);
  assert.equal(computeFlashCircleLight(0), 0);
  assert.ok(computeFlashCircleLight(3) < 1.6 * computeFlashCircleLight(1), 'saturates: no white-out at max');
});

test('smoothing: quick rise, softer release, holds when paused (dt 0)', () => {
  let v = 0;
  for (let i = 0; i < 6; i++) v = smoothCircleLight(v, 0.5, 1 / 60);
  assert.ok(v > 0.3, `rises within ~0.1 s (${v})`);
  let w = 0.5;
  for (let i = 0; i < 6; i++) w = smoothCircleLight(w, 0, 1 / 60);
  assert.ok(w > 0.3, `releases slower than it rises (${w})`);
  for (let i = 0; i < 60 * 15; i++) w = smoothCircleLight(w, 0, 1 / 60);
  assert.equal(w, 0);
  assert.equal(smoothCircleLight(0.3, 0, 0), 0.3);
});

test('light sits over the circle centre, above the paper top', () => {
  const paper = { width: 0.448, depth: 0.288 };
  const c = computeCircleCentreLocal({ x: 0.5, y: 0.5 }, paper, 0.7424, CIRCLE_LIGHT_HEIGHT_M);
  assert.deepEqual([c.x, c.z], [0, 0]);
  assert.ok(Math.abs(c.y - (0.7424 + CIRCLE_LIGHT_HEIGHT_M)) < 1e-12);
  const off = computeCircleCentreLocal({ x: 0.75, y: 0.75 }, paper, 0.74, 0);
  assert.ok(Math.abs(off.x - 0.112) < 1e-12 && Math.abs(off.z + 0.072) < 1e-12);
  assert.ok(CIRCLE_LIGHT_HEIGHT_M < 0.074);
});

test('candle shadows: away from the light, widening, long for candles taller than the light', () => {
  const strip = computeCandleShadowStrip({ x: 0, z: 0 }, 0.06, { x: 0.2, z: 0.1, radius: 0.0135, height: 0.08 }, 0.7)!;
  const d = Math.hypot(0.2, 0.1);
  assert.ok(Math.abs(strip.dirX - 0.2 / d) < 1e-12 && Math.abs(strip.dirZ - 0.1 / d) < 1e-12);
  assert.ok(Math.abs(strip.start - (d - 0.0135)) < 1e-12);
  assert.equal(strip.end, 0.7, 'taller than the light: cut at the max length');
  assert.ok(candleShadowHalfWidthAt(strip, 0.6) > candleShadowHalfWidthAt(strip, d));
  const short = computeCandleShadowStrip({ x: 0, z: 0 }, 0.1, { x: 0.2, z: 0, radius: 0.01, height: 0.05 }, 0.7)!;
  assert.ok(Math.abs(short.end - 0.4) < 1e-12, 'lower than the light: ends where its top projects');
  assert.equal(computeCandleShadowStrip({ x: 0, z: 0 }, 0.06, { x: 0.001, z: 0, radius: 0.0135, height: 0.08 }, 0.7), null);
  // darkness follows the light; none without it; dark (exaggerated) at full light
  assert.equal(computeCandleShadowDarkness(0), 0);
  assert.equal(computeCandleShadowDarkness(1), CANDLE_SHADOW_MAX);
  assert.ok(CANDLE_SHADOW_MAX >= 0.8);
});

test('appear light (and its candle shadows) gone within a second; the flash shadows a little later', () => {
  const done = { action: 'appear', status: 'completed', progress: 1 } as unknown as Parameters<
    typeof computeAppearLightLevel
  >[0];
  let appear = CIRCLE_LIGHT_APPEAR_CD;
  let flash = CIRCLE_LIGHT_APPEAR_CD;
  const dt = 1 / 60;
  for (let t = 0; t < 1.0; t += dt) {
    appear = smoothCircleLight(
      appear,
      CIRCLE_LIGHT_APPEAR_CD * computeAppearLightLevel(done, t),
      dt,
      CIRCLE_LIGHT_APPEAR_RELEASE_SEC,
    );
    flash = smoothCircleLight(flash, 0, dt);
  }
  assert.ok(computeCandleShadowDarkness(appear) < 0.05, `appear shadow ${appear}`);
  assert.ok(flash > appear, 'the flash (and its shadows) lingers a little longer');
  for (let t = 1.0; t < 2.0; t += dt) flash = smoothCircleLight(flash, 0, dt);
  assert.ok(computeCandleShadowDarkness(flash) < 0.05, `flash shadows gone within 2 s (${flash})`);
  // Both parts together saturate like before.
  assert.ok(Math.abs(combineCircleLight(0.2, 0.3, 1) - combineCircleLight(0.5, 0, 1)) < 1e-9);
});

test('flash size: default 1, clamped, old settings without it get 1', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.flashSize, 1);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.flashSize;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).flashSize, 1);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { flashSize: 9 }).flashSize, 2.5);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { flashSize: 0 }).flashSize, 0.3);
});

test('ember pop toggle: off by default, old saves read as off', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.emberPopEnabled, false);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.emberPopEnabled;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).emberPopEnabled, false);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberPopEnabled: true }).emberPopEnabled, true);
});

test('ember trail, depth and candle-glow settings: defaults and clamps', () => {
  const m = DEFAULT_STUDIO_STATE.magic;
  assert.equal(m.emberTrail, 1);
  assert.equal(m.emberDepthEnabled, true);
  assert.equal(m.emberCandleGlow, 1);
  const old = { ...m } as Partial<MagicSettings>;
  delete old.emberTrail;
  delete old.emberDepthEnabled;
  delete old.emberCandleGlow;
  const c = clampMagicSettings(old as MagicSettings, {});
  assert.equal(c.emberTrail, 1);
  assert.equal(c.emberDepthEnabled, true);
  assert.equal(c.emberCandleGlow, 1);
  const x = clampMagicSettings(m, { emberTrail: 9, emberCandleGlow: -1, emberDepthEnabled: false });
  assert.equal(x.emberTrail, 2);
  assert.equal(x.emberCandleGlow, 0);
  assert.equal(x.emberDepthEnabled, false);
});

test('ember stagger toggle: on by default, old saves read as on', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.emberStaggerEnabled, true);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.emberStaggerEnabled;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).emberStaggerEnabled, true);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberStaggerEnabled: false }).emberStaggerEnabled, false);
});

test('ember size: default 1, clamped 0.3 - 3', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.emberSize, 1);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.emberSize;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).emberSize, 1);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberSize: 9 }).emberSize, 3);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberSize: 0 }).emberSize, 0.3);
});

test('ember spread toggle: on by default, old saves read as on', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.emberSpreadEnabled, true);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.emberSpreadEnabled;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).emberSpreadEnabled, true);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberSpreadEnabled: false }).emberSpreadEnabled, false);
});

test('ember rim toggle: on by default, old saves read as on', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.emberRimEnabled, true);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.emberRimEnabled;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).emberRimEnabled, true);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberRimEnabled: false }).emberRimEnabled, false);
});

test('streak sparks toggle: off by default, old saves read as off', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.emberStreakEnabled, false);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.emberStreakEnabled;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).emberStreakEnabled, false);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberStreakEnabled: true }).emberStreakEnabled, true);
});

test('ember range: 0 = auto, else 0.2 - 40 cm', async () => {
  const m = await import('./magicSparks');
  assert.equal(DEFAULT_STUDIO_STATE.magic.emberRangeCm, 0);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberRangeCm: 99 }).emberRangeCm, 40);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberRangeCm: 0.1 }).emberRangeCm, 0.2);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { emberRangeCm: -5 }).emberRangeCm, 0);
  assert.ok(Math.abs(m.computeEmberRangeM(0, 0.1) - 0.1 * m.EMBER_RANGE_RADII) < 1e-12);
  assert.ok(Math.abs(m.computeEmberRangeM(20, 0.1) - 0.2) < 1e-12);
});

test('circle candle reflection: default 1, clamped 0 - 3', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.circleCandleReflect, 1);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.circleCandleReflect;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).circleCandleReflect, 1);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { circleCandleReflect: 9 }).circleCandleReflect, 3);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { circleCandleReflect: -1 }).circleCandleReflect, 0);
});

test('circle candle reflection gloss: default 0.85, clamped 0 - 1', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.circleCandleGloss, 0.85);
  const old = { ...DEFAULT_STUDIO_STATE.magic } as Partial<MagicSettings>;
  delete old.circleCandleGloss;
  assert.equal(clampMagicSettings(old as MagicSettings, {}).circleCandleGloss, 0.85);
  assert.equal(clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { circleCandleGloss: 5 }).circleCandleGloss, 1);
});
