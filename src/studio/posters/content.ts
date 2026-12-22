/**
 * Text content of the drawn posters, kept apart from the drawing code so it is easy to edit.
 * Dates follow the chalkboard (2025-10-24 is a Friday) and the culture festival on 10/25・26.
 */

export const SCHOOL_NAME = '小船高等学校';
export const CLASS_NAME = '2年B組';

/** National holidays of Japan for 2025 and Jan-Mar 2026 (month 1-12, day). */
export const JP_HOLIDAYS: Record<number, ReadonlyArray<readonly [number, number, string]>> = {
  2025: [
    [1, 1, '元日'],
    [1, 13, '成人の日'],
    [2, 11, '建国記念の日'],
    [2, 23, '天皇誕生日'],
    [2, 24, '振替休日'],
    [3, 20, '春分の日'],
    [4, 29, '昭和の日'],
    [5, 3, '憲法記念日'],
    [5, 4, 'みどりの日'],
    [5, 5, 'こどもの日'],
    [5, 6, '振替休日'],
    [7, 21, '海の日'],
    [8, 11, '山の日'],
    [9, 15, '敬老の日'],
    [9, 23, '秋分の日'],
    [10, 13, 'スポーツの日'],
    [11, 3, '文化の日'],
    [11, 23, '勤労感謝の日'],
    [11, 24, '振替休日'],
  ],
  2026: [
    [1, 1, '元日'],
    [1, 12, '成人の日'],
    [2, 11, '建国記念の日'],
    [2, 23, '天皇誕生日'],
    [3, 20, '春分の日'],
  ],
};

export function isHoliday(year: number, month: number, day: number): boolean {
  return (JP_HOLIDAYS[year] ?? []).some(([m, d]) => m === month && d === day);
}

/** 0 = Sunday … 6 = Saturday (calendar arithmetic, no time zone involved). */
export function weekday(year: number, month: number, day: number): number {
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

export const WEEKDAY_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;

/** Marks shown on the year calendar (school days off and big events). */
export const CALENDAR_2025_MARKS: ReadonlyArray<{ month: number; day: number; label: string }> = [
  { month: 4, day: 8, label: '入学式' },
  { month: 6, day: 7, label: '体育祭' },
  { month: 7, day: 18, label: '終業式' },
  { month: 10, day: 25, label: '文化祭' },
  { month: 10, day: 26, label: '文化祭' },
  { month: 11, day: 11, label: '修学旅行' },
  { month: 12, day: 24, label: '終業式' },
];

export interface SchoolEvent {
  year: number;
  month: number;
  day: number;
  /** Last day for multi-day events. */
  endDay?: number;
  label: string;
  highlight?: boolean;
}

/** 令和7年度 (April 2025 - March 2026). */
export const ANNUAL_EVENTS_R7: readonly SchoolEvent[] = [
  { year: 2025, month: 4, day: 7, label: '始業式' },
  { year: 2025, month: 4, day: 8, label: '入学式', highlight: true },
  { year: 2025, month: 4, day: 15, label: '健康診断' },
  { year: 2025, month: 4, day: 24, label: '部活動紹介' },
  { year: 2025, month: 5, day: 13, label: '生徒総会' },
  { year: 2025, month: 5, day: 20, endDay: 22, label: '中間考査' },
  { year: 2025, month: 6, day: 7, label: '体育祭', highlight: true },
  { year: 2025, month: 6, day: 18, label: '芸術鑑賞会' },
  { year: 2025, month: 7, day: 1, endDay: 4, label: '期末考査' },
  { year: 2025, month: 7, day: 18, label: '終業式' },
  { year: 2025, month: 7, day: 22, endDay: 25, label: '夏期講習' },
  { year: 2025, month: 8, day: 6, label: '登校日' },
  { year: 2025, month: 8, day: 26, endDay: 29, label: '夏期講習' },
  { year: 2025, month: 9, day: 1, label: '始業式' },
  { year: 2025, month: 9, day: 12, label: '避難訓練' },
  { year: 2025, month: 9, day: 21, endDay: 30, label: '秋の交通安全運動' },
  { year: 2025, month: 10, day: 8, endDay: 10, label: '中間考査' },
  { year: 2025, month: 10, day: 24, label: '文化祭準備' },
  { year: 2025, month: 10, day: 25, endDay: 26, label: '文化祭', highlight: true },
  { year: 2025, month: 10, day: 27, label: '振替休業' },
  { year: 2025, month: 11, day: 11, endDay: 14, label: '修学旅行（2年）', highlight: true },
  { year: 2025, month: 11, day: 20, label: '進路説明会' },
  { year: 2025, month: 12, day: 1, endDay: 4, label: '期末考査' },
  { year: 2025, month: 12, day: 17, label: '球技大会' },
  { year: 2025, month: 12, day: 24, label: '終業式' },
  { year: 2026, month: 1, day: 8, label: '始業式' },
  { year: 2026, month: 1, day: 27, label: '百人一首大会' },
  { year: 2026, month: 2, day: 24, endDay: 27, label: '学年末考査' },
  { year: 2026, month: 3, day: 2, label: '卒業式', highlight: true },
  { year: 2026, month: 3, day: 17, label: '球技大会' },
  { year: 2026, month: 3, day: 24, label: '修了式' },
];

/** School-year months in order (April first). */
export const SCHOOL_YEAR_MONTHS_R7: ReadonlyArray<{ year: number; month: number }> = [
  ...[4, 5, 6, 7, 8, 9, 10, 11, 12].map((month) => ({ year: 2025, month })),
  ...[1, 2, 3].map((month) => ({ year: 2026, month })),
];

export function formatEventDate(e: SchoolEvent): string {
  const wd = WEEKDAY_JA[weekday(e.year, e.month, e.day)];
  if (e.endDay === undefined) return `${e.day}日（${wd}）`;
  const wd2 = WEEKDAY_JA[weekday(e.year, e.month, e.endDay)];
  return `${e.day}日（${wd}）〜${e.endDay}日（${wd2}）`;
}

/** Copy for the colourful posters (one per design). */
export const COLOR_POSTER_COPY: ReadonlyArray<{
  title: string;
  sub: string;
  footer: string;
  palette: readonly [string, string, string, string];
}> = [
  { title: '読書週間', sub: '本をひらけば\nあたらしい世界', footer: '図書委員会　10/27〜11/9', palette: ['#2f6fb5', '#f4c542', '#e8573f', '#fdf6e3'] },
  { title: '文化祭', sub: '10/25(土)・26(日)\nみんなでつくる二日間', footer: `${SCHOOL_NAME}　生徒会`, palette: ['#e2465a', '#ffd23f', '#3bb273', '#fff8ec'] },
  { title: '手洗い・うがい', sub: 'せっけんで30秒\nかぜに負けない', footer: '保健委員会', palette: ['#29a3c7', '#8bd3e6', '#f7a440', '#f2fbff'] },
  { title: '部活動紹介', sub: 'きみの「好き」を\n見つけよう', footer: '4/24(木) 放課後　体育館', palette: ['#7b4fc4', '#ff8fab', '#ffd166', '#fbf7ff'] },
  { title: 'あいさつ運動', sub: 'おはよう の一言で\n一日が明るく', footer: '生活委員会', palette: ['#f08a24', '#57b947', '#2c8fd6', '#fffaf0'] },
];
