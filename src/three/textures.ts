import * as THREE from 'three';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function configureTexture(
  tex: THREE.CanvasTexture,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  tex.needsUpdate = true;
  return tex;
}

export function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const hCtx = heightCanvas.getContext('2d')!;
  const src = hCtx.getImageData(0, 0, w, h).data;

  const normalCanvas = document.createElement('canvas');
  normalCanvas.width = w;
  normalCanvas.height = h;
  const nCtx = normalCanvas.getContext('2d')!;
  const out = nCtx.createImageData(w, h);
  const dst = out.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dX = tr + 2 * r + br - (tl + 2 * l + bl);
      const dY = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  nCtx.putImageData(out, 0, 0);
  return configureTexture(
    new THREE.CanvasTexture(normalCanvas),
    false,
    maxAnisotropy,
    repeatX,
    repeatY,
  );
}

export interface TextureBundle {
  floorMap: THREE.CanvasTexture;
  floorBump: THREE.CanvasTexture;
  floorNormalMap: THREE.CanvasTexture;
  floorRoughnessMap: THREE.CanvasTexture;
  floorAoMap: THREE.CanvasTexture;
  deskMap: THREE.CanvasTexture;
  deskBump: THREE.CanvasTexture;
  deskNormalMap: THREE.CanvasTexture;
  deskRoughnessMap: THREE.CanvasTexture;
  wallMap: THREE.CanvasTexture;
  wallNormalMap: THREE.CanvasTexture;
  ceilingMap: THREE.CanvasTexture;
  curtainMap: THREE.CanvasTexture;
  curtainNormalMap: THREE.CanvasTexture;
  curtainRoughnessMap: THREE.CanvasTexture;
  chalkboardWithNotesMap: THREE.CanvasTexture;
  chalkboardCleanMap: THREE.CanvasTexture;
  chalkboardRoughnessMap: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
  paperShadowMap: THREE.CanvasTexture;
  flameHaloMap: THREE.CanvasTexture;
  dustSpriteMap: THREE.CanvasTexture;
  dispose: () => void;
}

export function createStudioTextures(maxAnisotropy: number): TextureBundle {
  const rand = mulberry32(20261210);

  // 1. Classroom Parquet Wood Flooring (Base Color, Bump, Normal, Roughness, Room AO)
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = 512;
  floorCanvas.height = 512;
  const fCtx = floorCanvas.getContext('2d')!;

  const floorBumpCanvas = document.createElement('canvas');
  floorBumpCanvas.width = 512;
  floorBumpCanvas.height = 512;
  const fbCtx = floorBumpCanvas.getContext('2d')!;

  const floorRoughCanvas = document.createElement('canvas');
  floorRoughCanvas.width = 512;
  floorRoughCanvas.height = 512;
  const frCtx = floorRoughCanvas.getContext('2d')!;

  fCtx.fillStyle = '#926942';
  fCtx.fillRect(0, 0, 512, 512);
  fbCtx.fillStyle = '#bcbcbc';
  fbCtx.fillRect(0, 0, 512, 512);
  frCtx.fillStyle = '#626262';
  frCtx.fillRect(0, 0, 512, 512);

  const plankRows = 16;
  const plankH = 512 / plankRows;
  for (let r = 0; r < plankRows; r++) {
    const y = r * plankH;
    const cols = 4;
    const offset = (r % 2) * 64 + (r % 3) * 28;
    for (let c = -1; c <= cols; c++) {
      const w = 512 / cols;
      const x = c * w + offset;
      const tone = (rand() - 0.5) * 26;
      const red = Math.round(148 + tone);
      const green = Math.round(105 + tone * 0.75);
      const blue = Math.round(66 + tone * 0.52);
      fCtx.fillStyle = `rgb(${red}, ${green}, ${blue})`;
      fCtx.fillRect(x, y, w, plankH);

      const bumpBase = Math.round(176 + (rand() - 0.5) * 24);
      fbCtx.fillStyle = `rgb(${bumpBase},${bumpBase},${bumpBase})`;
      fbCtx.fillRect(x, y, w, plankH);

      // Varnished wood plank roughness varies subtly per plank (76..126 -> ~0.30..0.49)
      const roughBase = Math.round(82 + rand() * 44);
      frCtx.fillStyle = `rgb(${roughBase},${roughBase},${roughBase})`;
      frCtx.fillRect(x, y, w, plankH);

      // Wood grain lines inside each plank
      for (let g = 0; g < 16; g++) {
        const gy = y + 2 + rand() * (plankH - 4);
        const alpha = 0.05 + rand() * 0.1;
        fCtx.strokeStyle =
          rand() > 0.45
            ? `rgba(55,32,14,${alpha})`
            : `rgba(218,178,128,${alpha * 0.65})`;
        fCtx.lineWidth = 0.8 + rand() * 1.2;
        fCtx.beginPath();
        fCtx.moveTo(x + 2, gy);
        fCtx.bezierCurveTo(
          x + w * 0.33,
          gy + (rand() - 0.5) * 3,
          x + w * 0.66,
          gy + (rand() - 0.5) * 3,
          x + w - 2,
          gy,
        );
        fCtx.stroke();

        fbCtx.strokeStyle = `rgba(115,115,115,${alpha * 0.85})`;
        fbCtx.lineWidth = 1;
        fbCtx.beginPath();
        fbCtx.moveTo(x + 2, gy);
        fbCtx.lineTo(x + w - 2, gy);
        fbCtx.stroke();

        // Grain ridges slightly alter roughness for realistic sunlight sheen
        const gRough = rand() > 0.5 ? 145 : 70;
        frCtx.strokeStyle = `rgba(${gRough},${gRough},${gRough},${alpha * 0.9})`;
        frCtx.lineWidth = 1.1;
        frCtx.beginPath();
        frCtx.moveTo(x + 2, gy);
        frCtx.lineTo(x + w - 2, gy);
        frCtx.stroke();
      }

      // Plank seams (recessed & matte)
      fCtx.strokeStyle = 'rgba(38, 23, 10, 0.64)';
      fCtx.lineWidth = 1.5;
      fCtx.strokeRect(x, y, w, plankH);

      fbCtx.strokeStyle = 'rgb(36,36,36)';
      fbCtx.lineWidth = 2.2;
      fbCtx.strokeRect(x, y, w, plankH);

      frCtx.strokeStyle = 'rgb(228,228,228)';
      frCtx.lineWidth = 2;
      frCtx.strokeRect(x, y, w, plankH);
    }
  }

  // Subtle floor polish variation patches (worn foot-traffic aisle vs glossier edges)
  for (let i = 0; i < 26; i++) {
    const px = rand() * 512;
    const py = rand() * 512;
    const pr = 34 + rand() * 68;
    const grad = frCtx.createRadialGradient(px, py, 4, px, py, pr);
    const val = rand() > 0.5 ? 132 : 74;
    grad.addColorStop(0, `rgba(${val},${val},${val},0.24)`);
    grad.addColorStop(1, `rgba(${val},${val},${val},0)`);
    frCtx.fillStyle = grad;
    frCtx.fillRect(px - pr, py - pr, pr * 2, pr * 2);
  }

  const floorMap = configureTexture(
    new THREE.CanvasTexture(floorCanvas),
    true,
    maxAnisotropy,
    6,
    8,
  );
  const floorBump = configureTexture(
    new THREE.CanvasTexture(floorBumpCanvas),
    false,
    maxAnisotropy,
    6,
    8,
  );
  const floorNormalMap = heightCanvasToNormalTexture(
    floorBumpCanvas,
    1.65,
    maxAnisotropy,
    6,
    8,
  );
  const floorRoughnessMap = configureTexture(
    new THREE.CanvasTexture(floorRoughCanvas),
    false,
    maxAnisotropy,
    6,
    8,
  );

  // Room-wide Floor Perimeter AO Map (applied via uv1 with repeat 1x1)
  const floorAoCanvas = document.createElement('canvas');
  floorAoCanvas.width = 512;
  floorAoCanvas.height = 512;
  const faoCtx = floorAoCanvas.getContext('2d')!;
  faoCtx.fillStyle = '#ffffff';
  faoCtx.fillRect(0, 0, 512, 512);

  // Wall-floor edge ambient occlusion gradients (left window wall, right corridor wall, front/back)
  const leftGrad = faoCtx.createLinearGradient(0, 0, 44, 0);
  leftGrad.addColorStop(0, 'rgba(20, 14, 10, 0.52)');
  leftGrad.addColorStop(1, 'rgba(20, 14, 10, 0)');
  faoCtx.fillStyle = leftGrad;
  faoCtx.fillRect(0, 0, 44, 512);

  const rightGrad = faoCtx.createLinearGradient(512, 0, 468, 0);
  rightGrad.addColorStop(0, 'rgba(20, 14, 10, 0.52)');
  rightGrad.addColorStop(1, 'rgba(20, 14, 10, 0)');
  faoCtx.fillStyle = rightGrad;
  faoCtx.fillRect(468, 0, 44, 512);

  const topGrad = faoCtx.createLinearGradient(0, 0, 0, 74);
  topGrad.addColorStop(0, 'rgba(20, 14, 10, 0.56)');
  topGrad.addColorStop(1, 'rgba(20, 14, 10, 0)');
  faoCtx.fillStyle = topGrad;
  faoCtx.fillRect(0, 0, 512, 74);

  const botGrad = faoCtx.createLinearGradient(0, 512, 0, 448);
  botGrad.addColorStop(0, 'rgba(20, 14, 10, 0.6)');
  botGrad.addColorStop(1, 'rgba(20, 14, 10, 0)');
  faoCtx.fillStyle = botGrad;
  faoCtx.fillRect(0, 448, 512, 64);

  const floorAoMap = new THREE.CanvasTexture(floorAoCanvas);
  floorAoMap.channel = 1; // uses geometry uv1
  floorAoMap.wrapS = THREE.ClampToEdgeWrapping;
  floorAoMap.wrapT = THREE.ClampToEdgeWrapping;
  floorAoMap.needsUpdate = true;

  // 2. Desk Laminated Birch Wood Grain + Normal + Roughness
  const deskCanvas = document.createElement('canvas');
  deskCanvas.width = 512;
  deskCanvas.height = 512;
  const dCtx = deskCanvas.getContext('2d')!;

  const deskBumpCanvas = document.createElement('canvas');
  deskBumpCanvas.width = 512;
  deskBumpCanvas.height = 512;
  const dbCtx = deskBumpCanvas.getContext('2d')!;

  const deskRoughCanvas = document.createElement('canvas');
  deskRoughCanvas.width = 512;
  deskRoughCanvas.height = 512;
  const drCtx = deskRoughCanvas.getContext('2d')!;

  const deskGrad = dCtx.createLinearGradient(0, 0, 512, 512);
  deskGrad.addColorStop(0, '#cfa56e');
  deskGrad.addColorStop(0.5, '#c4965d');
  deskGrad.addColorStop(1, '#ba8b52');
  dCtx.fillStyle = deskGrad;
  dCtx.fillRect(0, 0, 512, 512);

  dbCtx.fillStyle = 'rgb(160,160,160)';
  dbCtx.fillRect(0, 0, 512, 512);

  drCtx.fillStyle = 'rgb(106,106,106)';
  drCtx.fillRect(0, 0, 512, 512);

  for (let i = 0; i < 190; i++) {
    const y = rand() * 512;
    const alpha = 0.04 + rand() * 0.08;
    dCtx.strokeStyle =
      rand() > 0.35
        ? `rgba(110, 72, 34, ${alpha})`
        : `rgba(240, 210, 165, ${alpha * 0.7})`;
    dCtx.lineWidth = 1 + rand() * 2.5;
    dCtx.beginPath();
    dCtx.moveTo(0, y);
    dCtx.bezierCurveTo(
      170,
      y + (rand() - 0.5) * 14,
      340,
      y + (rand() - 0.5) * 14,
      512,
      y + (rand() - 0.5) * 6,
    );
    dCtx.stroke();

    dbCtx.strokeStyle = `rgba(124, 124, 124, ${alpha * 1.15})`;
    dbCtx.lineWidth = 1.2;
    dbCtx.beginPath();
    dbCtx.moveTo(0, y);
    dbCtx.lineTo(512, y);
    dbCtx.stroke();

    const rShade = rand() > 0.5 ? 142 : 84;
    drCtx.strokeStyle = `rgba(${rShade}, ${rShade}, ${rShade}, ${alpha * 1.1})`;
    drCtx.lineWidth = 1.4;
    drCtx.beginPath();
    drCtx.moveTo(0, y);
    drCtx.lineTo(512, y);
    drCtx.stroke();
  }

  // Subtle desk edge wear / border patina
  dCtx.strokeStyle = 'rgba(85, 55, 28, 0.16)';
  dCtx.lineWidth = 16;
  dCtx.strokeRect(8, 8, 496, 496);

  drCtx.strokeStyle = 'rgba(165, 165, 165, 0.4)';
  drCtx.lineWidth = 18;
  drCtx.strokeRect(9, 9, 494, 494);

  const deskMap = configureTexture(
    new THREE.CanvasTexture(deskCanvas),
    true,
    maxAnisotropy,
    1,
    1,
  );
  const deskBump = configureTexture(
    new THREE.CanvasTexture(deskBumpCanvas),
    false,
    maxAnisotropy,
    1,
    1,
  );
  const deskNormalMap = heightCanvasToNormalTexture(
    deskBumpCanvas,
    1.15,
    maxAnisotropy,
    1,
    1,
  );
  const deskRoughnessMap = configureTexture(
    new THREE.CanvasTexture(deskRoughCanvas),
    false,
    maxAnisotropy,
    1,
    1,
  );

  // 3. Chalkboard Textures (with notes & clean)
  const makeChalkboard = (withNotes: boolean): THREE.CanvasTexture => {
    const cb = document.createElement('canvas');
    cb.width = 1024;
    cb.height = 384;
    const ctx = cb.getContext('2d')!;

    const grad = ctx.createLinearGradient(0, 0, 1024, 384);
    grad.addColorStop(0, '#193127');
    grad.addColorStop(0.5, '#1f3a2e');
    grad.addColorStop(1, '#172c23');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 1024, 384);

    for (let i = 0; i < 45; i++) {
      const x = rand() * 1024;
      const y = rand() * 340;
      const r = 40 + rand() * 100;
      const dust = ctx.createRadialGradient(x, y, 4, x, y, r);
      dust.addColorStop(0, `rgba(225, 232, 226, ${0.025 + rand() * 0.04})`);
      dust.addColorStop(1, 'rgba(225, 232, 226, 0)');
      ctx.fillStyle = dust;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    const bottomDust = ctx.createLinearGradient(0, 320, 0, 384);
    bottomDust.addColorStop(0, 'rgba(220,230,220,0)');
    bottomDust.addColorStop(1, 'rgba(220,230,220,0.14)');
    ctx.fillStyle = bottomDust;
    ctx.fillRect(0, 320, 1024, 64);

    if (withNotes) {
      ctx.save();
      ctx.fillStyle = 'rgba(236, 240, 234, 0.76)';
      ctx.strokeStyle = 'rgba(236, 240, 234, 0.65)';
      ctx.font = '600 22px "Noto Sans JP", sans-serif';
      ctx.fillText('10月24日（金）', 870, 52);
      ctx.font = '500 18px "Noto Sans JP", sans-serif';
      ctx.fillText('日直：高橋・佐藤', 865, 86);

      ctx.font = '600 24px "Noto Sans JP", sans-serif';
      ctx.fillText('放課後ホームルーム連絡', 62, 58);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(62, 70);
      ctx.lineTo(350, 70);
      ctx.stroke();

      ctx.font = '400 18px "Noto Sans JP", sans-serif';
      ctx.fillStyle = 'rgba(232, 238, 230, 0.68)';
      ctx.fillText('・文化祭準備：体育館ステージ照明確認 16:30〜', 68, 114);
      ctx.fillText('・教室施錠・火気厳禁（備品管理徹底）', 68, 148);
      ctx.fillStyle = 'rgba(242, 198, 128, 0.75)';
      ctx.fillText('※ 2年B組 進路希望調査 提出締切 月曜朝', 68, 188);

      ctx.strokeStyle = 'rgba(220, 235, 225, 0.35)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(580, 195, 72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(580, 123);
      ctx.lineTo(518, 231);
      ctx.lineTo(642, 231);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    }

    return configureTexture(new THREE.CanvasTexture(cb), true, maxAnisotropy, 1, 1);
  };

  const chalkboardWithNotesMap = makeChalkboard(true);
  const chalkboardCleanMap = makeChalkboard(false);

  const cbRough = document.createElement('canvas');
  cbRough.width = 256;
  cbRough.height = 128;
  const cbrCtx = cbRough.getContext('2d')!;
  cbrCtx.fillStyle = 'rgb(185,185,185)';
  cbrCtx.fillRect(0, 0, 256, 128);
  for (let i = 0; i < 30; i++) {
    cbrCtx.fillStyle = `rgba(225,225,225,${0.05 + rand() * 0.1})`;
    cbrCtx.beginPath();
    cbrCtx.arc(rand() * 256, rand() * 128, 14 + rand() * 28, 0, Math.PI * 2);
    cbrCtx.fill();
  }
  const chalkboardRoughnessMap = configureTexture(
    new THREE.CanvasTexture(cbRough),
    false,
    maxAnisotropy,
    1,
    1,
  );

  // 4. Wall Plaster Texture + Subtle Micro-Stucco Normal Map
  const wallCanvas = document.createElement('canvas');
  wallCanvas.width = 256;
  wallCanvas.height = 256;
  const wCtx = wallCanvas.getContext('2d')!;
  wCtx.fillStyle = '#e6e1d6';
  wCtx.fillRect(0, 0, 256, 256);

  const wallHeightCanvas = document.createElement('canvas');
  wallHeightCanvas.width = 256;
  wallHeightCanvas.height = 256;
  const whCtx = wallHeightCanvas.getContext('2d')!;
  whCtx.fillStyle = '#808080';
  whCtx.fillRect(0, 0, 256, 256);

  for (let i = 0; i < 1800; i++) {
    const x = rand() * 256;
    const y = rand() * 256;
    const sz = 2 + rand() * 3;
    const shade = Math.round(215 + rand() * 28);
    wCtx.fillStyle = `rgba(${shade},${shade - 3},${shade - 10},0.16)`;
    wCtx.fillRect(x, y, sz, sz);

    const hShade = Math.round(108 + rand() * 44);
    whCtx.fillStyle = `rgba(${hShade},${hShade},${hShade},0.28)`;
    whCtx.fillRect(x, y, sz, sz);
  }
  const wallMap = configureTexture(
    new THREE.CanvasTexture(wallCanvas),
    true,
    maxAnisotropy,
    4,
    2,
  );
  const wallNormalMap = heightCanvasToNormalTexture(
    wallHeightCanvas,
    0.85,
    maxAnisotropy,
    4,
    2,
  );

  // 5. Ceiling Acoustic Tile Texture
  const ceilCanvas = document.createElement('canvas');
  ceilCanvas.width = 256;
  ceilCanvas.height = 256;
  const cCtx = ceilCanvas.getContext('2d')!;
  cCtx.fillStyle = '#e7e6e1';
  cCtx.fillRect(0, 0, 256, 256);
  cCtx.strokeStyle = 'rgba(130, 128, 122, 0.4)';
  cCtx.lineWidth = 2;
  cCtx.strokeRect(0, 0, 128, 256);
  cCtx.strokeRect(128, 0, 128, 256);
  for (let i = 0; i < 450; i++) {
    cCtx.fillStyle = 'rgba(95,95,90,0.22)';
    cCtx.fillRect(rand() * 256, rand() * 256, 1.5, 1.5);
  }
  const ceilingMap = configureTexture(
    new THREE.CanvasTexture(ceilCanvas),
    true,
    maxAnisotropy,
    7,
    10,
  );

  // 6. Curtain Fine Sheer-Linen Weave (Albedo, Normal, Roughness)
  const curtSize = 512;
  const curtCanvas = document.createElement('canvas');
  curtCanvas.width = curtSize;
  curtCanvas.height = curtSize;
  const cuCtx = curtCanvas.getContext('2d')!;

  const curtHeightCanvas = document.createElement('canvas');
  curtHeightCanvas.width = curtSize;
  curtHeightCanvas.height = curtSize;
  const chCtx = curtHeightCanvas.getContext('2d')!;

  const curtRoughCanvas = document.createElement('canvas');
  curtRoughCanvas.width = curtSize;
  curtRoughCanvas.height = curtSize;
  const crCtx = curtRoughCanvas.getContext('2d')!;

  const cImg = cuCtx.createImageData(curtSize, curtSize);
  const hImg = chCtx.createImageData(curtSize, curtSize);
  const rImg = crCtx.createImageData(curtSize, curtSize);

  const warpSlub = new Float32Array(curtSize);
  const weftSlub = new Float32Array(curtSize);
  for (let i = 0; i < curtSize; i++) {
    warpSlub[i] = (rand() - 0.5) * 1.0 + Math.sin(i * 0.27) * 0.35;
    weftSlub[i] = (rand() - 0.5) * 1.0 + Math.cos(i * 0.23) * 0.35;
  }

  for (let y = 0; y < curtSize; y++) {
    const weftCell = Math.floor(y / 2);
    const weftPhase = (y % 2) === 0 ? 1.0 : -0.6;
    const weftVar = weftSlub[weftCell % curtSize];
    for (let x = 0; x < curtSize; x++) {
      const warpCell = Math.floor(x / 2);
      const warpPhase = (x % 2) === 0 ? 1.0 : -0.6;
      const warpVar = warpSlub[warpCell % curtSize];

      // Plain over-under basket weave micro-pattern
      const checker = ((warpCell + weftCell) & 1) === 0 ? 1 : -1;
      const threadHighlight = checker > 0 ? warpPhase * 0.65 : weftPhase * 0.65;
      const slub = (warpVar + weftVar) * 0.5;
      const fineGrain = (rand() - 0.5) * 0.9;

      // Pale ivory / warm cream linen base (#efe9dc avg)
      const baseLum = 236 + threadHighlight * 8 + slub * 5 + fineGrain * 4;
      const idx = (y * curtSize + x) * 4;
      cImg.data[idx] = Math.min(255, Math.max(200, Math.round(baseLum + 5)));
      cImg.data[idx + 1] = Math.min(255, Math.max(194, Math.round(baseLum - 1)));
      cImg.data[idx + 2] = Math.min(255, Math.max(182, Math.round(baseLum - 12)));
      cImg.data[idx + 3] = 255;

      // Subtle woven thread relief for normal map
      const hVal = Math.min(
        255,
        Math.max(40, Math.round(132 + threadHighlight * 28 + slub * 10 + fineGrain * 6)),
      );
      hImg.data[idx] = hVal;
      hImg.data[idx + 1] = hVal;
      hImg.data[idx + 2] = hVal;
      hImg.data[idx + 3] = 255;

      // Strictly matte linen roughness (216..248 -> ~0.85..0.97)
      const rVal = Math.min(
        250,
        Math.max(212, Math.round(234 - threadHighlight * 10 + fineGrain * 7)),
      );
      rImg.data[idx] = rVal;
      rImg.data[idx + 1] = rVal;
      rImg.data[idx + 2] = rVal;
      rImg.data[idx + 3] = 255;
    }
  }

  cuCtx.putImageData(cImg, 0, 0);
  chCtx.putImageData(hImg, 0, 0);
  crCtx.putImageData(rImg, 0, 0);

  const curtainMap = configureTexture(
    new THREE.CanvasTexture(curtCanvas),
    true,
    maxAnisotropy,
    3,
    5,
  );
  const curtainNormalMap = heightCanvasToNormalTexture(
    curtHeightCanvas,
    0.72,
    maxAnisotropy,
    3,
    5,
  );
  const curtainRoughnessMap = configureTexture(
    new THREE.CanvasTexture(curtRoughCanvas),
    false,
    maxAnisotropy,
    3,
    5,
  );

  // 7. Contact Shadow Radial Texture (gentle grounding complementing GTAO + PCF shadows)
  const csCanvas = document.createElement('canvas');
  csCanvas.width = 128;
  csCanvas.height = 128;
  const csCtx = csCanvas.getContext('2d')!;
  const csGrad = csCtx.createRadialGradient(64, 64, 8, 64, 64, 62);
  csGrad.addColorStop(0, 'rgba(0, 0, 0, 0.56)');
  csGrad.addColorStop(0.55, 'rgba(0, 0, 0, 0.22)');
  csGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  csCtx.fillStyle = csGrad;
  csCtx.fillRect(0, 0, 128, 128);
  const contactShadowMap = new THREE.CanvasTexture(csCanvas);
  contactShadowMap.needsUpdate = true;

  // 7b. Soft Feathered Square Paper Ambient Shadow
  const psCanvas = document.createElement('canvas');
  psCanvas.width = 128;
  psCanvas.height = 128;
  const psCtx = psCanvas.getContext('2d')!;
  psCtx.clearRect(0, 0, 128, 128);
  for (let i = 0; i < 14; i++) {
    const pad = 4 + i * 1.1;
    const alpha = 0.032;
    psCtx.fillStyle = `rgba(18, 10, 4, ${alpha})`;
    psCtx.beginPath();
    psCtx.roundRect(pad, pad, 128 - pad * 2, 128 - pad * 2, 8);
    psCtx.fill();
  }
  const paperShadowMap = new THREE.CanvasTexture(psCanvas);
  paperShadowMap.needsUpdate = true;

  // 8. Flame Glow Halo Texture
  const haloCanvas = document.createElement('canvas');
  haloCanvas.width = 128;
  haloCanvas.height = 128;
  const hCtx = haloCanvas.getContext('2d')!;
  const hGrad = hCtx.createRadialGradient(64, 64, 2, 64, 64, 62);
  hGrad.addColorStop(0, 'rgba(255, 245, 200, 1)');
  hGrad.addColorStop(0.22, 'rgba(255, 185, 70, 0.72)');
  hGrad.addColorStop(0.55, 'rgba(255, 110, 20, 0.24)');
  hGrad.addColorStop(1, 'rgba(255, 80, 0, 0)');
  hCtx.fillStyle = hGrad;
  hCtx.fillRect(0, 0, 128, 128);
  const flameHaloMap = new THREE.CanvasTexture(haloCanvas);
  flameHaloMap.colorSpace = THREE.SRGBColorSpace;
  flameHaloMap.needsUpdate = true;

  // 9. Dust Mote Bokeh Sprite Texture
  const dustCanvas = document.createElement('canvas');
  dustCanvas.width = 64;
  dustCanvas.height = 64;
  const duCtx = dustCanvas.getContext('2d')!;
  const duGrad = duCtx.createRadialGradient(32, 32, 1, 32, 32, 30);
  duGrad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  duGrad.addColorStop(0.35, 'rgba(255, 252, 240, 0.65)');
  duGrad.addColorStop(0.75, 'rgba(255, 245, 220, 0.14)');
  duGrad.addColorStop(1, 'rgba(255, 245, 220, 0)');
  duCtx.fillStyle = duGrad;
  duCtx.fillRect(0, 0, 64, 64);
  const dustSpriteMap = new THREE.CanvasTexture(dustCanvas);
  dustSpriteMap.needsUpdate = true;

  return {
    floorMap,
    floorBump,
    floorNormalMap,
    floorRoughnessMap,
    floorAoMap,
    deskMap,
    deskBump,
    deskNormalMap,
    deskRoughnessMap,
    wallMap,
    wallNormalMap,
    ceilingMap,
    curtainMap,
    curtainNormalMap,
    curtainRoughnessMap,
    chalkboardWithNotesMap,
    chalkboardCleanMap,
    chalkboardRoughnessMap,
    contactShadowMap,
    paperShadowMap,
    flameHaloMap,
    dustSpriteMap,
    dispose: () => {
      floorMap.dispose();
      floorBump.dispose();
      floorNormalMap.dispose();
      floorRoughnessMap.dispose();
      floorAoMap.dispose();
      deskMap.dispose();
      deskBump.dispose();
      deskNormalMap.dispose();
      deskRoughnessMap.dispose();
      wallMap.dispose();
      wallNormalMap.dispose();
      ceilingMap.dispose();
      curtainMap.dispose();
      curtainNormalMap.dispose();
      curtainRoughnessMap.dispose();
      chalkboardWithNotesMap.dispose();
      chalkboardCleanMap.dispose();
      chalkboardRoughnessMap.dispose();
      contactShadowMap.dispose();
      paperShadowMap.dispose();
      flameHaloMap.dispose();
      dustSpriteMap.dispose();
    },
  };
}

export function createFallbackMagicCircleCanvas(): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#f5ead2';
  ctx.fillRect(0, 0, 1024, 1024);

  const cx = 512;
  const cy = 512;
  ctx.strokeStyle = '#261812';
  ctx.lineWidth = 7;

  ctx.beginPath();
  ctx.arc(cx, cy, 430, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 404, 0, Math.PI * 2);
  ctx.stroke();

  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx, cy, 290, 0, Math.PI * 2);
  ctx.stroke();

  for (let t = 0; t < 2; t++) {
    ctx.beginPath();
    for (let i = 0; i < 3; i++) {
      const a = (i * 2 * Math.PI) / 3 + t * Math.PI - Math.PI / 2;
      const x = cx + Math.cos(a) * 286;
      const y = cy + Math.sin(a) * 286;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
    ctx.stroke();
  }

  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3 - Math.PI / 2;
    const sx = cx + Math.cos(a) * 347;
    const sy = cy + Math.sin(a) * 347;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(sx, sy, 56, 0, Math.PI * 2);
    ctx.stroke();
  }

  return canvas;
}

export function buildPaperAndMagicTextures(
  imageSource: HTMLImageElement | HTMLCanvasElement,
  paperTintHex: string,
  circleScale: number,
  maxAnisotropy: number,
): {
  paperTexture: THREE.CanvasTexture;
  circleTexture: THREE.CanvasTexture;
  emissiveMaskTexture: THREE.CanvasTexture;
} {
  const rand = mulberry32(991122);
  const size = 1024;

  const paperCanvas = document.createElement('canvas');
  paperCanvas.width = size;
  paperCanvas.height = size;
  const pCtx = paperCanvas.getContext('2d')!;

  pCtx.fillStyle = paperTintHex;
  pCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const len = 4 + rand() * 14;
    const ang = rand() * Math.PI * 2;
    pCtx.strokeStyle =
      rand() > 0.5
        ? `rgba(255, 252, 244, ${0.08 + rand() * 0.12})`
        : `rgba(130, 105, 72, ${0.03 + rand() * 0.06})`;
    pCtx.lineWidth = 0.8 + rand() * 0.8;
    pCtx.beginPath();
    pCtx.moveTo(x, y);
    pCtx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    pCtx.stroke();
  }

  const edgeGrad = pCtx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.34,
    size / 2,
    size / 2,
    size * 0.72,
  );
  edgeGrad.addColorStop(0, 'rgba(0,0,0,0)');
  edgeGrad.addColorStop(1, 'rgba(95,72,42,0.14)');
  pCtx.fillStyle = edgeGrad;
  pCtx.fillRect(0, 0, size, size);

  const circleCanvas = document.createElement('canvas');
  circleCanvas.width = size;
  circleCanvas.height = size;
  const cCtx = circleCanvas.getContext('2d')!;

  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = size;
  maskCanvas.height = size;
  const mCtx = maskCanvas.getContext('2d')!;
  mCtx.fillStyle = '#000000';
  mCtx.fillRect(0, 0, size, size);

  const tmpCanvas = document.createElement('canvas');
  tmpCanvas.width = size;
  tmpCanvas.height = size;
  const tCtx = tmpCanvas.getContext('2d')!;
  tCtx.clearRect(0, 0, size, size);

  const srcW =
    'naturalWidth' in imageSource
      ? imageSource.naturalWidth || imageSource.width
      : imageSource.width;
  const srcH =
    'naturalHeight' in imageSource
      ? imageSource.naturalHeight || imageSource.height
      : imageSource.height;
  const aspect = srcW / Math.max(1, srcH);

  const maxDraw = size * Math.max(0.4, Math.min(1.18, circleScale));
  let drawW = maxDraw;
  let drawH = maxDraw;
  if (aspect > 1) {
    drawH = maxDraw / aspect;
  } else if (aspect < 1) {
    drawW = maxDraw * aspect;
  }
  const dx = (size - drawW) / 2;
  const dy = (size - drawH) / 2;

  tCtx.drawImage(imageSource, dx, dy, drawW, drawH);

  const imgData = tCtx.getImageData(0, 0, size, size);
  const src = imgData.data;
  const outCircle = cCtx.createImageData(size, size);
  const outMask = mCtx.createImageData(size, size);

  const cornerIdx = (Math.floor(dy + 4) * size + Math.floor(dx + 4)) * 4;
  const cornerLum =
    src[cornerIdx + 3] < 32
      ? 255
      : 0.299 * src[cornerIdx] +
        0.587 * src[cornerIdx + 1] +
        0.114 * src[cornerIdx + 2];
  const isLightBg = cornerLum >= 115;

  for (let i = 0; i < src.length; i += 4) {
    const r = src[i];
    const g = src[i + 1];
    const b = src[i + 2];
    const a = src[i + 3];

    if (a < 10) {
      outCircle.data[i + 3] = 0;
      outMask.data[i] = 0;
      outMask.data[i + 1] = 0;
      outMask.data[i + 2] = 0;
      outMask.data[i + 3] = 255;
      continue;
    }

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;

    if (isLightBg) {
      const inkStrength = Math.max(0, Math.min(1, (180 - lum) / 110)) * (a / 255);
      outCircle.data[i] = Math.round(r * 0.42);
      outCircle.data[i + 1] = Math.round(g * 0.34);
      outCircle.data[i + 2] = Math.round(b * 0.3);
      outCircle.data[i + 3] = Math.round(Math.min(1, inkStrength * 1.15) * 255);

      const maskVal = Math.round(inkStrength * 255);
      outMask.data[i] = maskVal;
      outMask.data[i + 1] = maskVal;
      outMask.data[i + 2] = maskVal;
      outMask.data[i + 3] = 255;
    } else {
      const inkStrength = Math.max(0, Math.min(1, (lum - 35) / 170)) * (a / 255);
      outCircle.data[i] = r;
      outCircle.data[i + 1] = g;
      outCircle.data[i + 2] = b;
      outCircle.data[i + 3] = Math.round(inkStrength * 255);

      const maskVal = Math.round(inkStrength * 255);
      outMask.data[i] = maskVal;
      outMask.data[i + 1] = maskVal;
      outMask.data[i + 2] = maskVal;
      outMask.data[i + 3] = 255;
    }
  }

  cCtx.putImageData(outCircle, 0, 0);
  mCtx.putImageData(outMask, 0, 0);

  const paperTexture = new THREE.CanvasTexture(paperCanvas);
  paperTexture.colorSpace = THREE.SRGBColorSpace;
  paperTexture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  paperTexture.needsUpdate = true;

  const circleTexture = new THREE.CanvasTexture(circleCanvas);
  circleTexture.colorSpace = THREE.SRGBColorSpace;
  circleTexture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  circleTexture.needsUpdate = true;

  const emissiveMaskTexture = new THREE.CanvasTexture(maskCanvas);
  emissiveMaskTexture.anisotropy = Math.min(8, Math.max(1, maxAnisotropy));
  emissiveMaskTexture.needsUpdate = true;

  return { paperTexture, circleTexture, emissiveMaskTexture };
}
