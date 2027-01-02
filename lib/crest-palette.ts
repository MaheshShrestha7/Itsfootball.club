/** The main colours in a crest, most used first, as #rrggbb. `data` is RGBA pixels (canvas ImageData).
 *  Takes the most common shades, so the blurred edges between two colours don't count. */
export function crestPalette(data: ArrayLike<number>, max = 6): string[] {
  const buckets = new Map<number, [number, number, number, number]>(); // count, then the r, g and b totals
  let seen = 0;
  for (let i = 0; i + 3 < data.length; i += 4) {
    if (data[i + 3] < 200) continue; // see-through
    seen++;
    const key = (data[i] >> 4 << 8) | (data[i + 1] >> 4 << 4) | (data[i + 2] >> 4);
    const b = buckets.get(key) || [0, 0, 0, 0];
    b[0]++; b[1] += data[i]; b[2] += data[i + 1]; b[3] += data[i + 2];
    buckets.set(key, b);
  }
  const picked: number[][] = [];
  for (const [n, r, g, b] of [...buckets.values()].sort((x, y) => y[0] - x[0])) {
    if (picked.length === max || n < seen * 0.005) break;
    const c = [r / n, g / n, b / n];
    if (picked.every(p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) > 70)) picked.push(c);
  }
  // Nearly white is white: photos and JPEGs are a shade off
  return picked.map(c => c.every(v => v > 247) ? '#ffffff' : `#${c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')}`);
}
