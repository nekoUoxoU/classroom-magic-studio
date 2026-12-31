import * as THREE from 'three';
import { boulder, merge, tint } from './build';
import { EFFECTS_GLSL, FLAME, LANTERNS, effectUniforms, placeLamp } from './effects';
import { seeded, type Rnd } from './layout';
import { shared } from './materials';

/** Outline of the stone parts, bottom to top: radius and height. */
const FOOT_STONE = [[0, -0.35], [0.25, -0.35], [0.25, 0.05], [0.2, 0.09], [0.12, 0.13], [0, 0.13]];
const SHAFT = [[0, 0.1], [0.088, 0.1], [0.078, 0.2], [0.08, 0.34], [0.098, 0.35], [0.098, 0.38], [0.08, 0.39], [0.078, 0.54], [0, 0.54]];
const TABLE = [[0, 0.52], [0.1, 0.52], [0.19, 0.58], [0.195, 0.625], [0, 0.625]];
const ROOF = [[0, 0.845], [0.21, 0.835], [0.265, 0.865], [0.262, 0.895], [0.18, 0.935], [0.1, 0.99], [0.06, 1.02], [0, 1.02]];
const JEWEL = [[0, 1.01], [0.055, 1.015], [0.045, 1.04], [0.062, 1.075], [0.04, 1.115], [0, 1.145]];

/** A turned or six-sided stone, worn by the weather. */
function stone(outline: number[][], sides: number, rnd: Rnd): THREE.BufferGeometry {
  // Points between the corners give the wear something to work on.
  const points: THREE.Vector2[] = [];
  outline.forEach(([r, y], i) => {
    if (i > 0) {
      const [r0, y0] = outline[i - 1];
      const n = Math.ceil(Math.hypot(r - r0, y - y0) / 0.04);
      for (let k = 1; k < n; k++) points.push(new THREE.Vector2(r0 + ((r - r0) * k) / n, y0 + ((y - y0) * k) / n));
    }
    points.push(new THREE.Vector2(r, y));
  });
  const round = 36;
  const g = new THREE.LatheGeometry(points, round);
  g.deleteAttribute('uv');
  const p = g.attributes.position;
  const s = [rnd() * 9, rnd() * 9, rnd() * 9];
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const a = Math.atan2(z, x);
    const corner = Math.PI / sides;
    const flat = sides < 12 ? Math.cos(corner) / Math.cos((((a % (2 * corner)) + 2 * corner) % (2 * corner)) - corner) : 1;
    const wear = 1 + 0.022 * Math.sin(x * 31 + s[0]) * Math.sin(y * 27 + s[1]) + 0.02 * Math.sin(z * 23 + s[2] + y * 11);
    p.setXYZ(i, x * (flat * 0.94 + 0.06) * wear, y + 0.004 * Math.sin(x * 40 + z * 31 + s[1]), z * (flat * 0.94 + 0.06) * wear);
  }
  g.computeVertexNormals();
  return tint(g, '#ffffff');
}

/** Old stone lanterns with a flame behind paper, and their glow in the air. */
export function buildLanterns(material: THREE.Material, height: (x: number, z: number) => number): THREE.Group {
  const rnd = seeded(77);
  const stones: THREE.BufferGeometry[] = [];
  const windows: THREE.BufferGeometry[] = [];
  const flames: number[] = [];
  LANTERNS.forEach(([x, z, size], i) => {
    const y = height(x, z) + 0.03;
    const place = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler((rnd() - 0.5) * 0.07, rnd() * 1.05, (rnd() - 0.5) * 0.07))
      .scale(new THREE.Vector3(size, size, size))
      .setPosition(x, y, z);
    const parts = [stone(FOOT_STONE, 6, rnd), stone(SHAFT, 36, rnd), stone(TABLE, 6, rnd), stone(ROOF, 6, rnd), stone(JEWEL, 36, rnd)];
    // The light chamber: a post at each corner between two rims.
    for (let k = 0; k < 6; k++) {
      const a = (k * Math.PI) / 3;
      const post = boulder(0.036, 0.24, 0.036, rnd).rotateY(-a);
      parts.push(tint(post.translate(Math.cos(a) * 0.125, 0.735, Math.sin(a) * 0.125), '#ffffff'));
    }
    stones.push(...parts.map((g) => g.applyMatrix4(place)));
    const paper = new THREE.CylinderGeometry(0.112, 0.112, 0.225, 6, 6, true).rotateY(Math.PI / 6).translate(0, 0.735, 0).toNonIndexed();
    const phase = new Float32Array(paper.attributes.position.count).fill(i * 2.4);
    paper.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    windows.push(paper.applyMatrix4(place));
    const flame = new THREE.Vector3(0, FLAME, 0).applyMatrix4(place);
    placeLamp(i, flame.toArray());
    flames.push(...flame.toArray());
  });

  const stoneShape = merge(stones);
  const p = stoneShape.attributes.position;
  const n = stoneShape.attributes.normal;
  const ao = new Float32Array(p.count);
  // Moss gathers on top and at the foot; the undersides stay dark.
  for (let i = 0; i < p.count; i++) {
    const rise = p.getY(i) - height(p.getX(i), p.getZ(i));
    ao[i] = (0.45 + 0.55 * THREE.MathUtils.smoothstep(rise, -0.05, 0.35)) * (0.72 + 0.28 * n.getY(i));
  }
  stoneShape.setAttribute('aAo', new THREE.BufferAttribute(ao, 1));
  const body = new THREE.Mesh(stoneShape, material);
  body.castShadow = body.receiveShadow = true;

  const uniforms = { ...shared, ...effectUniforms };
  const paper = new THREE.Mesh(
    merge(windows),
    new THREE.ShaderMaterial({
      uniforms,
      vertexShader: /* glsl */ `
        attribute float aPhase;
        varying float vPhase; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
        void main() { vPhase = aPhase; vUv = uv; vN = normal; vP = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uSunDir; uniform vec3 uAirHigh;
        varying float vPhase; varying vec2 vUv; varying vec3 vN; varying vec3 vP;
        ${EFFECTS_GLSL}
        void main() {
          // Brightest at the flame itself, which leans a little as it burns.
          vec3 look = normalize(cameraPosition - vP);
          float face = max(0.0, dot(normalize(vN), look));
          float across = fract(vUv.x * 6.0) - 0.5 + 0.05 * sin(uTime * 2.3 + vPhase);
          float flame = exp(-(across * across * 9.0 + pow(vUv.y - 0.42, 2.0) * 7.0));
          float wood = smoothstep(0.02, 0.035, abs(vUv.y - 0.5)) * smoothstep(0.02, 0.035, abs(fract(vUv.x * 6.0) - 0.5));
          vec3 glow = mix(vec3(0.85, 0.2, 0.03), vec3(1.7, 0.95, 0.4), flame) * (0.35 + 1.5 * flame) * (0.55 + 0.45 * face);
          vec3 c = uAirHigh * 0.35 + glow * flicker(vPhase) * min(1.0, uLampPower * 1.2);
          gl_FragColor = vec4(c * (0.25 + 0.75 * wood), 1.0);
        }`,
    }),
  );

  // The glow around each, drawn a little in front so that the lantern does not cut it.
  const halo = new THREE.BufferGeometry();
  halo.setAttribute('position', new THREE.Float32BufferAttribute(flames, 3));
  const uScale = { value: 1 };
  const glow = new THREE.Points(
    halo,
    new THREE.ShaderMaterial({
      uniforms: { ...uniforms, uScale },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uScale;
        varying float vPhase;
        void main() {
          vPhase = position.x * 5.0;
          vec4 mv = viewMatrix * vec4(position, 1.0);
          mv.xyz *= 1.0 - 0.32 / max(0.6, length(mv.xyz));
          gl_PointSize = uScale * 1.5 / max(0.5, -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform vec3 uSunDir;
        varying float vPhase;
        ${EFFECTS_GLSL}
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0;
          float light = pow(max(0.0, 1.0 - r), 2.6);
          gl_FragColor = vec4(vec3(1.0, 0.42, 0.12) * light * 0.34 * uLampPower * flicker(vPhase), 1.0);
        }`,
    }),
  );
  const buffer = new THREE.Vector2();
  glow.onBeforeRender = (renderer) => {
    uScale.value = renderer.getDrawingBufferSize(buffer).y;
  };
  glow.frustumCulled = false;
  glow.renderOrder = 3;
  const group = new THREE.Group();
  group.add(body, paper, glow);
  return group;
}
