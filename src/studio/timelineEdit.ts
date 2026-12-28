import {
  ANIMATION_MAX_SEC,
  KEY_MIN_GAP_SEC,
  normalizeAnimation,
  roundTime,
  type CameraAnimation,
} from './cameraAnimation';
import { clamp } from './presets';

/** One thing on the timeline. */
export type TrackItem = { track: 'key' | 'zoom' | 'cue'; id: string };

/**
 * Sets the seconds between key `id` and the next one. Everything after them moves along, so the
 * other moves keep their length. `withEffects`: zooms and cues move too (those in between keep
 * their place in proportion); otherwise they stay at their time.
 */
export function setSecondsToNext(
  animation: CameraAnimation,
  id: string,
  seconds: number,
  withEffects: boolean,
): CameraAnimation {
  const i = animation.keys.findIndex((k) => k.id === id);
  const next = animation.keys[i + 1];
  if (i < 0 || !next) return animation;
  const from = animation.keys[i].time;
  const before = next.time - from;
  const span = clamp(seconds, KEY_MIN_GAP_SEC, before + ANIMATION_MAX_SEC - animation.duration);
  const shift = span - before;
  const moved = (t: number) =>
    t <= from ? t : t < next.time ? from + ((t - from) * span) / before : t + shift;
  return normalizeAnimation({
    ...animation,
    duration: animation.duration + shift,
    keys: animation.keys.map((k, n) => (n > i ? { ...k, time: k.time + shift } : k)),
    ...(withEffects && {
      zooms: animation.zooms.map((z) => ({
        ...z,
        time: moved(z.time),
        duration: moved(z.time + z.duration) - moved(z.time),
      })),
      cues: animation.cues.map((c) => ({ ...c, time: moved(c.time) })),
    }),
  });
}

/**
 * Moves several things on the timeline by the same time. Their spacing stays: the move ends where
 * the first of them would leave the timeline or a camera key would run into one that stays. The
 * route gets longer when they are moved past its end.
 */
export function shiftItems(animation: CameraAnimation, items: TrackItem[], by: number): CameraAnimation {
  const ids = new Set(items.map((i) => i.id));
  const { keys, zooms, cues } = animation;
  const times = [...keys, ...zooms, ...cues].filter((x) => ids.has(x.id)).map((x) => x.time);
  if (times.length === 0) return animation;
  let least = -Math.min(...times);
  let most = ANIMATION_MAX_SEC - Math.max(...times);
  keys.forEach((k, i) => {
    if (!ids.has(k.id)) return;
    const [before, after] = [keys[i - 1], keys[i + 1]];
    if (before && !ids.has(before.id)) least = Math.max(least, before.time + KEY_MIN_GAP_SEC - k.time);
    if (after && !ids.has(after.id)) most = Math.min(most, after.time - KEY_MIN_GAP_SEC - k.time);
  });
  const shift = roundTime(clamp(by, Math.min(0, least), Math.max(0, most)));
  const move = <T extends { id: string; time: number }>(x: T): T =>
    ids.has(x.id) ? { ...x, time: x.time + shift } : x;
  return normalizeAnimation({
    ...animation,
    duration: Math.max(animation.duration, Math.max(...times) + shift),
    keys: keys.map(move),
    zooms: zooms.map(move),
    cues: cues.map(move),
  });
}
