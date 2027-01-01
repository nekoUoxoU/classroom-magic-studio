import * as THREE from 'three';

/**
 * Stone, bark, wood and forest floor, computed once on the GPU at start-up (nothing to download).
 * Every texture repeats without a seam.
 */
export interface Surface {
  /** Colour (linear) with the relief's height in alpha. */
  map: THREE.Texture;
  /** Normal in red and green, roughness in blue. */
  normalMap: THREE.Texture;
}

const NOISE = /* glsl */ `
vec2 hash2(vec2 p) {
  vec3 q = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.xx + q.yz) * q.zy);
}
float hash1(vec2 p) { return hash2(p + 17.0).x; }
// Value noise that repeats every 'per' cells.
float vn(vec2 p, vec2 per) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  float a = hash1(mod(i, per)), b = hash1(mod(i + vec2(1, 0), per));
  float c = hash1(mod(i + vec2(0, 1), per)), d = hash1(mod(i + 1.0, per));
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}
float fbm(vec2 uv, vec2 per, int octaves) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < octaves; i++) {
    s += a * vn(uv * per + float(i) * 7.0, per);
    per *= 2.0;
    a *= 0.5;
  }
  return s;
}
float ridged(vec2 uv, vec2 per, int octaves) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < octaves; i++) {
    s += a * (1.0 - abs(2.0 * vn(uv * per + float(i) * 3.0, per) - 1.0));
    per *= 2.0;
    a *= 0.5;
  }
  return s;
}
// Distance to the nearest and second nearest point.
vec2 cells(vec2 uv, vec2 per) {
  vec2 p = uv * per, i = floor(p), f = fract(p);
  vec2 best = vec2(9.0);
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(x, y);
    float d = length(o + hash2(mod(i + o, per)) - f);
    if (d < best.x) best = vec2(d, best.x); else if (d < best.y) best.y = d;
  }
  return best;
}
`;

const ROCK = /* glsl */ `
vec4 surface(vec2 uv, out float rough) {
  vec2 w = uv + 0.035 * vec2(fbm(uv, vec2(5), 4), fbm(uv + 0.37, vec2(5), 4));
  float big = fbm(w, vec2(4), 7);
  float grain = fbm(uv, vec2(48), 4);
  float r = ridged(w, vec2(3), 6);
  vec2 c = cells(w, vec2(5));
  float crack = smoothstep(0.0, 0.035, c.y - c.x + 0.05 * (big - 0.4));
  crack = mix(1.0, crack, smoothstep(0.45, 0.6, fbm(uv, vec2(3), 3)));
  float pit = smoothstep(0.1, 0.3, cells(uv, vec2(34)).x + 0.25 * grain);
  float h = 0.5 * big + 0.28 * r + 0.13 * grain;
  h -= 0.12 * (1.0 - crack) + 0.045 * (1.0 - pit);
  vec3 col = mix(vec3(0.085, 0.088, 0.092), vec3(0.25, 0.245, 0.23), smoothstep(0.25, 0.75, big));
  col = mix(col, vec3(0.19, 0.16, 0.125), 0.5 * smoothstep(0.45, 0.7, fbm(uv + 0.6, vec2(3), 5)));
  col *= 0.72 + 0.6 * grain;
  col *= mix(0.4, 1.0, crack) * mix(0.72, 1.0, pit);
  // Lichen: pale crusts with ragged rims.
  float lichen = smoothstep(0.62, 0.66, fbm(w + 0.2, vec2(7), 6) + 0.1 * grain);
  col = mix(col, vec3(0.30, 0.33, 0.27) * (0.7 + 0.6 * grain), lichen * 0.6);
  rough = mix(0.72, 0.95, grain) + 0.1 * lichen;
  return vec4(col, h);
}`;

// u goes once around the trunk, v along it: long shaggy strips like Japanese cedar.
const BARK = /* glsl */ `
vec4 surface(vec2 uv, out float rough) {
  vec2 w = uv + vec2(0.035 * (fbm(uv, vec2(4, 3), 4) - 0.5), 0.0);
  float strips = ridged(w, vec2(11, 2), 3);
  float strands = ridged(w + 0.3, vec2(34, 4), 4);
  float fibre = fbm(w, vec2(130, 7), 3);
  float gap = smoothstep(0.3, 0.62, strips);
  float h = 0.55 * gap * strips + 0.27 * strands + 0.12 * fibre;
  vec3 col = mix(vec3(0.028, 0.02, 0.015), vec3(0.158, 0.128, 0.104), smoothstep(0.25, 0.75, h));
  col = mix(col, vec3(0.2, 0.18, 0.155), 0.6 * smoothstep(0.42, 0.7, fbm(uv, vec2(5, 5), 5)) * gap);
  col *= 0.65 + 0.7 * fibre;
  rough = 0.95;
  return vec4(col, h);
}`;

// Weathered timber, the grain running along v.
const WOOD = /* glsl */ `
vec4 surface(vec2 uv, out float rough) {
  float bend = fbm(uv, vec2(3, 2), 4);
  float x = uv.x + 0.06 * bend;
  float rings = 0.5 + 0.5 * sin(6.2831853 * (x * 26.0 + 1.1 * bend));
  float fibre = fbm(vec2(x, uv.y), vec2(110, 5), 4);
  float split = smoothstep(0.13, 0.24, vn(vec2(x, uv.y) * vec2(46, 3), vec2(46, 3)));
  float h = 0.2 * rings + 0.6 * fibre;
  h *= mix(0.35, 1.0, split);
  vec3 col = mix(vec3(0.105, 0.072, 0.048), vec3(0.27, 0.215, 0.165), 0.16 * rings + 0.95 * fibre);
  float grey = smoothstep(0.35, 0.65, fbm(uv + 0.4, vec2(4, 3), 5));
  col = mix(col, vec3(dot(col, vec3(0.34))) * vec3(1.03, 1.0, 0.95), 0.45 + 0.4 * grey);
  col *= mix(0.4, 1.0, split);
  rough = 0.86;
  return vec4(col, h);
}`;

// Fallen leaves in layers over dark soil.
const LITTER = /* glsl */ `
vec4 surface(vec2 uv, out float rough) {
  float soil = fbm(uv, vec2(24), 5);
  vec4 o = vec4(vec3(0.035, 0.026, 0.018) * (0.5 + soil), 0.15 * soil);
  for (int layer = 0; layer < 5; layer++) {
    vec2 per = vec2(11.0 + float(layer) * 2.0);
    vec2 p = uv * per + float(layer) * 0.37;
    vec2 i = floor(p), f = fract(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 id = mod(i + vec2(x, y), per);
      vec2 r = hash2(id + float(layer) * 31.0), r2 = hash2(id + 91.0 + float(layer) * 13.0);
      vec2 d = vec2(x, y) + r - f;
      float a = r2.x * 6.2831853;
      d = mat2(cos(a), -sin(a), sin(a), cos(a)) * d;
      d.y += 0.25 * d.x * d.x;
      float len = 0.42 + 0.25 * r2.y;
      float t = d.x / len;
      float half_ = 0.21 * (1.0 - t * t) * (1.0 + 0.3 * t);
      if (abs(t) < 1.0 && abs(d.y) < half_) {
        float rib = smoothstep(0.0, 0.02, abs(d.y));
        float vein = 0.85 + 0.15 * smoothstep(-0.2, 0.6, sin((abs(d.y) * 1.1 - d.x) * 70.0));
        vec3 c = mix(vec3(0.095, 0.052, 0.024), vec3(0.24, 0.15, 0.062), r2.y);
        c = mix(c, vec3(0.13, 0.115, 0.085), step(0.72, r.x));
        c *= (0.62 + 0.38 * rib) * vein * (0.55 + 0.12 * float(layer));
        o = vec4(c, 0.3 + 0.1 * float(layer) + 0.14 * abs(d.y) / half_ + 0.03 * rib);
      }
    }
  }
  rough = 0.8;
  return o;
}`;

/**
 * Sun through the canopy (komorebi). Every hole between the leaves throws a round picture of the
 * sun, so the light falls as soft overlapping discs, gathered where the canopy is thin.
 * Red: the discs, blue: where the canopy is thin.
 */
const COOKIE = /* glsl */ `
vec4 surface(vec2 uv, out float rough) {
  float thin = smoothstep(0.36, 0.62, fbm(uv, vec2(4), 4));
  float light = 0.0;
  for (int layer = 0; layer < 4; layer++) {
    vec2 per = vec2(13.0 + float(layer) * 7.0);
    vec2 p = uv * per + float(layer) * 0.41;
    vec2 i = floor(p), f = fract(p);
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 id = mod(i + vec2(x, y), per);
      vec2 r = hash2(id + float(layer) * 23.0), r2 = hash2(id + 57.0 + float(layer) * 11.0);
      float radius = 0.2 + 0.34 * r2.x;
      float d = length(vec2(x, y) + r - f);
      float here = step(r2.y, 0.16 + 0.62 * thin);
      light += here * (0.55 + 0.45 * r.x) * (1.0 - smoothstep(radius * 0.62, radius, d));
    }
  }
  rough = 1.0;
  return vec4(min(light, 1.25) / 1.25, 0.0, thin, 1.0);
}`;

export class SurfaceBaker {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  private readonly anisotropy: number;

  constructor(private readonly renderer: THREE.WebGLRenderer, private readonly size: number) {
    this.scene.add(this.quad);
    this.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }

  private draw(size: number, type: THREE.TextureDataType, fragment: string, uniforms: Record<string, THREE.IUniform>) {
    const target = new THREE.WebGLRenderTarget(size, size, {
      type,
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
      anisotropy: this.anisotropy,
    });
    const material = new THREE.ShaderMaterial({
      uniforms,
      depthTest: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: fragment,
    });
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.scene, this.camera);
    this.renderer.setRenderTarget(null);
    material.dispose();
    return target.texture;
  }

  private bake(source: string, relief: number, size = this.size): Surface {
    const map = this.draw(
      size,
      THREE.HalfFloatType,
      `varying vec2 vUv; ${NOISE} ${source} void main() { float r; gl_FragColor = surface(vUv, r); }`,
      {},
    );
    const normalMap = this.draw(
      size,
      THREE.UnsignedByteType,
      `varying vec2 vUv; uniform sampler2D uMap; uniform float uStep; uniform float uRelief;
      ${NOISE} ${source}
      float h(vec2 o) { return texture2D(uMap, vUv + o * uStep, 0.0).a; }
      void main() {
        float r; surface(vUv, r);
        vec2 g = vec2(h(vec2(1, 0)) - h(vec2(-1, 0)), h(vec2(0, 1)) - h(vec2(0, -1)));
        vec3 n = normalize(vec3(-g * uRelief, 1.0));
        gl_FragColor = vec4(n.xy * 0.5 + 0.5, r, 1.0);
      }`,
      { uMap: { value: map }, uStep: { value: 1 / size }, uRelief: { value: relief * (size / 1024) } },
    );
    return { map, normalMap };
  }

  rock = () => this.bake(ROCK, 13);
  bark = () => this.bake(BARK, 9);
  wood = () => this.bake(WOOD, 6);
  litter = () => this.bake(LITTER, 7);
  cookie = () => this.bake(COOKIE, 1, 512).map;

  dispose(): void {
    this.quad.geometry.dispose();
  }
}
