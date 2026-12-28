/** Keyboard shortcuts of the studio view (letters by key position, so Japanese input is fine). */
export type ShortcutAction =
  | 'zoomIn'
  | 'zoomOut'
  | 'walk'
  | 'sparks'
  | 'candleSequence'
  | 'thunder'
  | 'ceiling'
  | 'magicCircle'
  | 'playAnimation'
  | 'togglePanel'
  | 'undo'
  | 'redo'
  | 'cameraOverhead'
  | 'cameraAngle'
  | 'cameraCloseup'
  | 'cameraFree';

const BY_CODE: Record<string, ShortcutAction> = {
  ArrowUp: 'zoomIn',
  ArrowDown: 'zoomOut',
  KeyW: 'walk',
  KeyA: 'walk',
  KeyS: 'walk',
  KeyD: 'walk',
  Space: 'sparks',
  Enter: 'candleSequence',
  NumpadEnter: 'candleSequence',
  KeyK: 'thunder',
  KeyL: 'ceiling',
  KeyM: 'magicCircle',
  KeyP: 'playAnimation',
  KeyH: 'togglePanel',
  Digit1: 'cameraOverhead',
  Digit2: 'cameraAngle',
  Digit3: 'cameraCloseup',
  Digit4: 'cameraFree',
};

/** What currently has the keyboard focus, as far as shortcuts care. */
export type FocusKind = 'none' | 'typing' | 'choice' | 'slider' | 'control';

/** The shortcut for a key press, or null when the focused control needs the key itself. */
export function shortcutFor(
  e: {
    code: string;
    key?: string;
    ctrlKey?: boolean;
    metaKey?: boolean;
    altKey?: boolean;
    shiftKey?: boolean;
    isComposing?: boolean;
  },
  focus: FocusKind,
): ShortcutAction | null {
  // Text fields undo their own typing.
  if (e.altKey || e.isComposing || focus === 'typing') return null;
  if (e.ctrlKey || e.metaKey) {
    const is = (letter: string) => e.key?.toLowerCase() === letter || e.code === `Key${letter.toUpperCase()}`;
    if (is('z')) return e.shiftKey ? 'redo' : 'undo';
    return is('y') ? 'redo' : null;
  }
  if (focus === 'choice') return null;
  // A button reached with Tab is pressed by Space / Enter.
  if (focus === 'control' && (e.code === 'Space' || e.code === 'Enter')) return null;
  return BY_CODE[e.code] ?? null;
}

export function focusKindOf(el: Element | null): FocusKind {
  if (!(el instanceof HTMLElement) || el === document.body) return 'none';
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return 'typing';
  if (el.tagName === 'SELECT') return 'choice';
  if (el.tagName === 'INPUT') {
    const type = (el as HTMLInputElement).type;
    // Sliders keep ← → for fine steps; ↑ ↓ always move the camera.
    if (type === 'range') return 'slider';
    return type === 'checkbox' || type === 'radio' || type === 'button' ? 'control' : 'typing';
  }
  return ['BUTTON', 'A', 'SUMMARY'].includes(el.tagName) ? 'control' : 'none';
}

export const SHORTCUT_HINTS: Array<{ keys: string; label: string }> = [
  { keys: 'W A S D', label: '移動（Shiftで速く）' },
  { keys: '↑ ↓', label: 'アップ / ルーズ' },
  { keys: 'Space', label: '火花' },
  { keys: 'Enter', label: '蝋燭の再生' },
  { keys: 'K', label: '雷' },
  { keys: 'L', label: '電気' },
  { keys: 'M', label: '魔法陣' },
];
