/**
 * Candle flame shape data shared by the flame builder (three.js) and unit tests.
 * Profiles are [radius, y] in metres before flameScale; the deformation limits below
 * are the bounds the vertex shaders apply, so tests can prove the inner core always
 * stays inside the outer sheath.
 */

/** Reference flame height used to normalize h for every flame layer. */
export const FLAME_HEIGHT = 0.04;

/** Outer flame silhouette (rounded root around the wick, full lower belly, tapering tip). */
export const OUTER_FLAME_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.0007, 0.0],
  [0.0026, 0.0028],
  [0.004, 0.0065],
  [0.0048, 0.0108],
  [0.005, 0.015],
  [0.0047, 0.0195],
  [0.004, 0.024],
  [0.003, 0.0285],
  [0.0019, 0.0326],
  [0.001, 0.036],
  [0.0004, 0.0385],
  [0.0, FLAME_HEIGHT],
];

/** Incandescent inner core, above the blue reaction cup. */
export const INNER_CORE_PROFILE: ReadonlyArray<readonly [number, number]> = [
  [0.0003, 0.0062],
  [0.0016, 0.009],
  [0.0024, 0.0128],
  [0.0024, 0.0168],
  [0.0018, 0.0205],
  [0.0009, 0.0235],
  [0.0003, 0.0254],
  [0.0, 0.0268],
];

/**
 * Outer-sheath radial deformation (domain-warped 3D noise, |noise| <= 1):
 * radius *= 1 + n * (BASE + TOP * smoothstep(TOP_START, 1, h)), and a travelling
 * neck/bulge pulse radius *= 1 + PULSE * n2 * sin(pi * h).
 */
export const OUTER_RADIAL_NOISE = {
  BASE: 0.1,
  TOP: 0.26,
  TOP_START: 0.45,
  PULSE: 0.12,
} as const;

/** Largest x/z squeeze from the ignition/blow-out contour ripple (turbulence = 1). */
export const TURBULENCE_RIPPLE_MAX = 0.16;

/**
 * Catmull-Rom resample of a profile (samplesPerSpan points per original span), so the
 * lathe has enough rings for the spine and noise deformation to bend smoothly. Radii
 * are clamped to >= 0 and the end points are kept exactly.
 */
export function resampleProfile(
  profile: ReadonlyArray<readonly [number, number]>,
  samplesPerSpan: number,
): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const n = profile.length;
  const at = (i: number) => profile[Math.min(n - 1, Math.max(0, i))];
  for (let i = 0; i < n - 1; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let s = 0; s < samplesPerSpan; s++) {
      const t = s / samplesPerSpan;
      const t2 = t * t;
      const t3 = t2 * t;
      const cr = (a: number, b: number, c: number, d: number) =>
        0.5 *
        (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push([Math.max(0, cr(p0[0], p1[0], p2[0], p3[0])), cr(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  out.push([profile[n - 1][0], profile[n - 1][1]]);
  return out;
}

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Linear interpolation of a profile's radius at height y (0 outside its range). */
export function profileRadiusAt(
  profile: ReadonlyArray<readonly [number, number]>,
  y: number,
): number {
  if (y < profile[0][1] || y > profile[profile.length - 1][1]) return 0;
  for (let i = 1; i < profile.length; i++) {
    const [r1, y1] = profile[i];
    const [r0, y0] = profile[i - 1];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-9, y1 - y0);
  }
  return 0;
}

/** Smallest radius factor the outer sheath can reach at normalized height h. */
export function outerMinRadialFactor(h: number, turbulence = 1): number {
  const N = OUTER_RADIAL_NOISE;
  const a = N.BASE + N.TOP * smoothstep(N.TOP_START, 1, h);
  const pulse = N.PULSE * Math.sin(Math.PI * Math.min(1, Math.max(0, h)));
  return (1 - a) * (1 - pulse) * (1 - TURBULENCE_RIPPLE_MAX * turbulence * Math.sin(Math.PI * h));
}
