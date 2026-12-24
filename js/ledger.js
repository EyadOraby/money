// What really happened, as plain functions with no page code: entries, months, limits, cards, goals.
// Every amount here is a whole number of piastres, every date is the text 'YYYY-MM-DD' of the day it
// happened (so changing the phone's time zone moves nothing), every month the text 'YYYY-MM'.
//
// An entry: { id, t, date, at, amount, acct?, cat?, note?, ... }
//   out   money spent from an account or a card        inst: { n, fee, rate, wait } when paid in instalments
//   back  a refund                                      fx: { cur, amount, rate, fee } when bought in another currency
//   in    money received                                plan: which planned payment this was ('item@date')
//   move  from `acct` to `to`; paying a card is this
//   fix   what the account really held at that moment: everything before it stops counting for the balance
//   goal / ungoal  put aside for a goal, or taken back  skip  a planned payment that didn't happen
import { num, ymd, parse, addMonths, addDays, events } from './model.js';
import { planCat, CAT } from './cats.js';

/* ---------- piastres, days, months ---------- */
export const toP = (egp) => Math.round(num(egp) * 100);
export const fromP = (p) => String(p / 100);
export const monthOf = (date) => date.slice(0, 7);
export const addKey = (key, n) => {
  const k = +key.slice(0, 4) * 12 + +key.slice(5, 7) - 1 + n;
  return `${String(Math.floor(k / 12)).padStart(4, '0')}-${String((k % 12) + 1).padStart(2, '0')}`;
};
export const keysBetween = (a, b) => (+b.slice(0, 4) - +a.slice(0, 4)) * 12 + (+b.slice(5, 7) - +a.slice(5, 7));
export const daysIn = (key) => new Date(+key.slice(0, 4), +key.slice(5, 7), 0).getDate();
/* A day of a month that may be shorter: the 31st of February is its last day. */
export const dayIn = (key, day) => `${key}-${String(Math.min(Math.max(1, day), daysIn(key))).padStart(2, '0')}`;
export const plusDays = (date, n) => ymd(addDays(parse(date), n));
export const plusMonths = (date, n) => ymd(addMonths(parse(date), n));

/* ---------- the ledger in memory ---------- */
export const DOCS = { cards: [], goals: [], limits: {}, carry: {}, own: [], auto: {}, kinds: {}, digits: {}, tmpl: [], wrote: {}, links: {}, start: '' };
export const emptyLedger = () => ({ entries: new Map(), ...structuredClone(DOCS), idx: null });
export const touch = (L) => {
  L.idx = null;
  return L;
};
export const newest = (a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.at - a.at);

/* An entry as the payments it is made of: one, or one a month for instalments. Refunds are negative.
   Interest is the flat monthly rate banks quote on the whole price; the fee and what doesn't divide evenly are in the first part. */
export function parts(e) {
  const sign = e.t === 'back' ? -1 : 1;
  const i = e.t === 'out' && e.inst;
  if (!i || !(i.n > 1)) return [{ date: e.date, amount: sign * e.amount, k: 0, n: 1, e }];
  const whole = instTotal(e) - (i.fee || 0);
  const each = Math.floor(whole / i.n);
  return Array.from({ length: i.n }, (_, k) => ({ date: plusMonths(e.date, k + (i.wait || 0)), amount: each + (k ? 0 : whole - each * i.n + (i.fee || 0)), k, n: i.n, e }));
}
export const instTotal = (e) => e.amount + Math.round((e.amount * (e.inst.rate || 0) * e.inst.n) / 100) + (e.inst.fee || 0);

function index(L) {
  if (L.idx) return L.idx;
  const months = new Map();
  const done = new Map();
  const month = (k) => {
    if (!months.has(k)) months.set(k, { spent: [], got: [], entries: [] });
    return months.get(k);
  };
  const acct = new Map();
  const at = (a) => {
    if (!acct.has(a)) acct.set(a, { fixes: [], flow: [] });
    return acct.get(a);
  };
  for (const e of L.entries.values()) {
    if (e.plan) done.set(e.plan, e);
    if (e.t === 'skip') continue;
    month(monthOf(e.date)).entries.push(e);
    if (e.t === 'out' || e.t === 'back') {
      for (const p of parts(e)) {
        month(monthOf(p.date)).spent.push(p);
        if (e.acct) at(e.acct).flow.push({ date: p.date, at: e.at, amount: -p.amount, e, k: p.k });
      }
    } else if (e.t === 'in') {
      month(monthOf(e.date)).got.push(e);
      if (e.acct) at(e.acct).flow.push({ date: e.date, at: e.at, amount: e.amount, e });
    } else if (e.t === 'move') {
      if (e.acct) at(e.acct).flow.push({ date: e.date, at: e.at, amount: -e.amount, e });
      if (e.to) at(e.to).flow.push({ date: e.date, at: e.at, amount: e.amount, e });
    } else if (e.t === 'fix') at(e.acct).fixes.push(e);
  }
  for (const m of months.values()) m.entries.sort(newest);
  return (L.idx = { months, done, acct });
}
const inMonth = (L, key) => index(L).months.get(key) || { spent: [], got: [], entries: [] };
export const monthEntries = (L, key) => inMonth(L, key).entries;
export const allEntries = (L) => [...L.entries.values()].filter((e) => e.t !== 'skip').sort(newest);

/* ---------- balances ---------- */
const lastFix = (a, date) => {
  let best = null;
  for (const f of a.fixes) if (f.date <= date && (!best || f.at > best.at)) best = f;
  return best;
};
/* Whether a payment came after the balance was set. One entered on its own day (`live`) goes by the order of entering,
   so flying west over midnight or a phone with a wrong date doesn't lose it; the others go by their day. */
const after = (x, f) => {
  if (!f) return true;
  if (x.e.live && !x.k) return x.at > f.at;
  return x.date > f.date || (x.date === f.date && x.at > f.at && !x.k);
};
/* What an account holds at the end of a day; for a card, minus what is owed. Counted from the last time the
   balance was set. `null` when it was never set by that day. */
export function balance(L, acct, date) {
  const a = index(L).acct.get(acct);
  const f = a && lastFix(a, date);
  if (!f) return null;
  let sum = f.amount;
  for (const x of a.flow) if (x.date <= date && after(x, f)) sum += x.amount;
  return sum;
}
/* The balance now. A balance set "tomorrow", before the phone's date went back, still counts. */
const reach = (L, acct, today) => (index(L).acct.get(acct)?.fixes || []).reduce((d, f) => (f.date > d ? f.date : d), today);
export const balanceNow = (L, acct, today) => balance(L, acct, reach(L, acct, today));
/* Whether an entry moves its account's balance today, or the balance was set after it. */
export function movesBalance(L, e, today) {
  const a = e.acct && index(L).acct.get(e.acct);
  return !!a && after({ ...e, e }, lastFix(a, reach(L, e.acct, today)));
}

/* ---------- the plan and the facts ---------- */
export const occKey = (e) => `${e.item.id}@${ymd(e.date)}${e.principal ? '#end' : ''}`;
/* Planned payments between two days that are not entered or skipped yet, amounts in piastres. */
export function planned(L, items, from, to) {
  const { done } = index(L);
  const a = parse(from);
  return events(items, a, parse(to), a)
    .filter((e) => !done.has(occKey(e)))
    .map((e) => ({ ...e, key: occKey(e), day: ymd(e.date), p: Math.round(e.amount * 100), cat: e.principal ? 'principal' : (e.interest ? 'interest' : L.kinds[e.item.id] || planCat(e.item)) }));
}
export const isDone = (L, e) => index(L).done.has(occKey(e));

/* The fact a planned payment turns into. */
export const factOf = (o, { id, at, acct, date, amount }) => ({
  id, at, t: o.p > 0 ? 'in' : 'out', date: date || o.day, amount: amount ?? Math.abs(o.p), acct: acct || '', cat: o.cat, note: o.item.name, plan: o.key,
});

/* A debt after one of its payments is made: less is owed, and the next date moves on. The day of the month
   it started with is kept in `links`, so a debt due on the 31st doesn't slip to the 28th after February. */
export function payDebt(item, date, amount, day) {
  const d = +(day || date.slice(8));
  const step = { weekly: 0, monthly: 1, quarterly: 3, yearly: 12 }[item.freq || 'monthly'] ?? 1;
  const next = step ? dayIn(addKey(monthOf(date), step), d) : plusDays(date, 7);
  return { amount: fromP(Math.max(0, toP(item.amount) - amount)), next: !item.next || next > item.next ? next : item.next };
}
export const unpayDebt = (item, date, amount) => ({ amount: fromP(toP(item.amount) + amount), next: !item.next || date < item.next ? date : item.next });

/* Payments that happen by themselves (salary, a standing order), entered once their day comes. */
export function autoFacts(L, items, today, now) {
  const out = [];
  for (const i of items) {
    const a = L.auto[i.id];
    if (!a || a.from > today) continue;
    for (const o of planned(L, [i], a.from, today)) {
      if (o.daily || o.principal) continue;
      out.push(factOf(o, { id: `auto:${o.key}`, at: now, acct: a.acct }));
    }
  }
  return out;
}
/* A new expense that looks like a payment still open in the plan: same kind, close in time and amount. */
export function looksPlanned(L, items, e) {
  if (e.plan || e.t !== 'out' || e.inst) return null;
  return planned(L, items, plusDays(e.date, -10), plusDays(e.date, 10))
    .filter((o) => o.p < 0 && !o.daily && (o.cat === e.cat || (e.note && o.item.name.toLowerCase() === e.note.toLowerCase())) && Math.abs(-o.p - e.amount) <= Math.max(500, e.amount * 0.1))
    .sort((x, y) => Math.abs(parse(x.day) - parse(e.date)) - Math.abs(parse(y.day) - parse(e.date)))[0] || null;
}

/* ---------- a month ---------- */
const sum = (list, f) => list.reduce((s, x) => s + f(x), 0);
export const spentIn = (L, key, cat) => sum(inMonth(L, key).spent, (p) => (!cat || p.e.cat === cat ? p.amount : 0));
/* What was spent by the end of each day of a month: [nothing, by the 1st, by the 2nd...]. */
export const spentByDay = (L, key) => {
  const days = Array(daysIn(key) + 1).fill(0);
  for (const p of inMonth(L, key).spent) days[+p.date.slice(8)] += p.amount;
  let run = 0;
  return days.map((x) => (run += x));
};
export const spentUntil = (L, date) => sum(inMonth(L, monthOf(date)).spent, (p) => (p.date <= date ? p.amount : 0));

/* What a card already owed when it was added was spent before the app knew: it counts in the month it's due. */
export function owedBefore(L, key) {
  const out = [];
  for (const c of L.cards) {
    const o = c.open;
    if (!o || c.gone) continue;
    if (o.due > 0 && monthOf(dueOf(c, o.s)) === key) out.push({ card: c, amount: o.due, day: dueOf(c, o.s) });
    const s = nextStatement(c, o.date);
    if (o.owed - o.due > 0 && monthOf(dueOf(c, s)) === key) out.push({ card: c, amount: o.owed - o.due, day: dueOf(c, s) });
  }
  return out;
}

export function monthView(L, items, key, today) {
  const now = monthOf(today);
  const when = key < now ? 'past' : key > now ? 'future' : 'now';
  const first = `${key}-01`;
  const last = dayIn(key, 31);
  const { spent: posted, got, entries } = inMonth(L, key);
  const all = planned(L, items, first, last);
  const daily = all.filter((o) => o.daily);
  const todo = all.filter((o) => !o.daily);
  const earned = got.filter((e) => e.cat !== 'principal');
  const income = sum(earned, (e) => e.amount);
  const spent = sum(posted, (p) => p.amount);
  const flow = todo.filter((o) => !o.principal);
  const past = when === 'past';
  // Interest paid every day can't be ticked off one by one; it counts as it was planned.
  const dailyIn = past ? 0 : sum(daily, (o) => Math.max(0, o.p));
  const incomeToCome = past ? 0 : sum(flow, (o) => Math.max(0, o.p)) + dailyIn;
  const toPay = past ? 0 : sum(flow, (o) => Math.max(0, -o.p));
  const aside = sum(entries, (e) => (e.t === 'goal' ? e.amount : e.t === 'ungoal' ? -e.amount : 0));
  const lim = limitsFor(L, key);
  const wish = past ? 0 : lim.save + sum(L.goals, (g) => (g.gone ? 0 : goalNeed(L, g, key)));
  const toSave = Math.max(0, wish - Math.max(0, aside));
  const before = owedBefore(L, key);
  const beforeSum = sum(before, (b) => b.amount);

  const limit = lim.all == null ? null : lim.all + carried(L, 'all', key);
  const basis = limit != null ? 'limit' : income + incomeToCome > 0 ? 'income' : null;
  const start = basis === 'limit' ? limit : income + incomeToCome;
  const own = basis === 'income' ? aside + toSave + beforeSum : 0;
  const left = start - spent - toPay - own;
  const daysLeft = when === 'now' ? daysIn(key) - +today.slice(8) + 1 : daysIn(key);
  const spentToday = when === 'now' ? sum(posted, (p) => (p.date === today ? p.amount : 0)) : 0;
  const perDay = Math.max(0, Math.floor((left + spentToday) / daysLeft));

  // What is left at the end of each day: steps down with every payment made, then with those still planned.
  const step = Array(daysIn(key) + 1).fill(0);
  const at = (date) => Math.min(daysIn(key), +date.slice(8));
  for (const p of posted) step[at(p.date)] += p.amount;
  if (!past) for (const o of flow) if (o.p < 0) step[at(o.day)] -= o.p;
  if (basis === 'income') {
    for (const e of entries) if (e.t === 'goal' || e.t === 'ungoal') step[at(e.date)] += e.t === 'goal' ? e.amount : -e.amount;
    for (const b of before) step[at(b.day)] += b.amount;
    step[daysIn(key)] += toSave;
  }
  let run = start;
  const curve = step.map((x) => (run -= x));

  const cats = new Map();
  const cat = (id) => {
    if (!cats.has(id)) cats.set(id, { id, spent: 0, toPay: 0, count: 0, prev: 0 });
    return cats.get(id);
  };
  for (const p of posted) {
    const c = cat(p.e.cat || 'other');
    c.spent += p.amount;
    c.count++;
  }
  if (!past) for (const o of flow) if (o.p < 0) cat(o.cat).toPay -= o.p;
  for (const [id, p] of Object.entries(lim.cats)) {
    const c = cat(id);
    c.base = p;
    c.carry = carried(L, id, key);
    c.limit = p + c.carry;
    Object.assign(c, limitState(c.limit, c.spent, c.toPay, daysLeft));
  }
  const prevKey = addKey(key, -1);
  for (const c of cats.values()) c.prev = spentIn(L, prevKey, c.id);
  const catList = [...cats.values()].sort((a, b) => b.spent + b.toPay - a.spent - a.toPay || (b.limit || 0) - (a.limit || 0));

  return {
    key, when, basis, start, left, perDay, spentToday, todayLeft: perDay - spentToday, daysLeft, income, incomeToCome, spent, toPay, aside, toSave, wish, before, beforeSum,
    todo, daily, curve, cats: catList, entries, posted, limit, all: lim.all == null ? null : limitState(limit, spent, toPay, daysLeft),
    // The month before, up to the same day while this one is running.
    prev: { key: prevKey, spent: spentIn(L, prevKey), byNow: when === 'now' ? spentUntil(L, dayIn(prevKey, +today.slice(8))) : spentIn(L, prevKey), any: inMonth(L, prevKey).entries.length > 0 },
  };
}

/* ---------- limits ---------- */
/* The limits of a month: its own, or the last ones set before it. */
export function limitsFor(L, key) {
  const from = Object.keys(L.limits).filter((k) => k <= key).sort().pop();
  const l = from ? L.limits[from] : {};
  return { all: l.all ?? null, cats: l.cats || {}, save: l.save || 0, from: from || null };
}
export function limitState(limit, spent, toPay, daysLeft) {
  const left = limit - spent - toPay;
  const used = limit > 0 ? (spent + toPay) / limit : spent + toPay > 0 ? Infinity : 0;
  return { room: left, used, state: left < 0 ? 'over' : used >= 0.8 && left > 0 ? 'near' : left === 0 && limit > 0 ? 'full' : 'ok', roomPerDay: Math.max(0, Math.floor(left / Math.max(1, daysLeft))) };
}
/* What was left over in earlier months, for limits that carry over. Overspending isn't carried. */
export function carried(L, id, key) {
  const since = L.carry[id];
  if (!since || since >= key) return 0;
  let c = 0;
  for (let k = since; k < key; k = addKey(k, 1)) {
    const l = limitsFor(L, k);
    const lim = id === 'all' ? l.all : l.cats[id];
    c = lim == null ? 0 : Math.max(0, lim + c - spentIn(L, k, id === 'all' ? undefined : id));
  }
  return c;
}
/* A limit from what was really spent: the average of up to three full months, rounded up to a round number. */
export function suggest(L, id, key) {
  const months = [1, 2, 3].map((n) => addKey(key, -n)).filter((k) => inMonth(L, k).spent.length && k >= monthOf(L.start || k));
  const cat = id === 'all' ? undefined : id;
  if (!months.length) return null;
  const avg = sum(months, (k) => spentIn(L, k, cat)) / months.length;
  if (avg <= 0) return null;
  const unit = avg < 50000 ? 5000 : avg < 500000 ? 10000 : avg < 5000000 ? 50000 : 500000;
  return Math.ceil(avg / unit) * unit;
}

/* ---------- cards ---------- */
/* A purchase on the statement day is on that statement. */
export const nextStatement = (c, date) => {
  const s = dayIn(monthOf(date), c.stDay);
  return s >= date ? s : dayIn(addKey(monthOf(date), 1), c.stDay);
};
export const lastStatement = (c, date) => {
  const s = dayIn(monthOf(date), c.stDay);
  return s < date ? s : dayIn(addKey(monthOf(date), -1), c.stDay);
};
export const dueOf = (c, s) => {
  const d = dayIn(monthOf(s), c.dueDay);
  return d > s ? d : dayIn(addKey(monthOf(s), 1), c.dueDay);
};
export const minPay = (c, total) => (total <= 0 ? 0 : Math.min(total, Math.max(c.floor || 0, Math.round((total * (c.minPct || 0)) / 100))));
/* What paying only the least costs: the interest of the first month, and until it's all paid if nothing new is bought. */
export function onlyLeast(c, total) {
  const rate = (c.rate || 0) / 100;
  let owed = total;
  let interest = 0;
  let months = 0;
  while (owed > 0 && months < 600) {
    owed -= minPay(c, owed);
    const i = Math.round(owed * rate);
    owed += i;
    interest += i;
    months++;
    if (!c.floor && !c.minPct) break;
  }
  return { first: Math.round((total - minPay(c, total)) * rate), interest, months, ends: owed <= 0 };
}
export function cardView(L, c, today) {
  const a = index(L).acct.get(c.id) || { flow: [], fixes: [] };
  const owed = -(balanceNow(L, c.id, today) ?? 0);
  const later = a.flow.filter((x) => x.date > today && x.k !== undefined && x.e.inst);
  const rest = -sum(later, (x) => x.amount);
  const paid = (s) => sum(a.flow, (x) => (x.e.t === 'move' && x.e.to === c.id && x.date > s && x.date <= today && !(c.open && x.at <= c.open.at) ? x.amount : 0));
  const s = lastStatement(c, today);
  const total = c.open && s < c.open.date ? c.open.due : Math.max(0, -(balance(L, c.id, s) ?? 0));
  const left = Math.max(0, total - paid(s));
  const next = nextStatement(c, today);
  const last = { s, due: dueOf(c, s), total, paid: total - left, left, min: Math.max(0, minPay(c, total) - (total - left)), known: !(c.open && s < c.open.date && !c.open.due) };
  const coming = { s: next, due: dueOf(c, next), total: Math.max(0, owed - left - sum(later, (x) => (x.date <= next ? x.amount : 0))) };
  return { card: c, owed, rest, used: Math.max(0, owed + rest), free: c.limit ? c.limit - Math.max(0, owed + rest) : null, last, next: coming, late: left > 0 && last.due < today };
}
/* What will be paid to each card and when, as far as it is known today. */
export function cardDues(L, today, to) {
  const out = [];
  for (const c of L.cards) {
    if (c.gone) continue;
    const v = cardView(L, c, today);
    if (v.last.left > 0) out.push({ card: c, day: v.last.due, amount: v.last.left, sure: true, late: v.late });
    if (v.next.total > 0) out.push({ card: c, day: v.next.due, amount: v.next.total, sure: false });
    const flow = (index(L).acct.get(c.id) || { flow: [] }).flow.filter((x) => x.date > v.next.s);
    for (let s = v.next.s; flow.length; ) {
      const n = nextStatement(c, plusDays(s, 1));
      if (dueOf(c, n) > to) break;
      const amount = -sum(flow, (x) => (x.date > s && x.date <= n ? x.amount : 0));
      if (amount > 0) out.push({ card: c, day: dueOf(c, n), amount, sure: false });
      s = n;
    }
  }
  return out.filter((d) => d.day <= to).sort((a, b) => (a.day < b.day ? -1 : 1));
}
export const cardsOwe = (L, today) => sum(L.cards, (c) => (c.gone ? 0 : (({ owed, rest }) => owed + rest)(cardView(L, c, today))));
/* Another currency: what the bank takes, its fee included. */
export const fxCost = ({ amount, rate, fee }) => Math.round(amount * num(rate) * (1 + num(fee) / 100));

/* ---------- goals ---------- */
export const goalSaved = (L, id, before) => {
  let s = 0;
  for (const e of L.entries.values()) if (e.goal === id && (!before || e.date < before)) s += e.t === 'goal' ? e.amount : e.t === 'ungoal' ? -e.amount : 0;
  return s;
};
/* What a month has to put aside to be there on time; the same all month long, whatever was already added in it. */
export function goalNeed(L, g, key) {
  if (!g.by) return 0;
  const rest = g.target - goalSaved(L, g.id, `${key}-01`);
  const end = monthOf(g.by);
  if (rest <= 0 || key > end) return 0;
  return Math.ceil(rest / (keysBetween(key, end) + 1) / 100) * 100;
}

/* ---------- guesses ---------- */
/* Categories by how likely each is right now: used often, lately, and around this time of day. */
export function rankCats(L, now, ids, kind = 'out') {
  const hour = now.getHours() + now.getMinutes() / 60;
  const score = new Map(ids.map((id) => [id, 0]));
  const often = new Map(ids.map((id) => [id, 0]));
  let seen = 0;
  for (const e of allEntries(L).slice(0, 600)) {
    if (e.t !== kind || e.plan || !score.has(e.cat)) continue;
    const then = new Date(e.at);
    const near = ymd(then) === e.date ? Math.exp(-((Math.min(Math.abs(then.getHours() + then.getMinutes() / 60 - hour), 24 - Math.abs(then.getHours() + then.getMinutes() / 60 - hour)) / 2) ** 2)) : 0.2;
    const fresh = 0.5 ** ((now - then) / 864e5 / 45);
    score.set(e.cat, score.get(e.cat) + fresh * (0.15 + near + (near && then.getDay() === now.getDay() ? 0.3 : 0)));
    often.set(e.cat, often.get(e.cat) + fresh);
    seen++;
  }
  const byUse = ids.slice().sort((a, b) => often.get(b) - often.get(a) || ids.indexOf(a) - ids.indexOf(b));
  const guess = seen >= 3
    ? ids.slice().sort((a, b) => score.get(b) - score.get(a) || ids.indexOf(a) - ids.indexOf(b))[0]
    : ids.find((id) => (CAT[id]?.hours || []).some((h) => Math.abs(h - hour) < 1.5)) || ids[0];
  // The likeliest first; the others keep a steady order, so the hand learns where they are.
  return [guess, ...byUse.filter((id) => id !== guess)];
}
/* What the user called this before: "uber" was transport last time, so it is now. */
export function learned(L) {
  const m = new Map();
  for (const e of allEntries(L)) if ((e.t === 'out' || e.t === 'in') && e.note && e.cat && !m.has(e.note.toLowerCase())) m.set(e.note.toLowerCase(), e.cat);
  return m;
}
export const lastAcct = (L, known, t = 'out') => {
  let best = null;
  for (const e of L.entries.values()) if (e.t === t && !e.plan && known.has(e.acct) && (!best || e.at > best.at)) best = e;
  return best ? best.acct : null;
};

/* ---------- checking what comes from a file ---------- */
const KINDS = ['out', 'back', 'in', 'move', 'fix', 'goal', 'ungoal', 'skip'];
const isP = (n) => Number.isSafeInteger(n) && Math.abs(n) < 1e14;
const realDate = (s) => typeof s === 'string' && !!parse(s) && ymd(parse(s)) === s;
/* The ledger part of a backup, checked piece by piece. What can't be read is counted, never guessed. */
export function readLedger(data) {
  const L = emptyLedger();
  let bad = 0;
  for (const e of Array.isArray(data?.entries) ? data.entries : []) {
    const ok = e && typeof e === 'object' && typeof e.id === 'string' && e.id && KINDS.includes(e.t) && realDate(e.date) && isP(e.amount) && (e.t === 'fix' || e.amount >= 0) && !L.entries.has(e.id)
      && (!e.inst || (Number.isInteger(e.inst.n) && e.inst.n > 0 && e.inst.n <= 120 && isP(e.inst.fee || 0) && Number.isFinite(e.inst.rate || 0)));
    if (ok) L.entries.set(e.id, { ...e, at: Number.isFinite(e.at) ? e.at : 0 });
    else bad++;
  }
  for (const [k, empty] of Object.entries(DOCS)) {
    const v = data?.[k];
    if (v === undefined) continue;
    if (typeof v !== typeof empty || Array.isArray(v) !== Array.isArray(empty) || v === null) bad++;
    else L[k] = structuredClone(v);
  }
  const day = (n) => Number.isInteger(n) && n >= 1 && n <= 31;
  const keep = (k, f) => {
    const all = L[k].length;
    L[k] = L[k].filter((x) => x && typeof x === 'object' && typeof x.id === 'string' && f(x));
    bad += all - L[k].length;
  };
  keep('cards', (c) => day(c.stDay) && day(c.dueDay) && isP(c.limit || 0) && (!c.open || (realDate(c.open.date) && realDate(c.open.s) && isP(c.open.owed) && isP(c.open.due))));
  keep('goals', (g) => isP(g.target) && (!g.by || realDate(g.by)));
  keep('own', (c) => typeof c.name === 'string');
  for (const [k, l] of Object.entries(L.limits)) {
    const fine = /^\d{4}-(0[1-9]|1[0-2])$/.test(k) && l && (l.all == null || isP(l.all)) && Object.values(l.cats || {}).every(isP) && isP(l.save || 0);
    if (!fine) {
      delete L.limits[k];
      bad++;
    }
  }
  for (const [k, v] of Object.entries(L.carry)) if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(v)) delete L.carry[k];
  return { L, bad };
}
export const ledgerData = (L) => ({ v: 1, entries: [...L.entries.values()], ...Object.fromEntries(Object.keys(DOCS).map((k) => [k, L[k]])) });
export const hasLedger = (data) => !!(data && !Array.isArray(data) && data.ledger && Array.isArray(data.ledger.entries));
