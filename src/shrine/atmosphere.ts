import * as THREE from 'three';
import { HOME, fromPicture, seeded } from './layout';
import { shared } from './materials';
import { blurredLeaves, farForest } from './paint';

export function buildBackdrop(): THREE.Mesh {
  // The painting's middle must lie towards -z, where the shrine is.
  const g = new THREE.SphereGeometry(45, 48, 32).rotateY(Math.PI / 2);
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: farForest(), side: THREE.BackSide, depthWrite: false, toneMapped: false }));
  // Open sky overhead, between the leaves. Only for the eye: the forest's light stays the same.
  const p = g.attributes.position;
  const sky = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const k = THREE.MathUtils.smoothstep(p.getY(i) / 45, 0.42, 0.8);
    sky.set([1 + k * 0.9, 1 + k * 0.95, 1 + k * 1.5], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(sky, 3));
  (m.material as THREE.MeshBasicMaterial).vertexColors = true;
  m.renderOrder = -1;
  return m;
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
