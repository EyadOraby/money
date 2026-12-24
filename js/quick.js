// Turns a typed line ("coffee 45", "قهوة ٤٥", "uber 120 visa") or a pasted bank message into an entry.
// Nothing is saved from here: a line is saved when the user presses enter, a message after he confirms it.
import { digits, fold, parseAmount, parseDate } from './parse.js';
import { ymd, addDays } from './model.js';
import { BANKS } from './catalog.js';
import { CATS, CATS_IN } from './cats.js';

const NUM = String.raw`(?:\d[\d,]*(?:\.\d+)?|\.\d+)`;
/* A whole word, in Arabic too (\b doesn't know Arabic letters). */
const word = (w) => new RegExp(String.raw`(?<![\p{L}\p{N}])(?:و|ب|ال)?${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\p{L}\p{N}])`, 'u');
const longest = (text, list) => {
  let best = null;
  for (const x of list) for (const a of x.alias) if (a.length > (best?.a.length || 0) && word(a).test(text)) best = { x, a };
  return best;
};
const CURS = { USD: ['usd', 'us$', '\\$', 'dollars?', 'دولار'], EUR: ['eur', '€', 'euros?', 'يورو'], GBP: ['gbp', '£', 'استرليني'], SAR: ['sar', 'ريال'], AED: ['aed', 'درهم'] };
export const CURRENCIES = Object.keys(CURS);
const EGP = String.raw`egp|l\.?e\.?|ج\.?\s?م\.?|جم|جنيها?|جنيه مصري`;
const anyCur = `${EGP}|${Object.values(CURS).flat().join('|')}`;
const curOf = (s) => Object.keys(CURS).find((c) => CURS[c].some((x) => new RegExp(`^(?:${x})$`, 'i').test(s.trim()))) || 'EGP';
const P = (s) => {
  const v = parseAmount(s);
  return v === null ? null : Math.round(v * 100);
};
const clean = (s) => s.replace(/\s+/g, ' ').trim();

/* A day without its year is the last one that has been: "3/12" typed in January is December's. */
function shortDate(t, today) {
  const m = /(?<![\d./-])(\d{1,2})[/-](\d{1,2})(?![\d./-])/.exec(t);
  if (!m || +m[2] < 1 || +m[2] > 12 || +m[1] < 1 || +m[1] > 31) return null;
  for (const y of [today.getFullYear(), today.getFullYear() - 1]) {
    const d = new Date(y, +m[2] - 1, +m[1]);
    if (d.getDate() === +m[1] && d <= today) return { date: ymd(d), text: m[0] };
  }
  return null;
}

/* ---------- one line ---------- */
/* accounts: [{ id, names: ['Cash', 'كاش'], last4, card }], learned: Map(what was typed before -> category) */
export function parseLine(text, { today = new Date(), accounts = [], learned = new Map(), own = [], lastCard = null } = {}) {
  const raw = clean(digits(text));
  if (!raw) return null;
  let t = ` ${raw} `;
  const take = (re) => {
    const m = re.exec(t);
    if (m) t = t.replace(m[0], ' ');
    return m;
  };
  const out = { t: 'out', date: ymd(today) };

  // The day.
  if (take(/(?<!\p{L})(yesterday|امبارح|إمبارح|أمس|امس)(?!\p{L})/iu)) out.date = ymd(addDays(today, -1));
  else if (take(/(?<!\p{L})(today|النهارده|النهاردة|اليوم)(?!\p{L})/iu)) out.date = ymd(today);
  else {
    const full = parseDate(t, today);
    const short = !full && shortDate(t, today);
    if (full) {
      out.date = full;
      t = t.replace(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|(?:\d{1,2}\s+)?[a-z\u0600-\u06ff]{3,}\s+\d{4}/i, ' ');
    } else if (short) {
      out.date = short.date;
      t = t.replace(short.text, ' ');
    }
  }

  // The account, before the amount: "1234" may be a card's last digits.
  const low = () => fold(t);
  let acct = accounts.find((a) => a.last4 && new RegExp(`(?<!\\d)${a.last4}(?!\\d)`).test(t) && (t.match(/\d+/g) || []).length > 1);
  if (acct) t = t.replace(new RegExp(`\\*?(?<!\\d)${acct.last4}(?!\\d)`), ' ');
  const names = accounts.flatMap((a) => a.names.filter((n) => n && n.length > 1).map((n) => ({ a, n: fold(n) }))).sort((x, y) => y.n.length - x.n.length);
  if (!acct) {
    const hit = names.find(({ n }) => word(n).test(low()));
    if (hit) acct = hit.a;
    if (hit) t = t.replace(t.slice(low().indexOf(hit.n) + (t.length - t.trimStart().length), low().indexOf(hit.n) + (t.length - t.trimStart().length) + hit.n.length), ' ');
  }
  const cards = accounts.filter((a) => a.card);
  if (take(/(?<!\p{L})(credit card|card|visa|mastercard|فيزا|ماستر ?كارد|كارت|بالكارت|بالفيزا|الفيزا|بطاقة)(?!\p{L})/iu) && !acct) {
    acct = cards.find((a) => a.id === lastCard) || cards[0] || null;
    if (!acct) out.noCard = true;
  }
  if (acct) out.acct = acct.id;

  // The amount: the first number, with its thousands and currency.
  const re = new RegExp(String.raw`(\+)?\s*(${anyCur})?\s*(${NUM})\s*(k|mn|m|thousand|million|الف|ألف|آلاف|مليون)?(?![\p{L}\d])\s*((?:${anyCur})(?![\p{L}]))?`, 'iu');
  const m = re.exec(t);
  if (!m) return null;
  const cur = curOf(m[2] || m[5] || '');
  const p = P(`${m[3]}${m[4] ? ' ' + m[4] : ''}`);
  if (!p) return null;
  t = t.replace(m[0], ' ');
  if (cur === 'EGP') out.amount = p;
  else out.fx = { cur, amount: p };

  // Which way the money went, and what for.
  if (take(/(?<!\p{L})(refund|refunded|returned|استرداد|مرتجع|رجعت|رجع لي|رجعلي)(?!\p{L})/iu)) out.t = 'back';
  let what = clean(t.replace(/(^|\s)(for|on|at|from|by|with|with my|على|في|من|ب)(?=\s*$)/giu, ' ').replace(/^\s*(for|on|at|spent|paid|دفعت|صرفت|اشتريت|على|في)\s+/iu, '').replace(/[،,.;:]+\s*$/, ''));
  const f = fold(what);
  const known = learned.get(what.toLowerCase());
  const inn = longest(f, CATS_IN);
  const exp = longest(f, [...own.map((c) => ({ id: c.id, alias: [fold(c.name)] })), ...CATS.map((c) => ({ id: c.id, alias: c.alias.map(fold) }))]);
  if (out.t === 'out' && (m[1] || (inn && !(exp && exp.a.length > inn.a.length) && !(known && CATS.some((c) => c.id === known))))) out.t = 'in';
  if (out.t === 'in') out.cat = known && CATS_IN.some((c) => c.id === known) ? known : inn ? inn.x.id : 'otherin';
  else {
    out.cat = known || (exp ? exp.x.id : null);
    // The category's own name says nothing more as a note; "uber" does.
    const c = exp && CATS.find((x) => x.id === exp.x.id);
    const own1 = c && [c.alias[0], c.alias.find((a) => /[\u0600-\u06ff]/.test(a))].map((a) => fold(a || ''));
    if (own1 && own1.includes(f)) what = '';
    if (exp && own.some((o) => fold(o.name) === f)) what = '';
  }
  out.note = what;
  return out;
}

/* ---------- a bank's message ---------- */
const CODE = /\b(otp|one[- ]time|verification code|passcode)\b|رمز (?:التحقق|التأكيد|السري)|كلمة (?:السر|المرور)|لا تشارك|do not share/i;
/* A long text with money in it is a message, not a line somebody typed. */
export const looksLikeMessage = (text) => {
  const t = clean(digits(text));
  return t.length > 45 && t.split(' ').length > 6 && new RegExp(anyCur, 'i').test(t) && /\d/.test(t);
};
const LEFT = /(balance|available|avail|avl|limit|remaining|outstanding|رصيد|الرصيد|رصيدك|المتاح|المتبقي|الحد)[^\d]{0,24}$/i;
const MON = 'jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec';
const DATES = new RegExp(String.raw`\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}|\d{1,2}[ -]?(?:${MON})[a-z]*[ -]?\d{2,4}|(?<![\d./-])\d{1,2}[/-]\d{1,2}(?![\d./-])`, 'gi');
function readDate(s, today) {
  const m = new RegExp(`^(\\d{1,2})[ -]?(${MON})[a-z]*[ -]?(\\d{2,4})$`, 'i').exec(s);
  const d = m ? parseDate(`${m[1]} ${m[2]} ${m[3].length === 2 ? '20' + m[3] : m[3]}`, today) : parseDate(s, today) || shortDate(` ${s} `, today)?.date;
  return d && d <= ymd(today) ? d : null;
}
const amounts = (t) => [...t.matchAll(new RegExp(String.raw`(?:(?<![\p{L}])(${anyCur})\s*:?\s*(${NUM})|(?<![\d.*x/-])(${NUM})\s*(${anyCur})(?![\p{L}]))`, 'giu'))]
  .map((m) => ({ p: P(m[2] || m[3]), cur: curOf(m[1] || m[4]), left: LEFT.test(t.slice(0, m.index)), at: m.index }))
  .filter((a) => a.p);
const SHOP = /(?:(?<!\p{L})(?:at|merchant:?|from)|(?<!\p{L})(?:لدى|لدي|عند|من (?:محل|متجر)))\s+(.+?)(?=\s+(?:on|at|dated|using|with|by|via|from|your|for|avl|avail\S*|balance|card|ref\S*|بتاريخ|في|يوم|بواسطة|باستخدام|من|بطاقة|الرصيد|والرصيد|رصيدك|المتاح|الساعة)(?!\p{L})|\s*[.،;\n]\s|\s*[.،;,]?\s*$|,\s)/iu;
const LAST4 = /(?:\*+|x{2,}|#|(?:ending|ends)(?: with| in)?:?|(?:ال)?منتهي(?:ة|ه)?\s*(?:ب(?:رقم)?|ـ)*:?|آخر(?: 4| أربعة)? أرقام:?|رقم:?)\s*[*x.]*\s*(\d{4})(?!\d)/i;

export function parseMessage(text, { today = new Date(), templates = [] } = {}) {
  const t = clean(digits(text));
  if (CODE.test(t)) return { code: true };
  for (const tpl of templates) {
    const hit = matchTemplate(tpl, t, today);
    if (hit) return { t: 'out', date: ymd(today), ...hit, ...(tpl.kind ? { t: tpl.kind } : {}), taught: tpl.id };
  }
  const out = { t: 'out', date: ymd(today) };
  const all = amounts(t);
  const a = all.find((x) => !x.left) || null;
  if (a) {
    if (a.cur === 'EGP') out.amount = a.p;
    else out.fx = { cur: a.cur, amount: a.p };
  }
  const l4 = LAST4.exec(t);
  if (l4) out.last4 = l4[1];
  for (const m of t.matchAll(DATES)) {
    const d = readDate(m[0], today);
    if (d) {
      out.date = d;
      break;
    }
  }
  const shop = SHOP.exec(t);
  // "at 14:05" is a time, "from your account" isn't a shop.
  if (shop && !/^[\d:]+( ?[ap]m)?$/i.test(shop[1]) && !/^(your|حسابك|بطاقتك)/i.test(shop[1])) out.shop = shop[1].replace(/^["'«]|["'»]$/g, '').slice(0, 60);
  if (/refund|revers(al|ed)|استرداد|مرتجع|رد مبلغ/i.test(t)) out.t = 'back';
  else if (/payment (?:of .{1,30})?(?:was )?received|thank you for your payment|تم (?:استلام )?سداد|سداد (?:مستحقات|بطاقة)/i.test(t)) out.t = 'move';
  else if (/credited|deposited|salary|إيداع|ايداع|تم إضافة|تم اضافة|أضيف|اضيف|راتب|حوالة واردة|you (?:have )?received/i.test(t) && !/credited to (?:merchant|shop)/i.test(t)) out.t = 'in';
  return out;
}
/* The category of a shop: what the user chose for it last time, or its name. */
export function shopCat(shop, { learned = new Map(), own = [] } = {}) {
  const s = String(shop || '');
  const e = longest(fold(s), [...own.map((c) => ({ id: c.id, alias: [fold(c.name)] })), ...CATS.map((c) => ({ id: c.id, alias: c.alias.map(fold) }))]);
  return learned.get(s.toLowerCase()) || e?.x.id || null;
}

/* ---------- teaching it a message ---------- */
// A template is the words around each value, as plain text; numbers in them stand for any number.
const AROUND = 26;
const blank = (s) => s.replace(/\d[\d,.]*\d|\d/g, '0');
const rx = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/0/g, '\\d[\\d,.]*').replace(/ /g, '\\s*');
const FIELD = { amount: `(${NUM})`, last4: '(\\d{3,4})', date: `(${DATES.source})`, shop: '(.{1,60}?)' };

/* Learns from a message and the values the user confirmed. Returns { template, missing }: a value that
   doesn't stand in the text can't be learnt and is named in `missing`. Null when the amount isn't there. */
export function learnMessage(text, { amount, shop, last4, date, t: kind }, today = new Date()) {
  const t = clean(digits(text));
  const spots = [];
  const missing = [];
  const free = (at, len) => !spots.some((s) => at < s.at + s.len && s.at < at + len);
  const add = (f, at, len) => (at >= 0 && free(at, len) ? spots.push({ f, at, len }) : missing.push(f));
  if (last4) {
    const m = new RegExp(`(?<!\\d)${last4}(?!\\d)`).exec(t);
    add('last4', m ? m.index : -1, last4.length);
  }
  const d = [...t.matchAll(DATES)].find((m) => readDate(m[0], today) === date);
  if (date && d) add('date', d.index, d[0].length);
  const n = [...t.matchAll(new RegExp(NUM, 'g'))].filter((m) => P(m[0]) === amount && free(m.index, m[0].length));
  const best = n.find((m) => !LEFT.test(t.slice(0, m.index))) || n[0];
  if (!best) return null;
  add('amount', best.index, best[0].length);
  if (shop) add('shop', t.toLowerCase().indexOf(clean(digits(shop)).toLowerCase()), clean(digits(shop)).length);
  spots.sort((a, b) => a.at - b.at);
  const bits = [];
  let end = 0;
  spots.forEach((s, i) => {
    const gap = t.slice(end, s.at);
    // Long stretches between two values may change (a balance, a name): only the words next to a value count.
    if (i === 0) bits.push({ w: blank(gap.slice(-AROUND)) });
    else if (gap.length > 2 * AROUND) bits.push({ w: blank(gap.slice(0, AROUND)) }, { any: 1 }, { w: blank(gap.slice(-AROUND)) });
    else bits.push({ w: blank(gap) });
    bits.push({ f: s.f });
    end = s.at + s.len;
  });
  bits.push({ w: blank(t.slice(end, end + AROUND)), end: end + AROUND >= t.length ? 1 : 0 });
  return { template: { bits, ...(kind && kind !== 'out' ? { kind } : {}) }, missing };
}
function matchTemplate(tpl, t, today) {
  const fields = [];
  let src = '';
  for (const b of tpl.bits || []) {
    if (b.any) src += '.*?';
    else if (b.f && FIELD[b.f]) {
      fields.push(b.f);
      src += FIELD[b.f];
    } else src += rx(String(b.w || '')) + (b.end ? '\\s*$' : '');
  }
  if (!fields.includes('amount')) return null;
  const m = new RegExp(src, 'i').exec(t);
  if (!m) return null;
  const out = {};
  fields.forEach((f, i) => {
    const v = m[i + 1];
    if (f === 'amount') out.amount = P(v);
    else if (f === 'date') out.date = readDate(v, today) || ymd(today);
    else out[f] = v.trim();
  });
  // The currency next to the amount still counts: a dollar purchase isn't in pounds.
  const at = m.index + m[0].indexOf(m[fields.indexOf('amount') + 1]);
  const near = amounts(t).find((a) => Math.abs(a.at - at) < 8 && a.p === out.amount);
  if (near && near.cur !== 'EGP') {
    out.fx = { cur: near.cur, amount: out.amount };
    delete out.amount;
  }
  return out;
}
