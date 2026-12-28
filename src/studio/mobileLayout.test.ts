import assert from 'node:assert/strict';
import test from 'node:test';
import { MOBILE_GROUPS, mobileGroupOf, mobileLayoutFor, sectionChipLabel } from './mobileLayout';

test('phones get the phone layout, upright and sideways', () => {
  assert.equal(mobileLayoutFor({ width: 390, height: 664, coarse: true }), 'portrait');
  assert.equal(mobileLayoutFor({ width: 844, height: 340, coarse: true }), 'landscape');
  assert.equal(mobileLayoutFor({ width: 667, height: 325, coarse: true }), 'landscape');
});

test('computers and tablets keep the desktop layout', () => {
  assert.equal(mobileLayoutFor({ width: 1440, height: 800, coarse: false }), null);
  assert.equal(mobileLayoutFor({ width: 1200, height: 420, coarse: false }), null);
  assert.equal(mobileLayoutFor({ width: 820, height: 1106, coarse: true }), null);
  assert.equal(mobileLayoutFor({ width: 1180, height: 746, coarse: true }), null);
});

test('every settings tab is in exactly one group', () => {
  const tabs = MOBILE_GROUPS.flatMap((g) => g.tabs.map((t) => t.id));
  assert.equal(new Set(tabs).size, tabs.length);
  assert.equal(tabs.length, 10);
  for (const g of MOBILE_GROUPS) for (const t of g.tabs) assert.equal(mobileGroupOf(t.id).id, g.id);
});

test('chip labels leave out the notes in brackets', () => {
  assert.equal(sectionChipLabel('カメラルート（自動で保存されます）'), 'カメラルート');
  assert.equal(sectionChipLabel(' 儀式セットの\n 位置 '), '儀式セットの 位置');
});
