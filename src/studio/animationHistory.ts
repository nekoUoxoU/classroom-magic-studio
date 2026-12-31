import type { CameraAnimation } from './cameraAnimation';

/** All routes, the open one, and the way back (元に戻す) and forth (やり直す). */
export interface RouteState {
  animations: CameraAnimation[];
  currentId: string;
}

interface Entry extends RouteState {
  /** What the change after (undo) or before (redo) this state was. */
  label: string;
}

export interface RouteHistory extends RouteState {
  past: Entry[];
  future: Entry[];
  /** The gesture the last change came from; its further changes belong to the same step. */
  gesture: string | null;
}

export type RouteAction =
  | {
      type: 'change';
      label: string;
      gesture: string | null;
      change: (state: RouteState) => RouteState;
    }
  | { type: 'open'; id: string }
  | { type: 'undo' }
  | { type: 'redo' };

const MAX_STEPS = 100;

export const openRoute = ({ animations, currentId }: RouteState): CameraAnimation =>
  animations.find((a) => a.id === currentId) ?? animations[0];

/** `lastOpen`: the route that was open last time; the first one when it is gone. */
export function startHistory(animations: CameraAnimation[], lastOpen?: string | null): RouteHistory {
  const { id } = animations.find((a) => a.id === lastOpen) ?? animations[0];
  return { animations, currentId: id, past: [], future: [], gesture: null };
}

export function routeHistory(state: RouteHistory, action: RouteAction): RouteHistory {
  const { animations, currentId, past, future } = state;
  switch (action.type) {
    case 'open':
      return { ...state, currentId: action.id, gesture: null };
    case 'change': {
      const next = action.change({ animations, currentId });
      if (JSON.stringify(next.animations) === JSON.stringify(animations)) return state;
      // A drag is many small changes but one step back.
      const same = action.gesture !== null && action.gesture === state.gesture && past.length > 0;
      return {
        ...next,
        past: same ? past : [...past, { animations, currentId, label: action.label }].slice(-MAX_STEPS),
        future: [],
        gesture: action.gesture,
      };
    }
    case 'undo': {
      const entry = past[past.length - 1];
      if (!entry) return state;
      return {
        animations: entry.animations,
        currentId: entry.currentId,
        past: past.slice(0, -1),
        future: [{ animations, currentId, label: entry.label }, ...future],
        gesture: null,
      };
    }
    case 'redo': {
      const entry = future[0];
      if (!entry) return state;
      return {
        animations: entry.animations,
        currentId: entry.currentId,
        past: [...past, { animations, currentId, label: entry.label }],
        future: future.slice(1),
        gesture: null,
      };
    }
  }
}
