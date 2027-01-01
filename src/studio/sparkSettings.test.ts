import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnimation, createKey, expandCues, routesFromText, routesToText, sanitizeAnimation, type CameraAnimation } from './cameraAnimation';
import { applyPlan, describeForPlan, parseReply } from './cameraPlan';
import { DEFAULT_CANDLE_SEQUENCE_SETTINGS } from './candleSequence';
import { computeCameraPoseForMode, DEFAULT_STUDIO_STATE } from './presets';
import { SPARK_SETTING_KEYS, sameSparkSettings, sparkSettingsOf } from './sparkSettings';

const usual = sparkSettingsOf(DEFAULT_STUDIO_STATE.magic);
const fine = sparkSettingsOf({ ...usual, emberFineEnabled: true, sparkAmount: 3, sparkSpeed: 0.5 });
const view = computeCameraPoseForMode('angle', 40, { x: 0, z: 0 });
const route: CameraAnimation = {
  ...createAnimation('火花'),
  keys: [createKey(view, 0), { ...createKey(computeCameraPoseForMode('closeup', 40, { x: 0, z: 0 }), 8) }],
  cues: [
    { id: 'a', time: 1, kind: 'magicFlash' },
    { id: 'b', time: 3, kind: 'magicFlash', sparks: fine },
    { id: 'c', time: 5, kind: 'thunder' },
  ],
};

test('spark settings: exactly the known ones, in range', () => {
  assert.deepEqual(Object.keys(usual).sort(), [...SPARK_SETTING_KEYS].sort());
  for (const key of SPARK_SETTING_KEYS) assert.equal(usual[key], DEFAULT_STUDIO_STATE.magic[key], key);
  const s = sparkSettingsOf({ sparkSpeed: 99, sparkAmount: 'x' as unknown as number, emberStreakEnabled: true });
  assert.equal(s.sparkSpeed, 3);
  assert.equal(s.sparkAmount, 1);
  assert.ok(s.emberStreakEnabled);
  assert.ok(sameSparkSettings(fine, { ...fine }) && !sameSparkSettings(fine, usual));
});

test('only the burst with its own settings carries them', () => {
  const actions = expandCues(route.cues, DEFAULT_CANDLE_SEQUENCE_SETTINGS).map((a) => a.action);
  assert.deepEqual(actions, [{ type: 'magicFlash' }, { type: 'magicFlash', sparks: fine }, { type: 'thunder' }]);
});

test('they are saved, copied and read back; broken ones are repaired', () => {
  assert.deepEqual(sanitizeAnimation(JSON.parse(JSON.stringify(route)))!.cues, route.cues);
  const copied = routesFromText(routesToText([route]))[0];
  assert.deepEqual(copied.cues.map((c) => c.sparks), [undefined, fine, undefined]);
  const broken = sanitizeAnimation({ ...route, cues: [{ time: 1, kind: 'magicFlash', sparks: { sparkSpeed: -4, flashSize: null } }, { time: 2, kind: 'thunder', sparks: fine }] })!;
  assert.deepEqual(broken.cues[0].sparks, { ...usual, sparkSpeed: 0.1 });
  assert.ok(!('sparks' in broken.cues[1]));
});

test('they survive an edit by the AI that keeps the burst', () => {
  const O = { x: 0, z: 0 };
  const context = describeForPlan(route, view, O);
  const plan = JSON.parse(context.description).route;
  const reply = parseReply(
    JSON.stringify({ message: 'ok', plan: { ...plan, destination: 'current', pace: 'normal', shots: plan.shots.map((x: object) => ({ ...x, camera: null })) } }),
  );
  const next = applyPlan(reply!.plan!, route, context.poses, O)!;
  assert.deepEqual(next.cues.map((c) => c.sparks), [undefined, fine, undefined]);
});
