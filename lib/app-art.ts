// The club app's install pictures: the screenshots Chrome shows in its install sheet, and the opening
// screens an iPhone shows while the Home Screen app starts. Drawn by app/api/app-art; linked from the
// club manifest (app/[clubSlug]/manifest.webmanifest) and the club layout's appleWebApp.startupImage.

export type AppTheme = 'light' | 'dark';

/** The page background of each theme (globals.css), used for the app's opening screen and its bars */
export const APP_COLORS: Record<AppTheme, string> = { light: '#F3F5F9', dark: '#070A0F' };

export const appTheme = (value: string | null | undefined): AppTheme => (value === 'light' ? 'light' : 'dark');

/** Screenshots in Chrome's install sheet, in order */
export const SHOTS = [
  { kind: 'fixtures', label: 'Fixtures and live scores' },
  { kind: 'pass', label: 'Your member pass' },
  { kind: 'news', label: 'Club news and alerts' },
] as const;
export const SHOT_W = 1080;
export const SHOT_H = 1920;

// iPhones in portrait: CSS width x height and pixel ratio. iOS shows an opening screen only when its
// size matches the phone exactly, so each phone size needs its own picture.
// shortcut: iPhones only (no iPads, no landscape); add sizes as new iPhones come out
export const LAUNCH_SIZES = [
  [440, 956, 3], // 16 Pro Max, 17 Pro Max
  [402, 874, 3], // 16 Pro, 17, 17 Pro
  [420, 912, 3], // Air
  [430, 932, 3], // 14 Pro Max, 15 Plus, 15 Pro Max, 16 Plus
  [393, 852, 3], // 14 Pro, 15, 15 Pro, 16, 16e
  [428, 926, 3], // 12 Pro Max, 13 Pro Max, 14 Plus
  [390, 844, 3], // 12, 12 Pro, 13, 13 Pro, 14
  [375, 812, 3], // X, XS, 11 Pro, 12 mini, 13 mini
  [414, 896, 3], // XS Max, 11 Pro Max
  [414, 896, 2], // XR, 11
  [414, 736, 3], // 6 Plus to 8 Plus
  [375, 667, 2], // 6 to 8, SE (2nd and 3rd)
  [320, 568, 2], // SE (1st)
] as const;

/** True for a picture size some iPhone asks for, so the drawing route can't be asked for any size */
export function isLaunchSize(w: number, h: number): boolean {
  return LAUNCH_SIZES.some(([cw, ch, r]) => cw * r === w && ch * r === h);
}

export function appArtUrl(slug: string, kind: string, theme: AppTheme, size?: { w: number; h: number }): string {
  const q = new URLSearchParams({ c: slug, k: kind, t: theme });
  if (size) {
    q.set('w', String(size.w));
    q.set('h', String(size.h));
  }
  return `/api/app-art?${q}`;
}

/** The club's iPhone opening screens, one per phone size (appleWebApp.startupImage) */
export function startupImages(slug: string, theme: AppTheme): { url: string; media: string }[] {
  return LAUNCH_SIZES.map(([w, h, r]) => ({
    url: appArtUrl(slug, 'launch', theme, { w: w * r, h: h * r }),
    media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${r}) and (orientation: portrait)`,
  }));
}
