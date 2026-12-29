// Records everything a page loads, so it can be replayed byte for byte later (replay.mjs).
// A recording holds full copies of other people's pages: keep it on your machine, don't publish it.
//
//   node tools/eval/record.mjs <recordings dir> <pages file>
//
// The pages file has one "<name> <address>" pair per line.
import { chromium } from 'playwright';
import { readFileSync, mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [harDir, pagesFile] = process.argv.slice(2);
if (!harDir || !pagesFile) {
  console.error('usage: node record.mjs <recordings dir> <pages file>');
  process.exit(1);
}
mkdirSync(harDir, { recursive: true });
const proxy = process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } } : {};
for (const line of readFileSync(pagesFile, 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#'))) {
  const [name, url] = line.split(/\s+/);
  const ctx = await chromium.launchPersistentContext(mkdtempSync(join(tmpdir(), 'rec-')), {
    headless: true, channel: 'chromium', viewport: { width: 1366, height: 900 }, locale: 'en-US', ...proxy,
    recordHar: { path: `${harDir}/${name}.har`, content: 'embed', mode: 'full' }, serviceWorkers: 'block',
  });
  const page = await ctx.newPage();
  await page.goto(url, { waitUntil: 'load', timeout: 60000 }).catch((e) => console.log('note:', e.message.split('\n')[0]));
  await new Promise((r) => setTimeout(r, 7000));
  console.log(name, '| elements', await page.evaluate(() => document.getElementsByTagName('*').length), '|', (await page.title()).slice(0, 50));
  await ctx.close();
}
