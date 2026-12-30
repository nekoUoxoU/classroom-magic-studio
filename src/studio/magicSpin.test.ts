import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { attachMagicBurnShader, createMagicBurnShaderUniforms } from '../three/RitualPaperRig';
import { clampMagicSettings } from './magic';
import {
  computeMagicBurnDurationSec,
  createInitialMagicBurnRuntime,
  pauseMagicBurn,
  stepMagicBurn,
  triggerMagicBurnAction,
  type MagicBurnRuntimeState,
} from './magicBurn';
import {
  MAGIC_CIRCLE_TEX_PADDING_PX,
  MAGIC_SPIN_EASE_DEFAULT_SEC,
  MAGIC_SPIN_SPEED_DEFAULT_DEG,
  advanceCircleSpinTime,
  clampSpinSettings,
  computeCircleSpinPivotUv,
  computeCircleTextureSidePx,
  computeCircleTextureSpan,
  computeExportSpinAngle,
  computeExportSpinTimeOffset,
  computeSpinPlanKey,
  computeStopModeEases,
  createCanonicalSpinTrack,
  evaluateSpinTrack,
  paperUvToCircleTexUv,
  replanSpinTrack,
  shouldResetCircleSpin,
  spinSmoothstepIntegral,
  wrapSpinAngle,
  type MagicSpinSettings,
  type SpinTrack,
} from './magicSpin';
import { DEFAULT_STUDIO_STATE } from './presets';
import type { MagicSettings } from './types';

const close = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) <= eps, `${a} ≈ ${b}`);
const A = 14 / 9;
const DEG = Math.PI / 180;

const spinSettings = (patch: Partial<MagicSpinSettings> = {}): MagicSpinSettings => ({
  spinAfterAppear: 'continue',
  spinSpeedDegPerSec: 45,
  spinEaseInSec: 0.8,
  spinEaseOutSec: 0.8,
  ...patch,
});

/** Former (pre-ease) behaviour: one clockwise turn per 8 s, angle = 45°/s × t. */
const legacyAngle = (t: number) => (((t % 8) + 8) % 8) / 8 * Math.PI * 2;

/** Angle difference on the circle, in (-π, π]. */
const angleDiff = (a: number, b: number) => {
  const d = wrapSpinAngle(a - b);
  return d > Math.PI ? d - 2 * Math.PI : d;
};

/**
 * Runs the live preview the way RitualPaperRig does: the spin clock is advanced with the
 * pre-step burn state, the burn is stepped, and the angle is evaluated on the track.
 */
function runLive(
  rt: MagicBurnRuntimeState,
  clock: number,
  track: SpinTrack,
  seconds: number,
  burnSpeed: number,
  dt = 1 / 60,
): { rt: MagicBurnRuntimeState; clock: number } {
  for (let t = 0; t < seconds - 1e-9; t += dt) {
    clock = advanceCircleSpinTime(clock, dt, rt);
    if (rt.status === 'playing') rt = stepMagicBurn(rt, dt, burnSpeed);
  }
  return { rt, clock };
}

test('settings: speed 0-180°/s (45), ease in / out 0-3 s (0.8), older settings get defaults', () => {
  const m = DEFAULT_STUDIO_STATE.magic;
  assert.equal(m.spinSpeedDegPerSec, 45);
  assert.equal(m.spinEaseInSec, 0.8);
  assert.equal(m.spinEaseOutSec, 0.8);
  assert.equal(MAGIC_SPIN_SPEED_DEFAULT_DEG, 45);
  assert.equal(MAGIC_SPIN_EASE_DEFAULT_SEC, 0.8);
  const c = clampMagicSettings(m, { spinSpeedDegPerSec: 999, spinEaseInSec: -1, spinEaseOutSec: 7 });
  assert.equal(c.spinSpeedDegPerSec, 180);
  assert.equal(c.spinEaseInSec, 0);
  assert.equal(c.spinEaseOutSec, 3);
  assert.equal(clampMagicSettings(m, { spinSpeedDegPerSec: -5 }).spinSpeedDegPerSec, 0);
  assert.deepEqual(clampSpinSettings({}), { speedDegPerSec: 45, easeInSec: 0.8, easeOutSec: 0.8 });
  assert.deepEqual(clampSpinSettings({ spinSpeedDegPerSec: Number.NaN }).speedDegPerSec, 45);
  const legacy = { ...m } as Partial<MagicSettings>;
  delete legacy.spinSpeedDegPerSec;
  delete legacy.spinEaseInSec;
  delete legacy.spinEaseOutSec;
  const migrated = clampMagicSettings(legacy as MagicSettings, {});
  assert.equal(migrated.spinSpeedDegPerSec, 45);
  assert.equal(migrated.spinEaseInSec, 0.8);
  assert.equal(migrated.spinEaseOutSec, 0.8);
  // The static rotation stays its own setting.
  assert.equal(clampMagicSettings(m, { spinSpeedDegPerSec: 0 }).circleRotationDeg, m.circleRotationDeg);
  assert.equal(clampMagicSettings(m, { circleRotationDeg: 30 }).spinSpeedDegPerSec, 45);
  assert.equal(clampMagicSettings(m, { spinAfterAppear: 'reverse' as never }).spinAfterAppear, 'stop');
  assert.equal(DEFAULT_STUDIO_STATE.magic.spinAfterAppear, 'stop');
});

test('smoothstep integral: x³ − x⁴/2, 1/2 at the end of a ramp', () => {
  close(spinSmoothstepIntegral(0), 0);
  close(spinSmoothstepIntegral(1), 0.5);
  close(spinSmoothstepIntegral(0.5), 0.125 - 0.03125);
  // Matches a fine numerical integration of smoothstep.
  let acc = 0;
  const n = 20000;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) / n;
    acc += (x * x * (3 - 2 * x)) / n;
  }
  close(spinSmoothstepIntegral(1), acc, 1e-8);
});

test('ease 0 s: identical to the former constant 45°/s clockwise spin (continue and stop)', () => {
  const cont = createCanonicalSpinTrack(spinSettings({ spinEaseInSec: 0, spinEaseOutSec: 0 }), 2.4);
  for (const t of [0, 0.01, 0.5, 1, 2, 2.4, 3.7, 8, 9, 31.25]) {
    close(wrapSpinAngle(evaluateSpinTrack(cont, t).angle), legacyAngle(t), 1e-9);
  }
  // stop: same until the appear completes (2.4 s), then held at exactly that angle.
  const stop = createCanonicalSpinTrack(
    spinSettings({ spinAfterAppear: 'stop', spinEaseInSec: 0, spinEaseOutSec: 0 }),
    2.4,
  );
  for (const t of [0, 1, 2.39]) close(evaluateSpinTrack(stop, t).angle, legacyAngle(t), 1e-9);
  for (const t of [2.4, 3, 10]) close(evaluateSpinTrack(stop, t).angle, legacyAngle(2.4), 1e-9);
});

test('ease in: starts at rest, velocity ramps smoothly to the set speed, angle continuous', () => {
  const omega = 45 * DEG;
  const track = createCanonicalSpinTrack(spinSettings(), 2.4);
  const s0 = evaluateSpinTrack(track, 0);
  close(s0.angle, 0);
  close(s0.velocity, 0);
  // Velocity starts at 0 with zero slope (ease in), reaches ω at 0.8 s.
  assert.ok(evaluateSpinTrack(track, 0.01).velocity < omega * 0.001);
  close(evaluateSpinTrack(track, 0.4).velocity, omega * 0.5, 1e-12);
  close(evaluateSpinTrack(track, 0.8).velocity, omega, 1e-12);
  close(evaluateSpinTrack(track, 5).velocity, omega, 1e-12);
  // After the ramp the angle trails the constant spin by ω·Ti/2.
  close(evaluateSpinTrack(track, 5).angle, omega * 5 - omega * 0.4, 1e-9);
  // The analytic angle is the integral of the velocity (finite differences agree).
  for (const t of [0.1, 0.4, 0.79, 0.81, 2]) {
    const h = 1e-5;
    const fd = (evaluateSpinTrack(track, t + h).angle - evaluateSpinTrack(track, t - h).angle) / (2 * h);
    close(fd, evaluateSpinTrack(track, t).velocity, 1e-7);
  }
  // Monotonic, clockwise.
  let prev = -1;
  for (let i = 0; i <= 300; i++) {
    const a = evaluateSpinTrack(track, i / 100).angle;
    assert.ok(a >= prev);
    prev = a;
  }
});

test('stop: eases out and comes to rest exactly at the appear completion, no jump', () => {
  for (const burnSpeed of [0.25, 1, 1.3, 2.5]) {
    const d = computeMagicBurnDurationSec(burnSpeed);
    for (const [ein, eout] of [[0.8, 0.8], [0, 1.2], [3, 3], [0.2, 0]]) {
      const settings = spinSettings({ spinAfterAppear: 'stop', spinEaseInSec: ein, spinEaseOutSec: eout });
      const track = createCanonicalSpinTrack(settings, d);
      const atD = evaluateSpinTrack(track, d);
      close(atD.velocity, 0, 1e-12);
      // Held afterwards.
      close(evaluateSpinTrack(track, d + 7).angle, atD.angle, 1e-12);
      // No jump anywhere: small time steps give small angle steps.
      const maxStep = 180 * DEG * 1e-3 * 1.01;
      for (let t = 0; t < d + 1; t += 1e-3) {
        assert.ok(evaluateSpinTrack(track, t + 1e-3).angle - evaluateSpinTrack(track, t).angle <= maxStep);
      }
      // Velocity reaches 0 smoothly (ease out): small just before D when eout > 0.
      const eases = computeStopModeEases(clampSpinSettings(settings), d);
      if (eases.easeOutSec > 0) {
        const near = evaluateSpinTrack(track, d - eases.easeOutSec * 0.01).velocity;
        assert.ok(near < 45 * DEG * 0.001, `velocity ${near} near rest`);
      }
    }
  }
  // Eases longer than the appear are shortened in proportion so the rest still lands on D.
  const e = computeStopModeEases({ speedDegPerSec: 45, easeInSec: 3, easeOutSec: 1 }, 2);
  close(e.easeInSec, 1.5);
  close(e.easeOutSec, 0.5);
});

test('speed 0°/s: never turns, in every mode and at every time', () => {
  for (const mode of ['continue', 'stop'] as const) {
    const track = createCanonicalSpinTrack(spinSettings({ spinAfterAppear: mode, spinSpeedDegPerSec: 0 }), 2.4);
    for (const t of [0, 0.3, 2.4, 100]) {
      assert.equal(evaluateSpinTrack(track, t).angle, 0);
      assert.equal(evaluateSpinTrack(track, t).velocity, 0);
    }
    const cfg = { action: 'appear' as const, durationSec: 2.4, startProgress: 0.3, endProgress: 1 };
    for (const t of [0, 1, 3]) {
      assert.equal(computeExportSpinAngle(cfg, spinSettings({ spinAfterAppear: mode, spinSpeedDegPerSec: 0 }), t), 0);
    }
  }
});

test('live clock: runs while the circle animates, holds when paused / idle / hidden, resets on appear', () => {
  let rt = createInitialMagicBurnRuntime();
  assert.equal(advanceCircleSpinTime(0, 0.5, rt), 0); // idle
  rt = triggerMagicBurnAction(rt, 'appear');
  assert.ok(shouldResetCircleSpin(rt));
  const burnSpeed = 1.3;
  const duration = computeMagicBurnDurationSec(burnSpeed);
  let clock = 0;
  const track = createCanonicalSpinTrack(spinSettings(), duration);
  ({ rt, clock } = runLive(rt, clock, track, 1, burnSpeed));
  close(clock, rt.progress * duration, 1e-9); // same timeline as the appear
  rt = pauseMagicBurn(rt);
  assert.equal(advanceCircleSpinTime(clock, 0.4, rt), clock); // paused: hold
  rt = triggerMagicBurnAction(rt, 'appear'); // resume keeps progress, no reset
  assert.equal(shouldResetCircleSpin(rt), false);
  ({ rt, clock } = runLive(rt, clock, track, 3, burnSpeed));
  assert.equal(rt.status, 'completed');
  close(advanceCircleSpinTime(clock, 0.25, rt), clock + 0.25); // visible after appear: runs
  rt = triggerMagicBurnAction(rt, 'disappear');
  close(advanceCircleSpinTime(clock, 0.1, rt), clock + 0.1);
  ({ rt, clock } = runLive(rt, clock, track, 5, burnSpeed));
  assert.equal(rt.status, 'completed');
  assert.equal(advanceCircleSpinTime(clock, 1, rt), clock); // hidden: hold
});

test('preview and export give the same angle at the same moment (any start progress, both modes)', () => {
  for (const mode of ['continue', 'stop'] as const) {
    for (const burnSpeed of [1, 1.7]) {
      const settings = spinSettings({ spinAfterAppear: mode });
      const full = computeMagicBurnDurationSec(burnSpeed);
      const track = createCanonicalSpinTrack(settings, full);
      // Live preview at 60 fps from appear start.
      let rt = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
      let clock = 0;
      const samples: Array<{ clock: number; angle: number }> = [];
      for (let i = 0; i < 60 * 6; i++) {
        clock = advanceCircleSpinTime(clock, 1 / 60, rt);
        if (rt.status === 'playing') rt = stepMagicBurn(rt, 1 / 60, burnSpeed);
        samples.push({ clock, angle: wrapSpinAngle(evaluateSpinTrack(track, clock).angle) });
      }
      for (const startProgress of [0, 0.25, 0.6]) {
        // A clip paced like the live appear (same full transition length).
        const cfg = {
          action: 'appear' as const,
          durationSec: full * (1 - startProgress),
          startProgress,
          endProgress: 1,
        };
        close(computeExportSpinTimeOffset(cfg), startProgress * full, 1e-9);
        for (const sample of samples) {
          const clipTime = sample.clock - startProgress * full;
          if (clipTime < 0) continue;
          close(angleDiff(computeExportSpinAngle(cfg, settings, clipTime), sample.angle), 0, 1e-9);
        }
      }
      // Disappear clips continue from the end of a full appear with the same pacing.
      const dis = { action: 'disappear' as const, durationSec: full, startProgress: 0, endProgress: 1 };
      close(
        angleDiff(computeExportSpinAngle(dis, settings, 0.5), evaluateSpinTrack(track, full + 0.5).angle),
        0,
        1e-9,
      );
    }
  }
  // Frame rate independent: 24 / 30 / 60 fps frames land on the same analytic curve.
  const cfg = { action: 'appear' as const, durationSec: 2.4, startProgress: 0, endProgress: 1 };
  const s = spinSettings();
  close(computeExportSpinAngle(cfg, s, 12 / 24), computeExportSpinAngle(cfg, s, 30 / 60), 1e-12);
});

test('live re-plan: changing speed or mode mid-spin never jumps, eases to the new speed / to rest', () => {
  const d = computeMagicBurnDurationSec(1);
  const omega = 45 * DEG;
  const base = createCanonicalSpinTrack(spinSettings(), d);
  const t = 4; // spinning at full speed after the appear
  const before = evaluateSpinTrack(base, t);
  const completed: MagicBurnRuntimeState = { action: 'appear', status: 'completed', progress: 1 };

  // continue -> stop: eases out from now (no instant halt), then rests.
  const stopped = replanSpinTrack(base, t, spinSettings({ spinAfterAppear: 'stop' }), completed, d);
  close(evaluateSpinTrack(stopped, t).angle, before.angle, 1e-12);
  close(evaluateSpinTrack(stopped, t).velocity, omega, 1e-12);
  close(evaluateSpinTrack(stopped, t + 0.8).velocity, 0, 1e-12);
  close(evaluateSpinTrack(stopped, t + 5).angle, before.angle + omega * 0.4, 1e-9);

  // stop -> continue again: eases back in from rest.
  const resumed = replanSpinTrack(stopped, t + 5, spinSettings(), completed, d);
  close(evaluateSpinTrack(resumed, t + 5).velocity, 0, 1e-12);
  close(evaluateSpinTrack(resumed, t + 5.8).velocity, omega, 1e-12);

  // Speed change: velocity ramps from the current value to the new one.
  const faster = replanSpinTrack(base, t, spinSettings({ spinSpeedDegPerSec: 90 }), completed, d);
  close(evaluateSpinTrack(faster, t).velocity, omega, 1e-12);
  close(evaluateSpinTrack(faster, t + 0.8).velocity, 2 * omega, 1e-12);
  const zero = replanSpinTrack(base, t, spinSettings({ spinSpeedDegPerSec: 0 }), completed, d);
  close(evaluateSpinTrack(zero, t + 0.8).velocity, 0, 1e-12);
  const rest = evaluateSpinTrack(zero, t + 0.8).angle;
  close(evaluateSpinTrack(zero, t + 50).angle, rest, 1e-12);

  // stop chosen while the appear still runs: rest still lands on the appear completion.
  const playing: MagicBurnRuntimeState = { action: 'appear', status: 'playing', progress: 0.2 };
  const early = replanSpinTrack(base, 0.5, spinSettings({ spinAfterAppear: 'stop' }), playing, d);
  close(evaluateSpinTrack(early, 0.5).angle, evaluateSpinTrack(base, 0.5).angle, 1e-12);
  close(evaluateSpinTrack(early, d).velocity, 0, 1e-12);
  close(evaluateSpinTrack(early, d - 0.8).velocity, omega, 1e-12);

  // The plan key changes with every input that matters.
  const k = computeSpinPlanKey(spinSettings(), d);
  assert.notEqual(k, computeSpinPlanKey(spinSettings({ spinEaseOutSec: 1 }), d));
  assert.notEqual(k, computeSpinPlanKey(spinSettings({ spinAfterAppear: 'stop' }), d));
  assert.notEqual(k, computeSpinPlanKey(spinSettings(), d / 2));
  assert.equal(k, computeSpinPlanKey(spinSettings(), d));
});

test('burn effect stays in paper space: only the circle textures use the spin angle', () => {
  const material = new THREE.MeshStandardMaterial();
  const uniforms = createMagicBurnShaderUniforms();
  attachMagicBurnShader(material, uniforms);
  const shader = {
    uniforms: {} as Record<string, unknown>,
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
  };
  (material.onBeforeCompile as unknown as (s: typeof shader) => void)(shader);
  // The burn front / flames / sparks are driven by vBurnUv, the plain paper UV.
  assert.ok(shader.vertexShader.includes('vBurnUv = uv;'));
  assert.ok(shader.fragmentShader.includes('vBurnUv'));
  // The fragment (burn) stage never sees the spin angle; the vertex stage uses it only to
  // rotate the ink map / emissive mask sampling coordinates.
  assert.ok(!shader.fragmentShader.includes('uCircleSpinAngle'));
  assert.ok(shader.vertexShader.includes('vMapUv = circleTexUv(uv);'));
  assert.ok(shader.vertexShader.includes('vEmissiveMapUv = circleTexUv(uv);'));
  const uses = shader.vertexShader.match(/uCircleSpinAngle/g) ?? [];
  assert.equal(uses.length, 3); // declaration + cos + sin inside circleTexUv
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


test('出現時に回転する: on (default / missing) keeps the exact former plan', () => {
  for (const mode of ['continue', 'stop'] as const) {
    const base = createCanonicalSpinTrack(spinSettings({ spinAfterAppear: mode }), 2.4);
    for (const flag of [true, undefined]) {
      const track = createCanonicalSpinTrack(
        spinSettings({ spinAfterAppear: mode, spinOnAppear: flag }),
        2.4,
      );
      assert.deepEqual(track, base);
    }
  }
  assert.equal(DEFAULT_STUDIO_STATE.magic.spinOnAppear, true);
});

test('出現時に回転する OFF: angle 0 during the appear; continue starts at completion with its ease-in', () => {
  const d = 2.4;
  const off = createCanonicalSpinTrack(spinSettings({ spinOnAppear: false }), d);
  for (let t = 0; t <= d; t += 0.05) {
    assert.equal(evaluateSpinTrack(off, t).angle, 0);
    assert.equal(evaluateSpinTrack(off, t).velocity, 0);
  }
  // After the completion: the same ease-in curve as an appear-start spin, shifted by d.
  const on = createCanonicalSpinTrack(spinSettings(), d);
  for (const u of [0.1, 0.4, 0.8, 2, 7]) {
    close(evaluateSpinTrack(off, d + u).angle, evaluateSpinTrack(on, u).angle, 1e-9);
  }
  // 'stop' + OFF never turns.
  const stopOff = createCanonicalSpinTrack(spinSettings({ spinOnAppear: false, spinAfterAppear: 'stop' }), d);
  for (const t of [0, 1, d, d + 3]) assert.equal(evaluateSpinTrack(stopOff, t).angle, 0);
  // Export uses the same track: OFF → 0 during an appear clip.
  const cfg = { action: 'appear' as const, durationSec: d, startProgress: 0, endProgress: 1 };
  for (const t of [0, 0.7, 1.9]) {
    assert.equal(computeExportSpinAngle(cfg, spinSettings({ spinOnAppear: false }), t), 0);
  }
});

test('出現時に回転する switched off mid-appear: no jump, rests, then resumes at completion', () => {
  const d = computeMagicBurnDurationSec(1);
  const on = spinSettings();
  const offSettings = spinSettings({ spinOnAppear: false });
  const track = createCanonicalSpinTrack(on, d);
  let rt = triggerMagicBurnAction(createInitialMagicBurnRuntime(), 'appear');
  const res = runLive(rt, 0, track, 1.0, 1);
  rt = res.rt;
  const t = res.clock;
  const re = replanSpinTrack(track, t, offSettings, rt, d);
  close(evaluateSpinTrack(re, t).angle, evaluateSpinTrack(track, t).angle, 1e-12);
  const restAngle = evaluateSpinTrack(re, t + 0.8).angle;
  close(evaluateSpinTrack(re, d - 0.01).angle, restAngle, 1e-9);
  assert.ok(evaluateSpinTrack(re, d + 2).angle > restAngle + 0.1);
  assert.notEqual(computeSpinPlanKey(on, d), computeSpinPlanKey(offSettings, d));
});
