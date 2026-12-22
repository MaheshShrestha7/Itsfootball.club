// Fonts and images for drawn pictures (link preview cards in app/api/og, the club app's install pictures in
// app/api/app-art): fetched on the server and handed to next/og's ImageResponse.
import { imageSize } from './og-card';

// ---------- fonts: Outfit (headings) and Plus Jakarta Sans (text), as on the site ----------
export type Font = { name: string; data: ArrayBuffer; weight: 500 | 600 | 700 | 800 | 900; style: 'normal' };
let fontsPromise: Promise<Font[]> | null = null;

async function googleFont(family: string, weight: Font['weight']): Promise<Font | null> {
  try {
    // Without a browser user agent Google Fonts answers with TrueType, which the renderer reads
    const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, '+')}:wght@${weight}`)).text();
    const src = css.match(/src: url\(([^)]+)\) format\('(?:opentype|truetype)'\)/)?.[1];
    if (!src) return null;
    const res = await fetch(src);
    return res.ok ? { name: family, data: await res.arrayBuffer(), weight, style: 'normal' } : null;
  } catch {
    return null;
  }
}

export function loadFonts(): Promise<Font[]> {
  fontsPromise ??= Promise.all([
    googleFont('Outfit', 700), googleFont('Outfit', 800), googleFont('Outfit', 900),
    googleFont('Plus Jakarta Sans', 500), googleFont('Plus Jakarta Sans', 600),
  ]).then(list => {
    const fonts = list.filter((f): f is Font => !!f);
    if (fonts.length < list.length) fontsPromise = null; // try again on the next card
    return fonts;
  });
  return fontsPromise;
}

// ---------- images: fetched here so a broken or unsupported one is left out instead of failing the card ----------
const IMAGE_TYPES: [string, (b: Uint8Array) => boolean][] = [
  ['image/png', b => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47],
  ['image/jpeg', b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/gif', b => b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46],
  ['image/webp', b => b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50],
];
const MAX_IMAGE_BYTES = 6 * 1024 * 1024;

export async function imageData(src: string | null | undefined, origin: string): Promise<string | null> {
  return (await photoData(src, origin))?.src ?? null;
}

/** An image as a data URL with its size (for a photo shown whole), or null */
export async function photoData(src: string | null | undefined, origin: string): Promise<{ src: string; w: number; h: number } | null> {
  if (!src) return null;
  const sized = (data: string, bytes: Uint8Array) => {
    const size = imageSize(bytes);
    return size ? { src: data, ...size } : null;
  };
  if (src.startsWith('data:')) {
    return /^data:image\/(png|jpeg|gif|webp);base64,/.test(src) ? sized(src, new Uint8Array(Buffer.from(src.slice(src.indexOf(',') + 1), 'base64'))) : null;
  }
  try {
    const url = new URL(src, origin);
    if (url.protocol !== 'https:' && url.origin !== origin) return null;
    const res = await fetch(url, { signal: AbortSignal.timeout(5000) });
    if (!res.ok || Number(res.headers.get('content-length') || 0) > MAX_IMAGE_BYTES) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (bytes.length > MAX_IMAGE_BYTES) return null;
    const type = IMAGE_TYPES.find(([, test]) => test(bytes))?.[0];
    return type ? sized(`data:${type};base64,${Buffer.from(bytes).toString('base64')}`, bytes) : null;
  } catch {
    return null;
  }
}
