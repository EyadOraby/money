import {
  FREQ, PAYOUT, KIND, KNOWN_FUNDS,
  num, ymd, parse, dayOf, addDays, addMonths,
  fundPrice, value, cdPayment, expired, events, monthly, totals, forecast, fundChoices, normalizeBackup,
} from './model.js';

const $ = (s) => document.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const whole = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const money = (n) => (Math.abs(n || 0) < 100 ? cents.format(Math.round((n || 0) * 100) / 100) : whole.format(Math.round(n || 0)));
const short = (n) => {
  const a = Math.abs(n);
  return a >= 1e6 ? (n / 1e6).toFixed(a >= 1e7 ? 0 : 1) + 'M' : a >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n));
};
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DOW = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const today = () => dayOf(new Date());
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const dateText = (s) => {
  const d = parse(s);
  return d ? `${d.getDate()} ${MON[d.getMonth()]} ${d.getFullYear()}` : '';
};
const shortDate = (s) => {
  const d = parse(s);
  return d ? `${d.getDate()} ${MON[d.getMonth()]}` : '';
};

/* ---------- saving: this device only ---------- */
const KEY = 'money-v1';
const PRICES_KEY = 'money-prices-v1';
const META_KEY = 'money-meta-v1';
const readJson = (k, fallback) => {
  try {
    const v = JSON.parse(localStorage.getItem(k) || 'null');
    return v ?? fallback;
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
function loadState() {
  try {
    return normalizeBackup(readJson(KEY, { items: [] }));
  } catch {
    return { v: 1, items: [] };
  }
}
let state = loadState();
let prices = readJson(PRICES_KEY, null);
let meta = readJson(META_KEY, {});
const items = (k) => state.items.filter((i) => i.kind === k);

function setStatus(text, bad) {
  $('#sync').textContent = text;
  $('#sync').classList.toggle('red', !!bad);
}
// Saved at once, so closing the app straight after a change loses nothing.
function changed() {
  save();
  render();
}
function save() {
  if (writeJson(KEY, state)) {
    setStatus('Saved on this device');
    keepStorage();
  } else setStatus('Not saved: this browser blocked storage or is full', true);
}
// Ask the browser not to clear the figures when space runs low.
let askedPersist = false;
function keepStorage() {
  if (askedPersist || !navigator.storage || !navigator.storage.persist) return;
  askedPersist = true;
  navigator.storage.persist().catch(() => {});
}
// Another tab or the installed app changed the figures.
addEventListener('storage', (e) => {
  if (e.key === KEY) {
    state = loadState();
    render();
  }
});

/* ---------- render ---------- */
let horizon = 90;
let show = 'all';
function render() {
  const t = today();
  const sum = totals(state.items, prices);
  $('#net').innerHTML = `${esc(money(sum.net))}<span class="cur">EGP</span>`;
  $('#net').classList.toggle('red', sum.net < 0);
  const ev30 = events(state.items, t, addDays(t, 30), t);
  const m = monthly(state.items, t);
  const nextIn = events(state.items, t, addDays(t, 400), t).find((e) => e.amount > 0);
  const in30 = ev30.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
  const out30 = ev30.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0);
  const left = m.inc + m.interest - m.cost;
  $('#facts').innerHTML = [
    ['You have', money(sum.have), ''],
    ['You owe', money(sum.owe), sum.owe ? 'red' : ''],
    ['Next money in', nextIn ? `${money(nextIn.amount)} · ${nextIn.date.getDate()} ${MON[nextIn.date.getMonth()]}` : 'None planned', ''],
    ['Left each month', money(left), left < 0 ? 'red' : ''],
    ['In, next 30 days', money(in30), ''],
    ['Out, next 30 days', money(out30), out30 ? 'red' : ''],
  ].map(([l, v, c]) => `<div><span class="mut">${l}</span><b class="num ${c}">${esc(v)}</b></div>`).join('');
  $('#empty').hidden = state.items.length > 0;
  renderTimetable();
  renderPlaces(sum);
  renderDebts(sum.owe);
  renderFlows(m);
  renderBackup();
  draw();
}

function whenLabel(e) {
  const y = e.date.getFullYear() !== today().getFullYear() ? ' ' + e.date.getFullYear() : '';
  return `${e.date.getDate()} ${MON[e.date.getMonth()]}<small>${DOW[e.date.getDay()]}${y}</small>`;
}
function renderTimetable() {
  const t = today();
  const ev = events(state.items, t, addDays(t, horizon), t);
  const inSum = ev.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
  const outSum = ev.filter((e) => e.amount < 0).reduce((s, e) => s - e.amount, 0);
  const label = horizon === 365 ? 'in the next year' : `in the next ${horizon} days`;
  $('#totals').innerHTML = `<span>Coming in ${esc(label)}: <span class="num">${esc(money(inSum))}</span></span><span class="red">Going out: <span class="num">${esc(money(outSum))}</span></span>`;
  const shown = ev.filter((e) => !e.daily && (show === 'all' || (show === 'in' ? e.amount > 0 : e.amount < 0)));
  $('#tt').innerHTML = shown.length
    ? shown.slice(0, 200).map((e) => {
        const what = e.principal ? 'CD ends, money back' : e.interest ? 'CD interest' : e.item.kind === 'debt' ? 'Payment' : KIND[e.item.kind];
        return `<li><span class="d">${whenLabel(e)}</span><span class="w">${esc(e.name)}<small>${esc(what)}${e.place ? ' · ' + esc(e.place) : ''}</small></span><span class="a num ${e.amount < 0 ? 'red' : ''}">${e.amount > 0 ? '+' : '−'}${esc(money(Math.abs(e.amount)))}</span></li>`;
      }).join('')
    : `<li><span class="mut" style="grid-column:1/-1">Nothing in this period yet. Add income, costs, CDs or debts and they'll line up here by date.</span></li>`;
  const sumOf = (a) => a.reduce((s, i) => s + num(i.amount), 0);
  const dOut = items('cost').filter((i) => i.freq === 'daily' && !expired(i, t));
  const dIn = items('income').filter((i) => i.freq === 'daily' && !expired(i, t));
  $('#daily').textContent = [
    dOut.length ? `Plus every day: ${money(sumOf(dOut))} out (${dOut.map((i) => i.name).join(', ')}).` : '',
    dIn.length ? `Every day in: ${money(sumOf(dIn))}.` : '',
  ].join(' ');
}

function renderFeedNote() {
  const known = Object.entries(KNOWN_FUNDS).map(([code, f]) => [f, prices && prices.funds && prices.funds[code]]).filter(([, p]) => p);
  if (!known.length) {
    $('#feedNote').textContent = 'Fund prices load when you are online.';
    return;
  }
  const newest = known.map(([, p]) => parse(p.date)).filter(Boolean).sort((a, b) => b - a)[0];
  const ageDays = newest ? Math.round((today() - newest) / 864e5) : 99;
  const checked = prices.checkedAt ? new Date(prices.checkedAt) : null;
  $('#feedNote').innerHTML = `Fund prices: ${known.map(([f, p]) => `${esc(f.name)} <span class="num">${esc(p.price)}</span> (${esc(shortDate(p.date))})`).join(' · ')}. From snduk.com${checked ? `, checked ${checked.getDate()} ${MON[checked.getMonth()]} ${String(checked.getHours()).padStart(2, '0')}:${String(checked.getMinutes()).padStart(2, '0')}` : ''}.${ageDays > 6 ? ` <span class="red">The newest price is ${ageDays} days old.</span>` : ''}`;
}
function renderPlaces(sum) {
  renderFeedNote();
  $('#gain').innerHTML = sum.invested
    ? `Investments <b class="${sum.gain < 0 ? 'red' : ''}">${sum.gain >= 0 ? 'up' : 'down'} <span class="num">${esc(money(Math.abs(sum.gain)))}</span> (${(sum.gain / sum.invested * 100).toFixed(1)}%)</b> on the <span class="num">${esc(money(sum.invested))}</span> you put in.`
    : '';
  const assets = state.items.filter((i) => ['account', 'cd', 'fund'].includes(i.kind));
  const groups = new Map();
  for (const i of assets) {
    const p = i.place || 'Other';
    if (!groups.has(p)) groups.set(p, []);
    groups.get(p).push(i);
  }
  $('#places').innerHTML = assets.length
    ? [...groups].map(([p, list]) => {
        const tot = list.reduce((s, i) => s + value(i, prices), 0);
        const rows = list.map((i) => `<li><span>${esc(i.name)}<small>${esc(detail(i))}</small></span><span class="a num">${esc(money(value(i, prices)))}</span><button class="link" data-edit="${esc(i.id)}">Edit</button></li>`).join('');
        return `<div class="place"><h3><span>${esc(p)}</span><span class="num">${esc(money(tot))}</span></h3><div class="bar"><i style="width:${sum.have > 0 ? Math.max(0, (tot / sum.have) * 100) : 0}%"></i></div><ul class="rows">${rows}</ul></div>`;
      }).join('')
    : `<p class="mut">No accounts yet.</p>`;
}
const unitFmt = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const units = (n) => unitFmt.format(num(n));
function detail(i) {
  const parts = [];
  if (i.kind === 'account') parts.push('Bank account');
  if (i.kind === 'cd') {
    const e = parse(i.end);
    const p = PAYOUT[i.payout] || PAYOUT.monthly;
    parts.push(`CD · ${num(i.rate)}% · ${p[1] ? money(cdPayment(i)) + ' ' + p[0].toLowerCase() : 'paid at the end'}${e ? ' · ends ' + dateText(i.end) : ''}`);
  }
  if (i.kind === 'fund') {
    const f = fundPrice(i, prices);
    if (f && num(i.units)) parts.push(`${units(i.units)} units × ${f.price}`, `price of ${shortDate(f.date)}`);
    else {
      if (num(i.units) && num(i.price)) parts.push(`${units(i.units)} units × ${num(i.price)}`);
      if (i.updated) parts.push('as of ' + shortDate(i.updated));
      if (i.feed && !num(i.units)) parts.push('add units for the live price');
    }
    if (num(i.invested)) {
      const g = value(i, prices) - num(i.invested);
      parts.push(`${g >= 0 ? 'up' : 'down'} ${money(Math.abs(g))} (${((g / num(i.invested)) * 100).toFixed(1)}%)`);
    }
  }
  if (i.note) parts.push(i.note);
  return parts.join(' · ');
}
function renderDebts(owe) {
  $('#oweTotal').textContent = money(owe);
  const list = items('debt');
  const t = today();
  $('#debts').innerHTML = list.length
    ? list.map((i) => {
        const n = num(i.installment);
        const payoff = n > 0 ? events(state.items, t, addDays(t, 3650), t).filter((e) => e.item === i).pop() : null;
        const bits = [i.place, n ? `${money(n)} ${(FREQ[i.freq || 'monthly'] || '').toLowerCase()}` : '', payoff ? 'paid off by ' + MON[payoff.date.getMonth()] + ' ' + payoff.date.getFullYear() : '', i.note];
        return `<li><span>${esc(i.name)}<small>${esc(bits.filter(Boolean).join(' · '))}</small></span><span class="a num red">${esc(money(num(i.amount)))}</span><button class="link" data-edit="${esc(i.id)}">Edit</button></li>`;
      }).join('')
    : `<li><span class="mut">Nothing owed. Add a loan, a card balance, instalments or money you borrowed.</span></li>`;
}
function renderFlows(m) {
  const t = today();
  $('#inMonth').textContent = money(m.inc + m.interest);
  $('#outMonth').textContent = money(m.cost);
  const row = (i) => {
    const bits = [FREQ[i.freq || 'monthly'], i.freq === 'once' ? dateText(i.start) : i.end ? 'until ' + dateText(i.end) : '', expired(i, t) ? 'done' : '', i.note];
    return `<li><span>${esc(i.name)}<small>${esc(bits.filter(Boolean).join(' · '))}</small></span><span class="a num ${i.kind === 'cost' ? 'red' : ''}">${esc(money(num(i.amount)))}</span><button class="link" data-edit="${esc(i.id)}">Edit</button></li>`;
  };
  const cdRow = m.interest ? `<li><span>CD interest<small>All CDs, worked out from their rates</small></span><span class="a num">${esc(money(m.interest))}</span><span></span></li>` : '';
  $('#incomes').innerHTML = items('income').map(row).join('') + cdRow || `<li><span class="mut">Add salary, a side job, rent, or a one-off amount you're expecting.</span></li>`;
  $('#costs').innerHTML = items('cost').map(row).join('') || `<li><span class="mut">Add rent, bills, subscriptions, daily transport or food, quarterly fees.</span></li>`;
}

/* ---------- chart: 12 months, bars in and out, line of cash in hand ---------- */
const svg = $('#chart');
function draw() {
  const W = svg.clientWidth;
  const H = svg.clientHeight;
  if (!W || !H) return;
  const months = forecast(state.items, today());
  const narrow = W < 520;
  const padL = narrow ? 8 : 52;
  const padR = 8;
  const padT = 12;
  const padB = 28;
  const maxBar = Math.max(1, ...months.map((m) => Math.max(m.inn, m.out)));
  const cashMin = Math.min(0, ...months.map((m) => m.cash));
  const cashMax = Math.max(1, ...months.map((m) => m.cash));
  const iw = W - padL - padR;
  const ih = H - padT - padB;
  const bw = iw / 12;
  const yb = (v) => padT + ih - (v / maxBar) * ih * 0.62;
  const yc = (v) => padT + ih - ((v - cashMin) / (cashMax - cashMin || 1)) * ih;
  let s = '';
  if (!narrow) {
    for (const f of [0, 0.5, 1]) {
      const v = maxBar * f;
      const y = yb(v);
      s += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="var(--line)"/><text x="${padL - 6}" y="${y + 4}" text-anchor="end" font-size="11" fill="var(--mut)">${esc(short(v))}</text>`;
    }
  }
  months.forEach((m, k) => {
    const x = padL + k * bw;
    const w = Math.max(2, bw * 0.32);
    s += `<rect x="${x + bw * 0.14}" y="${yb(m.inn)}" width="${w}" height="${padT + ih - yb(m.inn)}" fill="var(--ink)"><title>${MON[m.m]}: in ${esc(money(m.inn))}</title></rect>`;
    s += `<rect x="${x + bw * 0.14 + w + 2}" y="${yb(m.out)}" width="${w}" height="${padT + ih - yb(m.out)}" fill="var(--red)"><title>${MON[m.m]}: out ${esc(money(m.out))}</title></rect>`;
    if (!narrow || k % 2 === 0) s += `<text x="${x + bw / 2}" y="${H - 8}" text-anchor="middle" font-size="12" fill="var(--mut)">${MON[m.m]}${m.m === 0 && !narrow ? " '" + String(m.y).slice(2) : ''}</text>`;
  });
  s += `<polyline points="${months.map((m, k) => `${padL + k * bw + bw / 2},${yc(m.cash)}`).join(' ')}" fill="none" stroke="#8a8a8a" stroke-width="3" stroke-linejoin="round"/>`;
  const last = months[11];
  $('#cashEnd').textContent = `${money(last.cash)} in cash by end of ${MON[last.m]} ${last.y}`;
  if (!months.some((m) => m.inn || m.out)) {
    s += `<text x="${padL + iw / 2}" y="${padT + ih / 2}" text-anchor="middle" font-size="14" fill="var(--mut)">Add income, costs, CDs or debts to see the year ahead</text>`;
  }
  if (cashMin < 0) {
    const y = yc(0);
    s += `<line x1="${padL}" x2="${W - padR}" y1="${y}" y2="${y}" stroke="var(--red)" stroke-dasharray="4 4"/><text x="${padL + 4}" y="${y - 6}" font-size="12" fill="var(--red)">Cash runs out</text>`;
  }
  svg.innerHTML = s;
}
new ResizeObserver(draw).observe($('#fig'));

/* ---------- form ---------- */
const PLACES = () => [...new Set(state.items.map((i) => i.place).filter(Boolean))];
const NOTE = ['note', 'Note (optional)', 'text', ''];
const SPEC = {
  account: [['name', 'Name', 'text', 'e.g. Current account'], ['place', 'Bank', 'place'], ['balance', 'Balance (EGP)', 'money'], NOTE],
  cd: [['name', 'Name', 'text', 'e.g. 3-year CD'], ['place', 'Bank', 'place'], ['principal', 'Amount (EGP)', 'money'], ['rate', 'Yearly interest (%)', 'rate'], ['payout', 'Interest paid', 'payout'], ['start', 'Opened on', 'date'], ['end', 'Ends on', 'date'], NOTE],
  fund: [['name', 'Name', 'text', 'e.g. AZ Gold'], ['place', 'Where (app or bank)', 'place'], ['feed', 'Live price', 'feed'], ['units', 'Units you hold', 'num'], ['invested', 'Money you put in (EGP, optional)', 'money'], ['price', 'Price per unit, if no live price', 'num'], ['value', 'Or just the value now (EGP)', 'money'], ['updated', 'As of', 'date'], NOTE],
  debt: [['name', 'What', 'text', 'e.g. Car loan'], ['place', 'To whom', 'place'], ['amount', 'Still owed (EGP)', 'money'], ['installment', 'Each payment (EGP, optional)', 'money'], ['freq', 'How often', 'freqPay'], ['next', 'Next payment', 'date'], NOTE],
  income: [['name', 'What', 'text', 'e.g. Salary'], ['amount', 'Amount (EGP)', 'money'], ['freq', 'How often', 'freq'], ['start', 'First (or only) date', 'date'], ['end', 'Until (optional)', 'date'], NOTE],
  cost: [['name', 'What', 'text', 'e.g. Rent'], ['amount', 'Amount (EGP)', 'money'], ['freq', 'How often', 'freq'], ['start', 'First (or only) date', 'date'], ['end', 'Until (optional)', 'date'], NOTE],
};
const REQ = { account: ['name', 'balance'], cd: ['name', 'principal', 'rate', 'start', 'end'], fund: ['name'], debt: ['name', 'amount'], income: ['name', 'amount', 'start'], cost: ['name', 'amount', 'start'] };
const FREQ_PAY = { weekly: 'Every week', monthly: 'Every month', quarterly: 'Every 3 months', yearly: 'Every year' };
let editing = null;

function feedSelect(id, key, v) {
  const { known, all } = fundChoices(prices);
  const opt = (c) => `<option value="${esc(c.value)}"${v === c.value ? ' selected' : ''}>${esc(c.label)}${c.price ? ' · ' + esc(String(c.price)) + (c.cur && c.cur !== 'EGP' ? ' ' + esc(c.cur) : '') : ''}</option>`;
  const missing = v && ![...known, ...all].some((c) => c.value === v) ? `<option value="${esc(v)}" selected>${esc(v)} (no price now)</option>` : '';
  return `<select id="${id}" name="${key}"><option value="">None, I'll type the price or value</option>${missing}<optgroup label="Common">${known.map(opt).join('')}</optgroup>${all.length ? `<optgroup label="All Egyptian funds on snduk.com">${all.map(opt).join('')}</optgroup>` : ''}</select>`;
}
function control([key, label, type, ph], v) {
  const id = 'f-' + key;
  const val = esc(v ?? '');
  let c;
  if (type === 'freq' || type === 'freqPay') {
    const opts = type === 'freq' ? FREQ : FREQ_PAY;
    c = `<select id="${id}" name="${key}">${Object.entries(opts).map(([k, t]) => `<option value="${k}"${(v || 'monthly') === k ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  } else if (type === 'feed') c = feedSelect(id, key, v);
  else if (type === 'payout') c = `<select id="${id}" name="${key}">${Object.entries(PAYOUT).map(([k, [t]]) => `<option value="${k}"${(v || 'monthly') === k ? ' selected' : ''}>${t}</option>`).join('')}</select>`;
  else if (type === 'place') c = `<input id="${id}" name="${key}" list="placeList" value="${val}" autocomplete="off"><datalist id="placeList">${PLACES().map((p) => `<option value="${esc(p)}">`).join('')}</datalist>`;
  else if (type === 'date') c = `<input id="${id}" name="${key}" type="date" value="${val}">`;
  else c = `<input id="${id}" name="${key}" ${type === 'text' ? '' : 'inputmode="decimal" dir="ltr"'} value="${val}" placeholder="${esc(ph || '')}" autocomplete="off">`;
  return `<div class="f"><label for="${id}">${label}</label>${c}</div>`;
}
const wide = (t) => t === 'text' || t === 'place' || t === 'feed';
function openForm(kind, item) {
  if (!SPEC[kind]) return;
  editing = { kind, id: item ? item.id : null };
  $('#dlgT').textContent = (item ? 'Edit ' : 'Add ') + KIND[kind].toLowerCase();
  const spec = SPEC[kind];
  const base = item || { start: ymd(today()), updated: ymd(today()) };
  let html = '';
  for (let i = 0; i < spec.length; ) {
    const a = spec[i];
    const b = spec[i + 1];
    if (b && !wide(a[2]) && !wide(b[2])) {
      html += `<div class="two">${control(a, base[a[0]])}${control(b, base[b[0]])}</div>`;
      i += 2;
    } else {
      html += control(a, base[a[0]]);
      i++;
    }
  }
  $('#fields').innerHTML = html;
  $('#ferr').textContent = '';
  $('#del').hidden = !item;
  updCalc();
  $('#dlg').showModal();
}
function formValues() {
  const o = {};
  for (const el of $('#form').querySelectorAll('input,select')) if (el.name) o[el.name] = el.value.trim();
  return o;
}
function updCalc() {
  if (!editing) return;
  const v = formValues();
  let t = '';
  if (editing.kind === 'cd' && num(v.principal) && num(v.rate)) {
    const p = PAYOUT[v.payout] || PAYOUT.monthly;
    t = `Interest ${money((num(v.principal) * num(v.rate)) / 100 / 12)} a month` + (p[1] > 1 ? `, paid as ${money(((num(v.principal) * num(v.rate)) / 100) * p[1] / 12)} ${p[0].toLowerCase()}` : '') + '.';
  }
  if (editing.kind === 'fund') {
    const f = fundPrice({ feed: v.feed }, prices);
    const price = f ? num(f.price) : num(v.price);
    if (num(v.units) && price) {
      const w = num(v.units) * price;
      t = `Worth ${money(w)} EGP at ${price}${f ? ' (price of ' + dateText(f.date) + ')' : ''}.` + (num(v.invested) ? ` ${w >= num(v.invested) ? 'Up' : 'Down'} ${money(Math.abs(w - num(v.invested)))} on what you put in.` : '');
    } else if (f) {
      t = `Price ${f.price} on ${dateText(f.date)}. Enter your units (the fund's page in Thndr or Telda shows them) to value it.`;
      if (num(v.value)) t += ` Your value now is about ${units(num(v.value) / num(f.price))} units.`;
    }
    if (v.feed === 'CIM') t += ' This fund pays out every month: add the payout as monthly income.';
  }
  $('#calc').textContent = t;
}
$('#fields').addEventListener('input', updCalc);
$('#form').addEventListener('submit', (e) => {
  e.preventDefault();
  const v = formValues();
  const kind = editing.kind;
  const missing = REQ[kind].filter((k) => !v[k]);
  if (missing.length) {
    $('#ferr').textContent = 'Please fill in: ' + missing.map((k) => SPEC[kind].find((s) => s[0] === k)[1]).join(', ') + '.';
    return;
  }
  if (kind === 'cd' && parse(v.end) <= parse(v.start)) {
    $('#ferr').textContent = 'The end date must come after the opening date.';
    return;
  }
  for (const [k, , type] of SPEC[kind]) {
    if (['money', 'num', 'rate'].includes(type) && v[k] && !Number.isFinite(parseFloat(v[k].replace(/,/g, '')))) {
      $('#ferr').textContent = 'Numbers only, please.';
      return;
    }
  }
  if (editing.id) {
    const i = state.items.findIndex((x) => x.id === editing.id);
    state.items[i] = { ...state.items[i], ...v };
  } else state.items.push({ id: uid(), kind, ...v });
  $('#dlg').close();
  changed();
});
$('#cancel').addEventListener('click', () => $('#dlg').close());
$('#del').addEventListener('click', () => {
  const idx = state.items.findIndex((x) => x.id === editing.id);
  if (idx < 0) return;
  const [gone] = state.items.splice(idx, 1);
  $('#dlg').close();
  changed();
  toast(`Deleted ${gone.name}.`, () => {
    state.items.splice(idx, 0, gone);
    changed();
  });
});
document.addEventListener('click', (e) => {
  const n = e.target.closest('[data-new]');
  const ed = e.target.closest('[data-edit]');
  const tb = e.target.closest('[data-days]');
  const sb = e.target.closest('[data-show]');
  if (n) openForm(n.dataset.new);
  if (ed) {
    const it = state.items.find((i) => i.id === ed.dataset.edit);
    if (it) openForm(it.kind, it);
  }
  if (sb) {
    show = sb.dataset.show;
    document.querySelectorAll('[data-show]').forEach((b) => b.setAttribute('aria-pressed', b === sb));
    renderTimetable();
  }
  if (tb) {
    horizon = +tb.dataset.days;
    document.querySelectorAll('[data-days]').forEach((b) => b.setAttribute('aria-pressed', b === tb));
    renderTimetable();
  }
});

/* ---------- toast ---------- */
let toastFn = null;
let toastTimer = 0;
function toast(msg, action, label = 'Undo', ms = 7000) {
  $('#toastMsg').textContent = msg;
  toastFn = action || null;
  $('#toastAct').textContent = label;
  $('#toastAct').hidden = !action;
  $('#toast').hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => {
    $('#toast').hidden = true;
    toastFn = null;
  }, ms);
}
$('#toastAct').addEventListener('click', () => {
  const fn = toastFn;
  toastFn = null;
  $('#toast').hidden = true;
  if (fn) fn();
});

/* ---------- starter set ---------- */
$('#setup').addEventListener('click', () => {
  const d = ymd(today());
  const y = ymd(addMonths(today(), 36));
  const add = (o) => state.items.push({ id: uid(), ...o });
  for (const b of ['Bank 1', 'Bank 2']) {
    add({ kind: 'account', name: 'Current account', place: b, balance: '0' });
    add({ kind: 'cd', name: 'CD', place: b, principal: '0', rate: '0', payout: 'monthly', start: d, end: y });
  }
  add({ kind: 'fund', name: 'AZ Gold', place: 'Thndr', feed: 'AZG', units: '0', updated: d });
  add({ kind: 'fund', name: 'Beltone Sabayek', place: 'Telda', feed: 'BSB', units: '0', updated: d });
  add({ kind: 'fund', name: 'Horus money market', place: 'Telda', feed: 'HORUS', units: '0', updated: d });
  add({ kind: 'fund', name: 'CI fixed income (monthly payouts)', place: 'Telda', feed: 'CIM', units: '0', updated: d });
  changed();
  toast('Added. Tap Edit on each to put in the real amounts and bank names.');
});

/* ---------- backup ---------- */
const backupText = () => JSON.stringify({ app: 'money', v: 1, savedAt: new Date().toISOString(), items: state.items }, null, 1);
const backupName = (ext) => `money-backup-${ymd(today())}.${ext}`;
function backedUp() {
  meta = { ...meta, lastBackup: new Date().toISOString() };
  writeJson(META_KEY, meta);
  renderBackup();
}
function renderBackup() {
  const last = meta.lastBackup ? new Date(meta.lastBackup) : null;
  const days = last ? Math.floor((Date.now() - last) / 864e5) : null;
  $('#lastBackup').innerHTML = !state.items.length
    ? ''
    : !last
      ? '<span class="red">No backup saved yet.</span> If this browser\'s data is cleared, your figures go with it.'
      : `Last backup: ${last.getDate()} ${MON[last.getMonth()]} ${last.getFullYear()}${days === 0 ? ' (today)' : days === 1 ? ' (yesterday)' : ` (${days} days ago)`}.${days > 30 ? ' <span class="red">Time for a new one.</span>' : ''}`;
}
function restore(data, how) {
  let next;
  try {
    next = normalizeBackup(data);
  } catch {
    toast(`That ${how} is not a backup from this app.`);
    return;
  }
  const before = state;
  state = next;
  changed();
  toast(`Restored ${next.items.length} entr${next.items.length === 1 ? 'y' : 'ies'}.`, () => {
    state = before;
    changed();
  });
}
$('#saveFile').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([backupText()], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = backupName('json');
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  backedUp();
  toast('Backup file saved to your downloads.');
});
// Android's share sheet takes text files, not .json: send the same backup as .txt.
const shareable = () => new File([backupText()], backupName('txt'), { type: 'text/plain' });
if (navigator.canShare && navigator.canShare({ files: [shareable()] })) $('#shareFile').hidden = false;
$('#shareFile').addEventListener('click', async () => {
  try {
    await navigator.share({ files: [shareable()], title: 'Money backup' });
    backedUp();
  } catch (err) {
    if (err && err.name !== 'AbortError') toast('Could not send it. Use Save a backup file instead.');
  }
});
$('#openFile').addEventListener('click', () => $('#fileIn').click());
$('#fileIn').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    restore(JSON.parse(await file.text()), 'file');
  } catch {
    toast('That file is not a backup from this app.');
  }
});
$('#copy').addEventListener('click', async () => {
  const t = backupText();
  $('#box').value = t;
  try {
    await navigator.clipboard.writeText(t);
    backedUp();
    toast('Backup copied.');
  } catch {
    $('#box').select();
    toast('Select the text in the box and copy it.');
  }
});
$('#restore').addEventListener('click', () => {
  try {
    restore(JSON.parse($('#box').value), 'text');
  } catch {
    toast('That text is not a backup from this app.');
  }
});

/* ---------- fund prices: prices.json, refreshed twice a day by the site's price job ---------- */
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
    if (manual) toast(navigator.onLine ? 'Could not load fund prices. Try again later.' : 'You are offline; showing the last prices.');
  }
}
$('#refresh').addEventListener('click', () => loadPrices(true));
addEventListener('online', () => loadPrices(false));

/* ---------- install and offline ---------- */
let installEvent = null;
const standalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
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
addEventListener('appinstalled', () => {
  $('#install').hidden = true;
});
if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then((reg) => {
    const offer = () => {
      if (reg.waiting && navigator.serviceWorker.controller) {
        toast('A new version of the app is ready.', () => reg.waiting && reg.waiting.postMessage('skip-waiting'), 'Update', 0);
      }
    };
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
setStatus(state.items.length ? 'Saved on this device' : standalone() ? 'Nothing saved yet' : 'Saved on this device only');
render();
loadPrices(false);
// Home-screen shortcuts open the app with ?add=cost or ?add=income.
const want = new URLSearchParams(location.search).get('add');
if (want && SPEC[want]) {
  history.replaceState(null, '', location.pathname);
  openForm(want);
}
