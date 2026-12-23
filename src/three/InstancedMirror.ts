import * as THREE from 'three';

/** Layer the mirrored meshes live on: no camera draws it, only raycasts look at it. */
export const MIRRORED_LAYER = 29;

interface Batch {
  mesh: THREE.InstancedMesh;
  sources: THREE.Mesh[];
  /** Visible sources (inside the view or not): what the sun shadow map draws. */
  shownCount: number;
}

const _view = new THREE.Matrix4();
const _frustum = new THREE.Frustum();
const _sphere = new THREE.Sphere();

/**
 * Draws many copies of the same parts (the students' desks and chairs) with one draw call per
 * part. The original meshes stay in the scene graph and stay the only thing the rest of the
 * app works with (moving, hiding, replacing by a loaded model); they are just not drawn
 * themselves. Every frame their world matrices and visibility are copied to the instances.
 *
 * Like three.js does for separate meshes, parts outside the view are left out of the picture
 * but still cast shadows: the instances in view come first, and `count` covers only those,
 * except while the shadow map is drawn.
 */
export class InstancedMirror {
  public readonly root = new THREE.Group();
  private batches: Batch[] = [];
  private dirty = true;

  /** `getRoots` lists the objects whose meshes are mirrored (read again after `invalidate`). */
  constructor(private readonly getRoots: () => THREE.Object3D[]) {
    this.root.name = 'InstancedMirror';
    this.root.matrixAutoUpdate = false;
  }

  /** Call when meshes were added to or removed from the mirrored objects. */
  public invalidate(): void {
    this.dirty = true;
  }

  /** Copies the current state of the originals. World matrices must be up to date. */
  public update(camera: THREE.Camera): void {
    if (this.dirty) this.rebuild();
    _view.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    _frustum.setFromProjectionMatrix(_view, camera.coordinateSystem, camera.reversedDepth);
    for (const batch of this.batches) this.updateBatch(batch);
  }

  public dispose(): void {
    this.clear();
  }

  private updateBatch(batch: Batch): void {
    const { mesh, sources } = batch;
    const target = mesh.instanceMatrix.array as Float32Array;
    const sphere = mesh.geometry.boundingSphere as THREE.Sphere;
    let changed = false;
    const write = (source: THREE.Mesh, index: number): void => {
      const e = source.matrixWorld.elements;
      const o = index * 16;
      for (let i = 0; i < 16; i++) {
        const v = Math.fround(e[i]);
        if (target[o + i] !== v) {
          target[o + i] = v;
          changed = true;
        }
      }
    };

    let inView = 0;
    _outside.length = 0;
    for (const source of sources) {
      if (!isShown(source)) continue;
      _sphere.copy(sphere).applyMatrix4(source.matrixWorld);
      if (_frustum.intersectsSphere(_sphere)) write(source, inView++);
      else _outside.push(source);
    }
    let shown = inView;
    for (const source of _outside) write(source, shown++);

    mesh.count = inView;
    batch.shownCount = shown;
    mesh.visible = shown > 0;
    if (changed) mesh.instanceMatrix.needsUpdate = true;
  }

  private rebuild(): void {
    this.clear();
    this.dirty = false;
    const groups = new Map<string, THREE.Mesh[]>();
    for (const root of this.getRoots()) {
      root.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!canMirror(mesh)) return;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const key = [
          mesh.geometry.uuid,
          Array.isArray(mesh.material),
          ...mats.map((m) => m.uuid),
          mesh.castShadow,
          mesh.receiveShadow,
        ].join('|');
        const list = groups.get(key);
        if (list) list.push(mesh);
        else groups.set(key, [mesh]);
      });
    }

    for (const sources of groups.values()) {
      if (sources.length < 2) continue;
      const first = sources[0];
      if (first.geometry.boundingSphere === null) first.geometry.computeBoundingSphere();
      const mesh = new THREE.InstancedMesh(first.geometry, first.material, sources.length);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.castShadow = first.castShadow;
      mesh.receiveShadow = first.receiveShadow;
      // Parts are culled one by one in updateBatch.
      mesh.frustumCulled = false;
      // Drawn together before the single meshes sharing a material, so three.js does not
      // switch between the two shader variants again and again.
      mesh.renderOrder = -1;
      mesh.matrixAutoUpdate = false;
      mesh.raycast = () => {};
      const batch: Batch = { mesh, sources, shownCount: 0 };
      let viewCount = 0;
      mesh.onBeforeShadow = () => {
        viewCount = mesh.count;
        mesh.count = batch.shownCount;
      };
      mesh.onAfterShadow = () => {
        mesh.count = viewCount;
      };
      for (const s of sources) s.layers.set(MIRRORED_LAYER);
      this.batches.push(batch);
      this.root.add(mesh);
    }
  }

  private clear(): void {
    for (const { mesh, sources } of this.batches) {
      for (const s of sources) s.layers.set(0);
      this.root.remove(mesh);
      mesh.dispose(); // instance data only; geometry and material belong to the originals
    }
    this.batches = [];
  }
}

const _outside: THREE.Mesh[] = [];

function isShown(object: THREE.Object3D): boolean {
  for (let o: THREE.Object3D | null = object; o; o = o.parent) {
    if (!o.visible) return false;
  }
  return true;
}

/** Plain opaque meshes only: see-through ones must keep being sorted one by one. */
function canMirror(mesh: THREE.Mesh): boolean {
  if (!mesh.isMesh) return false;
  const any = mesh as THREE.Mesh & { isSkinnedMesh?: boolean; isInstancedMesh?: boolean; isBatchedMesh?: boolean };
  if (any.isSkinnedMesh || any.isInstancedMesh || any.isBatchedMesh) return false;
  if (mesh.morphTargetInfluences?.length || mesh.customDepthMaterial) return false;
  if (mesh.renderOrder !== 0 || mesh.userData.excludeFromAO === true) return false;
  if (mesh.matrixWorld.determinant() <= 0) return false; // mirrored: other face winding
  const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
  return mats.every((m) => m && !m.transparent && !(m as THREE.MeshPhysicalMaterial).transmission);
}
