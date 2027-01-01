import * as THREE from 'three';
import { FOOT, STEPS, type Vec3 } from './layout';

/** Four things the visitor can switch on and off. They run on the wind's clock, so films repeat. */
export interface Effects {
  lanterns: boolean;
  mist: boolean;
  /** How thick the mist is, 0..1; 0.5 is the usual. */
  mistiness: number;
  clouds: boolean;
  rain: boolean;
  /** Drops that still fall after the rain; without them everything is only wet. */
  drops: boolean;
  /** Blue shade on leaves, stones and in the air, and how much of it (0..1). */
  blue: boolean;
  blueness: number;
}

export const EFFECTS_START: Effects = {
  lanterns: true,
  mist: true,
  mistiness: 0.5,
  clouds: true,
  rain: false,
  drops: true,
  blue: true,
  blueness: 0.7,
};

export function effectsFrom(raw: unknown, start: Effects): Effects {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const read = (key: Exclude<keyof Effects, 'blueness' | 'mistiness'>) => (typeof r[key] === 'boolean' ? (r[key] as boolean) : start[key]);
  const share = (key: 'blueness' | 'mistiness') => {
    const v = r[key];
    return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : start[key];
  };
  return {
    lanterns: read('lanterns'),
    mist: read('mist'),
    mistiness: share('mistiness'),
    clouds: read('clouds'),
    rain: read('rain'),
    drops: read('drops'),
    blue: read('blue'),
    blueness: share('blueness'),
  };
}

/** Where stone lanterns stand: x, z, size. A pair near the shrine, half way, and at the foot. */
export const LANTERNS: Array<[number, number, number]> = [
  [STEPS[2], 0.84, 0.36, -0.2] as const,
  [STEPS[6], 0.94, 0.38, -0.2] as const,
  [FOOT, 1.1, 0.42, 0.45] as const,
].flatMap(([s, size, out, z]) => [-1, 1].map((side): [number, number, number] => [side * (s.half + out), s.front + z, size]));

/** Height of the flame above the lantern's foot, for a lantern of size 1. */
export const FLAME = 0.735;

export const nearLantern = (x: number, z: number, room: number) => LANTERNS.some(([lx, lz, size]) => Math.hypot(x - lx, z - lz) < room * size);

/** Read by every shader that shows one of the effects. */
export const effectUniforms = {
  uLamps: { value: LANTERNS.map(() => new THREE.Vector4()) },
  uLampPower: { value: 0 },
  uClouds: { value: 0 },
  /** Clouds led by a film: on, light before, light after (0..1), how far the change is. */
  uSky: { value: new THREE.Vector4() },
  uWet: { value: 0 },
  uBlue: { value: 0 },
};

export function placeLamp(i: number, [x, y, z]: Vec3): void {
  effectUniforms.uLamps.value[i].set(x, y, z, i * 2.4);
}

/** Needs uTime and uSunDir to be declared before it. */
export const EFFECTS_GLSL = /* glsl */ `
uniform vec4 uLamps[${LANTERNS.length}];
uniform float uLampPower;
uniform float uClouds;
uniform vec4 uSky;
uniform float uWet;
uniform float uBlue;
/** The blue filter: shade turns towards one hue (of brightness 1), what the sun touches keeps its colour. */
vec3 blueShade(vec3 c, vec3 hue, float keep) {
  float bright = dot(c, vec3(0.2126, 0.7152, 0.0722));
  float shade = 1.0 - smoothstep(keep * 0.25, keep, bright);
  return mix(c, hue * (bright * 1.05 + 0.006), min(1.0, uBlue * 1.25) * shade);
}
/** Sun or moon behind passing clouds: 0.1 in their shade, a little over 1 in a gap. */
float sunThrough(vec3 p) {
  if (uClouds < 0.5) return 1.0;
  vec2 q = (p - uSunDir * (p.y / uSunDir.y)).xz;
  if (uSky.x > 0.5) {
    // The edge of the cloud sweeps over from the left.
    float place = clamp(0.5 + q.x * 0.09 - q.y * 0.03, 0.0, 1.0);
    return mix(0.1, 1.2, mix(uSky.y, uSky.z, smoothstep(0.0, 1.0, uSky.w * 1.7 - place * 0.7)));
  }
  // A gap comes over about every 22 s, from the left.
  float t = uTime * 0.2856 - q.x * 0.2 + q.y * 0.07;
  float open = 0.5 + 0.5 * sin(t) + 0.2 * sin(t * 1.618 + 1.0 + q.y * 0.16);
  return mix(0.1, 1.2, smoothstep(0.12, 0.85, open));
}
float flicker(float phase) {
  return 0.88 + 0.07 * sin(uTime * 7.3 + phase * 3.0) * sin(uTime * 3.1 + phase) + 0.06 * sin(uTime * 1.7 + phase * 5.0);
}
/** Light of the lanterns that reaches a place; n is the way it faces, 0 for air. */
vec3 lampLight(vec3 p, vec3 n) {
  float sum = 0.0;
  if (uLampPower > 0.0) {
    for (int i = 0; i < ${LANTERNS.length}; i++) {
      vec3 d = uLamps[i].xyz - p;
      float r2 = dot(d, d);
      float edge = max(0.0, 1.0 - r2 / 12.0);
      float facing = dot(n, n) > 0.1 ? max(0.0, dot(n, d) / sqrt(r2 + 1e-4) * 0.75 + 0.25) : 1.0;
      sum += facing * edge * edge / (r2 + 0.09) * flicker(uLamps[i].w);
    }
  }
  return vec3(1.0, 0.43, 0.13) * sum * uLampPower;
}
`;
