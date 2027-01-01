import React from 'react';
import { ChevronDown, ChevronUp, Copy } from 'lucide-react';
import { sparkSettingsOf, type SparkSettings } from '../studio/sparkSettings';
import type { MagicSettings } from '../studio/types';
import { MiniToggle, SMALL_BUTTON } from './panelControls';
import { SparkSettingsControls } from './SparkSettingsControls';

/** One 火花 of the timeline: as in the magic tab, or with settings of its own. */
export const SparkCueSettings: React.FC<{
  cueId: string;
  /** 1 = the first burst of the route. */
  number: number;
  sparks: SparkSettings | undefined;
  /** What the burst before this one looks like; null = this is the first. */
  previous: SparkSettings | null;
  magic: MagicSettings;
  open: boolean;
  onToggleOpen: () => void;
  /** `ownStep`: a change that is one step back of its own. */
  onChange: (sparks: SparkSettings | undefined, ownStep: boolean) => void;
}> = ({ cueId, number, sparks, previous, magic, open, onToggleOpen, onChange }) => {
  const Chevron = open ? ChevronUp : ChevronDown;
  return (
    <div className="mt-1.5 border-t border-white/8 pt-1.5">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggleOpen}
        className={`${SMALL_BUTTON} w-full justify-between!`}
      >
        <span>{number}回目の火花の設定</span>
        <span className={`flex items-center gap-1 ${sparks ? 'text-[#f5ca73]' : 'text-zinc-400'}`}>
          {sparks ? 'この回だけの設定' : 'タブと同じ'}
          <Chevron className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </button>
      {open && (
        <div className="mt-1.5 space-y-1.5">
          <MiniToggle
            id={`${cueId}-own-sparks`}
            label="この回だけ設定を変える"
            description={
              sparks
                ? '紙・魔法陣タブの設定を変えても、この火花は変わりません'
                : '今は紙・魔法陣タブの設定で出ます。オンにすると、その設定を写して始めます'
            }
            checked={sparks !== undefined}
            onChange={(own) => onChange(own ? sparkSettingsOf(magic) : undefined, true)}
          />
          {sparks && (
            <>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  className={SMALL_BUTTON}
                  disabled={!previous}
                  onClick={() => previous && onChange(previous, true)}
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  前の火花から写す
                </button>
                <button type="button" className={SMALL_BUTTON} onClick={() => onChange(sparkSettingsOf(magic), true)}>
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  タブから写す
                </button>
              </div>
              <SparkSettingsControls
                magic={magic}
                sparks={sparks}
                idPrefix={`${cueId}-`}
                onChange={(patch) => onChange({ ...sparks, ...patch }, false)}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};
