import type {
  BackgroundRenderMode,
  SkyboxFormat,
  SkyboxKind,
  SkyboxResolutionTier,
  SkyboxSettings,
  TimeOfDay,
  TimeOfDaySkyboxMap,
} from './types';

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export const SKYBOX_RESOLUTION_MAX_WIDTH: Record<SkyboxResolutionTier, number> = {
  '1K': 1024,
  '2K': 2048,
  '4K': 4096,
};

export const SKYBOX_RESOLUTION_LABELS: Record<
  SkyboxResolutionTier,
  { label: string; desc: string }
> = {
  '1K': { label: '1K (1024px)', desc: '軽量・高速' },
  '2K': { label: '2K (2048px)', desc: 'バランス（推奨）' },
  '4K': { label: '4K (4096px)', desc: '高精細・高負荷' },
};

export const DEFAULT_TIME_OF_DAY_SKYBOX_MAP: TimeOfDaySkyboxMap = {
  morning: null,
  day: null,
  evening: null,
  night: null,
  midnight: null,
  makai: null,
};

export const DEFAULT_SKYBOX_SETTINGS: SkyboxSettings = {
  backgroundMode: 'procedural',
  keepProceduralForeground: false,
  timeOfDayAssets: { ...DEFAULT_TIME_OF_DAY_SKYBOX_MAP },
  resolutionTier: '2K',
  backgroundBrightness: 1.0,
  backgroundRotationDeg: 0,
  backgroundScale: 1.0,
  backgroundBlurriness: 0.0,
  backgroundExposure: 1.0,
  backgroundTone: 0.0,
  envLightingEnabled: true,
  envIntensity: 1.0,
  envColorTint: '#ffffff',
  envRotationDeg: 0,
};

export function detectSkyboxFormat(
  nameOrUrl: string,
  mimeType = '',
): SkyboxFormat | null {
  const clean = nameOrUrl.split('#')[0].split('?')[0].trim().toLowerCase();
  if (clean.endsWith('.hdr')) return 'hdr';
  if (clean.endsWith('.exr')) return 'exr';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'jpg';
  if (clean.endsWith('.png')) return 'png';
  if (clean.endsWith('.webp')) return 'webp';

  const mime = mimeType.toLowerCase();
  if (mime.includes('jpeg') || mime.includes('jpg')) return 'jpg';
  if (mime.includes('png')) return 'png';
  if (mime.includes('webp')) return 'webp';
  if (mime.includes('radiance') || mime.includes('rgbe')) return 'hdr';
  if (mime.includes('exr')) return 'exr';

  return null;
}

export function classifySkyboxKind(format: SkyboxFormat): SkyboxKind {
  return format === 'hdr' || format === 'exr' ? 'hdri' : 'ldr';
}

export function sanitizeSkyboxName(rawName: string): string {
  const base = rawName.split('/').pop()?.split('\\').pop() ?? rawName;
  const cleaned = base.split('?')[0].split('#')[0].trim();
  if (!cleaned) return 'Skybox Asset';
  return cleaned.slice(0, 64);
}

export function validateSkyboxUrl(
  rawUrl: string,
):
  | { ok: true; url: string; format: SkyboxFormat | null }
  | { ok: false; error: string } {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'URLを入力してください。' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      ok: false,
      error: '有効なURL形式（https://... または http://...）を入力してください。',
    };
  }
  if (
    parsed.protocol !== 'http:' &&
    parsed.protocol !== 'https:' &&
    parsed.protocol !== 'blob:' &&
    parsed.protocol !== 'data:'
  ) {
    return {
      ok: false,
      error: 'http / https / data / blob 形式のURLのみ対応しています。',
    };
  }
  const format = detectSkyboxFormat(parsed.pathname);
  return { ok: true, url: parsed.toString(), format };
}

export function computeTargetDimensions(
  srcWidth: number,
  srcHeight: number,
  maxWidth: number,
): { width: number; height: number } {
  const w = Math.max(1, Math.floor(srcWidth));
  const h = Math.max(1, Math.floor(srcHeight));
  const cap = Math.max(64, Math.floor(maxWidth));
  if (w <= cap) {
    return { width: w, height: h };
  }
  const ratio = cap / w;
  return {
    width: cap,
    height: Math.max(1, Math.round(h * ratio)),
  };
}

// IEEE-754 half-float (16-bit) -> float32 decoder
export function halfFloatToFloat(h: number): number {
  const s = (h & 0x8000) >> 15;
  const e = (h & 0x7c00) >> 10;
  const f = h & 0x03ff;

  if (e === 0) {
    return (s ? -1 : 1) * Math.pow(2, -14) * (f / 1024);
  }
  if (e === 0x1f) {
    return f ? Number.NaN : (s ? -1 : 1) * Number.POSITIVE_INFINITY;
  }
  return (s ? -1 : 1) * Math.pow(2, e - 15) * (1 + f / 1024);
}

const _f32View = new Float32Array(1);
const _u32View = new Uint32Array(_f32View.buffer);

// IEEE-754 float32 -> half-float (16-bit) encoder
export function floatToHalfFloat(val: number): number {
  if (!Number.isFinite(val)) {
    return val < 0 ? 0xfc00 : 0x7c00;
  }
  _f32View[0] = val;
  const x = _u32View[0];
  const bits = (x >> 16) & 0x8000;
  let m = (x >> 12) & 0x07ff;
  const e = (x >> 23) & 0xff;

  if (e < 103) return bits;
  if (e > 142) {
    let overflow = bits | 0x7c00;
    overflow |= e === 255 ? 0 : 1 && x & 0x007fffff;
    return overflow;
  }
  if (e < 113) {
    m |= 0x0800;
    return bits | ((m >> (114 - e)) + ((m >> (113 - e)) & 1));
  }
  let res = bits | ((e - 112) << 10) | (m >> 1);
  res += m & 1;
  return res;
}

/**
 * Downsamples an RGBA image buffer (Float32, HalfFloat Uint16, or 8-bit Uint8)
 * using bilinear interpolation for clean equirectangular mip scaling.
 */
export function downsampleRgbaBuffer(
  srcData: Float32Array | Uint16Array | Uint8Array | Uint8ClampedArray,
  srcWidth: number,
  srcHeight: number,
  dstWidth: number,
  dstHeight: number,
  isHalfFloat: boolean,
): Float32Array | Uint16Array | Uint8Array {
  const readVal = (idx: number): number => {
    const raw = srcData[idx] ?? 0;
    return isHalfFloat ? halfFloatToFloat(raw) : raw;
  };

  const outLen = dstWidth * dstHeight * 4;
  const out =
    srcData instanceof Float32Array
      ? new Float32Array(outLen)
      : isHalfFloat
        ? new Uint16Array(outLen)
        : new Uint8Array(outLen);

  const scaleX = srcWidth / dstWidth;
  const scaleY = srcHeight / dstHeight;

  for (let y = 0; y < dstHeight; y++) {
    const sy = Math.min(srcHeight - 1, Math.max(0, (y + 0.5) * scaleY - 0.5));
    const y0 = Math.floor(sy);
    const y1 = Math.min(srcHeight - 1, y0 + 1);
    const fy = sy - y0;

    for (let x = 0; x < dstWidth; x++) {
      const sx = Math.min(srcWidth - 1, Math.max(0, (x + 0.5) * scaleX - 0.5));
      const x0 = Math.floor(sx);
      const x1 = (x0 + 1) % srcWidth; // Wrap horizontally for equirectangular seam continuity
      const fx = sx - x0;

      const i00 = (y0 * srcWidth + x0) * 4;
      const i10 = (y0 * srcWidth + x1) * 4;
      const i01 = (y1 * srcWidth + x0) * 4;
      const i11 = (y1 * srcWidth + x1) * 4;
      const dstIdx = (y * dstWidth + x) * 4;

      const w00 = (1 - fx) * (1 - fy);
      const w10 = fx * (1 - fy);
      const w01 = (1 - fx) * fy;
      const w11 = fx * fy;

      for (let c = 0; c < 4; c++) {
        const v =
          readVal(i00 + c) * w00 +
          readVal(i10 + c) * w10 +
          readVal(i01 + c) * w01 +
          readVal(i11 + c) * w11;
        if (isHalfFloat) {
          out[dstIdx + c] = floatToHalfFloat(v);
        } else if (out instanceof Uint8Array) {
          out[dstIdx + c] = Math.min(255, Math.max(0, Math.round(v)));
        } else {
          out[dstIdx + c] = v;
        }
      }
    }
  }

  return out;
}

export function clampSkyboxSettings(
  prev: SkyboxSettings,
  patch: Partial<SkyboxSettings>,
): SkyboxSettings {
  const nextMode: BackgroundRenderMode =
    patch.backgroundMode === 'skybox' || patch.backgroundMode === 'procedural'
      ? patch.backgroundMode
      : prev.backgroundMode;

  const nextTier: SkyboxResolutionTier =
    patch.resolutionTier === '1K' ||
    patch.resolutionTier === '2K' ||
    patch.resolutionTier === '4K'
      ? patch.resolutionTier
      : prev.resolutionTier;

  const nextTimeMap: TimeOfDaySkyboxMap = patch.timeOfDayAssets
    ? {
        morning: patch.timeOfDayAssets.morning ?? null,
        day: patch.timeOfDayAssets.day ?? null,
        evening: patch.timeOfDayAssets.evening ?? null,
        night: patch.timeOfDayAssets.night ?? null,
        midnight: patch.timeOfDayAssets.midnight ?? null,
        makai: patch.timeOfDayAssets.makai ?? null,
      }
    : prev.timeOfDayAssets;

  const wrapDeg = (d: number) => {
    const n = Number.isFinite(d) ? d % 360 : 0;
    return n < 0 ? n + 360 : n;
  };

  return {
    backgroundMode: nextMode,
    keepProceduralForeground:
      patch.keepProceduralForeground ?? prev.keepProceduralForeground,
    timeOfDayAssets: nextTimeMap,
    resolutionTier: nextTier,
    backgroundBrightness: clamp(
      patch.backgroundBrightness ?? prev.backgroundBrightness,
      0.0,
      3.0,
    ),
    backgroundRotationDeg: wrapDeg(
      patch.backgroundRotationDeg ?? prev.backgroundRotationDeg,
    ),
    backgroundScale: clamp(patch.backgroundScale ?? prev.backgroundScale, 0.6, 2.0),
    backgroundBlurriness: clamp(
      patch.backgroundBlurriness ?? prev.backgroundBlurriness,
      0.0,
      1.0,
    ),
    backgroundExposure: clamp(
      patch.backgroundExposure ?? prev.backgroundExposure,
      0.2,
      2.5,
    ),
    backgroundTone: clamp(patch.backgroundTone ?? prev.backgroundTone, -1.0, 1.0),
    envLightingEnabled: patch.envLightingEnabled ?? prev.envLightingEnabled,
    envIntensity: clamp(patch.envIntensity ?? prev.envIntensity, 0.0, 2.5),
    envColorTint: patch.envColorTint ?? prev.envColorTint,
    envRotationDeg: wrapDeg(patch.envRotationDeg ?? prev.envRotationDeg),
  };
}

export function resolveActiveSkyboxAssetId(
  skybox: SkyboxSettings,
  timeOfDay: TimeOfDay,
): string | null {
  if (skybox.backgroundMode !== 'skybox') return null;
  // 魔界 always shows its own sky (red gradient, black moon, clouds), whatever is assigned.
  // Display only: the saved assignments and background settings are left untouched, so the
  // assigned skybox comes back as soon as another time of day is selected.
  if (timeOfDay === 'makai') return null;
  return skybox.timeOfDayAssets[timeOfDay] ?? null;
}

export function assignSkyboxToAllTimes(
  assetId: string | null,
): TimeOfDaySkyboxMap {
  return {
    morning: assetId,
    day: assetId,
    evening: assetId,
    night: assetId,
    midnight: assetId,
    makai: assetId,
  };
}

export function removeAssetFromTimeSlots(
  map: TimeOfDaySkyboxMap,
  assetId: string,
): TimeOfDaySkyboxMap {
  return {
    morning: map.morning === assetId ? null : map.morning,
    day: map.day === assetId ? null : map.day,
    evening: map.evening === assetId ? null : map.evening,
    night: map.night === assetId ? null : map.night,
    midnight: map.midnight === assetId ? null : map.midnight,
    makai: map.makai === assetId ? null : map.makai,
  };
}

export function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
