import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { openRoute, routeHistory, startHistory } from '../studio/animationHistory';
import {
  createAnimation,
  loadAnimations,
  loadOpenRouteId,
  newAnimationId,
  normalizeAnimation,
  saveAnimations,
  saveOpenRouteId,
  type CameraAnimation,
} from '../studio/cameraAnimation';
import type { TrackItem } from '../studio/timelineEdit';

/** Typing or arrow keys: changes at most this far apart are one step of 元に戻す (ms). */
const TYPING_GAP_MS = 800;

/** Tells which changes belong together: everything in one drag, or typed in one go. */
function useGesture(): () => string {
  const state = useRef({ count: 0, held: false, last: 0 });
  useEffect(() => {
    const s = state.current;
    const down = () => {
      s.count += 1;
      s.held = true;
    };
    const up = () => {
      s.count += 1; // what is typed right after a drag is a step of its own
      s.held = false;
    };
    window.addEventListener('pointerdown', down, true);
    window.addEventListener('pointerup', up, true);
    window.addEventListener('pointercancel', up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      window.removeEventListener('pointercancel', up, true);
    };
  }, []);
  return useCallback(() => {
    const s = state.current;
    const now = performance.now();
    if (!s.held && now - s.last > TYPING_GAP_MS) s.count += 1;
    s.last = now;
    return String(s.count);
  }, []);
}

/** The saved camera animations and the one being edited. Every change is stored at once. */
export function useCameraAnimations(onSaveFailed: () => void) {
  const [state, dispatch] = useReducer(routeHistory, null, () => {
    const saved = loadAnimations();
    return startHistory(saved.length > 0 ? saved : [createAnimation('カメラ 1')], loadOpenRouteId());
  });
  const { animations, past, future } = state;
  const current = openRoute(state);
  const [selected, setSelected] = useState<TrackItem | null>(null);
  const gesture = useGesture();
  useEffect(() => saveOpenRouteId(current.id), [current.id]);

  const savedRef = useRef(animations);
  useEffect(() => {
    if (savedRef.current === animations) return;
    const t = window.setTimeout(() => {
      savedRef.current = animations;
      if (!saveAnimations(animations)) onSaveFailed();
    }, 200);
    return () => window.clearTimeout(t);
  }, [animations, onSaveFailed]);
  // Closing the page within those 200 ms must not lose the last change.
  const latestRef = useRef(animations);
  latestRef.current = animations;
  useEffect(() => {
    const flush = () => {
      if (savedRef.current !== latestRef.current) saveAnimations(latestRef.current);
    };
    window.addEventListener('pagehide', flush);
    return () => window.removeEventListener('pagehide', flush);
  }, []);

  /** Edits the open route. `ownStep`: never one step with the change before it. */
  const update = useCallback(
    (edit: (a: CameraAnimation) => CameraAnimation, ownStep = false) => {
      const { id } = current;
      dispatch({
        type: 'change',
        label: '編集',
        gesture: ownStep ? null : gesture(),
        change: (s) => ({
          ...s,
          animations: s.animations.map((a) => (a.id === id ? normalizeAnimation(edit(a)) : a)),
        }),
      });
    },
    [current.id, gesture],
  );

  /** Puts in a route changed as a whole, or a new one, and opens it. */
  const applyStep = useCallback((after: CameraAnimation, label: string) => {
    dispatch({
      type: 'change',
      label,
      gesture: null,
      change: (s) => ({
        animations: s.animations.some((a) => a.id === after.id)
          ? s.animations.map((a) => (a.id === after.id ? after : a))
          : [...s.animations, after],
        currentId: after.id,
      }),
    });
    setSelected(null);
  }, []);
  const add = useCallback(
    (animation: CameraAnimation) => applyStep(animation, 'ルートの追加'),
    [applyStep],
  );

  /** Adds routes read from a text and opens the first. */
  const addAll = useCallback((routes: CameraAnimation[]) => {
    dispatch({
      type: 'change',
      label: 'ルートの読み込み',
      gesture: null,
      change: (s) => ({ animations: [...s.animations, ...routes], currentId: routes[0].id }),
    });
    setSelected(null);
  }, []);

  const select = useCallback((id: string) => {
    dispatch({ type: 'open', id });
    setSelected(null);
  }, []);

  const duplicate = useCallback(() => {
    add({ ...current, id: newAnimationId('anim'), name: `${current.name} のコピー`.slice(0, 40) });
  }, [add, current]);

  const remove = useCallback(() => {
    const { id } = current;
    const blank = createAnimation('カメラ 1');
    dispatch({
      type: 'change',
      label: 'ルートの削除',
      gesture: null,
      change: (s) => {
        const rest = s.animations.filter((a) => a.id !== id);
        const next = rest.length > 0 ? rest : [blank];
        return { animations: next, currentId: next[0].id };
      },
    });
    setSelected(null);
  }, [current.id]);

  const undo = useCallback(() => dispatch({ type: 'undo' }), []);
  const redo = useCallback(() => dispatch({ type: 'redo' }), []);

  return {
    animations,
    current,
    selected,
    setSelected,
    update,
    add,
    addAll,
    select,
    duplicate,
    remove,
    applyStep,
    undo,
    redo,
    /** What they would take back or bring back; null when there is nothing. */
    undoLabel: past[past.length - 1]?.label ?? null,
    redoLabel: future[0]?.label ?? null,
  };
}

export type CameraAnimationsStore = ReturnType<typeof useCameraAnimations>;
