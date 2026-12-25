import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CAMERA_MODE_LABELS,
  DEFAULT_STUDIO_STATE,
  DESK_DIMENSIONS,
  RITUAL_DESK_POS,
  TIME_OF_DAY_ORDER,
  TIME_OF_DAY_PRESETS,
  clamp,
  computeCameraPoseForMode,
  computeClassroomDeskGrid,
  computeStudentChairPose,
  computeStudentDeskPose,
  createCameraBookmark,
  getEnvironmentPreset,
  isStudentChairAskew,
  isStudentChairTucked,
  normalizeFov,
  sanitizeBookmarkName,
} from './presets';

test('default studio state starts in overhead mode facing the ritual desk', () => {
  assert.equal(DEFAULT_STUDIO_STATE.camera.mode, 'overhead');
  const pose = computeCameraPoseForMode('overhead', DEFAULT_STUDIO_STATE.camera.fov);
  assert.ok(pose.position[1] > DESK_DIMENSIONS.height + 0.5);
  assert.equal(pose.target[0], RITUAL_DESK_POS.x);
  assert.equal(pose.target[2], RITUAL_DESK_POS.z);
  // Slight Z offset prevents OrbitControls gimbal lock while keeping top-down framing
  assert.ok(Math.abs(pose.position[2] - RITUAL_DESK_POS.z) < 0.1);
});

test('all six time-of-day presets (魔界 last) exist with distinct lighting and sky colors', () => {
  assert.deepEqual(TIME_OF_DAY_ORDER, ['morning', 'day', 'evening', 'night', 'midnight', 'makai']);
  const skyColors = new Set<string>();
  for (const tod of TIME_OF_DAY_ORDER) {
    const preset = getEnvironmentPreset(tod);
    assert.equal(preset.id, tod);
    assert.ok(preset.sunIntensity > 0);
    assert.ok(preset.skyTopColor.startsWith('#'));
    skyColors.add(preset.skyTopColor);
  }
  assert.equal(skyColors.size, 6);
  assert.ok(TIME_OF_DAY_PRESETS.day.sunIntensity > TIME_OF_DAY_PRESETS.midnight.sunIntensity);
});

test('魔界 lights the room like night (red sky does not brighten the classroom)', () => {
  const night = TIME_OF_DAY_PRESETS.night;
  const makai = TIME_OF_DAY_PRESETS.makai;
  assert.equal(makai.labelJa, '魔界');
  for (const key of ['sunIntensity', 'hemiIntensity', 'windowFillIntensity', 'ambientIntensity', 'volumetricIntensity'] as const) {
    assert.ok(makai[key] <= night[key] * 1.1, `${key}: ${makai[key]} vs night ${night[key]}`);
  }
  assert.equal(makai.sunDiscIntensity, 0); // the ordinary sun / moon disc is replaced by the black moon
  assert.equal(makai.defaultCeilingLightsOn, false);
});

test('the existing five presets keep their values', () => {
  const p = TIME_OF_DAY_PRESETS;
  assert.deepEqual(
    [p.morning.skyTopColor, p.day.skyTopColor, p.evening.skyTopColor, p.night.skyTopColor, p.midnight.skyTopColor],
    ['#5c89c4', '#3176c9', '#2d3561', '#091124', '#02040a'],
  );
  assert.deepEqual(
    [p.night.sunIntensity, p.night.hemiIntensity, p.night.windowFillIntensity, p.night.ambientIntensity],
    [0.95, 0.13, 0.12, 0.05],
  );
});

test('camera mode poses cover all 4 shooting modes cleanly', () => {
  const modes = Object.keys(CAMERA_MODE_LABELS) as Array<keyof typeof CAMERA_MODE_LABELS>;
  assert.deepEqual(modes, ['overhead', 'angle', 'closeup', 'free']);
  const overhead = computeCameraPoseForMode('overhead', 40);
  const closeup = computeCameraPoseForMode('closeup', 35);
  const angle = computeCameraPoseForMode('angle', 45);
  assert.ok(closeup.position[1] < overhead.position[1]);
  assert.ok(angle.position[0] > RITUAL_DESK_POS.x);
});

test('clamp and normalizeFov enforce safe optical boundaries', () => {
  assert.equal(clamp(5, 0, 10), 5);
  assert.equal(clamp(-3, 0, 10), 0);
  assert.equal(clamp(99, 0, 10), 10);
  assert.equal(clamp(Number.NaN, 2, 10), 2);
  assert.equal(normalizeFov(5), 18);
  assert.equal(normalizeFov(120), 85);
  assert.equal(normalizeFov(42.4), 42);
});

test('camera bookmark creation sanitizes names and rounds pose coordinates', () => {
  assert.equal(sanitizeBookmarkName('   ', 2), 'アングル 2');
  assert.equal(sanitizeBookmarkName('  真上   テスト  ', 0), '真上 テスト');
  const bookmark = createCameraBookmark(
    '',
    { position: [1.23456, 2.34567, -0.55555], target: [0, 0.74, 0], fov: 12 },
    4,
  );
  assert.equal(bookmark.name, 'アングル 5');
  assert.deepEqual(bookmark.position, [1.235, 2.346, -0.556]);
  assert.equal(bookmark.fov, 18);
});

test('computeClassroomDeskGrid generates exactly 35 desks and chairs inside classroom bounds with no overlaps', () => {
  const grid = computeClassroomDeskGrid();
  assert.equal(grid.length, 35, 'Must generate exactly 35 student desks');

  const ritualDesks = grid.filter((d) => d.isRitual);
  assert.equal(ritualDesks.length, 1, 'Must have exactly 1 ritual desk');
  assert.equal(ritualDesks[0].x, RITUAL_DESK_POS.x);
  assert.equal(ritualDesks[0].z, RITUAL_DESK_POS.z);

  const nonRitualDesks = grid.filter((d) => !d.isRitual);
  assert.equal(nonRitualDesks.length, 34);

  // Verify all desks and chairs stay comfortably inside classroom walls
  const halfW = 9.8 / 2;
  const halfD = 12.8 / 2;
  for (const desk of grid) {
    assert.ok(desk.x > -halfW + 0.6 && desk.x < halfW - 0.6);
    assert.ok(desk.z > -halfD + 1.2 && desk.z < halfD - 1.0);
    assert.ok(desk.chairZ > desk.z && desk.chairZ < halfD - 0.8);
  }

  // Verify no collisions or overlaps between any two desks
  for (let i = 0; i < grid.length; i++) {
    for (let j = i + 1; j < grid.length; j++) {
      const dist = Math.hypot(grid[i].x - grid[j].x, grid[i].z - grid[j].z);
      assert.ok(dist >= 1.25, `Desks ${i} and ${j} too close: ${dist}m`);
    }
  }
});

test('student chairs: pushed-in and pulled-out ones are mixed, and none runs into its desk or the next', () => {
  // Half depth of the built-in chair, and the front face of its backrest behind its centre.
  const chairHalfDepth = 0.2;
  const chairHalfWidth = 0.2;
  const backrestFront = 0.164;
  const deskHalfDepth = DESK_DIMENSIONS.depth / 2;
  const others = computeClassroomDeskGrid().filter((d) => !d.isRitual);

  const tucked = others.filter((d) => isStudentChairTucked(d.col, d.row));
  assert.ok(tucked.length >= 12 && tucked.length <= 22, `${tucked.length} of 34 pushed in`);

  assert.equal(others.filter((d) => isStudentChairAskew(d.col, d.row)).length, 5);

  for (const d of others) {
    const pose = computeStudentChairPose(d.col, d.row);
    const back = pose.z - d.z;
    const turn = Math.abs(pose.rotationY);
    const reach = chairHalfDepth * Math.cos(turn) + chairHalfWidth * Math.sin(turn);
    assert.ok(back + backrestFront > deskHalfDepth + 0.03, 'the backrest stays behind the desk top');
    assert.ok(back + reach < 1.3 - deskHalfDepth - 0.05, 'clear of the desk behind');
    assert.equal(turn > 0.3, isStudentChairAskew(d.col, d.row), 'only the askew chairs are turned a lot');
    if (isStudentChairTucked(d.col, d.row)) {
      assert.ok(back < deskHalfDepth, 'most of the seat is under the desk');
      const legReach = Math.abs(pose.x - computeStudentDeskPose(d.col, d.row).x) + 0.2;
      assert.ok(legReach < DESK_DIMENSIONS.width / 2 - 0.06, 'between the desk legs');
    }
  }
});

test('camera filter ①: off by default (no change to the frame); values clamped; older settings work', async () => {
  const { resolveCameraVignette } = await import('./presets');
  const def = resolveCameraVignette(DEFAULT_STUDIO_STATE.camera);
  assert.equal(def.opacity, 0);
  const on = resolveCameraVignette({ ...DEFAULT_STUDIO_STATE.camera, filterVignetteEnabled: true });
  assert.equal(on.opacity, 0.75);
  assert.equal(on.circle, false);
  const old = resolveCameraVignette({ filterVignetteEnabled: true });
  assert.deepEqual(old, { opacity: 0.75, radius: 0.45, softness: 0.7, circle: false, pierce: 0.8 });
  const wild = resolveCameraVignette({
    filterVignetteEnabled: true,
    filterVignetteOpacity: 5,
    filterVignetteRadius: -1,
    filterVignetteSoftness: Number.NaN,
    filterVignetteShape: 'circle',
    filterVignettePierce: 3,
  });
  assert.deepEqual(wild, { opacity: 1, radius: 0, softness: 0.7, circle: true, pierce: 1 });
  assert.equal(on.pierce, 0.8);
});
