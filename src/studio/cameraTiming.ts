import {
  ANIMATION_MAX_SEC,
  isSameFraming,
  normalizeAnimation,
  samplePath,
  type CameraAnimation,
  type CameraKey,
  type Vec3,
} from './cameraAnimation';
import { clamp } from './presets';

/** How unhurried the automatic timing is. */
export type CameraPace = 'slow' | 'normal' | 'fast';

export const PACE_LABELS: Record<CameraPace, string> = {
  slow: 'ゆったり',
  normal: '標準',
  fast: 'テンポよく',
};
const PACE_FACTOR: Record<CameraPace, number> = { slow: 1.6, normal: 1, fast: 0.6 };

/** Calm speeds at the 'normal' pace. */
const TURN_DEG_PER_SEC = 40;
const ZOOM_OCTAVES_PER_SEC = 0.6;
/** Getting going and settling again takes this long on top (s). */
const SETTLE_SEC = 0.8;
/** How long a picture stands before a cut to the next one (s). */
const CUT_HOLD_SEC = 3;

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/**
 * Seconds a move between two framings should take. Based on what is seen: metres travelled
 * relative to the distance of the subject (close to it, the same speed looks faster), degrees
 * the view turns, and how much it zooms.
 */
export function comfortableSeconds(
  from: CameraKey,
  to: CameraKey,
  pace: CameraPace,
  zoomOctaves = 0,
): number {
  const factor = PACE_FACTOR[pace];
  if (from.path === 'cut') return Math.round(CUT_HOLD_SEC * factor * 10) / 10;
  const keys = [
    { ...from, time: 0, easing: 'linear' as const },
    { ...to, time: 1 },
  ];
  const STEPS = 48;
  let travel = 0; // seconds at a calm speed
  let turn = 0;
  let before = samplePath({ keys }, 0)!;
  for (let i = 1; i <= STEPS; i++) {
    const now = samplePath({ keys }, i / STEPS)!;
    const reach = distance(now.position, now.target);
    travel += distance(before.position, now.position) / clamp(0.55 * reach, 0.25, 1.3);
    const dot = [0, 1, 2].reduce(
      (sum, k) =>
        sum + (now.target[k] - now.position[k]) * (before.target[k] - before.position[k]),
      0,
    );
    const lengths = reach * distance(before.position, before.target);
    turn += (Math.acos(clamp(dot / Math.max(1e-9, lengths), -1, 1)) * 180) / Math.PI;
    before = now;
  }
  const lens = Math.abs(
    Math.log2(Math.tan((from.fov * Math.PI) / 360) / Math.tan((to.fov * Math.PI) / 360)),
  );
  const zoom = (lens + zoomOctaves) / ZOOM_OCTAVES_PER_SEC;
  // The strong easings pack the move into part of the time.
  const rush = from.easing.startsWith('strong') ? 1.25 : 1;
  const seconds = rush * (SETTLE_SEC + Math.hypot(travel, turn / TURN_DEG_PER_SEC, zoom)) * factor;
  return Math.round(clamp(seconds, 1, 40) * 10) / 10;
}

/**
 * Chooses the seconds between all keys. Holds keep their length; zooms and cues move along, so
 * something set half-way between two keys is still half-way between them.
 */
export function autoTimeAnimation(animation: CameraAnimation, pace: CameraPace): CameraAnimation {
  const { keys } = animation;
  if (keys.length < 2) return animation;
  const times = [keys[0].time];
  for (let i = 1; i < keys.length; i++) {
    const a = keys[i - 1];
    const b = keys[i];
    let octaves = 0;
    animation.zooms.forEach((z, n) => {
      const middle = z.time + z.duration / 2;
      if (middle < a.time || middle >= b.time) return;
      octaves += Math.abs(Math.log2(z.zoom / (animation.zooms[n - 1]?.zoom ?? 1)));
    });
    times.push(
      times[i - 1] +
        (isSameFraming(a, b) ? b.time - a.time : comfortableSeconds(a, b, pace, octaves)),
    );
  }
  // Too long to fit: everything shrinks evenly.
  const end = times[times.length - 1];
  const tail = Math.max(0, animation.duration - keys[keys.length - 1].time);
  const fit = Math.min(1, (ANIMATION_MAX_SEC - tail - times[0]) / (end - times[0]));
  const fitted = times.map((t) => times[0] + (t - times[0]) * fit);

  const move = (t: number): number => {
    if (t <= keys[0].time) return t;
    for (let i = 1; i < keys.length; i++) {
      if (t > keys[i].time) continue;
      const u = (t - keys[i - 1].time) / (keys[i].time - keys[i - 1].time);
      return fitted[i - 1] + (fitted[i] - fitted[i - 1]) * u;
    }
    return fitted[fitted.length - 1] + (t - keys[keys.length - 1].time);
  };
  return normalizeAnimation({
    ...animation,
    duration: fitted[fitted.length - 1] + tail,
    keys: keys.map((k, i) => ({ ...k, time: fitted[i] })),
    zooms: animation.zooms.map((z) => ({
      ...z,
      time: move(z.time),
      duration: move(z.time + z.duration) - move(z.time),
    })),
    cues: animation.cues.map((c) => ({ ...c, time: move(c.time) })),
  });
}
