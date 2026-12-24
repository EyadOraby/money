// Where what really happened is kept: a small database of its own in this browser (IndexedDB), apart
// from the plan in localStorage ('money-v1'), whose form never changes. Two stores: `entries`, one record
// each, and `docs`, small lists kept whole (cards, limits, goals). One call to write() is one transaction:
// all of it is saved or none.
const NAME = 'money-ledger';
let opening = null;

const asked = (r) => new Promise((ok, no) => {
  r.onsuccess = () => ok(r.result);
  r.onerror = () => no(r.error);
});

function open() {
  opening ||= new Promise((ok, no) => {
    const r = indexedDB.open(NAME, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('entries', { keyPath: 'id' });
      r.result.createObjectStore('docs');
    };
    r.onsuccess = () => {
      const db = r.result;
      // Another tab with a newer version, or the browser itself, may close it: open it again next time.
      db.onversionchange = () => {
        opening = null;
        db.close();
      };
      db.onclose = () => (opening = null);
      ok(db);
    };
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('blocked'));
  });
  opening.catch(() => (opening = null));
  return opening;
}

export async function readAll() {
  const db = await open();
  const tx = db.transaction(['entries', 'docs']);
  const docs = tx.objectStore('docs');
  const [entries, keys, values] = await Promise.all([asked(tx.objectStore('entries').getAll()), asked(docs.getAllKeys()), asked(docs.getAll())]);
  return { entries, docs: Object.fromEntries(keys.map((k, i) => [k, values[i]])) };
}

/* { put: [entry], del: [id], docs: { name: value or undefined to remove }, clear: true to start from nothing } */
export async function write({ put = [], del = [], docs = {}, clear = false }) {
  const db = await open();
  await new Promise((ok, no) => {
    const tx = db.transaction(['entries', 'docs'], 'readwrite', { durability: 'strict' });
    tx.oncomplete = ok;
    tx.onerror = () => no(tx.error);
    tx.onabort = () => no(tx.error || new Error('not saved'));
    const e = tx.objectStore('entries');
    const d = tx.objectStore('docs');
    if (clear) {
      e.clear();
      d.clear();
    }
    for (const x of put) e.put(x);
    for (const id of del) e.delete(id);
    for (const [k, v] of Object.entries(docs)) v === undefined ? d.delete(k) : d.put(v, k);
  });
}
