import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BULLETIN_NOTICES_SPEC,
  DEFAULT_SCHOOL_PROPS_SETTINGS,
  FRONT_WALL_RECTS,
  OPEN_SHELF_COLS,
  OPEN_SHELF_COMPARTMENTS,
  OPEN_SHELF_ROWS,
  REAR_BULLETIN_NOTICES_SPEC,
  REAR_EQUIPMENT_RECTS,
  SCHOOL_EQUIPMENT_LOCATIONS,
  STUDENT_DESK_BAGS,
  clampSchoolPropsSettings,
  wallRectsOverlap,
} from './schoolProps';
import { CLASSROOM_DESK_ROWS, CLASSROOM_DIMENSIONS } from './presets';

test('clampSchoolPropsSettings toggles individual front-wall and rear-area groups safely', () => {
  const updated = clampSchoolPropsSettings(DEFAULT_SCHOOL_PROPS_SETTINGS, {
    showSpeakers: false,
    showNotices: false,
    showRearBulletinBoard: false,
    showCleaningLocker: false,
  });
  assert.equal(updated.showClock, true);
  assert.equal(updated.showSpeakers, false);
  assert.equal(updated.showBulletinBoards, true);
  assert.equal(updated.showNotices, false);
  assert.equal(updated.showOtherEquipment, true);
  assert.equal(updated.showRearBulletinBoard, false);
  assert.equal(updated.showCleaningLocker, false);
  assert.equal(updated.showOpenStorageShelf, true);
});

test('all front-wall fixtures stay inside wall bounds and never overlap each other or curtains', () => {
  const rects = Object.values(FRONT_WALL_RECTS);
  const halfW = CLASSROOM_DIMENSIONS.width / 2;

  for (const r of rects) {
    assert.ok(r.x - r.width / 2 >= -halfW + 0.5, `${r.id} clears left curtain zone`);
    assert.ok(r.x + r.width / 2 <= halfW - 0.35, `${r.id} clears right wall`);
    assert.ok(r.y + r.height / 2 <= CLASSROOM_DIMENSIONS.height - 0.15, `${r.id} clears ceiling`);
    if (r.id !== 'chalkboard') {
      assert.ok(r.y - r.height / 2 >= 1.04, `${r.id} clears wooden wainscot`);
    }
  }

  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      assert.equal(
        wallRectsOverlap(rects[i], rects[j], 0.04),
        false,
        `${rects[i].id} must not overlap ${rects[j].id}`,
      );
    }
  }
});

test('all pinned bulletin notices fit cleanly inside their parent bulletin board inner frame', () => {
  const leftInnerW = FRONT_WALL_RECTS.boardLeft.width - 0.08;
  const leftInnerH = FRONT_WALL_RECTS.boardLeft.height - 0.08;
  const rightInnerW = FRONT_WALL_RECTS.boardRight.width - 0.08;
  const rightInnerH = FRONT_WALL_RECTS.boardRight.height - 0.08;

  assert.ok(BULLETIN_NOTICES_SPEC.length >= 8);
  for (const notice of BULLETIN_NOTICES_SPEC) {
    const innerW = notice.boardSide === 'left' ? leftInnerW : rightInnerW;
    const innerH = notice.boardSide === 'left' ? leftInnerH : rightInnerH;
    assert.ok(
      Math.abs(notice.offsetX) + notice.width * 0.5 <= innerW * 0.5 + 0.01,
      `${notice.id} fits horizontally`,
    );
    assert.ok(
      Math.abs(notice.offsetY) + notice.height * 0.5 <= innerH * 0.5 + 0.01,
      `${notice.id} fits vertically`,
    );
  }
});

test('all rear equipment fits cleanly along back wall without colliding with desks, curtains, door, or each other', () => {
  const rects = Object.values(REAR_EQUIPMENT_RECTS);
  const halfW = CLASSROOM_DIMENSIONS.width / 2;
  const lastChairBackZ = CLASSROOM_DESK_ROWS[CLASSROOM_DESK_ROWS.length - 1] + 0.65; // ~5.00m
  const corridorRearDoorMaxZ = 5.14;

  for (const r of rects) {
    assert.ok(r.x - r.width / 2 >= -halfW + 0.65, `${r.id} clears rear window curtain zone`);
    assert.ok(r.x + r.width / 2 <= halfW - 0.03, `${r.id} clears right corridor wainscot`);
    assert.ok(r.y - r.height / 2 >= -0.001, `${r.id} stays above floor`);
    assert.ok(r.y + r.height / 2 <= CLASSROOM_DIMENSIONS.height - 0.16, `${r.id} clears ceiling`);
    assert.ok(r.zMin > lastChairBackZ + 0.8, `${r.id} preserves rear aisle clearance`);
    assert.ok(r.zMin > corridorRearDoorMaxZ + 0.6, `${r.id} clears rear corridor sliding door`);
    assert.ok(r.zMax <= CLASSROOM_DIMENSIONS.backWallZ + 0.001, `${r.id} sits inside back wall`);
  }

  // Open shelf rests cleanly on existing cubby locker top (y = 1.0525, x within [-4.00..+4.20])
  const shelf = REAR_EQUIPMENT_RECTS.openStorageShelf;
  assert.ok(shelf.y - shelf.height / 2 >= 1.05, 'open shelf rests flush on cubby locker top');
  assert.ok(shelf.x - shelf.width / 2 >= -4.0, 'open shelf left inside cubby cabinet');
  assert.ok(shelf.x + shelf.width / 2 <= 4.2, 'open shelf right inside cubby cabinet');

  // Cleaning locker sits beside cubby cabinet right trim (+4.23)
  const locker = REAR_EQUIPMENT_RECTS.cleaningLocker;
  assert.ok(locker.x - locker.width / 2 >= 4.24, 'cleaning locker clears existing cubby cabinet');

  for (let i = 0; i < rects.length; i++) {
    for (let j = i + 1; j < rects.length; j++) {
      assert.equal(
        wallRectsOverlap(rects[i], rects[j], 0.02),
        false,
        `${rects[i].id} must not overlap ${rects[j].id}`,
      );
    }
  }
});

test('all rear bulletin board notices fit inside cork frame and open shelf keeps empty compartments', () => {
  const board = REAR_EQUIPMENT_RECTS.rearBulletinBoard;
  const innerW = board.width - 0.08;
  const innerH = board.height - 0.08;

  assert.ok(REAR_BULLETIN_NOTICES_SPEC.length >= 10);
  for (const notice of REAR_BULLETIN_NOTICES_SPEC) {
    assert.ok(
      Math.abs(notice.offsetX) + notice.width * 0.5 <= innerW * 0.5 + 0.01,
      `${notice.id} fits horizontally in rear cork board`,
    );
    assert.ok(
      Math.abs(notice.offsetY) + notice.height * 0.5 <= innerH * 0.5 + 0.01,
      `${notice.id} fits vertically in rear cork board`,
    );
  }

  assert.equal(OPEN_SHELF_COMPARTMENTS.length, OPEN_SHELF_COLS * OPEN_SHELF_ROWS);
  const emptyCount = OPEN_SHELF_COMPARTMENTS.filter((c) => c.content === 'empty').length;
  const filledCount = OPEN_SHELF_COMPARTMENTS.length - emptyCount;
  assert.ok(emptyCount >= 4, 'open storage shelf retains open empty compartments');
  assert.ok(filledCount >= 8, 'open storage shelf holds files, books, and boxes');
});

test('clampSchoolPropsSettings handles master clutter toggle and individual category restoration', () => {
  const initial = clampSchoolPropsSettings(DEFAULT_SCHOOL_PROPS_SETTINGS, {});
  assert.equal(initial.showClutterMaster, false);
  assert.equal(initial.showStudentBelongings, true);
  assert.equal(initial.showSchoolEquipment, true);
  assert.equal(initial.showRearLockerProps, true);
  assert.equal(initial.showOtherDailyProps, true);

  // Turn master on
  const masterOn = clampSchoolPropsSettings(initial, { showClutterMaster: true });
  assert.equal(masterOn.showClutterMaster, true);

  // Turn off one sub-category while master is on
  const subOff = clampSchoolPropsSettings(masterOn, { showStudentBelongings: false });
  assert.equal(subOff.showClutterMaster, true);
  assert.equal(subOff.showStudentBelongings, false);
  assert.equal(subOff.showSchoolEquipment, true);

  // Turn master off
  const masterOff = clampSchoolPropsSettings(subOff, { showClutterMaster: false });
  assert.equal(masterOff.showClutterMaster, false);
  // Stored preferences remain intact for restoration when master is toggled back on
  assert.equal(masterOff.showStudentBelongings, false);
  assert.equal(masterOff.showSchoolEquipment, true);

  // Re-enable master: individual preferences are preserved
  const masterRestored = clampSchoolPropsSettings(masterOff, { showClutterMaster: true });
  assert.equal(masterRestored.showClutterMaster, true);
  assert.equal(masterRestored.showStudentBelongings, false);
  assert.equal(masterRestored.showSchoolEquipment, true);
});

test('STUDENT_DESK_BAGS strictly leaves ritual desk empty and all bags stay inside bounds', () => {
  const halfW = CLASSROOM_DIMENSIONS.width / 2;
  const halfD = CLASSROOM_DIMENSIONS.depth / 2;

  // Ritual desk is row 3, col 1 in presets
  for (const bag of STUDENT_DESK_BAGS) {
    const isRitual = bag.deskRow === 3 && bag.deskCol === 1;
    assert.equal(isRitual, false, 'Ritual desk must NEVER have student bags or clutter assigned');
    assert.ok(bag.deskCol >= 0 && bag.deskCol < 5, 'deskCol in range');
    assert.ok(bag.deskRow >= 0 && bag.deskRow < 7, 'deskRow in range');
    assert.ok(bag.strapLength >= 0.08 && bag.strapLength <= 0.18, 'strap length realistic');
  }

  // Check all equipment locations are within classroom perimeter
  for (const [name, loc] of Object.entries(SCHOOL_EQUIPMENT_LOCATIONS)) {
    const xClearance = name === 'attendanceRack' ? 0.02 : 0.18;
    assert.ok(Math.abs(loc.x) <= halfW - xClearance, `${name} x is inside classroom walls`);
    assert.ok(Math.abs(loc.z) <= halfD - 0.18, `${name} z is inside classroom walls`);
  }
});
