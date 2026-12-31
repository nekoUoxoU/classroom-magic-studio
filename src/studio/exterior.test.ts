import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BUILTIN_TREE_SPECIES,
  DEFAULT_EXTERIOR_SETTINGS,
  EXTERIOR_GROUND_Y,
  MOUNTAIN_HEIGHT_RANGE,
  resolveExteriorMountains,
  ridgeLayerPlacement,
  clampExteriorSettings,
  computeEffectiveFogDensity,
  generateTreePlacements,
  getTimeOfDayExteriorPatch,
  sunThroughClouds,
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

test('sunThroughClouds dims the sun with more and thicker clouds, never at the initial setting', () => {
  const at = (cloudAmount: number, cloudThickness: number, cloudsEnabled = true) =>
    sunThroughClouds({ skyColorOverride: null, cloudsEnabled, cloudAmount, cloudThickness });
  assert.equal(at(0.48, 0.5), 1);
  assert.equal(at(0, 0), 1);
  assert.equal(at(2, 1, false), 1);
  assert.ok(at(1, 0.5) < 1 && at(2, 0.5) < at(1, 0.5) && at(2, 1) < at(2, 0.5));
  assert.ok(at(2, 1) > 0.05 && at(2, 1) < 0.15);
});

test('clampExteriorSettings and computeEffectiveFogDensity enforce valid ranges', () => {
  const clamped = clampExteriorSettings(DEFAULT_EXTERIOR_SETTINGS, {
    sky: { cloudAmount: 5, cloudThickness: -1 },
    trees: { count: 999, distanceFromWindow: 1.0, leafDensity: 5.0 },
    wind: { speed: -2, strength: 10, directionDeg: 725 },
    atmosphere: { fogEnabled: true, hazeStrength: 0.2, farVisibility: 0.1 },
  });

  assert.equal(clamped.sky.cloudAmount, 2);
  assert.equal(clamped.sky.cloudThickness, 0);
  assert.equal(clamped.trees.count, 64);
  assert.equal(clamped.trees.distanceFromWindow, 4.0);
  assert.equal(clamped.trees.leafDensity, 1.5);
  assert.equal(clamped.wind.speed, 0);
  assert.equal(clamped.wind.strength, 4.0);
  assert.equal(clamped.wind.directionDeg, 5);
  assert.equal(clamped.atmosphere.hazeStrength, 0.06);
  assert.equal(clamped.atmosphere.farVisibility, 0.2);

  assert.ok(computeEffectiveFogDensity(clamped.atmosphere) > 0);
  assert.equal(
    computeEffectiveFogDensity({ ...clamped.atmosphere, fogEnabled: false }),
    0,
  );
});

test('mountain height defaults to 100% and older settings without it load at 100%', () => {
  assert.deepEqual(DEFAULT_EXTERIOR_SETTINGS.mountains, { heightScale: 1 });
  const { mountains: _omit, ...older } = DEFAULT_EXTERIOR_SETTINGS;
  assert.equal(resolveExteriorMountains(undefined).heightScale, 1);
  assert.equal(clampExteriorSettings(older, {}).mountains?.heightScale, 1);
});

test('mountain height is clamped to 50-200% and broken values fall back to 100%', () => {
  const clampTo = (v: number) =>
    clampExteriorSettings(DEFAULT_EXTERIOR_SETTINGS, { mountains: { heightScale: v } }).mountains
      ?.heightScale;
  assert.equal(clampTo(0.1), MOUNTAIN_HEIGHT_RANGE.min);
  assert.equal(clampTo(5), MOUNTAIN_HEIGHT_RANGE.max);
  assert.equal(clampTo(1.35), 1.35);
  assert.equal(clampTo(Number.NaN), 1);
  assert.equal(
    resolveExteriorMountains({ heightScale: 'tall' as unknown as number }).heightScale,
    1,
  );
});

test('mountain height survives time-of-day changes and other exterior edits', () => {
  const raised = clampExteriorSettings(DEFAULT_EXTERIOR_SETTINGS, {
    mountains: { heightScale: 1.6 },
  });
  for (const tod of TIME_OF_DAY_ORDER) {
    assert.equal(getTimeOfDayExteriorPatch(tod, raised).mountains?.heightScale, 1.6);
  }
  assert.equal(clampExteriorSettings(raised, { wind: { speed: 2 } }).mountains?.heightScale, 1.6);
});

test('ridge placement at 100% is the original position and scaling keeps the foot buried', () => {
  for (const h of [10.5, 16]) {
    const base = ridgeLayerPlacement(h, 1);
    assert.equal(base.scaleY, 1);
    assert.ok(Math.abs(base.centerY - (-3.8 + h * 0.34)) < 1e-9);
    for (const s of [0.5, 1, 1.5, 2]) {
      const p = ridgeLayerPlacement(h, s);
      // The plane spans centre ± h/2 before scaling; its bottom must stay under the ground.
      assert.ok(p.centerY - (h / 2) * p.scaleY < EXTERIOR_GROUND_Y);
      // The highest ridge point (profile ≤ 1.05 on the upper half) grows linearly above the ground.
      const top = p.centerY + (h / 2) * 1.05 * p.scaleY - EXTERIOR_GROUND_Y;
      const baseTop = base.centerY + (h / 2) * 1.05 - EXTERIOR_GROUND_Y;
      assert.ok(Math.abs(top - baseTop * s) < 1e-9);
    }
  }
});
