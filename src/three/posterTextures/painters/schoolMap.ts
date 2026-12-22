import { CLASS_NAME, SCHOOL_NAME } from '../../../studio/posters/content';
import { type Painter, line, paper, roundRect, text } from './common';

/**
 * 校内案内図 (A2 landscape). North is up. The classroom windows face west (六国望山), the
 * corridor is on the east side and the chalkboard on the north side, as in the 3D classroom.
 */
export function paintSchoolMap(p: Painter): void {
  const { ctx, u } = p;
  paper(p, '#fcfbf5', 32);
  roundRect(p, 24, 20, 952, 70, 10, '#2f5d8a');
  text(p, `${SCHOOL_NAME}　校内案内図`, 500, 70, 38, '#ffffff', { align: 'center', weight: 800 });

  // North arrow
  line(p, [[940, 120], [940, 170]], '#2e2a26', 4);
  ctx.beginPath();
  ctx.moveTo(940 * u, 108 * u);
  ctx.lineTo(928 * u, 132 * u);
  ctx.lineTo(952 * u, 132 * u);
  ctx.closePath();
  ctx.fillStyle = '#2e2a26';
  ctx.fill();
  text(p, '北', 940, 196, 20, '#2e2a26', { align: 'center' });

  // ---- Site plan (left) ----
  text(p, '配置図', 40, 128, 22, '#2f5d8a');
  roundRect(p, 30, 140, 520, 540, 8, '#f3f0e2', 'rgba(60,60,60,0.35)', 1.5);
  text(p, '← 六国望山', 44, 168, 16, '#4a6b3a', { weight: 600 });
  // Opposite wing (west across the courtyard)
  roundRect(p, 80, 190, 70, 250, 4, '#d7d2c4', '#6b6458', 2);
  ctx.save();
  ctx.translate(115 * u, 315 * u);
  ctx.rotate(-Math.PI / 2);
  text(p, '特別教室棟', 0, 6, 20, '#3a3128', { align: 'center' });
  ctx.restore();
  // Courtyard with trees
  roundRect(p, 160, 190, 120, 250, 4, '#d9ecc6');
  for (const [tx, ty] of [[190, 230], [240, 290], [200, 360], [250, 410]] as const) {
    ctx.beginPath();
    ctx.arc(tx * u, ty * u, 16 * u, 0, Math.PI * 2);
    ctx.fillStyle = '#7fb069';
    ctx.fill();
  }
  text(p, '中庭', 220, 330, 18, '#3e5f2f', { align: 'center' });
  // Main building (N-S)
  roundRect(p, 290, 170, 90, 400, 4, '#e8d9b5', '#6b5a3a', 2.5);
  ctx.save();
  ctx.translate(335 * u, 370 * u);
  ctx.rotate(-Math.PI / 2);
  text(p, '本校舎（1〜3階）', 0, 7, 22, '#3a3128', { align: 'center' });
  ctx.restore();
  // Gym & ground
  roundRect(p, 80, 470, 190, 150, 6, '#cfd8e3', '#4f5f73', 2);
  text(p, '体育館', 175, 552, 22, '#2e3a48', { align: 'center' });
  roundRect(p, 400, 170, 130, 450, 30, '#ead8b0', '#9a7a42', 2);
  text(p, 'グラウンド', 465, 400, 20, '#6b4f22', { align: 'center' });
  roundRect(p, 290, 600, 90, 50, 4, '#ffffff', '#6b6458', 1.5);
  text(p, '正門', 335, 633, 18, '#3a3128', { align: 'center' });

  // ---- 2F plan (right) ----
  text(p, '本校舎 2階', 590, 128, 22, '#2f5d8a');
  const x0 = 640;
  const wRoom = 170;
  const wCorr = 70;
  const y0 = 150;
  const rooms = ['階段', '2年A組', CLASS_NAME, '2年C組', '2年D組', 'トイレ', '2年E組', '階段'];
  const rh = 520 / rooms.length;
  text(p, '窓（西）', x0 - 14, y0 + 260, 15, '#4a6b3a', { align: 'right', weight: 600 });
  rooms.forEach((name, i) => {
    const y = y0 + i * rh;
    const here = name === CLASS_NAME;
    roundRect(p, x0, y + 2, wRoom, rh - 4, 3, here ? '#ffe08a' : name === '階段' || name === 'トイレ' ? '#e4e4e4' : '#ffffff', '#6b6458', 1.6);
    text(p, name, x0 + wRoom / 2, y + rh / 2 + 7, 19, '#2e2a26', { align: 'center' });
    if (here) {
      ctx.beginPath();
      const cx = (x0 + wRoom - 24) * u;
      const cy = (y + 22) * u;
      for (let k = 0; k < 10; k++) {
        const r = (k % 2 === 0 ? 14 : 6) * u;
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        k === 0 ? ctx.moveTo(cx + r * Math.cos(a), cy + r * Math.sin(a)) : ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
      }
      ctx.closePath();
      ctx.fillStyle = '#d63a2f';
      ctx.fill();
      text(p, '現在地', x0 + wRoom + wCorr + 14, y + rh / 2 + 7, 18, '#d63a2f', { weight: 800 });
      line(p, [[x0 + wRoom + wCorr + 10, y + rh / 2], [x0 + wRoom - 8, y + rh / 2]], '#d63a2f', 2.5);
    }
  });
  roundRect(p, x0 + wRoom, y0 + 2, wCorr, 516, 0, '#f0ece0', '#6b6458', 1.6);
  // Vertical text, one character under the other.
  ['廊', '下'].forEach((ch, i) =>
    text(p, ch, x0 + wRoom + wCorr / 2, y0 + 290 + i * 34, 22, '#5a5046', { align: 'center' }),
  );
  text(p, '↑ 黒板は北側', x0 + wRoom / 2, y0 + 540, 14, '#6a5d50', { align: 'center', weight: 500 });
}
