// The Year in review's club colours, safe to put white words on

const hex = (c: string, fallback: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : fallback);
const shade = (c: string, k: number) => {
  const n = parseInt(c.slice(1), 16);
  return `#${[16, 8, 0].map(s => Math.round(((n >> s) & 255) * k).toString(16).padStart(2, '0')).join('')}`;
};
/** The club's colour, darkened until white words on it are easy to read (a yellow or sky blue kit) */
export function storyColour(c: string): string {
  let out = c;
  for (let k = 0; k < 24 && contrastWithWhite(out) < 4.6; k++) out = shade(out, 0.92);
  return out;
}
const contrastWithWhite = (c: string) => {
  const lin = (v: number) => (v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  const n = parseInt(c.slice(1), 16);
  return 1.05 / (0.2126 * lin(((n >> 16) & 255) / 255) + 0.7152 * lin(((n >> 8) & 255) / 255) + 0.0722 * lin((n & 255) / 255) + 0.05);
};
const near = (a: string, b: string) => {
  const p = parseInt(a.slice(1), 16), q = parseInt(b.slice(1), 16);
  return [16, 8, 0].reduce((d, s) => d + Math.abs(((p >> s) & 255) - ((q >> s) & 255)), 0) < 90;
};
export function storyColours(primary: string, secondary: string) {
  const club = storyColour(hex(primary, '#0E7A55'));
  const two = storyColour(hex(secondary, shade(club, 0.55)));
  return { club, deep: shade(club, 0.55), second: near(two, club) ? shade(club, 0.7) : two };
}
