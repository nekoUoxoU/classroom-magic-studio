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
  assert.ok(cbMax < middleSeg.zMin - 0.05, `chalkboard ends at ${cbMax}`);
  assert.ok(bbMin > middleSeg.zMax + 0.05, `board starts at ${bbMin}`);
  assert.ok(cbMin < 0 && bbMax > 0);
});

test('corridor boards stay clear of the pillars, doors and the wainscot', () => {
  for (const board of Object.values(CORRIDOR_WALL_RECTS)) {
    const [zMin, zMax] = span(board);
    for (const p of corridorPillars) {
      for (const seg of p.segments) {
        const overlapZ = zMax > seg.zMin && zMin < seg.zMax;
        assert.ok(!overlapZ, `${board.id} overlaps pillar ${p.id}`);
      }
    }
    for (const door of Object.values(CORRIDOR_DOOR_RECTS)) {
      assert.ok(!wallRectsOverlap(board, door, 0.1), `${board.id} too close to ${door.id}`);
    }
    // Chalk tray hangs 3.4 cm below the frame; everything stays above the wainscot cap.
    const trayDrop = board.id === 'corridorChalkboard' ? 0.026 : 0;
    assert.ok(board.y - board.height / 2 - trayDrop > CORRIDOR_WALL_WAINSCOT_TOP);
    assert.ok(board.y + board.height / 2 < CLASSROOM_DIMENSIONS.height - 0.4);
  }
});

test('the 2.10 m chalkboard leaves the attendance rack where it is', () => {
  assert.equal(CORRIDOR_WALL_RECTS.chalkboard.width, 2.1);
  const rack = SCHOOL_EQUIPMENT_LOCATIONS.attendanceRack;
  // Rack: ledge 0.42 wide along the wall, clipboard top ≈ y + 0.25.
  const rackRect = { id: 'rack', x: rack.z, y: rack.y + 0.04, width: 0.44, height: 0.36 };
  assert.ok(!wallRectsOverlap(CORRIDOR_WALL_RECTS.chalkboard, rackRect, 0.1));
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
