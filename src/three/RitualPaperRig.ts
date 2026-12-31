import * as THREE from 'three';
import { emberCandleGlowUniforms } from './emberCandleGlow';
import { FineSparkMesh } from './fineSparkMesh';
import {
  computeCandleCornerPlacements,
  computePaperDimensions,
  computePaperSheetLift,
} from '../studio/magic';
import { DESK_DIMENSIONS } from '../studio/presets';
import {
  type MagicBurnRuntimeState,
  computeMagicBurnDurationSec,
  createInitialMagicBurnRuntime,
  computeCenterOutBurnRadius,
  directionToShaderCode,
  evaluateMagicBurnVisibility,
  pauseMagicBurn,
  playMagicBurn,
  replayMagicBurn,
  stepMagicBurn,
  triggerMagicBurnAction,
} from '../studio/magicBurn';
import {
  MAGIC_CIRCLE_TEX_PX_PER_PAPER_HEIGHT,
  MAGIC_PAPER_UV_ASPECT,
  advanceCircleSpinTime,
  computeCircleSpinPivotUv,
  computeCircleTextureSidePx,
  computeCircleTextureSpan,
  computeSpinPlanKey,
  createCanonicalSpinTrack,
  evaluateSpinTrack,
  replanSpinTrack,
  shouldResetCircleSpin,
  wrapSpinAngle,
  type SpinTrack,
} from '../studio/magicSpin';
import type {
  MagicBurnAction,
  MagicSettings,
} from '../studio/types';
import {
  CIRCLE_LIGHT_COLOR_HEX,
  CIRCLE_LIGHT_DECAY,
  CIRCLE_LIGHT_DISTANCE_M,
  CIRCLE_LIGHT_HEIGHT_M,
  CIRCLE_LIGHT_APPEAR_CD,
  sanitizeCircleCandleReflect,
  sanitizeCircleCandleGloss,
  computeCandleShadowDarkness,
  computeCircleCentreLocal,
  CIRCLE_LIGHT_APPEAR_RELEASE_SEC,
  combineCircleLight,
  computeAppearLightTarget,
  computeFlashLightTarget,
  computeFlashVisualLevel,
  smoothCircleLight,
} from '../studio/magicLight';
import {
  type FlashState,
  IDLE_FLASH,
  computeEmberBrightness,
  computeEmberSizeFactor,
  computeHotEmberShare,
  computeBloomEmberGlowBoost,
  sanitizeBloomEmberBrightness,
  sanitizeEmberTrail,
  sanitizeEmberSize,
  EMBER_BIRTH_SPREAD_RADII,
  EMBER_BIRTH_STAGGER_SEC,
  STREAK_SPARK_MOTION,
  EMBER_RANGE_RADII,
  computeEmberRangeM,
  sanitizeEmberRangeCm,
  computeEmberTightness,
  sanitizeEmberCandleGlow,
  computeEmberCandleGlowLevel,
  BLOOM_EMBER_BRIGHTNESS_DEFAULT,
  computeEmberPop,
  sanitizeFlashSize,
  computeSparkBurstCount,
  countLiveSparks,
  createSparkPool,
  emitSparkBurst,
  evaluateFlash,
  isSparkAlive,
  sparkAgeNorm,
  stepFlash,
  stepSparks,
  triggerFlash,
} from '../studio/magicSparks';
import {
  computeFineSparkCount,
  countLiveFineSparks,
  createFineSparkPool,
  emitFineSparks,
  fineSparkArrays,
  fineSparkReach,
  stepFineSparks,
} from '../studio/fineSparks';
import type { CandleRig } from './classroomBuilder';
import {
  MAGIC_BURN_COLOR_DEFAULT,
  MAGIC_BURN_PALETTES,
  resolveMagicBurnPalette,
  type MagicBurnPalette,
} from '../studio/magicBurnPalette';

const DEFAULT_BURN_PALETTE = MAGIC_BURN_PALETTES[MAGIC_BURN_COLOR_DEFAULT];
import {
  type PaperSheetShape,
  buildPaperContactShadowTexture,
  buildPaperOverlayGeometry,
  buildPaperSheetGeometry,
  generateParchmentMaps,
  paperMaskHasPaper,
  rasterizeCustomPaperImage,
} from './paperSheetBuilder';

/**
 * "発動" flash: a glow welling up from the circle centre, built like the candle flame's halo
 * (soft outer glow + small core). Fixed colours (linear RGB): orange core, red-orange halo;
 * kept dim so tone mapping never pushes it towards white.
 */
const FLASH_CORE_COLOR = new THREE.Color(1.0, 0.26, 0.05);
const FLASH_HALO_COLOR = new THREE.Color(1.0, 0.15, 0.03);
/** Candle shadow decals: segments along each strip, max length (m) from the light. */
const CANDLE_SHADOW_SLOTS = 4;
/** Saucer of the default candle: radius and rim height (m) (classroomBuilder). */
const DEFAULT_SAUCER_RADIUS_M = 0.026;
const DEFAULT_SAUCER_HEIGHT_M = 0.0095;
/** HDR gain of the embers (keeps the hot core above the bloom threshold only a little). */
const EMBER_INTENSITY = 1.15;
/** Radius (m) of the default candle pillar (classroomBuilder). */
const DEFAULT_CANDLE_RADIUS_M = 0.0135;

/** Contact-shadow margin around the sheet on each side (m). */
const PAPER_SHADOW_MARGIN = 0.018;
/** Coalesces paper rebuilds while a slider is dragged (ms). */
const PAPER_REBUILD_COOLDOWN_MS = 90;

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
  ];
}

function generateMagicCircleOverlayMaps(
  imageSource: HTMLImageElement | HTMLCanvasElement,
  settings: MagicSettings,
  maxAnisotropy: number,
): {
  circleTexture: THREE.CanvasTexture;
  emissiveMaskTexture: THREE.CanvasTexture;
  /** Side of the square texture in paper heights (uCircleTexSpan). */
  texSpan: number;
} {
  const srcW =
    'naturalWidth' in imageSource
      ? imageSource.naturalWidth || imageSource.width
      : imageSource.width;
  const srcH =
    'naturalHeight' in imageSource
      ? imageSource.naturalHeight || imageSource.height
      : imageSource.height;
  const srcAspect = srcW / Math.max(1, srcH);

  // Preserve magic circle's own aspect ratio. Size is relative to the sheet height, at the
  // same pixel density the former 14:9 (1120×720) texture used.
  const targetDiameter = MAGIC_CIRCLE_TEX_PX_PER_PAPER_HEIGHT * settings.circleScale;
  let drawW = targetDiameter;
  let drawH = targetDiameter;
  if (srcAspect > 1) {
    drawH = targetDiameter / srcAspect;
  } else if (srcAspect < 1) {
    drawW = targetDiameter * srcAspect;
  }

  // The circle is baked, centred, into a square texture big enough to hold it at any angle
  // (static rotation and spin), so nothing is ever cut off. Its placement on the sheet
  // (offset) and the spin are applied in the shader via uCircleSpinPivot / uCircleSpinAngle.
  const side = computeCircleTextureSidePx(drawW, drawH);
  const w = side;
  const h = side;
  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = w;
  tmpCanvas.height = h;
  const tCtx = tmpCanvas.getContext('2d')!;
  tCtx.clearRect(0, 0, w, h);

  const centerX = w / 2;
  const centerY = h / 2;
  const rotRad = (settings.circleRotationDeg * Math.PI) / 180;

  tCtx.save();
  tCtx.translate(centerX, centerY);
  tCtx.rotate(rotRad);
  tCtx.drawImage(imageSource, -drawW / 2, -drawH / 2, drawW, drawH);
  tCtx.restore();

  // Sample original source image (untransformed) to classify transparent PNG vs light/dark paper
  const probeCanvas = document.createElement('canvas');
  probeCanvas.width = 64;
  probeCanvas.height = 64;
  const pCtx = probeCanvas.getContext('2d')!;
  pCtx.drawImage(imageSource, 0, 0, 64, 64);
  const pData = pCtx.getImageData(0, 0, 64, 64).data;

  let transparentPixels = 0;
  let cornerLumSum = 0;
  let cornerSamples = 0;
  for (let y = 0; y < 64; y++) {
    for (let x = 0; x < 64; x++) {
      const idx = (y * 64 + x) * 4;
      const a = pData[idx + 3];
      if (a < 230) transparentPixels++;
      if ((x < 6 || x > 57) && (y < 6 || y > 57)) {
        cornerSamples++;
        cornerLumSum +=
          a < 32
            ? 255
            : 0.299 * pData[idx] + 0.587 * pData[idx + 1] + 0.114 * pData[idx + 2];
      }
    }
  }
  const hasTransparency = transparentPixels > 64 * 64 * 0.08;
  const avgCornerLum = cornerLumSum / Math.max(1, cornerSamples);
  const isLightBg = !hasTransparency && avgCornerLum >= 120;

  const srcData = tCtx.getImageData(0, 0, w, h).data;
  const circleCanvas = document.createElement('canvas');
  circleCanvas.width = w;
  circleCanvas.height = h;
  const cCtx = circleCanvas.getContext('2d')!;
  const outCircle = cCtx.createImageData(w, h);

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = w;
  maskCanvas.height = h;
  const mCtx = maskCanvas.getContext('2d')!;
  const outMask = mCtx.createImageData(w, h);

  const tintRgb = settings.circleColor ? hexToRgb(settings.circleColor) : null;

  for (let i = 0; i < srcData.length; i += 4) {
    const r = srcData[i];
    const g = srcData[i + 1];
    const b = srcData[i + 2];
    const a = srcData[i + 3];

    if (a < 6) {
      outCircle.data[i + 3] = 0;
      outMask.data[i + 3] = 255;
      continue;
    }

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (hasTransparency) {
      // Transparent PNG: keep exact alpha silhouette!
      const alphaNorm = a / 255;
      if (tintRgb) {
        // Recolor lines smoothly while keeping internal stroke shading
        const shade = lum < 80 ? 0.88 + (lum / 80) * 0.12 : 0.45 + (lum / 255) * 0.55;
        outCircle.data[i] = Math.round(tintRgb[0] * shade);
        outCircle.data[i + 1] = Math.round(tintRgb[1] * shade);
        outCircle.data[i + 2] = Math.round(tintRgb[2] * shade);
      } else {
        outCircle.data[i] = r;
        outCircle.data[i + 1] = g;
        outCircle.data[i + 2] = b;
      }
      outCircle.data[i + 3] = a;

      const maskVal = Math.round(alphaNorm * 255);
      outMask.data[i] = maskVal;
      outMask.data[i + 1] = maskVal;
      outMask.data[i + 2] = maskVal;
      outMask.data[i + 3] = 255;
    } else if (isLightBg) {
      // Dark ink drawn on white/parchment background: extract crisp ink alpha
      const inkStrength = Math.max(0, Math.min(1, (186 - lum) / 112)) * (a / 255);
      if (tintRgb) {
        const lineShade = 0.82 + 0.18 * (1 - inkStrength);
        outCircle.data[i] = Math.round(tintRgb[0] * lineShade);
        outCircle.data[i + 1] = Math.round(tintRgb[1] * lineShade);
        outCircle.data[i + 2] = Math.round(tintRgb[2] * lineShade);
      } else {
        outCircle.data[i] = Math.round(r * 0.42);
        outCircle.data[i + 1] = Math.round(g * 0.34);
        outCircle.data[i + 2] = Math.round(b * 0.3);
      }
      outCircle.data[i + 3] = Math.round(Math.min(1, inkStrength * 1.15) * 255);

      const maskVal = Math.round(inkStrength * 255);
      outMask.data[i] = maskVal;
      outMask.data[i + 1] = maskVal;
      outMask.data[i + 2] = maskVal;
      outMask.data[i + 3] = 255;
    } else {
      // Bright runes on dark background
      const inkStrength = Math.max(0, Math.min(1, (lum - 32) / 165)) * (a / 255);
      if (tintRgb) {
        const brightScale = Math.min(1.15, lum / 180);
        outCircle.data[i] = Math.min(255, Math.round(tintRgb[0] * brightScale));
        outCircle.data[i + 1] = Math.min(255, Math.round(tintRgb[1] * brightScale));
        outCircle.data[i + 2] = Math.min(255, Math.round(tintRgb[2] * brightScale));
      } else {
        outCircle.data[i] = r;
        outCircle.data[i + 1] = g;
        outCircle.data[i + 2] = b;
      }
      outCircle.data[i + 3] = Math.round(inkStrength * 255);

      const maskVal = Math.round(inkStrength * 255);
      outMask.data[i] = maskVal;
      outMask.data[i + 1] = maskVal;
      outMask.data[i + 2] = maskVal;
      outMask.data[i + 3] = 255;
    }
  }

  cCtx.putImageData(outCircle, 0, 0);
  mCtx.putImageData(outMask, 0, 0);

  const circleTexture = new THREE.CanvasTexture(circleCanvas);
  circleTexture.colorSpace = THREE.SRGBColorSpace;
  circleTexture.wrapS = THREE.ClampToEdgeWrapping;
  circleTexture.wrapT = THREE.ClampToEdgeWrapping;
  circleTexture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  circleTexture.needsUpdate = true;

  const emissiveMaskTexture = new THREE.CanvasTexture(maskCanvas);
  emissiveMaskTexture.wrapS = THREE.ClampToEdgeWrapping;
  emissiveMaskTexture.wrapT = THREE.ClampToEdgeWrapping;
  emissiveMaskTexture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  emissiveMaskTexture.needsUpdate = true;

  return { circleTexture, emissiveMaskTexture, texSpan: computeCircleTextureSpan(side) };
}

/** Side (in paper heights) of a square circle texture built by generateMagicCircleOverlayMaps. */
export function getCircleTextureSpan(texture: THREE.Texture): number {
  const image = texture.image as { width?: number } | null;
  return computeCircleTextureSpan(image?.width || MAGIC_CIRCLE_TEX_PX_PER_PAPER_HEIGHT);
}

export interface MagicBurnShaderUniforms {
  uBurnProgress: { value: number };
  uBurnAction: { value: number };
  uBurnDir: { value: number };
  uBurnEdgeWidth: { value: number };
  uBurnIrregularity: { value: number };
  uBurnTime: { value: number };
  uBurnGlowEnabled: { value: number };
  uCircleGlowEnabled: { value: number };
  /** Clockwise spin of the circle's own textures (radians); the burn effect stays in paper space. */
  uCircleSpinAngle: { value: number };
  /** Spin pivot (circle centre) in paper UV space. */
  uCircleSpinPivot: { value: THREE.Vector2 };
  /** Side of the square circle texture, in paper heights. */
  uCircleTexSpan: { value: number };
  /** 'center-out' burn: distance (paper heights) from the circle centre to its outer edge. */
  uBurnRadius: { value: number };
  /** "発動" flash at the circle centre (0 = none; the export never sets it). */
  uFlash: { value: number };
  uFlashColor: { value: THREE.Color };
  /** Burn Away colours (studio/magicBurnPalette): char / trail / crest diffuse, deep / mid / core fire. */
  uBurnCharColor: { value: THREE.Vector3 };
  uBurnTrailColor: { value: THREE.Vector3 };
  uBurnCrestColor: { value: THREE.Vector3 };
  uBurnFireDeep: { value: THREE.Vector3 };
  uBurnFireMid: { value: THREE.Vector3 };
  uBurnFireCore: { value: THREE.Vector3 };
}

/** Writes a burn palette into the burn shader uniforms. */
export function applyMagicBurnPalette(
  uniforms: MagicBurnShaderUniforms,
  palette: MagicBurnPalette,
): void {
  uniforms.uBurnCharColor.value.set(...palette.char);
  uniforms.uBurnTrailColor.value.set(...palette.trail);
  uniforms.uBurnCrestColor.value.set(...palette.crest);
  uniforms.uBurnFireDeep.value.set(...palette.deep);
  uniforms.uBurnFireMid.value.set(...palette.mid);
  uniforms.uBurnFireCore.value.set(...palette.core);
}

export function createMagicBurnShaderUniforms(): MagicBurnShaderUniforms {
  return {
    uBurnProgress: { value: 0.0 },
    uBurnAction: { value: 0.0 },
    uBurnDir: { value: 0.0 },
    uBurnEdgeWidth: { value: 0.09 },
    uBurnIrregularity: { value: 0.55 },
    uBurnTime: { value: 0.0 },
    uBurnGlowEnabled: { value: 1.0 },
    uCircleGlowEnabled: { value: 1.0 },
    uCircleSpinAngle: { value: 0.0 },
    uCircleSpinPivot: { value: new THREE.Vector2(0.5, 0.5) },
    uCircleTexSpan: { value: 1.0 },
    uBurnRadius: { value: 0.45 },
    uFlash: { value: 0.0 },
    uFlashColor: { value: new THREE.Color(1.0, 0.3, 0.07) },
    uBurnCharColor: { value: new THREE.Vector3(...DEFAULT_BURN_PALETTE.char) },
    uBurnTrailColor: { value: new THREE.Vector3(...DEFAULT_BURN_PALETTE.trail) },
    uBurnCrestColor: { value: new THREE.Vector3(...DEFAULT_BURN_PALETTE.crest) },
    uBurnFireDeep: { value: new THREE.Vector3(...DEFAULT_BURN_PALETTE.deep) },
    uBurnFireMid: { value: new THREE.Vector3(...DEFAULT_BURN_PALETTE.mid) },
    uBurnFireCore: { value: new THREE.Vector3(...DEFAULT_BURN_PALETTE.core) },
  };
}

export function attachMagicBurnShader(
  material: THREE.MeshStandardMaterial,
  uniforms: MagicBurnShaderUniforms,
  cacheKey = 'magic-circle-burn-away-v2',
): void {
  material.customProgramCacheKey = () => cacheKey;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    // vBurnUv stays in paper space (burn front, flames, sparks). Only the circle's own
    // textures (ink map + emissive mask) are sampled through circleTexUv: paper UV ->
    // paper-height units around the circle centre -> clockwise spin -> square circle
    // texture UV. Affine, so computing it per vertex is exact. The paper normal map keeps
    // plain paper UVs.
    shader.vertexShader =
      `varying vec2 vBurnUv;
      uniform float uCircleSpinAngle;
      uniform vec2 uCircleSpinPivot;
      uniform float uCircleTexSpan;
      vec2 circleTexUv(vec2 paperUv) {
        const float aspect = ${MAGIC_PAPER_UV_ASPECT.toFixed(6)};
        float c = cos(uCircleSpinAngle);
        float s = sin(uCircleSpinAngle);
        vec2 d = (paperUv - uCircleSpinPivot) * vec2(aspect, 1.0);
        d = vec2(c * d.x - s * d.y, s * d.x + c * d.y);
        return d / uCircleTexSpan + 0.5;
      }
` +
      shader.vertexShader
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
        vBurnUv = uv;`,
        )
        .replace(
          '#include <uv_vertex>',
          `#include <uv_vertex>
        #ifdef USE_MAP
          vMapUv = circleTexUv(uv);
        #endif
        #ifdef USE_EMISSIVEMAP
          vEmissiveMapUv = circleTexUv(uv);
        #endif`,
        );

    const burnHeader = /* glsl */ `
      varying vec2 vBurnUv;
      uniform float uBurnProgress;
      uniform float uBurnAction;
      uniform float uBurnDir;
      uniform float uBurnEdgeWidth;
      uniform float uBurnIrregularity;
      uniform float uBurnTime;
      uniform float uBurnGlowEnabled;
      uniform float uCircleGlowEnabled;
      uniform float uCircleTexSpan;
      uniform vec2 uCircleSpinPivot;
      uniform float uBurnRadius;
      uniform float uFlash;
      uniform vec3 uFlashColor;
      uniform vec3 uBurnCharColor;
      uniform vec3 uBurnTrailColor;
      uniform vec3 uBurnCrestColor;
      uniform vec3 uBurnFireDeep;
      uniform vec3 uBurnFireMid;
      uniform vec3 uBurnFireCore;

      float burnHash(vec2 p) {
        p = fract(p * vec2(123.34, 456.21));
        p += dot(p, p + 45.32);
        return fract(p.x * p.y);
      }

      float burnNoise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        float a = burnHash(i);
        float b = burnHash(i + vec2(1.0, 0.0));
        float c = burnHash(i + vec2(0.0, 1.0));
        float d = burnHash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
      }

      float burnFbm(vec2 p) {
        float sum = 0.0;
        float amp = 0.5;
        mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
        for (int i = 0; i < 4; i++) {
          sum += amp * burnNoise(p);
          p = rot * p * 2.04 + vec2(3.7, 1.9);
          amp *= 0.5;
        }
        return sum;
      }
    `;

    shader.fragmentShader = burnHeader + '\n' + shader.fragmentShader;

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
      #ifdef USE_MAP
      vec2 strokeTexel = vec2(1.0 / (uCircleTexSpan * ${MAGIC_CIRCLE_TEX_PX_PER_PAPER_HEIGHT.toFixed(1)}));
      float coreRuneAlpha = sampledDiffuseColor.a;
      vec2 dUv1 = strokeTexel * 2.2;
      vec2 dUv2 = strokeTexel * 3.8 * 0.7071;
      float dilatedRuneAlpha = max(coreRuneAlpha, max(
        max(texture2D(map, vMapUv + vec2(dUv1.x, 0.0)).a, texture2D(map, vMapUv - vec2(dUv1.x, 0.0)).a),
        max(texture2D(map, vMapUv + vec2(0.0, dUv1.y)).a, texture2D(map, vMapUv - vec2(0.0, dUv1.y)).a)
      ));
      dilatedRuneAlpha = max(dilatedRuneAlpha, max(
        max(texture2D(map, vMapUv + vec2(dUv2.x, dUv2.y)).a, texture2D(map, vMapUv - vec2(dUv2.x, dUv2.y)).a),
        max(texture2D(map, vMapUv + vec2(-dUv2.x, dUv2.y)).a, texture2D(map, vMapUv + vec2(dUv2.x, -dUv2.y)).a)
      ));
      float runePresence = smoothstep(0.02, 0.28, dilatedRuneAlpha);
      #else
      float coreRuneAlpha = 1.0;
      float runePresence = 1.0;
      #endif

      if (runePresence <= 0.001) {
        discard;
      }

      vec2 burnAspectUv = vec2(vBurnUv.x * 1.5556, vBurnUv.y);
      vec2 burnWarp = vec2(
        burnFbm(burnAspectUv * 3.8 + vec2(1.7, 9.2)),
        burnFbm(burnAspectUv * 3.8 + vec2(8.3, 2.8))
      );
      float burnCoarse = burnFbm(burnAspectUv * 4.5 + burnWarp * 1.15);
      float burnFine = burnFbm(burnAspectUv * 13.5 - burnWarp * 0.85);
      float burnMicro = burnNoise(burnAspectUv * 34.0 + vec2(uBurnTime * 0.45, -uBurnTime * 0.3));
      float burnCenteredNoise = ((burnCoarse * 0.62 + burnFine * 0.28 + burnMicro * 0.10) - 0.5) * 2.0;

      float burnRawCoord = vBurnUv.x;
      if (uBurnDir > 0.5 && uBurnDir < 1.5) {
        burnRawCoord = 1.0 - vBurnUv.x;
      } else if (uBurnDir >= 1.5 && uBurnDir < 2.5) {
        burnRawCoord = 1.0 - vBurnUv.y;
      } else if (uBurnDir >= 2.5 && uBurnDir < 3.5) {
        burnRawCoord = vBurnUv.y;
      } else if (uBurnDir >= 3.5) {
        // Centre-out: from the circle centre (paper space, never spun) to the circle's edge.
        burnRawCoord = clamp(
          length((vBurnUv - uCircleSpinPivot) * vec2(${MAGIC_PAPER_UV_ASPECT.toFixed(6)}, 1.0)) / max(uBurnRadius, 0.001),
          0.0,
          1.0
        );
      }

      float burnWarpAmp = 0.24 * uBurnIrregularity;
      float burnEdgeW = max(0.015, uBurnEdgeWidth);
      float burnWarpTaper = smoothstep(0.0, 0.15, uBurnProgress) * (1.0 - smoothstep(0.85, 1.0, uBurnProgress));
      float burnEffectiveWarp = burnWarpAmp * burnWarpTaper;
      float burnMargin = burnEdgeW * 0.95 + 0.015;
      float burnFront = mix(-burnMargin, 1.0 + burnMargin, clamp(uBurnProgress, 0.0, 1.0));
      float burnField = burnRawCoord + burnCenteredNoise * burnEffectiveWarp;

      // appear (0.0): revealed behind front (field < front)
      // disappear (1.0): remains ahead of front (field > front)
      float burnSignedDist = mix(burnFront - burnField, burnField - burnFront, step(0.5, uBurnAction));

      float burnActiveEnv = smoothstep(0.0, 0.035, uBurnProgress) * (1.0 - smoothstep(0.965, 1.0, uBurnProgress));
      float burnRevealMask = smoothstep(-burnEdgeW * 0.22, burnEdgeW * 0.30, burnSignedDist);

      if (burnActiveEnv > 0.001 && burnSignedDist < -burnEdgeW * 0.88) {
        discard;
      }
      if (burnActiveEnv <= 0.001 && burnRevealMask <= 0.001) {
        discard;
      }

      float burnCharBand = exp(-pow((burnSignedDist - burnEdgeW * 0.05) / (burnEdgeW * 0.42), 2.0));
      float burnEmberCrest = exp(-pow(burnSignedDist / (burnEdgeW * 0.16), 2.0));
      float burnTrailGlow = smoothstep(-burnEdgeW * 0.10, burnEdgeW * 0.15, burnSignedDist) *
        exp(-max(0.0, burnSignedDist) / (burnEdgeW * 1.1));
      float burnFlicker = 0.80 + 0.20 * sin(uBurnTime * 9.5 + burnCoarse * 12.0 + burnFine * 6.0);
      float burnSpark = smoothstep(0.56, 0.86, burnFine) * burnFlicker;

      vec3 burnCharColor = uBurnCharColor;
      vec3 burnCrestColor = uBurnCrestColor;
      diffuseColor.rgb = mix(diffuseColor.rgb, uBurnTrailColor, burnTrailGlow * 0.48 * burnActiveEnv * runePresence);
      float burnRimMix = clamp(burnCharBand * 0.82 * burnActiveEnv * runePresence, 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, burnCharColor, burnRimMix * (1.0 - burnEmberCrest * 0.55));
      if (uBurnGlowEnabled > 0.5) {
        diffuseColor.rgb = mix(diffuseColor.rgb, burnCrestColor, clamp(burnEmberCrest * 0.82 * burnActiveEnv * runePresence, 0.0, 1.0));
      }

      float burnEdgeAlpha = max(burnCharBand * 0.62, burnEmberCrest * 0.72 * uBurnGlowEnabled) * burnActiveEnv * runePresence;
      diffuseColor.a = clamp(diffuseColor.a * burnRevealMask + burnEdgeAlpha, 0.0, 1.0);
      if (diffuseColor.a <= 0.001) {
        discard;
      }
      `,
    );

    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      if (uCircleGlowEnabled < 0.5) {
        totalEmissiveRadiance = vec3(0.0);
      } else {
        totalEmissiveRadiance *= burnRevealMask;
      }
      if (uBurnGlowEnabled > 0.5 && burnActiveEnv > 0.001 && runePresence > 0.001) {
        vec3 fireDeep = uBurnFireDeep;
        vec3 fireGold = uBurnFireMid;
        vec3 fireCore = uBurnFireCore;
        vec3 edgeFire = mix(fireDeep, fireGold, clamp(burnEmberCrest * 1.15, 0.0, 1.0));
        edgeFire = mix(edgeFire, fireCore, clamp(pow(burnEmberCrest, 2.5) * (0.58 + 0.42 * burnSpark), 0.0, 1.0));
        float edgeEmissionStrength = (burnEmberCrest * (1.55 + 0.55 * burnSpark) + burnCharBand * 0.42) * burnActiveEnv * runePresence;
        #ifdef USE_EMISSIVEMAP
          float inkIgnite = burnTrailGlow * emissiveColor.r * 1.1 * burnActiveEnv * runePresence;
        #else
          float inkIgnite = burnTrailGlow * 0.55 * burnActiveEnv * runePresence;
        #endif
        totalEmissiveRadiance += edgeFire * edgeEmissionStrength + fireGold * inkIgnite;
      } else if (runePresence <= 0.001) {
        totalEmissiveRadiance = vec3(0.0);
      }
      if (uFlash > 0.0001) {
        // "発動" flash: the shown ink near the circle centre flares up (paper space, never spun).
        float flashDist = length((vBurnUv - uCircleSpinPivot) * vec2(${MAGIC_PAPER_UV_ASPECT.toFixed(6)}, 1.0));
        float flashR = max(uBurnRadius * 0.55, 0.02);
        float flashFall = exp(-(flashDist * flashDist) / (flashR * flashR));
        totalEmissiveRadiance += uFlashColor * (uFlash * 1.3 * flashFall * burnRevealMask * runePresence);
      }
      `,
    );
  };
}

export class RitualPaperRig {
  public readonly paperMesh: THREE.Mesh;
  public readonly paperMaterial: THREE.MeshStandardMaterial;
  public readonly paperShadowMesh: THREE.Mesh;
  public readonly paperShadowMaterial: THREE.MeshBasicMaterial;
  public readonly magicCircleMesh: THREE.Mesh;
  public readonly magicCircleMaterial: THREE.MeshStandardMaterial;

  private readonly deskTopY: number;
  private readonly maxAnisotropy: number;

  // Cached PBR maps
  private paperMap: THREE.CanvasTexture | null = null;
  private paperNormalMap: THREE.CanvasTexture | null = null;
  private paperBumpMap: THREE.CanvasTexture | null = null;
  private paperRoughnessMap: THREE.CanvasTexture | null = null;
  private paperAoMap: THREE.CanvasTexture | null = null;
  private paperAlphaMap: THREE.CanvasTexture | null = null;
  /** Paper presence per texel (outline x custom image alpha); null until first build. */
  private paperMask: Float32Array | null = null;
  private paperShadowTexture: THREE.CanvasTexture | null = null;

  // Throttled paper rebuild (maps -> mask -> geometry / shadow / candle seating)
  private paperMapsDirty = true;
  private paperGeoDirty = true;
  private paperRebuildTimer: ReturnType<typeof setTimeout> | null = null;
  private paperRebuildPending = false;
  private latestSettings: MagicSettings | null = null;
  private latestCandles: CandleRig[] = [];

  // Cached Magic Circle maps
  private circleMap: THREE.CanvasTexture | null = null;
  private emissiveMaskMap: THREE.CanvasTexture | null = null;

  // Change detection keys so independent edits never cause redundant rebuilds
  private lastGeoKey = '';
  private lastPaperTexKey = '';
  private lastCircleTexKey = '';

  // Independent source image references
  private customPaperSource: HTMLImageElement | null = null;
  private lastLoadedPaperUrl: string | null = null;

  private magicCircleSource: HTMLImageElement | HTMLCanvasElement;
  private lastLoadedCircleUrl: string | null = null;

  // Burn Away transition runtime & shared shader uniform refs
  private burnRuntime: MagicBurnRuntimeState = createInitialMagicBurnRuntime();
  private animClock = 0;
  /** Spin timeline (seconds since appear start; holds while paused / idle). */
  private circleSpinTime = 0;
  /** Analytic spin plan evaluated at circleSpinTime (ease in / constant / ease out). */
  private circleSpinTrack: SpinTrack = { startTime: 0, startAngle: 0, startVel: 0, segments: [] };
  /** Settings the spin plan was built for; a change re-plans from the current angle. */
  private circleSpinPlanKey: string | null = null;
  private readonly burnUniforms: MagicBurnShaderUniforms = createMagicBurnShaderUniforms();

  // Magic circle light (event-driven: appear / "発動"), the warm flash, the embers and the
  // candle shadows of the light. All of them live in the ritual props group, so they follow
  // every move of the set, and none of them spin with the circle. The export renders only
  // magicCircleMesh (own scene, own uniforms), so none of this reaches it.
  public readonly circleLight: THREE.PointLight;
  private readonly flashHaloSprite: THREE.Sprite;
  private readonly flashCoreSprite: THREE.Sprite;
  private readonly flashGlowTexture: THREE.CanvasTexture;
  /** All embers in one instanced draw (a 4-vertex quad per ember, streak shader). */
  private readonly emberMesh: THREE.Mesh;
  private readonly emberGeometry: THREE.InstancedBufferGeometry;
  private readonly emberMaterial: THREE.ShaderMaterial;
  /** Per ember this frame: length (m), width (m), brightness, seed. */
  private readonly emberShape: Float32Array;
  /** Per ember this frame: core ellipse aspect, core angle (rad). */
  private readonly emberForm: Float32Array;
  private readonly sparkPool = createSparkPool();
  /** The alternative to the embers (emberFineEnabled). */
  private readonly finePool = createFineSparkPool();
  private readonly fineSparks: FineSparkMesh;
  private readonly fineDesk = { halfWidth: 0, halfDepth: 0 };
  private flash: FlashState = IDLE_FLASH;
  /** Smoothed light level (cd). */
  private circleLightLevel = 0;
  private appearLightCd = 0;
  private flashLightCd = 0;
  private sinceAppearDoneSec = Number.POSITIVE_INFINITY;
  private lastBurnStatus: string;
  /**
   * Candle shadows of the circle light: computed in the paper's and the desk top's own
   * shaders (no shadow map, no extra geometry), so they lie exactly on the surface.
   */
  private readonly candleShadowUniforms = createCandleShadowUniforms();
  private candleShadowParent: THREE.Object3D | null = null;
  private candleShadowDirty = true;
  private readonly candleShadowKey = new Float64Array(8 + CANDLE_SHADOW_SLOTS * 7);
  private flashGrow = 0;
  private readonly emberField = { x: 0, z: 0, radius: 0.1, floorY: 0, limit: 0 };
  private readonly tmpBox = new THREE.Box3();
  private readonly tmpVec = new THREE.Vector3();
  private readonly tmpViewport = new THREE.Vector4();

  constructor(
    deskTopY: number,
    initialPaperShadowMap: THREE.Texture,
    fallbackCircleCanvas: HTMLCanvasElement,
    maxAnisotropy: number,
  ) {
    this.deskTopY = deskTopY;
    this.maxAnisotropy = maxAnisotropy;
    this.magicCircleSource = fallbackCircleCanvas;

    this.paperShadowMaterial = new THREE.MeshBasicMaterial({
      map: initialPaperShadowMap,
      transparent: true,
      opacity: 0.56,
      depthWrite: false,
    });
    this.paperShadowMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      this.paperShadowMaterial,
    );
    this.paperShadowMesh.rotation.x = -Math.PI / 2;
    this.paperShadowMesh.position.y = deskTopY + 0.00025;
    this.paperShadowMesh.userData.excludeFromAO = true;

    this.paperMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      roughness: 1.0, // Driven by roughnessMap
      metalness: 0.0,
      normalScale: new THREE.Vector2(0.75, 0.75),
      bumpScale: 0.0012,
      aoMapIntensity: 0.72,
    });

    // Paper presence comes from the alpha map: the outline and transparent parts of a custom
    // image are cut out (also in the shadow map, which honours alphaMap + alphaTest).
    this.paperMaterial.alphaTest = 0.5;

    this.paperMesh = new THREE.Mesh(
      new THREE.BoxGeometry(0.448, 0.0024, 0.288),
      this.paperMaterial,
    );
    this.paperMesh.position.y = deskTopY;
    this.paperMesh.castShadow = true;
    this.paperMesh.receiveShadow = true;

    this.magicCircleMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.94,
      roughness: 0.88,
      metalness: 0.03,
      normalScale: new THREE.Vector2(0.55, 0.55),
      emissive: new THREE.Color('#ffb347'),
      emissiveIntensity: 0.12,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      depthWrite: false,
    });

    attachMagicBurnShader(this.magicCircleMaterial, this.burnUniforms);

    this.magicCircleMesh = new THREE.Mesh(
      new THREE.PlaneGeometry(0.448, 0.288),
      this.magicCircleMaterial,
    );
    this.magicCircleMesh.position.y = deskTopY;
    this.magicCircleMesh.receiveShadow = true;
    this.magicCircleMesh.castShadow = false;
    this.magicCircleMesh.userData.excludeFromAO = true;

    // Circle light: always present (on / off is its intensity only), so the scene's shaders
    // never recompile when it comes and goes. Fixed warm colour; no shadow map (the candle
    // shadows are computed on the receiving surfaces, see attachCandleShadowReceiver).
    this.circleLight = new THREE.PointLight(CIRCLE_LIGHT_COLOR_HEX, 0, CIRCLE_LIGHT_DISTANCE_M, CIRCLE_LIGHT_DECAY);
    this.circleLight.name = 'MagicCircleLight';
    this.circleLight.position.set(0, deskTopY + 0.0024 + CIRCLE_LIGHT_HEIGHT_M, 0);
    this.circleLight.castShadow = false;
    this.lastBurnStatus = this.burnRuntime.status;

    this.flashGlowTexture = createRadialGlowTexture();
    const makeFlashSprite = (name: string, color: THREE.Color, order: number) => {
      const sprite = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: this.flashGlowTexture,
          color,
          transparent: true,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
          toneMapped: false,
          opacity: 0,
        }),
      );
      sprite.name = name;
      sprite.visible = false;
      sprite.renderOrder = order;
      sprite.userData.excludeFromAO = true;
      // The glow sits on the paper: its anchor is the paper surface (base position / scale
      // set each frame), and just before drawing it slides towards the camera along the
      // view ray by about its half size (and shrinks to match), so the paper never cuts the
      // lower half off while it still looks centred on the paper.
      sprite.userData.basePos = new THREE.Vector3();
      sprite.userData.baseScale = new THREE.Vector2(1, 1);
      sprite.onBeforeRender = (_r, _s, camera) => placeOnPaperTowardsCamera(sprite, camera);
      return sprite;
    };
    this.flashHaloSprite = makeFlashSprite('MagicFlashHalo', FLASH_HALO_COLOR, 3);
    this.flashCoreSprite = makeFlashSprite('MagicFlashCore', FLASH_CORE_COLOR, 4);

    // Embers: one instanced quad per ember; the pool's typed arrays are the instance buffers
    // (no per-frame allocation, no per-ember object).
    const cap = this.sparkPool.capacity;
    this.emberShape = new Float32Array(cap * 4);
    this.emberForm = new Float32Array(cap * 2);
    const eg = new THREE.InstancedBufferGeometry();
    eg.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
    );
    eg.setIndex([0, 1, 2, 0, 2, 3]);
    eg.setAttribute('iPos', new THREE.InstancedBufferAttribute(this.sparkPool.pos, 3).setUsage(THREE.DynamicDrawUsage));
    eg.setAttribute('iVel', new THREE.InstancedBufferAttribute(this.sparkPool.vel, 3).setUsage(THREE.DynamicDrawUsage));
    eg.setAttribute('iColor', new THREE.InstancedBufferAttribute(this.sparkPool.color, 3).setUsage(THREE.DynamicDrawUsage));
    eg.setAttribute('iShape', new THREE.InstancedBufferAttribute(this.emberShape, 4).setUsage(THREE.DynamicDrawUsage));
    eg.setAttribute('iForm', new THREE.InstancedBufferAttribute(this.emberForm, 2).setUsage(THREE.DynamicDrawUsage));
    eg.instanceCount = 0;
    this.emberGeometry = eg;
    this.emberMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uViewportH: { value: 1080 },
        uIntensity: { value: EMBER_INTENSITY },
        uHotShare: { value: computeHotEmberShare(undefined) },
        uHotCore: { value: BLOOM_EMBER_BRIGHTNESS_DEFAULT },
        uHotGlow: { value: computeBloomEmberGlowBoost(undefined) },
        uTrail: { value: 1 },
        uStreak: { value: 0 },
        uTopBoost: { value: EMBER_TOP_VIEW_BOOST },
        uSizeScale: { value: 1 },
        uSeparation: { value: EMBER_SEPARATION },
        uRim: { value: 1 },
        uOverWaxBoost: { value: EMBER_OVER_WAX_BOOST },
        uEmCandleA: { value: Array.from({ length: 4 }, () => new THREE.Vector4()) },
        uEmCandleB: { value: Array.from({ length: 4 }, () => new THREE.Vector2()) },
        uDepth: { value: 1 },
        uCentre: { value: new THREE.Vector3() },
      },
      vertexShader: EMBER_VERTEX_SHADER,
      fragmentShader: EMBER_FRAGMENT_SHADER,
      transparent: true,
      // Premultiplied "over": the ember partly covers what is behind it and adds its own
      // light, so it stays red-orange even over bright, candle-lit paper (pure additive
      // would only push that paper towards white).
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      depthWrite: false,
      depthTest: true,
    });
    this.emberMesh = new THREE.Mesh(eg, this.emberMaterial);
    this.emberMesh.name = 'MagicEmbers';
    this.emberMesh.frustumCulled = false;
    this.emberMesh.visible = false;
    this.emberMesh.renderOrder = 5;
    this.emberMesh.userData.excludeFromAO = true;
    this.emberMesh.onBeforeRender = (renderer) => {
      renderer.getCurrentViewport(this.tmpViewport);
      this.emberMaterial.uniforms.uViewportH.value = Math.max(1, this.tmpViewport.w);
    };

    this.fineSparks = new FineSparkMesh(this.finePool, {
      a: this.emberMaterial.uniforms.uEmCandleA,
      b: this.emberMaterial.uniforms.uEmCandleB,
    });

    attachCandleShadowReceiver(this.paperMaterial, this.candleShadowUniforms, 'paper');
  }

  public getMagicCircleMaps(): {
    circleMap: THREE.CanvasTexture | null;
    emissiveMaskMap: THREE.CanvasTexture | null;
    normalMap: THREE.CanvasTexture | null;
  } {
    return {
      circleMap: this.circleMap,
      emissiveMaskMap: this.emissiveMaskMap,
      normalMap: this.magicCircleMaterial.normalMap as THREE.CanvasTexture | null,
    };
  }

  /** Lets another material (the desk top's) receive the circle light's candle shadows. */
  public addCandleShadowReceiver(material: THREE.Material, key: string): void {
    attachCandleShadowReceiver(material, this.candleShadowUniforms, key);
  }

  /**
   * Lets every lit material of a (custom, e.g. GLB) desk model receive the candle shadows.
   * Materials shared between clones are hooked once.
   */
  public addCandleShadowReceiversFrom(root: THREE.Object3D, key: string): void {
    root.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (!mesh.isMesh) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const m of mats) {
        if (m && isCandleShadowReceivable(m)) attachCandleShadowReceiver(m, this.candleShadowUniforms, key);
      }
    });
  }

  /**
   * Desk-top rectangle (half width / half depth, metres, props frame) the candle shadows are
   * clipped to. null restores the standard desk.
   */
  public setCandleShadowDeskSize(width: number | null, depth: number | null): void {
    const w = width && width > 0 ? width : DESK_DIMENSIONS.width;
    const d = depth && depth > 0 ? depth : DESK_DIMENSIONS.depth;
    this.candleShadowUniforms.uCsDeskHalf.value.set(w / 2 - 0.002, d / 2 - 0.002);
  }

  public attachTo(parent: THREE.Group): void {
    this.candleShadowParent = parent;
    parent.add(this.paperShadowMesh);
    parent.add(this.paperMesh);
    parent.add(this.magicCircleMesh);
    parent.add(this.circleLight);
    parent.add(this.flashHaloSprite);
    parent.add(this.flashCoreSprite);
    parent.add(this.emberMesh);
    parent.add(this.fineSparks.mesh);
  }

  /**
   * "発動": warm flash at the circle centre + a burst of embers. Changes no setting and nothing
   * of the burn / appear progress or the spin. Re-pressing never exceeds the flash cap or the
   * ember capacity.
   */
  public triggerFlash(settings: MagicSettings): void {
    if (!settings.visible) return;
    this.flash = triggerFlash(this.flash, settings.flashStrength);
    const centre = this.computeCircleCentre(settings, 0.004);
    // Born across part of the range, or (off) in one spot; never wider than a narrow range.
    const wide = this.emberField.radius * EMBER_BIRTH_SPREAD_RADII;
    const spread = settings.emberSpreadEnabled === false ? Math.min(0.015, wide) : wide;
    const stagger = settings.emberStaggerEnabled === false ? 0 : EMBER_BIRTH_STAGGER_SEC;
    if (settings.emberFineEnabled === true) {
      emitFineSparks(
        this.finePool,
        computeFineSparkCount(settings.sparkAmount),
        centre,
        this.random,
        spread,
        stagger,
        settings.emberFineFloat,
        fineSparkReach(this.emberField),
      );
      return;
    }
    emitSparkBurst(
      this.sparkPool,
      computeSparkBurstCount(settings.sparkAmount),
      centre,
      this.random,
      spread,
      stagger,
      settings.emberStreakEnabled === true ? STREAK_SPARK_MOTION : undefined,
      computeEmberTightness(this.emberField.radius),
    );
  }

  /** Random source of the embers (seeded while a camera animation plays). */
  public random: () => number = Math.random;

  /** Copy of everything that moves with time, to come back to with restoreRuntime(). */
  public captureRuntime() {
    const p = this.sparkPool;
    return {
      burn: this.burnRuntime,
      animClock: this.animClock,
      spinTime: this.circleSpinTime,
      spinTrack: this.circleSpinTrack,
      spinPlanKey: this.circleSpinPlanKey,
      flash: this.flash,
      flashGrow: this.flashGrow,
      appearLightCd: this.appearLightCd,
      flashLightCd: this.flashLightCd,
      sinceAppearDoneSec: this.sinceAppearDoneSec,
      lastBurnStatus: this.lastBurnStatus,
      sparks: [p.pos, p.vel, p.age, p.life, p.seed, p.shape, p.color, p.axis].map((a) => a.slice()),
      fineSparks: fineSparkArrays(this.finePool).map((a) => a.slice()),
    };
  }

  public restoreRuntime(s: ReturnType<RitualPaperRig['captureRuntime']>): void {
    this.burnRuntime = s.burn;
    this.animClock = s.animClock;
    this.circleSpinTime = s.spinTime;
    this.circleSpinTrack = s.spinTrack;
    this.circleSpinPlanKey = s.spinPlanKey;
    this.flash = s.flash;
    this.flashGrow = s.flashGrow;
    this.appearLightCd = s.appearLightCd;
    this.flashLightCd = s.flashLightCd;
    this.sinceAppearDoneSec = s.sinceAppearDoneSec;
    this.lastBurnStatus = s.lastBurnStatus;
    const p = this.sparkPool;
    [p.pos, p.vel, p.age, p.life, p.seed, p.shape, p.color, p.axis].forEach((a, i) => a.set(s.sparks[i]));
    fineSparkArrays(this.finePool).forEach((a, i) => a.set(s.fineSparks[i]));
    this.pushBurnUniforms();
  }

  /** The circle fully there or not there at all, with no light, flash or embers left. */
  public resetRuntime(circleShown: boolean): void {
    this.burnRuntime = circleShown
      ? { action: 'appear', status: 'completed', progress: 1 }
      : createInitialMagicBurnRuntime();
    this.animClock = 0;
    this.circleSpinTime = 0;
    this.circleSpinPlanKey = null; // planned anew from the settings on the next update
    this.flash = IDLE_FLASH;
    this.flashGrow = 0;
    this.appearLightCd = 0;
    this.flashLightCd = 0;
    this.sinceAppearDoneSec = Number.POSITIVE_INFINITY;
    this.lastBurnStatus = this.burnRuntime.status;
    this.sparkPool.life.fill(0);
    this.finePool.life.fill(0);
    this.pushBurnUniforms();
  }

  public getFlashValue(): number {
    return evaluateFlash(this.flash);
  }

  public countLiveSparks(): number {
    return countLiveSparks(this.sparkPool) + countLiveFineSparks(this.finePool);
  }

  /** Current circle light (cd), for checks. */
  public getCircleLightLevel(): number {
    return this.circleLightLevel;
  }

  /** Something the candle shadows lie on or come from may have changed: rebuild them once. */
  public markCircleShadowDirty(): void {
    this.candleShadowDirty = true;
  }

  private paperTopY(settings: MagicSettings): number {
    return this.deskTopY + settings.paperThickness;
  }

  private computeCircleCentre(settings: MagicSettings, heightAbove: number): { x: number; y: number; z: number } {
    return computeCircleCentreLocal(
      computeCircleSpinPivotUv(settings),
      computePaperDimensions(settings.paperSize),
      this.paperTopY(settings),
      heightAbove,
    );
  }

  /** Light, flash, embers and candle shadows for this frame (after the circle's own emissive). */
  private updateLightAndFlash(dt: number, settings: MagicSettings): void {
    this.flash = stepFlash(this.flash, dt);
    const flash = settings.visible ? evaluateFlash(this.flash) : 0;

    // Appear hold timer: starts when an appear completes.
    const status = this.burnRuntime.status;
    if (status === 'completed' && this.burnRuntime.action === 'appear') {
      if (this.lastBurnStatus !== 'completed') this.sinceAppearDoneSec = 0;
      else if (dt > 0) this.sinceAppearDoneSec += dt;
    } else {
      this.sinceAppearDoneSec = Number.POSITIVE_INFINITY;
    }
    this.lastBurnStatus = status;

    // Embers (simulation + per-instance shape / brightness), and their total glow.
    const pivot = this.computeCircleCentre(settings, 0);
    const circleRadius =
      computeCenterOutBurnRadius(settings) * computePaperDimensions(settings.paperSize).depth;
    this.emberField.x = pivot.x;
    this.emberField.z = pivot.z;
    // The swarm's range: follows the circle (auto) or a set radius in cm.
    this.emberField.radius = computeEmberRangeM(settings.emberRangeCm, circleRadius) / EMBER_RANGE_RADII;
    this.emberField.limit = sanitizeEmberRangeCm(settings.emberRangeCm) / 100;
    this.emberField.floorY = this.paperTopY(settings) + 0.0015;
    stepSparks(this.sparkPool, dt, this.emberField);
    this.fineDesk.halfWidth = this.candleShadowUniforms.uCsDeskHalf.value.x;
    this.fineDesk.halfDepth = this.candleShadowUniforms.uCsDeskHalf.value.y;
    stepFineSparks(this.finePool, dt, this.emberField, this.fineDesk);
    this.fineSparks.update(
      settings.visible,
      sanitizeEmberSize(settings.emberSize),
      sanitizeEmberTrail(settings.emberTrail),
      sanitizeBloomEmberBrightness(settings.bloomEmberBrightness),
    );
    this.emberMaterial.uniforms.uHotShare.value = computeHotEmberShare(settings.sparkAmount, settings.bloomEmberShare);
    this.updateEmberCandles();
    this.emberMaterial.uniforms.uRim.value = settings.emberRimEnabled === false ? 0 : 1;
    this.emberMaterial.uniforms.uSizeScale.value = sanitizeEmberSize(settings.emberSize);
    this.emberMaterial.uniforms.uTrail.value = sanitizeEmberTrail(settings.emberTrail);
    const streak = settings.emberStreakEnabled === true;
    this.emberMaterial.uniforms.uStreak.value = streak ? 1 : 0;
    // Streak sparks are drawn crisp: no bokeh discs.
    this.emberMaterial.uniforms.uDepth.value = settings.emberDepthEnabled === false || streak ? 0 : 1;
    (this.emberMaterial.uniforms.uCentre.value as THREE.Vector3).set(pivot.x, this.emberField.floorY + 0.02, pivot.z);
    this.emberMaterial.uniforms.uHotCore.value = sanitizeBloomEmberBrightness(settings.bloomEmberBrightness);
    this.emberMaterial.uniforms.uHotGlow.value = computeBloomEmberGlowBoost(settings.bloomEmberBrightness);
    const pool = this.sparkPool;
    const shape = this.emberShape;
    const popOn = settings.emberPopEnabled === true;
    let glowSum = 0;
    let gx = 0;
    let gy = 0;
    let gz = 0;
    let count = 0;
    for (let i = 0; i < pool.capacity; i++) {
      if (!isSparkAlive(pool, i)) {
        shape[i * 4 + 2] = 0;
        continue;
      }
      const t = sparkAgeNorm(pool, i);
      const base = computeEmberBrightness(t, pool.seed[i], pool.age[i]) * pool.shape[i * 4 + 2];
      const b = base + (popOn ? computeEmberPop(pool.age[i]) * pool.shape[i * 4 + 2] : 0);
      glowSum += base;
      gx += pool.pos[i * 3] * base;
      gy += pool.pos[i * 3 + 1] * base;
      gz += pool.pos[i * 3 + 2] * base;
      shape[i * 4] = pool.shape[i * 4] * computeEmberSizeFactor(t);
      // Flame-like waver of the glow around the core (slow, per ember).
      const s = pool.seed[i] * 40;
      const ag = pool.age[i];
      shape[i * 4 + 1] = 1 + 0.16 * Math.sin(ag * (3.1 + pool.seed[i] * 2.3) + s) + 0.08 * Math.sin(ag * 7.3 + s * 0.7);
      shape[i * 4 + 2] = b;
      shape[i * 4 + 3] = pool.seed[i];
      // Core ellipse: its own aspect, turning slowly as the ember drifts.
      this.emberForm[i * 2] = pool.axis[i * 3 + 2];
      this.emberForm[i * 2 + 1] = pool.seed[i] * 6.2832 + ag * 0.35 * pool.shape[i * 4 + 3];
      count = i + 1;
    }
    this.emberGeometry.instanceCount = count;
    // Ember light on the candle wax only (the swarm's brightness-weighted centre).
    const candleGlow =
      settings.visible && glowSum > 0
        ? computeEmberCandleGlowLevel(glowSum) * sanitizeEmberCandleGlow(settings.emberCandleGlow)
        : 0;
    if (candleGlow > 0) {
      const lp = emberCandleGlowUniforms.uEmberGlowPos.value.set(gx / glowSum, gy / glowSum, gz / glowSum);
      this.emberMesh.parent?.localToWorld(lp);
    }
    emberCandleGlowUniforms.uEmberGlowColor.value.setRGB(1.0, 0.42, 0.12).multiplyScalar(candleGlow * 3.5);
    this.emberMesh.visible = count > 0 && settings.visible;
    if (count > 0) {
      this.emberGeometry.getAttribute('iPos').needsUpdate = true;
      this.emberGeometry.getAttribute('iVel').needsUpdate = true;
      this.emberGeometry.getAttribute('iShape').needsUpdate = true;
      this.emberGeometry.getAttribute('iColor').needsUpdate = true;
      this.emberGeometry.getAttribute('iForm').needsUpdate = true;
    }

    // Light: event-driven, fixed warm colour, smoothed.
    const lightInputs = {
      visible: settings.visible,
      appearLightEnabled: settings.circleLightEnabled !== false,
      intensity: settings.circleLightIntensity,
      burn: this.burnRuntime,
      sinceAppearDoneSec: this.sinceAppearDoneSec,
      flash,
      // The embers' own glow does not light the surroundings (by request).
      emberGlowSum: 0,
    };
    // Appear and flash are smoothed separately: the appear light (and its candle shadows)
    // goes quickly once the circle has appeared; the flash keeps its slow fade.
    this.appearLightCd = smoothCircleLight(
      this.appearLightCd,
      computeAppearLightTarget(lightInputs),
      dt,
      CIRCLE_LIGHT_APPEAR_RELEASE_SEC,
    );
    this.flashLightCd = smoothCircleLight(this.flashLightCd, computeFlashLightTarget(lightInputs), dt);
    if (!settings.visible) {
      this.appearLightCd = 0;
      this.flashLightCd = 0;
    }
    this.circleLightLevel = combineCircleLight(this.appearLightCd, this.flashLightCd, settings.circleLightIntensity);
    const light = this.circleLight;
    const centre = this.computeCircleCentre(settings, CIRCLE_LIGHT_HEIGHT_M);
    light.position.set(centre.x, centre.y, centre.z);
    light.intensity = this.circleLightLevel;
    // The same light, much stronger, on the candle wax only (a glossy reflection on the
    // candles while the circle appears or flashes; the room keeps its own light level).
    const waxLevel =
      settings.visible ? (this.circleLightLevel / CIRCLE_LIGHT_APPEAR_CD) * sanitizeCircleCandleReflect(settings.circleCandleReflect) : 0;
    if (waxLevel > 0) {
      light.updateWorldMatrix(true, false);
      light.getWorldPosition(emberCandleGlowUniforms.uCircleGlowPos.value);
    }
    emberCandleGlowUniforms.uCircleGlowGloss.value = sanitizeCircleCandleGloss(settings.circleCandleGloss);
    emberCandleGlowUniforms.uCircleGlowColor.value.setRGB(1.0, 0.3, 0.1).multiplyScalar(waxLevel * CIRCLE_CANDLE_REFLECT_GAIN);

    // "発動" flash: a glow welling up from the circle centre (the circle's ink itself is not
    // lit up), like a candle flame's halo: soft red-orange glow + small gold-orange core that
    // swell and rise a little, with a faint flame-like flicker.
    const flashLevel = computeFlashVisualLevel(flash);
    this.burnUniforms.uFlash.value = 0;
    const flashOn = flash > 0.002;
    this.flashHaloSprite.visible = flashOn;
    this.flashCoreSprite.visible = flashOn;
    if (!flashOn) this.flashGrow = 0;
    if (flashOn) {
      // Swell (continuous: a re-press while it glows never makes it jump back).
      if (dt > 0) this.flashGrow += (1 - this.flashGrow) * (1 - Math.exp(-dt / 0.25));
      const grow = this.flashGrow;
      const flicker =
        1 + 0.06 * Math.sin(this.animClock * 23.0) + 0.04 * Math.sin(this.animClock * 37.0 + 1.3);
      const radius =
        computeCenterOutBurnRadius(settings) *
        computePaperDimensions(settings.paperSize).depth *
        sanitizeFlashSize(settings.flashSize);
      // Centred on the paper surface (see placeOnPaperTowardsCamera).
      const haloPos = this.computeCircleCentre(settings, 0.0015);
      this.flashHaloSprite.userData.basePos.set(haloPos.x, haloPos.y, haloPos.z);
      const halo = radius * (1.1 + 0.9 * grow) * (0.9 + 0.1 * flashLevel);
      this.flashHaloSprite.userData.baseScale.set(halo, halo);
      (this.flashHaloSprite.material as THREE.SpriteMaterial).opacity = Math.min(0.26, flashLevel * 0.16 * flicker);
      const corePos = this.computeCircleCentre(settings, 0.0015);
      this.flashCoreSprite.userData.basePos.set(corePos.x, corePos.y, corePos.z);
      const core = radius * (0.32 + 0.22 * grow) * flicker;
      this.flashCoreSprite.userData.baseScale.set(core, core * 1.25);
      (this.flashCoreSprite.material as THREE.SpriteMaterial).opacity = Math.min(0.29, flashLevel * 0.18);
    }

    this.updateCandleShadows(settings);
  }

  /**
   * Candle shadows of the circle light: darkness follows the light; the candle data are
   * re-sent only when the light, a candle or the paper changed (compared without allocating).
   */
  private updateCandleShadows(settings: MagicSettings): void {
    const u = this.candleShadowUniforms;
    const darkness =
      settings.visible && settings.circleLightShadows !== false
        ? computeCandleShadowDarkness(this.circleLightLevel)
        : 0;
    u.uCsDarkness.value = darkness;
    // Surface positions are compared in the ritual props group's frame.
    const parent = this.candleShadowParent;
    if (parent) {
      parent.updateWorldMatrix(true, false);
      u.uCsToLocal.value.copy(parent.matrixWorld).invert();
    }
    if (darkness <= 0.002) return;

    const key = this.candleShadowKey;
    let changed = this.candleShadowDirty;
    let k = 0;
    const put = (v: number) => {
      if (key[k] !== v) {
        key[k] = v;
        changed = true;
      }
      k++;
    };
    const lp = this.circleLight.position;
    put(lp.x);
    put(lp.y);
    put(lp.z);
    put(this.latestCandles.length);
    for (let i = 0; i < CANDLE_SHADOW_SLOTS; i++) {
      const c = this.latestCandles[i];
      if (!c) {
        for (let j = 0; j < 8; j++) put(0);
        continue;
      }
      put(c.group.position.x);
      put(c.group.position.y);
      put(c.group.position.z);
      put(c.group.visible ? 1 : 0);
      put(c.flameGroup.position.y);
      put(c.defaultBodyGroup.visible ? 1 : 0);
      put(c.customBodyAnchor.children.length);
      put(c.saucer.visible ? c.saucer.scale.x : 0);
    }
    if (!changed) return;
    this.candleShadowDirty = false;

    u.uCsLight.value.set(lp.x, lp.y, lp.z);
    for (let i = 0; i < CANDLE_SHADOW_SLOTS; i++) {
      const c = this.latestCandles[i];
      const a = u.uCsCandleA.value[i];
      const b = u.uCsCandleB.value[i];
      if (!c || !c.group.visible) {
        b.set(0, 0, 0, 0);
        continue;
      }
      let radius = DEFAULT_CANDLE_RADIUS_M;
      const saucer = c.saucer.visible ? DEFAULT_SAUCER_RADIUS_M * c.saucer.scale.x : 0;
      if (!c.defaultBodyGroup.visible && c.customBodyAnchor.children.length > 0) {
        this.tmpBox.setFromObject(c.customBodyAnchor);
        if (!this.tmpBox.isEmpty()) {
          this.tmpBox.getSize(this.tmpVec);
          radius = Math.max(0.006, Math.min(0.05, Math.min(this.tmpVec.x, this.tmpVec.z) / 2));
        }
      }
      a.set(c.group.position.x, c.group.position.z, radius, saucer);
      // light height over this candle's base, pillar height, saucer height, on
      b.set(lp.y - c.group.position.y, c.flameGroup.position.y, DEFAULT_SAUCER_HEIGHT_M, 1);
    }
  }

  /** Candle silhouettes (props frame) for the embers' "in front of bright wax" test. */
  private updateEmberCandles(): void {
    const A = this.emberMaterial.uniforms.uEmCandleA.value as THREE.Vector4[];
    const B = this.emberMaterial.uniforms.uEmCandleB.value as THREE.Vector2[];
    for (let i = 0; i < 4; i++) {
      const c = this.latestCandles[i];
      if (!c || !c.group.visible) {
        B[i].set(0, 0);
        continue;
      }
      const p = c.group.position;
      A[i].set(p.x, p.y, p.z, DEFAULT_CANDLE_RADIUS_M);
      // Wax height plus the flame above it (both bright).
      B[i].set(c.flameGroup.position.y + 0.03, 1);
    }
  }

  public getBurnState(): MagicBurnRuntimeState {
    return this.burnRuntime;
  }

  public triggerBurnAction(action: MagicBurnAction): MagicBurnRuntimeState {
    this.burnRuntime = triggerMagicBurnAction(this.burnRuntime, action);
    this.applyBurnUniformsFromState();
    return this.burnRuntime;
  }

  public playBurn(): MagicBurnRuntimeState {
    this.burnRuntime = playMagicBurn(this.burnRuntime);
    this.applyBurnUniformsFromState();
    return this.burnRuntime;
  }

  public pauseBurn(): MagicBurnRuntimeState {
    this.burnRuntime = pauseMagicBurn(this.burnRuntime);
    this.applyBurnUniformsFromState();
    return this.burnRuntime;
  }

  public replayBurn(): MagicBurnRuntimeState {
    this.burnRuntime = replayMagicBurn(this.burnRuntime);
    this.applyBurnUniformsFromState();
    return this.burnRuntime;
  }

  public triggerAppearAnimation(): void {
    this.burnRuntime = replayMagicBurn({
      ...this.burnRuntime,
      action: 'appear',
    });
    this.applyBurnUniformsFromState();
  }

  private applyBurnUniformsFromState(): void {
    if (shouldResetCircleSpin(this.burnRuntime)) {
      this.circleSpinTime = 0;
      // Appear (re)starts from the beginning: at rest, angle 0, canonical plan.
      if (this.latestSettings) {
        const appearSec = computeMagicBurnDurationSec(this.latestSettings.burnSpeed);
        this.circleSpinTrack = createCanonicalSpinTrack(this.latestSettings, appearSec);
        this.circleSpinPlanKey = computeSpinPlanKey(this.latestSettings, appearSec);
      } else {
        this.circleSpinPlanKey = null;
      }
    }
    this.pushBurnUniforms();
  }

  private pushBurnUniforms(): void {
    this.burnUniforms.uCircleSpinAngle.value = this.currentSpinAngle();
    this.burnUniforms.uBurnProgress.value = this.burnRuntime.progress;
    this.burnUniforms.uBurnAction.value =
      this.burnRuntime.action === 'disappear' ? 1.0 : 0.0;
    applyMagicBurnPalette(
      this.burnUniforms,
      resolveMagicBurnPalette(this.latestSettings?.burnColor, this.burnRuntime.action),
    );
  }

  public syncState(
    settings: MagicSettings,
    candles: CandleRig[],
    defaultCircleUrl: string,
    onPaperError?: (msg: string) => void,
    onCircleError?: (msg: string) => void,
  ): void {
    this.latestSettings = settings;
    this.latestCandles = candles;

    // 1. Sheet shape (size / thickness / curl / edge style) -> geometry, overlay, shadow, candles
    const geoKey = `${settings.paperSize.toFixed(3)}|${settings.paperThickness.toFixed(5)}|${settings.paperCurl.toFixed(3)}|${settings.paperEdgeStyle}`;
    if (geoKey !== this.lastGeoKey) {
      this.lastGeoKey = geoKey;
      this.paperGeoDirty = true;
    }

    this.paperShadowMaterial.opacity =
      0.44 + settings.paperCurl * 0.22 + settings.paperThickness * 22;

    // 2. Load custom paper texture if needed (completely independent of magic circle!)
    const targetPaperUrl = settings.paperTextureUrl;
    if (targetPaperUrl !== this.lastLoadedPaperUrl) {
      this.lastLoadedPaperUrl = targetPaperUrl;
      if (!targetPaperUrl) {
        this.customPaperSource = null;
        this.lastPaperTexKey = '';
      } else {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
          if (this.lastLoadedPaperUrl !== targetPaperUrl) return;
          this.customPaperSource = img;
          this.paperMapsDirty = true;
          this.requestPaperRebuild();
        };
        img.onerror = () => {
          if (this.lastLoadedPaperUrl !== targetPaperUrl) return;
          this.customPaperSource = null;
          this.paperMapsDirty = true;
          this.requestPaperRebuild();
          onPaperError?.(
            '紙テクスチャ画像の読み込みに失敗したためデフォルトの羊皮紙に戻しました。',
          );
        };
        img.src = targetPaperUrl;
      }
    }

    // 3. Paper maps + mask when the surface or the image placement / keying change
    const paperTexKey = this.computePaperTexKey(settings);
    if (paperTexKey !== this.lastPaperTexKey) {
      this.lastPaperTexKey = paperTexKey;
      this.paperMapsDirty = true;
    }
    if (this.paperMapsDirty || this.paperGeoDirty) {
      this.requestPaperRebuild();
    }

    // 4. Load custom magic circle image if needed (completely independent of paper!)
    const targetCircleUrl = settings.customImageUrl ?? defaultCircleUrl;
    if (targetCircleUrl !== this.lastLoadedCircleUrl) {
      this.lastLoadedCircleUrl = targetCircleUrl;
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        if (this.lastLoadedCircleUrl !== targetCircleUrl) return;
        this.magicCircleSource = img;
        this.rebuildMagicCircleTextures(settings, true);
      };
      img.onerror = () => {
        if (this.lastLoadedCircleUrl !== targetCircleUrl) return;
        onCircleError?.(
          '魔法陣画像の読み込みに失敗したためデフォルトの魔法陣を維持します。',
        );
      };
      img.src = targetCircleUrl;
    }

    // 5. Rebuild Magic Circle Layer Maps when magic circle settings change
    const circleTexKey = `${targetCircleUrl}|${settings.circleColor ?? 'orig'}|${settings.circleScale.toFixed(3)}|${settings.circleOffsetX.toFixed(3)}|${settings.circleOffsetY.toFixed(3)}|${settings.circleRotationDeg}`;
    if (circleTexKey !== this.lastCircleTexKey) {
      this.rebuildMagicCircleTextures(settings, false, circleTexKey);
    }

    // 6. Sync Burn Away settings uniforms and mesh visibility
    this.syncBurnSettingsUniforms(settings);
    this.magicCircleMaterial.emissive.set(settings.glowColor);
    this.magicCircleMaterial.roughness = Math.min(1, settings.paperRoughness + 0.04);
    this.updateBurnMeshVisibility(settings);
  }

  private syncBurnSettingsUniforms(settings: MagicSettings): void {
    this.burnUniforms.uBurnDir.value = directionToShaderCode(settings.burnDirection);
    this.burnUniforms.uBurnRadius.value = computeCenterOutBurnRadius(settings);
    this.burnUniforms.uBurnEdgeWidth.value = settings.burnEdgeWidth;
    this.burnUniforms.uBurnIrregularity.value = settings.burnIrregularity;
    this.burnUniforms.uBurnGlowEnabled.value = settings.burnGlowEnabled ? 1.0 : 0.0;
    this.burnUniforms.uCircleGlowEnabled.value = settings.circleGlowEnabled ? 1.0 : 0.0;
    this.applyBurnUniformsFromState();
  }

  private updateBurnMeshVisibility(settings: MagicSettings): void {
    const vis = evaluateMagicBurnVisibility(this.burnRuntime);
    this.magicCircleMesh.visible = settings.visible && !vis.isCompletelyHidden;
  }

  private computePaperTexKey(settings: MagicSettings): string {
    const base = `${settings.paperTextureUrl ?? 'default'}|${settings.paperTint}|${settings.paperAging.toFixed(2)}|${settings.paperRoughness.toFixed(2)}|${settings.paperEdgeStyle}`;
    if (!settings.paperTextureUrl) return base;
    return `${base}|${settings.paperImageFit}|${settings.paperImageScaleX.toFixed(3)}|${settings.paperImageScaleY.toFixed(3)}|${settings.paperImageOffsetX.toFixed(3)}|${settings.paperImageOffsetY.toFixed(3)}|${settings.paperWhiteKeyEnabled ? `key:${settings.paperWhiteKeyThreshold.toFixed(3)}:${settings.paperWhiteKeySoftness.toFixed(3)}:${settings.paperWhiteKeyEdgeOnly ? 'edge' : 'all'}` : 'nokey'}`;
  }

  /**
   * Rebuilds immediately, then at most once per cooldown while settings keep changing
   * (slider drags), always finishing with the latest settings.
   */
  private requestPaperRebuild(): void {
    if (this.paperRebuildTimer) {
      this.paperRebuildPending = true;
      return;
    }
    this.flushPaperRebuild();
    this.paperRebuildTimer = setTimeout(() => {
      this.paperRebuildTimer = null;
      if (this.paperRebuildPending) {
        this.paperRebuildPending = false;
        this.requestPaperRebuild();
      }
    }, PAPER_REBUILD_COOLDOWN_MS);
  }

  private flushPaperRebuild(): void {
    const settings = this.latestSettings;
    if (!settings) return;
    if (this.paperMapsDirty || !this.paperMask) {
      this.paperMapsDirty = false;
      this.rebuildPaperPBRTextures(settings);
      this.paperGeoDirty = true;
    }
    if (this.paperGeoDirty && this.paperMask) {
      this.paperGeoDirty = false;
      this.rebuildPaperGeometry(settings, this.paperMask, this.latestCandles);
    }
  }

  private rebuildPaperGeometry(settings: MagicSettings, mask: Float32Array, candles: CandleRig[]): void {
    const { width, depth } = computePaperDimensions(settings.paperSize);
    const shape: PaperSheetShape = {
      width,
      depth,
      thickness: settings.paperThickness,
      curl: settings.paperCurl,
      edgeStyle: settings.paperEdgeStyle,
    };

    this.paperMesh.geometry.dispose();
    this.paperMesh.geometry = buildPaperSheetGeometry(shape, mask);

    this.magicCircleMesh.geometry.dispose();
    this.magicCircleMesh.geometry = buildPaperOverlayGeometry(shape);

    // Grounding contact shadow follows the paper mask (nothing where there is no paper)
    const shadowTex = buildPaperContactShadowTexture(mask, width, depth, PAPER_SHADOW_MARGIN);
    this.paperShadowTexture?.dispose();
    this.paperShadowTexture = shadowTex;
    this.paperShadowMaterial.map = shadowTex;
    this.paperShadowMaterial.needsUpdate = true;
    this.paperShadowMesh.scale.set(width + PAPER_SHADOW_MARGIN * 2, depth + PAPER_SHADOW_MARGIN * 2, 1);

    // Keep 4 corner candles seated at the 14:9 corners: on the sheet where there is paper,
    // on the desk where the custom image has cut the paper away.
    const candleSpots = computeCandleCornerPlacements(
      settings.paperSize,
      settings.paperThickness,
      settings.paperCurl,
      settings.paperEdgeStyle,
      (nx, nz) => paperMaskHasPaper(mask, nx, nz),
    );
    candles.forEach((c, idx) => {
      const spot = candleSpots[idx];
      if (!spot) return;
      c.group.position.set(spot.x, this.deskTopY + spot.yOffset, spot.z);
    });
  }

  private rebuildPaperPBRTextures(settings: MagicSettings): void {
    let imageData: ImageData | null = null;
    if (settings.paperTextureUrl && this.customPaperSource) {
      imageData = rasterizeCustomPaperImage(this.customPaperSource, settings);
    }
    const maps = generateParchmentMaps(settings, imageData, this.maxAnisotropy);

    this.paperMap?.dispose();
    this.paperNormalMap?.dispose();
    this.paperBumpMap?.dispose();
    this.paperRoughnessMap?.dispose();
    this.paperAoMap?.dispose();
    this.paperAlphaMap?.dispose();

    this.paperMap = maps.map;
    this.paperNormalMap = maps.normalMap;
    this.paperBumpMap = maps.bumpMap;
    this.paperRoughnessMap = maps.roughnessMap;
    this.paperAoMap = maps.aoMap;
    this.paperAlphaMap = maps.alphaMap;
    this.paperMask = maps.mask;

    this.paperMaterial.map = maps.map;
    this.paperMaterial.normalMap = maps.normalMap;
    this.paperMaterial.bumpMap = maps.bumpMap;
    this.paperMaterial.roughnessMap = maps.roughnessMap;
    this.paperMaterial.aoMap = maps.aoMap;
    this.paperMaterial.alphaMap = maps.alphaMap;
    this.paperMaterial.normalScale.set(
      0.45 + settings.paperRoughness * 0.65,
      0.45 + settings.paperRoughness * 0.65,
    );
    this.paperMaterial.needsUpdate = true;

    // Share paper fiber normal map with magic circle ink so lines follow paper grain relief!
    this.magicCircleMaterial.normalMap = maps.normalMap;
    this.magicCircleMaterial.normalScale.set(
      0.35 + settings.paperRoughness * 0.45,
      0.35 + settings.paperRoughness * 0.45,
    );
    this.magicCircleMaterial.needsUpdate = true;
  }

  private rebuildMagicCircleTextures(
    settings: MagicSettings,
    force = false,
    keyOverride?: string,
  ): void {
    const key =
      keyOverride ??
      `${this.lastLoadedCircleUrl ?? 'fallback'}|${settings.circleColor ?? 'orig'}|${settings.circleScale.toFixed(3)}|${settings.circleOffsetX.toFixed(3)}|${settings.circleOffsetY.toFixed(3)}|${settings.circleRotationDeg}`;

    if (!force && key === this.lastCircleTexKey) return;
    this.lastCircleTexKey = key;

    const { circleTexture, emissiveMaskTexture, texSpan } = generateMagicCircleOverlayMaps(
      this.magicCircleSource,
      settings,
      this.maxAnisotropy,
    );

    this.circleMap?.dispose();
    this.emissiveMaskMap?.dispose();

    this.circleMap = circleTexture;
    this.emissiveMaskMap = emissiveMaskTexture;
    this.burnUniforms.uCircleTexSpan.value = texSpan;

    this.magicCircleMaterial.map = circleTexture;
    this.magicCircleMaterial.emissiveMap = emissiveMaskTexture;
    this.magicCircleMaterial.needsUpdate = true;
  }

  public updateAnimation(
    dt: number,
    settings: MagicSettings,
  ): MagicBurnRuntimeState {
    if (dt > 0) {
      this.animClock += dt;
      // Same dt as the burn progress below, so spin and appear stay on one timeline.
      this.circleSpinTime = advanceCircleSpinTime(this.circleSpinTime, dt, this.burnRuntime);
      if (this.burnRuntime.status === 'playing') {
        this.burnRuntime = stepMagicBurn(
          this.burnRuntime,
          dt,
          settings.burnSpeed,
        );
      }
    }

    this.syncSpinPlan(settings);
    this.burnUniforms.uBurnTime.value = this.animClock;
    this.burnUniforms.uCircleSpinAngle.value = this.currentSpinAngle();
    const pivot = computeCircleSpinPivotUv(settings);
    this.burnUniforms.uCircleSpinPivot.value.set(pivot.x, pivot.y);
    this.syncBurnSettingsUniforms(settings);
    this.updateBurnMeshVisibility(settings);

    if (!settings.visible) {
      this.updateLightAndFlash(dt, settings);
      return this.burnRuntime;
    }

    this.magicCircleMaterial.opacity = settings.circleOpacity;
    if (!settings.circleGlowEnabled) {
      this.magicCircleMaterial.emissiveIntensity = 0;
    } else if (settings.animationEnabled && settings.glowIntensity > 0.005) {
      const pulse =
        1.0 +
        0.16 * Math.sin(this.animClock * 2.1) +
        0.07 * Math.sin(this.animClock * 4.7 + 0.9);
      this.magicCircleMaterial.emissiveIntensity = settings.glowIntensity * pulse;
    } else {
      this.magicCircleMaterial.emissiveIntensity = settings.glowIntensity;
    }

    this.updateLightAndFlash(dt, settings);
    return this.burnRuntime;
  }

  /**
   * Keeps the spin plan in step with the settings. Before any appear the canonical plan is
   * used; mid-animation a change re-plans from the exact current angle and velocity.
   */
  private syncSpinPlan(settings: MagicSettings): void {
    const appearSec = computeMagicBurnDurationSec(settings.burnSpeed);
    const key = computeSpinPlanKey(settings, appearSec);
    if (key === this.circleSpinPlanKey) return;
    this.circleSpinTrack =
      this.circleSpinPlanKey === null || this.circleSpinTime <= 0
        ? createCanonicalSpinTrack(settings, appearSec)
        : replanSpinTrack(
            this.circleSpinTrack,
            this.circleSpinTime,
            settings,
            this.burnRuntime,
            appearSec,
          );
    this.circleSpinPlanKey = key;
  }

  private currentSpinAngle(): number {
    return wrapSpinAngle(evaluateSpinTrack(this.circleSpinTrack, this.circleSpinTime).angle);
  }

  public dispose(): void {
    this.paperShadowMesh.geometry.dispose();
    this.paperShadowMaterial.dispose();
    this.paperMesh.geometry.dispose();
    this.paperMaterial.dispose();
    this.magicCircleMesh.geometry.dispose();
    this.magicCircleMaterial.dispose();

    this.paperMap?.dispose();
    this.paperNormalMap?.dispose();
    this.paperBumpMap?.dispose();
    this.paperRoughnessMap?.dispose();
    this.paperAoMap?.dispose();
    this.paperAlphaMap?.dispose();
    this.paperShadowTexture?.dispose();
    if (this.paperRebuildTimer) clearTimeout(this.paperRebuildTimer);
    this.paperRebuildTimer = null;
    this.circleMap?.dispose();
    this.emissiveMaskMap?.dispose();
    this.circleLight.dispose();
    (this.flashHaloSprite.material as THREE.Material).dispose();
    (this.flashCoreSprite.material as THREE.Material).dispose();
    this.emberGeometry.dispose();
    this.emberMaterial.dispose();
    this.fineSparks.dispose();
    this.flashGlowTexture.dispose();
  }
}

/**
 * Embers: each instance is a small bright core inside a soft glow, stretched a little along
 * its motion while it moves fast. Kept at least ~2.5 px across (smaller ones get dimmer
 * instead of flickering); large on screen (close to the camera) the glow gets softer.
 */
/** How much the soft ring round each ember darkens a bright background behind it. */
const EMBER_SEPARATION = 0.5;
/** Extra core brightness of an ember in front of a lit candle (x (1 + this)). */
const EMBER_OVER_WAX_BOOST = 1.8;
/** Strength of the magic circle's light on the candle wax (x the reflection setting). */
const CIRCLE_CANDLE_REFLECT_GAIN = 2.2;
/** How strongly the soft dark ring sets embers off from the bright paper in the top view. */
const EMBER_TOP_VIEW_BOOST = 1.0;

const EMBER_VERTEX_SHADER = /* glsl */ `
uniform float uViewportH;
uniform float uHotShare;
uniform float uTrail;
uniform float uStreak;
uniform float uSizeScale;
uniform float uDepth;
uniform vec3 uCentre;
// Candles (props frame): x, base y, z, radius; and height (wax + flame), on.
uniform vec4 uEmCandleA[4];
uniform vec2 uEmCandleB[4];
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec4 iShape;
attribute vec3 iColor;
attribute vec2 iForm;
varying vec2 vUv;
varying vec3 vColor;
varying float vBright;
varying float vSoft;
varying float vWaver;
varying vec3 vForm;
varying float vGrow;
varying float vTop;
varying float vHot;
varying float vLen;
varying float vBokeh;
varying float vOverWax;
void main() {
  vBright = iShape.z;
  vOverWax = 0.0;
  // How much the camera looks straight down (1 = top view): embers get a little brighter
  // there (same size), where they sit over the bright paper.
  vec3 upView = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0);
  vTop = smoothstep(0.55, 0.92, upView.z);
  vBright *= 1.0 + 0.2 * vTop;
  // A few of the tiniest embers (uHotShare of them; more when there are few embers) burn
  // hot enough for a touch of bloom.
  vHot = (iShape.x < 0.0034 && fract(iShape.w * 7.31) < uHotShare) ? 1.0 : 0.0;
  vForm = vec3(iForm.x, cos(iForm.y), sin(iForm.y));
  vWaver = iShape.y;
  vColor = iColor;
  vUv = position.xy;
  if (vBright <= 0.0001) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  // Is this ember in front of a candle on screen? (Bright wax behind it would swallow it.)
  {
    vec4 pe = projectionMatrix * mv;
    vec2 e2 = pe.xy / pe.w;
    float aspect = projectionMatrix[1][1] / projectionMatrix[0][0];
    e2.x *= aspect;
    for (int k = 0; k < 4; k++) {
      vec4 ca = uEmCandleA[k];
      vec2 cb = uEmCandleB[k];
      if (cb.y < 0.5) continue;
      vec4 b0 = modelViewMatrix * vec4(ca.x, ca.y, ca.z, 1.0);
      vec4 b1 = modelViewMatrix * vec4(ca.x, ca.y + cb.x, ca.z, 1.0);
      float zc = max(-b0.z, 1e-3);
      if (-mv.z > zc - ca.w * 0.5) continue; // behind (or inside) the candle
      vec4 p0 = projectionMatrix * b0;
      vec4 p1 = projectionMatrix * b1;
      vec2 s0 = p0.xy / p0.w;
      vec2 s1 = p1.xy / p1.w;
      s0.x *= aspect;
      s1.x *= aspect;
      vec2 ax = s1 - s0;
      float h = clamp(dot(e2 - s0, ax) / max(dot(ax, ax), 1e-8), 0.0, 1.0);
      float dist = length(e2 - (s0 + ax * h));
      float rad = ca.w * projectionMatrix[1][1] / zc;
      vOverWax = max(vOverWax, 1.0 - smoothstep(rad * 0.85, rad * 1.25, dist));
    }
  }
  vec3 vv = mat3(modelViewMatrix) * iVel;
  float sp = length(vv.xy);
  vec2 dir = sp > 1e-4 ? vv.xy / sp : vec2(1.0, 0.0);
  float px = 2.0 * max(-mv.z, 1e-3) / (uViewportH * projectionMatrix[1][1]);
  float size = iShape.x * uSizeScale;
  // Depth: embers well in front of the circle (close to the camera) open up into large, soft
  // bokeh discs; ones behind it stay small and crisp. Relative to the circle's own distance,
  // so it works from any angle. Brightness per area drops as a disc grows.
  float focus = max(-(modelViewMatrix * vec4(uCentre, 1.0)).z, 0.02);
  float rel = -mv.z / focus;
  vBokeh = uDepth * (1.0 - smoothstep(0.35, 0.8, rel));
  float far = uDepth * smoothstep(1.15, 1.8, rel);
  size *= 1.0 + 1.6 * vBokeh - 0.2 * far;
  vBright *= mix(1.0, 0.55, vBokeh);
  float minS = px * 2.5;
  if (size < minS) {
    vBright *= (size * size) / (minS * minS);
    size = minS;
  }
  vSoft = clamp((size / px - 10.0) / 30.0, 0.0, 1.0);
  // Big embers (and ones close to the camera) get a tighter (but still soft-edged) glow;
  // small ones keep theirs. The core keeps its size either way.
  float big = max(smoothstep(0.0045, 0.011, iShape.x), vSoft);
  vGrow = 1.0 + 0.62 * big;
  // The quad holds the glow (1.7 x the ember size, down to 1.05 x for big ones); the core
  // is its inner part.
  float qHalf = size * 1.7 / vGrow;
  // Motion trail: fast embers draw a short tail behind them (the head stays on the ember and
  // keeps its shape); slow, drifting ones have none. Screen speed in view-space m/s.
  float trail = uTrail * (1.0 - vBokeh) * smoothstep(0.03, 0.2, sp);
  vLen = 1.0 + 3.5 * trail;
  // Streak sparks: always a short line along the motion, longer the faster it moves.
  if (uStreak > 0.5) vLen = 1.0 + (0.15 + 0.4 * smoothstep(0.02, 0.3, sp)) * max(uTrail, 0.15);
  vec2 c = -dir * (vLen - 1.0) * qHalf;
  mv.xy += c + dir * (position.x * qHalf * vLen) + vec2(-dir.y, dir.x) * (position.y * qHalf);
  gl_Position = projectionMatrix * mv;
}
`;

/**
 * Small crisp core (round or an ellipse, per ember) in the ember's own colour (yellow, orange
 * or red) + soft, wavering glow, like a tiny flame. Dim enough that tone mapping never turns
 * them white.
 */
const EMBER_FRAGMENT_SHADER = /* glsl */ `
uniform float uIntensity;
varying vec2 vUv;
varying vec3 vColor;
varying float vBright;
varying float vSoft;
varying float vWaver;
varying vec3 vForm;
varying float vGrow;
varying float vTop;
uniform float uHotCore;
uniform float uHotGlow;
uniform float uSeparation;
uniform float uStreak;
uniform float uTopBoost;
uniform float uRim;
uniform float uOverWaxBoost;
varying float vOverWax;
varying float vHot;
varying float vLen;
varying float vBokeh;
void main() {
  // Quad coords -> ember coords: x along the motion (head at 0, tail towards -), y across.
  vec2 uv = vec2(vUv.x * vLen - (vLen - 1.0), vUv.y);
  if (uStreak > 0.5) {
    // Streak spark: a thin, hot yellow-orange line (a motion-blurred spark) inside a red glow,
    // mostly adding light; rounded ends, a little thinner and dimmer towards the tail.
    float segL = 2.0 * vLen - 2.0;
    float sx = clamp(uv.x, -segL, 0.0);
    float ds = length(vec2(uv.x - sx, uv.y));
    if (ds >= 1.0) discard;
    float along = segL > 0.0 ? -sx / segL : 0.0;
    float taper = mix(1.0, 0.6, along);
    float w = 0.17 * taper;
    float sCore = 1.0 - smoothstep(w * 0.55, w, ds);
    float se = 1.0 - ds * ds;
    float sGlow = exp(-ds * ds * 6.0) * se * se * taper;
    vec3 boost = (1.0 + uOverWaxBoost * vOverWax) * mix(vec3(1.0), vec3(1.0, 0.66, 0.48), vOverWax);
    vec3 line = mix(vColor, vec3(1.0, 0.62, 0.26), 0.25) * 0.9 * mix(1.0, 0.6 * uHotCore, vHot) * boost;
    vec3 halo = vColor * vec3(1.0, 0.3, 0.22) * 0.85 * mix(1.0, uHotGlow, vHot) * (1.0 + 0.8 * uOverWaxBoost * vOverWax);
    vec3 sCol = halo * sGlow + line * sCore;
    float ring = smoothstep(w, w * 1.6, ds) * (1.0 - smoothstep(w * 1.6, w * 4.0, ds));
    float sCover = sCore * 0.35 + ring * uSeparation * max(vOverWax, vTop * uTopBoost);
    gl_FragColor = vec4(sCol * (vBright * uIntensity), min(sCover, 1.0) * min(1.0, vBright * 1.4));
    return;
  }
  float d2 = dot(uv, uv);
  float tailLen = 2.0 * vLen - 2.0;
  // Tail: a thin streak behind the head, fading out towards its end.
  float tail = 0.0;
  if (tailLen > 0.01 && uv.x < 0.0) {
    float a = clamp(-uv.x / tailLen, 0.0, 1.0);
    float w = mix(0.42, 0.12, a);
    tail = exp(-(uv.y * uv.y) / (w * w)) * (1.0 - a) * (1.0 - a);
  }
  if (d2 >= 1.0 && tail <= 0.002) discard;
  d2 = min(d2, 1.0);
  // Soft glow fading smoothly to nothing at the quad's edge.
  float soft = (vGrow - 1.0) / 0.62;
  float gk = mix(3.0, 2.6, soft) / max(vWaver, 0.5);
  float e = 1.0 - d2;
  float glow = exp(-d2 * gk) * e * e;
  // Core: a small disc or ellipse (same area) with a short, crisp edge.
  float cr = mix(0.18, 0.15, vSoft) * vGrow;
  vec2 q = vec2(vForm.y * uv.x + vForm.z * uv.y, -vForm.z * uv.x + vForm.y * uv.y);
  float ra = sqrt(max(vForm.x, 1.0));
  float d = length(vec2(q.x / ra, q.y * ra));
  float core = 1.0 - smoothstep(cr * 0.75, cr, d);
  // Bokeh: the core melts into a flat, soft-edged disc with a faint brighter rim.
  float disc = (1.0 - smoothstep(0.62, 0.95, sqrt(d2))) * (0.75 + 0.25 * smoothstep(0.3, 0.85, sqrt(d2)));
  core = mix(core, 0.0, vBokeh);
  glow = mix(glow, disc * 1.25, vBokeh);
  // Hot ones: much brighter core (well over the bloom threshold, a bright red-orange halo)
  // and a stronger glow; green kept a little lower so tone mapping does not turn them white.
  vec3 coreCol = vColor * mix(vec3(1.0, 1.08, 1.0), vec3(1.0, 0.92, 0.85), vHot) * mix(1.0, uHotCore, vHot) * (1.0 + uOverWaxBoost * vOverWax * (1.0 - vHot))
    // Keep the boosted core red-orange (tone mapping would push it towards yellow-white).
    * mix(vec3(1.0), vec3(1.0, 0.66, 0.48), vOverWax);
  vec3 col = vColor * 0.42 * glow * mix(1.0, uHotGlow, vHot) * (1.0 + 0.8 * uOverWaxBoost * vOverWax) + coreCol * core + vColor * 0.55 * tail;
  // The core fully hides the paper behind it, and a faint dark rim just outside it sets it
  // off from bright paper (a little stronger in the top view).
  float rim = smoothstep(cr * 0.8, cr, d) * (1.0 - smoothstep(cr, cr * 1.7, d));
  rim *= (1.0 - vBokeh) * uRim;
  // In front of a lit candle (vOverWax): a soft, slightly darker ring round the core sets the
  // ember off from the bright wax, and the glow only adds light on top. Elsewhere unchanged.
  float halo = smoothstep(cr * 0.7, cr, d) * (1.0 - smoothstep(cr, cr * 3.2, d)) * (1.0 - vBokeh);
  // Seen from above the embers sit over bright, candle-lit paper: the same soft dark ring
  // (but no brighter core, which would turn them pale yellow) sets them off from it.
  float sep = max(vOverWax, vTop * uTopBoost);
  float cover = core + glow * mix(0.18, 0.0, sep) + rim * (0.22 + 0.16 * vTop) + halo * uSeparation * sep + tail * 0.12;
  gl_FragColor = vec4(col * (vBright * uIntensity), min(cover, 1.0) * min(1.0, vBright * 1.4));
}
`;

interface CandleShadowUniforms {
  [name: string]: THREE.IUniform;
  uCsToLocal: { value: THREE.Matrix4 };
  uCsLight: { value: THREE.Vector3 };
  /** Per candle: x, z (props frame), pillar radius, saucer radius. */
  uCsCandleA: { value: THREE.Vector4[] };
  /** Per candle: light height over its base, pillar height, saucer height, on (0 / 1). */
  uCsCandleB: { value: THREE.Vector4[] };
  uCsDarkness: { value: number };
  uCsTint: { value: THREE.Color };
  uCsDeskHalf: { value: THREE.Vector2 };
  uCsDeskTopY: { value: number };
}

function createCandleShadowUniforms(): CandleShadowUniforms {
  return {
    uCsToLocal: { value: new THREE.Matrix4() },
    uCsLight: { value: new THREE.Vector3() },
    uCsCandleA: { value: Array.from({ length: CANDLE_SHADOW_SLOTS }, () => new THREE.Vector4()) },
    uCsCandleB: { value: Array.from({ length: CANDLE_SHADOW_SLOTS }, () => new THREE.Vector4()) },
    uCsDarkness: { value: 0 },
    uCsTint: { value: new THREE.Color(0.05, 0.03, 0.025) },
    uCsDeskHalf: {
      value: new THREE.Vector2(DESK_DIMENSIONS.width / 2 - 0.002, DESK_DIMENSIONS.depth / 2 - 0.002),
    },
    uCsDeskTopY: { value: DESK_DIMENSIONS.height },
  };
}

/**
 * Candle shadows of the magic circle light, computed where they fall: on the receiving
 * surface (paper, desk top), in the ritual props group's frame, from the light and each
 * candle (pillar: long wedge; saucer: wide, short band). Soft edges that widen with distance,
 * fading out far from the candle. Only on the ritual desk's top (other users of a shared
 * material are outside the clip box). The material keeps working as before when the
 * darkness is 0 (an early-out).
 */
const candleShadowHooked = new WeakSet<THREE.Material>();

/** Materials whose shaders have the lit `outgoingLight` + opaque_fragment we hook into. */
function isCandleShadowReceivable(m: THREE.Material): boolean {
  const any = m as THREE.Material & Record<string, boolean | undefined>;
  return Boolean(
    any.isMeshStandardMaterial || any.isMeshPhysicalMaterial || any.isMeshLambertMaterial ||
      any.isMeshPhongMaterial || any.isMeshToonMaterial || any.isMeshBasicMaterial,
  );
}

function attachCandleShadowReceiver(
  material: THREE.Material,
  uniforms: CandleShadowUniforms,
  key: string,
): void {
  if (candleShadowHooked.has(material)) return;
  candleShadowHooked.add(material);
  const prevCompile = material.onBeforeCompile;
  const prevKey = material.customProgramCacheKey.bind(material);
  material.customProgramCacheKey = () => `${prevKey()}|candle-shadow-${key}`;
  material.onBeforeCompile = (shader, renderer) => {
    prevCompile.call(material, shader, renderer);
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCsWorld;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 csW = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            csW = instanceMatrix * csW;
          #endif
          vCsWorld = (modelMatrix * csW).xyz;
        }`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vCsWorld;
        uniform mat4 uCsToLocal;
        uniform vec3 uCsLight;
        uniform vec4 uCsCandleA[${CANDLE_SHADOW_SLOTS}];
        uniform vec4 uCsCandleB[${CANDLE_SHADOW_SLOTS}];
        uniform float uCsDarkness;
        uniform vec3 uCsTint;
        uniform vec2 uCsDeskHalf;
        uniform float uCsDeskTopY;
        // Shadow (0..1) of an upright cylinder (radius r, height h) at C, light at L, H above.
        float csWedge(vec2 P, vec2 L, vec2 C, float r, float H, float h) {
          vec2 lc = C - L;
          float d = length(lc);
          if (d < r * 1.5 || r <= 0.0) return 0.0;
          vec2 dir = lc / d;
          vec2 lp = P - L;
          float s = dot(lp, dir);
          float lat = abs(lp.x * dir.y - lp.y * dir.x);
          float beyond = max(s - d, 0.0);
          float w = 0.004 + 0.2 * beyond;
          float halfW = r * max(s, d) / d;
          float sh = 1.0 - smoothstep(halfW - w, halfW + w, lat);
          sh *= smoothstep(d - r, d + r * 0.3, s);
          if (h < H) {
            float end = d * H / (H - h);
            sh *= 1.0 - smoothstep(end - w, end + w + 0.004, s);
          }
          return sh * (0.3 + 0.7 * (1.0 - smoothstep(0.06, 0.6, beyond)));
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `if (uCsDarkness > 0.002) {
          vec3 csP = (uCsToLocal * vec4(vCsWorld, 1.0)).xyz;
          if (abs(csP.x) < uCsDeskHalf.x && abs(csP.z) < uCsDeskHalf.y &&
              csP.y > uCsDeskTopY - 0.003 && csP.y < uCsDeskTopY + 0.04) {
            float csSh = 0.0;
            for (int i = 0; i < ${CANDLE_SHADOW_SLOTS}; i++) {
              vec4 a = uCsCandleA[i];
              vec4 b = uCsCandleB[i];
              if (b.w < 0.5) continue;
              csSh = max(csSh, csWedge(csP.xz, uCsLight.xz, a.xy, a.z, b.x, b.y));
              csSh = max(csSh, csWedge(csP.xz, uCsLight.xz, a.xy, a.w, b.x, b.z));
            }
            outgoingLight *= mix(vec3(1.0), uCsTint, csSh * uCsDarkness);
          }
        }
        #include <opaque_fragment>`,
      );
  };
  material.needsUpdate = true;
}

const _pcWorld = new THREE.Vector3();
const _pcCam = new THREE.Vector3();

/**
 * Puts a flash sprite at its paper-surface anchor (userData.basePos, parent frame), pulled
 * towards `camera` along the view ray by ~its half height, scaled down by the same distance
 * ratio: same place and size on screen, but in front of the paper in depth.
 */
function placeOnPaperTowardsCamera(sprite: THREE.Sprite, camera: THREE.Camera): void {
  const base = sprite.userData.basePos as THREE.Vector3;
  const bs = sprite.userData.baseScale as THREE.Vector2;
  const parent = sprite.parent;
  _pcWorld.copy(base);
  if (parent) parent.localToWorld(_pcWorld);
  camera.getWorldPosition(_pcCam);
  const toCam = _pcCam.sub(_pcWorld);
  const d = toCam.length();
  let k = 1;
  if (d > 1e-4) {
    const pull = Math.min(Math.max(bs.x, bs.y) * 0.55, d * 0.6);
    _pcWorld.addScaledVector(toCam, pull / d);
    k = (d - pull) / d;
  }
  if (parent) parent.worldToLocal(_pcWorld);
  sprite.position.copy(_pcWorld);
  sprite.scale.set(bs.x * k, bs.y * k, 1);
  sprite.updateMatrixWorld();
}

/** Soft round glow (white centre fading to clear), tinted by the flash pool's colour. */
function createRadialGlowTexture(): THREE.CanvasTexture {
  // Smooth, bell-like falloff with no bright pinpoint: a soft, blurred glow that still ends
  // at the sprite's edge (same extent as before).
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (x + 0.5) / (size / 2) - 1;
      const dy = (y + 0.5) / (size / 2) - 1;
      const r2 = dx * dx + dy * dy;
      const e = Math.max(0, 1 - r2);
      const v = r2 >= 1 ? 0 : e * e * Math.exp(-2.4 * r2);
      const i = (y * size + x) * 4;
      img.data[i] = 255;
      img.data[i + 1] = 255;
      img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(v * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
