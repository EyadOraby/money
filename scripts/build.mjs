// Puts the site together in _site/ for GitHub Pages.
//   node scripts/build.mjs [--prices build/prices.json] [--font]
// The service worker's version is a hash of the app files, so it changes only when
// the app does (not when prices update), and the installed app offers to update then.
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const site = join(root, '_site');
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf('--' + name);
  return i < 0 ? null : args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true;
};

const SHELL = ['index.html', 'manifest.webmanifest', 'css', 'js', 'icons'];

async function files(path) {
  const full = join(root, path);
  try {
    const entries = await readdir(full, { withFileTypes: true });
    const nested = await Promise.all(entries.map((e) => files(join(path, e.name))));
    return nested.flat();
  } catch {
    return [path];
  }
}

await rm(site, { recursive: true, force: true });
await mkdir(site, { recursive: true });
for (const p of SHELL) await cp(join(root, p), join(site, p), { recursive: true });

const hash = createHash('sha256');
for (const f of (await Promise.all(SHELL.map(files))).flat().sort()) {
  hash.update(f);
  hash.update(await readFile(join(root, f)));
}
const swSource = await readFile(join(root, 'sw.js'), 'utf8');
hash.update(swSource);
const version = hash.digest('hex').slice(0, 12);
await writeFile(join(site, 'sw.js'), swSource.replace('__VERSION__', version));

const pricesFrom = typeof opt('prices') === 'string' ? opt('prices') : join(root, 'prices.json');
await cp(pricesFrom, join(site, 'prices.json'));
await writeFile(join(site, '.nojekyll'), '');

// Archivo, served from the site itself so the app needs no other server.
if (opt('font')) {
  try {
    const ua = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
    const css = await (await fetch('https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@62..125,400..800&display=swap', { headers: { 'user-agent': ua } })).text();
    const latin = css.split('/* latin */')[1] || css;
    const url = /url\((https:[^)]+\.woff2)\)/.exec(latin)?.[1];
    if (!url) throw new Error('no woff2 in the font CSS');
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    await mkdir(join(site, 'fonts'), { recursive: true });
    await writeFile(join(site, 'fonts', 'archivo.woff2'), Buffer.from(await res.arrayBuffer()));
    console.log('font: Archivo added');
  } catch (err) {
    console.log(`${process.env.GITHUB_ACTIONS ? '::warning::' : 'warning: '}font not added (${err.message}); the app uses the system font`);
  }
}
console.log(`built _site (app version ${version})`);
