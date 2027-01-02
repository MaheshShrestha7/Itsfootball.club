import assert from 'node:assert/strict';
import { crestPalette } from './crest-palette';

const px = (n: number, ...rgba: number[]) => Array.from({ length: n }, () => rgba).flat();
// Most used first; near shades of one colour count once; see-through and stray pixels are left out
assert.deepEqual(
  crestPalette([...px(500, 32, 67, 155, 255), ...px(200, 36, 75, 165, 255), ...px(300, 254, 253, 254, 255), ...px(4, 0, 255, 0, 255), ...px(900, 0, 0, 0, 0)]),
  ['#20439b', '#ffffff'],
);
assert.equal(crestPalette(Array.from({ length: 8 }, (_, i) => px(100, i % 2 * 255, (i >> 1) % 2 * 255, (i >> 2) * 255, 255)).flat()).length, 6);
assert.deepEqual(crestPalette(px(50, 9, 9, 9, 0)), []);
console.log('crest-palette: ok');
