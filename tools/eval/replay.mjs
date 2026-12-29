// Processor benchmark. Replays recorded pages (record.mjs) under several set-ups and measures
// the work done on the page's main thread, so every set-up is handed exactly the same page.
//
//   node tools/eval/replay.mjs <out dir> <recordings dir> <repeats> <pages file> <name=how> ...
//
// <how> is none, forcedark or a path to an unpacked extension, as in side-by-side.mjs.
// What is counted is Chrome's own TaskDuration for the page (script, style, layout, paint and
// the rest), from the start of loading until 7 seconds after the load event. Work an
// extension does in its own background process is not part of it.
import { chromium } from 'playwright';
import { readFileSync, mkdtempSync, appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [outDir, harDir, repeats, pagesFile, ...setups] = process.argv.slice(2);
if (!outDir || !harDir || !+repeats || !pagesFile || !setups.length) {
  console.error('usage: node replay.mjs <out dir> <recordings dir> <repeats> <pages file> <name=none|forcedark|extension path> ...');
  process.exit(1);
}
const pages = readFileSync(pagesFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/runs.jsonl`, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SETTLE_MS = 7000;
const proxy = process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {};

const browsers = [];
for (const setup of setups) {
  const [name, how] = setup.split('=');
  const extension = how !== 'none' && how !== 'forcedark' ? resolve(how) : null;
  const args = how === 'forcedark' ? ['--enable-features=WebContentsForceDark']
    : extension ? [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] : [];
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'replay-')), {
    headless: true, channel: 'chromium', viewport: { width: 1366, height: 900 }, locale: 'en-US', ...proxy, args,
  });
  if (extension) {
    await (ctx.serviceWorkers()[0] || ctx.waitForEvent('serviceworker', { timeout: 20000 }));
    await sleep(3000);
  }
  for (const p of ctx.pages().slice(1)) await p.close().catch(() => {});
  browsers.push({ name, ctx });
}

for (let rep = 0; rep < +repeats; rep++) {
  for (const [pname, url] of pages) {
    for (const { name, ctx } of browsers) {
      const rec = { page: pname, cond: name, rep };
      const page = await ctx.newPage();
      try {
        // Anything the recording doesn't hold is refused, so nothing is fetched live.
        await page.routeFromHAR(`${harDir}/${pname}.har`, { notFound: 'abort' });
        // One recorded Wikipedia image never completes on replay and would hold the page's load event forever.
        if (pname === 'wikipedia') await page.route('**/Lock-green.svg', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="16"/>' }));
        const cdp = await ctx.newCDPSession(page); await cdp.send('Performance.enable');
        const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map((x) => [x.name, x.value]));
        const before = await metrics(); const t0 = Date.now();
        await page.goto(url, { waitUntil: 'load', timeout: 45000 }).catch((e) => { rec.note = e.message.split('\n')[0].slice(0, 60); });
        rec.loadMs = Date.now() - t0;
        await sleep(SETTLE_MS);
        const after = await metrics();
        for (const [k, key] of [['task', 'TaskDuration'], ['script', 'ScriptDuration'], ['style', 'RecalcStyleDuration'], ['layout', 'LayoutDuration']]) rec[k] = +(after[key] - before[key]).toFixed(3);
        rec.elements = await page.evaluate(() => document.getElementsByTagName('*').length);
      } catch (e) { rec.error = e.message.split('\n')[0].slice(0, 120); }
      appendFileSync(`${outDir}/runs.jsonl`, JSON.stringify(rec) + '\n');
      await page.close().catch(() => {});
    }
  }
  console.log(`round ${rep + 1}/${repeats} done`);
}
for (const { ctx } of browsers) await ctx.close().catch(() => {});
