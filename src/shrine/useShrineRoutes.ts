import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { CameraAnimationsStore } from '../components/useCameraAnimations';
import { openRoute, routeHistory, startHistory } from '../studio/animationHistory';
import { createAnimation, newAnimationId, normalizeAnimation, type CameraAnimation } from '../studio/cameraAnimation';
import type { TrackItem } from '../studio/timelineEdit';
import { climbRoute, loadRoutes, saveRoutes } from './routes';

/** Changes at most this far apart belong to one step of 元に戻す (ms). */
const ONE_STEP_MS = 800;

/** Same interface as the classroom's routes, but with a store of its own in the browser. */
export function useShrineRoutes(onSaveFailed: () => void): CameraAnimationsStore {
  const [state, dispatch] = useReducer(routeHistory, null, () => {
    const { routes, open } = loadRoutes();
    return startHistory(routes.length > 0 ? routes : [climbRoute()], open);
  });
  const { animations, past, future } = state;
  const current = openRoute(state);
  const [selected, setSelected] = useState<TrackItem | null>(null);

  // One drag is one step, and so is what is typed in one go.
  const gesture = useRef({ count: 0, held: false, last: 0 });
  useEffect(() => {
    const press = (held: boolean) => () => {
      gesture.current.count += 1;
      gesture.current.held = held;
    };
    const down = press(true);
    const up = press(false);
    window.addEventListener('pointerdown', down, true);
    for (const end of ['pointerup', 'pointercancel']) window.addEventListener(end, up, true);
    return () => {
      window.removeEventListener('pointerdown', down, true);
      for (const end of ['pointerup', 'pointercancel']) window.removeEventListener(end, up, true);
    };
  }, []);

  // Stored shortly after a change, and at once when the page or the panel is closed.
  const waiting = useRef<{ routes: CameraAnimation[]; open: string } | null>(null);
  const store = useCallback(() => {
    if (waiting.current && !saveRoutes(waiting.current.routes, waiting.current.open)) onSaveFailed();
    waiting.current = null;
  }, [onSaveFailed]);
  useEffect(() => {
    waiting.current = { routes: animations, open: current.id };
    const timer = window.setTimeout(store, 200);
    return () => window.clearTimeout(timer);
  }, [animations, current.id, store]);
  useEffect(() => {
    window.addEventListener('pagehide', store);
    return () => {
      window.removeEventListener('pagehide', store);
      store();
    };
  }, [store]);

  const update = useCallback(
    (edit: (a: CameraAnimation) => CameraAnimation, ownStep = false) => {
      const g = gesture.current;
      const now = performance.now();
      if (!g.held && now - g.last > ONE_STEP_MS) g.count += 1;
      g.last = now;
      dispatch({
        type: 'change',
        label: '編集',
        gesture: ownStep ? null : String(g.count),
        change: (s) => ({
          ...s,
          animations: s.animations.map((a) => (a.id === current.id ? normalizeAnimation(edit(a)) : a)),
        }),
      });
    },
    [current.id],
  );

  const change = useCallback((label: string, routes: (all: CameraAnimation[]) => [CameraAnimation[], string]) => {
    dispatch({
      type: 'change',
      label,
      gesture: null,
      change: (s) => {
        const [next, currentId] = routes(s.animations);
        return { animations: next, currentId };
      },
    });
    setSelected(null);
  }, []);
  const applyStep = useCallback(
    (after: CameraAnimation, label: string) =>
      change(label, (all) => [all.some((a) => a.id === after.id) ? all.map((a) => (a.id === after.id ? after : a)) : [...all, after], after.id]),
    [change],
  );
  const add = useCallback((a: CameraAnimation) => applyStep(a, 'ルートの追加'), [applyStep]);
  const addAll = useCallback((routes: CameraAnimation[]) => change('ルートの読み込み', (all) => [[...all, ...routes], routes[0].id]), [change]);
  const select = useCallback((id: string) => {
    dispatch({ type: 'open', id });
    setSelected(null);
  }, []);
  const duplicate = useCallback(
    () => add({ ...current, id: newAnimationId('anim'), name: `${current.name} のコピー`.slice(0, 40) }),
    [add, current],
  );
  const remove = useCallback(() => {
    const blank = createAnimation('カメラ 1');
    change('ルートの削除', (all) => {
      const rest = all.filter((a) => a.id !== current.id);
      return rest.length > 0 ? [rest, rest[0].id] : [[blank], blank.id];
    });
  }, [change, current.id]);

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
    undo: useCallback(() => dispatch({ type: 'undo' }), []),
    redo: useCallback(() => dispatch({ type: 'redo' }), []),
    undoLabel: past[past.length - 1]?.label ?? null,
    redoLabel: future[0]?.label ?? null,
  };
}
