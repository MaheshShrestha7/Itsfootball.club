// Run: esbuild lib/app-art.check.ts --bundle --platform=node | node
import assert from 'node:assert/strict';
import { LAUNCH_SIZES, appTheme, isLaunchSize, startupImages } from './app-art';

assert.equal(appTheme('light'), 'light');
assert.equal(appTheme('LIGHT'), 'dark');
assert.equal(appTheme(null), 'dark');

assert.ok(isLaunchSize(1290, 2796), '15 Pro Max');
assert.ok(isLaunchSize(750, 1334), 'SE');
assert.ok(isLaunchSize(828, 1792), 'XR');
assert.ok(!isLaunchSize(2796, 1290), 'landscape is not drawn');
assert.ok(!isLaunchSize(4000, 8000), 'any size is refused');

// Two phones of one CSS size differ by pixel ratio, so no two entries may share a media query
const media = startupImages('harbourside', 'light').map(s => s.media);
assert.equal(new Set(media).size, LAUNCH_SIZES.length);
const first = startupImages('harbourside', 'light')[0];
assert.equal(first.url, '/api/app-art?c=harbourside&k=launch&t=light&w=1320&h=2868');
assert.match(first.media, /^\(device-width: 440px\) and \(device-height: 956px\) and \(-webkit-device-pixel-ratio: 3\) and \(orientation: portrait\)$/);

console.log('app-art ok');
