import {
  CUE_LABELS,
  newAnimationId,
  roundTime,
  sanitizeAnimation,
  type AnimationCue,
  type CameraAnimation,
  type CueKind,
} from '../studio/cameraAnimation';
import { lookFrom, withLook } from './look';

/**
 * When the clouds close and open in a camera film. They are cues of the route, so the classroom's
 * timeline shows and moves them; their labels are added here, on the shrine's own page only.
 */
export type CloudKind = 'cloudDark' | 'cloudBright';

export interface CloudCue extends Omit<AnimationCue, 'kind'> {
  kind: CloudKind;
  /** How long the light takes to change, from `time` on (s). */
  duration: number;
}

export const CLOUD_LABELS: Record<CloudKind, string> = { cloudDark: '暗くなる', cloudBright: '明るくなる' };
export const CLOUD_CHANGE_SEC = 2;
export const CLOUD_CHANGE_MAX_SEC = 30;

Object.assign(CUE_LABELS, {
  cloudDark: { labelJa: '雲で暗くなる', shortJa: '暗', color: '#6f86b8' },
  cloudBright: { labelJa: '雲が切れて明るくなる', shortJa: '明', color: '#ffe08a' },
});

const isCloud = (kind: unknown): kind is CloudKind => kind === 'cloudDark' || kind === 'cloudBright';
const asCue = (c: CloudCue): AnimationCue => ({ ...c, kind: c.kind as string as CueKind });

/** The cloud changes of a route, in the order of time. */
export const cloudsOf = (a: CameraAnimation): CloudCue[] => (a.cues as unknown as CloudCue[]).filter((c) => isCloud(c.kind));

export const addCloud = (a: CameraAnimation, cloud: CloudCue): CameraAnimation => ({ ...a, cues: [...a.cues, asCue(cloud)] });

export const newCloud = (kind: CloudKind, time: number): CloudCue => ({
  id: newAnimationId('cloud'),
  time: roundTime(time),
  kind,
  duration: CLOUD_CHANGE_SEC,
});

/** A stored route with its cloud changes and its look, which the classroom's own check does not know. */
export function readRoute(raw: unknown): CameraAnimation | null {
  const route = sanitizeAnimation(raw);
  if (!route) return null;
  const cues = (raw as { cues?: unknown }).cues;
  const clouds = (Array.isArray(cues) ? cues : []).flatMap((c): CloudCue[] => {
    if (!c || !isCloud(c.kind) || !Number.isFinite(c.time)) return [];
    const duration = Number.isFinite(c.duration) ? Math.min(CLOUD_CHANGE_MAX_SEC, Math.max(0, c.duration)) : CLOUD_CHANGE_SEC;
    const time = Math.min(route.duration, Math.max(0, c.time));
    return [{ id: typeof c.id === 'string' ? c.id : newAnimationId('cloud'), time, kind: c.kind, duration }];
  });
  const cued = { ...route, cues: [...route.cues, ...clouds.sort((x, y) => x.time - y.time).map(asCue)] };
  return withLook(cued, lookFrom((raw as { look?: unknown }).look));
}

/** The sky goes from one light to another (0 = behind clouds, 1 = in a gap). */
export interface Sky {
  from: number;
  to: number;
  /** How far the change is, 0..1. */
  progress: number;
}

/** Null when the route sets nothing: the clouds then pass by themselves. */
export function skyAt(clouds: CloudCue[], time: number): Sky | null {
  if (clouds.length === 0) return null;
  const light = (c: CloudCue) => (c.kind === 'cloudBright' ? 1 : 0);
  let i = clouds.length - 1;
  while (i >= 0 && clouds[i].time > time) i--;
  // Before the first change it is the opposite of what comes.
  const start = 1 - light(clouds[0]);
  if (i < 0) return { from: start, to: start, progress: 1 };
  const next = clouds[i + 1]?.time ?? Infinity;
  // A change is over before the next one begins.
  const duration = Math.min(clouds[i].duration, next - clouds[i].time);
  return {
    from: i === 0 ? start : light(clouds[i - 1]),
    to: light(clouds[i]),
    progress: duration > 0 ? Math.min(1, (time - clouds[i].time) / duration) : 1,
  };
}
