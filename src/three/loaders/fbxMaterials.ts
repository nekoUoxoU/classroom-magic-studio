import * as THREE from 'three';
import { shininessToRoughness } from '../../studio/modelFiles';

type LegacyMaterial = THREE.MeshPhongMaterial | THREE.MeshLambertMaterial | THREE.MeshBasicMaterial;

function isLegacy(m: THREE.Material): m is LegacyMaterial {
  const t = m as THREE.MeshPhongMaterial & THREE.MeshLambertMaterial & THREE.MeshBasicMaterial;
  return Boolean(t.isMeshPhongMaterial || t.isMeshLambertMaterial || t.isMeshBasicMaterial);
}

/**
 * FBXLoader produces Phong / Lambert materials. The studio's lighting, the material
 * override sliders and the exposure all assume PBR, so convert them to
 * MeshStandardMaterial, keeping every texture the FBX file brought along.
 */
export function convertLegacyMaterial(src: THREE.Material): THREE.Material {
  if (!isLegacy(src)) return src;
  const phong = src as THREE.MeshPhongMaterial;
  const lambert = src as THREE.MeshLambertMaterial;
  const roughness = phong.isMeshPhongMaterial
    ? shininessToRoughness(phong.shininess)
    : lambert.isMeshLambertMaterial
      ? 0.9
      : 1;

  const dst = new THREE.MeshStandardMaterial({
    name: src.name,
    color: src.color.clone(),
    map: src.map ?? null,
    alphaMap: src.alphaMap ?? null,
    aoMap: src.aoMap ?? null,
    aoMapIntensity: src.aoMapIntensity ?? 1,
    lightMap: src.lightMap ?? null,
    lightMapIntensity: src.lightMapIntensity ?? 1,
    opacity: src.opacity,
    transparent: src.transparent,
    alphaTest: src.alphaTest,
    side: src.side,
    vertexColors: src.vertexColors,
    roughness,
    metalness: 0,
  });

  const withMaps = src as THREE.MeshPhongMaterial;
  if (withMaps.normalMap) {
    dst.normalMap = withMaps.normalMap;
    dst.normalMapType = withMaps.normalMapType;
    dst.normalScale.copy(withMaps.normalScale);
  }
  if (withMaps.bumpMap) {
    dst.bumpMap = withMaps.bumpMap;
    dst.bumpScale = withMaps.bumpScale;
  }
  if (withMaps.displacementMap) {
    dst.displacementMap = withMaps.displacementMap;
    dst.displacementScale = withMaps.displacementScale;
    dst.displacementBias = withMaps.displacementBias;
  }
  if (withMaps.emissive) {
    dst.emissive.copy(withMaps.emissive);
    dst.emissiveMap = withMaps.emissiveMap ?? null;
    dst.emissiveIntensity = withMaps.emissiveIntensity ?? 1;
  }
  if (withMaps.flatShading) dst.flatShading = true;

  // FBX exporters often flag fully opaque materials as transparent; that breaks
  // depth sorting and shadows. Keep transparency only when something is see-through.
  if (dst.transparent && dst.opacity >= 0.999 && !dst.alphaMap) {
    dst.transparent = false;
  }
  if (dst.map) dst.map.colorSpace = THREE.SRGBColorSpace;
  if (dst.emissiveMap) dst.emissiveMap.colorSpace = THREE.SRGBColorSpace;

  // Textures now belong to `dst`; dispose only the old material program.
  src.dispose();
  return dst;
}

export function convertLegacyMaterials(root: THREE.Object3D): number {
  const cache = new Map<THREE.Material, THREE.Material>();
  let converted = 0;
  const convert = (m: THREE.Material): THREE.Material => {
    let out = cache.get(m);
    if (!out) {
      out = convertLegacyMaterial(m);
      if (out !== m) converted += 1;
      cache.set(m, out);
    }
    return out;
  };
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh || !mesh.material) return;
    mesh.material = Array.isArray(mesh.material)
      ? mesh.material.map(convert)
      : convert(mesh.material);
  });
  return converted;
}
