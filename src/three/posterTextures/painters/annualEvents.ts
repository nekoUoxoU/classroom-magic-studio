import {
  ANNUAL_EVENTS_R7,
  SCHOOL_NAME,
  SCHOOL_YEAR_MONTHS_R7,
  formatEventDate,
} from '../../../studio/posters/content';
import { type Painter, line, paper, roundRect, text } from './common';

/** 令和7年度 年間行事予定表 (April-March), 12 month columns in two rows (A1 landscape). */
export function paintAnnualEvents(p: Painter): void {
  paper(p, '#fbfaf4', 707);
  const H = p.h / p.u;
  roundRect(p, 30, 26, 940, 74, 10, '#2f6b4f');
  text(p, '令和7年度　年間行事予定表', 500, 77, 40, '#ffffff', { align: 'center', weight: 800 });
  text(p, `${SCHOOL_NAME}`, 950, 128, 18, '#4a4038', { align: 'right' });
  text(p, '（2025年4月〜2026年3月）', 50, 128, 18, '#4a4038', { weight: 500 });

  const cols = 6;
  const top = 146;
  const colW = 940 / cols;
  const rowH = (H - top - 30) / 2;
  SCHOOL_YEAR_MONTHS_R7.forEach(({ year, month }, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const x0 = 30 + col * colW;
    const y0 = top + row * rowH;
    roundRect(p, x0 + 3, y0 + 3, colW - 6, rowH - 8, 6, 'rgba(255,255,255,0.85)', 'rgba(47,107,79,0.45)', 1.4);
    roundRect(p, x0 + 3, y0 + 3, colW - 6, 38, 6, month === 10 ? '#e2465a' : '#d9eadf');
    text(p, `${month}月`, x0 + colW / 2, y0 + 32, 24, month === 10 ? '#ffffff' : '#2f6b4f', { align: 'center', weight: 800 });
    const events = ANNUAL_EVENTS_R7.filter((e) => e.year === year && e.month === month);
    let y = y0 + 64;
    for (const e of events) {
      if (e.highlight) {
        roundRect(p, x0 + 8, y - 17, colW - 16, 44, 5, 'rgba(244,197,66,0.4)');
      }
      text(p, formatEventDate(e), x0 + 12, y, 12, '#6a5d50', { weight: 500, maxWidth: colW - 22 });
      text(p, e.label, x0 + 12, y + 20, 15.5, e.highlight ? '#b4233b' : '#2e2a26', { weight: 700, maxWidth: colW - 22 });
      y += 46;
    }
  });
  line(p, [[30, H - 22], [970, H - 22]], 'rgba(47,107,79,0.5)', 1.5);
}
