import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MAGIC_BURN_BASE_DURATION_SEC,
  MAGIC_BURN_DIRECTIONS,
  computeCenterOutBurnRadius,
  createInitialMagicBurnRuntime,
  directionToShaderCode,
  evaluateMagicBurnVisibility,
  pauseMagicBurn,
  playMagicBurn,
  replayMagicBurn,
  stepMagicBurn,
  triggerMagicBurnAction,
} from './magicBurn';

test('initial Burn Away state starts completely hidden before playback', () => {
  const rt = createInitialMagicBurnRuntime();
  assert.equal(rt.action, 'appear');
  assert.equal(rt.status, 'idle');
  assert.equal(rt.progress, 0);

  const vis = evaluateMagicBurnVisibility(rt);
  assert.equal(vis.isCompletelyHidden, true);
  assert.equal(vis.isCompletelyVisible, false);
  assert.equal(vis.isBoundaryActive, false);
  assert.equal(vis.revealProgress, 0);
});

test('appear transition sweeps from 0 to 1, supports pause/resume, and settles visible', () => {
  let rt = createInitialMagicBurnRuntime();
  rt = triggerMagicBurnAction(rt, 'appear');
  assert.equal(rt.action, 'appear');
  assert.equal(rt.status, 'playing');

  // Step halfway at 1.0x speed
  rt = stepMagicBurn(rt, MAGIC_BURN_BASE_DURATION_SEC * 0.5, 1.0);
  assert.equal(rt.status, 'playing');
  assert.ok(Math.abs(rt.progress - 0.5) < 1e-6);

  const midVis = evaluateMagicBurnVisibility(rt);
  assert.equal(midVis.isBoundaryActive, true);
  assert.equal(midVis.isCompletelyHidden, false);
  assert.equal(midVis.isCompletelyVisible, false);

  // Pause holds exact progress even if stepped
  rt = pauseMagicBurn(rt);
  assert.equal(rt.status, 'paused');
  const pausedStepped = stepMagicBurn(rt, 1.0, 1.0);
  assert.equal(pausedStepped.progress, rt.progress);

  // Resume and finish
  rt = playMagicBurn(rt);
  assert.equal(rt.status, 'playing');
  rt = stepMagicBurn(rt, MAGIC_BURN_BASE_DURATION_SEC * 0.6, 1.0);
  assert.equal(rt.status, 'completed');
  assert.equal(rt.progress, 1);

  const endVis = evaluateMagicBurnVisibility(rt);
  assert.equal(endVis.isCompletelyVisible, true);
  assert.equal(endVis.isBoundaryActive, false);
  assert.equal(endVis.revealProgress, 1);
});

test('disappear transition sweeps in reverse from visible to completely hidden', () => {
  let rt = createInitialMagicBurnRuntime();
  rt = triggerMagicBurnAction(rt, 'appear');
  rt = stepMagicBurn(rt, MAGIC_BURN_BASE_DURATION_SEC, 1.0);
  assert.equal(rt.status, 'completed');

  rt = triggerMagicBurnAction(rt, 'disappear');
  assert.equal(rt.action, 'disappear');
  assert.equal(rt.status, 'playing');
  assert.equal(rt.progress, 0);

  // At progress=0 of disappear, circle is still visible; at 0.5 boundary is active
  assert.equal(evaluateMagicBurnVisibility(rt).isCompletelyVisible, true);

  rt = stepMagicBurn(rt, MAGIC_BURN_BASE_DURATION_SEC * 0.25, 2.0); // 2x speed -> +0.5 progress
  assert.ok(Math.abs(rt.progress - 0.5) < 1e-6);
  assert.equal(evaluateMagicBurnVisibility(rt).isBoundaryActive, true);
  assert.ok(Math.abs(evaluateMagicBurnVisibility(rt).revealProgress - 0.5) < 1e-6);

  rt = stepMagicBurn(rt, MAGIC_BURN_BASE_DURATION_SEC, 2.0);
  assert.equal(rt.status, 'completed');
  assert.equal(rt.progress, 1);
  assert.equal(evaluateMagicBurnVisibility(rt).isCompletelyHidden, true);
  assert.equal(evaluateMagicBurnVisibility(rt).isCompletelyVisible, false);
});

test('play from completed and replay restart cleanly from progress 0', () => {
  let rt = createInitialMagicBurnRuntime();
  rt = triggerMagicBurnAction(rt, 'appear');
  rt = stepMagicBurn(rt, MAGIC_BURN_BASE_DURATION_SEC, 1.0);
  assert.equal(rt.status, 'completed');

  const restarted = playMagicBurn(rt);
  assert.equal(restarted.status, 'playing');
  assert.equal(restarted.progress, 0);

  const mid = stepMagicBurn(restarted, 0.5, 1.0);
  const replayed = replayMagicBurn(mid);
  assert.equal(replayed.action, 'appear');
  assert.equal(replayed.status, 'playing');
  assert.equal(replayed.progress, 0);
});

test('directionToShaderCode maps all Burn Away directions cleanly', () => {
  assert.equal(directionToShaderCode('left-to-right'), 0);
  assert.equal(directionToShaderCode('right-to-left'), 1);
  assert.equal(directionToShaderCode('top-to-bottom'), 2);
  assert.equal(directionToShaderCode('bottom-to-top'), 3);
  assert.equal(directionToShaderCode('center-out'), 4);
});

test('direction choices: the four existing ones unchanged and in order, then centre-out', () => {
  assert.deepEqual(
    MAGIC_BURN_DIRECTIONS.map((d) => [d.id, d.labelJa, d.shaderCode]),
    [
      ['left-to-right', '左から右', 0],
      ['right-to-left', '右から左', 1],
      ['top-to-bottom', '上から下', 2],
      ['bottom-to-top', '下から上', 3],
      ['center-out', '中心から外へ', 4],
    ],
  );
  for (const d of MAGIC_BURN_DIRECTIONS) assert.equal(directionToShaderCode(d.id), d.shaderCode);
});

test('centre-out burn radius: half the circle size, follows circleScale, clamped like it', () => {
  assert.equal(computeCenterOutBurnRadius({ circleScale: 0.9 }), 0.45); // default circle
  assert.equal(computeCenterOutBurnRadius({ circleScale: 1.2 }), 0.6);
  assert.equal(computeCenterOutBurnRadius({ circleScale: 0.35 }), 0.175);
  assert.equal(computeCenterOutBurnRadius({ circleScale: 9 }), 0.625);
  assert.equal(computeCenterOutBurnRadius({ circleScale: Number.NaN }), 0.175);
});
