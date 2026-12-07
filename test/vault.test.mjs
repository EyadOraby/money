import { test } from 'node:test';
import assert from 'node:assert/strict';
import { protect, unprotect, isProtected, MIN_PASSWORD } from '../js/vault.js';
import { normalizeBackup } from '../js/model.js';

const backup = JSON.stringify({ app: 'money', v: 1, items: [{ id: 'a', kind: 'cd', amount: '100000' }] });

test('a protected backup opens with its password and restores the same items', async () => {
  const text = await protect(backup, 'correct horse battery');
  const wrapped = JSON.parse(text);
  assert.equal(isProtected(wrapped), true);
  assert.ok(!text.includes('100000'), 'the figures are not readable in the file');
  const opened = await unprotect(wrapped, 'correct horse battery');
  assert.deepEqual(normalizeBackup(JSON.parse(opened)), normalizeBackup(JSON.parse(backup)));
});

test('a wrong or missing password does not open it', async () => {
  const wrapped = JSON.parse(await protect(backup, 'correct horse battery'));
  await assert.rejects(unprotect(wrapped, 'wrong password!'), /wrong password/);
  await assert.rejects(unprotect(wrapped, ''), /wrong password/);
});

test('a changed file does not open (it is authenticated, not only encrypted)', async () => {
  const wrapped = JSON.parse(await protect(backup, 'correct horse battery'));
  const bytes = Uint8Array.from(atob(wrapped.data), (c) => c.charCodeAt(0));
  bytes[0] ^= 1;
  wrapped.data = btoa(String.fromCharCode(...bytes));
  await assert.rejects(unprotect(wrapped, 'correct horse battery'), /wrong password/);
});

test('each save uses a fresh salt and IV', async () => {
  const a = JSON.parse(await protect(backup, 'correct horse battery'));
  const b = JSON.parse(await protect(backup, 'correct horse battery'));
  assert.notEqual(a.salt, b.salt);
  assert.notEqual(a.iv, b.iv);
});

test('short passwords are refused and plain backups are not mistaken for protected ones', async () => {
  await assert.rejects(protect(backup, 'x'.repeat(MIN_PASSWORD - 1)), /at least/);
  assert.equal(isProtected(JSON.parse(backup)), false);
  assert.equal(isProtected(null), false);
});
