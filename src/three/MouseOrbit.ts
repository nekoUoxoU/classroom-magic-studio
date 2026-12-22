import * as THREE from 'three';
import type { StudioOrbitControls } from './StudioOrbitControls';

/** A right press that moves less than this (px) is a click, more is a pan drag. */
const CLICK_SLOP_PX = 5;
/** Some browsers report rare, huge jumps while the pointer is locked; cap one event. */
const MAX_EVENT_PX = 250;

/**
 * Orbiting without holding a button: a right click (without dragging) hides and locks the
 * cursor, then moving the mouse turns the camera around the orbit target exactly like a left
 * drag. The wheel still zooms. Another right click or Esc leaves the mode. A right drag stays
 * the orbit controls' pan.
 */
export class MouseOrbit {
  private active = false;
  private press: { x: number; y: number; position: THREE.Vector3; target: THREE.Vector3 } | null =
    null;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly controls: StudioOrbitControls,
    private readonly canvas: HTMLElement,
    private readonly onChange: (active: boolean) => void,
  ) {
    canvas.addEventListener('pointerdown', this.handlePointerDown, { capture: true });
    const doc = canvas.ownerDocument;
    doc.addEventListener('pointermove', this.handlePointerMove);
    doc.addEventListener('pointerup', this.handlePointerUp);
    doc.addEventListener('pointercancel', this.handlePointerCancel);
    doc.addEventListener('mousemove', this.handleMouseMove);
    doc.addEventListener('pointerlockchange', this.handleLockChange);
  }

  /** Leaves the mode right away (e.g. before the camera is sent to a preset). */
  stop(): void {
    if (!this.active) return;
    this.active = false;
    const doc = this.canvas.ownerDocument;
    if (doc.pointerLockElement === this.canvas) doc.exitPointerLock();
    this.onChange(false);
  }

  dispose(): void {
    this.stop();
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown, { capture: true });
    const doc = this.canvas.ownerDocument;
    doc.removeEventListener('pointermove', this.handlePointerMove);
    doc.removeEventListener('pointerup', this.handlePointerUp);
    doc.removeEventListener('pointercancel', this.handlePointerCancel);
    doc.removeEventListener('mousemove', this.handleMouseMove);
    doc.removeEventListener('pointerlockchange', this.handleLockChange);
  }

  private start(): void {
    const { camera, controls, press } = this;
    if (press) {
      // Undo the pixel or two of panning a slightly shaky click causes, inertia included.
      const damping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update();
      controls.enableDamping = damping;
      camera.position.copy(press.position);
      controls.target.copy(press.target);
      this.press = null;
    }
    this.active = true;
    this.onChange(true);
  }

  private handlePointerDown = (e: PointerEvent): void => {
    // The orbit controls capture the pointer on press, which throws while it is locked.
    if (this.active) e.stopImmediatePropagation();
    if (e.pointerType !== 'mouse' || e.button !== 2) return;
    this.press = {
      x: e.clientX,
      y: e.clientY,
      position: this.camera.position.clone(),
      target: this.controls.target.clone(),
    };
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (!this.press || this.active) return;
    if (Math.hypot(e.clientX - this.press.x, e.clientY - this.press.y) > CLICK_SLOP_PX) {
      this.press = null; // a pan drag
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.button !== 2 || !this.press) return;
    if (this.active) {
      this.press = null;
      this.stop();
      return;
    }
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

  private handleLockChange = (): void => {
    if (this.canvas.ownerDocument.pointerLockElement === this.canvas) {
      if (!this.active) this.start();
    } else {
      this.stop();
    }
  };

  private handleMouseMove = (e: MouseEvent): void => {
    if (!this.active) return;
    this.controls.rotateByPixels(
      THREE.MathUtils.clamp(e.movementX, -MAX_EVENT_PX, MAX_EVENT_PX),
      THREE.MathUtils.clamp(e.movementY, -MAX_EVENT_PX, MAX_EVENT_PX),
    );
  };
}
