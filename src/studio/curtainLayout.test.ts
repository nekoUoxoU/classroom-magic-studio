import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CURTAIN_COUNT_DEFAULT,
  CURTAIN_COUNT_MAX,
  CURTAIN_COUNT_MIN,
  CURTAIN_FULL_BOTTOM_Y,
  CURTAIN_GAP_DEFAULTS_CM,
  CURTAIN_PIER_OVERLAP,
  CURTAIN_SHARED_FRAME_OVERLAP,
  WINDOW_SILL_TOP_Y,
  clampCurtainCount,
  clampCurtainGapsCm,
  computeCurtainHemPlacement,
  computeCurtainLayoutKey,
  computeCurtainPanelPlacement,
  computeCurtainPanelSpecs,
  computeCurtainsPerWindow,
  computeWindowCurtainCoverage,
  curtainGapsFromCm,
  windowClearSpan,
  type CurtainGaps,
} from './curtainLayout';
import { WINDOW_BAY_CENTERS_Z, WINDOW_GEOMETRY_SPEC, windowSideHasPier } from './windAndWindow';
import { DEFAULT_STUDIO_STATE } from './presets';

const SEALED: CurtainGaps = { center: 0, edge: 0, hem: 0 };
const DEFAULT_GAPS = curtainGapsFromCm(CURTAIN_GAP_DEFAULTS_CM);

test('count: 1-8, default 8; older 2-12 / missing values are clamped', () => {
  assert.equal(CURTAIN_COUNT_MIN, 1);
  assert.equal(CURTAIN_COUNT_MAX, 8);
  assert.equal(CURTAIN_COUNT_DEFAULT, 8);
  assert.equal(DEFAULT_STUDIO_STATE.scene.curtainCount, 8);
  assert.equal(clampCurtainCount(undefined), 8);
  assert.equal(clampCurtainCount(Number.NaN), 8);
  assert.equal(clampCurtainCount(0), 1);
  assert.equal(clampCurtainCount(12), 8);
  assert.equal(clampCurtainCount(6.4), 6);
});

test('assignment: 1-4 one per window, 5-8 up to two per window, centre windows first', () => {
  const table: Record<number, number[]> = {
    1: [0, 1, 0, 0],
    2: [0, 1, 1, 0],
    3: [1, 1, 1, 0],
    4: [1, 1, 1, 1],
    5: [1, 2, 1, 1],
    6: [1, 2, 2, 1],
    7: [2, 2, 2, 1],
    8: [2, 2, 2, 2],
  };
  for (let n = 1; n <= 8; n++) {
    const per = computeCurtainsPerWindow(n);
    assert.deepEqual(per, table[n], `${n} panels`);
    assert.equal(per.reduce((a, b) => a + b, 0), n);
    assert.ok(Math.max(...per) - Math.min(...per) <= 1, 'never more than one apart');
    assert.equal(computeCurtainPanelSpecs(n, DEFAULT_GAPS).length, n);
  }
});

test('closed with no gaps: every assigned window is covered beyond its frame (1-8 panels)', () => {
  for (let n = 1; n <= 8; n++) {
    const specs = computeCurtainPanelSpecs(n, SEALED);
    const per = computeCurtainsPerWindow(n);
    const cover = computeWindowCurtainCoverage(specs, 0);
    for (let w = 0; w < 4; w++) {
      assert.equal(cover[w], per[w] > 0 ? 1 : 0, `${n} panels, window ${w}`);
      if (per[w] === 0) continue;
      const mine = specs.filter((s) => s.windowIndex === w);
      const lo = Math.min(...mine.map((s) => Math.min(s.fixedEdgeZ, s.closedLeadZ)));
      const hi = Math.max(...mine.map((s) => Math.max(s.fixedEdgeZ, s.closedLeadZ)));
      const cz = WINDOW_BAY_CENTERS_Z[w];
      const half = WINDOW_GEOMETRY_SPEC.bayWidth / 2;
      // Reaches over the pier where there is one, and just past the shared frame where two
      // windows meet frame to frame
      const reach = (side: -1 | 1) =>
        windowSideHasPier(w, side) ? CURTAIN_PIER_OVERLAP : CURTAIN_SHARED_FRAME_OVERLAP;
      assert.ok(lo <= cz - half - reach(-1) + 1e-9);
      assert.ok(hi >= cz + half + reach(1) - 1e-9);
      if (mine.length === 2) {
        // The two panels overlap in the middle (no slit) and hang at different depths
        const [front, back] = mine;
        assert.ok(front.closedLeadZ > back.closedLeadZ);
        assert.notEqual(front.depthOffset, back.depthOffset);
      }
    }
  }
});

test('panels stay on the track; neighbouring windows only overlap across a shared frame, at different depths', () => {
  for (let n = 1; n <= 8; n++) {
    const specs = computeCurtainPanelSpecs(n, SEALED);
    const spans = specs
      .map((s) => [Math.min(s.fixedEdgeZ, s.closedLeadZ), Math.max(s.fixedEdgeZ, s.closedLeadZ), s.windowIndex] as const)
      .sort((a, b) => a[0] - b[0]);
    for (const [lo, hi] of spans) {
      assert.ok(lo > -6.1 && hi < 6.1, 'stays on the track');
    }
    for (let i = 0; i < specs.length; i++) {
      for (let j = 0; j < specs.length; j++) {
        const a = specs[i];
        const b = specs[j];
        if (a.windowIndex === b.windowIndex) continue;
        const aLo = Math.min(a.fixedEdgeZ, a.closedLeadZ);
        const aHi = Math.max(a.fixedEdgeZ, a.closedLeadZ);
        const bLo = Math.min(b.fixedEdgeZ, b.closedLeadZ);
        const bHi = Math.max(b.fixedEdgeZ, b.closedLeadZ);
        const overlap = Math.min(aHi, bHi) - Math.max(aLo, bLo);
        if (overlap <= 0) continue;
        assert.ok(overlap <= 2 * CURTAIN_SHARED_FRAME_OVERLAP + 1e-9, 'only a few cm across the shared frame');
        assert.notEqual(a.depthOffset, b.depthOffset, 'overlapping cloth never z-fights');
      }
    }
  }
});

test('gaps: centre / edge slits are exactly the set width; open curtains leave most of the window clear', () => {
  const gaps: CurtainGaps = { center: 0.03, edge: 0.02, hem: 0 };
  const specs = computeCurtainPanelSpecs(8, gaps);
  for (let w = 0; w < 4; w++) {
    const [front, back] = specs.filter((s) => s.windowIndex === w);
    assert.ok(Math.abs(back.closedLeadZ - front.closedLeadZ - 0.03) < 1e-9, 'centre gap');
    const [a, b] = windowClearSpan(w);
    assert.ok(Math.abs(front.fixedEdgeZ - (a + 0.02)) < 1e-9, 'front edge gap');
    assert.ok(Math.abs(back.fixedEdgeZ - (b - 0.02)) < 1e-9, 'back edge gap');
    const span = b - a;
    const cover = computeWindowCurtainCoverage(specs, 0)[w];
    assert.ok(Math.abs(cover - (span - 0.07) / span) < 1e-9);
  }
  for (let n = 1; n <= 8; n++) {
    const cover = computeWindowCurtainCoverage(computeCurtainPanelSpecs(n, SEALED), 1);
    for (const c of cover) assert.ok(c <= 0.3, `fully open leaves >= 70 % clear (${n} panels: ${c})`);
  }
});

test('opening gathers against the fixed edge: the fixed edge never moves, the cloth never stretches', () => {
  for (const spec of computeCurtainPanelSpecs(5, DEFAULT_GAPS)) {
    let prevLead = spec.closedLeadZ;
    for (let o = 0; o <= 1.0001; o += 0.1) {
      const p = computeCurtainPanelPlacement(spec, o);
      const lo = p.centerZ - (spec.width * p.widthScale) / 2;
      const hi = p.centerZ + (spec.width * p.widthScale) / 2;
      const fixed = spec.dir > 0 ? lo : hi;
      assert.ok(Math.abs(fixed - spec.fixedEdgeZ) < 1e-9, 'fixed edge stays');
      assert.ok(p.widthScale <= 1 + 1e-12, 'never wider than the cloth');
      // Lead moves monotonically toward the fixed edge
      assert.ok(spec.dir * (prevLead - p.leadZ) >= -1e-12);
      prevLead = p.leadZ;
    }
  }
  // Single panels on inner windows gather toward the centre pier, outer ones toward the ends
  const singles = computeCurtainPanelSpecs(4, SEALED);
  assert.deepEqual(singles.map((s) => s.dir), [1, -1, 1, -1]);
});

test('hem: 0 keeps the full-length panel below the sill; a gap lifts the hem above the sill', () => {
  const sealed = computeCurtainHemPlacement(0);
  assert.ok(Math.abs(sealed.scaleY - 1) < 1e-12);
  assert.ok(Math.abs(sealed.bottomY - CURTAIN_FULL_BOTTOM_Y) < 1e-12);
  assert.ok(sealed.bottomY < WINDOW_SILL_TOP_Y);
  const lifted = computeCurtainHemPlacement(0.03);
  assert.ok(Math.abs(lifted.bottomY - (WINDOW_SILL_TOP_Y + 0.03)) < 1e-12);
  assert.ok(lifted.scaleY < 1 && lifted.scaleY > 0.9);
});

test('gap settings: cm clamped, defaults 1.5 / 1 / 3 cm; layout key ignores the hem', () => {
  assert.deepEqual(clampCurtainGapsCm(undefined, undefined, undefined), { center: 1.5, edge: 1, hem: 3 });
  assert.deepEqual(clampCurtainGapsCm(-1, 99, 99), { center: 0, edge: 5, hem: 10 });
  const a = computeCurtainLayoutKey(8, { center: 0.01, edge: 0, hem: 0 });
  const b = computeCurtainLayoutKey(8, { center: 0.01, edge: 0, hem: 0.05 });
  assert.equal(a, b);
  assert.notEqual(a, computeCurtainLayoutKey(7, { center: 0.01, edge: 0, hem: 0 }));
});
