import * as THREE from 'three';

/**
 * Wind-deformed curtains in the GTAO G-buffer.
 *
 * GTAOPass renders its depth/normal buffer with `scene.overrideMaterial = MeshNormalMaterial`,
 * which drops the curtains' vertex wind displacement: AO then darkens the curtains' rest
 * silhouette while the visible cloth billows elsewhere. This module hides the registered curtain
 * meshes from that override render and draws them again, into the same buffer, with a normal
 * material that shares the cloth's wind code and uniforms (see curtainRig.ts).
 *
 * It wraps an existing GTAOPass instance instead of changing its class, so local GTAO changes in
 * PostProcessPipeline.ts keep working: whatever the pass's own methods do runs first and unchanged.
 */

/** Camera layer used only while drawing the deformed curtains into the AO buffer. */
export const CURTAIN_AO_LAYER = 30;

const curtainAoMaterials = new WeakMap<THREE.Object3D, THREE.Material>();

/** Marks a curtain mesh so the AO normal pass draws it with `material` (its wind-aware normals). */
export function registerCurtainAoNormalMaterial(mesh: THREE.Mesh, material: THREE.Material): void {
  curtainAoMaterials.set(mesh, material);
  mesh.layers.enable(CURTAIN_AO_LAYER);
}

export function unregisterCurtainAoNormalMaterial(mesh: THREE.Mesh): void {
  curtainAoMaterials.delete(mesh);
  mesh.layers.disable(CURTAIN_AO_LAYER);
}

export function getCurtainAoNormalMaterial(object: THREE.Object3D): THREE.Material | undefined {
  return curtainAoMaterials.get(object);
}

function isEffectivelyVisible(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) {
    if (!o.visible) return false;
  }
  return true;
}

/**
 * Draws `curtains` into `renderTarget` (no clear, depth-tested against what is already there),
 * each with its registered AO normal material. Every renderer/scene/camera/object state it changes
 * is restored in `finally`, also when rendering throws.
 */
export function renderDeformedCurtainNormals(
  renderer: THREE.WebGLRenderer,
  camera: THREE.Camera,
  renderTarget: THREE.WebGLRenderTarget | null,
  curtains: readonly THREE.Object3D[],
): void {
  const byMaterial = new Map<THREE.Material, THREE.Object3D[]>();
  for (const mesh of curtains) {
    const material = curtainAoMaterials.get(mesh);
    if (!material) continue;
    const list = byMaterial.get(material);
    if (list) list.push(mesh);
    else byMaterial.set(material, [mesh]);
  }
  if (byMaterial.size === 0) return;

  const prevTarget = renderer.getRenderTarget();
  const prevAutoClear = renderer.autoClear;
  const prevShadowAutoUpdate = renderer.shadowMap.autoUpdate;
  // Holds only the meshes to draw (without re-parenting them), so the rest of the classroom is
  // not walked through again for every material.
  const stage = new THREE.Scene();
  stage.matrixWorldAutoUpdate = false;
  const prevLayerMask = camera.layers.mask;
  const shown: THREE.Object3D[] = [];
  try {
    renderer.setRenderTarget(renderTarget);
    renderer.autoClear = false;
    // The sun shadow map was already rendered for this frame
    renderer.shadowMap.autoUpdate = false;
    camera.layers.set(CURTAIN_AO_LAYER);

    for (const [material, meshes] of byMaterial) {
      for (const mesh of meshes) {
        if (!mesh.visible) {
          mesh.visible = true;
          shown.push(mesh);
        }
      }
      stage.children = meshes;
      stage.overrideMaterial = material;
      renderer.render(stage, camera);
      for (const mesh of shown) mesh.visible = false;
      shown.length = 0;
    }
  } finally {
    for (const mesh of shown) mesh.visible = false;
    camera.layers.mask = prevLayerMask;
    renderer.shadowMap.autoUpdate = prevShadowAutoUpdate;
    renderer.autoClear = prevAutoClear;
    renderer.setRenderTarget(prevTarget);
  }
}

/** The GTAOPass members this hook relies on (present in three r187 GTAOPass). */
interface GtaoPassInternals {
  scene: THREE.Scene;
  camera: THREE.Camera;
  normalMaterial: THREE.Material;
  normalRenderTarget?: THREE.WebGLRenderTarget;
  render: (...args: unknown[]) => void;
  _overrideVisibility: () => void;
  _renderOverride: (
    renderer: THREE.WebGLRenderer,
    overrideMaterial: THREE.Material,
    renderTarget: THREE.WebGLRenderTarget | null,
    clearColor?: unknown,
    clearAlpha?: unknown,
  ) => void;
  __curtainAoInstalled?: boolean;
}

/**
 * Makes `pass` (a GTAOPass) draw registered curtains with their wind-deformed shape. Safe to call
 * once per pass; does nothing for passes without the expected members (e.g. a different AO setup).
 * Curtains are looked up every frame, so panels rebuilt for a new count/width are picked up.
 */
export function installCurtainAoDeformation(pass: object): void {
  const p = pass as Partial<GtaoPassInternals>;
  if (
    p.__curtainAoInstalled ||
    typeof p.render !== 'function' ||
    typeof p._overrideVisibility !== 'function' ||
    typeof p._renderOverride !== 'function'
  ) {
    return;
  }
  const gtao = p as GtaoPassInternals;
  gtao.__curtainAoInstalled = true;

  const baseRender = gtao.render;
  const baseOverrideVisibility = gtao._overrideVisibility;
  const baseRenderOverride = gtao._renderOverride;
  const hiddenCurtains: THREE.Object3D[] = [];

  const restoreCurtains = (): void => {
    for (const mesh of hiddenCurtains) mesh.visible = true;
    hiddenCurtains.length = 0;
  };

  gtao._overrideVisibility = function (this: GtaoPassInternals): void {
    baseOverrideVisibility.call(this);
    // Curtains still visible after the pass's own filtering: keep them out of the override render
    this.scene.traverse((obj) => {
      if (obj.visible && curtainAoMaterials.has(obj) && isEffectivelyVisible(obj)) {
        obj.visible = false;
        hiddenCurtains.push(obj);
      }
    });
  };

  gtao._renderOverride = function (this: GtaoPassInternals, renderer, overrideMaterial, renderTarget, clearColor, clearAlpha): void {
    baseRenderOverride.call(this, renderer, overrideMaterial, renderTarget, clearColor, clearAlpha);
    if (overrideMaterial === this.normalMaterial && hiddenCurtains.length > 0) {
      renderDeformedCurtainNormals(renderer, this.camera, renderTarget, hiddenCurtains);
    }
  };

  gtao.render = function (this: GtaoPassInternals, ...args: unknown[]): void {
    try {
      baseRender.apply(this, args);
    } finally {
      // Hidden curtains always come back, even if the AO render threw part-way
      restoreCurtains();
    }
  };
}
