import * as THREE from 'three';

const CLUSTERS = 78;
const TWIG_SWAY = 0.09;

/**
 * Branches between the sun and the windows for 木漏れ日. They exist only for the sun shadow
 * map (nothing of them is drawn), so their dappled shade falls on the room, the curtains and
 * the light shafts, which all read that map.
 */
export class LeafShadowCanopy {
  public readonly mesh: THREE.Mesh;
  private readonly wind = { uTime: { value: 0 }, uSway: { value: 0 } };
  private readonly depthMaterial: THREE.MeshDepthMaterial;

  constructor() {
    this.depthMaterial = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    this.depthMaterial.customProgramCacheKey = () => 'leaf-shadow-canopy';
    this.depthMaterial.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.wind);
      shader.vertexShader =
        `uniform float uTime;\nuniform float uSway;\nattribute vec2 aPhase;\n${shader.vertexShader}`.replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
          // The twig swings slowly as a whole; each leaf trembles a little on its own
          float swing = sin(uTime * 0.8 + aPhase.x) + 0.5 * sin(uTime * 1.7 + aPhase.x * 2.3);
          transformed.z += uSway * (swing + 0.22 * sin(uTime * 4.1 + aPhase.y));
          transformed.y += uSway * (0.35 * swing + 0.22 * cos(uTime * 3.6 + aPhase.y * 1.7));`,
        );
    };
    this.mesh = new THREE.Mesh(
      buildLeafGeometry(),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.mesh.name = 'LeafShadowCanopy';
    // A custom depth material also marks it as swaying for SunShadowCache
    this.mesh.customDepthMaterial = this.depthMaterial;
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.userData.excludeFromAO = true;
  }

  public update(visible: boolean, dt: number, wind: { enabled: boolean; strength: number; speed: number }): void {
    this.mesh.visible = visible;
    if (!visible || !wind.enabled) return;
    this.wind.uTime.value += dt * (0.4 + wind.speed * 0.6);
    this.wind.uSway.value = TWIG_SWAY * Math.min(2, wind.strength);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
    this.depthMaterial.dispose();
  }
}

/** Clusters of simple pointed leaves on a sheet about 4 m outside the windows. */
function buildLeafGeometry(): THREE.BufferGeometry {
  let seed = 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const gauss = () => Math.sqrt(-2 * Math.log(rand() + 1e-6)) * Math.cos(rand() * Math.PI * 2);
  const positions: number[] = [];
  const phases: number[] = [];
  // Outline of a leaf as a fan around its base (along the leaf, across it)
  const outline = [[-1, 0], [-0.35, 0.8], [0.35, 0.65], [1, 0], [0.35, -0.65], [-0.35, -0.8]];
  for (let c = 0; c < CLUSTERS; c++) {
    const cz = -9.5 + rand() * 17;
    const cy = 0.9 + rand() * 5.6;
    const twigPhase = cz * 0.5 + rand() * 1.5;
    const leaves = 18 + Math.floor(rand() * 26);
    for (let i = 0; i < leaves; i++) {
      const x = -9 + gauss() * 0.4;
      const y = cy + gauss() * 0.3;
      const z = cz + gauss() * 0.44;
      const angle = rand() * Math.PI * 2;
      const length = 0.075 + rand() * 0.06;
      const width = length * 0.5;
      const leafPhase = rand() * Math.PI * 2;
      const point = ([along, across]: number[]) => [
        x,
        y + Math.sin(angle) * along * length + Math.cos(angle) * across * width,
        z + Math.cos(angle) * along * length - Math.sin(angle) * across * width,
      ];
      for (let k = 1; k + 1 < outline.length; k++) {
        positions.push(...point(outline[0]), ...point(outline[k]), ...point(outline[k + 1]));
        for (let v = 0; v < 3; v++) phases.push(twigPhase, leafPhase);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('aPhase', new THREE.Float32BufferAttribute(phases, 2));
  return geometry;
}
