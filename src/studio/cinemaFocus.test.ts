import assert from 'node:assert/strict';
import test from 'node:test';
import { FocusTrack, LiveFocus, focusDistanceOf, type FocusReading } from './cinemaFocus';

const at = (distance: number, paper = false): FocusReading => ({ distance, paper });
const run = (look: (t: number) => FocusReading) => {
  const track = new FocusTrack(look);
  return (t: number) => focusDistanceOf(track.at(t));
};

test('the first look is in focus at once', () => {
  assert.ok(Math.abs(run(() => at(2))(0) - 2) < 1e-9);
});

test('a new subject is focused gently, without a jump', () => {
  const focus = run((t) => at(t < 0.95 ? 1 : 6));
  assert.ok(Math.abs(focus(1.3) - 1) < 1e-9, 'waits before it moves');
  assert.ok(focus(1.6) < 1.5, 'starts slowly');
  assert.ok(focus(4) > 5.7, 'arrives');
  let previous = focus(0);
  for (let t = 0; t < 5; t += 1 / 60) {
    const next = focus(t);
    assert.ok(next >= previous - 1e-9 && next / previous < 1.04, `t=${t}`);
    previous = next;
  }
});

test('subjects that swap quickly are not chased', () => {
  const swapping = run((t) => at(Math.floor(t / 0.3 + 1e-6) % 2 ? 1 : 6));
  const passing = run((t) => at(t > 1 && t < 6 ? [0.8, 1.6, 3.5][Math.floor(t / 0.2) % 3] : 6));
  for (let t = 0; t < 6; t += 0.05) {
    assert.ok(Math.abs(swapping(t) - 6) < 1e-6);
    assert.ok(Math.abs(passing(t) - 6) < 1e-6);
  }
});

test('the paper stays sharp while the camera moves towards it', () => {
  const distance = (t: number) => 2.5 - t;
  const focus = run((t) => at(distance(t), true));
  for (let t = 0; t <= 2; t += 0.05) {
    assert.ok(Math.abs(focus(t) / distance(t) - 1) < 0.35, `t=${t}`);
  }
});

test('an animation looks the same however a moment is reached', () => {
  const look = (t: number) => at(t < 1 ? 1 : t < 3 ? 4 + t : 1.5);
  const played = run(look);
  for (let t = 0; t < 4.2; t += 1 / 24) played(t);
  assert.equal(played(4.2), run(look)(4.2));
});

test('live focus: a still changes nothing, and the frame rate does not matter', () => {
  const pull = (fps: number) => {
    const live = new LiveFocus();
    live.update(0, () => at(1));
    for (let i = 0; i < 2 * fps; i++) live.update(1 / fps, () => at(5));
    return live.update(0, () => at(9));
  };
  assert.ok(Math.abs(pull(60) / pull(30) - 1) < 0.02);
  assert.ok(pull(60) > 4 && pull(60) < 5);
});

test('slower swapping makes the focus move once, not back and forth', () => {
  const focus = run((t) => at(t < 1 ? 6 : Math.floor((t - 1) / 0.7 + 1e-6) % 2 ? 6 : 1.5));
  let turns = 0;
  let falling = true;
  for (let t = 1.5; t < 8; t += 0.1) {
    const now = focus(t + 0.1) - focus(t);
    if (Math.abs(now) > 1e-3 && now < 0 !== falling) {
      turns++;
      falling = now < 0;
    }
  }
  assert.equal(turns, 0);
});

test('a track can be worked out in slices', () => {
  let looks = 0;
  const track = new FocusTrack(() => (looks++, at(2)));
  assert.equal(track.prepare(3, -1), false);
  assert.equal(looks, 0);
  assert.equal(track.prepare(3), true);
  assert.equal(looks, 31);
});
