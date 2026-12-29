import { useCallback, useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { CandleSequenceSettings } from '../studio/candleSequence';
import type { CameraAnimation } from '../studio/cameraAnimation';
import { loadRouteImages, pruneRouteImages, saveRouteImages } from '../studio/routeImageStore';
import {
  applyRouteScene,
  captureRouteScene,
  isImageRef,
  picturesOf,
  sameRouteScene,
  type RouteScene,
  type RouteShelfModel,
} from '../studio/routeScene';
import type { StudioState } from '../studio/types';
import type { RouteSceneControls } from './RouteSceneSection';
import type { CameraAnimationsStore } from './useCameraAnimations';

const imagesOf = (scene: RouteScene | undefined): string[] =>
  scene ? [scene.magic.paperTextureUrl, scene.magic.customImageUrl].filter(isImageRef) : [];

/** Saves the settings of the studio with the open route, and brings them back when one is opened. */
export function useRouteScene({
  store,
  state,
  setState,
  candleSequence,
  setCandleSequence,
  shelf,
  onShelf,
  ready,
  beforeChange,
  onNotice,
}: {
  store: CameraAnimationsStore;
  state: StudioState;
  setState: Dispatch<SetStateAction<StudioState>>;
  candleSequence: CandleSequenceSettings;
  setCandleSequence: (settings: CandleSequenceSettings) => void;
  /** What stands on the shelf at the back. */
  shelf: RouteShelfModel[];
  onShelf: (shelf: RouteShelfModel[]) => void;
  /** The routes are on screen and the studio can show them. */
  ready: boolean;
  /** Ends what is running before the settings are swapped. */
  beforeChange: () => void;
  onNotice: (message: string) => void;
}): RouteSceneControls & { openingStore: CameraAnimationsStore } {
  const { animations, current, update, select, addAll } = store;
  const now = useMemo(() => captureRouteScene(state, candleSequence, shelf), [state, candleSequence, shelf]);
  const saved = current.scene ?? null;
  const same = useMemo(() => saved !== null && sameRouteScene(saved, now), [saved, now]);

  const live = useRef({ state, candleSequence, now });
  live.current = { state, candleSequence, now };
  /** The settings that the last call-up replaced. */
  const [replaced, setReplaced] = useState<{
    state: StudioState;
    candleSequence: CandleSequenceSettings;
    shelf?: RouteShelfModel[];
  } | null>(null);
  const callUps = useRef(0);

  const apply = useCallback(
    async (route: Pick<CameraAnimation, 'name' | 'scene'>) => {
      const { scene } = route;
      const call = ++callUps.current;
      if (!scene || sameRouteScene(scene, live.current.now)) return;
      const wanted = imagesOf(scene);
      const pictures = await loadRouteImages(wanted);
      if (call !== callUps.current) return; // another route was opened meanwhile
      beforeChange();
      setReplaced({
        state: live.current.state,
        candleSequence: live.current.candleSequence,
        // Only when this route changes it: what is placed later must not vanish on the way back.
        shelf: scene.shelf && live.current.now.shelf,
      });
      setState((prev) => applyRouteScene(prev, scene, pictures));
      setCandleSequence(scene.candleSequence);
      if (scene.shelf) onShelf(scene.shelf);
      onNotice(
        pictures.size < new Set(wanted).size
          ? `「${route.name}」の設定にしました。紙か魔法陣の画像はこのブラウザに無いため、標準の絵になります。`
          : `「${route.name}」に保存した設定にしました`,
      );
    },
    [beforeChange, onNotice, onShelf, setCandleSequence, setState],
  );

  const onSave = useCallback(async () => {
    const { state: shown, now: scene } = live.current;
    update((a) => ({ ...a, scene }), true);
    setReplaced(null);
    const kept = await saveRouteImages(picturesOf(shown));
    onNotice(
      kept
        ? '今の設定をルートに保存しました'
        : '設定を保存しましたが、紙や魔法陣の画像はこのブラウザに保存できませんでした。',
    );
  }, [onNotice, update]);

  const onRemove = useCallback(
    () => update(({ scene: _scene, ...route }) => route, true),
    [update],
  );

  const onRevert = useCallback(() => {
    if (!replaced) return;
    callUps.current++;
    beforeChange();
    const before = replaced;
    setReplaced(null);
    // The camera stays where it is.
    setState((prev) => ({
      ...before.state,
      camera: {
        ...before.state.camera,
        mode: prev.camera.mode,
        fov: prev.camera.fov,
        activeBookmarkId: prev.camera.activeBookmarkId,
      },
    }));
    setCandleSequence(before.candleSequence);
    if (before.shelf) onShelf(before.shelf);
  }, [beforeChange, onShelf, replaced, setCandleSequence, setState]);

  // After a reload the studio starts with its standard settings: the route that is open brings its
  // own, unless something has been changed by hand by then.
  // The placed models are still being read at the start, so the shelf does not count.
  const atStart = useRef<RouteScene>({ ...now, shelf: undefined });
  const started = useRef(false);
  useEffect(() => {
    if (!ready || started.current) return;
    started.current = true;
    void pruneRouteImages(new Set(animations.flatMap((a) => imagesOf(a.scene))));
    if (sameRouteScene(atStart.current, live.current.now)) void apply(current);
  }, [ready, animations, current, apply]);

  const openingStore = useMemo(
    () => ({
      ...store,
      select: (id: string) => {
        select(id);
        const route = animations.find((a) => a.id === id);
        if (route) void apply(route);
      },
      addAll: (routes: CameraAnimation[]) => {
        addAll(routes);
        void apply(routes[0]);
      },
    }),
    [store, select, addAll, animations, apply],
  );

  return {
    saved,
    same,
    onSave: () => void onSave(),
    onApply: () => void apply(current),
    onRemove,
    onRevert: replaced && onRevert,
    openingStore,
  };
}
