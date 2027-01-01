import {
  createAnimation,
  createKey,
  normalizeAnimation,
  type CameraAnimation,
  type CameraKey,
} from '../studio/cameraAnimation';
import { readRoute } from './clouds';
import { surfaceHeight, type Vec3 } from './layout';

/** Camera routes of the shrine, kept apart from those of the classroom. */
const ROUTES_KEY = 'kofune-shrine-routes';
const OPEN_KEY = 'kofune-shrine-open-route';

export function readRoutes(text: string | null): CameraAnimation[] {
  try {
    const raw = JSON.parse(text ?? '[]');
    return Array.isArray(raw) ? raw.map(readRoute).filter((a): a is CameraAnimation => a !== null) : [];
  } catch {
    return [];
  }
}

export function loadRoutes(): { routes: CameraAnimation[]; open: string | null } {
  try {
    return { routes: readRoutes(window.localStorage.getItem(ROUTES_KEY)), open: window.localStorage.getItem(OPEN_KEY) };
  } catch {
    return { routes: [], open: null };
  }
}

/** False when the browser refused to store them. */
export function saveRoutes(routes: CameraAnimation[], open: string): boolean {
  try {
    window.localStorage.setItem(ROUTES_KEY, JSON.stringify(routes));
    window.localStorage.setItem(OPEN_KEY, open);
    return true;
  } catch {
    return false;
  }
}

type Stop = [time: number, position: Vec3, target: Vec3, change?: Partial<CameraKey>];

function route(name: string, duration: number, stops: Stop[]): CameraAnimation {
  return normalizeAnimation({
    ...createAnimation(name),
    duration,
    keys: stops.map(([time, position, target, change]) => ({ ...createKey({ position, target, fov: 45 }, time), ...change })),
  });
}

const eye = (x: number, z: number, height: number): Vec3 => [x, surfaceHeight(x, z) + height, z];

/** Up the steps to the shrine, then up into the leaves. */
export const climbRoute = () =>
  route('見本：石段をのぼって祠へ', 16, [
    [0, eye(0.5, 10.4, 1), [0, -1.2, 2]],
    [6, eye(-0.45, 4.6, 1.1), [0, 0.35, 0]],
    [11, [0.3, 0.95, 2.3], [0, 0.8, 0]],
    [15, [0.15, 0.8, 2.5], [0.2, 4.6, -1.2]],
  ]);

/** Down out of the crowns to the foot of the steps. */
export const descendRoute = () =>
  route('見本：梢から降りてくる', 12, [
    [0, [0.6, 6.4, 8.2], [0.2, 7.2, 1]],
    [6, [0.2, 3.2, 9.8], [0, 0.6, 1]],
    [11, eye(0, 11.4, 0.55), [0, -0.5, 2.5]],
  ]);
