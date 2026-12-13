import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FLAME_HEIGHT,
  INNER_CORE_PROFILE,
  OUTER_FLAME_PROFILE,
  outerMinRadialFactor,
  profileRadiusAt,
  resampleProfile,
} from './flameShape';

test('profiles start at the wick and end in a closed tip', () => {
  assert.equal(OUTER_FLAME_PROFILE[0][1], 0);
  assert.equal(OUTER_FLAME_PROFILE[OUTER_FLAME_PROFILE.length - 1][1], FLAME_HEIGHT);
  assert.equal(OUTER_FLAME_PROFILE[OUTER_FLAME_PROFILE.length - 1][0], 0);
  assert.equal(INNER_CORE_PROFILE[INNER_CORE_PROFILE.length - 1][0], 0);
});

const OUTER_DRAWN = resampleProfile(OUTER_FLAME_PROFILE, 3);
const INNER_DRAWN = resampleProfile(INNER_CORE_PROFILE, 3);

test('inner core stays inside the most-squeezed outer sheath at every height', () => {
  const y0 = INNER_CORE_PROFILE[0][1];
  const y1 = INNER_CORE_PROFILE[INNER_CORE_PROFILE.length - 1][1];
  for (let y = y0; y <= y1; y += 0.0001) {
    const h = y / FLAME_HEIGHT;
    const inner = profileRadiusAt(INNER_DRAWN, y);
    // worst case: full noise squeeze on the outer sheath during ignition/blow-out turbulence
    const outerMin = profileRadiusAt(OUTER_DRAWN, y) * outerMinRadialFactor(h, 1);
    assert.ok(outerMin > inner * 1.15, `y=${y.toFixed(4)} outer ${outerMin} vs inner ${inner}`);
  }
});

test('outer sheath never collapses to zero width below the tip', () => {
  for (let h = 0.02; h < 0.9; h += 0.01) {
    assert.ok(outerMinRadialFactor(h, 1) > 0.4, `h=${h}`);
  }
});

test('resampled profiles keep the end points and never go negative', () => {
  for (const [src, drawn] of [
    [OUTER_FLAME_PROFILE, OUTER_DRAWN],
    [INNER_CORE_PROFILE, INNER_DRAWN],
  ] as const) {
    assert.deepEqual(drawn[0], [src[0][0], src[0][1]]);
    assert.deepEqual(drawn[drawn.length - 1], [src[src.length - 1][0], src[src.length - 1][1]]);
    for (let i = 1; i < drawn.length; i++) {
      assert.ok(drawn[i][0] >= 0);
      assert.ok(drawn[i][1] > drawn[i - 1][1], 'heights increase monotonically');
    }
  }
});
