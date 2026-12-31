import * as THREE from 'three';
import { FOOT, seeded, surfaceHeight } from './layout';
import { shared } from './materials';

/** After the rain: single drops fall from the leaves, and rings spread where they land. */
export function buildDrips(height: (x: number, z: number) => number): THREE.Group {
  const rnd = seeded(404);
  const count = 150;
  const land = new Float32Array(count * 4);
  const nature = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const x = (rnd() - 0.5) * 2 * (FOOT.half + 0.5);
    const z = 0.4 + rnd() * 10;
    land.set([x, Math.max(height(x, z), surfaceHeight(x, z)) + 0.012, z, rnd()], i * 4);
    nature.set([2.2 + rnd() * 3.4, rnd()], i * 2);
  }
  const clock = /* glsl */ `
    attribute vec4 aLand; attribute vec2 aNature;
    uniform float uTime;
    const float FALL = 0.85;
    float since() { return mod(uTime + aLand.w * aNature.x, aNature.x); }`;
  const make = (shape: THREE.BufferGeometry, vertexShader: string, fragmentShader: string) => {
    const g = new THREE.InstancedBufferGeometry();
    g.index = shape.index;
    g.setAttribute('position', shape.attributes.position);
    g.setAttribute('uv', shape.attributes.uv);
    g.setAttribute('aLand', new THREE.InstancedBufferAttribute(land, 4));
    g.setAttribute('aNature', new THREE.InstancedBufferAttribute(nature, 2));
    g.instanceCount = count;
    const mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({ uniforms: shared, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: clock + vertexShader, fragmentShader }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 3;
    return mesh;
  };
  const group = new THREE.Group();
  group.add(
    make(
      new THREE.PlaneGeometry(1, 1),
      /* glsl */ `
      varying vec2 vUv; varying float vSeen;
      void main() {
        vUv = uv;
        float left = FALL - since();
        vSeen = step(0.0, left);
        // Falls 4 m, faster and faster, drawn out as a camera sees it.
        float t = 1.0 - left / FALL;
        vec3 at = aLand.xyz + vec3(0.0, 4.0 * (1.0 - t * t), 0.0);
        vec3 side = normalize(cross(cameraPosition - at, vec3(0.0, 1.0, 0.0)));
        at += side * position.x * 0.007 + vec3(0.0, (position.y + 0.5) * (0.03 + 0.2 * t), 0.0);
        vSeen *= smoothstep(0.5, 1.5, distance(cameraPosition, at));
        gl_Position = projectionMatrix * viewMatrix * vec4(at, 1.0);
      }`,
      /* glsl */ `
      uniform vec3 uAirHigh; varying vec2 vUv; varying float vSeen;
      void main() {
        float a = (1.0 - abs(vUv.x - 0.5) * 2.0) * (1.0 - vUv.y) * vSeen;
        gl_FragColor = vec4((uAirHigh * 2.0 + 0.03) * a, 1.0);
      }`,
    ),
    make(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      /* glsl */ `
      varying vec2 vP; varying float vAge;
      void main() {
        vAge = (since() - FALL) / 0.9;
        vP = uv * 2.0 - 1.0;
        float size = vAge < 0.0 || vAge > 1.0 ? 0.0 : 0.05 + 0.17 * sqrt(vAge) * (0.6 + 0.6 * aNature.y);
        gl_Position = projectionMatrix * viewMatrix * vec4(aLand.xyz + position * size, 1.0);
      }`,
      /* glsl */ `
      uniform vec3 uAirHigh; varying vec2 vP; varying float vAge;
      void main() {
        float r = length(vP);
        float ring = smoothstep(0.7, 0.85, r) * (1.0 - smoothstep(0.88, 1.0, r)) + 0.45 * smoothstep(0.35, 0.45, r) * (1.0 - smoothstep(0.47, 0.58, r));
        gl_FragColor = vec4((uAirHigh * 1.4 + 0.015) * ring * (1.0 - vAge) * (1.0 - vAge), 1.0);
      }`,
    ),
  );
  return group;
}
