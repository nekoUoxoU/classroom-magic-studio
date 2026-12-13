import assert from 'node:assert/strict';
import test from 'node:test';
import { clampMagicSettings } from './magic';
import {
  computeMagicBurnDurationSec,
  createInitialMagicBurnRuntime,
  MAGIC_BURN_BASE_DURATION_SEC,
  pauseMagicBurn,
  playMagicBurn,
  replayMagicBurn,
  stepMagicBurn,
  triggerMagicBurnAction,
  type MagicBurnRuntimeState,
} from './magicBurn';
import {
  MAGIC_CIRCLE_SPIN_PERIOD_SEC,
  MAGIC_CIRCLE_TEX_PADDING_PX,
  advanceCircleSpinTime,
  computeCircleSpinAngle,
  computeCircleSpinPivotUv,
  computeCircleTextureSidePx,
  computeCircleTextureSpan,
  computeExportSpinTime,
  computeExportSpinTimeOffset,
  paperUvToCircleTexUv,
  shouldResetCircleSpin,
  wrapCircleSpinTime,
} from './magicSpin';
import { DEFAULT_STUDIO_STATE } from './presets';
import type { MagicSpinAfterAppear } from './types';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
const A = 14 / 9;

/** Runs the live preview loop (spin advanced with the pre-step state, then the burn is stepped). */
function runLive(
  rt: MagicBurnRuntimeState,
  spin: number,
  seconds: number,
  mode: MagicSpinAfterAppear,
  speed: number,
  dt = 1 / 60,
): { rt: MagicBurnRuntimeState; spin: number } {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    spin = advanceCircleSpinTime(spin, dt, rt, mode, speed);
    if (rt.status === 'playing') rt = stepMagicBurn(rt, dt, speed);
  }
  return { rt, spin };
}

test('spin: one full turn every 8 s at constant speed', () => {
  assert.equal(MAGIC_CIRCLE_SPIN_PERIOD_SEC, 8);
  close(computeCircleSpinAngle(0), 0);
  close(computeCircleSpinAngle(2), Math.PI / 2);
  close(computeCircleSpinAngle(4), Math.PI);
  close(computeCircleSpinAngle(8), 0);
  close(computeCircleSpinAngle(9), Math.PI / 4);
  const steps = [0, 1, 2, 3, 4, 5, 6].map((i) => computeCircleSpinAngle(i / 30));
  for (let i = 1; i < steps.length; i++) close(steps[i] - steps[i - 1], (Math.PI * 2) / (8 * 30));
  close(wrapCircleSpinTime(-1), 7);
  assert.equal(wrapCircleSpinTime(Number.NaN), 0);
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

test('spin (continue): starts with appear, stays on its timeline, keeps spinning afterwards', () => {
  let rt = createInitialMagicBurnRuntime();
  assert.equal(advanceCircleSpinTime(0, 0.5, rt, 'continue', 1), 0); // idle: no spin

  rt = triggerMagicBurnAction(rt, 'appear');
  assert.ok(shouldResetCircleSpin(rt));
  const speed = 1.3;
  const duration = MAGIC_BURN_BASE_DURATION_SEC / speed;
  let spin = 0;
  ({ rt, spin } = runLive(rt, spin, 1, 'continue', speed));
  close(spin, rt.progress * duration, 1e-9); // same timeline as the appear

  rt = pauseMagicBurn(rt);
  assert.equal(advanceCircleSpinTime(spin, 0.4, rt, 'continue', speed), spin); // paused: hold
  rt = triggerMagicBurnAction(rt, 'appear'); // resume keeps progress, no reset
  assert.equal(shouldResetCircleSpin(rt), false);

  ({ rt, spin } = runLive(rt, spin, 3, 'continue', speed));
  assert.equal(rt.status, 'completed');
  const before = spin;
  spin = advanceCircleSpinTime(spin, 0.25, rt, 'continue', speed);
  close(spin, wrapCircleSpinTime(before + 0.25)); // still spinning after appear

  rt = triggerMagicBurnAction(rt, 'disappear');
  assert.equal(shouldResetCircleSpin(rt), false);
  close(advanceCircleSpinTime(spin, 0.1, rt, 'continue', speed), wrapCircleSpinTime(spin + 0.1));
  assert.ok(shouldResetCircleSpin(replayMagicBurn({ ...rt, action: 'appear' })));
});

test('spin (stop): holds exactly the angle reached at the appear-completion moment', () => {
  for (const speed of [1, 1.3, 0.25, 2.5]) {
    for (const dt of [1 / 60, 1 / 30, 0.05, 0.37]) {
      let rt = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
      let spin = 0;
      ({ rt, spin } = runLive(rt, spin, 12, 'stop', speed, dt));
      assert.equal(rt.status, 'completed');
      const appearSec = computeMagicBurnDurationSec(speed);
      // Exactly the appear length: no overshoot from the last frame, no rewind to 0°.
      close(spin, wrapCircleSpinTime(appearSec), 1e-9);
      assert.ok(spin > 0);
      // Held while fully visible, and during a following disappear.
      assert.equal(advanceCircleSpinTime(spin, 5, rt, 'stop', speed), spin);
      rt = triggerMagicBurnAction(rt, 'disappear');
      assert.equal(advanceCircleSpinTime(spin, 0.5, rt, 'stop', speed), spin);
    }
  }
});

test('spin (stop): identical to continue during the appear, pause holds, replay restarts at 0°', () => {
  const speed = 1;
  let a = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
  let b = a;
  let sa = 0;
  let sb = 0;
  ({ rt: a, spin: sa } = runLive(a, sa, 1.2, 'continue', speed));
  ({ rt: b, spin: sb } = runLive(b, sb, 1.2, 'stop', speed));
  close(sa, sb, 1e-12);
  b = pauseMagicBurn(b);
  assert.equal(advanceCircleSpinTime(sb, 1, b, 'stop', speed), sb);
  // Replay from completed restarts the appear (and the spin) from the beginning.
  ({ rt: b, spin: sb } = runLive(playMagicBurn(b), sb, 5, 'stop', speed));
  const replayed = playMagicBurn(b);
  assert.ok(shouldResetCircleSpin(replayed));
});

test('spin: switching the mode after completion never jumps the angle', () => {
  let rt = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
  let spin = 0;
  ({ rt, spin } = runLive(rt, spin, 4, 'continue', 1));
  const held = advanceCircleSpinTime(spin, 0.5, rt, 'stop', 1); // continue -> stop: holds where it is
  assert.equal(held, spin);
  close(advanceCircleSpinTime(held, 0.5, rt, 'continue', 1), wrapCircleSpinTime(held + 0.5)); // resumes from there
});

test('export spin: continue and stop follow the same timeline as the preview', () => {
  const appear = { action: 'appear' as const, durationSec: 2.4, startProgress: 0, endProgress: 1 };
  assert.equal(computeExportSpinTimeOffset(appear), 0);
  close(computeExportSpinTimeOffset({ ...appear, durationSec: 1.8, startProgress: 0.25 }), 0.6);
  close(computeExportSpinTimeOffset({ ...appear, action: 'disappear' }), 2.4);
  // continue: exactly one turn per 8 s of clip time (240 frames @ 30 fps).
  close(computeCircleSpinAngle(computeExportSpinTime(appear, 'continue', 240 / 30)), 0, 1e-9);
  close(computeExportSpinTime(appear, 'continue', 1), 1);
  // stop: identical during the appear, capped at the completion moment.
  close(computeExportSpinTime(appear, 'stop', 1), 1);
  close(computeExportSpinTime(appear, 'stop', 71 / 30), 71 / 30);
  close(computeExportSpinTime(appear, 'stop', 5), 2.4);
  // stop: a partial clip starts where the preview would be, disappear clips hold the completion angle.
  close(computeExportSpinTime({ ...appear, durationSec: 1.8, startProgress: 0.25 }, 'stop', 0.5), 1.1);
  close(computeExportSpinTime({ ...appear, action: 'disappear' }, 'stop', 0), 2.4);
  close(computeExportSpinTime({ ...appear, action: 'disappear' }, 'stop', 2), 2.4);
});

test('settings: spinAfterAppear defaults to continue and only accepts continue / stop', () => {
  assert.equal(DEFAULT_STUDIO_STATE.magic.spinAfterAppear, 'continue');
  const prev = DEFAULT_STUDIO_STATE.magic;
  assert.equal(clampMagicSettings(prev, { spinAfterAppear: 'stop' }).spinAfterAppear, 'stop');
  assert.equal(clampMagicSettings(prev, { spinAfterAppear: 'reverse' as never }).spinAfterAppear, 'continue');
  assert.equal(clampMagicSettings({ ...prev, spinAfterAppear: 'stop' }, {}).spinAfterAppear, 'stop');
});
