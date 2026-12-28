import type { InspectorTab } from './types';

/** How the studio is laid out on a phone; null = the desktop layout. */
export type MobileLayout = 'portrait' | 'landscape' | null;

/** Narrow windows, and phones held sideways (wide, but very low). Tablets keep the desktop layout. */
export function mobileLayoutFor(view: { width: number; height: number; coarse: boolean }): MobileLayout {
  const { width, height, coarse } = view;
  if (width >= 768 && !(coarse && height <= 500)) return null;
  return width > height ? 'landscape' : 'portrait';
}

export type MobileGroupId = 'camera' | 'light' | 'ritual' | 'room' | 'movie';

/** The five entries of the phone's bar, and the settings tabs behind each. */
export const MOBILE_GROUPS: Array<{
  id: MobileGroupId;
  label: string;
  tabs: Array<{ id: InspectorTab; label: string }>;
}> = [
  { id: 'camera', label: 'カメラ', tabs: [{ id: 'CAMERA', label: 'カメラ' }] },
  {
    id: 'light',
    label: '光・時間',
    tabs: [
      { id: 'ENVIRONMENT', label: '時間帯・天気' },
      { id: 'LIGHTING', label: '光と影' },
    ],
  },
  {
    id: 'ritual',
    label: '儀式',
    tabs: [
      { id: 'MAGIC', label: '紙・魔法陣' },
      { id: 'CANDLES', label: '蝋燭' },
    ],
  },
  {
    id: 'room',
    label: '教室・外',
    tabs: [
      { id: 'SCENE', label: '教室' },
      { id: 'EXTERIOR', label: '外の景色' },
      { id: 'SKYBOX', label: '空の画像' },
      { id: 'ASSET MANAGER', label: '3Dモデル' },
    ],
  },
  { id: 'movie', label: '動画', tabs: [{ id: 'ANIMATION', label: 'カメラ動画' }] },
];

export function mobileGroupOf(tab: InspectorTab) {
  return MOBILE_GROUPS.find((g) => g.tabs.some((t) => t.id === tab)) ?? MOBILE_GROUPS[0];
}

/** Heading of a settings section, short enough for a chip. */
export function sectionChipLabel(heading: string): string {
  return heading.replace(/[（(][^）)]*[）)]/g, '').replace(/\s+/g, ' ').trim();
}
