import {
  CUE_KINDS,
  EASING_LABELS,
  ORBIT_LABELS,
  PATH_LABELS,
  ZOOM_MAX,
  ZOOM_MIN,
  createAnimation,
  easeAmountFrom,
  createKey,
  isSameFraming,
  newAnimationId,
  normalizeAnimation,
  roundTime,
  type AnimationCue,
  type AnimationStart,
  type CameraAnimation,
  type CameraEasing,
  type CameraKey,
  type CameraPathKind,
  type CueKind,
  type OrbitDirection,
  type StartChoice,
  type Vec3,
} from './cameraAnimation';
import { comfortableSeconds, type CameraPace } from './cameraTiming';
import { CLASSROOM_DIMENSIONS, DESK_DIMENSIONS, RITUAL_DESK_POS, clamp } from './presets';
import type { CameraPose } from './types';

/**
 * The language the AI writes camera work in. It thinks in shots ("the circle, from the corridor
 * side, 30° down, 1.4 m away") and in moves between them; `applyPlan` turns that into the
 * ordinary keys, zooms and cues of a route, which stay editable by hand.
 */

export type SubjectKind = 'circle' | 'room' | 'chalkboard' | 'windows' | 'corridorWall' | 'point';

export interface PlanCamera {
  subject: SubjectKind;
  /** Only for subject 'point'. */
  point: Vec3 | null;
  /** Heading of the camera seen from the subject: 0 back wall, 90 corridor, 180 chalkboard, 270 windows. */
  azimuthDeg: number;
  /** 0 level with the subject, 90 straight above it. */
  elevationDeg: number;
  distanceM: number;
  fovDeg: number;
}

export interface PlanShot {
  /** 'P1'... an existing framing, 'VIEW' the view on screen; null when `camera` describes it. */
  ref: string | null;
  camera: PlanCamera | null;
  holdSec: number;
  path: CameraPathKind;
  easing: CameraEasing;
  /** 0 = steady, 100 = the usual easing, 200 = far more pronounced. */
  easePercent: number;
  orbitDirection: OrbitDirection;
  /** Seconds to the next shot; null = worked out from the move. */
  travelSec: number | null;
}

/** Tied to a shot, so it stays with the picture when the timing changes. */
export interface PlanZoom {
  shot: number;
  offsetSec: number;
  durationSec: number;
  zoom: number;
  easing: CameraEasing;
  /** 0 = steady, 100 = the usual easing, 200 = far more pronounced. */
  easePercent: number;
}
export interface PlanCue {
  shot: number;
  offsetSec: number;
  kind: CueKind;
  /** The cue of the route this one was: keeps the spark settings it has there. */
  ref: string | null;
}

export interface CameraPlan {
  destination: 'current' | 'new';
  name: string;
  pace: CameraPace;
  shots: PlanShot[];
  zooms: PlanZoom[];
  cues: PlanCue[];
  start: AnimationStart;
}

export interface CameraReply {
  message: string;
  /** Null when the AI only answers or asks something. */
  plan: CameraPlan | null;
}

const percentOf = (k: { easeAmount?: number }) => Math.round((k.easeAmount ?? 1) * 100);

// ---------------------------------------------------------------- schema

const obj = (properties: Record<string, unknown>) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});
const orNull = <T extends { type: string }>(schema: T) => ({ ...schema, type: [schema.type, 'null'] });
const num = { type: 'number' };
const text = { type: 'string' };
const choice = (values: readonly string[]) => ({ type: 'string', enum: [...values] });
const list = (items: unknown) => ({ type: 'array', items });

const SUBJECTS: SubjectKind[] = ['circle', 'room', 'chalkboard', 'windows', 'corridorWall', 'point'];
const PATHS = Object.keys(PATH_LABELS) as CameraPathKind[];
const EASINGS = Object.keys(EASING_LABELS) as CameraEasing[];
const DIRECTIONS = Object.keys(ORBIT_LABELS) as OrbitDirection[];
const PACES: CameraPace[] = ['slow', 'normal', 'fast'];
const STARTS: StartChoice[] = ['auto', 'on', 'off'];

export const CAMERA_REPLY_SCHEMA = obj({
  message: text,
  plan: orNull(
    obj({
      destination: choice(['current', 'new']),
      name: text,
      pace: choice(PACES),
      shots: list(
        obj({
          ref: orNull(text),
          camera: orNull(
            obj({
              subject: choice(SUBJECTS),
              point: orNull(obj({ x: num, y: num, z: num })),
              azimuthDeg: num,
              elevationDeg: num,
              distanceM: num,
              fovDeg: num,
            }),
          ),
          holdSec: num,
          path: choice(PATHS),
          easing: choice(EASINGS),
          easePercent: num,
          orbitDirection: choice(DIRECTIONS),
          travelSec: orNull(num),
        }),
      ),
      zooms: list(obj({ shot: num, offsetSec: num, durationSec: num, zoom: num, easing: choice(EASINGS), easePercent: num })),
      cues: list(obj({ shot: num, offsetSec: num, kind: choice(CUE_KINDS), ref: orNull({ type: 'string' }) })),
      start: obj({ candles: choice(STARTS), circle: choice(STARTS), ceiling: choice(STARTS) }),
    }),
  ),
});

type Raw = Record<string, unknown>;
const isRaw = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v);
const rawList = (v: unknown): Raw[] => (Array.isArray(v) ? v.filter(isRaw) : []);
const number = (v: unknown, min: number, max: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback;
const pick = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;

/** Checks what the AI sent. Null when it is not a usable reply. */
export function parseReply(json: string): CameraReply | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRaw(raw) || typeof raw.message !== 'string') return null;
  const message = raw.message.trim();
  if (!isRaw(raw.plan)) return message ? { message, plan: null } : null;
  const p = raw.plan;
  const shots = rawList(p.shots).map((s): PlanShot => {
    const c = isRaw(s.camera) ? s.camera : null;
    const at = c && isRaw(c.point) ? c.point : null;
    return {
      ref: typeof s.ref === 'string' ? s.ref : null,
      camera: c && {
        subject: pick(c.subject, SUBJECTS, 'circle'),
        point: at && [number(at.x, -4.8, 4.8, 0), number(at.y, 0, 3.1, 0.8), number(at.z, -6.3, 6.3, 0)],
        azimuthDeg: number(c.azimuthDeg, -720, 720, 0),
        elevationDeg: number(c.elevationDeg, -80, 90, 30),
        distanceM: number(c.distanceM, 0.15, 12, 1.5),
        fovDeg: number(c.fovDeg, 15, 90, 40),
      },
      holdSec: number(s.holdSec, 0, 60, 0),
      path: pick(s.path, PATHS, 'smooth'),
      easing: pick(s.easing, EASINGS, 'auto'),
      easePercent: number(s.easePercent, 0, 200, 100),
      orbitDirection: pick(s.orbitDirection, DIRECTIONS, 'short'),
      travelSec: typeof s.travelSec === 'number' ? number(s.travelSec, 0.1, 120, 3) : null,
    };
  });
  if (shots.length === 0) return null;
  const shot = (v: unknown) => Math.round(number(v, 0, shots.length - 1, 0));
  const start = isRaw(p.start) ? p.start : {};
  return {
    message,
    plan: {
      destination: pick(p.destination, ['current', 'new'], 'current'),
      name: typeof p.name === 'string' ? p.name.trim().slice(0, 40) : '',
      pace: pick(p.pace, PACES, 'normal'),
      shots,
      zooms: rawList(p.zooms).map((z) => ({
        shot: shot(z.shot),
        offsetSec: number(z.offsetSec, -60, 60, 0),
        durationSec: number(z.durationSec, 0, 60, 1.5),
        zoom: number(z.zoom, ZOOM_MIN, ZOOM_MAX, 1),
        easing: pick(z.easing, EASINGS, 'auto'),
        easePercent: number(z.easePercent, 0, 200, 100),
      })),
      cues: rawList(p.cues)
        .filter((c) => CUE_KINDS.includes(c.kind as CueKind))
        .map((c) => ({
          shot: shot(c.shot),
          offsetSec: number(c.offsetSec, -60, 60, 0),
          kind: c.kind as CueKind,
          ref: typeof c.ref === 'string' ? c.ref : null,
        })),
      start: {
        candles: pick(start.candles, STARTS, 'auto'),
        circle: pick(start.circle, STARTS, 'auto'),
        ceiling: pick(start.ceiling, STARTS, 'auto'),
      },
    },
  };
}

// ---------------------------------------------------------------- framing

type Offset = { x: number; z: number };

function subjectPoint(camera: PlanCamera, ritualOffset: Offset): Vec3 {
  const { windowWallX, corridorWallX, frontWallZ } = CLASSROOM_DIMENSIONS;
  switch (camera.subject) {
    case 'circle':
      return [
        RITUAL_DESK_POS.x + ritualOffset.x,
        DESK_DIMENSIONS.height + 0.01,
        RITUAL_DESK_POS.z + ritualOffset.z,
      ];
    case 'room':
      return [0, 0.9, -0.5];
    case 'chalkboard':
      return [0, 1.5, frontWallZ + 0.1];
    case 'windows':
      return [windowWallX + 0.1, 1.6, 0];
    case 'corridorWall':
      return [corridorWallX - 0.1, 1.5, 0];
    case 'point':
      return camera.point ?? [0, 0.9, 0];
  }
}

/** The camera never leaves the room (same limits as the live view). */
const insideRoom = ([x, y, z]: Vec3) => Math.abs(x) <= 4.6 && y >= 0.26 && y <= 3 && Math.abs(z) <= 6;

export function framingPose(camera: PlanCamera, ritualOffset: Offset): CameraPose {
  const target = subjectPoint(camera, ritualOffset);
  // Not exactly 90°: straight down has no heading of its own.
  const elevation = (Math.min(88.5, camera.elevationDeg) * Math.PI) / 180;
  const azimuth = (camera.azimuthDeg * Math.PI) / 180;
  const at = (r: number): Vec3 => [
    target[0] + r * Math.cos(elevation) * Math.sin(azimuth),
    target[1] + r * Math.sin(elevation),
    target[2] + r * Math.cos(elevation) * Math.cos(azimuth),
  ];
  // Too far away for the room: come closer along the same line, so the angle stays as asked.
  let position = at(camera.distanceM);
  for (let k = 0.98; k > 0.05 && !insideRoom(position); k -= 0.02) position = at(camera.distanceM * k);
  if (!insideRoom(position)) {
    position = [clamp(position[0], -4.6, 4.6), clamp(position[1], 0.26, 3), clamp(position[2], -6, 6)];
  }
  return { position, target, fov: camera.fovDeg };
}

// ---------------------------------------------------------------- route <-> shots

interface ShotGroup {
  key: CameraKey;
  /** The key the camera leaves from: the last one of a hold. */
  leave: CameraKey;
}

/** Keys as shots: a framing that stands still for a while is two keys but one shot. */
function groupShots(keys: CameraKey[]): ShotGroup[] {
  const groups: ShotGroup[] = [];
  for (const key of keys) {
    const last = groups[groups.length - 1];
    if (last && isSameFraming(last.leave, key)) last.leave = key;
    else groups.push({ key, leave: key });
  }
  return groups;
}

export interface PlanContext {
  /** What the AI gets to read. */
  description: string;
  /** Framings it can refer to. */
  poses: Map<string, { pose: CameraPose; keyId: string | null }>;
}

const r2 = (v: number) => Math.round(v * 100) / 100;

/** Describes the route and the current view in the terms of the plan. */
export function describeForPlan(
  animation: CameraAnimation,
  view: CameraPose | null,
  ritualOffset: Offset,
  /** What is on in the studio right now, where a route with start 'auto' may begin. */
  studioNow: { circleShown: boolean; ceilingOn: boolean } | null = null,
): PlanContext {
  const circle = subjectPoint(
    { subject: 'circle', point: null, azimuthDeg: 0, elevationDeg: 0, distanceM: 1, fovDeg: 40 },
    ritualOffset,
  );
  const framing = (pose: CameraPose) => {
    const [x, y, z] = [0, 1, 2].map((i) => pose.position[i] - circle[i]);
    const distance = Math.hypot(x, y, z);
    return {
      position: pose.position.map(r2),
      lookAt: pose.target.map(r2),
      fovDeg: r2(pose.fov),
      seenFromCircle: {
        azimuthDeg: Math.round(((Math.atan2(x, z) * 180) / Math.PI + 360) % 360),
        elevationDeg: Math.round((Math.asin(y / Math.max(1e-6, distance)) * 180) / Math.PI),
        distanceM: r2(distance),
      },
    };
  };
  const poses: PlanContext['poses'] = new Map();
  const groups = groupShots(animation.keys);
  const anchor = (time: number) => {
    let shot = 0;
    groups.forEach((g, i) => {
      if (g.key.time <= time + 1e-6) shot = i;
    });
    return { shot, offsetSec: r2(time - (groups[shot]?.key.time ?? 0)) };
  };
  const shots = groups.map(({ key, leave }, i) => {
    const ref = `P${i + 1}`;
    poses.set(ref, { pose: key, keyId: key.id });
    const next = groups[i + 1];
    // Before a cut the picture just stands: all of it is hold.
    const cut = next !== undefined && leave.path === 'cut';
    const until = next ? (cut ? next.key.time : leave.time) : animation.duration;
    return {
      ref,
      atSec: key.time,
      ...framing(key),
      holdSec: r2(until - key.time),
      path: leave.path,
      easing: leave.easing,
      easePercent: percentOf(leave),
      orbitDirection: leave.orbitDirection,
      travelSec: next && !cut ? r2(next.key.time - leave.time) : null,
    };
  });
  if (view) poses.set('VIEW', { pose: view, keyId: null });
  return {
    poses,
    description: JSON.stringify({
      route: {
        name: animation.name,
        totalSec: animation.duration,
        shots,
        zooms: animation.zooms.map((z) => ({ ...anchor(z.time), durationSec: z.duration, zoom: z.zoom, easing: z.easing, easePercent: percentOf(z) })),
        cues: animation.cues.map((c) => ({ ...anchor(c.time), kind: c.kind, ref: c.sparks ? c.id : null })),
        start: animation.start,
      },
      VIEW: view && framing(view),
      studioNow,
    }),
  };
}

/** Turns the plan into an ordinary route. Null when it refers to a framing that is not there. */
export function applyPlan(
  plan: CameraPlan,
  base: CameraAnimation,
  poses: PlanContext['poses'],
  ritualOffset: Offset,
): CameraAnimation | null {
  const fresh = plan.destination === 'new';
  const used = new Set<string>();
  const keys: CameraKey[] = [];
  const shotTimes: number[] = [];
  const framings: CameraKey[] = [];
  for (const s of plan.shots) {
    const known = s.ref ? poses.get(s.ref) : undefined;
    if (!known && !s.camera) return null;
    // A point the user has moved while the AI was thinking keeps its new framing.
    const edited = known?.keyId ? base.keys.find((k) => k.id === known.keyId) : undefined;
    const pose = known ? (edited ?? known.pose) : framingPose(s.camera!, ritualOffset);
    const key: CameraKey = {
      ...createKey(pose, 0),
      path: s.path,
      easing: s.easing,
      ...easeAmountFrom(s.easePercent / 100),
      orbitDirection: s.orbitDirection,
    };
    if (!fresh && known?.keyId && !used.has(known.keyId)) {
      key.id = known.keyId;
      used.add(known.keyId);
    }
    framings.push(key);
  }

  let time = 0;
  framings.forEach((key, i) => {
    const shot = plan.shots[i];
    const next = framings[i + 1];
    shotTimes.push(time);
    keys.push({ ...key, time });
    if (!next) {
      time += shot.holdSec;
      return;
    }
    if (shot.holdSec >= 0.1 && shot.path !== 'cut') {
      keys[keys.length - 1] = { ...key, time, path: 'straight', easing: 'auto', easeAmount: undefined, orbitDirection: 'short' };
      time += shot.holdSec;
      keys.push({ ...key, id: newAnimationId('key'), time });
    }
    if (shot.path === 'cut') {
      // The picture simply stands until the cut.
      time += (shot.travelSec ?? 0) + shot.holdSec || comfortableSeconds(key, next, plan.pace);
    } else {
      const before = plan.shots[i - 1];
      const after = plan.shots[i + 1];
      const rests =
        Number(!before || before.path === 'cut' || shot.holdSec >= 0.1) +
        Number(!framings[i + 2] || after.path === 'cut' || after.holdSec >= 0.1);
      time += shot.travelSec ?? comfortableSeconds(key, next, plan.pace, 0, rests);
    }
  });

  const at = (z: { shot: number; offsetSec: number }) =>
    roundTime(Math.max(0, shotTimes[z.shot] + z.offsetSec));
  const zooms = plan.zooms.map((z) => ({
    id: newAnimationId('zoom'),
    time: at(z),
    duration: z.durationSec,
    zoom: z.zoom,
    easing: z.easing,
    ...easeAmountFrom(z.easePercent / 100),
  }));
  const cues = plan.cues.map((c): AnimationCue => {
    const sparks = c.kind === 'magicFlash' ? base.cues.find((x) => x.id === c.ref)?.sparks : undefined;
    return { id: newAnimationId('cue'), time: at(c), kind: c.kind, ...(sparks && { sparks }) };
  });
  const duration = Math.max(
    time,
    ...zooms.map((z) => z.time + z.duration),
    ...cues.map((c) => c.time),
  );
  return normalizeAnimation({
    ...(fresh ? createAnimation(plan.name || 'AIのカメラ') : base),
    name: plan.name || (fresh ? 'AIのカメラ' : base.name),
    duration,
    keys,
    zooms,
    cues,
    start: plan.start,
  });
}
