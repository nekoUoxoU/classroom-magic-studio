import * as THREE from 'three';
import { HOME, keepInForest, surfaceHeight, type Vec3 } from './layout';
import { readFocus, type Pillar } from './focus';

/**
 * Moves the visitor: on foot, at eye height over the ground, or flying. Keys, mouse, touch and the
 * buttons on a phone all end up here.
 */
const WALK = 1.5;
const FLY = 2.4;
const FASTER = 2.6;
const LOOK_LIMIT = 1.5;
const ZOOM = { min: 0.8, max: 4 };

const KEYS: Record<string, 'ahead' | 'back' | 'left' | 'right' | 'up' | 'down' | 'fast'> = {
  KeyW: 'ahead', ArrowUp: 'ahead', KeyS: 'back', ArrowDown: 'back', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  KeyE: 'up', KeyQ: 'down', ShiftLeft: 'fast', ShiftRight: 'fast',
};

/** The steps' height without their edges, so that walking up does not jolt. */
export function smoothGround(x: number, z: number): number {
  let sum = 0;
  for (let i = -3; i <= 3; i++) sum += surfaceHeight(x, z + i * 0.14);
  return sum / 7;
}

/** The opening view is that of someone who stands there. */
export const EYE_HEIGHT = HOME.position[1] - smoothGround(HOME.position[0], HOME.position[2]);

/** Out of trunks and the shrine: one walks around them. */
export function clearOf(x: number, z: number, y: number, pillars: Pillar[]): [number, number] {
  for (const { base, through, radius } of pillars) {
    const k = (y - base[1]) / (through[1] - base[1]);
    const dx = x - base[0] - (through[0] - base[0]) * k;
    const dz = z - base[2] - (through[2] - base[2]) * k;
    const d = Math.hypot(dx, dz);
    const room = radius + 0.25;
    if (d < room && d > 1e-6) {
      x += (dx / d) * (room - d);
      z += (dz / d) * (room - d);
    }
  }
  if (y < 2 && Math.abs(x) < 1.15 && z > -1.15 && z < 0.95) {
    // Out through the nearest side.
    const out: Array<[number, number, number]> = [[1.15 - Math.abs(x), Math.sign(x || 1) * 1.15, z], [0.95 - z, x, 0.95], [z + 1.15, x, -1.15]];
    [, x, z] = out.reduce((a, b) => (b[0] < a[0] ? b : a));
  }
  return [x, z];
}

export class Steering {
  /** Something the visitor did moved the view. */
  onGrab: (() => void) | null = null;
  onChange: (() => void) | null = null;
  readonly position = new THREE.Vector3();
  flying = false;
  zoom = 1;
  private yaw = 0;
  private pitch = 0;
  private readonly held = new Set<string>();
  private readonly velocity = new THREE.Vector3();
  private readonly wanted = new THREE.Vector3();
  private readonly stick = { x: 0, y: 0 };
  private lift = 0;
  /** Height still to go after turning the wheel (m). */
  private climb = 0;
  private wantedZoom = 1;
  private glide: { position: THREE.Vector3; yaw?: number; pitch?: number } | null = null;

  constructor(private readonly element: HTMLElement, private readonly camera: THREE.PerspectiveCamera, private readonly pillars: Pillar[], private readonly calm: () => boolean) {
    this.listenToKeys();
    this.listenToPointers();
    element.addEventListener('contextmenu', (e) => e.preventDefault());
    element.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.grab();
        const turn = THREE.MathUtils.clamp(e.deltaY * (e.deltaMode === 1 ? 33 : 1), -150, 150);
        if (this.flying) this.climb = THREE.MathUtils.clamp(this.climb - turn * 0.004, -3, 3);
        else this.zoomTo(this.wantedZoom * Math.exp(-turn * 0.0016));
      },
      { passive: false },
    );
  }

  get locked(): boolean {
    return document.pointerLockElement === this.element;
  }

  grab(): void {
    this.glide = null;
    this.onGrab?.();
  }

  setFlying(flying: boolean): void {
    if (this.flying === flying) return;
    this.flying = flying;
    this.climb = 0;
    this.wantedZoom = 1;
    this.onChange?.();
  }

  private zoomTo(zoom: number): void {
    this.wantedZoom = THREE.MathUtils.clamp(zoom, ZOOM.min, ZOOM.max);
  }

  private static angles(from: THREE.Vector3, to: THREE.Vector3): [number, number] {
    const d = to.clone().sub(from);
    return [Math.atan2(-d.x, -d.z), THREE.MathUtils.clamp(Math.atan2(d.y, Math.hypot(d.x, d.z)), -LOOK_LIMIT, LOOK_LIMIT)];
  }

  /** Stands at `position` and looks at `target`, at once. */
  place(position: THREE.Vector3, target: THREE.Vector3): void {
    this.position.copy(position);
    [this.yaw, this.pitch] = Steering.angles(position, target);
    this.velocity.set(0, 0, 0);
    this.glide = null;
    this.climb = 0;
    this.zoom = this.wantedZoom = 1;
    // High above the ground one can only be flying.
    const height = position.y - smoothGround(position.x, position.z);
    this.setFlying(height < EYE_HEIGHT - 0.35 || height > EYE_HEIGHT + 0.35);
  }

  /** Goes back to a view, gliding. */
  glideTo(position: THREE.Vector3, target: THREE.Vector3): void {
    const [yaw, pitch] = Steering.angles(position, target);
    this.setFlying(false);
    this.zoomTo(1);
    this.glide = { position: position.clone(), yaw, pitch };
  }

  direction(out = new THREE.Vector3()): THREE.Vector3 {
    const c = Math.cos(this.pitch);
    return out.set(-Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c);
  }

  /** Turns by so many pixels of the picture. */
  private look(dx: number, dy: number, speed: number): void {
    this.grab();
    const perPixel = ((this.camera.fov * Math.PI) / 180 / Math.max(1, this.element.clientHeight)) * speed;
    this.yaw += dx * perPixel;
    this.pitch = THREE.MathUtils.clamp(this.pitch + dy * perPixel, -LOOK_LIMIT, LOOK_LIMIT);
  }

  private listenToKeys(): void {
    window.addEventListener('keydown', (e) => {
      const act = KEYS[e.code];
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
      if (e.target instanceof HTMLElement && e.target.closest('input, select, textarea, [role=slider]')) return;
      if (e.code === 'KeyF' && !e.repeat) this.setFlying(!this.flying);
      if (!act) return;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      this.held.add(e.code);
      if (act !== 'fast' && (this.flying || (act !== 'up' && act !== 'down'))) this.grab();
    });
    window.addEventListener('keyup', (e) => this.held.delete(e.code));
    window.addEventListener('blur', () => this.held.clear());
  }

  private listenToPointers(): void {
    const { element } = this;
    const fingers = new Map<number, { x: number; y: number }>();
    let spread = 0;
    let moved = 0;
    let lastTap = { at: -1e9, x: 0, y: 0 };
    const apart = () => {
      const [a, b] = [...fingers.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    element.addEventListener('pointerdown', (e) => {
      element.focus({ preventScroll: true });
      if (e.button === 2 && e.pointerType === 'mouse') {
        // Not every browser returns a promise here.
        if (this.locked) document.exitPointerLock();
        else void Promise.resolve(element.requestPointerLock()).catch(() => {});
        return;
      }
      if (e.button !== 0 || this.locked) return;
      element.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 1) moved = 0;
      if (fingers.size === 2) spread = apart();
    });
    element.addEventListener('pointermove', (e) => {
      if (this.locked) {
        // Some browsers report a jump now and then.
        if (Math.abs(e.movementX) < 300 && Math.abs(e.movementY) < 300) this.look(-e.movementX, -e.movementY, 1.1);
        return;
      }
      const from = fingers.get(e.pointerId);
      if (!from) return;
      const [dx, dy] = [e.clientX - from.x, e.clientY - from.y];
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      moved += Math.hypot(dx, dy);
      if (fingers.size === 1) {
        // The picture follows the hand.
        if (moved > 3) this.look(dx, dy, e.pointerType === 'mouse' ? 1 : 1.3);
      } else if (fingers.size === 2) {
        const now = apart();
        if (spread > 0) {
          this.grab();
          this.zoomTo((this.wantedZoom * now) / spread);
        }
        spread = now;
      }
    });
    const end = (e: PointerEvent) => {
      if (!fingers.delete(e.pointerId) || e.type === 'pointercancel' || moved > 8 || fingers.size > 0) return;
      const near = Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 28;
      if (near && e.timeStamp - lastTap.at < 400) {
        lastTap.at = -1e9;
        this.approach(e.clientX, e.clientY);
      } else lastTap = { at: e.timeStamp, x: e.clientX, y: e.clientY };
    };
    element.addEventListener('pointerup', end);
    element.addEventListener('pointercancel', end);
    // Without a pointer to aim with, it is the middle of the picture.
    element.addEventListener('dblclick', () => {
      if (!this.locked) return;
      const box = element.getBoundingClientRect();
      this.approach(box.left + box.width / 2, box.top + box.height / 2);
    });
  }

  /** Double click: goes up to what shows there, and stops a little before it. */
  private approach(clientX: number, clientY: number): void {
    this.grab();
    const box = this.element.getBoundingClientRect();
    const ray = new THREE.Vector3(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2, 0.5)
      .unproject(this.camera)
      .sub(this.camera.position)
      .normalize();
    const eye = this.camera.position;
    const { distance } = readFocus(eye.toArray(), eye.clone().add(ray).toArray(), this.pillars, true);
    const way = Math.max(0, Math.min(distance, 8) - 1.4);
    this.glide = { position: eye.clone().addScaledVector(ray, way) };
  }

  /** The stick on a phone, each way -1..1. */
  setStick(x: number, y: number): void {
    this.stick.x = x;
    this.stick.y = y;
    if (x || y) this.grab();
  }

  /** The 上 / 下 buttons: they lift off when one is still walking. */
  setLift(way: number): void {
    this.lift = way;
    if (way === 0) return;
    this.setFlying(true);
    this.grab();
  }

  private pull(act: (typeof KEYS)[string]): number {
    for (const code of this.held) if (KEYS[code] === act) return 1;
    return 0;
  }

  update(dt: number): void {
    const side = THREE.MathUtils.clamp(this.pull('right') - this.pull('left') + this.stick.x, -1, 1);
    const ahead = THREE.MathUtils.clamp(this.pull('ahead') - this.pull('back') + this.stick.y, -1, 1);
    const up = this.flying ? THREE.MathUtils.clamp(this.pull('up') - this.pull('down') + this.lift, -1, 1) : 0;
    const speed = (this.flying ? FLY : WALK) * (this.pull('fast') ? FASTER : 1);
    const [s, c] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    this.wanted.set(c * side - s * ahead, 0, -s * side - c * ahead);
    if (this.wanted.lengthSq() > 1) this.wanted.normalize();
    this.wanted.y = up * 0.7;
    this.wanted.multiplyScalar(speed);
    this.velocity.lerp(this.wanted, 1 - Math.exp(-8 * dt));

    const p = this.position;
    const before = p.clone();
    p.addScaledVector(this.velocity, dt);
    const risen = this.climb * (1 - Math.exp(-7 * dt));
    this.climb -= risen;
    p.y += risen;
    if (this.glide) {
      const k = this.calm() ? 1 : 1 - Math.exp(-3.2 * dt);
      const { position, yaw, pitch } = this.glide;
      p.lerp(position, k);
      if (yaw !== undefined && pitch !== undefined) {
        this.yaw += Math.atan2(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw)) * k;
        this.pitch += (pitch - this.pitch) * k;
      }
      const turn = yaw === undefined ? 0 : Math.hypot(Math.sin(yaw - this.yaw), Math.cos(yaw - this.yaw) - 1, (pitch ?? 0) - this.pitch);
      const left = Math.hypot(position.x - p.x, position.z - p.z, this.flying ? position.y - p.y : 0, turn);
      if (left < 0.01 || (yaw === undefined && before.distanceTo(p) < 1e-4)) this.glide = null;
    }
    [p.x, p.z] = clearOf(p.x, p.z, p.y, this.pillars);
    const [x, y, z] = keepInForest(p.toArray() as Vec3);
    if (this.flying) p.set(x, y, z);
    else p.set(x, before.y + (smoothGround(x, z) + EYE_HEIGHT - before.y) * (1 - Math.exp(-9 * dt)), z);
    this.zoom += (this.wantedZoom - this.zoom) * (1 - Math.exp(-10 * dt));
  }

  /** Puts the camera where the visitor's eye is. */
  apply(): void {
    this.camera.position.copy(this.position);
    this.camera.up.set(0, 1, 0);
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}

/** The stick and the 上 / 下 buttons on a phone. */
export function bindTouchControls(steering: Steering, stick: HTMLElement, up: HTMLElement, down: HTMLElement): void {
  const knob = stick.firstElementChild as HTMLElement;
  let finger: number | null = null;
  const tilt = (x: number, y: number) => {
    steering.setStick(x, -y);
    const reach = stick.clientWidth * 0.32;
    knob.style.translate = `${x * reach}px ${y * reach}px`;
  };
  const follow = (e: PointerEvent) => {
    if (e.pointerId !== finger) return;
    const box = stick.getBoundingClientRect();
    const x = (e.clientX - box.left) / box.width - 0.5;
    const y = (e.clientY - box.top) / box.height - 0.5;
    const k = 1 / Math.max(0.32, Math.hypot(x, y));
    // A little room in the middle where nothing moves.
    if (Math.hypot(x, y) < 0.05) tilt(0, 0);
    else tilt(x * k, y * k);
  };
  stick.addEventListener('pointerdown', (e) => {
    if (finger !== null) return;
    finger = e.pointerId;
    stick.setPointerCapture(e.pointerId);
    follow(e);
  });
  stick.addEventListener('pointermove', follow);
  const release = (e: PointerEvent) => {
    if (e.pointerId !== finger) return;
    finger = null;
    tilt(0, 0);
  };
  stick.addEventListener('pointerup', release);
  stick.addEventListener('pointercancel', release);
  for (const [button, way] of [[up, 1], [down, -1]] as const) {
    button.addEventListener('pointerdown', (e) => {
      button.setPointerCapture(e.pointerId);
      steering.setLift(way);
    });
    for (const type of ['pointerup', 'pointercancel']) button.addEventListener(type, () => steering.setLift(0));
  }
  for (const element of [stick, up, down]) element.addEventListener('contextmenu', (e) => e.preventDefault());
}
