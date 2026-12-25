import * as THREE from 'three';

const CLUSTERS = 78;
const TWIG_SWAY = 0.09;

/**
 * Leaves between the sun and the windows for 木漏れ日. They are never seen and cast no shadow:
 * they are drawn, from the sun, into a mask of their own that only the light shafts read, so
 * the sunlight in the air splits into thin beams while floor and desks stay free of leaf shade.
 */
export class LeafShadowCanopy {
  /** 1 = sun, 0 = leaf, over the area of the sun's shadow map. */
  public get mask(): THREE.Texture | null {
    return this.visible ? this.target.texture : null;
  }

  private visible = false;
  private readonly target = new THREE.WebGLRenderTarget(2048, 2048, {
    format: THREE.RedFormat,
    depthBuffer: false,
  });
  private readonly scene = new THREE.Scene();
  private readonly geometry = buildLeafGeometry();
  private readonly material = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uSway: { value: 0 } },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSway;
      attribute vec2 aPhase;
      void main() {
        // The twig swings slowly as a whole; each leaf trembles a little on its own
        float swing = sin(uTime * 0.8 + aPhase.x) + 0.5 * sin(uTime * 1.7 + aPhase.x * 2.3);
        vec3 p = position;
        p.z += uSway * (swing + 0.22 * sin(uTime * 4.1 + aPhase.y));
        p.y += uSway * (0.35 * swing + 0.22 * cos(uTime * 3.6 + aPhase.y * 1.7));
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: 'void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }',
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
  });
  private readonly drawnFrom = new THREE.Matrix4();
  private drawnTime = Number.NaN;

  constructor() {
    this.scene.background = new THREE.Color(1, 1, 1);
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  public update(visible: boolean, dt: number, wind: { enabled: boolean; strength: number; speed: number }): void {
    this.visible = visible;
    if (!visible || !wind.enabled) return;
    this.material.uniforms.uTime.value += dt * (0.4 + wind.speed * 0.6);
    this.material.uniforms.uSway.value = TWIG_SWAY * Math.min(2, wind.strength);
  }

  /** Redraws the mask when the leaves have moved a little (about 20 times a second) or the sun has. */
  public renderMask(renderer: THREE.WebGLRenderer, sun: THREE.DirectionalLight): void {
    if (!this.visible) return;
    sun.shadow.updateMatrices(sun);
    const time = this.material.uniforms.uTime.value as number;
    if (Math.abs(time - this.drawnTime) < 0.05 && this.drawnFrom.equals(sun.shadow.matrix)) return;
    this.drawnTime = time;
    this.drawnFrom.copy(sun.shadow.matrix);
    const previous = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, sun.shadow.camera);
    renderer.setRenderTarget(previous);
  }

  /** The mask is lost with the WebGL context. */
  public invalidate(): void {
    this.drawnTime = Number.NaN;
  }

  public dispose(): void {
    this.target.dispose();
    this.geometry.dispose();
    this.material.dispose();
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
