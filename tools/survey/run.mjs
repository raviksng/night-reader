// Opens popular websites with and without Night Reader and judges the pair (see README.md here).
import { createRequire } from 'node:module'; import { spawn } from 'node:child_process'; import { createInterface } from 'node:readline'; import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdtempSync, mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const HERE = import.meta.dirname, REPO = HERE + '/../..';
// Options: --mode new (sites never tested, most visited first) | fails (sites that fail) | recheck (passes from older builds) | retry (timeouts)
//          --minutes N (stop after that long)  --limit N (stop after that many)  --workers N  --only a.com,b.com
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const mode = opt('mode', 'new'), minutes = +opt('minutes', 0), limit = +opt('limit', 0), workers = +opt('workers', 2), only = opt('only', '');
const out = HERE + '/results.jsonl', WORK = '/tmp/night-reader-survey', D = WORK + '/shots'; mkdirSync(D, { recursive: true });
{ const L = WORK + '/lock'; if (existsSync(L)) { try { process.kill(+readFileSync(L, 'utf8'), 0); console.log('already running'); process.exit(1); } catch (e) { if (e.code !== 'ESRCH') throw e; } } writeFileSync(L, String(process.pid)); }
// The extension as it is now, copied so that edits during a run don't reach the browser. BUILD names it by its content.
const FILES = ['manifest.json', 'content.js', 'background.js', 'night.css'];
const BUILD = createHash('sha256').update(['content.js', 'background.js', 'night.css'].map(f => readFileSync(REPO + '/' + f)).join('')).digest('hex').slice(0, 8);
const copy = mkdtempSync('/tmp/nr-ext-'); for (const f of FILES) cpSync(REPO + '/' + f, copy + '/' + f);
for (const f of readdirSync(REPO)) if (/^(icons?|images|_locales)$/.test(f) || /\.(png|html)$/.test(f)) cpSync(REPO + '/' + f, copy + '/' + f, { recursive: true });
const EXT = { plain: null, again: null, nr: copy };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const within = (p, ms, w) => { let t; return Promise.race([p, new Promise((_, n) => { t = setTimeout(() => n(new Error('timeout ' + w)), ms); })]).finally(() => clearTimeout(t)); };
// results.jsonl only ever grows: one line for each test, the last one for a site is what counts.
const last = new Map(); if (existsSync(out)) for (const l of readFileSync(out, 'utf8').split('\n').filter(Boolean)) { const x = JSON.parse(l); last.set(x.url, x); }
const rank = new Map(); readFileSync(HERE + '/sites-us.txt', 'utf8').split('\n').filter(Boolean).forEach((u, i) => rank.set(u.trim(), i + 1));
const want = { new: (x) => !x, fails: (x) => x?.verdict === 'fail', retry: (x) => x?.verdict === 'could not test' && /timeout|has been closed|Target/i.test(x.why || ''), recheck: (x) => x?.verdict === 'pass' && x.build !== BUILD };
if (!want[mode]) throw new Error('unknown mode ' + mode);
let todo = [...rank.keys()].filter(u => only ? only.split(',').includes(u.split('//')[1]) : want[mode](last.get(u))); if (limit) todo = todo.slice(0, limit);
console.log(`build ${BUILD}, mode ${mode}: ${todo.length} sites to do`);
// What an untestable page showed, sorted without keeping its text.
function kindOf(url, s = {}, why = '') { const t = ((s.title || '') + ' ' + (s.said || '')).toLowerCase(), n = (s.note || '') + why;
  if (t.includes('agent-proxy') || /ERR_TUNNEL/.test(n) || /chromewebstore/.test(url)) return 'mine';
  if (/verify you are human|not a robot|press & hold|robot or human|human side|security verification|just a moment|checking your browser|one more step|not a bot|verify(ing)? (that )?you|are you a human|make sure you.re a human|confirm you|captcha|unusual traffic/.test(t) || (s.widget && [403, 429, 405, 401, 202].includes(s.status))) return 'human';
  if (/access denied|blocked|forbidden|access (to this (page|site) )?(is |has been )?(temporarily )?(restricted|denied)|not authori[sz]ed|request could not be satisfied|unusual (activity|behavior)|don.t have access|browsing activity has been paused|error 1\d\d\d|rate limit/.test(t) || [401, 402, 403, 418, 429, 430].includes(s.status)) return 'refused';
  return /HTTP2_PROTOCOL|CONNECTION_RESET|RESPONSE_CODE_FAILURE|EMPTY_RESPONSE/.test(n) ? 'dropped' : 'other'; }
const py = spawn('python3', ['-I', HERE + '/measure.py'], { stdio: ['pipe', 'pipe', 'inherit'] }); const wait = new Map(); let id = 0;
createInterface({ input: py.stdout }).on('line', l => { const m = JSON.parse(l); wait.get(m.id)?.(m); wait.delete(m.id); });
const measure = shots => within(new Promise(r => { wait.set(id, r); py.stdin.write(JSON.stringify({ id: id++, shots }) + '\n'); }), 60000, 'measure');
const collect = () => { const text = [], words = [], out = [];
  // Words nobody can see aren't there to be read either: cut off by a closed menu, lying under something solid, or behind a popup's
  // dimming that lets clicks through. They go in `out`, and count only if the same words could be seen on the page as designed (readAlong).
  const see = (c) => +(/, ([\d.]+)\)$/.exec(c)?.[1] ?? 1), W = innerWidth * 0.9, H = innerHeight * 0.9;
  const dimmed = [...document.querySelectorAll('body *')].some(e => { const r = e.getBoundingClientRect(); if (r.width < W || r.height < H) return false; const c = getComputedStyle(e), m = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(c.backgroundColor); return c.position === 'fixed' && c.pointerEvents === 'none' && !!m && +m[4] >= 0.1 && e.checkVisibility({ opacityProperty: true, visibilityProperty: true }); }) ||
    // (Or drawn by <body> itself, in front of everything: splashlearn.com.)
    ['::before', '::after'].some(p => { const c = getComputedStyle(document.body, p), m = /^rgba\((\d+), (\d+), (\d+), ([\d.]+)\)$/.exec(c.backgroundColor); return c.content !== 'none' && c.position === 'fixed' && +c.zIndex > 0 && parseFloat(c.width) >= W && parseFloat(c.height) >= H && !!m && m[4] * c.opacity >= 0.1; });
  const unseen = (q, el) => { const x = q.left + q.width / 2, y = q.top + q.height / 2; let pinned = false;
    for (let a = el; a && a !== document.body; a = a.parentElement) { const c = getComputedStyle(a); if (c.position === 'fixed' || a.tagName === 'DIALOG') pinned = true; if (c.overflowX === 'visible' && c.overflowY === 'visible') continue; const b = a.getBoundingClientRect(); if (x < b.left - 1 || x > b.right + 1 || y < b.top - 1 || y > b.bottom + 1) return true; }
    if (dimmed && !pinned) return true;
    if (getComputedStyle(el).pointerEvents === 'none') return false; // (the browser can't say what covers these)
    for (let e = document.elementFromPoint(x, y); e && !e.contains(el) && !el.contains(e) && el.getRootNode() === document; e = e.parentElement) if (/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(e.tagName) || see(getComputedStyle(e).backgroundColor) > 0.9) return true;
    return false; };
  // Text behind a popup's dimming, or under the popup, isn't there to be read.
  const hidden = (q, el) => { for (let e = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); e && !e.contains(el) && !el.contains(e); e = e.parentElement) { const c = getComputedStyle(e); if (c.position === 'fixed') return !/, 0\)$/.test(c.backgroundColor) || e.childElementCount > 0; } return false; }; const roots = [document];
  while (roots.length && text.length < 600) { const w = document.createTreeWalker(roots.pop(), 5);
    for (let n; (n = w.nextNode()) && text.length < 600;) { if (n.nodeType === 1) { if (n.shadowRoot) roots.push(n.shadowRoot); continue; }
      if ((n.data || '').trim().length < 3) continue; const el = n.parentElement;
      if (!el || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA|OPTION|TITLE)$/.test(el.tagName) || el.closest('svg') || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      const g = document.createRange(); g.selectNodeContents(n);
      for (const q of g.getClientRects()) { if (q.width < 14 || q.height < 9 || q.top < 0 || q.left < 0 || q.bottom > innerHeight || q.right > innerWidth) continue; if (hidden(q, el)) break; const box = [q.left, q.top, q.width, q.height].map(Math.round), w = n.data.trim().slice(0, 60); if (unseen(q, el)) out.push([w, box]); else { text.push(box); words.push(w); } break; } } }
  const pics = []; for (const e of document.querySelectorAll('img,video,canvas,iframe,[style*="url("],[data-nightread-fix="flip"]')) { const b = e.getBoundingClientRect(); if (b.width < 40 || b.height < 40 || b.bottom < 0 || b.top > innerHeight || !e.checkVisibility()) continue; const c = getComputedStyle(e); if (!/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(e.tagName) && !/url\(/.test(c.backgroundImage)) continue; pics.push([b.left, b.top, b.width, b.height].map(Math.round)); if (pics.length > 300) break; }
  const adult = !!document.querySelector('meta[name="rating" i][content*="adult" i], meta[name="rating" i][content*="mature" i], meta[content^="RTA-5042"]') || /\b(porn\w*|xxx|hentai|sex videos?|escorts?)\b/i.test(document.title);
  return { said: (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 220), widget: [...document.querySelectorAll('iframe[src],script[src]')].map(e => (/challenges\.cloudflare|captcha-delivery|px-cloud|perimeterx|hcaptcha|recaptcha|arkoselabs|awswaf|geetest/.exec(e.src) || [])[0]).find(Boolean) || null, type: document.contentType, text, words, out, pics, chars: document.body?.innerText.length ?? 0, title: document.title.slice(0, 80), adult }; };
// (Only as many of them as are missing: a button that rolls to a second copy of its words when pointed at has that copy hidden
// from the start, with and without Night Reader: onepay.com.)
const readAlong = S => { const missing = new Map(); const count = (w, n) => missing.set(w, (missing.get(w) || 0) + n); for (const w of S.plain.words) count(w, 1); for (const w of S.nr.words) count(w, -1);
  for (const [w, box] of S.nr.out || []) if (missing.get(w) > 0) { count(w, -1); S.nr.text.push(box); } return S; };
const wall = /just a moment|access denied|attention required|robot|captcha|blocked|are you a human|pardon our interruption|verify you are human|security check|rate limited|error 1\d\d\d/i;
async function open(ext) { const dir = mkdtempSync('/tmp/h2h-');
  const ctx = await chromium.launchPersistentContext(dir, { headless: true, channel: 'chromium', acceptDownloads: false, viewport: { width: 1366, height: 900 }, locale: 'en-US', ...(process.env.HTTPS_PROXY ? { proxy: { server: process.env.HTTPS_PROXY } } : {}), args: ['--mute-audio', ...(ext ? [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`] : [])] });
  if (ext) { ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 20000 }); await sleep(4000); }
  const [first, ...more] = ctx.pages(); for (const p of more) await p.close().catch(() => {}); return { ctx, dir, blank: first }; }
const shut = async b => { if (b) { await within(b.ctx.close(), 15000, 'close').catch(() => {}); rmSync(b.dir, { recursive: true, force: true, maxRetries: 3 }); } };
async function load(b, url, png, wait = 7000) { const r = {}; const p = await b.ctx.newPage(); p.on('dialog', d => d.dismiss().catch(() => {}));
  try { const resp = await p.goto(url, { waitUntil: 'load', timeout: 40000 }).catch(e => { r.note = e.message.split('\n')[0].slice(0, 80); return null; }); r.status = resp?.status() ?? null; await sleep(wait);
    Object.assign(r, await within(p.evaluate(collect), 15000, 'collect')); if (!r.adult) { await p.screenshot({ path: png, timeout: 25000 }); r.png = png; } } catch (e) { r.error = e.message.split('\n')[0].slice(0, 90); }
  try { const c = await b.ctx.newCDPSession(p); const v = new Map(); c.on('ServiceWorker.workerVersionUpdated', e => e.versions.forEach(x => v.set(x.versionId, x))); await within(c.send('ServiceWorker.enable'), 3000, 's'); await sleep(200);
    for (const x of v.values()) if (!/^chrome-extension:/.test(x.scriptURL) && x.runningStatus !== 'stopped') await within(c.send('ServiceWorker.stopWorker', { versionId: x.versionId }), 2000, 's').catch(() => {}); } catch {}
  for (const q of b.ctx.pages()) if (q !== b.blank) await within(q.close(), 5000, 'c').catch(() => {}); return r; }
// (Chrome's own page about a broken connection isn't the site: login.ny.gov.)
const bad = r => r.type && !/html/.test(r.type) ? 'not a web page (' + r.type + ')' : r.chars < 400 && /\bERR_[A-Z_]{5,}/.test(r.said || '') ? 'browser error page ' + /\bERR_[A-Z_]+/.exec(r.said)[0] : r.error ? 'error ' + r.error : r.note && r.chars < 400 ? r.note : wall.test(r.title || '') ? 'human check or refusal' : ((r.text?.length ?? 0) + (r.out?.length ?? 0) < 3 || (r.chars < 400 && r.status !== 200)) ? `nothing to see (status ${r.status})` : [403, 429, 503].includes(r.status) && r.chars < 1500 ? 'refused' : null;
let next = 0, fin = 0; const tally = {}; const t0 = Date.now(); process.on('unhandledRejection', () => {});
async function worker() { let B = null, used = 0; while (next < todo.length && !(minutes && Date.now() - t0 > minutes * 60000)) { const i = next++, url = todo[i], rec = { rank: rank.get(url), url }; const h = new URL(url).hostname;
  try { if (!B || used >= 20) { if (B) for (const k in B) await shut(B[k]); B = {}; for (const k of ['plain', 'nr']) B[k] = await open(EXT[k]); used = 0; } used++;
    const S = {}; const f = k => `${D}/${h}-${k}.png`;
    [S.plain, S.nr] = await within(Promise.all([load(B.plain, url, f('plain')), load(B.nr, url, f('nr'))]), 100000, 'site');
    (globalThis.lastPlain ||= {})[url] = { status: S.plain.status, title: S.plain.title, said: S.plain.said, widget: S.plain.widget, note: S.plain.note || S.plain.error };
    if (/^chromewebstore/.test(h)) { rec.verdict = 'could not test'; rec.why = 'Chrome allows no extension on its own store'; } else if (S.plain.adult) rec.verdict = 'adult'; else if (bad(S.plain)) { rec.verdict = 'could not test'; rec.why = bad(S.plain); }
    else {
      const b = ['nr'].map(k => bad(S[k]) && k + ': ' + bad(S[k])).filter(Boolean)[0];
      if (b) { rec.verdict = 'could not test'; rec.why = b; } else { let m = await measure(readAlong(S)); if (m.nr?.reasons.length) { S.again = await within(load(B.plain, url, f('again')), 80000, 'site'); if (S.again.png && !bad(S.again)) m = await measure(S);
        if (m.nr?.reasons.length) { const T = {}; [T.plain, T.nr] = await within(Promise.all([load(B.plain, url, f('plain'), 14000), load(B.nr, url, f('nr'), 14000)]), 115000, 'site'); if (T.plain.png && T.nr.png && !bad(T.plain) && !bad(T.nr)) { T.again = S.again.png ? S.again : undefined; if (!T.again) delete T.again; const k = await measure(readAlong(T)); if (k.nr) m = k; } } } if (m.error) { rec.verdict = 'could not test'; rec.why = m.error; } else { rec.verdict = m.nr.reasons.length ? 'fail' : 'pass'; rec.plain = m.plain; rec.nr = m.nr; } } }
  } catch (e) { rec.verdict = 'could not test'; rec.why = e.message.slice(0, 90); used = 99; }
  if (rec.verdict !== 'fail') for (const k of ['plain', 'nr', 'again']) rmSync(`${D}/${h}-${k}.png`, { force: true });
  if (rec.verdict === 'could not test') rec.kind = kindOf(url, globalThis.lastPlain?.[url], rec.why);
  const line = { rank: rec.rank, url, verdict: rec.verdict, ...(rec.nr?.reasons.length ? { reasons: rec.nr.reasons } : {}), ...(rec.kind ? { kind: rec.kind, why: String(rec.why).slice(0, 60) } : {}), at: new Date().toISOString().slice(0, 16) + 'Z', build: BUILD };
  appendFileSync(out, JSON.stringify(line) + '\n'); tally[rec.verdict] = (tally[rec.verdict] || 0) + 1;
  if (++fin % 10 === 0) console.log(fin, '/', todo.length, JSON.stringify(tally), ((Date.now() - t0) / 60000).toFixed(1) + ' min'); }
  if (B) for (const k in B) await shut(B[k]); }
await Promise.all(Array.from({ length: +workers || 2 }, async (_, i) => { await sleep(i * 5000); return worker(); })); console.log('DONE', JSON.stringify(tally)); process.exit(0);
