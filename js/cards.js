// Credit cards: what is owed, what the statement asks for and when, instalments, paying.
// Never the card's number: at most its last four digits, which is all a bank's message shows too.
import { parse } from './model.js';
import { digits, parseAmount } from './parse.js';
import { cardView, cardDues, cardsOwe, dueOf, lastStatement, onlyLeast, balanceNow, allEntries, parts } from './ledger.js';
import { $, $$, esc, icon, uid, buzz, sheet, openSheet, closeSheet, head, toast, pm, psum, pamt, dText, dShort, placeColor, initials } from './ui.js';
import { L, commit, now, entry, tick } from './data.js';
import { BANKS } from './catalog.js';
import { quickAdd, places, byDay } from './add.js';
import { T, nameOf, iso } from './i18n.js';

const day = (s) => parse(s);
export const liveCards = () => L.cards.filter((c) => !c.gone);
export const cardAvatar = (c, cls = '') => `<span class="cardlet ${cls}" style="--c:${placeColor(c.bank || c.name)}">${esc(c.last4 || initials(c.bank || c.name))}</span>`;
export const owedOnCards = () => cardsOwe(L, now());
/* Card payments as the calendar and the 12-month chart see them. */
export const dueEvents = (to) => cardDues(L, now(), to).map((d) => ({ date: day(d.day < now() ? now() : d.day), name: d.card.name, place: d.card.bank, amount: -d.amount / 100, item: { id: d.card.id, kind: 'card' }, card: true, sure: d.sure }));

/* ---------- in the lists ---------- */
const nextWord = (v) => (v.last.left > 0 ? (v.late ? `<span class="neg">${T.lateBy(pamt(v.last.left), dShort(day(v.last.due)))}</span>` : T.payBy(pamt(v.last.left), dShort(day(v.last.due)))) : v.next.total > 0 ? T.nextAsk(pamt(v.next.total), dShort(day(v.next.due))) : T.nothingDue);
export function cardRows() {
  return liveCards().map((c) => {
    const v = cardView(L, c, now());
    return `<li class="row" role="button" tabindex="0" data-open="${esc(c.id)}">${cardAvatar(c)}<span class="w"><bdi>${esc(c.name)}</bdi><small>${nextWord(v)}</small></span><span class="a ${v.used ? 'neg' : ''}">${pamt(v.used)}<small class="mut">${v.free === null ? '' : v.free < 0 ? T.overBy(pamt(-v.free)) : T.freeOf(pamt(v.free))}</small></span></li>`;
  }).join('');
}

/* ---------- one card ---------- */
export function cardSheet(id) {
  const c = L.cards.find((x) => x.id === id);
  if (!c) return;
  const v = cardView(L, c, now());
  const total = v.last.total;
  const cost = c.rate && total > 0 ? onlyLeast(c, total) : null;
  const plans = allEntries(L).filter((e) => e.acct === id && e.inst).map((e) => ({ e, left: parts(e).filter((p) => p.date > now()), all: parts(e) })).filter((x) => x.left.length);
  const recent = allEntries(L).filter((e) => (e.acct === id || e.to === id) && !(e.t === 'fix' && e.first)).slice(0, 30);
  const usedPct = c.limit ? Math.min(100, (v.used / c.limit) * 100) : 0;
  const near = c.limit && v.used >= c.limit * 0.8;
  openSheet(
    `${head(c.name)}
    <div class="card-top" style="--c:${placeColor(c.bank || c.name)}"><div><span>${esc(nameOf(c.bank) || '')}</span><span class="num">${c.last4 ? T.num('•• ' + c.last4) : ''}</span></div><div class="big num"><span class="amt">${esc(psum(v.used))}</span></div><div><span>${T.owedOnCard}</span></div></div>
    ${c.limit ? `<div class="all-line"><div><b>${v.free < 0 ? `<span class="neg">${T.overBy(pamt(-v.free))}</span>` : T.freeOf(pamt(v.free))}</b><span class="mut">${T.ofLimit(pamt(c.limit))}</span></div><span class="track ${v.free < 0 ? 'over' : near ? 'near' : ''}"><i style="width:${usedPct.toFixed(1)}%"></i></span>${near && v.free >= 0 ? `<p class="note">${T.usedPart(T.num(Math.floor((v.used / c.limit) * 100) + '%'))}</p>` : ''}</div>` : ''}
    <div class="ask">
      <div class="ask-1"><div class="lab">${v.last.left > 0 ? (v.late ? `<span class="neg">${T.wasDue(dText(v.last.due))}</span>` : T.payUntil(dText(v.last.due))) : total > 0 ? T.lastPaid : T.nothingDue}</div>
      ${total > 0 ? `<div class="big num">${pamt(v.last.left)}</div><div class="sub">${T.statementOf(dText(v.last.s))}${v.last.paid > 0 ? ' · ' + T.paidOf(pamt(v.last.paid), pamt(total)) : ''}</div>` : ''}</div>
      ${v.last.left > 0 && v.last.min > 0 && v.last.min < v.last.left ? `<p>${T.leastIs(`<b>${pamt(v.last.min)}</b>`)}${cost && v.last.paid === 0 ? ' ' + (cost.ends ? T.leastCost(pamt(cost.first), cost.months, pamt(cost.interest)) : T.leastNever(pamt(cost.first))) : ''}</p>` : ''}
      ${v.last.left > 0 && !c.rate ? `<p class="note">${T.rateMissing}</p>` : ''}
      <dl class="kv"><dt>${T.nextStatement}</dt><dd>${pamt(v.next.total)}</dd><dt>${T.statementDay}</dt><dd>${dText(v.next.s)}</dd><dt>${T.payUntilShort}</dt><dd>${dText(v.next.due)}</dd>${v.rest ? `<dt>${T.partsLeft}</dt><dd>${pamt(v.rest)}</dd>` : ''}</dl>
    </div>
    <div class="two"><button type="button" class="btn" data-s="buy">${T.addExpense}</button><button type="button" class="btn pri" data-s="pay">${T.payCard}</button></div>
    ${plans.length ? `<h3 class="sec-t">${T.onInstalments}</h3><ul class="ens">${plans.map(({ e, left, all }) => `<li><button type="button" class="en" data-entry="${esc(e.id)}"><span class="cat plain num" style="font-size:12px;font-weight:700">${all.length - left.length}/${all.length}</span><span class="w"><bdi>${esc(e.note || T.cat[e.cat] || T.expense)}</bdi><small>${T.untilDate(dText(all.at(-1).date))}</small></span><span class="a">${pamt(all.at(-1).amount)}<small class="mut">${T.leftWord(pamt(left.reduce((s, p) => s + p.amount, 0)))}</small></span></button></li>`).join('')}</ul>` : ''}
    ${recent.length ? `<div>${byDay(recent.map((e) => ({ e })))}</div>` : ''}
    <div class="btns"><button type="button" class="btn" data-s="edit">${T.edit}</button><button type="button" class="btn" data-s="fix">${T.fixOwed}</button><button type="button" class="btn dan" data-s="del">${T.del}</button></div>`,
    {
      close: closeSheet,
      buy: () => quickAdd({ acct: id }),
      pay: () => paySheet(id),
      edit: () => cardForm(c),
      fix: () => fixSheet(c),
      del: () => {
        const used = allEntries(L).some((e) => (e.acct === id || e.to === id) && !e.first);
        // With purchases on it, its name is still needed in the months they belong to.
        const { undo } = commit({ docs: { cards: used ? L.cards.map((x) => (x.id === id ? { ...x, gone: 1 } : x)) : L.cards.filter((x) => x.id !== id) }, del: used ? [] : allEntries(L).filter((e) => e.acct === id).map((e) => e.id) });
        closeSheet();
        toast(T.deletedName(iso(c.name)), undo);
      },
    },
  );
}

/* ---------- paying ---------- */
export function paySheet(id) {
  const c = L.cards.find((x) => x.id === id);
  const v = cardView(L, c, now());
  const accounts = places().filter((p) => !p.card);
  const last = allEntries(L).find((e) => e.t === 'move' && e.to === id && accounts.some((p) => p.id === e.acct));
  const f = { acct: last?.acct || accounts.find((p) => !['Cash', 'Wallet'].includes(p.item.name))?.id || accounts[0]?.id || '' };
  const opts = [[T.payAsked, v.last.left], [T.payLeast, v.last.min], [T.payAll, Math.max(0, v.owed)]].filter(([, p], i, a) => p > 0 && a.findIndex((x) => x[1] === p) === i);
  const first = opts[0]?.[1] || 0;
  const num = (p) => pm(p).replace(/[^\d.,]/g, '');
  openSheet(
    `${head(T.payName(c.name), { back: true })}
    <label class="qa-amt"><input id="pAmt" inputmode="decimal" autocomplete="off" value="${first ? num(first) : ''}" placeholder="0" aria-label="${T.amountInEgp}"><span>${T.cur}</span></label>
    <div class="chips center-chips">${opts.map(([l, p]) => `<button type="button" class="chip" data-s="amt" data-v="${p}" aria-pressed="${p === first}">${l} <small class="num">${esc(pm(p))}</small></button>`).join('')}</div>
    <div class="fld"><div class="lab">${T.paidFrom}</div><div class="chips">${accounts.map((p) => `<button type="button" class="chip" data-s="acct" data-v="${esc(p.id)}" aria-pressed="${p.id === f.acct}"><bdi>${esc(p.label)}</bdi></button>`).join('')}<button type="button" class="chip" data-s="acct" data-v="" aria-pressed="${!f.acct}">${T.noAccount}</button></div></div>
    <div class="fld"><label for="pDate">${T.date}</label><input class="inp" type="date" id="pDate" value="${now()}" max="${now()}"></div>
    <p class="note">${T.payNote}</p>
    <div class="foot"><button type="button" class="btn pri" data-s="pay">${T.itWasPaid}</button></div>`,
    {
      close: closeSheet,
      back: () => cardSheet(id),
      amt: (el) => {
        $('#pAmt', sheet).value = num(+el.dataset.v);
        press(el);
      },
      acct: (el) => {
        f.acct = el.dataset.v;
        press(el);
      },
      pay: () => {
        const p = Math.round((parseAmount($('#pAmt', sheet).value) || 0) * 100);
        const date = $('#pDate', sheet).value;
        if (!p || !parse(date)) return toast(T.amountsOnly);
        const { undo } = commit({ put: [entry({ t: 'move', amount: p, date, acct: f.acct, to: id })] });
        closeSheet();
        buzz();
        toast(T.paidIt(iso(c.name), pm(p)), undo);
      },
    },
  );
}
const press = (el) => $$(`[data-s="${el.dataset.s}"]`, sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));

/* What the bank says is owed today, when it isn't what the entries add up to. */
function fixSheet(c) {
  const owed = -(balanceNow(L, c.id, now()) || 0);
  openSheet(
    `${head(T.fixOwed, { back: true })}<p class="sub">${T.fixOwedSub(pm(owed))}</p>
    <div class="fld"><label for="xAmt">${T.owedNow}</label><input class="inp big" id="xAmt" inputmode="decimal" autocomplete="off" value="${pm(Math.max(0, owed)).replace(/[^\d.,]/g, '')}"></div>
    <div class="foot"><button type="button" class="btn pri" data-s="ok">${T.save}</button></div>`,
    {
      close: closeSheet,
      back: () => cardSheet(c.id),
      ok: () => {
        const raw = $('#xAmt', sheet).value.trim();
        const n = /^[0٠]+$/.test(raw) ? 0 : parseAmount(raw);
        if (n === null) return toast(T.amountsOnly);
        const { undo } = commit({ put: [entry({ t: 'fix', acct: c.id, amount: -Math.round(n * 100), was: -owed })] });
        closeSheet();
        toast(T.updated, undo);
      },
    },
    '#xAmt',
  );
}

/* ---------- adding and editing ---------- */
export function cardForm(c = null) {
  const f = { bank: '', name: '', last4: '', stDay: '', dueDay: '', minPct: 5, floor: 10000, ...(c || {}) };
  const banks = [...new Set([...BANKS.map((b) => b.name), ...L.cards.map((x) => x.bank)])].filter(Boolean);
  const num = (id, label, val, more = '') => `<div class="fld"><label for="${id}">${label}</label><input class="inp" id="${id}" inputmode="decimal" autocomplete="off" value="${esc(val ?? '')}" ${more}></div>`;
  const egp = (p) => (p ? pm(p).replace(/[^\d.,]/g, '') : '');
  openSheet(
    `${head(c ? T.editCard : T.addCard)}
    <div class="fld"><div class="lab">${T.cardBank}</div><div class="chips">${banks.map((b) => `<button type="button" class="chip" data-s="bank" data-v="${esc(b)}" aria-pressed="${f.bank === b}"><bdi>${esc(nameOf(b))}</bdi></button>`).join('')}<button type="button" class="chip" data-s="other" aria-pressed="${!!f.bank && !banks.includes(f.bank)}">${T.other}</button></div><input class="inp" id="cBank" placeholder="${T.cardBankPh}" aria-label="${T.cardBank}" autocomplete="off" hidden></div>
    <div class="two"><div class="fld"><label for="cName">${T.cardName}</label><input class="inp" id="cName" maxlength="30" autocomplete="off" value="${esc(f.name)}" placeholder="${T.cardNamePh}"></div>
    <div class="fld"><label for="cLast">${T.last4}</label><input class="inp" id="cLast" inputmode="numeric" autocomplete="off" value="${esc(f.last4 || '')}" placeholder="1234"></div></div>
    <p class="note">${T.last4Why}</p>
    <div class="two">${num('cSt', T.stDayQ, f.stDay, 'placeholder="25"')}${num('cDue', T.dueDayQ, f.dueDay, 'placeholder="15"')}</div>
    <p class="note" id="cDays"></p>
    ${num('cLimit', T.cardLimit, egp(f.limit), 'placeholder="0"')}
    ${c ? '' : `<div class="two">${num('cOwed', T.owedNow, '', 'placeholder="0"')}${num('cPay', T.stillDue, '', 'placeholder="0"')}</div><p class="note">${T.stillDueNote}</p>`}
    <details class="more" ${c ? 'open' : ''}><summary>${T.costOfDebt}</summary><div class="two">${num('cMin', T.minPct, f.minPct)}${num('cFloor', T.minFloor, egp(f.floor))}</div><div class="two" style="margin-top:12px">${num('cRate', T.cardRate, f.rate || '', 'placeholder="0"')}<span></span></div><p class="note">${T.costNote}</p></details>
    <p class="err" id="cErr" role="alert"></p>
    <div class="foot"><button type="button" class="btn pri" data-s="save">${c ? T.save : T.addCard}</button></div>`,
    {
      close: closeSheet,
      bank: (el) => {
        f.bank = el.dataset.v;
        $$('[data-s="bank"],[data-s="other"]', sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
        $('#cBank', sheet).hidden = true;
      },
      other: (el) => {
        $$('[data-s="bank"],[data-s="other"]', sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
        $('#cBank', sheet).hidden = false;
        $('#cBank', sheet).focus();
      },
      save,
    },
  );
  const val = (id) => digits($(id, sheet)?.value || '').trim();
  const money = (id) => (val(id) && !/^0+$/.test(val(id)) ? Math.round((parseAmount(val(id)) ?? NaN) * 100) : 0);
  // Only ever the last four, even when a whole number is pasted.
  $('#cLast', sheet).addEventListener('input', (e) => {
    const d = digits(e.target.value).replace(/\D/g, '');
    e.target.value = d.length > 4 ? d.slice(-4) : d;
  });
  $('#cBank', sheet).addEventListener('input', (e) => (f.bank = e.target.value.trim()));
  const dayNum = (id) => {
    const n = +val(id);
    return Number.isInteger(n) && n >= 1 && n <= 31 ? n : null;
  };
  const showDays = () => {
    const st = dayNum('#cSt');
    const due = dayNum('#cDue');
    if (!st || !due) return ($('#cDays', sheet).textContent = T.daysHint);
    const s = lastStatement({ stDay: st }, now());
    $('#cDays', sheet).textContent = T.daysSay(dText(s), dText(dueOf({ dueDay: due }, s)));
  };
  $$('#cSt, #cDue', sheet).forEach((el) => el.addEventListener('input', showDays));
  showDays();
  function save() {
    const err = (m, id) => {
      $('#cErr', sheet).textContent = m;
      if (id) $(id, sheet).focus();
    };
    const stDay = dayNum('#cSt');
    const dueDay = dayNum('#cDue');
    if (!stDay) return err(T.dayWrong, '#cSt');
    if (!dueDay) return err(T.dayWrong, '#cDue');
    const amounts = ['#cLimit', '#cFloor', '#cOwed', '#cPay'].map((id) => [id, money(id)]);
    const wrong = amounts.find(([, p]) => Number.isNaN(p));
    if (wrong) return err(T.amountsOnly, wrong[0]);
    const pctOf = (id) => +val(id).replace(',', '.').replace('%', '') || 0;
    const [limit, floor, owed, due] = amounts.map(([, p]) => p);
    const next = {
      ...(c || { id: `card-${uid()}` }), bank: f.bank, name: $('#cName', sheet).value.trim() || nameOf(f.bank) || T.creditCard, last4: val('#cLast'),
      stDay, dueDay, limit, floor, minPct: pctOf('#cMin'), rate: pctOf('#cRate'),
    };
    if (c) {
      const { undo } = commit({ docs: { cards: L.cards.map((x) => (x.id === c.id ? next : x)) } });
      closeSheet();
      return toast(T.saved, undo);
    }
    const at = tick();
    const all = Math.max(owed, due);
    next.open = { date: now(), at, owed: all, due, s: lastStatement(next, now()) };
    const { undo } = commit({ docs: { cards: [...L.cards, next], ...(next.last4 ? { digits: { ...L.digits, [next.last4]: next.id } } : {}) }, put: [{ id: `fix:${next.id}:${at}`, t: 'fix', first: 1, acct: next.id, date: now(), at, amount: -all }] });
    closeSheet();
    buzz();
    toast(T.addedName(iso(next.name)), undo);
  }
}
