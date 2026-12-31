/**
 * Focus puller of the cinema camera. Distances are eased as logarithms, since the lens blur
 * depends on the ratio between the sharp distance and an object's distance.
 *
 * - The same subject coming closer or moving away is followed closely, so it stays sharp.
 * - A different distance is only accepted once it has stayed for a moment; until then the focus
 *   rests where it is. While things swap quickly in the middle of the frame, nothing hunts.
 * - The pull to an accepted distance starts and ends gently.
 */

/** Time between two looks at what is in front of the camera (s). */
export const FOCUS_SAMPLE_SEC = 0.1;
/** How long a new distance has to stay before the focus moves there (s). */
export const FOCUS_HOLD_SEC = 0.4;
/** Right after the focus moved, the next distance has to stay longer, so it does not wander. */
export const FOCUS_BUSY_HOLD_SEC = 1;
const BUSY_SEC = 2;
/** Distances this close (as a ratio) count as the same subject. */
const SAME_SUBJECT = Math.log(1.22);
/** Spring rates (1/s): following a subject, and pulling to another (about 1.2 s for 90%). */
const FOLLOW_RATE = 14;
const PULL_RATE = 3.2;

export interface FocusReading {
  /** Distance to what should be sharp (m). */
  distance: number;
  /** The ritual paper: known to be one subject however fast its distance changes. */
  paper: boolean;
}

export interface FocusState {
  goal: number;
  goalIsPaper: boolean;
  /** Smoothed goal, and what is left of the pull from the previous subject. */
  follow: number;
  followSpeed: number;
  pull: number;
  pullSpeed: number;
  /** A new distance that has not stayed long enough yet. */
  candidate: number | null;
  candidateSec: number;
  /** Time since the focus last moved to another subject, or since the last swap after it (s). */
  settledSec: number;
}

/** In focus at once: the first look, or after a cut. */
export function startFocus(reading: FocusReading): FocusState {
  const goal = Math.log(reading.distance);
  return {
    goal,
    goalIsPaper: reading.paper,
    follow: goal,
    followSpeed: 0,
    pull: 0,
    pullSpeed: 0,
    candidate: null,
    candidateSec: 0,
    settledSec: BUSY_SEC,
  };
}

export function focusDistanceOf(s: FocusState): number {
  return Math.exp(s.follow + s.pull);
}

/** Critically damped spring, solved exactly, so the frame rate does not matter. */
function spring(x: number, v: number, rate: number, dt: number): [number, number] {
  const k = v + rate * x;
  const decay = Math.exp(-rate * dt);
  return [(x + k * dt) * decay, (v - rate * k * dt) * decay];
}

/** Moves the lens on by dt seconds. */
export function easeFocus(s: FocusState, dt: number): FocusState {
  if (dt <= 0) return s;
  const [gap, followSpeed] = spring(s.follow - s.goal, s.followSpeed, FOLLOW_RATE, dt);
  const [pull, pullSpeed] = spring(s.pull, s.pullSpeed, PULL_RATE, dt);
  return { ...s, follow: s.goal + gap, followSpeed, pull, pullSpeed, settledSec: s.settledSec + dt };
}

/** Takes in what is in front of the camera; called every FOCUS_SAMPLE_SEC. */
export function lookAtSubject(s: FocusState, reading: FocusReading): FocusState {
  const seen = Math.log(reading.distance);
  const same = (a: number) => Math.abs(seen - a) < SAME_SUBJECT;
  if (same(s.goal) || (reading.paper && s.goalIsPaper)) {
    return { ...s, goal: seen, goalIsPaper: reading.paper, candidate: null, candidateSec: 0 };
  }
  const candidateSec = s.candidate !== null && same(s.candidate) ? s.candidateSec + FOCUS_SAMPLE_SEC : 0;
  const busy = s.settledSec < BUSY_SEC;
  if (candidateSec < (busy ? FOCUS_BUSY_HOLD_SEC : FOCUS_HOLD_SEC) - 1e-6) {
    // Still swapping: stays busy until it has been calm for BUSY_SEC
    return { ...s, candidate: seen, candidateSec, settledSec: busy ? 0 : s.settledSec };
  }
  return {
    goal: seen,
    goalIsPaper: reading.paper,
    follow: seen,
    followSpeed: 0,
    // The lens itself does not jump: the whole difference is eased away.
    pull: s.follow + s.pull - seen,
    pullSpeed: s.followSpeed + s.pullSpeed,
    candidate: null,
    candidateSec: 0,
    settledSec: 0,
  };
}

/** Focus while the user moves the camera. */
export class LiveFocus {
  private state: FocusState | null = null;
  private sinceLook = 0;

  /** The next look focuses at once (after a cut). */
  public reset(): void {
    this.state = null;
  }

  public continueFrom(state: FocusState): void {
    this.state = state;
    this.sinceLook = 0;
  }

  public update(dt: number, look: () => FocusReading): number {
    if (!this.state) this.continueFrom(startFocus(look()));
    let state = easeFocus(this.state!, dt);
    this.sinceLook += dt;
    if (this.sinceLook >= FOCUS_SAMPLE_SEC - 1e-6) {
      // One look is enough after a slow frame
      this.sinceLook = Math.min(FOCUS_SAMPLE_SEC, Math.max(0, this.sinceLook - FOCUS_SAMPLE_SEC));
      state = lookAtSubject(state, look());
    }
    this.state = state;
    return focusDistanceOf(state);
  }
}

const sampleIndex = (time: number) => Math.floor(Math.max(0, time) / FOCUS_SAMPLE_SEC + 1e-6);

/**
 * Focus along a camera animation: depends on the time only, so playing, scrubbing and
 * recording at any frame rate give the same picture.
 */
export class FocusTrack {
  private states: FocusState[] = [];

  constructor(private readonly lookAt: (time: number) => FocusReading) {}

  /** Works towards `time` for about budgetMs. True once at(time) is ready. */
  public prepare(time: number, budgetMs = Infinity): boolean {
    const n = sampleIndex(time);
    const start = performance.now();
    while (this.states.length <= n) {
      if (performance.now() - start > budgetMs) return false;
      const i = this.states.length;
      const reading = this.lookAt(i * FOCUS_SAMPLE_SEC);
      this.states.push(
        i === 0 ? startFocus(reading) : lookAtSubject(easeFocus(this.states[i - 1], FOCUS_SAMPLE_SEC), reading),
      );
    }
    return true;
  }

  public at(time: number): FocusState {
    this.prepare(time);
    const t = Math.max(0, time);
    const n = sampleIndex(t);
    return easeFocus(this.states[n], t - n * FOCUS_SAMPLE_SEC);
  }
}
