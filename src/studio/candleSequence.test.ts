import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_CANDLE_SEQUENCE_SETTINGS,
  applySequenceStepsToIndividualLit,
  buildCandleSequencePlan,
  clampCandleSequenceSettings,
  collectDueSequenceSteps,
  moveCandleOrderItem,
  resolveSequenceTargetIndices,
  toggleIndividualSelection,
} from './candleSequence';

test('clampCandleSequenceSettings enforces bounds, min<=max, and valid permutation', () => {
  const clamped = clampCandleSequenceSettings(DEFAULT_CANDLE_SEQUENCE_SETTINGS, {
    initialDelaySec: -2,
    igniteIntervalSec: 10,
    extinguishIntervalSec: 1.25,
    randomMinIntervalSec: 2.4,
    randomMaxIntervalSec: 1.5,
    order: [2, 2, 99, 0] as unknown as [number, number, number, number],
  });

  assert.equal(clamped.initialDelaySec, 0);
  assert.equal(clamped.igniteIntervalSec, 5.0);
  assert.equal(clamped.extinguishIntervalSec, 1.25);
  assert.equal(clamped.randomMinIntervalSec, 1.5);
  assert.equal(clamped.randomMaxIntervalSec, 1.5);
  assert.deepEqual(clamped.order, [2, 0, 1, 3]);
});

test('all mode and 0s interval schedule every candle simultaneously', () => {
  const allPlan = buildCandleSequencePlan({
    ...DEFAULT_CANDLE_SEQUENCE_SETTINGS,
    mode: 'all',
    action: 'extinguish',
    initialDelaySec: 0.4,
    extinguishIntervalSec: 0.8,
  });
  assert.equal(allPlan.steps.length, 4);
  assert.ok(allPlan.steps.every((s) => s.triggerAtMs === 400 && s.targetLit === false));

  const zeroIntervalSeq = buildCandleSequencePlan({
    ...DEFAULT_CANDLE_SEQUENCE_SETTINGS,
    mode: 'sequential',
    action: 'ignite',
    initialDelaySec: 0.3,
    igniteIntervalSec: 0,
    order: [3, 1, 2, 0],
  });
  assert.deepEqual(
    zeroIntervalSeq.steps.map((s) => s.candleIndex),
    [3, 1, 2, 0],
  );
  assert.ok(zeroIntervalSeq.steps.every((s) => s.triggerAtMs === 300));
  assert.equal(zeroIntervalSeq.totalDurationMs, 300);
});

test('ignite and extinguish intervals operate independently in sequential mode', () => {
  const ignitePlan = buildCandleSequencePlan({
    ...DEFAULT_CANDLE_SEQUENCE_SETTINGS,
    mode: 'sequential',
    action: 'ignite',
    initialDelaySec: 0.5,
    igniteIntervalSec: 0.3,
    extinguishIntervalSec: 1.2,
    order: [1, 0, 3, 2],
  });
  assert.deepEqual(
    ignitePlan.steps.map((s) => s.triggerAtMs),
    [500, 800, 1100, 1400],
  );

  const extPlan = buildCandleSequencePlan({
    ...DEFAULT_CANDLE_SEQUENCE_SETTINGS,
    mode: 'sequential',
    action: 'extinguish',
    initialDelaySec: 0.5,
    igniteIntervalSec: 0.3,
    extinguishIntervalSec: 1.2,
    order: [1, 0, 3, 2],
  });
  assert.deepEqual(
    extPlan.steps.map((s) => s.triggerAtMs),
    [500, 1700, 2900, 4100],
  );
});

test('separate gaps replace the common interval, and older settings get them from it', () => {
  const settings = clampCandleSequenceSettings(DEFAULT_CANDLE_SEQUENCE_SETTINGS, {
    perGapIntervals: true,
    igniteGapsSec: [0.12, 0, 9],
    extinguishGapsSec: [1, 2, 3],
  });
  assert.deepEqual(settings.igniteGapsSec, [0.12, 0, 5]);
  const times = (s: typeof settings) => buildCandleSequencePlan(s).steps.map((x) => x.triggerAtMs);
  assert.deepEqual(times(settings), [0, 120, 120, 5120]);
  assert.deepEqual(times({ ...settings, action: 'extinguish' }), [0, 1000, 3000, 6000]);
  assert.deepEqual(times({ ...settings, perGapIntervals: false }), [0, 450, 900, 1350]);

  const { perGapIntervals: _p, igniteGapsSec: _i, extinguishGapsSec: _e, ...older } = settings;
  const upgraded = clampCandleSequenceSettings(older as typeof settings, { igniteIntervalSec: 0.3 });
  assert.equal(upgraded.perGapIntervals, false);
  assert.deepEqual(upgraded.igniteGapsSec, [0.3, 0.3, 0.3]);
});

test('random mode produces valid permutation and honors min/max interval bounds', () => {
  let seed = 0.25;
  const rng = () => {
    seed = (seed * 9301 + 49297) % 233280;
    return seed / 233280;
  };

  const plan = buildCandleSequencePlan(
    {
      ...DEFAULT_CANDLE_SEQUENCE_SETTINGS,
      mode: 'random',
      action: 'ignite',
      initialDelaySec: 0.2,
      randomMinIntervalSec: 0.3,
      randomMaxIntervalSec: 0.7,
    },
    { rng },
  );

  assert.equal(plan.steps.length, 4);
  const sortedIndices = [...plan.steps.map((s) => s.candleIndex)].sort((a, b) => a - b);
  assert.deepEqual(sortedIndices, [0, 1, 2, 3]);
  assert.equal(plan.steps[0].triggerAtMs, 200);

  for (let i = 1; i < plan.steps.length; i++) {
    const gap = plan.steps[i].triggerAtMs - plan.steps[i - 1].triggerAtMs;
    assert.ok(gap >= 300 && gap <= 700, `random gap ${gap}ms should stay inside 300..700ms`);
  }

  // Zero min & max makes random mode fire simultaneously as well
  const zeroRand = buildCandleSequencePlan({
    ...DEFAULT_CANDLE_SEQUENCE_SETTINGS,
    mode: 'random',
    initialDelaySec: 0.1,
    randomMinIntervalSec: 0,
    randomMaxIntervalSec: 0,
  });
  assert.ok(zeroRand.steps.every((s) => s.triggerAtMs === 100));
});

test('individual mode filters only selected candles and handles empty/zero candles safely', () => {
  const settings = clampCandleSequenceSettings(DEFAULT_CANDLE_SEQUENCE_SETTINGS, {
    mode: 'individual',
    action: 'extinguish',
    order: [3, 2, 1, 0],
    individualSelected: [true, false, true, false],
    initialDelaySec: 0.1,
    extinguishIntervalSec: 0.5,
  });

  const plan = buildCandleSequencePlan(settings);
  assert.deepEqual(
    plan.steps.map((s) => s.candleIndex),
    [2, 0],
  );
  assert.deepEqual(
    plan.steps.map((s) => s.triggerAtMs),
    [100, 600],
  );

  // No selected candles -> empty plan, zero errors
  const emptyPlan = buildCandleSequencePlan({
    ...settings,
    individualSelected: [false, false, false, false],
  });
  assert.equal(emptyPlan.steps.length, 0);
  assert.equal(emptyPlan.totalDurationMs, 0);

  // Zero candles in scene -> empty plan, zero errors
  assert.deepEqual(resolveSequenceTargetIndices(settings, 0), []);
  assert.equal(buildCandleSequencePlan(settings, { candleCount: 0 }).steps.length, 0);
});

test('order manipulation, selection toggling, and step collection preserve timing on pause/resume', () => {
  const reordered = moveCandleOrderItem([0, 1, 2, 3], 2, -1);
  assert.deepEqual(reordered, [0, 2, 1, 3]);
  assert.deepEqual(moveCandleOrderItem(reordered, 0, -1), [0, 2, 1, 3]);

  const toggled = toggleIndividualSelection([true, true, true, true], 1);
  assert.deepEqual(toggled, [true, false, true, true]);

  const plan = buildCandleSequencePlan({
    ...DEFAULT_CANDLE_SEQUENCE_SETTINGS,
    mode: 'sequential',
    action: 'ignite',
    initialDelaySec: 0.2,
    igniteIntervalSec: 0.4,
    order: reordered,
  });

  // At 620ms (after pause & resume), steps 0 (200ms) and 1 (600ms) are due
  const tick1 = collectDueSequenceSteps(plan, 0, 620);
  assert.equal(tick1.dueSteps.length, 2);
  assert.equal(tick1.nextExecutedCount, 2);
  assert.equal(tick1.completed, false);

  const lit1 = applySequenceStepsToIndividualLit([false, false, false, false], tick1.dueSteps);
  assert.deepEqual(lit1, [true, false, true, false]);

  // At 1500ms, remaining steps 2 (1000ms) and 3 (1400ms) complete
  const tick2 = collectDueSequenceSteps(plan, tick1.nextExecutedCount, 1500);
  assert.equal(tick2.dueSteps.length, 2);
  assert.equal(tick2.completed, true);
  assert.deepEqual(applySequenceStepsToIndividualLit(lit1, tick2.dueSteps), [
    true,
    true,
    true,
    true,
  ]);
});
