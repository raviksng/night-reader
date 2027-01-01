// How much processor time does Night Reader itself take on a long page? Compares builds on a
// page made for the purpose, so it needs no recordings and no internet.
//   node tools/eval/speed.mjs <folder of the released build> .
// Prints the milliseconds spent in content.js (and in what it asks of the browser), the middle
// of five loads each, taken in turns, and ends with status 1 if the last build takes over 1.35 times the first.
// For the last build it also lists the functions the time went to, browser calls included.
import { chromium } from 'playwright';
import { createServer } from 'node:http';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const builds = process.argv.slice(2);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const words = 'Plain words that fill a long page with ordinary text. ';
const card = (i) => `<article class="card c${i % 7}"><header><a href="#"><h3>Story ${i}</h3></a><span class=tag>News</span></header>
  <div class=pic><svg width=24 height=24><path d="M2 2h20v20z"/></svg><div class=over><b>Over the picture</b></div></div>
  <p>${words.repeat(2)}<em>and</em> <a href="#">a link</a></p><ul><li>One<li>Two <small>small</small><li>Three</ul><button>Read more</button></article>`;
const html = `<!doctype html><meta charset=utf-8><title>Long page</title><style>
  body{margin:0;font:16px/1.4 sans-serif;color:#222;background:#fff} nav{position:sticky;top:0;background:#123a5c;color:#fff;padding:12px;z-index:5}
  .card{position:relative;border:1px solid #ddd;margin:12px;padding:12px} .c1{background:#f4f4f4} .c2{background:#102030;color:#eee} .c3 button{background:#0a58ca;color:#fff}
  .pic{position:relative;height:120px;background:linear-gradient(#333,#111)} .over{position:absolute;left:10px;bottom:10px;color:#fff;z-index:1} .tag{background:#c00;color:#fff;padding:2px 6px}
</style><nav><a href="#">Home</a> <a href="#">World</a></nav><main>${Array.from({ length: 700 }, (_, i) => card(i)).join('')}</main>
<script>addEventListener('load',()=>{let n=0;const t=setInterval(()=>{const d=document.createElement('div');d.innerHTML='<section><p>Late words</p></section>'.repeat(20);(n%2?document.body:document.querySelector('main')).append(d);if(++n>30)clearInterval(t)},40)})</script>`;
const server = createServer((q, r) => r.writeHead(200, { 'content-type': 'text/html' }).end(html)).listen(0);
const url = `http://127.0.0.1:${server.address().port}/`;

// The machine's own speed drifts from one minute to the next, so the builds take turns.
const ROUNDS = 5;
const open = [];
for (const b of builds) {
  const dir = resolve(b);
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'nr-speed-')), { headless: true, channel: 'chromium',
    viewport: { width: 1366, height: 900 }, args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`] });
  open.push({ name: b, ctx, runs: [] });
}
await sleep(2500);
const where = {};
for (let round = 0; round < ROUNDS; round++) {
  for (const { ctx, runs } of open) {
    const page = await ctx.newPage();
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Profiler.enable');
    await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    await cdp.send('Profiler.start');
    await page.goto(url, { waitUntil: 'load' });
    await sleep(8000);
    const { profile } = await cdp.send('Profiler.stop');
    const parent = new Map();
    const ours = new Map(profile.nodes.map((n) => [n.id, /^chrome-extension:.*content\.js/.test(n.callFrame.url)]));
    const frames = new Map(profile.nodes.map((n) => [n.id, `${n.callFrame.functionName || 'unnamed'} (line ${n.callFrame.lineNumber + 1})`]));
    for (const n of profile.nodes) for (const c of n.children || []) parent.set(c, n.id);
    let ms = 0;
    profile.samples.forEach((id, k) => {
      for (let j = id; j; j = parent.get(j)) {
        if (!ours.get(j)) continue;
        const took = (profile.timeDeltas[k] || 0) / 1000;
        ms += took;
        if (ctx === open.at(-1).ctx) where[frames.get(j)] = (where[frames.get(j)] || 0) + took / ROUNDS;
        break;
      }
    });
    runs.push(Math.round(ms));
    await page.close();
  }
}
const middle = (list) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];
for (const { name, ctx, runs } of open) {
  await ctx.close();
  console.log(`${name}: ${middle(runs)} ms (loads: ${runs.join(', ')})`);
}
server.close();
console.log('Milliseconds per load, by function:');
for (const [at, ms] of Object.entries(where).sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${ms.toFixed(0).padStart(4)}  ${at}`);
if (open.length > 1) {
  // Each round compared with itself, and the middle one counts.
  const ratio = middle(open.at(-1).runs.map((ms, i) => ms / open[0].runs[i]));
  console.log(`The last build takes ${ratio.toFixed(2)} times as long as the first. ${ratio > 1.35 ? 'TOO SLOW: find out why before pushing.' : 'Fine.'}`);
  process.exitCode = ratio > 1.35 ? 1 : 0;
}
