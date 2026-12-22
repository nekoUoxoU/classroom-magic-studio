/** Shared helpers for poster painters (Canvas 2D). Sizes are given in "units" = width / 1000. */

export const POSTER_FONT = '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
export const POSTER_SERIF = '"Noto Serif JP", "Yu Mincho", "Hiragino Mincho ProN", serif';

export interface Painter {
  ctx: CanvasRenderingContext2D;
  w: number;
  h: number;
  /** One unit = 1/1000 of the canvas width. */
  u: number;
}

export function makePainter(ctx: CanvasRenderingContext2D, w: number, h: number): Painter {
  return { ctx, w, h, u: w / 1000 };
}

export function font(p: Painter, sizeUnits: number, weight = 700, family = POSTER_FONT): string {
  return `${weight} ${Math.max(6, sizeUnits * p.u)}px ${family}`;
}

/** Deterministic pseudo random generator (same picture every time). */
export function seeded(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plain paper with a faint grain and darker edge. */
export function paper(p: Painter, color: string, seed: number): void {
  const { ctx, w, h } = p;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, w, h);
  const rand = seeded(seed);
  const n = Math.round((w * h) / 2600);
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(110,90,60,0.035)' : 'rgba(255,255,255,0.05)';
    ctx.fillRect(rand() * w, rand() * h, (2 + rand() * 6) * p.u, Math.max(1, 0.6 * p.u));
  }
  ctx.strokeStyle = 'rgba(80,64,40,0.18)';
  ctx.lineWidth = 3 * p.u;
  ctx.strokeRect(1.5 * p.u, 1.5 * p.u, w - 3 * p.u, h - 3 * p.u);
}

export function text(
  p: Painter,
  str: string,
  x: number,
  y: number,
  sizeUnits: number,
  color: string,
  opts: { weight?: number; align?: CanvasTextAlign; baseline?: CanvasTextBaseline; family?: string; maxWidth?: number } = {},
): void {
  const { ctx } = p;
  ctx.font = font(p, sizeUnits, opts.weight ?? 700, opts.family);
  ctx.fillStyle = color;
  ctx.textAlign = opts.align ?? 'left';
  ctx.textBaseline = opts.baseline ?? 'alphabetic';
  if (opts.maxWidth) ctx.fillText(str, x * p.u, y * p.u, opts.maxWidth * p.u);
  else ctx.fillText(str, x * p.u, y * p.u);
}

export function roundRect(
  p: Painter,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  fill: string | null,
  stroke?: string,
  lineWidth = 2,
): void {
  const { ctx, u } = p;
  ctx.beginPath();
  ctx.roundRect(x * u, y * u, w * u, h * u, r * u);
  if (fill) {
    ctx.fillStyle = fill;
    ctx.fill();
  }
  if (stroke) {
    ctx.strokeStyle = stroke;
    ctx.lineWidth = lineWidth * u;
    ctx.stroke();
  }
}

export function line(
  p: Painter,
  pts: ReadonlyArray<readonly [number, number]>,
  color: string,
  widthUnits: number,
  dash?: number[],
): void {
  const { ctx, u } = p;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x * u, y * u) : ctx.lineTo(x * u, y * u)));
  ctx.strokeStyle = color;
  ctx.lineWidth = widthUnits * u;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.setLineDash(dash ? dash.map((d) => d * u) : []);
  ctx.stroke();
  ctx.setLineDash([]);
}
