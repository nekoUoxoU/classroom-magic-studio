import type { CinemaCamera } from '../studio/cinematic';
import type { CameraAnimation } from '../studio/cameraAnimation';
import { EFFECTS_START, effectsFrom, type Effects } from './effects';
import { CINEMA_START, cinemaFrom } from './cinema';
import { timeFrom, type TimeId } from './times';

/** Everything the visitor can set about the picture; a camera route can keep it. */
export interface Look {
  time: TimeId;
  effects: Effects;
  cinema: CinemaCamera;
}

/** Repairs a stored look. Null when there is none. */
export function lookFrom(raw: unknown): Look | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  return {
    time: timeFrom(typeof r.time === 'string' ? r.time : null) ?? 'day',
    effects: effectsFrom(r.effects, EFFECTS_START),
    cinema: cinemaFrom(r.cinema, CINEMA_START),
  };
}

export const sameLook = (a: Look, b: Look) => JSON.stringify(lookFrom(a)) === JSON.stringify(lookFrom(b));

type WithLook = CameraAnimation & { look?: Look };

export const lookOf = (route: CameraAnimation): Look | null => (route as WithLook).look ?? null;

export function withLook(route: CameraAnimation, look: Look | null): CameraAnimation {
  const { look: _before, ...rest } = route as WithLook;
  return look ? ({ ...rest, look: lookFrom(look)! } as WithLook) : rest;
}
