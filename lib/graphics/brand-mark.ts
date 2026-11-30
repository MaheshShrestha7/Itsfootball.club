// Vector Canvas2D renderer for the official itsfootball.club goal-and-ball wordmark and icon.
// Uses the exact SVG path data from components/BrandLogo.tsx and colour tokens from docs/brand/README.md.

const WORDMARK_LETTERS =
  'M8.7 0H24.2V-77.3H8.7Z M75.9 -77.3H60.2V-98.4H44.7V-77.3H31.1V-64.6H44.7V-18.5C44.7 -6 51.6 0 66.1 0H75.9V-12.7H68.3C62.2 -12.7 60.2 -14.7 60.2 -20.4V-64.6H75.9Z M113.8 1.8C131.8 1.8 145 -7.3 145 -22C145 -33.2 138.1 -39.9 123 -43.3L109.8 -46.2C102.8 -47.8 98.7 -51 98.7 -56.2C98.7 -62.1 104.2 -66.8 113 -66.8C122.2 -66.8 128.2 -61.3 128.3 -53.8H143.1C142.7 -69.4 130.2 -79 112.8 -79C95.1 -79 83.2 -69.6 83.2 -55.9C83.2 -44.4 90.8 -37 105.4 -33.8L118.2 -30.9C124.9 -29.4 129.4 -26.4 129.4 -21.1C129.4 -14.9 123.3 -10.5 113.5 -10.5C103.4 -10.5 97.6 -15.2 96.7 -23.5H81.5C82.5 -6.7 96 1.8 113.8 1.8Z M193.1 -77.3H177.3V-87.4C177.3 -93.9 179.7 -96.4 186.3 -96.4H193.1V-109.1H183.8C169.9 -109.1 161.9 -102 161.9 -89.9V-77.3H148V-64.6H161.9V0H177.3V-64.6H193.1Z M235 1.8C257.1 1.8 272 -14.7 272 -38.5C272 -62.5 257.1 -79.1 235 -79.1C212.9 -79.1 197.9 -62.5 197.9 -38.5C197.9 -14.7 212.9 1.8 235 1.8ZM235 -11.6C221.7 -11.6 213.6 -22 213.6 -38.5C213.6 -55.2 221.8 -65.8 235 -65.8C248.2 -65.8 256.4 -55.2 256.4 -38.5C256.4 -22.1 248.2 -11.6 235 -11.6Z M315.9 1.8C338 1.8 352.9 -14.7 352.9 -38.5C352.9 -62.5 338 -79.1 315.9 -79.1C293.8 -79.1 278.8 -62.5 278.8 -38.5C278.8 -14.7 293.8 1.8 315.9 1.8ZM315.9 -11.6C302.7 -11.6 294.5 -22 294.5 -38.5C294.5 -55.2 302.7 -65.8 315.9 -65.8C329.1 -65.8 337.3 -55.2 337.3 -38.5C337.3 -22.1 329.2 -11.6 315.9 -11.6Z M400.9 -77.3H385.2V-98.4H369.7V-77.3H356V-64.6H369.7V-18.5C369.7 -6 376.6 0 391.1 0H400.9V-12.7H393.3C387.2 -12.7 385.2 -14.7 385.2 -20.4V-64.6H400.9Z M449.4 1.5C469.5 1.5 482.9 -14.7 482.9 -38.7C482.9 -62.5 469.4 -78.9 449.4 -78.9C439.4 -78.9 430.7 -74.7 425.7 -66.1H425.6V-109.1H410.1V0H425.3V-11.8H425.4C430.6 -2.8 439.3 1.5 449.4 1.5ZM446.2 -11.8C433 -11.8 424.5 -22.4 424.5 -38.7C424.5 -54.9 433 -65.6 446.2 -65.6C458.7 -65.6 467.2 -56.2 467.2 -38.7C467.2 -21.2 458.7 -11.8 446.2 -11.8Z M517.1 1.2C530.4 1.2 536.7 -4.8 540 -11H540.3V0H555.5V-53C555.5 -68.8 543.8 -78.9 524.8 -78.9C505.5 -78.9 492.9 -68.5 492.2 -53.8H507.4C508 -60.9 514.7 -66.2 524.6 -66.2C534.4 -66.2 540.2 -60.8 540.2 -53.3V-52.7C540.2 -47 535.4 -47.2 520.8 -45.4C505.1 -43.6 490.3 -39.8 490.3 -22.1C490.3 -6.7 501.7 1.2 517.1 1.2ZM520.3 -11.2C511.3 -11.2 505.7 -15.2 505.7 -21.8C505.7 -29.7 513.3 -32.7 521.7 -33.9C529.9 -35.1 538.1 -36.3 540.3 -38V-28.9C540.3 -19.4 533.9 -11.2 520.3 -11.2Z M585.4 -109.1H569.9V0H585.4Z M615.3 -109.1H599.8V0H615.3Z';

const WORDMARK_FRAME = 'M-43.1 28.3 V-221.8 H674.6 V28.3 H642 V-189.2 H-10.5 V28.3 Z';

const WORDMARK_CLUB =
  'M693.8 0.7C697.3 0.7 700 -1.9 700 -5.4C700 -8.8 697.3 -11.6 693.8 -11.6C690.4 -11.6 687.7 -8.8 687.7 -5.4C687.7 -1.9 690.4 0.7 693.8 0.7Z M726.2 1.1C737.3 1.1 745.5 -6.2 746.5 -15.9H737.2C735.9 -10.5 732.6 -6.9 726.3 -6.9C718.2 -6.9 713.5 -13.3 713.5 -23.1C713.5 -33 718.3 -39.5 726.3 -39.5C732.5 -39.5 736.3 -35.8 737.3 -30.5H746.5C745.4 -40.4 737.3 -47.5 726.2 -47.5C713 -47.5 704.1 -37.4 704.1 -23.1C704.1 -8.9 712.9 1.1 726.2 1.1Z M760.7 -65.5H751.4V0H760.7Z M784.9 0.9C791.1 0.9 795.8 -1.7 798.9 -7V0H808V-46.4H798.7V-19.7C798.7 -11.1 793.9 -7.4 787.6 -7.4C781.1 -7.4 777.4 -11.2 777.4 -18.6V-46.4H768.1V-17.5C768.1 -5.4 775.4 0.9 784.9 0.9Z M839 0.9C851.1 0.9 859.2 -8.8 859.2 -23.2C859.2 -37.5 851.1 -47.3 839.1 -47.3C833.1 -47.3 827.8 -44.8 824.8 -39.7H824.8V-65.5H815.5V0H824.6V-7.1H824.7C827.8 -1.7 833 0.9 839 0.9ZM837.1 -7.1C829.2 -7.1 824.1 -13.4 824.1 -23.2C824.1 -33 829.2 -39.4 837.1 -39.4C844.6 -39.4 849.8 -33.7 849.8 -23.2C849.8 -12.7 844.6 -7.1 837.1 -7.1Z';

const WORDMARK_SPEED =
  'M46.2 -156.7 L93.1 -133.8 A3.5 3.5 0 0 0 96.1 -140.2 L49.2 -162.9 A3.5 3.5 0 0 0 46.2 -156.7 Z M37.2 -138.2 L66.5 -123.8 A3.5 3.5 0 0 0 69.5 -130.2 L40.2 -144.4 A3.5 3.5 0 0 0 37.2 -138.2 Z';

const ICON_FRAME = 'M2.6 175.1 V83.8 H253.4 V175.1 H230.3 V106.9 H25.7 V175.1 Z';

export const WORDMARK_ASPECT = 905.2 / 250.1; // ~3.6194
export const ICON_ASPECT = 254.9 / 95.3; // ~2.6747

/** Official brand colours from docs/brand/README.md */
export const BRAND_PALETTE = {
  dark: {
    primary: '#F8FAFC', // Chalk
    secondary: '#94A3B8', // Mist
    ball: '#10B981', // Emerald
  },
  light: {
    primary: '#0F172A', // Goal Navy
    secondary: '#64748B', // Slate
    ball: '#047857', // Deep Emerald
  },
} as const;

export function wordmarkWidth(height: number): number {
  return Math.round(height * WORDMARK_ASPECT);
}

export function brandIconWidth(height: number): number {
  return Math.round(height * ICON_ASPECT);
}

/** Draws the crisp vector itsfootball.club wordmark at (x, y) with the requested height. */
export function drawBrandWordmark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  mode: 'dark' | 'light',
  opts: { alpha?: number; includeSpeedLines?: boolean } = {},
): number {
  const w = wordmarkWidth(height);
  const scale = height / 250.1;
  const pal = BRAND_PALETTE[mode];
  const withSpeed = opts.includeSpeedLines ?? w >= 160;

  ctx.save();
  if (opts.alpha !== undefined) ctx.globalAlpha *= opts.alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  // Shift viewBox (-43.1, -221.8) to origin (0, 0)
  ctx.translate(43.1, 221.8);

  if (typeof Path2D !== 'undefined') {
    ctx.fillStyle = pal.primary;
    ctx.fill(new Path2D(WORDMARK_LETTERS));
    ctx.fill(new Path2D(WORDMARK_FRAME));
    ctx.fillStyle = pal.secondary;
    ctx.fill(new Path2D(WORDMARK_CLUB));
    ctx.fillStyle = pal.ball;
    ctx.beginPath();
    ctx.arc(13.9, -164.9, 21.7, 0, Math.PI * 2);
    ctx.fill();
    if (withSpeed) {
      ctx.fill(new Path2D(WORDMARK_SPEED));
    }
  } else {
    // Graceful text fallback if Path2D is unavailable
    ctx.restore();
    ctx.save();
    if (opts.alpha !== undefined) ctx.globalAlpha *= opts.alpha;
    ctx.fillStyle = pal.primary;
    ctx.font = `700 ${Math.round(height * 0.72)}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText('itsfootball.club', x, y + height / 2);
  }
  ctx.restore();
  return w;
}

/** Draws the goal-and-ball icon without letters at (x, y) with the requested height. */
export function drawBrandIcon(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  height: number,
  mode: 'dark' | 'light',
  alpha = 1,
): number {
  const w = brandIconWidth(height);
  const scale = height / 95.3;
  const pal = BRAND_PALETTE[mode];

  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.translate(-0.6, -81.8);

  if (typeof Path2D !== 'undefined') {
    ctx.fillStyle = pal.primary;
    ctx.fill(new Path2D(ICON_FRAME));
    ctx.fillStyle = pal.ball;
    ctx.beginPath();
    ctx.arc(46.2, 127.4, 17.7, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
  return w;
}
