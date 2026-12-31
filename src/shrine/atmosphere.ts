import * as THREE from 'three';
import { HOME, fromPicture, seeded } from './layout';
import { shared } from './materials';
import { blurredLeaves, farForest } from './paint';

export function buildBackdrop(): THREE.Mesh {
  // The painting's middle must lie towards -z, where the shrine is.
  const g = new THREE.SphereGeometry(45, 48, 32).rotateY(Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: farForest(), side: THREE.BackSide, depthWrite: false, toneMapped: false }));
  m.renderOrder = -1;
  return m;
}

/** Soft shafts of light from the upper left and right, breathing slowly. */
export function buildRays(): THREE.Mesh {
  const rnd = seeded(5);
  const position: number[] = [];
  const uv: number[] = [];
  const tone: number[] = [];
  for (let i = 0; i < 11; i++) {
    const x = (i - 5) * 0.95 + rnd() * 0.5;
    const z = 3.5 - rnd() * 5;
    const w = 0.35 + rnd() * 0.8;
    const slant = -0.9 - rnd() * 0.5;
    const top = 8.5;
    const bottom = -1.2 + rnd() * 1.6;
    const a = [x - w / 2 - slant, top, z];
    const b = [x + w / 2 - slant, top, z];
    const c = [x + w * 0.9, bottom, z];
    const d = [x - w * 0.9, bottom, z];
    position.push(...a, ...d, ...b, ...b, ...d, ...c);
    uv.push(0, 1, 0, 0, 1, 1, 1, 1, 0, 0, 1, 0);
    for (let k = 0; k < 6; k++) tone.push(i, 0.5 + 0.5 * Math.sin(i * 2.4));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aTone', new THREE.Float32BufferAttribute(tone, 2));
  const mesh = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      uniforms: shared,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        attribute vec2 aTone;
        varying vec2 vUv;
        varying vec2 vTone;
        varying float vD;
        void main() {
          vUv = uv;
          vTone = aTone;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vD = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        varying vec2 vUv;
        varying vec2 vTone;
        varying float vD;
        void main() {
          float across = sin(vUv.x * 3.14159);
          float along = smoothstep(0.0, 0.75, vUv.y);
          float breath = 0.7 + 0.3 * sin(uTime * 0.23 + vTone.x * 1.9);
          vec3 c = mix(vec3(0.80, 0.95, 0.72), vec3(1.0, 0.9, 0.72), vTone.y);
          float a = across * across * along * breath * 0.075 * smoothstep(1.0, 4.0, vD);
          gl_FragColor = vec4(c * a, 1.0);
        }`,
    }),
  );
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}

/** Dust and pollen floating in the light. */
export function buildMotes(pixelRatio: () => number): THREE.Points {
  const rnd = seeded(12);
  const n = 160;
  const p = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) p.set([(rnd() - 0.5) * 8, -2 + rnd() * 5, -1 + rnd() * 10], i * 3);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const uScale = { value: 1 };
  const points = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      uniforms: { ...shared, uScale },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uTime;
        uniform float uScale;
        varying float vA;
        void main() {
          vec3 p = position;
          float s = dot(position, vec3(3.1, 7.7, 5.3));
          p += 0.35 * vec3(sin(uTime * 0.21 + s), sin(uTime * 0.17 + s * 1.7), cos(uTime * 0.19 + s));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vA = (0.35 + 0.35 * sin(uTime * 0.8 + s * 2.0)) * smoothstep(0.6, 2.0, -mv.z);
          gl_PointSize = uScale * (0.018 + 0.014 * fract(s)) / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          gl_FragColor = vec4(vec3(0.95, 1.0, 0.78) * vA * smoothstep(1.0, 0.0, r), 1.0);
        }`,
    }),
  );
  points.onBeforeRender = (renderer) => {
    uScale.value = renderer.domElement.clientHeight * pixelRatio();
  };
  points.frustumCulled = false;
  points.renderOrder = 3;
  return points;
}

/**
 * Out-of-focus leaves around the edge of the opening view. They belong to that view only, so
 * they fade once the camera walks away from it.
 */
export class NearLeaves {
  readonly object = new THREE.Group();
  private readonly sprites: THREE.Sprite[] = [];
  private readonly texture = blurredLeaves();
  private readonly materials = ['#22381a', '#2c4a1c', '#182a14', '#6f8f45'].map(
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

  update(camera: THREE.Vector3, time: number): void {
    const opacity = THREE.MathUtils.smoothstep(1.5 - camera.distanceTo(this.home), 0, 1);
    this.object.visible = opacity > 0;
    for (const m of this.materials) m.opacity = opacity * 0.9;
    for (const s of this.sprites) s.center.set(0.5 + 0.03 * Math.sin(time * 0.7 + s.userData.sway), 0.5);
  }
}
