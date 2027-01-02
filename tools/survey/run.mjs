// Opens popular websites with and without Night Reader and judges the pair (see README.md here).
import { createRequire } from 'node:module'; import { spawn, spawnSync } from 'node:child_process'; import { createInterface } from 'node:readline'; import { createHash } from 'node:crypto'; import { availableParallelism, totalmem } from 'node:os';
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdtempSync, mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const HERE = import.meta.dirname, REPO = HERE + '/../..';
// Options: --mode new (sites never tested with their inner pages, most visited first) | fails (sites that fail) | recheck (passes from older builds) | retry (timeouts)
//          --minutes N (stop after that long)  --limit N (stop after that many)  --workers N  --only a.com,b.com
// Batches (see metrics.py): --batch K --pages N tests sites nobody has looked at yet, in an order drawn once by lot from the 2,000 most visited,
//          until N pages are done; --again K tests the same pages of that batch again. --keep NAME keeps every picture in /tmp/night-reader-survey/keep/NAME
//          (rejudge.py can judge them anew). --ext FOLDER tests another build, --out FILE writes its results elsewhere, so that they don't count.
const opt = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1]; };
const mode = opt('mode', 'new'), minutes = +opt('minutes', 0), limit = +opt('limit', 0), workers = +opt('workers', Math.max(1, Math.min(8, availableParallelism(), Math.floor(totalmem() / 3e9)))), only = opt('only', ''), batch = +opt('batch', 0), again = +opt('again', 0), enough = +opt('pages', 0), keep = opt('keep', '');
const INNER = 3; // pages behind the first one that are looked at as well
const results = HERE + '/results.jsonl', out = opt('out', results), WORK = '/tmp/night-reader-survey', D = WORK + (keep ? '/keep/' + keep : '/shots'); mkdirSync(D, { recursive: true });
{ const L = WORK + '/lock'; if (existsSync(L)) { try { process.kill(+readFileSync(L, 'utf8'), 0); console.log('already running'); process.exit(1); } catch (e) { if (e.code !== 'ESRCH') throw e; } } writeFileSync(L, String(process.pid)); }
// The extension as it is now, copied so that edits during a run don't reach the browser. BUILD names it by its content.
const FROM = opt('ext', REPO); const FILES = ['manifest.json', 'content.js', 'background.js', 'night.css'];
const BUILD = createHash('sha256').update(['content.js', 'background.js', 'night.css'].map(f => readFileSync(FROM + '/' + f)).join('')).digest('hex').slice(0, 8);
const copy = mkdtempSync('/tmp/nr-ext-'); for (const f of FILES) cpSync(FROM + '/' + f, copy + '/' + f);
for (const f of readdirSync(FROM)) if (/^(icons?|images|_locales)$/.test(f) || /\.(png|html)$/.test(f)) cpSync(FROM + '/' + f, copy + '/' + f, { recursive: true });
const EXT = { plain: null, again: null, nr: copy };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const within = (p, ms, w) => { let t; return Promise.race([p, new Promise((_, n) => { t = setTimeout(() => n(new Error('timeout ' + w)), ms); })]).finally(() => clearTimeout(t)); };
// Results count only if they come from this test, or a later one. Raise it, here and in metrics.py, when the judge changes so much that numbers from
// before and after can't be compared. (Lines without it are from before 07:59 on 2 January 2027, when a judge that had failed still gave a pass, or from just after.)
// (3, later on 2 January 2027: a light ground that is only dimmed to a light grey, with the page's words on it, is not dark. Two of ten passing pages of batch 1 were like that.)
const JUDGE = 3, counts = (x) => !!x && (x.judge || (x.at >= '2027-01-02T07:59Z' ? 2 : 1)) >= JUDGE;
// results.jsonl only ever grows: one line for each test, the newest one for a site is what counts (not the last one: lines of several computers are merged).
const last = new Map(), drawn = new Map(); for (const x of readFileSync(results, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)).sort((a, b) => a.at < b.at ? -1 : a.at > b.at ? 1 : 0)) { last.set(x.url, x); if (x.batch && !x.again && counts(x)) drawn.set(x.url, x); }
const rank = new Map(); readFileSync(HERE + '/sites-us.txt', 'utf8').split('\n').filter(Boolean).forEach((u, i) => rank.set(u.trim(), i + 1));
const want = { new: (x) => !x || (x.verdict === 'pass' && !(x.pages && counts(x))), fails: (x) => x?.verdict === 'fail', retry: (x) => x?.verdict === 'could not test' && /timeout|has been closed|Target/i.test(x.why || ''), recheck: (x) => x?.verdict === 'pass' && x.pages && counts(x) && x.build !== BUILD };
if (!want[mode]) throw new Error('unknown mode ' + mode);
let todo = [...rank.keys()].filter(u => only ? only.split(',').includes(u.split('//')[1]) : want[mode](last.get(u))); 
// A batch: in an order that only depends on the address, so that every batch is as hard as the next.
const lot = (u) => createHash('sha256').update('night reader ' + u).digest('hex');
if (batch) todo = [...rank.keys()].filter(u => rank.get(u) <= 2000 && !drawn.has(u) && /^(pass|fail)$/.test(last.get(u)?.verdict || '') && !(last.get(u).full && counts(last.get(u)))).sort((a, b) => lot(a) < lot(b) ? -1 : 1);
if (again) todo = [...drawn.values()].filter(x => x.batch === again && x.verdict !== 'could not test' && x.verdict !== 'adult').map(x => x.url);
if (limit) todo = todo.slice(0, limit);
console.log(`build ${BUILD}, mode ${mode}: ${todo.length} sites to do`);
// What an untestable page showed, sorted without keeping its text.
function kindOf(url, s = {}, why = '') { const t = ((s.title || '') + ' ' + (s.said || '')).toLowerCase(), n = (s.note || '') + why;
  if (t.includes('agent-proxy') || /ERR_TUNNEL/.test(n) || /chromewebstore/.test(url)) return 'mine';
  if (/verify you are human|not a robot|press & hold|robot or human|human side|security verification|just a moment|checking your browser|one more step|not a bot|verify(ing)? (that )?you|are you a human|make sure you.re a human|confirm you|captcha|unusual traffic/.test(t) || (s.widget && [403, 429, 405, 401, 202].includes(s.status))) return 'human';
  if (/access denied|blocked|forbidden|access (to this (page|site) )?(is |has been )?(temporarily )?(restricted|denied)|not authori[sz]ed|request could not be satisfied|unusual (activity|behavior)|don.t have access|browsing activity has been paused|error 1\d\d\d|rate limit/.test(t) || [401, 402, 403, 418, 429, 430].includes(s.status)) return 'refused';
  return /HTTP2_PROTOCOL|CONNECTION_RESET|RESPONSE_CODE_FAILURE|EMPTY_RESPONSE/.test(n) ? 'dropped' : 'other'; }
const PY = existsSync(REPO + '/.venv/bin/python3') ? REPO + '/.venv/bin/python3' : 'python3';
{ const t = spawnSync(PY, ['-I', HERE + '/measure.py', '--selftest'], { encoding: 'utf8' }); console.log((t.stdout || '') + (t.stderr || '')); if (t.status !== 0) { console.log('The judge does not find what it should. Nothing was tested.'); process.exit(1); } }
const py = spawn(PY, ['-I', HERE + '/measure.py'], { stdio: ['pipe', 'pipe', 'inherit'] }); const wait = new Map(); let id = 0;
createInterface({ input: py.stdout }).on('line', l => { const m = JSON.parse(l); wait.get(m.id)?.(m); wait.delete(m.id); });
const measure = shots => within(new Promise(r => { wait.set(id, r); py.stdin.write(JSON.stringify({ id: id++, shots }) + '\n'); }), 60000, 'measure');
const collect = () => { const text = [], words = [], out = [], lines = []; // (lines: where every line of words is, to leave them out when pictures are compared)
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
      const g = document.createRange(); g.selectNodeContents(n); for (const q of g.getClientRects()) if (lines.length < 2000 && q.bottom > 0 && q.top < innerHeight) lines.push([q.left, q.top, q.width, q.height].map(Math.round));
      for (const q of g.getClientRects()) { if (q.width < 14 || q.height < 9 || q.top < 0 || q.left < 0 || q.bottom > innerHeight || q.right > innerWidth) continue; if (hidden(q, el)) break; const box = [q.left, q.top, q.width, q.height].map(Math.round), w = n.data.trim().slice(0, 60); if (unseen(q, el)) out.push([w, box]); else { text.push(box); words.push(w); } break; } } }
  // (Only the part of a picture that its frame lets through.)
  const shown = (e, b) => { let [l, t, r, d] = [b.left, b.top, b.right, b.bottom]; for (let a = e.parentElement; a && a !== document.body; a = a.parentElement) { const c = getComputedStyle(a); if (c.overflowX === 'visible' && c.overflowY === 'visible') continue; const q = a.getBoundingClientRect(); l = Math.max(l, q.left); t = Math.max(t, q.top); r = Math.min(r, q.right); d = Math.min(d, q.bottom); } return [l, t, r, d].map(Math.round); };
  // Does it lie on top there, or is another picture or a block with a colour in front of it? Asked at nine points.
  const onTop = (e, [l, t, r, d]) => { if (getComputedStyle(e).pointerEvents === 'none') return 9; let n = 0; for (let i = 0; i < 9; i++) { const x = Math.max(l, 0) + (Math.min(r, innerWidth) - Math.max(l, 0)) * ((i % 3) + 0.5) / 3, y = Math.max(t, 0) + (Math.min(d, innerHeight) - Math.max(t, 0)) * (Math.floor(i / 3) + 0.5) / 3; for (const o of document.elementsFromPoint(x, y)) { if (o === e) { n++; break; } const c = getComputedStyle(o); if (/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(o.tagName) || c.backgroundImage.includes('url(') || see(c.backgroundColor) > 0.5 && c.backgroundColor !== 'rgba(0, 0, 0, 0)') break; } } return n; };
  // How solid it is (a slide that is fading shows the page through it), and for a film, whether an odd number of filters turn it: then it is a negative, whatever it shows just now.
  const solid = (e) => { let o = 1; for (let a = e; a; a = a.assignedSlot || a.parentElement || a.parentNode?.host) o *= +getComputedStyle(a).opacity; return Math.round(o * 100); };
  const turned = (e) => { if (e.tagName !== 'VIDEO' || e.closest(':modal, :popover-open')) return 0; let n = 0; for (let a = e; a; a = a.assignedSlot || a.parentElement || a.parentNode?.host) n += (getComputedStyle(a).filter.match(/invert\(1\)/g) || []).length; return n % 2; };
  const pics = []; for (const e of document.querySelectorAll('img,video,canvas,iframe,[style*="url("],[data-nightread-fix="flip"]')) { const b = e.getBoundingClientRect(); if (b.width < 40 || b.height < 40 || b.bottom < 0 || b.top > innerHeight || !e.checkVisibility()) continue; const c = getComputedStyle(e); if (!/^(IMG|VIDEO|CANVAS|IFRAME)$/.test(e.tagName) && !/url\(/.test(c.backgroundImage)) continue; pics.push([...[b.left, b.top, b.width, b.height].map(Math.round), e.tagName === 'IMG' ? e.currentSrc : /^(VIDEO|CANVAS|IFRAME)$/.test(e.tagName) ? '' : /url\("?(.*?)"?\)/.exec(c.backgroundImage)?.[1] || '', e.getAttribute('data-nightread-fix') || '', e.naturalWidth === 0 ? 0 : 1, ...shown(e, b), onTop(e, shown(e, b)), solid(e), turned(e), /^(VIDEO|CANVAS|IFRAME)$/.test(e.tagName) ? 1 : 0, e.tagName === 'IMG' ? 0 : 1].map((v) => typeof v === 'string' ? v.slice(0, 300) : v)); if (pics.length > 300) break; }
  const adult = !!document.querySelector('meta[name="rating" i][content*="adult" i], meta[name="rating" i][content*="mature" i], meta[content^="RTA-5042"]') || /\b(porn\w*|xxx|hentai|sex videos?|escorts?)\b/i.test(document.title);
  return { said: (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 220), widget: [...document.querySelectorAll('iframe[src],script[src]')].map(e => (/challenges\.cloudflare|captcha-delivery|px-cloud|perimeterx|hcaptcha|recaptcha|arkoselabs|awswaf|geetest/.exec(e.src) || [])[0]).find(Boolean) || null, type: document.contentType, text, words, out, lines, pics, chars: document.body?.innerText.length ?? 0, title: document.title.slice(0, 80), adult }; };
// (Only as many of them as are missing: a button that rolls to a second copy of its words when pointed at has that copy hidden
// from the start, with and without Night Reader: onepay.com.)
// The whole page is looked at, one window after another. Some pages scroll inside a block of their own.
const SCREENS = 12, STEP = 840; // (the windows overlap a little, as a header fixed to the top hides the first lines)
const scroller = () => { const own = document.scrollingElement; if (own && own.scrollHeight > innerHeight + 60 && !/hidden|clip/.test(getComputedStyle(own).overflowY)) return own; let best = own, most = innerWidth * innerHeight * 0.4; for (const e of document.querySelectorAll('body, body *')) { if (e.scrollHeight < e.clientHeight + 60 || e.clientHeight < innerHeight * 0.5) continue; if (!/auto|scroll/.test(getComputedStyle(e).overflowY)) continue; const a = e.clientWidth * e.clientHeight; if (a > most) [best, most] = [e, a]; } return best; };
const scrollTo = async (p, y) => (p.scroller ||= await p.evaluateHandle(scroller)).evaluate((e, y) => { e.scrollTo({ top: y, behavior: 'instant' }); return [e.scrollTop, e.scrollHeight, e.clientHeight]; }, y);
// How much further down the same words are on the other page (an advertisement or a banner can push everything down). Words in a
// menu fixed to the window say nothing about that.
const further = (p, words) => p.scroller.evaluate((e, words) => { const want = new Map(words), found = new Map(); const w = document.createTreeWalker(document.body, 4); for (let n, i = 0; i < 60000 && (n = w.nextNode()); i++) { const t = n.data.trim().slice(0, 60); if (!want.has(t) || !n.parentElement?.checkVisibility()) continue; const g = document.createRange(); g.selectNodeContents(n); const r = g.getBoundingClientRect(); let pinned = false; for (let a = n.parentElement; a && !pinned; a = a.parentElement) pinned = /fixed|sticky/.test(getComputedStyle(a).position); if (r.height && !pinned) found.set(t, found.has(t) ? null : r.top + e.scrollTop); } const d = [...found].filter(([, y]) => y !== null).map(([t, y]) => y - want.get(t)).sort((a, b) => a - b); return d.length >= 3 ? Math.round(d[d.length >> 1]) : null; }, words);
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
    Object.assign(r, await within(p.evaluate(collect), 15000, 'collect')); if (!r.adult) { await p.screenshot({ path: png + '-0.png', timeout: 25000 }); r.png = png + '-0.png'; } } catch (e) { r.error = e.message.split('\n')[0].slice(0, 90); }
  r.page = p; return r; }
async function done(b, p) {
  try { const c = await b.ctx.newCDPSession(p); const v = new Map(); c.on('ServiceWorker.workerVersionUpdated', e => e.versions.forEach(x => v.set(x.versionId, x))); await within(c.send('ServiceWorker.enable'), 3000, 's'); await sleep(200);
    for (const x of v.values()) if (!/^chrome-extension:/.test(x.scriptURL) && x.runningStatus !== 'stopped') await within(c.send('ServiceWorker.stopWorker', { versionId: x.versionId }), 2000, 's').catch(() => {}); } catch {}
  for (const q of b.ctx.pages()) if (q !== b.blank) await within(q.close(), 5000, 'c').catch(() => {}); }
// Both pages side by side, from top to bottom: [{ plain, nr }] for each window, and how many the page has.
async function walk(S, f, wait) { const shots = [{ plain: S.plain, nr: S.nr }]; let off = 0; let [, high, view] = await scrollTo(S.plain.page, 0); await scrollTo(S.nr.page, 0);
  for (let k = 1; k < SCREENS && k * STEP < high - view + STEP - 60; k++) { const [y, h] = await scrollTo(S.plain.page, k * STEP); high = h; await sleep(wait); const P = await within(S.plain.page.evaluate(collect), 15000, 'collect');
    const d = await within(further(S.nr.page, P.words.map((w, i) => [w, P.text[i][1] + y])), 8000, 'further').catch(() => null); if (d !== null) off = d; await scrollTo(S.nr.page, y + off); await sleep(wait);
    // (What loads as it comes into view can push the page about: if the words have moved since, go after them, once.)
    const moved = await within(further(S.nr.page, P.words.map((w, i) => [w, P.text[i][1] + y])), 8000, 'further').catch(() => null); if (moved !== null && Math.abs(moved - off) > 12) { off = moved; await scrollTo(S.nr.page, y + off); await sleep(wait / 2); } const N = await within(S.nr.page.evaluate(collect), 15000, 'collect');
    P.png = `${f('plain')}-${k}.png`; N.png = `${f('nr')}-${k}.png`; await Promise.all([S.plain.page.screenshot({ path: P.png, timeout: 25000 }), S.nr.page.screenshot({ path: N.png, timeout: 25000 })]); shots.push({ plain: P, nr: N }); if (y + view >= h - 4) break; }
  return { shots, of: Math.max(shots.length, Math.ceil((high - view) / STEP) + 1) }; }
// Pages of the same site to look at as well: from different parts of it, spread over the page's links. Nothing that signs in or out, buys, sends or downloads.
// Pages of single people are left out: their names don't belong in results.jsonl, which is public. On a site made of people's pages a name can come
// right after the host (github.com, tumblr.com): there only the site's own pages are looked at.
const OF_PEOPLE = { names: String.raw`/@|/(u|user|users|profile|profiles|people|members?)/`,
  hosts: String.raw`(^|\.)(github|gitlab|tumblr|twitter|x|threads|tiktok|medium|patreon|linktr|soundcloud|twitch|flickr|behance|dribbble|deviantart|instagram|facebook|pinterest|snapchat|vimeo|quora|substack|ko-fi|onlyfans|fansly|replit|codepen|huggingface|kaggle|producthunt|letterboxd|strava|venmo)\.(com|net|ee|co|tv)$`,
  own: String.raw`^(about|accessibility|advertis\w*|apps?|ads|blog|brand|business|careers|collections|communit\w*|compan\w*|contact|cookies?|creators?|customer-stories|developers?|directory|discover|docs|education|enterprise|explore|features?|games|guidelines|help|ideas|jobs|legal|local|marketplace|newsroom|partners?|platform|policies|policy|popular|premium|press|pricing|privacy|products?|reg|resources|safety|search|security|solutions|sponsors|support|team|templates|terms|tools|topics|tos|trending|trust|web|why-\w+)$` };
const ofSomeone = (u) => { const { hostname, pathname } = new URL(u); return new RegExp(OF_PEOPLE.names, 'i').test(pathname) || (new RegExp(OF_PEOPLE.hosts).test(hostname) && !new RegExp(OF_PEOPLE.own, 'i').test(pathname.split('/').filter(Boolean)[0] || '')); };
const inner = ({ names, hosts, own }) => { const bare = (h) => h.replace(/^www\./, ''), here = location.pathname.replace(/\/$/, ''), part = (p) => { const s = p.split('/').filter(Boolean); return /^[a-z]{2}([-_][a-z]{2})?$/i.test(s[0] || '') && s[1] ? s[1] : s[0]; }; const found = new Map();
  for (const a of document.querySelectorAll('a[href]')) { let u; try { u = new URL(a.href); } catch { continue; } const p = u.pathname.replace(/\/$/, ''); if (!/^https?:$/.test(u.protocol) || bare(u.hostname) !== bare(location.hostname) || !p || p === here || p.length > 90 || a.hasAttribute('download')) continue;
    if (/\.(pdf|zip|jpe?g|png|gif|svg|webp|mp[34]|docx?|xlsx?|pptx?|dmg|exe|apk|xml|rss|ics|csv|txt|json)$/i.test(p) || /(log|sign)[-_]?(in|out|up|off|on)|logout|regist|account|cart|checkout|basket|\bbag\b|auth|sso|password|unsubscribe|subscribe|donat|payment|delete|remove|vote|share|print|download|adult|casino|bet(ting)?\b|javascript/i.test(p)) continue;
    if (new RegExp(names, 'i').test(p) || (new RegExp(hosts).test(location.hostname) && !new RegExp(own, 'i').test(part(p) || ''))) continue; // (see OF_PEOPLE)
    const k = part(p); if (k && !found.has(k)) found.set(k, u.origin + u.pathname); }
  const all = [...found.values()]; return all.length <= 3 ? all : [0.15, 0.5, 0.85].map((q) => all[Math.floor(all.length * q)]); };
// One try: what is wrong, and where. `before` is the try before it: what differs between two visits to the page as designed is not Night Reader's doing.
async function look(B, url, f, wait, pause, before, tag) { const S = {}; [S.plain, S.nr] = await Promise.all([load(B.plain, url, f('plain'), wait), load(B.nr, url, f('nr'), wait)]); const out = { S, wrong: [] };
  try { if (S.plain.adult || bad(S.plain) || bad(S.nr)) return out; if (!before) out.links = await within(S.plain.page.evaluate(inner, OF_PEOPLE), 8000, 'links').catch(() => []); const w = await walk(S, f, pause); Object.assign(out, w); const light = ({ page, ...r }) => r;
    for (let k = 0; k < w.shots.length; k++) { const T = { plain: light(w.shots[k].plain), nr: light(w.shots[k].nr), k }; if (before?.shots?.[k]) T.again = light(before.shots[k].plain); readAlong(T); if (keep) appendFileSync(D + '/tries.jsonl', JSON.stringify({ tag, url, try: before ? 2 : 1, k, shots: T }) + '\n'); const m = await measure(T); if (m.error) { out.error = m.error; continue; } for (const r of m.nr.reasons) out.wrong.push({ r, k, what: '' }); for (const t of m.unseen) out.wrong.push({ r: 'words invisible', k, what: t }); for (const t of m.negative) out.wrong.push({ r: 'picture negative', k, what: t }); } }
  finally { await Promise.all([done(B.plain, S.plain.page), done(B.nr, S.nr.page)]); delete S.plain.page; delete S.nr.page; } return out; }
// (Chrome's own page about a broken connection isn't the site: login.ny.gov.)
const bad = r => r.type && !/html/.test(r.type) ? 'not a web page (' + r.type + ')' : r.chars < 400 && /\bERR_[A-Z_]{5,}/.test(r.said || '') ? 'browser error page ' + /\bERR_[A-Z_]+/.exec(r.said)[0] : r.error ? 'error ' + r.error : r.note && r.chars < 400 ? r.note : wall.test(r.title || '') ? 'human check or refusal' : ((r.text?.length ?? 0) + (r.out?.length ?? 0) < 3 || (r.chars < 400 && r.status !== 200)) ? `nothing to see (status ${r.status})` : [403, 429, 503].includes(r.status) && r.chars < 1500 ? 'refused' : null;
let next = 0, fin = 0, pages = 0, badPages = 0; const tally = {}; const t0 = Date.now(); process.on('unhandledRejection', () => {});
// One page: loaded twice, gone down, judged; and once more if anything is wrong.
async function testPage(B, url, tag) { const rec = {}, f = k => `${D}/${tag}-${k}`, one = await within(look(B, url, f, 7000, 700, null, tag), 170000, 'site'), S = one.S;
  (globalThis.lastPlain ||= {})[url] = { status: S.plain.status, title: S.plain.title, said: S.plain.said, widget: S.plain.widget, note: S.plain.note || S.plain.error }; rec.links = one.links || [];
  if (S.plain.adult) rec.verdict = 'adult'; else if (bad(S.plain)) { rec.verdict = 'could not test'; rec.why = bad(S.plain); }
  else if (bad(S.nr)) { rec.verdict = 'could not test'; rec.why = 'nr: ' + bad(S.nr); } else if (!one.shots || one.error) { rec.verdict = 'could not test'; rec.why = one.error ? 'judge: ' + one.error : 'no pictures'; console.log('  JUDGE FAILED', url, rec.why); } // (never a pass: until 2 January 2027 it was one)
  else { rec.screens = one.shots.length; rec.of = one.of; rec.verdict = 'pass';
    // A fault counts only if it is there again at a second try: the same picture, the same words, or the same kind of fault in the same place.
    if (one.wrong.length) { const two = await within(look(B, url, k => f(k) + '-2', 12000, 1400, one, tag), 230000, 'site'); if (!two.shots || two.error) { rec.verdict = 'could not test'; rec.why = 'second try: ' + (two.error || '') + (bad(two.S.plain) || bad(two.S.nr) || 'nothing'); }
      else { const both = two.wrong.filter(b => one.wrong.some(a => a.r === b.r && a.what === b.what && (b.what || Math.abs(a.k - b.k) <= 1))); if (both.length) { rec.verdict = 'fail'; rec.reasons = [...new Set(both.map(b => b.r))]; rec.where = [...new Set(both.map(b => b.k + 1))]; console.log('  FAIL', url, both.slice(0, 6).map(b => `${b.r} on screen ${b.k + 1}${b.what ? ': ' + b.what.slice(0, 90) : ''}`).join(' | '));
        for (const k of ['plain', 'nr']) cpSync(`${f(k)}-2-${both[0].k}.png`, `${f(k)}.png`); } } } }
  if (!keep) for (const x of readdirSync(D)) if (x.startsWith(tag + '-') && (rec.verdict !== 'fail' || /-\d+\.png$/.test(x))) rmSync(`${D}/${x}`, { force: true });
  if (/^(pass|fail)$/.test(rec.verdict)) { pages++; if (rec.verdict === 'fail') badPages++; } return rec; }
const short = ({ links, ...r }) => r;
async function worker() { let B = null, used = 0; while (next < todo.length && !(minutes && Date.now() - t0 > minutes * 60000) && !(enough && pages >= enough)) { const i = next++, url = todo[i], rec = { rank: rank.get(url), url }; const h = new URL(url).hostname;
  try { if (!B || used >= 20) { if (B) for (const k in B) await shut(B[k]); B = {}; for (const k of ['plain', 'nr']) B[k] = await open(EXT[k]); used = 0; } used++;
    if (/^chromewebstore/.test(h)) Object.assign(rec, { verdict: 'could not test', why: 'Chrome allows no extension on its own store' });
    else { const home = await testPage(B, url, h); Object.assign(rec, short(home));
      if (/^(pass|fail)$/.test(home.verdict)) { rec.full = 1; rec.pages = 1; rec.on = home.verdict === 'fail' ? ['/'] : []; rec.inner = []; rec.home = home.verdict;
        // (The same pages as last time, where there was one: else a result could change because another page was drawn.)
        const then = last.get(url)?.inner?.map(x => x.url), list = then && !then.some(ofSomeone) ? then : home.links;
        for (let n = 0; n < Math.min(list.length, INNER); n++) { let r; try { r = await testPage(B, list[n], `${h}~${n + 1}`); } catch (e) { r = { verdict: 'could not test', why: e.message.slice(0, 60) }; } const p = new URL(list[n]).pathname; if (r.verdict === 'adult') { rec.verdict = 'adult'; break; }
          rec.inner.push({ url: list[n], verdict: r.verdict, ...(r.reasons ? { reasons: r.reasons, where: r.where } : {}), ...(r.screens ? { screens: r.screens } : {}), ...(r.why ? { why: String(r.why).slice(0, 60) } : {}) });
          if (/^(pass|fail)$/.test(r.verdict)) rec.pages++; if (r.verdict === 'fail') { rec.verdict = 'fail'; rec.on.push(p); rec.reasons = [...new Set([...(rec.reasons || []), ...r.reasons])]; } } } }
  } catch (e) { rec.verdict = 'could not test'; rec.why = e.message.slice(0, 90); delete rec.full; delete rec.pages; used = 99; }
  if (rec.verdict === 'could not test') rec.kind = kindOf(url, globalThis.lastPlain?.[url], rec.why);
  const line = { rank: rec.rank, url, verdict: rec.verdict, ...(rec.full ? { full: 1, pages: rec.pages, home: rec.home, screens: rec.screens, of: rec.of, inner: rec.inner } : {}), ...(rec.reasons ? { reasons: rec.reasons, where: rec.where, on: rec.on } : {}), ...(rec.kind ? { kind: rec.kind, why: String(rec.why).slice(0, 60) } : {}), ...(batch || again ? { batch: batch || again } : {}), ...(again ? { again: 1 } : {}), at: new Date().toISOString().slice(0, 16) + 'Z', build: BUILD, judge: JUDGE };
  appendFileSync(out, JSON.stringify(line) + '\n'); tally[rec.verdict] = (tally[rec.verdict] || 0) + 1;
  if (++fin % 5 === 0) console.log(fin, 'sites', JSON.stringify(tally), `${pages} pages, ${badPages} fail`, ((Date.now() - t0) / 60000).toFixed(1) + ' min'); }
  if (B) for (const k in B) await shut(B[k]); }
await Promise.all(Array.from({ length: +workers || 2 }, async (_, i) => { await sleep(i * 5000); return worker(); })); console.log('DONE', JSON.stringify(tally), `${pages} pages, ${badPages} fail`); process.exit(0);
