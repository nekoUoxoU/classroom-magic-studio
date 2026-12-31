import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { Backdrop, NearLeaves, buildMotes } from './atmosphere';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { buildForest } from './forest';
import { HOME, fovFor, keepInForest, surfaceHeight } from './layout';
import { readFocus } from './focus';
import { CINEMA_START, GradePass, LensPass, cinemaFrom } from './lens';
import { setMood, shared } from './materials';
import type { Moment, Stage } from './stage';
import { LiveFocus } from '../studio/cinemaFocus';
import type { CinemaCamera } from '../studio/cinematic';
import { leafAtlas } from './paint';
import { ShaftPass } from './shafts';
import { SurfaceBaker } from './surfaces';
import { TIMES, TIME_ORDER, timeFrom, type TimeId } from './times';

/** The shrine deep in the mountains of Kofune: a page of its own, apart from the classroom. */

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = byId('view');
const hint = byId('hint');

/** Films start this far on the wind's clock, right as a gust comes up (see WIND in materials.ts). */
const FILM_CLOCK = 96;

const CINEMA_KEY = 'kofune-shrine-cinema';

/** The cinema camera's switch and sliders. Off at first on phones, where it costs too much. */
function cinemaControls(phone: boolean): CinemaCamera & { onChange?: () => void } {
  const start = { ...CINEMA_START, enabled: !phone };
  let saved: unknown = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(CINEMA_KEY) ?? 'null');
  } catch {
    // Unreadable: starts afresh.
  }
  const cinema: CinemaCamera & { onChange?: () => void } = cinemaFrom(saved, start);
  const button = byId('cinema');
  const panel = byId('cinema-panel');
  const open = (on: boolean) => {
    panel.hidden = !on;
    button.setAttribute('aria-expanded', String(on));
  };
  button.addEventListener('click', () => open(panel.hidden !== false));
  window.addEventListener('keydown', (e) => e.key === 'Escape' && open(false));
  const fields = [...panel.querySelectorAll('input')];
  const show = () => {
    for (const field of fields) {
      const key = field.name as 'enabled' | 'blur' | 'glow' | 'grain' | 'focus';
      if (key === 'enabled') field.checked = cinema.enabled;
      else if (key === 'focus') field.checked = cinema.focus === 'center';
      else {
        field.value = String(Math.round(cinema[key] * 100));
        field.nextElementSibling!.textContent = `${field.value}%`;
      }
      if (key !== 'enabled') field.disabled = !cinema.enabled;
    }
  };
  panel.addEventListener('input', (e) => {
    const field = e.target as HTMLInputElement;
    const change =
      field.name === 'focus' ? { focus: field.checked ? 'center' : 'auto' } : { [field.name]: field.type === 'checkbox' ? field.checked : Number(field.value) / 100 };
    Object.assign(cinema, change);
    show();
    cinema.onChange?.();
    try {
      const { enabled, blur, glow, grain, focus } = cinema;
      window.localStorage.setItem(CINEMA_KEY, JSON.stringify({ enabled, blur, glow, grain, focus }));
    } catch {
      // Works all the same, it is just not remembered.
    }
  });
  show();
  return cinema;
}

const TIME_KEY = 'kofune-shrine-time';

function savedTime(): TimeId | null {
  try {
    return timeFrom(window.localStorage.getItem(TIME_KEY));
  } catch {
    return null;
  }
}

function start(): void {
  // Phones get smaller textures and shadows, and no more pixels than they can show smoothly.
  const phone = window.matchMedia('(pointer: coarse)').matches && Math.min(window.screen.width, window.screen.height) <= 820;
  // The picture goes through the bloom's own smoothed buffer, so the canvas needs no smoothing.
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.domElement.tabIndex = 0;
  renderer.domElement.setAttribute('aria-label', '山奥の祠の3D表示');
  view.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(HOME.fov, 1, 0.1, 100);
  const nearLeaves = new NearLeaves();
  const backdrop = new Backdrop();
  const motes = buildMotes();
  const baker = new SurfaceBaker(renderer, phone ? 512 : 1024);
  shared.uCookie.value = baker.cookie();
  const forest = buildForest(baker, leafAtlas(phone ? 512 : 1024), phone);
  scene.add(backdrop.object, forest.object, motes.object, nearLeaves.object);
  baker.dispose();

  const sun = new THREE.DirectionalLight();
  sun.target.position.set(0, -1, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(phone ? 2048 : 4096);
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 10, bottom: -10, near: 1, far: 45 });
  // Bushes and trunks are not solid walls to the sun.
  sun.shadow.intensity = 0.62;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target);
  // Light thrown back from the steps onto the shrine's front, and cool sky in the shade.
  const bounce = new THREE.PointLight('#fff', 1, 6, 1.6);
  bounce.position.set(0.5, 1.0, 2.6);
  const sky = new THREE.HemisphereLight();
  scene.add(bounce, sky);
  // Nothing that casts a shadow moves: they are drawn once for each time of day.
  renderer.shadowMap.autoUpdate = false;

  const buffer = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, depthTexture: new THREE.DepthTexture(1, 1) });
  const composer = new EffectComposer(renderer, buffer);
  composer.addPass(new RenderPass(scene, camera));
  const shafts = new ShaftPass(camera);
  composer.addPass(shafts);
  const lens = new LensPass(camera, () => shafts.depth!);
  composer.addPass(lens);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.7, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new GradePass();
  composer.addPass(grade);
  const cinema = cinemaControls(phone);
  const liveFocus = new LiveFocus();

  const surroundings = new THREE.PMREMGenerator(renderer);
  let around: THREE.WebGLRenderTarget | null = null;
  const showTime = (id: TimeId) => {
    const mood = TIMES[id];
    setMood(mood);
    backdrop.setMood(mood);
    motes.setMood(mood);
    nearLeaves.setMood(mood);
    shafts.setMood(mood);
    renderer.toneMappingExposure = mood.exposure;
    grade.setMood(mood);
    sun.color.set(mood.sunColour);
    sun.intensity = mood.sunPower;
    sun.position.copy(shared.uSunDir.value).multiplyScalar(22).add(sun.target.position);
    bounce.color.set(mood.bounce[0]);
    bounce.intensity = mood.bounce[1];
    sky.color.set(mood.sky[0]);
    sky.groundColor.set(mood.sky[1]);
    sky.intensity = mood.sky[2];
    // Light from all around is the far forest itself.
    const before = around;
    around = surroundings.fromScene(backdrop.surroundings, 0.03);
    scene.environment = around.texture;
    scene.environmentIntensity = mood.ambient;
    before?.dispose();
    renderer.shadowMap.needsUpdate = true;
    for (const other of TIME_ORDER) timeButtons[other].setAttribute('aria-pressed', String(other === id));
  };
  let time = timeFrom(new URLSearchParams(window.location.search).get('time')) ?? savedTime() ?? 'day';
  const timeButtons = {} as Record<TimeId, HTMLButtonElement>;
  let fading = 0;
  for (const id of TIME_ORDER) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = TIMES[id].label;
    button.addEventListener('click', () => {
      if (id === time) return;
      time = id;
      try {
        window.localStorage.setItem(TIME_KEY, id);
      } catch {
        // Private mode: works all the same, it is just not remembered.
      }
      // The light changes while the picture is dark for a moment.
      view.classList.add('changing');
      window.clearTimeout(fading);
      fading = window.setTimeout(() => {
        showTime(id);
        view.classList.remove('changing');
      }, 320);
    });
    timeButtons[id] = button;
    byId('times').appendChild(button);
  }
  showTime(time);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.06;
  controls.rotateSpeed = 0.55;
  controls.minDistance = 0.6;
  controls.maxDistance = 14;
  controls.maxPolarAngle = Math.PI * 0.985;

  const home = { position: new THREE.Vector3(...HOME.position), target: new THREE.Vector3(...HOME.target) };
  camera.position.copy(home.position);
  controls.target.copy(home.target);
  controls.update();

  /** Lowered step by step on machines that cannot keep up. */
  let detail = 1;
  let recording = false;
  const resize = () => {
    if (recording) return;
    sizeTo(Math.max(1, view.clientWidth), Math.max(1, view.clientHeight), Math.min(window.devicePixelRatio, phone ? 1.75 : 2) * detail);
  };
  const sizeTo = (width: number, height: number, pixelRatio: number) => {
    renderer.setPixelRatio(pixelRatio);
    renderer.setSize(width, height, false);
    composer.setPixelRatio(pixelRatio);
    composer.setSize(width, height);
    // Always worked out at one height, so that light bleeds as far in a large film as on a phone.
    bloom.setSize((900 * width) / height, 900);
    camera.aspect = width / height;
    camera.fov = fovFor(camera.aspect);
    camera.updateProjectionMatrix();
    const tall = Math.tan((camera.fov * Math.PI) / 360) / Math.tan((HOME.fov * Math.PI) / 360);
    nearLeaves.layout(camera.aspect, tall);
  };
  new ResizeObserver(resize).observe(view);
  resize();

  // #x,y,z,tx,ty,tz opens the page at another place.
  const place = window.location.hash.slice(1).split(',').map(Number);
  if (place.length === 6 && place.every(Number.isFinite)) {
    camera.position.set(place[0], place[1], place[2]);
    controls.target.set(place[3], place[4], place[5]);
  }

  // Back to the opening view: glides, and any touch of the picture takes over.
  let returning = false;
  const grab = () => {
    returning = false;
    stage.onGrab?.();
  };
  byId('reset').addEventListener('click', () => {
    grab();
    returning = true;
  });
  controls.addEventListener('start', () => {
    grab();
    hint.classList.add('gone');
  });

  const held = new Set<string>();
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLElement && e.target.closest('input, select, textarea')) return;
    if (e.ctrlKey || e.metaKey || e.altKey || !/^(Key[WASD]|Shift(Left|Right))$/.test(e.code)) return;
    held.add(e.code);
    if (e.code.startsWith('Key')) {
      grab();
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

  /** How far the point looked at has been raised so that one can look up from the ground. */
  let lift = 0;
  const keepInside = () => {
    const p = camera.position;
    // Turning the view up would push the eye into the ground. Raise the whole orbit instead, and
    // let it down again as the view comes back.
    const floor = keepInForest([p.x, -100, p.z])[1];
    const shift = Math.max(-lift, floor - p.y);
    if (shift !== 0 && (shift > 0 || lift > 0)) {
      lift += shift;
      p.y += shift;
      controls.target.y += shift;
    }
    const q = keepInForest([p.x, p.y, p.z]);
    if (q[0] !== p.x || q[1] !== p.y || q[2] !== p.z) {
      p.set(...q);
      camera.lookAt(controls.target);
    }
  };

  /** The moment of a camera film that is on show instead of the visitor's own view. */
  let moment: Moment | null = null;
  const stage: Stage = {
    canvas: renderer.domElement,
    pose: () => ({ position: camera.position.toArray(), target: controls.target.toArray(), fov: camera.fov }),
    show: (next) => {
      if (next) {
        const { position, target, up, fov } = next.camera;
        camera.position.set(...position);
        controls.target.set(...target);
        camera.up.set(...up);
        camera.lookAt(controls.target);
        camera.fov = fov;
        // The film's own clock: wind, leaves and light are the same each time it runs.
        shared.uTime.value = FILM_CLOCK + next.time;
        returning = false;
        lift = 0;
      } else if (moment) {
        camera.up.set(0, 1, 0);
        camera.fov = fovFor(camera.aspect);
        liveFocus.reset();
      }
      camera.updateProjectionMatrix();
      moment = next;
    },
    readFocus: (eye, target) => readFocus(eye, target, forest.pillars, cinema.focus === 'center'),
    shape: (aspect) => {
      view.classList.toggle('framed', aspect !== null);
      view.style.setProperty('--aspect', String(aspect ?? 1));
    },
    onFrame: null,
    onGrab: null,
    onLens: null,
    beginRecording: (size) => {
      recording = true;
      const { width, height } = size(renderer.capabilities.maxTextureSize);
      sizeTo(width, height, 1);
    },
    draw: () => draw(0),
    endRecording: () => {
      recording = false;
      last = performance.now();
      resize();
    },
  };
  cinema.onChange = () => stage.onLens?.();

  const draw = (dt: number) => {
    const p = camera.position;
    nearLeaves.update(p, shared.uTime.value);
    const on = cinema.enabled;
    lens.enabled = on && cinema.blur > 0.005;
    if (lens.enabled) {
      const live = () => stage.readFocus(p.toArray(), controls.target.toArray());
      lens.set(cinema.blur, moment ? moment.focus : liveFocus.update(dt, live));
    }
    bloom.strength = TIMES[time].bloom + (on ? cinema.glow * 0.3 : 0);
    bloom.threshold = on ? 1 - cinema.glow * 0.1 : 1;
    grade.enabled = on;
    grade.set(cinema.grain, shared.uTime.value, renderer.domElement.height);
    composer.render();
  };

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  let last = performance.now();
  const frame = (now: number) => {
    if (recording) return;
    frames++;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    stage.onFrame?.(Math.min(0.25, Math.max(0, (now - last) / 1000)));
    last = now;
    if (!moment) {
      shared.uTime.value += dt * (calm.matches ? 0.15 : 1);
      if (returning) {
        lift = 0;
        const k = calm.matches ? 1 : 1 - Math.exp(-4 * dt);
        camera.position.lerp(home.position, k);
        controls.target.lerp(home.target, k);
        returning = camera.position.distanceTo(home.position) + controls.target.distanceTo(home.target) > 0.002;
      } else {
        walk(dt);
      }
      controls.update();
      keepInside();
    }
    draw(dt);
  };
  renderer.setAnimationLoop(frame);

  // Too slow for two seconds in a row: fewer pixels. Never raised again, so it cannot flicker.
  let frames = 0;
  window.setInterval(() => {
    const fps = frames / 2;
    frames = 0;
    if (recording || document.hidden || fps === 0 || fps > 32 || detail < 0.6) return;
    detail *= 0.82;
    resize();
  }, 2000);

  byId('save').addEventListener('click', () => {
    // Drawn again right here, in full detail even where the moving picture has less.
    const moving = detail;
    detail = 1;
    resize();
    draw(0);
    detail = moving;
    renderer.domElement.toBlob((blob) => {
      resize();
      if (!blob) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `kofune-shrine-${time}.png`;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    }, 'image/png');
  });

  // The film studio is a large part of its own: only loaded when it is wanted.
  const filmButton = byId<HTMLButtonElement>('film');
  let closeFilm: (() => void) | null = null;
  const toggleFilm = async () => {
    if (closeFilm) {
      closeFilm();
      closeFilm = null;
      document.body.classList.remove('film');
    } else {
      filmButton.disabled = true;
      try {
        const { openFilmStudio } = await import('./FilmStudio');
        document.body.classList.add('film');
        closeFilm = openFilmStudio(byId('studio'), stage, () => void toggleFilm());
        hint.classList.add('gone');
      } catch (error) {
        console.error(error);
        hint.textContent = 'カメラ動画を読み込めませんでした。ページを開き直してください。';
        hint.classList.remove('gone');
      }
      filmButton.disabled = false;
    }
    filmButton.setAttribute('aria-pressed', String(closeFilm !== null));
  };
  filmButton.addEventListener('click', () => void toggleFilm());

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
