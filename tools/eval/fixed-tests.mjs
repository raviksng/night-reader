// Two fixed tests on a page made for the purpose, so the answer doesn't depend on any website.
//  1. Colour chart: what does each dark mode do to the colours inside a photo? The page shows
//     a "photo" made of flat colour patches; the colour each patch has on screen is read back.
//  2. Embedded frame: the page embeds a white page from another address in a frame. Does the
//     frame go dark with the rest?
//
//   node tools/eval/fixed-tests.mjs <name=how> ...      (how: none | forcedark | extension path)
//
// Prints a table. With FIXED_JSON=<file> set, the same numbers are also written to that file.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const PATCHES = { white: [255, 255, 255], black: [0, 0, 0], 'mid grey': [128, 128, 128], red: [255, 0, 0], green: [0, 200, 0], blue: [0, 0, 255], yellow: [255, 220, 0], 'sky blue': [135, 206, 235], 'skin tone': [224, 172, 105], 'leaf green': [86, 130, 60] };
const SIZE = 80;
const setups = process.argv.slice(2);
if (!setups.length) {
  console.error('usage: node fixed-tests.mjs <name=none|forcedark|extension path> ...');
  process.exit(1);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const launch = (args = []) => chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'chart-')), { headless: true, channel: 'chromium', viewport: { width: 1366, height: 900 }, args });

// A plain browser draws the chart once (as a PNG) and later reads the screenshots back.
const lab = await launch();
const bench = await lab.newPage();
const chart = await bench.evaluate(([patches, size]) => {
  const c = document.createElement('canvas'); c.width = size * patches.length; c.height = size * 3;
  const g = c.getContext('2d');
  patches.forEach((p, i) => { g.fillStyle = `rgb(${p})`; g.fillRect(i * size, 0, size, c.height); });
  return c.toDataURL('image/png');
}, [Object.values(PATCHES), SIZE]);
const html = `<!doctype html><meta charset=utf-8><title>Colour chart</title><body style="margin:40px;background:#fff;color:#111;font:16px sans-serif">
<h1>A colour chart shown as a photo</h1><p>${'Ordinary dark text on a white page. '.repeat(30)}</p>
<img id=chart width=${SIZE * Object.keys(PATCHES).length} height=${SIZE * 3} src="${chart}"><p>${'More ordinary text. '.repeat(10)}</p>
<iframe id=frame width=600 height=200 style="border:0" src="FRAME"></iframe>`;
const framed = `<!doctype html><meta charset=utf-8><title>Embedded</title><body style="margin:20px;background:#fff;color:#111;font:16px sans-serif"><p>${'Text inside a frame from another address. '.repeat(12)}</p>`;
const server = createServer((req, res) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
  // The frame is asked for under another host name (localhost), which makes it another site to the browser.
  res.end(req.url === '/frame' ? framed : html.replace('FRAME', `http://localhost:${server.address().port}/frame`));
}).listen(0);
await new Promise((r) => server.once('listening', r));
const address = `http://127.0.0.1:${server.address().port}/`;

const seen = {}; const frames = {};
for (const setup of setups) {
  const [name, how] = setup.split('=');
  const extension = how !== 'none' && how !== 'forcedark' ? resolve(how) : null;
  const ctx = await launch(how === 'forcedark' ? ['--enable-features=WebContentsForceDark'] : extension ? [`--disable-extensions-except=${extension}`, `--load-extension=${extension}`] : []);
  if (extension) { await (ctx.serviceWorkers()[0] || ctx.waitForEvent('serviceworker', { timeout: 20000 })); await sleep(3000); }
  for (const p of ctx.pages().slice(1)) await p.close().catch(() => {});
  const page = await ctx.newPage();
  await page.goto(address); await sleep(5000);
  const clip = await page.evaluate(() => { const r = document.getElementById('chart').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  const shot = (await page.screenshot({ clip, type: 'png' })).toString('base64');
  seen[name] = await bench.evaluate(async ([shot, n, size]) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + shot; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    return Array.from({ length: n }, (_, i) => [...g.getImageData(i * size + size / 2, size * 1.5, 1, 1).data.slice(0, 3)]);
  }, [shot, Object.keys(PATCHES).length, SIZE]);
  const frameClip = await page.evaluate(() => { const r = document.getElementById('frame').getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; });
  const frameShot = (await page.screenshot({ clip: frameClip, type: 'png' })).toString('base64');
  frames[name] = await bench.evaluate(async (shot) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + shot; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
    return sum / (d.length / 4) / 255;
  }, frameShot);
  await ctx.close();
}
await lab.close(); server.close();

const names = Object.keys(seen);
console.log('patch'.padEnd(11) + 'in the photo'.padEnd(17) + names.map((n) => n.padEnd(17)).join(''));
Object.entries(PATCHES).forEach(([patch, rgb], i) => {
  console.log(patch.padEnd(11) + rgb.join(',').padEnd(17) + names.map((n) => seen[n][i].join(',').padEnd(17)).join(''));
});
console.log('\nmean distance from the photo\'s own colour (0 = exact, 100 = as far as black is from white):');
const colourError = {};
for (const n of names) {
  const d = Object.values(PATCHES).map((rgb, i) => Math.hypot(...rgb.map((v, k) => v - seen[n][i][k])) / Math.hypot(255, 255, 255) * 100);
  colourError[n] = +(d.reduce((a, b) => a + b) / d.length).toFixed(1);
  console.log('  ' + n.padEnd(10) + colourError[n].toFixed(1));
}
console.log('\nembedded frame (a white page from another address), brightness on screen, 0 to 1:');
for (const n of names) console.log('  ' + n.padEnd(10) + frames[n].toFixed(2) + (frames[n] < 0.4 ? '  dark' : '  light'));
if (process.env.FIXED_JSON) writeFileSync(process.env.FIXED_JSON, JSON.stringify({ colourError, frameBrightness: Object.fromEntries(names.map((n) => [n, +frames[n].toFixed(3)])), patches: Object.fromEntries(names.map((n) => [n, seen[n]])) }, null, 1));
