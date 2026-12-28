import React, { useEffect, useRef, useState } from 'react';
import {
  Clapperboard,
  Flame,
  Lightbulb,
  ListPlus,
  School,
  Sparkles,
  Sun,
  Video,
  WandSparkles,
  Zap,
  type LucideIcon,
} from 'lucide-react';
import {
  MOBILE_GROUPS,
  mobileGroupOf,
  sectionChipLabel,
  type MobileGroupId,
  type MobileLayout,
} from '../studio/mobileLayout';
import type { ShortcutAction } from '../studio/shortcuts';
import type { InspectorTab } from '../studio/types';

const GROUP_ICONS: Record<MobileGroupId, LucideIcon> = {
  camera: Video,
  light: Sun,
  ritual: Flame,
  room: School,
  movie: Clapperboard,
};

/** The phone's main bar: five groups of settings. Pressing the open one closes it. */
export const MobileNav: React.FC<{
  layout: MobileLayout;
  activeTab: InspectorTab;
  isOpen: boolean;
  onOpenTab: (tab: InspectorTab) => void;
  onClose: () => void;
}> = ({ layout, activeTab, isOpen, onOpenTab, onClose }) => {
  /** Each group opens where it was left. */
  const lastTab = useRef<Partial<Record<MobileGroupId, InspectorTab>>>({});
  const active = mobileGroupOf(activeTab);
  lastTab.current[active.id] = activeTab;
  return (
    <nav
      aria-label="設定の分類"
      className={`mobile-nav z-20 flex shrink-0 bg-[#10131a] ${
        layout === 'landscape' ? 'flex-col border-l' : 'border-t'
      } border-white/10`}
    >
      {MOBILE_GROUPS.map((g) => {
        const Icon = GROUP_ICONS[g.id];
        // The timeline stays on screen while its settings are closed.
        const current = active.id === g.id && (isOpen || g.id === 'movie');
        const open = active.id === g.id && isOpen;
        return (
          <button
            key={g.id}
            type="button"
            id={`mobile-nav-${g.id}`}
            aria-expanded={open}
            onClick={() => (open ? onClose() : onOpenTab(lastTab.current[g.id] ?? g.tabs[0].id))}
            className={`flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-xs whitespace-nowrap ${
              current ? 'text-[#f0b84c]' : 'text-zinc-300'
            }`}
          >
            <Icon className="h-[22px] w-[22px]" aria-hidden="true" />
            {g.label}
          </button>
        );
      })}
    </nav>
  );
};

const EFFECTS: Array<{ action: ShortcutAction; label: string; icon: LucideIcon }> = [
  { action: 'magicCircle', label: '魔法陣', icon: Sparkles },
  { action: 'sparks', label: '火花', icon: WandSparkles },
  { action: 'candleSequence', label: '蝋燭', icon: Flame },
  { action: 'thunder', label: '雷', icon: Zap },
  { action: 'ceiling', label: '電気', icon: Lightbulb },
];

/** One-tap effects over the view: what M, Space, Enter, K and L do on a keyboard. */
export const MobileEffects: React.FC<{
  layout: MobileLayout;
  /** Space taken by the timeline below (px). */
  bottom: number;
  onEffect: (action: ShortcutAction) => void;
  /** With the timeline open: whether pressed effects are put into it. */
  capture?: { on: boolean; onToggle: () => void };
}> = ({ layout, bottom, onEffect, capture }) => {
  if (layout === 'landscape') return <SideEffects beside={bottom > 0} onEffect={onEffect} capture={capture} />;
  return (
    <div
      className="pointer-events-none absolute inset-x-3 z-10 flex flex-col items-center gap-2"
      style={{ bottom: bottom + 12 }}
    >
      {capture && (
        <button
          type="button"
          aria-pressed={capture.on}
          onClick={capture.onToggle}
          className={`pointer-events-auto h-10 rounded-full border px-4 text-[13px] ${
            capture.on
              ? 'border-rose-400/70 bg-rose-950/90 text-rose-100'
              : 'border-white/15 bg-[#10131a]/92 text-zinc-200'
          }`}
        >
          {capture.on ? '押した演出を打ち込み中' : '押した演出を打ち込む'}
        </button>
      )}
      <div
        role="group"
        aria-label="演出"
        className="flex w-full max-w-[420px] gap-2"
      >
        <EffectTiles className="h-14 flex-1" onEffect={onEffect} />
      </div>
    </div>
  );
};

const TILE =
  'pointer-events-auto flex flex-col items-center justify-center gap-0.5 rounded-xl border text-xs active:bg-[#2a2f3c]';

const EffectTiles: React.FC<{ className: string; onEffect: (action: ShortcutAction) => void }> = ({
  className,
  onEffect,
}) => (
  <>
    {EFFECTS.map(({ action, label, icon: Icon }) => (
      <button
        key={action}
        type="button"
        id={`mobile-effect-${action}`}
        onClick={() => onEffect(action)}
        className={`${TILE} border-white/10 bg-[#10131a]/88 text-zinc-100 ${className}`}
      >
        <Icon className="h-5 w-5 text-[#f0b84c]" aria-hidden="true" />
        {label}
      </button>
    ))}
  </>
);

/** Phone held sideways: down the left edge, or in the empty space beside the video frame. */
const SideEffects: React.FC<{
  beside: boolean;
  onEffect: (action: ShortcutAction) => void;
  capture?: { on: boolean; onToggle: () => void };
}> = ({ beside, onEffect, capture }) => (
  <div
    role="group"
    aria-label="演出"
    className={`mobile-side-effects pointer-events-none absolute left-2 top-3 z-10 grid gap-1.5 ${
      beside ? 'grid-cols-3' : 'grid-cols-1'
    }`}
  >
    <EffectTiles className={beside ? 'h-14 w-14' : 'mobile-effect-tile w-14'} onEffect={onEffect} />
    {capture && (
      <button
        type="button"
        aria-pressed={capture.on}
        aria-label="押した演出をタイムラインに打ち込む"
        onClick={capture.onToggle}
        className={`${TILE} h-14 w-14 ${
          capture.on ? 'border-rose-400/70 bg-rose-950/90 text-rose-100' : 'border-white/15 bg-[#10131a]/92 text-zinc-200'
        }`}
      >
        <ListPlus className="h-5 w-5" aria-hidden="true" />
        打ち込む
      </button>
    )}
  </div>
);

const CHIP = 'h-9 shrink-0 rounded-full px-3.5 text-[13px] whitespace-nowrap';

/** Top of the phone's settings sheet: grip, the tabs of the group, and a chip per section. */
export const MobileSheetHeader: React.FC<{
  layout: MobileLayout;
  activeTab: InspectorTab;
  onChangeTab: (tab: InspectorTab) => void;
  tall: boolean;
  onChangeTall: (tall: boolean) => void;
  onClose: () => void;
  scrollRef: React.RefObject<HTMLDivElement | null>;
}> = ({ layout, activeTab, onChangeTab, tall, onChangeTall, onClose, scrollRef }) => {
  const group = mobileGroupOf(activeTab);
  const [sections, setSections] = useState<string[]>([]);
  const [section, setSection] = useState(0);
  const chipsRef = useRef<HTMLDivElement>(null);
  const headings = () =>
    [...(scrollRef.current?.querySelectorAll('h3') ?? [])].filter((h) => sectionChipLabel(h.textContent ?? ''));

  // The chips follow the headings that are really there, so new sections need no list here.
  useEffect(() => {
    const box = scrollRef.current;
    if (!box) return;
    box.scrollTop = 0;
    const read = () => {
      const next = headings().map((h) => sectionChipLabel(h.textContent ?? ''));
      setSections((prev) => (prev.join('\n') === next.join('\n') ? prev : next));
    };
    const follow = () => {
      const top = box.getBoundingClientRect().top + 40;
      const atEnd = box.scrollTop > 0 && box.scrollTop + box.clientHeight >= box.scrollHeight - 2;
      const list = headings();
      const passed = list.filter((h) => h.getBoundingClientRect().top <= top).length;
      setSection(atEnd ? list.length - 1 : Math.max(0, passed - 1));
    };
    read();
    follow();
    const observer = new MutationObserver(read);
    observer.observe(box, { childList: true, subtree: true });
    box.addEventListener('scroll', follow, { passive: true });
    return () => {
      observer.disconnect();
      box.removeEventListener('scroll', follow);
    };
  }, [activeTab]);

  useEffect(() => {
    const row = chipsRef.current;
    const chip = row?.children[section];
    if (!row || !(chip instanceof HTMLElement)) return;
    row.scrollTo({ left: chip.offsetLeft - row.clientWidth / 2 + chip.offsetWidth / 2, behavior: 'smooth' });
  }, [section, sections]);

  const jump = (i: number) => {
    const box = scrollRef.current;
    const h = headings()[i];
    if (!box || !h) return;
    box.scrollTop += h.getBoundingClientRect().top - box.getBoundingClientRect().top - 12;
  };

  const gripStart = useRef<number | null>(null);
  const gripEnd = (clientY: number) => {
    if (gripStart.current === null) return;
    const dy = clientY - gripStart.current;
    gripStart.current = null;
    if (dy < -24) onChangeTall(true);
    else if (dy <= 24) onChangeTall(!tall);
    else if (tall) onChangeTall(false);
    else onClose();
  };

  return (
    <div className="shrink-0 border-b border-white/10">
      {layout === 'portrait' ? (
        <button
          type="button"
          id="mobile-sheet-grip"
          aria-label={tall ? '設定を低くする' : '設定を高くする'}
          onPointerDown={(e) => {
            gripStart.current = e.clientY;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerUp={(e) => e.pointerType !== 'touch' && gripEnd(e.clientY)}
          // Closing removes the grip. Before `touchend` that would cost the next tap its click.
          onTouchEnd={(e) => gripEnd(e.changedTouches[0].clientY)}
          onPointerCancel={() => (gripStart.current = null)}
          onClick={(e) => e.detail === 0 && onChangeTall(!tall)}
          className="flex h-6 w-full touch-none items-center justify-center"
        >
          <span className="h-[5px] w-10 rounded-full bg-white/30" />
        </button>
      ) : (
        <div className="h-2" />
      )}
      {group.tabs.length > 1 && (
        <div role="tablist" aria-label={group.label} className="flex px-2">
          {group.tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={t.id === activeTab}
              onClick={() => onChangeTab(t.id)}
              className={`h-10 flex-1 border-b-2 px-1 text-[13px] whitespace-nowrap ${
                t.id === activeTab
                  ? 'border-[#e5a93c] font-semibold text-[#f5ca73]'
                  : 'border-transparent text-zinc-300'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      )}
      {sections.length > 1 && (
        <div ref={chipsRef} aria-label="項目へ移動" role="group" className="mobile-chips relative flex gap-1.5 overflow-x-auto px-3 py-1.5">
          {sections.map((label, i) => (
            <button
              key={`${i}-${label}`}
              type="button"
              aria-current={i === section}
              onClick={() => jump(i)}
              className={`${CHIP} ${
                i === section ? 'bg-[#e5a93c] font-semibold text-zinc-950' : 'bg-white/8 text-zinc-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

const isRange = (t: EventTarget | null): t is HTMLInputElement =>
  t instanceof HTMLInputElement && t.type === 'range';

/** Sets a slider the way a finger does, so React hears about it. */
function setRangeValue(slider: HTMLInputElement, value: string): void {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set?.call(slider, value);
  slider.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Finger travel (px) before it counts as dragging the slider, or as scrolling the list. */
const DRAG_PX = 6;

/**
 * Sliders under a finger. While one is dragged sideways, everything else steps aside and the
 * view takes the whole screen (`fullView`; see `data-adjusting` in index.css). A finger that
 * scrolls the list and only happens to start on a slider leaves its value as it was.
 */
export function useSheetSliders(
  sheetRef: React.RefObject<HTMLElement | null>,
  enabled: boolean,
  fullView: boolean,
): void {
  useEffect(() => {
    const sheet = sheetRef.current;
    const root = sheet?.closest<HTMLElement>('.mobile-ui');
    if (!enabled || !sheet || !root) return;
    let held: { slider: HTMLInputElement; value: string; x: number; y: number; as: 'press' | 'drag' | 'scroll' } | null =
      null;
    let shown: Element | null = null;

    const start = (e: TouchEvent) => {
      const t = e.touches[0];
      held =
        e.touches.length === 1 && isRange(e.target)
          ? { slider: e.target, value: e.target.value, x: t.clientX, y: t.clientY, as: 'press' }
          : null;
    };
    // The browser may already have moved the knob to where the finger landed.
    const keepValue = () => {
      if (held && held.slider.value !== held.value) setRangeValue(held.slider, held.value);
    };
    const move = (e: TouchEvent) => {
      if (!held || held.as === 'drag') return;
      const dx = Math.abs(e.touches[0].clientX - held.x);
      const dy = Math.abs(e.touches[0].clientY - held.y);
      if (held.as === 'press') {
        if (Math.max(dx, dy) < DRAG_PX) return;
        held.as = dy > dx ? 'scroll' : 'drag';
      }
      if (held.as === 'scroll') {
        keepValue();
        return;
      }
      if (!fullView) return;
      shown = held.slider.closest('[data-slider]') ?? held.slider;
      // The sheet leaves the flow, so it needs its present size written down.
      sheet.style.width = `${sheet.offsetWidth}px`;
      sheet.style.height = `${sheet.offsetHeight}px`;
      shown.setAttribute('data-adjusted', '');
      root.setAttribute('data-adjusting', '');
    };
    const end = () => {
      if (held?.as === 'scroll') keepValue();
      held = null;
      if (!shown) return;
      shown.removeAttribute('data-adjusted');
      root.removeAttribute('data-adjusting');
      sheet.style.width = '';
      sheet.style.height = '';
      shown = null;
    };
    const passive = { passive: true };
    sheet.addEventListener('touchstart', start, passive);
    window.addEventListener('touchmove', move, passive);
    window.addEventListener('touchend', end);
    window.addEventListener('touchcancel', end);
    return () => {
      end();
      sheet.removeEventListener('touchstart', start);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', end);
      window.removeEventListener('touchcancel', end);
    };
  }, [sheetRef, enabled, fullView]);
}
