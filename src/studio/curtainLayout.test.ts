import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CURTAIN_COUNT_DEFAULT,
  CURTAIN_COUNT_MAX,
  CURTAIN_COUNT_MIN,
  CURTAIN_LAYOUT_HALF_SPAN,
  CURTAIN_WIDTH_DEFAULT,
  CURTAIN_WIDTH_MAX,
  CURTAIN_WIDTH_MIN,
  clampCurtainLayout,
  computeCurtainMeshDetail,
  computeCurtainPanelCentersZ,
  computeCurtainWindowOpennessAtZ,
  computeEffectiveCurtainWidth,
} from './curtainLayout';
import {
  CURTAIN_PANEL_CENTERS_Z,
  CURTAIN_PANEL_COUNT,
  computeCurtainPanelWindowOpenness,
} from './windAndWindow';
import { DEFAULT_CURTAIN_SPEC } from './curtain';

const EPS = 1e-9;

test('default curtain layout reproduces the original six pier-centred panels', () => {
  const centers = computeCurtainPanelCentersZ(CURTAIN_COUNT_DEFAULT, CURTAIN_WIDTH_DEFAULT);
  assert.equal(centers.length, CURTAIN_PANEL_COUNT);
  centers.forEach((z, i) => assert.ok(Math.abs(z - CURTAIN_PANEL_CENTERS_Z[i]) < 1e-9, `panel ${i}: ${z}`));
  assert.equal(computeEffectiveCurtainWidth(6, 1.18), 1.18);
  const detail = computeCurtainMeshDetail(1.18, DEFAULT_CURTAIN_SPEC.segX);
  assert.equal(detail.pleats, DEFAULT_CURTAIN_SPEC.pleats);
  assert.equal(detail.segX, DEFAULT_CURTAIN_SPEC.segX);
});

test('count and width are clamped, rounded and defaulted for old or invalid settings', () => {
  assert.deepEqual(clampCurtainLayout(undefined, undefined), { curtainCount: 6, curtainWidth: 1.18 });
  assert.deepEqual(clampCurtainLayout(Number.NaN, Number.NaN), { curtainCount: 6, curtainWidth: 1.18 });
  assert.deepEqual(clampCurtainLayout(0, 0.1), { curtainCount: CURTAIN_COUNT_MIN, curtainWidth: CURTAIN_WIDTH_MIN });
  assert.deepEqual(clampCurtainLayout(40, 9), { curtainCount: CURTAIN_COUNT_MAX, curtainWidth: CURTAIN_WIDTH_MAX });
  assert.equal(clampCurtainLayout(7.6, 1).curtainCount, 8);
});

test('every count/width combination stays on the track without overlapping panels', () => {
  for (let count = CURTAIN_COUNT_MIN; count <= CURTAIN_COUNT_MAX; count++) {
    for (let width = CURTAIN_WIDTH_MIN; width <= CURTAIN_WIDTH_MAX + EPS; width += 0.02) {
      const w = computeEffectiveCurtainWidth(count, width);
      const centers = computeCurtainPanelCentersZ(count, width);
      assert.equal(centers.length, count);
      assert.ok(w <= width + EPS && w > 0);
      // Outer edges exactly at the original span: never beyond the rail ends / front-back walls
      assert.ok(Math.abs(centers[0] - w / 2 + CURTAIN_LAYOUT_HALF_SPAN) < 1e-9);
      assert.ok(Math.abs(centers[count - 1] + w / 2 - CURTAIN_LAYOUT_HALF_SPAN) < 1e-9);
      assert.ok(CURTAIN_LAYOUT_HALF_SPAN < 6.4, 'inside the 12.8m room');
      for (let i = 1; i < count; i++) {
        assert.ok(centers[i] - centers[i - 1] >= w - 1e-9, `overlap count=${count} width=${width}`);
      }
      // Symmetric about the room centre
      assert.ok(Math.abs(centers[0] + centers[count - 1]) < 1e-9);
    }
  }
});

test('width is limited only when the requested panels cannot fit side by side', () => {
  assert.equal(computeEffectiveCurtainWidth(6, 2.0), 2.0);
  assert.ok(Math.abs(computeEffectiveCurtainWidth(12, 2.0) - (2 * CURTAIN_LAYOUT_HALF_SPAN) / 12) < 1e-9);
  assert.equal(computeEffectiveCurtainWidth(12, 0.6), 0.6);
});

test('mesh detail follows panel width so the fold spacing stays the same', () => {
  const narrow = computeCurtainMeshDetail(0.6, 78);
  const wide = computeCurtainMeshDetail(2.0, 78);
  assert.ok(narrow.pleats >= 3 && narrow.pleats < 7);
  assert.ok(wide.pleats > 7);
  assert.ok(narrow.segX < 78 && wide.segX > 78);
  assert.ok(Math.abs(2.0 / wide.pleats - 1.18 / 7) < 0.02);
});

test('z-based window coupling matches the original per-panel mapping for the default layout', () => {
  const samples = [
    [0, 0, 0, 0, 0],
    [1, 0, 0.5, 0.2, 1],
    [0.3, 0.9, 0.1, 0.7, 0.4],
  ];
  for (const bays of samples) {
    for (const dir of [-90, -20, 0, 20, 65, 120]) {
      CURTAIN_PANEL_CENTERS_Z.forEach((z, i) => {
        const a = computeCurtainWindowOpennessAtZ(bays, z, dir);
        const b = computeCurtainPanelWindowOpenness(bays, i, dir);
        assert.ok(Math.abs(a - b) < 1e-12, `bays=${bays} dir=${dir} panel=${i}`);
      });
    }
  }
});

test('z-based window coupling follows the nearest windows for added panels', () => {
  const bays = [0, 0, 1, 0, 0];
  // Panel hanging right in front of the open middle window
  assert.equal(computeCurtainWindowOpennessAtZ(bays, 0, 0), 1);
  // Panel in front of a closed window far from the open one
  assert.equal(computeCurtainWindowOpennessAtZ(bays, -4.6, 0), 0);
  // Panel on the pier next to the open window gets a share of it
  const pier = computeCurtainWindowOpennessAtZ(bays, -1.15, 0);
  assert.ok(pier > 0 && pier < 1);
  // Values stay in range everywhere along the track
  for (let z = -6.34; z <= 6.34; z += 0.05) {
    const o = computeCurtainWindowOpennessAtZ([0.2, 1, 0.4, 0, 0.9], z, 30);
    assert.ok(o >= 0 && o <= 1);
  }
});
