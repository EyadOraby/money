// Turns what you type into numbers and dates: "500k", "1.2m", "٥٠٠٠٠",
// and a whole CD in one line: "NBE 500k 18.75% monthly 3y 1/3/2026".
import { BANKS, CD_PRODUCTS } from './catalog.js';
import { ymd, addMonths } from './model.js';

const ascii = (s) =>
  String(s ?? '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/٫/g, '.')
    .replace(/[٬]/g, ',');

/* "500k" → 500000, "1.2m" → 1200000, "250,000" → 250000, "50 الف" → 50000. Null if it isn't an amount. */
export function parseAmount(text) {
  const t = ascii(text).trim().toLowerCase().replace(/\s+/g, ' ');
  const m = /^(?:egp\s*)?(\d[\d,]*(?:\.\d+)?|\.\d+)\s*(k|m|mn|thousand|million|الف|ألف|آلاف|مليون)?\s*(?:egp|le|ج|جنيه)?$/.exec(t);
  if (!m) return null;
  const n = parseFloat(m[1].replace(/,/g, ''));
  if (!Number.isFinite(n)) return null;
  const mult = !m[2] ? 1 : /^(k|thousand|الف|ألف|آلاف)$/.test(m[2]) ? 1e3 : 1e6;
  return Math.round(n * mult * 100) / 100;
}

const MONTHS = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12,
  يناير: 1, فبراير: 2, مارس: 3, أبريل: 4, ابريل: 4, مايو: 5, يونيو: 6, يوليو: 7, أغسطس: 8, اغسطس: 8, سبتمبر: 9, أكتوبر: 10, اكتوبر: 10, نوفمبر: 11, ديسمبر: 12 };
const pad = (n) => String(n).padStart(2, '0');
const validDate = (y, m, d) => {
  const dt = new Date(y, m - 1, d);
  return dt.getFullYear() === y && dt.getMonth() === m - 1 && dt.getDate() === d ? `${y}-${pad(m)}-${pad(d)}` : null;
};

/* "1/3/2026" (day first), "2026-03-01", "1 mar 2026", "march 2026" (the 1st), "today". */
export function parseDate(text, today = new Date()) {
  const t = ascii(text).toLowerCase();
  if (/\b(today|now)\b|النهارده|اليوم/.test(t)) return ymd(today);
  let m = /\b(\d{4})-(\d{1,2})-(\d{1,2})\b/.exec(t);
  if (m) return validDate(+m[1], +m[2], +m[3]);
  m = /\b(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})\b/.exec(t);
  if (m) return validDate(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = /(?:\b(\d{1,2})\s+)?([a-z؀-ۿ]{3,})\s+(\d{4})\b/.exec(t);
  if (m) {
    const key = Object.keys(MONTHS).find((k) => m[2].startsWith(k) || m[2] === k);
    if (key) return validDate(+m[3], MONTHS[key], m[1] ? +m[1] : 1);
  }
  return null;
}

const find = (list, t) => {
  let best = null;
  for (const x of list) {
    for (const a of x.alias) {
      const at = t.indexOf(a);
      if (at >= 0 && (!best || a.length > best.len)) best = { x, len: a.length };
    }
  }
  return best ? best.x : null;
};

/* A CD described in one line. Returns only what it found, plus the end date when the term is known. */
export function parseCdLine(text, today = new Date()) {
  const raw = ascii(text);
  const t = ' ' + raw.toLowerCase().replace(/\s+/g, ' ') + ' ';
  const out = {};
  const product = find(CD_PRODUCTS, t);
  const bank = find(BANKS, t) || (product && BANKS.find((b) => b.name === product.bank));
  if (bank) out.place = bank.name;
  if (product) {
    out.product = product.id;
    out.name = product.name;
    out.months = product.years * 12;
  }
  const rates = [...t.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => +m[1]);
  if (rates.length) {
    out.rate = String(rates[0]);
    if (rates.length > 1) out.rates = rates.join(', ');
  }
  if (/daily|every day|يومي/.test(t)) out.payout = 'daily';
  else if (/quarter|3 months|every 3|ربع/.test(t)) out.payout = 'quarterly';
  else if (/semi|6 months|every 6|نصف/.test(t)) out.payout = 'semiannual';
  else if (/at the end|maturity|end of term|نهاية|آخر المدة/.test(t)) out.payout = 'maturity';
  else if (/year(ly)?\b(?! ?\d)|annual|سنوي/.test(t) && !/\d\s*years?\b/.test(t.replace(/yearly/g, ''))) out.payout = 'annual';
  else if (/month(ly)?|شهري/.test(t)) out.payout = 'monthly';
  const term = /\b(\d{1,2}(?:\.5)?)\s*(y|yr|yrs|year|years|سنة|سنوات|سنين)\b/.exec(t) || /\b(\d{1,3})\s*(mo|mos|month|months|شهر|شهور)\b/.exec(t);
  if (term) out.months = /^(mo|mos|month|months|شهر|شهور)$/.test(term[2]) ? +term[1] : Math.round(+term[1] * 12);
  const start = parseDate(raw, today);
  if (start) out.start = start;
  // The amount: a number with k/m, or a plain number of 1,000 or more that isn't a rate, a year or part of a date.
  const noDates = t.replace(/\d{1,4}[/.-]\d{1,2}[/.-]\d{2,4}/g, ' ').replace(/\d+(?:\.\d+)?\s*%/g, ' ');
  for (const m of noDates.matchAll(/(\d[\d,]*(?:\.\d+)?)\s*(k|m|mn|thousand|million|الف|ألف|مليون)?(?![\d%])/g)) {
    const n = parseAmount(m[0]);
    const year = !m[2] && /^(19|20)\d\d$/.test(m[1]);
    if (n && (m[2] || n >= 1000) && !year) {
      out.principal = String(n);
      break;
    }
  }
  if (out.start && out.months) out.end = ymd(addMonths(new Date(out.start.replace(/-/g, '/')), out.months));
  return out;
}
