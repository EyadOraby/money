// Opens the built site in Chromium like a phone: install readiness, restore a backup,
// saving, offline start, a home-screen shortcut, adding CDs (step by step and in one line)
// and the backup download, plain and password-protected.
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
  assert.equal(await page.isVisible('#welcome'), true);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const cdp = await ctx.newCDPSession(page);
  assert.deepEqual((await cdp.send('Page.getInstallabilityErrors')).installabilityErrors, []);
  step('installable, with a service worker');

  await page.setInputFiles('#fileIn', fixture);
  await page.waitForFunction(() => document.querySelector('#welcome').hidden);
  const azg = JSON.parse(await readFile(join(site, 'prices.json'), 'utf8')).funds.AZG.price;
  const net = 'EGP' + (50000 + 100000 + 100 * azg - 6000).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  assert.equal(await page.textContent('#net'), net);
  assert.match(await page.textContent('#planList'), /Salary/);
  assert.match(await page.textContent('#holdList'), /Phone instalments/);
  step('restores a backup and values it');

  await page.reload();
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  assert.equal(await page.textContent('#net'), net);
  step('keeps the figures after a reload');

  await ctx.setOffline(true);
  await page.reload();
  assert.equal(await page.textContent('#net'), net);
  await ctx.setOffline(false);
  step('opens offline');

  await page.goto(url + '?add=cost');
  assert.equal(await page.evaluate(() => document.querySelector('#sheet').open), true);
  await page.click('[data-s="chip"][data-f="name"][data-v="Internet"]');
  await page.fill('#f-amount', '600');
  await page.click('[data-s="save"]');
  assert.match(await page.textContent('#holdList'), /Internet/);
  step('home-screen shortcut adds a cost with a tap on its name');

  await page.click('.nav .plus');
  await page.click('[data-s="pick"][data-k="cd"]');
  await page.click('[data-s="bank"][data-v="NBE"]');
  await page.click('[data-s="product"][data-v="nbe-platinum-fixed"]');
  await page.fill('#amount', '250k');
  await page.click('#nextBtn');
  assert.equal(await page.inputValue('#rate'), '18.75');
  await page.click('#nextBtn');
  await page.click('[data-s="start"]');
  await page.click('[data-s="next"]');
  assert.match(await page.textContent('.review'), /3,906 monthly/);
  await page.click('#saveCd');
  assert.match(await page.textContent('#holdList'), /Platinum, fixed rate/);
  step('adds a CD by bank, certificate and amount');

  await page.click('.nav .plus');
  await page.click('[data-s="pick"][data-k="cd"]');
  await page.fill('#line', 'Banque Misr 100k 20% quarterly 1y 1/1/2026');
  await page.click('[data-s="line"]');
  assert.equal(await page.textContent('.q'), 'Looks right?');
  assert.match(await page.textContent('.review'), /5,000 every 3 months/);
  await page.click('#saveCd');
  assert.match(await page.textContent('#holdList'), /1-year CD/);
  step('adds a CD typed in one line');

  await page.click('.nav [data-go="more"]');
  const [download] = await Promise.all([page.waitForEvent('download'), page.click('#saveFile')]);
  assert.match(download.suggestedFilename(), /^money-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const saved = JSON.parse(await readFile(await download.path(), 'utf8'));
  assert.equal(saved.items.length, 9);
  step('saves a backup file');

  await page.fill('#backupPw', 'correct horse battery');
  const [locked] = await Promise.all([page.waitForEvent('download'), page.click('#saveFile')]);
  const lockedPath = await locked.path();
  const lockedText = await readFile(lockedPath, 'utf8');
  const wrapped = JSON.parse(lockedText);
  assert.equal(wrapped.enc, 'AES-256-GCM');
  assert.ok(!lockedText.includes('Salary'), 'a protected backup does not show the figures');
  step('saves a password-protected backup');

  await page.fill('#backupPw', 'not the password');
  await page.setInputFiles('#fileIn', lockedPath);
  await page.waitForFunction(() => /does not open/.test(document.body.textContent));
  await page.fill('#backupPw', 'correct horse battery');
  await page.setInputFiles('#fileIn', lockedPath);
  await page.waitForFunction(() => /Restored 9 entries/.test(document.body.textContent));
  step('opens it only with its password');

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.click('nav button:has-text("Home")');
  const cut = await page.$$eval('.stats .stat', (cards) => {
    const row = cards[0].parentElement.getBoundingClientRect();
    return cards.filter((c) => { const r = c.getBoundingClientRect(); return r.left < row.left - 1 || r.right > row.right + 1; }).length;
  });
  assert.equal(cut, 0);
  await page.setViewportSize({ width: 412, height: 915 });
  step('shows every summary card on a wide screen');

  assert.deepEqual(problems, []);
  step('no errors on the page');
} finally {
  await browser.close();
  server.close();
}
