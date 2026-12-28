import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MagicExportSection } from '../components/MagicExportSection';
import {
  computeAspectLockedHeight,
  computeDurationFromSpeed,
} from './magicExport';
import {
  MAGIC_EXPORT_MIN_PROGRESS_SPAN,
  MAGIC_EXPORT_PHASE_LABELS,
  applyMagicExportConfigPatch,
  isMagicExportRunning,
  summarizeMagicExport,
} from './magicExportSection';
import {
  DEFAULT_MAGIC_EXPORT_CONFIG,
  INITIAL_MAGIC_EXPORT_PROGRESS,
  type MagicExportPhase,
} from './magicExportTypes';
import { DEFAULT_STUDIO_STATE } from './presets';
import type { MagicSettings } from './types';

const base = DEFAULT_MAGIC_EXPORT_CONFIG;

test('export section: playback speed re-derives clip duration and frame count', () => {
  const next = applyMagicExportConfigPatch(base, { playbackSpeed: 2 });
  assert.equal(next.playbackSpeed, 2);
  assert.equal(next.durationSec, computeDurationFromSpeed(2, 0, 1));
  assert.equal(summarizeMagicExport(next).totalFrames, Math.round(next.durationSec * 30));
});

test('export section: a direct duration edit is kept without changing speed', () => {
  const next = applyMagicExportConfigPatch(base, { durationSec: 0.4 });
  assert.equal(next.durationSec, 0.4);
  assert.equal(next.playbackSpeed, base.playbackSpeed);
  assert.equal(summarizeMagicExport(next).totalFrames, 12);
});

test('export section: start/end progress keep a minimum span and retime the clip', () => {
  const start = applyMagicExportConfigPatch(base, { startProgress: 1 });
  assert.ok(start.startProgress <= start.endProgress - MAGIC_EXPORT_MIN_PROGRESS_SPAN + 1e-9);
  assert.equal(
    start.durationSec,
    computeDurationFromSpeed(start.playbackSpeed, start.startProgress, start.endProgress),
  );

  const narrowed = applyMagicExportConfigPatch(
    applyMagicExportConfigPatch(base, { startProgress: 0.6 }),
    { endProgress: 0.2 },
  );
  assert.equal(narrowed.startProgress, 0.6);
  assert.ok(narrowed.endProgress >= 0.6 + MAGIC_EXPORT_MIN_PROGRESS_SPAN - 1e-9);
});

test('export section: custom size is clamped and aspect-locked like the engine expects', () => {
  const custom = applyMagicExportConfigPatch(base, {
    resolutionPreset: 'custom',
    customWidth: 1001,
  });
  assert.equal(custom.customWidth % 2, 0);
  assert.equal(custom.customHeight, computeAspectLockedHeight(custom.customWidth));
  const dims = summarizeMagicExport(custom);
  assert.equal(dims.width, custom.customWidth);
  assert.equal(dims.height, custom.customHeight);

  const free = applyMagicExportConfigPatch(custom, {
    keepAspectRatio: false,
    customWidth: 99999,
    customHeight: 10,
  });
  assert.equal(free.customWidth, 3840);
  assert.equal(free.customHeight, 256);
});

test('export section: running phases and labels cover every export phase', () => {
  const phases: MagicExportPhase[] = [
    'idle',
    'rendering',
    'zipping',
    'encoding',
    'completed',
    'cancelled',
    'error',
  ];
  for (const p of phases) {
    assert.ok(MAGIC_EXPORT_PHASE_LABELS[p].length > 0);
  }
  assert.deepEqual(
    phases.filter(isMagicExportRunning),
    ['rendering', 'zipping', 'encoding'],
  );
});

function renderSection(magic: MagicSettings): string {
  return renderToStaticMarkup(
    React.createElement(MagicExportSection, {
      magic,
      onExport: async () => INITIAL_MAGIC_EXPORT_PROGRESS,
      onCancelExport: () => {},
      onErrorNotice: () => {},
    }),
  );
}

test('export section: renders the settings form with default frame count and no progress card', () => {
  const html = renderSection(DEFAULT_STUDIO_STATE.magic);
  assert.match(html, /2D透過アニメーション書き出し/);
  assert.match(html, /透過PNG連番 \(ZIP\)/);
  assert.match(html, /1920×1080px/);
  assert.match(html, /透過2D素材を書き出す \(72枚\)/);
  assert.match(html, /2\.4 秒</);
  assert.match(html, /72フレーム/);
  assert.doesNotMatch(html, /role="status"/);
  // No MediaRecorder in Node: WebM must be offered as unavailable, with the reason.
  assert.match(html, /<button[^>]*disabled=""[^>]*title="[^"]*WebM[^"]*"/);
});

test('export section: warns that bloom has no effect when every glow is off', () => {
  const noGlow: MagicSettings = {
    ...DEFAULT_STUDIO_STATE.magic,
    circleGlowEnabled: false,
    burnGlowEnabled: false,
  };
  assert.match(renderSection(noGlow), /ブルームは書き出しに適用されません/);
  const glow: MagicSettings = {
    ...DEFAULT_STUDIO_STATE.magic,
    burnGlowEnabled: true,
  };
  assert.doesNotMatch(renderSection(glow), /ブルームは書き出しに適用されません/);
});
