import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_CURTAIN_SPEC,
  buildVolumetricCurtainGeometryData,
  evaluateCurtainSurfacePoint,
} from './curtain';

test('curtain top header stays pinned under track and bottom hem has organic variation', () => {
  const topYs: number[] = [];
  const bottomYs: number[] = [];
  for (let i = 0; i <= 24; i++) {
    const u = i / 24;
    const top = evaluateCurtainSurfacePoint(u, 0.0, DEFAULT_CURTAIN_SPEC);
    const bot = evaluateCurtainSurfacePoint(u, 1.0, DEFAULT_CURTAIN_SPEC);
    assert.equal(top.pinWeight, 0);
    assert.equal(bot.pinWeight, 1);
    assert.ok(top.z >= -0.022, `top z ${top.z} must clear window sill`);
    assert.ok(bot.z >= -0.022, `bottom z ${bot.z} must clear window sill`);
    topYs.push(top.y);
    bottomYs.push(bot.y);
  }

  const botMin = Math.min(...bottomYs);
  const botMax = Math.max(...bottomYs);
  assert.ok(
    botMax - botMin > 0.008 && botMax - botMin < 0.05,
    `expected subtle organic hem undulation, got spread ${botMax - botMin}`,
  );
});

test('curtain folds have irregular spacing and distinct per-panel seed variation', () => {
  const panelA = evaluateCurtainSurfacePoint(0.37, 0.5, {
    ...DEFAULT_CURTAIN_SPEC,
    seed: 1.0,
  });
  const panelB = evaluateCurtainSurfacePoint(0.37, 0.5, {
    ...DEFAULT_CURTAIN_SPEC,
    seed: 3.7,
  });
  assert.notEqual(panelA.z.toFixed(4), panelB.z.toFixed(4));
  assert.ok(panelA.halfThickness > 0.001);
  assert.ok(panelA.thinness >= 0.25 && panelA.thinness <= 1.0);
});

test('buildVolumetricCurtainGeometryData builds closed two-sided mesh with valid indices and restPositions', () => {
  const buffers = buildVolumetricCurtainGeometryData(DEFAULT_CURTAIN_SPEC);
  const vertCount = buffers.positions.length / 3;
  assert.ok(vertCount > 2000);
  assert.equal(buffers.normals.length, buffers.positions.length);
  assert.equal(buffers.restPositions.length, buffers.positions.length);
  assert.equal(buffers.uvs.length, vertCount * 2);
  assert.equal(buffers.thinness.length, vertCount);
  assert.equal(buffers.pinWeights.length, vertCount);
  assert.equal(buffers.cavity.length, vertCount);
  assert.ok(buffers.cavity[0] >= 0.65 && buffers.cavity[0] <= 1.0);
  assert.ok(buffers.indices.length > 0);
  assert.ok(buffers.hookNormalizedXs.length >= 4);

  for (let i = 0; i < buffers.indices.length; i++) {
    assert.ok(buffers.indices[i] < vertCount, 'index out of range');
  }
  for (let i = 0; i < buffers.positions.length; i++) {
    assert.ok(Number.isFinite(buffers.positions[i]), 'non-finite vertex position');
    assert.ok(Number.isFinite(buffers.normals[i]), 'non-finite normal');
  }
});
