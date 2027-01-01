import * as THREE from 'three';
import { Backdrop, NearLeaves, buildMotes } from './atmosphere';
import { EFFECTS_START, effectUniforms, effectsFrom, type Effects } from './effects';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { buildForest } from './forest';
import { HOME, fovFor } from './layout';
import { readFocus } from './focus';
import { CINEMA_START, cinemaFrom } from './cinema';
import { GradePass, LensPass } from './lens';
import { lookFrom } from './look';
import { setMood, shared } from './materials';
import { MistPass } from './mist';
import type { Moment, Stage } from './stage';
import { LiveFocus } from '../studio/cinemaFocus';
import type { CinemaCamera } from '../studio/cinematic';
import { leafAtlas } from './paint';
import { ShaftPass } from './shafts';
import { Steering, bindTouchControls } from './steering';
import { SurfaceBaker } from './surfaces';
import { TIMES, TIME_ORDER, timeFrom, type TimeId } from './times';

/** The shrine deep in the mountains of Kofune: a page of its own, apart from the classroom. */

const byId = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const view = byId('view');
const hint = byId('hint');

/** Films start this far on the wind's clock, right as a gust comes up (see WIND in materials.ts). */
const FILM_CLOCK = 96;

const CINEMA_KEY = 'kofune-shrine-cinema';

const closers: Array<() => void> = [];

/** Opens and closes a panel with its button; Escape closes it too. */
function panelButton(button: HTMLElement, panel: HTMLElement): void {
  const open = (on: boolean) => {
    // One at a time.
    if (on) {
      for (const close of closers) close();
      hint.classList.add('gone');
    }
    panel.hidden = !on;
    button.setAttribute('aria-expanded', String(on));
  };
  closers.push(() => open(false));
  button.addEventListener('click', () => open(panel.hidden === true));
  window.addEventListener('keydown', (e) => e.key === 'Escape' && open(false));
}

/** The cinema camera's switch and sliders. Off at first on phones, where it costs too much. */
function cinemaControls(phone: boolean, onChange: () => void): { cinema: CinemaCamera; set: (change: Partial<CinemaCamera>) => void } {
  const start = { ...CINEMA_START, enabled: !phone };
  let saved: unknown = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(CINEMA_KEY) ?? 'null');
  } catch {
    // Unreadable: starts afresh.
  }
  const cinema = cinemaFrom(saved, start);
  const panel = byId('cinema-panel');
  panelButton(byId('cinema'), panel);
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
  const set = (change: Partial<CinemaCamera>) => {
    Object.assign(cinema, change);
    show();
    onChange();
    try {
      window.localStorage.setItem(CINEMA_KEY, JSON.stringify(cinema));
    } catch {
      // Works all the same, it is just not remembered.
    }
  };
  panel.addEventListener('input', (e) => {
    const field = e.target as HTMLInputElement;
    set(field.name === 'focus' ? { focus: field.checked ? 'center' : 'auto' } : { [field.name]: field.type === 'checkbox' ? field.checked : Number(field.value) / 100 });
  });
  show();
  return { cinema, set };
}

const EFFECTS_KEY = 'kofune-shrine-effects';

/** The switches under 「演出」. */
function effectSwitches(phone: boolean, onChange: (effects: Effects) => void): { effects: Effects; set: (change: Partial<Effects>) => void } {
  let saved: unknown = null;
  try {
    saved = JSON.parse(window.localStorage.getItem(EFFECTS_KEY) ?? 'null');
  } catch {
    // Unreadable: starts afresh.
  }
  // Mist costs the most: phones start without it.
  const effects = effectsFrom(saved, { ...EFFECTS_START, mist: !phone });
  const panel = byId('effects-panel');
  panelButton(byId('effects'), panel);
  const fields = [...panel.querySelectorAll('input')];
  const show = () => {
    for (const field of fields) {
      const key = field.name as keyof Effects;
      const value = effects[key];
      if (typeof value === 'number') {
        field.value = String(Math.round(value * 100));
        field.nextElementSibling!.textContent = `${field.value}%`;
      } else field.checked = value;
      // These belong to the switch above them.
      if (key === 'drops') field.disabled = !effects.rain;
      if (key === 'mistiness') field.disabled = !effects.mist;
      if (key === 'blueness') field.disabled = !effects.blue;
    }
  };
  const set = (change: Partial<Effects>) => {
    Object.assign(effects, change);
    show();
    onChange(effects);
    try {
      window.localStorage.setItem(EFFECTS_KEY, JSON.stringify(effects));
    } catch {
      // Works all the same, it is just not remembered.
    }
  };
  panel.addEventListener('input', (e) => {
    const field = e.target as HTMLInputElement;
    set({ [field.name]: field.type === 'checkbox' ? field.checked : Number(field.value) / 100 });
  });
  show();
  return { effects, set };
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
  const mist = new MistPass(camera);
  composer.addPass(mist);
  const shafts = new ShaftPass(camera);
  composer.addPass(shafts);
  const lens = new LensPass(camera, () => shafts.depth!);
  composer.addPass(lens);
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.28, 0.7, 1.0);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const grade = new GradePass();
  composer.addPass(grade);
  const { cinema, set: setCinema } = cinemaControls(phone, () => {
    stage.onLens?.();
    stage.onLook?.();
  });
  const liveFocus = new LiveFocus();

  const surroundings = new THREE.PMREMGenerator(renderer);
  let around: THREE.WebGLRenderTarget | null = null;
  let lanternShadows: boolean | null = null;
  const showEffects = (effects: Effects) => {
    forest.lanterns.visible = effects.lanterns;
    effectUniforms.uLampPower.value = effects.lanterns ? TIMES[time].lamps : 0;
    mist.enabled = effects.mist && effects.mistiness > 0;
    mist.setThickness(effects.mistiness);
    effectUniforms.uClouds.value = Number(effects.clouds);
    forest.drips.visible = effects.rain && effects.drops;
    effectUniforms.uWet.value = Number(effects.rain);
    effectUniforms.uBlue.value = effects.blue ? effects.blueness * TIMES[time].blue : 0;
    // Lanterns cast shadows.
    if (lanternShadows !== effects.lanterns) renderer.shadowMap.needsUpdate = true;
    lanternShadows = effects.lanterns;
  };
  const { effects, set: setEffects } = effectSwitches(phone, (next) => {
    showEffects(next);
    stage.onLook?.();
  });
  const showTime = (id: TimeId) => {
    const mood = TIMES[id];
    setMood(mood);
    backdrop.setMood(mood);
    motes.setMood(mood);
    nearLeaves.setMood(mood);
    shafts.setMood(mood);
    mist.setMood(mood);
    effectUniforms.uLampPower.value = effects.lanterns ? mood.lamps : 0;
    effectUniforms.uBlue.value = effects.blue ? effects.blueness * mood.blue : 0;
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
    // Clouds pass over it, so it is taken without them.
    const clouds = effectUniforms.uClouds.value;
    const blue = effectUniforms.uBlue.value;
    effectUniforms.uClouds.value = effectUniforms.uBlue.value = 0;
    around = surroundings.fromScene(backdrop.surroundings, 0.03);
    effectUniforms.uClouds.value = clouds;
    effectUniforms.uBlue.value = blue;
    scene.environment = around.texture;
    scene.environmentIntensity = mood.ambient;
    before?.dispose();
    renderer.shadowMap.needsUpdate = true;
    for (const other of TIME_ORDER) timeButtons[other].setAttribute('aria-pressed', String(other === id));
  };
  let time = timeFrom(new URLSearchParams(window.location.search).get('time')) ?? savedTime() ?? 'day';
  const setTime = (id: TimeId) => {
    time = id;
    try {
      window.localStorage.setItem(TIME_KEY, id);
    } catch {
      // Private mode: works all the same, it is just not remembered.
    }
  };
  const timeButtons = {} as Record<TimeId, HTMLButtonElement>;
  let fading = 0;
  for (const id of TIME_ORDER) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = TIMES[id].label;
    button.addEventListener('click', () => {
      if (id === time) return;
      setTime(id);
      stage.onLook?.();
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
  showEffects(effects);

  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const steering = new Steering(renderer.domElement, camera, forest.pillars, () => calm.matches);
  bindTouchControls(steering, byId('stick'), byId('up'), byId('down'));
  const home = { position: new THREE.Vector3(...HOME.position), target: new THREE.Vector3(...HOME.target) };
  steering.place(home.position, home.target);
  steering.apply();
  const ahead = new THREE.Vector3();
  /** Zoomed by the visitor, as a lens would. */
  const setFov = () => {
    camera.fov = (Math.atan(Math.tan((fovFor(camera.aspect) * Math.PI) / 360) / steering.zoom) * 360) / Math.PI;
    camera.updateProjectionMatrix();
  };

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
    setFov();
    const tall = Math.tan((fovFor(camera.aspect) * Math.PI) / 360) / Math.tan((HOME.fov * Math.PI) / 360);
    nearLeaves.layout(camera.aspect, tall);
  };
  new ResizeObserver(resize).observe(view);
  resize();

  // #x,y,z,tx,ty,tz opens the page at another place.
  const place = window.location.hash.slice(1).split(',').map(Number);
  if (place.length === 6 && place.every(Number.isFinite)) {
    steering.place(new THREE.Vector3(...place.slice(0, 3)), new THREE.Vector3(...place.slice(3)));
  }

  // Any touch of the picture takes over from what is on show.
  steering.onGrab = () => {
    hint.classList.add('gone');
    stage.onGrab?.();
  };
  byId('reset').addEventListener('click', () => {
    steering.grab();
    steering.glideTo(home.position, home.target);
  });
  const flyButton = byId('fly');
  flyButton.addEventListener('click', () => {
    steering.grab();
    steering.setFlying(!steering.flying);
  });
  steering.onChange = () => flyButton.setAttribute('aria-pressed', String(steering.flying));
  steering.onChange();
  document.addEventListener('pointerlockchange', () => {
    hint.textContent = steering.locked ? 'マウスを動かして見回す（Esc で解除）' : '';
    hint.classList.toggle('gone', !steering.locked);
    if (steering.locked) window.setTimeout(() => hint.classList.add('gone'), 3000);
  });

  /** The moment of a camera film that is on show instead of the visitor's own view. */
  let moment: Moment | null = null;
  const stage: Stage = {
    canvas: renderer.domElement,
    pose: () => {
      // What is looked at is what stands in the middle, so that a film can circle around it.
      const position = camera.position.toArray();
      camera.getWorldDirection(ahead);
      const { distance } = readFocus(position, ahead.clone().add(camera.position).toArray(), forest.pillars, true);
      return { position, target: ahead.multiplyScalar(distance).add(camera.position).toArray(), fov: camera.fov };
    },
    show: (next) => {
      if (next) {
        const { position, target, up, fov } = next.camera;
        camera.position.set(...position);
        camera.up.set(...up);
        camera.lookAt(...target);
        camera.fov = fov;
        // The film's own clock: wind, leaves and light are the same each time it runs.
        shared.uTime.value = FILM_CLOCK + next.time;
      } else if (moment) {
        steering.place(camera.position, camera.getWorldDirection(ahead).add(camera.position));
        steering.apply();
        setFov();
        liveFocus.reset();
      }
      camera.updateProjectionMatrix();
      const sky = next?.sky;
      effectUniforms.uSky.value.set(sky ? 1 : 0, sky?.from ?? 0, sky?.to ?? 0, sky?.progress ?? 0);
      moment = next;
    },
    readFocus: (eye, target) => readFocus(eye, target, forest.pillars, cinema.focus === 'center'),
    shape: (aspect) => {
      view.classList.toggle('framed', aspect !== null);
      view.style.setProperty('--aspect', String(aspect ?? 1));
    },
    look: () => lookFrom({ time, effects, cinema })!,
    setLook: (look) => {
      if (look.time !== time) {
        // At once, so that a recording started right after has the right light.
        window.clearTimeout(fading);
        view.classList.remove('changing');
        setTime(look.time);
        showTime(time);
      }
      setEffects(look.effects);
      setCinema(look.cinema);
    },
    onLook: null,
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

  const draw = (dt: number) => {
    const p = camera.position;
    nearLeaves.update(p, shared.uTime.value);
    const on = cinema.enabled;
    lens.enabled = on && cinema.blur > 0.005;
    if (lens.enabled) {
      const live = () => stage.readFocus(p.toArray(), camera.getWorldDirection(ahead).add(p).toArray());
      lens.set(cinema.blur, moment ? moment.focus : liveFocus.update(dt, live));
    }
    bloom.strength = TIMES[time].bloom + (on ? cinema.glow * 0.3 : 0);
    bloom.threshold = on ? 1 - cinema.glow * 0.1 : 1;
    grade.enabled = on;
    grade.set(cinema.grain, shared.uTime.value, renderer.domElement.height);
    composer.render();
  };

  let last = performance.now();
  const frame = (now: number) => {
    if (recording) return;
    frames++;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
    stage.onFrame?.(Math.min(0.25, Math.max(0, (now - last) / 1000)));
    last = now;
    if (!moment) {
      shared.uTime.value += dt * (calm.matches ? 0.15 : 1);
      steering.update(dt);
      steering.apply();
      setFov();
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

  const touch = window.matchMedia('(pointer: coarse)').matches;
  panelButton(byId('help'), byId('help-panel'));
  hint.textContent = touch
    ? 'スティックで移動・指でなぞって見回す・ダブルタップで近づく'
    : 'W A S D で移動・ドラッグで見回す・ダブルクリックで近づく（くわしくは「操作方法」）';
  window.setTimeout(() => hint.classList.add('gone'), 9000);
}

try {
  start();
} catch (error) {
  console.error(error);
  hint.textContent = '3D表示を始められませんでした。ブラウザのWebGL（ハードウェア アクセラレーション）が有効か確かめてください。';
}
