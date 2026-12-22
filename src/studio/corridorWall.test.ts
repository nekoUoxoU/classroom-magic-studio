import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CORRIDOR_BOARD_DEPTH,
  CORRIDOR_DOOR_RECTS,
  CORRIDOR_WALL_RECTS,
  CORRIDOR_WALL_WAINSCOT_TOP,
  DEFAULT_SCHOOL_PROPS_SETTINGS,
  SCHOOL_EQUIPMENT_LOCATIONS,
  clampSchoolPropsSettings,
  wallRectsOverlap,
} from './schoolProps';
import { CLASSROOM_DIMENSIONS, DEFAULT_BOOKMARKS } from './presets';
import { WALL_PILLAR_PROTRUSION, computeWallPillarSpecs } from './wallPillars';

const span = (r: { x: number; width: number }) => [r.x - r.width / 2, r.x + r.width / 2];
const corridorPillars = computeWallPillarSpecs().filter((p) => p.side === 'corridor');
const middle = corridorPillars.find((p) => p.id === 'corridor-1')!;
const middleSeg = middle.segments[0];

test('the chalkboard is in front of the middle pillar and the green board behind it', () => {
  const [cbMin, cbMax] = span(CORRIDOR_WALL_RECTS.chalkboard);
  const [bbMin, bbMax] = span(CORRIDOR_WALL_RECTS.bulletinBoard);
  assert.equal(middle.z, 0);
  // The chalkboard runs right up to the middle pillar, leaving no strip of bare wall.
  assert.ok(Math.abs(cbMax - middleSeg.zMin) < 1e-9, `chalkboard ends at ${cbMax}`);
  assert.ok(Math.abs(bbMin - middleSeg.zMax) < 1e-9, `board starts at ${bbMin}`);
  assert.ok(cbMin < 0 && bbMax > 0);
});

test('corridor boards stay clear of the pillars, doors and the wainscot', () => {
  for (const board of Object.values(CORRIDOR_WALL_RECTS)) {
    const [zMin, zMax] = span(board);
    for (const p of corridorPillars) {
      for (const seg of p.segments) {
        const overlapZ = zMax > seg.zMin + 1e-9 && zMin < seg.zMax - 1e-9;
        assert.ok(!overlapZ, `${board.id} overlaps pillar ${p.id}`);
      }
    }
    for (const door of Object.values(CORRIDOR_DOOR_RECTS)) {
      assert.ok(!wallRectsOverlap(board, door, 0.1), `${board.id} too close to ${door.id}`);
    }
    // Both boards stand right on the wainscot cap (no gap, no overlap).
    assert.ok(Math.abs(board.y - board.height / 2 - CORRIDOR_WALL_WAINSCOT_TOP) < 1e-9);
    assert.ok(board.y + board.height / 2 < CLASSROOM_DIMENSIONS.height - 0.4);
  }
});

test('both boards leave the same gap to their door', () => {
  const [cbMin] = span(CORRIDOR_WALL_RECTS.chalkboard);
  const [, bbMax] = span(CORRIDOR_WALL_RECTS.bulletinBoard);
  const [, frontDoorMax] = span(CORRIDOR_DOOR_RECTS.frontDoor);
  const [rearDoorMin] = span(CORRIDOR_DOOR_RECTS.rearDoor);
  const frontGap = cbMin - frontDoorMax;
  const rearGap = rearDoorMin - bbMax;
  assert.ok(Math.abs(frontGap - 0.15) < 1e-9, `front gap ${frontGap}`);
  assert.ok(Math.abs(rearGap - frontGap) < 1e-9, `rear gap ${rearGap}`);
});

test('both corridor boards have the same height and top', () => {
  const { chalkboard: cb, bulletinBoard: bb } = CORRIDOR_WALL_RECTS;
  assert.equal(cb.height, bb.height);
  assert.equal(cb.y, bb.y);
});

test('the attendance rack hangs beside the front door, clear of the chalkboard and pillars', () => {
  const rack = SCHOOL_EQUIPMENT_LOCATIONS.attendanceRack;
  // Rack: ledge 0.42 wide along the wall, clipboard top ≈ y + 0.25.
  const rackRect = { id: 'rack', x: rack.z, y: rack.y + 0.04, width: 0.44, height: 0.36 };
  assert.ok(!wallRectsOverlap(CORRIDOR_WALL_RECTS.chalkboard, rackRect, 0.1));
  assert.ok(!wallRectsOverlap(CORRIDOR_DOOR_RECTS.frontDoor, rackRect, 0.05));
  const [rMin, rMax] = span(rackRect);
  for (const p of corridorPillars) {
    for (const seg of p.segments) assert.ok(rMax < seg.zMin || rMin > seg.zMax, p.id);
  }
});

test('boards are thinner than the pillars stand out, so nothing pokes past them', () => {
  assert.ok(CORRIDOR_BOARD_DEPTH.bulletinBoard < WALL_PILLAR_PROTRUSION);
  assert.ok(CORRIDOR_BOARD_DEPTH.chalkboard < WALL_PILLAR_PROTRUSION);
});

test('both corridor boards are shown by default and older settings without the keys show them', () => {
  assert.equal(DEFAULT_SCHOOL_PROPS_SETTINGS.showCorridorChalkboard, true);
  assert.equal(DEFAULT_SCHOOL_PROPS_SETTINGS.showCorridorBulletinBoard, true);
  const { showCorridorChalkboard: _a, showCorridorBulletinBoard: _b, ...older } =
    DEFAULT_SCHOOL_PROPS_SETTINGS;
  const next = clampSchoolPropsSettings(older, {});
  assert.equal(next.showCorridorChalkboard, true);
  assert.equal(next.showCorridorBulletinBoard, true);
  const off = clampSchoolPropsSettings(next, { showCorridorChalkboard: false });
  assert.equal(off.showCorridorChalkboard, false);
  assert.equal(off.showCorridorBulletinBoard, true);
});

test('a default bookmark looks at the corridor wall', () => {
  const bm = DEFAULT_BOOKMARKS.find((b) => b.id === 'preset-corridor-wall');
  assert.ok(bm);
  assert.ok(bm.target[0] > bm.position[0] + 5, 'faces +X (the corridor wall)');
});
