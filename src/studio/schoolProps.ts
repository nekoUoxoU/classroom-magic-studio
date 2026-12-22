import type { SchoolPropsSettings } from './types';

export const DEFAULT_SCHOOL_PROPS_SETTINGS: SchoolPropsSettings = {
  showClock: true,
  showSpeakers: true,
  showBulletinBoards: true,
  showNotices: true,
  showOtherEquipment: true,
  showRearBulletinBoard: true,
  showCleaningLocker: true,
  showOpenStorageShelf: true,
  showCorridorChalkboard: true,
  showCorridorBulletinBoard: true,
  // 教室の小物・生活感
  showClutterMaster: false,
  showStudentBelongings: true,
  showSchoolEquipment: true,
  showRearLockerProps: true,
  showOtherDailyProps: true,
};

export function clampSchoolPropsSettings(
  current: SchoolPropsSettings,
  patch: Partial<SchoolPropsSettings>,
): SchoolPropsSettings {
  return {
    showClock: patch.showClock !== undefined ? Boolean(patch.showClock) : current.showClock,
    showSpeakers:
      patch.showSpeakers !== undefined ? Boolean(patch.showSpeakers) : current.showSpeakers,
    showBulletinBoards:
      patch.showBulletinBoards !== undefined
        ? Boolean(patch.showBulletinBoards)
        : current.showBulletinBoards,
    showNotices:
      patch.showNotices !== undefined ? Boolean(patch.showNotices) : current.showNotices,
    showOtherEquipment:
      patch.showOtherEquipment !== undefined
        ? Boolean(patch.showOtherEquipment)
        : current.showOtherEquipment,
    showRearBulletinBoard:
      patch.showRearBulletinBoard !== undefined
        ? Boolean(patch.showRearBulletinBoard)
        : current.showRearBulletinBoard,
    showCleaningLocker:
      patch.showCleaningLocker !== undefined
        ? Boolean(patch.showCleaningLocker)
        : current.showCleaningLocker,
    showOpenStorageShelf:
      patch.showOpenStorageShelf !== undefined
        ? Boolean(patch.showOpenStorageShelf)
        : current.showOpenStorageShelf,
    showCorridorChalkboard:
      patch.showCorridorChalkboard !== undefined
        ? Boolean(patch.showCorridorChalkboard)
        : current.showCorridorChalkboard !== false,
    showCorridorBulletinBoard:
      patch.showCorridorBulletinBoard !== undefined
        ? Boolean(patch.showCorridorBulletinBoard)
        : current.showCorridorBulletinBoard !== false,
    showClutterMaster:
      patch.showClutterMaster !== undefined
        ? Boolean(patch.showClutterMaster)
        : current.showClutterMaster,
    showStudentBelongings:
      patch.showStudentBelongings !== undefined
        ? Boolean(patch.showStudentBelongings)
        : current.showStudentBelongings,
    showSchoolEquipment:
      patch.showSchoolEquipment !== undefined
        ? Boolean(patch.showSchoolEquipment)
        : current.showSchoolEquipment,
    showRearLockerProps:
      patch.showRearLockerProps !== undefined
        ? Boolean(patch.showRearLockerProps)
        : current.showRearLockerProps,
    showOtherDailyProps:
      patch.showOtherDailyProps !== undefined
        ? Boolean(patch.showOtherDailyProps)
        : current.showOtherDailyProps,
  };
}

export interface WallRect2D {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

// Front wall coordinate bounds (z = -6.4, width 9.8m [-4.9..+4.9], height 3.2m)
// Curtain clearance zone: x < -4.25; Wainscot top: y = 1.00; Chalkboard: [-2.24..+2.24, 0.96..2.28]
export const FRONT_WALL_RECTS = {
  chalkboard: { id: 'chalkboard', x: 0, y: 1.62, width: 4.48, height: 1.32 },
  clock: { id: 'clock', x: 0, y: 2.68, width: 0.42, height: 0.42 },
  speakerLeft: { id: 'speakerLeft', x: -1.92, y: 2.66, width: 0.32, height: 0.42 },
  speakerRight: { id: 'speakerRight', x: 1.92, y: 2.66, width: 0.32, height: 0.42 },
  boardLeft: { id: 'boardLeft', x: -3.48, y: 1.66, width: 1.26, height: 0.96 },
  timetable: { id: 'timetable', x: -2.54, y: 1.76, width: 0.38, height: 0.56 },
  whiteboard: { id: 'whiteboard', x: 2.62, y: 1.74, width: 0.48, height: 0.64 },
  boardRight: { id: 'boardRight', x: 3.72, y: 1.66, width: 1.34, height: 0.98 },
} as const satisfies Record<string, WallRect2D>;

// Corridor wall (x = +4.9). Here a rect's `x` is the position ALONG the wall (world z, - = chalkboard
// side) and `y` the height. Wainscot top: y = 1.02. Middle pillar: z = -0.30..+0.30 (the boundary
// between the front and rear halves). Sliding doors: z = ±4.5, 1.28 wide, 2.24 high.
export const CORRIDOR_WALL_WAINSCOT_TOP = 1.02;

export const CORRIDOR_DOOR_RECTS = {
  frontDoor: { id: 'frontDoor', x: -4.5, y: 1.12, width: 1.28, height: 2.24 },
  rearDoor: { id: 'rearDoor', x: 4.5, y: 1.12, width: 1.28, height: 2.24 },
} as const satisfies Record<string, WallRect2D>;

/** Shared top and bottom of both corridor boards: they stand right on the wainscot cap. */
const CORRIDOR_BOARD_BOTTOM = CORRIDOR_WALL_WAINSCOT_TOP;
const CORRIDOR_BOARD_TOP = 2.37;
const CORRIDOR_BOARD_HEIGHT = CORRIDOR_BOARD_TOP - CORRIDOR_BOARD_BOTTOM;
const CORRIDOR_BOARD_CENTER_Y = (CORRIDOR_BOARD_TOP + CORRIDOR_BOARD_BOTTOM) / 2;

/** Gap left between each board and its sliding door (same on both halves). */
export const CORRIDOR_BOARD_DOOR_GAP = 0.15;
const DOOR_INNER_EDGE = 4.5 - 1.28 / 2; // |z| of the doors' edges facing the middle pillar
const PILLAR_FACE = 0.3; // |z| of the middle pillar's faces

/** Front-half chalkboard span along the wall: from beside the front door up to the middle pillar. */
const CORRIDOR_CHALKBOARD_Z_MIN = -(DOOR_INNER_EDGE - CORRIDOR_BOARD_DOOR_GAP);
const CORRIDOR_CHALKBOARD_Z_MAX = -PILLAR_FACE;
/** Rear-half green board span: from the middle pillar to beside the rear door (mirror image). */
const CORRIDOR_BULLETIN_Z_MIN = PILLAR_FACE;
const CORRIDOR_BULLETIN_Z_MAX = DOOR_INNER_EDGE - CORRIDOR_BOARD_DOOR_GAP;

/**
 * Boards on the corridor wall, both the same height and resting on the wainscot. Each fills its half
 * of the wall from the middle pillar to 15 cm before its door.
 * Sizes include the frame.
 */
export const CORRIDOR_WALL_RECTS = {
  chalkboard: {
    id: 'corridorChalkboard',
    x: (CORRIDOR_CHALKBOARD_Z_MIN + CORRIDOR_CHALKBOARD_Z_MAX) / 2,
    y: CORRIDOR_BOARD_CENTER_Y,
    width: CORRIDOR_CHALKBOARD_Z_MAX - CORRIDOR_CHALKBOARD_Z_MIN,
    height: CORRIDOR_BOARD_HEIGHT,
  },
  bulletinBoard: {
    id: 'corridorBulletinBoard',
    x: (CORRIDOR_BULLETIN_Z_MIN + CORRIDOR_BULLETIN_Z_MAX) / 2,
    y: CORRIDOR_BOARD_CENTER_Y,
    width: CORRIDOR_BULLETIN_Z_MAX - CORRIDOR_BULLETIN_Z_MIN,
    height: CORRIDOR_BOARD_HEIGHT,
  },
} as const satisfies Record<string, WallRect2D>;

/** How far each corridor board reaches into the room from the wall surface (m). */
export const CORRIDOR_BOARD_DEPTH = {
  /** Frame 5 cm; the chalk tray reaches 11 cm. */
  chalkboard: 0.11,
  bulletinBoard: 0.034,
} as const;

export interface RearEquipmentRect extends WallRect2D {
  depth: number;
  zMin: number;
  zMax: number;
}

// Rear wall coordinate bounds (z = +6.4, width 9.8m [-4.9..+4.9], height 3.2m)
// Existing cubby lockers span x: [-4.03..+4.23], y: [0..1.053], z: [6.00..6.40]
// Right wainscot at x: +4.885, rear corridor door at z: [3.86..5.14], last row chairs end z ≈ 4.98
export const REAR_EQUIPMENT_RECTS = {
  rearBulletinBoard: {
    id: 'rearBulletinBoard',
    x: -1.65,
    y: 1.88,
    width: 2.90,
    height: 1.14,
    depth: 0.04,
    zMin: 6.36,
    zMax: 6.40,
  },
  openStorageShelf: {
    id: 'openStorageShelf',
    x: 2.85,
    y: 1.633,
    width: 2.20,
    height: 1.16,
    depth: 0.36,
    zMin: 6.04,
    zMax: 6.40,
  },
  cleaningLocker: {
    id: 'cleaningLocker',
    x: 4.55,
    y: 0.92,
    width: 0.60,
    height: 1.84,
    depth: 0.42,
    zMin: 5.98,
    zMax: 6.40,
  },
} as const satisfies Record<string, RearEquipmentRect>;

export function wallRectsOverlap(a: WallRect2D, b: WallRect2D, minMargin = 0.04): boolean {
  const halfW = (a.width + b.width) * 0.5 + minMargin;
  const halfH = (a.height + b.height) * 0.5 + minMargin;
  return Math.abs(a.x - b.x) < halfW && Math.abs(a.y - b.y) < halfH;
}

export type NoticeTemplateKind =
  | 'goal'
  | 'monthly'
  | 'eventNotice'
  | 'rules'
  | 'poster'
  | 'photo'
  | 'memo'
  | 'classDuty'
  | 'timetable'
  | 'examSchedule'
  | 'clubPoster';

export interface BulletinNoticeSpec {
  id: string;
  boardSide: 'left' | 'right';
  kind: NoticeTemplateKind;
  // Offset relative to parent board center (meters)
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  rotationZ: number;
  layerOffsetZ: number;
  paperTint: string;
  pinStyle: 'pushpinRed' | 'pushpinBlue' | 'pushpinYellow' | 'pushpinGreen' | 'magnet';
  dualPin?: boolean;
}

// Curated asymmetric layout of 11 notices across left cork board (1.26x0.96) & right cloth board (1.34x0.98)
export const BULLETIN_NOTICES_SPEC: readonly BulletinNoticeSpec[] = [
  // Left Cork Board (inner span ~1.18 x 0.88)
  {
    id: 'left-class-goal',
    boardSide: 'left',
    kind: 'goal',
    offsetX: -0.28,
    offsetY: 0.27,
    width: 0.48,
    height: 0.21,
    rotationZ: 0.015,
    layerOffsetZ: 0.001,
    paperTint: '#faf4e6',
    pinStyle: 'pushpinRed',
    dualPin: true,
  },
  {
    id: 'left-monthly-schedule',
    boardSide: 'left',
    kind: 'monthly',
    offsetX: -0.34,
    offsetY: -0.10,
    width: 0.34,
    height: 0.44,
    rotationZ: -0.022,
    layerOffsetZ: 0.0015,
    paperTint: '#fdfcf8',
    pinStyle: 'pushpinBlue',
    dualPin: true,
  },
  {
    id: 'left-event-notice',
    boardSide: 'left',
    kind: 'eventNotice',
    offsetX: 0.04,
    offsetY: -0.04,
    width: 0.30,
    height: 0.38,
    rotationZ: 0.028,
    layerOffsetZ: 0.0025,
    paperTint: '#eef5fc',
    pinStyle: 'pushpinYellow',
  },
  {
    id: 'left-photo-card',
    boardSide: 'left',
    kind: 'photo',
    offsetX: 0.34,
    offsetY: 0.21,
    width: 0.28,
    height: 0.22,
    rotationZ: -0.04,
    layerOffsetZ: 0.002,
    paperTint: '#ffffff',
    pinStyle: 'pushpinGreen',
  },
  {
    id: 'left-club-memo',
    boardSide: 'left',
    kind: 'memo',
    offsetX: 0.36,
    offsetY: -0.15,
    width: 0.25,
    height: 0.30,
    rotationZ: 0.032,
    layerOffsetZ: 0.003,
    paperTint: '#fef6d8',
    pinStyle: 'pushpinRed',
  },
  // Right Cloth Bulletin Board (inner span ~1.26 x 0.90)
  {
    id: 'right-festival-poster',
    boardSide: 'right',
    kind: 'poster',
    offsetX: -0.36,
    offsetY: 0.02,
    width: 0.38,
    height: 0.54,
    rotationZ: -0.018,
    layerOffsetZ: 0.001,
    paperTint: '#f9f5eb',
    pinStyle: 'magnet',
    dualPin: true,
  },
  {
    id: 'right-school-rules',
    boardSide: 'right',
    kind: 'rules',
    offsetX: 0.04,
    offsetY: 0.16,
    width: 0.32,
    height: 0.40,
    rotationZ: 0.016,
    layerOffsetZ: 0.002,
    paperTint: '#fcfaf2',
    pinStyle: 'pushpinBlue',
    dualPin: true,
  },
  {
    id: 'right-duty-roster',
    boardSide: 'right',
    kind: 'classDuty',
    offsetX: 0.06,
    offsetY: -0.22,
    width: 0.34,
    height: 0.24,
    rotationZ: -0.025,
    layerOffsetZ: 0.003,
    paperTint: '#edf7ef',
    pinStyle: 'pushpinYellow',
  },
  {
    id: 'right-student-notice',
    boardSide: 'right',
    kind: 'eventNotice',
    offsetX: 0.39,
    offsetY: 0.17,
    width: 0.28,
    height: 0.36,
    rotationZ: 0.024,
    layerOffsetZ: 0.0015,
    paperTint: '#fff9ed',
    pinStyle: 'pushpinRed',
  },
  {
    id: 'right-photo-2',
    boardSide: 'right',
    kind: 'photo',
    offsetX: 0.40,
    offsetY: -0.18,
    width: 0.26,
    height: 0.22,
    rotationZ: -0.035,
    layerOffsetZ: 0.0028,
    paperTint: '#ffffff',
    pinStyle: 'magnet',
  },
];

export interface RearNoticeSpec {
  id: string;
  kind: NoticeTemplateKind;
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
  rotationZ: number;
  layerOffsetZ: number;
  paperTint: string;
  pinStyle: BulletinNoticeSpec['pinStyle'];
  dualPin?: boolean;
}

// 12 varied school handouts, timetables, event notices & posters on the 2.90m x 1.14m rear cork board
export const REAR_BULLETIN_NOTICES_SPEC: readonly RearNoticeSpec[] = [
  {
    id: 'rear-timetable',
    kind: 'timetable',
    offsetX: -1.16,
    offsetY: 0.24,
    width: 0.36,
    height: 0.48,
    rotationZ: -0.025,
    layerOffsetZ: 0.0012,
    paperTint: '#fcfaf3',
    pinStyle: 'pushpinBlue',
    dualPin: true,
  },
  {
    id: 'rear-duty-roster',
    kind: 'classDuty',
    offsetX: -1.13,
    offsetY: -0.25,
    width: 0.42,
    height: 0.28,
    rotationZ: 0.032,
    layerOffsetZ: 0.0018,
    paperTint: '#edf6ef',
    pinStyle: 'pushpinGreen',
    dualPin: true,
  },
  {
    id: 'rear-monthly-schedule',
    kind: 'monthly',
    offsetX: -0.68,
    offsetY: 0.16,
    width: 0.42,
    height: 0.54,
    rotationZ: 0.018,
    layerOffsetZ: 0.0014,
    paperTint: '#fdfcf8',
    pinStyle: 'pushpinRed',
    dualPin: true,
  },
  {
    id: 'rear-memo-1',
    kind: 'memo',
    offsetX: -0.66,
    offsetY: -0.30,
    width: 0.34,
    height: 0.24,
    rotationZ: -0.048,
    layerOffsetZ: 0.0024,
    paperTint: '#fef7da',
    pinStyle: 'pushpinYellow',
  },
  {
    id: 'rear-class-goal',
    kind: 'goal',
    offsetX: -0.08,
    offsetY: 0.32,
    width: 0.62,
    height: 0.26,
    rotationZ: 0.008,
    layerOffsetZ: 0.0012,
    paperTint: '#faf3e4',
    pinStyle: 'pushpinRed',
    dualPin: true,
  },
  {
    id: 'rear-exam-schedule',
    kind: 'examSchedule',
    offsetX: -0.14,
    offsetY: -0.14,
    width: 0.42,
    height: 0.46,
    rotationZ: -0.024,
    layerOffsetZ: 0.002,
    paperTint: '#f7f9fc',
    pinStyle: 'pushpinBlue',
    dualPin: true,
  },
  {
    id: 'rear-event-notice',
    kind: 'eventNotice',
    offsetX: 0.34,
    offsetY: -0.04,
    width: 0.36,
    height: 0.44,
    rotationZ: 0.042,
    layerOffsetZ: 0.0028,
    paperTint: '#eef5fc',
    pinStyle: 'pushpinYellow',
  },
  {
    id: 'rear-photo-1',
    kind: 'photo',
    offsetX: 0.44,
    offsetY: 0.31,
    width: 0.32,
    height: 0.24,
    rotationZ: -0.038,
    layerOffsetZ: 0.0018,
    paperTint: '#ffffff',
    pinStyle: 'pushpinGreen',
  },
  {
    id: 'rear-festival-poster',
    kind: 'poster',
    offsetX: 0.82,
    offsetY: 0.04,
    width: 0.44,
    height: 0.62,
    rotationZ: -0.016,
    layerOffsetZ: 0.0014,
    paperTint: '#faf6ec',
    pinStyle: 'pushpinRed',
    dualPin: true,
  },
  {
    id: 'rear-rules',
    kind: 'rules',
    offsetX: 1.19,
    offsetY: 0.19,
    width: 0.32,
    height: 0.42,
    rotationZ: 0.029,
    layerOffsetZ: 0.0022,
    paperTint: '#fcfaf2',
    pinStyle: 'pushpinBlue',
    dualPin: true,
  },
  {
    id: 'rear-club-poster',
    kind: 'clubPoster',
    offsetX: 1.18,
    offsetY: -0.24,
    width: 0.34,
    height: 0.38,
    rotationZ: -0.044,
    layerOffsetZ: 0.003,
    paperTint: '#f5efe6',
    pinStyle: 'pushpinYellow',
  },
  {
    id: 'rear-photo-2',
    kind: 'photo',
    offsetX: 0.76,
    offsetY: -0.34,
    width: 0.28,
    height: 0.21,
    rotationZ: 0.055,
    layerOffsetZ: 0.0026,
    paperTint: '#ffffff',
    pinStyle: 'pushpinGreen',
  },
];

export type ShelfCompartmentContent =
  | 'empty'
  | 'binders'
  | 'books'
  | 'bookStack'
  | 'storageBox'
  | 'rolledMaps';

export interface ShelfCompartmentSpec {
  col: number; // 0..4 (left to right)
  row: number; // 0..2 (bottom to top)
  content: ShelfCompartmentContent;
}

export const OPEN_SHELF_COLS = 5;
export const OPEN_SHELF_ROWS = 3;

export const OPEN_SHELF_COMPARTMENTS: readonly ShelfCompartmentSpec[] = [
  // Top row (row 2)
  { col: 0, row: 2, content: 'binders' },
  { col: 1, row: 2, content: 'empty' },
  { col: 2, row: 2, content: 'storageBox' },
  { col: 3, row: 2, content: 'rolledMaps' },
  { col: 4, row: 2, content: 'empty' },
  // Middle row (row 1)
  { col: 0, row: 1, content: 'books' },
  { col: 1, row: 1, content: 'binders' },
  { col: 2, row: 1, content: 'empty' },
  { col: 3, row: 1, content: 'bookStack' },
  { col: 4, row: 1, content: 'storageBox' },
  // Bottom row (row 0)
  { col: 0, row: 0, content: 'storageBox' },
  { col: 1, row: 0, content: 'empty' },
  { col: 2, row: 0, content: 'books' },
  { col: 3, row: 0, content: 'empty' },
  { col: 4, row: 0, content: 'binders' },
];

export type StudentBagKind = 'backpack' | 'schoolBag' | 'toteBag' | 'sportsBag' | 'umbrella';

export interface DeskBagAssignment {
  deskCol: number;
  deskRow: number;
  kind: StudentBagKind;
  variant: number;
  side: 'left' | 'right';
  strapLength: number; // 0.08 - 0.16m
  swingRotZ: number;
  swingRotX: number;
}

// 22 realistic student belongings distributed across the 35 desk side hooks (right-side hook +X)
// Notice: Ritual desk (row 3, col 1) is NEVER assigned any bag or desk item!
export const STUDENT_DESK_BAGS: readonly DeskBagAssignment[] = [
  // Row 0 (front row)
  { deskCol: 0, deskRow: 0, kind: 'backpack', variant: 0, side: 'right', strapLength: 0.10, swingRotZ: 0.03, swingRotX: 0.02 },
  { deskCol: 1, deskRow: 0, kind: 'schoolBag', variant: 1, side: 'right', strapLength: 0.11, swingRotZ: -0.02, swingRotX: 0.01 },
  { deskCol: 3, deskRow: 0, kind: 'toteBag', variant: 0, side: 'right', strapLength: 0.13, swingRotZ: 0.02, swingRotX: -0.02 },
  { deskCol: 4, deskRow: 0, kind: 'backpack', variant: 1, side: 'right', strapLength: 0.09, swingRotZ: -0.03, swingRotX: 0.02 },

  // Row 1
  { deskCol: 0, deskRow: 1, kind: 'umbrella', variant: 0, side: 'right', strapLength: 0.08, swingRotZ: 0.04, swingRotX: 0.01 },
  { deskCol: 2, deskRow: 1, kind: 'backpack', variant: 2, side: 'right', strapLength: 0.11, swingRotZ: -0.02, swingRotX: 0.02 },
  { deskCol: 3, deskRow: 1, kind: 'schoolBag', variant: 0, side: 'right', strapLength: 0.12, swingRotZ: 0.03, swingRotX: -0.01 },
  { deskCol: 4, deskRow: 1, kind: 'toteBag', variant: 1, side: 'right', strapLength: 0.12, swingRotZ: 0.03, swingRotX: 0.02 },

  // Row 2
  { deskCol: 1, deskRow: 2, kind: 'backpack', variant: 3, side: 'right', strapLength: 0.10, swingRotZ: -0.03, swingRotX: -0.02 },
  { deskCol: 2, deskRow: 2, kind: 'umbrella', variant: 1, side: 'right', strapLength: 0.08, swingRotZ: 0.03, swingRotX: 0.01 },
  { deskCol: 4, deskRow: 2, kind: 'schoolBag', variant: 2, side: 'right', strapLength: 0.11, swingRotZ: -0.02, swingRotX: 0.02 },

  // Row 3 (Col 1 is Ritual Desk - skipped completely!)
  { deskCol: 0, deskRow: 3, kind: 'toteBag', variant: 2, side: 'right', strapLength: 0.12, swingRotZ: 0.02, swingRotX: 0.01 },
  { deskCol: 3, deskRow: 3, kind: 'backpack', variant: 0, side: 'right', strapLength: 0.10, swingRotZ: 0.03, swingRotX: -0.02 },
  { deskCol: 4, deskRow: 3, kind: 'sportsBag', variant: 0, side: 'right', strapLength: 0.11, swingRotZ: -0.03, swingRotX: 0.02 },

  // Row 4
  { deskCol: 0, deskRow: 4, kind: 'schoolBag', variant: 1, side: 'right', strapLength: 0.11, swingRotZ: 0.03, swingRotX: 0.01 },
  { deskCol: 1, deskRow: 4, kind: 'backpack', variant: 1, side: 'right', strapLength: 0.10, swingRotZ: -0.02, swingRotX: 0.02 },
  { deskCol: 2, deskRow: 4, kind: 'toteBag', variant: 0, side: 'right', strapLength: 0.13, swingRotZ: 0.03, swingRotX: -0.02 },
  { deskCol: 3, deskRow: 4, kind: 'umbrella', variant: 2, side: 'right', strapLength: 0.08, swingRotZ: -0.03, swingRotX: 0.01 },

  // Row 5
  { deskCol: 0, deskRow: 5, kind: 'backpack', variant: 2, side: 'right', strapLength: 0.11, swingRotZ: 0.02, swingRotX: 0.02 },
  { deskCol: 2, deskRow: 5, kind: 'schoolBag', variant: 0, side: 'right', strapLength: 0.12, swingRotZ: -0.03, swingRotX: -0.01 },
  { deskCol: 4, deskRow: 5, kind: 'toteBag', variant: 1, side: 'right', strapLength: 0.12, swingRotZ: 0.03, swingRotX: 0.02 },

  // Row 6 (back row)
  { deskCol: 1, deskRow: 6, kind: 'sportsBag', variant: 1, side: 'right', strapLength: 0.12, swingRotZ: 0.04, swingRotX: 0.01 },
  { deskCol: 3, deskRow: 6, kind: 'backpack', variant: 3, side: 'right', strapLength: 0.10, swingRotZ: -0.03, swingRotX: -0.02 },
  { deskCol: 4, deskRow: 6, kind: 'schoolBag', variant: 1, side: 'right', strapLength: 0.11, swingRotZ: 0.02, swingRotX: 0.02 },
];

export const SCHOOL_EQUIPMENT_LOCATIONS = {
  trashCans: { x: 4.70, y: 0, z: -5.68 },
  umbrellaStand: { x: 4.70, y: 0, z: -3.48 },
  spareChairs: { x: 4.63, y: 0, z: 2.25 },
  cardboardBoxStack: { x: -4.34, y: 0, z: 6.14 },
  // Beside the front door (the corridor chalkboard now fills the wall where it used to hang).
  attendanceRack: { x: 4.865, y: 1.24, z: -5.6 },
} as const;


