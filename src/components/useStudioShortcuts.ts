import { useEffect, useRef } from 'react';
import type { WalkInput } from '../studio/cameraWalk';
import { focusKindOf, shortcutFor, type ShortcutAction } from '../studio/shortcuts';

/**
 * Listens for the studio's shortcuts. `onAction` gets one call per press (no key repeat);
 * `onZoom` follows the held ↑ / ↓ keys, `onWalk` the held W A S D and Shift.
 */
export function useStudioShortcuts(
  onAction: (action: ShortcutAction) => void,
  onZoom: (input: -1 | 0 | 1) => void,
  onWalk: (input: WalkInput) => void,
): void {
  const handlers = useRef({ onAction, onZoom, onWalk });
  handlers.current = { onAction, onZoom, onWalk };

  useEffect(() => {
    const held = new Set<string>();
    const pull = (plus: string, minus: string) =>
      (Number(held.has(plus)) - Number(held.has(minus))) as -1 | 0 | 1;
    const updateZoom = () => handlers.current.onZoom(pull('ArrowUp', 'ArrowDown'));
    let fast = false;
    const updateWalk = () =>
      handlers.current.onWalk({ x: pull('KeyD', 'KeyA'), z: pull('KeyW', 'KeyS'), fast });
    const updateHeld = () => {
      updateZoom();
      updateWalk();
    };
    const release = () => {
      if (held.size === 0) return;
      held.clear();
      updateHeld();
    };
    const followShift = (e: KeyboardEvent) => {
      if (e.shiftKey === fast) return;
      fast = e.shiftKey;
      if (held.size > 0) updateWalk();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      followShift(e);
      const action = shortcutFor(e, focusKindOf(document.activeElement));
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      if (action === 'zoomIn' || action === 'zoomOut' || action === 'walk') {
        held.add(e.code);
        updateHeld();
      } else {
        handlers.current.onAction(action);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      followShift(e);
      if (held.delete(e.code)) updateHeld();
    };
    // A button clicked with the mouse keeps the focus, and Space / Enter would press it again
    // instead of running the shortcut. Reaching it with Tab still works as usual.
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0) return; // pressed with the keyboard
      window.setTimeout(() => {
        const el = document.activeElement;
        if (el instanceof HTMLElement && focusKindOf(el) === 'control') el.blur();
      }, 0);
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', release);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', release);
      window.removeEventListener('click', onClick);
    };
  }, []);
}
