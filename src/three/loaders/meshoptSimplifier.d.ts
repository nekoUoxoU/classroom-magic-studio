declare module 'three/addons/libs/meshopt_simplifier.module.js' {
  export const MeshoptSimplifier: {
    supported: boolean;
    ready: Promise<void>;
    compactMesh(indices: Uint32Array): [remap: Uint32Array, uniqueVertices: number];
    simplifyWithAttributes(
      indices: Uint32Array,
      positions: Float32Array,
      positionStride: number,
      attributes: Float32Array,
      attributeStride: number,
      attributeWeights: number[],
      vertexLock: Uint8Array | null,
      targetIndexCount: number,
      targetError: number,
      flags?: Array<'LockBorder' | 'Sparse' | 'ErrorAbsolute' | 'Prune'>,
    ): [indices: Uint32Array, error: number];
  };
}
