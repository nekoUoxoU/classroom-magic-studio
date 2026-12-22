import type { PosterKind } from '../../../studio/types';
import { paintAnnualEvents } from './annualEvents';
import { paintColorPoster } from './colorPoster';
import { makePainter } from './common';
import { paintSchoolMap } from './schoolMap';
import { paintTrafficSafety } from './trafficSafety';
import { paintYearCalendar } from './yearCalendar';

/** Draw a poster of `kind` filling the whole canvas. Image posters are not drawn here. */
export function paintPoster(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  kind: PosterKind,
  variant: number,
): void {
  const p = makePainter(ctx, w, h);
  switch (kind) {
    case 'yearCalendar':
      return paintYearCalendar(p);
    case 'annualEvents':
      return paintAnnualEvents(p);
    case 'schoolMap':
      return paintSchoolMap(p);
    case 'trafficSafety':
      return paintTrafficSafety(p);
    case 'colorPoster':
      return paintColorPoster(p, variant);
    case 'kofuneMap':
      // Placeholder only: the map is an image (see posterImages.ts).
      ctx.fillStyle = '#f4efe2';
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#7a6f60';
      ctx.font = `700 ${Math.round(w / 22)}px "Noto Sans JP", sans-serif`;
      ctx.textAlign = 'center';
      ctx.fillText('地図画像なし', w / 2, h / 2);
      return;
  }
}
