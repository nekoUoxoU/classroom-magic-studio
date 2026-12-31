import test from 'node:test';
import assert from 'node:assert/strict';
import { curtainsForEnvironment } from './cinematic';
import {
  CURTAIN_BLACKOUT_DEFAULT,
  CURTAIN_COLORS,
  CURTAIN_COLOR_IDS,
  clampCurtainBlackout,
  computeCurtainClothParams,
  computeCurtainRoomDimming,
  computeCurtainShadowBlock,
  computeDaylightScales,
  computeGapShaftBoost,
  resolveCurtainColorId,
} from './curtainLight';
import { computeCurtainPanelSpecs, computeWindowCurtainCoverage } from './curtainLayout';
import { DEFAULT_STUDIO_STATE } from './presets';

test('defaults reproduce the former curtain exactly (45 %, linen)', () => {
  assert.equal(CURTAIN_BLACKOUT_DEFAULT, 0.45);
  const evening = curtainsForEnvironment(DEFAULT_STUDIO_STATE.scene, { timeOfDay: 'morning' }, { timeOfDay: 'evening' });
  assert.equal(evening.curtainBlackout, 0.45);
  assert.equal(DEFAULT_STUDIO_STATE.scene.curtainColor, 'linen');
  const p = computeCurtainClothParams(0.45);
  assert.equal(p.opacity, 0.87);
  assert.equal(p.opaqueMix, 0);
  assert.equal(p.transmission, 1);
  for (const t of [0, 0.3, 1]) {
    assert.ok(Math.abs(computeCurtainShadowBlock(0.45, t) - (0.64 + (0.3 - 0.64) * t)) < 1e-12);
  }
  assert.equal(CURTAIN_COLORS.linen.color, '#f7f2e7');
  // Sheer or default curtains never dim the room
  assert.equal(computeCurtainRoomDimming([1, 1, 1, 1], 0.45, true), 0);
  assert.equal(computeCurtainRoomDimming([1, 1, 1, 1], 0.1, true), 0);
  assert.deepEqual(computeDaylightScales(0), { windowFill: 1, hemi: 1, ambient: 1, environment: 1 });
  assert.equal(computeGapShaftBoost(0, 1), 1);
});

test('blackout: monotonic look and shadow; 100 % = opaque cloth and a solid shadow', () => {
  let prev = computeCurtainClothParams(0);
  let prevBlock = computeCurtainShadowBlock(0, 0.5);
  for (let b = 0.05; b <= 1.0001; b += 0.05) {
    const p = computeCurtainClothParams(b);
    const block = computeCurtainShadowBlock(b, 0.5);
    assert.ok(p.opacity >= prev.opacity - 1e-12);
    assert.ok(p.transmission <= prev.transmission + 1e-12);
    assert.ok(block >= prevBlock - 1e-12);
    prev = p;
    prevBlock = block;
  }
  assert.equal(computeCurtainClothParams(1).opacity, 1);
  assert.equal(computeCurtainClothParams(1).opaqueMix, 1);
  for (const t of [0, 1]) assert.equal(computeCurtainShadowBlock(1, t), 1);
  assert.ok(computeCurtainShadowBlock(0, 1) <= 0.1 + 1e-12, 'sheer cloth lets most light through');
});

test('room dimming follows the covered share of the windows and the blackout', () => {
  const closed = computeWindowCurtainCoverage(computeCurtainPanelSpecs(8, { center: 0, edge: 0, hem: 0 }), 0);
  const open = computeWindowCurtainCoverage(computeCurtainPanelSpecs(8, { center: 0, edge: 0, hem: 0 }), 1);
  const dClosed = computeCurtainRoomDimming(closed, 1, true);
  assert.equal(dClosed, 1);
  assert.ok(computeCurtainRoomDimming(open, 1, true) < 0.3);
  assert.ok(computeCurtainRoomDimming(closed, 0.7, true) < dClosed);
  assert.equal(computeCurtainRoomDimming(closed, 1, false), 0, 'hidden curtains block nothing');
  // Two of four windows curtained (2 panels): about half
  const half = computeWindowCurtainCoverage(computeCurtainPanelSpecs(2, { center: 0, edge: 0, hem: 0 }), 0);
  assert.ok(Math.abs(computeCurtainRoomDimming(half, 1, true) - 0.5) < 1e-9);
  const s = computeDaylightScales(1);
  assert.ok(s.windowFill < 0.2 && s.hemi < 0.5 && s.environment < 0.5);
  // Shaft boost: capped, 0 = off
  assert.ok(computeGapShaftBoost(1, 2) <= 1.9);
  assert.equal(computeGapShaftBoost(1, 0), 1);
});

test('six colours incl. black; black is a dark charcoal with sheen, not a flat 0', () => {
  assert.deepEqual([...CURTAIN_COLOR_IDS], ['linen', 'beige', 'lightGray', 'green', 'navy', 'black']);
  const black = CURTAIN_COLORS.black;
  assert.notEqual(black.color, '#000000');
  assert.ok(black.sheen > CURTAIN_COLORS.linen.sheen);
  assert.ok(black.transmitColor && black.transmitColor.some((c) => c > 0.05));
  assert.equal(resolveCurtainColorId('black'), 'black');
  assert.equal(resolveCurtainColorId('pink'), 'linen');
  assert.equal(resolveCurtainColorId(undefined), 'linen');
  assert.equal(clampCurtainBlackout(undefined), 0.45);
  assert.equal(clampCurtainBlackout(2), 1);
});
