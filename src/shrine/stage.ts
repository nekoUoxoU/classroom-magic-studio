import type { FocusReading } from '../studio/cinemaFocus';
import type { CameraSample } from '../studio/cameraAnimation';
import type { Sky } from './clouds';
import type { Vec3 } from './layout';

/** What the camera film (loaded only when it is opened) may do with the running scene. */
export interface Stage {
  canvas: HTMLCanvasElement;
  /** Where the visitor's camera is now. */
  pose(): { position: Vec3; target: Vec3; fov: number };
  /** Shows a moment of a film; null hands the camera back to the visitor right there. */
  show(moment: Moment | null): void;
  readFocus(eye: Vec3, target: Vec3): FocusReading;
  /** Shape of the picture (width / height); null fills the space there is. */
  shape(aspect: number | null): void;
  /** The switch 「雲間の光」, which the cloud changes of a film need. */
  cloudsOn(): boolean;
  turnCloudsOn(): void;
  /** Called before every picture. */
  onFrame: ((dt: number) => void) | null;
  /** The visitor takes hold of the view. */
  onGrab: (() => void) | null;
  /** Something changed what the lens looks at, such as the focus setting. */
  onLens: (() => void) | null;
  /** Between the two, pictures are only drawn by `draw`, in this size. */
  beginRecording(size: (maxSide: number) => { width: number; height: number }): void;
  draw(): void;
  endRecording(): void;
}

export interface Moment {
  time: number;
  camera: CameraSample;
  /** Distance the lens is focused on (m). */
  focus: number;
  /** The light the film asks of the clouds; null lets them pass by themselves. */
  sky: Sky | null;
}
