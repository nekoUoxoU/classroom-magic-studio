import { sampleCamera, type CameraAnimation } from '../studio/cameraAnimation';
import { FocusTrack, focusDistanceOf } from '../studio/cinemaFocus';
import { recordFrames, renderSizeFor, type RecordOptions, type RecordProgress, type RecordResult } from '../three/AnimationRecorder';
import { cloudsOf, skyAt } from './clouds';
import type { Moment, Stage } from './stage';

/** Plays and records one camera route in the shrine scene. */
export class Film {
  loop = false;
  private animation: CameraAnimation | null = null;
  private time = 0;
  private active = false;
  private playing = false;
  private cancelled = false;
  private focus: FocusTrack | null = null;

  constructor(private readonly stage: Stage) {
    stage.onFrame = (dt) => this.step(dt);
    stage.onGrab = () => this.leave();
    stage.onLens = () => (this.focus = null);
  }

  readonly status = () => ({ active: this.active, playing: this.playing, time: this.time });

  setAnimation(animation: CameraAnimation): void {
    const other = this.animation?.id !== animation.id;
    this.animation = animation;
    this.focus = null;
    if (other) this.time = 0;
    this.time = Math.min(this.time, animation.duration);
    if (animation.keys.length === 0) this.leave();
  }

  readonly seek = (time: number): void => {
    this.time = Math.min(this.animation?.duration ?? 0, Math.max(0, time));
    this.active = (this.animation?.keys.length ?? 0) > 0;
  };

  readonly playPause = (): void => {
    const a = this.animation;
    if (!a || a.keys.length === 0) return;
    if (!this.playing && this.time >= a.duration - 1e-3) this.time = 0;
    this.playing = !this.playing;
    this.active = true;
  };

  /** Leaves the film: the visitor goes on from where the camera is. */
  leave(): void {
    this.playing = false;
    if (this.active) this.stage.show(null);
    this.active = false;
  }

  private moment(time: number): Moment | null {
    const a = this.animation;
    const camera = a && sampleCamera(a, time);
    if (!a || !camera) return null;
    this.focus ??= new FocusTrack((t) => {
      const c = sampleCamera(a, t)!;
      return this.stage.readFocus(c.position, c.target);
    });
    return { time, camera, focus: focusDistanceOf(this.focus.at(time)), sky: skyAt(cloudsOf(a), time) };
  }

  private step(dt: number): void {
    const a = this.animation;
    if (!a || !this.active) return;
    if (this.playing) {
      this.time += dt;
      if (this.time >= a.duration) {
        this.time = this.loop ? this.time % a.duration : a.duration;
        this.playing = this.loop;
      }
    }
    this.stage.show(this.moment(this.time));
  }

  async record(options: RecordOptions, onProgress: (p: RecordProgress) => void): Promise<RecordResult> {
    const a = this.animation!;
    this.playing = false;
    this.active = true;
    this.cancelled = false;
    this.stage.beginRecording((maxSide) => renderSizeFor(options, maxSide));
    try {
      return await recordFrames(this.stage.canvas, options, a.duration, {
        renderAt: (time) => {
          this.time = time;
          this.stage.show(this.moment(time));
          this.stage.draw();
        },
        isCancelled: () => this.cancelled,
        onProgress,
      });
    } finally {
      this.stage.endRecording();
    }
  }

  readonly cancelRecording = (): void => {
    this.cancelled = true;
  };

  close(): void {
    this.leave();
    this.stage.onFrame = this.stage.onGrab = this.stage.onLens = null;
  }
}
