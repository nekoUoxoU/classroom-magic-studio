import { COLOR_POSTER_COPY } from '../../../studio/posters/content';
import { type Painter, roundRect, seeded, text } from './common';

/** Colourful school posters (A3 portrait), five designs. */
export function paintColorPoster(p: Painter, variant: number): void {
  const copy = COLOR_POSTER_COPY[((variant % COLOR_POSTER_COPY.length) + COLOR_POSTER_COPY.length) % COLOR_POSTER_COPY.length];
  const [main, accent, third, bg] = copy.palette;
  const { ctx, u } = p;
  const H = p.h / u;
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, p.w, p.h);
  // Confetti dots
  const rand = seeded(500 + variant * 17);
  for (let i = 0; i < 70; i++) {
    ctx.beginPath();
    ctx.arc(rand() * p.w, rand() * p.h, (6 + rand() * 18) * u, 0, Math.PI * 2);
    ctx.fillStyle = [main, accent, third][i % 3] + '33';
    ctx.fill();
  }
  roundRect(p, 40, 40, 920, H - 80, 40, null, main, 10);
  // Big title on a coloured band
  roundRect(p, 80, 110, 840, 230, 36, main);
  text(p, copy.title, 500, 268, copy.title.length > 4 ? 118 : 150, '#ffffff', { align: 'center', weight: 900, maxWidth: 800 });

  // Illustration per design
  const cx = 500;
  const cy = 700;
  ctx.save();
  ctx.translate(cx * u, cy * u);
  switch (variant % 5) {
    case 0: // open book
      ctx.fillStyle = accent;
      ctx.beginPath();
      ctx.moveTo(-300 * u, -140 * u);
      ctx.quadraticCurveTo(-150 * u, -190 * u, 0, -130 * u);
      ctx.quadraticCurveTo(150 * u, -190 * u, 300 * u, -140 * u);
      ctx.lineTo(300 * u, 170 * u);
      ctx.quadraticCurveTo(150 * u, 120 * u, 0, 180 * u);
      ctx.quadraticCurveTo(-150 * u, 120 * u, -300 * u, 170 * u);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = main;
      ctx.lineWidth = 8 * u;
      ctx.stroke();
      for (let i = 0; i < 4; i++) {
        roundRect(p, -260, -80 + i * 55, 210, 10, 5, '#ffffff99');
        roundRect(p, 50, -80 + i * 55, 210, 10, 5, '#ffffff99');
      }
      break;
    case 1: // festival pennants & star
      for (let i = 0; i < 7; i++) {
        const x = -330 + i * 110;
        ctx.beginPath();
        ctx.moveTo((x - 45) * u, -220 * u);
        ctx.lineTo((x + 45) * u, -220 * u);
        ctx.lineTo(x * u, -120 * u);
        ctx.closePath();
        ctx.fillStyle = [main, accent, third][i % 3];
        ctx.fill();
      }
      ctx.beginPath();
      for (let k = 0; k < 10; k++) {
        const r = (k % 2 === 0 ? 210 : 90) * u;
        const a = -Math.PI / 2 + (k * Math.PI) / 5;
        ctx.lineTo(r * Math.cos(a), 60 * u + r * Math.sin(a));
      }
      ctx.closePath();
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.strokeStyle = main;
      ctx.lineWidth = 8 * u;
      ctx.stroke();
      break;
    case 2: // hands & bubbles
      for (let i = 0; i < 14; i++) {
        ctx.beginPath();
        ctx.arc((rand() - 0.5) * 560 * u, (rand() - 0.5) * 380 * u, (20 + rand() * 50) * u, 0, Math.PI * 2);
        ctx.fillStyle = '#ffffffcc';
        ctx.strokeStyle = main;
        ctx.lineWidth = 5 * u;
        ctx.fill();
        ctx.stroke();
      }
      roundRect(p, -170, 40, 340, 150, 70, third);
      roundRect(p, -120, -10, 240, 90, 45, '#f7c9a5');
      break;
    case 3: // ball, racket & music note
      ctx.beginPath();
      ctx.arc(-150 * u, 0, 130 * u, 0, Math.PI * 2);
      ctx.fillStyle = accent;
      ctx.fill();
      ctx.strokeStyle = main;
      ctx.lineWidth = 10 * u;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(170 * u, -60 * u, 90 * u, 120 * u, 0.3, 0, Math.PI * 2);
      ctx.strokeStyle = third;
      ctx.lineWidth = 16 * u;
      ctx.stroke();
      roundRect(p, 180, 60, 26, 170, 10, third);
      break;
    default: // sun & smiles
      ctx.beginPath();
      ctx.arc(0, 0, 150 * u, 0, Math.PI * 2);
      ctx.fillStyle = main;
      ctx.fill();
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6;
        ctx.save();
        ctx.rotate(a);
        roundRect(p, -14, -260, 28, 80, 14, accent);
        ctx.restore();
      }
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-50 * u, -30 * u, 16 * u, 0, Math.PI * 2);
      ctx.arc(50 * u, -30 * u, 16 * u, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(0, 20 * u, 70 * u, 0.15 * Math.PI, 0.85 * Math.PI);
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 14 * u;
      ctx.stroke();
  }
  ctx.restore();

  const lines = copy.sub.split('\n');
  lines.forEach((l, i) => text(p, l, 500, 1040 + i * 92, 70, third === '#ffd166' ? main : '#2e2a26', { align: 'center', weight: 800, maxWidth: 860 }));
  roundRect(p, 120, H - 200, 760, 90, 45, accent);
  text(p, copy.footer, 500, H - 140, 40, '#2e2a26', { align: 'center', weight: 700, maxWidth: 720 });
}
