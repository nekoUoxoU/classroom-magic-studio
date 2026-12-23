import { useEffect, useRef } from 'react';
import { focusKindOf, shortcutFor, type ShortcutAction } from '../studio/shortcuts';

/**
 * Listens for the studio's shortcuts. `onAction` gets one call per press (no key repeat);
 * `onZoom` follows the held ↑ / ↓ keys.
 */
export function useStudioShortcuts(
  onAction: (action: ShortcutAction) => void,
  onZoom: (input: -1 | 0 | 1) => void,
): void {
  const handlers = useRef({ onAction, onZoom });
  handlers.current = { onAction, onZoom };

  useEffect(() => {
    const held = new Set<string>();
    const updateZoom = () =>
      handlers.current.onZoom(
        (Number(held.has('ArrowUp')) - Number(held.has('ArrowDown'))) as -1 | 0 | 1,
      );
    const release = () => {
      if (held.size === 0) return;
      held.clear();
      updateZoom();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      const action = shortcutFor(e, focusKindOf(document.activeElement));
      if (!action) return;
      e.preventDefault();
      if (e.repeat) return;
      if (action === 'zoomIn' || action === 'zoomOut') {
        held.add(e.code);
        updateZoom();
      } else {
        handlers.current.onAction(action);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (held.delete(e.code)) updateZoom();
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
