import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PAPER_ASPECT_RATIO,
  clampMagicSettings,
  computeCandleCornerPlacements,
  computePaperCurlLift,
  computePaperDimensions,
  computePaperEdgePerturbation,
  computePaperEdgeUndulation,
  computePaperSheetLift,
  isSupportedImageFile,
} from './magic';
import { DEFAULT_STUDIO_STATE } from './presets';

test('paper dimensions strictly lock to 14:9 aspect ratio across all sizes', () => {
  for (const size of [0.65, 0.85, 1.0, 1.15, 1.3]) {
    const dims = computePaperDimensions(size);
    assert.ok(
      Math.abs(dims.aspectRatio - PAPER_ASPECT_RATIO) < 1e-6,
      `Expected 14:9 ratio for size ${size}, got ${dims.aspectRatio}`,
    );
    assert.ok(dims.width > dims.depth);
  }
});

test('paper curl keeps interior flat on the desk and lifts outer corners naturally without negative sink', () => {
  const centerLift = computePaperCurlLift(0, 0, 0.8, 'normal');
  const midLift = computePaperCurlLift(0.25, 0.25, 0.8, 'normal');
  const cornerLift = computePaperCurlLift(1, 1, 0.8, 'normal');
  const charredCornerLift = computePaperCurlLift(1, 1, 0.8, 'charred');

  assert.equal(centerLift, 0);
  assert.equal(midLift, 0);
  assert.ok(cornerLift > 0.002 && cornerLift < 0.012);
  assert.ok(charredCornerLift >= cornerLift);

  const zeroCurlLift = computePaperCurlLift(1, 1, 0, 'normal');
  assert.equal(zeroCurlLift, 0);
});

test('paper edge perturbation affects only perimeter vertices for torn/deckle/charred styles', () => {
  assert.deepEqual(computePaperEdgePerturbation(1, 1, 'normal'), { dx: 0, dz: 0 });
  assert.deepEqual(computePaperEdgePerturbation(0.2, -0.3, 'torn'), { dx: 0, dz: 0 });

  const tornCorner = computePaperEdgePerturbation(1, -1, 'torn');
  assert.ok(tornCorner.dx < 0 && tornCorner.dz > 0);
});

test('candle corners track 14:9 paper size and sit cleanly on top surface', () => {
  const placements = computeCandleCornerPlacements(1.0, 0.0024, 0.4, 'normal');
  assert.equal(placements.length, 4);
  for (const c of placements) {
    assert.ok(Math.abs(c.x) > Math.abs(c.z), '14:9 rectangle corners should be wider in X than Z');
    assert.ok(c.yOffset >= 0.0024, 'Candles on paper should sit at paper top thickness + local curl');
  }
});

test('clampMagicSettings and image format filter enforce safe constraints', () => {
  const clamped = clampMagicSettings(DEFAULT_STUDIO_STATE.magic, {
    paperAging: 2.5,
    paperRoughness: 0.01,
    paperSize: 5.0,
    circleRotationDeg: 400,
    circleOpacity: -0.4,
    burnSpeed: 10,
    burnEdgeWidth: 0.001,
    burnIrregularity: -2,
    burnGlowEnabled: false,
    circleGlowEnabled: false,
  });
  assert.equal(clamped.paperAging, 1);
  assert.equal(clamped.paperRoughness, 0.15);
  assert.equal(clamped.paperSize, 1.3);
  assert.equal(clamped.circleRotationDeg, 180);
  assert.equal(clamped.circleOpacity, 0);
  assert.equal(clamped.burnSpeed, 2.5);
  assert.equal(clamped.burnEdgeWidth, 0.02);
  assert.equal(clamped.burnIrregularity, 0);
  assert.equal(clamped.burnGlowEnabled, false);
  assert.equal(clamped.circleGlowEnabled, false);

  assert.equal(isSupportedImageFile({ name: 'parchment.webp', type: 'image/webp' }), true);
  assert.equal(isSupportedImageFile({ name: 'sigil.PNG', type: 'image/png' }), true);
  assert.equal(isSupportedImageFile({ name: 'scan.jpg', type: 'image/jpeg' }), true);
  assert.equal(isSupportedImageFile({ name: 'model.glb', type: '' }), false);
});

test('sheet lift: flat centre for the magic circle, gentle uneven rise toward the rim only', () => {
  for (const [nx, nz] of [[0, 0], [0.3, -0.2], [-0.35, 0.3]]) {
    assert.equal(computePaperSheetLift(nx, nz, 0.8, 'normal'), 0);
  }
  let maxLift = 0;
  const rimLifts = new Set<string>();
  for (let i = -10; i <= 10; i++) {
    const nx = i / 10;
    const v = computePaperEdgeUndulation(nx, 1, 0.8);
    assert.ok(v >= 0);
    rimLifts.add(v.toFixed(5));
    maxLift = Math.max(maxLift, computePaperSheetLift(nx, 1, 1, 'charred'));
  }
  assert.ok(rimLifts.size > 5, 'rim lift varies along the edge');
  assert.ok(maxLift < 0.014, `stays a gentle curl (${maxLift})`);
  assert.equal(computePaperEdgeUndulation(1, 1, 0), 0, 'no curl -> flat');
});

test('candles sit on the desk where the custom image cut the paper away', () => {
  const onPaper = computeCandleCornerPlacements(1.0, 0.0024, 0.4, 'normal', () => true);
  const noPaper = computeCandleCornerPlacements(1.0, 0.0024, 0.4, 'normal', () => false);
  for (let i = 0; i < 4; i++) {
    assert.ok(onPaper[i].yOffset >= 0.0024);
    assert.equal(noPaper[i].yOffset, 0);
    assert.equal(onPaper[i].x, noPaper[i].x);
    assert.equal(onPaper[i].z, noPaper[i].z);
  }
});

test('paper image settings: defaults keep the previous cover-fit behaviour and clamp safely', () => {
  const d = DEFAULT_STUDIO_STATE.magic;
  assert.equal(d.paperImageFit, 'cover');
  assert.equal(d.paperImageScaleX, 1);
  assert.equal(d.paperImageScaleY, 1);
  assert.equal(d.paperImageAspectLocked, true);
  assert.equal(d.paperWhiteKeyEnabled, false);
  assert.equal(d.paperWhiteKeyEdgeOnly, true);

  const c = clampMagicSettings(d, {
    paperImageScaleX: 99,
    paperImageScaleY: -1,
    paperImageOffsetX: 3,
    paperImageOffsetY: -3,
    paperWhiteKeyThreshold: 5,
    paperWhiteKeySoftness: -1,
    paperImageFit: 'stretch' as never,
  });
  assert.equal(c.paperImageScaleX, 3);
  assert.equal(c.paperImageScaleY, 0.2);
  assert.equal(c.paperImageOffsetX, 0.5);
  assert.equal(c.paperImageOffsetY, -0.5);
  assert.equal(c.paperWhiteKeyThreshold, 0.6);
  assert.equal(c.paperWhiteKeySoftness, 0);
  assert.equal(c.paperImageFit, 'cover');
});
