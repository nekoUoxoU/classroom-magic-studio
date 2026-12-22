import { SCHOOL_NAME } from '../../../studio/posters/content';
import { type Painter, line, paper, roundRect, text } from './common';

/** 交通安全 poster for a town of slopes and buses (B3 portrait). */
export function paintTrafficSafety(p: Painter): void {
  const { ctx, u } = p;
  const H = p.h / u;
  paper(p, '#fff9e8', 91);
  // Header band
  roundRect(p, 0, 0, 1000, 210, 0, '#1f7a3f');
  text(p, '交通安全', 500, 150, 120, '#ffffff', { align: 'center', weight: 900 });
  // Sky & hill with a slope road (west high -> east low)
  const top = 230;
  const g = ctx.createLinearGradient(0, top * u, 0, 820 * u);
  g.addColorStop(0, '#bfe3f5');
  g.addColorStop(1, '#eaf6fb');
  ctx.fillStyle = g;
  ctx.fillRect(40 * u, top * u, 920 * u, 600 * u);
  ctx.beginPath();
  ctx.moveTo(40 * u, 420 * u);
  ctx.quadraticCurveTo(300 * u, 380 * u, 520 * u, 560 * u);
  ctx.quadraticCurveTo(720 * u, 700 * u, 960 * u, 690 * u);
  ctx.lineTo(960 * u, 830 * u);
  ctx.lineTo(40 * u, 830 * u);
  ctx.closePath();
  ctx.fillStyle = '#9fcf7a';
  ctx.fill();
  // Road
  line(p, [[40, 520], [300, 500], [520, 640], [760, 760], [960, 770]], '#6d6d6d', 80);
  line(p, [[40, 520], [300, 500], [520, 640], [760, 760], [960, 770]], '#ffffff', 4, [26, 22]);
  // Bus coming down the slope
  ctx.save();
  ctx.translate(600 * u, 640 * u);
  ctx.rotate(0.42);
  roundRect(p, -150, -86, 300, 112, 18, '#f39a1e', '#7a4a10', 4);
  for (let i = 0; i < 4; i++) roundRect(p, -126 + i * 62, -70, 48, 40, 6, '#e8f6ff', '#7a4a10', 2);
  roundRect(p, -150, -6, 300, 14, 0, '#ffffff');
  for (const wx of [-90, 90]) {
    ctx.beginPath();
    ctx.arc(wx * u, 28 * u, 24 * u, 0, Math.PI * 2);
    ctx.fillStyle = '#333333';
    ctx.fill();
  }
  ctx.restore();
  // Crosswalk at the bottom of the slope + a student waiting
  for (let i = 0; i < 6; i++) roundRect(p, 820, 700 + i * 22, 120, 12, 2, '#ffffff');
  ctx.beginPath();
  ctx.arc(780 * u, 640 * u, 22 * u, 0, Math.PI * 2);
  ctx.fillStyle = '#f2c9a0';
  ctx.fill();
  roundRect(p, 758, 664, 44, 80, 10, '#2f4f8a');
  line(p, [[800, 680], [840, 640]], '#2f4f8a', 12);
  // Slogans
  text(p, '坂道は　スピードひかえめに', 500, 940, 62, '#c2412d', { align: 'center', weight: 900, maxWidth: 920 });
  text(p, 'バスの乗り降り　まわりをよく見て', 500, 1040, 46, '#1f4f2f', { align: 'center', weight: 800, maxWidth: 920 });
  text(p, 'とまる・みる・まつ', 500, 1140, 56, '#1f7a3f', { align: 'center', weight: 900 });
  line(p, [[80, 1190], [920, 1190]], '#1f7a3f', 3);
  text(p, '秋の全国交通安全運動　9月21日〜30日', 500, 1262, 34, '#3a3128', { align: 'center', weight: 700 });
  text(p, `${SCHOOL_NAME}　生活指導部`, 500, H - 70, 30, '#3a3128', { align: 'center', weight: 600 });
}
