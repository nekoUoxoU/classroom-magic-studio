import * as THREE from 'three';
import { POSTER_KINDS, type PosterTextureTier } from '../studio/posters/catalog';
import { POSTER_SURFACES, posterWorldPlacement } from '../studio/posters/layout';
import { placedPosterRect, placedPosterSize } from '../studio/posters/settings';
import type {
  PlacedPoster,
  PosterPinStyle,
  PosterSettings,
  PosterSurfaceId,
  SchoolPropsSettings,
} from '../studio/types';
import { PosterTextureCache } from './posterTextures/PosterTextureCache';
import {
  createDrawnPosterCanvas,
  createImagePosterCanvas,
  drawnPosterKey,
  imagePosterKey,
} from './posterTextures/posterCanvases';

interface PosterEntry {
  group: THREE.Group;
  textureKey: string;
  signature: string;
}

const PIN_COLORS: Record<Exclude<PosterPinStyle, 'tape'>, number> = {
  pushpinRed: 0xc93b32,
  pushpinBlue: 0x2f6cb5,
  pushpinYellow: 0xdca530,
  pushpinGreen: 0x358756,
  magnet: 0x3564a6,
};

/**
 * Posters added from the UI. Each poster is a flat sheet (receives shadows, casts none) plus
 * pins / magnets / tape. Sheets share textures through PosterTextureCache.
 */
export class PosterRig {
  readonly root = new THREE.Group();
  private readonly cache: PosterTextureCache;
  private readonly entries = new Map<string, PosterEntry>();
  private readonly sheetGeo = new THREE.PlaneGeometry(1, 1);
  private readonly pinHeadGeo = new THREE.CylinderGeometry(0.0055, 0.0045, 0.009, 10);
  private readonly magnetGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.0065, 14);
  private readonly tapeGeo = new THREE.PlaneGeometry(0.07, 0.024);
  private readonly pinMats = new Map<PosterPinStyle, THREE.MeshStandardMaterial>();
  private readonly tapeMat = new THREE.MeshStandardMaterial({
    color: 0xf2ead2,
    roughness: 0.6,
    transparent: true,
    opacity: 0.72,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -4,
  });
  private tier: PosterTextureTier = 'high';

  constructor(maxAnisotropy: number, onTextureReady: () => void) {
    this.root.name = 'PosterRig';
    this.cache = new PosterTextureCache(maxAnisotropy, onTextureReady);
    for (const [k, c] of Object.entries(PIN_COLORS)) {
      this.pinMats.set(
        k as PosterPinStyle,
        new THREE.MeshStandardMaterial({ color: c, roughness: k === 'magnet' ? 0.32 : 0.36, metalness: k === 'magnet' ? 0.15 : 0 }),
      );
    }
  }

  /** Bring the 3D posters in line with the settings (only changed posters are rebuilt). */
  sync(settings: PosterSettings, tier: PosterTextureTier, sp: SchoolPropsSettings): void {
    const tierChanged = tier !== this.tier;
    this.tier = tier;
    const surfaceShown: Record<PosterSurfaceId, boolean> = {
      corridorBoard: sp.showCorridorBulletinBoard !== false,
      rearBoard: sp.showRearBulletinBoard,
      frontLeftBoard: sp.showBulletinBoards,
      frontRightBoard: sp.showBulletinBoards,
      rearWallLeft: true,
      rearAboveShelf: true,
    };

    const seen = new Set<string>();
    // Later posters on a surface lie on top of earlier ones.
    const layer = new Map<PosterSurfaceId, number>();
    for (const item of settings.items) {
      seen.add(item.id);
      const idx = layer.get(item.surface) ?? 0;
      layer.set(item.surface, idx + 1);
      const signature = `${JSON.stringify(item)}|${idx}|${tier}`;
      let entry = this.entries.get(item.id);
      if (!entry || entry.signature !== signature || tierChanged) {
        if (entry) this.removeEntry(item.id);
        entry = this.buildEntry(item, idx, signature);
        this.entries.set(item.id, entry);
      }
      entry.group.visible = item.visible && surfaceShown[item.surface];
    }
    for (const id of [...this.entries.keys()]) if (!seen.has(id)) this.removeEntry(id);
  }

  /** Re-create all textures (after a lost WebGL context). */
  rebuildTextures(): void {
    this.cache.rebuildAll();
  }

  dispose(): void {
    for (const id of [...this.entries.keys()]) this.removeEntry(id);
    this.cache.dispose();
    this.sheetGeo.dispose();
    this.pinHeadGeo.dispose();
    this.magnetGeo.dispose();
    this.tapeGeo.dispose();
    this.tapeMat.dispose();
    for (const m of this.pinMats.values()) m.dispose();
  }

  private textureFor(item: PlacedPoster): { key: string; create: () => ReturnType<typeof createDrawnPosterCanvas> } {
    const tier = this.tier;
    if (POSTER_KINDS[item.kind].imageBased) {
      return {
        key: imagePosterKey(item.image, tier),
        create: () => createImagePosterCanvas(item.kind, item.image, tier),
      };
    }
    return {
      key: drawnPosterKey(item.kind, item.variant, tier),
      create: () => createDrawnPosterCanvas(item.kind, item.variant, tier),
    };
  }

  private buildEntry(item: PlacedPoster, layerIndex: number, signature: string): PosterEntry {
    const surface = POSTER_SURFACES[item.surface];
    const size = placedPosterSize(item);
    const rect = placedPosterRect(item);
    const place = posterWorldPlacement(surface, rect, 0.0012 * layerIndex);

    const group = new THREE.Group();
    group.name = `Poster_${item.id}`;
    group.position.set(...place.position);
    group.rotation.y = place.rotationY;
    const tilt = new THREE.Group();
    tilt.rotation.z = THREE.MathUtils.degToRad(item.rotationDeg);
    group.add(tilt);

    const { key, create } = this.textureFor(item);
    const sheet = new THREE.Mesh(this.sheetGeo, this.cache.acquire(key, create));
    sheet.scale.set(size.width, size.height, 1);
    sheet.receiveShadow = true;
    sheet.castShadow = false;
    sheet.userData.excludeFromAO = true;
    tilt.add(sheet);
    this.addFasteners(tilt, item.pin, size);

    this.root.add(group);
    return { group, textureKey: key, signature };
  }

  private addFasteners(parent: THREE.Group, style: PosterPinStyle, size: { width: number; height: number }): void {
    const inset = Math.min(0.03, size.width * 0.08);
    const top = size.height / 2 - inset;
    const xs = size.width > 0.36 ? [-size.width / 2 + inset, size.width / 2 - inset] : [0];
    const ys = size.height > 0.7 ? [top, -size.height / 2 + inset] : [top];
    if (style === 'tape') {
      for (const sx of [-1, 1]) {
        const tape = new THREE.Mesh(this.tapeGeo, this.tapeMat);
        tape.position.set(sx * (size.width / 2 - 0.012), size.height / 2 - 0.006, 0.0008);
        tape.rotation.z = sx * -0.7;
        tape.receiveShadow = true;
        parent.add(tape);
      }
      return;
    }
    const mat = this.pinMats.get(style)!;
    const geo = style === 'magnet' ? this.magnetGeo : this.pinHeadGeo;
    for (const y of ys) {
      for (const x of xs) {
        const pin = new THREE.Mesh(geo, mat);
        pin.rotation.x = Math.PI / 2;
        pin.receiveShadow = true;
        pin.position.set(x, y, style === 'magnet' ? 0.0035 : 0.0045);
        parent.add(pin);
      }
    }
  }

  private removeEntry(id: string): void {
    const e = this.entries.get(id);
    if (!e) return;
    this.root.remove(e.group);
    this.cache.release(e.textureKey);
    this.entries.delete(id);
  }
}
