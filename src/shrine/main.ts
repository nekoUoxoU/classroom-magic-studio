import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { NearLeaves, buildBackdrop, buildMotes, buildRays } from './atmosphere';
import { buildForest } from './forest';
import { HOME, fovFor, keepInForest, surfaceHeight } from './layout';
import { shared } from './materials';
import { leafAtlas } from './paint';

/** The shrine deep in the mountains of Kofune: a page of its own, apart from the classroom. */

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = byId('view');
const hint = byId('hint');

function start(): void {
  // Colours here are painted, not lit: use them exactly as written.
  THREE.ColorManagement.enabled = false;
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', '山奥の祠の3D表示');
  view.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(HOME.fov, 1, 0.1, 100);
  const nearLeaves = new NearLeaves();
  scene.add(buildBackdrop(), buildForest(leafAtlas()), buildRays(), buildMotes(() => renderer.getPixelRatio()), nearLeaves.object);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.rotateSpeed = 0.55;
  controls.minDistance = 0.6;
  controls.maxDistance = 14;
  controls.maxPolarAngle = Math.PI * 0.86;

  const home = { position: new THREE.Vector3(...HOME.position), target: new THREE.Vector3(...HOME.target) };
  camera.position.copy(home.position);
  controls.target.copy(home.target);
  controls.update();

  const resize = () => {
    const width = Math.max(1, view.clientWidth);
    const height = Math.max(1, view.clientHeight);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.fov = fovFor(camera.aspect);
    camera.updateProjectionMatrix();
    const tall = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((HOME.fov * Math.PI) / 360);
    nearLeaves.layout(camera.aspect, tall);
  };
  new ResizeObserver(resize).observe(view);
  resize();

  // Back to the opening view: glides, and any touch of the picture takes over.
  let returning = false;
  byId('reset').addEventListener('click', () => (returning = true));
  controls.addEventListener('start', () => {
    returning = false;
    hint.classList.add('gone');
  });

  const held = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || !/^(Key[WASD]|Shift(Left|Right))$/.test(e.code)) return;
    held.add(e.code);
    if (e.code.startsWith('Key')) {
      returning = false;
      hint.classList.add('gone');
    }
  });
  window.addEventListener('keyup', (e) => held.delete(e.code));
  window.addEventListener('blur', () => held.clear());

  const right = new THREE.Vector3();
  const velocity = new THREE.Vector2();
  const wanted = new THREE.Vector2();
  const walk = (dt: number) => {
    const pull = (plus: string, minus: string) => Number(held.has(plus)) - Number(held.has(minus));
    right.setFromMatrixColumn(camera.matrix, 0).setY(0).normalize();
    const side = pull('KeyD', 'KeyA');
    const ahead = pull('KeyW', 'KeyS');
    // The camera's right is level, so turning it a quarter gives "forward" over the ground.
    wanted.set(right.x * side + right.z * ahead, right.z * side - right.x * ahead);
    const fast = held.has('ShiftLeft') || held.has('ShiftRight');
    if (wanted.lengthSq() > 0) wanted.setLength(fast ? 3.5 : 1.4);
    velocity.lerp(wanted, 1 - Math.exp(-8 * dt));
    if (velocity.lengthSq() < 1e-5) return;
    const { x, y, z } = camera.position;
    const [nx, , nz] = keepInForest([x + velocity.x * dt, y, z + velocity.y * dt]);
    // Climb with the hill: the eye keeps its height over the ground.
    const climb = smoothGround(nx, nz) - smoothGround(x, z);
    camera.position.set(nx, y + climb, nz);
    controls.target.add(right.set(nx - x, climb, nz - z));
  };

  const keepInside = () => {
    const p = camera.position;
    const q = keepInForest([p.x, p.y, p.z]);
    if (q[0] !== p.x || q[1] !== p.y || q[2] !== p.z) {
      p.set(...q);
      camera.lookAt(controls.target);
    }
  };

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let last = performance.now();
  const frame = (now: number) => {
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    last = now;
    shared.uTime.value += dt * (calm.matches ? 0.15 : 1);
    if (returning) {
      const k = calm.matches ? 1 : 1 - Math.exp(-4 * dt);
      camera.position.lerp(home.position, k);
      controls.target.lerp(home.target, k);
      returning = camera.position.distanceTo(home.position) + controls.target.distanceTo(home.target) > 0.002;
    } else {
      walk(dt);
    }
    controls.update();
    keepInside();
    nearLeaves.update(camera.position, shared.uTime.value);
    renderer.render(scene, camera);
  };
  renderer.setAnimationLoop(frame);

  byId('save').addEventListener('click', () => {
    // Drawn again right here, because the canvas is not kept between frames.
    renderer.render(scene, camera);
    renderer.domElement.toBlob((blob) => {
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = 'kofune-shrine.png';
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/png');
  });

  hint.textContent = window.matchMedia('(pointer: coarse)').matches
    ? '1本指で見回す・2本指で移動とズーム'
    : 'ドラッグで見回す・ホイールでズーム・W A S D で歩く（Shiftで速く）';
  window.setTimeout(() => hint.classList.add('gone'), 9000);
}

/** The steps' height without their edges, so walking up does not jolt. */
function smoothGround(x: number, z: number): number {
  let sum = 0;
  for (let i = -3; i <= 3; i++) sum += surfaceHeight(x, z + i * 0.14);
  return sum / 7;
}

try {
  start();
} catch (error) {
  console.error(error);
  hint.textContent = '3D表示を始められませんでした。ブラウザのWebGL（ハードウェア アクセラレーション）が有効か確かめてください。';
}
