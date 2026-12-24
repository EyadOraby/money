// Fetches today's fund prices and writes prices.json for the site.
//   node scripts/fetch-prices.mjs --out build/prices.json [--previous <url or file>]
// The previous prices (the live site's, else the committed seed) are kept for any
// fund the page doesn't show today. It never fails the build: a problem is a warning.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { SOURCE, parseSnduk, pickKnown, mergePrices } from './snduk.mjs';
import { KNOWN_FUNDS } from '../js/model.js';

const args = Object.fromEntries(
  process.argv.slice(2).reduce((acc, a, i, all) => (a.startsWith('--') ? [...acc, [a.slice(2), all[i + 1]]] : acc), []),
);
const out = args.out || 'build/prices.json';
const warn = (msg) => console.log(process.env.GITHUB_ACTIONS ? `::warning::${msg}` : `warning: ${msg}`);

async function get(url, tries = 3) {
  for (let k = 1; ; k++) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': 'Mozilla/5.0 (money app price check; +https://github.com/EyadOraby/money)', 'accept-language': 'ar,en;q=0.8' },
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (err) {
      if (k >= tries) throw err;
      await new Promise((r) => setTimeout(r, 5000 * k));
    }
  }
}

async function previousPrices() {
  const from = args.previous;
  if (from && /^https?:/.test(from)) {
    try {
      return JSON.parse(await get(from, 1));
    } catch (err) {
      warn(`could not read the live prices (${err.message}); using the committed prices.json`);
    }
  } else if (from) {
    try {
      return JSON.parse(await readFile(from, 'utf8'));
    } catch {
      /* fall through to the seed */
    }
  }
  return JSON.parse(await readFile(new URL('../prices.json', import.meta.url), 'utf8'));
}

const previous = await previousPrices();
let next = null;
try {
  const rows = parseSnduk(await get(SOURCE));
  const funds = pickKnown(rows);
  const all = rows.filter((r) => r.price && r.date);
  if (all.length < 20) throw new Error(`only ${all.length} priced funds found; the page layout may have changed`);
  next = { checkedAt: new Date().toISOString(), funds, all };
  for (const code of Object.keys(KNOWN_FUNDS)) if (!funds[code]) warn(`${code} (${KNOWN_FUNDS[code].name}) not found on snduk.com today`);
  console.log(`${all.length} priced funds; ${Object.entries(funds).map(([c, f]) => `${c} ${f.price} (${f.date})`).join(', ')}`);
} catch (err) {
  warn(`fund prices not updated: ${err.message}`);
}

const merged = mergePrices(previous, next);
await mkdir(dirname(out), { recursive: true });
await writeFile(out, JSON.stringify(merged, null, 1) + '\n');
console.log(`wrote ${out}`);
