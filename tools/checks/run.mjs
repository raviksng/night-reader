// Pass/fail checks for a build of Night Reader. Every check uses pages and pictures made
// for the purpose and served from this computer, so the answers don't depend on any website.
//
//   node tools/checks/run.mjs [extension folder]     (default: this repository)
//
// Exits with 0 when everything passes and 1 otherwise. Run it before every release.
import { chromium } from 'playwright';
import http from 'node:http';
import { readFileSync, readdirSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const ext = resolve(process.argv[2] || join(here, '..', '..'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const check = (group, name, ok, detail = '') => { results.push({ group, name, ok: !!ok, detail }); console.log(`${ok ? 'pass' : 'FAIL'}  ${group}: ${name}${!ok && detail ? '  [' + detail + ']' : ''}`); };

// ---------------------------------------------------------------- two local sites
// A serves pages. B plays "another site" that holds the pictures, and notes every request.
const fixture = (f) => readFileSync(join(here, 'fixtures', f));
const seen = []; // { url, headers, method } for every request B receives
const endless = { open: 0, byPage: 0, byExtension: 0, extensionRequests: 0 };
let A, B;
const text = (n, s = 'Plain dark text on a white page. ') => `<p>${s.repeat(n)}</p>`;
const page = (body, css = '') => `<!doctype html><html><head><meta charset=utf-8><title>check</title><style>body{font:16px sans-serif;margin:0;padding:24px;background:#fff;color:#111}${css}</style></head><body>${body}</body></html>`;
// A small picture with no see-through parts: an icon on white.
const SMALL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABAAQMAAACQp+OdAAAABlBMVEX///++KDzoMNJJAAAAi0lEQVR42rXRMQ6CQBAF0MdAIoUJ2FlylPVGHpGjcATstiCsBYmh2MroNP9n3nTDP2fICDwvx6ItZSHoGAnuXAkmgiDR0DKjmUPj1UtCwHQEhA5GoYf+TJ8yQlel6YgafVcW2Ku0wlalDFnYYD3TDotQDNmsReIhmCkEi+POpZSVYGOlpUi30y9+Pm9EiCAn18KVZAAAAABJRU5ErkJggg==';
// A dark drawing, as an SVG file.
const ART = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 40" preserveAspectRatio="none"><rect width="100" height="40" fill="#0b1a33"/></svg>');
// Hills under a light sky, as an SVG file (the sign-in of many schools' Aspen), a drawing in thin lines on white, and a faint grid.
const SVGS = {
  '/hills.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" preserveAspectRatio="none"><path fill="#bcd9ec" d="M0 0H100V50H0Z"/><path fill="#44709f" d="M0 25L30 18L60 28L100 20V50H0Z"/><path fill="#122a55" d="M0 38L40 30L100 42V50H0Z"/></svg>',
  '/lines.svg': '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 50" preserveAspectRatio="none"><path fill="#fff" d="M0 0H100V50H0Z"/><path fill="none" stroke="#122a55" stroke-width=".5" d="M5 5H95V45H5ZM20 5V45M50 5V45"/></svg>',
  '/name.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40"><path fill="#fff" d="M4 4H120V36H4Z"/></svg>',
  '/half-name.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40"><path fill="#fff" d="M4 4H62V36H4Z"/><path fill="#f47920" d="M66 4H156V36H66Z"/></svg>',
  '/black-name.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="40"><path fill="#111" d="M4 4H120V36H4Z"/></svg>',
  '/grid.svg': '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="800"><path fill="none" stroke="#eee" d="M0 100H1280M0 300H1280M0 500H1280M200 0V800M600 0V800"/></svg>',
};
// An animation of some 5 MB: its one picture, light all over, and then nothing but comments.
const bigGif = () => Buffer.concat([Buffer.from('R0lGODdhIAAgAIEAAPr6+gAAAAAAAAAAACwAAAAAIAAgAEAINQABCBxIsKDBgwgTKlzIsKHDhxAjSpxIsaLFixgzatzIsaPHjyBDihxJsqTJkyhTqlzJUmRAAA==', 'base64'), ...Array(19000).fill(Buffer.concat([Buffer.from([0x21, 0xfe, 0xff]), Buffer.alloc(255, 65), Buffer.from([0])])), Buffer.from([0x3b])]);
const PAGES = {
  '/light.html': (q) => page(`<h1>A light page</h1>${text(30)}<header style="background:#111;color:#fff;padding:20px" id=darkhdr>Dark header with white text</header><img id=photo src="${B}/photo.jpg?${q}" width=320 height=200><img id=logo src="${B}/logo-ink.png?${q}" width=120 height=40>`),
  '/dark.html': () => page(`<h1>An already dark page</h1>${text(40, 'Light text on a dark page. ')}`, 'body{background:#101014;color:#eee}'),
  '/menu.html': () => page(`<header id=hdr>Dark header <span>Products</span><div class=menu id=menu>Open dropdown menu<br>Item one<br>Item two<br>Item three</div></header><main id=main><h1>Page content</h1>${text(12)}</main>`,
    'body{padding:0}header{background:#111;color:#fff;padding:16px;position:relative}.menu{position:absolute;top:48px;left:16px;z-index:1000;background:#222;color:#fff;padding:16px;width:260px;height:160px}main{position:relative;padding:24px;background:#fff;min-height:600px}'),
  '/hero.html': (q) => page(`<div class=tile><div class=content id=content><div class=copy><h2 id=head>Headline over a picture</h2><p>Sub headline text here, dark on light as designed.</p></div></div><div class=imgwrap><img id=pic src="${B}/${q || 'photo-light.jpg'}"></div></div>${text(8)}`,
    'body{padding:0;color:#1d1d1f}.tile{position:relative;height:500px;background:#f5f5f7;overflow:hidden}.content{position:relative;padding:40px;text-align:center}.copy{position:relative;z-index:2}.imgwrap{position:absolute;inset:0}.imgwrap img{position:absolute;left:0;top:0;width:100%;height:100%;object-fit:cover}'),
  '/pattern.html': () => page(`<header id=ondark style="background:#303030 url(${B}/pattern-see-through.png);color:#fff;padding:60px 40px"><h1>White title on a dark, patterned band</h1><button id=iconbutton style="width:35px;height:40px;border:0;background:#fff url(${B}/icon-search.png) center/35px 40px no-repeat"></button></header>${text(10)}<div id=onlight style="background:#f2f2f2 url(${B}/pattern-see-through.png);padding:60px 40px"><h2>Dark title on a light, patterned band</h2></div>${text(10)}`, 'body{padding:0}'),
  '/carousel.html': () => page(`${text(4)}
<div class=car><div class="slide active" id=s1><img src="${B}/photo-light.jpg?s1"><h2>First slide</h2></div><div class=slide id=s2><img src="${B}/photo-light.jpg?s2"><h2>Second slide, shown later</h2></div></div>
<div class="car fade"><div class="slide active" id=f1><img src="${B}/photo-light.jpg?f1"><h2>First slide</h2></div><div class=slide id=f2><img src="${B}/photo-light.jpg?f2"><h2>Second slide, fades in later</h2></div></div>
<script>setTimeout(() => { for (const [a, b] of [['s1', 's2'], ['f1', 'f2']]) { document.getElementById(a).classList.remove('active'); document.getElementById(b).classList.add('active'); } }, 7500);</script>`,
    '.car{position:relative;height:260px;overflow:hidden;margin-bottom:16px}.slide{position:relative;height:260px;display:none}.slide.active{display:block}.slide::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(40,20,60,.5),rgba(0,60,140,.9));z-index:1}.slide img{width:100%;height:260px;object-fit:cover;display:block}.slide h2{position:absolute;z-index:2;left:40px;top:100px;color:#fff;margin:0}.fade .slide{display:block;position:absolute;inset:0;opacity:0;transition:opacity .5s}.fade .slide.active{opacity:1}'),
  // A dark page (both <html> and <body> dark) with one light card of dark text; and a dark
  // header painted as a gradient under a see-through pattern.
  '/dark-base.html': () => page(`<div id=pagebg style="height:60px"></div><div id=card style="background:#fff;color:#111;width:600px;margin:auto;padding:30px">${text(20)}</div>`, 'html,body{background:#212529!important;margin:0}'),
  // A photo a section draws behind its text with ::after, and a header gradient sized "100% auto".
  '/pseudo-photo.html': () => page(`<section id=pseudo style="position:relative;height:400px;color:#fff"><h1>Text over the photo</h1></section><div id=sized style="height:100px;color:#fff;background:linear-gradient(90deg,#1e427c,#0060a9) 0 0/100% auto">Panel</div>${text(20)}`, 'body{margin:0}#pseudo::after{content:"";position:absolute;inset:0;z-index:-1;background:url(/fixtures/photo.jpg) center/cover}'),
  // A cookie notice's dimming drawn by ::before on a fixed layer; a dark wrapper that holds a
  // fixed header; and a header that lies over a photo from another part of the page.
  '/dims.html': () => page(`${text(20)}<div id=dimmer style="position:fixed;inset:0"></div>`, '#dimmer::before{content:"";position:absolute;inset:0;background:rgba(0,0,0,.42)}'),
  '/popup-layers.html': () => page(`${text(20)}<div style="position:absolute;inset:0;background:rgba(0,0,0,.5)" id=abs><div style="background:#fff;width:300px;margin:300px auto">Popup</div></div>`),
  '/shell.html': () => page(`${text(20)}<dialog id=shell style="filter:none !important;border:0;padding:0;margin:auto"><div id=inner style="background:#fff;color:#111;width:400px;height:200px;padding:60px">Cookies</div></dialog><script>document.querySelector('dialog').showModal()</script>`),
  '/hidden-dim.html': () => page(`${text(20)}<div id=hid style="display:none;position:fixed;top:0;left:0;width:100%;height:100%;background:rgba(0,0,0,.5)"></div>`),
  '/canvas-table.html': () => page(`<div id=table style="background:#245324;height:700px;position:relative"><canvas width=900 height=650 style="position:absolute;left:100px;top:20px"></canvas></div>${text(20)}`, 'body{margin:0}'),
  '/light-over-purple.html': () => page(`<main style="background:#fcfcfc;min-height:1500px"><div style="background:#855cd6;color:#fff;padding:40px">${'<p>Light words on the purple opening section of the page.</p>'.repeat(8)}</div><p id=onmain>Words on white</p></main>`, 'html,body{margin:0;background:#855cd6;color:#575e75}'),
  '/anchored.html': () => page(`<section style="position:relative;height:500px;margin-top:80px"><div id=mid style="height:200px;background:#101040;color:#fff"><h2>Title</h2><div id=foot style="position:absolute;bottom:0;left:0;color:#fff;background:#222">Placed from the section's foot</div></div></section>${text(20)}`),
  '/bright-photo.html': () => page(`<img id=glare src=/fixtures/bright.jpg style="display:block;width:100%;height:420px"><img id=mild src=/fixtures/photo.jpg style="display:block;width:100%;height:420px">${text(20)}`, 'body{margin:0}'),
  '/drawing.html': () => page(`<section style="position:relative;height:420px"><svg id=wave viewBox="0 0 100 40" preserveAspectRatio="none" style="position:absolute;inset:0;width:100%;height:100%"><path fill="#2d70b3" d="M0 0H100V30Q50 45 0 30Z"/></svg><h1 id=onwave style="position:relative;color:#fffafa;margin:0;padding:100px 60px">Light words on a blue wave</h1></section>${text(20)}`, 'body{margin:0}'),
  '/mail-theme.html': () => page(`<div style="position:fixed;inset:0;z-index:-1"><div style="position:absolute;inset:0;background:url(/fixtures/sunset.jpg) center/cover"></div></div>
<div id=app><header style="height:70px;display:flex;align-items:center;gap:16px;padding:0 16px"><button id=menuicon class=ib><svg width=24 height=24 viewBox="0 0 24 24"><path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"/></svg></button><b style="font-size:22px">Mail</b>
<div style="background:rgba(241,243,244,.24);border-radius:24px;padding:8px 16px;width:600px"><input id=find value="in:sent" style="background:none;border:0;color:#fff;font-size:16px;width:400px"></div><button id=gear class=ib><svg width=24 height=24 viewBox="0 0 24 24"><circle cx=12 cy=12 r=7 /></svg></button></header>
<nav style="position:absolute;left:0;top:90px;width:250px">${['Inbox', 'Starred', 'Sent', 'Drafts'].map((n) => `<div id=row${n} style="height:32px;display:flex;align-items:center;gap:18px;padding-left:26px;border-radius:0 16px 16px 0;${n === 'Sent' ? 'background:rgba(255,255,255,.3);font-weight:700' : ''}"><div id=icon${n} style="width:20px;height:20px;background:url(/fixtures/icon-white.png) center/20px no-repeat"></div><a id=text${n} style="color:#fff">${n}</a><span id=mask${n} style="width:20px;height:20px;background-color:#fff;-webkit-mask:url(/fixtures/icon-white.png) center/20px no-repeat"></span></div>`).join('')}</nav>
<main style="position:absolute;left:270px;right:60px;top:80px;background:rgba(255,255,255,.8);color:#202124;border-radius:16px;padding:10px">${Array.from({ length: 14 }, (_, i) => `<div style="height:36px;border-bottom:1px solid rgba(100,121,143,.12);background:${i % 3 ? 'rgba(242,245,245,.8)' : 'rgba(255,255,255,.9)'}"><svg width=18 height=18 viewBox="0 0 24 24" fill="#444746"><path d="M4 4h16v16H4z"/></svg> To: somebody, message ${i} <span style="color:#5f6368">and what it says about this and that</span></div>`).join('')}</main><div style="position:fixed;right:8px;top:200px;width:36px;height:200px"><a id=side style="color:#fff">+</a></div></div>`, 'body{margin:0;color:#fff;font:14px Arial}.ib{background:none;border:0;width:40px;height:40px}.ib svg{fill:#fff}'),
  '/body-photo.html': () => page(`<div style="padding:60px;color:#fff"><h1 id=onbody>Light words on a photo set on the page itself</h1></div>${text(10)}`, 'html{background:#fff}body{margin:0;background:url(/fixtures/photo.jpg) center/cover;min-height:900px}'),
  '/solid-wrap.html': () => page(`<div id=wrap style="position:absolute;inset:0;background:#3f2a56 linear-gradient(287deg,#7a4183,#3f2a56)"><div style="position:absolute;top:220px;left:0;right:0;bottom:0;background:#f2f5f6"></div></div><div style="position:relative;color:#fff;padding:60px"><h1 id=onwrap>Title on the purple band</h1></div>`, 'body{margin:0}'),
  '/shielded.html': () => page(`<img src=/fixtures/photo.jpg style="position:absolute;top:0;left:0;width:100%;height:800px"><div style="position:absolute;top:380px;left:0;right:0;height:520px;background:#f5f5f5"></div><div style="height:700px"></div><footer id=foot2 style="position:relative;color:#000;padding:10px">Small print on the grey band</footer>`, 'body{margin:0}'),
  '/text-first.html': () => page(`<div style="height:360px;position:relative"><div style="position:absolute;top:60px;left:40px"><h1 id=first style="color:#000;margin:0">Dark headline that comes first</h1></div><div style="height:360px;background:url(/fixtures/bright.jpg) center/cover"></div></div>${text(20)}`, 'body{margin:0}'),
  '/dark-cookies.html': () => page(`${text(40, 'Light text on a dark page. ')}<div style="position:fixed;left:0;right:0;bottom:0;height:160px;background:#fff;color:#111">We use cookies</div>`, 'body{background:#101014;color:#eee}'),
  // A dark page that blurs a bright cover across the whole window, under a black see-through layer (music.amazon.com's podcasts).
  '/dark-veiled.html': () => page(`<div style="position:absolute;top:0;left:0;right:0;bottom:0"><div style="position:fixed;top:0;left:0;right:0;bottom:0;z-index:-1;background:url(/fixtures/bright.jpg) center/cover;filter:blur(30px)"></div><div style="position:absolute;top:0;left:0;right:0;bottom:0;z-index:-1;background:linear-gradient(rgba(0,0,0,.3),#000 100vh,#14191a)"></div></div>${text(40, 'Light text on a dark page. ')}`, 'body{background:linear-gradient(#000,#14191a);color:#eee;position:relative;min-height:1400px}'),
  // A white panel drawn as a picture, with the page's words on it (unemployment.cmt.ohio.gov), a white sheet drawn as a picture behind the
  // whole window (montebellousd.instructure.com), and white things photographed on white under as many words, which are a photo.
  '/white-ground.html': (q) => page(`<div id=panel style="width:1015px;min-height:805px;margin:20px auto;padding:30px;box-sizing:border-box;background:url(/fixtures/${q === 'things' ? 'white-things.jpg' : 'white-panel.png'}) no-repeat"><h2 id=panelwords>Release of information</h2>${text(14)}</div>`),
  '/white-sheet.html': () => page(`<div id=sheet style="position:fixed;top:0;left:0;right:0;bottom:0;background:url(/fixtures/white-panel.png?sheet) 0 0/cover"></div><div style="position:relative;width:420px;margin:150px auto"><h2 id=sheetwords>Sign in</h2><input><input></div>`, 'body{margin:0}'),
  // A ground as high as the page that runs from pale blue down to navy, with white words at its foot (www.archives.gov).
  '/light-to-dark.html': () => page(`<div id=ltd style="position:absolute;top:0;left:0;width:100%;height:2000px;background:-webkit-linear-gradient(top,#e2e9f6 39%,#2d4d76 100%)"></div><div style="position:relative;background:#fff;margin:0 40px;height:1660px;padding:20px">${text(20)}</div><div id=ltdfoot style="position:relative;height:260px;padding:20px;color:#ddd"><b id=ltdwords>Contact us, accessibility, privacy policy</b></div>`, 'body{margin:0;padding:0;background:#2d4d76}'),
  // A photo that a section's ::before draws from a third of the way across, with the headline beside it (submit.jotform.com).
  '/pseudo-part.html': () => page(`<section id=pp><h2 id=besidepseudo style="position:relative;margin:0;padding:60px 0 0 20px;width:420px;color:#0a1551">Headline beside the photo</h2></section>${text(10)}`, '#pp{position:relative;height:500px;overflow:hidden}#pp::before{content:"";position:absolute;left:500px;top:0;width:1400px;height:500px;background:url(/fixtures/photo.jpg) 0 0/100% 100% no-repeat}'),
  // A narrow card whose ground is a smooth pale picture, with words on it (www.texaslottery.com's results).
  '/soft-card.html': () => page(`<div id=softcard style="width:300px;height:400px;padding:20px;background:url(/fixtures/backdrop-soft.jpg) center/cover"><b id=softwords>Results for the morning draw</b><p>8 8 3 0</p></div>${text(10)}`),
  // A light texture, the same all over, stretched behind the whole window (www.bufordcityschools.org's linen).
  '/light-linen.html': () => page(`<div id=linen style="position:fixed;top:0;left:0;right:0;bottom:0;background:url(/fixtures/light-texture.png?linen) 0 0/cover"></div><div style="position:relative;width:420px;margin:150px auto"><h2 id=linenwords>Login shortcuts</h2><input><input></div>`, 'body{margin:0}'),
  // A name in dark lettering beside a coloured emblem, under four times as wide as it is tall (ogdensd.instructure.com's, beside Canvas's).
  '/wordmark.html': () => page(`<img id=wm src="/fixtures/banner-dark-lettering.png?wm" style="display:block;width:372px;height:99px">${text(10)}`),
  // Light words in front of a dark drawing that the pointer passes through and that comes later in the page, on a section as light as the words (wayground.com).
  '/quiet-drawing.html': () => page(`<section style="position:relative;height:500px;background:#f3efda;color:#3b142a"><div style="position:relative;z-index:1;padding:120px 60px"><h1 id=onquiet style="color:#f3efda;margin:0">Activate every lesson</h1></div><div style="position:absolute;top:0;left:0;right:0;bottom:0;z-index:0"><svg style="position:absolute;top:0;left:0;width:100%;height:100%;pointer-events:none;z-index:2" viewBox="0 0 100 50" preserveAspectRatio="none"><path fill="#3b142a" d="M0 0H100V50H0Z"/></svg></div></section>${text(10)}`),
  '/nested.html': () => page(`<div style="position:relative;height:500px;background:url(/fixtures/bright.jpg) center/cover"><div id=ncard style="position:relative;background:#fff;width:400px;margin:0 80px;padding:40px"><button id=nred style="background:#c00;color:#fff;width:200px;height:46px;border:0">Sign in</button></div></div>${text(20)}`, 'body{margin:0}'),
  '/school.html': () => page(`<div style="width:420px;margin:120px auto;color:#fff"><h1 id=school>Sign in to your school account</h1><p>${'Light words over the picture of the school. '.repeat(5)}</p><input><input></div>`, 'body{margin:0;background:url(/fixtures/bright.jpg) center/cover;min-height:900px}'),
  '/school-photo.html': () => page(`<div style="width:420px;margin:120px auto;color:#fff"><h1 id=school2>Sign in to your school account</h1><p>${'Light words over the picture of the school. '.repeat(5)}</p><input><input></div>`, 'body{margin:0;background:url(/big-photo.jpg) center/cover;min-height:900px}'),
  '/floating-label.html': () => page(`<section id=lhero style="height:500px;background:url(/fixtures/photo.jpg) center/cover;padding:40px"><div style="width:300px;background:rgba(243,243,243,.9);padding:30px"><span style="position:fixed">User name</span><input style="margin-top:30px"></div></section>${text(20)}`, 'body{margin:0;padding:0}'),
  '/muted-dark.html': () => page(`<h1 style="color:#dfcf99">News</h1>${text(30, 'Dull gold words on a black page. ')}<p style="color:#585858">${'Small grey print. '.repeat(20)}</p>`, 'body{background:#000;color:#a38d6d}'),
  '/logo-card.html': () => page(`<div style="width:440px;height:520px;margin:180px auto 0;background:#fff;color:#111;padding:20px;box-sizing:border-box"><p>Sign in</p><img src="${B}/banner-dark-lettering.png" style="display:block;width:400px;height:150px;margin:50px 0"><button style="width:400px;height:150px;background:#00458c;color:#fff;border:0">Log in</button></div>`, 'body{margin:0;padding:0;background:#404040}'),
  '/grey-ground.html': () => page(`<div id=ground style="background:linear-gradient(#bab6ad,#bab6ad) 0 0/400% 400%"><div style="height:390px;background:radial-gradient(100% 140% at 60% -10%,rgba(248,246,244,0) 0%,#f8f6f4 75%)"><nav style="margin:0 20px;background:#fff;color:#555;padding:20px">Overview</nav><h1 style="margin:0;padding:80px">Dark words</h1></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  '/far-below.html': () => page(`${text(900)}<div id=below style="background:#10263c;color:#fff;padding:40px">White on navy, far below</div><div id=belowphoto style="height:300px;background:url(/fixtures/photo.jpg) center/cover"></div><img src="/slow.png" style="width:10px;height:10px">`, 'body{margin:0;padding:0}'),
  '/far-stop.html': () => page(`<div id=navy style="height:400px;background:linear-gradient(#0f3d70 97%,#f0f8ff 3%)"><h1 style="margin:0;padding:80px;color:#fff">White on navy</h1></div>${text(20)}`, 'body{margin:0;padding:0}'),
  '/unlabelled.html': () => page(`<div id=unl style="position:fixed;inset:0;background:url(${B}/unlabelled/drawing-on-white.png) center/cover"></div><div style="position:relative;width:420px;margin:150px auto"><h2 id=unlwords>Sign in</h2><input><input></div>`, 'body{margin:0;background:#000}'),
  '/band.html': () => page(`<header id=band style="background:linear-gradient(90deg,#1e6aa8,#3f86c9);padding:30px"><b style="color:#fff;font-size:28px">White name on a blue band</b></header>${text(20)}`, 'body{margin:0}'),
  // Colours written the newer way (oklab), as a dark layer over a photo and as a solid band; a
  // faint tint over solid blue; and fine grid lines over a dark band.
  '/modern-colours.html': () => page(`<div style="position:relative;height:300px"><img src=/fixtures/photo.jpg style="display:block;width:100%;height:300px"><div id=oklayer style="position:absolute;inset:0;pointer-events:none;background:linear-gradient(oklab(0 0 0 / .5),oklab(0 0 0 / .3))"></div></div><div id=okband style="height:100px;color:#fff;background:linear-gradient(90deg,oklch(.3 .1 260),oklch(.35 .1 260))">White on navy</div><section id=tinted style="height:200px;color:#fff;background:linear-gradient(78deg,rgba(0,87,194,.2) 17%,rgba(200,245,70,.2) 79%),linear-gradient(283deg,#026df1 38%,#004b9b 127%)"><h1 style="margin:0;padding:40px">White on blue</h1></section><section id=gridded style="height:120px;color:#fff;background-image:linear-gradient(rgba(255,255,255,.1) 1px,transparent 1px),linear-gradient(#0b1a33,#14284d);background-size:20px 20px,100% 100%">White on a grid</section>${text(20)}`, 'body{margin:0;padding:0}'),
  '/icon-rows.html': () => page(`<ul style="list-style:none;padding:0">${[1, 2, 3].map((n) => `<li id=irow${n} style="width:420px;height:64px;padding:12px 0 12px 76px;background:url(/fixtures/drawing-on-white.png) 0 50%/64px 64px no-repeat"><b id=iword${n}>Find care when you need it</b></li>`).join('')}</ul>${text(20)}`),
  // A framed photo with a pale placeholder behind it, inside a section that is kept dark.
  '/frame-in-kept.html': () => page(`<section style="background:#0b1a33;height:420px;padding:20px;color:#fff"><div id=frame style="position:relative;width:560px;height:320px"><div style="position:absolute;inset:0;background:#eaeaea"><img id=framed src=/fixtures/photo.jpg style="display:block;width:560px;height:320px"></div></div></section><img id=ref src=/fixtures/photo.jpg style="display:block;width:560px;height:320px">${text(10)}`, 'body{margin:0;padding:0}#frame::before{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(0deg,rgba(0,0,0,.8),rgba(0,0,0,0) 10%)}'),
  '/dark-loading.html': () => page(`<div id=stage style="height:100%;background:#454243"></div><script>addEventListener('load',()=>setTimeout(()=>{stage.style.background='#efefef';stage.innerHTML='<h1>Sign in</h1><p>Dark words on a light page, once it has loaded.</p>'},2500))</script>`, 'html,body{height:100%;overflow:hidden}body{margin:0;padding:0}'),
  '/carousel-3d.html': () => page(`<section id=frame3d style="position:relative;background:#000;color:#fff;height:420px;padding:20px"><h2>Stories</h2><div style="perspective:1200px"><div id=wheel style="position:relative;z-index:-10;transform-style:preserve-3d"><a style="display:block;width:200px;height:60px;background:#fc0;color:#000">See more</a></div></div></section>${text(10)}`, 'body{margin:0;padding:0}'),
  '/behind-page.html': () => page(`<header style="background:#006639;color:#fff;height:60px"><img src=/fixtures/bright.jpg style="position:absolute;top:0;left:0;width:100%;height:600px;z-index:-1;pointer-events:none"><b>Menu</b><div style="position:absolute;top:20px;left:300px;z-index:4;height:70px">Open an account</div></header><main id=booking style="background:#f3f3f3;height:500px;padding:40px"><h1>Reserve a vehicle</h1></main>${text(10)}`, 'body{margin:0;padding:0}'),
  '/popup-strength.html': () => page(`${text(20)}<div id=veil style="position:fixed;inset:0;background:rgba(0,0,0,.25)"><div style="width:300px;height:200px;margin:200px auto;background:#fff">Popup</div></div>`),
  '/late-popup.html': () => page(`${text(20)}<div id=waiting style="display:none;position:absolute;top:0;left:0;width:100%;height:3000px;background:#000;opacity:.7"></div>`),
  '/pulled-up.html': () => page(`<div style="background:#0b1a33;height:300px;color:#fff"><h1 style="margin:0;padding:40px">White on navy</h1></div><div><div id=pulled style="margin:-120px auto 0;width:600px;height:240px;background:#fff;color:#111"><b>A card pulled up over the band before it</b></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // What <body> itself draws over the window with ::before: a popup's dimming, or the page's backdrop.
  '/body-layers.html': (q) => page(q === 'dims' ? `<p id=spot>${'Dark words on a white page. '.repeat(20)}</p>` : `<div id=spot style="height:60px;padding-left:200px"><b id=oncurtain style="color:#fff">Light words on the backdrop</b></div><div style="width:760px;height:560px;margin:auto;background:#fff;color:#111;position:relative">${text(12)}</div>`,
    q === 'dims' ? 'body::before{content:"";position:fixed;inset:0;background:#000;opacity:.6}' : 'body{background:none;padding:0}body::before{content:"";position:fixed;inset:0;z-index:-1;background:linear-gradient(290deg,#004b70,#009ace)}'),
  '/dark-art.html': () => page(`<div style="position:relative;height:300px"><img id=art src="${ART}" style="display:block;width:100%;height:300px"><h1 style="position:absolute;top:60px;left:140px;color:#fff;margin:0">White words on a dark drawing</h1></div><a id=artband style="display:block;height:100px;padding:20px 140px;color:#fff;background:url('${ART}') center/cover"><span><b>Win your week</b></span></a>${text(20)}`, 'body{margin:0;padding:0}'),
  '/through-section.html': () => page(`<section style="position:relative;background:#fcfbf8;height:420px"><img src="${ART}" style="position:absolute;inset:0;width:100%;height:420px;pointer-events:none"><div style="position:relative"><div><h1 id=thr2 style="color:#fff;margin:0;padding:120px 60px">Light words, picture the pointer ignores</h1></div></div></section>${text(20)}`, 'body{margin:0;padding:0}'),
  '/top-band.html': () => page(`<div style="height:200px"><a id=onband style="color:#c4c4c4">Home</a></div>${text(20)}`, 'body{background:#fafafa linear-gradient(#121212 224px,transparent 224px)}'),
  '/white-panel.html': () => page(`<div id=login style="width:560px;height:660px;margin:60px auto;background:#fff;color:#0b2b26"><h2>Sign in</h2><input><input></div>`, 'body{margin:0;background:#04302a;color:#fff}'),
  '/see-through.html': () => page(`<section style="position:relative;height:420px"><img src=/fixtures/photo.jpg style="position:absolute;inset:0;width:100%;height:420px"><div id=pane style="position:absolute;left:80px;top:120px;width:700px;height:120px;background:rgba(255,255,255,.7);color:#111"><b id=label>Find a cruise by destination</b></div></section><div id=bar style="background:rgba(0,0,0,.6);color:#fff;padding:10px">Score bar</div>${text(20)}`, 'body{margin:0}'),
  '/card-first.html': () => page(`<div style="position:relative;height:420px"><div id=card style="position:absolute;top:40px;left:60px;width:300px;height:200px;background:#ffdb00;color:#111">A card that comes first</div><img src=/fixtures/photo.jpg style="display:block;width:100%;height:420px"></div>${text(20)}`, 'body{margin:0}'),
  '/panel-photo.html': () => page(`<div style="position:relative;height:700px"><img src=/fixtures/photo.jpg style="display:block;width:100%;height:700px"><div id=panel style="position:absolute;top:0;right:0;width:420px;height:700px;background:#fff">Sign in with your account <input></div></div>${text(20)}`, 'body{margin:0}'),
  '/light-layer.html': () => page(`<section style="position:relative;background:#005ea2;height:500px"><div style="position:absolute;inset:0;background:linear-gradient(#fff,#e8f5ff)"></div><div style="position:relative"><h2 id=onlayer style="color:#112f4e;margin:0;padding:80px 20px">Dark headline on a light layer</h2></div></section>${text(20)}`, 'body{margin:0}'),
  '/late-photo.html': () => page(`<header style="position:fixed;top:0;left:0;right:0;z-index:5"><a id=menu style="color:#fff;padding:20px;display:inline-block">Menu over a late photo</a></header><div id=slot style="height:420px"></div>${text(20)}<script>setTimeout(()=>{slot.innerHTML='<img src=/fixtures/photo.jpg style="display:block;width:100%;height:420px">'},1800)</script>`, 'body{margin:0}'),
  '/through-photo.html': () => page(`<div style="position:relative;height:420px"><div style="position:absolute;inset:0;z-index:-1;pointer-events:none"><img src=/fixtures/photo.jpg style="display:block;width:100%;height:420px"></div><h1 id=through style="color:#fff;margin:0;padding:150px 60px">Light text, picture the pointer ignores</h1></div>${text(20)}`, 'body{margin:0}'),
  '/faint-under-dark.html': () => page(`<div><div><img src=/fixtures/photo.jpg style="display:block;width:1000px;height:400px;opacity:.15"></div></div><div><div style="position:absolute;top:100px;left:60px"><div><span id=onfaint style="color:#111">Dark text over a faint tint</span></div></div></div>${text(20)}`, 'body{margin:0}'),
  '/dark-text-photo.html': () => page(`<div><div><img src=/fixtures/photo.jpg style="display:block;width:1000px;height:400px"></div></div><div><div style="position:absolute;top:100px;left:60px"><div><span id=ontop style="color:#111">Dark text over the photo</span></div></div></div>${text(20)}`, 'body{margin:0}'),
  '/empty-layer.html': () => page(`<div style="height:300px;background:#fff"></div><div id=mask style="position:absolute;top:0;left:0;width:1200px;height:300px;background:linear-gradient(90deg,rgba(0,0,0,.9),rgba(0,0,0,.1))"></div>${text(20)}`),
  '/pseudo-dark.html': () => page(`<div id=pdark style="position:relative;z-index:0;height:400px;color:#fff"><h1>White on black</h1></div>${text(20)}`, 'body{margin:0}#pdark::after{content:"";position:absolute;inset:0;z-index:-1;background:#000}'),
  '/fixed-inside.html': () => page(`<div id=wrap style="background:#001935;min-height:1500px"><p id=onwrap style="color:#fff;margin:0;padding:80px 20px 20px">Light text on the wrapper</p><div style="position:fixed;top:0;left:0;right:0;height:50px;background:#001935;color:#fff">Header</div><div style="background:#fff;margin:20px">${text(20)}</div></div>`, 'body{margin:0}'),
  '/over-photo.html': () => page(`<div><div style="height:50px;position:relative"><div style="position:absolute;z-index:3;top:60px;left:0;right:0"><div><span id=menu style="color:#fff">Menu over the photo</span></div></div></div></div><div><div><img src=/fixtures/photo.jpg style="display:block;width:1300px;height:400px"></div></div>${text(20)}`, 'body{margin:0}'),
  // Light text on a dark picture that is <body>'s own background.
  '/body-picture.html': () => page(`<h1 id=onpic style="color:#fff;height:80px;margin:0">Heading on the picture</h1><a id=chip style="display:inline-block;padding:10px;color:#fff;background:rgba(255,255,255,.12)">Button</a><div style="background:#fff">${text(20)}</div>`, 'body{margin:0;background:#fff url(/fixtures/photo.jpg) 0 0/1300px 300px no-repeat}'),
  '/gradient-header.html': () => page(`<div id=hdr style="height:100px;background:url(/fixtures/pattern-see-through.png),linear-gradient(90deg,#0057a2,#0f2d52);color:#fff">Bank name</div><div id=grad style="height:100px;background:linear-gradient(90deg,#0057a2,#0f2d52);color:#fff">Plain gradient</div>${text(20)}`),
  // Two pop-up dialogs, opened the way a cookie notice is: one dark with white text, one light.
  // The browser draws both above the page, outside the page's filter.
  '/dialog.html': () => page(`${text(20)}<dialog id=darkdlg style="margin:40px auto auto;background:#01324b;color:#fff">We use cookies to make this site work. <button>Accept</button></dialog>
<dialog id=lightdlg style="margin:auto auto 40px">A light dialog with dark text.</dialog><script>for (const d of document.querySelectorAll('dialog')) d.showModal();</script>`,
    'dialog{box-sizing:border-box;width:640px;height:220px;border:0;padding:120px 32px 32px}#lightdlg{background:#fff;color:#111}'),
  // A see-through site header that is a separate child of <body>, pulled down over the banner below it.
  '/far-header.html': (q) => page(`<header id=farheader style="position:relative;z-index:2;height:84px;${q === 'solid' ? 'background:#fff;color:#111' : 'color:#fff'}"><a style="color:inherit;line-height:84px;padding:0 40px">Health topics</a><a style="color:inherit">Outbreaks</a></header>
<div style="position:relative;z-index:1;margin-top:-84px"><div class="${q === 'shaded' ? 'frame shaded' : 'frame'}"><img id=pic src="${B}/${q === 'pale' ? 'backdrop-soft.jpg' : 'photo.jpg'}"><h2>Headline on the banner</h2></div></div>${text(12)}`,
    'body{padding:0}.frame{position:relative;height:420px;overflow:hidden}.frame img{width:100%;height:420px;object-fit:cover;display:block}.frame h2{position:absolute;z-index:2;left:40px;top:200px;margin:0;color:#fff}.shaded::before{content:"";position:absolute;inset:0;z-index:1;background:linear-gradient(90deg,rgba(40,20,60,.5),rgba(0,60,140,.9))}'),
  // Icons the way Google Docs draws them: a box thousands of pixels wide, filled with the icon's
  // colour and masked to the icon's shape, seen through an 18-pixel window. The box reaches
  // over the title and the menus beside it.
  '/icon-strip.html': () => page(`<div id=chrome><div id=titlerow style="height:32px;line-height:32px"><span id=title>Name of the document</span>
<span class=win><span id=strip class=strip style="background:rgb(11,87,208);-webkit-mask-image:url(/fixtures/icon-search.png);mask-image:url(/fixtures/icon-search.png)"></span></span>
<span class=win><span id=plainstrip class=strip style="background:rgb(31,31,31)"></span></span></div>
<div id=menus style="height:30px">File &nbsp; Edit &nbsp; View &nbsp; Insert</div></div>
<div id=maskicon style="width:40px;height:40px;background:rgb(68,71,70);-webkit-mask:url(/fixtures/icon-search.png) center/contain no-repeat;mask:url(/fixtures/icon-search.png) center/contain no-repeat"></div>${text(14)}`,
    '.win{display:inline-block;position:relative;width:18px;height:18px;overflow:hidden;vertical-align:middle}.strip{position:absolute;left:-3800px;top:-80px;width:9996px;height:286px}'),
  '/banner.html': () => page(`<img id=darkletters src="${B}/banner-dark-lettering.png" width=620 height=60>${text(10)}<div style="background:#1a2a44;padding:20px"><img id=whiteletters src="${B}/banner-white-lettering.png" width=620 height=60></div>${text(10)}<img id=tallletters src="${B}/banner-dark-lettering.png?tall" width=900 height=190>`),
  // A white card with grey words and a blue button on a bright picture, which is dimmed as a whole.
  '/dimmed-card.html': () => page(`<div style="height:560px;background:url(/fixtures/bright.jpg) center/cover"><div style="background:#fff;width:420px;margin:0 auto;padding:30px"><p id=cardgrey style="color:#6c6e74;margin:0;font-weight:700">Grey words on a white card</p><button style="background:#2f5dff;color:#fff;border:0;width:300px;height:60px;font:700 20px sans-serif" id=cardblue>Continue with email</button></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // White words on strong colours: a blue that is only just dark enough, a button inside a dark bar,
  // a bar drawn as a gradient; and black words on a green band.
  '/strong-colours.html': () => page(`<header style="background:#23262b;color:#fff;padding:20px"><a id=inbar style="display:inline-block;background:#2563eb;color:#fff;padding:12px 30px;font:700 20px sans-serif">Join Insider</a></header>
<nav style="background:#0a64ff;color:#333;padding:16px"><a style="position:absolute;clip:rect(0,0,0,0);color:#0a64ff">Skip to content</a><b id=innav style="color:#fff;font:700 20px sans-serif">Curriculum and products</b></nav>
<p><a id=justblue style="display:inline-block;background:#006dac;color:#f4f8fa;padding:12px 30px;font:700 20px sans-serif">Find a lender</a></p>
<p id=ingradient style="background:linear-gradient(90deg,#1a6fd0,#1a72d6);color:#fff;padding:12px 30px;font:700 20px sans-serif">White words on a gradient</p>
<div style="background:#159b8e;padding:14px"><b id=ongreen style="color:#0f1111;font:700 20px sans-serif">Dark words on a green band</b></div><div style="background:#003aff;color:#fff;padding:20px"><a id=yellowbutton style="display:inline-block;background:#fec709;color:#004e95;padding:12px 30px;font:700 20px sans-serif">Sign up for free</a></div>${text(20)}`),
  // A yellow bar inside a yellow bar, the words in a colour of their own.
  '/two-bars.html': () => page(`<div style="background:#fc0;height:48px"><div id=innerbar style="background:#fc0;height:48px;color:#000"><b id=onyellow style="color:#373737;font:700 20px/48px sans-serif">10% off with a code</b></div></div>${text(20)}`),
  // Small print in white straight on a popup's dimming layer.
  '/words-on-dimming.html': () => page(`${text(20)}<div style="position:fixed;inset:0;background:rgba(0,0,0,.85)"><div style="background:#fff;width:500px;height:300px;margin:100px auto 20px">Popup</div><p id=smallprint style="color:#fff;text-align:center;font:700 18px sans-serif">Your privacy is important to us</p></div>`),
  // Dark layers drawn by ::before: a bar behind a menu, and a gradient over a picture from elsewhere.
  '/drawn-bar.html': () => page(`<header id=drawnbar style="position:sticky;top:0;z-index:40;height:80px"><b id=drawnwhite style="color:#f6f7f9;margin-left:300px;font:700 20px/80px sans-serif">Home</b> <b id=drawngrey style="color:#8f929b;font:700 20px/80px sans-serif">Genre</b></header><div style="background:#fff;color:#111;width:800px;margin:20px auto;padding:30px">${text(30)}</div>`,
    'html,body{background:#0d0e11!important;margin:0;padding:0}#drawnbar::before{content:"";position:absolute;inset:0;z-index:-1;background:rgba(14,15,18,.86)}'),
  '/drawn-gradient.html': () => page(`<div><div id=drawnhead style="position:absolute;top:0;left:0;right:0;height:84px;z-index:50"><b id=onshade style="color:#fff;margin-left:200px;font:700 20px/84px sans-serif">Build your own</b></div></div><div style="height:500px"><img src=/fixtures/photo.jpg style="width:100%;height:500px;display:block"></div>${text(20)}`,
    'body{margin:0;padding:0}#drawnhead::before{content:"";position:absolute;top:0;left:0;right:0;height:180px;z-index:-1;pointer-events:none;background:linear-gradient(0deg,rgba(0,0,0,0),rgba(0,0,0,.9))}'),
  // A badge placed in the corner of a picture that comes after it, and a picture behind a card's words.
  '/badges.html': () => page(`<div style="display:flex;gap:20px"><a style="position:relative;display:block;width:280px;height:420px"><div style="position:absolute;left:16px;top:16px"><div id=badge style="background:#000;color:#fff;width:90px;height:36px">Save $30</div></div><div><img src=/fixtures/photo.jpg width=280 height=240 style="display:block"></div><h3>A scale</h3></a>
<div style="position:relative;width:280px;height:420px"><div id=cardback style="position:absolute;inset:0"><img src=/fixtures/photo.jpg style="width:100%;height:100%;display:block"></div><img src=/fixtures/photo.jpg?2 style="width:280px;height:420px;display:block"><div style="position:absolute;left:20px;top:200px;color:#fff"><h2 id=cardtitle>New year, new you</h2></div></div></div>${text(20)}`),
  // A page that uses html::before to hand a note to its script, hidden, and has a photo behind it.
  '/hidden-note.html': () => page(text(6), 'body{margin:0;background:#efefef url(/fixtures/photo.jpg) center/cover;min-height:900px}html::before{content:"wide";display:none}'),
  // White at 98% over a picture; a dark column drawn by a whole page's ::before; a faint dimming.
  '/veiled.html': () => page(`<main id=veiled style="height:400px;background:linear-gradient(rgba(255,255,255,.98),rgba(255,255,255,.98)),url(/fixtures/photo.jpg) center/cover"><h1 style="margin:0;padding:60px">Log in</h1></main>${text(20)}`, 'body{margin:0;padding:0}'),
  '/side-column.html': () => page(`<div id=site style="position:relative;background:#fff"><div style="position:relative;z-index:3;width:182px;float:left"><p id=incolumn style="color:#fff;font:700 18px sans-serif;margin:90px 20px 1200px">Downloads</p><p id=lowcolumn style="color:#fff;font:700 18px sans-serif;margin:20px">Archive</p></div><div style="margin-left:220px">${text(400)}</div></div>`, 'body{margin:0;padding:0}#site::before{content:"";position:absolute;top:0;left:0;width:182px;height:100%;min-height:100%;background:#000;z-index:2}'),
  '/faint-dimming.html': () => page(`<div id=faintspot style="height:500px;background:#111;color:#fff;text-align:center">Dark section</div>${text(20)}<div style="position:fixed;inset:0;background:rgba(0,0,0,.1)"></div><div style="position:fixed;inset:0;background:rgba(0,0,0,.1)"><div style="background:#fff;width:300px;margin:300px auto">Cookies</div></div>`, 'body{margin:0;padding:0}'),
  '/local-probe.html': () => page(`<h1>A public page naming an address on this computer</h1>${text(20)}<img id=probe src="${B}/device/reboot.png" width=120 height=40>`),
  '/redirect.html': () => page(`<h1>Redirected pictures</h1>${text(20)}<img src="${B}/redirect-same.png" width=120 height=40><img src="${B}/redirect-other.png" width=120 height=40>`),
  '/endless.html': () => page(`<h1>A picture that never ends</h1>${text(20)}<img src="${B}/endless.png" width=120 height=40>`),
  // A white <html> under a <body> in two dark colours, with a white card (an MLS sign-in).
  '/white-html.html': () => page(`<div id=corner style="height:60px;padding:20px;color:#fff"><b id=oncorner>White words on the dark page</b></div><div id=formcard style="background:#fff;color:#111;width:700px;margin:auto;padding:30px">${text(24)}</div>`, 'html{background:#fff}body{margin:0;padding:0;min-height:100vh;background:linear-gradient(200deg,#430097 50%,#201b56 50%)}'),
  // A dark panel fixed to the window, drawn by ::before, beside a white sign-in card.
  '/fixed-panel.html': () => page(`<div class=wrap><div id=motto style="position:fixed;left:40px;top:300px;color:#fff;font:700 30px sans-serif;z-index:5">Believe in yourself</div><div style="position:relative;z-index:6;background:#fff;color:#111;width:420px;margin:100px 0 0 820px;padding:30px">${text(12)}</div><i id=onpanel style="position:absolute;left:60px;top:500px;width:40px;height:40px"></i></div>`, 'body{margin:0;padding:0}.wrap{position:relative;min-height:800px;z-index:2}.wrap::before{content:"";position:fixed;left:0;top:-100px;width:760px;height:1000px;background:#003594;z-index:2;transform:skewX(-20deg)}'),
  // A photo taller than the frame it is cut off by, with words right below that frame.
  '/cropped-photo.html': () => page(`<div style="height:360px;overflow:hidden"><img src="/fixtures/photo.jpg" style="display:block;width:100%;height:640px"></div><div style="height:0"></div><div style="padding:8px 30px"><p id=belowframe>Dark words on the white page, below the picture</p></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A headline beside a photo, in a box that reaches across it.
  '/beside-photo.html': () => page(`<div style="position:relative;height:430px;background:#f7f8f9"><div style="position:relative;float:right;width:61%"><img src="/fixtures/photo.jpg" style="display:block;width:100%;height:430px"></div><div style="position:relative;top:110px;padding-left:60px;color:#666"><h1 id=beside style="margin:0;color:#000;font-size:30px">Find ways to save</h1><p id=besidetoo style="width:340px;color:#333">Small changes at home can lower your bills.</p></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A field on a blue band, with its label lying over it.
  '/field-label.html': () => page(`<div style="background:#005dab;color:#fff;padding:40px"><p>Manage your account</p><div style="position:relative;width:320px"><input style="display:block;width:320px;height:50px;border:0;background:#fff;color:#494949;box-sizing:border-box"><label id=fieldlabel style="position:absolute;left:15px;top:14px;color:#494949;pointer-events:none">Email Address</label></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A cookie notice as a modal dialog inside a web component.
  '/shadow-dialog.html': () => page(`${text(20)}<cookie-box></cookie-box><script>customElements.define('cookie-box', class extends HTMLElement { connectedCallback() { const r = this.attachShadow({ mode: 'open' }); r.innerHTML = '<dialog style="border:0;background:#fff;color:#111;width:400px;height:240px;padding:40px">We use cookies.</dialog>'; r.querySelector('dialog').showModal(); } });</script>`),
  // The same, arriving long after the page has loaded, and given its shadow root only later.
  '/late-dialog.html': () => page(`${text(20)}<script>addEventListener('load', () => setTimeout(() => { const e = document.createElement('cookie-box'); document.body.append(e); setTimeout(() => { const r = e.attachShadow({ mode: 'open' }); r.innerHTML = '<dialog style="border:0;background:#fff;color:#111;width:400px;height:240px;padding:40px">We use cookies.</dialog>'; r.querySelector('dialog').showModal(); }, 700); }, 6000));</script>`),
  // A popup that dims the page with its own shadow, reaching past the window.
  '/shadow-dimming.html': () => page(`<i id=behindpopup style="position:absolute;left:700px;top:60px;width:40px;height:40px"></i>${text(20)}<div style="position:fixed;left:0;right:0;bottom:0;height:200px;background:#fff;color:#111;box-shadow:rgba(0,0,0,.5) 0 0 0 100vmax,rgba(0,0,0,.15) 0 -2px 12px">We use cookies.</div>`),
  // A gold menu bar with dark words.
  '/gold-bar.html': () => page(`<nav id=goldbar style="background:#ffcd00;height:50px;padding:0 30px"><b id=ongold style="color:#1e1e1e;font:700 18px/50px sans-serif">Courses and registration</b></nav>${text(20)}`, 'body{margin:0;padding:0}'),
  // The same, beginning with a black tab.
  '/gold-tabs.html': () => page(`<nav id=goldtabs style="background:#ffcd00;height:50px;padding:0 30px;font:700 18px/50px sans-serif"><a style="display:inline-block;background:#111;color:#fff;padding:0 20px">Home page</a> <a id=secondtab style="color:#1e1e1e">Courses and registration</a></nav>${text(20)}`, 'body{margin:0;padding:0}'),
  // One photo stretched behind a page taller than the window, with a see-through navy panel on it.
  '/tall-photo.html': (q) => page(`<div id=tall style="height:1700px;background:#fff url(/fixtures/${q || 'photo.jpg'}) center/cover"><header style="background:#fff;height:120px;text-align:center"><b id=talltitle style="font:700 24px/120px sans-serif">School portal</b></header><div style="width:700px;margin:40px auto;padding:30px;background:rgba(33,60,107,.9);color:#fff"><p id=onnavy>Parents who have registered may log in here.</p></div></div>`, 'body{margin:0;padding:0}'),
  // A large file that fills most of the window with a light photo.
  '/light-hero.html': () => page(`<img id=lighthero src="/big-photo.jpg" style="display:block;width:100%;height:600px">${text(20)}`, 'body{margin:0;padding:0}'),
  // A dark section with glows in light colours at its edges, its headline filled with a gradient (diamondartclub.com);
  // and one whose many-coloured gradient, dark in part, is drawn by ::before (zoom.us), holding a loading screen that goes away.
  '/glow.html': () => page(`<section id=glow style="height:380px;color:#fff;background:radial-gradient(ellipse 63% 50% at 24% 123%,#ffd2ac,#ed9c97 26%,#a14d77 50%,transparent 94%),radial-gradient(ellipse 55% 127% at 78% -9%,#8ac1e7,#5e8ec3 51%,transparent 95%),linear-gradient(116deg,#191832 5%,#151c45 44%,#181d3a)"><h1 style="margin:0;padding:60px">Diamond painting <em id=filled style="background:linear-gradient(90deg,#ffe9c9,#ffc9d9);-webkit-background-clip:text;background-clip:text;color:transparent">you will love</em></h1></section>${text(20)}`, 'body{margin:0;padding:0}'),
  '/glow-behind.html': () => page(`<section id=glowbehind style="position:relative;isolation:isolate;height:420px;color:#fff"><div id=loading style="position:fixed;inset:0;z-index:5;background:#1e2c67"></div><h1 style="margin:0;padding:60px">Find out what is possible</h1></section>${text(20)}<script>addEventListener('load', () => setTimeout(() => { loading.style.display = 'none'; }, 700))</script>`, 'body{margin:0;padding:0}#glowbehind::before{content:"";position:absolute;inset:0;z-index:-1;background:radial-gradient(ellipse 400% 240% at 50% 100%,#fff,#fff 10%,#c7c5fd 16%,rgba(154,103,250,.6) 17%,#264cab 28%,#00031d 45%,#00031d)}'),
  // Words beside small pictures drawn at their own size, on a light panel that covers a photo drawn by ::after (MyChart's sign-ins).
  '/beside-icons.html': () => page(`<div id=covered style="position:relative;z-index:1;height:600px;width:1000px;margin:auto"><main style="position:relative;height:600px;background:rgba(255,255,255,.8)">${[1, 2, 3].map((n) => `<div style="background:url(${SMALL}) no-repeat;height:120px;width:420px"><span id=beside${n} style="display:block;padding:8px 0 0 80px">Get answers to your questions from the comfort of your own home</span></div>`).join('')}</main></div>`, 'body{margin:0;padding:0}#covered::after{content:"";position:absolute;inset:0;z-index:-1;background:url(/fixtures/bright.jpg) center/cover}'),
  // Words kept in front of their picture: where the layer over it lies inside a layer of its own, and where the picture is raised itself.
  '/layers.html': (q) => page(`<header style="position:relative;height:420px;color:#fff"><div style="height:420px"><div style="position:relative;z-index:${q ? 4 : 1};padding:120px 60px"><h1 id=infront style="margin:0">Build powerful forms in minutes</h1></div></div><div style="position:absolute;inset:0;z-index:${q || 0}"><img src=/fixtures/photo.jpg style="width:100%;height:420px;object-fit:cover"><div style="position:absolute;inset:0;z-index:${q ? 3 : 1};background:rgba(0,0,0,.3)"></div></div></header>${text(20)}`, 'body{margin:0;padding:0}'),
  // A dark bar with links raised above a second bar that comes from elsewhere and lies over the first (redwingshoes.com).
  '/bar-over-bar.html': () => page(`<div><div id=lowbar style="background:#211e25;height:40px"><ul style="position:relative;z-index:2;margin:0;width:200px;padding:0 20px"><a id=raisedlink style="color:#fff;line-height:40px">Find a store</a></ul></div></div><div style="position:absolute;top:0;left:0;right:0;height:40px;z-index:1;background:#211e25;color:#fff;text-align:center;line-height:40px">Free shipping</div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A dark gradient sized with calc() under the words on a video (enterprisecarsales.com), and one hung from an element of no height (wheeloffortune.com).
  '/calc-gradient.html': () => page(`<div id=calc style="position:relative;height:420px;background:linear-gradient(rgba(0,0,0,0) 47%,rgba(0,0,0,.6) 74%) 0 0/100% calc(100% - 48px)"><h1 style="color:#fff;margin:0;padding:260px 60px 0">Drive what you love</h1></div>${text(20)}`, 'body{margin:0;padding:0}'),
  '/hung-shadow.html': () => page(`<div id=hung style="position:relative;width:100%;height:0"></div><div style="height:420px;background:#000"></div>${text(20)}`, 'body{margin:0;padding:0}#hung::after{content:"";position:absolute;top:0;left:0;right:0;height:125px;z-index:1;background:linear-gradient(#000 -50%,rgba(255,255,255,0))}'),
  // A picture that begins below the headline of its own block (a.carehealthsource.com); a drawing on white behind a card's words.
  '/part-picture.html': () => page(`<div id=partly style="height:560px;background:url(/fixtures/photo.jpg) 0 128px/cover no-repeat"><h2 id=above style="margin:0;padding:40px;height:48px">Find options in your area</h2><p id=onpart style="margin:80px 40px">Words on the picture</p></div><div id=papercard style="width:420px;height:260px;background:url(/fixtures/drawing-on-white.png) center/cover no-repeat"><p>Log in to see your account</p></div>${text(20)}`, 'body{margin:0;padding:0}'),
  '/pale-photo.html': () => page(`<div id=palephoto style="height:760px;background:url(/fixtures/photo-light.jpg) center/cover"><h1 style="margin:0;padding:60px">Make an appointment</h1></div>${text(20)}`, 'body{margin:0;padding:0}'),
  '/collage.html': () => page(`<div id=collage style="background:#3f403f url(/fixtures/sunset.jpg) 0 0/500px auto;padding:30px 0"><div id=collagecard style="background:#fff;width:900px;margin:auto;padding:30px">${text(330)}</div></div>`, 'body{margin:0;padding:0}'),
  // Dark words whose picture goes away some time after the page has settled, and dark words that get a light panel behind
  // them by a style rule, which changes nothing in the page itself (reported on nectarsleep.com).
  '/leaving-picture.html': () => page(`<div style="position:relative;height:420px"><img id=leaving src=/fixtures/photo.jpg style="position:absolute;inset:0;width:100%;height:420px"><div style="position:relative;padding:60px"><p id=leftbehind style="color:#262b38">Choose your material</p></div></div>${text(20)}<script>setTimeout(() => leaving.remove(), 7000)</script>`, 'body{margin:0;padding:0}'),
  '/late-panel.html': () => page(`<div><div><img src=/fixtures/photo.jpg style="display:block;width:1000px;height:400px"></div></div><div><div class=latepanel style="position:absolute;top:100px;left:60px;padding:20px"><div><span id=onpanel style="color:#262b38">Memory foam</span></div></div></div><div><div style="position:absolute;top:260px;left:60px"><div><span id=stillon style="color:#262b38">Words on the picture</span></div></div></div>${text(20)}<script>setTimeout(() => { const s = new CSSStyleSheet(); document.adoptedStyleSheets = [s]; s.insertRule('.latepanel{background:#f5f7fc}'); document.body.append(document.createElement('i')); }, 7000)</script>`, 'body{margin:0;padding:0}'),
  // SVG files with large dark areas, as a background and as a picture.
  '/svg-hills.html': () => page(`<div id=hills style="height:420px;padding:20px;background:url(/hills.svg) center/cover"><div style="background:#f8f9fd;width:420px;margin:0 auto;padding:30px"><p>Sign in to see your grades</p></div></div><img id=hillsimg src=/hills.svg style="display:block;width:100%;height:240px"><img id=lineart src=/lines.svg style="display:block;width:100%;height:240px">${text(10)}`, 'body{margin:0;padding:0}'),
  // A white page that sets no colour, only a faint grid, and holds mostly white words on small coloured labels (324.multigamezone.com).
  '/svg-grid.html': () => `<!doctype html><html><head><meta charset=utf-8><title>check</title><style>body{font:16px sans-serif;margin:0;padding:24px;background-image:url(/grid.svg)}span{display:inline-block;background:#1c6b3a;color:#fff;margin:6px;padding:6px}</style></head><body><h1>Games</h1>${'<span>Play this game now</span>'.repeat(40)}</body></html>`,
  // A popup's dimming drawn by ::before of a block that isn't placed; white words on a bar that is a picture (godzilla.com).
  '/main-dims.html': () => page(`<section style="position:sticky;top:0;z-index:3"><header style="position:relative;height:64px"><img src=/fixtures/sunset.jpg style="position:absolute;inset:0;width:100%;height:64px;z-index:-1"><nav style="padding:20px"><a id=onstrip style="color:#fff">Shop everything</a></nav></header></section><main><div id=undimmed style="height:600px">Words behind the popup</div>${text(20)}</main>`, 'body{margin:0;padding:0}main::before{content:"";position:fixed;inset:0;z-index:2;background:rgba(0,0,0,.6)}'),
  // A card drawn as a white picture, and words over an empty pink layer, both on a photo (bigideasmath.com); a black logo on a light card there.
  '/card-on-photo.html': () => page(`<div style="height:700px;background:url(/fixtures/photo.jpg) center/cover;padding:10px 0"><div id=whitecard style="width:600px;height:300px;margin:0 auto;background:url(/fixtures/drawing-on-white.png) center/cover no-repeat"><p>Log in for full access</p></div><div style="width:600px;height:90px;margin:10px auto;background:#f8f9fd;padding:10px"><img id=cardlogo src="${B}/logo-ink.png?card" width=200 height=60></div><div style="width:600px;height:200px;margin:20px auto;position:relative"><div style="position:relative;z-index:1;height:200px;background:#ffd4e8"></div><div style="position:relative;z-index:2;margin-top:-180px;padding:20px;pointer-events:none"><p id=onpink style="color:#222">Family program access</p></div></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A dark photo under a pale layer drawn by ::before (wexfsm.com), and a light animation too big to be read whole (evereve.com).
  '/veiled-photo.html': () => page(`<div id=veiled style="position:relative;height:640px;background:url(/fixtures/photo.jpg) center/cover"><h1 style="position:relative;margin:0;padding:60px">Built for contractors</h1></div>${text(20)}`, 'body{margin:0;padding:0}#veiled::before{content:"";position:absolute;inset:0;background:linear-gradient(90deg,rgba(222,233,247,.85) 60%,rgba(222,233,247,.3) 90%)}'),
  '/big-gif.html': () => page(`<img id=biggif src=/big.gif style="display:block;width:100%;height:660px">${text(20)}`, 'body{margin:0;padding:0}'),
  // On a bright photo: a menu of white words on a dark bar, and a white card, each in a block whose own text colour is dark (gifthealth.com); and plain dark links.
  '/on-bright.html': () => page(`<div style="position:relative;height:640px"><img id=brightpic src=/fixtures/bright.jpg style="position:absolute;inset:0;width:100%;height:640px"><div id=whitemenu style="position:absolute;top:20px;left:40px;width:700px;color:#222"><div style="background:rgba(40,0,50,.97);padding:20px"><a style="color:#fff">Who we serve</a> <a style="color:#fff">Resources</a> <a style="color:#fff">About us</a></div></div><div id=cardholder style="position:absolute;top:300px;left:40px;width:360px;color:#222"><div style="background:#fff;padding:30px"><p>We value your privacy, and so on</p></div></div><div id=darklinks style="position:absolute;top:300px;left:700px;width:300px;color:#123a8c"><p>Read about our work</p></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // Words on a white button over a photo, while a popup has the page switched off (spyder.com).
  '/inert-page.html': () => page(`<div inert><section style="position:relative;height:520px"><picture><img src=/fixtures/photo.jpg style="position:absolute;inset:0;width:100%;height:520px;pointer-events:none"></picture><div style="position:relative;padding:60px;color:#fff"><h1>New year, new gear</h1><a style="display:inline-block;background:#fff;color:#080912;padding:14px 30px"><span id=onbutton style="display:block">Women's</span></a></div></section>${text(20)}</div>`, 'body{margin:0;padding:0}'),
  // A dark section whose edge is cut by a mask (ezdriveohio.com).
  '/masked-section.html': () => page(`${text(6)}<section id=masked style="background:#141414;color:#fff;height:400px;padding:60px;mask:url(${ART}) 0 0/100% 100%;-webkit-mask:url(${ART}) 0 0/100% 100%"><div><h2>How it works</h2></div></section>${text(20)}`),
  // A page cut into a light and a dark part, by <body> (time2track.com) or by a wrapper (app.jobtread.com).
  '/two-tone.html': () => `<!doctype html><html style="background:#333"><head><meta charset=utf-8><title>check</title><style>body{font:16px sans-serif;margin:0;height:800px;color:#1f1f1f;background:#f7f8f9 linear-gradient(#f7f8f9 300px,#333 300px)}</style></head><body><i id=lightpart style="position:absolute;left:20px;top:100px;width:40px;height:40px"></i><i id=darkpart style="position:absolute;left:20px;top:600px;width:40px;height:40px"></i><div style="background:#fff;width:600px;margin:0 auto;padding:30px;height:380px">${text(8)}</div><p id=ondarkpart style="color:#fff;text-align:center">All rights reserved</p></body></html>`,
  '/two-tone-wrapper.html': () => page(`<div id=cutwrapper style="height:800px;background:linear-gradient(100deg,#f3f4f6 50%,#4e5158 50%)"><div style="background:#fff;width:600px;margin:0 auto;padding:30px">${text(8)}</div></div>`, 'body{margin:0;padding:0}'),
  // A photo behind the page, under a see-through dark layer, whose block holds something fixed to the window (Adobe's sign-in).
  '/held-photo.html': () => page(`<div id=heldphoto style="height:800px;background:url(/fixtures/photo-light.jpg) center/cover"><section id=heldveil style="height:800px;background:rgba(0,0,0,.5)"><div style="position:fixed;top:0;left:200px;width:500px;height:60px;color:#fff">Fixed to the window</div><h1 id=onheld style="margin:0;padding:200px 60px;color:#fff">Sign in to your account</h1></section></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A logo deep in a header that the photo after it is pulled up under (student.nevadaschoolclimate.org).
  '/pulled-logo.html': () => page(`<header style="height:90px"><div><div><h1 id=pulledlogo style="position:relative;margin:0;padding:20px;width:400px">School survey</h1></div></div></header><div style="margin-top:-90px;height:460px;background:url(/fixtures/photo-light.jpg) center/cover"></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A dark panel drawn as an SVG file, a third of the window wide (raymourflanigan.com).
  '/svg-panel.html': () => page(`<img id=svgpanel src=/hills.svg style="display:block;width:420px;height:420px">${text(20)}`, 'body{margin:0;padding:0}'),
  // A card of news fixed in a corner, see-through and dark (dreamina.capcut.com).
  '/corner-card.html': () => page(`${text(40)}<div id=cornercard style="position:fixed;right:30px;bottom:30px;width:260px;height:240px;color:#000;background:rgba(0,0,0,.6);backdrop-filter:blur(40px)"><h3 id=cornerwords style="color:#fff;padding:20px">News in a corner</h3></div>`),
  // A menu with a drawn name, in white, over a film from elsewhere (creators.spotify.com).
  '/film-menu.html': () => page(`<div style="position:fixed;z-index:10;left:0;right:0;top:0;height:90px;color:#000"><header style="position:relative;color:#fff;padding:30px"><span id=filmname style="display:inline-block;width:140px"><svg width=140 height=30 viewBox="0 0 140 30"><path fill="#fff" d="M0 0H140V30H0Z"/></svg></span><span id=filmwords>Features of the show</span></header></div><div style="position:relative;height:560px"><div style="position:absolute;inset:0"><iframe srcdoc="<body style='background:#000'></body>" style="position:absolute;inset:0;width:100%;height:560px;border:0"></iframe></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A light picture of a screen, over half the window wide (klaviyo.com).
  '/screen-picture.html': () => page(`<div style="height:700px"><img id=screenpic src=/fixtures/bright.jpg style="display:block;margin-left:520px;width:740px;height:660px"></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // Microsoft's sign-in for schools and firms: a blue block with nothing in it but its photo.
  '/adfs.html': () => page(`<div id=brandingwrap style="position:absolute;inset:0;background:#4488dd"><div id=branding style="height:800px;margin-right:500px;background:#4488dd url(/fixtures/bright.jpg) center/cover no-repeat"></div></div><div style="position:absolute;right:0;top:0;width:500px;height:800px;background:#fff"><p>Sign in</p><input></div>`, 'body{margin:0;padding:0}'),
  // White words on a dark gradient whose block holds a header fixed to the window (help.disneyplus.com).
  '/held-gradient.html': () => page(`<div style="background:#007480"><div id=heldgrad style="height:300px;color:#222;background:linear-gradient(0deg,rgba(0,0,0,0),rgba(0,0,0,.3) 50%,rgba(0,0,0,.8))"><div style="position:fixed;top:0;left:500px;width:500px;height:60px;color:#fff">Fixed to the window</div><h1 id=onheldgrad style="margin:0;padding:120px 60px;color:#fff">How can we help you today?</h1></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // The way out of a cookie notice, above the card it belongs to (lemonde.fr).
  '/above-card.html': () => page(`${text(20)}<div style="position:fixed;inset:0;background:rgba(0,0,0,.7)"><div style="position:relative;width:600px;height:300px;margin:250px auto;background:#fff"><a id=abovecard style="position:absolute;top:-34px;right:0;color:#eff0f3">Reject all of these cookies</a>Cookies</div></div>`),
  // White words over a photo that the pointer passes through, a white layer behind the whole page (Google Sites).
  '/google-site.html': () => page(`<div style="position:fixed;inset:0;z-index:-10;background:#fff"></div><section style="position:relative;height:340px"><div style="position:absolute;left:0;right:0;top:0;height:340px"><div style="position:absolute;inset:0;pointer-events:none;background:#226e93 url(/fixtures/photo.jpg) center/cover"></div></div><div style="padding-top:60px"><div style="position:relative"><h2 id=onsite style="position:relative;margin:0;padding:60px;color:#fff">Welcome to our school</h2></div></div></section>${text(20)}`, 'body{margin:0;padding:0;background:none}'),
  // A dark cut-out on a black page (wtamu.edu's bison), its sign-in on a large white card.
  '/cut-out.html': () => page(`<div id=cutout style="position:absolute;inset:0;z-index:-9;background:url('data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAEAAAABAAgMAAADXB5lNAAAACVBMVEUAAAA8IhZuRijvd/xiAAAAAXRSTlMAQObYZgAAAOVJREFUeNrNk70NwjAQhT8bp0+RKZjCI6SAKaFgBG/BEincE8kUd/6DBCEqLEXRfbl7752lwH8ck98nLgDYUnNuwQQwV2A8wFDBJH1zAV6Ay8A0ljZ/yZ0WYMxgVOAzcAJMm9u+7mJVczipqlXNWcKOZbliZcXEaRiXO8biteViNJoHzHaOV+Da2u+NBH3YFY2QOrDC2oEEsc9xS6EHj+uHpG9gbevw1UhqyvSdi+6tO212xFpGLF2ysD2SmhjSEaqJgFg1BaxVU0CqEuoSioSCRW+6ALnyR7Ptkhs4qN79qP/cD+cJPb8twbhHZaYAAAAASUVORK5CYII=') 100% 50%/700px 700px no-repeat"></div><b id=onblack style="display:block;height:30px;padding:15px 40px">White words on the black page</b><div style="background:#fff;color:#111;width:560px;height:620px;margin:0 0 0 40px;padding:20px">${text(10)}</div>`, 'body{margin:0;padding:0;background:#000;color:#fff}'),
  // A white sign-in card on a dark page, or on a dark block that covers a white one (login.fiu.edu).
  '/card-on-dark.html': (q) => page(`<div style="${q === 'block' ? 'background:#081e3f;' : ''}color:#fff;min-height:1000px;position:relative">${text(8, 'Light words on a dark page. ')}<div id=whitecard2 style="position:absolute;${q === 'block' ? 'left:60px;top:90px;width:560px;height:480px' : 'left:250px;top:90px;width:300px;height:620px'};background:#fff;color:#111"><p style="padding:20px">User name and password</p></div></div>`, `body{margin:0;padding:0;background:${q === 'block' ? '#fff' : '#081e3f'}}`),
  // A band in a strong gradient that lets a tenth through, with an advertisement in it that has more words than the band (fastdl.app).
  '/near-solid.html': () => page(`<div id=nearsolid style="height:520px;background:linear-gradient(108deg,rgba(0,158,226,.9) -57%,rgb(139,47,255) 11%,rgba(245,5,79,.9));color:#fff"><h1 style="margin:0;padding:40px">Save a film for later</h1><div style="background:#fff;color:#111;margin:20px;padding:20px">${text(6)}</div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // White words on a gradient from light to dark (new-innov.com), and on a tinted one over a video (multistate.us); a tan panel in a dark block (murdochs.com).
  '/gradients.html': () => page(`<div id=lighttodark style="height:220px;background:linear-gradient(0deg,#82cecc 0%,#144e7a 100%);color:#fff;padding:20px"><h2>The leader in its field</h2></div><section style="position:relative;height:240px"><video style="position:absolute;z-index:-1;width:100%;height:240px"></video><div id=tinted style="height:240px;background:linear-gradient(244deg,rgb(73,145,173),rgba(38,61,70,0));color:#2a2d3c"><h2 style="margin:0;padding:40px;color:#fff">Making the extraordinary expected</h2></div></section><div style="background:#2d2f2a;color:#fff;padding:20px"><div id=tan style="width:660px;height:240px;background:rgb(230,204,167);color:rgb(61,81,72)"><h2 style="margin:0;padding:30px">Wrap-up sale</h2></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // Dark words beside a photo that fills only part of its block: sized as a share of it (centerwellpharmacy.com), or to fit its height (west.ultrahhc.com); and words with a small icon of their own there (wendyswantstoknow.com).
  '/part-sized.html': () => page(`<div style="height:420px;background:url(/fixtures/photo.jpg) 100% 0/50% auto no-repeat"><h2 id=besideshare style="margin:0;padding:60px;width:360px;color:#003da5">Welcome to your pharmacy</h2></div><div style="height:180px;background:url(/fixtures/photo.jpg) 100% 0/contain no-repeat"><p id=besidefit style="margin:0;padding:40px;width:360px">Help desk office hours</p></div><div style="height:200px;background:url(/fixtures/photo.jpg) 100% 0/40% auto no-repeat;padding:30px"><span id=besideicon style="display:inline-block;padding:4px 0 4px 44px;background:url(/fixtures/icon-search.png) 0 50%/18px 20px no-repeat;width:240px">Restaurant number</span></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // White words on dark colours that move across the page, drawn 800% as large as it by ::before, a dark layer over them by ::after that is ten windows high (ispot.tv); and a white button
  // that fills with black under the pointer, which is drawn twice as wide as it is.
  '/moving-gradient.html': () => page(`<div id=mover style="position:relative"><section style="height:400px;color:#fff;padding:60px"><h1 id=onmover style="margin:0">Measure what was on air</h1></section>${text(60, 'White words further down the page. ').replace('<p>', '<p style="color:#fff">')}</div><a id=filler style="display:inline-block;padding:20px 40px;color:#111;background:linear-gradient(90deg,#fff 50%,#111 50%) 0 0/200% 100%">See a demonstration</a>`, 'body{margin:0;padding:0}#mover::before{content:" ";position:absolute;inset:0;z-index:-2;background:linear-gradient(45deg,#005a70,#3e5489,#006a56,#007a14) 50% 50%/800% 800%}#mover::after{content:" ";position:absolute;inset:0;z-index:-1;background:linear-gradient(180deg,rgba(0,0,0,.3),transparent 50vh) 0 0/100% 1000vh no-repeat}'),
  // White logos that are SVG files, as a picture and as a background, on a dark bar that holds something fixed to the window (help.disneyplus.com); a black one on the page.
  '/white-name.html': () => page(`<header id=gaveup style="position:relative;height:110px;background:#002d62;color:#fff"><div style="position:fixed;top:0;left:700px;width:300px;height:50px">Fixed to the window</div><img id=whitename src=/name.svg width=160 height=40 style="position:absolute;left:20px;top:20px"><a id=whitenamebg style="position:absolute;left:220px;top:20px;width:160px;height:40px;background:url(/name.svg) 0 0/160px 40px no-repeat"></a><img id=halfname src=/half-name.svg width=160 height=40 style="position:absolute;left:420px;top:20px"></header><img id=blackname src=/black-name.svg width=160 height=40>${text(20)}`, 'body{margin:0;padding:0}'),
  // Dark words on a light photo shown as a faint tint (encyclopedia.ushmm.org), and on one that is only fading in.
  '/faint-photo.html': () => page(`<section style="position:relative;height:360px"><img src=/fixtures/photo-light.jpg style="position:absolute;inset:0;width:100%;height:360px;opacity:.23"><div style="position:relative;padding:60px"><h1 id=onfaint style="margin:0">Search the encyclopedia</h1></div></section><section style="position:relative;height:360px"><img id=fading src=/fixtures/photo-light.jpg style="position:absolute;inset:0;width:100%;height:360px;opacity:.1;transition:opacity 1.2s"><div style="position:relative;padding:60px"><h1 id=onfading style="margin:0">A photo that fades in</h1></div></section>${text(20)}<script>setTimeout(() => { document.getElementById('fading').style.opacity = 1; }, 7000);</script>`, 'body{margin:0;padding:0}'),
  // A dark logo bar inside a dark band that is placed behind it, and a card that comes after both (passport.amazon.jobs).
  '/band-behind.html': () => page(`<div style="position:absolute;left:0;right:0;top:0;height:260px;background:#121e2f"></div><div style="width:800px;margin:0 auto"><div style="height:60px;background:#121e2f;color:#fff"><b style="position:relative">Name of the firm</b></div><div id=bandcard style="position:relative;width:400px;height:320px;margin:30px auto;background:#fff"><p id=bandwords style="margin:0;padding:30px">Sign in or make an account</p></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // Large waves in strong colours, drawn in the page itself (platform.scholastic.com); a chart in full colours with words of its own
  // (worldpopulationreview.com); a name in black letters as wide as the page; and a light drawing with dark words of the page on it.
  '/big-drawings.html': () => page(`<div style="position:relative;height:300px"><svg id=waves width=1280 height=300 viewBox="0 0 128 30" preserveAspectRatio="none" style="position:absolute;left:0;top:0;pointer-events:none"><path class=wavered d="M0 0H128V20Q64 30 40 8T0 4Z"/></svg></div>
<div><svg id=chart width=1000 height=300 viewBox="0 0 1000 300"><rect width=600 height=300 fill="#20488a"/><rect x=600 width=400 height=150 fill="#22795f"/><rect x=600 y=150 width=400 height=150 fill="#e3a869"/><text x=20 y=40 fill="#fff">India</text></svg></div>
<div><svg id=widename width=1200 height=160 viewBox="0 0 120 16"><path fill="#111" d="${Array.from({ length: 14 }, (_, i) => `M${i * 8 + 2} 1h2v14h-2zM${i * 8 + 5.5} 1h1.5v14h-1.5z`).join('')}"/></svg></div>
<div style="position:relative;height:300px"><svg id=paledrawing width=1280 height=300 viewBox="0 0 128 30" preserveAspectRatio="none" style="position:absolute;left:0;top:0"><path fill="#dfe9f5" d="M0 0H128V30H0Z"/><path fill="#16305c" d="M0 22H128V30H0Z"/></svg><h2 style="position:relative;margin:0;padding:40px">Dark words on the sky</h2></div>${text(20)}`, 'body{margin:0;padding:0}.wavered{fill:#f00000}'),
  // The foot of a page on a light, rough texture, a small picture repeated (frances.oregon.gov).
  '/light-tile.html': () => page(`${text(6)}<footer id=tiled style="height:300px;padding:30px;background:url(/fixtures/light-texture.png)"><p id=ontile>Contact the department</p></footer>`, 'body{margin:0;padding:0}'),
  // Cards in white at 60%, dark words on them, over a photo from elsewhere in the page (theweathernetwork.com).
  '/glass-cards.html': () => page(`<div style="position:absolute;left:0;top:0;width:100%;height:600px;z-index:-1"><img src=/fixtures/photo-light.jpg style="width:100%;height:600px;display:block"></div><main style="height:1400px"><div style="height:80px"></div><section style="width:700px;margin:0 40px"><div id=glass style="background:rgba(255,255,255,.6);padding:40px;height:120px"><p id=onglass style="margin:0">Montreal, a city in Canada</p></div></section></main>`, 'body{margin:0;padding:0;background:none}'),
  // A photo whose <picture> draws a dark layer over it, in a block that gets its own see-through dark colour later (cgtrader.com).
  '/late-dark-hero.html': () => page(`<section id=latehero style="position:relative;height:400px;color:#fff"><picture id=shadedpic style="position:absolute;left:0;top:0;width:100%;height:100%"><img src=/fixtures/photo.jpg style="width:100%;height:100%;display:block"></picture><h1 style="position:relative;z-index:5;margin:0;padding:100px 40px">World's largest marketplace</h1></section>${text(20)}<script>setTimeout(() => document.getElementById('latehero').classList.add('dark'), 2500)</script>`, 'body{margin:0;padding:0}#shadedpic::after{content:"";position:absolute;inset:0;background:linear-gradient(rgba(35,44,52,.4),rgba(35,44,52,.4))}.dark{background-color:rgba(35,44,52,.4)}'),
  // Dark words on a photo that fades to white towards them, and white ones on its other side (g2g.com).
  '/fading-photo.html': () => page(`<section style="background:#fff"><div style="position:relative;z-index:1;height:500px"><img src=/fixtures/photo.jpg style="position:absolute;left:0;top:0;width:100%;height:100%;z-index:-2;pointer-events:none"><div style="position:absolute;inset:0;z-index:-1;background-image:linear-gradient(270deg,rgba(255,255,255,0),rgba(255,255,255,0) 30%,rgba(255,255,255,.9) 60%,#fff)"></div><h1 id=onfade style="margin:0;padding:80px 32px;width:360px">A market for everything</h1></div></section>${text(20)}`, 'body{margin:0;padding:0}'),
  // A strong blue band with white words, holding a pale card with many more dark ones (ewss.usps.gov).
  '/band-with-card.html': () => page(`<section id=blueband style="background:#3675b0;color:#fff;padding:30px"><h1 id=onblueband style="display:inline-block;font-size:18px;font-weight:400;margin:0 0 20px">Keeping everybody connected</h1><div style="background:#fbd5d1;color:#111;padding:20px;width:500px">${text(12, 'Dark words on a card of their own. ')}</div></section>${text(20)}`, 'body{margin:0;padding:0}'),
  // A picture that hangs below the frame it is cut off by, and a headline after that frame (douyu.com).
  '/hanging-picture.html': () => page(`<div style="position:absolute;left:0;top:0;width:100%;height:420px;overflow:hidden"><img src=/fixtures/photo-light.jpg style="position:absolute;left:0;top:30px;width:100%;height:460px;pointer-events:none"></div><main style="position:relative;padding:430px 40px 0"><h2 id=belowframe style="display:inline-block;margin:0">Chosen for you</h2>${text(20)}</main>`, 'body{margin:0;padding:0}'),
  // Words over the foot of a photo that move down until only their top edge still touches it (as on douyu.com).
  '/slid-down.html': () => page(`<div style="height:400px"><img src=/fixtures/photo-light.jpg style="width:100%;height:400px;display:block"></div><div id=slid style="position:absolute;left:40px;top:330px;width:200px;height:40px;padding-top:10px">Words that move down</div><div style="height:80px"></div>${text(20)}<script>setTimeout(() => { document.getElementById('slid').style.top = '390px'; }, 3000)</script>`, 'body{margin:0;padding:0}'),
  // A navy page with a light header fixed across its top and light cards (the Aeries sign-ins of very many schools).
  '/navy-portal.html': () => page(`<header style="position:fixed;top:0;left:0;width:100%;height:64px;background:#fcfdfe;z-index:50"></header><main style="padding-top:90px;text-align:center"><h1 id=navyhead style="display:inline-block;margin:0">Select your portal</h1><p style="margin:20px 100px 90px">${'Use the links below to reach the kind of portal that you need. '.repeat(5)}</p><div style="position:absolute;top:310px;left:40px;right:40px;display:flex;justify-content:space-between">${[1, 2, 3].map((i) => `<a id=portal${i} style="display:block;width:370px;height:130px;background:#ebecf0;color:#344563">Portal ${i}</a>`).join('')}</div><div style="height:900px"></div></main>`, 'body{margin:0;padding:0;background:#1a3a7c;color:#fcfdfe}'),
  // Photos set inside drawings: by themselves, as the filling of a shape (beamng.com), bright and large, and a black logo.
  '/photos-in-drawings.html': () => page(`<div style="height:220px"><svg width=200 height=200><image id=drawnphoto href="/fixtures/photo.jpg" width=200 height=200 preserveAspectRatio=none /></svg></div><div style="height:220px"><svg width=200 height=200><defs><pattern id=fill width=1 height=1 patternContentUnits=objectBoundingBox><image id=filling href="/fixtures/photo.jpg" width=1 height=1 preserveAspectRatio=none /></pattern></defs><rect width=200 height=200 fill="url(#fill)"/></svg></div><div style="height:60px"><svg width=120 height=40><image id=drawnlogo href="/fixtures/logo-ink.png" width=120 height=40 /></svg></div><div style="background:#111;color:#fff;padding:10px"><svg width=200 height=100><image id=darkdrawn href="/fixtures/photo.jpg" width=200 height=100 preserveAspectRatio=none /></svg> Words in white on a dark band</div><div><svg style="width:100%;height:420px;display:block" viewBox="0 0 1280 420" preserveAspectRatio=none><image id=drawnglare href="/fixtures/bright.jpg" width=1280 height=420 preserveAspectRatio=none /></svg></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A bright photo set inside a black block (shibboleth.fullerton.edu).
  '/bright-in-black.html': () => page(`<section id=blackframe style="background:#000;color:#fff"><div id=brightinside style="height:600px;background:url(/fixtures/bright.jpg) center/cover no-repeat"><p style="margin:0;padding:40px"><span style="background:#002d62;padding:10px">Highlights of the year</span></p></div></section>${text(20)}`, 'body{margin:0;padding:0}'),
  // White cards, and many white words in a blue one, over a film that fills the window; the page sets no colour (csaa-insurance.aaa.com).
  '/cards-on-film.html': () => page(`<div style="position:fixed;inset:0;z-index:-1"><video style="width:100%;height:100%;object-fit:cover"></video></div><div id=filmcard style="background:#fff;width:640px;height:340px;margin:40px;padding:20px"><h2>Peace of mind</h2></div><footer style="background:#00308f;color:#fff;margin:40px;padding:20px">${text(8, 'White words in a blue card. ')}</footer>`, 'body{margin:0;padding:0;background:none}'),
  // A list of news beside a carousel, which cuts off the next slide that would reach under it (udn.com); that slide has dark words of its own.
  '/beside-carousel.html': () => page(`<section style="position:relative;height:320px"><div style="width:800px;height:320px;overflow:hidden"><div style="display:flex;width:2400px">${[1, 2].map((i) => `<div style="position:relative;width:800px;height:320px"><img src=/fixtures/photo-light.jpg style="display:block;width:800px;height:320px"><h3 id=slide${i} style="position:absolute;left:40px;top:30px;margin:0">Words on slide ${i}</h3></div>`).join('')}</div></div><div style="position:absolute;left:830px;top:0;width:400px;height:300px;z-index:1"><p id=besidewords>The first of the latest news</p><p>The second of the latest news</p></div></section><section style="position:relative;height:320px;margin-top:10px"><div id=latecarousel style="width:800px;height:320px"><div style="position:absolute;left:800px;top:0;width:800px;height:320px"><img src=/fixtures/photo-light.jpg style="display:block;width:800px;height:320px;pointer-events:none"></div></div><div style="position:absolute;left:830px;top:0;width:400px;height:300px;z-index:1"><p id=besidelate>The first of the older news</p><p>The second of the older news</p></div></section>${text(20)}<script>setTimeout(() => { const c = document.getElementById('latecarousel'); c.style.position = 'relative'; c.style.overflow = 'hidden'; }, 3000);</script>`, 'body{margin:0;padding:0}'),
  // White words of a menu on a low dark bar drawn as a picture, as long as the bar (emgr.efsllc.com) or repeated along it.
  '/picture-bars.html': () => page(`<div id=longbar style="width:1000px;height:30px;color:#fff;background:url(/fixtures/dark-bar.png) no-repeat"><b id=onlongbar>Sign in to the system</b></div><div id=repeatedbar style="height:30px;margin-top:20px;color:#222;background:url(/fixtures/dark-bar.png) repeat-x"><a id=onrepeatedbar style="color:#fff">Home of the system</a></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // White words of a menu on a dark bar that is a drawing in the page itself (contests.app.splashsports.com).
  '/svg-bar.html': () => page(`<div style="position:sticky;top:0;height:64px"><svg width=100% height=64 style="position:absolute;inset:0;z-index:0"><defs><linearGradient id=dusk x1=0 x2=1><stop offset=0 stop-color="#0c3b3d"/><stop offset=1 stop-color="#15151b"/></linearGradient></defs><rect width=100% height=100% fill="url(#dusk)"/></svg><div style="position:relative;z-index:1;display:flex;gap:30px;padding:20px 40px;color:#fff"><a id=ondrawnbar>Contests</a><a>Entry marketplace</a></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // White words on a dark blue column: a picture one pixel high, repeated down the page (viewer.jwpepper.com).
  '/dark-column.html': () => page(`<div id=darkcolumn style="width:880px;margin:0 auto;padding:30px 10px;color:#fff;background:url(/fixtures/dark-strip.png) repeat-y"><h2 id=oncolumn style="display:inline-block;margin:0">Third, the centre</h2>${text(40, 'White words on a dark blue column. ')}</div>`, 'body{margin:0;padding:0}'),
  // A photo cut out along a curve, set as the background of an empty block beside the words (achieve.macmillanlearning.com); dark words over the part cut away.
  '/cut-photo.html': () => page(`<main style="position:relative;height:600px;background:#fff"><div id=cutphoto style="position:absolute;top:0;right:0;width:900px;height:600px;background:url(/fixtures/cutout-photo.png) center/cover no-repeat"></div><h1 id=bycut style="position:absolute;left:60px;top:200px;margin:0;z-index:2">Achieve more than before</h1></main>${text(20)}`, 'body{margin:0;padding:0}'),
  // A list beside the picture its block draws at the left, each line with a small picture of its own in front (www.smogon.com).
  '/bullets-beside.html': () => page(`<dl style="width:460px;min-height:170px;margin:0;padding:0 0 0 185px;background:url(/fixtures/photo.jpg) left center/170px 170px no-repeat"><dt>Learn!</dt><dd style="margin:0"><ul style="list-style:none;padding:0;margin:0">${[1, 2, 3].map((i) => `<li style="padding-left:80px;height:80px;background:url(/fixtures/icon-search.png) left no-repeat"><a id=bullet${i}>Article number ${i}</a></li>`).join('')}</ul></dd></dl>${text(20)}`, 'body{margin:0;padding:0}'),
  // A bar fixed to the foot of the window, drawn as a pale picture with nothing in it (www.mountainproject.com).
  '/pale-bar.html': () => page(`${text(40)}<div id=palebar style="position:fixed;left:0;right:0;bottom:0;height:180px;background:rgba(255,255,255,.99) url(/fixtures/backdrop-soft.jpg) center/cover"><h2 id=onpalebar style="display:inline-block;margin:60px 40px">Join the community</h2></div>`, 'body{margin:0;padding:0}'),
  // A white card over a photo, which the pointer passes through, as it does through its words (www.glossier.com).
  '/through-card.html': () => page(`<section style="position:relative;height:600px"><img src=/fixtures/photo.jpg style="display:block;width:100%;height:600px"><div style="position:absolute;inset:0"><div id=throughcard style="position:relative;width:340px;margin:50px 0 0 20px;padding:20px;background:#fff;pointer-events:none"><h2 id=onthrough style="margin:0;color:#000">The end of season sale</h2><p id=onthrough2 style="color:#000">Dreaming of warmer days?</p></div></div></section>${text(20)}`, 'body{margin:0;padding:0}'),
  // White words on an orange menu bar drawn as a picture (www.ncdot.gov).
  '/orange-bar.html': () => page(`<nav id=orangebar style="height:80px;color:#ecf0f3;background:rgb(192,84,17) url(/fixtures/orange-bar.jpg)"><a id=onorange style="display:inline-block;padding:28px 40px">Travel and maps</a><a>Projects</a></nav>${text(20)}`, 'body{margin:0;padding:0}'),
  // Cards raised above a dark gradient that their section draws in front of its photo with ::after, in a block that reaches back into the photo (www.deltadental.com).
  '/raised-cards.html': () => page(`<section id=raisedsection style="position:relative"><div><img src=/fixtures/photo.jpg style="display:block;width:100%;height:480px"></div><div style="margin-top:-480px;height:480px"><div style="position:relative;z-index:2;padding:60px 0 0 860px"><div style="background:rgba(0,0,0,.6);color:#fff;padding:16px;width:340px"><p id=onraised style="margin:0">Looking to cover yourself or your family? We have a plan for you.</p></div></div></div></section>${text(20)}`, 'body{margin:0;padding:0}#raisedsection::after{content:"";position:absolute;top:0;right:0;width:60%;height:100%;z-index:1;background:linear-gradient(to right,transparent,rgba(0,0,0,.65) 50%,rgba(0,0,0,.95))}'),
  // A dark gradient that a <picture> lays over its photo with an ::after that isn't placed, only see-through (www.primerahora.com).
  '/see-through-after.html': () => page(`<div style="position:relative;width:440px;height:600px"><a><picture id=afterframe style="position:absolute;inset:0;z-index:1"><img src=/fixtures/photo-light.jpg style="position:absolute;left:0;top:0;width:100%;height:100%"></picture></a><div style="position:absolute;left:0;bottom:10px;width:100%;z-index:5;padding-left:15px;color:#fff"><h2 id=onafter style="display:inline-block;margin:0">A headline over the photo</h2></div></div>${text(20)}`, 'body{margin:0;padding:0}#afterframe::after{content:" ";display:block;width:100%;height:100%;opacity:.9;background:linear-gradient(0deg,#000,rgba(0,0,0,.8) 40%,rgba(0,0,0,.2) 60%,transparent 65%)}'),
  // A menu fixed to the top of the window on a gradient from black to nothing, over a photo (thenationaldesk.com).
  '/fixed-gradient.html': () => page(`<nav id=fixedgradient style="position:fixed;top:0;left:0;width:100%;height:150px;z-index:3;background:linear-gradient(#000,transparent);color:#fff"><a id=onfixedgradient style="display:inline-block;padding:20px 40px">Fact check team</a><a>Politics</a></nav><div style="position:relative;height:600px;background:#000"><img src=/fixtures/photo-light.jpg style="position:absolute;inset:0;width:100%;height:600px"></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A header with a faint dark colour and white words, raised over the photo of the section after it (www.wicourts.gov).
  '/faint-header.html': () => page(`<header id=faintheader style="position:relative;z-index:199;height:160px;margin-bottom:-160px;background:rgba(0,0,0,.2);color:#fff"><a id=onfaint style="display:inline-block;padding:60px">Case search</a><a>Opinions</a></header><section style="position:relative;height:400px;background:url(/fixtures/photo.jpg) center/cover"></section>${text(20)}`, 'body{margin:0;padding:0}'),
  // Covers on a grey that shows until their picture is there, and a blue button with words (www.karafun.com).
  '/covers.html': () => page(`<div style="display:flex;gap:30px;padding:20px"><a id=cover style="display:block;width:100px;height:100px;background:rgb(97,97,97)"><img src=/fixtures/photo.jpg style="display:block;width:100px;height:100px"></a><a id=blueword style="display:block;background:#2b6cb0;color:#fff;padding:20px">Discover the playlists</a></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A page that writes itself anew from start to end (secure.nmi.com), and one that puts another <html> in place of its own.
  '/rewritten.html': () => page(`<p>One moment.</p><script>setTimeout(() => { const all = ${JSON.stringify(page(`<div id=newhdr style="background:#111;color:#fff;padding:20px">Dark header with white text</div>${text(20)}`)).replaceAll('<', '\\u003c')}; document.open(); document.write(all); document.close(); }, 1200)</script>`),
  '/new-root.html': () => page(`<p>One moment.</p><script>setTimeout(() => { const all = ${JSON.stringify(page(`<div id=newhdr style="background:#111;color:#fff;padding:20px">Dark header with white text</div>${text(20)}`)).replaceAll('<', '\\u003c')}; document.replaceChild(document.importNode(new DOMParser().parseFromString(all, 'text/html').documentElement, true), document.documentElement); }, 1200)</script>`),
  // A menu whose white words take away from what is behind them (onepay.com).
  '/difference.html': () => page(`<header style="position:fixed;top:0;left:0;right:0;height:80px;z-index:50"><div style="position:absolute;inset:0;background:#fff;pointer-events:none"></div><a style="position:relative;z-index:30;display:inline-block;padding:12px 20px;color:#fff;mix-blend-mode:difference;font-size:20px"><span id=ondifference>Banking and family</span></a></header><div style="height:120px"></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A slanted dark block drawn with the borders of an empty element (manageonline.alldata.com).
  '/wedge.html': () => page(`<div style="position:relative;height:500px;overflow:hidden"><div id=wedge style="position:absolute;top:0;right:0;width:0;height:0;border-style:solid;border-width:0 900px 500px 0;border-color:#fff #05305c #14477e #fff"></div><h1 style="position:relative;margin:0;padding:200px 100px 0 600px;color:#fff"><span id=onwedge>Words on the slant</span></h1></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A popup that arrives deep in the page, its dimming holding the popup itself (Klaviyo).
  '/deep-popup.html': () => page(`${text(20)}<div><div id=portal></div></div>`),
  // Dark words on a bright green, on the page and in a dark block (help.chime.com, www.gsnutsandmags.com).
  '/bright-words.html': () => page(`<div style="background:#1ec677;color:#063b2a;padding:30px"><b id=onbright style="font-size:18px">How can we help you today?</b></div><div style="background:#0b1a33;padding:30px"><a style="display:inline-block;background:#1ec677;color:#063b2a;padding:20px"><b id=onbrightinside style="font-size:18px">Open an account</b></a></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // Pictures of the page's own site whose addresses lead on to another: a black logo, and a dark picture (stardewvalleywiki.com).
  '/led-on.html': () => page(`<img id=ledlogo src=/moved/logo-ink.png width=120 height=40><div id=leddark style="width:620px;height:240px;background:url(/moved/dark-strip.png) center/cover"></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A dark drawing in an SVG file of more than 400 KB (the sign-in of many schools' Aspen), and one of more than a megabyte (app.singleops.com).
  '/heavy-svg.html': () => page(`<div id=heavy style="height:380px;background:url(/heavy.svg) center/cover"></div><img id=heaviest src=/heaviest.svg style="display:block;width:100%;height:380px">${text(10)}`, 'body{margin:0;padding:0}'),
  // Covers that are SVG files holding a picture in pixels, and one holding black lettering (quizhero.com).
  '/svg-covers.html': () => page(`<div style="display:flex;gap:20px;padding:20px"><img id=svgcover src=/cover.svg style="width:320px;height:150px"><img id=svgink src=/inked.svg style="width:320px;height:150px"><img id=svgplain src=/grid.svg style="width:320px;height:150px"></div>${text(10)}`, 'body{margin:0;padding:0}'),
  // A photo that a block draws with an ::after that isn't placed, over a light colour of its own, with the white words beside it in the page (usdairy.com).
  '/after-photo.html': () => page(`<section style="position:relative;height:350px"><div id=afterphoto style="position:absolute;inset:0;z-index:-1;background:#fef4ec"></div><h1 id=onafterphoto style="display:inline-block;margin:0;padding:120px 0 0 100px;color:#fff">Milk does more for everybody</h1></section>${text(20)}`, 'body{margin:0;padding:0;position:relative}#afterphoto::after{content:"";position:relative;display:block;width:100%;height:350px;background:url(/fixtures/photo.jpg) center/cover}'),
  // A photo said to repeat across a block it fills by itself (davidjeremiah.org), and a low one that really does repeat.
  '/said-to-repeat.html': () => page(`<div id=saidrepeat style="width:400px;height:250px;background:url(/fixtures/photo.jpg) repeat-x center"></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // Covers whose address leads on to another site (quizhero.com).
  '/led-covers.html': () => page(`<div style="display:flex;gap:20px;padding:20px"><div id=ledcover style="width:320px;height:144px;background:url(${B}/redirect-same.png?cover/760x350) center/cover"></div></div>${text(20)}`.replace('redirect-same.png', 'led-cover'), 'body{margin:0;padding:0}'),
  // A faint purple tint behind black words (app.new.atlasfin.com).
  '/faint-tint.html': () => page(`<div style="width:320px;margin:20px;padding:20px;background:linear-gradient(to bottom right,rgba(81,56,237,.3),rgba(15,15,130,.1),rgba(81,56,237,.1));color:#000"><p id=ontint style="margin:0">Join now and get a bonus. Limited time offer.</p></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A blue layer as large as the window over a photo that lies behind it, though it is in it (my.nremt.org).
  '/blue-layer.html': () => page(`<div style="position:relative;height:820px;color:#fff"><div id=bluelayer style="position:absolute;inset:0;background:rgba(21,67,115,.6) linear-gradient(92deg,rgba(0,24,58,.8) 40%,rgba(0,24,58,.45) 92%)"><div style="position:absolute;inset:0;z-index:-1;background:url(/fixtures/photo-light.jpg) center/cover"></div></div><h1 id=onbluelayer style="position:relative;display:inline-block;margin:0;padding:300px 60px">Advancing care through research</h1></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A light picture with words on it, drawn by ::before (learning.therapeuticresearch.com).
  '/before-bright.html': () => page(`<div id=beforebright style="position:relative;z-index:1;height:500px;padding:40px"><p id=onbeforebright style="position:relative;display:inline-block;margin:0">Choose your profession to subscribe and see the courses.</p></div>${text(20)}`, 'body{margin:0;padding:0}#beforebright::before{content:"";position:absolute;inset:0;z-index:0;background:url(/fixtures/bright.jpg) center/cover}'),
  // A slide that is a drawing with a dark background colour of its own (tandyleather.com).
  '/filled-drawing.html': () => page(`<div style="position:relative"><svg id=filleddrawing viewBox="0 0 100 30" preserveAspectRatio="none" style="display:block;width:100%;height:400px;background:rgb(106,23,33)"><path fill="none" stroke="#c99" stroke-width=".3" d="M5 5H95"/></svg><h2 id=onfilled style="position:absolute;left:400px;top:150px;margin:0;color:#fff">Upgrade your workshop</h2></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A sign-in card placed over a dark carousel with arrows raised within it, the lowest of them hanging out of it (account.tecoenergy.com).
  '/card-over-carousel.html': () => page(`<div style="position:relative;height:452px"><div id=carouselblock style="position:relative;height:452px;background:#4c555d;color:#fff"><div style="position:relative;height:452px"><img src=/fixtures/photo.jpg style="display:block;width:100%;height:452px"><div style="position:absolute;left:60px;bottom:-20px;z-index:10;background:rgba(0,0,0,.7);width:500px;height:90px">Your path to savings starts here.</div></div></div><div id=signincard style="position:absolute;right:60px;top:40px;width:342px;height:360px;background:#f5f4ef;color:#222"><p style="padding:20px">Sign in to your account</p></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // A page with a rule of its own against any filter on a film's frame (k1speed.com).
  '/no-filter.html': () => page(`<film-player media-id=x1 id=nofilter style="display:block;height:500px;background:url(/fixtures/photo.jpg) center/cover"></film-player>${text(20)}`, 'body{margin:0;padding:0}film-player[media-id="x1"]:not(:defined){filter:none!important}'),
  // Blue words where a gradient that ends in a strong blue is nearly white (givamblog.com).
  '/light-at-words.html': () => page(`<section id=lightatwords style="height:600px;background:linear-gradient(240deg,rgb(68,116,157) 40%,rgb(244,250,255) 65%)"><h2 id=onlightpart style="display:inline-block;margin:0;padding:180px 0 0 100px;font-size:40px;color:#44749d">Find your perfect card</h2></section>${text(20)}`, 'body{margin:0;padding:0}'),
  // A footer with no background of its own that begins on a picture and ends below it (auth.edmentum.com).
  '/past-picture.html': () => page(`<div style="position:relative;height:680px"><img src=/fixtures/photo.jpg style="position:absolute;left:0;top:0;width:100%;height:620px"><footer style="position:absolute;left:0;right:0;top:40px;height:640px;color:#4a4a4a"><p id=onpast style="display:inline-block;margin:40px">Words on the picture, as designed.</p><p id=pastwords style="position:absolute;left:400px;top:600px;margin:0">Copyright and the small print below it</p><img id=pastlogo src=/fixtures/logo-ink.png width=90 height=30 style="position:absolute;left:40px;top:598px"></footer></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // White things photographed on white, with words over them (the AirPods and the card on www.apple.com).
  '/white-on-white.html': () => page(`<div style="position:relative;height:580px;overflow:hidden;background:#f5f5f7"><img id=whitething src=/fixtures/white-things.jpg style="display:block;width:1262px;height:580px"><div style="position:absolute;left:0;right:0;top:40px;text-align:center"><h2 id=onwhitething style="display:inline-block;margin:0;color:#1d1d1f">The best in-ear sound</h2></div></div>${text(20)}`, 'body{margin:0;padding:0}'),
  // Dark words over a bright film, further down the page (the "Upgrade" tile on www.apple.com).
  '/film-below.html': () => page(`<div style="height:1500px">${text(20)}</div><div style="position:relative;height:580px;overflow:hidden;background:#f5f5f7"><video poster=/fixtures/bright.jpg style="position:absolute;left:0;top:0;width:100%;height:580px;object-fit:cover"></video><div style="position:relative;text-align:center;padding-top:40px"><h2 style="margin:0;color:#1d1d1f"><span id=onfilmbelow>Love it. Lease it. Upgrade it.</span></h2></div></div><div style="height:900px"></div>`, 'body{margin:0;padding:0}'),
  // A white film, with dark words in front of it that the pointer passes through (the "Home" tile on www.apple.com). The film is made here.
  '/white-film.html': () => page(`<div style="position:relative;height:600px;overflow:hidden;background:#f5f5f7"><div style="position:relative;text-align:center"><div style="position:relative;z-index:2;pointer-events:none;padding-top:60px"><h2 style="margin:0;color:#1d1d1f"><span id=onwhitefilm>Designed for life at home.</span></h2></div></div><div style="position:absolute;inset:0"><div><video id=whitefilm muted loop style="position:absolute;z-index:1;left:0;top:0;width:100%;height:600px;object-fit:cover"></video></div></div><a href=# style="position:absolute;inset:0;z-index:3"></a></div>${text(20)}<canvas id=reel width=320 height=180 style="display:none"></canvas><script>const c = document.getElementById('reel'), x = c.getContext('2d'); let n = 0; const draw = () => { x.fillStyle = '#f5f5f7'; x.fillRect(0, 0, 320, 180); x.fillStyle = '#333'; x.fillRect(140 + n++ % 20, 90, 30, 40); }; draw(); const t = setInterval(draw, 40), r = new MediaRecorder(c.captureStream(25), { mimeType: 'video/webm' }), parts = []; r.ondataavailable = (e) => parts.push(e.data); r.onstop = () => { clearInterval(t); const v = document.getElementById('whitefilm'); v.src = URL.createObjectURL(new Blob(parts, { type: 'video/webm' })); v.play(); }; r.start(); setTimeout(() => r.stop(), 1200);</script>`, 'body{margin:0;padding:0}'),
  // A card whose photo fades into its pink, with dark words on the pink (the event cards on play.google.com).
  '/fading-card.html': () => page(`<div style="height:1500px">${text(20)}</div><div style="position:relative;width:495px;height:367px;margin:30px"><div style="position:relative;height:367px;background:rgb(246,171,219)"><img src=/fixtures/photo.jpg style="display:block;width:495px;height:279px;object-fit:cover"><div style="position:absolute;left:0;right:0;top:0;height:279px;background:linear-gradient(rgba(0,0,0,0) 44%,rgb(246,171,219) 80%)"></div></div><div style="position:absolute;left:0;right:0;top:226px;height:52px;padding:0 24px"><div style="color:#202124;font-size:20px;line-height:52px"><span id=onfading>New song alert: live in the game</span></div></div></div><div style="height:900px"></div>`, 'body{margin:0;padding:0}'),
  // The chosen tab: white words in front of a dark pill that lets the pointer through, further down the page (apple.com/mac).
  '/tab-pill.html': () => page(`<div style="height:1500px">${text(20)}</div><div style="position:relative;width:480px;height:56px;background:#e8e8ed"><div id=pill style="position:absolute;left:6px;top:6px;width:136px;height:44px;border-radius:22px;background:#1d1d1f;pointer-events:none"></div><div style="display:flex;padding:6px"><a style="display:flex;width:136px;height:44px;align-items:center;justify-content:center;pointer-events:none"><span style="z-index:1;color:#fff"><span id=chosentab>All products</span></span></a><a style="display:flex;width:106px;align-items:center;justify-content:center"><span style="z-index:1;color:#000"><span id=othertab>Laptops</span></span></a></div></div><div style="height:900px"></div>`, 'body{margin:0;padding:0}'),
  // A dark <html> under a light layer fixed to the window, in a wrapper of no height (poople.io).
  '/fixed-page.html': () => `<!doctype html><html style="background:#202020"><head><meta charset=utf-8><title>check</title></head><body style="margin:0"><div id=app><div id=fixedpage style="position:fixed;inset:0;background:#fdf6e3;color:#222;padding:40px;overflow:auto">${text(20)}</div></div></body></html>`,
  // A menu in white, raised over the film of the section after it, which lets the pointer through and lies on a cream colour (www.crunchlabs.com).
  '/film-after.html': () => page(`<header style="position:absolute;top:0;left:0;right:0;z-index:10;padding:30px 60px;color:#fff"><a id=onfilm style="font-size:20px">Shop the boxes</a></header><section style="position:relative;height:600px;background:#fff8ec"><video style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover;pointer-events:none"></video></section>${text(20)}`, 'body{margin:0;padding:0}'),
  // A person with dark hair and skin cut out of a photo, as a picture and as a background (basketball.fantasysports.yahoo.com).
  '/portrait.html': () => page(`<img id=portrait src=/fixtures/portrait.png style="display:block;width:300px;height:240px"><div id=portraitbg style="width:150px;height:120px;background:url(/fixtures/portrait.png) center/contain no-repeat"></div>${text(20)}`),
  // A black icon that is an SVG file, though its address doesn't say so (www.microsoft.com's quick links).
  '/unnamed-icon.html': () => page(`<img id=unnamed src="${B}/content/quick-link-tablet?fmt=best" style="width:160px;height:40px">${text(20)}`),
  // A white card, inside a block that is kept, whose photo and dark fade hide all of the white, with white words over them (www.microsoft.com's offers).
  '/hidden-white-card.html': () => page(`<section style="background:#0b1020;padding:40px"><div id=whitecard style="background:#fff;width:380px;height:400px;position:relative;overflow:hidden;border-radius:20px"><img src=/fixtures/photo.jpg style="display:block;width:100%;height:100%"><div id=fade style="position:absolute;inset:0;background:linear-gradient(transparent,#000 60%)"><h2 id=oncard style="color:#fff;margin:300px 20px 0">Think big, travel light</h2></div></div></section>${text(20)}`, 'body{margin:0;padding:0}'),
  // A menu fixed to the window, in white over a film, that turns into dark words on white once the page is scrolled (zoom.us), and back.
  '/scrolled-menu.html': () => page(`<header id=scrollbar1><svg id=menumark width=24 height=24 viewBox="0 0 24 24"><path d="M3 18h18v-2H3v2zm0-5h18v-2H3v2zm0-7v2h18V6H3z"/></svg><a id=inmenu>Products and solutions</a><div id=menustrip>Sale</div></header><video style="display:block;width:100%;height:600px;background:#123"></video><div style="height:1800px;padding:24px">${text(20)}</div><script>addEventListener('scroll', () => document.body.classList.toggle('scrolled', scrollY > 300))</script>`,
    'body{margin:0;padding:0}header{position:fixed;top:0;left:0;right:0;height:70px;z-index:9;color:#fff;display:flex;align-items:center;gap:20px;padding:0 20px}header svg{fill:#fff}.scrolled header{background:#fff;color:#00053d}.scrolled header svg{fill:#00053d}#menustrip{width:200px;height:40px}.scrolled #menustrip{background:#101040;color:#fff}'),
  // A photo that fades into the mid-tone colour of its card, where dark words lie (play.google.com's events).
  '/fades-to-pink.html': () => page(`<div id=pinkcard style="position:relative;width:500px;height:370px;background:#efb2a3"><div style="position:absolute;inset:0 0 90px"><img src=/fixtures/photo.jpg style="display:block;width:100%;height:280px"><div style="position:absolute;inset:0;background:linear-gradient(transparent 44%,#efb2a3 80%)"></div><div style="position:absolute;left:0;right:0;bottom:0;padding:0 24px;height:60px;color:#202124"><h3 id=onpink style="margin:20px 0 0">Christmas hunt is on! Cook and feast together</h3></div></div></div>${text(20)}`),
  // A section whose ::before draws a gradient, black at the top and white at the foot, and that holds a layer fixed to the window (zoom.us).
  '/held-hero.html': () => page(`<section id=heldhero style="position:relative;height:600px;color:#fff;padding:60px"><h1 id=onheld>Find out what is possible when work connects</h1><div style="position:fixed;inset:0;z-index:90;pointer-events:none"><i style="position:absolute;right:20px;bottom:20px;width:60px;height:60px;border-radius:50%;background:#48f"></i></div></section>${text(20)}`, 'body{margin:0;padding:0}#heldhero::before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(#00031d,#0a2a8a 45%,#c7c5fd 90%,#fff)}'),
  // An opening section kept dark, with a picture behind it that reaches far below it, and dark words there (zoom.us).
  '/cut-off-picture.html': () => page(`<section id=cuthero style="position:relative;height:300px;color:#fff;padding:40px 60px"><div style="position:absolute;top:0;left:0;right:0;z-index:-1"><img src=/fixtures/photo-light.jpg style="display:block;width:100%;height:900px"></div><h1>Find out what is possible</h1></section><div style="padding:60px;height:200px;color:#111"><h2 id=undercut style="margin:0">4.5 out of 5 stars</h2></div>${text(20)}`, 'body{margin:0;padding:0}#cuthero::before{content:"";position:absolute;inset:0;z-index:-1;background:#0b1440}'),
  // A card in a mid-tone colour, filled by a photo, with words on glass that blurs it (apps.apple.com).
  '/glass-card.html': () => page(`<div id=glasscard style="position:relative;width:600px;height:480px;background:#c39bc4;overflow:hidden;border-radius:16px"><img src=/fixtures/photo-light.jpg style="display:block;width:100%;height:100%"><div id=glassover style="position:absolute;inset:0"><div style="position:absolute;left:0;right:0;bottom:0;height:200px"><div style="position:absolute;inset:0;background:rgba(0,0,0,.18);backdrop-filter:blur(34px)"></div><p id=onglass style="position:relative;color:#fff;margin:80px 20px">Sell stacks of popular books</p></div></div></div>${text(20)}`),
  // A strong colour over the whole window, shown at 8% (Facebook's sign-up page), in front of the page's words.
  '/tinted-window.html': () => page(`<div style="position:relative;background:#fff"><div id=tinted style="position:relative;padding:40px"><h1 id=ontinted>Get started with an account</h1>${text(20)}</div><div style="position:absolute;inset:0;z-index:0;pointer-events:none"><svg width="100%" height="100%" style="opacity:.08"><foreignObject width="100%" height="100%"><div id=tint style="position:fixed;inset:0;background:linear-gradient(155deg,rgba(37,212,102,0) 65%,#25d466 95%),linear-gradient(45deg,#0065e0,#0f8bff)"></div></foreignObject></svg></div></div>`, 'body{padding:0}'),
  // Menus that stick to the top, with a film or a photo passing behind them, on a white ground that the browser doesn't name:
  // drawn by an ::after (shopify.com), or a layer that the pointer passes through (meta.com). The third has none.
  '/quiet-ground.html': (q) => page(`<header style="position:sticky;top:0;height:72px;z-index:50;padding:0 40px;line-height:72px" class="${q}">${q === 'layer' ? '<div style="position:absolute;inset:0;z-index:-1;pointer-events:none;background:rgba(255,255,255,.8);backdrop-filter:blur(20px)"></div>' : ''}<nav id=quietnav style="position:relative;z-index:20"><b id=onquiet>Log in and start</b></nav></header><h1>A page with a film</h1>${text(40)}${q === 'layer' ? '<img src=/fixtures/photo.jpg style="display:block;width:100%;height:600px;object-fit:cover">' : '<video poster=/fixtures/bright.jpg style="display:block;width:100%;height:600px;object-fit:cover"></video>'}<h2>Below it</h2>${text(260)}<script>addEventListener('scroll', () => document.querySelector('header').classList.toggle('scrolled', scrollY > 100));</script>`, 'body{padding:0}.scrolled b{font-size:17px}.after::after{content:"";position:absolute;inset:0;background:#fff;z-index:0;pointer-events:none}'),
  // A white pill behind a few dark words, in a block that is kept dark (discord.com's blog).
  '/white-pill.html': () => page(`<section id=pillblock style="position:relative;background:#000;color:#fff;padding:60px;height:400px"><h1>White words on black</h1><div style="position:relative;z-index:5;width:380px;height:64px;line-height:64px;color:#000"><span id=onpill style="margin-left:24px">Featured</span> <svg id=pillmark width=24 height=24 viewBox="0 0 24 24" fill=none><path d="M4 8L12 16L20 8" stroke="#000" stroke-width=3 /></svg><div id=pill style="position:absolute;inset:0;z-index:-1;background:#fff;border-radius:12px"></div></div></section>${text(20)}`, 'body{padding:0}'),
  // A dark photo that a ::before draws along the top of a page many windows high (sports.yahoo.com).
  '/top-photo.html': () => page(`<div id=topphoto><h1 id=ontop style="position:relative;z-index:2;color:#fff;margin:0;padding:60px 40px">White words on the photo</h1><div style="position:relative;z-index:2;background:#fff;margin:0 40px;padding:20px">${text(20)}</div><div style="position:relative;z-index:2;margin-top:700px;padding:0 40px"><h2 id=belowphoto>Dark words further down</h2>${text(150)}</div></div>`, 'body{padding:0}#topphoto{position:relative;background:#eef2fb;min-height:3600px}#topphoto::before{content:"";position:absolute;left:0;top:0;width:100%;height:700px;z-index:1;background:url(/fixtures/sunset.jpg) 50% 0/cover no-repeat}'),
  // A dark colour over the left half of a block only, a gradient with a straight cut, and dark words on the other half, where
  // nothing is drawn (www.surveymonkey.com). In the second one a light photo lies under those words.
  '/half-gradient.html': () => page(`<section id=halfblock style="position:relative;display:flex;height:330px;background:linear-gradient(to right,#0f2e21 50%,transparent 50%);color:#1e2124"><div style="width:50%;color:#fff"><h2 id=onhalf style="margin:60px 40px">Survey best practices</h2></div><div style="width:50%"><p id=besidehalf style="margin:60px 40px">Learn how to create surveys and collect responses</p></div></section><section id=halfphoto style="position:relative;height:330px;margin-top:20px;background:linear-gradient(90deg,#0f2e21 50%,transparent 50%);color:#1e2124"><img src=/fixtures/photo-light.jpg style="position:absolute;left:50%;top:0;width:50%;height:330px"><h2 style="position:relative;margin:0;padding:60px 40px;color:#fff">White words</h2><p id=halfonphoto style="position:absolute;left:56%;top:110px;margin:0;font-size:22px;font-weight:700">Dark words on the light photo</p></section>${text(20)}`, 'body{padding:0}'),
  // A picture drawn as the background of a layer, behind a headline and a dark strip that come after it (www.hulu.com's wall of
  // posters). One can see through it to the block's own dark colour, which comes from a style sheet that arrives a little later.
  '/strip-on-picture.html': () => page(`<section id=wallblock style="position:relative;height:520px;color:#fff"><div><div id=wall style="position:absolute;inset:0;background:url(/fixtures/pattern-see-through.png)"></div></div><div style="position:relative;z-index:0;height:380px;padding:60px;box-sizing:border-box;text-align:center"><h1 id=onwall>Entertainment for every day</h1></div><div style="height:140px;background:linear-gradient(318deg,#0f495c,#0d3640 50%,#081420);padding:30px;box-sizing:border-box"><b id=onstrip>Save 38% per month</b></div></section>${text(20)}<script>setTimeout(() => { const s = document.createElement('style'); s.textContent = '#wallblock{background:linear-gradient(135deg,#231437,#2c385e 50%,#1f4e4b)}'; document.head.append(s); }, 1500)</script>`, 'body{padding:0}'),
  // A light picture fixed to the window behind a page many windows high (www.usps.com/250/): it comes along as the page is scrolled.
  '/fixed-picture.html': () => page(`<img src=/fixtures/photo-light.jpg style="position:fixed;left:0;top:0;width:100%;height:100vh;object-fit:cover;z-index:-1"><h1 id=onfixed>At the top of the page</h1><div style="height:2200px"></div><h2 id=laterfixed>Further down the page</h2><div style="height:900px"></div>`, 'body{background:none;color:#000}'),
  // A black button that isn't there until the page is scrolled, shown by an attribute nobody watches (www.microsoft.com's "Back to top").
  '/later-button.html': () => page(`<div id=totop style="position:fixed;right:20px;bottom:20px"><b id=topbutton style="display:block;background:#000;color:#fff;padding:12px 30px">Back to top</b></div>${text(20)}<script>setTimeout(() => { document.getElementById('totop').setAttribute('visible', ''); document.body.append(document.createElement('i')); }, 8000)</script>`, '#totop:not([visible]){display:none}'),
};
const serverA = http.createServer((req, res) => {
  const [path, q = ''] = req.url.split('?');
  // (The bright picture as a photo of a real size, with padding after its end.)
  if (path === '/big-photo.jpg') { res.writeHead(200, { 'content-type': 'image/jpeg' }); return res.end(Buffer.concat([fixture('bright.jpg'), Buffer.alloc(600 * 1024)])); }
  if (path.startsWith('/moved/')) { res.writeHead(302, { location: path.replace('/moved/', '/fixtures/') }); return res.end(); }
  if (/^\/(cover|inked)\.svg$/.test(path)) { res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="320" height="150"><image width="320" height="150" preserveAspectRatio="none" xlink:href="data:image/${path === '/cover.svg' ? 'jpeg' : 'png'};base64,${fixture(path === '/cover.svg' ? 'photo.jpg' : 'logo-ink.png').toString('base64')}"/></svg>`); }
  if (/^\/heav(y|iest)\.svg$/.test(path)) { res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end(SVGS['/hills.svg'].replace('</svg>', `<!-- ${'x'.repeat(path === '/heavy.svg' ? 520000 : 1500000)} --></svg>`)); }
  if (SVGS[path]) { res.writeHead(200, { 'content-type': 'image/svg+xml' }); return res.end(SVGS[path]); }
  if (path === '/big.gif') { const body = bigGif(); res.writeHead(200, { 'content-type': 'image/gif', 'content-length': body.length }); return res.end(body); }
  if (path.startsWith('/fixtures/') && existsSync(join(here, path.slice(1)))) { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(readFileSync(join(here, path.slice(1)))); }
  if (!PAGES[path]) { res.writeHead(404); return res.end('no such page'); }
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); res.end(PAGES[path](q));
});
const serverB = http.createServer((req, res) => {
  const path = req.url.split('?')[0];
  seen.push({ url: req.url, method: req.method, headers: req.headers });
  const fromPage = req.headers['sec-fetch-dest'] === 'image';
  const send = (type, body) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'set-cookie': 'visited=yes; Path=/' }); res.end(body); };
  if (path === '/redirect-same.png') { res.writeHead(302, { location: `${B}/logo-ink.png?after-redirect` }); return res.end(); }
  if (path === '/led-cover') { res.writeHead(302, { location: `${B}/photo.jpg?after-redirect` }); return res.end(); }
  if (path === '/redirect-other.png') { res.writeHead(302, { location: `${B.replace('127.0.0.1', 'localhost')}/logo-ink.png?after-redirect` }); return res.end(); }
  if (path === '/endless.png') { // 1 MB at a time, up to 400 MB
    res.writeHead(200, { 'content-type': 'image/png', 'cache-control': 'no-store' });
    endless.open++; if (!fromPage) endless.extensionRequests++;
    const chunk = Buffer.alloc(1 << 20, 7); let n = 0;
    const pump = () => { while (n < 400) { n++; endless[fromPage ? 'byPage' : 'byExtension'] += chunk.length; if (!res.write(chunk)) return res.once('drain', pump); } res.end(); };
    res.on('close', () => { endless.open--; });
    return pump();
  }
  if (path.startsWith('/device/')) return send('image/png', fixture('logo-ink.png'));
  if (path === '/content/quick-link-tablet') return send('image/svg+xml', SVGS['/black-name.svg']);
  // A picture whose server doesn't say what it is.
  if (path.startsWith('/unlabelled/')) return send('application/octet-stream', fixture(path.slice(12)));
  if (path === '/slow.png') return; // a picture that never comes, so the page never finishes loading
  const name = path.slice(1);
  if (existsSync(join(here, 'fixtures', name))) return send(name.endsWith('.jpg') ? 'image/jpeg' : 'image/png', fixture(name));
  res.writeHead(404); res.end('no such picture');
});
await new Promise((r) => serverA.listen(0, '127.0.0.1', r)); await new Promise((r) => serverB.listen(0, '0.0.0.0', r));
A = `http://127.0.0.1:${serverA.address().port}`; B = `http://127.0.0.1:${serverB.address().port}`;
const byExtension = (from, part) => seen.slice(from).filter((r) => r.method === 'GET' && r.headers['sec-fetch-dest'] !== 'image' && r.url.includes(part));

// ---------------------------------------------------------------- 1. address rules (no browser needed)
{
  const src = readFileSync(join(ext, 'background.js'), 'utf8');
  const region = /\/\/ #region image-address[^\n]*\n([\s\S]*?)\/\/ #endregion/.exec(src)[1];
  const { safeImageUrl } = new Function(region + '\nreturn { safeImageUrl, isLocalHost };')();
  const PUBLIC = 'https://news.example.com/story';
  const cases = [ // [picture address, page address, expected answer (null = refused)]
    ['https://cdn.example.com/logo.png', PUBLIC, 'https://cdn.example.com/logo.png'],
    ['http://cdn.example.com/logo.png', PUBLIC, 'https://cdn.example.com/logo.png'], // upgraded as the browser does
    ['http://cdn.example.com/logo.png', 'http://plain.example.com/', 'http://cdn.example.com/logo.png'],
    ['http://192.168.1.1/reboot.png', PUBLIC, null], ['http://10.0.0.5/a.png', PUBLIC, null], ['http://172.16.0.9/a.png', PUBLIC, null],
    ['http://172.32.0.9/a.png', 'http://plain.example.com/', 'http://172.32.0.9/a.png'], // 172.32 is public
    ['http://127.0.0.1:8080/a.png', PUBLIC, null], ['http://2130706433/a.png', PUBLIC, null], ['http://0x7f.1/a.png', PUBLIC, null],
    ['http://0.0.0.0/a.png', PUBLIC, null], ['http://169.254.169.254/latest/meta-data', PUBLIC, null], ['http://100.64.1.1/a.png', PUBLIC, null],
    ['http://[::1]/a.png', PUBLIC, null], ['http://[fd12:3456::1]/a.png', PUBLIC, null], ['http://[fe80::1]/a.png', PUBLIC, null], ['http://[::ffff:127.0.0.1]/a.png', PUBLIC, null],
    ['http://localhost:3000/a.png', PUBLIC, null], ['http://printer/a.png', PUBLIC, null], ['http://nas.local/a.png', PUBLIC, null],
    ['http://wiki.corp/a.png', PUBLIC, null], ['http://router.home.arpa/a.png', PUBLIC, null], ['http://LOCALHOST./a.png', PUBLIC, null],
    ['http://localhost:3000/a.png', 'http://localhost:3000/app', 'http://localhost:3000/a.png'], // a local page may show its own pictures
    ['http://192.168.1.1/logo.png', 'http://192.168.1.1/index.html', 'http://192.168.1.1/logo.png'], ['http://192.168.1.2/logo.png', 'http://192.168.1.1/index.html', null],
    ['https://user:pw@cdn.example.com/a.png', PUBLIC, null], ['file:///etc/passwd', PUBLIC, null], ['chrome-extension://abc/x.png', PUBLIC, null],
    ['blob:https://news.example.com/123', PUBLIC, null], ['javascript:alert(1)', PUBLIC, null],
    ['data:image/png;base64,AAAA', PUBLIC, 'data:image/png;base64,AAAA'], ['data:text/html,<script>1</script>', PUBLIC, null],
    ['not a url', PUBLIC, null], [undefined, PUBLIC, null], ['https://cdn.example.com/a.png', undefined, null],
    ['https://[2606:4700::1111]/a.png', PUBLIC, 'https://[2606:4700::1111]/a.png'], ['https://8.8.8.8/a.png', PUBLIC, 'https://8.8.8.8/a.png'],
  ];
  const wrong = cases.filter(([img, pg, want]) => safeImageUrl(img, pg) !== want);
  check('addresses', `${cases.length} rules for which picture addresses may be fetched`, !wrong.length, wrong.map((c) => String(c[0])).join(', '));
}

// ---------------------------------------------------------------- browser with the extension
const launch = (profile, extra = []) => chromium.launchPersistentContext(profile, {
  headless: true, channel: 'chromium', viewport: { width: 1280, height: 800 },
  args: [`--disable-extensions-except=${ext}`, `--load-extension=${ext}`, '--no-proxy-server', `--host-resolver-rules=MAP public-site.test 127.0.0.1`, ...extra],
});
let ctx = await launch(mkdtempSync(join(tmpdir(), 'nr-check-')));
const sw = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
const tab = await ctx.newPage();
const errors = []; tab.on('pageerror', (e) => errors.push(String(e)));
const on = () => tab.evaluate(() => document.documentElement.hasAttribute('data-nightread'));
const stored = () => sw.evaluate(() => chrome.storage.local.get(null));
const toggleSite = () => sw.evaluate(async () => { const [t] = await chrome.tabs.query({ active: true, lastFocusedWindow: true }); await chrome.tabs.sendMessage(t.id, { type: 'toggle-site' }); });
const fix = (id) => tab.evaluate((id) => document.getElementById(id).getAttribute('data-nightread-fix'), id);
// How bright a spot just inside an element's top left corner really is on screen, from 0 (black)
// to 1 (white): a screenshot of 8 by 8 pixels, read back in the page.
const shade = async (id) => {
  const box = await tab.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { x: r.left + 12, y: r.top + 12, width: 8, height: 8 }; }, id);
  const png = (await tab.screenshot({ clip: box })).toString('base64');
  return tab.evaluate(async (png) => {
    const bitmap = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob());
    const c = new OffscreenCanvas(bitmap.width, bitmap.height).getContext('2d'); c.drawImage(bitmap, 0, 0);
    const d = c.getImageData(0, 0, bitmap.width, bitmap.height).data; let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += (0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2]) / 255;
    return sum / (d.length / 4);
  }, png);
};

// ---------------------------------------------------------------- 2. everyday behaviour
await tab.goto(A + '/light.html?first'); await sleep(3000);
check('behaviour', 'a light page goes dark', await on());
check('behaviour', 'a dark header stays dark', await fix('darkhdr') === 'flip', await fix('darkhdr'));
check('behaviour', 'a black logo on a clear background is kept visible', await fix('logo') === 'ink', await fix('logo'));
const photoFilter = await tab.evaluate(() => getComputedStyle(document.getElementById('photo')).filter);
check('behaviour', 'a photo is turned back the right way round', photoFilter.includes('contrast(1.282)'), photoFilter.slice(0, 50));
await toggleSite(); await sleep(800);
check('behaviour', 'off for this site: the page returns to normal', !(await on()));
check('behaviour', 'off for this site: remembered', JSON.stringify((await stored()).disabledSites) === '["127.0.0.1"]', JSON.stringify((await stored()).disabledSites));
await tab.reload(); await sleep(2000);
check('behaviour', 'still off for this site after a reload', !(await on()));
await toggleSite(); await sleep(800);
check('behaviour', 'back on for this site', (await on()) && (await stored()).disabledSites.length === 0);
await sw.evaluate(() => chrome.storage.local.set({ enabled: false })); await sleep(800);
check('behaviour', 'toolbar switch off: the page returns to normal', !(await on()));
await sw.evaluate(() => chrome.storage.local.set({ enabled: true })); await sleep(800);
check('behaviour', 'toolbar switch on: the page is dark again', await on());
await tab.goto(A + '/dark.html'); await sleep(2500);
check('behaviour', 'a page that is already dark is left alone', !(await on()));
check('behaviour', 'the already-dark page is remembered', (await stored()).darkSites?.['127.0.0.1'] === true);
await sw.evaluate((m) => chrome.storage.local.set({ darkSites: m }), Object.fromEntries(Array.from({ length: 600 }, (_, i) => [`site${i}.example`, true])));
await tab.goto(A.replace('127.0.0.1', 'localhost') + '/dark.html'); await sleep(2500);
const kept = Object.keys((await stored()).darkSites).length;
check('behaviour', 'the remembered list is capped at 500 sites', kept <= 500, `${kept} kept`);
await sw.evaluate(() => chrome.storage.local.set({ darkSites: {} }));

// ---------------------------------------------------------------- 3. what ends up on top, and what goes dark
await tab.goto(A + '/menu.html'); await sleep(2500);
check('pages', 'an open menu stays on top of the page below it', await tab.evaluate(() => document.elementFromPoint(60, 150).id) === 'menu');
await tab.goto(A + '/hero.html?photo-light.jpg'); await sleep(3000);
check('pages', 'a headline laid over a photo stays on top of it', await tab.evaluate(() => { const r = document.getElementById('head').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).id; }) === 'head');
check('pages', 'that headline keeps the colours it was designed with', await fix('content') === 'flip', await fix('content'));
await tab.goto(A + '/hero.html?backdrop-soft.jpg'); await sleep(4000);
check('pages', 'a pale, featureless backdrop picture goes dark with the page', await fix('pic') === 'plain', await fix('pic'));
check('pages', 'the text over that backdrop turns light with the page', await fix('content') === null, await fix('content'));
await tab.goto(A + '/pattern.html'); await sleep(3500);
check('pages', 'a dark band with a faint pattern over it stays dark', await fix('ondark') === 'flip', await fix('ondark'));
check('pages', 'a light band with the same pattern goes dark with the page', await fix('onlight') === null, await fix('onlight'));
check('pages', 'a white icon button inside that dark band is darkened to match', await fix('iconbutton') === 'flip', await fix('iconbutton'));
await tab.goto(A + '/icon-strip.html'); await sleep(3500);
check('pages', 'an icon drawn through a mask is not taken for a dark block', await fix('strip') === null && await fix('maskicon') === null, `${await fix('strip')}, ${await fix('maskicon')}`);
check('pages', 'nor is an icon cut from a wide strip and seen through a small window', await fix('plainstrip') === null, await fix('plainstrip'));
check('pages', 'the title and menus beside such icons turn light with the page', await fix('title') === null && await fix('menus') === null, `${await fix('title')}, ${await fix('menus')}`);
await tab.goto(A + '/dark-base.html'); await sleep(3500);
const base = { page: await shade('pagebg'), card: await shade('card') };
check('pages', 'a dark page with a light card keeps its dark background', base.page < 0.3, `brightness ${base.page.toFixed(2)}`);
check('pages', 'and the light card on it goes dark', base.card < 0.3, `brightness ${base.card.toFixed(2)}`);
await tab.goto(A + '/dims.html'); await sleep(3500);
const dimmed = await shade('dimmer');
check('pages', 'dimming drawn by ::before does not turn into a white haze', dimmed < 0.3, `brightness ${dimmed.toFixed(2)}`);
await tab.goto(A + '/popup-layers.html'); await sleep(3500);
const layer = await shade('abs');
check('pages', 'a dimming layer that holds its popup does not turn into a white haze', layer < 0.3, `brightness ${layer.toFixed(2)}`);
await tab.goto(A + '/shell.html'); await sleep(3500);
const shell = await shade('inner');
check('pages', 'a light pop-up that forbids filters on itself goes dark too', shell < 0.3, `brightness ${shell.toFixed(2)}`);
await tab.goto(A + '/light-over-purple.html'); await sleep(3500);
check('pages', 'a light page over a strong page colour goes dark', await tab.evaluate(() => document.documentElement.hasAttribute('data-nightread')));
await tab.goto(A + '/anchored.html'); await sleep(3500);
check('pages', 'a child placed from an outer block stays where it was', await tab.evaluate(() => Math.abs(document.getElementById('foot').getBoundingClientRect().bottom - document.querySelector('section').getBoundingClientRect().bottom) < 2));
await tab.goto(A + '/bright-photo.html'); await sleep(3500);
check('pages', 'a huge white picture is dimmed, an ordinary one is not', await tab.evaluate(() => document.getElementById('glare').dataset.nightreadDim === 'undo' && !document.getElementById('mild').dataset.nightreadDim));
await tab.goto(A + '/drawing.html'); await sleep(3500);
check('pages', 'light text over a large blue drawing is kept, with the drawing', (await fix('onwave')) === 'flip' && (await fix('wave')) === 'flip');
await tab.goto(A + '/mail-theme.html'); await sleep(4000);
for (const [id, what] of [['textInbox', 'menu names'], ['iconInbox', 'picture icons'], ['maskInbox', 'cut-out icons'], ['iconSent', 'the icon of the selected row'], ['textSent', 'the name of the selected row'], ['find', 'what is typed in the search box']])
  check('mail', `over a photo theme, ${what} stay light`, await tab.evaluate((i) => { let n = 0; for (let a = document.getElementById(i); a; a = a.parentElement) if (a.dataset.nightreadFix === 'flip') n++; return n % 2 === 1; }, id));
check('mail', 'over a photo theme, drawn icons stay light', await tab.evaluate(() => { let n = 0; for (let a = document.querySelector('#menuicon svg'); a; a = a.parentElement) if (a.dataset.nightreadFix === 'flip') n++; return n % 2 === 1; }));
await tab.goto(A + '/body-photo.html'); await sleep(3500);
check('pages', 'a photo painted by <body> never shows as a negative', await tab.evaluate(() => getComputedStyle(document.body).backgroundImage === 'none' && document.getElementById('onbody').dataset.nightreadFix === 'flip'));
await tab.goto(A + '/solid-wrap.html'); await sleep(3500);
check('pages', 'a solid coloured wrapper is a block, not a dimming layer', (await fix('wrap')) === 'flip' && (await fix('onwrap')) !== null);
await tab.goto(A + '/shielded.html'); await sleep(3500);
check('pages', 'text on a solid band over a picture turns light with the band', (await fix('foot2')) !== 'flip');
await tab.goto(A + '/text-first.html'); await sleep(3500);
check('pages', 'a headline that comes before its picture stays in front of it', await tab.evaluate(() => { const r = document.getElementById('first').getBoundingClientRect(); return document.elementFromPoint(r.left + 20, r.top + 20)?.id === 'first'; }));
await tab.goto(A + '/dark-cookies.html'); await sleep(3500);
check('pages', 'a dark page with a white cookie bar is left alone', await tab.evaluate(() => !document.documentElement.hasAttribute('data-nightread')));
await tab.goto(A + '/dark-veiled.html'); await sleep(3500);
check('pages', 'a dark page with a bright picture blurred across the window, under a black see-through layer, is left alone', await tab.evaluate(() => !document.documentElement.hasAttribute('data-nightread')));
await tab.goto(A + '/nested.html'); await sleep(3500);
{
  const at = await tab.evaluate(() => { const b = document.getElementById('nred').getBoundingClientRect(), c = document.getElementById('ncard').getBoundingClientRect(); return [b.left + 8, b.top + 8, c.left + 8, c.top + 8]; });
  const [red, card] = await Promise.all([[at[0], at[1]], [at[2], at[3]]].map(async ([x, y]) => {
    const png = (await tab.screenshot({ clip: { x, y, width: 1, height: 1 } })).toString('base64');
    return tab.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = new OffscreenCanvas(1, 1).getContext('2d'); c.drawImage(i, 0, 0); return [...c.getImageData(0, 0, 1, 1).data]; }, png);
  }));
  check('pages', 'a red button two blocks deep is still red', red[0] - red[2] > 20 && red[0] - card[0] > 30, `${red} on ${card}`);
}
await tab.goto(A + '/school.html'); await sleep(5000);
check('pages', 'a sign-in on a bright picture goes dark and keeps its light words', await tab.evaluate(() => document.documentElement.hasAttribute('data-nightread') && document.getElementById('school').dataset.nightreadFix === 'flip'));
await tab.goto(A + '/school-photo.html'); await sleep(5000);
check('pages', 'and so does one whose picture is a large photo', await tab.evaluate(() => document.documentElement.hasAttribute('data-nightread') && document.getElementById('school2').dataset.nightreadFix === 'flip'));
await tab.goto(A + '/floating-label.html'); await sleep(3500);
check('pages', 'a photo holding a floating field label is kept as it is', (await fix('lhero')) === 'flip');
await tab.goto(A + '/muted-dark.html'); await sleep(3500);
check('pages', 'a black page with muted lettering counts as dark', await tab.evaluate(() => !document.documentElement.hasAttribute('data-nightread')));
await tab.goto(A + '/logo-card.html'); await sleep(3500);
check('pages', 'a white sign-in card with a logo on it goes dark', await tab.evaluate(() => document.documentElement.hasAttribute('data-nightread')));
await tab.goto(A + '/grey-ground.html'); await sleep(3500);
check('pages', 'a large light grey under a lighter layer goes dark', (await fix('ground')) !== 'flip');
await tab.goto(A + '/far-below.html', { waitUntil: 'commit' }); await sleep(1500);
const belowBefore = await fix('below');
await tab.evaluate(() => scrollTo(0, 99999)); await sleep(900);
check('pages', 'what lies far below a page that is still loading is handled as soon as it is scrolled to', belowBefore === null && (await fix('below')) === 'flip' && (await fix('belowphoto')) === 'flip');
await tab.goto(A + '/far-below.html', { waitUntil: 'commit' }); await sleep(8500);
check('pages', 'and without scrolling once the page has settled, or has taken too long to', (await fix('below')) === 'flip' && (await fix('belowphoto')) === 'flip');
await tab.goto(A + '/far-stop.html'); await sleep(3500);
check('pages', 'a navy block that ends in a pale line stays navy', (await fix('navy')) === 'flip');
await tab.goto(A + '/unlabelled.html'); await sleep(6000);
check('pages', 'a drawing on white goes dark even if its server does not say it is a picture', await tab.evaluate(() => document.documentElement.hasAttribute('data-nightread') && document.getElementById('unl').dataset.nightreadFix !== 'flip'));
await tab.goto(A + '/band.html'); await sleep(3500);
check('pages', 'a blue band with white words inside is kept', (await fix('band')) === 'flip');
await tab.goto(A + '/white-panel.html'); await sleep(3500);
check('pages', 'a dark page that is mostly a white panel goes dark', await tab.evaluate(() => document.documentElement.hasAttribute('data-nightread')));
await tab.goto(A + '/see-through.html'); await sleep(3500);
const turns = (id) => tab.evaluate((i) => { let n = 0; for (let a = document.getElementById(i); a; a = a.parentElement) if (a.dataset.nightreadFix === 'flip') n++; return n; }, id);
check('pages', 'a label goes the same way as the see-through panel it is on', (await turns('label')) % 2 === (await turns('pane')) % 2);
check('pages', 'a see-through dark bar stays dark', (await fix('bar')) === 'flip');
await tab.goto(A + '/card-first.html'); await sleep(3500);
check('pages', 'a card that comes before a picture stays in front of it', await tab.evaluate(() => document.elementFromPoint(200, 120)?.id === 'card'));
await tab.goto(A + '/panel-photo.html'); await sleep(3500);
check('pages', 'a solid light panel over a picture goes dark', (await fix('panel')) !== 'flip');
await tab.goto(A + '/light-layer.html'); await sleep(3500);
check('pages', 'a headline on a darkened light layer turns light', await tab.evaluate(() => { let n = 0; for (let a = document.getElementById('onlayer'); a; a = a.parentElement) if (a.dataset.nightreadFix === 'flip') n++; return n % 2 === 0; }));
await tab.goto(A + '/late-photo.html'); await sleep(5000);
check('pages', 'light menu text stays light over a photo that arrives late', await tab.evaluate(() => !!document.getElementById('menu').closest('[data-nightread-fix="flip"]')));
await tab.goto(A + '/through-photo.html'); await sleep(3500);
check('pages', 'light text stays light over a picture the pointer ignores', (await fix('through')) === 'flip');
await tab.goto(A + '/faint-under-dark.html'); await sleep(3500);
check('pages', 'dark text over a faint picture turns light with the page', (await fix('onfaint')) !== 'flip');
await tab.goto(A + '/dark-text-photo.html'); await sleep(3500);
check('pages', 'dark text over a photo from elsewhere stays dark', (await fix('ontop')) === 'flip');
await tab.goto(A + '/hidden-dim.html'); await sleep(3500);
check('pages', 'a hidden dimming layer is ready before it is shown', (await fix('hid')) === 'scrim');
await tab.goto(A + '/canvas-table.html'); await sleep(3500);
const table = await shade('table');
check('pages', 'a dark block that is mostly canvas does not turn light', table < 0.3, `brightness ${table.toFixed(2)}`);
await tab.goto(A + '/empty-layer.html'); await sleep(3500);
check('pages', 'an empty dark see-through layer stays as designed', (await fix('mask')) === 'flip');
await tab.goto(A + '/pseudo-dark.html'); await sleep(3500);
const pdark = await fix('pdark');
check('pages', 'a section whose dark colour is drawn by ::after stays dark', pdark === 'flip', `treated as ${pdark}`);
await tab.goto(A + '/fixed-inside.html'); await sleep(3500);
const wrapped = await shade('onwrap');
check('pages', 'a dark wrapper holding a fixed header does not turn light', wrapped < 0.3, `brightness ${wrapped.toFixed(2)}`);
check('pages', 'and light text on it stays light', (await fix('onwrap')) === 'flip');
await tab.goto(A + '/over-photo.html'); await sleep(3500);
check('pages', 'a light menu over a photo from elsewhere in the page stays light', await tab.evaluate(() => !!document.getElementById('menu').closest('[data-nightread-fix="flip"]')));
await tab.goto(A + '/pseudo-photo.html'); await sleep(3500);
check('pages', 'a photo a section draws behind its text stays as designed', (await fix('pseudo')) === 'flip');
check('pages', 'a dark gradient sized to the full width stays dark', (await fix('sized')) === 'flip');
await tab.goto(A + '/body-picture.html'); await sleep(3500);
check('pages', 'so does light text in a faint see-through button there', (await fix('chip')) === 'flip');
check('pages', "light text on a picture behind the whole page stays light", (await fix('onpic')) === 'flip');
await tab.goto(A + '/gradient-header.html'); await sleep(3500);
const hdr = await fix('hdr'); // (the pattern itself is pale, so a brightness reading would depend on the spot)
check('pages', 'a dark gradient under a see-through pattern stays dark', hdr === 'flip', `treated as ${hdr}`);
check('pages', 'and so does a dark gradient with nothing over it', (await fix('grad')) === 'flip');
await tab.goto(A + '/dialog.html'); await sleep(3500);
const dlg = { dark: await shade('darkdlg'), light: await shade('lightdlg') };
check('pages', 'a dark pop-up dialog stays dark', dlg.dark < 0.3, `brightness ${dlg.dark.toFixed(2)}`);
check('pages', 'a light pop-up dialog goes dark with the page', dlg.light < 0.3, `brightness ${dlg.light.toFixed(2)}`);
await tab.goto(A + '/banner.html'); await sleep(3500);
check('pages', 'a banner with dark lettering beside coloured emblems turns light', await fix('darkletters') === 'ink', await fix('darkletters'));
check('pages', 'so does one that is nearly 200 pixels high (frances.oregon.gov)', await fix('tallletters') === 'ink', await fix('tallletters'));
check('pages', 'a banner with white lettering is left as designed', await fix('whiteletters') !== 'ink', await fix('whiteletters'));
await tab.goto(A + '/far-header.html?shaded'); await sleep(3500);
check('pages', 'a see-through header laid over a shaded banner from elsewhere in the page keeps its colours', await fix('farheader') === 'flip', await fix('farheader'));
await tab.goto(A + '/far-header.html?photo'); await sleep(3500);
check('pages', 'so does one laid over a plain photo', await fix('farheader') === 'flip', await fix('farheader'));
await tab.goto(A + '/far-header.html?solid'); await sleep(3500);
check('pages', 'a header with a background of its own over the same photo is judged by that background', await fix('farheader') === null, await fix('farheader'));
await tab.goto(A + '/far-header.html?pale'); await sleep(4000);
check('pages', 'over a pale backdrop picture the header turns with the page, and the picture goes dark', await fix('farheader') === null && await fix('pic') === 'plain', `${await fix('farheader')}, ${await fix('pic')}`);
await tab.goto(A + '/carousel.html'); await sleep(3000);
check('pages', 'the first slide of a carousel keeps its dark shading', await fix('s1') === 'flip' && await fix('f1') === 'flip', `${await fix('s1')}, ${await fix('f1')}`);
await sleep(6500); // the page changes slides 7.5 seconds after it loads
check('pages', 'a slide shown later keeps its dark shading too', await fix('s2') === 'flip', await fix('s2'));
check('pages', 'so does a slide that fades in later', await fix('f2') === 'flip', await fix('f2'));

await tab.goto(A + '/modern-colours.html'); await sleep(3500);
check('pages', 'a dark layer over a photo is recognised in the newer colour notation', await fix('oklayer') === 'flip', await fix('oklayer'));
check('pages', 'and so is a dark band', await fix('okband') === 'flip', await fix('okband'));
check('pages', 'a blue band with a faint tint over it stays blue', await fix('tinted') === 'flip', await fix('tinted'));
check('pages', 'a dark band with fine grid lines over it stays dark', await fix('gridded') === 'flip', await fix('gridded'));
await tab.goto(A + '/icon-rows.html'); await sleep(3500);
check('pages', 'a row of text with an icon as its background goes dark with the page, text and all', await fix('irow1') === null && await fix('iword1') === null, `${await fix('irow1')}, ${await fix('iword1')}`);
await tab.goto(A + '/frame-in-kept.html'); await sleep(6500);
const framed = [await shade('framed'), await shade('ref')];
check('pages', 'a framed photo inside a dark section is not shown as a negative', Math.abs(framed[0] - framed[1]) < 0.1, framed.map((v) => v.toFixed(2)).join(' against '));
const cdp = await ctx.newCDPSession(tab); await cdp.send('Performance.enable');
const scriptTime = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ScriptDuration').value;
const before = await scriptTime(); await sleep(2000);
const spent = await scriptTime() - before; await cdp.detach();
check('pages', 'and it is decided once, not over and over', spent < 0.1, `${spent.toFixed(2)} s of script in 2 idle seconds`);
await tab.goto(A + '/dark-loading.html'); await sleep(7000);
check('pages', 'a light page with a dark loading screen goes dark in the end', await on());
await tab.goto(A + '/carousel-3d.html'); await sleep(3500);
check('pages', 'a 3D carousel on a dark block is not hidden behind it', (await fix('frame3d')) === 'flip' && await tab.evaluate(() => getComputedStyle(document.getElementById('wheel')).clipPath === 'none'));
await tab.goto(A + '/behind-page.html'); await sleep(3500);
const booking = await shade('booking');
check('pages', 'a picture placed behind the whole page stays behind it', booking < 0.3, `brightness ${booking.toFixed(2)}`);
await tab.goto(A + '/popup-strength.html'); await sleep(3500);
const veil = await tab.evaluate(() => +(/([\d.]+)\)$/.exec(getComputedStyle(document.getElementById('veil')).backgroundColor) || [0, 1])[1]);
check('pages', 'a light dimming behind a popup stays light', await fix('veil') === 'scrim' && veil <= 0.4, `strength ${veil}, asked for 0.25`);
// The page adds a great deal at once, and a popup's dimming after it; a second one is only shown then.
await tab.goto(A + '/late-popup.html'); await sleep(8000);
const early = await tab.evaluate(() => new Promise((done) => {
  const more = document.createElement('div'); more.innerHTML = '<div><p><a>word</a> <b>word</b></p></div>'.repeat(20000); document.body.append(more);
  const veil = document.createElement('div'); veil.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:3000px;background:#000;opacity:.7'; document.body.append(veil);
  const waiting = document.getElementById('waiting'); waiting.style.display = 'block';
  requestAnimationFrame(() => requestAnimationFrame(() => done([veil, waiting].map((e) => e.getAttribute('data-nightread-fix')))));
}));
check('pages', "a popup's dimming on a busy page is dealt with at once, not when its turn comes", early.every((f) => f === 'scrim'), early.join(', '));
await tab.goto(A + '/pulled-up.html'); await sleep(3500);
const front = await tab.evaluate(() => { const r = document.getElementById('pulled').getBoundingClientRect(); return !!document.elementFromPoint(r.left + 300, r.top + 60)?.closest('#pulled'); });
check('pages', 'a card pulled up over a dark band is not hidden by it', front);
await tab.goto(A + '/body-layers.html?dims'); await sleep(3500);
const hazy = await shade('spot');
check('pages', "a popup's dimming drawn by the page itself is no white haze", hazy < 0.3, `brightness ${hazy.toFixed(2)}`);
await tab.goto(A + '/body-layers.html?backdrop'); await sleep(3500);
const drape = [await on(), await shade('spot'), await fix('oncurtain')];
check('pages', 'a dark backdrop drawn by the page itself stays dark, and light words on it light', drape[0] && drape[1] < 0.3 && drape[2] === 'flip', `${drape[0]}, brightness ${drape[1].toFixed(2)}, ${drape[2]}`);
await tab.goto(A + '/dark-art.html'); await sleep(3500);
const art = [await shade('art'), await shade('artband')];
check('pages', 'a dark drawing (an SVG file) with white words on it stays dark', art[0] < 0.3, `brightness ${art[0].toFixed(2)}`);
check('pages', 'and so does one set as a background', art[1] < 0.3, `brightness ${art[1].toFixed(2)}`);
await tab.goto(A + '/through-section.html'); await sleep(3500);
check('pages', 'light words on such a picture stay light in a section with a colour of its own', await fix('thr2') === 'flip', await fix('thr2'));
await tab.goto(A + '/top-band.html'); await sleep(3500);
check('pages', "light words on a dark band in the page's own background stay light", await fix('onband') === 'flip', await fix('onband'));
// How well words can be read: the contrast between the lightest and the darkest of what shows there.
const reads = async (id) => {
  const box = await tab.evaluate((id) => { const g = document.createRange(); g.selectNodeContents(document.getElementById(id)); const r = g.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; }, id);
  const png = (await tab.screenshot({ clip: box })).toString('base64');
  return tab.evaluate(async (png) => {
    const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode();
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, c.width, c.height).data, l = []; const f = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    for (let i = 0; i < d.length; i += 4) l.push(0.2126 * f(d[i]) + 0.7152 * f(d[i + 1]) + 0.0722 * f(d[i + 2]));
    l.sort((a, b) => a - b); return (l[Math.floor(l.length * 0.97)] + 0.05) / (l[Math.floor(l.length * 0.03)] + 0.05);
  }, png);
};
// The colour of a spot near an element's top left corner.
const spot = async (id) => {
  const box = await tab.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return { x: r.left + 12, y: r.top + 12, width: 8, height: 8 }; }, id);
  const png = (await tab.screenshot({ clip: box })).toString('base64');
  return tab.evaluate(async (png) => { const img = new Image(); img.src = 'data:image/png;base64,' + png; await img.decode(); const c = document.createElement('canvas'); c.width = c.height = 1; const x = c.getContext('2d'); x.drawImage(img, 0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data].slice(0, 3); }, png);
};
const readable = async (name, ...ids) => { const r = []; for (const id of ids) r.push(await reads(id)); check('pages', name, r.every((v) => v >= 4.5), r.map((v) => v.toFixed(1) + ':1').join(', ')); };
await tab.goto(A + '/dimmed-card.html'); await sleep(4500);
await readable('words and buttons on a card stay readable where the picture behind it is dimmed', 'cardgrey', 'cardblue');
await tab.goto(A + '/strong-colours.html'); await sleep(3500);
await readable('white words on a blue button, a gradient, and a button in a dark bar keep their contrast', 'justblue', 'ingradient', 'inbar', 'innav');
await readable('dark words on a green band, and blue ones on a yellow button, keep theirs', 'ongreen', 'yellowbutton');
await tab.goto(A + '/two-bars.html'); await sleep(3500);
await readable('a yellow bar inside a yellow bar is judged by its words', 'onyellow');
await tab.goto(A + '/words-on-dimming.html'); await sleep(3500);
await readable("white words straight on a popup's dimming stay white", 'smallprint');
await tab.goto(A + '/drawn-bar.html'); await sleep(3500);
await readable('a dark bar drawn by ::before stays dark, its white and grey words light', 'drawnwhite', 'drawngrey');
const bar = await shade('drawnbar');
check('pages', 'and the bar itself is no light strip', bar < 0.3, `brightness ${bar.toFixed(2)}`);
await tab.goto(A + '/drawn-gradient.html'); await sleep(3500);
await readable('a dark gradient drawn by ::before over a picture is no white haze', 'onshade');
await tab.goto(A + '/badges.html'); await sleep(3500);
const inFront = await tab.evaluate(() => ['badge', 'cardtitle'].map((id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(); const top = document.elementFromPoint(r.left + 12, r.top + r.height / 2); return !!top && (top === e || e.contains(top)); }));
check('pages', "a badge on a product's picture is not hidden by it", inFront[0]);
check('pages', "nor is a card's title by the picture behind the card", inFront[1]);
for (const [name, path, id] of [['a photo behind the page is covered even where the page hides html::before', 'hidden-note', null], ['a picture hidden by white at 98% counts as white', 'veiled', 'veiled'], ['a dark column drawn down the side of the page stays dark', 'side-column', 'site'], ["a popup's dimming at only 10% is no haze either", 'faint-dimming', 'faintspot']]) {
  await tab.goto(A + `/${path}.html`); await sleep(3500);
  if (!id) await tab.evaluate(() => { document.body.insertAdjacentHTML('beforeend', '<i id=bare style="position:fixed;left:600px;top:700px;width:30px;height:30px"></i>'); });
  const seen = await shade(id || 'bare');
  check('pages', name, seen < 0.15, `brightness ${seen.toFixed(2)}`);
  if (path === 'side-column') { await readable('and white words on it stay white', 'incolumn'); await tab.evaluate(() => scrollTo(0, 1000)); await sleep(600); await readable('further down the page too', 'lowcolumn'); }
}

for (const [name, path, id] of [['a dark <body> on a white <html> stays dark', 'white-html', 'corner'], ['and the white card on it goes dark', 'white-html', 'formcard'], ['a dark panel fixed to the window by ::before stays dark', 'fixed-panel', 'onpanel'], ["a popup's dimming drawn by its own shadow is no white haze", 'shadow-dimming', 'behindpopup']]) {
  await tab.goto(A + `/${path}.html`); await sleep(3500);
  const seen = await shade(id); check('pages', name, seen < 0.3, `brightness ${seen.toFixed(2)}`);
}
await tab.goto(A + '/white-html.html'); await sleep(3500);
await readable('white words on that dark <body> stay white', 'oncorner');
await tab.goto(A + '/cropped-photo.html'); await sleep(3500);
await readable('words below a photo that is cut off above them turn light', 'belowframe');
await tab.goto(A + '/beside-photo.html'); await sleep(3500);
await readable('a headline beside a photo, in a box that reaches across it, turns light', 'beside', 'besidetoo');
await tab.goto(A + '/field-label.html'); await sleep(3500);
await readable('a label lying over a field on a blue band can be read', 'fieldlabel');
for (const [name, path, wait] of [['a modal dialog inside a web component goes dark', 'shadow-dialog', 3500], ['so does one that arrives late, and gets its contents later still', 'late-dialog', 9000]]) {
await tab.goto(A + `/${path}.html`); await sleep(wait);
await tab.evaluate(() => { const r = document.querySelector('cookie-box').shadowRoot.querySelector('dialog').getBoundingClientRect(); document.body.insertAdjacentHTML('beforeend', `<i id=ondialog style="position:fixed;left:${r.left + 300}px;top:${r.top + 150}px;width:30px;height:30px"></i>`); });
const inside = await shade('ondialog');
check('pages', name, inside < 0.3, `brightness ${inside.toFixed(2)}`);
}
await tab.goto(A + '/gold-bar.html'); await sleep(3500);
const gold = await reads('ongold');
check('pages', 'dark words on a gold bar keep more of their contrast than brown would leave them', gold >= 5.5, `${gold.toFixed(1)}:1`);
await tab.goto(A + '/gold-tabs.html'); await sleep(3500);
const tabs = await reads('secondtab');
check('pages', 'so do those after a black tab on that bar', tabs >= 5.5, `${tabs.toFixed(1)}:1`);
await tab.goto(A + '/tall-photo.html'); await sleep(4000);
check('pages', 'a photo behind a page taller than the window is no negative', await fix('tall') === 'flip', String(await fix('tall')));
await readable('and the words on its white header and its navy panel can be read', 'talltitle', 'onnavy');
await tab.goto(A + '/tall-photo.html?bright.jpg'); await sleep(4000);
check('pages', 'a bright one still goes dark with the page', await fix('tall') === null, String(await fix('tall')));
await tab.goto(A + '/light-hero.html'); await sleep(4000);
const heroDim = await tab.evaluate(() => document.getElementById('lighthero').getAttribute('data-nightread-dim'));
check('pages', 'a light photo filling most of the window is taken down even if it is a big file', heroDim === 'undo', String(heroDim));
await tab.goto(A + '/glow.html'); await sleep(3500);
check('pages', 'a dark section with light glows at its edges stays dark', (await fix('glow')) === 'flip', `treated as ${await fix('glow')}`);
check('pages', 'and its headline, filled with a light gradient, stays light', (await fix('glow')) === 'flip' && (await fix('filled')) === null, `treated as ${await fix('filled')}`);
await tab.goto(A + '/glow-behind.html'); await sleep(4500);
check('pages', 'a dark gradient drawn behind light words stays dark, once its loading screen has gone', (await fix('glowbehind')) === 'flip', `treated as ${await fix('glowbehind')}`);
await tab.goto(A + '/beside-icons.html'); await sleep(4000);
check('pages', 'words beside a small icon turn light with the page', (await turns('beside1')) % 2 === 0 && (await turns('beside3')) % 2 === 0, `${await turns('beside1')} turns`);
check('pages', 'a photo hidden by a see-through light panel goes dark with it', (await fix('covered')) === null, `treated as ${await fix('covered')}`);
for (const [q, what] of [['', 'over a picture with a layer of its own over it'], ['?1', 'over a picture that is raised itself']]) {
  await tab.goto(A + '/layers.html' + q); await sleep(4000);
  check('pages', `a headline stays in front, ${what}`, await tab.evaluate(() => { const r = document.getElementById('infront').getBoundingClientRect(); return document.elementFromPoint(r.left + 40, r.top + r.height / 2)?.id === 'infront'; }));
}
await tab.goto(A + '/bar-over-bar.html'); await sleep(8000);
check('pages', 'links raised above a second bar over their own stay in front of it', await tab.evaluate(() => { const r = document.getElementById('raisedlink').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.id === 'raisedlink'; }));
check('pages', 'and their bar stays dark', (await fix('lowbar')) === 'cleared', `treated as ${await fix('lowbar')}`);
await tab.goto(A + '/calc-gradient.html'); await sleep(3500);
check('pages', 'a dark gradient not quite as tall as its block stays dark', (await fix('calc')) === 'flip', `treated as ${await fix('calc')}`);
await tab.goto(A + '/hung-shadow.html'); await sleep(3500);
const hungShade = await shade('hung');
check('pages', 'a shadow hung from an element of no height does not turn light', hungShade < 0.3, `brightness ${hungShade.toFixed(2)}`);
await tab.goto(A + '/part-picture.html'); await sleep(4000);
check('pages', 'a headline above the picture of its block turns light', (await turns('above')) % 2 === 0, `${await turns('above')} turns`);
check('pages', 'and words on that picture keep their colour', (await turns('onpart')) % 2 === 1, `${await turns('onpart')} turns`);
check('pages', "a drawing on white behind a card's words goes dark", (await fix('papercard')) === null, `treated as ${await fix('papercard')}`);
await tab.goto(A + '/pale-photo.html'); await sleep(4000);
check('pages', 'a pale photo that fills the window is dimmed', await tab.evaluate(() => document.getElementById('palephoto').getAttribute('data-nightread-dim') === 'undo'));
await tab.goto(A + '/collage.html'); await sleep(4000);
check('pages', 'a dark picture tiled behind a whole page stays dark', (await fix('collage')) === 'flip' && (await fix('collagecard')) === 'flip', `treated as ${await fix('collage')}`);
await tab.goto(A + '/leaving-picture.html'); await sleep(5500);
const overIt = (await turns('leftbehind')) % 2 === 1; await sleep(6500);
check('pages', 'dark words whose picture goes away turn light with the page', overIt && (await turns('leftbehind')) % 2 === 0, `${overIt ? '' : 'not '}kept over the picture, ${await turns('leftbehind')} turns after it`);
await tab.goto(A + '/late-panel.html'); await sleep(5500);
const before7 = (await turns('onpanel')) % 2 === 1; await sleep(6500);
check('pages', 'dark words that get a light panel behind them later turn light with it', before7 && (await turns('onpanel')) % 2 === 0, `${before7 ? '' : 'not '}kept over the picture, ${await turns('onpanel')} turns on the panel`);
check('pages', 'while words still on the picture keep their colour', (await turns('stillon')) % 2 === 1, `${await turns('stillon')} turns`);
await tab.goto(A + '/svg-hills.html'); await sleep(4500);
check('pages', 'dark hills drawn as an SVG file stay dark behind a page', (await fix('hills')) === 'flip', `treated as ${await fix('hills')}`);
check('pages', 'and as a picture in it', (await fix('hillsimg')) === 'undo', `treated as ${await fix('hillsimg')}`);
check('pages', 'a drawing in lines on white still goes dark with the page', (await fix('lineart')) === null, `treated as ${await fix('lineart')}`);
await tab.goto(A + '/svg-grid.html'); await sleep(8000);
check('pages', 'a white page with a faint grid and mostly white labels is not taken for a dark one', await on());
await tab.goto(A + '/main-dims.html'); await sleep(4000);
const mainDims = await shade('undimmed');
check('pages', "dimming drawn by ::before of a block that isn't placed does not turn into a white haze", mainDims < 0.3, `brightness ${mainDims.toFixed(2)}`);
check('pages', 'white words on a bar that is a picture stay white', (await turns('onstrip')) % 2 === 1, `${await turns('onstrip')} turns`);
await tab.goto(A + '/card-on-photo.html'); await sleep(4500);
check('pages', 'a card drawn as a white picture on a photo goes dark', (await fix('whitecard')) === 'flip', `treated as ${await fix('whitecard')}`);
const cardLogo = await tab.evaluate(() => getComputedStyle(document.getElementById('cardlogo')).filter);
check('pages', 'a black logo on a light card inside a kept block turns light', (await fix('cardlogo')) === 'ink' && cardLogo === 'none', `treated as ${await fix('cardlogo')}, filter ${cardLogo.slice(0, 30)}`);
await readable('dark words over an empty light layer on a photo turn light with it', 'onpink');
await tab.goto(A + '/veiled-photo.html'); await sleep(4000);
check('pages', 'a photo under a pale layer is dimmed', await tab.evaluate(() => document.getElementById('veiled').getAttribute('data-nightread-dim') === 'undo'));
await tab.goto(A + '/big-gif.html'); await sleep(5000);
check('pages', 'so is a light animation too big to be read whole', await tab.evaluate(() => document.getElementById('biggif').getAttribute('data-nightread-dim') === 'undo'));
await tab.goto(A + '/gradients.html'); await sleep(4000);
check('pages', 'a gradient from light to dark under white words is not turned upside down', (await fix('lighttodark')) === 'flip', `treated as ${await fix('lighttodark')}`);
check('pages', 'nor is a tinted one over a video', (await fix('tinted')) === 'flip', `treated as ${await fix('tinted')}`);
check('pages', 'a large tan panel in a dark block goes dark', (await fix('tan')) === 'flip', `treated as ${await fix('tan')}`);
await tab.goto(A + '/on-bright.html'); await sleep(4500);
const along = (id) => tab.evaluate((id) => document.getElementById(id).getAttribute('data-nightread-dim'), id);
check('pages', 'white words and light cards on a bright photo are not taken down with it', (await along('brightpic')) === 'undo' && (await along('whitemenu')) === null && (await along('cardholder')) === null, `photo ${await along('brightpic')}, menu ${await along('whitemenu')}, card ${await along('cardholder')}`);
check('pages', 'while dark links on it are', (await along('darklinks')) === 'along', `${await along('darklinks')}`);
await tab.goto(A + '/svg-panel.html'); await sleep(4000);
check('pages', 'a dark panel that is an SVG file stays dark', (await fix('svgpanel')) === 'undo', `treated as ${await fix('svgpanel')}`);
await tab.goto(A + '/corner-card.html'); await sleep(4000);
check('pages', 'a see-through dark card fixed in a corner stays dark', (await fix('cornercard')) === 'flip', `treated as ${await fix('cornercard')}`);
await readable('and the white words on it stay white', 'cornerwords');
await tab.goto(A + '/film-menu.html'); await sleep(4000);
await readable('white words of a menu over a film from another site stay white', 'filmwords');
check('pages', 'and so does a name drawn in white beside them', (await tab.evaluate(() => document.querySelector('#filmname svg').getAttribute('data-nightread-fix'))) === 'flip');
await tab.goto(A + '/screen-picture.html'); await sleep(4000);
check('pages', 'a light picture over half the window wide and nearly as high is dimmed', (await along('screenpic')) === 'undo', `${await along('screenpic')}`);
await tab.goto(A + '/adfs.html'); await sleep(4500);
check('pages', 'a light photo in a blue block that holds nothing else is dimmed', (await along('branding')) === 'undo', `block ${await fix('brandingwrap')}, photo ${await along('branding')}`);
await tab.goto(A + '/held-gradient.html'); await sleep(4000);
const heldGradient = await shade('heldgrad');
check('pages', 'a dark gradient that cannot be kept, for a header fixed to the window, is no white haze', heldGradient < 0.3, `brightness ${heldGradient.toFixed(2)}`);
await readable('and white words on it can be read', 'onheldgrad');
await tab.goto(A + '/above-card.html'); await sleep(4000);
await readable("white words on a popup's dimming, outside the card they belong to, stay white", 'abovecard');
await tab.goto(A + '/google-site.html'); await sleep(4000);
check('pages', 'white words over a photo with a white layer behind the whole page keep their colour', (await turns('onsite')) % 2 === 1, `${await turns('onsite')} turns`);
for (const [q, where] of [['page', 'page'], ['block', 'block that covers the page']]) {
  await tab.goto(A + '/card-on-dark.html?' + q); await sleep(4000);
  const carded = await shade('whitecard2');
  check('pages', `a white sign-in card on a dark ${where} goes dark`, carded < 0.3, `brightness ${carded.toFixed(2)}`);
}
await tab.goto(A + '/near-solid.html'); await sleep(4000);
check('pages', 'a strong gradient that lets a tenth through is kept, whatever else is in it', (await fix('nearsolid')) === 'flip', `treated as ${await fix('nearsolid')}`);
await tab.goto(A + '/cut-out.html'); await sleep(4000);
check('pages', 'a dark cut-out on a black page is no negative', (await fix('cutout')) === 'flip', `treated as ${await fix('cutout')}`);
await sleep(4000); // (it used to be forgotten that <body> is black, every second time the page was judged)
await readable('and white words on that page stay white, however often it is looked at', 'onblack');
await tab.goto(A + '/part-sized.html'); await sleep(4000);
await readable('dark words beside a photo that fills only part of its block turn light', 'besideshare', 'besidefit');
await readable('so do words there with a small icon of their own', 'besideicon');
await tab.goto(A + '/held-photo.html'); await sleep(4500);
const held = await shade('heldphoto');
check('pages', 'a photo that cannot be kept behind a whole page is no negative, and its dark layer no white haze', held < 0.3, `brightness ${held.toFixed(2)}`);
await readable('and white words on it can be read', 'onheld');
await tab.goto(A + '/pulled-logo.html'); await sleep(4000);
check('pages', 'a logo deep in a header stays in front of the photo pulled up under it', await tab.evaluate(() => { const r = document.getElementById('pulledlogo').getBoundingClientRect(); return document.elementFromPoint(r.left + 60, r.top + r.height / 2)?.id === 'pulledlogo'; }));
await tab.goto(A + '/inert-page.html'); await sleep(4500);
check('pages', 'words on a white button over a photo turn light with it while a popup has the page switched off', (await turns('onbutton')) % 2 === 0, `${await turns('onbutton')} turns`);
await tab.goto(A + '/masked-section.html'); await sleep(3500);
check('pages', 'a dark section with its edge cut by a mask stays dark', (await fix('masked')) === 'flip', `treated as ${await fix('masked')}`);
await tab.goto(A + '/two-tone.html'); await sleep(4000);
const halves = [await shade('lightpart'), await shade('darkpart')];
check('pages', 'a page cut into a light and a dark part is dark in both', halves.every((v) => v < 0.3), `brightness ${halves.map((v) => v.toFixed(2)).join(' and ')}`);
await readable('and white words on its dark part stay white', 'ondarkpart');
await tab.goto(A + '/two-tone-wrapper.html'); await sleep(4000);
check('pages', 'so is one cut that way by a wrapper', (await fix('cutwrapper')) === 'cleared', `treated as ${await fix('cutwrapper')}`);
await tab.goto(A + '/moving-gradient.html'); await sleep(4000);
const mover = await shade('mover');
check('pages', 'dark colours drawn larger than the page, to move across it, stay dark', mover < 0.5 && (await tab.evaluate(() => document.getElementById('mover').getAttribute('data-nightread-shade'))) === 'before after', `brightness ${mover.toFixed(2)}`);
await readable('and white words on them stay white', 'onmover');
check('pages', 'a white button that fills with black under the pointer goes dark', (await shade('filler')) < 0.3, `brightness ${(await shade('filler')).toFixed(2)}`);
await tab.goto(A + '/white-name.html'); await sleep(4500);
const names = [await shade('whitename'), await shade('whitenamebg'), await shade('blackname')];
check('pages', 'a white logo that is an SVG file stays white on a dark bar that gave up its colour', (await fix('gaveup')) === 'cleared' && names[0] > 0.7, `bar ${await fix('gaveup')}, brightness ${names[0].toFixed(2)}`);
check('pages', 'so does one set as a background', names[1] > 0.7, `brightness ${names[1].toFixed(2)}`);
check('pages', 'and a black one on the page turns light', names[2] > 0.7, `brightness ${names[2].toFixed(2)}`);
await tab.goto(A + '/faint-photo.html'); await sleep(4500);
await readable('dark words on a photo shown as a faint tint turn light', 'onfaint');
await sleep(6500);
await readable('and on one that has faded in since they can be read', 'onfading');
await tab.goto(A + '/band-behind.html'); await sleep(4000);
await readable('a card stays in front of an empty dark band that comes before it', 'bandwords');
await tab.goto(A + '/big-drawings.html'); await sleep(5000);
check('pages', 'a large drawing in a strong red, in the page itself, does not turn pink', (await fix('waves')) === 'flip', `treated as ${await fix('waves')}`);
check('pages', 'nor does a chart in full colours with its own words', (await fix('chart')) === 'flip', `treated as ${await fix('chart')}`);
check('pages', 'a name in black letters as wide as the page turns light', (await fix('widename')) === null, `treated as ${await fix('widename')}`);
check('pages', 'and a light drawing goes dark', (await fix('paledrawing')) === null, `treated as ${await fix('paledrawing')}`);
await tab.goto(A + '/light-tile.html'); await sleep(4000);
const tiled = await shade('tiled');
check('pages', 'a light texture, a small picture repeated, goes dark', tiled < 0.3, `brightness ${tiled.toFixed(2)}`);
await readable('and the words on it turn light', 'ontile');
await tab.goto(A + '/glass-cards.html'); await sleep(4500);
await readable('dark words on a see-through white card over a photo turn light with the card', 'onglass');
await tab.goto(A + '/cards-on-film.html'); await sleep(5000);
const filmCard = await shade('filmcard');
check('pages', 'large white cards over a film go dark, however many white words the page has', (await on()) && filmCard < 0.3, `brightness ${filmCard.toFixed(2)}`);
await tab.goto(A + '/beside-carousel.html'); await sleep(8500);
await readable('words beside a carousel turn light, though its next slide would reach under them', 'besidewords');
await readable('also where the carousel is set up later, once the words have been kept for that slide', 'besidelate');
check('pages', 'and the words on its slides are kept with their photos', (await turns('slide1')) % 2 === 1 && (await turns('slide2')) % 2 === 1, `${await turns('slide1')} and ${await turns('slide2')} turns`);
await tab.goto(A + '/picture-bars.html'); await sleep(4000);
const bars = [await shade('longbar'), await shade('repeatedbar')];
check('pages', 'a low dark bar drawn as a picture behind light words stays dark', bars.every((v) => v < 0.5), `brightness ${bars.map((v) => v.toFixed(2)).join(' and ')}`);
await readable('and the words on it stay light', 'onlongbar', 'onrepeatedbar');
await tab.goto(A + '/deep-popup.html'); await sleep(7000);
const atOnce = await tab.evaluate(async () => {
  document.getElementById('portal').innerHTML = '<div><div id=deep role=dialog style="position:fixed;inset:0;background-color:rgba(20,20,20,.6)"><form style="background:#fff;width:400px;margin:150px auto;padding:30px">Sign up for our news</form></div></div>';
  await null; await null;
  await new Promise(requestAnimationFrame); // (still before the browser draws it)
  return document.getElementById('deep').getAttribute('data-nightread-fix');
});
check('pages', "a popup's dimming deep in the page is ready before it is first drawn", atOnce === 'scrim', `treated as ${atOnce}`);

await tab.goto(A + '/late-dark-hero.html'); await sleep(7000);
check('pages', 'a photo and its dark layer stay as designed when the block around them is kept later', (await turns('shadedpic')) % 2 === 1 && (await turns('latehero')) === 1, `${await turns('shadedpic')} turns`);
await tab.goto(A + '/fading-photo.html'); await sleep(4500);
await readable('dark words on a photo that fades to white under them turn light with it', 'onfade');
await tab.goto(A + '/band-with-card.html'); await sleep(3500);
check('pages', 'a strong band is taken down for its white words, however many dark ones a card on it holds', await tab.evaluate(() => document.getElementById('blueband').hasAttribute('data-nightread-deep')));
await readable('and those words stay readable', 'onblueband');
await tab.goto(A + '/hanging-picture.html'); await sleep(5000);
await readable('a headline below a frame does not count as lying on the picture that frame cuts off', 'belowframe');
await tab.goto(A + '/slid-down.html'); await sleep(2500);
const overFoot = await turns('slid'); await sleep(7500);
check('pages', 'words over the foot of a photo keep their colour there', overFoot === 1, `${overFoot} turns`);
await readable('and turn light once they have moved off it, all but their top edge', 'slid');
await tab.goto(A + '/bright-in-black.html'); await sleep(4500);
check('pages', 'a bright photo inside a black block is dimmed like any other', (await tab.evaluate(() => document.getElementById('brightinside').dataset.nightreadDim)) === 'kept', `marked ${await tab.evaluate(() => document.getElementById('brightinside').dataset.nightreadDim)}`);
await tab.goto(A + '/white-name.html'); await sleep(4500);
check('pages', 'a logo that is half white, half orange stays as designed on a block that gave up its colour', await tab.evaluate(() => { const i = document.getElementById('halfname'); return getComputedStyle(i).filter.includes('invert'); }));

await tab.goto(A + '/navy-portal.html'); await sleep(7000);
check('pages', 'a dark page with a light header fixed across its top and light cards has those darkened', await on() && (await shade('portal1')) < 0.3, `on: ${await on()}, a card's brightness ${(await shade('portal1')).toFixed(2)}`);
await readable('and the words straight on that page stay light', 'navyhead');
await tab.goto(A + '/photos-in-drawings.html'); await sleep(4500);
const drawnPhotos = await tab.evaluate(() => Object.fromEntries(['drawnphoto', 'filling', 'drawnlogo', 'darkdrawn', 'drawnglare'].map((i) => [i, getComputedStyle(document.getElementById(i)).filter])));
check('pages', 'a photo inside a drawing, or filling a shape in it, is shown as designed', /^invert/.test(drawnPhotos.drawnphoto) && /^invert/.test(drawnPhotos.filling), JSON.stringify(drawnPhotos));
check('pages', 'but not a black logo there, nor one on a band that is kept already', drawnPhotos.drawnlogo === 'none' && drawnPhotos.darkdrawn === 'none', JSON.stringify(drawnPhotos));
check('pages', 'and one that is bright and large is dimmed', /^brightness/.test(drawnPhotos.drawnglare), drawnPhotos.drawnglare);

await tab.goto(A + '/svg-bar.html'); await sleep(4500);
await readable('white words stay readable on a low dark bar that is a drawing in the page', 'ondrawnbar');
await tab.goto(A + '/dark-column.html'); await sleep(4500);
check('pages', 'a dark column drawn as one line repeated down the page stays dark behind white words', (await shade('darkcolumn')) < 0.4, `brightness ${(await shade('darkcolumn')).toFixed(2)}`);
await readable('and those words stay light', 'oncolumn');
await tab.goto(A + '/cut-photo.html'); await sleep(4500);
check('pages', 'a cut-out photo set as the background of an empty block is no negative', (await turns('cutphoto')) === 1, `${await turns('cutphoto')} turns`);
await readable('and the words beside it turn light with the page', 'bycut');
await tab.goto(A + '/bullets-beside.html'); await sleep(4500);
await readable('words beside the picture of their block turn light, though each has a small picture in front', 'bullet1', 'bullet3');
await tab.goto(A + '/pale-bar.html'); await sleep(4500);
check('pages', 'a bar drawn as a pale picture goes dark', (await shade('palebar')) < 0.3, `brightness ${(await shade('palebar')).toFixed(2)}`);
await readable('and the words on it turn light', 'onpalebar');
await tab.goto(A + '/through-card.html'); await sleep(4500);
await readable('words on a card the pointer passes through go by the card, not by the photo behind it', 'onthrough', 'onthrough2');
await tab.goto(A + '/orange-bar.html'); await sleep(4500);
check('pages', 'an orange bar drawn as a picture is taken down for its white words', await tab.evaluate(() => document.getElementById('orangebar').hasAttribute('data-nightread-deep')));

await tab.goto(A + '/raised-cards.html'); await sleep(4500);
await readable("cards raised above a section's dark gradient stay above it", 'onraised');
await tab.goto(A + '/see-through-after.html'); await sleep(4500);
await readable('a dark gradient over a photo stays dark where only its opacity puts it in front', 'onafter');
await tab.goto(A + '/fixed-gradient.html'); await sleep(4500);
await readable('a menu fixed to the window on a gradient from black to nothing stays as designed', 'onfixedgradient');
check('pages', 'and so does the gradient', (await shade('fixedgradient')) < 0.4, `brightness ${(await shade('fixedgradient')).toFixed(2)}`);
await tab.goto(A + '/faint-header.html'); await sleep(4500);
check('pages', 'a faint dark header with white words over a photo is kept whole', (await turns('faintheader')) === 1 && (await turns('onfaint')) === 1, `${await turns('faintheader')} and ${await turns('onfaint')} turns`);

await tab.goto(A + '/covers.html'); await sleep(4500);
const coverMarks = await tab.evaluate(() => ['cover', 'blueword'].map((i) => document.getElementById(i).hasAttribute('data-nightread-deep')));
check('pages', 'a block that holds nothing but a picture is not taken down as if it had white words, a blue button is', !coverMarks[0] && coverMarks[1], coverMarks.join(', '));
for (const [address, how] of [['/rewritten.html', 'writes itself anew'], ['/new-root.html', 'puts another <html> in place of its own']]) {
  await tab.goto(A + address); await sleep(6000);
  const now = await tab.evaluate(() => [document.documentElement.hasAttribute('data-nightread'), document.getElementById('newhdr')?.getAttribute('data-nightread-fix')]);
  check('behaviour', `a page that ${how} goes dark as well, its dark header kept`, now[0] && now[1] === 'flip', now.join(', '));
}
await tab.goto(A + '/difference.html'); await sleep(4500);
await readable('white words that take away from a light page (mix-blend-mode) can still be read', 'ondifference');
await tab.goto(A + '/wedge.html'); await sleep(4500);
check('pages', 'a slanted dark block drawn with borders stays dark', (await shade('wedge')) < 0.4, `brightness ${(await shade('wedge')).toFixed(2)}`);
await readable('and white words on it can be read', 'onwedge');
await tab.goto(A + '/bright-words.html'); await sleep(4500);
await readable('dark words on a bright green keep their contrast, on the page and in a dark block', 'onbright', 'onbrightinside');
await tab.goto(A + '/led-on.html'); await sleep(4500);
check('pages', "a black logo is kept visible, though the address of the page's own picture leads on to another", (await fix('ledlogo')) === 'ink', `treated as ${await fix('ledlogo')}`);
check('pages', 'and a dark picture stays dark', (await shade('leddark')) < 0.4, `brightness ${(await shade('leddark')).toFixed(2)}`);
await tab.goto(A + '/heavy-svg.html'); await sleep(5000);
check('pages', 'a large dark drawing stays dark when its file is over 400 KB', (await fix('heavy')) === 'flip', `treated as ${await fix('heavy')}`);
check('pages', 'and when it is over a megabyte', (await fix('heaviest')) === 'undo', `treated as ${await fix('heaviest')}`);
await tab.goto(A + '/svg-covers.html'); await sleep(4500);
const covers = [await fix('svgcover'), await fix('svgink'), await fix('svgplain')];
check('pages', 'a cover whose SVG file holds a photo is no negative; one of black lettering, or a plain drawing, goes with the page', covers[0] === 'undo' && !covers[1] && !covers[2], covers.join(', '));
await tab.goto(A + '/fixed-page.html'); await sleep(7000);
check('pages', 'a light layer fixed to the window over a dark <html>, in a wrapper of no height, goes dark', (await on()) && (await shade('fixedpage')) < 0.3, `${await on()}, brightness ${(await shade('fixedpage')).toFixed(2)}`);
await tab.goto(A + '/after-photo.html'); await sleep(4500);
check('pages', "a photo drawn by an ::after that isn't placed, over a light colour, is no negative", (await turns('afterphoto')) === 1, `${await turns('afterphoto')} turns`);
check('pages', 'and the white words over it stay white', (await turns('onafterphoto')) === 1, `${await turns('onafterphoto')} turns`);
await tab.goto(A + '/said-to-repeat.html'); await sleep(4500);
check('pages', 'a photo said to repeat across a block that it fills by itself is no negative', (await turns('saidrepeat')) === 1, `${await turns('saidrepeat')} turns`);
await tab.goto(A + '/led-covers.html'); await sleep(4500);
check('pages', "a cover that couldn't be read is taken for a photo", (await turns('ledcover')) === 1, `${await turns('ledcover')} turns`);
await tab.goto(A + '/faint-tint.html'); await sleep(4500);
await readable('black words on a faint purple tint turn light with the page', 'ontint');
await tab.goto(A + '/blue-layer.html'); await sleep(4500);
const layerSpot = await spot('bluelayer');
check('pages', 'a blue layer over a photo keeps its colour', layerSpot[2] - layerSpot[0] > 25 && layerSpot[2] < 150, layerSpot.join(', '));
await readable('and the white words over it stay white', 'onbluelayer');
await tab.goto(A + '/before-bright.html'); await sleep(4500);
check('pages', 'a light picture drawn by ::before is dimmed', (await along('beforebright')) === 'undo', `${await along('beforebright')}`);
await readable('and the words on it can be read', 'onbeforebright');
await tab.goto(A + '/filled-drawing.html'); await sleep(4500);
check('pages', 'a large drawing with a dark background colour of its own stays dark', (await shade('filleddrawing')) < 0.4, `brightness ${(await shade('filleddrawing')).toFixed(2)}`);
await readable('and the white words over it can be read', 'onfilled');
await tab.goto(A + '/light-at-words.html'); await sleep(4500);
check('pages', 'a large gradient that is light where its dark words are goes dark', (await shade('lightatwords')) < 0.3, `brightness ${(await shade('lightatwords')).toFixed(2)}`);
await readable('and those words turn light', 'onlightpart');
await tab.goto(A + '/past-picture.html'); await sleep(4500);
await readable('words below the picture that their block was kept for turn light with the page', 'pastwords');
check('pages', 'and those on it stay as designed', (await turns('onpast')) === 1, `${await turns('onpast')} turns`);
check('pages', 'and so does a black logo beside them', (await fix('pastlogo')) === 'flip', `treated as ${await fix('pastlogo')}`);
await tab.goto(A + '/white-on-white.html'); await sleep(4500);
check('pages', 'white things photographed on white are no negative', (await fix('whitething')) === null && (await shade('whitething')) > 0.5, `treated as ${await fix('whitething')}, brightness ${(await shade('whitething')).toFixed(2)}`);
await readable('and the words over them can be read', 'onwhitething');
await tab.goto(A + '/white-ground.html'); await sleep(3500);
check('pages', "a white panel drawn as a picture, with the page's words on it, goes dark with the page", (await fix('panel')) !== 'flip' && (await shade('panel')) < 0.3, `treated as ${await fix('panel')}, brightness ${(await shade('panel')).toFixed(2)}`);
await readable('and its words can be read', 'panelwords');
await tab.goto(A + '/white-sheet.html'); await sleep(3500);
check('pages', 'a white sheet drawn as a picture behind the whole window goes dark with the page', (await fix('sheet')) !== 'flip' && (await shade('sheet')) < 0.3, `treated as ${await fix('sheet')}, brightness ${(await shade('sheet')).toFixed(2)}`);
await readable('and the words over it can be read', 'sheetwords');
await tab.goto(A + '/light-to-dark.html'); await sleep(3500); await tab.evaluate(() => scrollTo(0, 99999)); await sleep(1500);
check('pages', 'the dark end of a ground that runs from light to dark down the page stays dark', (await shade('ltdfoot')) < 0.3, `brightness ${(await shade('ltdfoot')).toFixed(2)}`);
await readable('and the light words on it can be read', 'ltdwords');
await tab.goto(A + '/pseudo-part.html'); await sleep(3500);
check('pages', 'a section is kept for the photo its ::before draws over a part of it', (await fix('pp')) === 'flip', `treated as ${await fix('pp')}`);
await readable('and the words beside that photo can be read', 'besidepseudo');
await tab.goto(A + '/soft-card.html'); await sleep(3500);
check('pages', 'a narrow card on a smooth pale picture goes dark with the page', (await fix('softcard')) !== 'flip' && (await shade('softcard')) < 0.3, `treated as ${await fix('softcard')}, brightness ${(await shade('softcard')).toFixed(2)}`);
await readable('and its words can be read', 'softwords');
await tab.goto(A + '/light-linen.html'); await sleep(3500);
check('pages', 'a light texture stretched behind the whole window goes dark with the page', (await fix('linen')) !== 'flip' && (await shade('linen')) < 0.3, `treated as ${await fix('linen')}, brightness ${(await shade('linen')).toFixed(2)}`);
await readable('and the words over it can be read', 'linenwords');
await tab.goto(A + '/wordmark.html'); await sleep(3500);
check('pages', 'a name in dark lettering three and a half times as wide as tall turns light with the page', (await fix('wm')) === 'ink', `treated as ${await fix('wm')}`);
await tab.goto(A + '/quiet-drawing.html'); await sleep(3500);
await readable('light words in front of a dark drawing that the pointer passes through stay light', 'onquiet');
await tab.goto(A + '/white-ground.html?things'); await sleep(3500);
check('pages', "white things photographed on white stay as designed under a page's words", (await fix('panel')) === 'flip', `treated as ${await fix('panel')}`);
await tab.goto(A + '/film-below.html'); await sleep(4500);
await tab.evaluate(() => scrollTo(0, 1300)); await sleep(1500);
await readable('dark words over a bright film stay dark, once scrolled to', 'onfilmbelow');
await tab.goto(A + '/white-film.html'); await sleep(6500);
await readable('dark words that the pointer passes through stay dark over a white film', 'onwhitefilm');
check('pages', 'and the white film is dimmed', (await along('whitefilm')) === 'undo', `${await along('whitefilm')}`);
await tab.goto(A + '/fading-card.html'); await sleep(4500);
await tab.evaluate(() => scrollTo(0, 1300)); await sleep(1500);
await readable('dark words where a photo has faded into the pink of its card turn light with it', 'onfading');
await tab.goto(A + '/tab-pill.html'); await sleep(4500);
await tab.evaluate(() => scrollTo(0, 1100)); await sleep(1500);
await readable('white words on a dark pill that the pointer passes through stay white, once scrolled to, and the words beside it can be read', 'chosentab', 'othertab');
await tab.goto(A + '/card-over-carousel.html'); await sleep(4500);
check('pages', 'a card laid over a dark carousel is not hidden by it', await tab.evaluate(() => { const r = document.getElementById('signincard').getBoundingClientRect(); return !!document.elementFromPoint(r.left + 100, r.top + 100)?.closest('#signincard'); }));
await tab.goto(A + '/no-filter.html'); await sleep(4500);
check('pages', "a page's own rule against filters doesn't leave a photo a negative", await tab.evaluate(() => getComputedStyle(document.getElementById('nofilter')).filter !== 'none'));
await tab.goto(A + '/film-after.html'); await sleep(4500);
check('pages', 'white words over the film of the section after them stay white, though the pointer passes through it', (await turns('onfilm')) === 1, `${await turns('onfilm')} turns`);
// (Found on 2 January 2027, when whole pages were looked at for the first time.)
await tab.goto(A + '/portrait.html'); await sleep(4500);
check('pages', 'a dark person cut out of a photo is no negative', (await fix('portrait')) !== 'ink', `treated as ${await fix('portrait')}`);
check('pages', 'nor is one set as a background', (await fix('portraitbg')) === 'flip', `treated as ${await fix('portraitbg')}`);
await tab.goto(A + '/unnamed-icon.html'); await sleep(4500);
check('pages', "a black icon whose address doesn't say that it is an SVG file turns light", (await shade('unnamed')) > 0.6, `brightness ${(await shade('unnamed')).toFixed(2)}`);
await tab.goto(A + '/hidden-white-card.html'); await sleep(4500);
check('pages', 'the dark fade over a photo stays dark, on a white card that they hide, in a block that is kept', (await turns('whitecard')) === 1, `${await turns('whitecard')} turns`);
await readable('and the white words on it stay white', 'oncard');
await tab.goto(A + '/scrolled-menu.html'); await sleep(8000);
await readable('a menu in white over a film can be read', 'inmenu');
await tab.evaluate(() => scrollTo({ top: 900, behavior: 'instant' })); await sleep(700);
await readable('and as soon as it turns into dark words on white', 'inmenu');
check('pages', 'its white goes dark, its icon turns with it, and a dark strip that appears in it stays dark', (await shade('scrollbar1')) < 0.3 && !(await fix('menumark')) && (await shade('menustrip')) < 0.3, `icon ${await fix('menumark')}, strip ${(await shade('menustrip')).toFixed(2)}`);
await tab.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await sleep(700);
await readable('and as soon as it is white over the film again', 'inmenu');
await tab.goto(A + '/later-button.html'); await sleep(10500);
check('pages', 'a black button that was hidden at first stays black when it is shown', (await shade('topbutton')) < 0.3, `brightness ${(await shade('topbutton')).toFixed(2)}`);
await tab.goto(A + '/fades-to-pink.html'); await sleep(4500);
await readable('dark words where a photo has faded into the colour of its card go with that colour', 'onpink');
await tab.goto(A + '/held-hero.html'); await sleep(4500);
check('pages', 'the gradient, dark in part, of a section that holds something fixed to the window stays as it is', (await shade('heldhero')) < 0.3, `brightness ${(await shade('heldhero')).toFixed(2)}`);
await readable('and so do the white words on it', 'onheld');
await tab.goto(A + '/cut-off-picture.html'); await sleep(5500);
await readable('dark words below a dark section whose picture was cut off at its edge can be read', 'undercut');
await tab.goto(A + '/glass-card.html'); await sleep(5500);
check('pages', 'a card whose words lie on glass that blurs its photo is kept as a whole, so the glass sees the photo', (await fix('glasscard')) === 'flip' && !(await fix('glassover')), `card ${await fix('glasscard')}, overlay ${await fix('glassover')}`);

await tab.goto(A + '/tinted-window.html'); await sleep(4500);
await readable('words can be read under a strong colour that is shown as a faint tint', 'ontinted');
for (const [q, how] of [['after', 'drawn by its ::after'], ['layer', 'a layer that the pointer passes through']]) {
  await tab.goto(A + '/quiet-ground.html?' + q); await sleep(4500);
  await tab.evaluate(() => scrollTo({ top: 420, behavior: 'instant' })); await sleep(1800);
  await readable(`the words of a menu go with its white ground (${how}) and not with what passes behind it`, 'onquiet');
}
await tab.goto(A + '/white-pill.html'); await sleep(4500);
await readable('dark words turn light on a white pill that goes dark in a dark block', 'onpill');
check('pages', 'and so does the black mark beside them', (await fix('pillmark')) === 'flip', `treated as ${await fix('pillmark')}`);
await tab.goto(A + '/top-photo.html'); await sleep(5000);
check('pages', 'a dark photo drawn by a ::before along the top of a very high block is no negative', (await shade('topphoto')) < 0.5, `brightness ${(await shade('topphoto')).toFixed(2)}`);
await readable('and the white words on it stay white', 'ontop');
await tab.evaluate(() => document.getElementById('belowphoto').scrollIntoView({ block: 'center', behavior: 'instant' })); await sleep(1200);
await readable('and the dark words below it turn light', 'belowphoto');

await tab.goto(A + '/half-gradient.html'); await sleep(4500);
await readable('dark words beside a dark colour that fills one half of their block turn light with the page', 'besidehalf');
check('pages', 'that block is kept, and the white words on its dark half stay white', (await fix('halfblock')) === 'flip' && !(await fix('onhalf')), `block ${await fix('halfblock')}, words ${await fix('onhalf')}`);
check('pages', 'and dark words there stay dark where they lie on a light photo', !(await fix('halfonphoto')), `treated as ${await fix('halfonphoto')}`);
await tab.goto(A + '/strip-on-picture.html'); await sleep(5000);
check('pages', 'a picture drawn as a background is not raised over the headline that comes after it', await tab.evaluate(() => { const r = document.getElementById('onwall').getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).id === 'onwall'; }));
await readable('and the white words on it can be read', 'onwall', 'onstrip');
await tab.goto(A + '/fixed-picture.html'); await sleep(7000); // (until the page has settled: what lies far below is looked at after that)
await readable('dark words on a light picture that is fixed to the window stay dark', 'onfixed');
await tab.evaluate(() => document.getElementById('laterfixed').scrollIntoView({ block: 'center', behavior: 'instant' })); await sleep(1500);
await readable('and so do those that are only scrolled onto it', 'laterfixed');

// ---------------------------------------------------------------- 4. what a page can make the extension do
let mark = seen.length;
await tab.goto(A + '/light.html?second'); await sleep(3500); // B has set a cookie by now
const mine = byExtension(mark, '/logo-ink.png?second');
check('safety', 'the extension asks for a logo once', mine.length === 1, `${mine.length} requests`);
check('safety', 'that request carries no cookie, no referrer and no origin', mine.length === 1 && !mine[0].headers.cookie && !mine[0].headers.referer && !mine[0].headers.origin, JSON.stringify({ cookie: mine[0]?.headers.cookie, referer: mine[0]?.headers.referer, origin: mine[0]?.headers.origin }));
check('safety', 'a plain photo is not downloaded a second time', byExtension(mark, '/photo.jpg').length === 0);
mark = seen.length;
await tab.goto(A.replace('127.0.0.1', 'public-site.test') + '/local-probe.html'); await sleep(4000);
check('safety', 'a public page cannot make it fetch from this computer', byExtension(mark, '/device/').length === 0, `${byExtension(mark, '/device/').length} requests`);
mark = seen.length;
await tab.goto(A + '/redirect.html'); await sleep(3500);
check('safety', 'redirects are not followed', byExtension(mark, 'after-redirect').length === 0 && byExtension(mark, '/redirect-').length === 2, `asked ${byExtension(mark, '/redirect-').length}, followed ${byExtension(mark, 'after-redirect').length}`);
await tab.goto(A + '/endless.html');
for (let i = 0; i < 30 && !(endless.extensionRequests && !endless.open); i++) await sleep(1000);
check('safety', 'a picture that never ends is abandoned', endless.open === 0 && endless.extensionRequests === 1 && endless.byExtension < 40 * 2 ** 20, `${endless.extensionRequests} request(s), ${Math.round(endless.byExtension / 2 ** 20)} MB handed over, still open: ${endless.open}`);
check('behaviour', 'no script errors on any test page', errors.length === 0, errors.slice(0, 2).join(' | '));
await ctx.close();

// ---------------------------------------------------------------- 5. private (Incognito) windows leave nothing behind
{
  const profile = mkdtempSync(join(tmpdir(), 'nr-check-private-'));
  const onDisk = (id, needle) => { const dir = join(profile, 'Default', 'Local Extension Settings', id); return existsSync(dir) && readdirSync(dir).some((f) => readFileSync(join(dir, f)).includes(needle)); };
  ctx = await launch(profile);
  const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker', { timeout: 15000 });
  const id = new URL(worker.url()).host;
  let p = await ctx.newPage();
  await p.goto('chrome://extensions/'); // the same switch a person flips by hand: "Allow in Incognito"
  const allowed = await p.evaluate(async (id) => { await chrome.developerPrivate.updateExtensionConfiguration({ extensionId: id, incognitoAccess: true }); return (await chrome.developerPrivate.getExtensionInfo(id)).incognitoAccess.isActive; }, id);
  await p.goto(A + '/light.html?ordinary'); await sleep(2500);
  await ctx.close();
  ctx = await launch(profile, ['--incognito']);
  p = ctx.pages()[0] || await ctx.newPage();
  await p.goto(A.replace('127.0.0.1', 'localhost') + '/dark.html'); await sleep(5000); // an already-dark page on a host not seen before
  await ctx.close(); await sleep(500);
  check('safety', 'a site visited in a private window is not written to storage', allowed && !onDisk(id, 'localhost'), allowed ? 'the host was found on disk' : 'could not switch on "Allow in Incognito"');
}

// ---------------------------------------------------------------- 6. the Safari script starts and behaves the same
if (existsSync(join(ext, 'userscript', 'night-reader.user.js'))) {
  const browser = await chromium.launch({ headless: true, args: ['--no-proxy-server'] });
  const p = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(String(e)));
  await p.addInitScript({ path: join(ext, 'userscript', 'night-reader.user.js') });
  await p.goto(A + '/light.html?safari'); await sleep(3000);
  const light = await p.evaluate(() => ({ on: document.documentElement.hasAttribute('data-nightread'), hdr: document.getElementById('darkhdr').getAttribute('data-nightread-fix') }));
  await p.goto(A + '/dark.html'); await sleep(2500);
  const dark = await p.evaluate(() => document.documentElement.hasAttribute('data-nightread'));
  check('safari script', 'run as a plain script: light page dark, dark header kept, dark page left alone, no errors', light.on && light.hdr === 'flip' && !dark && !errs.length, JSON.stringify({ ...light, darkPageTouched: dark, errors: errs.slice(0, 2) }));
  await browser.close();
}

serverA.close(); serverB.close();
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length} of ${results.length} checks pass` + (failed.length ? `. Failed: ${failed.map((r) => r.name).join('; ')}` : '') + ` (Night Reader ${JSON.parse(readFileSync(join(ext, 'manifest.json'))).version})`);
process.exit(failed.length ? 1 : 0);
