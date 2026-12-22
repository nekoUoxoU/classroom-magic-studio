import test from 'node:test';
import assert from 'node:assert/strict';
import { CLASSROOM_DIMENSIONS } from './presets';
import { CURTAIN_TRACK_OFFSET_X, CURTAIN_WALL_OFFSET_X } from './curtainLayout';
import { REAR_EQUIPMENT_RECTS, SCHOOL_EQUIPMENT_LOCATIONS } from './schoolProps';
import {
  WALL_PILLAR_PROTRUSION,
  WALL_PILLAR_WIDTH,
  computeWallPillarSpecs,
  type WallPillarSegment,
} from './wallPillars';
import {
  WINDOW_BAY_CENTERS_Z,
  WINDOW_BAY_COUNT,
  WINDOW_GEOMETRY_SPEC,
  WINDOW_PIER_SPECS,
} from './windAndWindow';

const EPS = 1e-9;
const specs = computeWallPillarSpecs();

function boxesOverlap(a: WallPillarSegment, b: WallPillarSegment): boolean {
  return (
    a.xMin < b.xMax - EPS &&
    a.xMax > b.xMin + EPS &&
    a.yMin < b.yMax - EPS &&
    a.yMax > b.yMin + EPS &&
    a.zMin < b.zMax - EPS &&
    a.zMax > b.zMin + EPS
  );
}

function anySegmentOverlaps(box: WallPillarSegment): boolean {
  return specs.some((s) => s.segments.some((seg) => boxesOverlap(seg, box)));
}

test('three pillars on each long wall: both corners and the middle, evenly spaced', () => {
  assert.equal(specs.length, 6);
  const halfD = CLASSROOM_DIMENSIONS.depth / 2;
  for (const side of ['window', 'corridor'] as const) {
    const zs = specs.filter((s) => s.side === side).map((s) => s.z).sort((a, b) => a - b);
    assert.equal(zs.length, 3);
    assert.ok(Math.abs(zs[1]) < EPS, 'middle pillar at the wall centre');
    assert.ok(Math.abs(zs[1] - zs[0] - (zs[2] - zs[1])) < EPS, 'equal spacing');
    assert.ok(Math.abs(zs[0] - WALL_PILLAR_WIDTH / 2 + halfD) < EPS, 'front corner flush');
    assert.ok(Math.abs(zs[2] + WALL_PILLAR_WIDTH / 2 - halfD) < EPS, 'rear corner flush');
  }
});

test('pillars run from floor to ceiling without gaps and touch their wall', () => {
  for (const spec of specs) {
    const ys = spec.segments.map((s) => [s.yMin, s.yMax]).sort((a, b) => a[0] - b[0]);
    assert.equal(ys[0][0], 0);
    assert.ok(Math.abs(ys[ys.length - 1][1] - CLASSROOM_DIMENSIONS.height) < EPS);
    for (let i = 1; i < ys.length; i++) {
      assert.ok(Math.abs(ys[i][0] - ys[i - 1][1]) < EPS, 'segments are continuous');
    }
    const wallX =
      spec.side === 'window'
        ? CLASSROOM_DIMENSIONS.windowWallX
        : CLASSROOM_DIMENSIONS.corridorWallX;
    for (const seg of spec.segments) {
      assert.ok(seg.xMin <= wallX && seg.xMax >= wallX, `${spec.id} is let into its wall`);
    }
  }
});

test('window-side pillars stay clear of window frames and curtains', () => {
  // Window bay frame rails reach x = -4.924. Curtain folds reach 0.021 m behind the cloth
  // plane (wall + CURTAIN_WALL_OFFSET_X); the track hangs at wall + CURTAIN_TRACK_OFFSET_X.
  // The window sill's front edge is at x = -4.78: pillars stand proud of it.
  const wallX = CLASSROOM_DIMENSIONS.windowWallX;
  const curtainBack = wallX + CURTAIN_WALL_OFFSET_X - 0.021;
  const trackBack = wallX + CURTAIN_TRACK_OFFSET_X - 0.02;
  for (const spec of specs.filter((s) => s.side === 'window')) {
    for (const seg of spec.segments) {
      assert.ok(seg.xMin > -4.924, `${spec.id} behind face clears the window frame`);
      assert.ok(seg.xMax > -4.78 + 0.03, `${spec.id} front face stands proud of the sill`);
      assert.ok(seg.xMax < Math.min(curtainBack, trackBack) - 0.01, `${spec.id} front face clears curtains and track`);
      assert.ok(
        Math.abs(seg.xMax - seg.xMin) >= WALL_PILLAR_PROTRUSION,
        `${spec.id} keeps full depth`,
      );
    }
  }
});

test('corridor-side pillars avoid doors, cleaning locker and floor props', () => {
  // Sliding doors: x 4.84..4.92, z = ±4.5 ± 0.64
  for (const dz of [-4.5, 4.5]) {
    assert.ok(
      !anySegmentOverlaps({
        xMin: 4.84,
        xMax: 4.92,
        yMin: 0,
        yMax: 2.24,
        zMin: dz - 0.64,
        zMax: dz + 0.64,
      }),
      `door at z=${dz}`,
    );
  }

  const cl = REAR_EQUIPMENT_RECTS.cleaningLocker;
  assert.ok(
    !anySegmentOverlaps({
      xMin: cl.x - cl.width / 2,
      xMax: cl.x + cl.width / 2,
      yMin: 0,
      yMax: cl.y + cl.height / 2,
      zMin: cl.zMin,
      zMax: cl.zMax,
    }),
    'cleaning locker',
  );

  const tc = SCHOOL_EQUIPMENT_LOCATIONS.trashCans;
  assert.ok(
    !anySegmentOverlaps({
      xMin: tc.x - 0.15,
      xMax: tc.x + 0.15,
      yMin: 0,
      yMax: 0.62,
      zMin: tc.z - 0.37,
      zMax: tc.z + 0.37,
    }),
    'trash cans',
  );

  // Folded stepladder leaning on the corridor wall at z = 0.65 (rails at ±0.19)
  assert.ok(
    !anySegmentOverlaps({ xMin: 4.7, xMax: 4.9, yMin: 0, yMax: 0.8, zMin: 0.44, zMax: 0.86 }),
    'stepladder',
  );
});

test('middle pillars are 0.60 m wide on both walls; corner pillars keep 0.34 m', () => {
  for (const spec of specs) {
    const w = spec.segments[0].zMax - spec.segments[0].zMin;
    if (Math.abs(spec.z) < EPS) assert.ok(Math.abs(w - 0.6) < EPS, `${spec.id} middle width`);
    else assert.ok(Math.abs(w - WALL_PILLAR_WIDTH) < EPS, `${spec.id} corner width`);
  }
});

test('4 windows: only end and centre piers; frames meet piers and each other without gaps', () => {
  assert.equal(WINDOW_PIER_SPECS.length, 3);
  assert.ok(Math.abs(WINDOW_GEOMETRY_SPEC.bayWidth - 2.64) < 1e-9);
  assert.equal(WINDOW_BAY_COUNT, 4);
  const half = WINDOW_GEOMETRY_SPEC.bayWidth / 2;
  // Walk the window run from the front: pier, bay, pier, bay, ... each starts where the last ended
  const parts: Array<[number, number]> = [
    ...WINDOW_PIER_SPECS.map((p) => [p.z - p.width / 2, p.z + p.width / 2] as [number, number]),
    ...WINDOW_BAY_CENTERS_Z.map((z) => [z - half, z + half] as [number, number]),
  ].sort((a, b) => a[0] - b[0]);
  for (let i = 1; i < parts.length; i++) {
    assert.ok(Math.abs(parts[i][0] - parts[i - 1][1]) < 1e-9, `no gap / overlap at z=${parts[i][0]}`);
  }
  // The end walls reach the room corners: no opening beyond the last windows
  assert.ok(Math.abs(parts[parts.length - 1][1] - CLASSROOM_DIMENSIONS.depth / 2) < 1e-9);
  assert.ok(Math.abs(parts[0][0] + CLASSROOM_DIMENSIONS.depth / 2) < 1e-9);
  // Symmetric, centre pier = centre wall pillar
  assert.deepEqual(WINDOW_BAY_CENTERS_Z.map((z) => Math.round(z * 1000) / 1000), [-4.26, -1.62, 1.62, 4.26]);
  const centrePier = WINDOW_PIER_SPECS.find((p) => Math.abs(p.z) < EPS)!;
  const centrePillar = specs.find((s) => s.side === 'window' && Math.abs(s.z) < EPS)!;
  assert.ok(Math.abs(centrePillar.segments[0].zMax - centrePillar.segments[0].zMin - centrePier.width) < EPS);
  // Sashes: closed they span the frame clear width with a 3 cm meeting overlap
  const g = WINDOW_GEOMETRY_SPEC;
  assert.ok(Math.abs(g.closedSashOffsetZ + g.sashWidth / 2 - g.frameClearWidth / 2) < 1e-9);
  assert.ok(Math.abs(2 * g.sashWidth - g.frameClearWidth - 0.03) < 1e-9);
});
