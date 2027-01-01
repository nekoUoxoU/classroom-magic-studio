import type { CinemaCamera } from '../studio/cinematic';

/** Settings of the cinema camera. */

export const CINEMA_START: CinemaCamera = { enabled: true, blur: 0.5, glow: 0.25, grain: 0.3, focus: 'auto' };

/** Reads what the browser remembered; anything odd falls back to the start values. */
export function cinemaFrom(raw: unknown, start: CinemaCamera): CinemaCamera {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const share = (key: 'blur' | 'glow' | 'grain') => {
    const v = r[key];
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : start[key];
  };
  return {
    enabled: typeof r.enabled === 'boolean' ? r.enabled : start.enabled,
    blur: share('blur'),
    glow: share('glow'),
    grain: share('grain'),
    focus: r.focus === 'center' ? 'center' : 'auto',
  };
}
