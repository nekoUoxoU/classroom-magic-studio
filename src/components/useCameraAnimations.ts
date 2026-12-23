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

  return { animations, current, selected, setSelected, update, add, select, duplicate, remove };
}

export type CameraAnimationsStore = ReturnType<typeof useCameraAnimations>;
