export interface CurtainMeshSpec {
  width: number;
  height: number;
  segX: number;
  segY: number;
  thickness: number;
  pleats: number;
  seed: number;
}

export interface CurtainSurfaceSample {
  x: number;
  y: number;
  z: number;
  halfThickness: number;
  thinness: number;
  pinWeight: number;
  cavity: number;
}

export interface CurtainGeometryBuffers {
  positions: Float32Array;
  normals: Float32Array;
  uvs: Float32Array;
  thinness: Float32Array;
  pinWeights: Float32Array;
  cavity: Float32Array;
  indices: Uint32Array;
  restPositions: Float32Array;
  hookNormalizedXs: number[];
}

export const DEFAULT_CURTAIN_SPEC: CurtainMeshSpec = {
  width: 1.18,
  height: 1.85,
  segX: 78,
  segY: 36,
  thickness: 0.0042,
  pleats: 7,
  seed: 1.0,
};

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / Math.max(1e-6, edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

/**
 * Evaluates a single point on a natural sheer-linen curtain panel.
 * Local space matches existing classroomBuilder slotWrapper:
 *  - X: [-width/2 .. +width/2] along window wall
 *  - Y: [+height/2 (top track) .. -height/2 (bottom hem)]
 *  - Z: [-0.022 (window side, clears sill) .. +0.044 (room side)]
 */
export function evaluateCurtainSurfacePoint(
  u: number,
  v: number,
  spec: CurtainMeshSpec,
): CurtainSurfaceSample {
  const { width, height, thickness, pleats, seed } = spec;

  // Irregular organic spacing across folds (breaks uniform sine symmetry)
  const uWarped =
    u +
    0.017 * Math.sin(u * Math.PI * 3.1 + seed * 1.43) +
    0.009 * Math.sin(u * Math.PI * 6.7 + seed * 2.91);

  const phase = uWarped * Math.PI * 2 * pleats + seed * 0.85;

  // Irregular fold depth multiplier per fold
  const foldEnvelope =
    1.0 +
    0.26 * Math.sin(u * Math.PI * 4.3 + seed * 1.7) +
    0.15 * Math.cos(u * Math.PI * 8.9 - seed * 0.9);

  // Soft primary fold + subtle asymmetric secondary curl (characteristic of sheer drape)
  const primaryWave = Math.sin(phase);
  const secondaryWave = 0.2 * Math.sin(phase * 2.0 + 0.55 + Math.sin(u * 9.0 + seed) * 0.35);
  const rawFold = (primaryWave + secondaryWave) / 1.15;

  // Header pinch (v = 0..0.09): crisp gathered pleats at top, relaxing smoothly downward
  const headerRelax = smoothstep(0.0, 0.24, v);
  const midSwell = Math.sin(v * Math.PI) * 0.008;

  // Sculptural fold depth that reads clearly from classroom distances
  const baseAmp = 0.017 + 0.016 * smoothstep(0.02, 0.86, v);
  const amp = baseAmp * (0.72 + 0.28 * foldEnvelope);

  // Bias drape into classroom (+Z) so deep fold valleys clear the window sill (min Z >= -0.021)
  const roomBiasZ = 0.0185 + midSwell + 0.0055 * smoothstep(0.3, 1.0, v);
  let z = roomBiasZ + rawFold * amp;
  z = Math.max(-0.021, z);

  // Subtle horizontal pull-in at pinched header and relaxed flare toward bottom
  const gatherPull = 1.0 - 0.042 * (1.0 - headerRelax) * (0.5 + 0.5 * primaryWave);
  const bottomRelaxFlare = 1.0 + 0.022 * smoothstep(0.55, 1.0, v) * Math.sin(u * Math.PI * 2 + seed);
  const x = (u - 0.5) * width * gatherPull * bottomRelaxFlare;

  // Top edge stays pinned under track (slight soft scallop between hook peaks);
  // Bottom hem has subtle organic fabric undulation (never a rigid horizontal line)
  const topScallop =
    (1.0 - smoothstep(0.0, 0.06, v)) *
    0.004 *
    (0.5 - 0.5 * Math.cos(phase));
  const hemUndulation =
    smoothstep(0.64, 1.0, v) *
    (0.0125 * Math.sin(u * Math.PI * 4.6 + seed * 1.9) +
      0.006 * Math.cos(u * Math.PI * 10.3 - seed * 0.7) +
      0.005 * rawFold);

  const y = height * 0.5 - v * height - topScallop + hemUndulation;

  // Slightly thicker header tape and stitched bottom hem vs sheer body
  const isHeaderOrHem = v < 0.055 || v > 0.94;
  const halfThickness = thickness * 0.5 * (isHeaderOrHem ? 1.48 : 1.0);

  // Thinness: folds bunched together transmit less light; open stretched spans transmit more
  const foldCompression = Math.abs(Math.cos(phase));
  const hemDensityDrop = v < 0.05 ? 0.62 : v > 0.94 ? 0.66 : 1.0;
  const thinness = Math.min(
    1.0,
    Math.max(0.28, (0.94 - foldCompression * 0.28) * hemDensityDrop),
  );

  // Smooth analytic cloth-to-cloth fold cavity darkening (1.0 on outer crest, ~0.68 in recessed fold valleys)
  const valleyDepth = Math.max(0, -rawFold);
  const headerTightness = 1.0 - smoothstep(0.0, 0.28, v) * 0.35;
  const cavity = Math.min(1.0, Math.max(0.66, 1.0 - valleyDepth * 0.32 * headerTightness));

  // Deform weight for future wind animation: 0 at top rail, 1 at bottom hem
  const pinWeight = smoothstep(0.02, 1.0, v);

  return { x, y, z, halfThickness, thinness, pinWeight, cavity };
}

/**
 * Generates a closed, volumetric two-sided cloth mesh (front surface, back surface,
 * and welded border hem strips) with smooth normals and deformation attributes.
 */
export function buildVolumetricCurtainGeometryData(
  spec: CurtainMeshSpec,
): CurtainGeometryBuffers {
  const cols = Math.max(12, Math.floor(spec.segX));
  const rows = Math.max(8, Math.floor(spec.segY));
  const gridVertCount = (cols + 1) * (rows + 1);

  const baseSamples: CurtainSurfaceSample[] = new Array(gridVertCount);
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      baseSamples[r * (cols + 1) + c] = evaluateCurtainSurfacePoint(u, v, spec);
    }
  }

  // Compute smooth surface normals via central differences on the mid-surface grid
  const midNormals = new Float32Array(gridVertCount * 3);
  for (let r = 0; r <= rows; r++) {
    const rPrev = Math.max(0, r - 1);
    const rNext = Math.min(rows, r + 1);
    for (let c = 0; c <= cols; c++) {
      const cPrev = Math.max(0, c - 1);
      const cNext = Math.min(cols, c + 1);

      const sL = baseSamples[r * (cols + 1) + cPrev];
      const sR = baseSamples[r * (cols + 1) + cNext];
      const sU = baseSamples[rPrev * (cols + 1) + c];
      const sD = baseSamples[rNext * (cols + 1) + c];

      const tx = sR.x - sL.x;
      const ty = sR.y - sL.y;
      const tz = sR.z - sL.z;

      const bx = sU.x - sD.x;
      const by = sU.y - sD.y;
      const bz = sU.z - sD.z;

      // Cross(T, B) points toward +Z (into room)
      let nx = ty * bz - tz * by;
      let ny = tz * bx - tx * bz;
      let nz = tx * by - ty * bx;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;

      const idx = (r * (cols + 1) + c) * 3;
      midNormals[idx] = nx;
      midNormals[idx + 1] = ny;
      midNormals[idx + 2] = nz;
    }
  }

  // Front layer (0 .. gridVertCount-1) + Back layer (gridVertCount .. 2*gridVertCount-1)
  const totalVerts = gridVertCount * 2;
  const positions = new Float32Array(totalVerts * 3);
  const normals = new Float32Array(totalVerts * 3);
  const uvs = new Float32Array(totalVerts * 2);
  const thinness = new Float32Array(totalVerts);
  const pinWeights = new Float32Array(totalVerts);
  const cavity = new Float32Array(totalVerts);

  for (let r = 0; r <= rows; r++) {
    const vTex = 1 - r / rows;
    for (let c = 0; c <= cols; c++) {
      const i = r * (cols + 1) + c;
      const s = baseSamples[i];
      const nx = midNormals[i * 3];
      const ny = midNormals[i * 3 + 1];
      const nz = midNormals[i * 3 + 2];
      const uTex = c / cols;

      // Front vertex (+normal)
      positions[i * 3] = s.x + nx * s.halfThickness;
      positions[i * 3 + 1] = s.y + ny * s.halfThickness;
      positions[i * 3 + 2] = s.z + nz * s.halfThickness;
      normals[i * 3] = nx;
      normals[i * 3 + 1] = ny;
      normals[i * 3 + 2] = nz;
      uvs[i * 2] = uTex;
      uvs[i * 2 + 1] = vTex;
      thinness[i] = s.thinness;
      pinWeights[i] = s.pinWeight;
      cavity[i] = s.cavity;

      // Back vertex (-normal)
      const bi = gridVertCount + i;
      positions[bi * 3] = s.x - nx * s.halfThickness;
      positions[bi * 3 + 1] = s.y - ny * s.halfThickness;
      positions[bi * 3 + 2] = s.z - nz * s.halfThickness;
      normals[bi * 3] = -nx;
      normals[bi * 3 + 1] = -ny;
      normals[bi * 3 + 2] = -nz;
      uvs[bi * 2] = uTex;
      uvs[bi * 2 + 1] = vTex;
      thinness[bi] = s.thinness;
      pinWeights[bi] = s.pinWeight;
      cavity[bi] = s.cavity;
    }
  }

  const indexList: number[] = [];

  // Front & Back surface triangles
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + 1;
      const d = (r + 1) * (cols + 1) + c;
      const e = d + 1;

      // Front CCW
      indexList.push(a, d, b);
      indexList.push(b, d, e);

      // Back CCW (reversed winding)
      const ba = gridVertCount + a;
      const bb = gridVertCount + b;
      const bd = gridVertCount + d;
      const be = gridVertCount + e;
      indexList.push(ba, bb, bd);
      indexList.push(bb, be, bd);
    }
  }

  // Side edges (Left c=0, Right c=cols) to seal cloth thickness cleanly
  for (let r = 0; r < rows; r++) {
    const f0 = r * (cols + 1);
    const f1 = (r + 1) * (cols + 1);
    const b0 = gridVertCount + f0;
    const b1 = gridVertCount + f1;
    indexList.push(f0, b0, f1);
    indexList.push(f1, b0, b1);

    const rf0 = r * (cols + 1) + cols;
    const rf1 = (r + 1) * (cols + 1) + cols;
    const rb0 = gridVertCount + rf0;
    const rb1 = gridVertCount + rf1;
    indexList.push(rf0, rf1, rb0);
    indexList.push(rf1, rb1, rb0);
  }

  // Top & Bottom hem edges (r=0, r=rows)
  for (let c = 0; c < cols; c++) {
    const tf0 = c;
    const tf1 = c + 1;
    const tb0 = gridVertCount + tf0;
    const tb1 = gridVertCount + tf1;
    indexList.push(tf0, tf1, tb0);
    indexList.push(tf1, tb1, tb0);

    const bf0 = rows * (cols + 1) + c;
    const bf1 = bf0 + 1;
    const bb0 = gridVertCount + bf0;
    const bb1 = gridVertCount + bf1;
    indexList.push(bf0, bb0, bf1);
    indexList.push(bf1, bb0, bb1);
  }

  // Compute hook positions along top rail at pleat crests
  const hookCount = Math.max(4, spec.pleats);
  const hookNormalizedXs: number[] = [];
  for (let h = 0; h < hookCount; h++) {
    const u = 0.04 + (0.92 * h) / (hookCount - 1);
    const sample = evaluateCurtainSurfacePoint(u, 0.0, spec);
    hookNormalizedXs.push(sample.x);
  }

  return {
    positions,
    normals,
    uvs,
    thinness,
    pinWeights,
    cavity,
    indices: new Uint32Array(indexList),
    restPositions: new Float32Array(positions),
    hookNormalizedXs,
  };
}
