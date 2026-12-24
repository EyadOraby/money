// Everything saved on this device, and the one way to change it.
//   the plan    'money-v1' in localStorage: CDs, funds, accounts, income, costs, debts. Its form never changes,
//               so any version of the app can read it.
//   the ledger  IndexedDB (js/store.js): what really happened, cards, limits, goals (js/ledger.js).
// They meet in two places. An account's balance in the plan follows the ledger's entries; and a payment of a
// debt lowers what is owed. If the plan's balance is changed by anyone else (an earlier version of the app, an
// opened backup, the form), that is taken as what the account really holds now, and counting goes on from there.
import { ymd, normalizeBackup } from './model.js';
import { emptyLedger, touch, DOCS, toP, fromP, factOf, payDebt, unpayDebt, autoFacts, balanceNow, readLedger, ledgerData } from './ledger.js';
import * as store from './store.js';
import { today, toast } from './ui.js';
import { T } from './i18n.js';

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

export let state = loadState();
export let prices = readJson(PRICES_KEY, null);
export let meta = readJson(META_KEY, {});
export let L = emptyLedger();
/* False when this browser can't keep the ledger (some private windows): entries then last until the page closes. */
export let ledgerKept = true;
export const items = (k) => state.items.filter((i) => i.kind === k);
export const byId = (id) => state.items.find((i) => i.id === id);
export const now = () => ymd(today());

let render = () => {};
export const onRender = (f) => (render = f);

export const setMeta = (patch) => {
  meta = { ...meta, ...patch };
  writeJson(META_KEY, meta);
};
export const setPrices = (p) => {
  prices = p;
  writeJson(PRICES_KEY, p);
};

let askedPersist = false;
function askToKeep() {
  if (askedPersist || !navigator.storage?.persist) return;
  askedPersist = true;
  navigator.storage.persist().catch(() => {});
}
function saveItems() {
  if (!writeJson(KEY, state)) return toast(T.notSaved), false;
  askToKeep();
  return true;
}

/* ---------- the ledger ---------- */
const channel = 'BroadcastChannel' in globalThis ? new BroadcastChannel('money-ledger') : null;
let queue = Promise.resolve();
// Nothing is written before the ledger was read: a list saved without having seen the old one would replace it.
let wasRead = false;
/* Writes one after the other; tells the other open tabs once it's safely stored. */
function persist(change) {
  if (!wasRead) {
    // A moment later, so it isn't covered by the message that the entry was added.
    return Promise.resolve().then(() => (toast(T.notSaved), false));
  }
  queue = queue.then(() => store.write(change)).then(
    () => (channel?.postMessage('changed'), true),
    (err) => {
      console.warn('ledger not saved', err);
      ledgerKept = false;
      toast(T.notSaved);
      return false;
    },
  );
  return queue;
}
let lastAt = 0;
/* When something was entered. Always later than everything before it, even if the phone's clock is set back. */
export const tick = () => (lastAt = Math.max(Date.now(), lastAt + 1));

/* Changes to the plan that go with a change to the ledger: { id, set } , { id, remove: true } or { add: item, at }. Returns the way back. */
function patchItems(list) {
  const back = [];
  for (const p of list) {
    if (p.add) {
      if (!byId(p.add.id)) {
        state.items.splice(p.at ?? state.items.length, 0, { ...p.add });
        back.unshift({ id: p.add.id, remove: true });
      }
      continue;
    }
    const i = byId(p.id);
    if (!i) continue;
    if (p.remove) {
      const at = state.items.indexOf(i);
      state.items.splice(at, 1);
      back.unshift({ add: i, at });
    } else {
      const was = {};
      for (const [k, v] of Object.entries(p.set)) {
        was[k] = i[k];
        if (v === undefined) delete i[k];
        else i[k] = v;
      }
      back.unshift({ id: p.id, set: was });
    }
  }
  return back;
}

/* Brings the balances in the plan and the ledger together. Returns what changed in the ledger.
   `wrote` remembers the balance this app last put in the plan, and until that is stored too, the one before it:
   if the page is closed between the two, neither is mistaken for a balance somebody else typed. */
function sync() {
  const day = now();
  const put = [];
  let wrote = L.wrote;
  let plan = false;
  for (const i of items('account')) {
    const said = toP(i.balance);
    const counted = balanceNow(L, i.id, day);
    if (counted !== null && counted === said) {
      if (wrote[i.id]?.now !== said) wrote = { ...wrote, [i.id]: { now: said } };
    } else if (counted !== null && wrote[i.id] && (wrote[i.id].now === said || wrote[i.id].was === said)) {
      i.balance = fromP(counted);
      wrote = { ...wrote, [i.id]: { now: counted, was: said } };
      plan = true;
    } else {
      const at = tick();
      const fix = { id: `fix:${i.id}:${at}`, t: 'fix', acct: i.id, date: day, at, amount: said, ...(counted === null ? { first: 1 } : { was: counted }) };
      L.entries.set(fix.id, fix);
      put.push(fix);
      touch(L);
      wrote = { ...wrote, [i.id]: { now: said } };
    }
  }
  const docs = wrote === L.wrote ? {} : { wrote };
  L.wrote = wrote;
  return { put, docs, plan };
}

/* Stores the plan after the ledger is stored, then forgets the balances before. */
function settle(docs = {}) {
  if (!saveItems()) return;
  if (Object.values(L.wrote).some((w) => 'was' in w)) {
    L.wrote = Object.fromEntries(Object.entries(L.wrote).map(([k, w]) => [k, { now: w.now }]));
    docs = { ...docs, wrote: L.wrote };
  }
  if (Object.keys(docs).length) persist({ docs });
}

/* What a planned payment's entry does to its debt. The date that counts is the planned one. */
const planOf = (e) => {
  const cut = (e?.plan || '').lastIndexOf('@');
  return cut > 0 ? { item: byId(e.plan.slice(0, cut)), date: e.plan.slice(cut + 1, cut + 11), end: e.plan.endsWith('#end') } : null;
};
function debtPatches(before, after) {
  const out = [];
  let links = L.links;
  const a = planOf(before);
  const b = planOf(after);
  if (a?.item?.kind === 'debt') out.push({ id: a.item.id, set: unpayDebt(a.item, a.date, before.t === 'skip' ? 0 : before.amount) });
  if (b?.item?.kind === 'debt') {
    const from = out.length && a.item === b.item ? { ...b.item, ...out[0].set } : b.item;
    const day = Math.max(+(links[b.item.id] || 0), +b.date.slice(8));
    if (links[b.item.id] !== day) links = { ...links, [b.item.id]: day };
    out.push({ id: b.item.id, set: payDebt(from, b.date, after.t === 'skip' ? 0 : after.amount, day) });
  }
  return { out, links };
}

/* The one way to change anything. { put, del, docs, items }: entries to save, ids to delete, lists to
   replace, changes to the plan. Everything is on the page at once and stored right after.
   Returns { undo, stored }: undo() puts it all back, `stored` tells when it is safe on the device. */
export function commit({ put = [], del = [], docs = {}, items: plan = [] }, { quiet = false } = {}) {
  const wasEntries = new Map([...put.map((e) => e.id), ...del].map((id) => [id, L.entries.get(id)]));
  let extra = [];
  const newDocs = { ...docs };
  for (const [id, e] of wasEntries) {
    const { out, links } = debtPatches(e, put.find((x) => x.id === id));
    extra = extra.concat(out);
    // One at a time: the next one must see the debt as this one left it.
    if (out.length) {
      extra.back = [...patchItems(out), ...(extra.back || [])];
      if (links !== L.links) L.links = newDocs.links = links;
    }
  }
  const wasDocs = Object.fromEntries(Object.keys(newDocs).filter((k) => k !== 'links').map((k) => [k, L[k]]));
  const back = [...patchItems(plan), ...(extra.back || [])];
  for (const e of put) L.entries.set(e.id, e);
  for (const id of del) L.entries.delete(id);
  Object.assign(L, newDocs);
  touch(L);
  const s = sync();
  const changedPlan = s.plan || plan.length || extra.length;
  // The changes to the plan are stored with the entries first; if the page is closed in between, start() finishes them.
  const pending = plan.concat(extra);
  const stored = persist({ put: put.concat(s.put), del, docs: { ...newDocs, ...s.docs, pending: pending.length ? pending : undefined } });
  const all = stored.then((ok) => {
    if (changedPlan && ok) settle(ok && pending.length ? { pending: undefined } : {});
    if (ok) askToKeep();
    return ok;
  });
  if (!quiet) render();
  const undo = () => {
    const putBack = [];
    const drop = s.put.map((e) => e.id);
    for (const [id, e] of wasEntries) e ? putBack.push(e) : drop.push(id);
    restoreParts({ put: putBack, del: drop, docs: wasDocs, items: back });
  };
  return { undo, stored: all };
}
/* Undo: like commit, but the plan's changes come ready-made instead of being worked out again. */
function restoreParts({ put, del, docs, items: plan }) {
  patchItems(plan);
  for (const e of put) L.entries.set(e.id, e);
  for (const id of del) L.entries.delete(id);
  Object.assign(L, docs);
  touch(L);
  const s = sync();
  persist({ put: put.concat(s.put), del, docs: { ...docs, ...s.docs } }).then((ok) => ok && settle());
  render();
}

/* The plan was changed by a form: store it, and let the ledger take note of a new balance. */
export function changed() {
  saveItems();
  const s = sync();
  if (wasRead && (s.put.length || Object.keys(s.docs).length)) persist(s);
  render();
}

/* ---------- entering ---------- */
export const entry = (fields) => {
  const e = { id: `${tick().toString(36)}${Math.random().toString(36).slice(2, 7)}`, at: lastAt, date: now(), acct: '', note: '', ...fields };
  if (e.date === now() && e.t !== 'skip') e.live = 1;
  return e;
};
/* Planned payments that happened: the plan becomes the fact. */
export const facts = (list, acct) => list.map((o) => ({ ...factOf(o, { id: `did:${o.key}`, at: tick(), acct: acct ?? '' }) }));

/* ---------- start, other tabs, a new day ---------- */
async function load() {
  const { entries, docs } = await store.readAll();
  const next = emptyLedger();
  for (const e of entries) next.entries.set(e.id, e);
  for (const k of Object.keys(DOCS)) if (docs[k] !== undefined) next[k] = docs[k];
  for (const e of entries) if (e.at > lastAt && e.at < Date.now() + 864e5) lastAt = e.at;
  L = next;
  wasRead = true;
  return docs;
}
function catchUp() {
  const s = sync();
  if (wasRead && (s.put.length || Object.keys(s.docs).length)) persist({ put: s.put, docs: s.docs }).then(() => s.plan && settle());
  const auto = autoFacts(L, state.items, now(), Date.now());
  if (auto.length) commit({ put: auto.map((e) => ({ ...e, at: tick() })) }, { quiet: true });
}
export async function start() {
  try {
    const docs = await load();
    if (docs.pending) {
      const same = (p) => p.add || p.remove || Object.keys(p.set).every((k) => byId(p.id)?.[k] !== p.set[k]);
      patchItems(docs.pending.filter(same));
      saveItems();
      persist({ docs: { pending: undefined } });
    }
  } catch (err) {
    console.warn('no ledger here', err);
    ledgerKept = false;
  }
  if (!L.start) {
    L.start = now();
    if (ledgerKept) persist({ docs: { start: L.start } });
  }
  catchUp();
  document.documentElement.classList.add('loaded');
  render();
}
let day = now();
async function reload() {
  await queue;
  state = loadState();
  if (ledgerKept) await load().catch(() => {});
  catchUp();
  render();
}
channel?.addEventListener('message', reload);
addEventListener('storage', (e) => {
  if (e.key === KEY) reload();
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible' || day === now()) return;
  day = now();
  catchUp();
  render();
});

/* ---------- backups ---------- */
/* One file with everything. `items` is what every earlier version reads; `ledger` is the rest. */
export const backupText = () => JSON.stringify({ app: 'money', v: 1, savedAt: new Date().toISOString(), items: state.items, ledger: ledgerData(L) }, null, 1);
/* Opens a backup. One from before the ledger brings only the plan, and what was entered here stays. */
export async function restoreBackup(data) {
  const next = normalizeBackup(data);
  const led = data && !Array.isArray(data) && data.ledger ? readLedger(data.ledger) : null;
  const before = { state, L };
  const use = async (st, ledger) => {
    state = st;
    if (ledger) {
      L = touch(ledger);
      L.start ||= now();
      await persist({ clear: true, put: [...L.entries.values()], docs: Object.fromEntries(Object.keys(DOCS).map((k) => [k, L[k]])) });
    }
    saveItems();
    catchUp();
    render();
  };
  const kept = { v: 1, items: state.items.map((i) => ({ ...i })) };
  const keptLedger = { ...L, entries: new Map(L.entries), idx: null };
  await use(next, led && led.L);
  return { items: next.items.length, entries: led ? [...led.L.entries.values()].filter((e) => !['fix', 'skip'].includes(e.t)).length : null, bad: led ? led.bad : 0, kept: !led && before.L.entries.size > 0, undo: () => use(kept, keptLedger) };
}
