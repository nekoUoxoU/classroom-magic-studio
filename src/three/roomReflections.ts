import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

/**
 * The room that varnish, steel and glass reflect. `tint` colours its lamps, so that shiny
 * floors and desks seen at a flat angle do not shine white in a coloured evening.
 */
export function createRoomReflections(renderer: THREE.WebGLRenderer, tint?: string): THREE.WebGLRenderTarget {
  const room = new RoomEnvironment();
  if (tint) {
    const color = new THREE.Color(tint);
    room.traverse((o) => {
      if (o instanceof THREE.PointLight) o.color.multiply(color);
      else if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshLambertMaterial) {
        o.material.emissive.multiply(color);
      }
    });
  }
  const generator = new THREE.PMREMGenerator(renderer);
  const target = generator.fromScene(room, 0.04);
  generator.dispose();
  room.dispose();
  return target;
}
