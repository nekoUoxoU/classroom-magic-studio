import assert from 'node:assert/strict';
import test from 'node:test';
import { computeMagicBurnDurationSec, type MagicBurnRuntimeState } from './magicBurn';
import { clampMagicSettings } from './magic';
import {
  MAGIC_SPIN_STRENGTH_DEFAULT,
  MAGIC_SPIN_STRENGTH_MAX,
  MAGIC_SPIN_STRENGTH_MIN,
  clampSpinSettings,
  computeExportSpinAngle,
  computeSpinVelocityProfile,
  computeStopModeCruiseVelocity,
  createCanonicalSpinTrack,
  evaluateSpinTrack,
  replanSpinTrack,
  spinEaseCurve,
  spinEaseCurveIntegral,
  spinSmoothstep,
  spinSmoothstepIntegral,
  wrapSpinAngle,
  type MagicSpinSettings,
  type SpinTrack,
} from './magicSpin';
import { DEFAULT_STUDIO_STATE } from './presets';

const DEG = Math.PI / 180;
const close = (a: number, b: number, eps = 1e-9, msg = '') =>
  assert.ok(Math.abs(a - b) <= eps, `${msg} ${a} ≈ ${b}`);

const settings = (patch: Partial<MagicSpinSettings> = {}): MagicSpinSettings => ({
  spinAfterAppear: 'stop',
  spinSpeedDegPerSec: 45,
  spinEaseInSec: 0.8,
  spinEaseOutSec: 0.8,
  spinEaseInStrength: 1,
  spinEaseOutStrength: 1,
  ...patch,
});

const STRENGTHS = [0, 0.5, 1, 1.5, 2, 2.7, 3];
const LENGTHS = [0, 0.3, 0.8, 1.5, 3];
const APPEARS = [0.25, 1, 2.5].map((s) => computeMagicBurnDurationSec(s));

/** Checks a track for continuity, clockwise-only motion and a bounded velocity. */
function assertSmoothClockwise(track: SpinTrack, until: number, maxVel: number, label: string) {
  const h = 1e-3;
  let prev = evaluateSpinTrack(track, 0);
  for (let t = h; t <= until + 1e-12; t += h) {
    const cur = evaluateSpinTrack(track, t);
    assert.ok(cur.velocity >= -1e-12, `${label}: clockwise only at ${t}`);
    assert.ok(cur.velocity <= maxVel + 1e-9, `${label}: velocity ${cur.velocity} ≤ ${maxVel}`);
    assert.ok(cur.angle >= prev.angle - 1e-12, `${label}: angle never goes back`);
    assert.ok(cur.angle - prev.angle <= maxVel * h + 1e-9, `${label}: no angle jump at ${t}`);
    prev = cur;
  }
}

test('settings: ease strengths 0-3, default 1, older settings get the default', () => {
  assert.equal(MAGIC_SPIN_STRENGTH_MIN, 0);
  assert.equal(MAGIC_SPIN_STRENGTH_MAX, 3);
  assert.equal(MAGIC_SPIN_STRENGTH_DEFAULT, 1);
  const m = DEFAULT_STUDIO_STATE.magic;
  assert.equal(m.spinEaseInStrength, 1);
  assert.equal(m.spinEaseOutStrength, 1);
  const c = clampMagicSettings(m, { spinEaseInStrength: -2, spinEaseOutStrength: 9 });
  assert.equal(c.spinEaseInStrength, 0);
  assert.equal(c.spinEaseOutStrength, 3);
  const legacy = { ...m } as Partial<typeof m>;
  delete legacy.spinEaseInStrength;
  delete legacy.spinEaseOutStrength;
  const migrated = clampMagicSettings(legacy as typeof m, {});
  assert.equal(migrated.spinEaseInStrength, 1);
  assert.equal(migrated.spinEaseOutStrength, 1);
  assert.equal(clampSpinSettings({ spinEaseInStrength: Number.NaN }).easeInStrength, 1);
  // Strength edits leave every other spin setting alone.
  const s = clampMagicSettings(m, { spinEaseInStrength: 2.5 });
  assert.equal(s.spinSpeedDegPerSec, m.spinSpeedDegPerSec);
  assert.equal(s.spinEaseInSec, m.spinEaseInSec);
  assert.equal(s.spinEaseOutSec, m.spinEaseOutSec);
  assert.equal(s.spinEaseOutStrength, m.spinEaseOutStrength);
  assert.equal(s.circleRotationDeg, m.circleRotationDeg);
  assert.equal(s.spinAfterAppear, m.spinAfterAppear);
});

test('ease curves: 0→1, monotonic, point-symmetric, area exactly 1/2 for every strength', () => {
  for (let s = 0; s <= 3.0001; s += 0.1) {
    close(spinEaseCurve(0, s), 0, 1e-12, `f(0) s=${s}`);
    close(spinEaseCurve(1, s), 1, 1e-12, `f(1) s=${s}`);
    close(spinEaseCurveIntegral(1, s), 0.5, 1e-12, `area s=${s}`);
    let prev = 0;
    for (let i = 1; i <= 200; i++) {
      const x = i / 200;
      const f = spinEaseCurve(x, s);
      assert.ok(f >= prev - 1e-12, `monotonic s=${s} x=${x}`);
      prev = f;
      close(f + spinEaseCurve(1 - x, s), 1, 1e-12, `symmetric s=${s} x=${x}`);
      // The integral really is the integral of the curve.
      const h = 1e-6;
      if (x < 1 - h) {
        const fd = (spinEaseCurveIntegral(x + h, s) - spinEaseCurveIntegral(x - h, s)) / (2 * h);
        close(fd, f, 1e-6, `d/dx integral s=${s} x=${x}`);
      }
    }
  }
  // Strength 1 is exactly the original smoothstep.
  for (let i = 0; i <= 50; i++) {
    const x = i / 50;
    assert.equal(spinEaseCurve(x, 1), spinSmoothstep(x));
    assert.equal(spinEaseCurveIntegral(x, 1), spinSmoothstepIntegral(x));
  }
  // A stronger ease starts slower (gentler take-off) and is steeper in the middle.
  assert.ok(spinEaseCurve(0.15, 0) > spinEaseCurve(0.15, 1));
  assert.ok(spinEaseCurve(0.15, 1) > spinEaseCurve(0.15, 2));
  assert.ok(spinEaseCurve(0.15, 2) > spinEaseCurve(0.15, 3));
});

test('stop: total turn and rest angle stay speed × appear for every ease strength and length', () => {
  for (const speed of [10, 45, 180]) {
    const omega = speed * DEG;
    for (const d of APPEARS) {
      const target = omega * d;
      for (const tin of LENGTHS) {
        for (const tout of LENGTHS) {
          for (const sin of STRENGTHS) {
            for (const sout of STRENGTHS) {
              const label = `v=${speed} D=${d.toFixed(3)} in=${tin}/${sin} out=${tout}/${sout}`;
              const track = createCanonicalSpinTrack(
                settings({
                  spinSpeedDegPerSec: speed,
                  spinEaseInSec: tin,
                  spinEaseOutSec: tout,
                  spinEaseInStrength: sin,
                  spinEaseOutStrength: sout,
                }),
                d,
              );
              const atD = evaluateSpinTrack(track, d);
              close(atD.angle, target, 1e-9, `${label} total`);
              close(atD.velocity, 0, 1e-12, `${label} rests at D`);
              close(evaluateSpinTrack(track, d + 10).angle, target, 1e-9, `${label} held`);
              close(evaluateSpinTrack(track, 0).velocity, 0, 1e-12, `${label} starts at rest`);
            }
          }
        }
      }
    }
  }
});

test('stop: smooth, clockwise, no jumps, also when the start and end eases overlap', () => {
  const omega = 45 * DEG;
  const shortest = Math.min(...APPEARS);
  for (const d of APPEARS) {
    for (const [tin, tout] of [[0.8, 0.8], [3, 3], [3, 0], [0, 3], [0, 0], [1.5, 0.3]]) {
      for (const [sin, sout] of [[0, 3], [3, 0], [1, 1], [2, 0.5]]) {
        const s = settings({
          spinEaseInSec: tin,
          spinEaseOutSec: tout,
          spinEaseInStrength: sin,
          spinEaseOutStrength: sout,
        });
        const cruise = computeStopModeCruiseVelocity(clampSpinSettings(s), d);
        assert.ok(cruise >= omega - 1e-12 && cruise <= 2 * omega + 1e-12, 'cruise between ω and 2ω');
        assertSmoothClockwise(createCanonicalSpinTrack(s, d), d + 0.5, cruise, `D=${d} ${tin}/${tout}`);
      }
    }
  }
  // Eases that more than fill the appear: shortened in proportion, peak exactly 2ω, still exact.
  const s = settings({ spinEaseInSec: 3, spinEaseOutSec: 3 });
  close(computeStopModeCruiseVelocity(clampSpinSettings(s), shortest), 2 * omega, 1e-12);
});

test('stop: ease length 0 means an instant start / stop at the set speed (former behaviour)', () => {
  const omega = 45 * DEG;
  const d = APPEARS[1];
  const track = createCanonicalSpinTrack(
    settings({ spinEaseInSec: 0, spinEaseOutSec: 0, spinEaseInStrength: 3, spinEaseOutStrength: 0 }),
    d,
  );
  for (const t of [0.001, 0.3, d / 2, d - 0.001]) {
    close(evaluateSpinTrack(track, t).velocity, omega, 1e-12);
    close(evaluateSpinTrack(track, t).angle, omega * t, 1e-12);
  }
  close(evaluateSpinTrack(track, d).velocity, 0, 1e-12);
});

test('continue (default) is unchanged: same angle as the original smoothstep ease-in', () => {
  const omega = 45 * DEG;
  const original = (t: number) => {
    const ti = 0.8;
    if (t <= 0) return 0;
    if (t < ti) return omega * ti * spinSmoothstepIntegral(t / ti);
    return omega * (t - ti / 2);
  };
  const track = createCanonicalSpinTrack(DEFAULT_STUDIO_STATE.magic, APPEARS[1]);
  for (let t = 0; t < 20; t += 0.137) {
    close(evaluateSpinTrack(track, t).angle, original(t), 1e-12, `t=${t}`);
  }
  // Without the new fields (older saved settings) the track is identical too.
  const { spinEaseInStrength: _a, spinEaseOutStrength: _b, ...legacy } = DEFAULT_STUDIO_STATE.magic;
  const legacyTrack = createCanonicalSpinTrack(legacy, APPEARS[1]);
  for (const t of [0.2, 0.8, 5]) {
    assert.equal(evaluateSpinTrack(legacyTrack, t).angle, evaluateSpinTrack(track, t).angle);
  }
  // Continue mode keeps the set speed (no cruise compensation) and the strength only
  // reshapes the ramp: once it is over, the angle is the same for every strength.
  for (const sin of STRENGTHS) {
    const tr = createCanonicalSpinTrack(settings({ spinAfterAppear: 'continue', spinEaseInStrength: sin }), 2);
    close(evaluateSpinTrack(tr, 5).velocity, omega, 1e-12);
    close(evaluateSpinTrack(tr, 5).angle, omega * (5 - 0.4), 1e-9, `s=${sin}`);
  }
});

test('preview and export use the same eased track (any strengths)', () => {
  const s = settings({ spinEaseInStrength: 2.4, spinEaseOutStrength: 0.3, spinEaseInSec: 1.1 });
  const cfg = { action: 'appear' as const, durationSec: 2.4, startProgress: 0, endProgress: 1 };
  const track = createCanonicalSpinTrack(s, 2.4);
  for (const t of [0, 0.4, 1.2, 2.39, 2.4, 3]) {
    close(computeExportSpinAngle(cfg, s, t), wrapSpinAngle(evaluateSpinTrack(track, t).angle), 1e-12);
  }
});

test('live re-plan mid-appear: changing strengths or lengths keeps the angle continuous and the rest angle', () => {
  const omega = 45 * DEG;
  const d = APPEARS[1];
  const playing: MagicBurnRuntimeState = { action: 'appear', status: 'playing', progress: 0.3 };
  const base = createCanonicalSpinTrack(settings(), d);
  for (const t of [0.2, 0.5, d / 2, d - 1]) {
    if (!(t > 0)) continue;
    for (const patch of [
      { spinEaseInStrength: 3 },
      { spinEaseOutStrength: 0 },
      { spinEaseOutSec: 0.2 },
      { spinEaseInSec: 2, spinEaseInStrength: 0 },
      { spinEaseOutSec: 0, spinEaseOutStrength: 2 },
    ]) {
      const next = replanSpinTrack(base, t, settings(patch), playing, d);
      const label = `t=${t} ${JSON.stringify(patch)}`;
      close(evaluateSpinTrack(next, t).angle, evaluateSpinTrack(base, t).angle, 1e-12, `${label} no jump`);
      close(evaluateSpinTrack(next, t).velocity, evaluateSpinTrack(base, t).velocity, 1e-12, `${label} velocity`);
      close(evaluateSpinTrack(next, d).angle, omega * d, 1e-9, `${label} rest angle`);
      close(evaluateSpinTrack(next, d).velocity, 0, 1e-12, `${label} rests at D`);
      assertSmoothClockwise(next, d + 0.2, 4 * omega, label);
    }
  }
});

test('velocity profile for the panel graph: matches the track, peak and total turn', () => {
  const d = APPEARS[1];
  const stop = computeSpinVelocityProfile(settings({ spinEaseInSec: 1, spinEaseOutSec: 0.6 }), d);
  close(stop.totalDeg ?? -1, 45 * d, 1e-9);
  close(stop.peakDegPerSec, (45 * d) / (d - 0.8), 1e-9);
  close(stop.samples[0].degPerSec, 0, 1e-12);
  assert.ok(stop.spanSec > d);
  const last = stop.samples[stop.samples.length - 1];
  close(last.degPerSec, 0, 1e-12); // at rest after the appear
  const cont = computeSpinVelocityProfile(settings({ spinAfterAppear: 'continue' }), d);
  assert.equal(cont.totalDeg, null);
  close(cont.peakDegPerSec, 45, 1e-9);
  close(cont.samples[cont.samples.length - 1].degPerSec, 45, 1e-9);
});
