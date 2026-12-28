import { createContext, useContext, useEffect, useState } from 'react';
import { mobileLayoutFor, type MobileLayout } from '../studio/mobileLayout';

export function readMobileLayout(): MobileLayout {
  if (typeof window === 'undefined') return null;
  return mobileLayoutFor({
    width: window.innerWidth,
    height: window.innerHeight,
    coarse: window.matchMedia?.('(pointer: coarse)').matches ?? false,
  });
}

/** Follows the window: turning the phone switches between portrait and landscape. */
export function useMobileLayout(): MobileLayout {
  const [layout, setLayout] = useState(readMobileLayout);
  useEffect(() => {
    const update = () => {
      // The on-screen keyboard makes the window low; that is not a turned phone.
      const el = document.activeElement;
      if (el instanceof HTMLTextAreaElement || (el instanceof HTMLInputElement && el.type !== 'range')) return;
      setLayout(readMobileLayout());
    };
    window.addEventListener('resize', update);
    document.addEventListener('focusout', update);
    return () => {
      window.removeEventListener('resize', update);
      document.removeEventListener('focusout', update);
    };
  }, []);
  return layout;
}

/** True inside the phone layout: controls are laid out for fingers. */
export const TouchUiContext = createContext(false);
export const useTouchUi = () => useContext(TouchUiContext);
