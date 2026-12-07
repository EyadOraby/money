import {
  FREQ, PAYOUT, KIND, KNOWN_FUNDS,
  num, ymd, parse, dayOf, addDays, addMonths,
  fundPrice, value, cdRates, cdRateOn, cdPayment, expired, events, monthly, totals, forecast, fundChoices, normalizeBackup,
} from './model.js';
import { BANKS, CD_PRODUCTS, CD_RATES_AS_OF, TERMS, INCOME_NAMES, COST_NAMES, bankOf, productOf } from './catalog.js';
import { parseAmount, parseCdLine } from './parse.js';
import { protect, unprotect, isProtected, MIN_PASSWORD } from './vault.js';

/* ---------- small helpers ---------- */
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt0 = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const fmt2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtU = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const money = (n) => (Math.abs(n || 0) < 100 && Math.round((n || 0) * 100) % 100 ? fmt2.format(n) : fmt0.format(Math.round(n || 0)));
const amt = (n, cls = '') => `<span class="amt num ${cls}">${esc(money(n))}</span>`;
const signed = (n) => `${n >= 0 ? '+' : '−'}${money(Math.abs(n))}`;
const pct = (n) => `${Math.abs(n).toFixed(Math.abs(n) < 10 ? 2 : 1)}%`;
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const today = () => dayOf(new Date());
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const dText = (s) => {
  const d = typeof s === 'string' ? parse(s) : s;
  return d ? `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}` : '';
};
const dShort = (d) => (d ? `${d.getDate()} ${MON[d.getMonth()]}` : '');
const ordinal = (n) => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const buzz = () => navigator.vibrate && navigator.vibrate(12);

const ICON = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  wallet: '<path d="M16 5H5a2 2 0 0 0-2 2"/><rect x="3" y="7" width="18" height="13" rx="3"/><path d="M16 13.5h2"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  eye: '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6C3.8 8.4 2 12 2 12s3.5 7 10 7a9.7 9.7 0 0 0 5.4-1.6M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  cd: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h4"/>',
  fund: '<path d="M3 17l6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  in: '<path d="M12 4v11M7 10l5 5 5-5M4 20h16"/>',
  out: '<path d="M12 15V4M7 9l5-5 5 5M4 20h16"/>',
  debt: '<path d="M17 7H9.5a3 3 0 0 0 0 6h5a3 3 0 0 1 0 6H6M12 3v18"/>',
};
const icon = (n) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[n]}</svg>`;
$$('[data-icon]').forEach((el) => (el.outerHTML = icon(el.dataset.icon)));

const PALETTE = ['#3b6ef5', '#8b5cf6', '#0e9f9a', '#c2410c', '#db2777', '#4f46e5', '#0f766e', '#a16207'];
const FEED_COLOR = { AZG: '#a8861f', BSB: '#9c8500', HORUS: '#2f6db5', CIM: '#24508f' };
const hashColor = (s) => PALETTE[[...String(s)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % PALETTE.length];
const initials = (s) => {
  const w = String(s || '?').replace(/[()]/g, '').split(/\s+/).filter(Boolean);
  return (w.length > 1 ? w.slice(0, 2).map((x) => x[0]).join('') : (w[0] || '?').slice(0, 3)).toUpperCase();
};
const placeColor = (p) => (bankOf(p) ? bankOf(p).color : hashColor(p || '?'));
const placeAvatar = (p) => `<span class="av" style="background:${placeColor(p)}">${esc(initials(p))}</span>`;
function avatar(i) {
  if (i.kind === 'income') return `<span class="av" style="background:#17402a;color:var(--green)">${icon('in')}</span>`;
  if (i.kind === 'cost') return `<span class="av" style="background:#45201e;color:var(--red)">${icon('out')}</span>`;
  if (i.kind === 'debt') return `<span class="av" style="background:#45201e;color:var(--red)">${icon('debt')}</span>`;
  if (i.kind === 'fund' && i.feed && !i.feed.startsWith('id:')) return `<span class="av" style="background:${FEED_COLOR[i.feed] || hashColor(i.feed)}">${esc(i.feed.slice(0, 3))}</span>`;
  if (i.kind === 'cd') return `<span class="av" style="background:${placeColor(i.place)}">${icon('cd')}</span>`;
  return `<span class="av" style="background:${placeColor(i.place || i.name)}">${esc(initials(i.place || i.name))}</span>`;
}

/* ---------- saving: this device only ---------- */
const KEY = 'money-v1';
const PRICES_KEY = 'money-prices-v1';
const META_KEY = 'money-meta-v1';
const readJson = (k, fallback) => {
  try {
    return JSON.parse(localStorage.getItem(k) || 'null') ?? fallback;
  } catch {
    return fallback;
  }
};
const writeJson = (k, v) => {
  try {
    localStorage.setItem(k, JSON.stringify(v));
    return true;
  } catch {
    return false;
  }
};
const loadState = () => {
  try {
    return normalizeBackup(readJson(KEY, { items: [] }));
  } catch {
    return { v: 1, items: [] };
  }
};
let state = loadState();
let prices = readJson(PRICES_KEY, null);
let meta = readJson(META_KEY, {});
const items = (k) => state.items.filter((i) => i.kind === k);
const byId = (id) => state.items.find((i) => i.id === id);

let askedPersist = false;
function save() {
  if (!writeJson(KEY, state)) toast('Not saved: this browser blocked storage or is full.');
  else if (!askedPersist && navigator.storage && navigator.storage.persist) {
    askedPersist = true;
    navigator.storage.persist().catch(() => {});
  }
}
function changed() {
  save();
  render();
}
addEventListener('storage', (e) => {
  if (e.key === KEY) {
    state = loadState();
    render();
  }
});
const setMeta = (patch) => {
  meta = { ...meta, ...patch };
  writeJson(META_KEY, meta);
};

/* ---------- hide amounts ---------- */
function applyEye() {
  document.body.classList.toggle('hide', !!meta.hide);
  $('#eye').innerHTML = icon(meta.hide ? 'eyeOff' : 'eye');
  $('#eye').setAttribute('aria-pressed', String(!!meta.hide));
  $('#eye').setAttribute('aria-label', meta.hide ? 'Show amounts' : 'Hide amounts');
}
$('#eye').addEventListener('click', () => {
  setMeta({ hide: !meta.hide });
  applyEye();
});

/* ---------- render ---------- */
let horizon = 90;
let show = 'all';
let selMonth = 0;

function render() {
  const t = today();
  const sum = totals(state.items, prices);
  const m = monthly(state.items, t);
  renderHome(t, sum, m);
  renderPlan(t);
  renderHold(t, sum);
  renderMore();
}

function evLabel(e) {
  if (e.principal) return 'CD ends, money back';
  if (e.interest) return 'CD interest';
  if (e.item.kind === 'debt') return 'Payment';
  return e.item.kind === 'income' ? 'Income' : 'Cost';
}
function evRow(e) {
  const out = e.amount < 0;
  return `<li class="ev ${out ? 'out' : ''}" data-open="${esc(e.item.id)}"><span class="day"><b>${e.date.getDate()}</b><span>${MON[e.date.getMonth()]}</span></span><span class="bar"></span><span class="w">${esc(e.name)}<small>${esc(evLabel(e))}${e.place ? ' · ' + esc(e.place) : ''}</small></span><span class="a ${out ? 'neg' : 'pos'}"><span class="amt num">${esc(signed(e.amount))}</span></span></li>`;
}
function dailyNote(list) {
  const d = list.filter((e) => e.daily);
  if (!d.length) return '';
  const days = new Set(d.map((e) => +e.date)).size || 1;
  const names = (f) => [...new Set(d.filter(f).map((e) => e.name))].join(', ');
  const inn = d.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0) / days;
  const out = -d.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0) / days;
  return [inn ? `+${money(inn)} in (${names((e) => e.amount > 0)})` : '', out ? `−${money(out)} out (${names((e) => e.amount < 0)})` : ''].filter(Boolean).join(' · ');
}

function renderHome(t, sum, m) {
  const h = new Date().getHours();
  $('#hello').textContent = h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  $('#net').innerHTML = `<small>EGP</small><span class="amt ${sum.net < 0 ? 'neg' : ''}">${esc(fmt2.format(sum.net))}</span>`;
  const chg = [];
  if (sum.invested) chg.push(`<div><span class="${sum.gain >= 0 ? 'pos' : 'neg'}"><span class="tri ${sum.gain >= 0 ? 'up' : 'down'}"></span> <span class="amt">${esc(signed(sum.gain))}</span> (${pct((sum.gain / sum.invested) * 100)})</span><span class="mut">on investments</span></div>`);
  const left = m.inc + m.interest - m.cost;
  if (m.inc || m.interest || m.cost) chg.push(`<div><span class="${left >= 0 ? 'pos' : 'neg'}"><span class="amt">${esc(signed(left))}</span></span><span class="mut">left each month after costs</span></div>`);
  $('#chg').innerHTML = chg.join('');

  const accounts = items('account');
  const cash = accounts.reduce((s, i) => s + num(i.balance), 0);
  const cds = items('cd').filter((i) => !(parse(i.end) < t));
  const cdSum = cds.reduce((s, i) => s + num(i.principal), 0);
  const funds = items('fund');
  const fundSum = funds.reduce((s, i) => s + value(i, prices), 0);
  const withIn = funds.filter((i) => num(i.invested));
  const fundIn = withIn.reduce((s, i) => s + num(i.invested), 0);
  const fundGain = withIn.reduce((s, i) => s + value(i, prices), 0) - fundIn;
  const debts = items('debt');
  const owe = debts.reduce((s, i) => s + num(i.amount), 0);
  const stat = (ico, title, has, v, sub, add) =>
    `<button class="stat" ${has ? 'data-go="hold"' : `data-add="${add}"`}><span class="ico">${icon(ico)}</span><span class="t">${title}</span><span class="v">${has ? amt(v) : '<span class="mut">+ Add</span>'}</span><span class="s">${sub}</span></button>`;
  $('#stats').innerHTML = [
    stat('cd', 'CDs', cds.length, cdSum, cds.length ? `<span class="pos">+<span class="amt">${esc(money(m.interest))}</span> a month</span>` : '<span class="mut">In a few taps</span>', 'cd'),
    stat('fund', 'Funds', funds.length, fundSum, fundIn ? `<span class="${fundGain >= 0 ? 'pos' : 'neg'}"><span class="tri ${fundGain >= 0 ? 'up' : 'down'}"></span> ${pct((fundGain / fundIn) * 100)}</span>` : '<span class="mut">Live prices</span>', 'fund'),
    stat('wallet', 'Cash', accounts.length, cash, `<span class="mut">${accounts.length ? accounts.length + ' account' + (accounts.length > 1 ? 's' : '') : 'Bank or wallet'}</span>`, 'account'),
    stat('debt', 'You owe', debts.length, owe, debts.length ? `<span class="neg">${debts.length} to pay</span>` : '<span class="mut">Loans, instalments</span>', 'debt'),
  ].join('');
  $('#welcome').hidden = state.items.length > 0;

  const next = events(state.items, t, addDays(t, 400), t).filter((e) => !e.daily).slice(0, 5);
  $('#nextUp').innerHTML = next.length ? next.map(evRow).join('') : '<li class="empty-line">Nothing coming up yet. Add a CD, your salary or a cost and it shows here.</li>';
  draw();
  renderMonthDetail();
}

function renderPlan(t) {
  const list = events(state.items, t, addDays(t, horizon), t);
  const inSum = list.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
  const outSum = -list.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0);
  $('#planSum').innerHTML = `<div><span>Coming in</span><b class="pos">${amt(inSum)}</b></div><div><span>Going out</span><b class="neg">${amt(outSum)}</b></div>`;
  const shown = list.filter((e) => !e.daily && (show === 'all' || (show === 'in' ? e.amount > 0 : e.amount < 0)));
  const months = new Map();
  for (const e of shown) {
    const k = e.date.getFullYear() * 12 + e.date.getMonth();
    if (!months.has(k)) months.set(k, []);
    months.get(k).push(e);
  }
  $('#planList').innerHTML = shown.length
    ? [...months].map(([k, evs]) => {
        const inn = evs.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
        const out = -evs.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0);
        return `<div class="month-h"><h3>${MONTH[k % 12]} ${Math.floor(k / 12)}</h3><span>${inn ? `<span class="pos">${amt(inn)} in</span>` : ''}${inn && out ? ' · ' : ''}${out ? `<span class="neg">${amt(out)} out</span>` : ''}</span></div><ul class="events card" style="margin-top:6px;padding:4px 16px">${evs.map(evRow).join('')}</ul>`;
      }).join('')
    : '<p class="empty-line" style="margin-top:16px">Nothing in this period. Add income, costs, CDs or debts and they line up here by date.</p>';
  const dn = dailyNote(list);
  $('#daily').textContent = dn ? 'Not listed, every day: ' + dn + '.' : '';
}

function itemSub(i, t) {
  if (i.kind === 'account') return 'Bank account';
  if (i.kind === 'cd') {
    const p = PAYOUT[i.payout] || PAYOUT.monthly;
    const r = cdRates(i);
    const e = parse(i.end);
    return `${r.length > 1 ? r.join('% → ') + '%' : cdRateOn(i, t) + '%'} · ${p[0].toLowerCase()}${e ? ' · ends ' + MON[e.getMonth()] + ' ' + e.getFullYear() : ''}`;
  }
  if (i.kind === 'fund') {
    const f = fundPrice(i, prices);
    if (f && num(i.units)) return `${fmtU.format(num(i.units))} units × ${f.price}`;
    if (num(i.units) && num(i.price)) return `${fmtU.format(num(i.units))} units × ${num(i.price)}`;
    return i.updated ? 'Value as of ' + dShort(parse(i.updated)) : 'Value you entered';
  }
  if (i.kind === 'debt') {
    const pay = events([i], t, addDays(t, 3650), t);
    const last = pay[pay.length - 1];
    return num(i.installment) ? `${money(num(i.installment))} ${(FREQ[i.freq || 'monthly'] || '').toLowerCase()}${last ? ' · done ' + MON[last.date.getMonth()] + ' ' + last.date.getFullYear() : ''}` : i.place || 'Owed';
  }
  const nx = events([i], t, addDays(t, 400), t)[0];
  return `${FREQ[i.freq || 'monthly']}${i.freq === 'once' ? ' · ' + dText(i.start) : nx ? ' · next ' + dShort(nx.date) : ''}${expired(i, t) ? ' · done' : ''}`;
}
function itemRight(i, t) {
  if (i.kind === 'fund') {
    const v = value(i, prices);
    if (!num(i.invested)) return amt(v);
    const g = v - num(i.invested);
    return `${amt(v)}<small class="${g >= 0 ? 'pos' : 'neg'}"><span class="tri ${g >= 0 ? 'up' : 'down'}"></span> ${pct((g / num(i.invested)) * 100)}</small>`;
  }
  if (i.kind === 'cd') {
    const ended = parse(i.end) < t;
    const per = i.payout === 'daily' ? cdPayment(i, t) : (num(i.principal) * cdRateOn(i, t)) / 100 / 12;
    return `${amt(num(i.principal))}<small class="${ended ? 'mut' : 'pos'}">${ended ? 'Ended' : `+<span class="amt">${esc(money(per))}</span>${i.payout === 'daily' ? '/day' : '/mo'}`}</small>`;
  }
  if (i.kind === 'account') return amt(num(i.balance));
  if (i.kind === 'debt') return `<span class="neg">${amt(num(i.amount))}</span>`;
  return `<span class="${i.kind === 'income' ? 'pos' : 'neg'}">${amt(num(i.amount))}</span>`;
}
const row = (i, t) => `<li class="row" data-open="${esc(i.id)}">${avatar(i)}<span class="w">${esc(i.name)}<small>${esc(itemSub(i, t))}</small></span><span class="a">${itemRight(i, t)}</span></li>`;
const addRow = (kind, label) => `<button class="add-row" data-add="${kind}"><span>${icon('plus')}</span>${label}</button>`;

function renderHold(t, sum) {
  const assets = state.items.filter((i) => ['account', 'cd', 'fund'].includes(i.kind));
  const places = new Map();
  for (const i of assets) {
    const p = i.place || 'Other';
    if (!places.has(p)) places.set(p, []);
    places.get(p).push(i);
  }
  const order = { account: 0, cd: 1, fund: 2 };
  const groups = [...places]
    .map(([p, list]) => [p, list.sort((a, b) => order[a.kind] - order[b.kind]), list.reduce((s, i) => s + value(i, prices), 0)])
    .sort((a, b) => b[2] - a[2]);
  const flows = (kind, title, addLabel) => {
    const list = items(kind);
    const perMonth = monthly(list, t)[kind === 'income' ? 'inc' : 'cost'];
    return `<div class="group"><div class="group-h"><h2 class="sec-t">${title}</h2>${list.length ? `<span class="${kind === 'income' ? 'pos' : 'neg'}">${amt(perMonth)} <span class="mut">a month</span></span>` : ''}</div><ul class="rows">${list.map((i) => row(i, t)).join('')}</ul>${addRow(kind, addLabel)}</div>`;
  };
  const owe = items('debt');
  $('#holdList').innerHTML =
    `<div class="group" style="margin-top:0"><div class="group-h"><h2 class="sec-t">What you have</h2><span>${amt(sum.have)}</span></div>` +
    (groups.length
      ? groups.map(([p, list, tot]) => `<div class="place-h"><span>${esc(p)}</span><span>${amt(tot)}</span></div><ul class="rows">${list.map((i) => row(i, t)).join('')}</ul>`).join('')
      : '<p class="empty-line">No accounts, CDs or funds yet.</p>') +
    `${addRow('cd', 'Add a CD')}${addRow('fund', 'Add a fund')}${addRow('account', 'Add a bank account or wallet')}</div>` +
    `<div class="group"><div class="group-h"><h2 class="sec-t">You owe</h2>${owe.length ? `<span class="neg">${amt(sum.owe)}</span>` : ''}</div><ul class="rows">${owe.map((i) => row(i, t)).join('')}</ul>${addRow('debt', 'Add something you owe')}</div>` +
    flows('income', 'Income', 'Add income') +
    flows('cost', 'Costs', 'Add a cost');
  const known = Object.keys(KNOWN_FUNDS).map((c) => prices && prices.funds && prices.funds[c]).filter(Boolean);
  const newest = known.map((p) => parse(p.date)).filter(Boolean).sort((a, b) => b - a)[0];
  const age = newest ? Math.round((t - newest) / 864e5) : null;
  $('#feedNote').innerHTML = known.length ? `Fund prices from snduk.com, latest ${dText(newest)}.${age > 6 ? ` <span class="neg">That's ${age} days old.</span>` : ''} <button class="link" data-action="refresh">Check now</button>` : 'Fund prices load when you are online.';
}

function renderMore() {
  const last = meta.lastBackup ? new Date(meta.lastBackup) : null;
  const days = last ? Math.floor((Date.now() - last) / 864e5) : null;
  $('#lastBackup').innerHTML = !state.items.length ? '' : !last ? '<span class="neg">No backup saved yet.</span> If this browser\'s data is cleared, your figures go with it.' : `Last backup ${days === 0 ? 'today' : days === 1 ? 'yesterday' : days + ' days ago'}.${days > 30 ? ' <span class="neg">Time for a new one.</span>' : ''}`;
  $('#priceList').innerHTML = Object.entries(KNOWN_FUNDS).map(([code, f]) => {
    const p = prices && prices.funds && prices.funds[code];
    return `<li class="row" style="cursor:default"><span class="av" style="background:${FEED_COLOR[code]}">${code.slice(0, 3)}</span><span class="w">${esc(f.name)}<small>${p ? 'Price of ' + dText(p.date) : 'No price yet'}</small></span><span class="a num">${p ? esc(p.price) : '–'}</span></li>`;
  }).join('');
}

/* ---------- chart: 12 months, tap a month for its payments ---------- */
const svg = $('#chart');
function draw() {
  const W = svg.clientWidth;
  const H = svg.clientHeight;
  if (!W || !H) return;
  const months = forecast(state.items, today());
  const padT = 14;
  const padB = 24;
  const ih = H - padT - padB;
  const bw = W / 12;
  const maxBar = Math.max(1, ...months.map((m) => Math.max(m.inn, m.out)));
  const cMin = Math.min(0, ...months.map((m) => m.cash));
  const cMax = Math.max(1, ...months.map((m) => m.cash));
  const yb = (v) => padT + ih - (v / maxBar) * ih * 0.8;
  const yc = (v) => padT + ih - ((v - cMin) / (cMax - cMin || 1)) * ih;
  let s = `<line x1="0" x2="${W}" y1="${padT + ih}" y2="${padT + ih}" stroke="#2e2e36"/>`;
  months.forEach((m, k) => {
    const x = k * bw;
    const w = Math.max(3, bw * 0.26);
    const on = k === selMonth;
    const op = on ? 1 : 0.55;
    if (on) s += `<rect x="${x + 2}" y="${padT - 6}" width="${bw - 4}" height="${ih + 6}" rx="10" fill="#26262d"/>`;
    s += `<rect x="${x + bw / 2 - w - 1}" y="${yb(m.inn)}" width="${w}" height="${padT + ih - yb(m.inn)}" rx="3" fill="var(--green)" opacity="${op}"/>`;
    s += `<rect x="${x + bw / 2 + 1}" y="${yb(m.out)}" width="${w}" height="${padT + ih - yb(m.out)}" rx="3" fill="var(--red)" opacity="${op}"/>`;
    s += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="11" font-weight="${on ? 700 : 500}" fill="${on ? 'var(--ink)' : 'var(--mut)'}">${W > 420 ? MON[m.m] : MON[m.m][0]}</text>`;
  });
  s += `<polyline points="${months.map((m, k) => `${k * bw + bw / 2},${yc(m.cash)}`).join(' ')}" fill="none" stroke="var(--gold)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  s += `<circle cx="${selMonth * bw + bw / 2}" cy="${yc(months[selMonth].cash)}" r="4.5" fill="var(--gold)" stroke="#1b1b20" stroke-width="2"/>`;
  if (!months.some((m) => m.inn || m.out)) s += `<text x="${W / 2}" y="${padT + ih / 2}" text-anchor="middle" font-size="14" fill="var(--mut)">Add CDs, income or costs to see your year</text>`;
  months.forEach((m, k) => (s += `<rect class="hit" data-month="${k}" x="${k * bw}" y="0" width="${bw}" height="${H}" fill="transparent"><title>${MONTH[m.m]}</title></rect>`));
  svg.innerHTML = s;
}
new ResizeObserver(draw).observe($('#fig'));
function renderMonthDetail() {
  const t = today();
  const m = forecast(state.items, t)[selMonth];
  const a = selMonth ? new Date(t.getFullYear(), t.getMonth() + selMonth, 1) : t;
  const b = new Date(t.getFullYear(), t.getMonth() + selMonth + 1, 0);
  const list = events(state.items, a, b, t);
  const shown = list.filter((e) => !e.daily);
  const dn = dailyNote(list);
  $('#monthDetail').innerHTML = `<h3><span>${MONTH[m.m]} ${m.y}${selMonth ? '' : ', from today'}</span><span class="${m.inn - m.out >= 0 ? 'pos' : 'neg'}"><span class="amt num">${esc(signed(m.inn - m.out))}</span></span></h3>
    <div class="mut" style="font-size:14px">In ${amt(m.inn)} · Out ${amt(m.out)} · Cash after ${amt(m.cash)}</div>
    <ul class="events" style="margin-top:6px">${shown.slice(0, 8).map(evRow).join('') || '<li class="empty-line">Nothing this month.</li>'}</ul>
    ${shown.length > 8 ? `<button class="link" data-go="plan">And ${shown.length - 8} more</button>` : ''}${dn ? `<p class="note">Every day: ${esc(dn)}</p>` : ''}`;
}

/* ---------- tabs ---------- */
function go(tab) {
  for (const s of $$('main > section')) s.hidden = s.dataset.tab !== tab;
  for (const b of $$('.nav [data-go]')) {
    if (b.dataset.go === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  scrollTo({ top: 0 });
  if (tab === 'home') draw();
}

/* ---------- sheets: bottom panels, also closed by the phone's back button ---------- */
const sheet = $('#sheet');
let sheetActions = {};
function openSheet(html, actions = {}, focus = null) {
  $('#sheetBody').innerHTML = `<div class="sh">${html}</div>`;
  sheetActions = actions;
  if (!sheet.open) {
    sheet.showModal();
    history.pushState({ sheet: 1 }, '');
  }
  sheet.scrollTop = 0;
  const f = focus && $(focus, sheet);
  if (f) setTimeout(() => f.focus(), 60);
  else sheet.focus();
}
function closeSheet() {
  if (sheet.open) sheet.close();
}
sheet.addEventListener('close', () => {
  if (history.state && history.state.sheet) history.back();
});
addEventListener('popstate', () => {
  if (sheet.open) sheet.close();
});
sheet.addEventListener('click', (e) => {
  if (e.target === sheet) return closeSheet();
  const a = e.target.closest('[data-s]');
  if (a && sheetActions[a.dataset.s]) {
    e.preventDefault();
    sheetActions[a.dataset.s](a, e);
  }
});
const head = (title, { back, steps, at } = {}) =>
  `<div class="sh-h"><button type="button" class="ic" data-s="${back ? 'back' : 'close'}" aria-label="${back ? 'Back' : 'Close'}">${icon(back ? 'back' : 'close')}</button><div>${steps ? `<div class="steps">${Array.from({ length: steps }, (_, k) => `<i class="${k === at ? 'on' : ''}"></i>`).join('')}</div>` : `<h2>${esc(title)}</h2>`}</div><span></span></div>`;

/* ---------- add menu ---------- */
const ADD = [
  ['cd', 'cd', 'CD', 'Bank certificate'],
  ['fund', 'fund', 'Fund', 'Gold, money market…'],
  ['income', 'in', 'Income', 'Salary, freelance…'],
  ['cost', 'out', 'Cost', 'Rent, bills, daily…'],
  ['account', 'wallet', 'Bank account', 'Or a wallet balance'],
  ['debt', 'debt', 'I owe', 'Loan, instalments'],
];
function addMenu() {
  openSheet(
    `${head('Add')}<div class="tiles">${ADD.map(([k, ic, t, s]) => `<button class="tile" data-s="pick" data-k="${k}"><span class="av" style="background:var(--card2)">${icon(ic)}</span><b>${t}</b><small>${s}</small></button>`).join('')}</div>`,
    { close: closeSheet, pick: (el) => startAdd(el.dataset.k) },
  );
}
function startAdd(kind, preset) {
  if (kind === 'cd') return cdWizard(preset);
  return itemForm(kind, null, preset);
}

/* ---------- a CD in a few taps ---------- */
const payoutsOf = (w) => {
  const p = productOf(w.product);
  return p ? Object.keys(p.rates) : ['monthly', 'quarterly', 'semiannual', 'annual', 'maturity', 'daily'];
};
const fillRates = (w) => {
  const p = productOf(w.product);
  const r = p && p.rates[w.payout];
  if (r) {
    w.rate = String(r[0]);
    w.rates = r.length > 1 ? r.join(', ') : '';
  }
};
const termLabel = (months) => (TERMS.find((x) => x.months === months) || {}).label || `${Math.round(months / 12)} years`;
const cdFromWizard = (w) => {
  const rates = String(w.rates || '').split(/[,;\s]+/).map(num).filter((x) => x > 0);
  const start = w.start || ymd(today());
  const months = w.months || 36;
  return {
    kind: 'cd',
    name: w.name || `${termLabel(months).replace(/s$/, '')} CD`.replace(/^(\d+) year/, '$1-year').replace(/^(\d+) month/, '$1-month'),
    place: w.place || '',
    principal: String(w.principal || ''),
    rate: String(rates[0] || num(w.rate)),
    rates: rates.length > 1 ? rates.join(', ') : '',
    payout: w.payout || 'monthly',
    start,
    end: w.end || ymd(addMonths(parse(start), months)),
    product: w.product || '',
  };
};
function cdSentence(cd) {
  const p = PAYOUT[cd.payout] || PAYOUT.monthly;
  const end = parse(cd.end);
  const pays = events([cd], parse(cd.start), end, parse(cd.start)).filter((e) => e.interest);
  const total = pays.reduce((s, e) => s + e.amount, 0);
  const first = pays[0];
  const stepped = cdRates(cd).length > 1;
  let how;
  if (cd.payout === 'daily') how = `about ${money(cdPayment(cd, parse(cd.start)))} every day`;
  else if (cd.payout === 'maturity') how = `${money(total)} in interest at the end`;
  else how = `${money(first ? first.amount : 0)} ${p[0].toLowerCase()}, on the ${ordinal(parse(cd.start).getDate())}${stepped ? ' in year one, less each year after' : ''}`;
  return { text: `You'll get ${how}, until ${dText(end)}. Then your ${money(num(cd.principal))} comes back.`, total };
}

function cdWizard(init = {}, at = 0) {
  const w = { payout: 'monthly', start: ymd(today()), months: 36, ...init };
  if (w.product && !w.rate) fillRates(w);
  let step = at;
  const STEPS = 6;
  const hasProducts = (bank) => CD_PRODUCTS.some((p) => p.bank === bank);
  const ownBanks = [...new Set(items('cd').concat(items('account')).map((i) => i.place).filter((p) => p && !['Thndr', 'Telda'].includes(p)))];
  const goTo = (n) => {
    step = n;
    draw();
  };
  const next = () => goTo(step === 0 ? (hasProducts(w.place) ? 1 : 2) : step + 1);
  const preview = () => {
    if (!num(w.principal) || !num(w.rate)) return '';
    const cd = cdFromWizard(w);
    const perMonth = cd.payout === 'daily' ? cdPayment(cd, parse(cd.start)) * 30.4 : (num(cd.principal) * cdRates(cd)[0]) / 100 / 12;
    return `about <b class="pos">${esc(money(perMonth))}</b> a month in interest`;
  };
  function draw() {
    let body = '';
    let foot = '';
    let focus = null;
    if (step === 0) {
      const first = BANKS.slice(0, 2).map((b) => b.name);
      const tiles = [...new Set([...first, ...ownBanks])];
      const rest = BANKS.map((b) => b.name).filter((n) => !tiles.includes(n));
      body = `<div><div class="q">Which bank?</div><div class="sub">NBE and Banque Misr certificates are ready to pick.</div></div>
        <div class="tiles">${tiles.map((n) => `<button class="tile" data-s="bank" data-v="${esc(n)}" aria-pressed="${w.place === n}">${placeAvatar(n)}<b>${esc(n)}</b><small>${hasProducts(n) ? CD_PRODUCTS.filter((p) => p.bank === n).length + ' certificates' : 'Your bank'}</small></button>`).join('')}</div>
        <div class="chips">${rest.map((n) => `<button class="chip" data-s="bank" data-v="${esc(n)}">${esc(n)}</button>`).join('')}<button class="chip" data-s="otherBank">Other bank</button></div>
        <div class="fld" id="otherBank" hidden><input class="inp" id="bankName" placeholder="Bank name" autocomplete="off"><button class="btn pri" data-s="bankName">Next</button></div>
        <div class="quick"><div class="sub">Or type it all in one line</div><input class="inp" id="line" placeholder="NBE 500k 18.75% monthly 3y 1/3/2026" autocomplete="off" enterkeyhint="go"><div class="got" id="got"></div><button class="btn" data-s="line">Use this</button></div>`;
    } else if (step === 1) {
      const list = CD_PRODUCTS.filter((p) => p.bank === w.place);
      body = `<div><div class="q">Which certificate?</div><div class="sub">${esc(w.place)}: rates for new certificates, ${CD_RATES_AS_OF}. You can change the rate next.</div></div>
        <div class="list-pick">${list.map((p) => {
          const rs = Object.entries(p.rates).map(([k, r]) => `${r.join('/')}% ${PAYOUT[k][0].toLowerCase()}`).join(' · ');
          return `<button class="pick" data-s="product" data-v="${p.id}" aria-pressed="${w.product === p.id}"><b>${esc(p.name)}<span class="ar" dir="rtl">${esc(p.ar)}</span></b><small>${p.years} years · ${esc(p.type)} · ${esc(rs)}</small><span class="r">${Math.max(...Object.values(p.rates).flat())}%</span></button>`;
        }).join('')}<button class="pick" data-s="product" data-v=""><b>A different certificate</b><small>Enter the rate and term yourself</small><span class="r">›</span></button></div>`;
    } else if (step === 2) {
      body = `<div><div class="q">How much is it?</div><div class="sub">${esc([w.place, w.name || (productOf(w.product) || {}).name].filter(Boolean).join(' · '))}</div></div>
        <div class="fld"><div class="amt-wrap"><input class="inp big" id="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(w.principal || '')}" aria-label="Amount in EGP"><span class="cur">EGP</span></div>
        <div class="chips"><button class="chip" data-s="zeros">,000</button>${[10000, 50000, 100000, 500000].map((n) => `<button class="chip" data-s="plus" data-v="${n}">+${n / 1000}k</button>`).join('')}<button class="chip" data-s="clear">Clear</button></div>
        <div class="echo" id="echo"></div></div>`;
      foot = '<button class="btn pri" data-s="next" id="nextBtn">Next</button>';
      focus = '#amount';
    } else if (step === 3) {
      const rs = String(w.rates || '').split(/[,;\s]+/).filter(Boolean);
      const stepped = rs.length > 1;
      body = `<div><div class="q">Interest</div><div class="sub">${productOf(w.product) ? `Filled in from ${esc(productOf(w.product).name)} (${CD_RATES_AS_OF}). Bought earlier? Use the rate on your certificate.` : 'The yearly rate on your certificate.'}</div></div>
        <div class="fld"><div class="lab">Paid</div><div class="chips">${payoutsOf(w).map((k) => `<button class="chip" data-s="payout" data-v="${k}" aria-pressed="${w.payout === k}">${PAYOUT[k][0]}</button>`).join('')}</div></div>
        ${stepped
          ? `<div class="fld"><div class="lab">Yearly rate for each year (%)</div><div class="three">${rs.map((r, k) => `<input class="inp rate" inputmode="decimal" value="${esc(r)}" aria-label="Year ${k + 1} rate" placeholder="Year ${k + 1}">`).join('')}</div><button class="link" data-s="flat" style="justify-self:start">Same rate every year</button></div>`
          : `<div class="fld"><div class="lab">Yearly rate (%)</div><input class="inp rate big" id="rate" inputmode="decimal" value="${esc(w.rate || '')}" placeholder="0" aria-label="Yearly rate"><button class="link" data-s="stepped" style="justify-self:start">The rate changes each year</button></div>`}
        <div class="echo" id="echo"></div>`;
      foot = '<button class="btn pri" data-s="next" id="nextBtn">Next</button>';
      if (!num(w.rate)) focus = '.rate';
    } else if (step === 4) {
      const end = w.end || ymd(addMonths(parse(w.start) || today(), w.months || 36));
      const earlier = [1, 2, 3].map((k) => ymd(addMonths(today(), -k)));
      body = `<div><div class="q">When did you buy it?</div><div class="sub">Interest comes on this day of the month.</div></div>
        <div class="chips"><button class="chip" data-s="start" data-v="${ymd(today())}" aria-pressed="${w.start === ymd(today())}">Today</button>${earlier.map((d) => `<button class="chip" data-s="start" data-v="${d}" aria-pressed="${w.start === d}">${dShort(parse(d))}</button>`).join('')}</div>
        <div class="fld"><label for="start">Or pick the date</label><input class="inp" type="date" id="start" value="${esc(w.start)}"></div>
        <div class="fld"><div class="lab">For how long</div><div class="chips">${TERMS.map((x) => `<button class="chip" data-s="term" data-v="${x.months}" aria-pressed="${!w.end && w.months === x.months}">${x.label}</button>`).join('')}</div></div>
        <div class="echo">Ends on <b>${dText(end)}</b></div>`;
      foot = '<button class="btn pri" data-s="next">Next</button>';
    } else {
      const cd = cdFromWizard(w);
      const { text, total } = cdSentence(cd);
      const r = cdRates(cd);
      body = `<div class="q">Looks right?</div>
        <div class="review"><div class="sub">${esc(cd.place)} · ${esc(cd.name)}</div><div class="big num">${esc(money(num(cd.principal)))} <span class="mut" style="font-size:16px">EGP</span></div><p>${esc(text)}</p>
        <dl class="kv"><dt>Rate</dt><dd><button class="link" data-s="to" data-v="3">${r.length > 1 ? r.join('% → ') + '%' : r[0] + '%'} a year</button></dd>
        <dt>Paid</dt><dd><button class="link" data-s="to" data-v="3">${esc(PAYOUT[cd.payout][0])}</button></dd>
        <dt>Bought</dt><dd><button class="link" data-s="to" data-v="4">${dText(cd.start)}</button></dd>
        <dt>Ends</dt><dd><button class="link" data-s="to" data-v="4">${dText(cd.end)}</button></dd>
        <dt>Amount</dt><dd><button class="link" data-s="to" data-v="2">${esc(money(num(cd.principal)))}</button></dd>
        <dt>Interest in total</dt><dd class="pos">${esc(money(total))}</dd></dl></div>`;
      foot = '<button class="btn pri" data-s="save" id="saveCd">Save CD</button><button class="btn" data-s="saveMore">Save and add another</button>';
    }
    openSheet(`${head('', { back: step > 0, steps: STEPS, at: step })}${body}${foot ? `<div class="foot">${foot}</div>` : ''}`, actions, focus);
    mount();
  }
  function mount() {
    const echo = $('#echo', sheet);
    if (step === 2) {
      const inp = $('#amount', sheet);
      const upd = () => {
        const v = parseAmount(inp.value);
        w.principal = v ? String(v) : '';
        $('#nextBtn', sheet).disabled = !v;
        echo.innerHTML = v ? `${esc(fmt0.format(v))} EGP${preview() ? ' · ' + preview() : ''}` : 'Type the amount, or tap the buttons';
      };
      inp.addEventListener('input', upd);
      inp.addEventListener('keydown', (e) => e.key === 'Enter' && num(w.principal) && next());
      upd();
    } else if (step === 3) {
      const upd = () => {
        const vals = $$('.rate', sheet).map((x) => x.value.replace(',', '.').trim());
        w.rate = vals[0];
        w.rates = vals.length > 1 ? vals.join(', ') : '';
        const ok = vals.every((v) => num(v) > 0 && num(v) < 100);
        $('#nextBtn', sheet).disabled = !ok;
        echo.innerHTML = ok ? preview().replace(/^about/, 'About') : 'Enter the rate as a number, like 18.75';
      };
      $$('.rate', sheet).forEach((x) => x.addEventListener('input', upd));
      upd();
    } else if (step === 4) {
      $('#start', sheet).addEventListener('change', (e) => {
        if (parse(e.target.value)) {
          w.start = e.target.value;
          w.end = '';
          draw();
        }
      });
    } else if (step === 0) {
      const line = $('#line', sheet);
      line.addEventListener('input', () => {
        const p = parseCdLine(line.value, today());
        const bits = [p.place, p.name, p.principal && money(num(p.principal)) + ' EGP', p.rates ? p.rates.replace(/, /g, '/') + '%' : p.rate && p.rate + '%', p.payout && PAYOUT[p.payout][0], p.months && termLabel(p.months), p.start && 'from ' + dText(p.start)].filter(Boolean);
        $('#got', sheet).innerHTML = bits.map((b) => `<span>${esc(b)}</span>`).join('');
      });
      line.addEventListener('keydown', (e) => e.key === 'Enter' && actions.line());
    }
  }
  const finish = (more) => {
    const cd = { id: uid(), ...cdFromWizard(w) };
    if (!cd.rates) delete cd.rates;
    if (!cd.product) delete cd.product;
    state.items.push(cd);
    changed();
    buzz();
    toast(`${cd.name} saved.`, () => {
      state.items = state.items.filter((i) => i.id !== cd.id);
      changed();
    });
    if (more) {
      w.principal = '';
      goTo(2);
    } else closeSheet();
  };
  const actions = {
    close: closeSheet,
    back: () => goTo(step === 2 && !hasProducts(w.place) ? 0 : step - 1),
    bank: (el) => {
      if (w.place !== el.dataset.v) {
        w.product = '';
        w.name = '';
      }
      w.place = el.dataset.v;
      next();
    },
    otherBank: () => {
      $('#otherBank', sheet).hidden = false;
      $('#bankName', sheet).focus();
    },
    bankName: () => {
      const v = $('#bankName', sheet).value.trim();
      if (!v) return;
      w.place = v;
      w.product = '';
      goTo(2);
    },
    line: () => {
      const p = parseCdLine($('#line', sheet).value, today());
      if (!Object.keys(p).length) return toast('Try: NBE 500k 18.75% monthly 3y 1/3/2026');
      Object.assign(w, p);
      if (p.product && !p.rate) fillRates(w);
      goTo(!w.place ? 0 : !num(w.principal) ? 2 : !num(w.rate) ? 3 : !p.start ? 4 : 5);
    },
    product: (el) => {
      const p = productOf(el.dataset.v);
      w.product = p ? p.id : '';
      w.name = p ? p.name : '';
      if (p) {
        w.months = p.years * 12;
        w.end = '';
        if (!p.rates[w.payout]) w.payout = Object.keys(p.rates)[0];
        fillRates(w);
      }
      goTo(2);
    },
    zeros: () => {
      const inp = $('#amount', sheet);
      inp.value = (inp.value.replace(/,/g, '') || '1') + '000';
      inp.dispatchEvent(new Event('input'));
    },
    plus: (el) => {
      const inp = $('#amount', sheet);
      inp.value = String((parseAmount(inp.value) || 0) + +el.dataset.v);
      inp.dispatchEvent(new Event('input'));
    },
    clear: () => {
      const inp = $('#amount', sheet);
      inp.value = '';
      inp.dispatchEvent(new Event('input'));
      inp.focus();
    },
    payout: (el) => {
      w.payout = el.dataset.v;
      fillRates(w);
      draw();
    },
    stepped: () => {
      w.rates = [w.rate || '', '', ''].join(', ');
      draw();
    },
    flat: () => {
      w.rates = '';
      draw();
    },
    start: (el) => {
      w.start = el.dataset.v;
      w.end = '';
      draw();
    },
    term: (el) => {
      w.months = +el.dataset.v;
      w.end = '';
      draw();
    },
    to: (el) => goTo(+el.dataset.v),
    next: (el) => !el.disabled && next(),
    save: () => finish(false),
    saveMore: () => finish(true),
  };
  draw();
}

/* ---------- forms for everything else (and for editing a CD) ---------- */
const chipsField = (name, label, opts, val, { other } = {}) => {
  const known = opts.some((o) => o.v === val);
  return `<div class="fld"><div class="lab">${label}</div><input type="hidden" data-name="${name}" value="${esc(val ?? '')}"><div class="chips">${opts.map((o) => `<button type="button" class="chip" data-s="chip" data-f="${name}" data-v="${esc(o.v)}" aria-pressed="${o.v === val}">${esc(o.l)}</button>`).join('')}${other ? `<button type="button" class="chip" data-s="chipOther" data-f="${name}" aria-pressed="${!!val && !known}">${esc(other)}</button>` : ''}</div>${other ? `<input class="inp" data-other="${name}" value="${esc(val && !known ? val : '')}" placeholder="${esc(other)}" ${val && !known ? '' : 'hidden'} autocomplete="off">` : ''}</div>`;
};
const amountField = (name, label, val, big = true) => `<div class="fld"><label for="f-${name}">${label}</label><div class="amt-wrap"><input class="inp ${big ? 'big' : ''}" id="f-${name}" data-name="${name}" data-amount inputmode="decimal" autocomplete="off" value="${esc(val ?? '')}" placeholder="0"><span class="cur">EGP</span></div><div class="echo" data-echo="${name}"></div></div>`;
const textField = (name, label, val, ph = '') => `<div class="fld"><label for="f-${name}">${label}</label><input class="inp" id="f-${name}" data-name="${name}" value="${esc(val ?? '')}" placeholder="${esc(ph)}" autocomplete="off"></div>`;
const numField = (name, label, val, ph = '') => `<div class="fld"><label for="f-${name}">${label}</label><input class="inp" id="f-${name}" data-name="${name}" inputmode="decimal" value="${esc(val ?? '')}" placeholder="${esc(ph)}" autocomplete="off"></div>`;
const dateField = (name, label, val, extra = []) =>
  `<div class="fld"><label for="f-${name}">${label}</label><div class="chips">${[['Today', ymd(today())], ...extra].map(([l, v]) => `<button type="button" class="chip" data-s="date" data-f="${name}" data-v="${v}" aria-pressed="${val === v}">${l}</button>`).join('')}</div><input class="inp" type="date" id="f-${name}" data-name="${name}" value="${esc(val ?? '')}"></div>`;
const freqOpts = (keys) => keys.map((k) => ({ v: k, l: FREQ[k] }));
const placeOpts = (kind) => {
  const used = state.items.filter((i) => (kind === 'fund' ? i.kind === 'fund' : kind === 'debt' ? i.kind === 'debt' : ['account', 'cd'].includes(i.kind))).map((i) => i.place).filter(Boolean);
  const base = kind === 'fund' ? ['Thndr', 'Telda'] : kind === 'debt' ? [] : kind === 'cd' ? ['NBE', 'Banque Misr'] : ['NBE', 'Banque Misr', 'Thndr', 'Telda'];
  return [...new Set([...base, ...used])].map((p) => ({ v: p, l: p }));
};
const KNOWN_LABEL = { AZG: 'AZ Gold', BSB: 'Beltone Sabayek', HORUS: 'Horus money market', CIM: 'CI fixed income (Kol Shahr)' };

function itemForm(kind, item, preset = {}) {
  const t = today();
  const v = { ...(item || { start: ymd(t), updated: ymd(t), freq: 'monthly' }), ...preset };
  let fields = '';
  if (kind === 'account') {
    fields = chipsField('place', 'Bank or app', placeOpts('account'), v.place, { other: 'Other' }) +
      chipsField('name', 'Account', ['Current account', 'Savings account', 'Payroll account', 'Wallet', 'Cash'].map((x) => ({ v: x, l: x })), v.name || 'Current account', { other: 'Other name' }) +
      amountField('balance', 'Balance now', v.balance);
  } else if (kind === 'fund') {
    fields = `<div class="fld"><div class="lab">Which fund</div><input type="hidden" data-name="feed" value="${esc(v.feed || '')}"><input class="inp search" id="fundSearch" placeholder="Search any Egyptian fund" autocomplete="off"><div class="list-pick" id="fundList"></div></div>` +
      textField('name', 'Name', v.name, 'e.g. AZ Gold') +
      chipsField('place', 'Held in', placeOpts('fund'), v.place, { other: 'Other' }) +
      numField('units', 'Units you hold', v.units, 'On the fund page in Thndr or Telda') +
      '<div class="echo" id="fundEcho"></div>' +
      amountField('invested', 'Money you put in (to see your gain)', v.invested, false) +
      `<details class="more"${!v.feed && (v.value || v.price) ? ' open' : ''}><summary>No live price? Enter the value</summary>${amountField('value', 'Value now', v.value, false)}${numField('price', 'Or the price per unit', v.price)}${dateField('updated', 'As of', v.updated)}</details>`;
  } else if (kind === 'income' || kind === 'cost') {
    const names = (kind === 'income' ? INCOME_NAMES : COST_NAMES).map((x) => ({ v: x, l: x }));
    const day25 = ymd(new Date(t.getFullYear(), t.getMonth() + (t.getDate() > 25 ? 1 : 0), 25));
    fields = chipsField('name', kind === 'income' ? 'What' : 'What for', names, v.name, { other: 'Something else' }) +
      amountField('amount', 'Amount', v.amount) +
      chipsField('freq', 'How often', freqOpts(['once', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly']), v.freq || 'monthly') +
      dateField('start', 'First (or only) date', v.start, [['1st of next month', ymd(new Date(t.getFullYear(), t.getMonth() + 1, 1))], ['On the 25th', day25]]) +
      `<details class="more"${v.end ? ' open' : ''}><summary>Stops on a date?</summary>${dateField('end', 'Until', v.end)}</details>`;
  } else if (kind === 'debt') {
    fields = textField('name', 'What', v.name, 'e.g. Phone instalments') +
      chipsField('place', 'To whom', placeOpts('debt'), v.place, { other: 'Someone or a shop' }) +
      amountField('amount', 'Still owed', v.amount) +
      amountField('installment', 'Each payment (optional)', v.installment, false) +
      chipsField('freq', 'How often', freqOpts(['weekly', 'monthly', 'quarterly', 'yearly']), v.freq || 'monthly') +
      dateField('next', 'Next payment', v.next);
  } else if (kind === 'cd') {
    fields = chipsField('place', 'Bank', placeOpts('cd'), v.place, { other: 'Other bank' }) +
      textField('name', 'Name', v.name) +
      amountField('principal', 'Amount', v.principal) +
      chipsField('payout', 'Interest paid', Object.entries(PAYOUT).map(([k, [l]]) => ({ v: k, l })), v.payout || 'monthly') +
      textField('rates', 'Yearly rate % (if it steps down, one per year: 22, 17.5, 13.25)', v.rates || v.rate) +
      dateField('start', 'Bought on', v.start) +
      dateField('end', 'Ends on', v.end, [12, 36, 60].map((mo) => [termLabel(mo), ymd(addMonths(parse(v.start) || t, mo))]));
  }
  const title = (item ? 'Edit ' : 'Add ') + (kind === 'debt' ? 'what you owe' : KIND[kind].toLowerCase());
  openSheet(`${head(title)}${fields}<p class="err" id="ferr" role="alert"></p><div class="foot"><button class="btn pri" data-s="save">${item ? 'Save' : 'Add'}</button></div>`, {
    close: closeSheet,
    chip: (el) => {
      const f = el.dataset.f;
      $(`[data-name="${f}"]`, sheet).value = el.dataset.v;
      $$(`[data-f="${f}"]`, sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
      const o = $(`[data-other="${f}"]`, sheet);
      if (o) o.hidden = true;
    },
    chipOther: (el) => {
      const f = el.dataset.f;
      $$(`[data-f="${f}"]`, sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
      const o = $(`[data-other="${f}"]`, sheet);
      o.hidden = false;
      o.focus();
      $(`[data-name="${f}"]`, sheet).value = o.value;
    },
    date: (el) => {
      $(`[data-name="${el.dataset.f}"]`, sheet).value = el.dataset.v;
      $$(`[data-s="date"][data-f="${el.dataset.f}"]`, sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    },
    pickFund: (el) => {
      $('[data-name="feed"]', sheet).value = el.dataset.v;
      const nameInp = $('[data-name="name"]', sheet);
      if (!nameInp.value || nameInp.dataset.auto) {
        nameInp.value = el.dataset.label;
        nameInp.dataset.auto = '1';
      }
      if (el.dataset.v) $('[data-name="units"]', sheet).focus();
      drawFunds();
      fundEcho();
    },
    save: () => submit(),
  });
  $$('[data-other]', sheet).forEach((o) => o.addEventListener('input', () => ($(`[data-name="${o.dataset.other}"]`, sheet).value = o.value)));
  $$('[data-name="name"]', sheet).forEach((n) => n.addEventListener('input', () => delete n.dataset.auto));
  $$('[data-amount]', sheet).forEach((inp) => {
    const upd = () => {
      const n = parseAmount(inp.value);
      $(`[data-echo="${inp.dataset.name}"]`, sheet).textContent = inp.value && n !== null && String(n) !== inp.value.replace(/,/g, '') ? `= ${fmt2.format(n)} EGP` : '';
    };
    inp.addEventListener('input', upd);
    upd();
  });
  const fundEcho = () => {
    const e = $('#fundEcho', sheet);
    if (!e) return;
    const f = fundPrice({ feed: $('[data-name="feed"]', sheet).value }, prices);
    const u = num($('[data-name="units"]', sheet).value);
    e.innerHTML = f ? (u ? `Worth <b>${esc(money(u * num(f.price)))} EGP</b> at ${f.price} (${dText(f.date)})` : `Price ${f.price} on ${dText(f.date)}. Enter your units to value it.`) : '';
  };
  const drawFunds = () => {
    const list = $('#fundList', sheet);
    if (!list) return;
    const q = $('#fundSearch', sheet).value.trim().toLowerCase();
    const cur = $('[data-name="feed"]', sheet).value;
    const { known, all } = fundChoices(prices);
    let opts = known.map((c) => ({ ...c, label: KNOWN_LABEL[c.value] || c.label, sub: c.label }));
    if (q) opts = opts.concat(all.map((c) => ({ ...c, sub: c.cur && c.cur !== 'EGP' ? c.cur : 'snduk.com' }))).filter((c) => `${c.label} ${c.sub} ${c.value}`.toLowerCase().includes(q)).slice(0, 30);
    list.innerHTML = opts.map((c) => `<button type="button" class="pick" data-s="pickFund" data-v="${esc(c.value)}" data-label="${esc(c.label)}" aria-pressed="${c.value === cur}"><b dir="auto">${esc(c.label)}</b><small>${esc(c.sub || '')}${c.date ? ' · ' + dShort(parse(c.date)) : ''}</small><span class="r">${c.price ? esc(c.price) : '–'}</span></button>`).join('') +
      (q ? '' : '<div class="sub">Search to find any other Egyptian fund.</div>') +
      `<button type="button" class="pick" data-s="pickFund" data-v="" data-label="" aria-pressed="${!cur}"><b>No live price</b><small>Stocks, Thndr Clouds and others: enter the value below</small><span class="r">›</span></button>`;
  };
  if (kind === 'fund') {
    $('#fundSearch', sheet).addEventListener('input', drawFunds);
    $('[data-name="units"]', sheet).addEventListener('input', fundEcho);
    drawFunds();
    fundEcho();
  }
  function submit() {
    const vals = {};
    for (const el of $$('[data-name]', sheet)) vals[el.dataset.name] = el.value.trim();
    for (const el of $$('[data-amount]', sheet)) {
      if (!el.value.trim()) continue;
      const n = parseAmount(el.value);
      if (n === null) return ($('#ferr', sheet).textContent = 'Amounts: numbers only, like 25000 or 25k.');
      vals[el.dataset.name] = String(n);
    }
    if (kind === 'cd') {
      const rs = String(vals.rates || '').split(/[,;\s]+/).map(num).filter((x) => x > 0);
      vals.rate = rs.length ? String(rs[0]) : '';
      vals.rates = rs.length > 1 ? rs.join(', ') : '';
    }
    if (kind === 'account' && !vals.name) vals.name = 'Current account';
    if (kind === 'cd' && !vals.name) vals.name = 'CD';
    const need = { account: ['place', 'balance'], fund: ['name'], income: ['name', 'amount', 'start'], cost: ['name', 'amount', 'start'], debt: ['name', 'amount'], cd: ['principal', 'rate', 'start', 'end'] }[kind];
    const words = { place: kind === 'account' ? 'bank or app' : 'bank', balance: 'balance', name: 'what it is', amount: 'amount', start: 'date', principal: 'amount', rate: 'rate', end: 'end date' };
    const miss = need.filter((k) => !vals[k]);
    if (miss.length) return ($('#ferr', sheet).textContent = 'Please fill in: ' + miss.map((k) => words[k] || k).join(', ') + '.');
    if (kind === 'cd' && parse(vals.end) <= parse(vals.start)) return ($('#ferr', sheet).textContent = 'The end date must be after the date you bought it.');
    if (kind === 'fund' && !vals.feed && !num(vals.value) && !(num(vals.units) && num(vals.price))) return ($('#ferr', sheet).textContent = 'Pick a fund and enter your units, or enter its value.');
    if (item) Object.assign(item, vals);
    else state.items.push({ id: uid(), kind, ...vals });
    changed();
    buzz();
    closeSheet();
    toast(item ? 'Saved.' : `${vals.name || KIND[kind]} added.`);
  }
}

/* ---------- one item's details, with quick actions ---------- */
function openDetail(id) {
  const i = byId(id);
  if (!i) return;
  const t = today();
  const kv = [];
  let big = '';
  let quick = '';
  const quickField = (label, field, val) => `<div class="fld"><label for="quickVal">${label}</label><div class="two"><input class="inp" id="quickVal" inputmode="decimal" value="${esc(val)}"><button class="btn pri" data-s="quick" data-f="${field}">Update</button></div></div>`;
  if (i.kind === 'cd') {
    const r = cdRates(i);
    const fut = events([i], t, parse(i.end) || t, t);
    const left = fut.filter((e) => e.interest).reduce((s, e) => s + e.amount, 0);
    const nx = fut.find((e) => e.interest && !e.daily);
    big = money(num(i.principal));
    kv.push(['Bank', i.place], ['Rate', r.length > 1 ? r.join('% → ') + '% a year' : r[0] + '% a year'], ['Paid', PAYOUT[i.payout || 'monthly'][0]]);
    if (i.payout === 'daily') kv.push(['Each day', money(cdPayment(i, t))]);
    else if (nx) kv.push(['Next payment', `${money(nx.amount)} on ${dText(nx.date)}`]);
    kv.push(['Bought', dText(i.start)], ['Ends', dText(i.end)], ['Interest still to come', money(left)]);
  } else if (i.kind === 'fund') {
    const f = fundPrice(i, prices);
    const v = value(i, prices);
    big = money(v);
    if (num(i.units)) kv.push(['Units', fmtU.format(num(i.units))]);
    if (f) kv.push(['Price', `${f.price} (${dText(f.date)})`]);
    if (num(i.invested)) kv.push(['Put in', money(num(i.invested))], ['Gain', `${signed(v - num(i.invested))} (${pct(((v - num(i.invested)) / num(i.invested)) * 100)})`]);
    if (!f && i.updated) kv.push(['Value as of', dText(i.updated)]);
    quick = f ? quickField('Units you hold now', 'units', i.units || '') : quickField('Value now (EGP)', 'value', String(Math.round(v * 100) / 100));
  } else if (i.kind === 'account') {
    big = money(num(i.balance));
    kv.push(['Bank or app', i.place]);
    quick = quickField('Balance now (EGP)', 'balance', i.balance);
  } else if (i.kind === 'debt') {
    const pays = events([i], t, addDays(t, 3650), t);
    big = money(num(i.amount));
    kv.push(['To', i.place], ['Each payment', num(i.installment) ? `${money(num(i.installment))}, ${FREQ[i.freq || 'monthly'].toLowerCase()}` : '']);
    if (pays.length) kv.push(['Next payment', dText(pays[0].date)], ['Paid off', dText(pays[pays.length - 1].date)]);
    quick = quickField('Still owed (EGP)', 'amount', i.amount);
  } else {
    const nx = events([i], t, addDays(t, 400), t)[0];
    big = money(num(i.amount));
    kv.push(['How often', FREQ[i.freq || 'monthly']]);
    if (nx) kv.push(['Next', dText(nx.date)]);
    if (i.end) kv.push(['Until', dText(i.end)]);
  }
  if (i.note) kv.push(['Note', i.note]);
  openSheet(
    `${head(KIND[i.kind])}<div class="detail-top">${avatar(i)}<div class="sub">${esc(i.place || KIND[i.kind])}</div><h2 style="font-size:20px">${esc(i.name)}</h2><div class="big num ${i.kind === 'debt' || i.kind === 'cost' ? 'neg' : ''}"><span class="amt">${esc(big)}</span> <span class="mut" style="font-size:15px">EGP</span></div></div>
    <dl class="kv card" style="margin:0">${kv.filter(([, x]) => x).map(([k, x]) => `<dt>${esc(k)}</dt><dd>${esc(x)}</dd>`).join('')}</dl>${quick}
    <div class="btns"><button class="btn" data-s="edit">Edit</button>${i.kind === 'cd' ? '<button class="btn" data-s="again">Add another like this</button>' : ''}<button class="btn dan" data-s="del">Delete</button></div>`,
    {
      close: closeSheet,
      edit: () => itemForm(i.kind, i),
      again: () => {
        const { place, product, payout, rate, rates, start, name } = i;
        const months = Math.round((parse(i.end) - parse(i.start)) / (864e5 * 30.44));
        cdWizard({ place, product, payout, rate, rates, start, name, months }, 2);
      },
      del: () => {
        const k = state.items.indexOf(i);
        state.items.splice(k, 1);
        changed();
        closeSheet();
        toast(`Deleted ${i.name}.`, () => {
          state.items.splice(k, 0, i);
          changed();
        });
      },
      quick: (el) => {
        const raw = $('#quickVal', sheet).value;
        const n = el.dataset.f === 'units' ? (Number.isFinite(parseFloat(raw)) ? num(raw) : null) : parseAmount(raw);
        if (n === null || n < 0) return toast('Numbers only, please.');
        i[el.dataset.f] = String(n);
        if (el.dataset.f === 'value') i.updated = ymd(today());
        changed();
        buzz();
        closeSheet();
        toast('Updated.');
      },
    },
  );
}

/* ---------- toast ---------- */
let toastFn = null;
let toastTimer = 0;
function toast(msg, action, label = 'Undo', ms = 6000) {
  $('#toastMsg').textContent = msg;
  toastFn = action || null;
  $('#toastAct').textContent = label;
  $('#toastAct').hidden = !action;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => ($('#toast').hidden = true), ms);
}
$('#toastAct').addEventListener('click', () => {
  const fn = toastFn;
  toastFn = null;
  $('#toast').hidden = true;
  if (fn) fn();
});

/* ---------- taps on the page ---------- */
document.addEventListener('click', (e) => {
  if (sheet.contains(e.target)) return;
  const el = e.target.closest('[data-go],[data-add],[data-open],[data-action],[data-days],[data-show],[data-month]');
  if (!el) return;
  if (el.dataset.go) go(el.dataset.go);
  else if (el.dataset.add) startAdd(el.dataset.add);
  else if (el.dataset.open) openDetail(el.dataset.open);
  else if (el.dataset.month) {
    selMonth = +el.dataset.month;
    draw();
    renderMonthDetail();
  } else if (el.dataset.days) {
    horizon = +el.dataset.days;
    $$('[data-days]').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    renderPlan(today());
  } else if (el.dataset.show) {
    show = el.dataset.show;
    $$('[data-show]').forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    renderPlan(today());
  } else if (el.dataset.action === 'add-menu') addMenu();
  else if (el.dataset.action === 'open-file') $('#fileIn').click();
  else if (el.dataset.action === 'refresh') loadPrices(true);
});

/* ---------- backup ---------- */
const backupText = () => JSON.stringify({ app: 'money', v: 1, savedAt: new Date().toISOString(), items: state.items }, null, 1);
const backupName = (ext) => `money-backup-${ymd(today())}.${ext}`;
const backupPassword = () => $('#backupPw').value;
// The backup as saved: encrypted when a password is typed in, plain otherwise.
async function backupPayload() {
  const pw = backupPassword();
  if (!pw) return backupText();
  if (pw.length < MIN_PASSWORD) throw new Error(`Use a password of at least ${MIN_PASSWORD} characters.`);
  return protect(backupText(), pw);
}
// Reads a backup (plain or protected) and restores it.
async function openBackup(text, how) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return toast(`That ${how} is not a backup from this app.`);
  }
  if (isProtected(data)) {
    if (!backupPassword()) {
      $('#backupPw').focus();
      return toast('This backup is protected. Type its password in Backup password, then open it again.');
    }
    try {
      data = JSON.parse(await unprotect(data, backupPassword()));
    } catch {
      return toast('That password does not open this backup.');
    }
  }
  restore(data, how);
}
const backedUp = () => {
  setMeta({ lastBackup: new Date().toISOString() });
  renderMore();
};
function restore(data, how) {
  let next;
  try {
    next = normalizeBackup(data);
  } catch {
    return toast(`That ${how} is not a backup from this app.`);
  }
  const before = state;
  state = next;
  changed();
  go('home');
  toast(`Restored ${next.items.length} entr${next.items.length === 1 ? 'y' : 'ies'}.`, () => {
    state = before;
    changed();
  });
}
$('#saveFile').addEventListener('click', async () => {
  let payload;
  try {
    payload = await backupPayload();
  } catch (err) {
    return toast(err.message);
  }
  const url = URL.createObjectURL(new Blob([payload], { type: 'application/json' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: backupName('json') });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  backedUp();
  toast(backupPassword() ? 'Protected backup saved to your downloads.' : 'Backup saved to your downloads.');
});
// Android's share sheet takes text files, not .json: send the same backup as .txt.
const shareable = () => new File([backupText()], backupName('txt'), { type: 'text/plain' });
if (navigator.canShare && navigator.canShare({ files: [shareable()] })) $('#shareFile').hidden = false;
$('#shareFile').addEventListener('click', async () => {
  try {
    const payload = await backupPayload();
    await navigator.share({
      files: [new File([payload], backupName('txt'), { type: 'text/plain' })],
      title: 'Money backup',
    });
    backedUp();
  } catch (err) {
    if (err && err.name !== 'AbortError') toast(err.message && err.message.startsWith('Use a password') ? err.message : 'Could not send it. Use Save a backup file.');
  }
});
$('#fileIn').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  await openBackup(await file.text(), 'file');
});
$('#copy').addEventListener('click', async () => {
  let text;
  try {
    text = await backupPayload();
  } catch (err) {
    return toast(err.message);
  }
  $('#box').value = text;
  try {
    await navigator.clipboard.writeText(text);
    backedUp();
    toast('Backup copied.');
  } catch {
    $('#box').select();
    toast('Select the text in the box and copy it.');
  }
});
$('#restore').addEventListener('click', () => openBackup($('#box').value, 'text'));

/* ---------- fund prices: prices.json, refreshed several times a day by the site's price job ---------- */
async function loadPrices(manual) {
  try {
    const r = await fetch('prices.json', { cache: 'no-cache' });
    if (!r.ok) throw new Error(String(r.status));
    const p = await r.json();
    if (!p || typeof p.funds !== 'object') throw new Error('bad prices');
    prices = p;
    writeJson(PRICES_KEY, p);
    render();
    if (manual) toast('Fund prices are up to date.');
  } catch {
    if (manual) toast(navigator.onLine ? 'Could not load fund prices. Try again later.' : 'Offline: showing the last prices.');
  }
}
$('#refresh').addEventListener('click', () => loadPrices(true));
addEventListener('online', () => loadPrices(false));

/* ---------- install and offline ---------- */
let installEvent = null;
addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installEvent = e;
  $('#install').hidden = false;
});
$('#install').addEventListener('click', async () => {
  if (!installEvent) return;
  installEvent.prompt();
  await installEvent.userChoice.catch(() => {});
  installEvent = null;
  $('#install').hidden = true;
});
addEventListener('appinstalled', () => ($('#install').hidden = true));
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = () => reg.waiting && navigator.serviceWorker.controller && toast('A new version of the app is ready.', () => reg.waiting && reg.waiting.postMessage('skip-waiting'), 'Update', 0);
    offer();
    reg.addEventListener('updatefound', () => {
      const w = reg.installing;
      if (w) w.addEventListener('statechange', () => w.state === 'installed' && offer());
    });
  }).catch(() => {});
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (!hadController || reloading) return;
    reloading = true;
    location.reload();
  });
}

/* ---------- start ---------- */
applyEye();
render();
loadPrices(false);
// Home-screen shortcuts open the app with ?add=cd, ?add=cost or ?add=income.
const want = new URLSearchParams(location.search).get('add');
if (want && KIND[want]) {
  history.replaceState(null, '', location.pathname);
  startAdd(want);
}
