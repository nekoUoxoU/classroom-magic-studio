import * as THREE from 'three';
import { EFFECTS_GLSL, effectUniforms } from './effects';
import { HOME, OPENING, fromPicture, seeded } from './layout';
import { shared } from './materials';
import type { Mood } from './times';
import { blurredLeaves, farForest } from './paint';

/** The far forest all around, coloured for the time of day, and the moon in its opening. */
export class Backdrop {
  readonly object = new THREE.Group();
  /** What lights the forest: the same far forest, without the bright sky straight above. */
  readonly surroundings = new THREE.Scene();
  private readonly uniforms = {
    uMap: { value: farForest() },
    uColour: { value: 1 },
    uTint: { value: new THREE.Vector3() },
    uGlow: { value: new THREE.Vector3() },
    uRise: { value: Math.atan(OPENING) / Math.PI - 0.03 },
    uOpening: { value: OPENING },
  };
  private readonly overhead = { value: new THREE.Vector3() };
  private readonly moon: THREE.Mesh;

  constructor() {
    // The painting's middle must lie towards -z, where the shrine is.
    const g = new THREE.SphereGeometry(45, 48, 32).rotateY(Math.PI / 2);
    const paint = (overhead: THREE.IUniform) =>
      new THREE.ShaderMaterial({
        uniforms: { ...shared, ...effectUniforms, ...this.uniforms, uOverhead: overhead },
        side: THREE.BackSide,
        depthWrite: false,
        vertexShader: `varying vec2 vUv; varying vec3 vDir;
          void main() { vUv = uv; vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap;
          uniform float uColour;
          uniform vec3 uTint;
          uniform vec3 uGlow;
          uniform vec3 uOverhead;
          uniform float uRise;
          uniform float uOpening;
          uniform float uTime;
          uniform vec3 uSunDir;
          ${EFFECTS_GLSL}
          varying vec2 vUv;
          varying vec3 vDir;
          void main() {
            vec3 dir = normalize(vDir);
            // The hill rises behind the shrine, and the opening in the trees with it.
            float ahead = max(0.0, -dir.z / max(0.001, length(dir.xz)));
            vec2 uv = vUv - vec2(0.0, uRise * ahead * ahead);
            vec3 c = texture2D(uMap, uv).rgb;
            float grey = dot(c, vec3(0.3, 0.6, 0.1));
            c = mix(vec3(grey), c, uColour) * uTint;
            c = blueShade(c, mix(vec3(0.3, 1.12, 1.35), vec3(0.5, 0.98, 2.2), smoothstep(0.1, 0.8, grey)), 6.0) * (1.0 - 0.15 * uBlue);
            // Low light spills around the opening, through the leaves that frame it.
            float near = max(0.0, dot(dir, normalize(vec3(0.0, uOpening, -1.0))));
            c += uGlow * (pow(near, 60.0) * 0.8 + pow(near, 9.0) * 0.25) * (0.45 + 0.9 * min(1.0, grey));
            float open = sunThrough(vec3(dir.x * 6.0, 0.0, -4.0));
            c *= mix(0.62, 1.06, open);
            c *= 1.0 + uOverhead * smoothstep(0.42, 0.8, dir.y);
            gl_FragColor = vec4(c, 1.0);
          }`,
      });
    const seen = new THREE.Mesh(g, paint(this.overhead));
    seen.renderOrder = -2;
    this.surroundings.add(new THREE.Mesh(g, paint({ value: new THREE.Vector3() })));

    // A soft moon, a little hazy as if behind thin cloud.
    this.moon = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 12),
      new THREE.ShaderMaterial({
        uniforms: { ...shared, ...effectUniforms },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vP;
          uniform float uTime;
          uniform vec3 uSunDir;
          ${EFFECTS_GLSL}
          float spot(vec2 at, float r) { return 1.0 - smoothstep(r * 0.3, r, length(vP - at)); }
          void main() {
            float r = length(vP);
            float disc = 1.0 - smoothstep(0.86, 0.95, r);
            float seas = spot(vec2(-0.3, 0.32), 0.46) + 0.8 * spot(vec2(0.24, 0.3), 0.34) + 0.7 * spot(vec2(0.44, -0.02), 0.3) + 0.6 * spot(vec2(-0.45, -0.1), 0.42);
            float halo = exp(-r * 0.95) * 0.2 + exp(-r * r * 0.09) * 0.05;
            float edge = 1.0 - smoothstep(4.0, 6.0, r);
            vec3 c = vec3(0.92, 0.95, 1.0) * disc * (0.72 - 0.34 * min(1.0, seas)) + vec3(0.42, 0.6, 1.0) * halo * edge;
            gl_FragColor = vec4(c * mix(0.25, 1.05, sunThrough(vec3(vP.x * 0.8, 0.0, -4.0))), 1.0);
          }`,
      }),
    );
    this.moon.position.set(...fromPicture(0.006, 0.2, 48));
    this.moon.lookAt(...HOME.position);
    this.moon.renderOrder = -1;
    this.object.add(seen, this.moon);
  }

  setMood(mood: Mood): void {
    this.uniforms.uColour.value = mood.far.colour;
    this.uniforms.uTint.value.set(...mood.far.tint);
    this.uniforms.uGlow.value.set(...mood.far.glow);
    this.overhead.value.set(...mood.far.overhead);
    this.moon.visible = mood.moon;
  }
}

/** Dust and pollen floating in the light; at night, fireflies. */
export function buildMotes(): { object: THREE.Points; setMood: (mood: Mood) => void } {
  const rnd = seeded(12);
  const n = 160;
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) p.set([(rnd() - 0.5) * 8, -2 + rnd() * 5, -1 + rnd() * 10], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const uScale = { value: 1 };
  const uColour = { value: new THREE.Vector3() };
  const uFireflies = { value: 0 };
  const points = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uScale, uColour, uFireflies },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uScale;
        uniform float uFireflies;
        varying float vA;
        void main() {
          vec3 p = position;
          float s = dot(position, vec3(3.1, 7.7, 5.3));
          p += 0.35 * vec3(sin(uTime * 0.21 + s), sin(uTime * 0.17 + s * 1.7), cos(uTime * 0.19 + s));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vA = (0.35 + 0.35 * sin(uTime * 0.8 + s * 2.0)) * smoothstep(0.6, 2.0, -mv.z);
          float size = 0.018 + 0.014 * fract(s);
          if (uFireflies > 0.5) {
            // Low over the ferns, each slowly glowing up and fading at its own pace.
            p.y = position.y * 0.45 - p.z * 0.24 + 0.3 * sin(uTime * 0.31 + s);
            p.x *= 1.15;
            mv = modelViewMatrix * vec4(p, 1.0);
            float pulse = max(0.0, sin(uTime * (0.7 + 0.5 * fract(s * 1.7)) + s * 5.0));
            vA = step(0.45, fract(s * 3.3)) * (0.06 + 1.6 * pulse * pulse) * smoothstep(0.5, 1.5, -mv.z);
            size = 0.12;
          }
          gl_PointSize = uScale * size / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColour;
        uniform float uFireflies;
        varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float light = smoothstep(1.0, 0.0, r);
          // A firefly is a small bright point inside a wide faint glow.
          if (uFireflies > 0.5) light = 2.6 * smoothstep(0.24, 0.05, r) + 0.22 * light * light;
          gl_FragColor = vec4(uColour * vA * light, 1.0);
        }`,
    }),
  );
  const size = new THREE.Vector2();
  points.onBeforeRender = (renderer) => {
    uScale.value = renderer.getDrawingBufferSize(size).y;
  };
  points.frustumCulled = false;
  points.renderOrder = 3;
  return {
    object: points,
    setMood: (mood) => {
      uColour.value.set(...mood.motes.colour);
      uFireflies.value = Number(mood.motes.fireflies);
    },
  };
}

/**
 * Out-of-focus leaves around the edge of the opening view. They belong to that view only, so
 * they fade once the camera walks away from it.
 */
export class NearLeaves {
  readonly object = new THREE.Group();
  private readonly sprites: THREE.Sprite[] = [];
  private readonly texture = blurredLeaves();
  private readonly colours = ['#22381a', '#2c4a1c', '#182a14', '#6f8f45'];
  private readonly materials = this.colours.map(
    (color) => new THREE.SpriteMaterial({ map: this.texture, color, transparent: true, depthWrite: false, depthTest: false }),
  );
  private readonly home = new THREE.Vector3(...HOME.position);

  constructor() {
    this.object.renderOrder = 5;
  }

  /** `tall` is how much taller than the reference view this window sees. */
  layout(aspect: number, tall: number): void {
    this.object.clear();
    this.sprites.length = 0;
    const rnd = seeded(31);
    const halfWidth = (aspect * tall) / 2;
    const add = (u: number, v: number, size: number, pale: boolean) => {
      const s = new THREE.Sprite(this.materials[pale ? 3 : Math.floor(rnd() * 3)]);
      s.position.set(...fromPicture(u, 0.5 + (v - 0.5) * tall, 1.6 + rnd() * 0.4));
      s.scale.setScalar(size);
      s.scale.x *= rnd() < 0.5 ? -1 : 1;
      s.userData.sway = rnd() * 6;
      s.renderOrder = 5;
      this.object.add(s);
      this.sprites.push(s);
    };
    // Down both sides, heavier towards the lower left as in the picture; top corners as well.
    for (const side of [-1, 1]) {
      for (let i = 0; i < 40; i++) {
        const v = i / 39;
        const reach = (side < 0 ? 0.05 + 0.13 * v ** 3 : 0.09 + 0.05 * Math.sin(v * 9)) * Math.min(1, aspect * tall * 1.4);
        const inward = rnd() ** 1.4 * reach;
        add(side * (halfWidth - inward + 0.02), v + (rnd() - 0.5) * 0.05, 0.13 + rnd() * 0.13, rnd() < 0.08);
      }
    }
    for (let i = 0; i < 18; i++) add(-halfWidth + rnd() * 0.36, 0.9 + rnd() * 0.13, 0.15 + rnd() * 0.12, rnd() < 0.08);
    for (let i = 0; i < 10; i++) add(-0.06 + (rnd() - 0.5) * 0.1, -0.01 + rnd() * 0.04, 0.1 + rnd() * 0.08, false);
  }

  setMood(mood: Mood): void {
    const tint = new THREE.Color(mood.nearLeaves);
    this.materials.forEach((m, i) => m.color.set(this.colours[i]).multiply(tint));
  }

  update(camera: THREE.Vector3, time: number): void {
    const opacity = THREE.MathUtils.smoothstep(1.5 - camera.distanceTo(this.home), 0, 1);
    this.object.visible = opacity > 0;
    for (const m of this.materials) m.opacity = opacity * 0.9;
    for (const s of this.sprites) s.center.set(0.5 + 0.03 * Math.sin(time * 0.7 + s.userData.sway), 0.5);
  }
}
