// Night Reader: decides whether this page should go dark and flips the
// html[data-nightread] switch that night.css hangs everything off.
(function nightReader() {
  const root = document.documentElement;
  const ON = 'data-nightread';
  const FIX = 'data-nightread-fix';
  const BACKDROP = 'data-nightread-backdrop';
  const LIFT = 'data-nightread-lift';
  const BEHIND = 'data-nightread-behind';
  const ABOVE = 'data-nightread-above';
  const DEEP = 'data-nightread-deep';
  const OVER = 'data-nightread-over';
  const DIM = 'data-nightread-dim';
  const BASE = 'data-nightread-base';
  const SHADE = 'data-nightread-shade';
  const CAST = 'data-nightread-cast';
  const host = location.hostname;
  // A private (Incognito) window leaves nothing behind: nothing is saved from one.
  const privateWindow = !!chrome.extension?.inIncognitoContext;
  const MAX_DARK_SITES = 500;

  let enabled = true;
  let siteOff = false;
  let nativeDark = false;
  let judged = false;
  let active = false;
  let gone = false; // has the page put another <html> in place of this one? (see Start)

  function refresh() {
    if (gone) return;
    apply(enabled && !siteOff && !nativeDark);
    try {
      chrome.runtime.sendMessage({ type: 'state', enabled, siteOff, nativeDark, host }).catch(() => {});
    } catch {
      // The extension was reloaded and this tab's copy of the script is orphaned.
    }
  }

  function apply(on) {
    if (on === active) return;
    active = on;
    shadowSheet.disabled = !on;
    if (on) {
      root.setAttribute(ON, '');
      startScanning();
    } else {
      root.removeAttribute(ON);
      stopScanning();
    }
  }

  // --- Is the page already dark? -------------------------------------------

  let judgeWhenShown = false;
  function judgePage() {
    if (gone) return;
    // A page loading in a background tab may not be laid out or drawn properly yet,
    // so the call waits until the tab is actually shown.
    if (document.hidden) {
      judgeWhenShown = true;
      return;
    }
    judged = true;
    const dark = pageLooksDark();
    clearDarkBase(dark);
    if (dark === nativeDark) return;
    nativeDark = dark;
    refresh();
    // Remember it, so next visit skips the brief inverted flash. The list is kept short:
    // once full it starts over, which costs each dark site one flash.
    if (privateWindow) return;
    chrome.storage.local.get({ darkSites: {} }, ({ darkSites }) => {
      if (dark && Object.keys(darkSites).length >= MAX_DARK_SITES) darkSites = {};
      if (dark) darkSites[host] = true;
      else delete darkSites[host];
      chrome.storage.local.set({ darkSites });
    });
  }

  // A dark page carrying light cards full of dark text goes dark like a light one: the cards
  // are what's read. Its own dark background must not turn light in exchange. night.css lays
  // charcoal over the background of <html>, but where <html> and <body> both have one,
  // <body>'s is painted above that, so it is cleared.
  let bodyPhoto = false;
  // A page whose own background is cut into a light and a dark part (time2track.com's sign-in): one of
  // them would be light whichever way it is turned, so it is cleared. (Remembered: once cleared, it can't be read.)
  let twoTone = false;
  function notesTwoTone() {
    if (twoTone || !document.body || root.hasAttribute(BASE)) return;
    twoTone = isTwoTone(getComputedStyle(document.body));
  }
  // A light and a dark colour that meet in a straight cut.
  function isTwoTone(style) {
    const image = style.backgroundImage;
    if (!image.startsWith('linear-gradient(') || image.includes('url(') || !coversBox(style)) return false;
    const stops = coloursIn(image);
    const at = [...image.matchAll(/\) (-?[\d.]+)(px|%)/g)].map((m) => [+m[1], m[2]]);
    if (stops.length !== at.length || !stops.every((c) => c[3] > 0.9)) return false;
    return stops.some((c, i) => {
      if (!i || at[i][1] !== at[i - 1][1] || Math.abs(at[i][0] - at[i - 1][0]) > 1) return false;
      const [low, high] = [luminance(c), luminance(stops[i - 1])].sort((x, y) => x - y);
      return low < 0.1 && high > 0.6;
    });
  }
  // A ground that runs from a light colour to a dark one: turned with the page its dark end comes out light, under
  // the light words that were set on it, and kept as designed its light end stays light. So it is cleared as well.
  const twoToned = new WeakSet(); // blocks cleared for that, or for two tones that meet in a cut
  function runsLightToDark(style) {
    const image = style.backgroundImage;
    if (!/^(-webkit-)?linear-gradient\(/.test(image) || image.includes('url(') || !coversBox(style)) return false;
    const stops = coloursIn(image);
    if (stops.length < 2 || !stops.every((c) => c[3] > 0.9)) return false;
    const shades = stops.map(luminance);
    return Math.min(...shades) < 0.1 && Math.max(...shades) > 0.6;
  }
  function clearDarkBase(dark) {
    // The same goes for a photo set on <body> where <html> has a colour of its own: painted by
    // <body> itself, it would show as a negative (crm.redtailtechnology.com's sign-in).
    if (!bodyPhoto && document.body && !root.hasAttribute(BASE)) {
      const own = getComputedStyle(document.body);
      const url = /url\("?(.*?)"?\)/.exec(own.backgroundImage)?.[1];
      bodyPhoto = !!url && !looksSvg(url) && coversBox(own) && (toRGBA(getComputedStyle(root).backgroundColor)[3] > 0.1 || getComputedStyle(root).backgroundImage !== 'none');
    }
    notesTwoTone();
    const page = document.body ? pageBackground() : null;
    const base = !dark && !!page && (bodyPhoto || twoTone || (isDark(page) && !getComputedStyle(document.body).backgroundImage.includes('url(')));
    if (base === root.hasAttribute(BASE)) return;
    // (Once cleared it can't be read any more, so it is remembered where <html> doesn't say it too.)
    const behind = paintedColour(getComputedStyle(root));
    bodyColour = base && !bodyPhoto && (twoTone || behind[3] < 0.1 || !isDark(behind)) ? page : null;
    root.toggleAttribute(BASE, base);
  }
  let bodyColour = null; // a dark <body> on a light <html> (stellar.mlsmatrix.com), as the page drew it

  function pageLooksDark() {
    // Chrome's PDF viewer sits on a grey page, but the PDF itself is white.
    if (document.contentType === 'application/pdf' || !document.body) return false;
    notesTwoTone();
    if (twoTone) return false;
    const page = pageBackground();
    // On a page close to black, muted lettering (pathofexile.com's dull gold) is light too.
    const text = lightTextShare(isDark(page) && luminance(page) < 0.03 ? 0.2 : 0.4);
    const textSaysDark = text === null || text > 0.5;
    // Dark sites paint the page itself dark; light sites with a dark banner,
    // menu or footer don't.
    if (isDark(page)) {
      // A dark page can still be mostly a white panel (a bank's sign-in card): then that
      // panel is what lights up the room, and it is what has to go dark.
      const lit = lightArea();
      return textSaysDark && lit < 0.15 && !(text === null && lit > 0.1) && !lightWrapper();
    }
    // Mostly light text on a page that never sets a background colour, drawn instead on
    // a full-window picture (like a night sky the content scrolls over), is dark too.
    const setsBackground = [document.body, root].some((el) => paintedColour(getComputedStyle(el))[3] > 0.9);
    // (Not if large light cards lie on it: csaa-insurance.aaa.com, over a film.)
    if (!setsBackground && (text ?? 0) > 0.6 && drawnOnPicture()) return !pagePictureIsBright() && lightArea() < 0.15;
    // Some apps leave the page background alone and cover all of it with a dark
    // wrapper instead, which (unlike a dark banner) is as tall as the page.
    // (With a large light card on it, that card decides here too: login.fiu.edu's sign-in.)
    return textSaysDark && darkWrapper() && lightArea() < 0.15;
  }

  // Share of on-screen text (by length) that is light, or null if there's too little to judge.
  function lightTextShare(from) {
    let light = 0;
    let dark = 0;
    let budget = 6000;
    const roots = [document.body];
    while (roots.length && budget > 0) {
      // Hidden menus and panels are skipped whole, so they don't use up the budget. So are
      // fixed layers that don't fill the window (cookie banners, chat buttons, sticky bars):
      // they're not the page, and on a phone a big white cookie banner can outweigh it.
      const walk = document.createTreeWalker(roots.pop(), NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
        acceptNode: (n) => (n.nodeType === Node.ELEMENT_NODE && (!n.checkVisibility() || pinnedLayer(n)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT),
      });
      // (On a long page nearly everything is further down: with enough words read, and none on
      // screen among the last 800 pieces, the rest is not gone through.)
      let since = 0;
      for (let n; budget-- > 0 && (since++ < 800 || light + dark < 300) && (n = walk.nextNode()); ) {
        if (n.nodeType === Node.ELEMENT_NODE) {
          const shadow = shadowOf(n);
          if (shadow) roots.push(shadow);
          continue;
        }
        const len = Math.min(n.data.trim().length, 200);
        const el = n.parentElement;
        if (len < 3 || !el || el instanceof SVGElement || SKIP_TAGS.test(el.tagName)) continue;
        const box = el.getBoundingClientRect();
        // On screen or just below it. Carousels park their other slides (and copies of
        // them) off to the sides, and those can hold more text than the page itself.
        if (!box.width || box.bottom < 0 || box.top > innerHeight * 1.5 || box.right <= 0 || box.left >= innerWidth) continue;
        if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        since = 0;
        const lum = luminance(toRGBA(getComputedStyle(el).color));
        if (lum > from) light += len;
        else if (lum < 0.15) dark += len;
      }
    }
    return light + dark < 150 ? null : light / (light + dark);
  }

  const fillsWindow = (r) => r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9;
  // A fixed element smaller than the window. (Only fixed elements lack an offsetParent
  // once hidden ones are skipped, which keeps this quick.)
  const pinnedLayer = (el) => el.offsetParent === null && el !== document.body &&
    getComputedStyle(el).position === 'fixed' && !fillsWindow(el.getBoundingClientRect());

  // Is the page drawn on a full-window picture: a photo set on <body> or <html>, or a
  // fixed layer behind the content holding one? (Fixed elements have no offsetParent,
  // which keeps this quick on big pages.)
  function drawnOnPicture() {
    if ([document.body, root].some((el) => getComputedStyle(el).backgroundImage.includes('url('))) return true;
    for (const el of document.body.getElementsByTagName('*')) {
      if (el.offsetParent !== null || !fillsWindow(el.getBoundingClientRect())) continue;
      const style = getComputedStyle(el);
      if (style.position !== 'fixed') continue;
      if (style.backgroundImage.includes('url(')) return true;
      if ([...el.querySelectorAll('img, video')].some((m) => fillsWindow(m.getBoundingClientRect()))) return true;
    }
    return false;
  }

  // Light text on a full-window picture doesn't make the picture dark (the ClassLink sign-in
  // many school districts use). Its pixels answer that; until they are in, the page is asked again.
  // (One pending question at a time: this is reached dozens of times in a single look.)
  let pictureAsked = 0;
  let judgeTimer = 0;
  function judgeSoon() {
    if (judgeTimer || pictureAsked++ >= 12) return;
    judgeTimer = setTimeout(() => {
      judgeTimer = 0;
      judgePage();
    }, 500);
  }
  function pagePictureIsBright() {
    for (const el of [document.body, root]) {
      const url = /url\("?(.*?)"?\)/.exec(getComputedStyle(el).backgroundImage)?.[1];
      if (!url) continue;
      const facts = imageInfo(url, el, looksSvg(url) ? 'svg' : 'page');
      if (!facts) judgeSoon();
      // (A faint grid on nothing is a white page: 324.multigamezone.com.)
      if (looksSvg(url) && facts?.glare === undefined) continue;
      if (looksSvg(url) && facts.clear > 0.5) return true;
      return (facts?.glare ?? 0) >= 0.2 || (!!facts && !facts.gloom && lightArea() > 0.1);
    }
    return false;
  }

  // Is a bright picture, set as a background, what shows at this point? (Not under dark see-through
  // layers that hide most of it: music.amazon.com blurs a white cover across the window, under black.)
  function brightPictureAt(x, y) {
    let shows = 1; // how much of what lies underneath comes through the dark layers passed on the way down
    for (const e of document.elementsFromPoint(x, y)) {
      const s = getComputedStyle(e);
      const url = /url\("?(.*?)"?\)/.exec(s.backgroundImage)?.[1];
      const r = url && !looksSvg(url) ? e.getBoundingClientRect() : null;
      if (r && r.width >= innerWidth * 0.5 && r.height >= 200) {
        if (shows <= 0.5) return false;
        const facts = imageInfo(url, e, fillsWindow(r) ? 'page' : true);
        if (!facts) judgeSoon();
        return (facts?.glare ?? 0) >= 0.3;
      }
      if (toRGBA(s.backgroundColor)[3] > 0.9) return false;
      // (What <body> and <html> paint goes behind everything, whatever their place in this list.)
      if (e !== document.body && e !== root) shows *= 1 - darkVeil(s);
    }
    return false;
  }
  // How much a dark see-through layer hides of what lies under it: a dark colour by its strength,
  // a gradient of dark colours by the mean strength of its stops.
  function darkVeil(style) {
    const colour = toRGBA(style.backgroundColor);
    let hides = isDark(colour) ? colour[3] : 0;
    const image = style.backgroundImage;
    if (image.includes('gradient(') && !image.includes('url(')) {
      const stops = coloursIn(image);
      if (stops.length && stops.every(isDark)) hides = 1 - (1 - hides) * (1 - stops.reduce((sum, c) => sum + c[3], 0) / stops.length);
    }
    return hides * +style.opacity;
  }

  const isTopBar = (r) => r.top <= 1 && r.width >= innerWidth * 0.9 && r.height <= 120;
  // Share of the window covered by light backgrounds.
  function lightArea() {
    let lit = 0;
    // (Close enough together that one sign-in card is not missed between them: login.fiu.edu.)
    for (let i = 0; i < 96; i++) {
      const x = innerWidth * ((i % 12) + 0.5) / 12;
      const y = innerHeight * (Math.floor(i / 12) + 0.5) / 8;
      if (brightPictureAt(x, y)) {
        lit++;
        continue;
      }
      const owner = backgroundOwnerAt(x, y);
      if (!owner || luminance(toRGBA(getComputedStyle(owner).backgroundColor)) <= 0.7) continue;
      // Cookie bars and other things pinned to the window aren't the page. (A bar across its top is: the
      // header on very many schools' Aeries sign-ins, which have light cards on navy blue below it.)
      let pinned = false;
      for (let a = owner; a && a !== document.body && !pinned; a = composedParent(a)) pinned = pinnedLayer(a) && !isTopBar(a.getBoundingClientRect());
      if (!pinned) lit++;
    }
    return lit / 96;
  }

  // A strong colour behind the page that hardly shows, because one light block holds nearly
  // everything (scratch.mit.edu: purple behind a white page).
  function lightWrapper() {
    const page = innerWidth * Math.max(root.scrollHeight, innerHeight);
    let level = [document.body];
    for (let depth = 0; level.length && depth < 8; depth++) {
      const next = [];
      for (const parent of level) {
        for (const el of parent.children) {
          const r = el.getBoundingClientRect();
          // (A wrapper of no height can hold a layer fixed to the window: poople.io.)
          if (!r.height && el.childElementCount && el.childElementCount < 20) next.push(el);
          if (r.width < innerWidth * 0.9 || r.width * r.height < page * 0.6) continue;
          const c = paintedColour(getComputedStyle(el));
          if (c[3] > 0.9) {
            if (luminance(c) > 0.7) return true;
            continue;
          }
          next.push(el);
        }
      }
      level = next;
    }
    return false;
  }

  function darkWrapper() {
    const pageHeight = Math.max(root.scrollHeight, innerHeight);
    return [[0.5, 0.5], [0.25, 0.75], [0.75, 0.25]].every(([fx, fy]) => {
      const owner = backgroundOwnerAt(innerWidth * fx, innerHeight * fy);
      return owner && isDark(toRGBA(getComputedStyle(owner).backgroundColor)) && owner.getBoundingClientRect().height >= pageHeight * 0.9;
    });
  }

  // The element whose opaque background shows at (x, y), if any. A canvas, image or
  // video shows its own pixels, not its background colour (a map's canvas sits on black).
  function backgroundOwnerAt(x, y) {
    let el = document.elementFromPoint(x, y);
    for (let inner; el && (inner = shadowOf(el)?.elementFromPoint(x, y)) && inner !== el; ) el = inner;
    for (; el; el = composedParent(el)) {
      // (A logo is mostly see-through: what counts is the card it sits on.)
      if (/^(CANVAS|IMG|VIDEO|IFRAME|EMBED|OBJECT)$/.test(el.tagName) && !(el.tagName === 'IMG' && !isJpeg(el.currentSrc) && el.getBoundingClientRect().height <= 160)) return null;
      if (toRGBA(getComputedStyle(el).backgroundColor)[3] > 0.9) return el;
    }
    return null;
  }

  // The colour an element paints behind its content: a solid gradient covering it counts
  // as its average colour (Amazon's dark-green header, Meow Wolf's purple page); a thin
  // one sized as an underline doesn't. So does a solid gradient underneath a picture (a
  // faint pattern across a bank's blue header): whether the picture hides it is asked later.
  // Gradients can also lie on top of each other (geico.com: a faint tint over solid blue; fine
  // grid lines over a dark band): the lowest solid one counts, tinted by what lies over it.
  // (How far a tint reaches isn't worked out, so that solid one is handed back too, as `base`.)
  function paintedColour(style) {
    const layers = style.backgroundImage;
    const veil = layers.includes('url(') && veilOver(style);
    if (veil) return veil;
    const image = layers.slice(Math.max(0, layers.lastIndexOf('url(')));
    if (image.includes('gradient(')) {
      const gradients = image.split(/, (?=(?:repeating-)?(?:linear|radial|conic)-gradient\()/).filter((g) => g.includes('gradient(')).reverse();
      const sizes = style.backgroundSize.split(', ').reverse();
      let shown = null;
      let base = null;
      gradients.forEach((g, i) => {
        const size = sizes[i % sizes.length];
        if (!coversBox({ backgroundSize: size }) && !(isOversized(size) && isEven(g))) return;
        const solid = solidGradient(g);
        if (solid) shown = base = solid;
        else if (shown) {
          const stops = coloursIn(g);
          const alpha = stops.reduce((sum, c) => sum + c[3], 0) / (stops.length || 1);
          if (alpha) shown = [0, 1, 2].map((k) => shown[k] * (1 - alpha) + stops.reduce((sum, c) => sum + c[k] * c[3], 0) / stops.length).concat(1);
        }
      });
      if (shown) return Object.assign([...shown], { base });
    }
    return toRGBA(style.backgroundColor);
  }
  // A gradient drawn larger than its block, so that it can move across it (ispot.tv: 800%), shows
  // only a part of itself. Which part doesn't matter as long as all of it is dark, or none.
  const isOversized = (size) => /^(100|[1-9]\d{2,})(\.\d+)?%( ((100|[1-9]\d{2,})(\.\d+)?%|auto))?$/.test(size);
  const isEven = (image) => {
    const stops = coloursIn(image).map(luminance);
    return stops.every((l) => l < 0.2) || Math.max(...stops) - Math.min(...stops) < 0.25;
  };
  // A gradient lying over an element's picture that hides it all but completely (a school
  // district's white at 98% over a photo): that colour is the background, not the photo.
  function veilOver(style) {
    const top = style.backgroundImage.slice(0, style.backgroundImage.indexOf('url('));
    if (!top.includes('gradient(') || !coversBox({ backgroundSize: style.backgroundSize.split(', ')[0] })) return null;
    const first = top.split(/, (?=(?:repeating-)?(?:linear|radial|conic)-gradient\()/)[0];
    const stops = coloursIn(first);
    if (!stops.length || !stops.every((c) => c[3] >= 0.9)) return null;
    return [0, 1, 2].map((i) => stops.reduce((sum, c) => sum + c[i], 0) / stops.length).concat(1);
  }
  // The average colour of one gradient, or null if anything shows through it.
  // (At nine tenths, as good as nothing does: fastdl.app.)
  function solidGradient(image) {
    const stops = coloursIn(image);
    if (!stops.length || !stops.every((c) => c[3] >= 0.9)) return null;
    const at = (image.match(/\) (-?[\d.]+)%/g) || []).map((p) => Math.min(100, Math.max(0, parseFloat(p.slice(2)))));
    if (stops.length > 1 && at.length === stops.length && image.startsWith('linear')) {
      // Where the colours say how far they reach, each counts for as much as it covers
      // (navyfederal.org: navy blue down to 97%, then a pale line).
      for (let i = 1; i < at.length; i++) at[i] = Math.max(at[i], at[i - 1]);
      const share = stops.map((_, i) => ((i ? (at[i] - at[i - 1]) / 2 : at[0]) + (i < at.length - 1 ? (at[i + 1] - at[i]) / 2 : 100 - at[i])) / 100);
      return [0, 1, 2].map((k) => stops.reduce((sum, c, i) => sum + c[k] * share[i], 0)).concat(1);
    }
    return [0, 1, 2].map((i) => stops.reduce((sum, c) => sum + c[i], 0) / stops.length).concat(1);
  }

  // The colour of a straight gradient at one point of the block it covers, or null if that can't be told.
  const TOWARDS = { 'to top': 0, 'to right': 90, 'to bottom': 180, 'to left': 270 };
  function gradientAt(style, box, x, y) {
    const image = style.backgroundImage.split(/, (?=(?:repeating-)?(?:linear|radial|conic)-gradient\()/)[0];
    const [start, way = 'to bottom'] = /^linear-gradient\((?:(-?[\d.]+deg|to [a-z ]+), )?/.exec(image) || [];
    const turn = (way.endsWith('deg') ? parseFloat(way) : TOWARDS[way]) * Math.PI / 180;
    if (!start || Number.isNaN(turn) || !box.width || !box.height || !coversBox(style)) return null;
    const long = Math.abs(box.width * Math.sin(turn)) + Math.abs(box.height * Math.cos(turn));
    const stops = [...image.matchAll(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)((?: -?[\d.]+(?:px|%))*)/g)]
      .flatMap(([all, at]) => (at.trim() ? at.trim().split(' ') : [null]).map((v) => ({ colour: toRGBA(all.slice(0, all.length - at.length)), at: v && (v.endsWith('%') ? parseFloat(v) / 100 : parseFloat(v) / long) })));
    if (stops.length < 2) return null;
    stops[0].at ??= 0;
    stops[stops.length - 1].at ??= 1;
    for (let i = 1; i < stops.length; i++) {
      if (stops[i].at === null) {
        const next = stops.findIndex((stop, k) => k > i && stop.at !== null);
        stops[i].at = stops[i - 1].at + (stops[next].at - stops[i - 1].at) / (next - i + 1);
      }
      stops[i].at = Math.max(stops[i].at, stops[i - 1].at);
    }
    const here = 0.5 + ((x - box.left - box.width / 2) * Math.sin(turn) - (y - box.top - box.height / 2) * Math.cos(turn)) / long;
    const after = stops.findIndex((stop) => stop.at > here);
    if (after === 0) return stops[0].colour;
    if (after < 0) return stops[stops.length - 1].colour;
    const [a, b] = [stops[after - 1], stops[after]];
    const part = (here - a.at) / (b.at - a.at);
    const alpha = a.colour[3] * (1 - part) + b.colour[3] * part;
    return [0, 1, 2].map((k) => (alpha ? (a.colour[k] * a.colour[3] * (1 - part) + b.colour[k] * b.colour[3] * part) / alpha : 0)).concat(alpha);
  }
  // Is a light layer, fading out across a photo, as good as solid at this point (g2g.com's headline)? It goes
  // dark with the page, so the words on it turn light. (Where nothing shines through it at all, a stronger colour does
  // so too: the pink that Google Play's event cards fade into.)
  function paleAt(style, el, x, y) {
    if (!style.backgroundImage.startsWith('linear-gradient(') || style.backgroundImage.includes('url(')) return false;
    const c = gradientAt(style, el.getBoundingClientRect(), x, y);
    return !!c && ((c[3] >= 0.6 && luminance(c) > 0.6) || (c[3] >= 0.9 && !isDark(c)));
  }

  // What shows behind everything: body's background, html's, or the browser's own canvas.
  function pageBackground() {
    const curtain = bodyCurtain();
    if (curtain) return curtain.colour;
    if (bodyColour && active && root.hasAttribute(BASE)) return bodyColour;
    for (const el of [document.body, root]) {
      const c = paintedColour(getComputedStyle(el));
      if (c[3] > 0.9) return c;
    }
    let scheme = getComputedStyle(root).colorScheme;
    if (scheme === 'normal') scheme = document.querySelector('meta[name="color-scheme"]')?.content || '';
    const darkCanvas = /dark/.test(scheme) && (!/light/.test(scheme) || matchMedia('(prefers-color-scheme: dark)').matches);
    return darkCanvas ? [18, 18, 18, 1] : [255, 255, 255, 1];
  }

  // Some pages leave <body> clear and draw their background as a layer over the whole window with
  // its ::before or ::after (vip.invisalign.com). Returns that layer's colour, if it is solid.
  function bodyCurtain() {
    if (!document.body) return null;
    if (document.body.getAttribute(FIX) === 'curtain' && active) return curtainSeen;
    for (const p of ['::before', '::after']) {
      const s = getComputedStyle(document.body, p);
      if (s.content === 'none' || s.position !== 'fixed' || +s.opacity < 0.95 || +s.zIndex > 0 || s.display === 'none') continue;
      if (parseFloat(s.width) < innerWidth * 0.95 || parseFloat(s.height) < innerHeight * 0.95 || s.backgroundImage.includes('url(')) continue;
      const colour = paintedColour(s);
      if (colour[3] > 0.9) return (curtainSeen = { colour });
    }
    return null;
  }
  let curtainSeen = null; // as the page drew it: night.css overrides it once tagged

  // Every colour a gradient names, however the page wrote it (Tailwind 4 writes oklab()).
  const readColours = (image) => (image.match(/\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\([^()]*\)/g) || []).map(toRGBA);
  const gradients = new Map(); // (the same few gradients come back thousands of times)
  const coloursIn = (image) => {
    let colours = gradients.get(image);
    if (!colours) {
      if (gradients.size > 300) gradients.clear();
      gradients.set(image, (colours = readColours(image)));
    }
    return colours;
  };

  let ctx;
  const fancyColours = new Map(); // colours in the newer notations, each worked out once
  function toRGBA(color) {
    const m = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(color);
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    // Anything fancier (oklch, color-mix, ...) gets normalised by a 1px canvas.
    const known = fancyColours.get(color);
    if (known) return [...known];
    ctx ||= document.createElement('canvas').getContext('2d', { willReadFrequently: true });
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = 'transparent';
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    if (fancyColours.size > 500) fancyColours.clear();
    fancyColours.set(color, [r, g, b, a / 255]);
    return [r, g, b, a / 255];
  }

  const linear = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const luminance = ([r, g, b]) => 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  const isDark = (color) => luminance(color) < 0.2;
  const contrastRatio = (a, b) => {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  // night.css's page filter as arithmetic: how an original colour looks once inverted
  // (invert, hue-rotate(180deg), contrast(0.78); the slight sepia is left out).
  const HUE_180 = [[-0.574, 1.43, 0.144], [0.426, 0.43, 0.144], [0.426, 1.43, -0.856]];
  const asInverted = ([r, g, b]) => {
    const v = [1 - r / 255, 1 - g / 255, 1 - b / 255];
    return HUE_180.map(([x, y, z]) => 255 * (0.5 + 0.78 * (Math.min(1, Math.max(0, x * v[0] + y * v[1] + z * v[2])) - 0.5)));
  };

  // The colour that the page's filter turns into this one.
  const beforeInverted = ([r, g, b]) => {
    const v = [1 - r / 255, 1 - g / 255, 1 - b / 255];
    return HUE_180.map(([x, y, z]) => 255 * Math.min(1, Math.max(0, 0.5 + 1.282 * (Math.min(1, Math.max(0, x * v[0] + y * v[1] + z * v[2])) - 0.5))));
  };

  // Extensions can also reach closed shadow roots: through chrome.dom in Chrome, which
  // only accepts HTML elements, and through the element itself in Firefox. That lookup is
  // slow next to everything else done per element, and a page can attach a shadow root
  // only to its own custom elements (a hyphen in the name) and to the few tags below, so
  // nothing else is asked.
  const CAN_HOST_SHADOW = /^(ARTICLE|ASIDE|BLOCKQUOTE|BODY|DIV|FOOTER|H[1-6]|HEADER|MAIN|NAV|P|SECTION|SPAN)$/;
  const noShadow = new WeakSet(); // ordinary elements that turned out to have none
  const shadowOf = (el) => {
    if (!(el instanceof HTMLElement)) return null;
    if (el.shadowRoot) return el.shadowRoot;
    const custom = el.localName.includes('-');
    if (!custom && (noShadow.has(el) || !CAN_HOST_SHADOW.test(el.tagName))) return null;
    const shadow = chrome.dom?.openOrClosedShadowRoot?.(el) || el.openOrClosedShadowRoot?.() || null;
    if (!shadow && !custom) noShadow.add(el);
    return shadow;
  };
  // The parent the browser draws an element in. Content slotted into a web component is
  // drawn inside the component's shadow DOM (a caption inside its dark caption box), so
  // filters and backgrounds stack along this chain rather than along the plain markup.
  const composedParent = (el) => el.assignedSlot || el.parentElement || el.parentNode?.host || null;

  // --- Elements a selector can't find -----------------------------------------
  // <img> and <video> are restored by a selector in night.css, but some things can
  // only be spotted from their computed style, so they get tagged by hand as they
  // appear (FIX="flip" undoes the inversion for that element and everything in it):
  //  - photos set via background-image;
  //  - text laid over a photo or video, which was designed against that photo;
  //  - blocks that were already dark (dark headers, footers, sections), which
  //    would otherwise turn light; and light cards inside those, flipped once more;
  //  - strongly coloured bars and buttons, whose text loses contrast when inverted;
  //  - dark see-through backdrops behind popups (FIX="scrim");
  //  - black logos and icons on a clear background (FIX="ink"), left inverted.

  const SKIP_TAGS = /^(IMG|PICTURE|VIDEO|CANVAS|IFRAME|EMBED|OBJECT|SCRIPT|STYLE|LINK|META|NOSCRIPT|TEMPLATE|SOURCE|BR|HEAD|TITLE)$/;
  const queue = new Map(); // node -> scan its subtree too? (true, false, or ARRIVED)
  // Something that has just been added: all of it is looked at, but nothing in it twice. Long
  // pages arrive in thousands of pieces, one inside the other, and each used to be a new start.
  const ARRIVED = 'arrived';
  const arriving = new WeakSet(); // the walkers that go through such a piece
  let inLine = null; // the queue's own place in itself: starting at the front each time is slow
  const nextInLine = () => {
    const next = (inLine ??= queue.entries()).next();
    if (!next.done) return next;
    inLine = null;
    return queue.entries().next();
  };
  // Elements to look at before anything else: on screen, and already decided once without
  // knowing what is behind them. On a long page the rest of the scan can take seconds.
  const urgent = new Set();
  // (Where they are is asked for all of them together, when a turn starts: asking one by one,
  // between changes to the page, makes the browser lay the page out again each time.)
  const again = new Set();
  const lookAgain = (el) => again.add(el);
  function sortAgain() {
    for (const el of again) {
      const r = el.getBoundingClientRect();
      if (r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) urgent.add(el);
      else queue.set(el, false);
    }
    again.clear();
  }
  let checked = new WeakSet();
  const held = new WeakMap(); // blocks that mustn't flip: they hold a fixed child (which), or a canvas or placed child (true)
  const mustNotFlip = (el) => {
    const by = held.get(el);
    // A loading screen fixed to the window holds nothing back once it has gone (zoom.us).
    if (!by || by === true || !sized) return !!by;
    const child = by.deref();
    if (child?.isConnected && onScreen(child)) return true;
    held.delete(el);
    return false;
  };
  const overlays = new WeakSet(); // blocks laid over a photo, flipped along with it
  const imageFacts = new Map(); // image URL -> { ink, clear, flat, soft }, or a Set of elements waiting for them
  const wholeImageFacts = new Map(); // the same, for big pictures whose pixels were asked for even if they are JPEGs
  const pageImageFacts = new Map(); // the same, for pictures as large as the window, however many bytes they take
  const svgImageFacts = new Map(); // the same, for SVG files (see svgFacts)
  const darkSvgs = new Map(); // SVG files with large dark areas, or that hold a photo -> their facts
  const keptOver = new WeakMap(); // picture -> the blocks kept as designed because they are laid over it
  const parkedFixed = new Set(); // hidden or off-screen fixed elements, watched in case they appear
  const parkedMedia = new Set(); // pictures that were hidden when looked at (the next slide of a carousel), watched in case they are shown
  const parkedBlocks = new Set(); // blocks with a colour of their own that were hidden then (www.microsoft.com's black "Back to top"), the same
  const MAX_PARKED_MEDIA = 400;
  const MAX_FAR_CHILDREN = 200; // a parent with more children than this isn't searched for a header laid over a picture
  const dimPending = new Map(); // big white pictures to mark, or unmark (DIM)
  const deepPending = new Map(); // blocks to mark, or unmark, as coloured mid-tone (DEEP) -> '' with light words, 'bright' with dark ones, or null
  const shadePending = new Map(); // elements whose ::before or ::after draws a dark layer -> which, or null (SHADE)
  const scrimColour = new WeakMap(); // backdrop -> its own colour (night.css overrides it once tagged)
  const shadowInverted = new WeakMap(); // shadow root -> whether its contents sat in an inverted page when last scanned
  const comesFirst = new WeakMap(); // blocks laid over a picture that comes after them in the page, or is in a layer -> that layer
  const liftTo = new WeakMap(); // block kept as designed -> { z, still }: the layer it must be drawn in
  const liftPending = new Set(); // blocks whose layer is waiting to be written
  const abovePending = new Set(); // things to hold above the kept block or picture they overlap (ABOVE)
  const overPending = new Set(); // placed things to hold in front of a picture that comes after them (OVER)
  const behindPending = new Map(); // things placed behind the page -> how to cut them off, or null (BEHIND)
  const restyled = new Set(); // elements whose own look may have changed since the last look at the whole page
  // Elements whose handling can change while the page settles without anything announcing
  // it (their size, where they sit, whether they have faded in yet): pictures, anything
  // that paints a background, fixed and raised layers. The later looks go through these
  // again whatever else happened. Kept only while the page settles (see settle), so it
  // never holds on to elements a long-lived page drops.
  let sized = new Set();
  let touched = true; // has anything on the page changed since it was last judged?
  let walker = null;
  let pumping = false;
  let darkPage = null; // is the page's own background dark? null until asked in this pass

  // Look again at everything drawn inside el once it flips or un-flips: its own contents,
  // and content slotted into it from outside a web component (a caption inside the
  // component's caption box), which isn't part of its own contents.
  function recheckInside(el) {
    checked.delete(el);
    queue.set(el, true);
    for (const slot of el.tagName === 'SLOT' ? [el] : el.querySelectorAll('slot')) {
      for (const s of slot.assignedElements({ flatten: true })) {
        checked.delete(s);
        queue.set(s, true);
      }
    }
  }

  // Shadow DOM can't see the page's stylesheets, so each shadow root adopts this.
  // (Firefox draws dialogs inside the page's filter: see night.css, top-layer.)
  const TOP_LAYER = CSS.supports('-moz-appearance', 'none') ? '' : `
    :is(:modal, :popover-open):not(#nr#nr) { filter: var(--nightread-dark) !important; }
    :modal[${FIX}="shell"] > *:not([${FIX}="flip"]) { filter: var(--nightread-dark) !important; }
    :modal[${FIX}="shell"] > [${FIX}="flip"] { filter: none !important; }
    :is(:modal, :popover-open)[${FIX}="flip"]:not(#nr#nr) { filter: none !important; }
    :is(:modal, :popover-open)[${FIX}="flip"][${BACKDROP}]:not(#nr#nr) {
      backdrop-filter: var(--nightread-backdrop) !important;
      -webkit-backdrop-filter: var(--nightread-backdrop) !important;
    }`;
  const shadowSheet = new CSSStyleSheet();
  shadowSheet.replaceSync(`@media screen {
    :is(img:not([src*=".svg" i], [src^="data:image/svg" i]), video, iframe, embed:not([type="application/pdf"]), object),
    [${FIX}="flip"] { filter: var(--nightread-undo) !important; }
    [${FIX}="flip"] [${FIX}="flip"] { filter: var(--nightread-dark) !important; }
    [${FIX}="flip"] [${FIX}="flip"] [${FIX}="flip"] { filter: var(--nightread-undo) !important; }
    [${FIX}="flip"][${DEEP}]:not(#nr, :modal, :popover-open) { filter: brightness(0.87) invert(1) hue-rotate(180deg) contrast(1.36) !important; }
    [${DEEP}]:not([${FIX}="flip"]) { filter: brightness(0.9) contrast(1.24) !important; }
    [${FIX}="flip"][${DEEP}="bright"]:not(#nr, :modal, :popover-open) { filter: contrast(1.2) var(--nightread-undo) !important; }
    [${DEEP}="bright"]:not([${FIX}="flip"]) { filter: contrast(1.2) !important; }
    [${SHADE}~="before"]:not([${FIX}="flip"])::before, [${SHADE}~="after"]:not([${FIX}="flip"])::after { filter: var(--nightread-undo) !important; }
    [${FIX}="flip"] :is(img, video, iframe, embed, object) { filter: none !important; }
    [${FIX}="flip"] [${FIX}="flip"] :is(img:not([src*=".svg" i], [src^="data:image/svg" i]), video, iframe, embed:not([type="application/pdf"]), object) {
      filter: var(--nightread-undo) !important;
    }
    img[${FIX}="ink"][${FIX}="ink"][${FIX}="ink"][${FIX}="ink"] { filter: none !important; }
    :is(img, image, video, iframe, embed, object)[${FIX}="undo"][${FIX}="undo"][${FIX}="undo"][${FIX}="undo"] { filter: var(--nightread-undo) !important; }
    :is(img, video, iframe, embed, object)[${FIX}="plain"][${FIX}="plain"][${FIX}="plain"][${FIX}="plain"] { filter: none !important; }
    [${FIX}="flip"][${BACKDROP}] {
      backdrop-filter: var(--nightread-redo) var(--nightread-backdrop) !important;
      -webkit-backdrop-filter: var(--nightread-redo) var(--nightread-backdrop) !important;
    }
    [${DIM}="undo"]:is(img, image, video, [${FIX}="flip"]):not(#nr#nr) { filter: brightness(0.74) var(--nightread-undo) !important; }
    [${DIM}="along"][${FIX}="flip"]:not(#nr#nr) { filter: brightness(0.68) var(--nightread-undo) !important; }
    [${DIM}="kept"]:not(#nr#nr) { filter: brightness(0.74) !important; }
    [${DIM}="undo"] [${FIX}="flip"]:not(#nr#nr) { filter: var(--nightread-dark) brightness(1.35) !important; }
    [${DIM}="undo"] [${FIX}="flip"] [${FIX}="flip"]:not(#nr#nr) { filter: brightness(0.74) var(--nightread-undo) !important; }
    [${DIM}="undo"] [${FIX}="flip"] [${FIX}="flip"][${DEEP}]:not(#nr#nr) { filter: brightness(0.74) invert(1) hue-rotate(180deg) contrast(1.6) !important; }
    [${FIX}="cleared"]:not(#nr#nr) { background: #fff !important; }
    [${FIX}="dims"]:not(#nr#nr)::before, [${FIX}="dims"]:not(#nr#nr)::after { background-color: rgb(255 255 255 / var(--nightread-scrim, 0.6)) !important; }
    [${FIX}="scrim"]:not(#nr#nr) { background: rgb(var(--nightread-tint, 255 255 255) / var(--nightread-scrim, 0.6)) !important; }
    [${OVER}]:not([${LIFT}]) { z-index: 1 !important; }
    [${FIX}="flip"][${LIFT}] { z-index: var(--nightread-z) !important; }
    [${FIX}="flip"][${LIFT}="still"] { position: relative !important; }
    [${BEHIND}] { clip-path: var(--nightread-cut) !important; }
    [${ABOVE}] { isolation: isolate !important; }
    [${CAST}]:not([${FIX}="flip"]) { box-shadow: var(--nightread-cast) !important; }${TOP_LAYER}
  }`);

  const observer = new MutationObserver((records) => {
    touched = true;
    const loaded = document.readyState !== 'loading'; // (until then it is the page itself coming in)
    for (const r of records) {
      if (r.attributeName === 'class') classChanged(r.target);
      if (r.type === 'childList') {
        for (const n of r.addedNodes) {
          if (n.nodeType !== Node.ELEMENT_NODE) continue;
          if (queue.get(n) !== true) queue.set(n, ARRIVED);
          if (loaded) {
            arrivals.delete(n);
            arrivals.set(n, 3);
            if (r.target === document.body) dimSoon(n);
            else dimFixed(n);
          }
          if (n.tagName === 'STYLE') newStyles();
        }
      } else if (r.target === root) {
        if (active && !root.hasAttribute(ON)) root.setAttribute(ON, ''); // page wiped our switch
        if (r.attributeName !== ON) restyled.add(root);
      } else {
        checked.delete(r.target);
        if (!queue.has(r.target)) queue.set(r.target, false);
        if (r.attributeName === 'style' && r.target.style?.position === 'fixed' && !r.target.hasAttribute(FIX)) dimFixed(r.target);
        // (Often the layer is there from the start, and only shown now.)
        if (r.target.parentElement === document.body && !r.target.childElementCount && !r.target.hasAttribute(FIX)) dimSoon(r.target);
        // A new class or inline style can restyle everything inside the element, and its
        // neighbours too (".open + .panel"), so its parent is looked through again later.
        if (r.attributeName !== 'src' && r.attributeName !== 'srcset') restyled.add(r.target.parentElement || r.target);
        // Inside a flipped block, opening something (a class, hidden or aria-expanded
        // change) can reveal a fixed menu anywhere in it, so look through all of it.
        // Inline style changes don't count: carousels and animations fire them constantly.
        const block = r.attributeName !== 'style' && r.target.closest?.(`[${FIX}="flip"]`);
        if (block) recheckInside(block);
      }
    }
    if (parkedFixed.size || parkedMedia.size || parkedBlocks.size) checkParkedSoon();
    mendSoon();
    pump();
  });

  // A class set on a bar that stays in the window, or on something around it, can change the look of everything in it, and
  // nothing else says so: a menu in white over a photo that turns into dark words on white as soon as the page is
  // scrolled (zoom.us) was dark on dark until the next look. Such a bar is looked through again right after, and
  // once more when a fade has had time to end.
  const bars = new Set(); // things of no great height that are fixed to the window, or stay in it
  const MAX_BARS = 40;
  const classSeen = new WeakMap(); // element -> its class when this was last asked (some pages set the same one at every frame)
  const reclassed = new Set();
  let barTimer = 0;
  function classChanged(el) {
    const now = el.getAttribute('class') || '';
    if (classSeen.get(el) === now) return;
    classSeen.set(el, now);
    if (holding || reclassed.size > 50) return; // (nothing has been scrolled yet: see settle)
    reclassed.add(el);
    barTimer ||= setTimeout(() => {
      const these = lookThroughBars();
      barTimer = 0;
      if (these.length) setTimeout(() => lookThrough(these), 600);
    }, 60);
  }
  function lookThroughBars() {
    const these = new Set();
    for (const el of reclassed) {
      if (!el.isConnected) continue;
      if (/^(fixed|sticky)$/.test(getComputedStyle(el).position)) noteBar(el);
      for (const bar of bars) {
        if (!bar.isConnected) bars.delete(bar);
        else if (bar.contains(el)) these.add(el);
        else if (el.contains(bar)) these.add(bar);
      }
    }
    reclassed.clear();
    return lookThrough([...these]);
  }
  function lookThrough(these) {
    let left = 1500; // (elements; a menu can hold a whole site map)
    for (const el of active ? these : []) {
      if (!el.isConnected || !onScreen(el) || (left -= el.getElementsByTagName('*').length + 1) < 0) continue;
      recheckInside(el);
    }
    pump();
    return these;
  }
  function noteBar(el) {
    if (bars.has(el) || bars.size >= MAX_BARS) return;
    const r = el.getBoundingClientRect();
    if (r.width >= 100 && r.height > 0 && r.height <= 400) bars.add(el);
  }

  // A fixed menu or flyout parked off-screen inside a flipped block can slide in after
  // any change on the page (often a class on <body>, sometimes with a transition), and so
  // can a hidden picture (the next slide of a carousel, often fading in). So look again
  // right after the change, early in a transition, and once it has had time to run.
  let parkedCheck = 0;
  function checkParkedSoon() {
    if (parkedCheck) return;
    // (A page that is still loading changes all the time; once at the end of each stretch will do.)
    if (holding) {
      parkedCheck = setTimeout(() => {
        parkedCheck = 0;
        checkParked();
      }, 400);
      return;
    }
    parkedCheck = requestAnimationFrame(() => {
      checkParked();
      setTimeout(checkParked, 120);
      setTimeout(() => {
        parkedCheck = 0;
        checkParked();
      }, 400);
    });
  }
  function checkParked() {
    for (const el of parkedFixed) {
      if (!el.isConnected) parkedFixed.delete(el);
      else if (onScreen(el)) {
        parkedFixed.delete(el);
        checked.delete(el);
        queue.set(el, false); // it will un-flip whatever is around it
      }
    }
    for (const el of parkedBlocks) {
      if (el.isConnected && !el.checkVisibility()) continue;
      parkedBlocks.delete(el);
      if (!el.isConnected) continue;
      checked.delete(el);
      if (!queue.has(el)) queue.set(el, false);
    }
    for (const el of parkedMedia) {
      if (!el.isConnected) parkedMedia.delete(el);
      else if (el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !isFaint(el)) {
        parkedMedia.delete(el);
        checked.delete(el);
        if (!queue.has(el)) queue.set(el, false); // what's laid over it is looked at now
      }
    }
    pump();
  }
  const onScreen = (el) => {
    if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const r = el.getBoundingClientRect();
    return r.width > 1 && r.height > 1 && r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight;
  };
  const staysPut = (el) => {
    const own = el.computedStyleMap?.();
    const box = el.getBoundingClientRect();
    return !!own && box.width < 400 && box.height < 100 && ['left', 'top', 'right', 'bottom'].every((side) => own.get(side)?.value === 'auto');
  };

  const watch = (node) =>
    observer.observe(node, {
      childList: true, subtree: true, attributes: true,
      attributeFilter: ['class', 'style', 'hidden', 'open', 'aria-expanded', 'src', 'srcset', ON],
    });

  function startScanning() {
    watch(root);
    rescan();
  }

  function rescan() {
    if (!active) return;
    checked = new WeakSet();
    aside.clear();
    putAside = new WeakSet();
    queue.set(root, true);
    pump();
  }

  function stopScanning() {
    observer.disconnect();
    queue.clear();
    urgent.clear();
    arrivals.clear();
    parkedMedia.clear();
    parkedBlocks.clear();
    unseen.disconnect();
    awaitingView.clear();
    paused.length = 0;
    popupStart = null;
    walker = null;
  }

  let askedAt = 0;
  function pump() {
    if (pumping || (!queue.size && !urgent.size && !again.size && !walker)) return;
    pumping = true;
    askedAt = performance.now();
    requestIdleCallback(work, { timeout: 300 });
  }

  // Something fixed to the window that arrives while a long page is still being looked
  // through (a cookie bar) is looked through first; the page is picked up again after it.
  const paused = [];
  const arrivals = new Map(); // elements added to the page lately -> how many more times to ask
  function popupsFirst() {
    for (const el of arrivals.keys()) if (arrivals.size > 200) arrivals.delete(el);
    if (!(walker || queue.size > 40) || !arrivals.size || paused.length > 20) return;
    for (const [el, left] of [...arrivals].slice(-30).reverse()) { // (the newest first)
      left > 1 && el.isConnected && !checked.has(el) ? arrivals.set(el, left - 1) : arrivals.delete(el);
      if (!el.isConnected || checked.has(el)) continue;
      const popup = [el, ...[...el.children].slice(0, 5), ...[...el.children].slice(0, 3).flatMap((c) => [...c.children].slice(0, 2))].some((e) => {
        const r = e.getBoundingClientRect();
        return r.width >= 100 && r.height >= 30 && r.bottom > 0 && r.top < innerHeight && getComputedStyle(e).position === 'fixed';
      });
      if (!popup) continue;
      arrivals.delete(el);
      queue.delete(el);
      if (walker) paused.push(walker);
      walker = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT);
      popupStart = el;
      return;
    }
  }
  let popupStart = null;

  // While a page is still loading it is looked through again each time its styles change, and most
  // of it can't be seen yet. So until it has settled, what lies well below the window is put
  // aside, and looked at once, at the end, or as soon as anything is scrolled.
  let holding = document.readyState !== 'complete';
  const aside = new Set();
  let putAside = new WeakSet(); // the same, and everything found inside
  function tooFar(el) {
    if (!holding || !(el instanceof HTMLElement) || el === document.body) return false;
    if (!putAside.has(el.parentElement)) {
      const r = el.getBoundingClientRect();
      if (!r.height || !r.width || r.top < innerHeight * 1.5) return false;
      aside.add(el);
    }
    putAside.add(el);
    return true;
  }
  function letGo() {
    if (!holding) return;
    holding = false;
    for (const el of aside) queue.set(el, ARRIVED);
    aside.clear();
    if (active) pump();
  }
  document.addEventListener('scroll', letGo, { capture: true, passive: true, once: true });
  document.addEventListener('DOMContentLoaded', () => setTimeout(letGo, 4000), { once: true });

  let began = false;
  function work(deadline) {
    pumping = false;
    boxes.clear();
    // What the page's styles were when the first look at it began: if they are the same at load,
    // there is no need to look at everything again (see settle).
    if (!began && document.body) {
      began = true;
      whatMoved();
    }
    sortAgain();
    popupsFirst();
    // (A page so busy that it leaves no time over would stay half done for long. There, a turn lasts up
    // to an eighth of the time it was waited for.)
    const stop = performance.now() + Math.max(deadline.timeRemaining(), deadline.didTimeout ? Math.min(60, Math.max(8, (performance.now() - askedAt) / 8)) : 6);
    const pending = new Map(); // element -> new FIX value
    // Whether each element sits in an inverted part of the page, worked out once per pass
    // and started over whenever what's flipped changes.
    const invertedMemo = new Map();
    const setPending = pending.set.bind(pending);
    pending.set = (el, fix) => {
      invertedMemo.clear();
      if (/^(cleared|scrim|dims)$/.test(fix || '')) gaveUp = true;
      return setPending(el, fix);
    };
    const alone = new Set(); // elements looked at without their contents
    darkPage = null; // asked at most once per pass (see keepLightText)
    let wroteStyle = false;
    for (let count = 0; count++ % 8 || performance.now() < stop; ) {
      let node;
      if (again.size) sortAgain();
      if (urgent.size) {
        [node] = urgent;
        urgent.delete(node);
        if (!node.isConnected) continue;
        alone.add(node);
      } else if (popupStart) {
        node = popupStart; // (a walker starts after its own root)
        popupStart = null;
      } else if (walker) {
        node = walker.nextNode();
        // SVG drawings go dark with the page as they are, so each is stepped over whole.
        // (Asking the browser to filter them out costs a call back into this script for
        // every element on the page.)
        while (node instanceof SVGElement || (node && tooFar(node))) node = afterSubtree(walker);
        if (!node) {
          walker = paused.pop() || null;
          continue;
        }
        if (arriving.has(walker) && checked.has(node)) continue;
      } else {
        const next = nextInLine();
        if (next.done) break;
        const [n, deep] = next.value;
        queue.delete(n);
        if (!n.isConnected || (deep && (checked.has(n) || tooFar(n)))) continue;
        if (deep) {
          walker = document.createTreeWalker(n, NodeFilter.SHOW_ELEMENT);
          if (deep === ARRIVED) arriving.add(walker);
        } else alone.add(n);
        node = n;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        checked.add(node); // a shadow root
        continue;
      }
      try {
        inspect(node, pending, invertedMemo);
      } catch (err) {
        // One odd element on someone else's page mustn't stall the rest of the scan.
        console.debug('Night Reader skipped an element', node, err);
      }
    }
    // A block kept as designed that blurs what's behind it (a frosted caption, a see-through
    // header) would see the page through its own filter too; night.css turns what it sees
    // back first, given the block's own blur in --nightread-backdrop. Read those blurs
    // before writing anything, so styles are worked out once.
    const blurs = new Map();
    for (const [el, fix] of pending) {
      if (fix !== 'flip' || el.hasAttribute(BACKDROP)) continue;
      const style = getComputedStyle(el);
      const blur = style.backdropFilter || style.webkitBackdropFilter;
      if (blur && blur !== 'none') blurs.set(el, blur);
    }
    for (const [el, fix] of pending) {
      const flipped = el.getAttribute(FIX) === 'flip';
      if (/^(scrim|dims)$/.test(fix || '')) {
        dimAsMuch(el);
        wroteStyle = true;
      }
      fix ? el.setAttribute(FIX, fix) : el.removeAttribute(FIX);
      if (blurs.has(el)) {
        el.style.setProperty('--nightread-backdrop', blurs.get(el));
        el.setAttribute(BACKDROP, '');
        wroteStyle = true;
      } else if (fix !== 'flip' && el.hasAttribute(BACKDROP)) {
        el.removeAttribute(BACKDROP);
        el.style.removeProperty('--nightread-backdrop');
        wroteStyle = true;
      }
      // Everything drawn inside now sits in a different filter, so look through it again,
      // unless it's about to be looked through anyway; a web component's contents always.
      // (So is light text lying straight on a layer that has just become a popup's dimming.)
      if ((flipped !== (fix === 'flip') || (fix === 'scrim' && el.childElementCount)) && (alone.has(el) || shadowOf(el))) recheckInside(el);
      if (fix !== 'flip' && el.hasAttribute(LIFT)) {
        el.removeAttribute(LIFT);
        el.style.removeProperty('--nightread-z');
        liftTo.delete(el);
        wroteStyle = true;
      }
    }
    for (const [el, deep] of deepPending) if (el.getAttribute(DEEP) !== deep) deep === null ? el.removeAttribute(DEEP) : el.setAttribute(DEEP, deep);
    deepPending.clear();
    for (const d of keptDrawings) if (!d.parentElement?.closest(`[${FIX}="flip"]`)) d.setAttribute(FIX, 'flip');
    keptDrawings.clear();
    for (const [el, shade] of shadePending) {
      if (shade) shades++;
      shade ? el.setAttribute(SHADE, shade) : el.removeAttribute(SHADE);
      if (alone.has(el)) recheckInside(el); // light text lying on that layer
    }
    shadePending.clear();
    for (const [el, dim] of dimPending) dim ? el.setAttribute(DIM, dim) : el.removeAttribute(DIM);
    dimPending.clear();
    for (const el of liftPending) {
      const lift = liftTo.get(el);
      if (!lift || !el.isConnected || el.getAttribute(FIX) !== 'flip') continue;
      el.style.setProperty('--nightread-z', lift.z);
      el.setAttribute(LIFT, lift.still ? 'still' : '');
      wroteStyle = true;
    }
    liftPending.clear();
    for (const [el, cut] of behindPending) {
      if (cut) el.style.setProperty('--nightread-cut', cut);
      else el.style.removeProperty('--nightread-cut');
      el.toggleAttribute(BEHIND, !!cut);
      wroteStyle = true;
      if (cut) mendSoon(100); // what was kept for the part that is gone
    }
    behindPending.clear();
    for (const [el, cast] of castPending) {
      el.style.setProperty('--nightread-cast', cast);
      el.setAttribute(CAST, '');
      wroteStyle = true;
    }
    castPending.clear();
    for (const el of overPending) el.setAttribute(OVER, '');
    overPending.clear();
    for (const el of abovePending) el.setAttribute(ABOVE, '');
    abovePending.clear();
    // Those inline styles are Night Reader's own; they aren't the page changing.
    if (wroteStyle) observer.takeRecords();
    pump();
  }

  // A popup's dimming layer dims about as much as the page meant it to: always the same amount
  // was far too much for a light one (boostmobile.com) and too little for a heavy one.
  function dimAsMuch(el) {
    const own = scrimColour.get(el)?.[3] ?? 0;
    if (own >= 0.1) el.style.setProperty('--nightread-scrim', Math.min(0.85, own).toFixed(2));
    // (A strong colour is kept: the blue my.nremt.org lays over its photo.)
    const c = scrimColour.get(el);
    if (own >= 0.1 && Math.max(c[0], c[1], c[2]) - Math.min(c[0], c[1], c[2]) >= 40) el.style.setProperty('--nightread-tint', beforeInverted(c).map(Math.round).join(' '));
  }
  // A see-through colour with a see-through gradient over it, taken together.
  function withGradient(colour, image) {
    const stops = coloursIn(image);
    const over = stops.reduce((sum, c) => sum + c[3], 0) / (stops.length || 1);
    const both = 1 - (1 - colour[3]) * (1 - over);
    if (!over || !both) return colour;
    return [0, 1, 2].map((k) => (stops.reduce((sum, c) => sum + c[k] * c[3], 0) / stops.length + colour[k] * colour[3] * (1 - over)) / both).concat(both);
  }

  // Some popups dim the page with a shadow that reaches past the window on every side
  // (capitalgroup.com's cookie notice). Dark, it would invert into a white haze over everything.
  const castPending = new Map(); // popup -> the shadow to give it instead
  function dimByShadow(el, style) {
    let found = false;
    const cast = style.boxShadow.replace(/(rgba?\([^)]*\)) (0px 0px 0px (\d+)[\d.]*px)/g, (all, colour, size, reach) => {
      const c = toRGBA(colour);
      if (+reach < Math.min(innerWidth, innerHeight) * 0.9 || c[3] < 0.1 || !isDark(c)) return all;
      found = true;
      return `rgb(255 255 255 / ${c[3]}) ${size}`;
    });
    if (found) castPending.set(el, cast);
  }

  // The next element after everything inside the walker's current one, or null at the end.
  function afterSubtree(walker) {
    for (;;) {
      const next = walker.nextSibling();
      if (next) return next;
      if (!walker.parentNode()) return null;
    }
  }

  function flipAround(el, fixOf) {
    for (let a = composedParent(el); a && a !== root; a = composedParent(a)) if (fixOf(a) === 'flip') return true;
    return false;
  }

  function inspect(el, pending, invertedMemo) {
    checked.add(el);
    const fixOf = (a) => (pending.has(a) ? pending.get(a) : a.getAttribute(FIX));
    // Does el sit inside an odd number of filters (the page's, plus flips around it)?
    // Climbs only as far as an element already answered in this pass, then fills in the
    // answers on the way back down, so a deep page isn't climbed once per element.
    const insideInverted = () => {
      const chain = [];
      let above = null; // the nearest element above the chain whose answer is known
      let inverted = true;
      for (let a = el; ; ) {
        const known = invertedMemo.get(a);
        if (known !== undefined) {
          above = a;
          inverted = known;
          break;
        }
        chain.push(a);
        const parent = composedParent(a);
        if (!parent || parent === root) break;
        a = parent;
      }
      for (let i = chain.length - 1; i >= 0; i--) {
        inverted = above ? (fixOf(above) === 'flip' ? !inverted : inverted) : true;
        invertedMemo.set(chain[i], inverted);
        above = chain[i];
      }
      return inverted;
    };

    const shadow = shadowOf(el);
    if (shadow) {
      // A web component's contents are drawn inside every block around it, so they're
      // looked at again whenever one of those blocks flips.
      const inner = insideInverted() !== (el.getAttribute(FIX) === 'flip');
      if (shadowInverted.get(shadow) !== inner) {
        shadowInverted.set(shadow, inner);
        checked.delete(shadow);
      }
      if (!checked.has(shadow)) {
        if (!shadow.adoptedStyleSheets.includes(shadowSheet)) {
          shadow.adoptedStyleSheets.push(shadowSheet);
          shadow.addEventListener('load', onImageLoad, true); // load events stay inside the shadow root
        }
        watch(shadow);
        queue.set(shadow, true);
      }
    } else if (el.localName.includes('-')) awaitShadow(el);
    if (el === document.body) {
      // Its own ::before or ::after can be a popup's dimming (dlsite.com) or the page's dark
      // backdrop; neither may turn light.
      if (/^(dims|curtain)$/.test(el.getAttribute(FIX))) return;
      const dimmer = ['::before', '::after'].find((p) => {
        const s = getComputedStyle(el, p);
        return s.position === 'fixed' && drawsDarkLayer(s, true) && parseFloat(s.width) >= innerWidth * 0.9 && parseFloat(s.height) >= innerHeight * 0.9;
      });
      if (dimmer) scrimColour.set(el, toRGBA(getComputedStyle(el, dimmer).backgroundColor));
      const curtain = dimmer ? null : bodyCurtain();
      if (dimmer || (curtain && luminance(curtain.colour) < 0.35)) pending.set(el, dimmer ? 'dims' : 'curtain');
      return;
    }
    if (el instanceof SVGElement) settlePhotos(outerDrawing(el), pending, fixOf);
    if (el === root || el instanceof SVGElement) return;
    const unflipAround = (keep) => {
      for (let a = composedParent(el); a && a !== root; a = composedParent(a)) {
        if (fixOf(a) !== 'flip' || keep(a)) continue;
        held.set(a, getComputedStyle(el).position === 'fixed' ? new WeakRef(el) : true);
        pending.set(a, null);
        checked.delete(a);
        queue.set(a, false); // a plain dark colour is cleared instead
        recheckInside(a); // what's inside now sits in the inverted page again
      }
    };
    // A canvas (maps, charts, Google Docs) inverts nicely with the page, so a dark
    // block that's mostly canvas, like the black frame behind a map, stays unflipped.
    // Not so a canvas that is only decoration (gitlab.com's animated dots): it belongs to
    // the block it decorates.
    if (el.tagName === 'CANVAS' && !isDecoration(el)) {
      sized?.add(el);
      const area = (r) => r.width * r.height;
      const canvas = area(el.getBoundingClientRect());
      unflipAround((a) => canvas < area(a.getBoundingClientRect()) * 0.5);
    }
    if (MEDIA_TAGS.test(el.tagName)) {
      sized?.add(el);
      const placed = getComputedStyle(el);
      const back = placed.position === 'static' ? 0 : +placed.zIndex || 0;
      if (back < 0 || el.hasAttribute(BEHIND)) keepBehind(el, back, fixOf);
      const inverted = insideInverted();
      // What an image shows, not its src: a lazy image's src is often an SVG placeholder
      // while srcset or a <source> supplies the photo.
      const url = el.currentSrc || el.src || '';
      // SVG images (and thumbnails made from them) invert along with the page, as night.css
      // says, and so does a label on one, like a place name on a map; so do PDFs.
      // (Unless light words lie on it: then it is a dark backdrop, and stays one.)
      const asPage = (el.tagName === 'IMG' && looksSvg(url) && !darkArt.has(el) && !isDarkSvg(url, el) && !isPhotoSvg(url, el) && !(inverted && isWhiteSvg(url, el, fixOf))) || isPdf(el);
      let fix = null;
      let backdrop = false;
      if ((el.tagName === 'IMG' || el.tagName === 'VIDEO') && inverted) {
        // Only pictures shown as designed carry what's laid over them.
        if (!asPage || (el.tagName === 'IMG' && looksSvg(url))) noteBigPicture(el);
        if (!asPage) backdrop = flipOverlays(el, pending, fixOf, el.tagName === 'VIDEO' ? 'video' : url) === 'backdrop' ||
          (el.tagName === 'IMG' && isOpaque(url, el) && isBackdrop(url, el, el.getBoundingClientRect()));
        if (backdrop && fixOf(el) !== 'plain') recheckAgainst(el);
        else if (backdrop) bigPictures.delete(el);
        if (el.tagName === 'IMG') {
          // Logo- and icon-sized images only: photos are never dark ink on a clear background.
          const r = el.getBoundingClientRect();
          const small = r.width >= 8 && r.height >= 8 && r.width <= 600 && r.height <= 300;
          if ((small && isInk(url, el)) || (isBanner(r) && isLettering(url, el))) fix = 'ink';
        }
      }
      const dim = !fix && !backdrop && !asPage && (el.tagName === 'IMG' ? glares(url, el, el.getBoundingClientRect()) : el.tagName === 'VIDEO' && filmGlares(el, url)) ? (inverted ? 'undo' : 'kept') : null;
      if (dim !== el.getAttribute(DIM)) dimPending.set(el, dim);
      if (dim) dimAlong(el, [...(keptOver.get(el) || []), ...againstPicture], fixOf);
      // (A black logo that sticks out of the picture its block was kept for, with the words beside it.)
      if (!inverted && !asPage && el.tagName === 'IMG' && laidOver.size) {
        const r = el.getBoundingClientRect();
        if (r.width >= 8 && r.width <= 600 && r.height >= 8 && r.height <= 300 && besidePicture(el, fixOf) && (isInk(url, el) || isLettering(url, el))) fix = 'flip';
      }
      if (inverted && !asPage && !backdrop) {
        keepNextAbove(el);
        keepPlacedAbove(el);
      }
      fix ||= mediaFix(el, inverted && !asPage && !backdrop, fixOf);
      if (fix !== fixOf(el)) pending.set(el, fix);
    }
    // (A <picture> that was kept whole because it draws a dark layer over its photo is asked again: the block
    // around it may be kept since: cgtrader.com's opening picture.)
    if (SKIP_TAGS.test(el.tagName) && !(el.tagName === 'PICTURE' && overlays.has(el))) return;

    // A modal dialog that forbids any filter on itself, inline and with !important (Cookiebot's
    // cookie notice): night.css puts the filter on what is directly inside it instead.
    if (el.tagName === 'DIALOG' && el.style.getPropertyPriority('filter') === 'important') {
      const shell = el.matches(':modal') ? 'shell' : null;
      if (fixOf(el) !== shell) pending.set(el, shell);
      if (shell) return;
    }

    const style = getComputedStyle(el);
    // (Each of these is a question to the browser, and there are tens of thousands of elements
    // on a long page: what is needed more than once is asked once.)
    const position = style.position;
    const image = style.backgroundImage;
    const colour = style.backgroundColor;
    // (Nothing see-through in it, so it can't be a dark layer over something: see drawsDarkLayer.)
    const solid = colour === 'rgba(0, 0, 0, 0)' && (image === 'none' || coloursIn(image).every((c) => c[3] >= 0.95));
    // Something raised above the rest of the page (an open menu, a headline placed over a
    // picture) keeps its place even inside a block that is kept as designed.
    const z = position === 'static' ? 0 : +style.zIndex || 0;
    if (z > 0) {
      const sunk = raiseBlockAround(el, z, style, fixOf);
      if (sunk) unflipAround((a) => a !== sunk);
    }
    if (z < 0 || el.hasAttribute(BEHIND)) keepBehind(el, z, fixOf);
    if (z > 0 || position === 'fixed') sized?.add(el);
    if (position === 'fixed' || position === 'sticky') noteBar(el);
    const shaded = (position !== 'static' || el.hasAttribute(SHADE) || el.parentElement === document.body) && keepShade(el, style, insideInverted);
    if (el.hasAttribute(DEEP)) deepPending.set(el, null); // until it is found to need it still
    // A filter traps fixed children inside its box, so nothing around a visible one may
    // flip. Hidden or off-screen ones (a closed mobile menu, a cart flyout waiting at
    // the edge) are watched instead, and caught as soon as they come into view.
    if (position === 'fixed') {
      // One that sets no place of its own (a floating field label, progressive.com) stays
      // where it is inside a filtered block, so the block can still have its filter.
      if (style.boxShadow !== 'none' && !el.hasAttribute(CAST)) dimByShadow(el, style);
      if (staysPut(el)) sized?.add(el);
      else if (onScreen(el)) unflipAround(() => false);
      else parkedFixed.add(el);
      // A see-through dark layer over the whole window drawn by ::before or ::after (a cookie
      // notice's dimming) would invert into a white haze.
      if (style.backgroundColor === 'rgba(0, 0, 0, 0)' && fillsWindow(el.getBoundingClientRect())) {
        sized?.add(el);
        const drawnBy = insideInverted() && ['::before', '::after'].find((p) => drawsDarkLayer(getComputedStyle(el, p), true));
        if (drawnBy && !scrimColour.has(el)) scrimColour.set(el, toRGBA(getComputedStyle(el, drawnBy).backgroundColor));
        if (drawnBy || fixOf(el) === 'dims') {
          if (fixOf(el) !== 'dims') pending.set(el, 'dims');
          return;
        }
      }
    }

    // A filter also becomes what an absolutely placed child is measured from. Where that
    // moves one (mail.yahoo.com's buttons, placed from the foot of the section around), the
    // blocks in between can't have it.
    if (position === 'absolute' && el.computedStyleMap && flipAround(el, fixOf)) {
      let between = null;
      let a = composedParent(el);
      for (; a && a !== root && a !== document.body; a = composedParent(a)) {
        const s = getComputedStyle(a);
        if (s.position !== 'static' || s.transform !== 'none') break;
        if (fixOf(a) === 'flip') (between ||= []).push(a);
      }
      if (between) {
        const from = a && a !== root && a !== document.body ? a.getBoundingClientRect() : { left: -scrollX, top: -scrollY, right: innerWidth - scrollX, bottom: innerHeight - scrollY };
        const own = el.computedStyleMap();
        const set = ['left', 'top', 'right', 'bottom'].filter((side) => own.get(side)?.value !== 'auto');
        const moves = (b) => {
          const m = b.getBoundingClientRect();
          return set.some((side) => Math.abs(m[side] - from[side]) > 8);
        };
        if (set.length && between.some(moves)) unflipAround((b) => !between.includes(b) || !moves(b));
      }
    }

    // Laid over a photo: shown as designed along with it, whatever its own background.
    // If a block around it has since been kept as designed too (a whole carousel slide),
    // it already is, and flipping it again would turn it back.
    if (overlays.has(el) && !mustNotFlip(el)) {
      const fix = insideInverted() ? 'flip' : null;
      if (fixOf(el) !== fix) pending.set(el, fix); // (it may have just been queued in this pass)
      const bg = paintedColour(style);
      if (bg[3] > 0.9) settleDeep(el, style, bg, el.getBoundingClientRect(), fix === 'flip', insideInverted(), fixOf);
      return;
    }

    // Icons: a small drawing directly inside el, or el itself.
    const settleIcon = (icon, tone) => {
      let keep = false;
      if (insideInverted()) {
        if (tone === 'light') {
          sized?.add(el);
          keep = (onDarkPage(icon, fixOf) || overPicture(icon, fixOf, true)) && !blendsAway(icon);
          if (!keep && lightText.size < 3000) lightText.add(el);
        } else if (tone === 'dark') keep = overBigPicture(icon) && overPicture(icon, fixOf);
      } else if (tone === 'dark' && darkenedLayers.size) keep = overDarkened(icon, fixOf);
      if ((keep ? 'flip' : null) !== fixOf(icon)) pending.set(icon, keep ? 'flip' : null);
    };
    for (let c = el.firstElementChild, n = 0; c && n < 4; c = c.nextElementSibling, n++) {
      if (!(c instanceof SVGSVGElement)) continue;
      const r = c.getBoundingClientRect();
      if (r.width >= innerWidth * 0.5 && r.height >= 150) settleDrawing(c, r, insideInverted() !== (fixOf(el) === 'flip'), el, pending, fixOf);
      // (A name drawn in white, in a menu over a film or a dark block, is as wide as a word: creators.spotify.com.)
      if (r.width >= 6 && r.width <= MARK_MAX * 4 && r.height >= 6 && r.height <= MARK_MAX) settleIcon(c, drawingTone(c));
      if (r.width >= 24 && r.height >= 24) settlePhotos(c, pending, fixOf);
    }
    // (A whole section can have its edge cut by a mask: ezdriveohio.com.)
    const shape = (image !== 'none' || colour !== 'rgba(0, 0, 0, 0)') && isShape(style) && !(el.childElementCount && el.textContent.trim());
    const ownTone = !overlays.has(el) && (image !== 'none' || shape) ? iconTone(el, style, fixOf) : null;
    if (ownTone) {
      settleIcon(el, ownTone);
      return;
    }

    // Light text sitting straight on a page whose own background is dark (a dark page
    // carrying light cards, like Airbnb in dark mode): that background stays dark
    // here, so the text keeps its own colour too instead of turning dark-on-dark.
    // On a page whose own background is light, which is most pages, the question never
    // arises, so the text colour isn't even read.
    // (Words filled with a gradient are in its colour: diamondartclub.com's headline.)
    const filled = image !== 'none' && (style.webkitBackgroundClip === 'text' || style.backgroundClip === 'text');
    let inkColour;
    const ink = () => (inkColour ??= filled ? `rgb(${paintedColour(style).slice(0, 3).map(Math.round).join(', ')})` : style.color);
    const keepLightText = () => {
      if ((darkenedLayers.size || partlyDrawn.size || laidOver.size) && hasOwnText(el) && !insideInverted() && !isLight(ink())) {
        const turn = overDarkened(el, fixOf) || besidePicture(el, fixOf);
        if ((turn ? 'flip' : null) !== fixOf(el)) pending.set(el, turn ? 'flip' : null);
        return;
      }
      // (A child with `display: contents` has no box to put a filter on, so its text counts as el's.)
      // (Dark words, with no picture about and a light page: nothing to ask.)
      const text = (bigPictures.size > 0 || isLight(ink()) || (darkPage ??= baseCarriesLightText())) && (hasOwnText(el) || holdsValue(el) || (bigPictures.size > 0 && el.childElementCount === 1 && hasOwnText(el.firstElementChild) && getComputedStyle(el.firstElementChild).display === 'contents')) && insideInverted();
      const light = text && isLight(ink());
      if (light) sized?.add(el); // what lies behind it may still be loading
      // Dark text placed over a photo from elsewhere was as readable there as it will get, too.
      // Grey words on a dark page are easier to read as they are, too (narto-drama.com's menu).
      const grey = text && !light && (darkPage ??= baseCarriesLightText()) && luminance(toRGBA(ink())) > 0.22 && onDarkPage(el, fixOf);
      const keep = (grey || light ? grey || onDarkPage(el, fixOf) || onShade(el, fixOf) || overPicture(el, fixOf, true) : text && overBigPicture(el) && overPicture(el, fixOf)) && !(light && blendsAway(el));
      if (light && !keep && lightText.size < 3000) lightText.add(el);
      if (!keep) keptWords.delete(el);
      else if (!keptWords.has(el) && keptWords.size < 500) keptWords.set(el, 0);
      if ((keep ? 'flip' : null) !== fixOf(el)) pending.set(el, keep ? 'flip' : null);
      if (keep && !light && !grey && !el.hasAttribute(DIM)) for (const p of bigPictures) if (p.hasAttribute(DIM)) dimAlong(p, [el], fixOf);
      if (!keep && el.hasAttribute(DIM)) dimPending.set(el, null);
    };
    // A block that draws a photo, or a dark layer, behind its content with ::before or ::after.
    const keepDrawn = (drawn) => {
      const inverted = insideInverted();
      const fix = inverted && !mustNotFlip(el) && (drawn === 'dark' || (isOpaque(drawn, el) && !imageInfo(drawn, el)?.flat)) ? 'flip' : null;
      // (Mostly white, it is dimmed like any other: learning.therapeuticresearch.com.)
      const dim = fix && drawn !== 'dark' && glares(drawn, el, el.getBoundingClientRect()) ? 'undo' : null;
      if (dim !== el.getAttribute(DIM)) dimPending.set(el, dim);
      // (The photo may reach over a part of the block only: words beside it lie on the page.)
      if (drawn !== 'dark') notePart(el, fix ? pseudoPart(el, drawn) : null);
      if (fix === fixOf(el)) return;
      pending.set(el, fix);
      // (White words over it may belong to something else.)
      if (fix) drawn === 'dark' ? rereadLightText(el.getBoundingClientRect()) : noteBigPicture(el);
    };
    // Most elements on most pages paint nothing behind their content. Those are settled
    // here, before any of the slower questions below.
    if (image === 'none' && colour === 'rgba(0, 0, 0, 0)') {
      if (position === 'absolute' && !el.childElementCount && isDarkWedge(el, style)) {
        sized?.add(el);
        const fix = insideInverted() && !mustNotFlip(el) ? 'flip' : null;
        if (fix === fixOf(el)) return;
        pending.set(el, fix);
        if (fix) rereadLightText(el.getBoundingClientRect());
        return;
      }
      // (A bar with light words on it, like a menu, is kept whole, its icons and logo too.)
      const drawn = (position !== 'static' && pseudoPhoto(el, style)) || (shaded && el.getBoundingClientRect().height <= 200 && lightWords(el, style) ? 'dark' : null);
      if (!drawn) return keepLightText();
      sized?.add(el);
      keepDrawn(drawn);
      return;
    }
    sized?.add(el);
    if (filled) return keepLightText();
    // (The colour may only be there until such a photo is: usdairy.com's opening picture.)
    const over = image === 'none' && position !== 'static' ? pseudoPhoto(el, style) : null;
    if (over && over !== 'dark' && isOpaque(over, el)) return keepDrawn(over);

    // The first layer that's a picture rather than SVG (a play button can sit on top of it).
    const imageUrl = image === 'none' || (image.includes('url(') && veilOver(style)) ? undefined : [...image.matchAll(/url\("?(.*?)"?\)/g)].map((m) => m[1]).find((u) => !looksSvg(u) || isDarkSvg(u, el) || isPhotoSvg(u, el));
    // Not every picture is a photo. One tiled along a single side, or one that is really a
    // strip of colour saved as an image (the same in every row or every column), is a
    // texture or a column background: it goes dark with the page like any other background.
    // (A dark bar behind light words is no texture either, however low it is: emgr.efsllc.com's menu.)
    const darkBar = !!imageUrl && insideInverted() && isDarkBar(el, style, imageUrl);
    const darkGround = !!imageUrl && !darkBar && insideInverted() && isDarkGround(el, style, imageUrl);
    const texture = !!imageUrl && !darkBar && !darkGround && ((/^repeat-[xy]$/.test(style.backgroundRepeat) && !/cover|contain|100%|\b([4-9]\d\d|\d{4})px/.test(style.backgroundSize) && !fillsAlone(el, style, imageUrl)) || (!isJpeg(imageUrl) && !!imageInfo(imageUrl, el)?.flat && !imageInfo(imageUrl, el).deep));
    // Once tagged as a backdrop its computed colour is night.css's override, not its own.
    const bg = (/^(scrim|cleared)$/.test(el.getAttribute(FIX)) && scrimColour.get(el)) || paintedColour(style);
    // Nor is a mostly see-through picture laid over a solid colour of the element's own
    // (a faint pattern across a dark header): there the colour is the background, and it
    // decides, exactly as if the pattern weren't there.
    const pattern = !!imageUrl && !texture && bg[3] > 0.9 && !isJpeg(imageUrl) && (imageInfo(imageUrl, el)?.clear ?? 0) > 0.1;
    // Nor is an icon beside a row of text (myupmc.upmc.com): drawn small, on a much larger box.
    const emblem = !!imageUrl && isEmblem(el, style, imageUrl);
    const photo = !!imageUrl && !texture && !pattern && !emblem;
    // A popup's dimming layer waiting to be shown is dealt with while it is hidden, or the page
    // would sit behind a white haze until the next look.
    if (style.display === 'none' && image === 'none' && style.position === 'fixed' && !el.textContent.trim() && drawsDarkLayer(style) && insideInverted() &&
      (style.width === '100%' || style.width === '100vw' || (style.left === '0px' && style.right === '0px')) &&
      (style.height === '100%' || style.height === '100vh' || (style.top === '0px' && style.bottom === '0px'))) {
      scrimColour.set(el, bg);
      if (fixOf(el) !== 'scrim') pending.set(el, 'scrim');
      return;
    }
    // A see-through dark layer that isn't part of a picture found below: dimming behind a popup,
    // or a dark gradient over a video from elsewhere in the page. Inverted, it would be a white
    // haze. One with nothing in it is simply kept as designed. One that fills the window and
    // holds the popup itself can't be, so its colour is swapped for one that inverts to dark.
    // A wide one holding a page's opening text (nearpod.com) is kept along with that text.
    if (!imageUrl && (/^(fixed|absolute)$/.test(style.position) || image.includes('gradient(')) && (el.getAttribute(FIX) === 'scrim' || (!solid && drawsDarkLayer(style))) && insideInverted()) {
      const layer = el.getBoundingClientRect();
      const empty = !el.childElementCount && !el.textContent.trim();
      const wide = layer.width >= innerWidth * 0.6 && layer.height >= 200;
      const strong = Math.max(toRGBA(style.backgroundColor)[3], ...coloursIn(image).map((c) => c[3])) >= 0.3;
      const placed = style.position === 'fixed' || style.position === 'absolute';
      const whole = placed && (fillsWindow(layer) || (style.display === 'none' && el.getAttribute(FIX) === 'scrim'));
      const dim = whole && (!empty || image === 'none') ? 'scrim' :
        (empty ? placed && layer.width >= 100 && layer.height >= 60 : wide && strong) && !mustNotFlip(el) ? 'flip' : null;
      if (dim) {
        if (dim === 'scrim' && !scrimColour.has(el)) scrimColour.set(el, withGradient(bg, image));
        if (dim !== fixOf(el)) pending.set(el, dim);
        notePart(el, dim === 'flip' && !empty ? gradientPart(style, layer) : null);
        return;
      }
    }
    if (!imageUrl && !mustNotFlip(el) && insideInverted() && isDarkArt(el, style)) {
      if (fixOf(el) !== 'flip') pending.set(el, 'flip');
      return;
    }
    // A see-through dark gradient behind a block of text (a score panel) stays as it is.
    // (Or a tinted one behind light words: multistate.us. A faint tint behind dark words is no dark layer:
    // app.new.atlasfin.com.)
    // (Or behind a menu in white fixed to the window: thenationaldesk.com.)
    if (!photo && !solid && image.includes('gradient(') && (style.position !== 'fixed' || lightWords(el, style)) && drawsDarkLayer(style, false, 0.35) && ((drawsDarkLayer(style) && coloursIn(image).some((c) => c[3] >= 0.5)) || lightWords(el, style)) && insideInverted() && el.textContent.trim()) {
      const b = el.getBoundingClientRect();
      if (b.width >= 60 && b.height >= 20 && b.height <= innerHeight && !(style.position === 'fixed' && fillsWindow(b))) {
        // (It can't be kept if it holds a header fixed to the window: help.disneyplus.com. Then it dims instead.)
        const kept = mustNotFlip(el) ? 'scrim' : 'flip';
        if (kept === 'scrim') scrimColour.set(el, [0, 0, 0, Math.min(0.85, Math.max(0.35, ...coloursIn(image).map((c) => c[3])))]);
        if (fixOf(el) !== kept) pending.set(el, kept);
        notePart(el, kept === 'flip' ? gradientPart(style, b) : null);
        return;
      }
    }
    // A faint dark bar with white words on it, over a picture, is kept whole too (www.wicourts.gov's header).
    if (!photo && image === 'none' && bg[3] > 0.1 && bg[3] <= 0.3 && isDark(bg) && bigPictures.size && insideInverted() && !mustNotFlip(el) && lightWords(el, style)) {
      const b = el.getBoundingClientRect();
      if (b.width >= 200 && b.height >= 14 && b.height <= 300 && !!el.textContent.trim() && overBigPicture(el) && overPicture(el, fixOf, true)) {
        if (fixOf(el) !== 'flip') pending.set(el, 'flip');
        return;
      }
    }
    if (!photo && (bg[3] <= 0.1 || (bg[3] <= 0.3 && style.position !== 'fixed'))) return keepLightText();
    const inverted = insideInverted();

    const box = el.getBoundingClientRect();
    if (!box.width && !box.height && parkedBlocks.size < MAX_PARKED_MEDIA && !el.checkVisibility()) parkedBlocks.add(el);
    let fix = null;
    let cutOut = false;
    // A card drawn as a white picture, inside a block that is kept (bigideasmath.com's sign-in, on a
    // photo): dark like any other light card.
    if (photo && !inverted && !isJpeg(imageUrl) && box.width >= 48 && box.height >= 48 && !mustNotFlip(el) && el.textContent.trim() && imageInfo(imageUrl, el)?.paper) {
      notePart(el, null);
      if (fixOf(el) !== 'flip') pending.set(el, 'flip');
      return;
    }
    if (photo) {
      // Skip icon sprites and page-wide textures; keep anything photo-sized. A logo set
      // as a background image is still a logo, so dark ink stays inverted.
      const photoSized = darkBar || darkGround || box.width >= 48 && box.height >= 48 && (!(box.width > innerWidth * 0.9 && box.height > innerHeight * 1.5) || isPagePhoto(imageUrl, el, style, box) ||
        (bg[3] > 0.9 && isDark(bg) && !!imageInfo(imageUrl, el, true)?.deep)); // (a dark collage tiled behind a whole page is a dark page: kiwifarms.st)
      const ink = (box.width <= 600 && box.height <= 300 && isInk(imageUrl, el)) || (isBanner(box) && isLettering(imageUrl, el));
      // A mostly see-through picture (decorative stripes, a cut-out) isn't a backdrop:
      // kept as designed, its text would sit over the page's own background, which is
      // dark here. JPEGs can't be see-through; anything else is measured.
      // One that couldn't be measured (too big, or served through a redirect) is taken for a
      // photo when it fills a wide block: a real photo shown as a negative is the worse mistake.
      const facts = imageInfo(imageUrl, el);
      const unread = facts?.clear === 1 && facts.flat === undefined && !/\.(png|gif)([?#]|$)/i.test(imageUrl) &&
        ((box.width >= innerWidth * 0.6 && box.height >= 200) || (/\bcover\b/.test(style.backgroundSize) && box.width >= 150 && box.height >= 80)); // (quizhero.com's covers)
      // (With a dark layer of its own drawn over it, it can only be a photo with text on it.)
      // (On a page that is dark by design, a cut-out was drawn against that, and can stay: wtamu.edu's bison.)
      const seeThrough = !isJpeg(imageUrl) && !unread && !(box.width >= innerWidth * 0.6 && drawsDarkLayer(style)) && (facts?.clear ?? 0) > 0.1 && !onDarkPage(el, fixOf);
      // (If the frame around it draws a dark layer on top, the whole frame is kept instead.)
      // (A plain backdrop isn't kept either: it goes dark with the page.)
      // (Nor is one as smooth as that behind the words of a card, however narrow: www.texaslottery.com's results.)
      if (inverted && photoSized && !ink && !seeThrough && !isLightTile(style, imageUrl, el, box)) fix = /^(frame|backdrop)$/.test(flipOverlays(el, pending, fixOf, imageUrl)) || (isOpaque(imageUrl, el) && isBackdrop(imageUrl, el, box)) || (facts?.paper && el.textContent.trim()) || isWhiteGround(imageUrl, el, box) || (facts?.soft && isOpaque(imageUrl, el) && el.textContent.trim()) ? null : 'flip';
      // (A photo cut out along its edge, in a block with nothing in it, is a picture like any other:
      // achieve.macmillanlearning.com's opening picture. Dark words over it may lie where it is cut away.)
      // (Or one of a person, however much of it is cut away: the players of basketball.fantasysports.yahoo.com.)
      cutOut = seeThrough && inverted && photoSized && !ink && !facts.paper && facts.massed && ((facts.clear < 0.5 && facts.dusk >= 0.15) || (facts.shades && facts.clear < 0.85)) && !el.textContent.trim() && !mustNotFlip(el);
      if (cutOut) fix = 'flip';
    } else if (bg[3] > (inverted || isLight(style.color) ? 0.9 : 0.55) && box.width >= 24 && box.height >= 14 && !shape && !isIconInWindow(el, box)) {
      // Anything from a button or code block up to a whole dark page wrapper.
      const lum = luminance(bg);
      if (inverted && image === 'none' && lum < 0.2 && +style.opacity < 0.95 && /^(fixed|absolute)$/.test(style.position) && fillsWindow(box)) {
        // A dark layer dimming the whole window by its opacity: a backdrop, not a block.
        fix = 'scrim';
        scrimColour.set(el, bg);
      } else if (!inverted) {
        // A light card or button inside a block kept dark: darken it as well.
        // Except a strong colour (hulu.com's green buttons) whose lettering would suffer.
        const words = lum > 0.5 && !hasOwnText(el) ? firstWords(el) : null;
        const text = toRGBA(words ? getComputedStyle(words).color : style.color);
        const turned = contrastRatio(asInverted(bg), asInverted(text));
        // (A large tan panel isn't one: murdochs.com.)
        const strong = Math.max(bg[0], bg[1], bg[2]) - Math.min(bg[0], bg[1], bg[2]) > 90 || box.height <= 120;
        // (Nor is one light whose picture hides all of that colour, with light words over it: www.microsoft.com's offers.)
        if (words && luminance(text) > 0.4 && coveredByPicture(el, box) && lightWords(el, style)) fix = null;
        else if (lum > 0.75 || (lum > 0.5 && !(strong && turned < 5.5 && contrastRatio(bg, text) > turned))) fix = 'flip';
      } else if (lum < 0.2 || (lum < 0.6 && bg.base && (isDark(bg.base) || (lum < 0.45 && coloursIn(image).some((c) => c[3] > 0.9 && luminance(c) < 0.1))) && lightWords(el, style))) {
        // (Nor does a gradient that starts dark and ends light: new-innov.com.)
        // (Glows in light colours at the edges of a dark one, with light words, don't make it light:
        // diamondartclub.com's opening section.)
        // Already dark or darkish (a black hero, a dark-green header, a slate button, a
        // code block): keep it as designed, or it would turn into a light patch.
        fix = 'flip';
      } else if ((lum < 0.6 && box.height <= innerHeight * 3) || (lum < 0.85 && box.height <= 120 && Math.max(bg[0], bg[1], bg[2]) - Math.min(bg[0], bg[1], bg[2]) > 110)) {
        // Mid-tone colours, like a bright orange bar, can lose most of their contrast
        // inverted (it stays mid-orange while its black text turns white). Keep the
        // original only then; otherwise darker wins.
        // (The words may be inside, in a colour of their own.)
        const words = hasOwnText(el) ? null : firstWords(el);
        const text = toRGBA(words ? getComputedStyle(words).color : style.color);
        // (With nothing in it but a picture that covers it, the picture is looked at by itself: the blue
        // that Microsoft's sign-in for schools and firms has behind its photo.)
        const kept = !words && !hasOwnText(el) && box.height >= 300 && holdsOnlyPicture(el, box) ? 0 : contrastRatio(bg, text);
        const turned = contrastRatio(asInverted(bg), asInverted(text));
        // (A large light grey has no colour worth keeping: dark, its words can be read just as well, and
        // it may only be the ground for a lighter layer inside it, as at the top of aws.amazon.com/bedrock.)
        const dullGrey = lum > 0.4 && box.height > 120 && Math.max(bg[0], bg[1], bg[2]) - Math.min(bg[0], bg[1], bg[2]) < 40 && turned >= 3;
        // (A yellow as light as a school's gold menu bar gets the same margin as inside a dark block.)
        // (Nor has a block whose gradient is light where the words are: givamblog.com's opening section.)
        const first = image.includes('gradient(') && box.height > LOW_BAR ? (hasOwnText(el) ? el : words) : null;
        const t = first && wordsBox(first);
        const under = t && gradientAt(style, box, t.left + t.width / 2, t.top + t.height / 2);
        const light = !!under && under[3] > 0.9 && luminance(under) > 0.7 && !isLight(getComputedStyle(first).color);
        if (!dullGrey && !light && turned < (lum < 0.6 ? 4.5 : 5.5) && kept > turned) fix = 'flip';
      }
    } else if (inverted && (style.position !== 'fixed' || (!fillsWindow(box) && !!el.textContent.trim() && lightWords(el, style))) && image === 'none' && bg[3] > 0.3 && bg[3] <= 0.9 && isDark(bg) && !shape &&
      box.width >= 24 && box.height >= 14 && box.height <= innerHeight && (isLight(style.color) || !hasOwnText(el))) {
      // A see-through dark bar or label with light lettering stays as it is.
      // (So does a card of that kind fixed to the window: dreamina.capcut.com's news.)
      fix = 'flip';
    } else if (inverted && style.position === 'fixed' && bg[3] < 0.95 && isDark(bg)) {
      if (box.width >= innerWidth * 0.9 && box.height >= innerHeight * 0.9) {
        fix = 'scrim';
        scrimColour.set(el, bg);
      }
    }
    // (So is a wrapper as large as the window: app.jobtread.com.)
    // (Or one that runs from a light colour to a dark one: www.archives.gov, pale blue down to navy, with white words at its foot.)
    // (Once cleared, what it drew can't be read any more, so it is remembered.)
    if (inverted && !photo && box.width >= innerWidth * 0.9 && box.height >= innerHeight * 0.9 &&
      (image !== 'none' ? isTwoTone(style) || runsLightToDark(style) : twoToned.has(el) && el.getAttribute(FIX) === 'cleared')) {
      fix = 'cleared';
      if (image !== 'none') scrimColour.set(el, bg);
      twoToned.add(el);
    }
    if (fix === 'flip' && mustNotFlip(el)) {
      // It can't be kept as designed. Its picture inverts with the page, but a plain dark
      // colour needn't turn light: it is cleared to the page's charcoal instead.
      const tiled = style.backgroundRepeat === 'repeat' && style.backgroundSize === 'auto';
      // (So is a dark picture: charcoal is nearer to it than its negative.)
      // (And so is any photo that fills most of the window, as behind Adobe's sign-in: whatever is on it can
      // be read on charcoal. A see-through dark layer over one dims, instead of turning into a white haze.)
      const filling = photo && box.width >= innerWidth * 0.9 && box.height >= innerHeight * 0.6;
      fix = ((!photo || tiled) && bg[3] > 0.9 && luminance(bg) < 0.2) || filling || (photo && imageInfo(imageUrl, el, true)?.gloom) ? 'cleared' :
        !photo && image === 'none' && bg[3] > 0.3 && isDark(bg) ? 'scrim' : null;
      if (fix) scrimColour.set(el, bg);
    }
    if (photo || partlyDrawn.has(el)) notePart(el, photo && fix === 'flip' ? drawnPart(el, style, box, imageInfo(imageUrl, el)) : null);
    // Whatever is laid over a block kept dark (a transparent menu on a dark banner) goes with it.
    if (cutOut && !cutOuts.has(el)) rereadLightText(box);
    if (photo) cutOut ? cutOuts.add(el) : cutOuts.delete(el);
    if (fix === 'flip' && photo && !cutOut) noteBigPicture(el);
    if (fix === 'flip' && !photo && inverted && style.pointerEvents === 'none' && !el.textContent.trim()) quiet.add(el);
    if (fix === 'flip' && !photo && fixOf(el) !== 'flip') {
      if (inverted) rereadLightText(box);
      else if ((box.width >= 200 && box.height >= 100 && (style.position === 'absolute' || (style.position === 'relative' && !el.textContent.trim()))) ||
        (style.position === 'absolute' && box.width >= 80 && !el.textContent.trim()) || holdsValue(el)) {
        // A light layer behind the content of a block that is kept (ssa.gov's opening section), or a
        // field with its label lying over it (gmfinancial.com's sign-in): it goes dark, so the text
        // lying on it has to turn light. (Or a white pill behind a few words: discord.com's blog.)
        darkenedLayers.add(el);
        const around = composedParent(el);
        if (around) recheckInside(!holdsValue(el) && around.contains(el) && around.parentElement ? around.parentElement : around);
      }
    }
    if (fix === 'flip' && inverted && !photo) flipOverlays(el, pending, fixOf, 'solid');
    if (!photo || box.height <= LOW_BAR) settleDeep(el, style, bg, box, fix === 'flip', inverted, fixOf);
    // (One set inside a block that is kept needs it as much: shibboleth.fullerton.edu.)
    const dim = photo && (fix === 'flip' || (!fix && !inverted && !el.parentElement?.closest(`[${DIM}]`))) && glares(imageUrl, el, box) ? (fix ? 'undo' : 'kept') : null;
    if (dim !== el.getAttribute(DIM)) dimPending.set(el, dim);
    if (dim) dimAlong(el, againstPicture, fixOf);
    if (fix === 'flip') {
      keepNextAbove(el);
      keepPlacedAbove(el);
    }
    const was = fixOf(el);
    if (fix !== was) pending.set(el, fix);
    // (Words kept dark over a picture while its pixels weren't known yet are read again once it goes dark with the page.)
    if (photo && was === 'flip' && fix !== 'flip') recheckAgainst(el);
  }

  // A dark layer drawn by an element's ::before or ::after (the bar behind narto-drama.com's menu,
  // the gradient bmwusa.com's menu lies on) would turn into a light one. It can have the filter that
  // keeps it as designed to itself, so nothing else in the element is touched. Asked only of wide
  // elements that are placed, as the layer needs one to be measured from.
  function keepShade(el, style, insideInverted) {
    const box = el.getBoundingClientRect();
    let shade = null;
    // (Or a dark column down the side of the whole page: fitgirl-repacks.site, an old WordPress theme.)
    // (Or a shadow hung from an element of no height of its own: wheeloffortune.com.)
    if (!(style.position === 'fixed' && fillsWindow(box)) && box.width >= innerWidth * 0.5 && (box.height >= 30 || !box.height)) {
      const drawn = ['::before', '::after'].filter((p) => {
        const s = getComputedStyle(el, p);
        // (Or fixed to the window: the slanted blue panel on many RapidIdentity sign-ins.)
        if (s.content === 'none' || !/^(absolute|fixed)$/.test(s.position) || s.filter !== 'none' && !el.hasAttribute(SHADE)) return false;
        if (s.backgroundImage.includes('url(')) return isTopPhoto(el, style, s, box);
        // (A popup's dimming, drawn in front of everything, may still be waiting to fade in: godzilla.com.)
        if (inFront(s)) return fillsWindow({ width: parseFloat(s.width), height: parseFloat(s.height) }) && isDark(toRGBA(s.backgroundColor));
        if (style.position === 'static' && s.position !== 'fixed') return false; // (measured from something else)
        const high = parseFloat(s.height);
        if (high < (box.height ? Math.min(box.height * 0.9, 200) : 60) || parseFloat(s.width) < (high >= innerHeight * 0.9 ? 100 : box.width * 0.4)) return false;
        const colour = paintedColour(s);
        // (Or a gradient that is dark in part, under light words, in a block that can't be kept as a whole since it
        // holds something fixed to the window: zoom.us.)
        if (mustNotFlip(el) && coversBox(s) && coloursIn(s.backgroundImage).some((c) => c[3] > 0.9 && isDark(c)) && lightWords(el, style)) return true;
        return drawsDarkLayer(s, true) || (colour[3] > 0.9 && isDark(colour) && +s.opacity > 0.9);
      });
      if (drawn.length && insideInverted()) shade = drawn.map((p) => p.slice(2)).join(' ');
    }
    if (shade !== el.getAttribute(SHADE)) shadePending.set(el, shade);
    return !!shade;
  }
  // A dark photo drawn that way along a part of a block that is too high to be kept as a whole (pseudoPhoto):
  // sports.yahoo.com, behind the top of a page many windows high.
  function isTopPhoto(el, style, s, box) {
    if (style.position === 'static' || s.position !== 'absolute' || box.height <= innerHeight * 1.5 || +s.opacity < 0.9) return false;
    if (parseFloat(s.width) < box.width * 0.9 || parseFloat(s.height) < 200 || parseFloat(s.height) > innerHeight * 1.5) return false;
    const url = [...s.backgroundImage.matchAll(/url\("?(.*?)"?\)/g)].map((m) => m[1]).find((u) => !looksSvg(u));
    if (!url || !isOpaque(url, el)) return false;
    const facts = imageInfo(url, el, 'page');
    return !!facts?.deep && !facts.flat;
  }
  const inFront = (s) => s.position === 'fixed' && +s.zIndex > 0 && toRGBA(s.backgroundColor)[3] >= 0.1 && toRGBA(s.backgroundColor)[3] < 0.95;
  // Does el lie on such a layer, with nothing solid in between? (Asked of words below the window too,
  // where the browser can't say what is under them.)
  let shades = 0;
  function onShade(el, fixOf) {
    if (!shades && !shadePending.size) return false;
    const b = el.getBoundingClientRect();
    for (let a = el; a && a !== document.body && a !== root; a = composedParent(a)) {
      if (a !== el && shadeAt(a, b.left + b.width / 2, b.top + b.height / 2)) return true;
      if (a !== el && fixOf(a) === 'flip') return false;
      if (paintedColour(getComputedStyle(a))[3] > 0.6) return false;
    }
    return false;
  }
  // Does such a layer of e's lie at this point across the page? (A photo is asked for its height as well: it covers a part of the block only.)
  function shadeAt(e, x, y) {
    const shade = shadePending.has(e) ? shadePending.get(e) : e.getAttribute(SHADE);
    return !!shade && shade.split(' ').some((p) => {
      const s = getComputedStyle(e, '::' + p);
      if (inFront(s)) return false; // (nothing lies on that)
      const from = (s.position === 'fixed' ? 0 : e.getBoundingClientRect().left) + (parseFloat(s.left) || 0);
      if (s.backgroundImage.includes('url(')) {
        const top = e.getBoundingClientRect().top + (parseFloat(s.top) || 0);
        if (y < top || y > top + parseFloat(s.height)) return false;
      }
      return x >= from && x <= from + parseFloat(s.width);
    });
  }

  // A filter also makes a block one flat layer: whatever inside it was raised above the
  // rest of the page with a z-index (a menu that drops below a dark header, a headline
  // over a picture that comes later in the page) sinks back with the block, and the page
  // after it is drawn on top. So the block takes that layer itself. Only where sinking
  // would show: the raised thing reaches outside the block, or the block is laid over a
  // picture that comes after it.
  const ownLayer = (s) => (s.zIndex !== 'auto' && s.position !== 'static') || s.position === 'fixed' || s.position === 'sticky' ||
    s.opacity !== '1' || s.transform !== 'none' || s.filter !== 'none' || s.isolation === 'isolate' || s.mixBlendMode !== 'normal';
  function raiseBlockAround(el, z, style, fixOf) {
    // Nearly always there is no kept block above, so that is settled first; only then are
    // the styles in between worth reading.
    let block = null;
    for (let a = composedParent(el); a && a !== root && a !== document.body; a = composedParent(a)) {
      if (fixOf(a) === 'flip') {
        block = a;
        break;
      }
    }
    if (!block || (liftTo.get(block)?.z || 0) >= z) return;
    for (let a = composedParent(el); a !== block; a = composedParent(a)) {
      if (ownLayer(getComputedStyle(a))) return; // raised only within that layer, never above the page
    }
    const bs = getComputedStyle(block);
    if (bs.zIndex !== 'auto' && bs.position !== 'static') return; // the block has a layer of its own
    const still = bs.position === 'static';
    // A block that isn't positioned has to be, for a layer to apply; that moves nothing
    // unless the page gave it offsets it wasn't using.
    if (still && [bs.top, bs.right, bs.bottom, bs.left].some((v) => v !== 'auto')) return;
    if (bs.backgroundImage === 'none' && toRGBA(bs.backgroundColor)[3] > 0.9 && hiddenBetween(el, z, block)) return block;
    if (!comesFirst.has(block)) {
      const e = el.getBoundingClientRect();
      const b = block.getBoundingClientRect();
      const reachesOut = e.width > 0 && e.height > 0 && style.visibility !== 'collapse' &&
        (e.bottom > b.bottom + 4 || e.right > b.right + 4 || e.top < b.top - 4 || e.left < b.left - 4);
      if (!reachesOut) return;
    }
    z = Math.min(z, layerOver(block, comesFirst.get(block) || 0) - 1);
    if (z < 1 || (liftTo.get(block)?.z || 0) >= z) return;
    liftTo.set(block, { z, still });
    liftPending.add(block);
  }

  // The less common ways a block keeps everything in it together: a 3D carousel's perspective
  // (nationalgeographic.com), a mask, a blurred backdrop, a promise of a transform to come.
  const holdsLayers = (s) =>
    [s.perspective, s.clipPath, s.maskImage || s.webkitMaskImage, s.backdropFilter || s.webkitBackdropFilter, s.translate, s.rotate, s.scale].some((v) => v && v !== 'none') ||
    s.transformStyle === 'preserve-3d' || /layout|paint|strict|content/.test(s.contain) || /transform|perspective|opacity|filter|translate|rotate|scale|clip-path|mask/.test(s.willChange);

  // Has something from elsewhere in the page, laid over the block but under el, come out on top of
  // both (redwingshoes.com: a line of news across the middle of a bar hid the links at its ends)? No
  // layer for the block is right then, so it gives up its colour instead (FIX="cleared").
  function hiddenBetween(el, z, block) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    const top = r.width && x > 0 && y > 0 && x < innerWidth && y < innerHeight ? document.elementFromPoint(x, y) : null;
    if (!top || block.contains(top) || top.contains(block)) return false;
    const over = outerLayer(top, block);
    return over > 0 && over < z;
  }
  // The layer e is drawn in, next to block. (Of layers within layers, the outermost counts:
  // intakeq.com's opening picture.)
  function outerLayer(e, block) {
    let z = 0;
    for (let a = e; a && !a.contains(block); a = composedParent(a)) {
      const s = getComputedStyle(a);
      if (s.position !== 'static' && s.zIndex !== 'auto') z = +s.zIndex;
      else if (ownLayer(s) && !a.hasAttribute(FIX)) z = 0;
    }
    return z;
  }

  // The other way round: something a page places behind everything (a negative z-index) from
  // inside a block that is kept. The block's filter holds it in, so it would come out on top of
  // the page around the block (enterprise.com: a blank picture as large as the window, set in the
  // header, hid the booking form). It is cut off at the block's edge, or altogether where the
  // block's own background was in front of it.
  function keepBehind(el, z, fixOf) {
    let cut = null;
    for (let a = composedParent(el); z < 0 && a && a !== root && a !== document.body; a = composedParent(a)) {
      const s = getComputedStyle(a);
      const kept = fixOf(a) === 'flip';
      const layer = (s.zIndex !== 'auto' && s.position !== 'static' && !a.hasAttribute(LIFT)) || /fixed|sticky/.test(s.position) ||
        s.opacity !== '1' || s.transform !== 'none' || s.isolation === 'isolate' || s.mixBlendMode !== 'normal' || (!kept && s.filter !== 'none');
      if (layer || (!kept && holdsLayers(s))) break; // it never got further back than this
      if (!kept) continue;
      const e = el.getBoundingClientRect();
      const b = a.getBoundingClientRect();
      if (paintedColour(s)[3] > 0.9) cut = 'inset(100%)';
      else if (e.bottom > b.bottom + 8 || e.right > b.right + 8 || e.top < b.top - 8 || e.left < b.left - 8) {
        cut = `inset(${[b.top - e.top, e.right - b.right, e.bottom - b.bottom, b.left - e.left].map((v) => Math.max(0, Math.round(v)) + 'px').join(' ')})`;
      }
      break;
    }
    if (cut === (el.hasAttribute(BEHIND) ? el.style.getPropertyValue('--nightread-cut') : null)) return;
    behindPending.set(el, cut);
  }

  // A filter also draws a block, or a picture, above everything after it that isn't placed: a
  // white card pulled up over the dark band before it (usa.gov, lending.sba.gov) went under that
  // band. Whatever comes next in the page and reaches into the block is given a layer of its own.
  function keepNextAbove(block) {
    const b = block.getBoundingClientRect();
    if (b.width < 200 || b.height < 40) return;
    const into = (r) => r.height > 0 && r.width > 0 && r.top < b.bottom - 6 && r.bottom > b.top + 6 && r.left < b.right - 6 && r.right > b.left + 6;
    for (let a = block, depth = 0; a && a !== document.body && a !== root && depth < 8; a = composedParent(a), depth++) {
      const s = getComputedStyle(a);
      // Placed, or a layer already: the page itself draws it above what follows.
      if (s.position !== 'static' || s.opacity !== '1' || s.transform !== 'none' || s.isolation === 'isolate' || s.mixBlendMode !== 'normal') return;
      let looked = 0;
      for (let next = a.nextElementSibling; next && looked < 3; next = next.nextElementSibling) {
        if (SKIP_TAGS.test(next.tagName) || !next.checkVisibility()) continue;
        looked++;
        const level = [next];
        for (let i = 0; i < level.length && i < 40; i++) {
          const e = level[i];
          if (!into(e.getBoundingClientRect())) level.push(...[...e.children].slice(0, 4));
          else if (getComputedStyle(e).position === 'static' && !e.hasAttribute(ABOVE)) {
            // (A layer would hold in what is raised above the rest of the page already: www.deltadental.com's
            // cards, in front of a dark gradient.)
            if (raisedWithin(e)) level.push(...[...e.children].slice(0, 4));
            else abovePending.add(e);
          }
        }
      }
    }
  }

  function raisedWithin(e) {
    const level = [...e.children].slice(0, 4);
    for (let i = 0; i < level.length && i < 12; i++) {
      const s = getComputedStyle(level[i]);
      if (s.position !== 'static' && +s.zIndex > 0) return true;
      if (!ownLayer(s)) level.push(...[...level[i].children].slice(0, 4));
    }
    return false;
  }

  // And above the placed things before it: a badge in the corner of a product's picture (garmin.com)
  // went under that picture.
  function keepPlacedAbove(block) {
    const b = block.getBoundingClientRect();
    if (b.width < 60 || b.height < 40) return;
    for (let a = block, depth = 0; a && a !== document.body && a !== root && depth < 6; a = composedParent(a), depth++) {
      const s = getComputedStyle(a);
      if (s.position !== 'static' || s.opacity !== '1' || s.transform !== 'none' || s.isolation === 'isolate' || s.mixBlendMode !== 'normal') return; // in front by design
      let looked = 0;
      for (let before = a.previousElementSibling; before && looked < 4; before = before.previousElementSibling) {
        if (SKIP_TAGS.test(before.tagName)) continue;
        looked++;
        // (However deep they are in a header that the picture is pulled up under: student.nevadaschoolclimate.org.)
        const level = [before];
        for (let i = 0; i < level.length && i < 40; i++) {
          const e = level[i];
          const es = getComputedStyle(e);
          const r = e.getBoundingClientRect();
          const across = Math.min(r.right, b.right) - Math.max(r.left, b.left);
          const down = Math.min(r.bottom, b.bottom) - Math.max(r.top, b.top);
          if (es.position === 'static') {
            if (i === 0 || (across >= 6 && down >= 6)) level.push(...[...e.children].slice(0, 5));
            continue;
          }
          if ((+es.zIndex || 0) !== 0 || e.hasAttribute(OVER)) continue;
          if (across < 6 || down < 6 || !e.checkVisibility()) continue;
          // A picture behind this one, or an empty band of colour (raised, it would cover the card that
          // comes later: passport.amazon.jobs). (The picture may be drawn as a background: the wall of posters on
          // www.hulu.com, behind the blue strip at its foot, came to lie over the headline, the prices and the buttons.)
          if (!e.textContent.trim() && across * down > b.width * b.height * 0.5 && (e.querySelector('img, video') || es.backgroundImage.includes('url(') || paintedColour(es)[3] > 0.9)) continue;
          overPending.add(e);
        }
      }
    }
  }

  // The lowest raised layer from elsewhere in the page that lies over part of this block (a card
  // on a photo): the block mustn't be raised past it.
  // (That doesn't go for the picture the block lies on, in a layer of its own: eventticketscenter.com.)
  function layerOver(block, picture) {
    const b = block.getBoundingClientRect();
    let lowest = Infinity;
    for (const fx of [0.15, 0.5, 0.85]) {
      for (const fy of [0.2, 0.5, 0.8]) {
        const x = b.left + b.width * fx;
        const y = b.top + b.height * fy;
        if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
        for (const e of document.elementsFromPoint(x, y).slice(0, 12)) {
          if (e === block || e.contains(block)) break;
          if (block.contains(e)) continue;
          const z = outerLayer(e, block);
          // (One placed after the block lies over it without any layer: the sign-in card on account.tecoenergy.com's photo.)
          if (z > picture || (!z && !comesFirst.has(block))) lowest = Math.min(lowest, z || 1);
        }
      }
    }
    return lowest;
  }

  const MEDIA_TAGS = /^(IMG|VIDEO|IFRAME|EMBED|OBJECT)$/;
  const svgFiles = new Set(); // addresses that turned out to be SVG files without saying so (the icons of www.microsoft.com)
  const namedSvg = (url) => /\.svg|^data:image\/svg/i.test(url);
  const looksSvg = (url) => namedSvg(url) || svgFiles.has(url);
  const isPdf = (el) => el.tagName === 'EMBED' && /^application\/pdf$/i.test(el.getAttribute('type') || '');

  // night.css gives media the undo filter at the top level, none inside a flipped block and
  // the undo again inside two; but filters stack along the drawing order, and CSS can't
  // count past two or see a flipped block outside the web component a picture sits in.
  // Where its answer comes out wrong, say it outright: FIX="undo" or FIX="plain".
  function mediaFix(el, wantUndo, fixOf) {
    let flips = 0; // flipped blocks around el that night.css can see
    for (let a = el.parentElement; a; a = a.parentElement) if (fixOf(a) === 'flip') flips++;
    const svgSrc = el.tagName === 'IMG' && namedSvg(el.getAttribute('src') || '');
    const cssUndo = !svgSrc && !isPdf(el) && flips !== 1;
    return wantUndo === cssUndo ? null : wantUndo ? 'undo' : 'plain';
  }

  // Icons laid over a picture were drawn against it, just like lettering (Gmail with a photo
  // theme: a menu of white icons over a sunset). Returns 'light', 'dark' or null for an element
  // that is nothing but a small icon: a drawing, a cut-out filled with colour, or a picture.
  const MARK_MAX = 72;
  function iconTone(el, style, fixOf) {
    const r = el.getBoundingClientRect();
    // (A name in white drawn as an SVG file is as wide as a word, like one drawn in the page itself.)
    if (r.width >= 8 && r.width <= MARK_MAX * 4 && r.height >= 8 && r.height <= MARK_MAX && style.backgroundImage.startsWith('url(') && toRGBA(style.backgroundColor)[3] < 0.1 && !hasOwnText(el)) {
      const file = /url\("?(.*?)"?\)/.exec(style.backgroundImage)[1];
      if (looksSvg(file)) return isWhiteSvg(file, el, fixOf) ? 'light' : null;
    }
    if (r.width < 6 || r.height < 6 || r.width > MARK_MAX || r.height > MARK_MAX || hasOwnText(el)) return null;
    if (isShape(style)) return isLight(style.backgroundColor) ? 'light' : 'dark';
    const url = /url\("?(.*?)"?\)/.exec(style.backgroundImage)?.[1];
    if (url && toRGBA(style.backgroundColor)[3] < 0.1) {
      const facts = imageInfo(url, el);
      return facts?.chalk ? 'light' : facts?.ink ? 'dark' : null;
    }
    return null;
  }
  // A white logo that is an SVG file, where light things were at home: on a dark page, on a dark block
  // that had to give up its colour (help.disneyplus.com), or on a photo. Its pixels are asked for only there.
  // (On most pages there is no such place, so none of them is looked at any further.)
  let gaveUp = false; // has any block on this page given up its colour, or become a popup's dimming?
  function isWhiteSvg(url, el, fixOf) {
    if (!looksSvg(url) || !(gaveUp || shades || shadePending.size || bigPictures.size || (darkPage ??= baseCarriesLightText()))) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.width > 600 || r.height > 200) return false;
    if (!onDarkPage(el, fixOf) && !onShade(el, fixOf) && !(overBigPicture(el) && overPicture(el, fixOf, true))) return false;
    // (Half of it can be in a colour, as long as nothing in it is dark: shibboleth.fullerton.edu, y2mate.gs.)
    const facts = imageInfo(url, el, 'svg');
    const drawn = 1 - (facts?.clear ?? 1);
    return !!facts && (facts.chalk || (facts.clear >= 0.15 && facts.glare >= drawn * 0.25 && facts.dusk < drawn * 0.1));
  }
  function drawingTone(svg) {
    const mark = svg.querySelector('path,circle,rect,line,polyline,polygon,use,ellipse');
    if (!mark) return null;
    const s = getComputedStyle(mark);
    const paint = s.fill !== 'none' && toRGBA(s.fill)[3] > 0.1 ? s.fill : s.stroke;
    return !paint || paint === 'none' || paint.startsWith('url(') ? null : isLight(paint) ? 'light' : 'dark';
  }
  // White words that take away from what is behind them (mix-blend-mode: onepay.com's menu) come out dark
  // on a light page, and turn light with it. Kept as designed they would be black there, which takes
  // nothing away, and nobody would see them.
  // (It works only within the layer it is in: with nothing painted there, they stay white.)
  function blendsAway(el) {
    let blender = null;
    for (let a = el; a && a !== root; a = composedParent(a)) {
      const s = getComputedStyle(a);
      if (blender && a !== blender && ownLayer(s)) {
        if (paintedColour(s)[3] > 0.6) return true;
        const t = el.getBoundingClientRect();
        const [x, y] = [t.left + t.width / 2, t.top + t.height / 2];
        return [...a.getElementsByTagName('*')].slice(0, 60).some((e) => {
          if (e.contains(el)) return false;
          const r = e.getBoundingClientRect();
          return x > r.left && x < r.right && y > r.top && y < r.bottom && (/^(IMG|VIDEO)$/.test(e.tagName) || paintedColour(getComputedStyle(e))[3] > 0.6);
        });
      }
      if (/^(difference|exclusion)$/.test(s.mixBlendMode)) blender = a;
    }
    return !!blender;
  }
  // What a text box holds is drawn in its own colour too.
  const holdsValue = (el) => (el.tagName === 'INPUT' && !/^(checkbox|radio|range|color|file|image|hidden)$/.test(el.type)) || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT';

  const coversBox = (style) => style.backgroundSize.split(', ').every((size) => /^(auto|cover|contain|100%|\d{4,}(\.\d+)?px|calc\(100% - \d\dpx\))( (auto|100%|\d{4,}(\.\d+)?px|calc\(100% - \d\dpx\)))?$/.test(size));
  // (Words that lie on a background of their own say nothing about el's: the black "Home" tab that
  // the gold menu bar of myui.uiowa.edu begins with. They will do only if there are no others.)
  function firstWords(el) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let others = null;
    for (let n, i = 0; i < 40 && (n = walk.nextNode()); i++) {
      const p = n.parentElement;
      if (n.data.trim().length < 3 || !p || SKIP_TAGS.test(p.tagName) || !p.checkVisibility()) continue;
      let a = p;
      while (a && a !== el && toRGBA(getComputedStyle(a).backgroundColor)[3] < 0.5) a = composedParent(a);
      if (!a || a === el) return p;
      others ||= p;
    }
    return others;
  }
  function coveredByPicture(el, box) {
    return [...el.querySelectorAll('img, video')].slice(0, 4).some((m) => {
      const r = m.getBoundingClientRect();
      return Math.min(r.right, box.right) - Math.max(r.left, box.left) >= box.width * 0.95 && Math.min(r.bottom, box.bottom) - Math.max(r.top, box.top) >= box.height * 0.95;
    });
  }
  function holdsOnlyPicture(el, box) {
    return el.childElementCount <= 3 && !el.textContent.trim() && [...el.children].some((c) => {
      const r = c.getBoundingClientRect();
      return r.width * r.height >= box.width * box.height * 0.5 && getComputedStyle(c).backgroundImage.includes('url(');
    });
  }
  // A background picture given a small size of its own, in a box that holds text beside it.
  // (Or one that is small by itself: the icons beside the words of many hospitals' MyChart sign-ins.)
  function isEmblem(el, style, url, asker = el) {
    if (!url || style.backgroundRepeat !== 'no-repeat') return false;
    const facts = /^(auto|auto auto)$/.test(style.backgroundSize) && !isJpeg(url) ? imageInfo(url, asker) : null;
    const drawn = facts?.w && facts.h ? [0, facts.w, facts.h] : /^([\d.]+)px(?: ([\d.]+)px| auto)?$/.exec(style.backgroundSize);
    if (!drawn || !el.textContent.trim()) return false;
    const box = el.getBoundingClientRect();
    const w = +drawn[1];
    const h = +(drawn[2] || w);
    return w <= 160 && h <= 160 && w * h < box.width * box.height * 0.35;
  }
  // A background picture that leaves part of its block empty: dark words there lie on the page, not on
  // the picture (a.carehealthsource.com's headline, above it). Returns where in the block it is drawn.
  const partlyDrawn = new Map(); // block kept as designed -> that part of it
  function drawnPart(el, style, box, facts) {
    if (!style.backgroundImage.startsWith('url(') || !/^no-repeat/.test(style.backgroundRepeat)) return null;
    const size = style.backgroundSize.split(', ')[0];
    const [, x, xUnit, y, yUnit] = /^(-?[\d.]+)(px|%) (-?[\d.]+)(px|%)/.exec(style.backgroundPosition) || [];
    if (!yUnit) return null;
    let w = box.width;
    let h = box.height;
    const px = /^([\d.]+)px ([\d.]+)px$/.exec(size);
    const share = /^([\d.]+)%(?: (?:auto|([\d.]+)%))?$/.exec(size); // (centerwellpharmacy.com: 53% of the width)
    if (px) [w, h] = [+px[1], +px[2]];
    else if (share) {
      w = box.width * share[1] / 100;
      h = share[2] ? box.height * share[2] / 100 : facts?.w ? w * facts.h / facts.w : box.height;
    }
    else if (size !== 'cover') {
      if (!facts?.w || !facts.h || !/^(contain|auto|auto auto)$/.test(size)) return null;
      const scale = size === 'contain' ? Math.min(w / facts.w, h / facts.h) : 1;
      [w, h] = [facts.w * scale, facts.h * scale];
    }
    const left = xUnit === 'px' ? +x : (box.width - w) * x / 100;
    const top = yUnit === 'px' ? +y : (box.height - h) * y / 100;
    return left > 24 || top > 24 || left + w < box.width - 24 || top + h < box.height - 24 ? { left, top, right: left + w, bottom: top + h } : null;
  }
  // The same for a photo that the block's ::before or ::after draws (submit.jotform.com's opening section: the
  // photo begins a third of the way across, and the headline lies beside it, on the page).
  function pseudoPart(el, url) {
    const box = el.getBoundingClientRect();
    for (const p of ['::before', '::after']) {
      const s = getComputedStyle(el, p);
      if (s.content === 'none' || s.position !== 'absolute' || !s.backgroundImage.includes(url)) continue;
      const [left, top, w, h] = [s.left, s.top, s.width, s.height].map(parseFloat);
      if ([left, top, w, h].some(Number.isNaN)) return null;
      return left > 24 || top > 24 || left + w < box.width - 24 || top + h < box.height - 24 ? { left, top, right: left + w, bottom: top + h } : null;
    }
    return null;
  }
  // The same for a gradient that is a solid colour over one part of its block and nothing over the rest, with a straight cut in
  // between: www.surveymonkey.com's "Survey best practices", dark green on the left, and dark words beside it on the page.
  // (`clear`: nothing is drawn beside it, so what the words lie on there may still be a picture from elsewhere.)
  function gradientPart(style, box) {
    const image = style.backgroundImage;
    if (!image.startsWith('linear-gradient(') || image.includes('url(') || image.indexOf('gradient(') !== image.lastIndexOf('gradient(') || toRGBA(style.backgroundColor)[3] > 0.1 || !coversBox(style)) return null;
    const alphas = coloursIn(image).map((c) => c[3]);
    if (!alphas.some((a) => a >= 0.9) || !alphas.some((a) => a < 0.05)) return null;
    for (const across of [true, false]) {
      const long = across ? box.width : box.height;
      const at = (share) => gradientAt(style, box, box.left + box.width * (across ? share : 0.5), box.top + box.height * (across ? 0.5 : share))?.[3] ?? 0.5;
      const drawn = at(0.01) >= 0.9;
      if (drawn ? at(0.99) >= 0.05 : at(0.01) >= 0.05 || at(0.99) < 0.9) continue;
      let [low, high] = [0.01, 0.99];
      while ((high - low) * long > 2) (at((low + high) / 2) >= 0.5) === drawn ? (low = (low + high) / 2) : (high = (low + high) / 2);
      // (Fading out it is no cut, and with a slant it isn't the same at both edges.)
      const edge = [low - 8 / long, high + 8 / long];
      const far = (share, side) => gradientAt(style, box, box.left + box.width * (across ? share : side), box.top + box.height * (across ? side : share))?.[3] ?? 0.5;
      if (![0.02, 0.5, 0.98].every((side) => (drawn ? far(edge[0], side) >= 0.9 && far(edge[1], side) < 0.05 : far(edge[0], side) < 0.05 && far(edge[1], side) >= 0.9))) return null;
      const cut = Math.round(low * long);
      const [from, to] = drawn ? [0, cut] : [cut, long];
      return across ? { left: from, top: 0, right: to, bottom: box.height, clear: true } : { left: 0, top: from, right: box.width, bottom: to, clear: true };
    }
    return null;
  }
  function notePart(el, part) {
    if (JSON.stringify(part) === JSON.stringify(partlyDrawn.get(el) || null)) return;
    part ? partlyDrawn.set(el, part) : partlyDrawn.delete(el);
    recheckInside(el);
  }
  // Do el's words lie in such an empty part, with no background of their own in between?
  function besidePicture(el, fixOf) {
    if (!partlyDrawn.size && !laidOver.size) return false;
    for (let a = el; a && a !== document.body && a !== root; a = composedParent(a)) {
      // (A block laid over a picture from elsewhere can reach past it: the foot of auth.edmentum.com, half on a pattern.)
      const over = a !== el && fixOf(a) === 'flip' && !partlyDrawn.has(a) ? laidOver.get(a) : null;
      if (over) {
        if (!over.media.isConnected || paintedColour(getComputedStyle(a))[3] > 0.1 || getComputedStyle(a).backgroundImage !== 'none') return false;
        const m = over.media.getBoundingClientRect();
        const t = el.tagName === 'IMG' ? el.getBoundingClientRect() : wordsBox(el);
        return m.height > 0 && t.height > 0 && (t.top >= m.bottom - 2 || t.bottom <= m.top + 2) && !(el.tagName !== 'IMG' && overPicture(el, fixOf));
      }
      const part = a !== el && fixOf(a) === 'flip' ? partlyDrawn.get(a) : null;
      if (part) {
        const b = a.getBoundingClientRect();
        const t = wordsBox(el);
        const x = t.left + t.width / 2 - b.left;
        const y = t.top + t.height / 2 - b.top;
        return (x < part.left || x > part.right || y < part.top || y > part.bottom) && !(part.clear && overPicture(el, fixOf));
      }
      if (a !== el && fixOf(a) === 'flip') return false;
      const s = getComputedStyle(a);
      // (Words may have a small picture of their own beside them: wendyswantstoknow.com. So may their line: www.smogon.com.)
      if (toRGBA(s.backgroundColor)[3] > 0.3) return false;
      if (s.backgroundImage !== 'none' && a !== el && a.getBoundingClientRect().height > 0 && !isEmblem(a, s, /url\("?(.*?)"?\)/.exec(s.backgroundImage)?.[1], el)) return false;
    }
    return false;
  }
  // The softer white costs white lettering on a strong colour (a blue button) some contrast it
  // can't spare; the colour is taken down a little to give it back. Inside a block that is kept,
  // such a button needs no filter to keep its colour, but the white on it has lost as much:
  // night.css gives it one for this alone.
  const LOW_BAR = 160;
  function settleDeep(el, style, bg, box, kept, inverted, fixOf) {
    const wanted = inverted ? kept : !kept && bg[3] > 0.9 && box.width >= 24 && box.height >= 14 && box.height <= innerHeight;
    // (Under a picture the colour says enough only of a low bar: www.ncdot.gov's orange menu.)
    const tone = wanted && (!style.backgroundImage.includes('url(') || (box.height <= LOW_BAR && bg[3] > 0.9)) ? luminance(bg) : 0;
    // (Dark words on a yellow one gain from it just as well: noredink.com. Nearly black ones with no contrast to
    // spare need the opposite: the colour comes out duller than it was, so it is given some back: help.chime.com.)
    const wants = tone > 0.1 && tone < 0.75 && lightWords(el, style) === tone < 0.32 && (inverted || tone >= 0.32 || !deepAround(el, fixOf)) &&
      // (With nothing in it but a picture, that picture would lose its colours for no words at all: www.karafun.com's covers.)
      !(!el.textContent.trim() && el.querySelector('img, video'));
    const words = wants && tone >= 0.32 ? (hasOwnText(el) || el.tagName === 'INPUT' ? el : firstWords(el)) : null;
    const letters = words && toRGBA(getComputedStyle(words).color);
    const deep = !wants ? null : letters && luminance(letters) < 0.12 && contrastRatio(bg, letters) < 7 ? 'bright' : '';
    if (deep !== el.getAttribute(DEEP)) deepPending.set(el, deep);
    else deepPending.delete(el);
  }
  // Is the lettering on this block light? It may be inside, in colours of its own: then most of it
  // decides (a menu can begin with a hidden "skip to content" in the colour of the bar itself).
  function lightWords(el, style) {
    if (hasOwnText(el) || el.tagName === 'INPUT') return isLight(style.color);
    let sum = 0;
    let others = 0; // words on a card of their own say nothing about el's colour (ewss.usps.gov), unless there are no others
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n, i = 0; i < 40 && (n = walk.nextNode()); i++) {
      const len = Math.min(n.data.trim().length, 60);
      const p = n.parentElement;
      if (len <= 2 || !p || SKIP_TAGS.test(p.tagName) || !p.checkVisibility()) continue;
      let card = null;
      for (let a = p; a && a !== el && !card; a = composedParent(a)) {
        const c = getComputedStyle(a).backgroundColor;
        if (c !== 'rgba(0, 0, 0, 0)' && c !== style.backgroundColor && toRGBA(c)[3] >= 0.5) card = a;
      }
      const counts = isLight(getComputedStyle(p).color) ? len : -len;
      card ? (others += counts) : (sum += counts);
    }
    return (sum || others) >= 0;
  }
  // Has a block around it, up to the one that is kept as designed, had its colour taken down already?
  function deepAround(el, fixOf) {
    for (let a = composedParent(el); a && a !== root; a = composedParent(a)) {
      if (deepPending.has(a) ? deepPending.get(a) !== null : a.hasAttribute(DEEP)) return true;
      if (fixOf(a) === 'flip') return false;
    }
    return false;
  }
  const hasOwnText = (el) => {
    for (let n = el.firstChild; n; n = n.nextSibling) if (n.nodeType === Node.TEXT_NODE && n.data.trim()) return true;
    return false;
  };
  // Is this text colour a light one? Pages use a handful of colours, so each is worked out once.
  const lightColours = new Map();
  const isLight = (colour) => {
    let light = lightColours.get(colour);
    if (light === undefined) {
      if (lightColours.size > 500) lightColours.clear();
      lightColours.set(colour, (light = luminance(toRGBA(colour)) > 0.4));
    }
    return light;
  };

  // night.css lays charcoal over the page's own background, so light text sitting straight on
  // it must stay light wherever it was light by design: on a dark background, and on a picture
  // set as <body>'s background (dictionary.com's blue band), which that charcoal hides.
  function baseCarriesLightText() {
    if (bodyPhoto || twoTone) return true;
    if (luminance(pageBackground()) < 0.35) return true; // (a strong colour too: white text was at home on it)
    // (A dark band across the top of the page, drawn as part of its background: y2mate.gs.)
    if (document.body && coloursIn(getComputedStyle(document.body).backgroundImage).some((c) => c[3] > 0.9 && isDark(c))) return true;
    if (!document.body || !getComputedStyle(document.body).backgroundImage.includes('url(')) return false;
    const own = getComputedStyle(root);
    return own.backgroundImage === 'none' && toRGBA(own.backgroundColor)[3] <= 0.1;
  }

  // Does el sit straight on the page's own background, and was light text at home there?
  function onDarkPage(el, fixOf) {
    for (let a = composedParent(el); a && a !== document.body && a !== root; a = composedParent(a)) {
      if (fixOf(a) === 'flip') return false;
      if (/^(cleared|scrim|dims)$/.test(fixOf(a))) return true;
      const s = getComputedStyle(a);
      if (toRGBA(s.backgroundColor)[3] > 0.1 || s.backgroundImage !== 'none') return false;
    }
    return (darkPage ??= baseCarriesLightText());
  }

  // Is light text lying on a picture, a video or a block kept as designed that sits elsewhere
  // in the page (a site header over a full-window video, a headline placed over a photo from a
  // separate layer)? Then it was designed against that. The browser says what is underneath.
  const pictureShows = new WeakMap(); // each of those -> what it showed when last noted
  const lightText = new Set(); // light text turned dark with the page, having found no picture under it
  const darkenedLayers = new Set(); // light layers inside a kept block, darkened again
  const bigPictures = new Set(); // photos and videos wide enough to have a headline laid over them
  function noteBigPicture(media) {
    const m = media.getBoundingClientRect();
    if (m.width < innerWidth * 0.4 || m.height < 200) return;
    bigPictures.add(media);
    const shows = media.currentSrc || media.src || 'block';
    if (pictureShows.get(media) === shows) return;
    pictureShows.set(media, shows);
    rereadLightText(m);
    // One fixed to the window comes along as the page is scrolled, so all words of the page may come to lie on it
    // (www.usps.com/250/, blue stars behind a page many windows high): each is asked about when it is seen.
    if (staysWithWindow(media) && document.body) {
      const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n, i = 0; i < MAX_UNSEEN && (n = walk.nextNode()); i++) {
        const p = n.parentElement;
        if (p && n.data.trim() && !SKIP_TAGS.test(p.tagName) && !media.contains(p)) askWhenSeen(p);
      }
    }
    // Dark words over a film that only now began to show (the "Home" tile on www.apple.com) are read again too. (What
    // lies over a picture is found from the picture: flipOverlays.)
    if (media.tagName !== 'VIDEO') return;
    let around = media;
    for (let a = composedParent(media); a && a !== document.body && a !== root; a = composedParent(a)) {
      const r = a.getBoundingClientRect();
      if (r.width * r.height > m.width * m.height * 1.6) break;
      around = a;
    }
    let left = 300;
    for (const el of around.getElementsByTagName('*')) {
      if (!left--) break;
      if (SKIP_TAGS.test(el.tagName) || !hasOwnText(el) || el.getAttribute(FIX) === 'flip') continue;
      checked.delete(el);
      lookAgain(el);
    }
  }
  // Text looked at before what is behind it came along, or was kept as designed, is read again.
  function rereadLightText(m) {
    for (const el of lightText) {
      const t = el.getBoundingClientRect();
      if (el.isConnected && (t.left >= m.right || t.right <= m.left || t.top >= m.bottom || t.bottom <= m.top)) continue;
      lightText.delete(el);
      if (!el.isConnected) continue;
      checked.delete(el);
      lookAgain(el);
    }
  }
  // Where el's words are. Its box can be far wider (a short headline beside a photo, in a box that
  // reaches across it: fpl.com).
  function wordsBox(el) {
    const t = el.getBoundingClientRect();
    if (!hasOwnText(el)) return t;
    const range = document.createRange();
    range.selectNodeContents(el);
    const w = range.getBoundingClientRect();
    const left = Math.max(t.left, w.left);
    const top = Math.max(t.top, w.top);
    const width = Math.min(t.right, w.right) - left;
    const height = Math.min(t.bottom, w.bottom) - top;
    return width > 0 && height > 0 ? new DOMRect(left, top, width, height) : t;
  }
  // Where each big picture is, kept for one turn: nothing moves during it.
  const boxes = new Map();
  const boxOf = (p) => {
    let b = boxes.get(p);
    if (!b) boxes.set(p, (b = p.getBoundingClientRect()));
    return b;
  };
  const staysWithWindow = (p) => {
    for (let a = p, n = 0; a && a !== document.body && a !== root && n < 6; a = composedParent(a), n++) if (getComputedStyle(a).position === 'fixed') return true;
    return false;
  };
  function overBigPicture(el) {
    if (!bigPictures.size) return false;
    const whole = el.getBoundingClientRect();
    if (!whole.width) return false;
    let near = false;
    for (const p of bigPictures) {
      const m = boxOf(p);
      near = whole.left < m.right && whole.right > m.left && whole.top < m.bottom && whole.bottom > m.top;
      if (near) break;
    }
    if (!near) return false;
    if (whole.top >= innerHeight || whole.bottom <= 0) {
      askWhenSeen(el);
      return false;
    }
    const t = wordsBox(el);
    const x = t.left + t.width / 2;
    const y = t.top + t.height / 2;
    for (const p of bigPictures) {
      if (!p.isConnected) {
        bigPictures.delete(p);
        continue;
      }
      const m = boxOf(p);
      if (x > m.left && x < m.right && y > m.top && y < m.bottom) return true;
    }
    return false;
  }
  // Text kept as designed because of a picture under it: read again if that picture turns out
  // to be a plain light backdrop, which goes dark with the page.
  const againstPicture = new Set();
  function recheckAgainst(media) {
    bigPictures.delete(media);
    const m = media.getBoundingClientRect();
    for (const el of againstPicture) {
      const t = el.getBoundingClientRect();
      if (el.isConnected && (t.left >= m.right || t.right <= m.left || t.top >= m.bottom || t.bottom <= m.top)) continue;
      againstPicture.delete(el);
      if (el.isConnected) recheckInside(el);
    }
    // (And dark words that were kept dark over it.)
    for (const el of keptWords.keys()) {
      const t = el.getBoundingClientRect();
      if (el.isConnected && t.left < m.right && t.right > m.left && t.top < m.bottom && t.bottom > m.top) recheckInside(el);
    }
  }
  // A picture shown as a faint tint (Facebook's sign-in pages) lets the page's own background
  // through, so what's on it reads against that.
  function isFaint(media, most = 0.7) {
    let shown = 1;
    for (let a = media, n = 0; a && a !== document.body && n < 5; a = composedParent(a), n++) shown *= +getComputedStyle(a).opacity;
    return shown < most;
  }
  const isDecoration = (canvas) => getComputedStyle(canvas).pointerEvents === 'none' || !!canvas.closest('[aria-hidden="true"]');
  const cutOuts = new WeakSet(); // photos with a part cut away, set behind nothing
  const darkArt = new WeakSet(); // large SVG pictures with light words on them
  // A slanted dark block drawn with nothing but the borders of an empty element (manageonline.alldata.com's sign-in).
  function isDarkWedge(el, style) {
    const sides = ['Top', 'Right', 'Bottom', 'Left'].map((side) => [parseFloat(style[`border${side}Width`]), style[`border${side}Color`]]).filter(([wide]) => wide >= 60);
    if (!sides.length || el.textContent.trim()) return false;
    const drawn = sides.map(([, colour]) => toRGBA(colour)).filter((c) => c[3] > 0.1);
    const box = el.getBoundingClientRect();
    return box.width >= 200 && box.height >= 60 && drawn.length > 0 && drawn.every((c) => c[3] > 0.9 && isDark(c));
  }
  // An SVG file drawn behind a whole block whose first words are light, with nothing in between.
  function isDarkArt(el, style) {
    if (!/url\(/.test(style.backgroundImage) || !/cover|100%/.test(style.backgroundSize)) return false;
    const box = el.getBoundingClientRect();
    if (box.width < 200 || box.height < 60 || box.height > innerHeight * 1.5) return false;
    const words = firstWords(el);
    if (!words || !isLight(getComputedStyle(words).color)) return false;
    for (let a = words; a && a !== el; a = composedParent(a)) {
      const s = getComputedStyle(a);
      if (toRGBA(s.backgroundColor)[3] > 0.3 || s.backgroundImage !== 'none') return false;
    }
    return true;
  }
  const keptDrawings = new Set(); // drawings to mark as kept at the end of this pass
  const outerDrawing = (e) => {
    while (e.ownerSVGElement) e = e.ownerSVGElement;
    return e;
  };
  // Light text was never meant for a light page, so for it a picture that is partly see-through
  // (a gradient fading out at its foot), or one that couldn't be measured, will do as well.
  const carries = (url, el, light) => {
    if (isOpaque(url, el)) return true;
    const facts = light && imageInfo(url, el);
    return !!facts && !facts.ink && (facts.clear < 0.9 || facts.flat === undefined);
  };
  function overPicture(el, fixOf, light = false) {
    // (Nothing outside the window can be asked about, and its box is quicker to ask for than its words'.)
    const whole = el.getBoundingClientRect();
    if (!whole.width || whole.bottom <= 0 || whole.top >= innerHeight || whole.right <= 0 || whole.left >= innerWidth) {
      if (light && whole.width) askWhenSeen(el);
      return false;
    }
    const t = wordsBox(el);
    const x = t.left + t.width / 2;
    const y = t.top + t.height / 2;
    if (!t.width || !t.height || x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) return false;
    // (The browser leaves out a card that the pointer passes through as well: www.glossier.com.)
    if (getComputedStyle(el).pointerEvents === 'none') {
      for (let a = composedParent(el); a && a !== document.body && a !== root; a = composedParent(a)) {
        const s = getComputedStyle(a);
        if (s.pointerEvents !== 'none') break;
        if (fixOf(a) !== 'scrim' && paintedColour(s)[3] > 0.6) return false;
      }
    }
    if (light && quiet.size && overQuiet(el, x, y, fixOf)) return true;
    let under = false;
    let passes = null;
    let bare = light && luminance(toRGBA(getComputedStyle(el).color)) > 0.7; // nothing painted found below it yet
    // (Inside a web component, its own layers come first; the document doesn't list them.)
    const home = el.getRootNode();
    const stack = home instanceof ShadowRoot ? new Set([...home.elementsFromPoint(x, y), ...document.elementsFromPoint(x, y)]) : document.elementsFromPoint(x, y);
    for (const e of stack) {
      if (e === el || e.contains(el) || (e.shadowRoot && e.shadowRoot === el.getRootNode())) {
        under = true;
        if (e === el) continue;
      } else if (!under) {
        // (Words the pointer passes through aren't listed, so what comes before the block around them may still
        // lie under them: the film on www.apple.com's "Home" tile.)
        passes ??= getComputedStyle(el).pointerEvents === 'none';
        if (!passes || !/^(VIDEO|IMG)$/.test(e.tagName)) continue;
        const [words, picture] = [outerLayer(el, e), outerLayer(e, el)];
        if (words < picture || (words === picture && !(e.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING))) continue;
      }
      if (e === root) break;
      if (e === document.body) {
        // A backdrop placed behind everything (z-index: -1) comes after <body>.
        // Its own colour hides that only if <html> has one as well; otherwise it is the
        // window's backdrop and lies behind everything.
        const page = getComputedStyle(root);
        if (paintedColour(getComputedStyle(e))[3] > 0.1 && (toRGBA(page.backgroundColor)[3] > 0.1 || page.backgroundImage !== 'none')) break;
        continue;
      }
      if (bare && /^(VIDEO|IMG|CANVAS|IFRAME)$/.test(e.tagName)) bare = false;
      if (/^(VIDEO|IMG)$/.test(e.tagName) && isFaint(e)) continue;
      if (e.tagName === 'VIDEO') return true;
      if (e.tagName === 'IMG') {
        const url = e.currentSrc || e.src || '';
        const m = e.getBoundingClientRect();
        if (light && looksSvg(url) && !e.contains(el) && m.width >= innerWidth * 0.4 && m.height >= 200) {
          keepArt(e); // (rotowire.com's opening picture)
          return true;
        }
        // (Light words need less of one: the strip behind godzilla.com's menu.)
        if (!(light && m.width >= innerWidth * 0.5 && m.height >= 30) && (m.width < 150 || m.height < 100)) continue;
        if (looksSvg(url) && !darkSvgs.has(url)) continue;
        if (!/^(ink|plain)$/.test(fixOf(e)) && carries(url, el, light)) return (againstPicture.add(el), true);
        continue;
      }
      if (e.tagName === 'CANVAS' && isDecoration(e)) continue;
      if (light && e.tagName === 'IFRAME' && !e.contains(el)) return true; // (a film from elsewhere: creators.spotify.com)
      if (/^(CANVAS|IFRAME|EMBED|OBJECT)$/.test(e.tagName)) return false;
      // Light text over a large drawing in a strong colour (desmos.com's blue wave): both are kept.
      if (light && e instanceof SVGElement) {
        const drawing = e.ownerSVGElement ? outerDrawing(e) : e;
        const d = drawing.getBoundingClientRect();
        // (A low one will do: the bar behind the menu of contests.app.splashsports.com.)
        if (e !== drawing && !drawing.contains(el) && d.width >= innerWidth * 0.4 && d.height >= 30) {
          const fill = getComputedStyle(e).fill;
          if (fill !== 'none' && (fill.startsWith('url(') || (toRGBA(fill)[3] > 0.6 && !isLight(fill)))) {
            keptDrawings.add(drawing);
            return true;
          }
        }
        continue;
      }
      // A popup's dimming, or a dark block that gave up its colour, with nothing in between: the words can be
      // outside the box they belong to (the way out of lemonde.fr's cookie notice, above its card).
      if (light && e !== el && /^(scrim|cleared)$/.test(fixOf(e))) return true;
      // A see-through light panel that went dark, holding el: el goes with it.
      if (e !== el && fixOf(e) === 'flip' && e.contains(el) && toRGBA(getComputedStyle(e).backgroundColor)[3] > 0.4) return false;
      if (!light && cutOuts.has(e)) continue;
      if (fixOf(e) === 'flip' && (!overlays.has(e) || bigPictures.has(e))) return !e.contains(el); // (its colour may be a ::before's)
      if (light && e !== el && e.contains(el) && shadeAt(e, x, y)) return true;
      const s = getComputedStyle(e);
      if (!light && e !== el && e.contains(el) && quietGround(e, el, s, x, y)) return false;
      if (s.backgroundImage === 'none' && s.backgroundColor === 'rgba(0, 0, 0, 0)') continue;
      bare = false;
      if (!light && paleAt(s, e, x, y)) return false;
      // (A light panel that lets less than half of the photo through goes dark, and dark words on it
      // turn with it: theweathernetwork.com's cards, white at 60%.)
      const ground = paintedColour(s);
      if (ground[3] > 0.6 || (!light && ground[3] >= 0.5 && luminance(ground) > 0.5)) {
        if (e !== el && e.contains(el) && throughPointer(el, x, y, fixOf, light, e)) return true;
        // (Or one drawn on that background, in a section the words lie over from elsewhere: crunchlabs.com's film.)
        if (!e.contains(el) && e !== el && throughPointer(el, x, y, fixOf, light, e)) return true;
        // (Something behind the whole page lies behind such a picture as well: Google Sites.)
        if (!e.contains(el) && isBehind(e) && throughPointer(el, x, y, fixOf, light)) return true;
        // Part of a block kept as designed that el isn't in (tradingview.com's black opening section)?
        for (let a = e; a && a !== root; a = composedParent(a)) if (fixOf(a) === 'flip') return !a.contains(el);
        return false;
      }
    }
    if (throughPointer(el, x, y, fixOf, light)) return true;
    // White words on what seems to be nothing but the light page: whatever they were drawn on
    // can't be seen from here, but it wasn't white.
    return bare;
  }
  // Does `a`, which holds el, have a light ground at this point that the browser doesn't name: one drawn by its ::before or
  // ::after (shopify.com's menu, which sticks to the top while films pass behind it), or a layer that the pointer passes
  // through (meta.com's, white at 80%)? Words on one go dark with the page, whatever passes behind it.
  function quietGround(a, el, style, x, y) {
    const isGround = (s, most) => {
      if (s.display === 'none' || s.backgroundImage.includes('url(')) return false;
      const colour = paintedColour(s);
      return colour[3] * s.opacity >= most && luminance(colour) > 0.5;
    };
    const covers = (l, t, w, h) => x >= l && x <= l + w && y >= t && y <= t + h;
    let found = false;
    if (style.position !== 'static') { // (else they are measured from something else)
      const box = a.getBoundingClientRect();
      found = ['::before', '::after'].some((p) => {
        const s = getComputedStyle(a, p);
        return s.content !== 'none' && s.position === 'absolute' && !(+s.zIndex < 0 && style.zIndex === 'auto') && isGround(s, 0.9) &&
          covers(box.left + (parseFloat(s.left) || 0), box.top + (parseFloat(s.top) || 0), parseFloat(s.width), parseFloat(s.height));
      });
    }
    for (let c = a.firstElementChild, n = 0; c && !found && n < 12; c = c.nextElementSibling, n++) {
      if (c.contains(el) || c.childElementCount > 2) continue;
      const s = getComputedStyle(c);
      if (s.pointerEvents !== 'none' || !/^(absolute|fixed)$/.test(s.position) || !isGround(s, 0.5)) continue;
      const r = c.getBoundingClientRect();
      found = covers(r.left, r.top, r.width, r.height);
    }
    // (A picture in the same block may lie in front of it.)
    return found && ![...bigPictures].some((p) => a.contains(p) && covers(boxOf(p).left, boxOf(p).top, boxOf(p).width, boxOf(p).height));
  }
  // The browser leaves out what the pointer passes through, as many backdrops are set to be
  // (zoom.us). Where nothing solid was found in front of the page itself, or of the block
  // `within` that has a background of its own (calendly.com), look for one of those.
  // From where to where across the page a picture shows, for something outside the carousel that cuts it
  // off (udn.com: the next slide would reach under the list of news beside it). Then from where to where
  // down the page (douyu.com: a picture that hangs below its frame would reach under the headline after it).
  // (Nor does one show where Night Reader has cut it off: see keepBehind. The figures below zoom.us's opening picture
  // stayed dark words on charcoal, for a picture that wasn't there any more.)
  function cutOff(a) {
    const cut = behindPending.has(a) ? behindPending.get(a) : a.hasAttribute(BEHIND) ? a.style.getPropertyValue('--nightread-cut') : null;
    if (!cut) return null;
    const r = a.getBoundingClientRect();
    const [t, rt, b, l] = cut === 'inset(100%)' ? [r.height, 0, 0, 0] : cut.match(/[\d.]+/g).map(Number);
    return { left: r.left + l, right: r.right - rt, top: r.top + t, bottom: r.bottom - b };
  }
  function shownAcross(media, child) {
    let { left, right, top, bottom } = media.getBoundingClientRect();
    for (let a = media, n = 0; a && a !== document.body && a !== root && n < 8; a = composedParent(a), n++) {
      const r = cutOff(a);
      if (r) [left, right, top, bottom] = [Math.max(left, r.left), Math.min(right, r.right), Math.max(top, r.top), Math.min(bottom, r.bottom)];
    }
    for (let a = composedParent(media), n = 0; a && a !== document.body && a !== root && n < 8 && !a.contains(child); a = composedParent(a), n++) {
      const r = a.getBoundingClientRect();
      if (r.left <= left && r.right >= right && r.top <= top && r.bottom >= bottom) continue;
      const s = getComputedStyle(a);
      if (s.overflowX !== 'visible') [left, right] = [Math.max(left, r.left), Math.min(right, r.right)];
      if (s.overflowY !== 'visible') [top, bottom] = [Math.max(top, r.top), Math.min(bottom, r.bottom)];
    }
    return [left, right, top, bottom];
  }
  function throughPointer(el, x, y, fixOf, light, within = null) {
    for (const p of bigPictures) {
      if (p.contains(el) || !p.isConnected || (within && !within.contains(p)) || getComputedStyle(p).pointerEvents !== 'none') continue;
      const m = p.getBoundingClientRect();
      if (x <= m.left || x >= m.right || y <= m.top || y >= m.bottom || isFaint(p)) continue;
      const [left, right, top, bottom] = shownAcross(p, el);
      if (x <= left || x >= right || y <= top || y >= bottom) continue;
      if (!(p.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING) && !isBehind(p) &&
        !(within && !within.contains(el) && outerLayer(el, p) > outerLayer(p, el))) continue;
      // (While a popup has the rest of the page switched off, the browser names nothing at all there: the
      // words on spyder.com's white buttons lie on the buttons, not on the photo behind them.)
      let ground = false;
      for (let a = composedParent(el); a && a !== root && !a.contains(p) && !ground; a = composedParent(a)) ground = paintedColour(getComputedStyle(a))[3] > 0.6;
      if (ground) continue;
      if (p.tagName === 'IMG' && looksSvg(p.currentSrc || p.src)) {
        if (!light) continue;
        keepArt(p);
        return true;
      }
      if (p.tagName === 'IMG' ? !/^(ink|plain)$/.test(fixOf(p)) && carries(p.currentSrc || p.src, el, light) : p.tagName === 'VIDEO' || fixOf(p) === 'flip') {
        againstPicture.add(el);
        return true;
      }
    }
    return false;
  }
  // The same for a small dark block that the pointer passes through, with white words in front of it from
  // elsewhere: the black pill behind the chosen tab on apple.com/mac.
  const quiet = new Set();
  function overQuiet(el, x, y, fixOf) {
    for (const q of quiet) {
      if (!q.isConnected) {
        quiet.delete(q);
        continue;
      }
      // (Or it comes later in the page and still lies behind them: then the first ground painted around the words is as light
      // as they are, and nobody could read them if the dark block weren't in between. wayground.com's headline.)
      if (fixOf(q) !== 'flip' || q.contains(el) || !(q.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING || isBehind(q) || lostOnGround(el))) continue;
      const b = q.getBoundingClientRect();
      if (x <= b.left || x >= b.right || y <= b.top || y >= b.bottom || !q.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
      let ground = false;
      for (let a = el; a && a !== root && !a.contains(q) && !ground; a = composedParent(a)) ground = paintedColour(getComputedStyle(a))[3] > 0.6;
      if (!ground) return true;
    }
    return false;
  }
  // What lies under words outside the window can't be asked, so light ones, and dark ones where a picture or a
  // film is (the "Upgrade" tile on www.apple.com), are asked about again as soon as they are scrolled into it.
  const unseen = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting, boundingClientRect: b } of entries) {
      if (!isIntersecting || b.top + b.height / 2 < 0 || b.top + b.height / 2 >= innerHeight) continue;
      unseen.unobserve(target);
      awaitingView.delete(target);
      if (!active || !target.isConnected) continue;
      const over = laidOver.get(target);
      if (over) {
        if (!over.media.isConnected || !isShielded(over.media, target, (a) => a.getAttribute(FIX))) continue;
        overlays.delete(target);
        laidOver.delete(target);
        comesFirst.delete(target);
        keptOver.get(over.media)?.delete(target);
      }
      checked.delete(target);
      lookAgain(target);
    }
    pump();
  }, { threshold: [0, 0.25, 0.5, 0.75, 1] });
  const awaitingView = new Set();
  const MAX_UNSEEN = 4000;
  function askWhenSeen(el) {
    if (awaitingView.has(el) || awaitingView.size >= MAX_UNSEEN) return;
    awaitingView.add(el);
    unseen.observe(el);
  }
  function keepArt(img) {
    if (darkArt.has(img)) return;
    darkArt.add(img);
    checked.delete(img);
    lookAgain(img);
  }
  // Does el, inside a block kept as designed, lie on one of its light layers that went dark?
  function overDarkened(el, fixOf) {
    const t = el.getBoundingClientRect();
    const x = t.left + t.width / 2;
    const y = t.top + t.height / 2;
    for (const layer of darkenedLayers) {
      if (!layer.isConnected) {
        darkenedLayers.delete(layer);
        continue;
      }
      const m = boxOf(layer);
      if (x <= m.left || x >= m.right || y <= m.top || y >= m.bottom) continue;
      if (fixOf(layer) !== 'flip' || layer.contains(el) || !(layer.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING || isBehind(layer) || (holdsValue(layer) && getComputedStyle(el).position === 'absolute'))) continue;
      for (let a = el; a && !a.contains(layer); a = composedParent(a)) {
        if (a !== el && fixOf(a) === 'flip') return false;
        if (paintedColour(getComputedStyle(a))[3] > 0.6) return false;
      }
      return true;
    }
    return false;
  }
  // Are el's words nearly the colour of the first solid ground painted around them?
  function lostOnGround(el) {
    const ink = toRGBA(getComputedStyle(el).color);
    for (let a = composedParent(el); a && a !== root; a = composedParent(a)) {
      const ground = paintedColour(getComputedStyle(a));
      if (ground[3] > 0.9) return contrastRatio(ink, ground) < 1.5;
    }
    return false;
  }
  function isBehind(p) {
    for (let a = p; a && a !== document.body; a = composedParent(a)) if (+getComputedStyle(a).zIndex < 0) return true;
    return false;
  }

  // The photo a wide block draws behind its content with ::before or ::after (deltamath.com's
  // opening section). Such a picture can't be handled by itself, so the block is. Asked only
  // of blocks big enough to be one, because it takes two more looks at the styles.
  // A plain dark colour drawn that way (bandlab.com's black opening section) counts too, and is
  // returned as 'dark'.
  function pseudoPhoto(el, style) {
    // (Almost always placed inside the block itself, which is much cheaper to ask first.)
    if (style.position === 'static') return null;
    const box = el.getBoundingClientRect();
    if (box.width < innerWidth * 0.6 || box.height < 200 || box.height > innerHeight * 1.5) return null;
    for (const p of ['::before', '::after']) {
      const s = getComputedStyle(el, p);
      if (s.content === 'none' || s.position === 'fixed' || s.display === 'none' || +s.opacity < 0.9) continue;
      if (!(parseFloat(s.width) >= box.width * 0.9 && parseFloat(s.height) >= box.height * 0.9)) continue;
      const colour = paintedColour(s);
      if (!s.backgroundImage.includes('url(')) {
        if (s.position !== 'absolute') continue;
        // (Or a gradient that is dark in part, if the words on it are light: zoom.us.)
        if ((+s.zIndex || 0) <= 0 && ((colour[3] > 0.9 && isDark(colour)) ||
          (coversBox(s) && coloursIn(s.backgroundImage).some((c) => c[3] > 0.9 && isDark(c)) && lightWords(el, getComputedStyle(el))))) return 'dark';
        continue;
      }
      const url = [...s.backgroundImage.matchAll(/url\("?(.*?)"?\)/g)].map((m) => m[1]).find((u) => !looksSvg(u));
      if (url && !isCovered(el, box)) return url;
    }
    return null;
  }
  // Do light panels, if only see-through ones, hide all of that photo (MyChart's sign-ins)? Then what
  // is read lies on them, and the photo goes dark with the page, or it would shine through.
  function isCovered(el, box) {
    const top = Math.max(0, box.top);
    const bottom = Math.min(innerHeight, box.bottom);
    if (bottom - top < 100) return false;
    for (let i = 0; i < 16; i++) {
      const x = box.left + box.width * ((i % 4) + 0.5) / 4;
      const y = top + (bottom - top) * (Math.floor(i / 4) + 0.5) / 4;
      let panel = false;
      for (const e of document.elementsFromPoint(x, y)) {
        if (e === el) break;
        // (Where <html> has no colour, <body>'s is the window's own backdrop, behind everything: usdairy.com.)
        if (e === document.body && getComputedStyle(root).backgroundImage === 'none' && toRGBA(getComputedStyle(root).backgroundColor)[3] < 0.1) continue;
        const c = /^(scrim|cleared)$/.test(e.getAttribute(FIX)) ? null : paintedColour(getComputedStyle(e));
        if (c && c[3] >= 0.5 && luminance(c) > 0.6) panel = true;
      }
      if (!panel) return false;
    }
    return true;
  }

  // A see-through dark layer: a dimming colour or a dark-to-clear gradient, the kind
  // drawn over a picture so that white text on it reads.
  function drawsDarkLayer(style, pseudo = false, upTo = 0.2) {
    const isDark = (c) => luminance(c) < upTo;
    // (One that isn't placed still comes in front of what is, if it is see-through as a whole: www.primerahora.com.)
    if (pseudo && (style.content === 'none' || !(/absolute|fixed/.test(style.position) || (+style.opacity < 1 && style.display === 'block' && parseFloat(style.height) >= 60)))) return false;
    const bg = toRGBA(style.backgroundColor);
    if (pseudo) bg[3] *= +style.opacity; // Vuetify's dialogs: solid, at 46% opacity
    if (bg[3] >= 0.1 && bg[3] < 0.95 && isDark(bg)) return true;
    if (!style.backgroundImage.includes('gradient(') || !coversBox(style)) return false;
    const stops = coloursIn(style.backgroundImage);
    if (toRGBA(style.backgroundColor)[3] >= 0.95 || stops.every((c) => c[3] >= 0.95)) return false; // solid: a block, not a layer
    return stops.some((c) => c[3] >= 0.2 && isDark(c)) && stops.every((c) => c[3] < 0.1 || isDark(c));
  }

  // Text laid over a photo, a video or a block kept dark was designed against it, so
  // anything sitting mostly on top of a large one (a headline on a hero image, a menu
  // over a dark banner, the dark gradient behind a caption) is kept as designed too,
  // instead of turning dark-on-dark. When the frame around a picture draws that dark
  // layer itself (as a ::before or ::after), the whole frame is kept instead, and
  // 'frame' is returned. `behind` is 'solid' for a block, 'video', or an image's URL.
  // Over a transparent picture text shows against the page, which stays dark, so it
  // stays inverted; a video can be transparent too, so only light text is kept on one.
  // Over a plain light backdrop saved as a picture nothing is kept at all, and 'backdrop'
  // is returned so that the picture itself goes dark with the page.
  // Some icons are a colour shown through a cut-out: a box filled with the icon's colour and
  // a mask in the icon's shape. Only the shape is painted, so the box is ink, like text,
  // however large it is. It is never a dark block to keep, and nothing is "laid over" it.
  const isShape = (style) => /url\(/.test(style.maskImage || style.webkitMaskImage || '');
  // Other icons are cut from one wide strip of icons: a box thousands of pixels across,
  // seen through a parent that is a small window onto it. That is no block either.
  const ICON_WINDOW_MAX = 64;
  const isIconInWindow = (el, box) => {
    const parent = composedParent(el);
    if (!parent) return false;
    const frame = parent.getBoundingClientRect();
    if (frame.width > ICON_WINDOW_MAX || frame.height > ICON_WINDOW_MAX || box.width * box.height < frame.width * frame.height * 4) return false;
    const style = getComputedStyle(parent);
    return style.overflowX !== 'visible' || style.overflowY !== 'visible';
  };

  // Is there something solid between a picture and what lies over it (eleadcrm.com's footer,
  // on a grey band that covers the lower half of a pattern)? Then the picture doesn't matter to it.
  function isShielded(media, child, fixOf) {
    const c = child.getBoundingClientRect();
    const y = c.top + c.height / 2;
    // (Of a card that a carousel cuts off, only one side can be asked about.)
    let x;
    let stack = [];
    for (const part of [0.5, 0.15, 0.85]) {
      x = c.left + c.width * part;
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      stack = document.elementsFromPoint(x, y);
      if (stack.includes(child)) break;
    }
    let under = false;
    for (const e of stack) {
      if (e === media) return false;
      if (child.contains(e) && quietGround(e, stack[0], getComputedStyle(e), x, y)) return true;
      if (e === child) under = true;
      else if (under && !e.contains(child) && !child.contains(e) && !e.contains(media) && fixOf(e) !== 'flip' && (paintedColour(getComputedStyle(e))[3] > 0.9 || paleAt(getComputedStyle(e), e, x, y))) return true;
    }
    return false;
  }
  function flipOverlays(media, pending, fixOf, behind) {
    const m = media.getBoundingClientRect();
    // Pictures must be photo-sized; a block kept dark can be a thin bar, like a promo strip
    // whose colour is a separate layer behind its text.
    const big = behind === 'solid' ? m.width >= 120 && m.height >= 16 : m.width >= 150 && m.height >= 100;
    // (Nor has one shown as a faint tint: the page shows through it, so what lies on it goes with the
    // page, encyclopedia.ushmm.org. It may still be fading in, so it is remembered as well.)
    // (So is a strong colour over the whole window, shown at 8%, on Facebook's sign-up page and its policies: the words
    // over it lie on the page. A block that has only begun to fade in is remembered too.)
    const faint = big && isFaint(media, behind === 'solid' ? 0.3 : 0.7);
    const shown = media.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && !faint;
    // A picture that isn't shown yet has nothing over it to keep. But once it is shown (its
    // slide comes round, its tab is opened) the question comes back, so it is remembered.
    if (!shown && (behind !== 'solid' || faint) && (big || !m.width || !m.height) && parkedMedia.size < MAX_PARKED_MEDIA) parkedMedia.add(media);
    if (!big || !shown) return null;
    const reach = m.width * m.height * 1.6;
    // Inside a block that is kept, things show as designed already. (Keeping them again would turn
    // them back, and the picture with them, over and over: nbcchicago.com.)
    const asDesigned = (el) => {
      let flips = 0;
      for (let a = composedParent(el); a && a !== root; a = composedParent(a)) if (fixOf(a) === 'flip') flips++;
      return flips % 2 === 1;
    };
    const keep = (el) => {
      if (asDesigned(el) || blendsAway(el)) return;
      overlays.add(el);
      if (behind !== 'solid' && laidOver.size < 500) {
        laidOver.set(el, { media, strikes: 0 });
        // (Outside the window nobody can say what lies between the two: see isShielded.)
        const r = el.getBoundingClientRect();
        if (r.top + r.height / 2 >= innerHeight || r.top + r.height / 2 < 0) askWhenSeen(el);
      }
      if (!keptOver.has(media)) keptOver.set(media, new Set());
      keptOver.get(media).add(el);
      const under = outerLayer(media, el);
      if (el.compareDocumentPosition(media) & Node.DOCUMENT_POSITION_FOLLOWING || under > 0) comesFirst.set(el, Math.max(0, under, comesFirst.get(el) || 0));
      if (fixOf(el) !== 'flip') {
        pending.set(el, 'flip');
        rereadLightText(el.getBoundingClientRect());
      }
      recheckInside(el); // what's inside is now shown as designed
    };
    // Something can also be laid over a wide picture from further away in the page: a site
    // header with no background of its own, pulled down over the banner below it, the two
    // of them children of <body>. So the children of the ancestors the search below doesn't
    // reach are looked at too, but kept only when they paint nothing themselves (anything
    // with a background of its own is judged by that), hold text, and are placed on top.
    // (Only the part of the picture that shows counts: one taller than the frame it is cut off by
    // doesn't lie under the text below that frame, vettix.org.)
    const seen = { top: m.top, bottom: m.bottom };
    const sides = []; // the blocks around it that cut it off at the left or right, and where they are
    if (behind !== 'solid') {
      for (let a = media, n = 0; a && a !== document.body && a !== root && n < 8; a = composedParent(a), n++) {
        const cut = cutOff(a);
        if (cut) Object.assign(seen, { top: Math.max(seen.top, cut.top), bottom: Math.max(seen.top, Math.min(seen.bottom, cut.bottom)) });
        if (a === media) continue;
        const r = a.getBoundingClientRect();
        if ((r.left > m.left + 1 || r.right < m.right - 1) && getComputedStyle(a).overflowX !== 'visible') sides.push([a, r]);
        if ((r.top <= seen.top && r.bottom >= seen.bottom) || getComputedStyle(a).overflowY === 'visible') continue;
        const top = Math.max(seen.top, r.top);
        const bottom = Math.min(seen.bottom, r.bottom);
        if (bottom > top) Object.assign(seen, { top, bottom });
      }
    }
    // (Nor does the part of a slide that its carousel cuts off at the side lie under what is beside that
    // carousel: udn.com's list of news. What is on the slide itself is cut off along with it.)
    const across = (child) => {
      let { left, right } = m;
      for (const [a, r] of sides) {
        if (a.contains(child)) continue;
        left = Math.max(left, r.left);
        right = Math.min(right, r.right);
      }
      return [left, right];
    };
    const overlapWith = (c, child) => {
      const [left, right] = across(child);
      return Math.max(0, Math.min(c.right, right) - Math.max(c.left, left)) * Math.max(0, Math.min(c.bottom, seen.bottom) - Math.max(c.top, seen.top));
    };
    // A box that reaches well past the picture is judged by where its words are (fpl.com: a
    // headline beside a photo, in a box as wide as both).
    const wordsOver = (child, c) => {
      if (overlapWith(c, child) > c.width * c.height * 0.9) return true;
      const [left, right] = across(child);
      let over = 0;
      const walk = document.createTreeWalker(child, NodeFilter.SHOW_TEXT);
      const range = document.createRange();
      for (let n, i = 0; i < 20 && (n = walk.nextNode()); ) {
        if (n.data.trim().length < 3 || !n.parentElement || SKIP_TAGS.test(n.parentElement.tagName)) continue;
        i++;
        range.selectNodeContents(n);
        const t = range.getBoundingClientRect();
        if (t.width < 8 || t.height < 8 || !n.parentElement.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
        const x = t.left + t.width / 2;
        const y = t.top + t.height / 2;
        over += (x > left && x < right && y > seen.top && y < seen.bottom ? 1 : -1) * t.width * t.height;
      }
      return over >= 0;
    };
    const laidOverFromAfar = (prev, a) => {
      const far = [];
      if (behind === 'solid' || behind === 'video' || m.width < Math.min(innerWidth, 1200) * 0.6 || m.height < 160) return far;
      for (; a && a !== root; prev = a, a = composedParent(a)) {
        if (a.children.length <= MAX_FAR_CHILDREN) {
          for (const child of a.children) {
            if (child === prev || overlays.has(child) || mustNotFlip(child)) continue;
            const c = child.getBoundingClientRect();
            if (!c.width || !c.height || overlapWith(c, child) < c.width * c.height * 0.5) continue;
            const style = getComputedStyle(child);
            const onTop = style.position !== 'static' || !!(prev.compareDocumentPosition(child) & Node.DOCUMENT_POSITION_FOLLOWING);
            if (onTop && style.backgroundImage === 'none' && toRGBA(style.backgroundColor)[3] <= 0.1 && child.textContent.trim() && !shielded(child) && wordsOver(child, c)) far.push(child);
          }
        }
        if (a === document.body) break;
      }
      return far;
    };
    // The filter that shows the picture as designed also raises it into the layer of placed
    // things, over any that come before it in the page (ikea.com's yellow card, which sank
    // under the video behind it). One of those is raised a step to stay in front.
    const keepAbove = (child, style) => {
      if (style.position === 'static' || (+style.zIndex || 0) !== 0 || child.hasAttribute(OVER)) return;
      if (!(child.compareDocumentPosition(media) & Node.DOCUMENT_POSITION_FOLLOWING)) return;
      for (let b = media; b && !b.contains(child); b = composedParent(b)) if (getComputedStyle(b).position !== 'static') return; // on top by design
      // (A picture as large as this one, with no words in it, is behind it: garmin.com's first card.)
      if (!child.textContent.trim() && overlapWith(child.getBoundingClientRect(), child) > m.width * m.height * 0.5 && (child.querySelector('img, video') || style.backgroundImage.includes('url('))) return;
      overPending.add(child);
    };
    const shielded = (child) => isShielded(media, child, fixOf);
    // A blur of what lies behind it, somewhere inside an overlay (the glass under the words on apps.apple.com's cards), sees only
    // what shares a filter with it. With the overlay kept by itself the picture isn't among that, and the words lie on the bare picture.
    const blursWithin = (child) => {
      let asks = 40;
      for (const e of child.getElementsByTagName('*')) {
        if (!asks--) break;
        const s = getComputedStyle(e);
        if ((s.backdropFilter || s.webkitBackdropFilter || 'none') !== 'none' && e.offsetWidth >= m.width * 0.5 && e.offsetHeight >= 40) return true;
      }
      return false;
    };
    const found = [];
    let prev = media;
    let a = composedParent(media);
    for (; a && a !== root && a !== document.body; prev = a, a = composedParent(a)) {
      const ab = a.getBoundingClientRect();
      if (ab.width * ab.height > reach) break;
      if (!mustNotFlip(a) && !asDesigned(a) && ['::before', '::after'].some((p) => drawsDarkLayer(getComputedStyle(a, p), true))) {
        keep(a);
        for (const el of laidOverFromAfar(a, composedParent(a))) keep(el);
        return 'frame';
      }
      const children = [...a.children];
      for (let i = 0; i < children.length; i++) {
        const child = children[i];
        if (child === prev || overlays.has(child) || mustNotFlip(child)) continue;
        const c = child.getBoundingClientRect();
        // A wrapper with no size of its own can still place text over the picture (like a
        // headline positioned from inside a zero-height box on an Amazon card): look inside.
        if ((!c.width || !c.height) && children.length < 60 && child.checkVisibility()) {
          children.push(...child.children);
          continue;
        }
        if (!c.width || !c.height || overlapWith(c, child) < c.width * c.height * 0.5) continue;
        const style = getComputedStyle(child);
        const wanted = child.textContent.trim()
          ? behind !== 'video' || luminance(toRGBA(style.color)) > 0.4
          : drawsDarkLayer(style);
        // A solid light panel (the sign-in form beside a school's picture) needs nothing from
        // the picture it covers: it goes dark like any other.
        const panel = wanted && style.backgroundImage === 'none' ? toRGBA(style.backgroundColor) : null;
        if (panel && panel[3] > 0.9 && luminance(panel) > 0.5) {
          keepAbove(child, style);
          continue;
        }
        keepAbove(child, style);
        if (wanted && !shielded(child) && wordsOver(child, c)) {
          if (behind !== 'solid' && !mustNotFlip(a) && !asDesigned(a) && blursWithin(child)) {
            keep(a);
            return 'frame';
          }
          found.push(child);
        }
      }
    }
    found.push(...laidOverFromAfar(prev, a));
    const kept = keptOver.get(media); // from an earlier look; those were skipped above
    const picture = behind !== 'solid' && behind !== 'video';
    if ((!found.length && !kept?.size) || (picture && !isOpaque(behind, media))) return null;
    // Over a plain backdrop nothing is kept, and whatever was kept before its pixels were
    // known is let go again.
    // (Nor over a smaller drawing on white that holds words: a card's own background, mychart.atlantichealth.org.)
    // (Nor over a white ground drawn as a picture, or a smooth pale one behind the words of its own block.)
    if (picture && (isBackdrop(behind, media, m) || (!isJpeg(behind) && imageInfo(behind, media)?.paper) || isWhiteGround(behind, media, m) ||
      (media.tagName !== 'IMG' && !!imageInfo(behind, media)?.soft && !!media.textContent.trim()))) {
      for (const el of kept || []) {
        overlays.delete(el);
        laidOver.delete(el);
        comesFirst.delete(el);
        if (fixOf(el) === 'flip') pending.set(el, null);
        recheckInside(el);
      }
      keptOver.delete(media);
      return 'backdrop';
    }
    if (!found.length) return null;
    // A caption drawn inside a dark box that is kept too (now or earlier) already shows as designed.
    const inKeptBox = (el) => {
      for (let a = composedParent(el); a && a !== root; a = composedParent(a)) {
        if (found.includes(a) || (overlays.has(a) && fixOf(a) === 'flip')) return true;
      }
      return false;
    };
    for (const child of found) if (!inKeptBox(child)) keep(child);
    return null;
  }

  // Words kept as designed because of what lay under them are asked about again while the page goes
  // on changing: a picture can go away, or a light panel be drawn in front of it by a style rule,
  // which nothing announces (reported on nectarsleep.com: dark words on a dark button). Only those on
  // screen, only after something happened, less often the longer nothing is found, and nothing is
  // changed until two looks in a row say so, or words on a moving carousel would flicker.
  const keptWords = new Map(); // words kept by themselves -> how many looks in a row found no reason to
  const laidOver = new Map(); // blocks kept because of a picture from elsewhere -> { media, strikes }
  let mendTimer = 0;
  let mendAt = 0;
  let mendWait = 1000;
  function mendSoon(wait = mendWait) {
    if (!active || (!keptWords.size && !laidOver.size)) return;
    const at = performance.now() + wait;
    if (mendTimer && at > mendAt - 50) return;
    clearTimeout(mendTimer);
    mendAt = at;
    mendTimer = setTimeout(() => {
      mendTimer = 0;
      if (active && !document.hidden) mend();
    }, wait);
  }
  function mend() {
    const fixOf = (a) => a.getAttribute(FIX);
    const inView = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    };
    darkPage = null;
    let found = false;
    const again = (el) => {
      found = true;
      checked.delete(el);
      queue.set(el, false);
    };
    const reason = (el) => overPicture(el, fixOf, isLight(getComputedStyle(el).color)) || onDarkPage(el, fixOf) || onShade(el, fixOf);
    for (const [el, strikes] of keptWords) {
      if (!el.isConnected || fixOf(el) !== 'flip') keptWords.delete(el);
      else if (!inView(el)) continue;
      else if (reason(el)) keptWords.set(el, 0);
      else if (strikes) again(el);
      else {
        found = true;
        keptWords.set(el, 1);
      }
    }
    for (const [el, over] of laidOver) {
      const m = over.media;
      if (!el.isConnected || fixOf(el) !== 'flip') {
        laidOver.delete(el);
        continue;
      }
      if (!inView(el)) continue;
      const r = m.getBoundingClientRect();
      const e = el.getBoundingClientRect();
      let there = m.isConnected && m.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && r.left < e.right && r.right > e.left && r.top < e.bottom && r.bottom > e.top;
      if (there) {
        const [left, right, top, bottom] = shownAcross(m, el); // (a carousel may have been set up since)
        // (Or what was above it has moved it down, all but its top edge: douyu.com's headline.)
        there = (Math.min(right, e.right) - Math.max(left, e.left)) * (Math.min(bottom, e.bottom) - Math.max(top, e.top)) >= e.width * e.height * 0.45 && left < e.right && right > e.left && top < e.bottom && bottom > e.top;
      }
      const words = there ? null : hasOwnText(el) ? el : firstWords(el);
      if (!words || reason(words)) over.strikes = 0;
      else if (!over.strikes++) found = true;
      else {
        overlays.delete(el);
        laidOver.delete(el);
        comesFirst.delete(el);
        keptOver.get(m)?.delete(el);
        if (m.isConnected && parkedMedia.size < MAX_PARKED_MEDIA) parkedMedia.add(m); // it may be shown again
        again(el);
      }
    }
    mendWait = found ? 1000 : Math.min(8000, mendWait * 2);
    if (found) mendSoon(500);
    pump();
  }
  // (What has just been scrolled into view is asked sooner: it is being read.)
  for (const event of ['click', 'scroll', 'keyup']) addEventListener(event, () => mendSoon(event === 'click' ? 1000 : event === 'scroll' ? Math.min(mendWait, 400) : mendWait), { capture: true, passive: true });

  // What the background page measured about an image: { ink, clear }, where ink means
  // dark marks on a clear background (a black logo) and clear is the transparent share.
  // Null while it's still measuring; the element is looked at again once it answers.
  function imageInfo(url, el, whole = false) {
    if (!url || url.startsWith('blob:')) return null;
    if (darkSvgs.has(url)) return darkSvgs.get(url);
    const store = whole === 'svg' ? svgImageFacts : whole === 'page' ? pageImageFacts : whole ? wholeImageFacts : imageFacts;
    const known = store.get(url);
    if (known && !(known instanceof Set)) return known;
    if (known) {
      known.add(el);
      return null;
    }
    store.set(url, new Set([el]));
    const settle = async (facts) => {
      if (facts?.svg && svgFiles.size < 500) svgFiles.add(url);
      if (!looksSvg(url) && facts?.flat === undefined && !facts?.unread) facts = (await ownPicture(url).catch(() => null)) || facts;
      const waiting = store.get(url);
      store.set(url, facts || { ink: false, clear: 1 });
      if (!(waiting instanceof Set)) return;
      for (const w of waiting) {
        checked.delete(w);
        lookAgain(w);
      }
      pump();
    };
    try {
      (whole === 'svg' ? svgFacts(url) : chrome.runtime.sendMessage({ type: 'image', url, whole })).then(settle, () => settle(null));
    } catch {
      settle(null); // the extension was reloaded
    }
    return null;
  }
  // One from the page's own site that couldn't be fetched, mostly because its address leads on to another
  // one, which isn't followed (the white cards of mychart.atlantichealth.org): the page shows it already, and
  // may read what comes from its own site. From anywhere else, the browser doesn't let it.
  async function ownPicture(url) {
    if (!/^https?:/.test(url) || new URL(url).origin !== location.origin) return null;
    const picture = new Image();
    picture.src = url;
    await picture.decode();
    return { ...(await pixelsOf(picture)), w: picture.naturalWidth, h: picture.naturalHeight };
  }
  function pixelsOf(picture) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 64;
    const on = canvas.getContext('2d', { willReadFrequently: true });
    on.drawImage(picture, 0, 0, 64, 64);
    return chrome.runtime.sendMessage({ type: 'pixels', data: Array.from(on.getImageData(0, 0, 64, 64).data) });
  }
  // An SVG file goes dark with the page, as most are icons and drawings on a light ground. One with
  // large dark areas (the hills behind many schools' Aspen sign-ins) would turn light instead, so it is
  // kept as a photo is. Only a page can draw one, so that is done here: as an image, in which
  // nothing runs and nothing else is loaded.
  const MAX_SVG_ADDRESS = 400000;
  async function svgFacts(url, most = MAX_SVG_ADDRESS) {
    const data = /^data:image\/svg\+xml/i.test(url);
    if (data && url.length > most) return null;
    const file = data ? null : await chrome.runtime.sendMessage({ type: 'image', url, whole: 'svg' });
    // (One of more than a megabyte is no icon and no plain drawing: app.singleops.com's holds photos.)
    if (file?.big) return { ink: false, clear: 0, big: true };
    const text = file?.svg;
    if (!data && !text) return null;
    const drawing = new Image();
    await new Promise((done, failed) => {
      drawing.onload = done;
      drawing.onerror = failed;
      drawing.src = data ? url : 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(text);
    });
    const facts = await pixelsOf(drawing);
    return facts && { ...facts, photo: !data && /<image\b[^>]*href\s*=\s*["']data:image\/(png|jpe?g|webp)/i.test(text) };
  }
  // Asked only of those that reach across half the window, or a quarter of it if they are as high as a
  // panel; one of those also has to be a solid picture (raymourflanigan.com), not a drawing by itself.
  function isDarkSvg(url, el) {
    if (!looksSvg(url)) return false;
    if (darkSvgs.has(url)) return true;
    const r = el.getBoundingClientRect();
    const wide = r.width >= innerWidth * 0.5;
    if (!wide && !(r.width >= innerWidth * 0.25 && r.height >= 200)) return false;
    if (r.height < (el.tagName === 'IMG' ? 100 : 40)) return false;
    const facts = imageInfo(url, el, 'svg');
    if (!facts?.big && (!facts?.massed || facts.paper || facts.dusk < 0.15 || facts.dusk < facts.glare * 0.5 || (!wide && facts.clear > 0.02))) return false;
    darkSvgs.set(url, facts);
    return true;
  }
  // Some SVG files are only a wrapper around a photo or a painted picture (quizhero.com's covers): one of those
  // is shown as designed like any other, from the size of a small cover on. Black lettering isn't, nor is a drawing on white.
  function isPhotoSvg(url, el) {
    const r = el.getBoundingClientRect();
    if (!looksSvg(url) || r.width < 100 || r.height < 80) return false;
    const facts = imageInfo(url, el, 'svg');
    if (!facts || !(facts.big || (facts.photo && !facts.paper && !facts.ink && !facts.lettering))) return false;
    darkSvgs.set(url, facts);
    return true;
  }
  // A drawing in the page itself can be as large and as dark as one of those files (the red and purple
  // waves behind platform.scholastic.com's sign-in). It is measured the same way, from a copy that says
  // its colours outright, as they may come from the page's style rules.
  const drawings = new WeakMap(); // drawing -> its facts, or null while they are being measured
  const MAX_SHAPES = 300;
  const MAX_DRAWING = 1500000; // (one can hold a picture of its own, as those waves do)
  function settleDrawing(svg, r, inverted, holder, pending, fixOf) {
    // (One can have a dark background of its own, whatever is drawn on it: tandyleather.com's slides.)
    const ground = toRGBA(getComputedStyle(svg).backgroundColor);
    const filled = ground[3] > 0.9 && isDark(ground);
    if (!filled && !drawings.has(svg)) {
      drawings.set(svg, null);
      measureDrawing(svg, r).then((facts) => {
        drawings.set(svg, facts || {});
        if (!facts?.massed) return;
        checked.delete(holder);
        lookAgain(holder);
        pump();
      }, () => drawings.set(svg, {}));
      return;
    }
    const facts = filled ? { massed: true, dusk: 1, clear: 0 } : drawings.get(svg);
    // (One with words of its own has to fill its place: the names beside a chart lie on the page.)
    // (Nor is a light one with dark parts kept: dark words on it turn light with the page.)
    if (!facts?.massed || facts.paper || facts.dusk < 0.15 || facts.dusk < (1 - facts.clear) * (facts.words ? 0.3 : 0.5) || (facts.words && facts.clear > 0.02)) return;
    const fix = inverted && !isFaint(svg) ? 'flip' : null;
    if (fix === fixOf(svg)) return;
    pending.set(svg, fix);
    if (fix) {
      keepNextAbove(svg);
      // (The pointer may pass through it, and then the browser doesn't list it under the words in front of it: the
      // wine-red shape behind wayground.com's headline. Where it fills its place, light words over it stay light.)
      if (getComputedStyle(svg).pointerEvents === 'none' && facts.clear < 0.1) quiet.add(svg);
      rereadLightText(r);
    }
  }
  // A photo can be set inside a drawing (the car beamng.com opens with; the round portraits of many sites): it is
  // shown as designed like any other picture, unless the whole drawing is, or it is black lettering on nothing.
  function settlePhotos(svg, pending, fixOf) {
    const photos = svg.getElementsByTagName('image');
    if (!photos.length || photos.length > 60) return;
    let inverted = fixOf(svg) !== 'flip';
    for (let a = composedParent(svg); a && a !== root; a = composedParent(a)) if (fixOf(a) === 'flip') inverted = !inverted;
    for (const photo of photos) {
      const r = photo.getBoundingClientRect();
      const url = photo.href?.baseVal;
      // (One that a shape is filled with has no size of its own.)
      if (!url || looksSvg(url) || ((r.width < 24 || r.height < 24) && !photo.closest('pattern'))) continue;
      const file = url.startsWith('data:') ? url : new URL(url, document.baseURI).href;
      const fix = inverted && !isInk(file, photo) ? 'undo' : null;
      if (fix !== fixOf(photo)) pending.set(photo, fix);
      const dim = fix && glares(file, photo, r.width ? r : svg.getBoundingClientRect()) ? 'undo' : null;
      if (dim !== photo.getAttribute(DIM)) dimPending.set(photo, dim);
    }
  }
  async function measureDrawing(svg, r) {
    const shapes = svg.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,g,stop,use,text');
    if (!shapes.length || shapes.length > MAX_SHAPES) return null;
    const copy = svg.cloneNode(true);
    const copies = copy.querySelectorAll('path,rect,circle,ellipse,polygon,polyline,line,g,stop,use,text');
    shapes.forEach((shape, i) => {
      const s = getComputedStyle(shape);
      const own = shape.tagName === 'stop' ? { 'stop-color': s.stopColor, 'stop-opacity': s.stopOpacity } :
        { fill: s.fill, stroke: s.stroke, 'stroke-width': s.strokeWidth, opacity: s.opacity, 'fill-opacity': s.fillOpacity, display: s.display };
      copies[i].removeAttribute('class');
      copies[i].setAttribute('style', Object.entries(own).map(([k, v]) => `${k}:${v}`).join(';'));
    });
    copy.removeAttribute('class');
    copy.removeAttribute('style');
    copy.setAttribute('width', Math.round(r.width));
    copy.setAttribute('height', Math.round(r.height));
    copy.setAttribute('color', getComputedStyle(svg).color);
    const facts = await svgFacts('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy)), MAX_DRAWING);
    return facts && { ...facts, words: !!svg.querySelector('text') };
  }
  const isJpeg = (url) => /\.jpe?g([?#]|$)/i.test(url || '');
  const isInk = (url, el) => !!url && !isJpeg(url) && !!imageInfo(url, el)?.ink;
  // A wordmark banner is several times wider than it is tall (a site's name across its
  // header). Dark lettering there is often drawn next to a coloured emblem, which keeps the
  // image from counting as ink; left as designed, the lettering would be black on charcoal.
  // (Three and a half times as wide is enough: the name of Ogden's school district beside Canvas's, 372 by 99.)
  const isBanner = (box) => box.height >= 8 && box.height <= 220 && box.width <= 1600 && box.width >= box.height * 3.5;
  const isLettering = (url, el) => !!url && !isJpeg(url) && !!imageInfo(url, el)?.lettering;
  const isOpaque = (url, el) => isJpeg(url) || imageInfo(url, el)?.clear < 0.02;
  // A picture that is light all over with nothing in it: the pale gradient behind a page's
  // opening section, saved as an image. It is part of the page's background, so it goes
  // dark with the page, and the text over it turns light like any other text. Asked only
  // of pictures wide enough to be one; a photo is never this smooth.
  // (So does a plain drawing on white, the pattern behind many schools' sign-ins.)
  // (A lower one counts if it is the background of a block with words in it: www.mountainproject.com's bar.)
  const isBackdrop = (url, el, box) => {
    const high = box.height >= 300 || (box.height >= 80 && el.tagName !== 'IMG' && !!el.textContent.trim());
    const facts = box.width >= innerWidth * 0.6 && high ? imageInfo(url, el, true) : null;
    return !!facts && (facts.soft || !!facts.paper);
  };

  // A picture that is as good as all white is no photo but a ground drawn as a picture: the white panel that a page's
  // words are set on (unemployment.cmt.ohio.gov), or a white sheet behind the whole window
  // (montebellousd.instructure.com). Kept as designed it is only taken down by a quarter, and the page stays light
  // there; so it goes dark with the page. (A white thing photographed on white lies in the middle of its picture,
  // where this one has nothing, and the words beside it are a headline, not the page.)
  const isWhiteGround = (url, el, box) => {
    const underWords = box.width >= innerWidth * 0.6 && box.height >= 300 && el.textContent.trim().length >= 400;
    if (!underWords && !fillsWindow(box)) return false;
    const facts = imageInfo(url, el, true);
    // (Or a light texture, the same all over: www.bufordcityschools.org's linen behind the whole page.)
    return !!facts && (facts.bare >= 0.97 || (!!facts.even && facts.glare >= 0.95));
  };

  // A bar of a menu drawn as a dark picture, as long as the bar or repeated along it.
  function isDarkBar(el, style, url) {
    if (!el.textContent.trim()) return false;
    const box = el.getBoundingClientRect();
    if (box.width < 200 || box.height < 14 || box.height > 160 || !lightWords(el, style)) return false;
    const facts = imageInfo(url, el, true);
    // (One that couldn't be measured is taken for dark if nothing can shine through it: light words were put on it.)
    if (facts && facts.flat === undefined && !facts.w) return isJpeg(url);
    if (!facts?.deep || !facts.w) return false;
    return !/^auto/.test(style.backgroundSize) || (box.height <= facts.h * 1.3 && (/^repeat(-x)?$/.test(style.backgroundRepeat) || facts.w >= box.width * 0.8));
  }

  // A whole column or band drawn as one dark line, repeated down or across all of it, with light words on it
  // (viewer.jwpepper.com).
  function isDarkGround(el, style, url) {
    const along = style.backgroundRepeat;
    if (!/^repeat-[xy]$/.test(along) || !/^auto( auto)?$/.test(style.backgroundSize)) return false;
    const box = el.getBoundingClientRect();
    if (box.width < 200 || box.height <= 160 || !el.textContent.trim()) return false;
    const facts = imageInfo(url, el, isJpeg(url));
    if (!facts?.deep || !facts.w || (along === 'repeat-y' ? facts.w < box.width * 0.9 : facts.h < box.height * 0.9)) return false;
    return lightWords(el, style);
  }

  // A photo can be said to repeat along a block that it fills by itself (davidjeremiah.org's opening picture):
  // then it never does, unless the window is very wide.
  function fillsAlone(el, style, url) {
    const box = el.getBoundingClientRect();
    if (box.width < 200 || box.height < 160 || !/^auto( auto)?$/.test(style.backgroundSize)) return false;
    const size = imageInfo(url, el);
    if (!size?.w || size.w < box.width * 0.9 || size.h < box.height * 0.9) return false;
    return !(isJpeg(url) ? imageInfo(url, el, true) : size)?.flat;
  }

  // A small light picture repeated across a block (paper, linen: the foot of frances.oregon.gov) is a
  // texture, not a photo, however rough it is.
  const MAX_TILE = 400;
  function isLightTile(style, url, el, box) {
    if (style.backgroundRepeat !== 'repeat' || !/^auto( auto)?$/.test(style.backgroundSize)) return false;
    const small = (f) => f?.w && f.h && f.w <= MAX_TILE && f.h <= MAX_TILE && (box.width >= f.w * 2 || box.height >= f.h * 2);
    if (!small(imageInfo(url, el))) return false;
    const facts = imageInfo(url, el, isJpeg(url));
    return facts?.glare >= 0.9 && !(facts.clear > 0.02);
  }

  // One picture stretched behind a whole page that is taller than the window (the sign-in of the
  // Focus school portals) is a photo too, not a texture, unless it is a bright one: kept as
  // designed, that would leave the page light.
  const isPagePhoto = (url, el, style, box) => {
    if (!/\bcover\b/.test(style.backgroundSize) || box.height > innerHeight * 4) return false;
    const facts = imageInfo(url, el, 'page');
    return !!facts && !(facts.glare >= 0.3);
  };

  // A picture filling most of the window's width that is mostly white (a phone on a white
  // ground, a hazy sky) lights up the room however well the rest of the page is darkened, so
  // it is taken down by a quarter. Smaller pictures, and darker ones, are left alone.
  // (One that takes up nearly half the window counts however narrow it is (klaviyo.com), and is read even
  // if it is a big file: fashionphile.com.)
  // (And one that fills most of it needs less white than that: donors.vitalant.org's pale sky.)
  const glares = (url, el, box) => {
    const share = box.width * Math.min(box.height, innerHeight) / (innerWidth * innerHeight);
    if ((box.width < innerWidth * 0.6 && share < 0.4) || box.height < 300) return false;
    if (share >= 0.45 && lightVeil(el, box)) return true;
    return imageInfo(url, el, share >= 0.4 ? 'page' : true)?.glare >= (share >= 0.7 ? 0.3 : 0.45);
  };

  // A film as white as such a picture is dimmed as well, where the page may look at it: one from its own site.
  // The first picture of it that there is decides.
  const films = new Map(); // address -> its facts, or null while they are being measured or can't be
  function filmGlares(film, url) {
    const box = film.getBoundingClientRect();
    const share = box.width * Math.min(box.height, innerHeight) / (innerWidth * innerHeight);
    if (!url || (box.width < innerWidth * 0.6 && share < 0.4) || box.height < 300) return false;
    if (films.has(url)) return films.get(url)?.glare >= (share >= 0.7 ? 0.3 : 0.45);
    if (film.readyState < 2) return false; // (asked again once it has one: onFilm)
    films.set(url, null);
    Promise.resolve().then(() => pixelsOf(film)).then((facts) => {
      if (!facts || facts.clear > 0.9) return void films.delete(url); // (not drawn yet: asked again when it plays)
      films.set(url, facts);
      checked.delete(film);
      lookAgain(film);
      pump();
    }, () => {}); // (from another site: the browser doesn't let it be read)
    return false;
  }
  function onFilm(e) {
    if (!active || !(e.target instanceof HTMLVideoElement)) return;
    checked.delete(e.target);
    lookAgain(e.target);
    pump();
  }

  // (However dark the photo, if a pale layer is drawn over it by ::before or ::after: wexfsm.com.)
  function lightVeil(el, box) {
    return el.tagName !== 'IMG' && ['::before', '::after'].some((p) => {
      const s = getComputedStyle(el, p);
      if (s.content === 'none' || s.position !== 'absolute' || +s.opacity < 0.9 || s.backgroundImage.includes('url(')) return false;
      if (parseFloat(s.width) < box.width * 0.9 || parseFloat(s.height) < box.height * 0.9) return false;
      const colours = s.backgroundImage.includes('gradient(') ? coloursIn(s.backgroundImage) : [toRGBA(s.backgroundColor)];
      return colours.every((c) => c[3] < 0.1 || luminance(c) > 0.6) && colours.reduce((sum, c) => sum + c[3], 0) / colours.length >= 0.4;
    });
  }

  // Dark lettering and links kept as designed on such a picture go down with it, or a blue link
  // would lose its contrast (apple.com). Light lettering stays as it is, and so does a card with a
  // background of its own. (The words decide, not the block around them: gifthealth.com's menu.)
  function darkLettering(el) {
    if (hasOwnText(el) || holdsValue(el)) return !isLight(getComputedStyle(el).color);
    const words = firstWords(el);
    if (!words) return !isLight(getComputedStyle(el).color);
    for (let a = words; a && a !== el; a = composedParent(a)) if (toRGBA(getComputedStyle(a).backgroundColor)[3] >= 0.5) return false;
    return !lightWords(el, getComputedStyle(el));
  }
  function dimAlong(picture, things, fixOf) {
    const m = picture.getBoundingClientRect();
    for (const el of things) {
      if (!el.isConnected || el.hasAttribute(DIM) || fixOf(el) !== 'flip' || picture.contains(el)) continue;
      const t = el.getBoundingClientRect();
      const x = t.left + t.width / 2;
      const y = t.top + t.height / 2;
      if (x <= m.left || x >= m.right || y <= m.top || y >= m.bottom || !darkLettering(el)) continue;
      dimPending.set(el, 'along');
    }
  }

  function onImageLoad(e) {
    if (active && e.target instanceof HTMLLinkElement) newStyles();
    if (!active || !(e.target instanceof HTMLImageElement)) return;
    checked.delete(e.target);
    lookAgain(e.target);
    pump();
  }

  // --- Start ------------------------------------------------------------------

  // Go dark immediately so light pages never flash white while settings load;
  // storage answers within a few milliseconds and corrects this if needed.
  apply(true);

  chrome.storage.local.get({ enabled: true, disabledSites: [], darkSites: {} }, (s) => {
    enabled = s.enabled;
    siteOff = s.disabledSites.includes(host);
    if (!judged) nativeDark = !!s.darkSites[host];
    refresh();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (gone || area !== 'local' || !(changes.enabled || changes.disabledSites)) return;
    if (changes.enabled) enabled = changes.enabled.newValue !== false;
    if (changes.disabledSites) siteOff = (changes.disabledSites.newValue || []).includes(host);
    refresh();
  });

  chrome.runtime.onMessage.addListener((msg) => {
    if (gone || msg?.type !== 'toggle-site') return;
    if (privateWindow) {
      siteOff = !siteOff; // for this tab only
      refresh();
      return;
    }
    chrome.storage.local.get({ disabledSites: [] }, ({ disabledSites }) => {
      const sites = disabledSites.filter((h) => h !== host);
      if (sites.length === disabledSites.length) sites.push(host);
      chrome.storage.local.set({ disabledSites: sites });
    });
  });

  // Images get their size, and their pixels can be checked, only once loaded; a lazy one's
  // photo (its currentSrc) is known only then too.
  document.addEventListener('load', onImageLoad, true);
  for (const event of ['loadeddata', 'playing']) document.addEventListener(event, onFilm, true);

  // A background or text colour can also change with nothing on the page changing at all:
  // a CSS transition or animation running its course (a promo strip fading from blue to
  // white a few seconds in). The element is looked at again the moment it finishes; a new
  // text colour is inherited, so everything inside it is too.
  function onColourSettled(e) {
    const el = e.composedPath?.()[0] || e.target;
    if (!active || !(el instanceof Element)) return;
    if (parkedFixed.size || parkedMedia.size || parkedBlocks.size) checkParkedSoon(); // a fade or slide may have just shown one
    const text = e.propertyName === 'color';
    if (e.type === 'transitionend' && !text && !/^background/.test(e.propertyName)) return;
    checked.delete(el);
    queue.set(el, text || queue.get(el) || false);
    pump();
  }
  document.addEventListener('transitionend', onColourSettled, true);
  document.addEventListener('animationend', onColourSettled, true);

  // What a later look at the whole page hangs on: its style rules, the window, and the
  // page's own size. Returns which of those changed since the last call. (Sheets from
  // another site can't be read, so each counts as one rule.)
  const last = { rules: -1, window: '', size: '' };
  function whatMoved() {
    let rules = document.adoptedStyleSheets.length;
    for (const sheet of document.styleSheets) {
      // (Many pages load a sheet as "print" and switch it on once it is in.)
      if (sheet.disabled || (sheet.media.length && !matchMedia(sheet.media.mediaText).matches)) continue;
      try {
        rules += sheet.cssRules.length + 1;
      } catch {
        rules += 1;
      }
    }
    const now = { rules, window: `${innerWidth}x${innerHeight}`, size: `${root.scrollWidth}x${root.scrollHeight}` };
    const moved = { rules: now.rules !== last.rules, window: now.window !== last.window, size: now.size !== last.size };
    Object.assign(last, now);
    return moved;
  }

  // A page can give an element a shadow root at any time, and nothing announces it. Custom
  // elements do it when their script arrives, often long after they were first looked at.
  function lateShadowRoots() {
    for (const el of document.getElementsByTagName('*')) {
      const shadow = el.shadowRoot || (el.localName.includes('-') ? shadowOf(el) : null);
      if (!shadow || checked.has(shadow)) continue;
      checked.delete(el);
      queue.set(el, false);
    }
  }

  // One that arrives after the last of those looks (a cookie notice made as a web component:
  // awaytravel.com) is asked a few more times, by itself.
  const MAX_AWAITED = 200;
  const awaited = new WeakSet();
  let newcomers = null;
  function awaitShadow(el) {
    if (awaited.has(el)) return;
    awaited.add(el);
    if (!newcomers) {
      const these = (newcomers = new Set());
      setTimeout(() => (newcomers = null), 200);
      for (const ms of [400, 1000, 2500, 6000]) {
        setTimeout(() => {
          for (const e of these) {
            if (e.isConnected && !shadowOf(e)) continue;
            these.delete(e);
            if (!active || !e.isConnected) continue;
            checked.delete(e);
            queue.set(e, false);
          }
          pump();
        }, ms);
      }
    }
    if (newcomers.size < MAX_AWAITED) newcomers.add(el);
  }

  // Sites that are already dark (or follow macOS dark mode) are left alone. Judged
  // again after load, and twice more later for pages that render late. The page is looked
  // through again at load (`whole`), when its styles and sizes are finally in. The two
  // later looks used to cost as much as the first, so now they go only as far as what
  // could have moved: new style rules or a resized window mean everything again; otherwise
  // the elements that paint something or are handled by size, plus whatever is around
  // anything restyled since. Most elements paint nothing and are left alone.
  const settle = (whole) => {
    if (gone) return;
    const moved = whatMoved();
    // (Nothing is watched on a page that is left alone, so nothing says whether it changed: one
    // with a dark loading screen, like test.mapnwea.org, is asked again each time.)
    if (whole || moved.rules || moved.window || moved.size || touched || !active) judgePage();
    touched = false;
    if (!active) {
      restyled.clear();
      return;
    }
    if (whole || moved.rules || moved.window || !sized ||
      restyled.size > 40 || restyled.has(root) || restyled.has(document.body)) {
      rescan();
    } else {
      for (const el of sized) {
        if (!el.isConnected) {
          sized.delete(el);
          continue;
        }
        checked.delete(el);
        queue.set(el, false);
      }
      for (const el of restyled) {
        if (!el.isConnected) continue;
        let covered = false; // inside something else on the list
        for (let a = composedParent(el); a && !covered; a = composedParent(a)) covered = restyled.has(a);
        if (!covered) recheckInside(el);
      }
      lateShadowRoots();
      pump();
    }
    restyled.clear();
  };
  const settleLater = () => settle(false);
  // Style rules that arrive after the last of those looks can turn an element nobody touched
  // into a backdrop (OneTrust's cookie notice on nfl.com). A few more looks are kept for that,
  // no more, because some sites add styles all the time.
  // A popup's dimming layer covers everything, so on a busy page it can't wait for its turn in
  // the queue: the whole page would sit behind a white haze until then. Popups are added
  // straight to <body>, the layer at the top or one level down.
  // Asked once per frame, just before the browser draws it. Asking at every change made the
  // browser work out the page's styles over and over while it was still loading.
  const dimAsks = new Set();
  function dimSoon(el) {
    if (!dimAsks.size) {
      requestAnimationFrame(() => {
        const asks = [...dimAsks];
        dimAsks.clear();
        for (const e of asks) if (e.isConnected) dimAtOnce(e);
      });
    }
    dimAsks.add(el);
  }
  function dimAtOnce(added) {
    // (While the page's own markup is still coming in there are no popups yet, just the page.)
    if (!active || document.readyState === 'loading' || added.childElementCount > 8) return;
    for (const el of [added, ...added.children]) {
      if (el.childElementCount && el !== added && el.style?.position !== 'fixed') continue;
      if (el.hasAttribute(FIX) || checked.has(el)) continue; // (already looked at in full)
      const style = getComputedStyle(el);
      const position = style.position;
      if (position !== 'fixed' && position !== 'absolute') continue;
      // (Or solid black, see-through as a whole: Colorbox on sportsmans.com.)
      const solid = +style.opacity < 0.95 && isDark(toRGBA(style.backgroundColor)) && toRGBA(style.backgroundColor)[3] > 0.9;
      // (A fixed one may hold the popup itself.)
      if (el.textContent.trim() && (solid || position !== 'fixed')) continue;
      if (style.backgroundImage !== 'none' || !(solid || drawsDarkLayer(style)) || !fillsWindow(el.getBoundingClientRect())) continue;
      scrimColour.set(el, toRGBA(style.backgroundColor));
      dimAsMuch(el);
      el.setAttribute(FIX, 'scrim');
    }
  }
  // The same for one that arrives deeper down, or gets its style after it arrived, when it is fixed to
  // the window by a style of its own (Klaviyo's popups, on very many shops).
  const dimAsked = new WeakMap();
  function dimFixed(added) {
    for (let e = added, depth = 0; e && depth < 4; e = e.firstElementChild, depth++) {
      if (!e.getAttribute('style')?.includes('fixed') || e.style?.position !== 'fixed') continue;
      const asked = dimAsked.get(e) || 0;
      if (asked < 5) dimSoon(e);
      dimAsked.set(e, asked + 1);
      return;
    }
  }
  let looksLeft = 3;
  let lookSoon = 0;
  function newStyles() {
    if (sized || lookSoon || !looksLeft) return;
    looksLeft--;
    lookSoon = setTimeout(() => {
      lookSoon = 0;
      settle(false);
    }, 600);
  }
  // (The page may be there already, if it has just been given another <html>.)
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', judgePage, { once: true });
  else setTimeout(judgePage);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden || !judgeWhenShown) return;
    judgeWhenShown = false;
    settle(true);
    setTimeout(settleLater, 1500);
  });
  const onLoad = () => {
    settle(!began);
    // (Something that was put aside may have moved up since.)
    for (const el of aside) {
      if (el.getBoundingClientRect().top >= innerHeight * 1.5) continue;
      aside.delete(el);
      putAside = new WeakSet(aside);
      queue.set(el, ARRIVED);
    }
    pump();
    setTimeout(() => {
      settleLater();
      letGo();
    }, 1500);
    setTimeout(() => {
      settleLater(); // pages still filling in at load can look dark (just a photo banner)
      sized = null; // the page has settled; stop keeping track
    }, 5000);
  };
  if (document.readyState === 'complete') setTimeout(onLoad);
  else window.addEventListener('load', onLoad, { once: true });

  // A page can write itself anew from start to end (document.open: secure.nmi.com, once its check of the
  // browser is done), or put another <html> in place of its own. Everything above hangs on the one it began
  // with, so it begins again with the new one.
  new MutationObserver((_, watcher) => {
    if (!document.documentElement || document.documentElement === root) return;
    watcher.disconnect();
    gone = true;
    active = false;
    stopScanning();
    nightReader();
  }).observe(document, { childList: true });
})();
