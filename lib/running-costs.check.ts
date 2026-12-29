// Self-check for the running costs sums.
// Run: npx esbuild lib/running-costs.check.ts --bundle --platform=node --log-level=warning | node
import assert from 'node:assert/strict';
import { aud, audMonthly, monthlyTotal, AUD_PER_USD } from './running-costs';

assert.equal(audMonthly({ name: '', service: '', what: '', usdMonthly: 10 }), 10 * AUD_PER_USD);
assert.equal(audMonthly({ name: '', service: '', what: '', audMonthly: 4 }), 4);
assert.equal(audMonthly({ name: '', service: '', what: '' }), 0);
assert.equal(monthlyTotal([{ name: '', service: '', what: '', usdMonthly: 2 }, { name: '', service: '', what: '', audMonthly: 1 }]), 2 * AUD_PER_USD + 1);
assert.equal(aud(0), 'A$0');
assert.equal(aud(3.9166), 'A$3.92');
assert.equal(aud(52.4), 'A$52');
const total = monthlyTotal();
assert.ok(total > 40 && total < 70, `monthly total looks off: ${total}`);
console.log('running-costs ok');
