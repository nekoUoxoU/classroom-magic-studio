import { GTAOShader } from 'three/addons/shaders/GTAOShader.js';
import { withSmallPropReach } from '../three/smallPropAo';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  CURTAIN_AO_LAYER,
  installCurtainAoDeformation,
  registerCurtainAoNormalMaterial,
} from '../three/curtainAoNormalPass';

interface RenderCall {
  override: THREE.Material | null;
  visibleCurtains: string[];
  layerMask: number;
  autoClear: boolean;
  shadowAutoUpdate: boolean;
  background: unknown;
  target: unknown;
}

/** Minimal stand-in for WebGLRenderer: records what each render() call would draw. */
function makeRenderer(curtains: THREE.Mesh[], opts: { throwOnCurtainRender?: boolean } = {}) {
  let target: unknown = 'screen';
  const calls: RenderCall[] = [];
  const renderer = {
    autoClear: true,
    shadowMap: { autoUpdate: true },
    getRenderTarget: () => target,
    setRenderTarget: (t: unknown) => {
      target = t;
    },
    render(scene: THREE.Scene, camera: THREE.Camera) {
      calls.push({
        override: scene.overrideMaterial,
        visibleCurtains: curtains.filter((c) => c.visible).map((c) => c.name),
        layerMask: camera.layers.mask,
        autoClear: renderer.autoClear,
        shadowAutoUpdate: renderer.shadowMap.autoUpdate,
        background: scene.background,
        target,
      });
      if (opts.throwOnCurtainRender && camera.layers.mask === 1 << CURTAIN_AO_LAYER) {
        throw new Error('curtain render failed');
      }
    },
  };
  return { renderer: renderer as unknown as THREE.WebGLRenderer, calls, raw: renderer };
}

/** Same shape and call order as three's GTAOPass G-buffer step. */
class FakeGtaoPass {
  public normalMaterial = new THREE.MeshNormalMaterial();
  public normalRenderTarget = { name: 'gbuffer' } as unknown as THREE.WebGLRenderTarget;
  public overrideVisibilityCalls = 0;
  public failBaseRender = false;
  constructor(public scene: THREE.Scene, public camera: THREE.Camera) {}
  render(renderer: THREE.WebGLRenderer): void {
    this._overrideVisibility();
    this._renderOverride(renderer, this.normalMaterial, this.normalRenderTarget, 0x7777ff, 1);
    if (this.failBaseRender) throw new Error('gtao failed');
  }
  _overrideVisibility(): void {
    this.overrideVisibilityCalls++;
  }
  _renderOverride(
    renderer: THREE.WebGLRenderer,
    overrideMaterial: THREE.Material,
    renderTarget: THREE.WebGLRenderTarget,
    _clearColor?: number,
    _clearAlpha?: number,
  ): void {
    renderer.setRenderTarget(renderTarget);
    this.scene.overrideMaterial = overrideMaterial;
    renderer.render(this.scene, this.camera);
    this.scene.overrideMaterial = null;
  }
}

function makeScene(count: number) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x123456);
  const camera = new THREE.PerspectiveCamera();
  const group = new THREE.Group();
  scene.add(group);
  const aoMaterial = new THREE.MeshNormalMaterial();
  const curtains: THREE.Mesh[] = [];
  for (let i = 0; i < count; i++) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry());
    mesh.name = `curtain${i}`;
    registerCurtainAoNormalMaterial(mesh, aoMaterial);
    group.add(mesh);
    curtains.push(mesh);
  }
  const wall = new THREE.Mesh(new THREE.BufferGeometry());
  scene.add(wall);
  return { scene, camera, group, aoMaterial, curtains };
}

test('curtains leave the override render and are drawn deformed into the same G-buffer', () => {
  const { scene, camera, aoMaterial, curtains } = makeScene(3);
  const pass = new FakeGtaoPass(scene, camera);
  installCurtainAoDeformation(pass);
  const { renderer, calls, raw } = makeRenderer(curtains);

  pass.render(renderer);

  assert.equal(calls.length, 2);
  // 1) The pass's own override render (MeshNormalMaterial) without curtains
  assert.equal(calls[0].override, pass.normalMaterial);
  assert.deepEqual(calls[0].visibleCurtains, []);
  // 2) Curtains only, with their wind-aware material, into the same target, no clear, no shadow pass
  assert.equal(calls[1].override, aoMaterial);
  assert.deepEqual(calls[1].visibleCurtains, ['curtain0', 'curtain1', 'curtain2']);
  assert.equal(calls[1].layerMask, 1 << CURTAIN_AO_LAYER);
  assert.equal(calls[1].target, pass.normalRenderTarget);
  assert.equal(calls[1].autoClear, false);
  assert.equal(calls[1].shadowAutoUpdate, false);
  assert.equal(calls[1].background, null);
  assert.equal(pass.overrideVisibilityCalls, 1, 'the pass own visibility filter still runs');

  // Everything restored afterwards
  assert.ok(curtains.every((c) => c.visible));
  assert.equal(scene.overrideMaterial, null);
  assert.ok(scene.background instanceof THREE.Color);
  assert.equal(camera.layers.mask, 1);
  assert.equal(raw.autoClear, true);
  assert.equal(raw.shadowMap.autoUpdate, true);
});

test('state is restored when the curtain render throws', () => {
  const { scene, camera, curtains } = makeScene(2);
  const pass = new FakeGtaoPass(scene, camera);
  installCurtainAoDeformation(pass);
  const { renderer, raw } = makeRenderer(curtains, { throwOnCurtainRender: true });
  raw.setRenderTarget('before');
  scene.overrideMaterial = null;

  assert.throws(() => pass.render(renderer), /curtain render failed/);
  assert.ok(curtains.every((c) => c.visible));
  assert.equal(scene.overrideMaterial, null);
  assert.ok(scene.background instanceof THREE.Color);
  assert.equal(camera.layers.mask, 1);
  assert.equal(raw.autoClear, true);
  assert.equal(raw.shadowMap.autoUpdate, true);
  assert.equal(raw.getRenderTarget(), pass.normalRenderTarget, 'target the pass itself had set');
});

test('curtains come back visible when the rest of the AO pass throws', () => {
  const { scene, camera, curtains } = makeScene(2);
  const pass = new FakeGtaoPass(scene, camera);
  pass.failBaseRender = true;
  installCurtainAoDeformation(pass);
  const { renderer } = makeRenderer(curtains);
  assert.throws(() => pass.render(renderer), /gtao failed/);
  assert.ok(curtains.every((c) => c.visible));
  // Next frame works normally
  pass.failBaseRender = false;
  const second = makeRenderer(curtains);
  pass.render(second.renderer);
  assert.deepEqual(second.calls[1].visibleCurtains, ['curtain0', 'curtain1']);
});

test('hidden curtains (curtains off) are not drawn and stay hidden', () => {
  const { scene, camera, group, curtains } = makeScene(2);
  group.visible = false;
  const pass = new FakeGtaoPass(scene, camera);
  installCurtainAoDeformation(pass);
  const { renderer, calls } = makeRenderer(curtains);
  pass.render(renderer);
  assert.equal(calls.length, 1, 'no extra curtain render');
  assert.equal(group.visible, false);
  assert.ok(curtains.every((c) => c.visible), 'own visibility untouched');
});

test('rebuilt curtains (new count) are picked up on the next frame; install is idempotent', () => {
  const { scene, camera, group, aoMaterial, curtains } = makeScene(2);
  const pass = new FakeGtaoPass(scene, camera);
  installCurtainAoDeformation(pass);
  installCurtainAoDeformation(pass);

  for (const c of curtains) group.remove(c);
  const rebuilt: THREE.Mesh[] = [];
  for (let i = 0; i < 12; i++) {
    const mesh = new THREE.Mesh(new THREE.BufferGeometry());
    mesh.name = `new${i}`;
    registerCurtainAoNormalMaterial(mesh, aoMaterial);
    group.add(mesh);
    rebuilt.push(mesh);
  }
  const { renderer, calls } = makeRenderer(rebuilt);
  pass.render(renderer);
  assert.ok(curtains.every((c) => c.visible), 'removed panels are not touched');
  assert.equal(calls.length, 2, 'wrapped once only');
  assert.equal(calls[1].visibleCurtains.length, 12);
  assert.ok(calls[1].visibleCurtains.every((n) => n.startsWith('new')));
});

test('passes without the GTAO internals are left untouched', () => {
  const other = { render: () => undefined };
  installCurtainAoDeformation(other);
  assert.equal(Object.keys(other).length, 1);
});

test('small props reach only nearby surfaces in the GTAO shader', () => {
  const patched = withSmallPropReach(GTAOShader.fragmentShader);
  assert.equal(patched.match(/propReach\(sampleSceneUvDepth/g)?.length, 2);
  assert.ok(patched.indexOf('float propReach') < patched.indexOf('void main() {'));
});
