import * as THREE from 'three';
import { registerCurtainAoNormalMaterial, unregisterCurtainAoNormalMaterial } from './curtainAoNormalPass';

/**
 * Ambient occlusion for small, thin props (a flower in a vase).
 *
 * Screen-space AO cannot tell how thick a thing is, so a stem darkens the wall far behind it like
 * a solid block would: a dark haze around the prop. Small props are therefore marked in the AO
 * buffer (alpha 0 in the normal texture) and only darken what is within about 10 cm, which
 * keeps the soft contact shadow where they stand.
 */

/** Models up to this size as imported (metres, longest side) count as small props. */
export const SMALL_PROP_MAX_SIZE = 0.6;
/** Small props keep the short AO reach up to this size in the classroom. */
export const SMALL_PROP_MAX_PLACED_SIZE = 1.2;
/** Full strength up to `near`, none from `far` on (metres). */
const REACH = { near: 0.06, far: 0.12 };

// NoBlending writes the opacity to the buffer as is.
const markedNormalMaterial = new THREE.MeshNormalMaterial({ opacity: 0, blending: THREE.NoBlending, side: THREE.DoubleSide });

export function setSmallPropAo(root: THREE.Object3D, small: boolean): void {
  root.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (small) registerCurtainAoNormalMaterial(mesh, markedNormalMaterial);
    else unregisterCurtainAoNormalMaterial(mesh);
  });
}

/** GTAO fragment shader in which marked props only occlude nearby surfaces. */
export function withSmallPropReach(fragmentShader: string): string {
  let count = 0;
  const patched = fragmentShader.replace(
    /cosHorizons\.([xy]) \+= max\(0\., /g,
    (_match, axis: string) => {
      count += 1;
      return `cosHorizons.${axis} += propReach(sampleSceneUvDepth.xy, viewDelta) * max(0., `;
    },
  );
  if (count !== 2 || !patched.includes('void main() {')) {
    console.warn('GTAO shader changed: small props keep the ordinary AO.');
    return fragmentShader;
  }
  return patched.replace(
    'void main() {',
    `float propReach(const in vec2 uv, const in vec3 delta) {
			return textureLod(tNormal, uv, 0.).a > 0.5 ? 1. : 1. - smoothstep(${REACH.near}, ${REACH.far}, length(delta));
		}

		void main() {`,
  );
}
