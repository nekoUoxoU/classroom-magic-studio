import * as THREE from 'three';

/**
 * Shared poster textures, counted by use. Posters with the same key (kind + design + quality, or
 * the same picture + quality) share one texture and one material. When the last user goes the
 * texture is freed. After a texture reaches the GPU its canvas is shrunk to 1x1 so the browser
 * does not keep a second full-size copy; `rebuildAll` re-creates everything (e.g. after a lost
 * WebGL context).
 */
export interface PosterCanvas {
  canvas: HTMLCanvasElement;
}

interface Entry {
  refs: number;
  material: THREE.MeshStandardMaterial;
  texture: THREE.CanvasTexture | null;
  create: () => Promise<PosterCanvas>;
  /** Bumped on rebuild so a stale async result is dropped. */
  generation: number;
  disposed: boolean;
}

/** Plain paper shown until a texture is ready. */
const PLACEHOLDER_COLOR = 0xf3efe4;

export class PosterTextureCache {
  private readonly entries = new Map<string, Entry>();
  private readonly maxAnisotropy: number;
  private readonly onChange: () => void;

  constructor(maxAnisotropy: number, onChange: () => void) {
    this.maxAnisotropy = Math.min(8, Math.max(1, maxAnisotropy));
    this.onChange = onChange;
  }

  /** Material for `key`; the picture appears when `create` resolves. */
  acquire(key: string, create: () => Promise<PosterCanvas>): THREE.MeshStandardMaterial {
    let e = this.entries.get(key);
    if (!e) {
      const material = new THREE.MeshStandardMaterial({
        color: PLACEHOLDER_COLOR,
        roughness: 0.86,
        metalness: 0,
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });
      e = { refs: 0, material, texture: null, create, generation: 0, disposed: false };
      this.entries.set(key, e);
      this.load(e);
    }
    e.refs++;
    return e.material;
  }

  release(key: string): void {
    const e = this.entries.get(key);
    if (!e) return;
    e.refs--;
    if (e.refs > 0) return;
    e.disposed = true;
    e.texture?.dispose();
    e.material.dispose();
    this.entries.delete(key);
  }

  /** Re-create every texture (context restored, fonts arrived late). */
  rebuildAll(): void {
    for (const e of this.entries.values()) this.load(e);
  }

  /** Keys currently held (for tests and the debug overlay). */
  keys(): string[] {
    return [...this.entries.keys()];
  }

  dispose(): void {
    for (const e of this.entries.values()) {
      e.disposed = true;
      e.texture?.dispose();
      e.material.dispose();
    }
    this.entries.clear();
  }

  private load(e: Entry): void {
    const gen = ++e.generation;
    e.create().then(
      ({ canvas }) => {
        if (e.disposed || gen !== e.generation) return;
        const tex = new THREE.CanvasTexture(canvas);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = this.maxAnisotropy;
        tex.generateMipmaps = true;
        tex.minFilter = THREE.LinearMipmapLinearFilter;
        tex.magFilter = THREE.LinearFilter;
        // Free the full-size canvas once the picture is on the GPU.
        tex.onUpdate = () => {
          canvas.width = 1;
          canvas.height = 1;
          tex.onUpdate = null;
        };
        e.texture?.dispose();
        e.texture = tex;
        e.material.map = tex;
        e.material.color.set(0xffffff);
        e.material.needsUpdate = true;
        this.onChange();
      },
      () => {
        // Keep the plain paper; the creator already falls back where it can.
      },
    );
  }
}
