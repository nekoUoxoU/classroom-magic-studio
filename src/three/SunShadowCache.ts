import * as THREE from 'three';

/** What the next sun shadow update has to draw. */
export type SunShadowPlan = 'none' | 'moving' | 'all';

type ShadowMapRenderer = {
  enabled: boolean;
  needsUpdate: boolean;
  render: (lights: THREE.Light[], scene: THREE.Object3D, camera: THREE.Camera) => void;
};

/**
 * Splits the sun shadow map into things that stand still (desks, walls, ...: ~1,150 casters)
 * and things the wind sways (curtains, trees). The still part is kept in its own depth map;
 * while only the wind blows, the shadow map is rebuilt from that copy plus the swaying
 * casters, instead of drawing the whole classroom again. The resulting depths are the same
 * as when everything is drawn together.
 */
export class SunShadowCache {
  private plan: SunShadowPlan = 'none';
  private hooked: ShadowMapRenderer | null = null;
  private stillMap: THREE.WebGLRenderTarget | null = null;
  private readonly copyMaterial: THREE.ShaderMaterial;
  private readonly copyMesh: THREE.Mesh;
  /** Not part of the scene: only lists what the shadow pass draws for the moving part. */
  private readonly movingRoot = new THREE.Group();

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly sun: THREE.DirectionalLight,
  ) {
    const tri = new THREE.BufferGeometry();
    tri.setAttribute(
      'position',
      new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
    );
    this.copyMaterial = new THREE.ShaderMaterial({
      uniforms: { tDepth: { value: null } },
      vertexShader: /* glsl */ `
        void main() {
          gl_Position = vec4(position.xy, 0.0, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        precision highp sampler2D;
        uniform sampler2D tDepth;
        void main() {
          gl_FragColor = vec4(1.0);
          gl_FragDepth = texelFetch(tDepth, ivec2(gl_FragCoord.xy), 0).r;
        }
      `,
      side: THREE.DoubleSide,
      blending: THREE.NoBlending,
    });
    this.copyMesh = new THREE.Mesh(tri, this.copyMaterial);
    this.copyMesh.customDepthMaterial = this.copyMaterial;
    this.copyMesh.castShadow = true;
    this.copyMesh.frustumCulled = false;
  }

  /** Casters whose shadow shader moves their vertices: the wind can change them any time. */
  public static isMoving(mesh: THREE.Mesh): boolean {
    return mesh.customDepthMaterial !== undefined;
  }

  /** True when there is no still map to reuse yet (first frame, new size, lost context). */
  public get empty(): boolean {
    const map = this.stillMap;
    const size = this.sun.shadow.mapSize;
    return map === null || map.width !== size.x || map.height !== size.y || !this.isHooked();
  }

  /** Sets what the next shadow update draws; `moving` lists the visible moving casters. */
  public prepare(plan: SunShadowPlan, moving: readonly THREE.Mesh[]): void {
    this.plan = plan;
    if (!this.isHooked()) this.hook();
    // Assigned directly, so the meshes keep their real parents.
    this.movingRoot.children = [this.copyMesh, ...moving];
  }

  public dispose(): void {
    this.stillMap?.depthTexture?.dispose();
    this.stillMap?.dispose();
    this.stillMap = null;
    this.movingRoot.children = [];
    this.copyMaterial.dispose();
    this.copyMesh.geometry.dispose();
  }

  private shadowMap(): ShadowMapRenderer {
    return this.renderer.shadowMap as unknown as ShadowMapRenderer;
  }

  /** The renderer creates a new shadow map object after a lost context. */
  private isHooked(): boolean {
    return this.hooked === this.shadowMap();
  }

  private hook(): void {
    const sm = this.shadowMap();
    const original = sm.render;
    // Shadow passes need the renderer's state of the frame being drawn, so they run where
    // three.js itself draws the shadow maps.
    sm.render = (lights, scene, camera) => {
      const plan = this.plan;
      if (
        plan === 'none' ||
        !sm.enabled ||
        !sm.needsUpdate ||
        lights.length !== 1 ||
        lights[0] !== this.sun
      ) {
        original.call(sm, lights, scene, camera);
        return;
      }
      this.plan = 'none';
      if (plan === 'all') this.drawStill(sm, original, lights, scene, camera);
      sm.needsUpdate = true;
      this.copyMaterial.uniforms.tDepth.value = this.stillMap?.depthTexture ?? null;
      original.call(sm, lights, this.movingRoot, camera);
    };
    this.hooked = sm;
  }

  private drawStill(
    sm: ShadowMapRenderer,
    original: ShadowMapRenderer['render'],
    lights: THREE.Light[],
    scene: THREE.Object3D,
    camera: THREE.Camera,
  ): void {
    const shadow = this.sun.shadow;
    const { x: width, y: height } = shadow.mapSize;
    if (this.stillMap && (this.stillMap.width !== width || this.stillMap.height !== height)) {
      this.stillMap.depthTexture?.dispose();
      this.stillMap.dispose();
      this.stillMap = null;
    }
    if (!this.stillMap) {
      // Same depth format as three.js' own map, but read as plain values (no comparison).
      const depth = new THREE.DepthTexture(width, height, THREE.UnsignedIntType);
      depth.minFilter = THREE.NearestFilter;
      depth.magFilter = THREE.NearestFilter;
      this.stillMap = new THREE.WebGLRenderTarget(width, height, { depthTexture: depth });
    }
    const liveMap = shadow.map;
    const moving = this.movingRoot.children;
    shadow.map = this.stillMap;
    for (const o of moving) o.castShadow = false;
    try {
      original.call(sm, lights, scene, camera);
    } finally {
      for (const o of moving) o.castShadow = true;
      shadow.map = liveMap;
    }
  }
}
