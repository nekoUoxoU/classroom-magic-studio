import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * OrbitControls tuned for close-ups on the ritual desk.
 *
 * Plain OrbitControls scales every move with the distance to the orbit target: one wheel
 * notch / pinch step changes the distance by 5 %, and a pan drag moves the view by the width
 * that is visible at the target. Close to the desk (0.3–0.6 m) that makes zoom and pan feel
 * like slow motion, and zooming stops dead at `minDistance`.
 *
 * This subclass keeps the far behaviour unchanged and adds, for close distances only:
 * - a minimum zoom step per wheel notch / pinch step (`minDollyStep`),
 * - "dolly through": once the camera would come closer than `dollyThroughDistance`, the
 *   orbit target moves forward with the camera, so zooming keeps moving instead of stopping
 *   (bounded by the first surface in front of the camera, via `surfaceDistance`),
 * - a minimum pan speed, as if the target were at least `minPanDistance` away.
 */
export interface StudioOrbitControlsOptions {
  /** Metres moved per standard wheel notch (a 5 % step) at the very least. */
  minDollyStep?: number;
  /** Below this camera–target distance (m) the target is pushed forward instead. */
  dollyThroughDistance?: number;
  /** The camera stops this far (m) in front of the first surface when dollying through. */
  surfaceClearance?: number;
  /** Pans at least as fast as if the target were this far away (m). */
  minPanDistance?: number;
  /** Distance (m) to the first solid surface along a ray, or null when nothing is hit. */
  surfaceDistance?: (origin: THREE.Vector3, dir: THREE.Vector3) => number | null;
}

// Internal OrbitControls state used here (not part of the public typings).
interface OrbitInternals {
  _scale: number;
  _pan(deltaX: number, deltaY: number): void;
  _rotateLeft(angle: number): void;
  _rotateUp(angle: number): void;
}

const NOTCH_LOG = Math.abs(Math.log(0.95));
const _dir = new THREE.Vector3();

export class StudioOrbitControls extends OrbitControls {
  minDollyStep: number;
  dollyThroughDistance: number;
  surfaceClearance: number;
  minPanDistance: number;
  surfaceDistance: StudioOrbitControlsOptions['surfaceDistance'];

  constructor(
    camera: THREE.PerspectiveCamera,
    domElement: HTMLElement,
    options: StudioOrbitControlsOptions = {},
  ) {
    super(camera, domElement);
    this.minDollyStep = options.minDollyStep ?? 0.08;
    this.dollyThroughDistance = options.dollyThroughDistance ?? 0.35;
    this.surfaceClearance = options.surfaceClearance ?? 0.1;
    this.minPanDistance = options.minPanDistance ?? 1.2;
    this.surfaceDistance = options.surfaceDistance;
  }

  override update(deltaTime?: number | null): boolean {
    this.applyCloseRangeDolly();
    return super.update(deltaTime);
  }

  /** Zoom by a (fractional) number of wheel notches with the next update(); > 0 moves in. */
  zoomByNotches(notches: number): void {
    (this as unknown as OrbitInternals)._scale *= Math.pow(0.95, notches);
  }

  /** Orbits as a left drag of this many pixels would (same speed and damping). */
  rotateByPixels(dx: number, dy: number): void {
    const self = this as unknown as OrbitInternals;
    const k = (2 * Math.PI * this.rotateSpeed) / Math.max(1, this.domElement?.clientHeight ?? 1);
    self._rotateLeft(dx * k);
    self._rotateUp(dy * k);
  }

  /** Rewrites the pending zoom (`_scale`) so close-range zoom keeps a usable speed. */
  private applyCloseRangeDolly(): void {
    const self = this as unknown as OrbitInternals;
    const s = self._scale;
    if (!Number.isFinite(s) || s === 1 || s <= 0 || this.zoomToCursor) return;

    const camera = this.object as THREE.PerspectiveCamera;
    const d = camera.position.distanceTo(this.target);
    if (d < 1e-4) return;

    const notches = Math.abs(Math.log(s)) / NOTCH_LOG;
    const floor = this.minDollyStep * notches;

    if (s > 1) {
      // Zoom out: just keep a minimum step.
      const step = Math.max(d * s - d, floor);
      self._scale = (d + step) / d;
      return;
    }

    // Zoom in: how far the camera wants to advance.
    let advance = Math.max(d - d * s, floor);
    const throughDist = Math.max(this.dollyThroughDistance, this.minDistance);
    if (d - advance >= throughDist) {
      self._scale = (d - advance) / d;
      return;
    }

    // Dolly through: limit the advance by the first surface ahead of the camera.
    _dir.copy(this.target).sub(camera.position).normalize();
    const hit = this.surfaceDistance?.(camera.position, _dir) ?? null;
    if (hit !== null) {
      advance = Math.min(advance, Math.max(0, hit - this.surfaceClearance));
    }
    if (d - advance >= throughDist) {
      self._scale = (d - advance) / d;
      return;
    }
    // Move camera and target forward together, then settle at `throughDist`.
    const shift = throughDist - (d - advance);
    camera.position.addScaledVector(_dir, shift);
    this.target.addScaledVector(_dir, shift);
    self._scale = throughDist / d;
  }

  /** Same as OrbitControls' pan, but never slower than at `minPanDistance`. */
  _pan(deltaX: number, deltaY: number): void {
    const d = this.object.position.distanceTo(this.target);
    const k = d > 1e-4 && d < this.minPanDistance ? this.minPanDistance / d : 1;
    const base = OrbitControls.prototype as unknown as OrbitInternals;
    base._pan.call(this, deltaX * k, deltaY * k);
  }
}
