import * as THREE from 'three';
import {
  computeCandleCornerPlacements,
  computePaperCurlLift,
  computePaperDimensions,
  computePaperEdgePerturbation,
} from '../studio/magic';
import {
  type MagicBurnRuntimeState,
  createInitialMagicBurnRuntime,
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
  computeCircleSpinAngle,
  computeCircleSpinPivotUv,
  computeCircleTextureSidePx,
  computeCircleTextureSpan,
  shouldResetCircleSpin,
} from '../studio/magicSpin';
import type {
  MagicBurnAction,
  MagicSettings,
  PaperEdgeStyle,
} from '../studio/types';
import type { CandleRig } from './classroomBuilder';
import { heightCanvasToNormalTexture } from './textures';

const TEX_W = 1120; // Exact 14:9 ratio (1120 / 720 = 14 / 9)
const TEX_H = 720;
const SEG_X = 42;
const SEG_Z = 27;

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex: string): [number, number, number] {
  const c = new THREE.Color(hex);
  return [
    Math.round(c.r * 255),
    Math.round(c.g * 255),
    Math.round(c.b * 255),
  ];
}

/**
 * Builds a watertight 3D subdivided thin sheet with exact 14:9 aspect ratio,
 * physical thickness, organic edge profile (normal/deckle/torn/charred),
 * and smooth corner/edge curl with a grounded flat central belly.
 */
function buildDeformedPaperGeometry(
  width: number,
  depth: number,
  thickness: number,
  curl: number,
  edgeStyle: PaperEdgeStyle,
): THREE.BufferGeometry {
  const geom = new THREE.BoxGeometry(1, 1, 1, SEG_X, 1, SEG_Z);
  const pos = geom.attributes.position;
  const norm = geom.attributes.normal;
  const uv = geom.attributes.uv;

  const halfW = width / 2;
  const halfD = depth / 2;

  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i); // -0.5 .. 0.5
    const uy = pos.getY(i); // -0.5 .. 0.5
    const uz = pos.getZ(i); // -0.5 .. 0.5

    const nx = ux * 2; // -1 .. 1
    const nz = uz * 2; // -1 .. 1

    const lift = computePaperCurlLift(nx, nz, curl, edgeStyle);
    const { dx, dz } = computePaperEdgePerturbation(nx, nz, edgeStyle);

    const wx = ux * width + dx;
    const wz = uz * depth + dz;
    const wy = uy > 0 ? lift + thickness : lift;

    pos.setXYZ(i, wx, wy, wz);

    // Map side-wall rim UVs cleanly to outer border pixels so edge charring/aging wraps naturally
    const ny = norm.getY(i);
    if (Math.abs(ny) < 0.5) {
      const edgeU = Math.min(0.992, Math.max(0.008, ux + 0.5));
      const edgeV = Math.min(0.992, Math.max(0.008, 0.5 - uz));
      uv.setXY(i, edgeU, edgeV);
    }
  }

  geom.computeVertexNormals();
  // Clone uv -> uv1 for optional AO sampling
  geom.setAttribute('uv1', geom.attributes.uv.clone());
  return geom;
}

/**
 * Builds the magic circle overlay mesh matching the exact 3D curl & edge contour
 * of the paper top surface (+0.28mm microscopic clearance + polygonOffset) so the
 * ink never floats like a stiff card above curved corners.
 */
function buildDeformedMagicOverlayGeometry(
  width: number,
  depth: number,
  thickness: number,
  curl: number,
  edgeStyle: PaperEdgeStyle,
): THREE.BufferGeometry {
  const geom = new THREE.PlaneGeometry(1, 1, SEG_X, SEG_Z);
  geom.rotateX(-Math.PI / 2);

  const pos = geom.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const ux = pos.getX(i); // -0.5 .. 0.5
    const uz = pos.getZ(i); // -0.5 .. 0.5

    const nx = ux * 2;
    const nz = uz * 2;

    const lift = computePaperCurlLift(nx, nz, curl, edgeStyle);
    const { dx, dz } = computePaperEdgePerturbation(nx, nz, edgeStyle);

    pos.setXYZ(i, ux * width + dx, lift + thickness + 0.00028, uz * depth + dz);
  }

  geom.computeVertexNormals();
  return geom;
}

function generatePaperPBRMaps(
  customPaperSource: HTMLImageElement | null,
  paperTint: string,
  paperAging: number,
  paperRoughness: number,
  edgeStyle: PaperEdgeStyle,
  maxAnisotropy: number,
): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
} {
  const rand = mulberry32(417791);
  const w = TEX_W;
  const h = TEX_H;

  // 1. Albedo Canvas
  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = w;
  colorCanvas.height = h;
  const cCtx = colorCanvas.getContext('2d')!;

  // 2. Height Canvas (for Normal + Bump)
  const heightCanvas = document.createElement('canvas');
  heightCanvas.width = w;
  heightCanvas.height = h;
  const hCtx = heightCanvas.getContext('2d')!;
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, w, h);

  // 3. Roughness Canvas
  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d')!;
  const baseRoughByte = Math.round(
    Math.min(250, Math.max(40, paperRoughness * 238)),
  );
  rCtx.fillStyle = `rgb(${baseRoughByte},${baseRoughByte},${baseRoughByte})`;
  rCtx.fillRect(0, 0, w, h);

  // 4. Self-AO Canvas
  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = w;
  aoCanvas.height = h;
  const aCtx = aoCanvas.getContext('2d')!;
  aCtx.fillStyle = '#ffffff';
  aCtx.fillRect(0, 0, w, h);

  // Base Albedo fill or uploaded custom paper image (cover-cropped cleanly to 14:9)
  if (customPaperSource) {
    const srcW = customPaperSource.naturalWidth || customPaperSource.width || w;
    const srcH = customPaperSource.naturalHeight || customPaperSource.height || h;
    const srcAspect = srcW / Math.max(1, srcH);
    const dstAspect = w / h;

    let drawW = w;
    let drawH = h;
    let dx = 0;
    let dy = 0;
    if (srcAspect > dstAspect) {
      drawH = h;
      drawW = h * srcAspect;
      dx = (w - drawW) / 2;
    } else {
      drawW = w;
      drawH = w / srcAspect;
      dy = (h - drawH) / 2;
    }

    cCtx.drawImage(customPaperSource, dx, dy, drawW, drawH);

    // Subtle color tint modulation so paperTint still harmonizes custom textures
    cCtx.save();
    cCtx.globalCompositeOperation = 'multiply';
    cCtx.globalAlpha = 0.55;
    cCtx.fillStyle = paperTint;
    cCtx.fillRect(0, 0, w, h);
    cCtx.restore();

    // Extract gentle tactile height relief from uploaded image luminance
    hCtx.save();
    hCtx.globalAlpha = 0.35;
    hCtx.filter = 'grayscale(100%) contrast(125%)';
    hCtx.drawImage(customPaperSource, dx, dy, drawW, drawH);
    hCtx.restore();
  } else {
    cCtx.fillStyle = paperTint;
    cCtx.fillRect(0, 0, w, h);
  }

  const aging = Math.max(0, Math.min(1, paperAging));

  // Subtle laid-paper horizontal wire lines + soft organic cockling waves in height map
  for (let y = 0; y < h; y += 6) {
    const alpha = 0.025 + aging * 0.03;
    cCtx.fillStyle = `rgba(115, 86, 48, ${alpha})`;
    cCtx.fillRect(0, y, w, 1);

    hCtx.fillStyle = `rgba(148, 148, 148, 0.22)`;
    hCtx.fillRect(0, y, w, 1);
  }

  // Soft large-scale parchment mottling clouds & water rings (uneven tea/age discoloration)
  const blotchCount = customPaperSource
    ? Math.round(18 * aging)
    : 14 + Math.round(44 * aging);
  for (let i = 0; i < blotchCount; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const rad = 45 + rand() * 145;
    const g = cCtx.createRadialGradient(px, py, rad * 0.1, px, py, rad);
    const isLightWash = rand() > 0.62;
    const strength = (0.04 + rand() * 0.11) * (0.35 + 0.85 * aging);
    if (isLightWash) {
      g.addColorStop(0, `rgba(255, 248, 228, ${strength * 0.7})`);
      g.addColorStop(1, 'rgba(255, 248, 228, 0)');
    } else {
      g.addColorStop(0, `rgba(128, 86, 42, ${strength})`);
      g.addColorStop(0.65, `rgba(112, 74, 34, ${strength * 0.55})`);
      g.addColorStop(1, 'rgba(112, 74, 34, 0)');
    }
    cCtx.fillStyle = g;
    cCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);

    // Subtle cockling bump depression/rise
    const hg = hCtx.createRadialGradient(px, py, 4, px, py, rad * 0.75);
    const hVal = rand() > 0.5 ? 162 : 98;
    hg.addColorStop(0, `rgba(${hVal},${hVal},${hVal},0.16)`);
    hg.addColorStop(1, `rgba(${hVal},${hVal},${hVal},0)`);
    hCtx.fillStyle = hg;
    hCtx.fillRect(px - rad, py - rad, rad * 2, rad * 2);
  }

  // Aged water stains / ring outlines when aging > 0.15
  const ringCount = Math.round(aging * 6);
  for (let i = 0; i < ringCount; i++) {
    const rx = (0.12 + rand() * 0.76) * w;
    const ry = (0.12 + rand() * 0.76) * h;
    const r = 24 + rand() * 58;
    const rg = cCtx.createRadialGradient(rx, ry, r * 0.68, rx, ry, r);
    rg.addColorStop(0, 'rgba(110, 74, 34, 0)');
    rg.addColorStop(0.76, `rgba(110, 74, 34, ${0.06 + aging * 0.1})`);
    rg.addColorStop(1, 'rgba(110, 74, 34, 0)');
    cCtx.fillStyle = rg;
    cCtx.beginPath();
    cCtx.arc(rx, ry, r, 0, Math.PI * 2);
    cCtx.fill();
  }

  // Fine foxing speckles & aging grime spots
  const foxCount = Math.round((customPaperSource ? 140 : 260) * (0.25 + aging));
  for (let i = 0; i < foxCount; i++) {
    const fx = rand() * w;
    const fy = rand() * h;
    const fr = 0.8 + rand() * 3.6;
    const op = (0.04 + rand() * 0.14) * (0.2 + 0.9 * aging);
    cCtx.fillStyle =
      rand() > 0.35
        ? `rgba(104, 66, 28, ${op})`
        : `rgba(72, 46, 22, ${op * 0.9})`;
    cCtx.beginPath();
    cCtx.ellipse(fx, fy, fr, fr * (0.7 + rand() * 0.6), rand() * 3, 0, Math.PI * 2);
    cCtx.fill();

    // Small matte roughness specks at stain spots
    rCtx.fillStyle = `rgba(235,235,235,${Math.min(0.45, op * 2.2)})`;
    rCtx.beginPath();
    rCtx.arc(fx, fy, fr * 1.4, 0, Math.PI * 2);
    rCtx.fill();
  }

  // Dense cellulose fiber strands across albedo, height & roughness
  const fiberCount = customPaperSource ? 1800 : 3400;
  const fiberHeightStrength = 0.18 + paperRoughness * 0.36;
  for (let i = 0; i < fiberCount; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 4 + rand() * 14;
    const ang = rand() * Math.PI * 2;
    const x2 = x + Math.cos(ang) * len;
    const y2 = y + Math.sin(ang) * len;

    if (!customPaperSource || aging > 0.25) {
      const fOp = customPaperSource ? 0.045 : 0.06 + rand() * 0.11;
      cCtx.strokeStyle =
        rand() > 0.48
          ? `rgba(255, 250, 236, ${fOp})`
          : `rgba(116, 86, 52, ${fOp * (0.55 + aging * 0.7)})`;
      cCtx.lineWidth = 0.7 + rand() * 0.9;
      cCtx.beginPath();
      cCtx.moveTo(x, y);
      cCtx.lineTo(x2, y2);
      cCtx.stroke();
    }

    const hCol = rand() > 0.5 ? 168 : 90;
    hCtx.strokeStyle = `rgba(${hCol},${hCol},${hCol},${fiberHeightStrength})`;
    hCtx.lineWidth = 0.8 + rand() * 0.9;
    hCtx.beginPath();
    hCtx.moveTo(x, y);
    hCtx.lineTo(x2, y2);
    hCtx.stroke();

    const rCol = rand() > 0.5 ? 245 : Math.max(90, baseRoughByte - 35);
    rCtx.strokeStyle = `rgba(${rCol},${rCol},${rCol},0.16)`;
    rCtx.lineWidth = 1.0;
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x2, y2);
    rCtx.stroke();
  }

  // Edge aging vignette + edgeStyle-specific perimeter wear (deckle / torn / charred)
  const vignetteStrength = 0.08 + aging * 0.28;
  const edgeGrad = cCtx.createRadialGradient(
    w / 2,
    h / 2,
    Math.min(w, h) * 0.34,
    w / 2,
    h / 2,
    Math.hypot(w, h) * 0.54,
  );
  edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
  edgeGrad.addColorStop(1, `rgba(74, 48, 22, ${vignetteStrength})`);
  cCtx.fillStyle = edgeGrad;
  cCtx.fillRect(0, 0, w, h);

  // Edge border treatment + AO rim
  const aoBorder = aCtx.createRadialGradient(
    w / 2,
    h / 2,
    Math.min(w, h) * 0.4,
    w / 2,
    h / 2,
    Math.hypot(w, h) * 0.53,
  );
  aoBorder.addColorStop(0, 'rgba(255,255,255,0)');
  aoBorder.addColorStop(1, `rgba(175,165,155,${0.25 + aging * 0.3})`);
  aCtx.fillStyle = aoBorder;
  aCtx.fillRect(0, 0, w, h);

  if (edgeStyle === 'deckle') {
    cCtx.strokeStyle = 'rgba(246, 236, 212, 0.45)';
    cCtx.lineWidth = 8;
    cCtx.strokeRect(4, 4, w - 8, h - 8);
    rCtx.strokeStyle = 'rgb(248,248,248)';
    rCtx.lineWidth = 10;
    rCtx.strokeRect(5, 5, w - 10, h - 10);
  } else if (edgeStyle === 'torn') {
    cCtx.strokeStyle = 'rgba(130, 98, 62, 0.36)';
    cCtx.lineWidth = 7;
    cCtx.strokeRect(3, 3, w - 6, h - 6);
    cCtx.strokeStyle = 'rgba(248, 238, 218, 0.45)';
    cCtx.lineWidth = 3;
    cCtx.strokeRect(2, 2, w - 4, h - 4);
  } else if (edgeStyle === 'charred') {
    // Rich realistic scorched edge gradient: warm amber -> dark sepia -> soot charcoal
    const drawCharSide = (
      x0: number,
      y0: number,
      x1: number,
      y1: number,
      rx: number,
      ry: number,
      rw: number,
      rh: number,
    ) => {
      const cg = cCtx.createLinearGradient(x0, y0, x1, y1);
      cg.addColorStop(0, 'rgba(18, 12, 9, 0.96)');
      cg.addColorStop(0.28, 'rgba(62, 32, 14, 0.72)');
      cg.addColorStop(0.62, 'rgba(132, 72, 24, 0.34)');
      cg.addColorStop(1, 'rgba(132, 72, 24, 0)');
      cCtx.fillStyle = cg;
      cCtx.fillRect(rx, ry, rw, rh);
    };
    const bw = 42;
    drawCharSide(0, 0, bw, 0, 0, 0, bw, h);
    drawCharSide(w, 0, w - bw, 0, w - bw, 0, bw, h);
    drawCharSide(0, 0, 0, bw, 0, 0, w, bw);
    drawCharSide(0, h, 0, h - bw, 0, h - bw, w, bw);

    // Charred rim is ultra-matte & slightly bubbled in height
    rCtx.strokeStyle = 'rgb(252,252,252)';
    rCtx.lineWidth = 26;
    rCtx.strokeRect(10, 10, w - 20, h - 20);
  }

  const map = new THREE.CanvasTexture(colorCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.ClampToEdgeWrapping;
  map.wrapT = THREE.ClampToEdgeWrapping;
  map.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  map.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(heightCanvas);
  bumpMap.wrapS = THREE.ClampToEdgeWrapping;
  bumpMap.wrapT = THREE.ClampToEdgeWrapping;
  bumpMap.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  bumpMap.needsUpdate = true;

  const normalMap = heightCanvasToNormalTexture(
    heightCanvas,
    1.1 + paperRoughness * 1.35,
    maxAnisotropy,
    1,
    1,
  );
  normalMap.wrapS = THREE.ClampToEdgeWrapping;
  normalMap.wrapT = THREE.ClampToEdgeWrapping;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.ClampToEdgeWrapping;
  roughnessMap.wrapT = THREE.ClampToEdgeWrapping;
  roughnessMap.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  roughnessMap.needsUpdate = true;

  const aoMap = new THREE.CanvasTexture(aoCanvas);
  aoMap.channel = 1;
  aoMap.wrapS = THREE.ClampToEdgeWrapping;
  aoMap.wrapT = THREE.ClampToEdgeWrapping;
  aoMap.needsUpdate = true;

  return { map, normalMap, bumpMap, roughnessMap, aoMap };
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
        burnRawCoord = clamp(length((vBurnUv - vec2(0.5)) * vec2(1.5556, 1.0)) / 0.92, 0.0, 1.0);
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
  /** Spin timeline (seconds since appear start, wrapped to the spin period). */
  private circleSpinTime = 0;
  private readonly burnUniforms: MagicBurnShaderUniforms = createMagicBurnShaderUniforms();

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
    }
    this.burnUniforms.uCircleSpinAngle.value = computeCircleSpinAngle(this.circleSpinTime);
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
    // 1. Rebuild 3D 14:9 paper & overlay geometry when size/thickness/curl/edgeStyle change
    const geoKey = `${settings.paperSize.toFixed(3)}|${settings.paperThickness.toFixed(5)}|${settings.paperCurl.toFixed(3)}|${settings.paperEdgeStyle}`;
    if (geoKey !== this.lastGeoKey) {
      this.lastGeoKey = geoKey;
      const { width, depth } = computePaperDimensions(settings.paperSize);

      const newPaperGeo = buildDeformedPaperGeometry(
        width,
        depth,
        settings.paperThickness,
        settings.paperCurl,
        settings.paperEdgeStyle,
      );
      this.paperMesh.geometry.dispose();
      this.paperMesh.geometry = newPaperGeo;

      const newMagicGeo = buildDeformedMagicOverlayGeometry(
        width,
        depth,
        settings.paperThickness,
        settings.paperCurl,
        settings.paperEdgeStyle,
      );
      this.magicCircleMesh.geometry.dispose();
      this.magicCircleMesh.geometry = newMagicGeo;

      // Grounding contact shadow tracks exact 14:9 footprint + subtle lift darkening
      this.paperShadowMesh.scale.set(width + 0.036, depth + 0.036, 1);

      // Keep 4 corner candles seated cleanly at the 14:9 corners on top of the sheet
      const candleSpots = computeCandleCornerPlacements(
        settings.paperSize,
        settings.paperThickness,
        settings.paperCurl,
        settings.paperEdgeStyle,
      );
      candles.forEach((c, idx) => {
        const spot = candleSpots[idx];
        if (!spot) return;
        c.group.position.set(spot.x, this.deskTopY + spot.yOffset, spot.z);
      });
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
          this.rebuildPaperPBRTextures(settings);
        };
        img.onerror = () => {
          if (this.lastLoadedPaperUrl !== targetPaperUrl) return;
          this.customPaperSource = null;
          this.rebuildPaperPBRTextures(settings);
          onPaperError?.(
            '紙テクスチャ画像の読み込みに失敗したためデフォルトの羊皮紙に戻しました。',
          );
        };
        img.src = targetPaperUrl;
      }
    }

    // 3. Rebuild Paper PBR Maps when paper settings change
    const paperTexKey = `${targetPaperUrl ?? 'default'}|${settings.paperTint}|${settings.paperAging.toFixed(2)}|${settings.paperRoughness.toFixed(2)}|${settings.paperEdgeStyle}`;
    if (paperTexKey !== this.lastPaperTexKey) {
      this.rebuildPaperPBRTextures(settings, paperTexKey);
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

  private rebuildPaperPBRTextures(settings: MagicSettings, keyOverride?: string): void {
    this.lastPaperTexKey =
      keyOverride ??
      `${settings.paperTextureUrl ?? 'default'}|${settings.paperTint}|${settings.paperAging.toFixed(2)}|${settings.paperRoughness.toFixed(2)}|${settings.paperEdgeStyle}`;

    const maps = generatePaperPBRMaps(
      this.customPaperSource,
      settings.paperTint,
      settings.paperAging,
      settings.paperRoughness,
      settings.paperEdgeStyle,
      this.maxAnisotropy,
    );

    this.paperMap?.dispose();
    this.paperNormalMap?.dispose();
    this.paperBumpMap?.dispose();
    this.paperRoughnessMap?.dispose();
    this.paperAoMap?.dispose();

    this.paperMap = maps.map;
    this.paperNormalMap = maps.normalMap;
    this.paperBumpMap = maps.bumpMap;
    this.paperRoughnessMap = maps.roughnessMap;
    this.paperAoMap = maps.aoMap;

    this.paperMaterial.map = maps.map;
    this.paperMaterial.normalMap = maps.normalMap;
    this.paperMaterial.bumpMap = maps.bumpMap;
    this.paperMaterial.roughnessMap = maps.roughnessMap;
    this.paperMaterial.aoMap = maps.aoMap;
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
      this.circleSpinTime = advanceCircleSpinTime(
        this.circleSpinTime,
        dt,
        this.burnRuntime,
        settings.spinAfterAppear,
        settings.burnSpeed,
      );
      if (this.burnRuntime.status === 'playing') {
        this.burnRuntime = stepMagicBurn(
          this.burnRuntime,
          dt,
          settings.burnSpeed,
        );
      }
    }

    this.burnUniforms.uBurnTime.value = this.animClock;
    this.burnUniforms.uCircleSpinAngle.value = computeCircleSpinAngle(this.circleSpinTime);
    const pivot = computeCircleSpinPivotUv(settings);
    this.burnUniforms.uCircleSpinPivot.value.set(pivot.x, pivot.y);
    this.syncBurnSettingsUniforms(settings);
    this.updateBurnMeshVisibility(settings);

    if (!settings.visible) {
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

    return this.burnRuntime;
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
    this.circleMap?.dispose();
    this.emissiveMaskMap?.dispose();
  }
}
