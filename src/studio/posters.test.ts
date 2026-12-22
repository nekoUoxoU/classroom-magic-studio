import test from 'node:test';
import assert from 'node:assert/strict';
import {
  POSTER_KINDS,
  POSTER_KIND_ORDER,
  imageTextureSize,
  posterTextureSize,
  resolvePosterTier,
  textureBytes,
} from './posters/catalog';
import {
  POSTER_SURFACES,
  POSTER_SURFACE_ORDER,
  overlapRatio,
  posterCameraPose,
  posterWorldPlacement,
} from './posters/layout';
import {
  DEFAULT_POSTER_ITEMS,
  createPoster,
  defaultPosterSettings,
  parseSavedPosterSettings,
  placedPosterRect,
  placedPosterSize,
  sanitizePosterSettings,
  serializePosterSettings,
  updatePoster,
} from './posters/settings';
import {
  ANNUAL_EVENTS_R7,
  CALENDAR_2025_MARKS,
  JP_HOLIDAYS,
  isHoliday,
  weekday,
} from './posters/content';
import { checkPosterImageFile } from './posters/posterImageStore';
import { CLASSROOM_DIMENSIONS } from './presets';

const EPS = 1e-9;

test('default posters sit inside their surfaces without covering each other', () => {
  const items = defaultPosterSettings().items;
  assert.equal(items.length, 8);
  for (const p of items) {
    const r = placedPosterRect(p);
    const s = POSTER_SURFACES[p.surface];
    assert.ok(r.u - r.width / 2 >= s.uMin - EPS && r.u + r.width / 2 <= s.uMax + EPS, `${p.id} u`);
    assert.ok(r.v - r.height / 2 >= s.vMin - EPS && r.v + r.height / 2 <= s.vMax + EPS, `${p.id} v`);
  }
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      if (items[i].surface !== items[j].surface) continue;
      assert.equal(
        overlapRatio(placedPosterRect(items[i]), placedPosterRect(items[j])),
        0,
        `${items[i].id} / ${items[j].id}`,
      );
    }
  }
});

test('the 小船町 map is the large centrepiece of the corridor board', () => {
  const map = DEFAULT_POSTER_ITEMS.find((p) => p.kind === 'kofuneMap')!;
  assert.equal(map.surface, 'corridorBoard');
  const size = placedPosterSize(map);
  for (const p of DEFAULT_POSTER_ITEMS) {
    if (p === map) continue;
    const s = placedPosterSize(p);
    assert.ok(size.width * size.height > s.width * s.height, p.id);
  }
});

test('broken saved data falls back safely', () => {
  assert.deepEqual(parseSavedPosterSettings(null), defaultPosterSettings());
  assert.deepEqual(parseSavedPosterSettings('{not json'), defaultPosterSettings());
  assert.deepEqual(parseSavedPosterSettings('{"version":99,"items":[]}'), defaultPosterSettings());
  assert.deepEqual(sanitizePosterSettings({ items: 'x' }), defaultPosterSettings());

  const fixed = sanitizePosterSettings({
    quality: 'ultra',
    items: [
      { id: 'a', kind: 'colorPoster', variant: 99, surface: 'corridorBoard', du: 50, dv: -50, scale: 9, rotationDeg: 40, pin: 'glue' },
      { id: 'a', kind: 'colorPoster', variant: 0, surface: 'corridorBoard' },
      { id: 'b', kind: 'unknown', surface: 'corridorBoard' },
      { id: 'c', kind: 'trafficSafety', surface: 'ceiling' },
      null,
      { id: 'm', kind: 'kofuneMap', surface: 'corridorBoard', image: { type: 'uploaded', id: '', width: 1, height: 1 } },
    ],
  });
  assert.equal(fixed.quality, 'auto');
  assert.deepEqual(fixed.items.map((p) => p.id), ['a', 'm']);
  const a = fixed.items[0];
  assert.equal(a.variant, POSTER_KINDS.colorPoster.variants - 1);
  assert.equal(a.scale, 1.5);
  assert.equal(a.rotationDeg, 5);
  assert.equal(a.pin, 'pushpinRed');
  const r = placedPosterRect(a);
  const s = POSTER_SURFACES.corridorBoard;
  assert.ok(r.u + r.width / 2 <= s.uMax + EPS && r.v - r.height / 2 >= s.vMin - EPS);
  assert.equal(fixed.items[1].image, undefined);
});

test('saved posters round-trip, including an uploaded map picture', () => {
  const base = defaultPosterSettings();
  base.quality = 'standard';
  base.items[0] = updatePoster(base.items[0], {
    image: { type: 'uploaded', id: 'img-1', name: 'map.png', width: 3000, height: 1500 },
  });
  const back = parseSavedPosterSettings(serializePosterSettings(base));
  assert.deepEqual(back, base);
  // A 2:1 picture keeps its ratio on the board.
  const size = placedPosterSize(back.items[0]);
  assert.ok(Math.abs(size.width / size.height - 2) < 1e-9);
});

test('a new poster goes to a free spot, or warns when the surface is full', () => {
  const items = defaultPosterSettings().items;
  const { poster, crowded } = createPoster('colorPoster', 2, 'rearBoard', items);
  assert.equal(crowded, false);
  assert.equal(poster.surface, 'rearBoard');
  let list = [...items];
  let sawCrowded = false;
  for (let i = 0; i < 12; i++) {
    const r = createPoster('kofuneMap', 0, 'corridorBoard', list);
    list = [...list, r.poster];
    if (r.crowded) sawCrowded = true;
  }
  assert.ok(sawCrowded);
  const wall = createPoster('trafficSafety', 0, 'rearWallLeft', []);
  assert.equal(wall.poster.pin, 'tape');
});

test('calendar and events agree with the chalkboard and the festival dates', () => {
  assert.equal(weekday(2025, 10, 24), 5); // 金曜（板書と一致）
  assert.equal(weekday(2025, 10, 25), 6);
  assert.equal(weekday(2025, 10, 26), 0);
  assert.ok(isHoliday(2025, 9, 15) && isHoliday(2025, 11, 24) && isHoliday(2026, 3, 20));
  const fest = ANNUAL_EVENTS_R7.find((e) => e.label === '文化祭')!;
  assert.deepEqual([fest.month, fest.day, fest.endDay], [10, 25, 26]);
  assert.deepEqual(
    CALENDAR_2025_MARKS.filter((m) => m.label === '文化祭').map((m) => m.day),
    [25, 26],
  );
  // School events fall on school days, except the weekend festival and the 8/6 登校日 style days.
  const weekendOk = new Set(['文化祭', '体育祭', '秋の交通安全運動']);
  for (const e of ANNUAL_EVENTS_R7) {
    if (weekendOk.has(e.label)) continue;
    for (let d = e.day; d <= (e.endDay ?? e.day); d++) {
      const wd = weekday(e.year, e.month, d);
      assert.ok(wd !== 0 && wd !== 6, `${e.label} ${e.month}/${d}`);
      assert.ok(!isHoliday(e.year, e.month, d), `${e.label} ${e.month}/${d} holiday`);
    }
  }
  // The year starts in April and runs in date order.
  assert.equal(ANNUAL_EVENTS_R7[0].month, 4);
  for (let i = 1; i < ANNUAL_EVENTS_R7.length; i++) {
    const a = ANNUAL_EVENTS_R7[i - 1];
    const b = ANNUAL_EVENTS_R7[i];
    assert.ok(Date.UTC(a.year, a.month, a.day) <= Date.UTC(b.year, b.month, b.day));
  }
  assert.ok(JP_HOLIDAYS[2025].length >= 16);
});

test('texture sizes and memory stay within the planned budget', () => {
  for (const k of POSTER_KIND_ORDER) {
    const hi = posterTextureSize(k, 'high');
    const st = posterTextureSize(k, 'standard');
    assert.ok(Math.max(hi.width, hi.height) <= 2048);
    assert.ok(st.width < hi.width && st.height < hi.height);
  }
  const mib = (tier: 'high' | 'standard') =>
    DEFAULT_POSTER_ITEMS.reduce((sum, p) => {
      const s = posterTextureSize(p.kind, tier);
      return sum + textureBytes(s.width, s.height);
    }, 0) /
    (1024 * 1024);
  // Shared textures would make it smaller still; this is the worst case of 8 distinct ones.
  assert.ok(mib('high') < 64, `high ${mib('high')}`);
  assert.ok(mib('standard') < 32, `standard ${mib('standard')}`);
  assert.deepEqual(imageTextureSize(4000, 2000, 2048), { width: 2048, height: 1024 });
  assert.deepEqual(imageTextureSize(800, 600, 2048), { width: 800, height: 600 }); // never enlarged
});

test('quality tier: auto follows the device, not the lightweight-rendering switch', () => {
  assert.equal(resolvePosterTier('auto', { phoneLike: true }), 'standard');
  assert.equal(resolvePosterTier('auto', { phoneLike: false }), 'high');
  assert.equal(resolvePosterTier('high', { phoneLike: true }), 'high');
  assert.equal(resolvePosterTier('standard', { phoneLike: false }), 'standard');
});

test('posters face into the room just in front of their wall', () => {
  const { corridorWallX, backWallZ, frontWallZ } = CLASSROOM_DIMENSIONS;
  for (const id of POSTER_SURFACE_ORDER) {
    const s = POSTER_SURFACES[id];
    const p = posterWorldPlacement(s, { u: (s.uMin + s.uMax) / 2, v: (s.vMin + s.vMax) / 2 });
    const [x, , z] = p.position;
    if (s.wall === 'corridor') assert.ok(x < corridorWallX && x > corridorWallX - 0.05);
    if (s.wall === 'rear') assert.ok(z < backWallZ && z > backWallZ - 0.05);
    if (s.wall === 'front') assert.ok(z > frontWallZ && z < frontWallZ + 0.05);
    // local +Z rotated by rotationY equals the normal
    assert.ok(Math.abs(Math.sin(p.rotationY) - p.normal[0]) < 1e-9);
    assert.ok(Math.abs(Math.cos(p.rotationY) - p.normal[2]) < 1e-9);
  }
  // u = viewer's right: on the corridor wall (+X ahead) right is +Z.
  const c = POSTER_SURFACES.corridorBoard;
  assert.ok(posterWorldPlacement(c, { u: 1, v: 1.6 }).position[2] === 1);
  const r = POSTER_SURFACES.rearBoard;
  assert.ok(posterWorldPlacement(r, { u: 1, v: 1.6 }).position[0] === -1);
});

test('the focus camera stays inside the room and looks at the poster', () => {
  for (const p of DEFAULT_POSTER_ITEMS) {
    const pose = posterCameraPose(POSTER_SURFACES[p.surface], placedPosterRect(p), 45);
    const [x, y, z] = pose.position;
    assert.ok(Math.abs(x) <= 4.55 && Math.abs(z) <= 5.95 && y >= 1 && y <= 2.6, p.id);
    const d = Math.hypot(x - pose.target[0], z - pose.target[2]);
    assert.ok(d > 0.7, p.id);
  }
  // A tall phone screen steps further back so the whole map stays in view.
  const map = DEFAULT_POSTER_ITEMS[0];
  const wide = posterCameraPose(POSTER_SURFACES[map.surface], placedPosterRect(map), 45, 16 / 9);
  const tall = posterCameraPose(POSTER_SURFACES[map.surface], placedPosterRect(map), 45, 390 / 844);
  assert.ok(tall.position[0] < wide.position[0]);
  const r = placedPosterRect(map);
  const dist = 4.9 - tall.position[0];
  const halfW = Math.tan((45 * Math.PI) / 360) * (390 / 844) * dist;
  assert.ok(r.width / 2 <= halfW + 1e-6);
});

test('upload check accepts PNG/JPEG/WebP up to 20MB only', () => {
  assert.equal(checkPosterImageFile({ name: 'a.png', type: 'image/png', size: 1000 }), null);
  assert.equal(checkPosterImageFile({ name: 'a.webp', type: '', size: 1000 }), null);
  assert.notEqual(checkPosterImageFile({ name: 'a.svg', type: 'image/svg+xml', size: 1000 }), null);
  assert.notEqual(checkPosterImageFile({ name: 'a.png', type: 'image/png', size: 21 * 1024 * 1024 }), null);
  assert.notEqual(checkPosterImageFile({ name: 'a.png', type: 'image/png', size: 0 }), null);
});
