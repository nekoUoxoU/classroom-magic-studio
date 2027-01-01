import { resolveMagicBurnColorId } from './magicBurnPalette';
import { DESK_DIMENSIONS, clamp } from './presets';
import { sanitizeCircleCandleGloss, sanitizeCircleCandleReflect, sanitizeCircleLightIntensity } from './magicLight';
import {
  sanitizeBloomEmberBrightness,
  sanitizeBloomEmberShareScale,
  sanitizeEmberCandleGlow,
  sanitizeEmberRangeCm,
  sanitizeEmberSize,
  sanitizeEmberTrail,
  sanitizeFlashSize,
  sanitizeFlashStrength,
  sanitizeSparkAmount,
  sanitizeSparkLife,
  sanitizeSparkSpeed,
} from './magicSparks';
import { sanitizeFineSparkFloat } from './fineSparks';
import { clampSpinSettings } from './magicSpin';
import {
  PAPER_IMAGE_OFFSET_LIMIT,
  PAPER_IMAGE_SCALE_MAX,
  PAPER_IMAGE_SCALE_MIN,
  PAPER_WHITE_KEY_SOFTNESS_MAX,
  PAPER_WHITE_KEY_THRESHOLD_MAX,
} from './paperImage';
import type {
  MagicBurnDirection,
  MagicSettings,
  MagicSpinAfterAppear,
  PaperEdgeStyle,
  PaperImageFit,
} from './types';

const VALID_PAPER_IMAGE_FITS: ReadonlySet<PaperImageFit> = new Set(['cover', 'contain']);

const VALID_SPIN_AFTER_APPEAR: ReadonlySet<MagicSpinAfterAppear> = new Set(['continue', 'stop']);

const VALID_BURN_DIRECTIONS: ReadonlySet<MagicBurnDirection> = new Set([
  'left-to-right',
  'right-to-left',
  'top-to-bottom',
  'bottom-to-top',
  'center-out',
]);

export const PAPER_ASPECT_WIDTH = 14;
export const PAPER_ASPECT_HEIGHT = 9;
export const PAPER_ASPECT_RATIO = PAPER_ASPECT_WIDTH / PAPER_ASPECT_HEIGHT;

// Base paper dimensions at paperSize = 1.0 (0.448m x 0.288m -> exact 14:9)
export const PAPER_BASE_WIDTH = 0.448;
export const PAPER_BASE_DEPTH = PAPER_BASE_WIDTH / PAPER_ASPECT_RATIO; // 0.288

export const PAPER_TINT_SWATCHES: Array<{ label: string; color: string }> = [
  { label: '白', color: '#f3efe6' },
  { label: 'クリーム', color: '#e6d3ad' },
  { label: '黄土色', color: '#cfa96c' },
  { label: '茶色', color: '#9c7349' },
];

export const PAPER_EDGE_STYLES: Array<{
  id: PaperEdgeStyle;
  labelJa: string;
  descJa: string;
}> = [
  { id: 'normal', labelJa: '通常', descJa: '軽く摩耗した自然な縁' },
  { id: 'deckle', labelJa: '毛羽立ち', descJa: '手漉き繊維の凹凸' },
  { id: 'torn', labelJa: '破れ', descJa: '欠け・裂けのある古紙' },
  { id: 'charred', labelJa: '焦げ', descJa: '焼け焦げて反った縁' },
];

export const CIRCLE_COLOR_SWATCHES: Array<{
  label: string;
  color: string | null;
}> = [
  { label: '原色', color: null },
  { label: '墨黒', color: '#281811' },
  { label: '深紅', color: '#9e1c24' },
  { label: '黄金', color: '#d49a3a' },
  { label: '蒼', color: '#42a5e8' },
  { label: '紫', color: '#a865f2' },
];

export const GLOW_COLOR_SWATCHES: Array<{ label: string; color: string }> = [
  { label: '黄金', color: '#ffb347' },
  { label: '蒼炎', color: '#4db8ff' },
  { label: '深紅', color: '#ff4d4d' },
  { label: '紫紺', color: '#b57aff' },
  { label: '翠緑', color: '#4ce09a' },
];

/**
 * Computes physical 14:9 paper dimensions in meters for a given size factor.
 */
export function computePaperDimensions(paperSize: number): {
  width: number;
  depth: number;
  aspectRatio: number;
} {
  const safeSize = clamp(paperSize, 0.65, 1.3);
  const width = PAPER_BASE_WIDTH * safeSize;
  const depth = width / PAPER_ASPECT_RATIO;
  return {
    width,
    depth,
    aspectRatio: width / depth,
  };
}

/**
 * Computes natural parchment curl lift (in meters, >= 0) at normalized paper coordinates
 * nx in [-1, 1] (left-right) and nz in [-1, 1] (back-front).
 *
 * The central ~60% belly stays flat at y=0 against the desk top so the sheet never floats
 * unnaturally; corners and edges lift gently with subtle asymmetric organic variation.
 */
export function computePaperCurlLift(
  nx: number,
  nz: number,
  paperCurl: number,
  edgeStyle: PaperEdgeStyle,
): number {
  const curl = clamp(paperCurl, 0, 1);
  const effectiveCurl =
    edgeStyle === 'charred' ? Math.min(1.18, curl + 0.14) : curl;
  if (effectiveCurl <= 0.001) return 0;

  const ax = Math.min(1, Math.abs(nx));
  const az = Math.min(1, Math.abs(nz));

  // Distance toward corners & perimeter while keeping inner body strictly flat on desk
  const radialEdge = Math.max(0, (Math.hypot(ax * 0.92, az * 0.95) - 0.52) / 0.81);
  const cornerFocus = Math.pow(
    (Math.max(0, ax - 0.32) / 0.68) * (Math.max(0, az - 0.32) / 0.68),
    1.25,
  );
  const sideEdge = Math.max(0, (Math.max(ax, az) - 0.72) / 0.28);

  // Subtle asymmetry across the 4 corners so it reads like real paper, never symmetric plastic
  const cornerAsym =
    0.72 +
    0.24 * Math.sin(nx * 1.45 + 0.6) +
    0.18 * Math.cos(nz * 1.65 - 0.4);

  // Micro paper cockle wave near edges
  const ripple =
    0.5 +
    0.5 * Math.sin(nx * 5.2 + nz * 3.8);

  const maxLiftMeters = 0.0082; // 8.2mm max corner curl at curl = 1.0
  const shape =
    Math.pow(radialEdge, 2.25) * 0.52 +
    cornerFocus * 0.48 +
    Math.pow(sideEdge, 2.2) * 0.16 * ripple;

  return Math.max(0, shape * cornerAsym * effectiveCurl * maxLiftMeters);
}

/**
 * Gentle cockling of the sheet near its edges (meters, >= 0): a soft, uneven wave that lifts
 * parts of the rim a little. Zero over the central area so the magic circle stays flat.
 */
export function computePaperEdgeUndulation(nx: number, nz: number, paperCurl: number): number {
  const curl = clamp(paperCurl, 0, 1);
  if (curl <= 0.001) return 0;
  const ax = Math.min(1, Math.abs(nx));
  const az = Math.min(1, Math.abs(nz));
  const ramp = (a: number, start: number) => {
    const t = Math.max(0, Math.min(1, (a - start) / (1 - start)));
    return t * t * (3 - 2 * t);
  };
  const edge = Math.max(ramp(ax, 0.6), ramp(az, 0.55));
  if (edge <= 0) return 0;
  const wave =
    (0.5 + 0.5 * Math.sin(nx * 7.3 + 1.1 + 0.8 * Math.sin(nz * 3.1))) *
    (0.55 + 0.45 * Math.sin(nz * 6.1 - 0.7 + 0.6 * Math.cos(nx * 2.3)));
  const sideBias = 0.6 + 0.4 * Math.sin(nx * 2.1 + nz * 1.3 + 0.4);
  return Math.pow(edge, 1.6) * wave * sideBias * curl * 0.0026;
}

/** Height of the sheet's underside above the desk (curl of corners + edge cockling). */
export function computePaperSheetLift(
  nx: number,
  nz: number,
  paperCurl: number,
  edgeStyle: PaperEdgeStyle,
): number {
  return computePaperCurlLift(nx, nz, paperCurl, edgeStyle) + computePaperEdgeUndulation(nx, nz, paperCurl);
}

/**
 * Computes subtle 3D perimeter silhouette irregularity (in meters) along the edge of the paper
 * for deckle, torn, and charred paper edge styles. Zero in the interior.
 */
export function computePaperEdgePerturbation(
  nx: number,
  nz: number,
  edgeStyle: PaperEdgeStyle,
): { dx: number; dz: number } {
  if (edgeStyle === 'normal') {
    return { dx: 0, dz: 0 };
  }

  const edgeX = Math.max(0, (Math.abs(nx) - 0.88) / 0.12);
  const edgeZ = Math.max(0, (Math.abs(nz) - 0.88) / 0.12);
  if (edgeX <= 0 && edgeZ <= 0) {
    return { dx: 0, dz: 0 };
  }

  const ang = Math.atan2(nz, nx);
  if (edgeStyle === 'deckle') {
    const wave =
      0.0022 * Math.sin(ang * 23 + nx * 11) +
      0.0014 * Math.cos(ang * 41 - nz * 15);
    return {
      dx: -Math.sign(nx || 1) * edgeX * Math.abs(wave),
      dz: -Math.sign(nz || 1) * edgeZ * Math.abs(wave),
    };
  }

  if (edgeStyle === 'torn') {
    // Deep jagged notches + one slightly torn top-right corner
    const notchA = Math.max(0, Math.sin(ang * 13 + 0.9)) * 0.0065;
    const notchB = Math.max(0, Math.cos(ang * 29 - 1.4)) * 0.0042;
    const cornerChip =
      nx > 0.72 && nz < -0.72 ? 0.0095 * (nx - 0.72) * (-nz - 0.72) * 12 : 0;
    const mag = notchA + notchB + cornerChip;
    return {
      dx: -Math.sign(nx || 1) * edgeX * mag,
      dz: -Math.sign(nz || 1) * edgeZ * mag,
    };
  }

  // 'charred': uneven shrunken burn scallops around rim
  const burn =
    0.0018 +
    Math.max(0, Math.sin(ang * 17 + 2.1)) * 0.0048 +
    Math.max(0, Math.cos(ang * 31 - 0.7)) * 0.0028;
  return {
    dx: -Math.sign(nx || 1) * edgeX * burn,
    dz: -Math.sign(nz || 1) * edgeZ * burn,
  };
}

/**
 * Computes the 4 ritual candle corner positions and their desk/paper resting heights so
 * candles remain naturally seated at the paper corners across all paper sizes, thicknesses, and curls.
 */
export function computeCandleCornerPlacements(
  paperSize: number,
  paperThickness: number,
  paperCurl: number,
  edgeStyle: PaperEdgeStyle,
  /** Optional: whether paper exists at normalized (nx, nz) (custom image transparency). */
  hasPaperAt?: (nx: number, nz: number) => boolean,
): Array<{ x: number; yOffset: number; z: number }> {
  const { width, depth } = computePaperDimensions(paperSize);
  const halfW = width / 2;
  const halfD = depth / 2;

  // Keep candle saucers near paper corners while preventing inter-candle crowding or rim overhang
  const maxDeskX = DESK_DIMENSIONS.width / 2 - 0.048;
  const maxDeskZ = DESK_DIMENSIONS.depth / 2 - 0.045;
  const cx = clamp(halfW - 0.042, 0.11, maxDeskX);
  const cz = clamp(halfD - 0.039, 0.085, maxDeskZ);

  const corners: Array<[number, number]> = [
    [-cx, -cz],
    [cx, -cz],
    [-cx, cz],
    [cx, cz],
  ];

  return corners.map(([x, z]) => {
    const insidePaper = Math.abs(x) <= halfW - 0.006 && Math.abs(z) <= halfD - 0.006;
    if (!insidePaper) {
      return { x, yOffset: 0, z };
    }
    const nx = x / halfW;
    const nz = z / halfD;
    if (hasPaperAt && !hasPaperAt(nx, nz)) {
      return { x, yOffset: 0, z };
    }
    const lift = computePaperSheetLift(nx, nz, paperCurl, edgeStyle);
    return {
      x,
      yOffset: lift + paperThickness,
      z,
    };
  });
}

export function clampMagicSettings(
  prev: MagicSettings,
  patch: Partial<MagicSettings>,
): MagicSettings {
  const nextDir =
    patch.burnDirection && VALID_BURN_DIRECTIONS.has(patch.burnDirection)
      ? patch.burnDirection
      : prev.burnDirection;
  // Missing spin values (settings from before these options) fall back to the defaults.
  const spin = clampSpinSettings({
    spinSpeedDegPerSec: patch.spinSpeedDegPerSec ?? prev.spinSpeedDegPerSec,
    spinEaseInSec: patch.spinEaseInSec ?? prev.spinEaseInSec,
    spinEaseOutSec: patch.spinEaseOutSec ?? prev.spinEaseOutSec,
  });

  return {
    ...prev,
    ...patch,
    paperAging: clamp(patch.paperAging ?? prev.paperAging, 0, 1),
    paperRoughness: clamp(patch.paperRoughness ?? prev.paperRoughness, 0.15, 1),
    paperThickness: clamp(patch.paperThickness ?? prev.paperThickness, 0.0008, 0.006),
    paperCurl: clamp(patch.paperCurl ?? prev.paperCurl, 0, 1),
    paperSize: clamp(patch.paperSize ?? prev.paperSize, 0.65, 1.3),
    paperImageFit:
      patch.paperImageFit && VALID_PAPER_IMAGE_FITS.has(patch.paperImageFit)
        ? patch.paperImageFit
        : prev.paperImageFit,
    paperImageScaleX: clamp(patch.paperImageScaleX ?? prev.paperImageScaleX, PAPER_IMAGE_SCALE_MIN, PAPER_IMAGE_SCALE_MAX),
    paperImageScaleY: clamp(patch.paperImageScaleY ?? prev.paperImageScaleY, PAPER_IMAGE_SCALE_MIN, PAPER_IMAGE_SCALE_MAX),
    paperImageAspectLocked: Boolean(patch.paperImageAspectLocked ?? prev.paperImageAspectLocked),
    paperImageOffsetX: clamp(patch.paperImageOffsetX ?? prev.paperImageOffsetX, -PAPER_IMAGE_OFFSET_LIMIT, PAPER_IMAGE_OFFSET_LIMIT),
    paperImageOffsetY: clamp(patch.paperImageOffsetY ?? prev.paperImageOffsetY, -PAPER_IMAGE_OFFSET_LIMIT, PAPER_IMAGE_OFFSET_LIMIT),
    paperWhiteKeyEnabled: Boolean(patch.paperWhiteKeyEnabled ?? prev.paperWhiteKeyEnabled),
    paperWhiteKeyThreshold: clamp(patch.paperWhiteKeyThreshold ?? prev.paperWhiteKeyThreshold, 0, PAPER_WHITE_KEY_THRESHOLD_MAX),
    paperWhiteKeySoftness: clamp(patch.paperWhiteKeySoftness ?? prev.paperWhiteKeySoftness, 0, PAPER_WHITE_KEY_SOFTNESS_MAX),
    paperWhiteKeyEdgeOnly: Boolean(patch.paperWhiteKeyEdgeOnly ?? prev.paperWhiteKeyEdgeOnly),
    circleScale: clamp(patch.circleScale ?? prev.circleScale, 0.35, 1.25),
    circleOffsetX: clamp(patch.circleOffsetX ?? prev.circleOffsetX, -0.45, 0.45),
    circleOffsetY: clamp(patch.circleOffsetY ?? prev.circleOffsetY, -0.45, 0.45),
    circleRotationDeg: clamp(patch.circleRotationDeg ?? prev.circleRotationDeg, -180, 180),
    circleOpacity: clamp(patch.circleOpacity ?? prev.circleOpacity, 0, 1),
    glowIntensity: clamp(patch.glowIntensity ?? prev.glowIntensity, 0, 2.5),
    burnDirection: nextDir,
    spinAfterAppear:
      patch.spinAfterAppear && VALID_SPIN_AFTER_APPEAR.has(patch.spinAfterAppear)
        ? patch.spinAfterAppear
        : prev.spinAfterAppear,
    spinSpeedDegPerSec: spin.speedDegPerSec,
    spinEaseInSec: spin.easeInSec,
    spinEaseOutSec: spin.easeOutSec,
    burnSpeed: clamp(patch.burnSpeed ?? prev.burnSpeed, 0.25, 2.5),
    burnEdgeWidth: clamp(patch.burnEdgeWidth ?? prev.burnEdgeWidth, 0.02, 0.22),
    burnIrregularity: clamp(patch.burnIrregularity ?? prev.burnIrregularity, 0, 1),
    burnGlowEnabled: Boolean(patch.burnGlowEnabled ?? prev.burnGlowEnabled),
    circleGlowEnabled: Boolean(patch.circleGlowEnabled ?? prev.circleGlowEnabled),
    burnColor: resolveMagicBurnColorId(patch.burnColor ?? prev.burnColor),
    spinOnAppear: (patch.spinOnAppear ?? prev.spinOnAppear) !== false,
    // Missing values (settings from before these options) fall back to the defaults.
    circleLightEnabled: Boolean(patch.circleLightEnabled ?? prev.circleLightEnabled ?? true),
    circleLightIntensity: sanitizeCircleLightIntensity(patch.circleLightIntensity ?? prev.circleLightIntensity),
    circleLightShadows: Boolean(patch.circleLightShadows ?? prev.circleLightShadows ?? true),
    flashStrength: sanitizeFlashStrength(patch.flashStrength ?? prev.flashStrength),
    sparkAmount: sanitizeSparkAmount(patch.sparkAmount ?? prev.sparkAmount),
    sparkSpeed: sanitizeSparkSpeed(patch.sparkSpeed ?? prev.sparkSpeed),
    sparkLife: sanitizeSparkLife(patch.sparkLife ?? prev.sparkLife),
    flashSize: sanitizeFlashSize(patch.flashSize ?? prev.flashSize),
    bloomEmberBrightness: sanitizeBloomEmberBrightness(patch.bloomEmberBrightness ?? prev.bloomEmberBrightness),
    emberSize: sanitizeEmberSize(patch.emberSize ?? prev.emberSize),
    emberTrail: sanitizeEmberTrail(patch.emberTrail ?? prev.emberTrail),
    emberDepthEnabled: (patch.emberDepthEnabled ?? prev.emberDepthEnabled) !== false,
    emberCandleGlow: sanitizeEmberCandleGlow(patch.emberCandleGlow ?? prev.emberCandleGlow),
    circleCandleGloss: sanitizeCircleCandleGloss(patch.circleCandleGloss ?? prev.circleCandleGloss),
    circleCandleReflect: sanitizeCircleCandleReflect(patch.circleCandleReflect ?? prev.circleCandleReflect),
    emberRangeCm: sanitizeEmberRangeCm(patch.emberRangeCm ?? prev.emberRangeCm),
    emberStreakEnabled: (patch.emberStreakEnabled ?? prev.emberStreakEnabled) === true,
    emberFineEnabled: (patch.emberFineEnabled ?? prev.emberFineEnabled) === true,
    emberFineFloat: sanitizeFineSparkFloat(patch.emberFineFloat ?? prev.emberFineFloat),
    emberRimEnabled: (patch.emberRimEnabled ?? prev.emberRimEnabled) !== false,
    emberSpreadEnabled: (patch.emberSpreadEnabled ?? prev.emberSpreadEnabled) !== false,
    emberStaggerEnabled: (patch.emberStaggerEnabled ?? prev.emberStaggerEnabled) !== false,
    emberPopEnabled: (patch.emberPopEnabled ?? prev.emberPopEnabled) === true,
    bloomEmberShare: sanitizeBloomEmberShareScale(patch.bloomEmberShare ?? prev.bloomEmberShare),
  };
}

export function isSupportedImageFile(file: { name: string; type?: string }): boolean {
  const mime = (file.type ?? '').toLowerCase();
  if (
    mime === 'image/png' ||
    mime === 'image/jpeg' ||
    mime === 'image/jpg' ||
    mime === 'image/webp'
  ) {
    return true;
  }
  return /\.(png|jpe?g|webp)$/i.test(file.name.trim());
}
