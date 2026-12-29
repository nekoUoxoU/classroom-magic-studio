import * as THREE from 'three';

/** Height of a notice's printed sheet above its group's origin, at its flat top edge (m). */
export const NOTICE_SHEET_Z = 0.0012;

const BACKING_THICKNESS = 0.0014;

/**
 * Blank paper behind a notice, seen only as the thickness of its edges. It stays a full
 * NOTICE_SHEET_Z behind the print: from across the room the depth buffer cannot tell
 * smaller gaps apart, and the blank paper flickers through as the camera moves.
 */
export function createNoticeBacking(
  width: number,
  height: number,
  track: <T extends { dispose(): void }>(resource: T) => T,
): THREE.Mesh {
  const backing = new THREE.Mesh(
    track(new THREE.BoxGeometry(width, height, BACKING_THICKNESS)),
    track(new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.92 })),
  );
  backing.position.z = -BACKING_THICKNESS / 2;
  backing.castShadow = true;
  // Without this its edges shine as if in full sun, even in the shade
  backing.receiveShadow = true;
  return backing;
}
