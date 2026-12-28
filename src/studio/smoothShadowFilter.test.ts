import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { SHADOW_PATTERN_CELL, installSmoothShadowFilter } from '../three/smoothShadowFilter';

test('the noisy shadow lookups of three.js are replaced, once', () => {
  const original = THREE.ShaderChunk.shadowmap_pars_fragment;
  assert.match(original, /vogelDiskSample\( 4, 5, phi \)/);
  installSmoothShadowFilter();
  const patched = THREE.ShaderChunk.shadowmap_pars_fragment;
  assert.match(patched, /shadow = smoothShadow\( shadowMap, shadowMapSize, shadowCoord\.xyz, shadowRadius \);/);
  assert.equal(patched.match(/float smoothShadow\(/g)?.length, 1);
  assert.doesNotMatch(patched, /vogelDiskSample\( 4, 5, phi \)/);
  installSmoothShadowFilter();
  assert.equal(THREE.ShaderChunk.shadowmap_pars_fragment, patched);
});

test('the filter weights average one whole pattern cell, wherever a pixel falls', () => {
  // Weights of the 5 texels touched along one axis for a fraction f (see shadowCellAverage)
  const pattern = [3, 0, 7, 1]; // any pattern repeating every 4 texels
  const mean = pattern.reduce((a, b) => a + b) / SHADOW_PATTERN_CELL;
  for (const f of [0, 0.2, 0.5, 0.93]) {
    const weights = [1 - f, 1, 1, 1, f];
    const value = weights.reduce((sum, w, i) => sum + w * pattern[i % 4], 0) / 4;
    assert.ok(Math.abs(value - mean) < 1e-9);
  }
});
