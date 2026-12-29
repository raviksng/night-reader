// White-flash test. Going from a dark page to a new one, how long is the screen light before
// the new page has turned dark? Replays recorded pages (record.mjs), starting each load from
// an all-black page, films the screen and adds up the time it showed a mostly light picture.
//
//   node tools/eval/flash.mjs <out dir> <recordings dir> <pages file> <name=how> ...
//
// <how> is none, forcedark or a path to an unpacked extension, as in side-by-side.mjs.
// Writes <out dir>/flash.json and prints a summary. A frame counts as light when at least half
// of it is brighter than 200 on a 0-255 scale.
import { chromium } from 'playwright';
import { readFileSync, mkdtempSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const [outDir, harDir, pagesFile, ...setups] = process.argv.slice(2);
if (!outDir || !harDir || !pagesFile || !setups.length) {
  console.error('usage: node flash.mjs <out dir> <recordings dir> <pages file> <name=none|forcedark|extension path> ...');
  process.exit(1);
}
const pages = readFileSync(pagesFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')).map((l) => l.split(/\s+/));
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const proxy = process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {};
const launch = (args = []) => chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'flash-')), { headless: true, channel: 'chromium', viewport: { width: 1366, height: 900 }, locale: 'en-US', ...proxy, args });
const BLACK = 'data:text/html,<body style="background:%23000">';

// A plain browser measures how light each filmed frame is.
const lab = await launch();
const bench = await lab.newPage();
const lightShare = (jpeg) => bench.evaluate(async (jpeg) => {
  const im = new Image(); im.src = 'data:image/jpeg;base64,' + jpeg; await im.decode();
  const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
  const g = c.getContext('2d'); g.drawImage(im, 0, 0);
  const d = g.getImageData(0, 0, c.width, c.height).data; let light = 0;
  for (let i = 0; i < d.length; i += 4) if ((d[i] + d[i + 1] + d[i + 2]) / 3 > 200) light++;
  return light / (d.length / 4);
}, jpeg);

const results = [];
for (const setup of setups) {
  const [name, how] = setup.split('=');
  const extension = how !== 'none' && how !== 'forcedark' ? resolve(how) : null;
  const ctx = await launch(how === 'forcedark' ? ['--enable-features=WebContentsForceDark'] : extension ? [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] : []);
  if (extension) { await (ctx.serviceWorkers()[0] || ctx.waitForEvent('serviceworker', { timeout: 20000 })); await sleep(3000); }
  for (const p of ctx.pages().slice(1)) await p.close().catch(() => {});
  for (const [pname, url] of pages) {
    const rec = { page: pname, cond: name };
    const page = await ctx.newPage();
    try {
      await page.routeFromHAR(`${harDir}/${pname}.har`, { notFound: 'abort' });
      if (pname === 'wikipedia') await page.route('**/Lock-green.svg', (r) => r.fulfill({ status: 200, contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="16"/>' }));
      await page.goto(BLACK); await sleep(500);
      const cdp = await ctx.newCDPSession(page);
      const frames = [];
      cdp.on('Page.screencastFrame', (f) => { frames.push({ t: f.metadata.timestamp, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 40, maxWidth: 342, maxHeight: 225, everyNthFrame: 1 });
      await sleep(300);
      const start = Date.now() / 1000;
      await page.goto(url, { waitUntil: 'load', timeout: 45000 }).catch(() => {});
      await sleep(4000);
      await cdp.send('Page.stopScreencast');
      const end = Date.now() / 1000;
      const shares = []; for (const f of frames) shares.push({ t: f.t, light: await lightShare(f.data) });
      // Each frame stays on screen until the next one.
      let lightMs = 0;
      shares.forEach((f, i) => { if (f.t >= start && f.light >= 0.5) lightMs += ((shares[i + 1]?.t ?? end) - f.t) * 1000; });
      rec.frames = shares.length; rec.endLight = +(shares.at(-1)?.light ?? 0).toFixed(3); rec.lightMs = Math.round(lightMs);
      rec.endsDark = rec.endLight < 0.3;
    } catch (e) { rec.error = e.message.split('\n')[0].slice(0, 120); }
    results.push(rec);
    console.log(JSON.stringify(rec));
    await page.close().catch(() => {});
  }
  await ctx.close();
}
await lab.close();
writeFileSync(`${outDir}/flash.json`, JSON.stringify(results, null, 1));
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN; };
console.log('\nPages that ended dark, and how long the screen was light on the way there:');
for (const setup of setups) {
  const name = setup.split('=')[0];
  const dark = results.filter((r) => r.cond === name && r.endsDark);
  console.log(`  ${name.padEnd(8)} ended dark on ${dark.length} of ${results.filter((r) => r.cond === name && !r.error).length} pages | light for 50 ms or more on ${dark.filter((r) => r.lightMs >= 50).length} | median ${Math.round(median(dark.map((r) => r.lightMs)))} ms | longest ${Math.max(0, ...dark.map((r) => r.lightMs))} ms`);
}
