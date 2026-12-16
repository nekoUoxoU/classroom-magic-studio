import * as THREE from 'three';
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
  candleShadowHalfWidthAt,
  computeCandleShadowDarkness,
  computeCandleShadowStrip,
  computeCircleCentreLocal,
  computeCircleLightTarget,
  computeFlashVisualLevel,
  smoothCircleLight,
} from '../studio/magicLight';
import {
  type FlashState,
  IDLE_FLASH,
  computeEmberBrightness,
  computeEmberSizeFactor,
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
import type { CandleRig } from './classroomBuilder';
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
 * (soft outer glow + small bright core). Fixed colours (linear RGB): gold-orange core like a
 * candle flame (never white), red-orange halo.
 */
const FLASH_CORE_COLOR = new THREE.Color(1.0, 0.52, 0.14).multiplyScalar(1.6);
const FLASH_HALO_COLOR = new THREE.Color(1.0, 0.3, 0.07);
/** Candle shadow decals: segments along each strip, max length (m) from the light. */
const CANDLE_SHADOW_SEGMENTS = 40;
const CANDLE_SHADOW_MAX_LEN_M = 0.7;
/** Strip half width = umbra half width × this (room for the soft penumbra). */
const CANDLE_SHADOW_WIDTH_PAD = 2.2;
/** Lift of the decal over the surface (m). */
const CANDLE_SHADOW_LIFT_M = 0.0006;
const CANDLE_SHADOW_SLOTS = 4;
/** HDR gain of the embers (keeps the hot core above the bloom threshold only a little). */
const EMBER_INTENSITY = 2.2;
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

      vec3 burnCharColor = vec3(0.09, 0.04, 0.02);
      vec3 burnCrestColor = vec3(0.96, 0.44, 0.10);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.18, 0.07, 0.025), burnTrailGlow * 0.48 * burnActiveEnv * runePresence);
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
        vec3 fireDeep = vec3(0.95, 0.18, 0.02);
        vec3 fireGold = vec3(1.0, 0.54, 0.10);
        vec3 fireCore = vec3(1.0, 0.88, 0.52);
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
  private readonly sparkPool = createSparkPool();
  private flash: FlashState = IDLE_FLASH;
  /** Smoothed light level (cd). */
  private circleLightLevel = 0;
  private sinceAppearDoneSec = Number.POSITIVE_INFINITY;
  private lastBurnStatus: string;
  /** Candle shadows of the circle light: projected decals (no shadow map). */
  private readonly candleShadowMesh: THREE.Mesh;
  private readonly candleShadowMaterial: THREE.ShaderMaterial;
  private candleShadowDirty = true;
  private readonly candleShadowKey = new Float64Array(8 + CANDLE_SHADOW_SLOTS * 7);
  private candleShadowEdgeStyle = '';
  private candleShadowMask: Float32Array | null = null;
  private flashGrow = 0;
  private readonly emberField = { x: 0, z: 0, radius: 0.1, floorY: 0 };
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
    // shadows are decals, see candleShadowMesh).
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
      return sprite;
    };
    this.flashHaloSprite = makeFlashSprite('MagicFlashHalo', FLASH_HALO_COLOR, 3);
    this.flashCoreSprite = makeFlashSprite('MagicFlashCore', FLASH_CORE_COLOR, 4);

    // Embers: one instanced quad per ember; the pool's typed arrays are the instance buffers
    // (no per-frame allocation, no per-ember object).
    const cap = this.sparkPool.capacity;
    this.emberShape = new Float32Array(cap * 4);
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
    eg.instanceCount = 0;
    this.emberGeometry = eg;
    this.emberMaterial = new THREE.ShaderMaterial({
      uniforms: { uViewportH: { value: 1080 }, uIntensity: { value: EMBER_INTENSITY } },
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

    // Candle shadows of the circle light: 4 strips (one per candle), multiplied onto what is
    // under them, laid on the paper / desk surface; rebuilt only when something moved.
    const vertsPerStrip = (CANDLE_SHADOW_SEGMENTS + 1) * 3;
    const sg = new THREE.BufferGeometry();
    sg.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array(CANDLE_SHADOW_SLOTS * vertsPerStrip * 3), 3),
    );
    sg.setAttribute(
      'aShade',
      new THREE.BufferAttribute(new Float32Array(CANDLE_SHADOW_SLOTS * vertsPerStrip * 2), 2),
    );
    const idx: number[] = [];
    for (let k = 0; k < CANDLE_SHADOW_SLOTS; k++) {
      const base = k * vertsPerStrip;
      for (let i = 0; i < CANDLE_SHADOW_SEGMENTS; i++) {
        for (let j = 0; j < 2; j++) {
          const a = base + i * 3 + j;
          const b = a + 1;
          const c = a + 3;
          const d = a + 4;
          idx.push(a, b, c, b, d, c);
        }
      }
    }
    sg.setIndex(idx);
    sg.setDrawRange(0, 0);
    this.candleShadowMaterial = new THREE.ShaderMaterial({
      uniforms: {
        uDarkness: { value: 0 },
        uTint: { value: new THREE.Color(0.05, 0.03, 0.025) },
        uDeskHalf: {
          value: new THREE.Vector2(DESK_DIMENSIONS.width / 2 - 0.002, DESK_DIMENSIONS.depth / 2 - 0.002),
        },
      },
      vertexShader: CANDLE_SHADOW_VERTEX_SHADER,
      fragmentShader: CANDLE_SHADOW_FRAGMENT_SHADER,
      transparent: true,
      depthWrite: false,
      blending: THREE.CustomBlending,
      blendEquation: THREE.AddEquation,
      blendSrc: THREE.ZeroFactor,
      blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    });
    this.candleShadowMesh = new THREE.Mesh(sg, this.candleShadowMaterial);
    this.candleShadowMesh.name = 'MagicCandleShadows';
    this.candleShadowMesh.frustumCulled = false;
    this.candleShadowMesh.visible = false;
    // Before the circle overlay (transparent, order 0): the ink glow stays on top of the shadow.
    this.candleShadowMesh.renderOrder = -1;
    this.candleShadowMesh.userData.excludeFromAO = true;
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

  public attachTo(parent: THREE.Group): void {
    parent.add(this.paperShadowMesh);
    parent.add(this.paperMesh);
    parent.add(this.magicCircleMesh);
    parent.add(this.circleLight);
    parent.add(this.candleShadowMesh);
    parent.add(this.flashHaloSprite);
    parent.add(this.flashCoreSprite);
    parent.add(this.emberMesh);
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
    emitSparkBurst(this.sparkPool, computeSparkBurstCount(settings.sparkAmount), centre);
  }

  public getFlashValue(): number {
    return evaluateFlash(this.flash);
  }

  public countLiveSparks(): number {
    return countLiveSparks(this.sparkPool);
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
    this.emberField.radius = circleRadius;
    this.emberField.floorY = this.paperTopY(settings) + 0.0015;
    stepSparks(this.sparkPool, dt, this.emberField);
    const pool = this.sparkPool;
    const shape = this.emberShape;
    let count = 0;
    let glowSum = 0;
    for (let i = 0; i < pool.capacity; i++) {
      if (!isSparkAlive(pool, i)) {
        shape[i * 4 + 2] = 0;
        continue;
      }
      const t = sparkAgeNorm(pool, i);
      const b = computeEmberBrightness(t, pool.seed[i], pool.age[i]) * pool.shape[i * 4 + 2];
      shape[i * 4] = pool.shape[i * 4] * computeEmberSizeFactor(t);
      shape[i * 4 + 1] = 0;
      shape[i * 4 + 2] = b;
      shape[i * 4 + 3] = pool.seed[i];
      glowSum += b;
      count = i + 1;
    }
    this.emberGeometry.instanceCount = count;
    this.emberMesh.visible = count > 0 && settings.visible;
    if (count > 0) {
      this.emberGeometry.getAttribute('iPos').needsUpdate = true;
      this.emberGeometry.getAttribute('iVel').needsUpdate = true;
      this.emberGeometry.getAttribute('iShape').needsUpdate = true;
      this.emberGeometry.getAttribute('iColor').needsUpdate = true;
    }

    // Light: event-driven, fixed warm colour, smoothed.
    const target = computeCircleLightTarget({
      visible: settings.visible,
      appearLightEnabled: settings.circleLightEnabled !== false,
      intensity: settings.circleLightIntensity,
      burn: this.burnRuntime,
      sinceAppearDoneSec: this.sinceAppearDoneSec,
      flash,
      emberGlowSum: settings.visible ? glowSum : 0,
    });
    this.circleLightLevel = smoothCircleLight(this.circleLightLevel, target, dt);
    if (!settings.visible) this.circleLightLevel = 0;
    const light = this.circleLight;
    const centre = this.computeCircleCentre(settings, CIRCLE_LIGHT_HEIGHT_M);
    light.position.set(centre.x, centre.y, centre.z);
    light.intensity = this.circleLightLevel;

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
      const radius = computeCenterOutBurnRadius(settings) * computePaperDimensions(settings.paperSize).depth;
      const haloPos = this.computeCircleCentre(settings, 0.012 + 0.018 * grow);
      this.flashHaloSprite.position.set(haloPos.x, haloPos.y, haloPos.z);
      this.flashHaloSprite.scale.setScalar(radius * (1.1 + 0.9 * grow) * (0.9 + 0.1 * flashLevel));
      (this.flashHaloSprite.material as THREE.SpriteMaterial).opacity = Math.min(0.85, flashLevel * 0.55 * flicker);
      const corePos = this.computeCircleCentre(settings, 0.014 + 0.02 * grow);
      this.flashCoreSprite.position.set(corePos.x, corePos.y, corePos.z);
      const core = radius * (0.32 + 0.22 * grow) * flicker;
      this.flashCoreSprite.scale.set(core, core * 1.25, 1);
      (this.flashCoreSprite.material as THREE.SpriteMaterial).opacity = Math.min(0.9, flashLevel * 0.6);
    }

    this.updateCandleShadows(settings);
  }

  /**
   * Candle shadows of the circle light: darkness follows the light; the strips are rebuilt
   * only when the light, a candle or the paper has changed (compared without allocating).
   */
  private updateCandleShadows(settings: MagicSettings): void {
    const darkness =
      settings.visible && settings.circleLightShadows !== false
        ? computeCandleShadowDarkness(this.circleLightLevel)
        : 0;
    this.candleShadowMaterial.uniforms.uDarkness.value = darkness;
    this.candleShadowMesh.visible = darkness > 0.002;
    if (!this.candleShadowMesh.visible) return;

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
    put(settings.paperSize);
    put(settings.paperThickness);
    put(settings.paperCurl);
    put(this.latestCandles.length);
    put(0);
    for (let i = 0; i < CANDLE_SHADOW_SLOTS; i++) {
      const c = this.latestCandles[i];
      if (!c) {
        for (let j = 0; j < 7; j++) put(0);
        continue;
      }
      put(c.group.position.x);
      put(c.group.position.y);
      put(c.group.position.z);
      put(c.group.visible ? 1 : 0);
      put(c.flameGroup.position.y);
      put(c.defaultBodyGroup.visible ? 1 : 0);
      put(c.customBodyAnchor.children.length);
    }
    if (settings.paperEdgeStyle !== this.candleShadowEdgeStyle || this.paperMask !== this.candleShadowMask) {
      changed = true;
      this.candleShadowEdgeStyle = settings.paperEdgeStyle;
      this.candleShadowMask = this.paperMask;
    }
    if (!changed) return;
    this.candleShadowDirty = false;
    this.rebuildCandleShadows(settings);
  }

  private rebuildCandleShadows(settings: MagicSettings): void {
    const geo = this.candleShadowMesh.geometry;
    const posAttr = geo.getAttribute('position') as THREE.BufferAttribute;
    const shadeAttr = geo.getAttribute('aShade') as THREE.BufferAttribute;
    const pos = posAttr.array as Float32Array;
    const shade = shadeAttr.array as Float32Array;
    const { width, depth } = computePaperDimensions(settings.paperSize);
    const mask = this.paperMask;
    const surfaceY = (x: number, z: number): number => {
      const nx = x / (width / 2);
      const nz = z / (depth / 2);
      if (Math.abs(nx) <= 1 && Math.abs(nz) <= 1 && (!mask || paperMaskHasPaper(mask, nx, nz))) {
        return (
          this.deskTopY +
          computePaperSheetLift(nx, nz, settings.paperCurl, settings.paperEdgeStyle) +
          settings.paperThickness
        );
      }
      return this.deskTopY;
    };
    const light = this.circleLight.position;
    const vertsPerStrip = (CANDLE_SHADOW_SEGMENTS + 1) * 3;
    let strips = 0;
    for (const c of this.latestCandles) {
      if (strips >= CANDLE_SHADOW_SLOTS) break;
      if (!c.group.visible) continue;
      let radius = DEFAULT_CANDLE_RADIUS_M;
      if (!c.defaultBodyGroup.visible && c.customBodyAnchor.children.length > 0) {
        this.tmpBox.setFromObject(c.customBodyAnchor);
        if (!this.tmpBox.isEmpty()) {
          this.tmpBox.getSize(this.tmpVec);
          radius = Math.max(0.006, Math.min(0.05, Math.min(this.tmpVec.x, this.tmpVec.z) / 2));
        }
      }
      const strip = computeCandleShadowStrip(
        { x: light.x, z: light.z },
        light.y - c.group.position.y,
        { x: c.group.position.x, z: c.group.position.z, radius, height: c.flameGroup.position.y },
        CANDLE_SHADOW_MAX_LEN_M,
      );
      if (!strip) continue;
      const base = strips * vertsPerStrip;
      const sideX = -strip.dirZ;
      const sideZ = strip.dirX;
      for (let i = 0; i <= CANDLE_SHADOW_SEGMENTS; i++) {
        const f = i / CANDLE_SHADOW_SEGMENTS;
        // Denser near the candle, where the shadow is sharpest.
        const s = strip.start + (strip.end - strip.start) * f * f;
        const half = candleShadowHalfWidthAt(strip, s) * CANDLE_SHADOW_WIDTH_PAD;
        const cx = light.x + strip.dirX * s;
        const cz = light.z + strip.dirZ * s;
        for (let j = 0; j < 3; j++) {
          const across = j - 1;
          const x = cx + sideX * half * across;
          const z = cz + sideZ * half * across;
          const v = base + i * 3 + j;
          pos[v * 3] = x;
          pos[v * 3 + 1] = surfaceY(x, z) + CANDLE_SHADOW_LIFT_M;
          pos[v * 3 + 2] = z;
          shade[v * 2] = across * CANDLE_SHADOW_WIDTH_PAD;
          shade[v * 2 + 1] = s - strip.start;
        }
      }
      strips++;
    }
    posAttr.needsUpdate = true;
    shadeAttr.needsUpdate = true;
    geo.setDrawRange(0, strips * CANDLE_SHADOW_SEGMENTS * 12);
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
    this.burnUniforms.uCircleSpinAngle.value = this.currentSpinAngle();
    this.burnUniforms.uBurnProgress.value = this.burnRuntime.progress;
    this.burnUniforms.uBurnAction.value =
      this.burnRuntime.action === 'disappear' ? 1.0 : 0.0;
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
    this.candleShadowMesh.geometry.dispose();
    this.candleShadowMaterial.dispose();
    this.flashGlowTexture.dispose();
  }
}

/**
 * Embers: each instance is a soft round glow, stretched a little along its motion while it
 * moves fast. Kept at least ~2.5 px across (smaller ones get dimmer instead of flickering);
 * large on screen (close to the camera) it gets softer, like an out-of-focus grain.
 */
const EMBER_VERTEX_SHADER = /* glsl */ `
uniform float uViewportH;
attribute vec3 iPos;
attribute vec3 iVel;
attribute vec4 iShape;
attribute vec3 iColor;
varying vec2 vUv;
varying vec3 vColor;
varying float vBright;
varying float vSoft;
void main() {
  vBright = iShape.z;
  vColor = iColor;
  vUv = position.xy;
  if (vBright <= 0.0001) {
    gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
    return;
  }
  vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
  vec3 vv = mat3(modelViewMatrix) * iVel;
  float sp = length(vv.xy);
  vec2 dir = sp > 1e-4 ? vv.xy / sp : vec2(1.0, 0.0);
  float px = 2.0 * max(-mv.z, 1e-3) / (uViewportH * projectionMatrix[1][1]);
  float size = iShape.x;
  float minS = px * 2.5;
  if (size < minS) {
    vBright *= (size * size) / (minS * minS);
    size = minS;
  }
  vSoft = clamp((size / px - 10.0) / 30.0, 0.0, 1.0);
  float stretch = 1.0 + 2.2 * min(sp, 0.25);
  mv.xy += dir * (position.x * size * stretch) + vec2(-dir.y, dir.x) * (position.y * size);
  gl_Position = projectionMatrix * mv;
}
`;

/** Soft round grain: gentle glow with a brighter core in the ember's own colour; never white. */
const EMBER_FRAGMENT_SHADER = /* glsl */ `
uniform float uIntensity;
varying vec2 vUv;
varying vec3 vColor;
varying float vBright;
varying float vSoft;
void main() {
  float d2 = dot(vUv, vUv);
  if (d2 >= 1.0) discard;
  float k = mix(4.2, 2.6, vSoft);
  float glow = exp(-d2 * k) * (1.0 - d2);
  float core = exp(-d2 * k * 4.0);
  vec3 col = vColor * glow + vColor * vec3(0.35, 0.55, 0.4) * core * (1.0 - 0.6 * vSoft);
  gl_FragColor = vec4(col * (vBright * uIntensity), glow * min(1.0, vBright * 1.4) * 0.8);
}
`;

const CANDLE_SHADOW_VERTEX_SHADER = /* glsl */ `
attribute vec2 aShade;
varying vec2 vShade;
varying vec2 vLocal;
void main() {
  vShade = aShade;
  vLocal = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`;

/**
 * Multiplied onto the frame: 1 = untouched, uTint = full shadow. Soft edges that widen with
 * distance (penumbra), fading out along the strip; nothing past the desk top.
 */
const CANDLE_SHADOW_FRAGMENT_SHADER = /* glsl */ `
uniform float uDarkness;
uniform vec3 uTint;
uniform vec2 uDeskHalf;
varying vec2 vShade;
varying vec2 vLocal;
void main() {
  if (abs(vLocal.x) > uDeskHalf.x || abs(vLocal.y) > uDeskHalf.y) discard;
  float along = vShade.y;
  float soft = mix(0.4, 0.95, smoothstep(0.0, 0.3, along));
  float across = 1.0 - smoothstep(1.0 - soft, 1.0 + soft, abs(vShade.x));
  across *= across * (3.0 - 2.0 * across);
  float fadeIn = smoothstep(0.0, 0.02, along);
  float fadeOut = 1.0 - smoothstep(0.1, 0.55, along);
  float a = uDarkness * across * fadeIn * (0.25 + 0.75 * fadeOut);
  if (a < 0.003) discard;
  gl_FragColor = vec4(mix(vec3(1.0), uTint, a), 1.0);
}
`;

/** Soft round glow (white centre fading to clear), tinted by the flash pool's colour. */
function createRadialGlowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.18, 'rgba(255,255,255,0.75)');
  g.addColorStop(0.45, 'rgba(255,255,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
