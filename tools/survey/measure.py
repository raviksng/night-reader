import json, sys
import numpy as np
from PIL import Image
def linear(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def contrast(lum, box):
    x, y, w, h = box; b = lum[max(0, y):y + h, max(0, x):x + w]
    return (np.percentile(b, 97) + 0.05) / (np.percentile(b, 3) + 0.05) if b.size >= 60 else None
# Words that can be read as designed, and with Night Reader lie there in the colour of what is behind them.
def unseen(P, N, p, n):
    there = {}; R = []
    for w, b in zip(n['words'], n['text']): there.setdefault(w, []).append(b)
    for w, b in zip(p['words'], p['text']):
        c = contrast(P['lum'], b)
        if c is None or c < 4.5 or w not in there: continue
        q = min(there[w], key=lambda t: abs(t[1] - b[1]) + abs(t[0] - b[0]))
        if abs(q[0] - b[0]) > 40 or abs(q[1] - b[1]) > 150: continue
        d = contrast(N['lum'], q)
        if d is not None and d < 1.5: R.append(w)
    return R
# Pictures whose light parts are dark and whose dark parts are light. Not counted: drawings (SVG), which go with the
# page, and black lettering on nothing, which is turned on purpose ("ink").
def negative(P, N, p, n):
    R = ['a film'] * any(len(q) > 13 and q[13] and q[2] >= 120 and q[3] >= 80 for q in n['pics']); there = {q[4]: q for q in n['pics'] if len(q) > 11 and q[4]}
    for q in p['pics']:
        if len(q) < 12 or not q[4] or not q[6] or q[4] not in there or '.svg' in q[4].lower() or 'image/svg' in q[4][:20]: continue
        m = there[q[4]]
        if m[5] == 'ink' or not m[6] or abs(m[2] - q[2]) > 4 or abs(m[3] - q[3]) > 4: continue
        H, W = P['grey'].shape; l = max(0, -q[0], -m[0], q[7] - q[0], m[7] - m[0]); t = max(0, -q[1], -m[1], q[8] - q[1], m[8] - m[1])
        r = min(q[2], W - q[0], W - m[0], q[9] - q[0], m[9] - m[0]); b = min(q[3], H - q[1], H - m[1], q[10] - q[1], m[10] - m[1])
        if r - l < 120 or b - t < 80 or q[11] < 6 or (len(q) > 12 and min(q[12], m[12]) < 90): continue # (too small, behind something else, or see-through)
        # (Under a menu fixed to the top of the window, that menu would be taken for part of it. The window before shows it whole.)
        if min(q[1] + t, m[1] + t) < 110 and q[10] - q[8] < 700 and q[1] < 0: continue
        A = P['grey'][q[1] + t:q[1] + b, q[0] + l:q[0] + r]; B = N['grey'][m[1] + t:m[1] + b, m[0] + l:m[0] + r]
        if A.shape != B.shape: continue
        # What is drawn in it (whatever differs from its most common shade, its ground or the page shining through): does
        # each part of that lie nearer to how it was designed, dimmed or not, or to its negative?
        # (Words over it are no part of it.)
        words = np.zeros(A.shape); x0, y0 = q[0] + l, q[1] + t
        for x, y, w, h in p['lines']: words[max(0, y - y0 - 3):max(0, y + h - y0 + 3), max(0, x - x0 - 3):max(0, x + w - x0 + 3)] = 1
        small = lambda a: np.asarray(Image.fromarray((a * 255).astype('uint8')).resize((48, 48), Image.BOX), dtype=float).ravel()
        # (A gradient saved as a picture, with no edge anywhere in it, is a ground like any other, and goes dark with the page.)
        g = small(A).reshape(48, 48); w = small(words).reshape(48, 48) >= 20
        step = np.maximum(np.abs(np.diff(g, axis=0))[:, :-1], np.abs(np.diff(g, axis=1))[:-1, :]); clear = ~(w[:-1, :-1] | w[1:, :-1] | w[:-1, 1:])
        if not clear.any() or np.percentile(step[clear], 99) < 10: continue
        # (A drawing in one or two plain colours on a ground of one colour, such as a row of blue dots or a green grid, goes dark with
        # the page as an SVG file does, and is meant to. A photo has more colours, and a white thing photographed on white has none.
        # Seen in batch 2: 7 of 15 failing pages were such drawings, on fluency.amplify.com and garlandisd.net.)
        C = P['rgb'][q[1] + t:q[1] + b, q[0] + l:q[0] + r].reshape(-1, 3).astype(np.int64); key = (C[:, 0] >> 4) * 256 + (C[:, 1] >> 4) * 16 + (C[:, 2] >> 4)
        count = np.bincount(key, minlength=4096); drawn = C[key != count.argmax()]
        if count.max() >= 0.5 * len(C) and len(drawn):
            strong = drawn[(drawn.max(axis=1) - drawn.min(axis=1)) >= 60]
            if len(strong) >= 0.7 * len(drawn):
                hue = np.where(strong.argmax(axis=1) == 0, 0, np.where(strong.argmax(axis=1) == 1, 4, 8)) + np.where(strong.argmax(axis=1) == 0, strong[:, 1] - strong[:, 2], np.where(strong.argmax(axis=1) == 1, strong[:, 2] - strong[:, 0], strong[:, 0] - strong[:, 1])) * 2 / (strong.max(axis=1) - strong.min(axis=1))
                if np.sort(np.bincount(np.floor(hue).astype(np.int64) % 12, minlength=12))[-2:].sum() >= 0.9 * len(strong): continue
        free = small(words) < 20; A, B = small(A)[free], small(B)[free]
        if len(A) < 400: continue
        # (Pale all over, with nothing dark in it: a ground for words, which goes dark with the page. On one set as a background, small icons may lie.)
        if np.percentile(A, 5 if len(q) > 15 and q[15] else 1) > 150: continue
        ground = np.bincount(A.astype(int), minlength=256).argmax()
        turned = 29 + 203 * (1 - A / 255); drawn = (np.abs(A - ground) > 12) & (np.abs(turned - A) > 50)
        if drawn.mean() < 0.02: continue # (next to nothing in it, or all of it mid-grey)
        kept = np.minimum(np.abs(B - A), np.abs(B - 0.74 * A))
        if (np.abs(B - turned) < kept)[drawn].mean() > 0.8: R.append(q[4][:200])
    return R
def look(path, boxes, pics=()):
    im = Image.open(path).convert('RGB'); a = np.asarray(im, dtype=np.float32)
    lum = 0.2126 * linear(a[..., 0]) + 0.7152 * linear(a[..., 1]) + 0.0722 * linear(a[..., 2])
    grey = np.asarray(im.convert('L'), dtype=np.float32); q = []
    for x, y, w, h in boxes:
        b = lum[max(0, y):y + h, max(0, x):x + w]
        if b.size >= 60: q.append((np.percentile(b, 97) + 0.05) / (np.percentile(b, 3) + 0.05))
    outside = np.ones(grey.shape, bool)
    moving = np.zeros(grey.shape, bool)
    for o in pics:
        if len(o) > 14 and o[14]: moving[max(0, o[1]):max(0, o[1] + o[3]), max(0, o[0]):max(0, o[0] + o[2])] = True
    for x, y, w, h in [o[:4] for o in pics]: outside[max(0, y):max(0, y + h), max(0, x):max(0, x + w)] = False
    # A light ground that is only dimmed (a white picture behind the page, shown at three quarters of its brightness) is one flat, light
    # grey, under the mark for "bright". Where no picture is, or where words are read on it, it is the page's ground and no photo, and
    # the page is not dark there. (montebellousd.instructure.com and unemployment.cmt.ohio.gov passed with more than a third of the window like that.)
    mid = (grey > 150) & (grey <= 200); pale = ground = 0.0
    if mid.any():
        h = np.bincount(grey[mid].astype(np.int64), minlength=256); t = int(h.argmax()); band = (grey >= t - 3) & (grey <= t + 3); pale = float(band.mean())
        on = sum(1 for x, y, w, h_ in boxes if (b := grey[max(0, y):y + h_, max(0, x):x + w]).size >= 60 and t - 3 <= np.percentile(b, 97) <= t + 3)
        ground = pale if on >= 5 else float((band & outside).mean())
    return {'rgb': np.asarray(im), 'lum': lum, 'moving': moving, 'page': float(((grey > 200) & outside).mean()), 'pale': pale, 'ground': ground, 'grey': grey / 255, 'bright': float((grey > 200).mean()), 'readable': float(np.mean([v >= 4.5 for v in q])) if len(q) >= 10 else None}
def lighter(a, b, k=0):
    if a['grey'].shape != b['grey'].shape: return 0.0
    # (Films and embedded pages show something else at every visit. A film that is a negative is found by its filters: see negative.)
    still = ~(a['moving'] | b['moving'])
    if not k: return float((((a['grey'] - b['grey']) > 0.25) & still).mean())
    # (Further down, the two pages may be a few lines apart: the best fit counts.)
    A, B = np.where(still, a['grey'], 0)[::4, ::4], np.where(still, b['grey'], 1)[::4, ::4]; n = len(A)
    return min(float(((A[max(0, d):n + min(0, d)] - B[max(0, -d):n + min(0, -d)]) > 0.25).mean()) for d in range(-16, 17, 2))
rd = lambda v: None if v is None else round(v, 3)
def judge(p, a, n, cp, ca, cn, k=0):
    R = []
    nb = abs(a['bright'] - p['bright']); nl0 = lighter(a, p, k)
    nt = abs(a['readable'] - p['readable']) if a['readable'] is not None and p['readable'] is not None else 0
    nl = lighter(n, p, k)
    # (A page that is under a fifth bright as designed is a dark page already.)
    # Pictures are meant to keep their own look. A page fails if what is outside them stays light, or if so much of the screen is light pictures that it isn't a dark page.
    if p['bright'] >= 0.2 and (n['page'] + n['ground'] >= 0.12 + 2 * nb or n['bright'] + n['pale'] >= 0.4 + 2 * nb): R.append('not dark')
    if nl > max(0.10, 2 * nl0 + 0.05): R.append('dark turned light')
    if p['readable'] is not None and n['readable'] is not None and n['readable'] < p['readable'] - max(0.10, 2 * nt): R.append('text harder')
    if not k and cp > 800 and cn < 0.5 * cp and ca > 0.5 * cp: R.append('text lost')
    return {'reasons': R, 'bright': rd(n['bright']), 'page': rd(n['page']), 'pale': rd(n['pale']), 'ground': rd(n['ground']), 'lighter': rd(nl), 'readable': rd(n['readable'])}
def measure(s):
    out = {}; k = s.pop('k', 0)
    try:
        L = {x: look(v['png'], v['text'], v.get('pics') or ()) for x, v in s.items()}
        out['plain'] = {'bright': rd(L['plain']['bright']), 'readable': rd(L['plain']['readable'])}
        g = 'again' if 'again' in L else 'plain'; out['nr'] = judge(L['plain'], L[g], L['nr'], s['plain']['chars'], s[g]['chars'], s['nr']['chars'], k)
        out['unseen'] = unseen(L['plain'], L['nr'], s['plain'], s['nr']); out['negative'] = negative(L['plain'], L['nr'], s['plain'], s['nr'])
    except Exception as e: out['error'] = str(e)[:100]
    return out
# The judge is tried on made-up pictures before every round (run.mjs): each fault has to be found, and nothing found where there is none.
def selftest():
    import tempfile, os
    from PIL import ImageDraw
    d = tempfile.mkdtemp(); W, H = 1366, 900; n = [0]; turn = lambda v: round(29 + 203 * (1 - v / 255))
    def page(ground, ink, thing=None, top=None, name=None): # a page of words, one of them on a pill, with a picture of a grey thing on white
        im = Image.new('RGB', (W, H), (ground,) * 3); g = ImageDraw.Draw(im); box = []
        if top is not None: g.rectangle([0, 0, W, 260], fill=(top,) * 3)
        for i in range(14):
            x, y = 60 + (i % 2) * 300, 300 + (i // 2) * 70; box.append([x, y, 200, 20]); c = ink if not (name and i == 0) else ground
            for k in range(0, 200, 12): g.rectangle([x + k, y + 3, x + k + 6, y + 16], fill=(c,) * 3)
        f = (lambda v: v) if thing != 'turned' else turn
        g.rectangle([700, 320, 1260, 860], fill=(f(245),) * 3)
        for r in range(160, 0, -4): g.ellipse([980 - r, 590 - r, 980 + r, 590 + r], fill=(f(min(255, 60 + r)),) * 3)
        n[0] += 1; p = f'{d}/{n[0]}.png'; im.save(p); w = [f'words {i}' for i in range(14)]
        return {'png': p, 'text': box, 'words': w, 'lines': box, 'chars': 2000, 'pics': [[700, 320, 561, 541, 'https://a/thing.jpg', '', 1, 700, 320, 1261, 861, 9, 100, 0, 0, 0]]}
    def found(plain, nr): m = measure({'plain': plain, 'nr': nr}); return ['error ' + m['error']] if 'error' in m else m['nr']['reasons'] + ['words invisible'] * bool(m['unseen']) + ['picture negative'] * bool(m['negative'])
    light = lambda **k: page(255, 20, **k); dark = lambda **k: page(29, 225, **k)
    film = dark(); film['pics'].append([700, 20, 400, 250, '', '', 1, 700, 20, 1100, 270, 9, 100, 1, 1, 1])
    on_picture = page(29, 20); Image.open(on_picture['png']).save(on_picture['png']); g2 = Image.open(on_picture['png']); ImageDraw.Draw(g2).rectangle([40, 280, 660, 800], fill=(192,) * 3)
    for x, y, w, h_ in on_picture['text']:
        for k in range(0, 200, 12): ImageDraw.Draw(g2).rectangle([x + k, y + 3, x + k + 6, y + 16], fill=(20,) * 3)
    g2.save(on_picture['png']); on_picture['pics'].append([40, 280, 621, 521, 'https://a/ground.png', 'flip', 1, 40, 280, 661, 801, 9, 100, 0, 0, 0])
    want = [('a page that went dark as it should', light(), dark(), []), ('a page that stayed light', light(), light(), ['not dark']), ('a dark band that turned light', light(top=10), dark(top=225), ['not dark', 'dark turned light']),
        ('a picture as a negative', light(), dark(thing='turned'), ['picture negative']), ('one word that vanished', light(), dark(name=1), ['words invisible']), ('a film as a negative', light(), film, ['picture negative']),
        ('words too faint', light(), page(29, 80), ['text harder']), ('a page that is only dimmed to a light grey', light(), page(187, 20), ['not dark']), ('words on a white picture that is only dimmed', light(), on_picture, ['not dark'])]
    wrong = [f'{t}: found {found(a, b)}, should be {w}' for t, a, b, w in want if sorted(found(a, b)) != sorted(w)]
    import shutil; shutil.rmtree(d); return wrong, len(want)
if __name__ == '__main__' and '--selftest' in sys.argv:
    wrong, n = selftest(); print('\n'.join(wrong) or f'the judge finds all it should in {n} made-up cases'); sys.exit(1 if wrong else 0)
if __name__ == '__main__':
    for line in sys.stdin:
        r = json.loads(line); print(json.dumps({'id': r['id'], **measure(r['shots'])}), flush=True)
