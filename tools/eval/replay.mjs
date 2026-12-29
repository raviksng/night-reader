// Processor benchmark. Replays recorded pages (record.mjs) under several set-ups and measures
// the work done on the page's main thread, so every set-up is handed exactly the same page.
//
//   node tools/eval/replay.mjs <out dir> <recordings dir> <repeats> <pages file> <name=how> ...
//
// <how> is none, forcedark or a path to an unpacked extension, as in side-by-side.mjs.
// What is counted is Chrome's own TaskDuration for the page (script, style, layout, paint and
// the rest), from the start of loading until 7 seconds after the load event. Work an
// extension does in its own background process is not part of it.
//
// Memory is measured on the same loads, after the processor figures are taken (Linux only):
//   browserMB  everything the browser holds with this one page open: the proportional resident
//              size (Pss) of every process it started, the extension's own process included
//   heapMB     the page's JavaScript memory after a forced clean-up, content scripts included
// and <out dir>/idle.json holds each browser's size with only an empty tab open.
import { chromium } from 'playwright';
import { readFileSync, readdirSync, mkdtempSync, appendFileSync, writeFileSync, mkdirSync } from 'node:fs';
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

// Memory of one whole browser, in MB: every process started from the one that owns this profile.
const browserMB = (profile) => {
  try {
    const procs = [];
    for (const pid of readdirSync('/proc').filter((d) => /^\d+$/.test(d))) {
      try {
        const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
        procs.push({ pid: +pid, parent: +stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1], command: readFileSync(`/proc/${pid}/cmdline`, 'utf8') });
      } catch { /* the process ended while we were looking */ }
    }
    const main = procs.find((p) => p.command.includes(`--user-data-dir=${profile}`) && !p.command.includes('--type='));
    if (!main) return null;
    const tree = new Set([main.pid]);
    for (let grew = true; grew;) { grew = false; for (const p of procs) if (!tree.has(p.pid) && tree.has(p.parent)) { tree.add(p.pid); grew = true; } }
    let kb = 0;
    for (const pid of tree) { try { kb += +/^Pss:\s+(\d+)/m.exec(readFileSync(`/proc/${pid}/smaps_rollup`, 'utf8'))[1]; } catch { /* gone */ } }
    return +(kb / 1024).toFixed(1);
  } catch { return null; } // no /proc: not Linux
};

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
  const profile = mkdtempSync(join(tmpdir(), 'replay-'));
  const ctx = await chromium.launchPersistentContext(profile, {
    headless: true, channel: 'chromium', viewport: { width: 1366, height: 900 }, locale: 'en-US', ...proxy, args,
  });
  if (extension) {
    await (ctx.serviceWorkers()[0] || ctx.waitForEvent('serviceworker', { timeout: 20000 }));
    await sleep(3000);
  }
  for (const p of ctx.pages().slice(1)) await p.close().catch(() => {});
  browsers.push({ name, ctx, profile, blank: ctx.pages()[0] });
}
await sleep(5000);
writeFileSync(`${outDir}/idle.json`, JSON.stringify(Object.fromEntries(browsers.map((b) => [b.name, browserMB(b.profile)]))));

for (let rep = 0; rep < +repeats; rep++) {
  for (const [pname, url] of pages) {
    for (const { name, ctx, profile, blank } of browsers) {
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
        rec.browserMB = browserMB(profile);
        await cdp.send('HeapProfiler.collectGarbage').catch(() => {});
        rec.heapMB = +((await metrics()).JSHeapUsedSize / 1048576).toFixed(1);
      } catch (e) { rec.error = e.message.split('\n')[0].slice(0, 120); }
      appendFileSync(`${outDir}/runs.jsonl`, JSON.stringify(rec) + '\n');
      await tidyUp(ctx, page, blank);
    }
  }
  console.log(`round ${rep + 1}/${repeats} done`);
}
for (const { ctx } of browsers) await ctx.close().catch(() => {});
