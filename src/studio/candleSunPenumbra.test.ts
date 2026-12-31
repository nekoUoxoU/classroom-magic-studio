import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  applyCandleSunPenumbra,
  CANDLE_PENUMBRA,
  candleSunPenumbraUniforms,
  syncCandleSunPenumbra,
} from '../three/candleSunPenumbra';

test('window shadows fade over a few centimetres of a candle', () => {
  assert.ok(CANDLE_PENUMBRA > 0.015 && CANDLE_PENUMBRA < 0.03);
  const sun = new THREE.DirectionalLight();
  sun.shadow.camera.top = 6;
  sun.shadow.camera.bottom = -6;
  syncCandleSunPenumbra(sun);
  assert.equal(candleSunPenumbraUniforms.uSunPenumbra.value, CANDLE_PENUMBRA / 12);
});

test('the soft edge reaches the shader and keeps what the wax already adds', () => {
  const material = new THREE.MeshPhysicalMaterial();
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = `// earlier change\n${shader.fragmentShader}`;
  };
  material.customProgramCacheKey = () => 'wax';
  applyCandleSunPenumbra(material);
  const shader = { uniforms: {}, vertexShader: '', fragmentShader: THREE.ShaderLib.physical.fragmentShader };
  material.onBeforeCompile(shader as never, null as never);
  assert.match(shader.fragmentShader, /^\/\/ earlier change/);
  // Defined once, used once
  assert.equal(shader.fragmentShader.split('candleSunShadow(').length - 1, 2);
  assert.ok('uSunPenumbra' in shader.uniforms);
  assert.equal(material.customProgramCacheKey(), 'wax|sun-penumbra');
});
