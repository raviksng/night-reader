// Decision comparison. What does a new build of Night Reader do differently from the old one?
//
//   node tools/eval/decisions.mjs <recordings dir> <pages file> <old build folder> <new build folder>
//
// Replays each recorded page (record.mjs) to the old build and the new build, twice each, and
// lists every element the two builds treat differently: kept as designed ("flip"), inverted
// like dark ink ("ink"), and so on. A difference is listed only when both runs of one build
// agree with each other and disagree with both runs of the other build, so a page that
// simply loaded a little differently the second time does not show up.
//
// The list is for a person to go through. For each line, look at the element on the page
// with both builds and decide whether the new choice is wanted.
import { chromium } from 'playwright';
import { readFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [harDir, pagesFile, oldDir, newDir] = process.argv.slice(2);
if (!harDir || !pagesFile || !oldDir || !newDir) {
  console.error('usage: node decisions.mjs <recordings dir> <pages file> <old build folder> <new build folder>');
  process.exit(1);
}
const pages = readFileSync(pagesFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SETTLE_MS = 7000;
const proxy = process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {};
const version = (dir) => JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).version;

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
for (const [name, dir] of [['old', oldDir], ['new', newDir], ['old again', oldDir], ['new again', newDir]]) {
  const extension = resolve(dir);
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'decisions-')), {
    headless: true, channel: 'chromium', viewport: { width: 1366, height: 900 }, locale: 'en-US', ...proxy,
    args: [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`],
  });
  await (ctx.serviceWorkers()[0] || ctx.waitForEvent('serviceworker', { timeout: 20000 }));
  await sleep(3000);
  for (const p of ctx.pages().slice(1)) await p.close().catch(() => {});
  browsers.push({ name, ctx, blank: ctx.pages()[0] });
}

// Runs in the page: one line per element Night Reader has tagged, with where it is and what it is.
const collect = () => {
  const where = (el) => { const parts = []; for (let a = el; a && a.nodeType === 1 && a !== document.documentElement; a = a.parentElement || a.getRootNode().host) { const sibs = a.parentNode ? [...a.parentNode.children] : []; parts.push(a.localName + ':' + sibs.indexOf(a)); } return parts.reverse().join('>'); };
  const out = {};
  const walk = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) walk(el.shadowRoot);
      const fix = el.getAttribute('data-nightread-fix');
      if (!fix) continue;
      const r = el.getBoundingClientRect();
      const what = el.localName + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).slice(0, 2).join('.') : '');
      out[where(el) + ' = ' + fix + (el.hasAttribute('data-nightread-lift') ? ' +lift' : '') + (el.hasAttribute('data-nightread-backdrop') ? ' +backdrop' : '')] = `${what}, ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top + scrollY)}`;
    }
  };
  walk(document);
  return out;
};

let total = 0;
console.log(`old build ${version(oldDir)}, new build ${version(newDir)}\n`);
for (const [pname, url] of pages) {
  const seen = {};
  for (const { name, ctx, blank } of browsers) {
    const page = await ctx.newPage();
    try {
      await page.routeFromHAR(`${harDir}/${pname}.har`, { notFound: 'abort' });
      if (pname === 'wikipedia') await page.route('**/Lock-green.svg', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="16"/>' }));
      await page.goto(url, { waitUntil: 'load', timeout: 45000 }).catch(() => {});
      await sleep(SETTLE_MS);
      seen[name] = await page.evaluate(collect);
    } catch (e) { seen[name] = null; console.log(`${pname}: ${name} failed: ${e.message.split('\n')[0].slice(0, 100)}`); }
    await tidyUp(ctx, page, blank);
  }
  if (Object.values(seen).some((s) => !s)) continue;
  const onlyNew = Object.keys(seen.new).filter((k) => k in seen['new again'] && !(k in seen.old) && !(k in seen['old again']));
  const onlyOld = Object.keys(seen.old).filter((k) => k in seen['old again'] && !(k in seen.new) && !(k in seen['new again']));
  total += onlyNew.length + onlyOld.length;
  console.log(`${pname.padEnd(12)} elements tagged: old ${Object.keys(seen.old).length}, new ${Object.keys(seen.new).length} | differences that repeat: ${onlyNew.length + onlyOld.length}`);
  for (const k of onlyNew) console.log(`    only the new build: ${k.split(' = ')[1]}  on  ${seen.new[k]}`);
  for (const k of onlyOld) console.log(`    only the old build: ${k.split(' = ')[1]}  on  ${seen.old[k]}`);
}
for (const { ctx } of browsers) await ctx.close().catch(() => {});
console.log(`\n${total} decision${total === 1 ? '' : 's'} differ between the builds on ${pages.length} pages.` + (total ? ' Look at each one before release.' : ''));
