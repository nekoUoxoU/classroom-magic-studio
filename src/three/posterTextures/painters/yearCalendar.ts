import {
  CALENDAR_2025_MARKS,
  JP_HOLIDAYS,
  SCHOOL_NAME,
  WEEKDAY_JA,
  daysInMonth,
  isHoliday,
  weekday,
} from '../../../studio/posters/content';
import { type Painter, line, paper, roundRect, text } from './common';

const YEAR = 2025;

/** 2025 year calendar, 1月〜12月 in a 3 x 4 grid (B1 portrait). */
export function paintYearCalendar(p: Painter): void {
  paper(p, '#fffdf7', 2025);
  const H = p.h / p.u;
  text(p, `${YEAR}`, 500, 108, 92, '#c2412d', { align: 'center', weight: 800 });
  text(p, '令和7年　年間カレンダー', 500, 162, 34, '#3a3128', { align: 'center' });
  line(p, [[70, 186], [930, 186]], '#c2412d', 3);

  const cols = 3;
  const gx = 46;
  const gy = 214;
  const cellW = (1000 - gx * 2) / cols;
  const cellH = (H - gy - 92) / 4;
  const marks = new Map(CALENDAR_2025_MARKS.map((m) => [`${m.month}-${m.day}`, m.label]));

  for (let m = 1; m <= 12; m++) {
    const col = (m - 1) % cols;
    const row = Math.floor((m - 1) / cols);
    const x0 = gx + col * cellW + 10;
    const y0 = gy + row * cellH + 6;
    const w = cellW - 20;
    roundRect(p, x0, y0, w, cellH - 16, 10, 'rgba(255,255,255,0.75)', 'rgba(90,70,50,0.25)', 1.5);
    text(p, `${m}`, x0 + 16, y0 + 50, 44, '#2f5d8a', { weight: 800 });
    text(p, '月', x0 + 16 + (m >= 10 ? 52 : 28), y0 + 50, 22, '#2f5d8a');
    const dw = w / 7;
    for (let d = 0; d < 7; d++) {
      const c = d === 0 ? '#c2412d' : d === 6 ? '#2f6fb5' : '#5a5046';
      text(p, WEEKDAY_JA[d], x0 + dw * (d + 0.5), y0 + 84, 17, c, { align: 'center' });
    }
    const first = weekday(YEAR, m, 1);
    const n = daysInMonth(YEAR, m);
    const rowH = (cellH - 16 - 104 - 34) / 6; // 6 week rows + room for holiday names
    for (let day = 1; day <= n; day++) {
      const idx = first + day - 1;
      const cx = x0 + dw * ((idx % 7) + 0.5);
      const cy = y0 + 104 + rowH * (Math.floor(idx / 7) + 0.68);
      const wd = idx % 7;
      const holiday = isHoliday(YEAR, m, day);
      const mark = marks.get(`${m}-${day}`);
      if (mark) {
        p.ctx.beginPath();
        p.ctx.arc(cx * p.u, (cy - 6.5) * p.u, 15 * p.u, 0, Math.PI * 2);
        p.ctx.fillStyle = 'rgba(244,197,66,0.55)';
        p.ctx.fill();
      }
      const color = wd === 0 || holiday ? '#c2412d' : wd === 6 ? '#2f6fb5' : '#2e2a26';
      text(p, `${day}`, cx, cy, 20, color, { align: 'center', weight: 600 });
    }
    // Holiday names under the grid (small).
    const names = (JP_HOLIDAYS[YEAR] ?? []).filter(([hm]) => hm === m).map(([, d, nm]) => `${d}日 ${nm}`);
    if (names.length) {
      text(p, names.join('　'), x0 + 12, y0 + cellH - 26, 12.5, '#a2402f', { weight: 500, maxWidth: w - 24 });
    }
  }
  roundRect(p, 600, H - 70, 22, 22, 4, 'rgba(244,197,66,0.75)');
  text(p, '学校行事', 630, H - 52, 18, '#5a5046', { weight: 500 });
  text(p, SCHOOL_NAME, 950, H - 52, 20, '#5a5046', { align: 'right' });
  text(p, '赤字：日曜・祝日　青字：土曜', 60, H - 52, 18, '#5a5046', { weight: 500 });
}
