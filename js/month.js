// The month: how much can still be spent, drawn as one line from what came in down to what will be left.
// Behind today the line is what happened, ahead of it what is planned.
import { ymd, parse, addDays, addMonths } from './model.js';
import { cardDues, suggest, limitsFor, monthView, monthOf, addKey, daysIn, dayIn, spentByDay, spentIn, monthEntries, factOf } from './ledger.js';
import { $, $$, esc, icon, nm, buzz, sheet, openSheet, closeSheet, head, toast, pm, psum, pamt, psigned, dayName, dText, dShort, today, fmt0 } from './ui.js';
import { L, state, byId, commit, now, entry, tick } from './data.js';
import { catName, catBadge, outCats, places, placeName, byDay, entryRow } from './add.js';
import { parseAmount, digits } from './parse.js';
import { T, lang, nameOf, iso } from './i18n.js';

let openPlan = () => {};
let goTab = () => {};
export const wireMonth = (o) => ({ openPlan, goTab } = o);

let at = null; // the month on the page; null follows today
export const monthOnPage = () => at || monthOf(now());
export const setMonth = (key) => {
  at = key === monthOf(now()) ? null : key;
  scrub = null;
  render.now();
};
let scrub = null;
const render = { now: () => {} };
export const onMonth = (f) => (render.now = f);
export const monthTitle = (key) => `${T.month[+key.slice(5, 7) - 1]} ${key.slice(0, 4)}`;
const monthShort = (key) => T.month[+key.slice(5, 7) - 1];

/* ---------- the page ---------- */
export function renderMonth(netWorth) {
  const key = monthOnPage();
  const v = monthView(L, state.items, key, now());
  const empty = !state.items.length && !L.entries.size;
  $('#moTitle').innerHTML = `<span>${monthTitle(key)}</span><span class="short">${key.slice(0, 4) === now().slice(0, 4) ? monthShort(key) : `${T.mon[+key.slice(5) - 1]} ${key.slice(0, 4)}`}</span>`;
  $('#moBack').hidden = !at;
  $('#welcome').hidden = !empty;
  $('#moMain').hidden = empty;
  $('#moSide').hidden = empty;
  if (empty) return;

  const noBasis = !v.basis;
  const big = noBasis ? v.spent : v.left;
  const name = monthShort(key);
  const label = noBasis ? (v.when === 'future' ? T.spentAhead(name) : T.spentMonth(name))
    : v.when === 'past' ? (v.left < 0 ? T.wentOver(name) : T.leftOver(name))
      : v.when === 'future' ? (v.left < 0 ? T.willMiss(name) : T.willLeave(name))
        : v.left < 0 ? T.overNow : T.canSpend;
  const shown = noBasis ? big : Math.abs(big);
  const sub = noBasis ? (v.when === 'past' ? '' : `<button class="link" data-action="limits">${T.setLimit}</button> <span class="mut">${T.orWord}</span> <button class="link" data-add="income">${T.addIncome}</button>`)
    : v.when === 'now' ? (v.left > 0 ? T.perDayLine(`<b>${pamt(v.perDay)}</b>`, v.daysLeft) + (v.spentToday > 0 ? ` <span class="mut">${v.todayLeft >= 0 ? T.todayLeft(pamt(v.todayLeft)) : T.todayOver(pamt(-v.todayLeft))}</span>` : '') : T.overHow)
      : '';
  $('#moHero').innerHTML = `<div class="lab">${label}</div><div class="big num ${!noBasis && v.left < 0 ? 'neg' : ''} ${fmt0.format(shown / 100).length > 10 ? 'long' : ''}"><span class="amt">${esc(psum(shown))}</span><small>${T.cur}</small></div>${sub ? `<div class="mo-sub">${sub}</div>` : ''}`;
  drawSlope(v);
  $('#moSum').innerHTML = [
    [v.basis === 'limit' ? T.theLimit : v.when === 'past' ? T.cameIn : T.comesIn, v.basis === 'limit' ? v.start : v.income + v.incomeToCome, 'pos'],
    [T.spentWord, v.spent, ''],
    ...(v.when === 'past' ? [] : [[T.toPayWord, v.toPay + (v.basis === 'income' ? v.beforeSum : 0), '']]),
    ...(v.basis === 'income' && v.aside + v.toSave ? [[T.saveWord, v.aside + v.toSave, '']] : []),
  ].map(([l, a, c]) => `<div><dt>${l}</dt><dd class="${v.basis === 'limit' ? '' : c}">${pamt(a)}</dd></div>`).join('');
  const diff = v.spent - v.prev.byNow;
  $('#moPrev').innerHTML = v.prev.any && v.when !== 'future'
    ? `${diff === 0 ? T.sameAs(monthShort(v.prev.key), v.when === 'now') : diff < 0 ? T.lessThan(pamt(-diff), monthShort(v.prev.key), v.when === 'now') : T.moreThan(pamt(diff), monthShort(v.prev.key), v.when === 'now')}` : '';

  renderTicks(v);
  renderCats(v);
  renderToCome(v);
  const list = v.entries.filter((e) => e.t !== 'fix' || !e.first);
  // Instalments from earlier months are part of this one too.
  const rows = [
    ...v.posted.map((p) => ({ e: p.e, p, date: p.date })),
    ...list.filter((e) => !['out', 'back'].includes(e.t)).map((e) => ({ e, date: e.date })),
  ].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : b.e.at - a.e.at));
  $('#moDays').innerHTML = rows.length ? `<h2 class="sec-t">${T.dayByDay}</h2>${byDay(rows)}` : v.when === 'past' ? `<p class="empty-line">${L.start && key < monthOf(L.start) ? T.beforeStart(dText(L.start)) : T.nothingMonth}</p>` : v.when === 'now' ? `<p class="empty-line">${T.firstExpense}</p>` : '';
  $('#moNet').innerHTML = `<span>${T.netShort}</span><span class="amt num">${esc(netWorth)}</span>${icon('next')}`;
}

/* ---------- did it happen? ---------- */
const lateList = (v) => (v.when === 'future' || (v.when === 'past' && v.key < monthOf(L.start || '9999')) ? [] : v.todo.filter((o) => o.day <= now()));
/* Where a planned payment was paid from last time. */
const usualPlace = (o) => {
  const known = new Set(places().map((p) => p.id));
  let last = null;
  for (const e of L.entries.values()) if (e.plan?.startsWith(o.item.id + '@') && e.t !== 'skip' && (!last || e.at > last.at)) last = e;
  if (last && known.has(last.acct)) return last.acct;
  const own = o.item.place && places().find((p) => p.item?.place === o.item.place);
  const bank = places().find((p) => p.item && !['Cash', 'Wallet'].includes(p.item.name));
  return own?.id || (o.p > 0 ? bank?.id : null) || bank?.id || places()[0]?.id || '';
};
const todoRow = (o, late) => `<li class="todo"><button type="button" class="todo-t" data-tick="${esc(o.key)}">${o.p > 0 ? `<span class="cat" style="--h:140">${icon(o.principal ? 'cd' : 'in')}</span>` : catBadge(o.cat)}<span class="w">${nm(o.item.name)}<small>${dShort(o.date)}${o.principal ? ' · ' + T.evEnds : ''}</small></span><span class="a ${o.p > 0 ? 'pos' : ''}"><span class="amt num">${esc(o.p > 0 ? psigned(o.p) : pm(-o.p))}</span></span></button><button type="button" class="did ${late ? 'late' : ''}" data-did="${esc(o.key)}" aria-label="${esc(T.didLabel(nameOf(o.item.name)))}">${icon('check')}</button></li>`;
let open = new Map(); // the planned payments on the page, by key
function renderTicks(v) {
  const late = lateList(v);
  open = new Map(v.todo.map((o) => [o.key, o]));
  const many = late.filter((o) => !o.principal).length;
  $('#moTicks').innerHTML = late.length ? `<div class="sec-h"><h2 class="sec-t">${T.didThey}</h2>${many > 1 ? `<button class="link" data-action="did-all">${T.allDid}</button>` : ''}</div><ul class="todos">${late.map((o) => todoRow(o, true)).join('')}</ul>` : '';
}
/* What the cards ask for in this month: money that moves, already counted when it was spent. */
const duesIn = (v) => (v.when === 'past' ? [] : cardDues(L, now(), dayIn(v.key, 31)).filter((d) => (d.day < now() ? v.when === 'now' : monthOf(d.day) === v.key)));
function cardsDue(v) {
  const list = duesIn(v);
  return list.length ? `<h3 class="sec-t small">${T.cardsAsk}</h3><ul class="todos">${list.map((d) => `<li class="todo"><button type="button" class="todo-t" data-open="${esc(d.card.id)}"><span class="cat plain">${icon('card')}</span><span class="w"><bdi>${esc(d.card.name)}</bdi><small>${d.late ? `<span class="neg">${T.wasDue(dShort(parse(d.day)))}</span>` : `${dShort(parse(d.day))} · ${d.sure ? T.cardDue : T.cardDueAbout}`}</small></span><span class="a"><span class="amt num">${esc(psum(d.amount))}</span></span></button></li>`).join('')}</ul><p class="note">${T.cardsAskNote}</p>` : '';
}
function renderToCome(v) {
  const next = v.when === 'past' ? [] : v.todo.filter((o) => v.when === 'future' || o.day > now());
  const daily = v.when === 'past' ? [] : v.daily;
  const d = new Map(daily.map((o) => [o.item.id, o]));
  const notes = [...d.values()].map((o) => `${iso(nameOf(o.item.name))} ${T.num((o.p > 0 ? '+' : '') + pm(Math.abs(o.p)))}`);
  const costs = daily.some((o) => o.p < 0);
  $('#moCome').innerHTML = next.length || notes.length || v.before.length || duesIn(v).length
    ? `<h2 class="sec-t">${v.when === 'future' ? T.planTitle : T.stillToCome}</h2><ul class="todos">${next.map((o) => todoRow(o)).join('')}${v.before.map((b) => `<li class="todo"><div class="todo-t"><span class="cat plain">${icon('card')}</span><span class="w"><bdi>${esc(b.card.name)}</bdi><small>${dShort(parse(b.day))} · ${T.fromBefore}</small></span><span class="a"><span class="amt num">${esc(pm(b.amount))}</span></span></div></li>`).join('')}</ul>${cardsDue(v)}${notes.length ? `<p class="note">${T.dailyPlan(esc(notes.join(T.list)))}${costs ? ' ' + T.dailyCosts : ''}</p>` : ''}` : '';
}
/* Marks planned payments as done: the plan becomes the fact, on its day, from where it's usually paid. */
function did(list) {
  const day = now();
  const put = list.map((o) => factOf(o, { id: `did:${o.key}`, at: tick(), acct: usualPlace(o), date: o.day < day ? o.day : day }));
  const { undo } = commit({ put, items: list.filter((o) => o.principal).map((o) => ({ id: o.item.id, remove: true })) });
  buzz();
  const o = list[0];
  toast(list.length === 1 ? (o.p > 0 ? T.gotIt : T.paidIt)(iso(nameOf(o.item.name)), iso(placeName(put[0].acct) || T.noAccount)) : T.paidMany(list.length), undo);
}
export const didAll = () => did(lateList(monthView(L, state.items, monthOnPage(), now())).filter((o) => !o.principal));
export function didOne(key) {
  const o = open.get(key);
  if (o) o.principal ? tickSheet(key) : did([o]);
}
export function tickSheet(key) {
  const o = open.get(key);
  if (!o) return;
  const f = { acct: usualPlace(o), date: o.day < now() ? o.day : now() };
  const auto = L.auto[o.item.id];
  openSheet(
    `${head(nameOf(o.item.name))}<div class="sub center">${o.principal ? T.evEnds : T.plannedFor(dText(o.date), pm(Math.abs(o.p)))}</div>
    <label class="qa-amt"><input id="tAmt" inputmode="decimal" autocomplete="off" value="${pm(Math.abs(o.p)).replace(/[^\d.,]/g, '')}" aria-label="${T.amountInEgp}"><span>${T.cur}</span></label>
    <div class="fld"><div class="lab">${o.p > 0 ? T.intoAccount : T.paidFrom}</div><div class="chips">${places().filter((p) => o.p < 0 || !p.card).map((p) => `<button type="button" class="chip" data-s="acct" data-v="${esc(p.id)}" aria-pressed="${p.id === f.acct}"><bdi>${esc(p.label)}</bdi></button>`).join('')}<button type="button" class="chip" data-s="acct" data-v="" aria-pressed="${!f.acct}">${T.noAccount}</button></div></div>
    <div class="fld"><label for="tDate">${T.date}</label><input class="inp" type="date" id="tDate" value="${f.date}"></div>
    ${o.principal ? `<p class="note">${T.cdGoes}</p>` : `<label class="tick"><input type="checkbox" id="tAuto" ${auto ? 'checked' : ''}><span>${T.alwaysAuto}</span></label>`}
    <div class="foot"><button type="button" class="btn pri" data-s="yes">${o.p > 0 ? T.itCame : T.itWasPaid}</button><div class="two"><button type="button" class="btn" data-s="skip" ${o.principal ? 'hidden' : ''}>${T.didNot}</button><button type="button" class="btn" data-s="plan">${T.openPlan}</button></div></div>`,
    {
      close: closeSheet,
      acct: (el) => {
        f.acct = el.dataset.v;
        $$('[data-s="acct"]', sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
      },
      yes: () => {
        const p = Math.round((parseAmount($('#tAmt', sheet).value) || 0) * 100);
        const date = $('#tDate', sheet).value;
        if (!p || !parse(date)) return toast(T.amountsOnly);
        const put = [factOf(o, { id: `did:${o.key}`, at: tick(), acct: f.acct, date, amount: p })];
        const docs = {};
        const on = $('#tAuto', sheet)?.checked;
        if (on) docs.auto = { ...L.auto, [o.item.id]: { from: ymd(addDays(o.date, 1)), acct: f.acct } };
        else if (auto) docs.auto = Object.fromEntries(Object.entries(L.auto).filter(([k]) => k !== o.item.id));
        const { undo } = commit({ put, docs, items: o.principal ? [{ id: o.item.id, remove: true }] : [] });
        closeSheet();
        buzz();
        toast((o.p > 0 ? T.gotIt : T.paidIt)(iso(nameOf(o.item.name)), iso(placeName(f.acct) || T.noAccount)), undo);
      },
      skip: () => {
        const { undo } = commit({ put: [entry({ id: `did:${o.key}`, t: 'skip', date: o.day, amount: 0, plan: o.key })] });
        closeSheet();
        toast(T.skipped(iso(nameOf(o.item.name)), dShort(o.date)), undo);
      },
      plan: () => openPlan(o.item.id),
    },
  );
}

/* ---------- where it went ---------- */
let allCats = false;
export const toggleCats = () => {
  allCats = !allCats;
  render.now();
};
function renderCats(v) {
  const list = v.cats.filter((c) => c.spent || c.toPay || c.limit != null);
  const most = Math.max(1, ...list.map((c) => c.spent + c.toPay));
  const limited = list.some((c) => c.limit != null);
  // Limits first: those that ask for attention, then the rest by size.
  const heat = (c) => ({ over: 2, near: 1 })[c.state] || 0;
  if (limited) list.sort((a, b) => heat(b) - heat(a) || (b.limit != null) - (a.limit != null) || b.spent + b.toPay - a.spent - a.toPay);
  const shown = allCats ? list : list.slice(0, limited ? 9 : 7);
  $('#moCats').innerHTML = `<div class="sec-h"><h2 class="sec-t">${T.whereWent}</h2><button class="link" data-action="limits">${v.cats.some((c) => c.limit != null) || v.all || v.wish ? T.limits : T.setLimits}</button></div>${allLine(v)}` + (list.length
    ? `<ul class="wheres">${shown.map((c) => {
        const own = c.limit != null;
        const of = own ? Math.max(1, c.limit, c.spent + c.toPay) : most;
        const share = Math.max(0, c.spent) / of;
        const come = c.toPay / of;
        const track = limited && !own ? '' : `<span class="track ${c.state || ''}"><i style="width:${(share * 100).toFixed(1)}%"></i><i class="come" style="width:${(come * 100).toFixed(1)}%"></i></span>`;
        return `<li><button type="button" class="where" data-cat="${esc(c.id)}">${catBadge(c.id)}<span class="w">${esc(catName(c.id))}${own ? `<small>${roomText(c, v)}</small>` : ''}${track}</span><span class="a">${pamt(c.spent + c.toPay)}<small>${own ? T.ofLimit(pamt(c.limit)) : v.prev.any ? T.inMonth(monthShort(v.prev.key), pamt(c.prev)) : ''}</small></span></button></li>`;
      }).join('')}</ul>${list.length > shown.length || allCats ? `<button class="link" data-action="all-cats">${allCats ? T.showLess : T.andMore(list.length - shown.length)}</button>` : ''}`
    : `<p class="empty-line">${T.noSpending}</p>`);
}
/* A limit in words, so its colour is never the only sign. */
const roomText = (c, v, perDay = true) => {
  if (c.state === 'over') return `<span class="neg">${T.overBy(pamt(-c.room))}</span>`;
  if (c.state === 'full') return T.allUsed;
  const left = T.roomLeft(pamt(c.room)) + (perDay && v.when === 'now' && c.room > 0 && v.daysLeft > 1 ? ` · ${T.aDay(pamt(c.roomPerDay))}` : '');
  return c.state === 'near' ? `<b class="warn">${T.num(Math.floor(c.used * 100) + '%')}</b> · ${left}` : left;
};
/* The whole month's limit and the savings, above the categories. */
function allLine(v) {
  const bar = (name, a, b, of, text, state, tag = 'div') => `<${tag} class="all-line" ${tag === 'button' ? 'data-goal="save"' : ''}><div><b>${name}</b><span>${text}</span></div><span class="track ${state}"><i style="width:${Math.min(100, (Math.max(0, a) / Math.max(1, of)) * 100).toFixed(1)}%"></i><i class="come" style="width:${Math.min(100, (b / Math.max(1, of)) * 100).toFixed(1)}%"></i></span></${tag}>`;
  let s = '';
  if (v.all) s += bar(T.wholeMonth, v.spent, v.toPay, Math.max(v.limit, v.spent + v.toPay), `${roomText(v.all, v, false)} <span class="mut">${T.ofLimit(pamt(v.limit))}</span>`, v.all.state);
  if (v.wish) s += bar(T.savings, v.aside, 0, v.wish, v.aside >= v.wish ? T.saved100 : `${T.savedOf(pamt(v.aside), pamt(v.wish))}`, 'save', limitsFor(L, v.key).save ? 'button' : 'div');
  return s;
}

/* ---------- setting limits ---------- */
export function limitsSheet(key = monthOnPage()) {
  const from = limitsFor(L, key);
  const f = { all: from.all, save: from.save, cats: { ...from.cats }, carry: Object.keys(L.carry).length > 0 };
  const prev = limitsFor(L, addKey(key, -1));
  const used = monthView(L, state.items, key, now()).cats.map((c) => c.id);
  const ids = [...new Set([...Object.keys(f.cats), ...used, ...outCats()])].filter((id) => id !== 'principal');
  const val = (p) => (p == null ? '' : pm(p).replace(/[^\d.,]/g, ''));
  const tip = (id) => {
    const s = suggest(L, id, key);
    return s && s !== (id === 'all' ? f.all : f.cats[id]) ? `<button type="button" class="tip" data-s="tip" data-v="${esc(id)}" data-p="${s}">${T.usually(psum(s))}</button>` : '';
  };
  const line = (id, badge, name, p) => `<li class="lim"><span>${badge}</span><label for="l-${esc(id)}">${esc(name)}</label>${tip(id)}<input class="inp" id="l-${esc(id)}" data-l="${esc(id)}" inputmode="decimal" autocomplete="off" value="${val(p)}" placeholder="–"></li>`;
  const draw = () => {
    openSheet(
      `${head(T.limitsFor(monthTitle(key)))}
      <div class="chips">${prev.from ? `<button type="button" class="chip" data-s="same">${T.sameAsLast}</button>` : ''}<button type="button" class="chip" data-s="suggest">${T.suggestAll}</button><button type="button" class="chip" data-s="none">${T.clear}</button></div>
      <ul class="lims">${line('all', `<span class="cat plain">${icon('month')}</span>`, T.wholeMonth, f.all)}${line('save', `<span class="cat" style="--h:178">${icon('target')}</span>`, T.savings, f.save || null)}</ul>
      <h3 class="sec-t">${T.perCat}</h3>
      <ul class="lims">${ids.map((id) => line(id, catBadge(id), catName(id), f.cats[id])).join('')}</ul>
      <label class="tick"><input type="checkbox" id="lCarry" ${f.carry ? 'checked' : ''}><span>${T.carryOver}</span></label>
      <p class="note">${T.limitsNote}</p>
      <div class="foot"><button type="button" class="btn pri" data-s="save">${T.save}</button></div>`,
      actions,
    );
  };
  const read = () => {
    for (const el of $$('[data-l]', sheet)) {
      const raw = el.value.trim();
      const n = raw ? parseAmount(raw) ?? (/^0+$/.test(digits(raw)) ? 0 : null) : null;
      if (raw && n === null) return el.focus(), false;
      const p = n === null ? null : Math.round(n * 100);
      const id = el.dataset.l;
      if (id === 'all') f.all = p;
      else if (id === 'save') f.save = p || 0;
      else if (p === null) delete f.cats[id];
      else f.cats[id] = p;
    }
    f.carry = $('#lCarry', sheet).checked;
    return true;
  };
  const put = (l) => {
    const y = sheet.scrollTop;
    read();
    Object.assign(f, l);
    draw();
    sheet.scrollTop = y;
  };
  const actions = {
    close: closeSheet,
    tip: (el) => {
      const inp = el.closest('.lim').querySelector('input');
      inp.value = val(+el.dataset.p);
      el.remove();
    },
    same: () => put({ all: prev.all, save: prev.save, cats: { ...prev.cats } }),
    suggest: () => {
      const cats = Object.fromEntries(ids.map((id) => [id, suggest(L, id, key)]).filter(([, p]) => p));
      if (!Object.keys(cats).length) return toast(T.notEnough);
      put({ all: suggest(L, 'all', key), cats });
    },
    none: () => {
      for (const el of $$('[data-l]', sheet)) el.value = '';
    },
    save: () => {
      if (!read()) return toast(T.amountsOnly);
      const limits = { ...L.limits, [key]: { all: f.all, save: f.save, cats: f.cats } };
      // Changing a month that is over leaves the ones after it as they were.
      const next = addKey(key, 1);
      if (key < monthOf(now()) && !L.limits[next]) limits[next] = { all: from.all, save: from.save, cats: from.cats };
      const on = f.carry ? [...(f.all != null ? ['all'] : []), ...Object.keys(f.cats)] : [];
      const { undo } = commit({ docs: { limits, carry: Object.fromEntries(on.map((id) => [id, L.carry[id] || key])) } });
      closeSheet();
      buzz();
      toast(T.limitsSaved, undo);
    },
  };
  draw();
}

/* One category: its last six months and what was bought. */
export function catSheet(id) {
  const key = monthOnPage();
  const v = monthView(L, state.items, key, now());
  const months = Array.from({ length: 6 }, (_, i) => addKey(key, i - 5));
  const sums = months.map((k) => spentIn(L, k, id));
  const most = Math.max(1, ...sums);
  const rows = v.posted.filter((p) => (p.e.cat || 'other') === id).map((p) => ({ e: p.e, p, date: p.date }));
  const c = v.cats.find((x) => x.id === id);
  openSheet(
    `${head(catName(id))}<div class="detail-top">${catBadge(id, 'lg')}<div class="big num">${pamt(c ? c.spent : 0)}</div><div class="sub">${monthTitle(key)}${c?.toPay ? ' · ' + T.moreToPay(pamt(c.toPay)) : ''}</div></div>
    <div class="six">${months.map((k, i) => `<button type="button" data-s="month" data-v="${k}" class="${k === key ? 'on' : ''}" aria-label="${esc(`${monthShort(k)} ${psum(sums[i])}`)}"><small class="amt num">${esc(sums[i] > 0 ? psum(sums[i]) : '')}</small><i style="height:${Math.max(2, (Math.max(0, sums[i]) / most) * 84).toFixed(0)}px"></i><span>${T.mon[+k.slice(5) - 1]}</span></button>`).join('')}</div>
    <div id="catLimit"></div>
    <div>${rows.length ? byDay(rows) : `<p class="empty-line">${T.nothingMonth}</p>`}</div>`,
    {
      close: closeSheet,
      month: (el) => {
        setMonth(el.dataset.v);
        catSheet(id);
      },
    },
  );
  if (c?.limit != null) $('#catLimit').innerHTML = `<div class="all-line"><div><b>${T.ofLimit(pamt(c.limit))}</b><span>${roomText(c, v)}</span></div>${c.carry ? `<p class="note">${T.carriedIn(pamt(c.carry))}</p>` : ''}</div>`;
}

/* ---------- the line ---------- */
let last = null;
function drawSlope(v) {
  last = v;
  const svg = $('#slope');
  const W = svg.clientWidth;
  const H = svg.clientHeight;
  if (!W || !H) return;
  const n = daysIn(v.key);
  const up = !v.basis; // nothing to go down from: show the spending go up
  const line = v.curve.map((x) => (up ? -x : x));
  const prevDays = v.prev.any ? spentByDay(L, v.prev.key) : null;
  // The month before from the same starting point.
  const prev = prevDays && line.map((_, d) => (up ? 1 : -1) * prevDays[Math.min(d, prevDays.length - 1)] + (up ? 0 : v.start));
  const until = v.when === 'past' ? n : v.when === 'future' ? 0 : +now().slice(8);
  const all = [...line, ...(prev || []), 0];
  const lo = Math.min(...all);
  const hi = Math.max(1, ...all);
  const top = 22;
  const bottom = H - 26;
  const side = 18;
  const rtl = lang === 'ar';
  const x = (d) => (rtl ? W - side - (d / n) * (W - 2 * side) : side + (d / n) * (W - 2 * side));
  const y = (a) => top + ((hi - a) / (hi - lo || 1)) * (bottom - top);
  // Steps: the amount holds until a day's payments, then drops.
  const path = (arr, a, b) => {
    let s = `M${x(a).toFixed(1)} ${y(arr[a]).toFixed(1)}`;
    for (let d = a + 1; d <= b; d++) s += `H${x(d - 0.5).toFixed(1)}V${y(arr[d]).toFixed(1)}`;
    return s + `H${x(b).toFixed(1)}`;
  };
  let s = '';
  if (until > 0) s += `<path d="${path(line, 0, until)}V${y(0)}H${x(0)}Z" class="fill"/>`;
  s += `<line x1="0" x2="${W}" y1="${y(0)}" y2="${y(0)}" class="zero"/>`;
  if (prev) s += `<path d="${path(prev, 0, n)}" class="was"/>`;
  if (until < n) s += `<path d="${path(line, until, n)}" class="ahead"/>`;
  if (until > 0) s += `<path d="${path(line, 0, until)}" class="done"/>`;
  // Name the largest drops still ahead.
  const drops = v.when === 'past' ? [] : v.todo.filter((o) => o.p < 0 && +o.day.slice(8) > until).sort((a, b) => a.p - b.p).slice(0, 2).filter((o, i, a) => !i || Math.abs(+o.day.slice(8) - +a[0].day.slice(8)) > n / 4);
  if (!up) for (const o of drops) {
    const d = +o.day.slice(8);
    const end = d > n * 0.6;
    const label = nameOf(o.item.name).slice(0, 18);
    // Above everything the words would cover.
    const cover = Math.ceil((label.length * 7.4) / ((W - 2 * side) / n)) + 1;
    const over = Math.min(...line.map((a, k) => (end ? k <= d && k >= d - cover : k >= d - 1 && k <= d + cover) ? Math.min(y(a), prev ? y(prev[k]) : H) : H));
    s += `<text x="${x(d - 0.5) + (end ? 1 : -1) * (rtl ? 6 : -6)}" y="${Math.max(12, over - 9)}" text-anchor="${end ? 'end' : 'start'}" class="drop">${esc(label)}</text>`;
  }
  const mark = scrub ?? (v.when === 'now' ? until : null);
  if (mark !== null) {
    s += `<line x1="${x(mark)}" x2="${x(mark)}" y1="${y(Math.max(0, line[mark]))}" y2="${bottom}" class="stem"/>`;
    s += `<circle cx="${x(mark)}" cy="${y(line[mark])}" r="6.5" class="dot"/>`;
  }
  const ticks = [...new Set([1, 10, 20, n])].filter((d) => v.when !== 'now' || Math.abs(d - until) > 2);
  for (const d of ticks) s += `<text x="${x(d)}" y="${H - 6}" text-anchor="middle" class="ax">${d}</text>`;
  if (v.when === 'now') s += `<text x="${Math.min(W - 26, Math.max(26, x(until)))}" y="${H - 6}" text-anchor="middle" class="ax on">${T.today}</text>`;
  svg.innerHTML = s;
  svg.setAttribute('aria-label', v.basis ? T.slopeLabel(psum(v.start), psum(v.left)) : T.slopeUp(psum(v.spent)));
  const say = $('#slopeSay');
  if (scrub === null) say.innerHTML = prev ? `<span class="key-was"></span>${monthShort(v.prev.key)}` : '';
  else {
    const day = dayIn(v.key, scrub);
    const paid = v.posted.filter((p) => p.date === day).reduce((a, p) => a + p.amount, 0);
    const plan = v.when === 'past' ? 0 : v.todo.filter((o) => o.day === day && o.p < 0).reduce((a, o) => a - o.p, 0);
    say.innerHTML = `<b>${dayName(day)}</b> ${[paid ? T.daySpent(pamt(paid)) : '', plan ? T.dayPlan(pamt(plan)) : '', v.basis ? T.dayLeft(pamt(line[scrub])) : ''].filter(Boolean).join(' · ')}`;
  }
}
export function startMonth() {
  const svg = $('#slope');
  const pick = (e) => {
    const r = svg.getBoundingClientRect();
    const n = daysIn(last.key);
    let f = (e.clientX - r.left - 18) / (r.width - 36);
    if (lang === 'ar') f = 1 - f;
    scrub = Math.min(n, Math.max(1, Math.round(f * n)));
    drawSlope(last);
  };
  svg.addEventListener('pointerdown', (e) => {
    svg.setPointerCapture(e.pointerId);
    pick(e);
  });
  svg.addEventListener('pointermove', (e) => e.buttons && pick(e));
  svg.addEventListener('keydown', (e) => {
    const by = { ArrowLeft: lang === 'ar' ? 1 : -1, ArrowRight: lang === 'ar' ? -1 : 1 }[e.key];
    if (e.key === 'Escape') scrub = null;
    else if (by) scrub = Math.min(daysIn(last.key), Math.max(1, (scrub ?? +now().slice(8)) + by));
    else return;
    e.preventDefault();
    drawSlope(last);
  });
  new ResizeObserver(() => last && drawSlope(last)).observe(svg);
  $('#moPrevB').addEventListener('click', () => setMonth(addKey(monthOnPage(), -1)));
  $('#moNextB').addEventListener('click', () => setMonth(addKey(monthOnPage(), 1)));
  $('#moBack').addEventListener('click', () => setMonth(monthOf(now())));
  $('#moTitle').addEventListener('click', () => yearSheet(+monthOnPage().slice(0, 4)));
  $('#moNet').addEventListener('click', () => goTab('hold'));
  // Swipe between months, except where a finger already does something else.
  const sec = $('#tab-home');
  let from = null;
  sec.addEventListener('touchstart', (e) => (from = e.touches.length === 1 && !e.target.closest('#slope') ? [e.touches[0].clientX, e.touches[0].clientY] : null), { passive: true });
  sec.addEventListener('touchend', (e) => {
    if (!from) return;
    const dx = e.changedTouches[0].clientX - from[0];
    const dy = e.changedTouches[0].clientY - from[1];
    from = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < 2.5 * Math.abs(dy)) return;
    setMonth(addKey(monthOnPage(), (dx < 0 ? 1 : -1) * (lang === 'ar' ? -1 : 1)));
  }, { passive: true });
}

/* ---------- the year ---------- */
export function yearSheet(year) {
  const keys = Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`);
  const day = now();
  const views = keys.map((k) => {
    const es = monthEntries(L, k);
    const got = es.reduce((s, e) => s + (e.t === 'in' && e.cat !== 'principal' ? e.amount : 0), 0);
    return { k, got, spent: spentIn(L, k), any: es.length > 0 || spentIn(L, k) !== 0 };
  });
  const most = Math.max(1, ...views.map((v) => Math.max(v.got, v.spent)));
  const got = views.reduce((s, v) => s + v.got, 0);
  const spent = views.reduce((s, v) => s + (v.k <= monthOf(day) ? v.spent : 0), 0);
  const cats = new Map();
  for (const k of keys) {
    if (k > monthOf(day)) continue;
    const months = L.idx.months.get(k);
    for (const p of months ? months.spent : []) cats.set(p.e.cat || 'other', (cats.get(p.e.cat || 'other') || 0) + p.amount);
  }
  const top = [...cats].filter(([, a]) => a > 0).sort((a, b) => b[1] - a[1]);
  const whole = top.reduce((s, [, a]) => s + a, 0) || 1;
  openSheet(
    `<div class="sh-h"><button type="button" class="ic" data-s="close" aria-label="${T.close}">${icon('close')}</button><div class="yr"><button type="button" class="ic flip" data-s="y" data-v="${year - 1}" aria-label="${year - 1}">${icon('back')}</button><h2>${year}</h2><button type="button" class="ic flip" data-s="y" data-v="${year + 1}" aria-label="${year + 1}">${icon('next')}</button></div><span></span></div>
    <dl class="mo-sum"><div><dt>${T.cameIn}</dt><dd class="pos">${pamt(got)}</dd></div><div><dt>${T.spentWord}</dt><dd>${pamt(spent)}</dd></div>${got ? `<div><dt>${T.keptWord}</dt><dd class="${got < spent ? 'neg' : ''}">${pamt(got - spent)}</dd></div>` : ''}</dl>
    <ul class="year">${views.map((v) => `<li><button type="button" data-s="m" data-v="${v.k}" class="${v.k === monthOnPage() ? 'on' : ''} ${v.k > monthOf(day) ? 'later' : ''}"><b>${monthShort(v.k)}</b><span class="yb"><i class="in" style="width:${((v.got / most) * 100).toFixed(1)}%"></i><i style="width:${((Math.max(0, v.spent) / most) * 100).toFixed(1)}%"></i></span><span class="a">${v.any ? pamt(v.spent) : '<span class="mut">–</span>'}</span></button></li>`).join('')}</ul>
    <div class="legend"><span><i style="background:var(--green)"></i>${T.cameIn}</span><span><i style="background:var(--ink)"></i>${T.spentWord}</span></div>
    ${top.length ? `<h2 class="sec-t">${T.whereWentYear}</h2><ul class="wheres">${top.map(([id, a]) => `<li><div class="where">${catBadge(id)}<span class="w">${esc(catName(id))}<span class="track"><i style="width:${((a / top[0][1]) * 100).toFixed(1)}%"></i></span></span><span class="a">${pamt(a)}<small>${T.num(Math.round((a / whole) * 100) + '%')}</small></span></div></li>`).join('')}</ul>` : `<p class="empty-line">${T.nothingYear}</p>`}`,
    {
      close: closeSheet,
      y: (el) => yearSheet(+el.dataset.v),
      m: (el) => {
        closeSheet();
        setMonth(el.dataset.v);
      },
    },
  );
}
