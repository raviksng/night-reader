// Side-by-side run. Loads every site several ways, back to back, and records what ends up on
// screen: a lossless screenshot, where the text sits, and where the photos sit. score.py
// turns that into numbers.
//
//   node tools/eval/side-by-side.mjs <out dir> <sites file> <name=how> ...
//
// <how> is one of:
//   none        plain Chromium, nothing added (always include one called "plain")
//   forcedark   Chrome's own "Auto Dark Mode for Web Contents" (chrome://flags/#enable-force-dark)
//   <a path>    an unpacked extension, such as this repository or a Dark Reader build
//
// Example:
//   node tools/eval/side-by-side.mjs out/side tools/eval/sites.txt plain=none nr=. dr=../darkreader/build/release/chrome-mv3 chrome=forcedark
import { chromium } from 'playwright';
import { readFileSync, mkdtempSync, appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [outDir, sitesFile, ...setups] = process.argv.slice(2);
if (!outDir || !sitesFile || !setups.length) {
  console.error('usage: node side-by-side.mjs <out dir> <sites file> <name=none|forcedark|extension path> ...');
  process.exit(1);
}
const sites = readFileSync(sitesFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/results.jsonl`, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SETTLE_MS = 7000; // how long a page is left alone after it has loaded, before it is measured
const proxy = process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {};

// One browser per set-up, each with its own empty profile. Extensions need the full Chromium
// build ("channel: chromium"), which runs them in headless mode too.
// Closes the measured page and whatever else the site left running in this browser, so
// nothing holds memory or the processor while the next page is measured: other windows it
// opened, and its background worker (a "service worker"), which the test tools would
// otherwise keep alive for the rest of the run. Extensions' own workers are left alone.
// A page whose process has died can fail to close; it is given five seconds.
const tidyUp = async (ctx, page, keep) => {
  try {
    const cdp = await ctx.newCDPSession(page); const workers = new Map();
    cdp.on('ServiceWorker.workerVersionUpdated', (e) => { for (const v of e.versions) workers.set(v.versionId, v); });
    await cdp.send('ServiceWorker.enable'); await new Promise((r) => setTimeout(r, 300));
    for (const v of workers.values()) {
      if (!/^(chrome|moz)-extension:/.test(v.scriptURL) && v.runningStatus !== 'stopped') await cdp.send('ServiceWorker.stopWorker', { versionId: v.versionId }).catch(() => {});
    }
  } catch { /* the page is already gone */ }
  for (const p of ctx.pages()) if (p !== keep) await Promise.race([p.close().catch(() => {}), new Promise((r) => setTimeout(r, 5000))]);
};

const browsers = [];
for (const setup of setups) {
  const [name, how] = setup.split('=');
  const extension = how !== 'none' && how !== 'forcedark' ? resolve(how) : null;
  const args = how === 'forcedark' ? ['--enable-features=WebContentsForceDark']
    : extension ? [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] : [];
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'side-')), {
    headless: true, channel: 'chromium', viewport: { width: 1366, height: 900 }, locale: 'en-US', ...proxy, args,
  });
  if (extension) {
    await (ctx.serviceWorkers()[0] || ctx.waitForEvent('serviceworker', { timeout: 20000 }));
    await sleep(3000);
  }
  for (const p of ctx.pages().slice(1)) await p.close().catch(() => {}); // the welcome tab some extensions open
  browsers.push({ name, ctx, blank: ctx.pages()[0] });
}

// Runs inside the page: the boxes of the text and of the photos that are on screen.
const collect = () => {
  const vw = innerWidth, vh = innerHeight;
  const text = []; const roots = [document];
  while (roots.length && text.length < 600) {
    const w = document.createTreeWalker(roots.pop(), NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n; (n = w.nextNode()) && text.length < 600; ) {
      if (n.nodeType === 1) { if (n.shadowRoot) roots.push(n.shadowRoot); continue; }
      if (n.data.trim().length < 3) continue;
      const el = n.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION|TITLE)$/.test(el.tagName) || el.closest('svg')) continue;
      if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      for (const q of range.getClientRects()) {
        if (q.width < 14 || q.height < 9 || q.top < 0 || q.left < 0 || q.bottom > vh || q.right > vw) continue;
        text.push([Math.round(q.left), Math.round(q.top), Math.round(q.width), Math.round(q.height)]);
        break;
      }
    }
  }
  const photos = [];
  for (const im of document.images) {
    const src = im.currentSrc || im.src || ''; const r = im.getBoundingClientRect();
    if (!src || /\.svg|^data:image\/svg/i.test(src) || !im.naturalWidth || r.width < 150 || r.height < 100) continue;
    // the part of the picture that is on screen
    const x0 = Math.max(0, r.left), y0 = Math.max(0, r.top), x1 = Math.min(vw, r.right), y1 = Math.min(vh, r.bottom);
    if (x1 - x0 < 150 || y1 - y0 < 100) continue;
    if (!im.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    photos.push({ src: src.slice(0, 300), box: [Math.round(x0), Math.round(y0), Math.round(x1 - x0), Math.round(y1 - y0)], off: [Math.round(x0 - r.left), Math.round(y0 - r.top)], full: [Math.round(r.width), Math.round(r.height)] });
  }
  return { text, photos, elements: document.getElementsByTagName('*').length, chars: document.body?.innerText.length ?? 0 };
};

for (const [i, url] of sites.entries()) {
  for (const { name, ctx, blank } of browsers) {
    const rec = { i, url, cond: name };
    const page = await ctx.newPage();
    try {
      const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
      const t0 = Date.now();
      const resp = await page.goto(url, { waitUntil: 'load', timeout: 45000 }).catch((e) => { rec.gotoNote = e.message.split('\n')[0].slice(0, 80); return null; });
      rec.status = resp?.status() ?? null; rec.loadMs = Date.now() - t0;
      await sleep(SETTLE_MS);
      rec.title = (await page.title()).slice(0, 70);
      const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
      rec.cpu = +m.TaskDuration.toFixed(2);
      Object.assign(rec, await page.evaluate(collect));
      await page.screenshot({ path: `${outDir}/${String(i).padStart(2, '0')}-${name}.png`, type: 'png' });
    } catch (e) { rec.error = e.message.split('\n')[0].slice(0, 120); }
    appendFileSync(`${outDir}/results.jsonl`, JSON.stringify(rec) + '\n');
    await tidyUp(ctx, page, blank);
  }
  console.log(`${i + 1}/${sites.length} ${url}`);
}
for (const { ctx } of browsers) await ctx.close().catch(() => {});
