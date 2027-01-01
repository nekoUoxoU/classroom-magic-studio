import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnimation, createKey, expandCues, routesFromText, routesToText, sanitizeAnimation, seededRandom, type CameraAnimation } from './cameraAnimation';
import { applyPlan, describeForPlan, parseReply } from './cameraPlan';
import { DEFAULT_CANDLE_SEQUENCE_SETTINGS } from './candleSequence';
import { computeCameraPoseForMode, DEFAULT_STUDIO_STATE } from './presets';
import { countLiveFineSparks, createFineSparkPool, emitFineSparks, stepFineSparks } from './fineSparks';
import {
  EMBER_FADE_IN_SEC,
  EMBER_REFERENCE_RADIUS_M,
  computeEmberBrightness,
  countLiveSparks,
  createSparkPool,
  emitSparkBurst,
  sparkAgeNorm,
  sparkOnsetScale,
  stepSparks,
} from './magicSparks';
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

test('spark life: shorter or longer, bursts of fine sparks included, and short ones still shine', () => {
  const field = { x: 0, z: 0, radius: EMBER_REFERENCE_RADIUS_M, floorY: 0 };
  const origin = { x: 0, y: 0, z: 0 };
  /** Seconds until the last spark is gone, and the brightest one on the way. */
  const ember = (life: number) => {
    const pool = createSparkPool(200);
    emitSparkBurst(pool, 72, origin, seededRandom(1), 0.05, 0, { speedScale: 1, lifeScale: life });
    let peak = 0;
    let t = 0;
    for (; countLiveSparks(pool) > 0; t += 1 / 60) {
      stepSparks(pool, 1 / 60, field);
      for (let i = 0; i < 72; i++) {
        peak = Math.max(peak, computeEmberBrightness(sparkAgeNorm(pool, i), pool.seed[i], pool.age[i], EMBER_FADE_IN_SEC * sparkOnsetScale(life)));
      }
    }
    return { t, peak };
  };
  const usualEmber = ember(1);
  const short = ember(0.1);
  assert.ok(Math.abs(short.t / usualEmber.t - 0.1) < 0.02);
  assert.ok(Math.abs(ember(2).t / usualEmber.t - 2) < 0.02);
  assert.ok(short.peak > usualEmber.peak * 0.8);

  const fineTime = (life: number) => {
    const pool = createFineSparkPool(2000);
    emitFineSparks(pool, 150, origin, seededRandom(1), 0.05, 0, 0.5, 1, life);
    let t = 0;
    for (; countLiveFineSparks(pool) > 0; t += 1 / 60) stepFineSparks(pool, 1 / 60, field, { halfWidth: 0.3, halfDepth: 0.2 }, life);
    return t;
  };
  assert.ok(fineTime(0.2) < fineTime(1) * 0.3);
  assert.ok(fineTime(2) > fineTime(1) * 1.6);
});
