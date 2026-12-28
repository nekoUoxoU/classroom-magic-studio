import * as THREE from 'three';
import { createFlameMaskMaterial } from './candleFlameBuilder';

/**
 * Where the candle flames are on screen: (coverage, coverage x distance). Flames write no
 * depth, so effects that go by the depth of a pixel would treat them as the background.
 */
export class FlameMask {
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  private readonly scene = new THREE.Scene();
  private readonly savedClearColor = new THREE.Color();
  private flames: { source: THREE.Mesh; mask: THREE.Mesh }[] = [];

  constructor() {
    this.scene.matrixWorldAutoUpdate = false;
  }

  public get texture(): THREE.Texture {
    return this.target.texture;
  }

  /** The outer flame meshes. */
  public setFlames(flames: readonly THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[]): void {
    this.clearFlames();
    this.flames = flames.map((source) => {
      const mask = new THREE.Mesh(source.geometry, createFlameMaskMaterial(source.material));
      mask.frustumCulled = false; // the shader bends it
      this.scene.add(mask);
      return { source, mask };
    });
  }

  public setSize(width: number, height: number): void {
    this.target.setSize(width, height);
  }

  /** Call after the scene was drawn, so the flames' world matrices are up to date. */
  public render(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    for (const { source, mask } of this.flames) {
      mask.matrixWorld.copy(source.matrixWorld);
      mask.visible = true;
      for (let o: THREE.Object3D | null = source; o; o = o.parent) mask.visible &&= o.visible;
    }
    renderer.getClearColor(this.savedClearColor);
    const clearAlpha = renderer.getClearAlpha();
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scene, camera);
    renderer.setClearColor(this.savedClearColor, clearAlpha);
  }

  private clearFlames(): void {
    for (const { mask } of this.flames) (mask.material as THREE.Material).dispose();
    this.scene.clear();
    this.flames = [];
  }

  public dispose(): void {
    this.clearFlames();
    this.target.dispose();
  }
}
