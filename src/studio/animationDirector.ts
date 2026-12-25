import type { CandleSequenceSettings } from './candleSequence';
import {
  expandCue,
  expandCues,
  newAnimationId,
  resolveStart,
  sampleCamera,
  type CameraAnimation,
  type CameraSample,
  type CueAction,
  type CueKind,
  type ResolvedStart,
  type TimedAction,
} from './cameraAnimation';

/** What the director drives. The engine implements it; tests use a plain recorder. */
export interface AnimationHost {
  /** Puts candles, circle, lights, embers ... back to how they are at 0 s. */
  resetScene(start: ResolvedStart, usesThunder: boolean): void;
  applyAction(action: CueAction): void;
  /** Advances candles, embers, wind ... by dt seconds without drawing. */
  stepScene(dt: number): void;
  applyCamera(sample: CameraSample): void;
}

/** Longest simulation step while playing or recording (s). */
const FINE_STEP = 1 / 60;
const SEEK_STEP = 1 / 30;
/** Effects older than this no longer show, so a seek passes through them in big steps. */
const SEEK_FINE_WINDOW_SEC = 6;
const SEEK_COARSE_STEP = 0.1;
/** Cues tapped in during playback arrive a moment late; up to this late they still fire. */
const LATE_CUE_SEC = 0.5;
const EPS = 1e-6;

/**
 * Plays a camera animation. Time only moves forward by simulating the scene, so going back
 * replays it from 0 s: any moment looks the same however it was reached.
 */
export class AnimationDirector {
  private time = 0;
  private started = false;
  private playing = false;
  private loop = false;
  private actions: TimedAction[] = [];
  private fired = new Set<string>();

  constructor(
    private readonly host: AnimationHost,
    private animation: CameraAnimation,
    private candles: CandleSequenceSettings,
  ) {
    this.actions = expandCues(animation.cues, candles);
  }

  get currentTime(): number {
    return this.time;
  }
  get animationId(): string {
    return this.animation.id;
  }
  get duration(): number {
    return this.animation.duration;
  }
  get isPlaying(): boolean {
    return this.playing;
  }

  setLoop(loop: boolean): void {
    this.loop = loop;
  }

  /** Moves the cursor only; the scene follows with the next seek or play. */
  setCursor(time: number): void {
    this.time = Math.min(this.animation.duration, Math.max(0, time));
    this.started = false;
  }

  /** The scene was changed from outside: rebuild it on the next move. */
  invalidate(): void {
    this.started = false;
  }

  /** Takes over an edited animation, keeping the current time (`shown`: also on screen). */
  setAnimation(animation: CameraAnimation, candles: CandleSequenceSettings, shown = true): void {
    this.animation = animation;
    this.candles = candles;
    this.actions = expandCues(animation.cues, candles);
    if (!shown) {
      this.setCursor(this.time);
      return;
    }
    if (!this.playing) {
      const time = this.time;
      this.restart();
      this.seek(time);
      return;
    }
    for (const a of this.actions) {
      if (a.time < this.time - LATE_CUE_SEC) this.fired.add(a.id);
    }
  }

  play(): void {
    if (this.time >= this.animation.duration - EPS) this.setCursor(0);
    this.seek(this.time);
    this.playing = true;
  }

  pause(): void {
    this.playing = false;
  }

  /** Jumps to a time (forwards or backwards) and shows it. */
  seek(time: number): void {
    const t = Math.min(this.animation.duration, Math.max(0, time));
    if (t < this.time - EPS || !this.started) this.restart();
    this.runTo(t, (now) =>
      now < t - SEEK_FINE_WINDOW_SEC
        ? Math.min(SEEK_COARSE_STEP, t - SEEK_FINE_WINDOW_SEC - now + EPS)
        : SEEK_STEP,
    );
    this.showCamera();
  }

  /** Exact, finely stepped move forward (playback and recording). */
  advanceTo(time: number): void {
    const t = Math.min(this.animation.duration, time);
    if (!this.started || t < this.time - EPS) this.restart();
    this.runTo(t, () => FINE_STEP);
    this.showCamera();
  }

  /** Playback: moves on by dt. Returns false once the end is reached. */
  advance(dt: number): boolean {
    if (!this.playing) return false;
    const next = this.time + dt;
    this.advanceTo(next);
    if (next < this.animation.duration) return true;
    if (this.loop) {
      this.restart();
      this.showCamera();
      return true;
    }
    this.playing = false;
    return false;
  }

  /** Shows an effect right now without adding it to the animation. */
  fireOnce(kind: CueKind): void {
    this.actions = [
      ...this.actions,
      ...expandCue({ id: newAnimationId('once'), time: this.time, kind }, this.candles),
    ].sort((a, b) => a.time - b.time);
  }

  private restart(): void {
    this.started = true;
    this.time = 0;
    this.actions = expandCues(this.animation.cues, this.candles);
    this.fired.clear();
    this.host.resetScene(
      resolveStart(this.animation),
      this.animation.cues.some((c) => c.kind === 'thunder'),
    );
    this.fireDue();
  }

  private fireDue(): void {
    for (const a of this.actions) {
      if (a.time > this.time + EPS) break;
      if (this.fired.has(a.id)) continue;
      this.fired.add(a.id);
      this.host.applyAction(a.action);
    }
  }

  private runTo(t: number, maxStep: (now: number) => number): void {
    this.fireDue();
    while (this.time < t - EPS) {
      const nextAction = this.actions.find((a) => a.time > this.time + EPS && !this.fired.has(a.id));
      const stop = Math.min(t, nextAction?.time ?? t);
      // Whole steps up to the stop, so no sliver of a step is left over.
      const n = Math.max(1, Math.ceil((stop - this.time) / maxStep(this.time) - 1e-4));
      const dt = (stop - this.time) / n;
      this.host.stepScene(dt);
      this.time = n === 1 ? stop : this.time + dt;
      this.fireDue();
    }
  }

  private showCamera(): void {
    const sample = sampleCamera(this.animation, this.time);
    if (sample) this.host.applyCamera(sample);
  }
}
