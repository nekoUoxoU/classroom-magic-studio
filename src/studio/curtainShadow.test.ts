import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CURTAIN_MAX_PANELS,
  buildCurtainPanelMesh,
  createCurtainMaterials,
  getCurtainPanelSeed,
} from '../three/curtainRig';
import { CURTAIN_AO_LAYER, getCurtainAoNormalMaterial } from '../three/curtainAoNormalPass';
import type { TextureBundle } from '../three/textures';
import { CURTAIN_COUNT_MAX } from './curtainLayout';

// Material construction only reads the curtain maps; null maps are fine for shader inspection
const fakeTextures = {
  curtainMap: null,
  curtainNormalMap: null,
  curtainRoughnessMap: null,
} as unknown as TextureBundle;

type CompileArg = Parameters<THREE.Material['onBeforeCompile']>[0];

function compile(material: THREE.Material, lib: { vertexShader: string; fragmentShader: string }) {
  const shader = {
    vertexShader: lib.vertexShader,
    fragmentShader: lib.fragmentShader,
    uniforms: {} as Record<string, THREE.IUniform>,
  };
  material.onBeforeCompile(shader as unknown as CompileArg, {} as THREE.WebGLRenderer);
  return shader;
}

test('shadow (depth) pass applies the same wind deformation as the visible cloth, same frame', () => {
  const mats = createCurtainMaterials(fakeTextures);
  const visible = compile(mats.material, THREE.ShaderLib.physical);
  const depth = compile(mats.depthMaterial, THREE.ShaderLib.depth);

  for (const shader of [visible, depth]) {
    assert.match(shader.vertexShader, /vec3 evalCurtainWindOffset\(/);
    assert.match(shader.vertexShader, /evalCurtainWindOffset\(position, aCurtainPin, aCurtainPanelMeta/);
    assert.match(shader.vertexShader, new RegExp(`uPanelWindWeights\\[${CURTAIN_COUNT_MAX}\\]`));
  }
  // The depth pass adds the offset to `transformed`, so the shadow-map silhouette moves with the cloth
  assert.match(depth.vertexShader, /transformed \+= evalCurtainWindOffset/);

  // Both passes read the very same uniform objects: one update per frame drives cloth and shadow
  const keys = [
    'uWindActive',
    'uWindTime',
    'uWindStrength',
    'uWindDirRad',
    'uCurtainWidthScale',
    'uPanelWindWeights',
  ] as const;
  for (const key of keys) {
    assert.equal(visible.uniforms[key], mats.windUniforms[key], `visible ${key}`);
    assert.equal(depth.uniforms[key], mats.windUniforms[key], `depth ${key}`);
  }
  assert.equal(mats.windUniforms.uPanelWindWeights.value.length, CURTAIN_MAX_PANELS);
});

test('every built panel, at any width, casts its shadow through the wind-aware depth material', () => {
  const mats = createCurtainMaterials(fakeTextures);
  for (const [slot, width] of [
    [0, 1.18],
    [9, 1.6],
    [11, 0.6],
  ] as const) {
    const { panelMesh, geometry, hookXs } = buildCurtainPanelMesh(slot, fakeTextures, true, mats, width);
    assert.equal(panelMesh.customDepthMaterial, mats.depthMaterial);
    assert.equal(panelMesh.castShadow, true);

    const meta = geometry.getAttribute('aCurtainPanelMeta');
    assert.equal(meta.itemSize, 3);
    assert.equal(meta.getX(0), slot);
    assert.ok(Math.abs(meta.getY(0) - getCurtainPanelSeed(slot)) < 1e-6);
    assert.ok(Math.abs(meta.getZ(0) - width) < 1e-6);

    geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const builtWidth = box.max.x - box.min.x;
    const builtHeight = box.max.y - box.min.y;
    assert.ok(Math.abs(builtWidth - width) < width * 0.12, `width ${builtWidth} vs ${width}`);
    assert.ok(Math.abs(builtHeight - 1.85) < 0.1, `height stays ~1.85m: ${builtHeight}`);
    assert.ok(hookXs.length >= 4);
    geometry.dispose();
  }
});

test('extra panels get distinct deterministic seeds; the original six are unchanged', () => {
  assert.deepEqual(
    [0, 1, 2, 3, 4, 5].map(getCurtainPanelSeed),
    [1.15, 2.42, 3.78, 5.14, 6.47, 7.83],
  );
  const seeds = Array.from({ length: CURTAIN_COUNT_MAX }, (_, i) => getCurtainPanelSeed(i));
  assert.equal(new Set(seeds.map((s) => s.toFixed(3))).size, CURTAIN_COUNT_MAX);
  assert.equal(getCurtainPanelSeed(8), getCurtainPanelSeed(8));
});

test('AO normal pass material shares the cloth wind code, normal bending and uniforms', () => {
  const mats = createCurtainMaterials(fakeTextures);
  const visible = compile(mats.material, THREE.ShaderLib.physical);
  const ao = compile(mats.aoNormalMaterial, THREE.ShaderLib.normal);

  assert.match(ao.vertexShader, /vec3 evalCurtainWindOffset\(/);
  assert.match(ao.vertexShader, /transformed \+= curtainWindDelta/);
  assert.match(ao.vertexShader, /objectNormal = normalize\(objectNormal \+ vec3\(-sx, -sy, 0\.0\)/);
  // Same wind definition and the same normal-bending block as the visible cloth (not a copy)
  const windBlock = (src: string) => {
    const start = src.indexOf('float curtainCoupling = 0.0;');
    return src.slice(start, src.indexOf('objectNormal = normalize(', start));
  };
  assert.ok(windBlock(ao.vertexShader).length > 200);
  assert.ok(visible.vertexShader.includes(windBlock(ao.vertexShader).trim()));
  const common = (src: string) => src.slice(src.indexOf('attribute float aCurtainPin;'), src.indexOf('void main() {'));
  assert.ok(visible.vertexShader.includes(common(ao.vertexShader).trim()));

  for (const key of ['uWindActive', 'uWindTime', 'uWindStrength', 'uWindDirRad', 'uCurtainWidthScale', 'uPanelWindWeights'] as const) {
    assert.equal(ao.uniforms[key], mats.windUniforms[key], `ao ${key}`);
  }
});

test('every built panel is registered for the wind-aware AO normal pass', () => {
  const mats = createCurtainMaterials(fakeTextures);
  for (const [slot, width] of [[0, 1.18], [11, 2.0]] as const) {
    const { panelMesh, geometry } = buildCurtainPanelMesh(slot, fakeTextures, true, mats, width);
    assert.equal(getCurtainAoNormalMaterial(panelMesh), mats.aoNormalMaterial);
    assert.ok(panelMesh.layers.isEnabled(CURTAIN_AO_LAYER));
    assert.ok(panelMesh.layers.isEnabled(0), 'still drawn by the normal camera / shadow passes');
    geometry.dispose();
  }
});
