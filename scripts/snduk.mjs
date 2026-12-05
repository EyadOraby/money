// Reads fund prices from snduk.com's daily price table
// (https://snduk.com/eg/page/mutual-funds-prices-today). Pure functions, no network.
import { KNOWN_FUNDS } from '../js/model.js';

export const SOURCE = 'https://snduk.com/eg/page/mutual-funds-prices-today';

const MONTHS = {
  يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ابريل: 4, إبريل: 4, مايو: 5, يونيو: 6, يونية: 6,
  يوليو: 7, يولية: 7, أغسطس: 8, اغسطس: 8, سبتمبر: 9, أكتوبر: 10, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12,
  jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
};

/* Arabic-Indic digits and separators to plain ASCII; direction marks to spaces. */
export function toAscii(s) {
  return String(s)
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, '.')
    .replace(/[٬,]/g, '')
    .replace(/[‎‏؜ ‪-‮]/g, ' ');
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rlm: '‏', lrm: '‎' };
export function textOf(html) {
  return String(html)
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m)
    .replace(/\s+/g, ' ')
    .trim();
}

const pad = (n) => String(n).padStart(2, '0');

/* "٣ ديسمبر ٢٠٢٦" or "3 Dec 2026" to "2026-12-03". */
export function parseDate(s) {
  const t = toAscii(s);
  for (const m of t.matchAll(/(\d{1,2})\s+([^\s\d]+)\s+(\d{4})/g)) {
    const key = m[2].toLowerCase();
    const month = MONTHS[m[2]] ?? MONTHS[key.slice(0, 3)];
    const day = +m[1];
    if (month && day >= 1 && day <= 31) return `${m[3]}-${pad(month)}-${pad(day)}`;
  }
  return null;
}

/* "‏٢٢٫٢٨١٦ ج.م.‏" to {price: 22.2816, cur: 'EGP'}. */
export function parsePrice(s) {
  const t = toAscii(s);
  const m = /(\d+(?:\.\d+)?)/.exec(t);
  if (!m) return null;
  const price = parseFloat(m[1]);
  if (!(price > 0)) return null;
  const cur = /US\$|\$|USD/.test(t) ? 'USD' : /€|EUR/.test(t) ? 'EUR' : 'EGP';
  return { price, cur };
}

const slugOf = (html) => {
  const m = /\/funds\/([^/?#"'\s]+)/.exec(html);
  return m ? decodeURIComponent(m[1]) : null;
};
const cleanName = (s) => textOf(s).replace(/^[\d٠-٩\s.]+/, '').trim();

/* Every fund row as {id, name, type, date, price, cur}. Rows without a price are kept with price null. */
export function parseSnduk(html) {
  const rows = [];
  for (const tr of String(html).split(/<tr[\s>]/i).slice(1)) {
    const cells = [...tr.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((m) => m[1]);
    if (cells.length < 4) continue;
    const name = cleanName(cells[0]);
    if (!name) continue;
    const p = parsePrice(textOf(cells[3]));
    const date = parseDate(textOf(cells[2]));
    if (!date && !p && !slugOf(cells[0])) continue; // the header row
    rows.push({ id: slugOf(cells[0]) || name, name, type: textOf(cells[1]), date, price: p ? p.price : null, cur: p ? p.cur : null });
  }
  if (rows.length) return rows;
  // No table: read each fund link and the text right after it.
  const links = [...String(html).matchAll(/<a[^>]+href=["']([^"']*\/funds\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)];
  links.forEach((m, k) => {
    const end = k + 1 < links.length ? links[k + 1].index : m.index + 4000;
    const after = textOf(String(html).slice(m.index + m[0].length, end));
    const name = cleanName(m[2]);
    if (!name) return;
    const date = parseDate(after);
    const priceText = /([\d٠-٩][\d٠-٩.,٫٬]*)\s*(ج\.?\s?م|US\$|\$|€)/.exec(after);
    const p = priceText ? parsePrice(priceText[0]) : null;
    rows.push({ id: slugOf(m[1]) || name, name, type: '', date, price: p ? p.price : null, cur: p ? p.cur : null });
  });
  return rows;
}

/* The app's known funds, by slug first, then by part of the Arabic name. */
export function pickKnown(rows) {
  const out = {};
  for (const [code, f] of Object.entries(KNOWN_FUNDS)) {
    const row = rows.find((r) => r.id === f.slug) || rows.find((r) => r.name.includes(f.match));
    if (row && row.price && row.date) out[code] = { name: f.name, price: row.price, date: row.date, source: row.id };
  }
  return out;
}

/* Keep whichever price is newer, fund by fund, so a bad day never loses a good price. */
export function mergePrices(previous, next) {
  const funds = { ...((previous && previous.funds) || {}) };
  for (const [code, p] of Object.entries((next && next.funds) || {})) {
    if (!funds[code] || !funds[code].date || p.date >= funds[code].date) funds[code] = p;
  }
  const all = next && next.all && next.all.length ? next.all : (previous && previous.all) || [];
  return {
    checkedAt: (next && next.checkedAt) || (previous && previous.checkedAt) || null,
    source: SOURCE,
    funds,
    all,
  };
}
