// Opens the built site in Chromium like a phone: install readiness, restore a backup,
// saving, offline start, a home-screen shortcut and the backup download.
//   node scripts/build.mjs && node test/browser.mjs
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';

const site = new URL('../_site/', import.meta.url).pathname;
const fixture = new URL('./fixtures/backup-sample.json', import.meta.url).pathname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

// Serve _site under /money/, the way GitHub Pages does.
const server = createServer(async (req, res) => {
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (!path.startsWith('/money/')) return res.writeHead(404).end();
  let file = normalize(join(site, path.slice('/money/'.length)));
  if (!file.startsWith(site)) return res.writeHead(403).end();
  if (file.endsWith('/')) file += 'index.html';
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': TYPES[extname(file)] || 'application/octet-stream' }).end(body);
  } catch {
    res.writeHead(404).end();
  }
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://localhost:${server.address().port}/money/`;

const browser = await chromium.launch();
const problems = [];
const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, acceptDownloads: true });
const page = await ctx.newPage();
page.on('pageerror', (e) => problems.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/404|ERR_FAILED/.test(m.text()) && problems.push(m.text()));
const step = (name) => console.log('ok -', name);

try {
  await page.goto(url);
  assert.equal(await page.isVisible('#empty'), true);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await ctx.newCDPSession(page);
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, []);
  step('installable, with a service worker');

  await page.setInputFiles('#fileIn', fixture);
  await page.waitForFunction(() => document.querySelector('#net').textContent !== '–');
  const units = 100;
  const azg = JSON.parse(await readFile(join(site, 'prices.json'), 'utf8')).funds.AZG.price;
  const expected = Math.round(50000 + 100000 + units * azg - 6000);
  assert.equal(await page.textContent('#net'), `${expected.toLocaleString('en-US')}EGP`);
  assert.match(await page.textContent('#tt'), /Salary/);
  assert.match(await page.textContent('#debts'), /paid off by/);
  step('restores a backup and values it');

  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.equal(await page.textContent('#net'), `${expected.toLocaleString('en-US')}EGP`);
  step('keeps the figures after a reload');

  await ctx.setOffline(true);
  await page.reload();
  assert.equal(await page.textContent('#net'), `${expected.toLocaleString('en-US')}EGP`);
  await ctx.setOffline(false);
  step('opens offline');

  await page.goto(url + '?add=cost');
  assert.equal(await page.evaluate(() => document.querySelector('#dlg').open), true);
  await page.fill('#f-name', 'Internet');
  await page.fill('#f-amount', '600');
  await page.click('#saveBtn');
  assert.match(await page.textContent('#costs'), /Internet/);
  step('home-screen shortcut adds a cost');

  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#saveFile')]);
  assert.match(download.suggestedFilename(), /^money-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const saved = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(saved.items.length, 7);
  step('saves a backup file');

  assert.deepEqual(problems, []);
  step('no errors on the page');
} finally {
  await browser.close();
  server.close();
}
