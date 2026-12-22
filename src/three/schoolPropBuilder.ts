import * as THREE from 'three';
import {
  BULLETIN_NOTICES_SPEC,
  FRONT_WALL_RECTS,
  type BulletinNoticeSpec,
  type NoticeTemplateKind,
} from '../studio/schoolProps';
import { heightCanvasToNormalTexture, type TextureBundle } from './textures';

export interface SchoolPropsRig {
  root: THREE.Group;
  clockGroup: THREE.Group;
  speakersGroup: THREE.Group;
  bulletinBoardsGroup: THREE.Group;
  noticesGroup: THREE.Group;
  otherEquipmentGroup: THREE.Group;
}

export function configurePropTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  maxAnisotropy: number,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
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

function createClockFaceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const cx = size / 2;
  const cy = size / 2;

  // Warm ivory school clock face with subtle radial vignette
  const bgGrad = ctx.createRadialGradient(cx, cy, 40, cx, cy, 250);
  bgGrad.addColorStop(0, '#fcf9f0');
  bgGrad.addColorStop(0.85, '#f2ecde');
  bgGrad.addColorStop(1, '#dfd6c4');
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, size, size);

  // Outer minute ring
  ctx.strokeStyle = '#33363b';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, cy, 224, 0, Math.PI * 2);
  ctx.stroke();

  // 60 tick marks
  for (let i = 0; i < 60; i++) {
    const ang = (i / 60) * Math.PI * 2 - Math.PI / 2;
    const isHour = i % 5 === 0;
    const rOut = 216;
    const rIn = isHour ? 194 : 205;
    ctx.strokeStyle = isHour ? '#1f2328' : '#575c63';
    ctx.lineWidth = isHour ? 4.5 : 2;
    ctx.beginPath();
    ctx.moveTo(cx + Math.cos(ang) * rIn, cy + Math.sin(ang) * rIn);
    ctx.lineTo(cx + Math.cos(ang) * rOut, cy + Math.sin(ang) * rOut);
    ctx.stroke();
  }

  // Hour numerals 1..12
  ctx.fillStyle = '#1b1e23';
  ctx.font = 'bold 34px "Noto Sans JP", "Hiragino Kaku Gothic ProN", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (let h = 1; h <= 12; h++) {
    const ang = (h / 12) * Math.PI * 2 - Math.PI / 2;
    const r = 158;
    ctx.fillText(String(h), cx + Math.cos(ang) * r, cy + Math.sin(ang) * r + 2);
  }

  // Subtle school dial branding
  ctx.fillStyle = '#5a5f68';
  ctx.font = '600 13px sans-serif';
  ctx.fillText('CITIZEN QUARTZ', cx, cy - 62);
  ctx.fillStyle = '#7b8089';
  ctx.font = '11px sans-serif';
  ctx.fillText('SCHOOL WALL CLOCK', cx, cy + 74);

  return configurePropTexture(c, true, maxAnisotropy);
}

function createSpeakerGrilleTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  ctx.fillStyle = '#d4d0c4';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#d0d0d0';
  hCtx.fillRect(0, 0, size, size);

  // Subtle horizontal acoustic grille slats & fine speaker perforation
  for (let y = 6; y < size; y += 8) {
    for (let x = 6; x < size; x += 8) {
      ctx.fillStyle = '#4f524e';
      ctx.beginPath();
      ctx.arc(x, y, 1.9, 0, Math.PI * 2);
      ctx.fill();

      hCtx.fillStyle = '#3c3c3c';
      hCtx.beginPath();
      hCtx.arc(x, y, 2.1, 0, Math.PI * 2);
      hCtx.fill();
    }
  }

  // Subtle inner speaker cone shadow behind mesh
  const coneGrad = ctx.createRadialGradient(128, 122, 16, 128, 122, 92);
  coneGrad.addColorStop(0, 'rgba(30, 32, 34, 0.28)');
  coneGrad.addColorStop(0.7, 'rgba(40, 42, 44, 0.14)');
  coneGrad.addColorStop(1, 'rgba(40, 42, 44, 0)');
  ctx.fillStyle = coneGrad;
  ctx.fillRect(0, 0, size, size);

  return {
    map: configurePropTexture(c, true, maxAnisotropy),
    normalMap: heightCanvasToNormalTexture(hCanvas, 1.15, maxAnisotropy),
  };
}

export function createCorkBoardTextures(maxAnisotropy: number): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  ctx.fillStyle = '#b48352';
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  // Deterministic cork granules
  let seed = 42197;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < 4200; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 1.5 + rand() * 5.2;
    const ry = 1.2 + rand() * 3.8;
    const rot = rand() * Math.PI;
    const tone = rand();

    if (tone < 0.34) {
      ctx.fillStyle = `rgba(124, 82, 44, ${0.32 + rand() * 0.28})`;
      hCtx.fillStyle = 'rgba(72, 72, 72, 0.55)';
    } else if (tone < 0.68) {
      ctx.fillStyle = `rgba(206, 162, 110, ${0.30 + rand() * 0.28})`;
      hCtx.fillStyle = 'rgba(182, 182, 182, 0.55)';
    } else {
      ctx.fillStyle = `rgba(164, 114, 68, ${0.28 + rand() * 0.25})`;
      hCtx.fillStyle = 'rgba(136, 136, 136, 0.45)';
    }

    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.fillRect(-rx * 0.5, -ry * 0.5, rx, ry);
    ctx.restore();

    hCtx.save();
    hCtx.translate(x, y);
    hCtx.rotate(rot);
    hCtx.fillRect(-rx * 0.5, -ry * 0.5, rx, ry);
    hCtx.restore();
  }

  return {
    map: configurePropTexture(c, true, maxAnisotropy, 2, 1.5),
    normalMap: heightCanvasToNormalTexture(hCanvas, 1.4, maxAnisotropy, 2, 1.5),
  };
}

export function createClothBoardTextures(
  maxAnisotropy: number,
  baseColor = '#53685a',
  repeatX = 3,
  repeatY = 2.2,
): {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
} {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const hCanvas = document.createElement('canvas');
  hCanvas.width = size;
  hCanvas.height = size;
  const hCtx = hCanvas.getContext('2d')!;

  ctx.fillStyle = baseColor;
  ctx.fillRect(0, 0, size, size);
  hCtx.fillStyle = '#808080';
  hCtx.fillRect(0, 0, size, size);

  let seed = 88321;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let y = 0; y < size; y += 3) {
    ctx.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.04)' : 'rgba(15,24,18,0.06)';
    ctx.fillRect(0, y, size, 1.5);
    hCtx.fillStyle = y % 6 === 0 ? '#989898' : '#6c6c6c';
    hCtx.fillRect(0, y, size, 1.5);
  }
  for (let x = 0; x < size; x += 3) {
    ctx.fillStyle = x % 6 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(15,24,18,0.05)';
    ctx.fillRect(x, 0, 1.5, size);
    hCtx.fillStyle = x % 6 === 0 ? '#949494' : '#707070';
    hCtx.fillRect(x, 0, 1.5, size);
  }
  for (let i = 0; i < 600; i++) {
    ctx.fillStyle = `rgba(220,232,222,${0.03 + rand() * 0.05})`;
    ctx.fillRect(rand() * size, rand() * size, 2, 2);
  }

  return {
    map: configurePropTexture(c, true, maxAnisotropy, repeatX, repeatY),
    normalMap: heightCanvasToNormalTexture(hCanvas, 0.85, maxAnisotropy, repeatX, repeatY),
  };
}

export function createNoticeCanvasTexture(
  kind: NoticeTemplateKind,
  tintHex: string,
  maxAnisotropy: number,
  seedOffset: number,
): THREE.CanvasTexture {
  const isWide = kind === 'goal' || kind === 'photo' || kind === 'classDuty';
  const w = isWide ? 360 : 260;
  const h = isWide ? 220 : 340;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = tintHex;
  ctx.fillRect(0, 0, w, h);

  // Subtle paper fiber grain
  let seed = 13579 + seedOffset * 97;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 320; i++) {
    ctx.fillStyle =
      rand() > 0.5 ? 'rgba(120, 100, 75, 0.03)' : 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(rand() * w, rand() * h, 4 + rand() * 10, 1);
  }

  // Slight outer paper edge darkening
  ctx.strokeStyle = 'rgba(90, 78, 60, 0.16)';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

  if (kind === 'goal') {
    ctx.strokeStyle = '#3f352c';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    ctx.fillStyle = '#9e382e';
    ctx.fillRect(26, 26, 78, 22);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('学級目標', 40, 41);

    ctx.fillStyle = '#1f1d1a';
    ctx.font = 'bold 30px "Yu Mincho", "Hiragino Mincho ProN", serif';
    ctx.fillText('志を高く、共に前へ', 36, 112);

    ctx.fillStyle = '#4b4640';
    ctx.font = '13px sans-serif';
    ctx.fillText('・挨拶と時間厳守　・互いを尊重する', 38, 152);
    ctx.fillText('・挑戦を恐れず一歩踏み出す', 38, 174);

    // Hanko seal
    ctx.strokeStyle = '#b9382c';
    ctx.lineWidth = 2;
    ctx.strokeRect(w - 64, h - 64, 30, 30);
    ctx.fillStyle = '#b9382c';
    ctx.font = 'bold 12px serif';
    ctx.fillText('二年', w - 61, h - 50);
    ctx.fillText('B組', w - 59, h - 37);
  } else if (kind === 'monthly') {
    ctx.fillStyle = '#2d4b6e';
    ctx.fillRect(16, 16, w - 32, 34);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('10月 月間行事予定表', 28, 39);

    // Calendar grid
    const gx = 18;
    const gy = 64;
    const gw = w - 36;
    const gh = 178;
    ctx.strokeStyle = '#5f6b78';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(gx, gy, gw, gh);
    const cols = 7;
    const rows = 5;
    for (let i = 1; i < cols; i++) {
      ctx.beginPath();
      ctx.moveTo(gx + (gw * i) / cols, gy);
      ctx.lineTo(gx + (gw * i) / cols, gy + gh);
      ctx.stroke();
    }
    for (let j = 1; j < rows; j++) {
      ctx.beginPath();
      ctx.moveTo(gx, gy + (gh * j) / rows);
      ctx.lineTo(gx + gw, gy + (gh * j) / rows);
      ctx.stroke();
    }
    // Highlighted calendar events
    ctx.fillStyle = 'rgba(220, 95, 70, 0.24)';
    ctx.fillRect(gx + (gw * 3) / cols + 2, gy + (gh * 1) / rows + 2, gw / cols - 4, gh / rows - 4);
    ctx.fillStyle = 'rgba(65, 130, 190, 0.22)';
    ctx.fillRect(gx + (gw * 5) / cols + 2, gy + (gh * 3) / rows + 2, gw / cols - 4, gh / rows - 4);

    // Simulated schedule notes below calendar
    ctx.fillStyle = '#333b44';
    ctx.font = '11px sans-serif';
    for (let k = 0; k < 4; k++) {
      const ly = 264 + k * 17;
      ctx.fillStyle = '#2d4b6e';
      ctx.fillRect(20, ly - 7, 24, 9);
      ctx.fillStyle = '#40454d';
      ctx.fillRect(52, ly - 6, 120 + (k % 3) * 28, 5);
    }
  } else if (kind === 'eventNotice') {
    ctx.fillStyle = '#296591';
    ctx.fillRect(16, 18, 6, 30);
    ctx.fillStyle = '#1d2d3a';
    ctx.font = 'bold 17px sans-serif';
    ctx.fillText('学校行事のお知らせ', 30, 39);

    ctx.fillStyle = '#d4e2ee';
    ctx.fillRect(18, 58, w - 36, 44);
    ctx.fillStyle = '#273847';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('体育館・校舎利用について', 26, 76);
    ctx.font = '11px sans-serif';
    ctx.fillText('日時：今週金曜 16:30〜', 26, 94);

    // Text paragraph lines + bullet chart
    for (let row = 0; row < 10; row++) {
      const y = 122 + row * 19;
      if (row === 4) {
        ctx.strokeStyle = '#6f879c';
        ctx.strokeRect(20, y - 6, w - 40, 44);
        continue;
      }
      if (row === 5 || row === 6) continue;
      ctx.fillStyle = row % 3 === 0 ? '#2b3945' : '#5e6b76';
      ctx.fillRect(22, y, (row % 2 === 0 ? 0.78 : 0.62) * (w - 48), 6);
    }
  } else if (kind === 'rules') {
    ctx.fillStyle = '#b44132';
    ctx.fillRect(16, 16, w - 32, 32);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px sans-serif';
    ctx.fillText('校内ルール・注意事項', 32, 37);

    for (let i = 0; i < 7; i++) {
      const y = 70 + i * 35;
      ctx.fillStyle = '#b44132';
      ctx.beginPath();
      ctx.arc(28, y, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 10px sans-serif';
      ctx.fillText(String(i + 1), 25, y + 3.5);

      ctx.fillStyle = '#2f3237';
      ctx.fillRect(44, y - 5, w - 66, 6);
      ctx.fillStyle = '#676b73';
      ctx.fillRect(44, y + 6, (w - 76) * (0.65 + (i % 3) * 0.12), 4.5);
    }
  } else if (kind === 'poster') {
    // Retro cultural festival poster
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#2a3d66');
    grad.addColorStop(0.58, '#c85a48');
    grad.addColorStop(1, '#e8a956');
    ctx.fillStyle = grad;
    ctx.fillRect(14, 14, w - 28, h - 28);

    // Graphic sun + hills silhouette
    ctx.fillStyle = '#fff1c9';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.43, 46, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#1e273d';
    ctx.beginPath();
    ctx.moveTo(14, h * 0.68);
    ctx.lineTo(w * 0.42, h * 0.52);
    ctx.lineTo(w * 0.72, h * 0.64);
    ctx.lineTo(w - 14, h * 0.56);
    ctx.lineTo(w - 14, h - 14);
    ctx.lineTo(14, h - 14);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fdf8eb';
    ctx.font = 'bold 26px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('小船祭', w / 2, 64);
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('AUTUMN FESTIVAL', w / 2, 86);

    ctx.fillStyle = '#f9c76b';
    ctx.fillRect(36, h - 76, w - 72, 34);
    ctx.fillStyle = '#1d2438';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('11/2(土)・11/3(日)', w / 2, h - 55);
    ctx.textAlign = 'left';
  } else if (kind === 'photo') {
    // Polaroid / print frame with sunset schoolyard scene
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = '#d4cec4';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, w - 2, h - 2);

    const pGrad = ctx.createLinearGradient(16, 16, 16, h - 42);
    pGrad.addColorStop(0, '#446894');
    pGrad.addColorStop(0.55, '#d68258');
    pGrad.addColorStop(1, '#3c4e38');
    ctx.fillStyle = pGrad;
    ctx.fillRect(16, 16, w - 32, h - 56);

    // Stylized trees & building silhouette
    ctx.fillStyle = '#263428';
    ctx.beginPath();
    ctx.arc(85, h - 66, 36, 0, Math.PI * 2);
    ctx.arc(135, h - 74, 42, 0, Math.PI * 2);
    ctx.arc(265, h - 68, 38, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#4f5560';
    ctx.font = '12px sans-serif';
    ctx.fillText('放課後の校庭スケッチ', 22, h - 18);
  } else if (kind === 'classDuty') {
    ctx.fillStyle = '#2d6b47';
    ctx.fillRect(16, 16, w - 32, 28);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('清掃・日直当番表', 28, 35);

    ctx.strokeStyle = '#4e735c';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(16, 52, w - 32, h - 70);
    for (let r = 1; r < 5; r++) {
      const y = 52 + ((h - 70) * r) / 5;
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(w - 16, y);
      ctx.stroke();
    }
    for (let col = 1; col < 4; col++) {
      const x = 16 + ((w - 32) * col) / 4;
      ctx.beginPath();
      ctx.moveTo(x, 52);
      ctx.lineTo(x, h - 18);
      ctx.stroke();
    }
    ctx.fillStyle = '#3b5244';
    for (let r = 0; r < 5; r++) {
      for (let col = 0; col < 4; col++) {
        ctx.fillRect(24 + col * 80, 62 + r * 30, 52, 7);
      }
    }
  } else if (kind === 'memo') {
    ctx.fillStyle = '#b97b28';
    ctx.fillRect(16, 18, w - 32, 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 13px sans-serif';
    ctx.fillText('連絡メモ', 26, 35);

    for (let i = 0; i < 8; i++) {
      const y = 66 + i * 28;
      ctx.fillStyle = i % 2 === 0 ? '#4d4233' : '#736552';
      ctx.fillRect(22, y, (w - 48) * (0.55 + (i % 3) * 0.14), 6);
    }
  } else if (kind === 'timetable') {
    ctx.fillStyle = '#2d4b6e';
    ctx.fillRect(14, 14, w - 28, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 15px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('週間時間割表', w / 2, 34);
    const days = ['月', '火', '水', '木', '金'];
    const tints = ['#d9e7f4', '#f3e3db', '#e2efdf', '#f4eed7', '#e7e1f1'];
    const gx = 32;
    const gy = 54;
    const gw = w - 46;
    const gh = h - 72;
    const cw = gw / 5;
    const rh = gh / 7;
    ctx.font = 'bold 11px sans-serif';
    for (let d = 0; d < 5; d++) {
      ctx.fillStyle = '#dce3ec';
      ctx.fillRect(gx + d * cw, gy, cw, rh);
      ctx.fillStyle = '#22303c';
      ctx.fillText(days[d], gx + (d + 0.5) * cw, gy + rh * 0.65);
    }
    for (let p = 1; p <= 6; p++) {
      ctx.fillStyle = '#404852';
      ctx.fillText(String(p), 21, gy + (p + 0.64) * rh);
      for (let d = 0; d < 5; d++) {
        ctx.fillStyle = tints[(d + p) % tints.length];
        ctx.fillRect(gx + d * cw + 2, gy + p * rh + 2, cw - 4, rh - 4);
        ctx.fillStyle = '#39414a';
        ctx.fillRect(gx + d * cw + 7, gy + p * rh + rh * 0.44, cw - 14, 4);
      }
    }
    ctx.strokeStyle = '#5c6670';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(gx, gy, gw, gh);
    ctx.textAlign = 'left';
  } else if (kind === 'examSchedule') {
    ctx.fillStyle = '#7e312c';
    ctx.fillRect(16, 16, w - 32, 30);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('中間考査 時間割・範囲', 24, 36);

    ctx.strokeStyle = '#687380';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(16, 58, w - 32, 166);
    for (let r = 1; r < 4; r++) {
      const y = 58 + (166 * r) / 4;
      ctx.beginPath();
      ctx.moveTo(16, y);
      ctx.lineTo(w - 16, y);
      ctx.stroke();
    }
    for (let r = 0; r < 4; r++) {
      const y = 76 + r * 41;
      ctx.fillStyle = '#2c3d50';
      ctx.fillRect(24, y, 42, 7);
      ctx.fillStyle = '#5b6570';
      ctx.fillRect(76, y, w - 102, 6);
      ctx.fillRect(76, y + 12, (w - 110) * 0.72, 4);
    }
    ctx.fillStyle = '#993a32';
    ctx.font = 'bold 11px sans-serif';
    ctx.fillText('※ 筆記用具・定規持参のこと', 22, 248);
    for (let i = 0; i < 3; i++) {
      ctx.fillStyle = '#4a525c';
      ctx.fillRect(22, 264 + i * 16, (w - 50) * (0.8 - i * 0.12), 5);
    }
  } else if (kind === 'clubPoster') {
    ctx.fillStyle = '#1f4e5f';
    ctx.fillRect(14, 14, w - 28, h - 28);
    ctx.fillStyle = '#f3b749';
    ctx.beginPath();
    ctx.arc(w * 0.5, h * 0.44, 52, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 21px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('新入部員募集', w / 2, 56);
    ctx.fillStyle = '#193542';
    ctx.font = 'bold 14px sans-serif';
    ctx.fillText('放課後 視聴覚室', w / 2, h * 0.45);
    ctx.fillStyle = '#f8f2e4';
    ctx.font = '12px sans-serif';
    ctx.fillText('見学・体験 随時受付中', w / 2, h - 42);
    ctx.textAlign = 'left';
  }

  return configurePropTexture(c, true, maxAnisotropy);
}

function createTimetableTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 300;
  const h = 440;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#faf7ef';
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#2f4b66';
  ctx.fillRect(14, 14, w - 28, 38);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 18px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('2年B組 時間割', w / 2, 39);

  const days = ['月', '火', '水', '木', '金'];
  const colors = ['#dce9f5', '#f5e4dc', '#e1f0df', '#f4efd8', '#e8e2f2'];
  const gx = 36;
  const gy = 68;
  const gw = w - 50;
  const gh = h - 92;
  const cw = gw / 5;
  const rh = gh / 7;

  ctx.font = 'bold 13px sans-serif';
  for (let d = 0; d < 5; d++) {
    ctx.fillStyle = '#dfe5ec';
    ctx.fillRect(gx + d * cw, gy, cw, rh);
    ctx.fillStyle = '#24303c';
    ctx.fillText(days[d], gx + (d + 0.5) * cw, gy + rh * 0.62);
  }

  for (let p = 1; p <= 6; p++) {
    ctx.fillStyle = '#454b54';
    ctx.fillText(String(p), 22, gy + (p + 0.6) * rh);
    for (let d = 0; d < 5; d++) {
      const cx = gx + d * cw;
      const cy = gy + p * rh;
      ctx.fillStyle = colors[(d + p) % colors.length];
      ctx.fillRect(cx + 2, cy + 2, cw - 4, rh - 4);
      ctx.fillStyle = '#333b44';
      ctx.fillRect(cx + 8, cy + rh * 0.45, cw - 16, 5);
    }
  }

  ctx.strokeStyle = '#5c6670';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(gx, gy, gw, gh);
  ctx.textAlign = 'left';

  return configurePropTexture(c, true, maxAnisotropy);
}

function createWhiteboardTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 360;
  const h = 480;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#f3f6f8';
  ctx.fillRect(0, 0, w, h);

  // Subtle vertical reflection gradient
  const sheen = ctx.createLinearGradient(0, 0, w, h);
  sheen.addColorStop(0, 'rgba(255,255,255,0.28)');
  sheen.addColorStop(1, 'rgba(210,222,232,0.16)');
  ctx.fillStyle = sheen;
  ctx.fillRect(0, 0, w, h);

  ctx.fillStyle = '#214c78';
  ctx.fillRect(16, 18, w - 32, 34);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('連絡・提出物ボード', 28, 41);

  // Horizontal divider rules
  ctx.strokeStyle = '#c2ced9';
  ctx.lineWidth = 1.5;
  for (let i = 0; i < 6; i++) {
    const y = 104 + i * 56;
    ctx.beginPath();
    ctx.moveTo(20, y);
    ctx.lineTo(w - 20, y);
    ctx.stroke();
  }

  // Simulated red/blue/black marker notes
  ctx.fillStyle = '#b9342d';
  ctx.font = 'bold 14px sans-serif';
  ctx.fillText('【重要】進路希望調査 金曜〆切', 26, 86);

  ctx.fillStyle = '#22384e';
  ctx.font = '13px sans-serif';
  ctx.fillText('・体育祭 実行委員会 16:30〜', 26, 140);
  ctx.fillText('・英語プリント 課題提出', 26, 196);
  ctx.fillText('・図書室 返却期限確認', 26, 252);

  ctx.fillStyle = '#2b6cb0';
  ctx.fillText('日直：佐藤 / 高橋', 26, 308);
  ctx.fillStyle = '#536270';
  ctx.fillText('清掃強化週間（〜10/18）', 26, 364);

  return configurePropTexture(c, true, maxAnisotropy);
}

/**
 * Builds the 5 toggleable Japanese school front-wall prop groups around the chalkboard:
 *  1. clockGroup (wall clock above center of chalkboard)
 *  2. speakersGroup (symmetric PA wall speakers above chalkboard)
 *  3. bulletinBoardsGroup (left cork board + right cloth bulletin board)
 *  4. noticesGroup (3D layered paper handouts, posters, schedules, photos + pushpins/magnets)
 *  5. otherEquipmentGroup (wall timetable, contact whiteboard w/ tray & markers, chalkboard tray extras)
 */
/**
 * A wall bulletin board (felt/cork face, wooden frame, two small brackets on top), centred on the
 * group origin. The back sits on the wall at local z = 0 and the board faces local +Z.
 */
export function buildFramedBoardGroup(
  track: <T extends { dispose: () => void }>(res: T) => T,
  w: number,
  h: number,
  faceMat: THREE.MeshStandardMaterial,
  frameMat: THREE.MeshStandardMaterial,
  aluminumFrameMat: THREE.MeshStandardMaterial,
  name: string,
): THREE.Group {
  const g = new THREE.Group();
  g.name = name;

  const back = new THREE.Mesh(
    track(new THREE.BoxGeometry(w - 0.03, h - 0.03, 0.022)),
    faceMat,
  );
  back.position.z = 0.011;
  back.castShadow = true;
  back.receiveShadow = true;
  g.add(back);

  const frameThickness = 0.036;
  const frameDepth = 0.034;
  const hRailGeo = track(new THREE.BoxGeometry(w, frameThickness, frameDepth));
  const vRailGeo = track(
    new THREE.BoxGeometry(frameThickness, h - frameThickness * 2, frameDepth),
  );

  const topR = new THREE.Mesh(hRailGeo, frameMat);
  topR.position.set(0, h / 2 - frameThickness / 2, frameDepth / 2);
  topR.castShadow = true;
  topR.receiveShadow = true;
  g.add(topR);

  const botR = new THREE.Mesh(hRailGeo, frameMat);
  botR.position.set(0, -h / 2 + frameThickness / 2, frameDepth / 2);
  botR.castShadow = true;
  botR.receiveShadow = true;
  g.add(botR);

  const leftR = new THREE.Mesh(vRailGeo, frameMat);
  leftR.position.set(-w / 2 + frameThickness / 2, 0, frameDepth / 2);
  leftR.castShadow = true;
  leftR.receiveShadow = true;
  g.add(leftR);

  const rightR = new THREE.Mesh(vRailGeo, frameMat);
  rightR.position.set(w / 2 - frameThickness / 2, 0, frameDepth / 2);
  rightR.castShadow = true;
  rightR.receiveShadow = true;
  g.add(rightR);

  // Subtle mounting brackets on top left & right
  const bracketGeo = track(new THREE.BoxGeometry(0.026, 0.024, 0.01));
  for (const bx of [-w * 0.36, w * 0.36]) {
    const br = new THREE.Mesh(bracketGeo, aluminumFrameMat);
    br.position.set(bx, h / 2 + 0.006, 0.008);
    g.add(br);
  }

  return g;
}

export function buildFrontWallSchoolProps(
  textures: TextureBundle,
  maxAnisotropy: number,
  track: <T extends { dispose: () => void }>(res: T) => T,
  mats: {
    trimWoodMat: THREE.MeshStandardMaterial;
    aluminumFrameMat: THREE.MeshStandardMaterial;
    darkMetalMat: THREE.MeshStandardMaterial;
  },
  frontWallZ: number,
): SchoolPropsRig {
  const root = new THREE.Group();
  root.name = 'FrontWallSchoolPropsRoot';

  const { trimWoodMat, aluminumFrameMat, darkMetalMat } = mats;

  // =========================================================================
  // 1. ANALOG SCHOOL WALL CLOCK (upgraded 3D dial, numerals, hands & glass)
  // =========================================================================
  const clockGroup = new THREE.Group();
  clockGroup.name = 'SchoolWallClockGroup';
  const clockSpec = FRONT_WALL_RECTS.clock;
  // Slightly lifted off wall (z = frontWallZ + 0.014) for natural wall shadow
  clockGroup.position.set(clockSpec.x, clockSpec.y, frontWallZ + 0.014);

  const clockBackplate = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.165, 0.165, 0.016, 32)),
    darkMetalMat,
  );
  clockBackplate.rotation.x = Math.PI / 2;
  clockBackplate.position.z = -0.006;
  clockBackplate.castShadow = true;
  clockGroup.add(clockBackplate);

  const clockBezelMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x3b4046,
      roughness: 0.42,
      metalness: 0.35,
    }),
  );
  const clockHousing = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.205, 0.21, 0.044, 36)),
    clockBezelMat,
  );
  clockHousing.rotation.x = Math.PI / 2;
  clockHousing.position.z = 0.014;
  clockHousing.castShadow = true;
  clockHousing.receiveShadow = true;
  clockGroup.add(clockHousing);

  const clockRim = new THREE.Mesh(
    track(new THREE.TorusGeometry(0.198, 0.013, 12, 36)),
    clockBezelMat,
  );
  clockRim.position.z = 0.036;
  clockGroup.add(clockRim);

  const clockFaceTex = track(createClockFaceTexture(maxAnisotropy));
  const clockFace = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.188, 36)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: clockFaceTex,
        roughness: 0.58,
        metalness: 0.02,
      }),
    ),
  );
  clockFace.position.z = 0.0365;
  clockFace.receiveShadow = true;
  clockGroup.add(clockFace);

  // Hour, Minute, Second hands centered via pivot groups
  const hourPivot = new THREE.Group();
  hourPivot.position.z = 0.0395;
  hourPivot.rotation.z = -2.85; // ~5:30–5:40 evening time matching preset
  const hourHand = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.012, 0.095, 0.004)),
    darkMetalMat,
  );
  hourHand.position.y = 0.038;
  hourPivot.add(hourHand);
  clockGroup.add(hourPivot);

  const minutePivot = new THREE.Group();
  minutePivot.position.z = 0.0415;
  minutePivot.rotation.z = 2.09; // ~40 min
  const minuteHand = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.0085, 0.138, 0.004)),
    darkMetalMat,
  );
  minuteHand.position.y = 0.055;
  minutePivot.add(minuteHand);
  clockGroup.add(minutePivot);

  const secondMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb2362b, roughness: 0.45 }),
  );
  const secondPivot = new THREE.Group();
  secondPivot.position.z = 0.043;
  secondPivot.rotation.z = -0.65;
  const secondHand = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.004, 0.155, 0.0025)),
    secondMat,
  );
  secondHand.position.y = 0.052;
  secondPivot.add(secondHand);
  clockGroup.add(secondPivot);

  const centerCap = new THREE.Mesh(
    track(new THREE.CylinderGeometry(0.012, 0.012, 0.007, 16)),
    darkMetalMat,
  );
  centerCap.rotation.x = Math.PI / 2;
  centerCap.position.z = 0.044;
  clockGroup.add(centerCap);

  const clockGlassMat = track(
    new THREE.MeshPhysicalMaterial({
      color: 0xeaf4ff,
      roughness: 0.04,
      metalness: 0.05,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      reflectivity: 0.9,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
    }),
  );
  const clockGlass = new THREE.Mesh(
    track(new THREE.CircleGeometry(0.189, 32)),
    clockGlassMat,
  );
  clockGlass.position.z = 0.047;
  clockGlass.renderOrder = 4;
  clockGlass.userData.excludeFromAO = true;
  clockGroup.add(clockGlass);

  root.add(clockGroup);

  // =========================================================================
  // 2. PAIR OF SCHOOL WALL PA SPEAKERS
  // =========================================================================
  const speakersGroup = new THREE.Group();
  speakersGroup.name = 'SchoolSpeakersGroup';

  const speakerCabinetMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xe6e1d5,
      roughness: 0.62,
      metalness: 0.05,
    }),
  );
  const grilleTex = createSpeakerGrilleTextures(maxAnisotropy);
  track(grilleTex.map);
  track(grilleTex.normalMap);
  const speakerGrilleMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: grilleTex.map,
      normalMap: grilleTex.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughness: 0.78,
      metalness: 0.12,
    }),
  );
  const speakerTrimMat = track(
    new THREE.MeshStandardMaterial({
      color: 0x8e9194,
      roughness: 0.45,
      metalness: 0.45,
    }),
  );

  const spkMountGeo = track(new THREE.BoxGeometry(0.14, 0.22, 0.018));
  const spkArmGeo = track(new THREE.BoxGeometry(0.05, 0.04, 0.065));
  const spkBodyGeo = track(new THREE.BoxGeometry(0.28, 0.36, 0.12));
  const spkFrontFrameGeo = track(new THREE.BoxGeometry(0.295, 0.375, 0.022));
  const spkGrilleGeo = track(new THREE.BoxGeometry(0.245, 0.325, 0.012));
  const spkBadgeGeo = track(new THREE.BoxGeometry(0.046, 0.014, 0.008));

  for (const spec of [FRONT_WALL_RECTS.speakerLeft, FRONT_WALL_RECTS.speakerRight]) {
    const spkAnchor = new THREE.Group();
    spkAnchor.position.set(spec.x, spec.y, frontWallZ);

    const mountPlate = new THREE.Mesh(spkMountGeo, speakerTrimMat);
    mountPlate.position.z = 0.009;
    mountPlate.castShadow = true;
    spkAnchor.add(mountPlate);

    const tiltArm = new THREE.Mesh(spkArmGeo, darkMetalMat);
    tiltArm.position.set(0, 0, 0.036);
    spkAnchor.add(tiltArm);

    const cabinetGroup = new THREE.Group();
    cabinetGroup.position.set(0, 0, 0.085);
    // Slight downward tilt toward students
    cabinetGroup.rotation.x = 0.15;

    const body = new THREE.Mesh(spkBodyGeo, speakerCabinetMat);
    body.castShadow = true;
    body.receiveShadow = true;
    cabinetGroup.add(body);

    const frontBezel = new THREE.Mesh(spkFrontFrameGeo, speakerCabinetMat);
    frontBezel.position.z = 0.058;
    frontBezel.castShadow = true;
    frontBezel.receiveShadow = true;
    cabinetGroup.add(frontBezel);

    const grille = new THREE.Mesh(spkGrilleGeo, speakerGrilleMat);
    grille.position.z = 0.067;
    grille.receiveShadow = true;
    cabinetGroup.add(grille);

    const badge = new THREE.Mesh(spkBadgeGeo, darkMetalMat);
    badge.position.set(0.075, -0.14, 0.074);
    cabinetGroup.add(badge);

    spkAnchor.add(cabinetGroup);
    speakersGroup.add(spkAnchor);
  }
  root.add(speakersGroup);

  // =========================================================================
  // 3. LEFT & RIGHT BULLETIN BOARDS (CORK BOARD + CLOTH FELT BOARD)
  // =========================================================================
  const bulletinBoardsGroup = new THREE.Group();
  bulletinBoardsGroup.name = 'SchoolBulletinBoardsGroup';

  const corkTex = createCorkBoardTextures(maxAnisotropy);
  track(corkTex.map);
  track(corkTex.normalMap);
  const corkMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: corkTex.map,
      normalMap: corkTex.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughness: 0.92,
      metalness: 0.0,
    }),
  );

  const clothTex = createClothBoardTextures(maxAnisotropy);
  track(clothTex.map);
  track(clothTex.normalMap);
  const clothBoardMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: clothTex.map,
      normalMap: clothTex.normalMap,
      normalScale: new THREE.Vector2(0.6, 0.6),
      roughness: 0.94,
      metalness: 0.0,
    }),
  );

  const buildFramedBoard = (
    w: number,
    h: number,
    cx: number,
    cy: number,
    faceMat: THREE.MeshStandardMaterial,
    frameMat: THREE.MeshStandardMaterial,
    name: string,
  ): THREE.Group => {
    const g = buildFramedBoardGroup(track, w, h, faceMat, frameMat, aluminumFrameMat, name);
    g.position.set(cx, cy, frontWallZ);
    return g;
  };

  const leftRect = FRONT_WALL_RECTS.boardLeft;
  bulletinBoardsGroup.add(
    buildFramedBoard(
      leftRect.width,
      leftRect.height,
      leftRect.x,
      leftRect.y,
      corkMat,
      trimWoodMat,
      'LeftCorkBulletinBoard',
    ),
  );

  const rightRect = FRONT_WALL_RECTS.boardRight;
  bulletinBoardsGroup.add(
    buildFramedBoard(
      rightRect.width,
      rightRect.height,
      rightRect.x,
      rightRect.y,
      clothBoardMat,
      trimWoodMat,
      'RightClothBulletinBoard',
    ),
  );

  root.add(bulletinBoardsGroup);

  // =========================================================================
  // 4. PINNED NOTICES, POSTERS, SCHEDULES, PHOTOS & PUSHPINS/MAGNETS
  // =========================================================================
  const noticesGroup = new THREE.Group();
  noticesGroup.name = 'BulletinNoticesGroup';

  const pinMats: Record<BulletinNoticeSpec['pinStyle'], THREE.MeshStandardMaterial> = {
    pushpinRed: track(new THREE.MeshStandardMaterial({ color: 0xc93b32, roughness: 0.35 })),
    pushpinBlue: track(new THREE.MeshStandardMaterial({ color: 0x2f6cb5, roughness: 0.35 })),
    pushpinYellow: track(new THREE.MeshStandardMaterial({ color: 0xdca530, roughness: 0.38 })),
    pushpinGreen: track(new THREE.MeshStandardMaterial({ color: 0x358756, roughness: 0.35 })),
    magnet: track(
      new THREE.MeshStandardMaterial({
        color: 0x3564a6,
        roughness: 0.32,
        metalness: 0.15,
      }),
    ),
  };

  const pushpinHeadGeo = track(new THREE.CylinderGeometry(0.0055, 0.0045, 0.009, 10));
  const pushpinStemGeo = track(new THREE.CylinderGeometry(0.0022, 0.0022, 0.006, 8));
  const magnetGeo = track(new THREE.CylinderGeometry(0.009, 0.009, 0.0065, 14));

  const addPinOrMagnet = (
    parent: THREE.Group,
    px: number,
    py: number,
    pz: number,
    style: BulletinNoticeSpec['pinStyle'],
  ) => {
    if (style === 'magnet') {
      const mag = new THREE.Mesh(magnetGeo, pinMats.magnet);
      mag.rotation.x = Math.PI / 2;
      mag.position.set(px, py, pz + 0.003);
      mag.castShadow = true;
      parent.add(mag);
      return;
    }
    const pinGroup = new THREE.Group();
    pinGroup.position.set(px, py, pz);
    const stem = new THREE.Mesh(pushpinStemGeo, aluminumFrameMat);
    stem.rotation.x = Math.PI / 2;
    stem.position.z = 0.003;
    pinGroup.add(stem);

    const head = new THREE.Mesh(pushpinHeadGeo, pinMats[style]);
    head.rotation.x = Math.PI / 2;
    head.position.z = 0.008;
    head.castShadow = true;
    pinGroup.add(head);
    parent.add(pinGroup);
  };

  const boardSurfaceZ = frontWallZ + 0.022;

  BULLETIN_NOTICES_SPEC.forEach((spec, idx) => {
    const parentRect =
      spec.boardSide === 'left' ? FRONT_WALL_RECTS.boardLeft : FRONT_WALL_RECTS.boardRight;

    const sheetGroup = new THREE.Group();
    sheetGroup.name = `BulletinNotice_${spec.id}`;
    sheetGroup.position.set(
      parentRect.x + spec.offsetX,
      parentRect.y + spec.offsetY,
      boardSurfaceZ + spec.layerOffsetZ,
    );
    sheetGroup.rotation.z = spec.rotationZ;

    // Slight paper thickness & gentle bottom-corner curl so notices catch directional light
    const paperGeo = track(new THREE.PlaneGeometry(spec.width, spec.height, 4, 4));
    const posAttr = paperGeo.attributes.position as THREE.BufferAttribute;
    for (let vi = 0; vi < posAttr.count; vi++) {
      const vx = posAttr.getX(vi);
      const vy = posAttr.getY(vi);
      const u = vx / spec.width + 0.5; // 0..1
      const vDown = Math.max(0, 0.5 - vy / spec.height); // 0 (top) .. 1 (bottom)
      const cornerLift =
        Math.pow(vDown, 1.8) * (0.0012 + 0.0028 * Math.abs(u - 0.5) * 2);
      posAttr.setZ(vi, cornerLift + 0.0012);
    }
    paperGeo.computeVertexNormals();

    const paperTex = track(
      createNoticeCanvasTexture(spec.kind, spec.paperTint, maxAnisotropy, idx + 1),
    );
    const paperMat = track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: paperTex,
        roughness: 0.88,
        metalness: 0.0,
        side: THREE.DoubleSide,
      }),
    );

    const sheetMesh = new THREE.Mesh(paperGeo, paperMat);
    sheetMesh.castShadow = true;
    sheetMesh.receiveShadow = true;
    sheetGroup.add(sheetMesh);

    // Subtle paper edge shadow bevel backing
    const backLip = new THREE.Mesh(
      track(new THREE.BoxGeometry(spec.width, spec.height, 0.0014)),
      track(new THREE.MeshStandardMaterial({ color: 0xe6dfd0, roughness: 0.92 })),
    );
    backLip.position.z = 0.0004;
    backLip.castShadow = true;
    sheetGroup.add(backLip);

    if (spec.dualPin) {
      addPinOrMagnet(
        sheetGroup,
        -spec.width * 0.36,
        spec.height * 0.42,
        0.0016,
        spec.pinStyle,
      );
      addPinOrMagnet(
        sheetGroup,
        spec.width * 0.36,
        spec.height * 0.42,
        0.0016,
        spec.pinStyle,
      );
    } else {
      addPinOrMagnet(sheetGroup, 0, spec.height * 0.42, 0.0016, spec.pinStyle);
    }

    noticesGroup.add(sheetGroup);
  });

  root.add(noticesGroup);

  // =========================================================================
  // 5. OTHER SCHOOL EQUIPMENT (TIMETABLE, CONTACT WHITEBOARD, CHALK TRAY EXTRAS)
  // =========================================================================
  const otherEquipmentGroup = new THREE.Group();
  otherEquipmentGroup.name = 'OtherSchoolEquipmentGroup';

  // 5a. Framed Classroom Timetable (between Left Bulletin Board & Chalkboard)
  const ttSpec = FRONT_WALL_RECTS.timetable;
  const timetableGroup = new THREE.Group();
  timetableGroup.name = 'WallTimetableGroup';
  timetableGroup.position.set(ttSpec.x, ttSpec.y, frontWallZ);

  const ttBack = new THREE.Mesh(
    track(new THREE.BoxGeometry(ttSpec.width, ttSpec.height, 0.014)),
    trimWoodMat,
  );
  ttBack.position.z = 0.007;
  ttBack.castShadow = true;
  ttBack.receiveShadow = true;
  timetableGroup.add(ttBack);

  const ttTex = track(createTimetableTexture(maxAnisotropy));
  const ttSheet = new THREE.Mesh(
    track(new THREE.PlaneGeometry(ttSpec.width - 0.036, ttSpec.height - 0.044)),
    track(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        map: ttTex,
        roughness: 0.84,
      }),
    ),
  );
  ttSheet.position.z = 0.0155;
  ttSheet.receiveShadow = true;
  timetableGroup.add(ttSheet);

  const ttClip = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.065, 0.018, 0.012)),
    aluminumFrameMat,
  );
  ttClip.position.set(0, ttSpec.height / 2 - 0.014, 0.018);
  ttClip.castShadow = true;
  timetableGroup.add(ttClip);
  otherEquipmentGroup.add(timetableGroup);

  // 5b. Small Contact Whiteboard + Marker Tray + Markers + Magnets (right of chalkboard)
  const wbSpec = FRONT_WALL_RECTS.whiteboard;
  const whiteboardGroup = new THREE.Group();
  whiteboardGroup.name = 'ContactWhiteboardGroup';
  whiteboardGroup.position.set(wbSpec.x, wbSpec.y, frontWallZ);

  const wbTex = track(createWhiteboardTexture(maxAnisotropy));
  const wbBoardMat = track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: wbTex,
      roughness: 0.24,
      metalness: 0.04,
    }),
  );

  const wbSurface = new THREE.Mesh(
    track(new THREE.BoxGeometry(wbSpec.width - 0.036, wbSpec.height - 0.036, 0.016)),
    wbBoardMat,
  );
  wbSurface.position.z = 0.009;
  wbSurface.castShadow = true;
  wbSurface.receiveShadow = true;
  whiteboardGroup.add(wbSurface);

  const wbFrameD = 0.024;
  const wbFrameT = 0.022;
  const wbHRail = track(new THREE.BoxGeometry(wbSpec.width, wbFrameT, wbFrameD));
  const wbVRail = track(
    new THREE.BoxGeometry(wbFrameT, wbSpec.height - wbFrameT * 2, wbFrameD),
  );
  for (const sy of [-1, 1]) {
    const r = new THREE.Mesh(wbHRail, aluminumFrameMat);
    r.position.set(0, sy * (wbSpec.height / 2 - wbFrameT / 2), wbFrameD / 2);
    r.castShadow = true;
    whiteboardGroup.add(r);
  }
  for (const sx of [-1, 1]) {
    const r = new THREE.Mesh(wbVRail, aluminumFrameMat);
    r.position.set(sx * (wbSpec.width / 2 - wbFrameT / 2), 0, wbFrameD / 2);
    r.castShadow = true;
    whiteboardGroup.add(r);
  }

  // Aluminum marker tray at bottom front of whiteboard frame (z=0.024..0.072)
  const wbTray = new THREE.Mesh(
    track(new THREE.BoxGeometry(wbSpec.width - 0.06, 0.012, 0.048)),
    aluminumFrameMat,
  );
  wbTray.position.set(0, -wbSpec.height / 2 + 0.006, 0.048);
  wbTray.castShadow = true;
  whiteboardGroup.add(wbTray);

  // Two whiteboard markers (black & red) + small eraser resting on tray
  const markerBodyGeo = track(new THREE.CylinderGeometry(0.006, 0.006, 0.11, 10));
  const markerBlack = new THREE.Mesh(markerBodyGeo, darkMetalMat);
  markerBlack.rotation.z = Math.PI / 2;
  markerBlack.position.set(-0.08, -wbSpec.height / 2 + 0.018, 0.046);
  whiteboardGroup.add(markerBlack);

  const markerRedMat = track(
    new THREE.MeshStandardMaterial({ color: 0xb9382f, roughness: 0.4 }),
  );
  const markerRed = new THREE.Mesh(markerBodyGeo, markerRedMat);
  markerRed.rotation.z = Math.PI / 2;
  markerRed.rotation.y = 0.08;
  markerRed.position.set(0.04, -wbSpec.height / 2 + 0.018, 0.052);
  whiteboardGroup.add(markerRed);

  const wbEraser = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.065, 0.022, 0.032)),
    track(new THREE.MeshStandardMaterial({ color: 0x3b6ca8, roughness: 0.65 })),
  );
  wbEraser.position.set(0.155, -wbSpec.height / 2 + 0.023, 0.048);
  whiteboardGroup.add(wbEraser);

  // 2 small magnets pinning a memo slip on the bottom corner of the whiteboard
  const wbMagBlue = new THREE.Mesh(
    magnetGeo,
    track(new THREE.MeshStandardMaterial({ color: 0x2d6cb4, roughness: 0.35 })),
  );
  wbMagBlue.rotation.x = Math.PI / 2;
  wbMagBlue.position.set(-0.15, 0.22, 0.02);
  whiteboardGroup.add(wbMagBlue);

  const wbMagRed = new THREE.Mesh(
    magnetGeo,
    track(new THREE.MeshStandardMaterial({ color: 0xc84032, roughness: 0.35 })),
  );
  wbMagRed.rotation.x = Math.PI / 2;
  wbMagRed.position.set(0.15, 0.22, 0.02);
  whiteboardGroup.add(wbMagRed);

  otherEquipmentGroup.add(whiteboardGroup);

  // 5c. Chalkboard Tray Extras & Corner Magnets (non-intrusive additions around existing chalkboard)
  // Chalkboard sits at (0, 1.62, frontWallZ + 0.04), tray at y = 0.955, z = frontWallZ + 0.095
  const trayY = 1.62 - 0.665;
  const trayZ = frontWallZ + 0.04 + 0.075;

  // Open cardboard chalk box + colored chalk sticks (yellow & pink)
  const chalkBox = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.095, 0.024, 0.055)),
    track(new THREE.MeshStandardMaterial({ color: 0xd9c28b, roughness: 0.85 })),
  );
  chalkBox.position.set(0.86, trayY + 0.028, trayZ);
  chalkBox.castShadow = true;
  otherEquipmentGroup.add(chalkBox);

  const coloredChalkGeo = track(new THREE.CylinderGeometry(0.0055, 0.0055, 0.062, 8));
  const chalkColors = [0xf2dc6d, 0xf2a4b0, 0x98d2eb];
  chalkColors.forEach((hex, ci) => {
    const stick = new THREE.Mesh(
      coloredChalkGeo,
      track(new THREE.MeshStandardMaterial({ color: hex, roughness: 0.9 })),
    );
    stick.rotation.z = Math.PI / 2;
    stick.rotation.y = (ci - 1) * 0.14;
    stick.position.set(0.62 + ci * 0.075, trayY + 0.022, trayZ + 0.005);
    otherEquipmentGroup.add(stick);
  });

  // Wooden T-ruler / pointer stick leaning neatly against right chalk tray
  const woodenRuler = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.72, 0.018, 0.032)),
    trimWoodMat,
  );
  woodenRuler.position.set(1.52, trayY + 0.026, trayZ - 0.005);
  woodenRuler.rotation.z = 0.02;
  woodenRuler.castShadow = true;
  otherEquipmentGroup.add(woodenRuler);

  // Second felt-backed wooden chalkboard eraser on right side of tray
  const secondEraserWood = new THREE.Mesh(
    track(new THREE.BoxGeometry(0.135, 0.022, 0.052)),
    trimWoodMat,
  );
  secondEraserWood.position.set(1.06, trayY + 0.028, trayZ);
  secondEraserWood.castShadow = true;
  otherEquipmentGroup.add(secondEraserWood);

  // Two round magnets at top-left edge of chalkboard holding a small circular notice card
  for (const mx of [-1.96, -1.78]) {
    const cbMag = new THREE.Mesh(magnetGeo, pinMats.pushpinYellow);
    cbMag.rotation.x = Math.PI / 2;
    cbMag.position.set(mx, 2.12, frontWallZ + 0.058);
    cbMag.castShadow = true;
    otherEquipmentGroup.add(cbMag);
  }

  root.add(otherEquipmentGroup);

  return {
    root,
    clockGroup,
    speakersGroup,
    bulletinBoardsGroup,
    noticesGroup,
    otherEquipmentGroup,
  };
}
