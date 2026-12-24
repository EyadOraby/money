// The money model: plain functions with no page code, shared by the app,
// the daily price job and the tests.

export const FREQ = {
  once: 'Once',
  daily: 'Every day',
  weekly: 'Every week',
  monthly: 'Every month',
  quarterly: 'Every 3 months',
  yearly: 'Every year',
};
export const PERMONTH = { once: 0, daily: 365 / 12, weekly: 52 / 12, monthly: 1, quarterly: 1 / 3, yearly: 1 / 12 };
export const PAYOUT = {
  daily: ['Every day', 0],
  monthly: ['Monthly', 1],
  quarterly: ['Every 3 months', 3],
  semiannual: ['Every 6 months', 6],
  annual: ['Yearly', 12],
  maturity: ['At the end', 0],
};
export const KIND = {
  account: 'Bank account',
  cd: 'CD',
  fund: 'Fund',
  debt: 'Something I owe',
  income: 'Income',
  cost: 'Cost',
};

// Funds the app knows by a short code. The price job finds them on snduk.com
// by the link slug first, then by part of the Arabic name.
export const KNOWN_FUNDS = {
  AZG: { name: 'AZ Gold (Azimut)', slug: 'az-gold-fund', match: 'ازيموت جولد' },
  BSB: { name: 'Beltone Sabayek (gold)', slug: 'sabayek-fund-beltone-gold', match: 'بلتون سبائك' },
  HORUS: { name: 'Horus money market (Al Ahly)', slug: 'horas-money-market-fund', match: 'حورس النقدي' },
  CIM: {
    name: 'CI fixed income, monthly payouts',
    slug: 'ci-asset-management-fixed-income-fund',
    match: 'سي اي استس مانجمنت للدخل الثابت',
  },
};

/* ---------- numbers and dates ---------- */
export const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
export const pad = (n) => String(n).padStart(2, '0');
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
  return m ? new Date(+m[1], +m[2] - 1, +m[3]) : null;
};
export const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
export const addMonths = (d, n) => {
  const t = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(t.getFullYear(), t.getMonth() + 1, 0).getDate();
  return new Date(t.getFullYear(), t.getMonth(), Math.min(d.getDate(), last));
};
const STEP = { monthly: 1, quarterly: 3, yearly: 12 };
const nth = (start, freq, k) =>
  freq === 'daily' ? addDays(start, k) : freq === 'weekly' ? addDays(start, 7 * k) : addMonths(start, k * (STEP[freq] || 1));

/* ---------- values ---------- */
export function fundPrice(item, prices) {
  if (!item.feed || !prices) return null;
  const f = item.feed.startsWith('id:')
    ? (prices.all || []).find((x) => x.id === item.feed.slice(3))
    : prices.funds && prices.funds[item.feed];
  return f && num(f.price) > 0 ? f : null;
}

export function value(item, prices) {
  if (item.kind === 'account') return num(item.balance);
  if (item.kind === 'cd') return num(item.principal);
  if (item.kind === 'fund') {
    const f = fundPrice(item, prices);
    if (f && num(item.units)) return num(item.units) * num(f.price);
    if (num(item.units) && num(item.price)) return num(item.units) * num(item.price);
    return num(item.value);
  }
  return 0;
}

export const cdPeriod = (i) => (PAYOUT[i.payout] || PAYOUT.monthly)[1];
/* A CD's yearly rates: one for a fixed or variable rate, one per year when the rate steps down. */
export const cdRates = (i) => {
  const list = String(i.rates || '').split(/[,;\s/]+/).map(num).filter((r) => r > 0);
  return list.length ? list : [num(i.rate)];
};
/* Which year of the CD a date falls in: a payment on the anniversary still belongs to the year before. */
export const cdYear = (i, d) => {
  const s = parse(i.start);
  let y = 0;
  while (s && y < 100 && addMonths(s, 12 * (y + 1)) < d) y++;
  return y;
};
export const cdRateOn = (i, d) => {
  const r = cdRates(i);
  return r[Math.min(cdYear(i, d), r.length - 1)];
};
export const cdPayment = (i, d = parse(i.start)) =>
  i.payout === 'daily'
    ? (num(i.principal) * cdRateOn(i, d)) / 100 / 365
    : (((num(i.principal) * cdRateOn(i, d)) / 100) * (cdPeriod(i) || 12)) / 12;

export const expired = (i, today) => {
  const e = parse(i.end);
  return i.freq === 'once' ? (parse(i.start) || today) < today : !!(e && e < today);
};

/* Every movement of money between two dates: {date, name, place, amount (+in, -out), item, ...flags}. */
export function events(items, from, to, today = from) {
  const out = [];
  const push = (d, i, amount, extra = {}) => {
    if (d >= from && d <= to && amount) out.push({ date: d, name: i.name, place: i.place, amount, item: i, ...extra });
  };
  for (const i of items) {
    if (i.kind === 'income' || i.kind === 'cost') {
      const start = parse(i.start) || today;
      const end = parse(i.end);
      const a = (i.kind === 'income' ? 1 : -1) * num(i.amount);
      if (i.freq === 'once') {
        push(start, i, a);
        continue;
      }
      for (let k = 0; k < 5000; k++) {
        const d = nth(start, i.freq || 'monthly', k);
        if (d > to || (end && d > end)) break;
        push(d, i, a, { daily: i.freq === 'daily' });
      }
    } else if (i.kind === 'cd') {
      const s = parse(i.start);
      const e = parse(i.end);
      if (!s || !e) continue;
      const p = cdPeriod(i);
      if (i.payout === 'daily') {
        const first = from > s ? from : addDays(s, 1);
        for (let d = first, k = 0; d <= e && d <= to && k < 4000; d = addDays(d, 1), k++) {
          push(d, i, cdPayment(i, d), { interest: true, daily: true });
        }
      } else if (p === 0) {
        // Paid at the end: simple interest for the days in each year, at that year's rate.
        let total = 0;
        for (let y = 0; y < 100; y++) {
          const a = addMonths(s, 12 * y);
          if (a >= e) break;
          const b = addMonths(s, 12 * (y + 1)) < e ? addMonths(s, 12 * (y + 1)) : e;
          total += (((num(i.principal) * cdRateOn(i, b)) / 100) * ((b - a) / 864e5)) / 365;
        }
        push(e, i, total, { interest: true });
      } else {
        for (let k = 1; k < 1000; k++) {
          const d = addMonths(s, k * p);
          if (d > e || d > to) break;
          push(d, i, cdPayment(i, d), { interest: true });
        }
      }
      push(e, i, num(i.principal), { principal: true });
    } else if (i.kind === 'debt' && num(i.installment) > 0) {
      let left = num(i.amount);
      const s = parse(i.next) || today;
      for (let k = 0; k < 2000 && left > 0.005; k++) {
        const d = nth(s, i.freq || 'monthly', k);
        if (d > to) break;
        const pay = Math.min(num(i.installment), left);
        left -= pay;
        push(d, i, -pay);
      }
    }
  }
  return out.sort((a, b) => a.date - b.date || b.amount - a.amount);
}

/* About a month of income, costs (with debt payments) and CD interest. */
export function monthly(items, today) {
  let inc = 0;
  let cost = 0;
  let interest = 0;
  for (const i of items) {
    if (i.kind === 'income' && !expired(i, today)) inc += num(i.amount) * PERMONTH[i.freq || 'monthly'];
    if (i.kind === 'cost' && !expired(i, today)) cost += num(i.amount) * PERMONTH[i.freq || 'monthly'];
    if (i.kind === 'debt' && num(i.amount) > 0)
      cost += Math.min(num(i.installment), num(i.amount)) * PERMONTH[i.freq || 'monthly'];
    if (i.kind === 'cd') {
      const e = parse(i.end);
      if (!e || e >= today) interest += (num(i.principal) * cdRateOn(i, today)) / 100 / 12;
    }
  }
  return { inc, cost, interest };
}

export function totals(items, prices) {
  let have = 0;
  let owe = 0;
  let invested = 0;
  let investedNow = 0;
  for (const i of items) {
    have += value(i, prices);
    if (i.kind === 'debt') owe += num(i.amount);
    if (i.kind === 'fund' && num(i.invested)) {
      invested += num(i.invested);
      investedNow += value(i, prices);
    }
  }
  return { have, owe, net: have - owe, invested, gain: investedNow - invested };
}

/* Twelve months ahead: money in and out each month, and the cash held at each month's end.
   Cash starts from bank account balances; CDs and funds count only when they pay out.
   `done(e)` leaves out a payment that already happened; `extra` adds others ({ date, amount }). */
export function forecast(items, today, months = 12, { done = () => false, extra = [] } = {}) {
  let cash = items.filter((i) => i.kind === 'account').reduce((s, i) => s + num(i.balance), 0);
  const out = [];
  for (let k = 0; k < months; k++) {
    const a = k ? new Date(today.getFullYear(), today.getMonth() + k, 1) : today;
    const b = new Date(today.getFullYear(), today.getMonth() + k + 1, 0);
    let inn = 0;
    let gone = 0;
    for (const e of events(items, a, b, today).filter((x) => !done(x)).concat(extra.filter((x) => x.date >= a && x.date <= b))) {
      if (e.amount > 0) inn += e.amount;
      else gone -= e.amount;
    }
    cash += inn - gone;
    out.push({ m: a.getMonth(), y: a.getFullYear(), inn, out: gone, cash });
  }
  return out;
}

/* Fund choices for the form: the known funds first, then every priced fund on snduk.com. */
export function fundChoices(prices) {
  const known = Object.entries(KNOWN_FUNDS).map(([code, f]) => {
    const p = prices && prices.funds && prices.funds[code];
    return { value: code, label: f.name, price: p ? p.price : null, date: p ? p.date : null };
  });
  const all = ((prices && prices.all) || [])
    .filter((f) => num(f.price) > 0)
    .map((f) => ({ value: 'id:' + f.id, label: f.name, price: f.price, date: f.date, cur: f.cur }))
    .sort((a, b) => a.label.localeCompare(b.label, 'ar'));
  return { known, all };
}

/* A backup from this app, or from the earlier Claude page, as {v, items}. Throws if it isn't one. */
export function normalizeBackup(data) {
  const list = Array.isArray(data) ? data : data && Array.isArray(data.items) ? data.items : null;
  if (!list) throw new Error('not a backup');
  const seen = new Set();
  const items = [];
  for (const i of list) {
    if (!i || typeof i !== 'object' || !KIND[i.kind]) continue;
    let id = String(i.id || '') || Math.random().toString(36).slice(2, 12);
    while (seen.has(id)) id += 'x';
    seen.add(id);
    const clean = { id, kind: i.kind };
    for (const [k, v] of Object.entries(i)) {
      if (k === 'id' || k === 'kind') continue;
      if (typeof v === 'string' || typeof v === 'number') clean[k] = String(v);
    }
    items.push(clean);
  }
  return { v: 1, items };
}
