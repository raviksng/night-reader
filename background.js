// Night Reader: the toolbar button toggles dark mode everywhere;
// right-clicking it offers a per-site switch.

const ICONS = {
  on: { 16: 'icons/on-16.png', 32: 'icons/on-32.png' },
  off: { 16: 'icons/off-16.png', 32: 'icons/off-32.png' },
};
const HINT = 'click or ⌥⇧D to toggle, right-click for this site';

async function isEnabled() {
  const { enabled = true } = await chrome.storage.local.get('enabled');
  return enabled;
}

async function paintDefaultIcon() {
  const on = await isEnabled();
  chrome.action.setIcon({ path: on ? ICONS.on : ICONS.off });
  chrome.action.setTitle({ title: `Night Reader: ${on ? 'on' : 'off'} (${HINT})` });
}

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: 'toggle-site', title: 'Turn off / on for this site', contexts: ['action'] });
  });
  paintDefaultIcon();
});
chrome.runtime.onStartup.addListener(paintDefaultIcon);

chrome.action.onClicked.addListener(async () => {
  await chrome.storage.local.set({ enabled: !(await isEnabled()) });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area === 'local' && changes.enabled) paintDefaultIcon();
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'toggle-site' && tab?.id >= 0) {
    chrome.tabs.sendMessage(tab.id, { type: 'toggle-site' }).catch(() => {});
  }
});

chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id) return; // only Night Reader's own page script may ask
  if (msg?.type === 'image') {
    imageFacts(msg.url, sender.url, /^(page|svg)$/.test(msg.whole) ? msg.whole : msg.whole === true).then(reply);
    return true; // reply comes later
  }
  // An SVG file the page's script has drawn (see svgFacts there): 64 by 64 pixels.
  if (msg?.type === 'pixels') reply(Array.isArray(msg.data) && msg.data.length === 64 * 64 * 4 ? pixelFacts(msg.data) : UNKNOWN);
  if (msg?.type === 'state') showState(msg, sender);
});

// Each page reports what it's doing, so its tab shows the right icon and tooltip.
function showState(msg, sender) {
  const tabId = sender.tab?.id;
  if (tabId == null || sender.frameId !== 0) return;
  const { enabled, siteOff, nativeDark } = msg;
  const host = String(msg.host || '').slice(0, 80);
  const status = !enabled ? 'off'
    : siteOff ? `off for ${host}`
    : nativeDark ? 'on (this page is already dark, so it is left as is)'
    : 'on';
  chrome.action.setIcon({ tabId, path: enabled && !siteOff ? ICONS.on : ICONS.off }).catch(() => {});
  chrome.action.setTitle({ tabId, title: `Night Reader: ${status} (${HINT})` }).catch(() => {});
}

// Two facts about an image the page shows: is it dark ink on a clear background, like
// a black logo or icon (those read fine inverted along with the page but vanish if
// restored to black on charcoal), and how much of it is transparent (text laid over a
// transparent picture sits against the page, not the picture). Pages can't read pixels
// of images from other sites, so the check happens here; it fetches only images the
// page already shows, without cookies, and only logos or pictures with text on them.
// JPEGs can't be see-through, so normally one is recognised from its first bytes and
// not downloaded. The exception is a large picture with text laid over it: `whole` asks
// for its pixels too, to tell a soft, plain backdrop from a photo (see pixelFacts). A
// plain backdrop compresses to very little, so that download stops at MAX_PLAIN_BYTES.
// A picture that fills the window of a page with light words on it decides whether that page
// is dark at all: `whole` is then 'page', and it is read up to MAX_PAGE_BYTES.
//
// The address comes from the page, so it is not trusted. A page could name anything in
// an <img>, and this request is made with the extension's reach, not the page's:
//  - web addresses only, and none on the reader's own computer or home or office
//    network unless the page itself lives there (safeImageUrl);
//  - no redirects, which could lead to such an address after the check;
//  - at most MAX_BYTES and MAX_MS for one image, and MAX_AT_ONCE at a time, so a page
//    can't make the browser download something enormous in the background.
const UNKNOWN = { ink: false, clear: 1 };
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_PLAIN_BYTES = 200 * 1024;
const MAX_PAGE_BYTES = 3 * 1024 * 1024;
const MAX_SVG_BYTES = 1024 * 1024; // (the hills behind many schools' Aspen sign-ins take 529 KB)
const MAX_GIF_START = 1536 * 1024; // enough of an enormous animation to see its first picture
const MAX_MS = 8000;
const MAX_AT_ONCE = 6;
const MAX_WAITING = 300;
const factsByUrl = new Map();
const wholeFactsByUrl = new Map(); // answers to requests that asked for a JPEG's pixels too
const pageFactsByUrl = new Map(); // and for a big one's
function imageFacts(rawUrl, pageUrl, whole) {
  const url = safeImageUrl(rawUrl, pageUrl);
  if (!url) return Promise.resolve(UNKNOWN);
  // (An SVG file can only be drawn by a page, so it is handed back as text. The page's script remembers the answer.)
  if (whole === 'svg') return inTurn(() => measure(url, whole)).catch(() => UNKNOWN);
  const answers = whole === 'page' ? pageFactsByUrl : whole ? wholeFactsByUrl : factsByUrl;
  if (!answers.has(url)) {
    if (answers.size > 2000) answers.clear();
    // What's already known will do, unless it came from a JPEG's first bytes alone.
    const known = (whole === 'page' && wholeFactsByUrl.get(url)) || (whole ? factsByUrl.get(url) : null);
    const fresh = () => inTurn(() => measure(url, whole));
    answers.set(url, (known ? known.then((facts) => (facts.unread ? fresh() : facts)) : fresh()).catch(() => UNKNOWN));
  }
  return answers.get(url);
}

let busy = 0;
const waiting = [];
async function inTurn(job) {
  if (busy < MAX_AT_ONCE) busy++;
  else if (waiting.length < MAX_WAITING) await new Promise((go) => waiting.push(go));
  else return UNKNOWN;
  try {
    return await job();
  } finally {
    const next = waiting.shift();
    if (next) next(); // the turn passes straight on
    else busy--;
  }
}

async function measure(url, whole) {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), MAX_MS);
  try {
    // A redirect could lead anywhere, past the check above, so none is followed; the
    // picture is then simply left unmeasured.
    const res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', signal: stop.signal });
    let type = res.headers.get('content-type') || '';
    if (!res.ok) return UNKNOWN;
    const reader = res.body.getReader();
    const first = await reader.read();
    // Some servers don't say what they send (the ClassLink sign-in's pictures): the first
    // bytes do.
    if (!type || /^(application|binary)\/octet-stream/.test(type)) type = pictureType(first.value || []);
    const jpeg = /^image\/jpe?g/.test(type);
    const opaque = { ink: false, clear: 0 }; // all there is to say about a JPEG without reading it
    if (jpeg && !whole) return { ...opaque, unread: true, ...jpegSize(first.value || []) };
    const svg = whole === 'svg' && /^image\/svg\+xml/.test(type);
    // (An SVG file whose address doesn't say so: the icons of www.microsoft.com.)
    if (!whole && /^image\/svg\+xml/.test(type)) return { ...UNKNOWN, svg: true };
    if (!jpeg && !svg && !(whole !== 'svg' && /^image\/(png|webp|gif|avif)/.test(type))) return UNKNOWN;
    // A JPEG too big to be a plain backdrop is a photo: stop there.
    let most = svg ? MAX_SVG_BYTES : !jpeg ? MAX_BYTES : whole === 'page' ? MAX_PAGE_BYTES : MAX_PLAIN_BYTES;
    const tooBig = svg ? { ...UNKNOWN, big: true } : jpeg ? { ...opaque, unread: true, ...jpegSize(first.value || []) } : /^image\/gif/.test(type) ? { ...UNKNOWN, unread: true } : UNKNOWN;
    // (The start of a big animation holds its first picture: evereve.com's opening section.)
    const length = res.headers.get('content-length');
    const start = !!whole && /^image\/gif/.test(type) && (!length || +length > most);
    if (start) most = MAX_GIF_START;
    else if (+length > most) return tooBig;
    const parts = [];
    let bytes = 0;
    for (let next = first; !next.done; next = await reader.read()) {
      const { value } = next;
      if ((bytes += value.length) > most && !start) return tooBig;
      parts.push(value);
      if (bytes > most) break;
    }
    if (svg) return { svg: await new Blob(parts).text() };
    const size = 64;
    const bitmap = await createImageBitmap(new Blob(parts, { type }), { resizeWidth: size, resizeHeight: size });
    const ctx = new OffscreenCanvas(size, size).getContext('2d');
    ctx.drawImage(bitmap, 0, 0);
    bitmap.close();
    return { ...pixelFacts(ctx.getImageData(0, 0, size, size).data), ...drawnSize(new Uint8Array(await new Blob(parts).slice(0, 65536).arrayBuffer())) };
  } finally {
    clearTimeout(timer);
    stop.abort(); // ends a download that was cut short; does nothing to a finished one
  }
}

// How large a picture is by itself, as its first bytes say: a small icon beside a line of text
// isn't a photo behind it. (For a JPEG, see jpegSize.)
function drawnSize(b) {
  const type = pictureType(b);
  const at = (i, n, little) => { // n bytes from i as one number
    let v = 0;
    for (let k = 0; k < n; k++) v = v * 256 + (b[little ? i + n - 1 - k : i + k] || 0);
    return v;
  };
  if (type === 'image/jpeg') return jpegSize(b);
  if (type === 'image/png') return { w: at(16, 4), h: at(20, 4) };
  if (type === 'image/gif') return { w: at(6, 2, true), h: at(8, 2, true) };
  if (type !== 'image/webp') return {};
  const kind = String.fromCharCode(...b.slice(12, 16));
  if (kind === 'VP8X') return { w: at(24, 3, true) + 1, h: at(27, 3, true) + 1 };
  if (kind === 'VP8 ') return { w: at(26, 2, true) & 0x3fff, h: at(28, 2, true) & 0x3fff };
  if (kind === 'VP8L') return { w: (at(21, 2, true) & 0x3fff) + 1, h: ((at(22, 3, true) >> 6) & 0x3fff) + 1 };
  return {};
}

function pictureType(b) {
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return '';
}

// #region image-address (shared with the Safari script, which tools/build.mjs builds)
// The address to fetch for an image a page shows, or null if it mustn't be fetched.
function safeImageUrl(rawUrl, pageUrl) {
  if (typeof rawUrl !== 'string' || rawUrl.length > 2000000) return null;
  if (rawUrl.startsWith('data:')) return /^data:image\/(png|webp|gif|avif|jpe?g)[;,]/i.test(rawUrl) ? rawUrl : null;
  let url;
  let page;
  try {
    url = new URL(rawUrl);
    page = new URL(pageUrl);
  } catch {
    return null;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.username || url.password) return null;
  if (isLocalHost(url.hostname) && url.hostname !== page.hostname) return null;
  // A secure page shows only securely loaded pictures (the browser upgrades the rest),
  // so the same picture is asked for the same way.
  if (page.protocol === 'https:' && url.protocol === 'http:') url.protocol = 'https:';
  return url.href;
}

// Does this name point at the reader's own computer or private network? (new URL() has
// already turned odd spellings of an IP address, like 0x7f.1, into the plain form.)
function isLocalHost(hostname) {
  const h = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (h.includes(':')) return h === '::' || h === '::1' || /^(f[cd]|fe[89ab]|::ffff:)/.test(h); // IPv6
  const ip = /^(\d+)\.(\d+)\.\d+\.\d+$/.exec(h);
  if (ip) {
    const [a, b] = [+ip[1], +ip[2]];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  // Names without a dot, and the endings set aside for private networks.
  return !h.includes('.') || /\.(localhost|local|internal|intranet|lan|home|corp|home\.arpa)$/.test(h);
}
// #endregion

// #region pixel-facts (shared with the Safari script, which tools/build.mjs builds)
// How large a JPEG is, from its first bytes: a photo can fill only part of its block.
function jpegSize(b) {
  for (let i = 2; i + 9 < b.length && b[i] === 0xff; i += 2 + b[i + 2] * 256 + b[i + 3]) {
    const kind = b[i + 1];
    if (kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc) return { w: b[i + 7] * 256 + b[i + 8], h: b[i + 5] * 256 + b[i + 6] };
  }
  return {};
}

// { ink, clear, flat, soft, paper, glare } from a square sample of an image's RGBA pixels: ink = mostly
// dark marks on a largely clear background; clear = the transparent share; flat = a strip
// of colour rather than a picture (every row the same, or every column), the kind of image
// old sites tile down a page as its column background or across it as a gradient; soft =
// light all over with next to nothing in it, and nothing darker than pale, like the pale gradient
// behind a page's opening section. (Measured on real pages: such a backdrop changes by about 0.4 from one
// sample to the next, on a 0-255 scale; the smoothest light photo found changed by 6.)
// chalk = the opposite of ink: mostly white marks on a clear background (a white icon);
// deep = darker than mid-grey on average, so that only light words read on it;
// gloom = dark all over;
// paper = a drawing in a few plain colours on white (a school's pattern behind its sign-in),
// which goes dark like a page would; a photo on white has many more colours. But white things on white
// have as few (Apple's AirPods, its card, a Mac mini), and turned with the page they come out black. What tells
// them apart: a pattern is spread over most of the picture, or is nothing but thin lines; a thing that was
// photographed lies in one place, and its shades run into each other.
// glare = the share of it that is close to white.
// even = every one of 8 by 8 parts of it is as bright as every other, to within 8 of 255: a texture (linen, paper, noise) is, a
// photo of anything is not.
// bare = the share of its middle (all but a tenth along each edge) that is as good as pure white: a white panel or sheet
// drawn as a picture has its border and shadow at the edges and nothing inside; a thing photographed on white lies in the middle.
// dusk = the share of it that would come out light if it were turned with the page;
// massed = it is made of areas, not of lettering or thin lines.
// lettering = a weaker form of ink, for wordmark banners only: dark lettering beside a
// coloured emblem, where the emblem keeps the dark share under ink's mark. (Measured on
// recorded pages: banners with dark lettering had 47% to 57% dark pixels, banners with
// white lettering 15% or less.)
// shades = it has as many colours as only a photo or a painted picture has: then it is no ink, however dark
// it is. (Measured on live pages: black logos had 1 to 28, cut-out photos of people and products 83 to 550.)
const MANY_SHADES = 60;
function pixelFacts(data) {
  const total = data.length / 4;
  const side = Math.round(Math.sqrt(total));
  const near = (i, j) => Math.abs(data[i] - data[j]) <= 8 && Math.abs(data[i + 1] - data[j + 1]) <= 8 &&
    Math.abs(data[i + 2] - data[j + 2]) <= 8 && Math.abs(data[i + 3] - data[j + 3]) <= 8;
  let rowsSame = true;
  let columnsSame = true;
  for (let y = 0; y < side && (rowsSame || columnsSame); y++) {
    for (let x = 0; x < side; x++) {
      const i = (y * side + x) * 4;
      if (rowsSame && y && !near(i, x * 4)) rowsSame = false; // against the pixel above it in the first row
      if (columnsSame && x && !near(i, y * side * 4)) columnsSame = false; // against the first pixel of its row
    }
  }
  let clear = 0;
  let solid = 0;
  let dark = 0;
  let light = 0; // summed brightness
  let white = 0; // samples close to white
  let blank = 0; // samples as good as pure white
  const partSum = new Float64Array(64); // summed brightness of each of 8 by 8 parts of the picture
  const partSize = new Uint32Array(64);
  let inside = 0; // samples away from the picture's edges
  let empty = 0; // those of them that are as good as pure white
  let dusk = 0; // samples darker than mid-tone
  let edges = 0; // samples where something drawn meets nothing
  const inks = new Map(); // the colours of everything else, roughly
  const tones = new Set(); // the colours of everything solid, more finely
  const drawnIn = new Set(); // which of 8 by 8 parts of the picture have something drawn in them
  let shades = 0; // samples of it that run into their neighbours
  let darkest = 255;
  let change = 0; // summed difference between each sample and the ones right of and below it
  for (let i = 0; i < data.length; i += 4) {
    const brightness = 0.2126 * LINEAR[data[i]] + 0.7152 * LINEAR[data[i + 1]] + 0.0722 * LINEAR[data[i + 2]];
    light += brightness;
    if (brightness > 0.58 && data[i + 3] >= 128) white++;
    const part = Math.min(7, Math.floor(Math.floor(i / 4 / side) * 8 / side)) * 8 + Math.min(7, Math.floor(((i / 4) % side) * 8 / side));
    partSum[part] += data[i] + data[i + 1] + data[i + 2];
    partSize[part]++;
    const middle = (i / 4) % side >= side * 0.1 && (i / 4) % side < side * 0.9 && i / 4 >= side * Math.floor(side * 0.1) && i / 4 < side * Math.ceil(side * 0.9);
    if (middle) inside++;
    if (Math.min(data[i], data[i + 1], data[i + 2]) >= 243 && data[i + 3] >= 250) {
      blank++;
      if (middle) empty++;
    } else {
      const colour = (data[i] >> 5) * 64 + (data[i + 1] >> 5) * 8 + (data[i + 2] >> 5);
      inks.set(colour, (inks.get(colour) || 0) + 1);
      const at = i / 4;
      const [x, y] = [at % side, Math.floor(at / side)];
      drawnIn.add(Math.floor(y * 8 / side) * 8 + Math.floor(x * 8 / side));
      const grey = (k) => data[k] + data[k + 1] + data[k + 2];
      if (data[i + 3] >= 250) darkest = Math.min(darkest, grey(i) / 3);
      if (x && y && x < side - 1 && y < side - 1 && [i - 4, i + 4, i - side * 4, i + side * 4].filter((k) => Math.abs(grey(i) - grey(k)) < 36).length >= 3) shades++;
    }
    const right = (i / 4 + 1) % side ? i + 4 : i;
    const below = i + side * 4 < data.length ? i + side * 4 : i;
    for (let c = 0; c < 3; c++) change += Math.abs(data[i + c] - data[right + c]) + Math.abs(data[i + c] - data[below + c]);
    if ((data[i + 3] < 128) !== (data[right + 3] < 128) || (data[i + 3] < 128) !== (data[below + 3] < 128)) edges++;
    if (data[i + 3] >= 128 && (brightness < 0.2 || (brightness < 0.3 && comesOutLight(data[i], data[i + 1], data[i + 2])))) dusk++;
    if (data[i + 3] < 16) clear++;
    else if (data[i + 3] >= 128) {
      solid++;
      if (data[i + 3] >= 250) tones.add((data[i] >> 3) * 1024 + (data[i + 1] >> 3) * 32 + (data[i + 2] >> 3));
      // Too dark to see on charcoal (contrast under ~2.5:1). Bright brand colours,
      // like a red logo, show up fine and keep their colour.
      if (brightness < 0.1) dark++;
    }
  }
  const partShade = [...partSum].map((sum, k) => (partSize[k] ? sum / partSize[k] / 3 : -99));
  const mainInks = [...inks.values()].sort((a, b) => b - a).slice(0, 3).reduce((sum, n) => sum + n, 0);
  const many = tones.size >= MANY_SHADES && solid > 0 && edges <= solid * 0.25;
  return {
    shades: many,
    paper: blank >= total * 0.75 && mainInks >= (total - blank) * 0.6 && (drawnIn.size >= 32 || shades < (total - blank) * 0.1),
    ink: clear >= total * 0.15 && solid > 0 && dark >= solid * 0.6 && !many,
    lettering: clear >= total * 0.15 && solid > 0 && dark >= solid * 0.4,
    clear: clear / total,
    flat: rowsSame || columnsSame,
    soft: solid === total && light / total >= 0.6 && change / (total * 6) <= 1.5 && darkest >= 170,
    glare: white / total,
    bare: inside ? empty / inside : 0,
    even: solid === total && Math.max(...partShade) - Math.min(...partShade) <= 8,
    deep: solid >= total * 0.9 && light / total < 0.42,
    gloom: solid >= total * 0.5 && light / total < 0.1,
    chalk: clear >= total * 0.15 && solid > 0 && white >= solid * 0.6,
    dusk: dusk / total,
    massed: solid > 0 && edges <= solid * 0.25,
  };
}

// Pure red is as bright as mid-grey, but turned with the page it comes out pink (platform.scholastic.com).
// (The same arithmetic as night.css's page filter: invert, hue-rotate, contrast.)
function comesOutLight(r, g, b) {
  const turn = (x, y, z) => {
    const v = (x * (255 - r) + y * (255 - g) + z * (255 - b)) / 255;
    return LINEAR[Math.round(255 * (0.5 + 0.78 * (Math.min(1, Math.max(0, v)) - 0.5)))];
  };
  return 0.2126 * turn(-0.574, 1.43, 0.144) + 0.7152 * turn(0.426, 0.43, 0.144) + 0.0722 * turn(0.426, 1.43, -0.856) > 0.3;
}

// sRGB byte -> linear light, for relative luminance.
const LINEAR = Array.from({ length: 256 }, (_, v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
// #endregion
