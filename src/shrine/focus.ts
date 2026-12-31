import type { FocusReading } from '../studio/cinemaFocus';
import { surfaceHeight, type Vec3 } from './layout';

/** What the lens can focus on, besides the ground: upright round things and the shrine. */
export interface Pillar {
  base: Vec3;
  through: Vec3;
  radius: number;
}

const SHRINE: Vec3 = [0, 0.7, 0.2];
const SHRINE_BOX = { x: 0.75, y: 1.7, back: -0.7, front: 0.55 };
const RANGE = 16;
/** The shrine is the subject as long as it stands this close to the middle of the picture. */
const NEAR_MIDDLE = Math.cos((13 * Math.PI) / 180);

/** Distance to what stands in the middle of the picture, or to the shrine when it is there. */
export function readFocus(eye: Vec3, target: Vec3, pillars: Pillar[], middleOnly: boolean): FocusReading {
  const d: Vec3 = [target[0] - eye[0], target[1] - eye[1], target[2] - eye[2]];
  const len = Math.hypot(...d) || 1;
  const [dx, dy, dz] = d.map((v) => v / len);
  const to = SHRINE.map((v, i) => v - eye[i]);
  const away = Math.hypot(...to);
  if (!middleOnly && away > 0.8 && away < 18 && (to[0] * dx + to[1] * dy + to[2] * dz) / away > NEAR_MIDDLE) {
    return { distance: away, paper: true };
  }
  for (let t = 0.3; t < RANGE; t += 0.08) {
    const x = eye[0] + dx * t;
    const y = eye[1] + dy * t;
    const z = eye[2] + dz * t;
    const inShrine = Math.abs(x) < SHRINE_BOX.x && y > 0 && y < SHRINE_BOX.y && z > SHRINE_BOX.back && z < SHRINE_BOX.front;
    const inPillar = pillars.some(({ base, through, radius }) => {
      const k = (y - base[1]) / (through[1] - base[1]);
      return Math.hypot(x - base[0] - (through[0] - base[0]) * k, z - base[2] - (through[2] - base[2]) * k) < radius;
    });
    if (inShrine || inPillar || y < surfaceHeight(x, z)) return { distance: t, paper: false };
  }
  return { distance: RANGE, paper: false };
}
