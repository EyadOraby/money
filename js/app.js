import {
  PAYOUT, KIND, KNOWN_FUNDS,
  num, ymd, parse, dayOf, addDays, addMonths,
  fundPrice, value, cdRates, cdRateOn, cdPayment, expired, events, monthly, totals, forecast, fundChoices,
} from './model.js';
import { BANKS, CD_PRODUCTS, TERMS, INCOME_NAMES, COST_NAMES, bankOf, productOf } from './catalog.js';
import { digits, fold, parseAmount, parseCdLine } from './parse.js';
import { protect, unprotect, isProtected, MIN_PASSWORD } from './vault.js';
import { STRINGS, T, lang, setLang, nameOf, cdName, iso } from './i18n.js';
import {
  $, $$, esc, fmt0, fmt2, fmtU, money, amt, signed, pct, ratesText, nm, today, uid, dText, dShort, buzz,
  pm, icon, FEED_COLOR, placeAvatar, avatar, sheet, openSheet, closeSheet, head, toast,
} from './ui.js';
import { L, state, prices, meta, items, byId, setMeta, setPrices, changed, onRender, start, commit, entry, now, ledgerKept, backupText, restoreBackup } from './data.js';
import { wireAdd, quickAdd, fromMessage, lineSheet, entrySheet, byDay, catName, placeName } from './add.js';
import { renderMonth, wireMonth, startMonth, onMonth, setMonth, didAll, didOne, tickSheet, catSheet, toggleCats, limitsSheet } from './month.js';
import { isDone, allEntries, toP, balanceNow } from './ledger.js';
import { goalRows, goalTotal, goalSheet, goalForm } from './goals.js';
import { searchSheet } from './search.js';
import { lockSheet, lockNow, locked, unlocked } from './lock.js';
import { toCsv, toIcs, dueList } from './files.js';
import { liveCards, cardRows, cardSheet, cardForm, owedOnCards, dueEvents } from './cards.js';

setLang(document.documentElement.lang);
if (document.documentElement.dataset.locked) lockNow();

/* ---------- hide amounts ---------- */
function applyEye() {
  document.body.classList.toggle('hide', !!meta.hide);
  $('#eye').innerHTML = icon(meta.hide ? 'eyeOff' : 'eye');
  $('#eye').setAttribute('aria-pressed', String(!!meta.hide));
  $('#eye').setAttribute('aria-label', meta.hide ? T.showAmounts : T.hideAmounts);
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
  const onCards = owedOnCards() / 100;
  sum.debts = sum.owe;
  sum.owe += onCards;
  sum.net -= onCards;
  const m = monthly(state.items, t);
  renderMonth(money(sum.net));
  renderHome(t, sum, m);
  renderPlan(t);
  renderHold(t, sum);
  renderMore();
  nudgeBackup();
}

function evLabel(e) {
  if (e.card) return e.sure ? T.cardDue : T.cardDueAbout;
  if (e.principal) return T.evEnds;
  if (e.interest) return T.evInterest;
  if (e.item.kind === 'debt') return T.evPayment;
  return e.item.kind === 'income' ? T.evIncome : T.evCost;
}
function evRow(e) {
  const out = e.amount < 0;
  return `<li class="ev ${out ? 'out' : ''}" role="button" tabindex="0" data-open="${esc(e.item.id)}"><span class="day"><b>${e.date.getDate()}</b><span>${T.mon[e.date.getMonth()]}</span></span><span class="bar"></span><span class="w">${nm(e.name)}<small>${esc(evLabel(e))}${e.place ? ' · ' + nm(e.place) : ''}</small></span><span class="a ${out ? 'neg' : 'pos'}"><span class="amt num">${esc(signed(e.amount))}</span></span></li>`;
}
function dailyNote(list) {
  const d = list.filter((e) => e.daily);
  if (!d.length) return '';
  const days = new Set(d.map((e) => +e.date)).size || 1;
  const names = (f) => [...new Set(d.filter(f).map((e) => iso(nameOf(e.name))))].join(T.list);
  const inn = d.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0) / days;
  const out = -d.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0) / days;
  return [inn ? `${T.nIn(signed(inn))} (${names((e) => e.amount > 0)})` : '', out ? `${T.nOut(signed(-out))} (${names((e) => e.amount < 0)})` : ''].filter(Boolean).join(' · ');
}

function renderHome(t, sum, m) {
  const h = new Date().getHours();
  $('#hello').textContent = T.hello(h);
  $('#net').classList.toggle('long', fmt2.format(sum.net).length > 12);
  const net = [`<small>${T.cur}</small>`, `<span class="amt ${sum.net < 0 ? 'neg' : ''}">${esc(T.num(fmt2.format(sum.net)))}</span>`];
  $('#net').innerHTML = (lang === 'ar' ? net.reverse() : net).join('');
  const chg = [];
  if (sum.invested) chg.push(`<div><span class="${sum.gain >= 0 ? 'pos' : 'neg'}"><span class="tri ${sum.gain >= 0 ? 'up' : 'down'}"></span> <span class="amt">${esc(signed(sum.gain))}</span> (${pct((sum.gain / sum.invested) * 100)})</span><span class="mut">${T.onInvestments}</span></div>`);
  const left = m.inc + m.interest - m.cost;
  if (m.inc || m.interest || m.cost) chg.push(`<div><span class="${left >= 0 ? 'pos' : 'neg'}"><span class="amt">${esc(signed(left))}</span></span><span class="mut">${T.leftMonthly}</span></div>`);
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
  const cards = liveCards();
  const owe = sum.owe;
  const stat = (ico, title, has, v, sub, add) =>
    `<button class="stat" ${has ? 'data-go="hold"' : `data-add="${add}"`}><span class="ico">${icon(ico)}</span><span class="t">${title}</span><span class="v">${has ? amt(v) : `<span class="mut">${T.plusAdd}</span>`}</span><span class="s">${sub}</span></button>`;
  $('#stats').innerHTML = [
    stat('cd', T.cds, cds.length, cdSum, cds.length ? `<span class="pos"><span class="amt">${esc(signed(m.interest))}</span> ${T.perMonth}</span>` : `<span class="mut">${T.fewTaps}</span>`, 'cd'),
    stat('fund', T.funds, funds.length, fundSum, fundIn ? `<span class="${fundGain >= 0 ? 'pos' : 'neg'}"><span class="tri ${fundGain >= 0 ? 'up' : 'down'}"></span> ${pct((fundGain / fundIn) * 100)}</span>` : `<span class="mut">${T.livePrices}</span>`, 'fund'),
    stat('wallet', T.cash, accounts.length, cash, `<span class="mut">${accounts.length ? T.accounts(accounts.length) : T.bankOrWallet}</span>`, 'account'),
    stat('debt', T.youOwe, debts.length + cards.length, owe, debts.length + cards.length ? `<span class="neg">${T.toPay(debts.length + cards.length)}</span>` : `<span class="mut">${T.loans}</span>`, 'debt'),
  ].join('');
  draw();
  renderMonthDetail();
}

/* What is still to come: the plan without what already happened. */
const coming = (a, b) => events(state.items, a, b, today()).filter((e) => !isDone(L, e)).concat(dueEvents(ymd(b)).filter((e) => e.date >= a)).sort((x, y) => x.date - y.date || y.amount - x.amount);
function renderPlan(t) {
  const list = coming(t, addDays(t, horizon));
  const inSum = list.filter((e) => e.amount > 0).reduce((s, e) => s + e.amount, 0);
  const outSum = -list.filter((e) => e.amount < 0).reduce((s, e) => s + e.amount, 0);
  $('#planSum').innerHTML = `<div><span>${T.comingIn}</span><b class="pos">${amt(inSum)}</b></div><div><span>${T.goingOut}</span><b class="neg">${amt(outSum)}</b></div>`;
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
        return `<div class="month-h"><h3>${T.month[k % 12]} ${Math.floor(k / 12)}</h3><span>${inn ? `<span class="pos">${T.nIn(amt(inn))}</span>` : ''}${inn && out ? ' · ' : ''}${out ? `<span class="neg">${T.nOut(amt(out))}</span>` : ''}</span></div><ul class="events card" role="group" style="margin-top:6px;padding:4px 16px">${evs.map(evRow).join('')}</ul>`;
      }).join('')
    : `<p class="empty-line" style="margin-top:16px">${T.nothingPeriod}</p>`;
  const dn = dailyNote(list);
  $('#daily').textContent = dn ? T.dailyNote(dn) : '';
}

function itemSub(i, t) {
  if (i.kind === 'account') return T.bankAccount;
  if (i.kind === 'cd') {
    const r = cdRates(i);
    const e = parse(i.end);
    return `${ratesText(r.length > 1 ? r : [cdRateOn(i, t)])} · ${T.payoutIn[i.payout] || T.payoutIn.monthly}${e ? ' · ' + T.endsIn(`${T.mon[e.getMonth()]} ${e.getFullYear()}`) : ''}`;
  }
  if (i.kind === 'fund') {
    const f = fundPrice(i, prices);
    if (f && num(i.units)) return T.unitsAt(fmtU.format(num(i.units)), f.price, num(i.units), true);
    if (num(i.units) && num(i.price)) return T.unitsAt(fmtU.format(num(i.units)), num(i.price), num(i.units));
    return i.updated ? T.valueAsOf(dShort(parse(i.updated))) : T.valueEntered;
  }
  if (i.kind === 'debt') {
    const pay = events([i], t, addDays(t, 3650), t);
    const last = pay[pay.length - 1];
    return num(i.installment) ? `${money(num(i.installment))} ${T.freqIn[i.freq || 'monthly'] || ''}${last ? ' · ' + T.doneIn(`${T.mon[last.date.getMonth()]} ${last.date.getFullYear()}`) : ''}` : nameOf(i.place) || T.owed;
  }
  const nx = events([i], t, addDays(t, 400), t)[0];
  return `${T.freq[i.freq || 'monthly']}${i.freq === 'once' ? ' · ' + dText(i.start) : nx ? ' · ' + T.nextOn(dShort(nx.date)) : ''}${expired(i, t) ? ' · ' + T.done : ''}`;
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
    return `${amt(num(i.principal))}<small class="${ended ? 'mut' : 'pos'}">${ended ? T.ended : `<span class="amt">${esc(signed(per))}</span>${i.payout === 'daily' ? T.perDay : T.perMo}`}</small>`;
  }
  if (i.kind === 'account') return amt(num(i.balance));
  if (i.kind === 'debt') return `<span class="neg">${amt(num(i.amount))}</span>`;
  return `<span class="${i.kind === 'income' ? 'pos' : 'neg'}">${amt(num(i.amount))}</span>`;
}
const row = (i, t) => `<li class="row" role="button" tabindex="0" data-open="${esc(i.id)}">${avatar(i)}<span class="w">${nm(i.name)}<small>${esc(itemSub(i, t))}</small></span><span class="a">${itemRight(i, t)}</span></li>`;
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
    return `<div class="group"><div class="group-h"><h2 class="sec-t">${title}</h2>${list.length ? `<span class="${kind === 'income' ? 'pos' : 'neg'}">${amt(perMonth)} <span class="mut">${T.perMonth}</span></span>` : ''}</div><ul class="rows" role="group">${list.map((i) => row(i, t)).join('')}</ul>${addRow(kind, addLabel)}</div>`;
  };
  const owe = items('debt');
  $('#holdList').innerHTML =
    `<div class="group" style="margin-top:0"><div class="group-h"><h2 class="sec-t">${T.whatYouHave}</h2><span>${amt(sum.have)}</span></div>` +
    (groups.length
      ? groups.map(([p, list, tot]) => `<div class="place-h"><span>${nm(p)}</span><span>${amt(tot)}</span></div><ul class="rows" role="group">${list.map((i) => row(i, t)).join('')}</ul>`).join('')
      : `<p class="empty-line">${T.noAssets}</p>`) +
    `${addRow('cd', T.addCd)}${addRow('fund', T.addFund)}${addRow('account', T.addAccount)}</div>` +
    `<div class="group"><div class="group-h"><h2 class="sec-t">${T.cards}</h2>${liveCards().length ? `<span class="neg">${amt(sum.owe - sum.debts)}</span>` : ''}</div><ul class="rows" role="group">${cardRows()}</ul>${addRow('card', T.addCard)}</div>` +
    `<div class="group"><div class="group-h"><h2 class="sec-t">${T.loansTitle}</h2>${owe.length ? `<span class="neg">${amt(sum.debts)}</span>` : ''}</div><ul class="rows" role="group">${owe.map((i) => row(i, t)).join('')}</ul>${addRow('debt', T.addDebt)}</div>` +
    `<div class="group"><div class="group-h"><h2 class="sec-t">${T.goals}</h2>${goalTotal() ? `<span>${amt(goalTotal() / 100)}</span>` : ''}</div><ul class="wheres">${goalRows()}</ul>${addRow('goal', T.addGoal)}</div>` +
    flows('income', T.income, T.addIncome) +
    flows('cost', T.costs, T.addCost);
  const known = Object.keys(KNOWN_FUNDS).map((c) => prices && prices.funds && prices.funds[c]).filter(Boolean);
  const newest = known.map((p) => parse(p.date)).filter(Boolean).sort((a, b) => b - a)[0];
  const age = newest ? Math.round((t - newest) / 864e5) : null;
  $('#feedNote').innerHTML = known.length ? `${T.pricesLatest(dText(newest))}${age > 6 ? ` <span class="neg">${T.pricesOld(age)}</span>` : ''} <button class="link" data-action="refresh">${T.checkNow}</button>` : T.pricesOnline;
}

function renderMore() {
  const last = meta.lastBackup ? new Date(meta.lastBackup) : null;
  $('#lockSet').textContent = locked() ? T.lockRemove : T.lockSet;
  const days = last ? Math.floor((Date.now() - last) / 864e5) : null;
  $('#lastBackup').innerHTML = !state.items.length && !L.entries.size ? '' : !last ? `<span class="neg">${T.noBackup}</span> ${T.noBackupWhy}` : `${T.lastBackup(days)}${days > 30 ? ` <span class="neg">${T.timeForNew}</span>` : ''}`;
  $('#priceList').innerHTML = Object.entries(KNOWN_FUNDS).map(([code, f]) => {
    const p = prices && prices.funds && prices.funds[code];
    return `<li class="row" style="cursor:default"><span class="av" style="background:${FEED_COLOR[code]}">${code.slice(0, 3)}</span><span class="w">${esc(T.fundFull[code] || f.name)}<small>${p ? T.priceOf(dText(p.date)) : T.noPrice}</small></span><span class="a num">${p ? esc(p.price) : '–'}</span></li>`;
  }).join('');
}

/* ---------- chart: 12 months, tap a month for its payments ---------- */
const svg = $('#chart');
const ahead = () => ({ done: (e) => isDone(L, e), extra: dueEvents(ymd(addMonths(today(), 12))) });
function draw() {
  const W = svg.clientWidth;
  const H = svg.clientHeight;
  if (!W || !H) return;
  const months = forecast(state.items, today(), 12, ahead());
  const padT = 14;
  const padB = 24;
  const ih = H - padT - padB;
  const bw = W / 12;
  // In Arabic the year runs from right to left.
  const slot = (k) => (lang === 'ar' ? 11 - k : k) * bw;
  const maxBar = Math.max(1, ...months.map((m) => Math.max(m.inn, m.out)));
  const cMin = Math.min(0, ...months.map((m) => m.cash));
  const cMax = Math.max(1, ...months.map((m) => m.cash));
  const yb = (v) => padT + ih - (v / maxBar) * ih * 0.8;
  const yc = (v) => padT + ih - ((v - cMin) / (cMax - cMin || 1)) * ih;
  let s = `<line x1="0" x2="${W}" y1="${padT + ih}" y2="${padT + ih}" stroke="var(--line)"/>`;
  months.forEach((m, k) => {
    const x = slot(k);
    const w = Math.max(3, bw * 0.26);
    const on = k === selMonth;
    const op = on ? 1 : 0.55;
    if (on) s += `<rect x="${x + 2}" y="${padT - 6}" width="${bw - 4}" height="${ih + 6}" rx="10" fill="var(--card2)"/>`;
    s += `<rect x="${x + bw / 2 - w - 1}" y="${yb(m.inn)}" width="${w}" height="${padT + ih - yb(m.inn)}" rx="3" fill="var(--green)" opacity="${op}"/>`;
    s += `<rect x="${x + bw / 2 + 1}" y="${yb(m.out)}" width="${w}" height="${padT + ih - yb(m.out)}" rx="3" fill="var(--red)" opacity="${op}"/>`;
    s += `<text x="${x + bw / 2}" y="${H - 6}" text-anchor="middle" font-size="11" font-weight="${on ? 700 : 500}" fill="${on ? 'var(--ink)' : 'var(--mut)'}">${W > 420 ? T.mon[m.m] : T.monthInitial[m.m]}</text>`;
  });
  s += `<polyline points="${months.map((m, k) => `${slot(k) + bw / 2},${yc(m.cash)}`).join(' ')}" fill="none" stroke="var(--gold)" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
  s += `<circle cx="${slot(selMonth) + bw / 2}" cy="${yc(months[selMonth].cash)}" r="4.5" fill="var(--gold)" stroke="var(--card)" stroke-width="2"/>`;
  if (!months.some((m) => m.inn || m.out)) s += `<text x="${W / 2}" y="${padT + ih / 2}" text-anchor="middle" font-size="14" fill="var(--mut)">${T.chartEmpty}</text>`;
  months.forEach((m, k) => (s += `<rect class="hit" data-month="${k}" x="${slot(k)}" y="0" width="${bw}" height="${H}" fill="transparent"><title>${T.month[m.m]}</title></rect>`));
  svg.innerHTML = s;
}
new ResizeObserver(draw).observe($('#fig'));
function renderMonthDetail() {
  const t = today();
  const m = forecast(state.items, t, 12, ahead())[selMonth];
  const a = selMonth ? new Date(t.getFullYear(), t.getMonth() + selMonth, 1) : t;
  const b = new Date(t.getFullYear(), t.getMonth() + selMonth + 1, 0);
  const list = coming(a, b);
  const shown = list.filter((e) => !e.daily);
  const dn = dailyNote(list);
  $('#monthDetail').innerHTML = `<h3><span>${T.month[m.m]} ${m.y}${selMonth ? '' : T.fromToday}</span><span class="${m.inn - m.out >= 0 ? 'pos' : 'neg'}"><span class="amt num">${esc(signed(m.inn - m.out))}</span></span></h3>
    <div class="mut" style="font-size:14px">${T.inOutCash(amt(m.inn), amt(m.out), amt(m.cash))}</div>
    <ul class="events" role="group" style="margin-top:6px">${shown.slice(0, 8).map(evRow).join('')}</ul>${shown.length ? '' : `<p class="empty-line">${T.nothingMonth}</p>`}
    ${shown.length > 8 ? `<p class="note">${T.andMore(shown.length - 8)}</p>` : ''}${dn ? `<p class="note">${esc(T.everyDay(dn))}</p>` : ''}`;
}

/* ---------- tabs ---------- */
function go(tab) {
  for (const s of $$('main > section')) s.hidden = s.dataset.tab !== tab;
  for (const b of $$('.nav [data-go]')) {
    if (b.dataset.go === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  }
  $('#topName').hidden = tab === 'home';
  $('#topMonth').hidden = tab !== 'home';
  scrollTo({ top: 0 });
  if (tab === 'plan') draw();
}

/* ---------- add menu ---------- */
const ADD = [['card', 'card'], ['account', 'wallet'], ['cost', 'out'], ['income', 'in'], ['debt', 'debt'], ['goal', 'target'], ['cd', 'cd'], ['fund', 'fund']];
function addMenu() {
  openSheet(
    `${head(T.add)}<div class="tiles">${ADD.map(([k, ic]) => `<button class="tile" data-s="pick" data-k="${k}"><span class="av" style="background:var(--card2);color:var(--ink)">${icon(ic)}</span><b>${T.addMenu[k][0]}</b><small>${T.addMenu[k][1]}</small></button>`).join('')}</div>`,
    { close: closeSheet, pick: (el) => startAdd(el.dataset.k) },
  );
}
function startAdd(kind, preset) {
  if (kind === 'card') return cardForm();
  if (kind === 'goal') return goalForm();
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
const cdFromWizard = (w) => {
  const rates = String(w.rates || '').split(/[,;\s]+/).map(num).filter((x) => x > 0);
  const start = w.start || ymd(today());
  const months = w.months || 36;
  return {
    kind: 'cd',
    name: w.name || cdName(months),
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
  const end = parse(cd.end);
  const pays = events([cd], parse(cd.start), end, parse(cd.start)).filter((e) => e.interest);
  const total = pays.reduce((s, e) => s + e.amount, 0);
  const first = pays[0];
  const stepped = cdRates(cd).length > 1;
  let how;
  if (cd.payout === 'daily') how = T.howDaily(money(cdPayment(cd, parse(cd.start))));
  else if (cd.payout === 'maturity') how = T.howEnd(money(total));
  else how = T.howPaid(money(first ? first.amount : 0), PAYOUT[cd.payout] ? cd.payout : 'monthly', parse(cd.start).getDate(), stepped);
  return { text: T.cdSentence(how, dText(end), money(num(cd.principal))), total };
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
  const preview = (start) => {
    if (!num(w.principal) || !num(w.rate)) return '';
    const cd = cdFromWizard(w);
    const perMonth = cd.payout === 'daily' ? cdPayment(cd, parse(cd.start)) * 30.4 : (num(cd.principal) * cdRates(cd)[0]) / 100 / 12;
    return T.previewMonth(`<b class="pos">${esc(money(perMonth))}</b>`, start);
  };
  function draw() {
    let body = '';
    let foot = '';
    let focus = null;
    if (step === 0) {
      const first = BANKS.slice(0, 2).map((b) => b.name);
      const tiles = [...new Set([...first, ...ownBanks])];
      const rest = BANKS.map((b) => b.name).filter((n) => !tiles.includes(n));
      body = `<div><div class="q">${T.whichBank}</div><div class="sub">${T.whichBankSub}</div></div>
        <div class="tiles">${tiles.map((n) => `<button class="tile" data-s="bank" data-v="${esc(n)}" aria-pressed="${w.place === n}">${placeAvatar(n)}<b>${nm(n)}</b><small>${hasProducts(n) ? T.nCerts(CD_PRODUCTS.filter((p) => p.bank === n).length) : T.yourBank}</small></button>`).join('')}</div>
        <div class="chips">${rest.map((n) => `<button class="chip" data-s="bank" data-v="${esc(n)}">${nm(n)}</button>`).join('')}<button class="chip" data-s="otherBank">${T.otherBank}</button></div>
        <div class="fld" id="otherBank" hidden><input class="inp" id="bankName" placeholder="${T.bankName}" aria-label="${T.bankName}" autocomplete="off"><button class="btn pri" data-s="bankName">${T.next}</button></div>
        <div class="quick"><div class="sub">${T.orOneLine}</div><input class="inp" id="line" placeholder="${T.linePh}" aria-label="${T.orOneLine}" autocomplete="off" enterkeyhint="go"><div class="got" id="got"></div><button class="btn" data-s="line">${T.useThis}</button></div>`;
    } else if (step === 1) {
      const list = CD_PRODUCTS.filter((p) => p.bank === w.place);
      body = `<div><div class="q">${T.whichCert}</div><div class="sub">${esc(T.whichCertSub(nameOf(w.place)))}</div></div>
        <div class="list-pick">${list.map((p) => {
          const rs = Object.entries(p.rates).map(([k, r]) => `${T.num(r.join('/') + '%')} ${T.payoutIn[k]}`).join(' · ');
          return `<button class="pick" data-s="product" data-v="${p.id}" aria-pressed="${w.product === p.id}"><b>${lang === 'ar' ? esc(p.ar) : `${esc(p.name)}<span class="ar" dir="rtl" lang="ar">${esc(p.ar)}</span>`}</b><small>${T.years(p.years)} · ${esc(T.productType(p.type))} · ${esc(rs)}</small><span class="r">${T.num(Math.max(...Object.values(p.rates).flat()) + '%')}</span></button>`;
        }).join('')}<button class="pick" data-s="product" data-v=""><b>${T.otherCert}</b><small>${T.otherCertSub}</small><span class="r go">›</span></button></div>`;
    } else if (step === 2) {
      body = `<div><div class="q">${T.howMuch}</div><div class="sub">${[w.place, w.name || (productOf(w.product) || {}).name].filter(Boolean).map(nm).join(' · ')}</div></div>
        <div class="fld"><div class="amt-wrap"><input class="inp big" id="amount" inputmode="decimal" autocomplete="off" placeholder="0" value="${esc(w.principal || '')}" aria-label="${T.amountInEgp}"><span class="cur">${T.cur}</span></div>
        <div class="chips"><button class="chip" data-s="zeros">${T.zeros}</button>${[10000, 50000, 100000, 500000].map((n) => `<button class="chip" data-s="plus" data-v="${n}">${T.plusK(n)}</button>`).join('')}<button class="chip" data-s="clear">${T.clear}</button></div>
        <div class="echo" id="echo"></div></div>`;
      foot = `<button class="btn pri" data-s="next" id="nextBtn">${T.next}</button>`;
      focus = '#amount';
    } else if (step === 3) {
      const rs = String(w.rates || '').split(/[,;\s]+/).filter(Boolean);
      const stepped = rs.length > 1;
      body = `<div><div class="q">${T.interest}</div><div class="sub">${productOf(w.product) ? esc(T.filledFrom(nameOf(productOf(w.product).name))) : T.yearlyRateSub}</div></div>
        <div class="fld"><div class="lab">${T.paid}</div><div class="chips">${payoutsOf(w).map((k) => `<button class="chip" data-s="payout" data-v="${k}" aria-pressed="${w.payout === k}">${T.payout[k]}</button>`).join('')}</div></div>
        ${stepped
          ? `<div class="fld"><div class="lab">${T.rateEachYear}</div><div class="three">${rs.map((r, k) => `<input class="inp rate" inputmode="decimal" value="${esc(r)}" aria-label="${T.yearRate(k + 1)}" placeholder="${T.yearN(k + 1)}">`).join('')}</div><button class="link" data-s="flat" style="justify-self:start">${T.sameRate}</button></div>`
          : `<div class="fld"><div class="lab">${T.yearlyRatePct}</div><input class="inp rate big" id="rate" inputmode="decimal" value="${esc(w.rate || '')}" placeholder="0" aria-label="${T.yearlyRate}"><button class="link" data-s="stepped" style="justify-self:start">${T.rateChanges}</button></div>`}
        <div class="echo" id="echo"></div>`;
      foot = `<button class="btn pri" data-s="next" id="nextBtn">${T.next}</button>`;
      if (!num(w.rate)) focus = '.rate';
    } else if (step === 4) {
      const end = w.end || ymd(addMonths(parse(w.start) || today(), w.months || 36));
      const earlier = [1, 2, 3].map((k) => ymd(addMonths(today(), -k)));
      body = `<div><div class="q">${T.whenBought}</div><div class="sub">${T.whenBoughtSub}</div></div>
        <div class="chips"><button class="chip" data-s="start" data-v="${ymd(today())}" aria-pressed="${w.start === ymd(today())}">${T.today}</button>${earlier.map((d) => `<button class="chip" data-s="start" data-v="${d}" aria-pressed="${w.start === d}">${dShort(parse(d))}</button>`).join('')}</div>
        <div class="fld"><label for="start">${T.orPickDate}</label><input class="inp" type="date" id="start" value="${esc(w.start)}"></div>
        <div class="fld"><div class="lab">${T.howLong}</div><div class="chips">${TERMS.map((x) => `<button class="chip" data-s="term" data-v="${x.months}" aria-pressed="${!w.end && w.months === x.months}">${T.term(x.months)}</button>`).join('')}</div></div>
        <div class="echo">${T.endsOn} <b>${dText(end)}</b></div>`;
      foot = `<button class="btn pri" data-s="next">${T.next}</button>`;
    } else {
      const cd = cdFromWizard(w);
      const { text, total } = cdSentence(cd);
      const r = cdRates(cd);
      body = `<div class="q">${T.looksRight}</div>
        <div class="review"><div class="sub">${nm(cd.place)} · ${nm(cd.name)}</div><div class="big num">${esc(money(num(cd.principal)))} <span class="mut" style="font-size:16px">${T.cur}</span></div><p>${esc(text)}</p>
        <dl class="kv"><dt>${T.rate}</dt><dd><button class="link" data-s="to" data-v="3">${ratesText(r)} ${T.aYear}</button></dd>
        <dt>${T.paid}</dt><dd><button class="link" data-s="to" data-v="3">${esc(T.payout[cd.payout])}</button></dd>
        <dt>${T.bought}</dt><dd><button class="link" data-s="to" data-v="4">${dText(cd.start)}</button></dd>
        <dt>${T.ends}</dt><dd><button class="link" data-s="to" data-v="4">${dText(cd.end)}</button></dd>
        <dt>${T.amount}</dt><dd><button class="link" data-s="to" data-v="2">${esc(money(num(cd.principal)))}</button></dd>
        <dt>${T.interestTotal}</dt><dd class="pos">${esc(money(total))}</dd></dl></div>`;
      foot = `<button class="btn pri" data-s="save" id="saveCd">${T.saveCd}</button><button class="btn" data-s="saveMore">${T.saveMore}</button>`;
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
        echo.innerHTML = v ? `${esc(T.withCur(fmt0.format(v)))}${preview() ? ' · ' + preview() : ''}` : T.typeAmount;
      };
      inp.addEventListener('input', upd);
      inp.addEventListener('keydown', (e) => e.key === 'Enter' && num(w.principal) && next());
      upd();
    } else if (step === 3) {
      const upd = () => {
        const vals = $$('.rate', sheet).map((x) => digits(x.value).replace(',', '.').trim());
        w.rate = vals[0];
        w.rates = vals.length > 1 ? vals.join(', ') : '';
        const ok = vals.every((v) => num(v) > 0 && num(v) < 100);
        $('#nextBtn', sheet).disabled = !ok;
        echo.innerHTML = ok ? preview(true) : T.rateHint;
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
        const bits = [p.place && nameOf(p.place), p.name && nameOf(p.name), p.principal && T.withCur(money(num(p.principal))), p.rates ? T.num(p.rates.replace(/, /g, '/') + '%') : p.rate && T.num(p.rate + '%'), p.payout && T.payout[p.payout], p.months && T.term(p.months), p.start && T.from(dText(p.start))].filter(Boolean);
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
    toast(T.savedName(iso(nameOf(cd.name))), () => {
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
      if (!Object.keys(p).length) return toast(T.lineHint);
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
// The value attributes of a field that holds a saved name: it shows the name in the current language,
// and typed() gives back the saved one unless the user changed it. So saving an entry in Arabic
// never rewrites its English names.
const shownAs = (raw) => `value="${esc(nameOf(raw))}" data-shown="${esc(nameOf(raw))}" data-raw="${esc(raw ?? '')}"`;
const typed = (el) => ('raw' in el.dataset && el.value === el.dataset.shown ? el.dataset.raw : el.value);
const chipsField = (name, label, opts, val, { other } = {}) => {
  const known = opts.some((o) => o.v === val);
  return `<div class="fld"><div class="lab">${label}</div><input type="hidden" data-name="${name}" value="${esc(val ?? '')}"><div class="chips">${opts.map((o) => `<button type="button" class="chip" data-s="chip" data-f="${name}" data-v="${esc(o.v)}" aria-pressed="${o.v === val}">${esc(o.l)}</button>`).join('')}${other ? `<button type="button" class="chip" data-s="chipOther" data-f="${name}" aria-pressed="${!!val && !known}">${esc(other)}</button>` : ''}</div>${other ? `<input class="inp" data-other="${name}" aria-label="${esc(other)}" ${shownAs(val && !known ? val : '')} placeholder="${esc(other)}" ${val && !known ? '' : 'hidden'} autocomplete="off">` : ''}</div>`;
};
const amountField = (name, label, val, big = true) => `<div class="fld"><label for="f-${name}">${label}</label><div class="amt-wrap"><input class="inp ${big ? 'big' : ''}" id="f-${name}" data-name="${name}" data-amount inputmode="decimal" autocomplete="off" value="${esc(val ?? '')}" placeholder="0"><span class="cur">${T.cur}</span></div><div class="echo" data-echo="${name}"></div></div>`;
const textField = (name, label, val, ph = '') => `<div class="fld"><label for="f-${name}">${label}</label><input class="inp" id="f-${name}" data-name="${name}" ${shownAs(val)} placeholder="${esc(ph)}" autocomplete="off"></div>`;
const numField = (name, label, val, ph = '') => `<div class="fld"><label for="f-${name}">${label}</label><input class="inp" id="f-${name}" data-name="${name}" inputmode="decimal" value="${esc(val ?? '')}" placeholder="${esc(ph)}" autocomplete="off"></div>`;
const dateField = (name, label, val, extra = []) =>
  `<div class="fld"><label for="f-${name}">${label}</label><div class="chips">${[[T.today, ymd(today())], ...extra].map(([l, v]) => `<button type="button" class="chip" data-s="date" data-f="${name}" data-v="${v}" aria-pressed="${val === v}">${l}</button>`).join('')}</div><input class="inp" type="date" id="f-${name}" data-name="${name}" value="${esc(val ?? '')}"></div>`;
const freqOpts = (keys) => keys.map((k) => ({ v: k, l: T.freq[k] }));
const placeOpts = (kind) => {
  const used = state.items.filter((i) => (kind === 'fund' ? i.kind === 'fund' : kind === 'debt' ? i.kind === 'debt' : ['account', 'cd'].includes(i.kind))).map((i) => i.place).filter(Boolean);
  const base = kind === 'fund' ? ['Thndr', 'Telda'] : kind === 'debt' ? [] : kind === 'cd' ? ['NBE', 'Banque Misr'] : ['NBE', 'Banque Misr', 'Thndr', 'Telda'];
  return [...new Set([...base, ...used])].map((p) => ({ v: p, l: nameOf(p) }));
};
const KNOWN_LABEL = STRINGS.en.funds4; // saved as the fund's name

function itemForm(kind, item, preset = {}) {
  const t = today();
  const v = { ...(item || { start: ymd(t), updated: ymd(t), freq: 'monthly' }), ...preset };
  let fields = '';
  if (kind === 'account') {
    fields = chipsField('place', T.bankOrApp, placeOpts('account'), v.place, { other: T.other }) +
      chipsField('name', T.account, ['Current account', 'Savings account', 'Payroll account', 'Wallet', 'Cash'].map((x) => ({ v: x, l: nameOf(x) })), v.name || 'Current account', { other: T.otherName }) +
      amountField('balance', T.balanceNow, v.balance);
  } else if (kind === 'fund') {
    fields = `<div class="fld"><div class="lab">${T.whichFund}</div><input type="hidden" data-name="feed" value="${esc(v.feed || '')}"><input class="inp search" id="fundSearch" placeholder="${T.searchFund}" aria-label="${T.searchFund}" autocomplete="off"><div class="list-pick" id="fundList"></div></div>` +
      textField('name', T.name, v.name, T.fundNamePh) +
      chipsField('place', T.heldIn, placeOpts('fund'), v.place, { other: T.other }) +
      numField('units', T.unitsHeld, v.units, T.unitsPh) +
      '<div class="echo" id="fundEcho"></div>' +
      amountField('invested', T.putIn, v.invested, false) +
      `<details class="more"${!v.feed && (v.value || v.price) ? ' open' : ''}><summary>${T.noLivePrice}</summary>${amountField('value', T.valueNow, v.value, false)}${numField('price', T.orUnitPrice, v.price)}${dateField('updated', T.asOf, v.updated)}</details>`;
  } else if (kind === 'income' || kind === 'cost') {
    const names = (kind === 'income' ? INCOME_NAMES : COST_NAMES).map((x) => ({ v: x, l: nameOf(x) }));
    const day25 = ymd(new Date(t.getFullYear(), t.getMonth() + (t.getDate() > 25 ? 1 : 0), 25));
    fields = chipsField('name', kind === 'income' ? T.what : T.whatFor, names, v.name, { other: T.somethingElse }) +
      amountField('amount', T.amount, v.amount) +
      chipsField('freq', T.howOften, freqOpts(['once', 'daily', 'weekly', 'monthly', 'quarterly', 'yearly']), v.freq || 'monthly') +
      dateField('start', T.firstDate, v.start, [[T.firstNext, ymd(new Date(t.getFullYear(), t.getMonth() + 1, 1))], [T.on25, day25]]) +
      `<details class="more"${v.end ? ' open' : ''}><summary>${T.stops}</summary>${dateField('end', T.until, v.end)}</details>`;
  } else if (kind === 'debt') {
    fields = textField('name', T.what, v.name, T.debtPh) +
      chipsField('place', T.toWhom, placeOpts('debt'), v.place, { other: T.someone }) +
      amountField('amount', T.stillOwed, v.amount) +
      amountField('installment', T.eachPayment, v.installment, false) +
      chipsField('freq', T.howOften, freqOpts(['weekly', 'monthly', 'quarterly', 'yearly']), v.freq || 'monthly') +
      dateField('next', T.nextPayment, v.next);
  } else if (kind === 'cd') {
    fields = chipsField('place', T.bank, placeOpts('cd'), v.place, { other: T.otherBank }) +
      textField('name', T.name, v.name) +
      amountField('principal', T.amount, v.principal) +
      chipsField('payout', T.interestPaid, Object.keys(PAYOUT).map((k) => ({ v: k, l: T.payout[k] })), v.payout || 'monthly') +
      textField('rates', T.ratesField, v.rates || v.rate) +
      dateField('start', T.boughtOn, v.start) +
      dateField('end', T.endsOnField, v.end, [12, 36, 60].map((mo) => [T.term(mo), ymd(addMonths(parse(v.start) || t, mo))]));
  }
  const title = T.formTitle(kind, !!item);
  openSheet(`${head(title)}${fields}<p class="err" id="ferr" role="alert"></p><div class="foot"><button class="btn pri" data-s="save">${item ? T.save : T.add}</button></div>`, {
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
      $(`[data-name="${f}"]`, sheet).value = typed(o);
    },
    date: (el) => {
      $(`[data-name="${el.dataset.f}"]`, sheet).value = el.dataset.v;
      $$(`[data-s="date"][data-f="${el.dataset.f}"]`, sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    },
    pickFund: (el) => {
      $('[data-name="feed"]', sheet).value = el.dataset.v;
      const nameInp = $('[data-name="name"]', sheet);
      if (!nameInp.value || nameInp.dataset.auto) {
        nameInp.dataset.raw = el.dataset.label;
        nameInp.value = nameInp.dataset.shown = nameOf(el.dataset.label);
        nameInp.dataset.auto = '1';
      }
      if (el.dataset.v) $('[data-name="units"]', sheet).focus();
      drawFunds();
      fundEcho();
    },
    save: () => submit(),
  });
  $$('[data-other]', sheet).forEach((o) => o.addEventListener('input', () => ($(`[data-name="${o.dataset.other}"]`, sheet).value = typed(o))));
  $$('[data-name="name"]', sheet).forEach((n) => n.addEventListener('input', () => delete n.dataset.auto));
  $$('[data-amount]', sheet).forEach((inp) => {
    const upd = () => {
      const n = parseAmount(inp.value);
      $(`[data-echo="${inp.dataset.name}"]`, sheet).textContent = inp.value && n !== null && String(n) !== inp.value.replace(/,/g, '') ? `= ${T.withCur(fmt2.format(n))}` : '';
    };
    inp.addEventListener('input', upd);
    upd();
  });
  const fundEcho = () => {
    const e = $('#fundEcho', sheet);
    if (!e) return;
    const f = fundPrice({ feed: $('[data-name="feed"]', sheet).value }, prices);
    const u = num(digits($('[data-name="units"]', sheet).value));
    e.innerHTML = f ? (u ? T.worthAt(esc(money(u * num(f.price))), f.price, dText(f.date)) : T.priceOn(f.price, dText(f.date))) : '';
  };
  const drawFunds = () => {
    const list = $('#fundList', sheet);
    if (!list) return;
    const q = fold($('#fundSearch', sheet).value);
    const cur = $('[data-name="feed"]', sheet).value;
    const { known, all } = fundChoices(prices);
    let opts = known.map((c) => ({ ...c, label: KNOWN_LABEL[c.value] || c.label, sub: T.fundFull[c.value] || c.label }));
    if (q) opts = opts.concat(all.map((c) => ({ ...c, sub: c.cur && c.cur !== 'EGP' ? c.cur : 'snduk.com' }))).filter((c) => fold(`${c.label} ${nameOf(c.label)} ${c.sub} ${c.value}`).includes(q)).slice(0, 30);
    list.innerHTML = opts.map((c) => `<button type="button" class="pick" data-s="pickFund" data-v="${esc(c.value)}" data-label="${esc(c.label)}" aria-pressed="${c.value === cur}"><b dir="auto">${esc(nameOf(c.label))}</b><small>${esc(c.sub || '')}${c.date ? ' · ' + dShort(parse(c.date)) : ''}</small><span class="r">${c.price ? esc(c.price) : '–'}</span></button>`).join('') +
      (q ? '' : `<div class="sub">${T.searchMore}</div>`) +
      `<button type="button" class="pick" data-s="pickFund" data-v="" data-label="" aria-pressed="${!cur}"><b>${T.noLive}</b><small>${T.noLiveSub}</small><span class="r go">›</span></button>`;
  };
  if (kind === 'fund') {
    $('#fundSearch', sheet).addEventListener('input', drawFunds);
    $('[data-name="units"]', sheet).addEventListener('input', fundEcho);
    drawFunds();
    fundEcho();
  }
  function submit() {
    const vals = {};
    for (const el of $$('[data-name]', sheet)) vals[el.dataset.name] = el.inputMode === 'decimal' ? digits(el.value).trim() : typed(el).trim();
    for (const el of $$('[data-amount]', sheet)) {
      if (!el.value.trim()) continue;
      const n = parseAmount(el.value);
      if (n === null) return ($('#ferr', sheet).textContent = T.amountsOnly);
      vals[el.dataset.name] = String(n);
    }
    if (kind === 'cd') {
      const rs = digits(vals.rates).split(/[,;\s]+/).map(num).filter((x) => x > 0);
      vals.rate = rs.length ? String(rs[0]) : '';
      vals.rates = rs.length > 1 ? rs.join(', ') : '';
    }
    if (kind === 'account' && !vals.name) vals.name = 'Current account';
    if (kind === 'cd' && !vals.name) vals.name = 'CD';
    const need = { account: ['place', 'balance'], fund: ['name'], income: ['name', 'amount', 'start'], cost: ['name', 'amount', 'start'], debt: ['name', 'amount'], cd: ['principal', 'rate', 'start', 'end'] }[kind];
    const miss = need.filter((k) => !vals[k]);
    if (miss.length) return ($('#ferr', sheet).textContent = T.fillIn(miss.map((k) => T.need[k === 'place' && kind === 'account' ? 'placeAccount' : k])));
    if (kind === 'cd' && parse(vals.end) <= parse(vals.start)) return ($('#ferr', sheet).textContent = T.endAfter);
    if (kind === 'fund' && !vals.feed && !num(vals.value) && !(num(vals.units) && num(vals.price))) return ($('#ferr', sheet).textContent = T.pickFund);
    if (item) Object.assign(item, vals);
    else state.items.push({ id: uid(), kind, ...vals });
    changed();
    buzz();
    closeSheet();
    toast(item ? T.saved : T.addedName(iso(nameOf(vals.name) || T.kind[kind])));
  }
}

/* ---------- one item's details, with quick actions ---------- */
function openDetail(id) {
  if (L.cards.some((c) => c.id === id)) return cardSheet(id);
  const i = byId(id);
  if (!i) return;
  const t = today();
  const kv = [];
  let big = '';
  let quick = '';
  let after = '';
  const quickField = (label, field, val) => `<div class="fld"><label for="quickVal">${label}</label><div class="two"><input class="inp" id="quickVal" inputmode="decimal" value="${esc(val)}"><button class="btn pri" data-s="quick" data-f="${field}">${T.update}</button></div></div>`;
  if (i.kind === 'cd') {
    const r = cdRates(i);
    const fut = events([i], t, parse(i.end) || t, t);
    const left = fut.filter((e) => e.interest).reduce((s, e) => s + e.amount, 0);
    const nx = fut.find((e) => e.interest && !e.daily);
    big = money(num(i.principal));
    kv.push([T.bank, nameOf(i.place)], [T.rate, `${ratesText(r)} ${T.aYear}`], [T.paid, T.payout[i.payout || 'monthly']]);
    if (i.payout === 'daily') kv.push([T.eachDay, money(cdPayment(i, t))]);
    else if (nx) kv.push([T.nextInterest, T.onDate(money(nx.amount), dText(nx.date))]);
    kv.push([T.bought, dText(i.start)], [T.ends, dText(i.end)], [T.interestLeft, money(left)]);
  } else if (i.kind === 'fund') {
    const f = fundPrice(i, prices);
    const v = value(i, prices);
    big = money(v);
    if (num(i.units)) kv.push([T.units, fmtU.format(num(i.units))]);
    if (f) kv.push([T.price, `${f.price} (${dText(f.date)})`]);
    if (num(i.invested)) kv.push([T.put, money(num(i.invested))], [T.gain, `${signed(v - num(i.invested))} (${pct(((v - num(i.invested)) / num(i.invested)) * 100)})`]);
    if (!f && i.updated) kv.push([T.valueDate, dText(i.updated)]);
    quick = f ? quickField(T.unitsNow, 'units', i.units || '') : quickField(T.valueNowCur, 'value', String(Math.round(v * 100) / 100));
  } else if (i.kind === 'account') {
    big = money(num(i.balance));
    kv.push([T.bankOrApp, nameOf(i.place)]);
    quick = quickField(T.balanceNowCur, 'balance', i.balance) + `<p class="note" style="margin:0">${T.balanceFollows}</p><div class="two"><button class="btn" data-s="moveIt">${T.moveMoney}</button><button class="btn" data-s="spendIt">${T.addExpense}</button></div>`;
    const seen = allEntries(L).filter((e) => (e.acct === id || e.to === id) && !e.first).slice(0, 40);
    if (seen.length) after = `<div>${byDay(seen.map((e) => ({ e })))}</div>`;
  } else if (i.kind === 'debt') {
    const pays = events([i], t, addDays(t, 3650), t);
    big = money(num(i.amount));
    kv.push([T.to, nameOf(i.place)], [T.eachPay, num(i.installment) ? `${money(num(i.installment))}${T.list}${T.freqIn[i.freq || 'monthly']}` : '']);
    if (pays.length) kv.push([T.nextPayment, dText(pays[0].date)], [T.paidOff, dText(pays[pays.length - 1].date)]);
    quick = quickField(T.stillOwedCur, 'amount', i.amount);
  } else {
    const nx = events([i], t, addDays(t, 400), t)[0];
    big = money(num(i.amount));
    kv.push([T.howOften, T.freq[i.freq || 'monthly']]);
    if (nx) kv.push([T.nextShort, dText(nx.date)]);
    if (i.end) kv.push([T.until, dText(i.end)]);
  }
  if (i.note) kv.push([T.note, i.note]);
  openSheet(
    `${head(T.kind[i.kind])}<div class="detail-top">${avatar(i)}<div class="sub">${i.place ? nm(i.place) : esc(T.kind[i.kind])}</div><h2 style="font-size:20px">${nm(i.name)}</h2><div class="big num ${i.kind === 'debt' || i.kind === 'cost' ? 'neg' : ''}"><span class="amt">${esc(big)}</span> <span class="mut" style="font-size:15px">${T.cur}</span></div></div>
    <dl class="kv card" style="margin:0">${kv.filter(([, x]) => x).map(([k, x]) => `<dt>${esc(k)}</dt><dd><bdi>${esc(x)}</bdi></dd>`).join('')}</dl>${quick}
    <div class="btns"><button class="btn" data-s="edit">${T.edit}</button>${i.kind === 'cd' ? `<button class="btn" data-s="again">${T.again}</button>` : ''}<button class="btn dan" data-s="del">${T.del}</button></div>${after}`,
    {
      close: closeSheet,
      moveIt: () => quickAdd({ t: 'move', acct: id }),
      spendIt: () => quickAdd({ acct: id }),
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
        toast(T.deletedName(iso(nameOf(i.name))), () => {
          state.items.splice(k, 0, i);
          changed();
        });
      },
      quick: (el) => {
        const raw = $('#quickVal', sheet).value;
        const n = el.dataset.f === 'units' ? (Number.isFinite(parseFloat(digits(raw))) ? num(digits(raw)) : null) : parseAmount(raw);
        if (n === null || n < 0) return toast(T.numbersOnly);
        const had = i.kind === 'account' ? balanceNow(L, id, now()) : null;
        i[el.dataset.f] = String(n);
        if (el.dataset.f === 'value') i.updated = ymd(today());
        changed();
        buzz();
        closeSheet();
        // Less than the entries say: often money that was spent and not written down.
        const gone = had === null ? 0 : had - toP(n);
        if (gone > 0) {
          const fix = allEntries(L).find((e) => e.t === 'fix' && e.acct === id);
          toast(T.lessThere(pm(gone)), () => {
            const { undo } = commit({ del: [fix.id], put: [entry({ t: 'out', acct: id, amount: gone, cat: 'other', note: '' })] });
            toast(T.countedSpent(pm(gone)), undo);
          }, T.countSpent, 12000);
        } else toast(T.updated);
      },
    },
  );
}

/* ---------- taps on the page ---------- */
document.addEventListener('click', (e) => {
  if (sheet.contains(e.target) && !e.target.closest('[data-entry]')) return;
  const el = e.target.closest('[data-go],[data-add],[data-open],[data-action],[data-days],[data-show],[data-month],[data-entry],[data-did],[data-tick],[data-cat],[data-goal]');
  if (!el) return;
  if (el.dataset.go) go(el.dataset.go);
  else if (el.dataset.add) startAdd(el.dataset.add);
  else if (el.dataset.open) openDetail(el.dataset.open);
  else if (el.dataset.entry) entrySheet(el.dataset.entry);
  else if (el.dataset.did) didOne(el.dataset.did);
  else if (el.dataset.tick) tickSheet(el.dataset.tick);
  else if (el.dataset.cat) catSheet(el.dataset.cat);
  else if (el.dataset.goal) goalSheet(el.dataset.goal);
  else if (el.dataset.action === 'find') searchSheet();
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
  } else if (el.dataset.action === 'quick') quickAdd();
  else if (el.dataset.action === 'add-menu') addMenu();
  else if (el.dataset.action === 'did-all') didAll();
  else if (el.dataset.action === 'rest') {
    setMeta({ rested: Date.now() });
    nudgeBackup();
  }
  else if (el.dataset.action === 'all-cats') toggleCats();
  else if (el.dataset.action === 'limits') limitsSheet();
  else if (el.dataset.action === 'open-file') $('#fileIn').click();
  else if (el.dataset.action === 'refresh') loadPrices(true);
});

// Rows open with the keyboard too.
document.addEventListener('keydown', (e) => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('li[data-open]')) {
    e.preventDefault();
    e.target.click();
  }
});

/* ---------- backup ---------- */
const backupName = (ext) => `money-backup-${ymd(today())}.${ext}`;
const backupPassword = () => $('#backupPw').value;
// The backup as saved: encrypted when a password is typed in, plain otherwise.
async function backupPayload() {
  const pw = backupPassword();
  if (!pw) return backupText();
  if (pw.length < MIN_PASSWORD) throw Object.assign(new Error(T.shortPw(MIN_PASSWORD)), { short: true });
  return protect(backupText(), pw);
}
// Reads a backup (plain or protected) and restores it.
async function openBackup(text, how) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    return toast(T.notBackup[how]);
  }
  if (isProtected(data)) {
    if (!backupPassword()) {
      $('#backupPw').focus();
      return toast(T.isProtected);
    }
    try {
      data = JSON.parse(await unprotect(data, backupPassword()));
    } catch {
      return toast(T.wrongPw);
    }
  }
  return restore(data, how);
}
const backedUp = () => {
  setMeta({ lastBackup: new Date().toISOString() });
  renderMore();
};
async function restore(data, how) {
  let r;
  try {
    r = await restoreBackup(data);
  } catch {
    return toast(T.notBackup[how]);
  }
  go('home');
  toast([r.entries === null ? T.restored(r.items) : T.restoredAll(r.items, r.entries), r.bad ? T.restoredBad(r.bad) : '', r.kept ? T.restoredKept : ''].filter(Boolean).join(' '), r.undo);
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
  toast(backupPassword() ? T.savedLocked : T.savedPlain);
});
// Android's share sheet takes text files, not .json: send the same backup as .txt.
const shareable = () => new File([backupText()], backupName('txt'), { type: 'text/plain' });
if (navigator.canShare && navigator.canShare({ files: [shareable()] })) $('#shareFile').hidden = false;
$('#shareFile').addEventListener('click', async () => {
  try {
    const payload = await backupPayload();
    await navigator.share({
      files: [new File([payload], backupName('txt'), { type: 'text/plain' })],
      title: T.shareTitle,
    });
    backedUp();
  } catch (err) {
    if (err && err.name !== 'AbortError') toast(err.short ? err.message : T.shareFailed);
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
    toast(T.copied);
  } catch {
    $('#box').select();
    toast(T.copyByHand);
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
    setPrices(p);
    render();
    if (manual) toast(T.pricesOk);
  } catch {
    if (manual) toast(navigator.onLine ? T.pricesFail : T.pricesOffline);
  }
}
$('#refresh').addEventListener('click', () => loadPrices(true));
addEventListener('online', () => loadPrices(false));

/* ---------- files, the code, and a word about backups ---------- */
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
$('#csv').addEventListener('click', () => {
  if (!allEntries(L).length) return toast(T.noSpending);
  const goalName = (id) => L.goals.find((g) => g.id === id)?.name || T.savings;
  download(`money-${now()}.csv`, toCsv(L, { heads: T.csvHeads, kinds: { out: T.expense, back: T.refund, in: T.incomeOne, move: T.move, fix: T.balanceSet, goal: T.putAside, ungoal: T.takenBack }, catName, placeName, goalName, noteOf: nameOf }), 'text/csv');
  toast(T.csvDone);
});
$('#ics').addEventListener('click', () => {
  const list = dueList(L, state.items, now());
  if (!list.length) return toast(T.noDues);
  const amounts = $('#icsAmounts').checked;
  const word = { card: T.payName, debt: (n) => n, cost: (n) => n, cd: (n) => `${n}: ${T.evEnds}` };
  download('money-due-dates.ics', toIcs(list, { name: T.appName, stamp: new Date().toISOString().replace(/[-:]|\.\d+/g, ''), title: (e) => word[e.kind](nameOf(e.name)) + (amounts && e.amount ? ` ${T.withCur(pm(e.amount))}` : '') }), 'text/calendar');
  toast(T.icsDone(list.length));
});
$('#lockSet').addEventListener('click', () => lockSheet(renderMore));
/* Gently: a line at the end of the month when much was entered since the last backup. A week's rest after "Not now". */
function nudgeBackup() {
  const since = +new Date(meta.lastBackup || 0);
  const fresh = allEntries(L).filter((e) => e.at > since && !e.first).length;
  const days = (Date.now() - since) / 864e5;
  const due = (fresh >= 10 && days > 30) || fresh >= 100;
  $('#moBackup').hidden = !due || Date.now() - (meta.rested || 0) < 7 * 864e5;
  $('#moBackup').innerHTML = due ? `${T.backupNudge(fresh)} <button class="link" data-go="more">${T.saveFile}</button><button class="link" data-action="rest">${T.notNow}</button>` : '';
}
navigator.storage?.persisted?.().then((kept) => ($('#keptNote').textContent = !ledgerKept ? T.notKept : kept ? T.keptYes : T.keptNo)).catch(() => {});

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
    const offer = () => reg.waiting && navigator.serviceWorker.controller && toast(T.newVersion, () => reg.waiting && reg.waiting.postMessage('skip-waiting'), T.update, 0);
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

/* ---------- look and language (js/look.js decides, before the first paint) ---------- */
function applyLook() {
  setLang(document.documentElement.lang);
  document.title = T.appName;
  $$('[data-t]').forEach((el) => (el.textContent = T[el.dataset.t]));
  $$('[data-t-label]').forEach((el) => el.setAttribute('aria-label', T[el.dataset.tLabel]));
  $$('[data-t-ph]').forEach((el) => (el.placeholder = T[el.dataset.tPh]));
  const { theme, lang: chosen } = window.look.choice;
  $$('[data-theme-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.themeSet === theme)));
  $$('[data-lang-set]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.langSet === chosen)));
  applyEye();
  render();
  document.documentElement.classList.add('ready');
}
$('#lookCard').addEventListener('click', (e) => {
  const b = e.target.closest('[data-theme-set],[data-lang-set]');
  if (!b) return;
  window.look.set(b.dataset.themeSet ? { theme: b.dataset.themeSet } : { lang: b.dataset.langSet });
  applyLook();
});
addEventListener('lookchange', applyLook);

/* ---------- start ---------- */
wireAdd({ openAddMenu: addMenu, openForm: startAdd });
wireMonth({ openPlan: openDetail, goTab: go });
onMonth(render);
onRender(render);
startMonth();
applyLook();
await start();
loadPrices(false);
await unlocked();
// Home-screen shortcuts open the app with ?add=expense, ?add=cd, ?add=cost or ?add=income. A message shared
// to the app is kept by the service worker until the app opens with ?shared=1.
const want = new URLSearchParams(location.search).get('add');
if (want === 'expense' || (want && KIND[want])) {
  history.replaceState(null, '', location.pathname);
  if (want === 'expense') quickAdd();
  else startAdd(want);
}
if (new URLSearchParams(location.search).has('shared')) {
  history.replaceState(null, '', location.pathname);
  const box = await caches.open('share-inbox');
  const got = await box.match('text');
  await box.delete('text');
  const text = got ? await got.text() : '';
  if (text.trim()) text.length > 45 ? fromMessage(text) : lineSheet(text);
}
