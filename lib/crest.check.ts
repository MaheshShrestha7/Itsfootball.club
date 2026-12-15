// Run: npx esbuild lib/crest.check.ts --bundle --platform=node --log-level=warning --define:process.env.MEDIA_ORIGIN='"https://media.example.com"' | node
import assert from 'node:assert/strict';
import { sized, DEFAULT_CREST } from './crest';

const m = 'https://media.example.com';
assert.equal(sized(`${m}/clubs/a/crest.jpg`, 96), `${m}/cdn-cgi/image/width=96,fit=scale-down,format=auto,onerror=redirect/clubs/a/crest.jpg`);
assert.equal(sized(`${m}/clubs/a/logo.svg`, 96), `${m}/clubs/a/logo.svg`);
assert.equal(sized(`${m}/clubs/a/anim.GIF?x=1`, 96), `${m}/clubs/a/anim.GIF?x=1`);
assert.equal(sized('https://media.example.com.evil.net/x.jpg', 96), 'https://media.example.com.evil.net/x.jpg');
assert.equal(sized('https://abc.supabase.co/storage/v1/object/public/club-assets/x.png', 96), 'https://abc.supabase.co/storage/v1/object/public/club-assets/x.png');
assert.equal(sized(DEFAULT_CREST, 96), DEFAULT_CREST);
assert.equal(sized(null, 96), null);
assert.equal(sized(undefined, 96), undefined);
console.log('crest.check: ok');
