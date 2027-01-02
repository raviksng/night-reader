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
    R = []; there = {q[4]: q for q in n['pics'] if len(q) > 11 and q[4]}
    for q in p['pics']:
        if len(q) < 12 or not q[4] or not q[6] or q[4] not in there or '.svg' in q[4].lower() or 'image/svg' in q[4][:20]: continue
        m = there[q[4]]
        if m[5] == 'ink' or not m[6] or abs(m[2] - q[2]) > 4 or abs(m[3] - q[3]) > 4: continue
        H, W = P['grey'].shape; l = max(0, -q[0], -m[0], q[7] - q[0], m[7] - m[0]); t = max(0, -q[1], -m[1], q[8] - q[1], m[8] - m[1])
        r = min(q[2], W - q[0], W - m[0], q[9] - q[0], m[9] - m[0]); b = min(q[3], H - q[1], H - m[1], q[10] - q[1], m[10] - m[1])
        if r - l < 120 or b - t < 80 or q[11] < 6: continue # (too small, or behind something else)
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
        free = small(words) < 20; A, B = small(A)[free], small(B)[free]
        if len(A) < 400: continue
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
    for x, y, w, h in [q[:4] for q in pics]: outside[max(0, y):max(0, y + h), max(0, x):max(0, x + w)] = False
    return {'lum': lum, 'page': float(((grey > 200) & outside).mean()), 'grey': grey / 255, 'bright': float((grey > 200).mean()), 'readable': float(np.mean([v >= 4.5 for v in q])) if len(q) >= 10 else None}
def lighter(a, b, k=0):
    if a['grey'].shape != b['grey'].shape: return 0.0
    if not k: return float(((a['grey'] - b['grey']) > 0.25).mean())
    # (Further down, the two pages may be a few lines apart: the best fit counts.)
    A, B = a['grey'][::4, ::4], b['grey'][::4, ::4]; n = len(A)
    return min(float(((A[max(0, d):n + min(0, d)] - B[max(0, -d):n + min(0, -d)]) > 0.25).mean()) for d in range(-16, 17, 2))
rd = lambda v: None if v is None else round(v, 3)
def judge(p, a, n, cp, ca, cn, k=0):
    R = []
    nb = abs(a['bright'] - p['bright']); nl0 = lighter(a, p, k)
    nt = abs(a['readable'] - p['readable']) if a['readable'] is not None and p['readable'] is not None else 0
    nl = lighter(n, p, k)
    # (A page that is under a fifth bright as designed is a dark page already.)
    # Pictures are meant to keep their own look. A page fails if what is outside them stays light, or if so much of the screen is light pictures that it isn't a dark page.
    if p['bright'] >= 0.2 and (n['page'] >= 0.12 + 2 * nb or n['bright'] >= 0.4 + 2 * nb): R.append('not dark')
    if nl > max(0.10, 2 * nl0 + 0.05): R.append('dark turned light')
    if p['readable'] is not None and n['readable'] is not None and n['readable'] < p['readable'] - max(0.10, 2 * nt): R.append('text harder')
    if not k and cp > 800 and cn < 0.5 * cp and ca > 0.5 * cp: R.append('text lost')
    return {'reasons': R, 'bright': rd(n['bright']), 'page': rd(n['page']), 'lighter': rd(nl), 'readable': rd(n['readable'])}
def measure(s):
    out = {}; k = s.pop('k', 0)
    try:
        L = {x: look(v['png'], v['text'], v.get('pics') or ()) for x, v in s.items()}
        out['plain'] = {'bright': rd(L['plain']['bright']), 'readable': rd(L['plain']['readable'])}
        g = 'again' if 'again' in L else 'plain'; out['nr'] = judge(L['plain'], L[g], L['nr'], s['plain']['chars'], s[g]['chars'], s['nr']['chars'], k)
        out['unseen'] = unseen(L['plain'], L['nr'], s['plain'], s['nr']); out['negative'] = negative(L['plain'], L['nr'], s['plain'], s['nr'])
    except Exception as e: out['error'] = str(e)[:100]
    return out
if __name__ == '__main__':
    for line in sys.stdin:
        r = json.loads(line); print(json.dumps({'id': r['id'], **measure(r['shots'])}), flush=True)
