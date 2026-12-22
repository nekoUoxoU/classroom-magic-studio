import { CLASSROOM_DIMENSIONS, clamp } from '../presets';
import { CORRIDOR_WALL_RECTS, FRONT_WALL_RECTS, REAR_EQUIPMENT_RECTS } from '../schoolProps';
import type { PlacedPoster, PosterSurfaceId } from '../types';
import { posterPaperSize } from './catalog';

export type PosterWall = 'corridor' | 'rear' | 'front';

/**
 * A wall area posters can go on. `u` runs to the right of someone standing in the room facing the
 * wall, `v` is the height above the floor (metres). `depth` = distance of the paper from the wall.
 */
export interface PosterSurface {
  id: PosterSurfaceId;
  labelJa: string;
  wall: PosterWall;
  uMin: number;
  uMax: number;
  vMin: number;
  vMax: number;
  depth: number;
}

/** Margin kept inside a board's wooden frame. */
const FRAME_INSET = 0.056;
/** Paper sits just in front of a felt/cork face (face at 0.022 m) and above the fixed notices. */
const BOARD_PAPER_DEPTH = 0.026;
const WALL_PAPER_DEPTH = 0.002;

function boardSurface(
  id: PosterSurfaceId,
  labelJa: string,
  wall: PosterWall,
  uCenter: number,
  vCenter: number,
  width: number,
  height: number,
  depth = BOARD_PAPER_DEPTH,
): PosterSurface {
  return {
    id,
    labelJa,
    wall,
    uMin: uCenter - width / 2 + FRAME_INSET,
    uMax: uCenter + width / 2 - FRAME_INSET,
    vMin: vCenter - height / 2 + FRAME_INSET,
    vMax: vCenter + height / 2 - FRAME_INSET,
    depth,
  };
}

const corridorBoard = CORRIDOR_WALL_RECTS.bulletinBoard;
const rearBoard = REAR_EQUIPMENT_RECTS.rearBulletinBoard;
const shelf = REAR_EQUIPMENT_RECTS.openStorageShelf;
const frontLeft = FRONT_WALL_RECTS.boardLeft;
const frontRight = FRONT_WALL_RECTS.boardRight;

/**
 * On the rear wall the viewer faces +Z, so their right is -X: u = -x.
 * On the corridor wall the viewer faces +X, so u = z. On the front wall the viewer faces -Z, u = x.
 */
export const POSTER_SURFACES: Record<PosterSurfaceId, PosterSurface> = {
  corridorBoard: boardSurface(
    'corridorBoard',
    '廊下側の緑の掲示板',
    'corridor',
    corridorBoard.x,
    corridorBoard.y,
    corridorBoard.width,
    corridorBoard.height,
    0.024,
  ),
  // Bare rear wall between the window-side corner (pillar, curtains) and the rear cork board,
  // above the cubby lockers (top 1.053 m).
  rearWallLeft: {
    id: 'rearWallLeft',
    labelJa: '後ろの壁（窓側の空き）',
    wall: 'rear',
    uMin: 3.22,
    uMax: 4.45,
    vMin: 1.15,
    vMax: 2.95,
    depth: WALL_PAPER_DEPTH,
  },
  // Bare rear wall above the open storage shelf (top 2.213 m).
  rearAboveShelf: {
    id: 'rearAboveShelf',
    labelJa: '後ろの壁（収納棚の上）',
    wall: 'rear',
    uMin: -(shelf.x + shelf.width / 2),
    uMax: -(shelf.x - shelf.width / 2),
    vMin: shelf.y + shelf.height / 2 + 0.06,
    vMax: 3.0,
    depth: WALL_PAPER_DEPTH,
  },
  rearBoard: boardSurface(
    'rearBoard',
    '後方のコルク掲示板',
    'rear',
    -rearBoard.x,
    rearBoard.y,
    rearBoard.width,
    rearBoard.height,
  ),
  frontLeftBoard: boardSurface(
    'frontLeftBoard',
    '前面のコルク掲示板（左）',
    'front',
    frontLeft.x,
    frontLeft.y,
    frontLeft.width,
    frontLeft.height,
  ),
  frontRightBoard: boardSurface(
    'frontRightBoard',
    '前面の布掲示板（右）',
    'front',
    frontRight.x,
    frontRight.y,
    frontRight.width,
    frontRight.height,
  ),
};

export const POSTER_SURFACE_ORDER: PosterSurfaceId[] = [
  'corridorBoard',
  'rearWallLeft',
  'rearAboveShelf',
  'rearBoard',
  'frontLeftBoard',
  'frontRightBoard',
];

export function isPosterSurfaceId(v: unknown): v is PosterSurfaceId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(POSTER_SURFACES, v);
}

export function surfaceCenter(s: PosterSurface): { u: number; v: number } {
  return { u: (s.uMin + s.uMax) / 2, v: (s.vMin + s.vMax) / 2 };
}

export const POSTER_SCALE_RANGE = { min: 0.5, max: 1.5 } as const;
export const POSTER_TILT_RANGE = { min: -5, max: 5 } as const;

/**
 * Size of a poster on its surface (metres). Image posters follow the picture's aspect ratio at the
 * paper's width. Anything too big for the surface is shrunk as a whole (aspect kept).
 */
export function posterSize(
  item: Pick<PlacedPoster, 'kind' | 'scale' | 'surface'>,
  imageAspect?: number | null,
): { width: number; height: number } {
  const paper = posterPaperSize(item.kind);
  const scale = clamp(item.scale, POSTER_SCALE_RANGE.min, POSTER_SCALE_RANGE.max);
  let width = paper.width * scale;
  let height =
    imageAspect && Number.isFinite(imageAspect) && imageAspect > 0
      ? width / imageAspect
      : paper.height * scale;
  const s = POSTER_SURFACES[item.surface];
  const fit = Math.min(1, (s.uMax - s.uMin) / width, (s.vMax - s.vMin) / height);
  width *= fit;
  height *= fit;
  return { width, height };
}

/** Keep the whole poster inside its surface (tilt ignored: it is at most 5°). */
export function clampPosterOffset(
  du: number,
  dv: number,
  size: { width: number; height: number },
  surface: PosterSurface,
): { du: number; dv: number } {
  const halfU = Math.max(0, (surface.uMax - surface.uMin - size.width) / 2);
  const halfV = Math.max(0, (surface.vMax - surface.vMin - size.height) / 2);
  return {
    du: clamp(Number.isFinite(du) ? du : 0, -halfU, halfU),
    dv: clamp(Number.isFinite(dv) ? dv : 0, -halfV, halfV),
  };
}

export interface PosterRect {
  /** Centre in surface u/v (metres). */
  u: number;
  v: number;
  width: number;
  height: number;
}

export function posterRect(
  item: Pick<PlacedPoster, 'du' | 'dv'>,
  size: { width: number; height: number },
  surface: PosterSurface,
): PosterRect {
  const c = surfaceCenter(surface);
  return { u: c.u + item.du, v: c.v + item.dv, ...size };
}

/** Overlapping area of two rects divided by the smaller rect's area (0 = apart, 1 = covered). */
export function overlapRatio(a: PosterRect, b: PosterRect): number {
  const ou = Math.min(a.u + a.width / 2, b.u + b.width / 2) - Math.max(a.u - a.width / 2, b.u - b.width / 2);
  const ov =
    Math.min(a.v + a.height / 2, b.v + b.height / 2) - Math.max(a.v - a.height / 2, b.v - b.height / 2);
  if (ou <= 0 || ov <= 0) return 0;
  const smaller = Math.min(a.width * a.height, b.width * b.height);
  return smaller > 0 ? (ou * ov) / smaller : 0;
}

/** Posters covering more than this share of a neighbour are flagged in the UI. */
export const POSTER_OVERLAP_WARN = 0.25;

/**
 * First free spot (no overlap, 3 cm gap) on a surface for a poster of `size`, scanning left to
 * right, top to bottom. Null when nothing fits.
 */
export function findFreeSpot(
  surface: PosterSurface,
  size: { width: number; height: number },
  others: PosterRect[],
  gap = 0.03,
): { du: number; dv: number } | null {
  const c = surfaceCenter(surface);
  const step = 0.05;
  const uStart = surface.uMin + size.width / 2;
  const uEnd = surface.uMax - size.width / 2;
  const vStart = surface.vMax - size.height / 2;
  const vEnd = surface.vMin + size.height / 2;
  if (uEnd < uStart - 1e-9 || vStart < vEnd - 1e-9) return null;
  for (let v = vStart; v >= vEnd - 1e-9; v -= step) {
    for (let u = uStart; u <= uEnd + 1e-9; u += step) {
      const cand: PosterRect = {
        u,
        v,
        width: size.width + gap * 2,
        height: size.height + gap * 2,
      };
      if (others.every((o) => overlapRatio(cand, o) === 0)) return { du: u - c.u, dv: v - c.v };
    }
  }
  return null;
}

/**
 * World placement of a poster centre and the Y rotation that turns local +Z (the paper's front)
 * into the room. Pure math so tests can check it without three.js.
 */
export function posterWorldPlacement(
  surface: PosterSurface,
  rect: Pick<PosterRect, 'u' | 'v'>,
  extraDepth = 0,
): { position: [number, number, number]; rotationY: number; normal: [number, number, number] } {
  const d = surface.depth + extraDepth;
  const { corridorWallX, backWallZ, frontWallZ } = CLASSROOM_DIMENSIONS;
  switch (surface.wall) {
    case 'corridor':
      return { position: [corridorWallX - d, rect.v, rect.u], rotationY: -Math.PI / 2, normal: [-1, 0, 0] };
    case 'rear':
      return { position: [-rect.u, rect.v, backWallZ - d], rotationY: Math.PI, normal: [0, 0, -1] };
    case 'front':
    default:
      return { position: [rect.u, rect.v, frontWallZ + d], rotationY: 0, normal: [0, 0, 1] };
  }
}

/**
 * Camera pose that looks straight at a poster from inside the room, far enough back for the
 * whole sheet to fit the view (`aspect` = viewport width / height).
 */
export function posterCameraPose(
  surface: PosterSurface,
  rect: PosterRect,
  fovDeg: number,
  aspect = 16 / 9,
): { position: [number, number, number]; target: [number, number, number]; fov: number } {
  const place = posterWorldPlacement(surface, rect);
  const half = Math.tan(((fovDeg * Math.PI) / 180) / 2);
  const halfH = half * Math.max(0.3, aspect);
  // Fill ~70% of the height and ~85% of the width, whichever needs more distance (phones are tall).
  const need = Math.max(rect.height / 0.7 / 2 / half, rect.width / 0.85 / 2 / halfH);
  const dist = Math.min(8, Math.max(0.8, need));
  const [px, py, pz] = place.position;
  const [nx, , nz] = place.normal;
  const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
  return {
    position: [
      clamp(px + nx * dist, -4.55, 4.55),
      clamp(py - 0.05, 1.0, 2.6),
      clamp(pz + nz * dist, -5.95, 5.95),
    ],
    target: [px, py, pz],
    fov: fovDeg,
  };
}
