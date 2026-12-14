import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { clampMagicSettings } from './magic';
import {
  computeMagicBurnDurationSec,
  createInitialMagicBurnRuntime,
  pauseMagicBurn,
  replayMagicBurn,
  stepMagicBurn,
  triggerMagicBurnAction,
  type MagicBurnRuntimeState,
} from './magicBurn';
import {
  CIRCLE_SPIN_EASE_IN_DEFAULT_SEC,
  CIRCLE_SPIN_EASE_OUT_DEFAULT_SEC,
  CIRCLE_SPIN_SPEED_DEFAULT_DEG,
  MAGIC_CIRCLE_TEX_PADDING_PX,
  advanceCircleSpinTracker,
  computeCircleSpinAngle,
  computeCircleSpinAngleUnwrapped,
  computeCircleSpinPivotUv,
  computeCircleSpinVelocity,
  computeCircleTextureSidePx,
  computeCircleTextureSpan,
  computeExportSpinAngle,
  computeExportSpinTimeOffset,
  createCircleSpinTracker,
  getCircleSpinProfile,
  getTrackerSpinAngle,
  paperUvToCircleTexUv,
  resetCircleSpinTracker,
  shouldResetCircleSpin,
  syncCircleSpinSettings,
  wrapAngle,
  type CircleSpinProfile,
  type CircleSpinTracker,
} from './magicSpin';
import { DEFAULT_STUDIO_STATE } from './presets';
import type { MagicSettings } from './types';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
/** Angle distance on the circle (handles 2π wrap). */
const angClose = (a: number, b: number, eps = 1e-9) => {
  const d = Math.abs(wrapAngle(a) - wrapAngle(b));
  assert.ok(Math.min(d, Math.PI * 2 - d) <= eps, `${a} ≈ ${b} (mod 2π)`);
};
const A = 14 / 9;
const DEG = Math.PI / 180;
const prof = (deg: number, ein: number, eout: number): CircleSpinProfile => ({
  omega: deg * DEG,
  easeIn: ein,
  easeOut: eout,
});
const settingsWith = (patch: Partial<MagicSettings>): MagicSettings => ({
  ...DEFAULT_STUDIO_STATE.magic,
  ...patch,
});

/**
 * Runs the live preview loop exactly like RitualPaperRig.updateAnimation: settings sync,
 * spin advanced with the pre-step state, then the burn is stepped.
 */
function runLive(
  rt: MagicBurnRuntimeState,
  tr: CircleSpinTracker,
  seconds: number,
  settings: MagicSettings,
  dt = 1 / 60,
  onFrame?: (t: number, angle: number, rt: MagicBurnRuntimeState) => void,
): { rt: MagicBurnRuntimeState; tr: CircleSpinTracker; t: number } {
  const n = Math.round(seconds / dt);
  let t = 0;
  for (let i = 0; i < n; i++) {
    tr = syncCircleSpinSettings(tr, settings, rt);
    if (shouldResetCircleSpin(rt) && t === 0) tr = resetCircleSpinTracker(tr);
    tr = advanceCircleSpinTracker(tr, dt, rt, settings.burnSpeed);
    if (rt.status === 'playing') rt = stepMagicBurn(rt, dt, settings.burnSpeed);
    t += dt;
    onFrame?.(t, getTrackerSpinAngle(tr), rt);
  }
  return { rt, tr, t };
}

test('settings: speed 0-180 °/s (45), ease-in / ease-out 0-3 s (0.8), invalid -> clamped / default', () => {
  const d = DEFAULT_STUDIO_STATE.magic;
  assert.equal(d.circleSpinSpeedDeg, 45);
  assert.equal(d.circleSpinEaseInSec, 0.8);
  assert.equal(d.circleSpinEaseOutSec, 0.8);
  assert.equal(CIRCLE_SPIN_SPEED_DEFAULT_DEG, 45);
  assert.equal(CIRCLE_SPIN_EASE_IN_DEFAULT_SEC, 0.8);
  assert.equal(CIRCLE_SPIN_EASE_OUT_DEFAULT_SEC, 0.8);
  const c = clampMagicSettings(d, { circleSpinSpeedDeg: 500, circleSpinEaseInSec: -1, circleSpinEaseOutSec: 9 });
  assert.equal(c.circleSpinSpeedDeg, 180);
  assert.equal(c.circleSpinEaseInSec, 0);
  assert.equal(c.circleSpinEaseOutSec, 3);
  assert.equal(clampMagicSettings(d, { circleSpinSpeedDeg: -5 }).circleSpinSpeedDeg, 0);
  assert.equal(clampMagicSettings(d, { circleSpinSpeedDeg: Number.NaN }).circleSpinSpeedDeg, 45);
  // Settings saved before Phase B (fields missing) behave like the defaults.
  const { circleSpinSpeedDeg: _a, circleSpinEaseInSec: _b, circleSpinEaseOutSec: _c, ...legacy } = d;
  assert.deepEqual(getCircleSpinProfile(legacy), prof(45, 0.8, 0.8));
  // The static rotation is a separate setting and is untouched by the spin speed.
  const r = clampMagicSettings({ ...d, circleRotationDeg: 30 }, { circleSpinSpeedDeg: 90 });
  assert.equal(r.circleRotationDeg, 30);
  assert.equal(r.circleSpinSpeedDeg, 90);
});

test('angle is analytic: matches numerical integration of the velocity profile', () => {
  for (const p of [prof(45, 0.8, 0.8), prof(180, 3, 0.4), prof(17, 0.1, 3)]) {
    for (const stopAt of [Number.POSITIVE_INFINITY, 0.3, 2.4, 5]) {
      let acc = 0;
      const h = 1e-4;
      for (let t = 0; t < 9; t += h) {
        acc += (computeCircleSpinVelocity(t, p, stopAt) + computeCircleSpinVelocity(t + h, p, stopAt)) * 0.5 * h;
        if (Math.abs((t + h) % 0.5) < h) close(computeCircleSpinAngleUnwrapped(t + h, p, stopAt), acc, 1e-6);
      }
    }
  }
});

test('ease-in: angular velocity starts at 0 and joins the cruise speed smoothly', () => {
  const p = prof(45, 0.8, 0.8);
  close(computeCircleSpinVelocity(0, p), 0);
  close(computeCircleSpinAngle(0, p), 0);
  // Acceleration is 0 at both ends of the ramp (C1 velocity).
  const h = 1e-6;
  close((computeCircleSpinVelocity(h, p) - computeCircleSpinVelocity(0, p)) / h, 0, 1e-4);
  close((computeCircleSpinVelocity(0.8, p) - computeCircleSpinVelocity(0.8 - h, p)) / h, 0, 1e-4);
  close(computeCircleSpinVelocity(0.8, p), 45 * DEG);
  // Monotonic acceleration during the ramp, no overshoot.
  let prev = 0;
  for (let t = 0.01; t <= 0.8; t += 0.01) {
    const w = computeCircleSpinVelocity(t, p);
    assert.ok(w >= prev - 1e-12 && w <= 45 * DEG + 1e-12);
    prev = w;
  }
  // Ease-in costs exactly half the ramp time of angle: θ(t) = ω(t − Ti/2) once cruising.
  close(computeCircleSpinAngleUnwrapped(5, p), 45 * DEG * (5 - 0.4), 1e-12);
});

test('ease-out: velocity reaches 0 smoothly with no angle jump at the stop moment', () => {
  for (const p of [prof(45, 0.8, 0.8), prof(180, 0, 2), prof(90, 3, 3)]) {
    for (const ts of [0.5, 2.4, 6]) {
      const w0 = computeCircleSpinVelocity(ts, p);
      // Velocity is continuous at ts and the angle has no jump there.
      close(computeCircleSpinVelocity(ts + 1e-9, p, ts), w0, 1e-6);
      close(computeCircleSpinAngleUnwrapped(ts + 1e-9, p, ts), computeCircleSpinAngleUnwrapped(ts, p, ts), 1e-6);
      close(computeCircleSpinAngleUnwrapped(ts, p, ts), computeCircleSpinAngleUnwrapped(ts, p), 1e-12);
      // Reaches exactly 0 at ts + To with zero deceleration there, then holds.
      const end = ts + p.easeOut;
      close(computeCircleSpinVelocity(end, p, ts), 0);
      close((computeCircleSpinVelocity(end - 1e-6, p, ts) - 0) / 1e-6, 0, 1e-4);
      const rest = computeCircleSpinAngleUnwrapped(end, p, ts);
      close(computeCircleSpinAngleUnwrapped(end + 10, p, ts), rest, 1e-12);
      // Stopping distance = w(ts) · To / 2.
      close(rest - computeCircleSpinAngleUnwrapped(ts, p), (w0 * p.easeOut) / 2, 1e-12);
    }
  }
});

test('ease-in / ease-out 0 s reproduce the former constant spin (one turn per 8 s at 45 °/s) and instant hold', () => {
  const p = prof(45, 0, 0);
  // Former formula: (t mod 8) / 8 · 2π.
  for (const t of [0, 1 / 30, 1, 2, 4, 7.99, 9, 123.456]) {
    angClose(computeCircleSpinAngle(t, p), ((t % 8) / 8) * Math.PI * 2, 1e-9);
  }
  // Former 'stop': holds exactly the completion angle.
  angClose(computeCircleSpinAngle(10, p, 2.4), ((2.4 % 8) / 8) * Math.PI * 2, 1e-12);
  close(computeCircleSpinVelocity(2.4 + 1e-9, p, 2.4), 0);
});

test('speed 0: the circle never turns (ease settings are irrelevant)', () => {
  for (const p of [prof(0, 0.8, 0.8), prof(0, 0, 0), prof(0, 3, 3)]) {
    for (const t of [0, 0.5, 3, 100]) {
      assert.equal(computeCircleSpinAngle(t, p), 0);
      assert.equal(computeCircleSpinAngle(t, p, 1), 0);
      assert.equal(computeCircleSpinVelocity(t, p), 0);
    }
  }
  // Live preview with speed 0: the appear still runs to completion, angle stays 0.
  const s = settingsWith({ circleSpinSpeedDeg: 0, spinAfterAppear: 'stop' });
  let rt = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
  const res = runLive(rt, createCircleSpinTracker(s), 6, s, 1 / 60, (_t, a) => assert.equal(a, 0));
  rt = res.rt;
  assert.equal(rt.status, 'completed');
  assert.equal(rt.progress, 1);
  for (let f = 0; f < 60; f++) assert.equal(computeExportSpinAngle({ action: 'appear', durationSec: 2.4, startProgress: 0, endProgress: 1 }, s, f / 30), 0);
});

test('spin: the image turns clockwise (top -> right -> bottom) around the circle centre', () => {
  const pivot = { x: 0.5, y: 0.5 };
  const span = 1.0;
  const d = 0.2; // paper heights
  // After a quarter turn clockwise, the paper point right of the centre shows what was at the
  // top of the texture (v up), and the point below shows what was on the right.
  const right = paperUvToCircleTexUv({ x: pivot.x + d / A, y: pivot.y }, pivot, Math.PI / 2, span);
  close(right.x, 0.5, 1e-12);
  close(right.y, 0.5 + d, 1e-12);
  const below = paperUvToCircleTexUv({ x: pivot.x, y: pivot.y - d }, pivot, Math.PI / 2, span);
  close(below.x, 0.5 + d, 1e-12);
  close(below.y, 0.5, 1e-12);
  // The circle centre always samples the texture centre; distances are preserved.
  const c = paperUvToCircleTexUv(pivot, pivot, 1.234, span);
  close(c.x, 0.5, 1e-12);
  close(c.y, 0.5, 1e-12);
  const p = paperUvToCircleTexUv({ x: 0.61, y: 0.37 }, pivot, 0.9, span);
  close(Math.hypot(p.x - 0.5, p.y - 0.5), Math.hypot((0.61 - 0.5) * A, 0.37 - 0.5), 1e-12);
});

test('square texture: same placement and pixel size as the former 14:9 (1120×720) texture', () => {
  // Former mapping: paper uv == texture uv on a 1120×720 canvas, circle centred at
  // (1120·(0.5+0.8·ox), 720·(0.5+0.8·oy)). Both must give the same canvas-pixel offset from
  // the circle centre for every paper point (at spin angle 0).
  const side = 1302;
  const span = computeCircleTextureSpan(side);
  for (const [ox, oy] of [[0, 0], [0.3, -0.2], [-0.45, 0.45]]) {
    const pivot = computeCircleSpinPivotUv({ circleOffsetX: ox, circleOffsetY: oy });
    for (const uv of [{ x: 0.1, y: 0.2 }, { x: 0.5, y: 0.5 }, { x: 0.93, y: 0.71 }]) {
      const oldDx = uv.x * 1120 - 1120 * (0.5 + 0.8 * ox);
      const oldDy = (1 - uv.y) * 720 - 720 * (0.5 + 0.8 * oy);
      const t = paperUvToCircleTexUv(uv, pivot, 0, span);
      close(t.x * side - side / 2, oldDx, 1e-7);
      close((1 - t.y) * side - side / 2, oldDy, 1e-7);
    }
  }
});

test('square texture: always holds the whole circle at any angle, with a transparent border', () => {
  for (const scale of [0.35, 0.9, 1.25]) {
    for (const aspect of [1, 1.6, 0.5]) {
      const target = 720 * scale;
      const drawW = aspect >= 1 ? target : target * aspect;
      const drawH = aspect >= 1 ? target / aspect : target;
      const side = computeCircleTextureSidePx(drawW, drawH);
      assert.equal(side % 2, 0);
      // The image's farthest point from the centre (its corner) stays inside at every angle.
      assert.ok(side / 2 - Math.hypot(drawW, drawH) / 2 >= MAGIC_CIRCLE_TEX_PADDING_PX);
    }
  }
  // Largest setting (1.25, square image): 900 px circle -> 1282 px texture, well within GPU limits.
  assert.equal(computeCircleTextureSidePx(900, 900), 1282);
  close(computeCircleTextureSpan(720), 1);
});

test('spin: pivot follows the circle offset (canvas y down -> uv y up)', () => {
  assert.deepEqual(computeCircleSpinPivotUv({ circleOffsetX: 0, circleOffsetY: 0 }), { x: 0.5, y: 0.5 });
  const p = computeCircleSpinPivotUv({ circleOffsetX: 0.25, circleOffsetY: 0.25 });
  close(p.x, 0.7);
  close(p.y, 0.3);
});

test('live (continue): starts with the appear, pause holds, keeps spinning, disappear keeps spinning', () => {
  const s = settingsWith({ spinAfterAppear: 'continue', burnSpeed: 1.3 });
  const p = getCircleSpinProfile(s);
  let rt = createInitialMagicBurnRuntime();
  let tr = createCircleSpinTracker(s);
  assert.equal(advanceCircleSpinTracker(tr, 0.5, rt, s.burnSpeed), tr); // idle: no spin
  rt = triggerMagicBurnAction(rt, 'appear');
  assert.ok(shouldResetCircleSpin(rt));
  let t: number;
  ({ rt, tr, t } = runLive(rt, tr, 1, s));
  close(tr.clock, t, 1e-9);
  angClose(getTrackerSpinAngle(tr), computeCircleSpinAngle(t, p), 1e-9);
  rt = pauseMagicBurn(rt);
  assert.equal(advanceCircleSpinTracker(tr, 0.4, rt, s.burnSpeed).clock, tr.clock); // paused: hold
  rt = triggerMagicBurnAction(rt, 'appear'); // resume keeps progress, no reset
  assert.equal(shouldResetCircleSpin(rt), false);
  ({ rt, tr } = runLive(rt, tr, 3, s));
  assert.equal(rt.status, 'completed');
  assert.equal(tr.stopAt, Number.POSITIVE_INFINITY);
  const before = tr.clock;
  tr = advanceCircleSpinTracker(tr, 0.25, rt, s.burnSpeed);
  close(tr.clock, before + 0.25);
  close(computeCircleSpinVelocity(tr.clock, p, tr.stopAt), 45 * DEG); // still spinning
  rt = triggerMagicBurnAction(rt, 'disappear');
  assert.equal(shouldResetCircleSpin(rt), false);
  close(advanceCircleSpinTracker(tr, 0.1, rt, s.burnSpeed).clock, tr.clock + 0.1);
  assert.ok(shouldResetCircleSpin(replayMagicBurn({ ...rt, action: 'appear' })));
});

test('live (stop): eases out from the exact appear-completion moment, independent of frame rate', () => {
  for (const burnSpeed of [1, 1.3, 0.25, 2.5]) {
    const s = settingsWith({ spinAfterAppear: 'stop', burnSpeed });
    const p = getCircleSpinProfile(s);
    const appearSec = computeMagicBurnDurationSec(burnSpeed);
    const expectedRest = computeCircleSpinAngle(1e9, p, appearSec);
    for (const dt of [1 / 60, 1 / 30, 0.05, 0.37]) {
      let rt = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
      let tr = createCircleSpinTracker(s);
      let prevAngle = 0;
      let maxStep = 0;
      ({ rt, tr } = runLive(rt, tr, appearSec + 4, s, dt, (_t, a) => {
        const step = wrapAngle(a - prevAngle);
        maxStep = Math.max(maxStep, step);
        prevAngle = a;
      }));
      assert.equal(rt.status, 'completed');
      close(tr.stopAt, appearSec, 1e-9); // the in-frame completion instant, not the frame edge
      angClose(getTrackerSpinAngle(tr), expectedRest, 1e-9);
      // Never more than one frame's worth of cruise rotation per frame (no jumps, never backwards).
      assert.ok(maxStep <= 45 * DEG * dt + 1e-9, `${maxStep}`);
      // Held while fully visible, and during a following disappear.
      const held = getTrackerSpinAngle(tr);
      tr = advanceCircleSpinTracker(tr, 5, rt, burnSpeed);
      angClose(getTrackerSpinAngle(tr), held, 1e-12);
      rt = triggerMagicBurnAction(rt, 'disappear');
      tr = advanceCircleSpinTracker(tr, 0.5, rt, burnSpeed);
      angClose(getTrackerSpinAngle(tr), held, 1e-12);
    }
  }
});

test('live: changing settings or mode mid-playback never jumps the angle', () => {
  const s = settingsWith({ spinAfterAppear: 'continue' });
  let rt = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
  let tr = createCircleSpinTracker(s);
  ({ rt, tr } = runLive(rt, tr, 4, s));
  for (const patch of [
    { circleSpinSpeedDeg: 120 },
    { circleSpinEaseInSec: 3 },
    { spinAfterAppear: 'stop' as const },
    { circleSpinEaseOutSec: 0 },
    { spinAfterAppear: 'continue' as const },
    { circleSpinSpeedDeg: 0 },
  ]) {
    const before = getTrackerSpinAngle(tr);
    tr = syncCircleSpinSettings(tr, settingsWith({ ...s, ...patch }), rt);
    angClose(getTrackerSpinAngle(tr), before, 1e-9);
    Object.assign(s, patch);
    ({ rt, tr } = runLive(rt, tr, 0.5, s));
  }
  // continue -> stop after completion: the ease-out starts at that moment.
  const s2 = settingsWith({ spinAfterAppear: 'continue' });
  let rt2 = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
  let tr2 = createCircleSpinTracker(s2);
  ({ rt: rt2, tr: tr2 } = runLive(rt2, tr2, 5, s2));
  const s3 = settingsWith({ spinAfterAppear: 'stop' });
  const at = tr2.clock;
  tr2 = syncCircleSpinSettings(tr2, s3, rt2);
  assert.equal(tr2.stopAt, at);
  close(computeCircleSpinVelocity(at + 0.8, getCircleSpinProfile(s3), tr2.stopAt), 0);
});

test('export: same closed-form angle as the live preview, frame by frame', () => {
  for (const mode of ['continue', 'stop'] as const) {
    for (const [ein, eout] of [[0.8, 0.8], [0, 0], [3, 1.5], [0.2, 3]]) {
      for (const burnSpeed of [1, 2]) {
        const s = settingsWith({ spinAfterAppear: mode, circleSpinEaseInSec: ein, circleSpinEaseOutSec: eout, burnSpeed });
        const durationSec = computeMagicBurnDurationSec(burnSpeed);
        const clip = { action: 'appear' as const, durationSec, startProgress: 0, endProgress: 1 };
        const fps = 30;
        const frames: number[] = [];
        const rt = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
        const tr = resetCircleSpinTracker(createCircleSpinTracker(s));
        runLive(rt, tr, durationSec + 3, s, 1 / fps, (_t, a) => frames.push(a));
        for (let f = 1; f <= frames.length; f++) {
          angClose(computeExportSpinAngle(clip, s, f / fps), frames[f - 1], 1e-9);
        }
      }
    }
  }
});

test('export: clips that start mid-appear (start progress > 0) continue the same timeline', () => {
  const s = settingsWith({ spinAfterAppear: 'stop' });
  const p = getCircleSpinProfile(s);
  // A 1.8 s clip from 25 % to 100 % is paced at 2.4 s per full appear -> starts 0.6 s in.
  const clip = { action: 'appear' as const, durationSec: 1.8, startProgress: 0.25, endProgress: 1 };
  close(computeExportSpinTimeOffset(clip), 0.6);
  for (const t of [0, 0.1, 0.5, 1.8, 2.2, 5]) {
    angClose(computeExportSpinAngle(clip, s, t), computeCircleSpinAngle(0.6 + t, p, 2.4), 1e-12);
  }
  // Starting inside the ease-in: the first frame is part-way up the ramp, not at 0 °/s nor full speed.
  const early = { action: 'appear' as const, durationSec: 2.4 * 0.9, startProgress: 0.1, endProgress: 1 };
  close(computeExportSpinTimeOffset(early), 0.24);
  const w = computeCircleSpinVelocity(0.24, p);
  assert.ok(w > 0 && w < 45 * DEG);
  angClose(computeExportSpinAngle(early, s, 0), computeCircleSpinAngle(0.24, p), 1e-12);
  // Live preview resumed from the same progress lands on the same angle.
  let rt = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
  let tr = createCircleSpinTracker(s);
  ({ rt, tr } = runLive(rt, tr, 0.6, s, 0.01));
  close(rt.progress, 0.25, 1e-9);
  angClose(getTrackerSpinAngle(tr), computeExportSpinAngle(clip, s, 0), 1e-9);
  // Disappear clips: 'stop' shows the settled angle; 'continue' keeps turning after a full appear.
  const dis = { action: 'disappear' as const, durationSec: 2.4, startProgress: 0, endProgress: 1 };
  angClose(computeExportSpinAngle(dis, s, 0), computeCircleSpinAngle(1e9, p, 2.4), 1e-12);
  angClose(computeExportSpinAngle(dis, s, 2), computeCircleSpinAngle(1e9, p, 2.4), 1e-12);
  const c = settingsWith({ spinAfterAppear: 'continue' });
  angClose(computeExportSpinAngle(dis, c, 1), computeCircleSpinAngle(3.4, p), 1e-12);
});

test('burn effect is not rotated: only the circle textures are sampled through the spin', () => {
  const src = readFileSync(new URL('../three/RitualPaperRig.ts', import.meta.url), 'utf8');
  // Burn coordinates are the plain paper UV.
  assert.match(src, /vBurnUv = uv;/);
  // The spin transform feeds only the ink map and emissive mask UVs.
  const uses = src.match(/circleTexUv\(uv\)/g) ?? [];
  assert.equal(uses.length, 2);
  assert.match(src, /vMapUv = circleTexUv\(uv\);/);
  assert.match(src, /vEmissiveMapUv = circleTexUv\(uv\);/);
  // The burn fragment code never reads the spin angle.
  const frag = src.slice(src.indexOf('const burnHeader'));
  assert.equal(/uCircleSpinAngle/.test(frag.slice(0, frag.indexOf('shader.fragmentShader = burnHeader'))), false);
});

test('settings: spinAfterAppear defaults to continue and only accepts continue / stop', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.spinAfterAppear, 'continue');
  const prev = DEFAULT_STUDIO_STATE.magic;
  assert.equal(clampMagicSettings(prev, { spinAfterAppear: 'stop' }).spinAfterAppear, 'stop');
  assert.equal(clampMagicSettings(prev, { spinAfterAppear: 'reverse' as never }).spinAfterAppear, 'continue');
  assert.equal(clampMagicSettings({ ...prev, spinAfterAppear: 'stop' }, {}).spinAfterAppear, 'stop');
});
