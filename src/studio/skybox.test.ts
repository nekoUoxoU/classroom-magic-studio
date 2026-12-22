import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SKYBOX_SETTINGS,
  assignSkyboxToAllTimes,
  clampSkyboxSettings,
  classifySkyboxKind,
  computeTargetDimensions,
  detectSkyboxFormat,
  downsampleRgbaBuffer,
  floatToHalfFloat,
  halfFloatToFloat,
  removeAssetFromTimeSlots,
  resolveActiveSkyboxAssetId,
  sanitizeSkyboxName,
  validateSkyboxUrl,
} from './skybox';

test('detectSkyboxFormat & classifySkyboxKind distinguish HDRI vs standard images', () => {
  assert.equal(detectSkyboxFormat('sunset_4k.hdr'), 'hdr');
  assert.equal(detectSkyboxFormat('https://cdn.example.com/studio.EXR?v=2#top'), 'exr');
  assert.equal(detectSkyboxFormat('sky.jpeg'), 'jpg');
  assert.equal(detectSkyboxFormat('panorama.JPG'), 'jpg');
  assert.equal(detectSkyboxFormat('clouds.png'), 'png');
  assert.equal(detectSkyboxFormat('view.webp'), 'webp');
  assert.equal(detectSkyboxFormat('unknown_blob', 'image/webp'), 'webp');
  assert.equal(detectSkyboxFormat('unknown_blob', 'image/vnd.radiance'), 'hdr');
  assert.equal(detectSkyboxFormat('notes.txt'), null);

  assert.equal(classifySkyboxKind('hdr'), 'hdri');
  assert.equal(classifySkyboxKind('exr'), 'hdri');
  assert.equal(classifySkyboxKind('jpg'), 'ldr');
  assert.equal(classifySkyboxKind('png'), 'ldr');
  assert.equal(classifySkyboxKind('webp'), 'ldr');
});

test('validateSkyboxUrl validates URL protocol and rejects malformed URLs', () => {
  const empty = validateSkyboxUrl('   ');
  assert.equal(empty.ok, false);

  const bad = validateSkyboxUrl('not-a-url');
  assert.equal(bad.ok, false);

  const ftp = validateSkyboxUrl('ftp://example.com/sky.hdr');
  assert.equal(ftp.ok, false);

  const valid = validateSkyboxUrl('https://assets.example.com/env/noon.hdr?dl=1');
  assert.equal(valid.ok, true);
  if (valid.ok) {
    assert.equal(valid.format, 'hdr');
  }
});

test('sanitizeSkyboxName extracts clean filename', () => {
  assert.equal(sanitizeSkyboxName('C:\\hdri\\kloofendal_4k.hdr?x=1'), 'kloofendal_4k.hdr');
  assert.equal(sanitizeSkyboxName('   '), 'Skybox Asset');
});

test('computeTargetDimensions preserves 2:1 equirectangular aspect ratio under cap', () => {
  assert.deepEqual(computeTargetDimensions(4096, 2048, 2048), {
    width: 2048,
    height: 1024,
  });
  assert.deepEqual(computeTargetDimensions(1024, 512, 2048), {
    width: 1024,
    height: 512,
  });
  assert.deepEqual(computeTargetDimensions(8192, 4096, 1024), {
    width: 1024,
    height: 512,
  });
});

test('halfFloatToFloat and floatToHalfFloat round-trip HDR dynamic range values', () => {
  const samples = [0, 0.25, 1.0, 4.5, 18.25, 64.0];
  for (const val of samples) {
    const encoded = floatToHalfFloat(val);
    const decoded = halfFloatToFloat(encoded);
    assert.ok(
      Math.abs(decoded - val) <= Math.max(0.01, val * 0.01),
      `half-float round trip failed for ${val} -> ${decoded}`,
    );
  }
});

test('downsampleRgbaBuffer scales Float32 and HalfFloat buffers accurately', () => {
  // 4x2 uniform HDR buffer with value (2.5, 1.0, 0.5, 1.0)
  const f32 = new Float32Array(4 * 2 * 4);
  for (let i = 0; i < 8; i++) {
    f32[i * 4] = 2.5;
    f32[i * 4 + 1] = 1.0;
    f32[i * 4 + 2] = 0.5;
    f32[i * 4 + 3] = 1.0;
  }
  const downF32 = downsampleRgbaBuffer(f32, 4, 2, 2, 1, false);
  assert.equal(downF32.length, 2 * 1 * 4);
  assert.ok(Math.abs(downF32[0] - 2.5) < 1e-5);
  assert.ok(Math.abs(downF32[1] - 1.0) < 1e-5);

  const hf = new Uint16Array(4 * 2 * 4);
  for (let i = 0; i < 8; i++) {
    hf[i * 4] = floatToHalfFloat(12.0);
    hf[i * 4 + 1] = floatToHalfFloat(3.0);
    hf[i * 4 + 2] = floatToHalfFloat(0.25);
    hf[i * 4 + 3] = floatToHalfFloat(1.0);
  }
  const downHf = downsampleRgbaBuffer(hf, 4, 2, 2, 1, true);
  assert.equal(downHf.length, 2 * 1 * 4);
  assert.ok(Math.abs(halfFloatToFloat(downHf[0]) - 12.0) < 0.05);
  assert.ok(Math.abs(halfFloatToFloat(downHf[2]) - 0.25) < 0.01);
});

test('clampSkyboxSettings clamps bounds and preserves independent IBL controls', () => {
  const next = clampSkyboxSettings(DEFAULT_SKYBOX_SETTINGS, {
    backgroundMode: 'skybox',
    backgroundBrightness: 9.0,
    backgroundRotationDeg: -45,
    backgroundScale: 0.2,
    backgroundBlurriness: 2.5,
    backgroundExposure: 0.01,
    backgroundTone: 4.0,
    envLightingEnabled: false,
    envIntensity: 9.0,
    envRotationDeg: 405,
  });

  assert.equal(next.backgroundMode, 'skybox');
  assert.equal(next.backgroundBrightness, 3.0);
  assert.equal(next.backgroundRotationDeg, 315);
  assert.equal(next.backgroundScale, 0.6);
  assert.equal(next.backgroundBlurriness, 1.0);
  assert.equal(next.backgroundExposure, 0.2);
  assert.equal(next.backgroundTone, 1.0);
  assert.equal(next.envLightingEnabled, false);
  assert.equal(next.envIntensity, 2.5);
  assert.equal(next.envRotationDeg, 45);
});

test('resolveActiveSkyboxAssetId handles time-of-day mapping and procedural fallback', () => {
  const settings = clampSkyboxSettings(DEFAULT_SKYBOX_SETTINGS, {
    backgroundMode: 'skybox',
    timeOfDayAssets: {
      morning: 'asset-morning',
      day: null,
      evening: 'asset-evening',
      night: null,
      midnight: 'asset-midnight',
      makai: 'asset-makai',
    },
  });

  assert.equal(resolveActiveSkyboxAssetId(settings, 'morning'), 'asset-morning');
  assert.equal(resolveActiveSkyboxAssetId(settings, 'day'), null); // falls back to procedural
  assert.equal(resolveActiveSkyboxAssetId(settings, 'evening'), 'asset-evening');
  assert.equal(resolveActiveSkyboxAssetId(settings, 'night'), null);
  // 魔界 always shows its own sky, even with an assignment (display only: the map is kept).
  assert.equal(resolveActiveSkyboxAssetId(settings, 'makai'), null);
  assert.equal(settings.timeOfDayAssets.makai, 'asset-makai');
  assert.equal(resolveActiveSkyboxAssetId(settings, 'midnight'), 'asset-midnight');

  const procedural = clampSkyboxSettings(settings, { backgroundMode: 'procedural' });
  assert.equal(resolveActiveSkyboxAssetId(procedural, 'morning'), null);

  const allSame = assignSkyboxToAllTimes('asset-all');
  assert.equal(allSame.day, 'asset-all');
  assert.equal(allSame.midnight, 'asset-all');
  assert.equal(allSame.makai, 'asset-all');
  assert.equal(resolveActiveSkyboxAssetId({ ...settings, timeOfDayAssets: allSame }, 'makai'), null);
  assert.equal(resolveActiveSkyboxAssetId({ ...settings, timeOfDayAssets: allSame }, 'night'), 'asset-all');

  const cleared = removeAssetFromTimeSlots(allSame, 'asset-all');
  assert.equal(cleared.morning, null);
  assert.equal(cleared.evening, null);
  assert.equal(cleared.makai, null);
});

test('older saved skybox settings without a 魔界 slot still load (makai = null)', () => {
  const olderSaved = {
    backgroundMode: 'skybox',
    timeOfDayAssets: { morning: 'a', day: 'b', evening: null, night: 'c', midnight: null },
  } as unknown as Partial<typeof DEFAULT_SKYBOX_SETTINGS>;
  const loaded = clampSkyboxSettings(DEFAULT_SKYBOX_SETTINGS, olderSaved);
  assert.equal(loaded.timeOfDayAssets.makai, null);
  assert.equal(loaded.timeOfDayAssets.night, 'c');
  assert.equal(resolveActiveSkyboxAssetId(loaded, 'makai'), null);
  assert.equal(resolveActiveSkyboxAssetId(loaded, 'night'), 'c');
});
