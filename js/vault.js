// Password-protected backups: AES-256-GCM with a key derived from the password by PBKDF2-SHA256.
// Runs in the browser and in Node 22 (both have Web Crypto). The password never leaves the device
// and is never stored; without it a protected backup cannot be opened by anyone.

const ITERATIONS = 600000;
const enc = new TextEncoder();
const dec = new TextDecoder();
const subtle = () => globalThis.crypto.subtle;

const toB64 = (bytes) => {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
};
const fromB64 = (text) => Uint8Array.from(atob(text), (c) => c.charCodeAt(0));

async function keyFrom(password, salt, iterations) {
  const base = await subtle().importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveKey']);
  return subtle().deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export const MIN_PASSWORD = 8;

/** True when a parsed backup is a protected one. */
export const isProtected = (data) => Boolean(data && data.app === 'money' && data.enc === 'AES-256-GCM');

/** Encrypts backup text with a password; returns the protected backup as JSON text. */
export async function protect(text, password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD) {
    throw new Error(`Use a password of at least ${MIN_PASSWORD} characters.`);
  }
  const salt = globalThis.crypto.getRandomValues(new Uint8Array(16));
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await keyFrom(password, salt, ITERATIONS);
  const data = new Uint8Array(await subtle().encrypt({ name: 'AES-GCM', iv }, key, enc.encode(text)));
  return JSON.stringify({
    app: 'money',
    enc: 'AES-256-GCM',
    kdf: 'PBKDF2-SHA256',
    iterations: ITERATIONS,
    salt: toB64(salt),
    iv: toB64(iv),
    data: toB64(data),
  });
}

/** Opens a protected backup; throws 'wrong password' when the password or file is wrong. */
export async function unprotect(data, password) {
  if (!isProtected(data)) throw new Error('not protected');
  const iterations = Number(data.iterations);
  if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 10000000) throw new Error('not a backup');
  try {
    const key = await keyFrom(String(password || ''), fromB64(data.salt), iterations);
    const plain = await subtle().decrypt({ name: 'AES-GCM', iv: fromB64(data.iv) }, key, fromB64(data.data));
    return dec.decode(plain);
  } catch {
    throw new Error('wrong password');
  }
}
