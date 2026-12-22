import * as THREE from 'three';
import {
  LOOK_CLICK_SLOP_PX,
  MOVE_KEYS,
  anglesFromDirection,
  applyLookDelta,
  directionFromAngles,
  lookTargetDistance,
  walkVelocity,
  type LookAngles,
  type MoveAction,
} from '../studio/mouseLook';
import type { StudioOrbitControls } from './StudioOrbitControls';

/**
 * First-person look for the mouse: a right click (without dragging) hides and locks the
 * cursor, then moving the mouse turns the camera. WASD / arrow keys walk, Q / E go down / up,
 * Shift is faster and the wheel moves along the view. Another right click or Esc leaves the
 * mode. A right drag stays the orbit controls' pan.
 *
 * While active the orbit controls are off; the orbit target is kept in front of the camera
 * so they carry on from the same view afterwards.
 */
const WHEEL_STEP = 0.2; // metres per notch
const WHEEL_NOTCH_PX = 100;
const MOVE_SMOOTHING = 12; // 1/s

export class MouseLook {
  active = false;
  private angles: LookAngles = { yaw: 0, polar: Math.PI / 2 };
  private targetDistance = 1;
  private readonly held = new Set<MoveAction>();
  private readonly velocity = new THREE.Vector3();
  private readonly wanted = new THREE.Vector3();
  /** Wheel movement (m) still to be played out. */
  private pendingDolly = 0;
  private press: { x: number; y: number; position: THREE.Vector3; target: THREE.Vector3 } | null =
    null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly controls: StudioOrbitControls,
    private readonly canvas: HTMLElement,
    /** Allowed area for the camera. */
    private readonly cameraBounds: THREE.Box3,
    /** Allowed area for the orbit target; grows when looking out from right by a wall. */
    private readonly targetBounds: THREE.Box3,
    private readonly onChange: (active: boolean) => void,
  ) {
    canvas.addEventListener('pointerdown', this.handlePointerDown);
    canvas.addEventListener('contextmenu', this.handleContextMenu);
    canvas.addEventListener('wheel', this.handleWheel, { passive: false });
    const doc = canvas.ownerDocument;
    doc.addEventListener('keydown', this.handleKeyDown);
    doc.addEventListener('keyup', this.handleKeyUp);
    doc.addEventListener('pointermove', this.handlePointerMove);
    doc.addEventListener('pointerup', this.handlePointerUp);
    doc.addEventListener('pointercancel', this.handlePointerCancel);
    doc.addEventListener('mousemove', this.handleMouseMove);
    doc.addEventListener('pointerlockchange', this.handleLockChange);
  }

  /** Moves the camera by the held keys and the wheel; call once per frame while active. */
  update(dt: number): void {
    const blend = 1 - Math.exp(-MOVE_SMOOTHING * dt);
    this.wanted.fromArray(walkVelocity(this.angles.yaw, this.held));
    this.velocity.lerp(this.wanted, blend);
    const dolly = this.pendingDolly * blend;
    this.pendingDolly -= dolly;
    if (this.velocity.lengthSq() < 1e-6 && Math.abs(dolly) < 1e-5) return;

    const { position } = this.camera;
    position.addScaledVector(this.velocity, dt);
    position.addScaledVector(this.wanted.fromArray(directionFromAngles(this.angles)), dolly);
    this.cameraBounds.clampPoint(position, position);
    this.aim();
  }

  /** Leaves the mode right away (e.g. before the camera is sent to a preset). */
  stop(): void {
    if (!this.active) return;
    this.active = false;
    this.controls.enabled = true;
    const doc = this.canvas.ownerDocument;
    if (doc.pointerLockElement === this.canvas) doc.exitPointerLock();
    this.onChange(false);
  }

  dispose(): void {
    this.stop();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenu);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    const doc = this.canvas.ownerDocument;
    doc.removeEventListener('keydown', this.handleKeyDown);
    doc.removeEventListener('keyup', this.handleKeyUp);
    doc.removeEventListener('pointermove', this.handlePointerMove);
    doc.removeEventListener('pointerup', this.handlePointerUp);
    doc.removeEventListener('pointercancel', this.handlePointerCancel);
    doc.removeEventListener('mousemove', this.handleMouseMove);
    doc.removeEventListener('pointerlockchange', this.handleLockChange);
  }

  private start(): void {
    const { camera, controls } = this;
    // Drop leftover orbit / pan inertia so nothing moves the camera now or afterwards.
    const damping = controls.enableDamping;
    controls.enableDamping = false;
    controls.update();
    controls.enableDamping = damping;
    if (this.press) {
      // Undo the pixel or two of panning a slightly shaky click causes.
      camera.position.copy(this.press.position);
      controls.target.copy(this.press.target);
      this.press = null;
    }
    controls.enabled = false;
    const dir = controls.target.clone().sub(camera.position);
    this.targetDistance = dir.length();
    this.angles = anglesFromDirection([dir.x, dir.y, dir.z]);
    this.held.clear();
    this.velocity.set(0, 0, 0);
    this.pendingDolly = 0;
    // Keys must not reach a slider or button that still has the focus.
    (this.canvas.ownerDocument.activeElement as HTMLElement | null)?.blur?.();
    this.active = true;
    camera.lookAt(controls.target);
    this.onChange(true);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse' || e.button !== 2) return;
    if (this.active) {
      this.stop();
      return;
    }
    this.press = {
      x: e.clientX,
      y: e.clientY,
      position: this.camera.position.clone(),
      target: this.controls.target.clone(),
    };
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.press || this.active) return;
    if (Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > LOOK_CLICK_SLOP_PX) {
      this.press = null; // a pan drag
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button !== 2 || !this.press || this.active) return;
    // Refused e.g. within about a second after Esc; the user can simply click again.
    // Older browsers return undefined instead of a promise.
    const request = this.canvas.requestPointerLock() as Promise<void> | undefined;
    request?.catch(() => {
      this.press = null;
    });
  };

  private handlePointerCancel = (): void => {
    this.press = null;
  };

  private handleContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private handleLockChange = (): void => {
    if (this.canvas.ownerDocument.pointerLockElement === this.canvas) {
      if (!this.active) this.start();
    } else {
      this.stop();
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.active) return;
    this.angles = applyLookDelta(
      this.angles,
      e.movementX,
      e.movementY,
      this.camera.fov,
      Math.PI - this.controls.maxPolarAngle,
    );
    this.aim();
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    const action = MOVE_KEYS[e.code];
    if (!this.active || !action || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    this.held.add(action);
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    const action = MOVE_KEYS[e.code];
    if (action) this.held.delete(action);
  };

  private handleWheel = (e: WheelEvent): void => {
    if (!this.active) return;
    e.preventDefault();
    const notches = e.deltaMode === 0 ? e.deltaY / WHEEL_NOTCH_PX : e.deltaY / 3;
    this.pendingDolly -= THREE.MathUtils.clamp(notches, -3, 3) * WHEEL_STEP;
  };

  /** Points the camera along `angles` and keeps the orbit target in front of it. */
  private aim(): void {
    const { camera, controls, targetBounds } = this;
    const dir = directionFromAngles(this.angles);
    const distance = lookTargetDistance(camera.position.toArray(), dir, this.targetDistance, {
      min: targetBounds.min.toArray(),
      max: targetBounds.max.toArray(),
    });
    controls.target.set(...dir).multiplyScalar(distance).add(camera.position);
    targetBounds.expandByPoint(controls.target);
    camera.lookAt(controls.target);
  }
}
