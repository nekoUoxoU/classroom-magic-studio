import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {
  applyMagicBurnPalette,
  attachMagicBurnShader,
  createMagicBurnShaderUniforms,
} from '../three/RitualPaperRig';
import { clampMagicSettings } from './magic';
import {
  MAGIC_BURN_COLOR_DEFAULT,
  MAGIC_BURN_COLOR_IDS,
  MAGIC_BURN_PALETTES,
  resolveMagicBurnColorId,
  resolveMagicBurnPalette,
  rgbLuminance,
} from './magicBurnPalette';
import { DEFAULT_STUDIO_STATE } from './presets';

test('default burn colour is red-orange = the original hard-coded colours, exactly', () => {
  assert.equal(MAGIC_BURN_COLOR_DEFAULT, 'redOrange');
  assert.equal(DEFAULT_STUDIO_STATE.magic.burnColor, 'redOrange');
  const p = MAGIC_BURN_PALETTES.redOrange;
  assert.deepEqual(p.char, [0.09, 0.04, 0.02]);
  assert.deepEqual(p.trail, [0.18, 0.07, 0.025]);
  assert.deepEqual(p.crest, [0.96, 0.44, 0.1]);
  assert.deepEqual(p.deep, [0.95, 0.18, 0.02]);
  assert.deepEqual(p.mid, [1.0, 0.54, 0.1]);
  assert.deepEqual(p.core, [1.0, 0.88, 0.52]);
  // Fresh uniforms start with the original colours
  const u = createMagicBurnShaderUniforms();
  assert.deepEqual(u.uBurnFireDeep.value.toArray(), [0.95, 0.18, 0.02]);
  assert.deepEqual(u.uBurnCharColor.value.toArray(), [0.09, 0.04, 0.02]);
});

test('six colours, every palette about as bright as the original (no blown-out / dull colour)', () => {
  assert.deepEqual([...MAGIC_BURN_COLOR_IDS], ['redOrange', 'crimson', 'orange', 'blue', 'green', 'purple']);
  const ref = MAGIC_BURN_PALETTES.redOrange;
  for (const id of MAGIC_BURN_COLOR_IDS) {
    if (id === 'crimson') continue; // intentionally darker, checked below
    const p = MAGIC_BURN_PALETTES[id];
    const midRatio = rgbLuminance(p.mid) / rgbLuminance(ref.mid);
    const coreRatio = rgbLuminance(p.core) / rgbLuminance(ref.core);
    assert.ok(midRatio > 0.85 && midRatio < 1.15, `${id} mid ${midRatio}`);
    assert.ok(coreRatio > 0.85 && coreRatio < 1.15, `${id} core ${coreRatio}`);
    // Gradation kept: core brighter than mid brighter than deep; char stays dark
    assert.ok(rgbLuminance(p.core) > rgbLuminance(p.mid));
    assert.ok(rgbLuminance(p.mid) > rgbLuminance(p.deep));
    assert.ok(rgbLuminance(p.char) < 0.08);
  }
});

test('crimson is redder and darker than red-orange, with a core that cannot blow out', () => {
  const c = MAGIC_BURN_PALETTES.crimson;
  const r = MAGIC_BURN_PALETTES.redOrange;
  for (const k of ['crest', 'deep', 'mid', 'core'] as const) {
    assert.ok(rgbLuminance(c[k]) < rgbLuminance(r[k]) * 0.8, `${k} darker`);
    // redder: green share of the red channel is lower
    assert.ok(c[k][1] / c[k][0] < r[k][1] / r[k][0], `${k} redder`);
  }
  assert.ok(rgbLuminance(c.core) < 0.7, 'core stays well below white');
  assert.ok(rgbLuminance(c.core) > rgbLuminance(c.mid));
  assert.ok(rgbLuminance(c.mid) > rgbLuminance(c.deep));
  assert.ok(rgbLuminance(c.char) < 0.08);
});

test('colour applies to both appear and disappear; unknown values use the original', () => {
  assert.equal(resolveMagicBurnPalette('blue', 'appear'), MAGIC_BURN_PALETTES.blue);
  assert.equal(resolveMagicBurnPalette('blue', 'disappear'), MAGIC_BURN_PALETTES.blue);
  assert.equal(resolveMagicBurnPalette('crimson', 'disappear'), MAGIC_BURN_PALETTES.crimson);
  assert.equal(resolveMagicBurnColorId(undefined), 'redOrange');
  assert.equal(resolveMagicBurnColorId('pink'), 'redOrange');
  const s = clampMagicSettings(DEFAULT_STUDIO_STATE.magic, { burnColor: 'green' });
  assert.equal(s.burnColor, 'green');
  const legacy = { ...DEFAULT_STUDIO_STATE.magic } as Record<string, unknown>;
  delete legacy.burnColor;
  delete legacy.spinOnAppear;
  const migrated = clampMagicSettings(legacy as never, {});
  assert.equal(migrated.burnColor, 'redOrange');
  assert.equal(migrated.spinOnAppear, true);
});

test('shader: burn colours come from the palette uniforms, no hard-coded fire colours left', () => {
  const uniforms = createMagicBurnShaderUniforms();
  const material = new THREE.MeshStandardMaterial();
  attachMagicBurnShader(material, uniforms);
  const shader = {
    vertexShader: THREE.ShaderLib.standard.vertexShader,
    fragmentShader: THREE.ShaderLib.standard.fragmentShader,
    uniforms: {} as Record<string, THREE.IUniform>,
  };
  material.onBeforeCompile(shader as never, {} as THREE.WebGLRenderer);
  const fs = shader.fragmentShader;
  for (const name of ['uBurnCharColor', 'uBurnTrailColor', 'uBurnCrestColor', 'uBurnFireDeep', 'uBurnFireMid', 'uBurnFireCore']) {
    assert.ok(fs.includes(`uniform vec3 ${name};`), name);
    assert.equal(shader.uniforms[name], (uniforms as unknown as Record<string, THREE.IUniform>)[name]);
  }
  assert.ok(!fs.includes('vec3(0.95, 0.18, 0.02)'));
  assert.ok(!fs.includes('vec3(1.0, 0.88, 0.52)'));
  applyMagicBurnPalette(uniforms, MAGIC_BURN_PALETTES.purple);
  assert.deepEqual(uniforms.uBurnFireMid.value.toArray(), [0.8, 0.4, 1.0]);
});
