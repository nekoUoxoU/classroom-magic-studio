import { useCallback, useEffect, useRef, useState } from 'react';
import {
  createAnimation,
  loadAnimations,
  newAnimationId,
  normalizeAnimation,
  saveAnimations,
  type CameraAnimation,
} from '../studio/cameraAnimation';

export type TrackItem = { track: 'key' | 'zoom' | 'cue'; id: string };

/** A bigger change (by the AI or the automatic timing) that can be taken back as a whole. */
interface Step {
  id: string;
  label: string;
  /** Null: the route did not exist. */
  before: CameraAnimation | null;
  after: CameraAnimation;
}
const MAX_STEPS = 30;

/** The saved camera animations and the one being edited. Every change is stored at once. */
export function useCameraAnimations(onSaveFailed: () => void) {
  const [animations, setAnimations] = useState<CameraAnimation[]>(() => {
    const saved = loadAnimations();
    return saved.length > 0 ? saved : [createAnimation('カメラ 1')];
  });
  const [currentId, setCurrentId] = useState(animations[0].id);
  const [selected, setSelected] = useState<TrackItem | null>(null);
  const current = animations.find((a) => a.id === currentId) ?? animations[0];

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

  const update = useCallback(
    (edit: (a: CameraAnimation) => CameraAnimation) => {
      setAnimations((prev) =>
        prev.map((a) => (a.id === current.id ? normalizeAnimation(edit(a)) : a)),
      );
    },
    [current.id],
  );

  const add = useCallback((animation: CameraAnimation) => {
    setAnimations((prev) => [...prev, animation]);
    setCurrentId(animation.id);
    setSelected(null);
  }, []);

  const [steps, setSteps] = useState<Step[]>([]);
  /** Puts in a route changed as a whole, or a new one, in a way `undo` can take back. */
  const applyStep = useCallback((after: CameraAnimation, label: string) => {
    const before = latestRef.current.find((a) => a.id === after.id) ?? null;
    setSteps((prev) => [...prev, { id: newAnimationId('step'), label, before, after }].slice(-MAX_STEPS));
    setAnimations((prev) =>
      before ? prev.map((a) => (a.id === after.id ? after : a)) : [...prev, after],
    );
    setCurrentId(after.id);
    setSelected(null);
  }, []);

  /** Back to how the route was before the last such change; later edits by hand go with it. */
  const undoStep = useCallback(() => {
    const step = steps[steps.length - 1];
    if (!step) return;
    setSteps((prev) => prev.slice(0, -1));
    const { before, after } = step;
    const rest = latestRef.current.filter((a) => a.id !== after.id);
    if (!before && rest.length > 0) {
      setAnimations(rest);
      setCurrentId(rest[rest.length - 1].id);
    } else if (before) {
      setAnimations((prev) =>
        prev.some((a) => a.id === before.id)
          ? prev.map((a) => (a.id === before.id ? before : a))
          : [...prev, before],
      );
      setCurrentId(before.id);
    }
    setSelected(null);
  }, [steps]);

  const select = useCallback((id: string) => {
    setCurrentId(id);
    setSelected(null);
  }, []);

  const duplicate = useCallback(() => {
    add({ ...current, id: newAnimationId('anim'), name: `${current.name} のコピー`.slice(0, 40) });
  }, [add, current]);

  const remove = useCallback(() => {
    const rest = animations.filter((a) => a.id !== current.id);
    const next = rest.length > 0 ? rest : [createAnimation('カメラ 1')];
    setAnimations(next);
    select(next[0].id);
  }, [animations, current.id, select]);

  return {
    animations,
    current,
    selected,
    setSelected,
    update,
    add,
    select,
    duplicate,
    remove,
    applyStep,
    undoStep,
    /** What `undoStep` would take back; null when there is nothing. */
    lastStep: steps.length > 0 ? steps[steps.length - 1].label : null,
  };
}

export type CameraAnimationsStore = ReturnType<typeof useCameraAnimations>;
