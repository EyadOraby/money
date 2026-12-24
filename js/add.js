// Adding what was spent, in as few taps as it takes: the amount, then what it was, and it's saved.
// Also the line in words, the bank's message, one entry's page, and the lists of entries.
import { ymd, addDays, addMonths, parse } from './model.js';
import { digits, parseAmount } from './parse.js';
import { bankOf } from './catalog.js';
import { CAT, CATS, CATS_IN, planCat } from './cats.js';
import { parseLine, parseMessage, looksLikeMessage, learnMessage, shopCat, CURRENCIES } from './quick.js';
import { monthOf, monthView, rankCats, learned, lastAcct, looksPlanned, allEntries, movesBalance, instTotal, parts, fxCost } from './ledger.js';
import { $, $$, esc, icon, nm, uid, buzz, sheet, openSheet, closeSheet, head, toast, pm, psum, psigned, dayName, dText, dShort, today } from './ui.js';
import { L, state, items, byId, commit, entry, now } from './data.js';
import { T, lang, nameOf, iso } from './i18n.js';

let openAddMenu = () => {};
let openForm = () => {};
export const wireAdd = (o) => ({ openAddMenu, openForm } = o);

/* ---------- names ---------- */
export const catName = (id) => L.own.find((c) => c.id === id)?.name || T.cat[id] || T.cat.other;
const catIcon = (id) => icon(CAT[id]?.icon || 'tag');
export const catBadge = (id, cls = '') => `<span class="cat ${cls}" style="--h:${CAT[id]?.hue ?? 250}">${catIcon(id)}</span>`;
export const outCats = () => [...L.own.filter((c) => !c.gone).map((c) => c.id), ...CATS.map((c) => c.id)];
const plainPlace = (i) => (i.name === 'Cash' ? i.name : i.place || i.name);
/* Every place money can be in or come from: the plan's accounts and the ledger's cards. */
export function places() {
  const acc = items('account');
  const list = acc.map((i) => {
    const p = plainPlace(i);
    const twin = acc.some((x) => x !== i && plainPlace(x) === p);
    return { id: i.id, label: twin && i.name !== p ? `${nameOf(p)} · ${nameOf(i.name)}` : nameOf(p), names: [p, nameOf(p), i.name, nameOf(i.name), ...(bankOf(i.place)?.alias || [])], item: i };
  });
  return list.concat(L.cards.filter((c) => !c.gone).map((c) => ({ id: c.id, label: c.name + (c.last4 ? ` ${T.num('•' + c.last4)}` : ''), names: [c.name, c.bank, ...(bankOf(c.bank)?.alias || [])].filter(Boolean), last4: c.last4, card: true })));
}
export const placeName = (id) => {
  if (!id) return '';
  const p = places().find((x) => x.id === id);
  return p ? p.label : L.cards.find((c) => c.id === id)?.name || T.goneAccount;
};
const lastPlace = (t = 'out') => {
  const list = places();
  const known = new Set(list.map((p) => p.id));
  const cash = list.find((p) => ['Cash', 'Wallet'].includes(p.item?.name));
  return lastAcct(L, known, t) || (t === 'out' ? cash?.id : null) || list[0]?.id || '';
};
const lineOptions = () => ({ today: today(), accounts: places(), learned: learned(L), own: L.own, lastCard: L.cards.find((c) => c.id === lastAcct(L, new Set(L.cards.map((x) => x.id))))?.id });

/* ---------- saving ---------- */
/* Saves new entries and says so, with the way back. */
function saveNew(e, more = {}) {
  const same = looksPlanned(L, planItems(), e);
  const was = warnState(e);
  const { undo } = commit({ put: [e], ...more });
  buzz();
  const warn = warnState(e).filter((w, i) => w.step > was[i].step && w.text).sort((a, b) => b.step - a.step)[0];
  const what = e.t === 'move' ? T.moved(pm(e.amount)) : `${iso(e.note || catName(e.cat))} ${pm(e.amount)}${e.acct ? ` · ${iso(placeName(e.acct))}` : ''}`;
  if (same) {
    // The same payment can't count twice: ask, instead of guessing.
    toast(T.isItPlanned(iso(nameOf(same.item.name)), dShort(same.date)), () => {
      commit({ put: [{ ...L.entries.get(e.id), plan: same.key }], docs: { kinds: { ...L.kinds, [same.item.id]: e.cat } } });
      toast(T.tickedPlan(iso(nameOf(same.item.name))));
    }, T.yesSame, 12000);
  } else toast(warn ? `${what}\n${warn.text}` : what, undo);
}
/* How close the entry's limits are, to say it once: when 80% is reached, and when it's passed. */
function warnState(e) {
  if (e.t !== 'out') return [];
  const v = monthView(L, state.items, monthOf(e.date), now());
  const c = v.cats.find((x) => x.id === e.cat);
  const said = (s, name) => (s?.state === 'over' ? { step: 2, text: T.nowOver(name, psum(-s.room)) } : s?.state === 'near' ? { step: 1, text: T.nowNear(name, T.num(`${Math.floor(s.used * 100)}%`), psum(s.room)) } : { step: 0 });
  return [said(c?.limit != null ? c : null, iso(catName(e.cat))), said(v.all, T.wholeMonth)];
}
const planItems = () => [...items('cost'), ...items('debt')];
// The name a repeating expense gets in the plan: the ready-made one where there is one.
const PLAN_NAME = { rent: 'Rent', bills: 'Bills', groceries: 'Groceries', transport: 'Transport', subs: 'Subscriptions', other: 'Other', salary: 'Salary', freelance: 'Freelance' };

/* ---------- the quick sheet ---------- */
const grouped = (raw) => {
  const t = digits(raw).replace(/\s/g, '');
  const m = /^([\d,]*)(?:(\.)(\d{0,2})\d*)?$/.exec(t);
  if (!m) return raw;
  const int = m[1].replace(/,/g, '').replace(/^0+(?=\d)/, '').slice(0, 10);
  return int.replace(/\B(?=(\d{3})+$)/g, ',') + (m[2] ? (int ? '' : '0') + '.' + m[3] : '');
};
const touchy = () => matchMedia('(pointer: coarse)').matches;

export function quickAdd(init = {}) {
  const q = { t: 'out', text: '', cat: null, date: now(), acct: null, to: null, note: '', monthly: false, panel: 'cats', ...init };
  if (init.amount) q.text = grouped(String(init.amount / 100));
  if (q.acct === null) q.acct = lastPlace(q.t);
  const amount = () => {
    const v = parseAmount(q.text);
    return v ? Math.round(v * 100) : 0;
  };
  const cats = () => (q.t === 'in' ? rankCats(L, new Date(), CATS_IN.map((c) => c.id), 'in') : rankCats(L, new Date(), outCats()));
  let ranked = cats();
  // The categories keep their places while the sheet is open.
  const catGrid = (all) => {
    const show = all ? ranked : ranked.slice(0, q.t === 'in' ? 8 : 7);
    if (q.cat && !show.includes(q.cat)) show[show.length - 1] = q.cat;
    return `<div class="cat-grid ${all ? 'all' : ''}">${show.map((id, k) => `<button type="button" class="cat-b ${k === 0 && !q.cat && !all ? 'guess' : ''}" data-s="cat" data-v="${esc(id)}" aria-pressed="${q.cat === id}">${catBadge(id)}<span>${esc(catName(id))}</span></button>`).join('')}${all ? (q.t === 'in' ? '' : `<button type="button" class="cat-b" data-s="newCat"><span class="cat plain">${icon('plus')}</span><span>${T.newCat}</span></button>`) : q.t === 'in' ? '' : `<button type="button" class="cat-b" data-s="allCats"><span class="cat plain">${icon('dots')}</span><span>${T.allCats}</span></button>`}</div>`;
  };
  const chip = (s, v, label, on) => `<button type="button" class="chip" data-s="${s}" data-v="${esc(v)}" aria-pressed="${!!on}">${label}</button>`;
  const placeChips = (s, cur, skip) => {
    const list = places().filter((p) => p.id !== skip);
    return `<div class="chips">${list.map((p) => chip(s, p.id, `<bdi>${esc(p.label)}</bdi>`, p.id === cur)).join('')}${s === 'acct' && q.t !== 'move' ? chip(s, '', T.noAccount, !cur) : ''}${chip('addAccount', '', `+ ${T.accountOrWallet}`)}</div>`;
  };
  const PANEL = {
    cats: () => (q.t === 'move' ? `<div class="fld"><div class="lab">${T.moveFrom}</div>${placeChips('acct', q.acct, q.to)}</div><div class="fld"><div class="lab">${T.moveTo}</div>${placeChips('to', q.to, q.acct)}</div>` : catGrid(false)),
    allCats: () => catGrid(true),
    newCat: () => `<div class="fld"><label for="qNew">${T.newCatName}</label><div class="with-btn"><input class="inp" id="qNew" maxlength="24" autocomplete="off" enterkeyhint="done"><button type="button" class="btn pri" data-s="saveCat">${T.add}</button></div></div>`,
    date: () => `<div class="fld"><div class="chips">${[0, 1, 2, 3].map((n) => ymd(addDays(today(), -n))).map((d) => chip('day', d, dayName(d), d === q.date)).join('')}</div><input class="inp" type="date" id="qDate" value="${q.date}" aria-label="${T.orPickDate}"></div>`,
    acct: () => `<div class="fld"><div class="lab">${q.t === 'in' ? T.intoAccount : T.paidFrom}</div>${placeChips('acct', q.acct)}</div>`,
    note: () => `<div class="fld"><label for="qNote">${T.note}</label><div class="with-btn"><input class="inp" id="qNote" value="${esc(q.note)}" maxlength="80" autocomplete="off" enterkeyhint="done" placeholder="${T.notePh}"><button type="button" class="btn" data-s="back1">${T.ok}</button></div></div>`,
    fx: () => fxFields(q.fx),
    inst: () => `${instFields(q)}<div class="two"><button type="button" class="btn" data-s="noInst">${T.payAtOnce}</button><button type="button" class="btn" data-s="back1">${T.ok}</button></div>`,
  };
  const more = () => {
    if (q.t === 'move') return `<div class="qa-more">${dateBtn()}</div>`;
    const b = (p, label, on) => `<button type="button" class="more-b ${on ? 'on' : ''}" data-s="panel" data-v="${p}" aria-expanded="${q.panel === p}">${label}</button>`;
    return `<div class="qa-more">${dateBtn()}${b('acct', q.acct ? `<bdi>${esc(L.cards.find((c) => c.id === q.acct)?.name || placeName(q.acct))}</bdi>` : T.noAccount)}${b('note', q.note ? `<bdi>${esc(q.note)}</bdi>` : T.note, q.note)}${q.t === 'out' && L.cards.some((c) => c.id === q.acct) ? b('inst', q.inst ? T.nMonths(q.inst.n) : T.inParts, q.inst) : `<button type="button" class="more-b ${q.monthly ? 'on' : ''}" data-s="monthly" aria-pressed="${q.monthly}">${T.freq.monthly}</button>`}</div>`;
  };
  const dateBtn = () => `<button type="button" class="more-b" data-s="panel" data-v="date" aria-expanded="${q.panel === 'date'}">${dayName(q.date)}</button>`;
  const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];
  const needsSave = () => q.t === 'move' || q.cat || q.msg;

  function draw(focus) {
    const types = [['out', T.expense], ['in', T.incomeOne], ['move', T.move]];
    openSheet(
      `<div class="qa"><div class="sh-h"><button type="button" class="ic" data-s="close" aria-label="${T.close}">${icon('close')}</button><div class="seg" role="group" aria-label="${T.whichMoney}">${types.map(([t, l]) => `<button type="button" data-s="type" data-v="${t}" aria-pressed="${q.t === t || (t === 'out' && q.t === 'back')}">${l}</button>`).join('')}</div><button type="button" class="ic" data-s="menu" aria-label="${T.addElse}">${icon('dots')}</button></div>
      ${q.msg ? `<div class="qa-msg">${q.t === 'back' ? T.isRefund + ' ' : ''}${q.dup ? `<b class="neg">${T.already}</b>` : q.taught ? T.readTaught : T.readGuess}${q.last4 && !q.acct ? `<br>${T.unknownCard(T.num('•' + q.last4))}` : ''}</div>` : q.t === 'back' ? `<div class="qa-msg">${T.isRefund}</div>` : ''}
      <label class="qa-amt"><input id="qAmt" ${touchy() ? 'inputmode="none"' : 'inputmode="decimal"'} autocomplete="off" enterkeyhint="done" value="${esc(q.text)}" placeholder="0" aria-label="${T.amountInEgp}"><span>${T.cur}</span></label>
      ${more()}
      <div class="qa-mid" id="qMid">${PANEL[q.panel]()}</div>
      ${q.msg && !q.taught ? `<label class="tick"><input type="checkbox" id="qLearn" ${q.learn !== false ? 'checked' : ''}><span>${T.learnThis}</span></label>` : ''}
      ${needsSave() ? `<button type="button" class="btn pri" data-s="save" id="qSave">${T.save}</button>` : q.panel !== 'cats' ? '' : `<button type="button" class="qa-line" data-s="line">${icon('text')}<span>${T.typeOrPaste}</span></button>`}
      <div class="keys" dir="ltr">${KEYS.map((k) => `<button type="button" data-s="key" data-v="${k}" ${k === 'del' ? `aria-label="${T.erase}"` : ''}>${k === 'del' ? icon('erase') : k}</button>`).join('')}</div></div>`,
      actions,
      focus || (touchy() ? null : '#qAmt'),
    );
    mount();
  }
  function mount() {
    const inp = $('#qAmt', sheet);
    const upd = () => {
      q.text = inp.value;
      inp.classList.toggle('long', q.text.length > 9);
      const b = $('#qSave', sheet);
      if (b) b.disabled = !ready();
      if (q.panel === 'inst') partsNow();
    };
    inp.addEventListener('input', () => {
      if (!/[a-z\u0600-\u06ff]/i.test(digits(inp.value).replace(/[٠-٩]/g, ''))) inp.value = grouped(inp.value);
      upd();
    });
    inp.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      if (needsSave() && ready()) save();
      else $('.cat-b', sheet)?.focus();
    });
    upd();
    $('#qDate', sheet)?.addEventListener('change', (e) => {
      if (!parse(e.target.value)) return;
      q.date = e.target.value;
      to('cats');
    });
    const note = $('#qNote', sheet);
    note?.addEventListener('input', () => (q.note = note.value.trim()));
    note?.addEventListener('keydown', (e) => e.key === 'Enter' && to('cats'));
    $('#qNew', sheet)?.addEventListener('keydown', (e) => e.key === 'Enter' && actions.saveCat());
    $('#qLearn', sheet)?.addEventListener('change', (e) => (q.learn = e.target.checked));
    if (q.panel === 'inst') mountInst(q, partsNow);
    if (q.panel === 'fx') mountFx(q.fx, (p) => {
      inp.value = p ? grouped(String(p / 100)) : '';
      upd();
    });
  }
  const partsNow = () => {
    const out = $('#instEcho', sheet);
    if (out) out.innerHTML = instEcho({ t: 'out', date: q.date, amount: amount(), inst: q.inst });
  };
  const ready = () => amount() > 0 && (q.t !== 'move' || (q.acct && q.to && q.acct !== q.to)) && (q.t === 'move' || !!q.cat);
  const to = (panel, focus) => {
    q.panel = panel;
    draw(focus);
  };
  function save() {
    const p = amount();
    if (!p) return hint();
    const e = entry({ t: q.t, amount: p, date: q.date, acct: q.acct || '', ...(q.t === 'move' ? { to: q.to } : { cat: q.cat, note: q.note }), ...(q.fx ? { fx: q.fx } : {}), ...(q.inst?.n > 1 && q.t === 'out' && L.cards.some((c) => c.id === q.acct) ? { inst: q.inst } : {}), ...(q.last4 ? { last4: q.last4 } : {}) });
    const docs = {};
    let plan = [];
    if (q.monthly && (q.t === 'out' || q.t === 'in')) {
      const id = uid();
      plan = [{ add: { id, kind: q.t === 'in' ? 'income' : 'cost', name: q.note || PLAN_NAME[q.cat] || catName(q.cat), amount: String(p / 100), freq: 'monthly', start: q.date, end: '' } }];
      e.plan = `${id}@${q.date}`;
      if (planCat(plan[0].add) !== q.cat) docs.kinds = { ...L.kinds, [id]: q.cat };
    }
    if (q.msg) {
      if (q.last4 && q.acct && L.digits[q.last4] !== q.acct) docs.digits = { ...L.digits, [q.last4]: q.acct };
      if (!q.taught && q.learn !== false) {
        const got = learnMessage(q.msg, { amount: q.fx ? q.fx.amount : p, shop: q.shop, last4: q.last4, date: q.date, t: q.t }, today());
        if (got) docs.tmpl = [...L.tmpl, { id: uid(), ...got.template }].slice(-40);
      }
    }
    closeSheet();
    saveNew(e, { docs, items: plan });
  }
  const hint = () => {
    const a = $('.qa-amt', sheet);
    a.classList.remove('nudge');
    void a.offsetWidth;
    a.classList.add('nudge');
    $('#qAmt', sheet).focus();
  };
  const actions = {
    close: closeSheet,
    menu: () => openAddMenu(),
    type: (el) => {
      if (q.t === el.dataset.v) return;
      q.t = el.dataset.v;
      q.cat = null;
      q.acct = q.t === 'move' ? places().find((p) => !p.card)?.id || '' : lastPlace(q.t);
      q.to = null;
      ranked = cats();
      to('cats');
    },
    key: (el) => {
      const inp = $('#qAmt', sheet);
      const k = el.dataset.v;
      inp.value = k === 'del' ? inp.value.slice(0, -1) : inp.value + k;
      if (/^[\d,]{0,}\.\d{3}$/.test(inp.value)) inp.value = inp.value.slice(0, -1);
      inp.dispatchEvent(new Event('input'));
      navigator.vibrate?.(5);
    },
    cat: (el) => {
      q.cat = el.dataset.v;
      // The amount first, as usual: this tap saves it. The other way round: a Save button appears.
      if (amount() && !q.msg && q.panel !== 'fx') return save();
      to('cats');
    },
    allCats: () => to('allCats'),
    newCat: () => to('newCat', '#qNew'),
    saveCat: () => {
      const name = $('#qNew', sheet).value.trim();
      if (!name) return;
      const id = L.own.find((c) => c.name.toLowerCase() === name.toLowerCase())?.id || `own-${uid()}`;
      if (!L.own.some((c) => c.id === id)) commit({ docs: { own: [...L.own, { id, name }] } });
      q.cat = id;
      ranked = cats();
      if (amount() && !q.msg) return save();
      to('cats');
    },
    iN: (el) => {
      q.inst.n = +el.dataset.v;
      draw();
    },
    iWait: (el) => {
      q.inst.wait = +el.dataset.v;
      draw();
    },
    noInst: () => {
      delete q.inst;
      to('cats');
    },
    panel: (el) => {
      const p = el.dataset.v;
      if (p === 'inst') q.inst ||= { n: 12, fee: 0, rate: 0, wait: 0 };
      to(q.panel === p ? 'cats' : p, p === 'note' && q.panel !== 'note' ? '#qNote' : null);
    },
    back1: () => to('cats'),
    day: (el) => {
      q.date = el.dataset.v;
      to('cats');
    },
    acct: (el) => {
      q.acct = el.dataset.v;
      if (q.t === 'move') draw();
      else to('cats');
    },
    to: (el) => {
      q.to = el.dataset.v;
      draw();
    },
    addAccount: () => openForm('account'),
    monthly: () => {
      q.monthly = !q.monthly;
      draw();
    },
    line: () => lineSheet(),
    save,
  };
  draw();
}

/* ---------- another currency ---------- */
const lastFx = (cur) => allEntries(L).find((e) => e.fx?.cur === cur)?.fx;
export function fxFields(fx) {
  const was = lastFx(fx.cur) || {};
  fx.rate ??= was.rate || '';
  fx.fee ??= was.fee || '';
  return `<div class="fx"><div class="fld"><label for="fxAmt">${T.inCurrency}</label><div class="with-btn"><input class="inp" id="fxAmt" inputmode="decimal" autocomplete="off" value="${fx.amount ? fx.amount / 100 : ''}"><select class="inp" id="fxCur" aria-label="${T.currency}">${CURRENCIES.map((c) => `<option ${c === fx.cur ? 'selected' : ''}>${c}</option>`).join('')}</select></div></div>
    <div class="two"><div class="fld"><label for="fxRate">${T.fxRate}</label><input class="inp" id="fxRate" inputmode="decimal" autocomplete="off" value="${esc(fx.rate)}"></div><div class="fld"><label for="fxFee">${T.fxFee}</label><input class="inp" id="fxFee" inputmode="decimal" autocomplete="off" value="${esc(fx.fee)}" placeholder="0"></div></div><p class="note">${T.fxNote}</p></div>`;
}
export function mountFx(fx, set) {
  const upd = () => {
    fx.amount = Math.round((parseAmount($('#fxAmt', sheet).value) || 0) * 100);
    fx.cur = $('#fxCur', sheet).value;
    fx.rate = digits($('#fxRate', sheet).value).replace(',', '.').trim();
    fx.fee = digits($('#fxFee', sheet).value).replace(',', '.').trim();
    if (fx.amount && +fx.rate > 0) set(fxCost(fx));
  };
  $$('#fxAmt, #fxCur, #fxRate, #fxFee', sheet).forEach((el) => el.addEventListener('input', upd));
  upd();
}

/* ---------- in words, or a bank's message ---------- */
export function lineSheet(text = '') {
  const read = () => {
    const raw = $('#lineIn', sheet).value;
    if (!raw.trim()) return null;
    return looksLikeMessage(raw) ? { msg: raw } : parseLine(raw, lineOptions());
  };
  const bits = (r) => [r.amount ? T.withCur(pm(r.amount)) : r.fx ? `${pm(r.fx.amount)} ${r.fx.cur}` : '', r.t === 'back' ? T.refund : r.t === 'in' ? T.incomeOne : '', r.cat ? catName(r.cat) : T.pickNext, r.note, r.acct ? placeName(r.acct) : '', r.date !== now() ? dayName(r.date) : ''].filter(Boolean);
  const go = () => {
    const r = read();
    if (!r) return toast(T.lineNeeds);
    if (r.msg) return fromMessage(r.msg);
    const acct = r.acct ?? lastPlace(r.t);
    if (r.cat && r.amount) {
      closeSheet();
      return saveNew(entry({ t: r.t, amount: r.amount, date: r.date, acct, cat: r.cat, note: r.note }));
    }
    quickAdd({ t: r.t, amount: r.amount, date: r.date, acct, cat: r.cat, note: r.note, ...(r.fx ? { fx: r.fx, panel: 'fx' } : {}) });
  };
  openSheet(
    `${head(T.typeOrPaste, { back: true })}<div class="fld"><textarea class="inp say" id="lineIn" rows="3" enterkeyhint="done" autocapitalize="off" placeholder="${T.sayPh}" aria-label="${T.typeOrPaste}">${esc(text)}</textarea><div class="got" id="lineGot"></div></div>
    <button type="button" class="btn pri" data-s="go" id="lineGo">${T.add}</button>
    <p class="note">${T.sayNote}</p><p class="note">${T.msgNote}</p>`,
    { back: () => quickAdd(), close: closeSheet, go },
    '#lineIn',
  );
  const inp = $('#lineIn', sheet);
  const upd = () => {
    const r = read();
    $('#lineGot', sheet).innerHTML = !r ? '' : r.msg ? `<span>${T.isMessage}</span>` : bits(r).map((b) => `<span><bdi>${esc(b)}</bdi></span>`).join('');
    $('#lineGo', sheet).textContent = r?.msg ? T.readIt : T.add;
  };
  inp.addEventListener('input', upd);
  inp.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' || e.shiftKey) return;
    e.preventDefault();
    go();
  });
  upd();
}
/* A message is only read; saving it waits for the user's tap. */
export function fromMessage(text) {
  const r = parseMessage(text, { today: today(), templates: L.tmpl });
  if (r.code) return toast(T.isCode);
  const known = places();
  const acct = r.last4 ? L.digits[r.last4] || known.find((p) => p.last4 === r.last4)?.id : null;
  const cat = r.shop && r.t !== 'in' ? shopCat(r.shop, { learned: learned(L), own: L.own }) : r.t === 'in' ? 'otherin' : null;
  const dup = allEntries(L).some((e) => e.date === r.date && (e.amount === r.amount || (r.fx && e.fx?.amount === r.fx.amount)) && (!r.shop || e.note === r.shop));
  if (!r.amount && !r.fx) toast(T.noAmount);
  quickAdd({
    t: r.t, amount: r.amount, date: r.date, cat: r.t === 'move' ? null : cat, note: r.shop || '', shop: r.shop, last4: r.last4, taught: r.taught, msg: text, dup,
    ...(r.t === 'move' ? { acct: known.find((p) => !p.card)?.id || '', to: known.some((p) => p.id === acct) ? acct : null } : { acct: known.some((p) => p.id === acct) ? acct : r.last4 ? '' : null }),
    ...(r.fx ? { fx: { ...r.fx }, panel: 'fx' } : {}),
  });
}

/* ---------- lists of entries ---------- */
const SIGN = { out: -1, back: 1, in: 1, ungoal: 1, goal: -1 };
export function entryRow(e, p) {
  const move = e.t === 'move' || e.t === 'fix';
  const badge = move ? `<span class="cat plain">${icon(e.t === 'fix' ? 'check' : 'move')}</span>` : e.goal ? `<span class="cat" style="--h:178">${icon('target')}</span>` : catBadge(e.cat);
  const goal = e.goal && (e.goal === 'save' ? { name: T.savings } : L.goals.find((g) => g.id === e.goal));
  const title = e.t === 'move' ? `<bdi>${esc(placeName(e.acct))}</bdi> ${T.arrow} <bdi>${esc(placeName(e.to))}</bdi>` : e.t === 'fix' ? T.balanceSet : goal || e.goal ? `<bdi>${esc(goal?.name || T.aGoal)}</bdi>` : e.note ? nm(e.note) : esc(catName(e.cat));
  const sub = [
    e.t === 'move' ? (L.cards.some((c) => c.id === e.to) ? T.cardPaid : T.move) : e.t === 'back' ? T.refund : e.goal ? (e.t === 'goal' ? T.putAside : T.takenBack) : e.note && e.cat ? catName(e.cat) : '',
    !move && e.acct ? `\u2068${placeName(e.acct)}\u2069` : e.t === 'fix' ? `\u2068${placeName(e.acct)}\u2069` : '',
    p && p.n > 1 ? T.partOf(p.k + 1, p.n) : '',
    e.fx ? T.num(`${pm(e.fx.amount)} ${e.fx.cur}`) : '',
  ].filter(Boolean).join(' · ');
  const sign = SIGN[e.t];
  const v = p ? p.amount * (e.t === 'back' ? -1 : 1) : e.amount;
  return `<li><button type="button" class="en" data-entry="${esc(e.id)}">${badge}<span class="w">${title}<small>${esc(sub)}</small></span><span class="a ${sign > 0 ? 'pos' : ''}"><span class="amt num">${esc(sign > 0 ? psigned(v) : pm(v))}</span></span></button></li>`;
}
/* Rows under their days, newest day first. `list`: [{ e, p? , date }] */
export function byDay(list) {
  const days = new Map();
  for (const x of list) {
    const d = x.date || x.e.date;
    if (!days.has(d)) days.set(d, []);
    days.get(d).push(x);
  }
  return [...days].sort((a, b) => (a[0] < b[0] ? 1 : -1)).map(([d, xs]) => {
    const spent = xs.reduce((s, { e, p }) => s + (e.t === 'out' || e.t === 'back' ? (p ? p.amount : e.t === 'back' ? -e.amount : e.amount) : 0), 0);
    return `<div class="day-h"><h3>${dayName(d)}</h3>${spent ? `<span class="amt num">${esc(Math.abs(spent) < 10000 ? pm(spent) : psum(spent))}</span>` : ''}</div><ul class="ens">${xs.map(({ e, p }) => entryRow(e, p)).join('')}</ul>`;
  }).join('');
}

/* ---------- one entry: look, change, delete ---------- */
export function entrySheet(id) {
  const was = L.entries.get(id);
  if (!was) return;
  const e = structuredClone(was);
  const spend = e.t === 'out' || e.t === 'back';
  const canEdit = ['out', 'back', 'in', 'move'].includes(e.t);
  const plan = e.plan ? byId(e.plan.slice(0, e.plan.lastIndexOf('@'))) : null;
  const pick = (s, v, label, on) => `<button type="button" class="chip" data-s="${s}" data-v="${esc(v)}" aria-pressed="${!!on}">${label}</button>`;
  const placeRow = (s, cur) => {
    const list = places();
    const gone = cur && !list.some((p) => p.id === cur);
    return `<div class="chips">${list.map((p) => pick(s, p.id, `<bdi>${esc(p.label)}</bdi>`, p.id === cur)).join('')}${gone ? pick(s, cur, esc(placeName(cur)), true) : ''}${e.t === 'move' ? '' : pick(s, '', T.noAccount, !cur)}</div>`;
  };
  function draw() {
    const cats = e.t === 'in' ? CATS_IN.map((c) => c.id) : outCats();
    const facts = [];
    if (plan) facts.push(T.fromPlan(iso(nameOf(plan.name)), dText(e.plan.slice(e.plan.lastIndexOf('@') + 1).slice(0, 10))));
    if (e.acct && canEdit && !movesBalance(L, was, now())) facts.push(was.date > now() ? T.notYet : T.balanceKnew);
    if (e.t === 'fix') facts.push(e.first ? T.fixFirst : e.was !== undefined ? T.fixFrom(pm(e.was)) : T.fixWhy);
    const i = e.inst;
    openSheet(
      `${head(e.t === 'fix' ? T.balanceSet : e.goal ? T.aGoal : e.t === 'move' ? T.move : e.t === 'in' ? T.incomeOne : e.t === 'back' ? T.refund : T.expense)}
      <label class="qa-amt"><input id="eAmt" inputmode="decimal" autocomplete="off" value="${grouped(String(Math.abs(e.amount) / 100))}" aria-label="${T.amountInEgp}" ${canEdit ? '' : 'readonly'}><span>${T.cur}</span></label>
      ${facts.map((f) => `<p class="note" style="margin:0">${esc(f)}</p>`).join('')}
      ${!canEdit ? `<div class="sub">${[e.acct ? placeName(e.acct) : '', dText(e.date)].filter(Boolean).map(esc).join(' · ')}</div>` : `
      ${e.t === 'move'
        ? `<div class="fld"><div class="lab">${T.moveFrom}</div>${placeRow('acct', e.acct)}</div><div class="fld"><div class="lab">${T.moveTo}</div>${placeRow('to', e.to)}</div>`
        : `<div class="fld"><div class="lab">${e.t === 'in' ? T.what : T.whatFor}</div><div class="cat-row">${cats.map((c) => `<button type="button" class="cat-b" data-s="cat" data-v="${esc(c)}" aria-pressed="${c === e.cat}">${catBadge(c)}<span>${esc(catName(c))}</span></button>`).join('')}</div></div>
      <div class="fld"><label for="eNote">${T.note}</label><input class="inp" id="eNote" maxlength="80" autocomplete="off" value="${esc(nameOf(e.note))}" placeholder="${T.notePh}"></div>
      <div class="fld"><div class="lab">${e.t === 'in' ? T.intoAccount : T.paidFrom}</div>${placeRow('acct', e.acct)}</div>`}
      <div class="fld"><label for="eDate">${T.date}</label><input class="inp" type="date" id="eDate" value="${e.date}"></div>
      ${spend ? `<div class="chips">${pick('refund', '', T.wasRefund, e.t === 'back')}${e.t === 'out' ? pick('inst', '', T.inParts, !!i) : ''}${pick('fx', '', T.otherCurrency, !!e.fx)}</div>` : ''}
      ${i ? instFields(e) : ''}${e.fx ? fxFields(e.fx) : ''}`}
      <p class="err" id="eErr" role="alert"></p>
      <div class="foot"><div class="${canEdit ? 'two' : ''}"><button type="button" class="btn dan" data-s="del">${e.t === 'skip' ? T.undo : T.del}</button>${canEdit ? `<button type="button" class="btn pri" data-s="save">${T.save}</button>` : ''}</div></div>`,
      actions,
    );
    const a = $('#eAmt', sheet);
    a.classList.toggle('long', a.value.length > 9);
    if (!canEdit) return;
    a.addEventListener('input', () => {
      if (!/[a-z\u0621-\u064a]/i.test(a.value)) a.value = grouped(a.value);
      a.classList.toggle('long', a.value.length > 9);
      e.amount = Math.round((parseAmount(a.value) || 0) * 100);
      showParts();
    });
    $('#eDate', sheet).addEventListener('change', (x) => {
      e.date = x.target.value;
      showParts();
    });
    const n = $('#eNote', sheet);
    // A ready-made name that wasn't touched stays saved as it was.
    n?.addEventListener('input', () => (e.note = n.value.trim() === nameOf(was.note) ? was.note : n.value.trim()));
    if (e.inst) mountInst(e, showParts);
    if (e.fx) mountFx(e.fx, (p) => {
      e.amount = p;
      a.value = grouped(String(p / 100));
    });
  }
  const showParts = () => {
    const out = $('#instEcho', sheet);
    if (out) out.innerHTML = instEcho(e);
  };
  const actions = {
    close: closeSheet,
    cat: (el) => {
      e.cat = el.dataset.v;
      $$('.cat-row .cat-b', sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
    },
    acct: (el) => press(el, 'acct'),
    to: (el) => press(el, 'to'),
    refund: () => {
      e.t = e.t === 'back' ? 'out' : 'back';
      if (e.t === 'back') delete e.inst;
      redraw();
    },
    inst: () => {
      if (e.inst) delete e.inst;
      else e.inst = { n: 12, fee: 0, rate: 0, wait: 0 };
      redraw('#iN');
    },
    iN: (el) => {
      e.inst.n = +el.dataset.v;
      redraw('#iN');
    },
    iWait: (el) => {
      e.inst.wait = +el.dataset.v;
      redraw('#iN');
    },
    fx: () => {
      if (e.fx) delete e.fx;
      else e.fx = { cur: 'USD', amount: 0 };
      redraw('#fxAmt');
    },
    del: () => {
      const { undo } = commit({ del: [id] });
      closeSheet();
      toast(T.deletedOne, undo);
    },
    save: () => {
      const err = (m) => ($('#eErr', sheet).textContent = m);
      if (!e.amount) return err(T.amountsOnly);
      if (!parse(e.date)) return err(T.fillIn([T.need.start]));
      if (e.t === 'move' && (!e.acct || !e.to || e.acct === e.to)) return err(T.moveTwo);
      if (e.inst && !(e.inst.n > 1)) return err(T.instMonths);
      if (e.date !== was.date) delete e.live;
      const { undo } = commit({ put: [e] });
      closeSheet();
      toast(T.saved, undo);
    },
  };
  const press = (el, f) => {
    e[f] = el.dataset.v;
    $$(`[data-s="${f}"]`, sheet).forEach((b) => b.setAttribute('aria-pressed', String(b === el)));
  };
  const redraw = (see) => {
    const y = sheet.scrollTop;
    draw();
    sheet.scrollTop = y;
    if (see) $(see, sheet)?.scrollIntoView({ block: 'center' });
  };
  draw();
}
function mountInst(e, showParts) {
  const i = e.inst;
  $('#iFee', sheet).addEventListener('input', (x) => ((i.fee = Math.round((parseAmount(x.target.value) || 0) * 100)), showParts()));
  $('#iRate', sheet).addEventListener('input', (x) => ((i.rate = +digits(x.target.value).replace(',', '.') || 0), showParts()));
  $('#iN', sheet).addEventListener('input', (x) => {
    i.n = Math.min(120, Math.max(0, parseInt(digits(x.target.value), 10) || 0));
    $$('[data-s="iN"]', sheet).forEach((b) => b.setAttribute('aria-pressed', String(+b.dataset.v === i.n)));
    showParts();
  });
  showParts();
}
const instFields = (e) => {
  const i = e.inst;
  return `<div class="inst"><div class="fld"><label for="iN">${T.instHow}</label><div class="chips">${[3, 6, 12, 18, 24, 36].map((n) => `<button type="button" class="chip" data-s="iN" data-v="${n}" aria-pressed="${i.n === n}">${n}</button>`).join('')}<input class="inp small" id="iN" inputmode="numeric" value="${i.n || ''}"></div></div>
  <div class="two"><div class="fld"><label for="iFee">${T.instFee}</label><input class="inp" id="iFee" inputmode="decimal" value="${i.fee ? i.fee / 100 : ''}" placeholder="0" autocomplete="off"></div><div class="fld"><label for="iRate">${T.instRate}</label><input class="inp" id="iRate" inputmode="decimal" value="${i.rate || ''}" placeholder="0" autocomplete="off"></div></div>
  <div class="fld"><div class="lab">${T.instFirst}</div><div class="chips">${[0, 1].map((w) => `<button type="button" class="chip" data-s="iWait" data-v="${w}" aria-pressed="${(i.wait || 0) === w}">${w ? T.nextMonth : T.sameMonth}</button>`).join('')}</div></div>
  <div class="echo" id="instEcho"></div></div>`;
};
function instEcho(e) {
  if (!(e.inst?.n > 1) || !e.amount || !parse(e.date)) return '';
  const p = parts(e);
  const extra = instTotal(e) - e.amount;
  return T.instEcho(pm(p.at(-1).amount), p.length, p[0].amount !== p.at(-1).amount ? pm(p[0].amount) : '', dText(p.at(-1).date), extra ? pm(extra) : '');
}
