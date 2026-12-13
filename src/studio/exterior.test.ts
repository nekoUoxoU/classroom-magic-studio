import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_TREE_SPECIES,
  DEFAULT_EXTERIOR_SETTINGS,
  clampExteriorSettings,
  computeEffectiveFogDensity,
  generateTreePlacements,
  getTimeOfDayExteriorPatch,
} from './exterior';
import { CLASSROOM_DIMENSIONS, TIME_OF_DAY_ORDER } from './presets';

test('BUILTIN_TREE_SPECIES provides natural fallback tree varieties', () => {
  assert.ok(BUILTIN_TREE_SPECIES.length >= 3);
  const ids = BUILTIN_TREE_SPECIES.map((s) => s.id);
  assert.ok(ids.includes('builtin:mixed'));
  assert.ok(ids.includes('builtin:zelkova'));
  assert.ok(ids.includes('builtin:cedar'));
});

test('generateTreePlacements keeps all trees outside left window wall with natural variation', () => {
  const placements = generateTreePlacements({
    ...DEFAULT_EXTERIOR_SETTINGS.trees,
    count: 28,
    distanceFromWindow: 6.5,
    spacing: 4.0,
  });

  assert.equal(placements.length, 28);
  for (const p of placements) {
    assert.ok(
      p.x <= CLASSROOM_DIMENSIONS.windowWallX - 6.5,
      `tree x=${p.x} must stay outside window wall`,
    );
    assert.equal(p.y, -3.8);
    assert.ok(p.scaleY > 0.4 && p.scaleXZ > 0.4);
  }

  // Verify rotation & height vary across trees rather than uniform cloning
  const distinctYaws = new Set(placements.map((p) => p.yawRad.toFixed(2)));
  assert.ok(distinctYaws.size > 20);
});

test('getTimeOfDayExteriorPatch syncs atmosphere haze and clears overrides across all 5 times of day', () => {
  for (const tod of TIME_OF_DAY_ORDER) {
    const updated = getTimeOfDayExteriorPatch(tod, {
      ...DEFAULT_EXTERIOR_SETTINGS,
      sky: { ...DEFAULT_EXTERIOR_SETTINGS.sky, skyColorOverride: '#ff00ff' },
      atmosphere: {
        ...DEFAULT_EXTERIOR_SETTINGS.atmosphere,
        hazeColorOverride: '#123456',
      },
    });
    assert.equal(updated.sky.skyColorOverride, null);
    assert.equal(updated.atmosphere.hazeColorOverride, null);
    assert.ok(updated.atmosphere.hazeStrength > 0);
  }
});

test('clampExteriorSettings and computeEffectiveFogDensity enforce valid ranges', () => {
  const clamped = clampExteriorSettings(DEFAULT_EXTERIOR_SETTINGS, {
    sky: { cloudAmount: 5 },
    trees: { count: 999, distanceFromWindow: 1.0, leafDensity: 5.0 },
    wind: { speed: -2, strength: 10, directionDeg: 725 },
    atmosphere: { fogEnabled: true, hazeStrength: 0.2, farVisibility: 0.1 },
  });

  assert.equal(clamped.sky.cloudAmount, 1);
  assert.equal(clamped.trees.count, 64);
  assert.equal(clamped.trees.distanceFromWindow, 4.0);
  assert.equal(clamped.trees.leafDensity, 1.5);
  assert.equal(clamped.wind.speed, 0);
  assert.equal(clamped.wind.strength, 2.0);
  assert.equal(clamped.wind.directionDeg, 5);
  assert.equal(clamped.atmosphere.hazeStrength, 0.06);
  assert.equal(clamped.atmosphere.farVisibility, 0.2);

  assert.ok(computeEffectiveFogDensity(clamped.atmosphere) > 0);
  assert.equal(
    computeEffectiveFogDensity({ ...clamped.atmosphere, fogEnabled: false }),
    0,
  );
});
