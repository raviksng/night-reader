import json, sys
import numpy as np
from PIL import Image
def linear(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)
def look(path, boxes, pics=()):
    im = Image.open(path).convert('RGB'); a = np.asarray(im, dtype=np.float32)
    lum = 0.2126 * linear(a[..., 0]) + 0.7152 * linear(a[..., 1]) + 0.0722 * linear(a[..., 2])
    grey = np.asarray(im.convert('L'), dtype=np.float32); q = []
    for x, y, w, h in boxes:
        b = lum[max(0, y):y + h, max(0, x):x + w]
        if b.size >= 60: q.append((np.percentile(b, 97) + 0.05) / (np.percentile(b, 3) + 0.05))
    outside = np.ones(grey.shape, bool)
    for x, y, w, h in pics: outside[max(0, y):max(0, y + h), max(0, x):max(0, x + w)] = False
    return {'page': float(((grey > 200) & outside).mean()), 'grey': grey / 255, 'bright': float((grey > 200).mean()), 'readable': float(np.mean([v >= 4.5 for v in q])) if len(q) >= 10 else None}
def lighter(a, b): return float(((a['grey'] - b['grey']) > 0.25).mean()) if a['grey'].shape == b['grey'].shape else 0.0
rd = lambda v: None if v is None else round(v, 3)
def judge(p, a, n, cp, ca, cn):
    R = []
    nb = abs(a['bright'] - p['bright']); nl0 = lighter(a, p)
    nt = abs(a['readable'] - p['readable']) if a['readable'] is not None and p['readable'] is not None else 0
    nl = lighter(n, p)
    # (A page that is under a fifth bright as designed is a dark page already.)
    # Pictures are meant to keep their own look. A page fails if what is outside them stays light, or if so much of the screen is light pictures that it isn't a dark page.
    if p['bright'] >= 0.2 and (n['page'] >= 0.12 + 2 * nb or n['bright'] >= 0.4 + 2 * nb): R.append('not dark')
    if nl > max(0.10, 2 * nl0 + 0.05): R.append('dark turned light')
    if p['readable'] is not None and n['readable'] is not None and n['readable'] < p['readable'] - max(0.10, 2 * nt): R.append('text harder')
    if cp > 800 and cn < 0.5 * cp and ca > 0.5 * cp: R.append('text lost')
    return {'reasons': R, 'bright': rd(n['bright']), 'page': rd(n['page']), 'lighter': rd(nl), 'readable': rd(n['readable'])}
for line in sys.stdin:
    r = json.loads(line); s = r['shots']; out = {'id': r['id']}
    try:
        L = {k: look(v['png'], v['text'], v.get('pics') or ()) for k, v in s.items()}
        out['plain'] = {'bright': rd(L['plain']['bright']), 'readable': rd(L['plain']['readable'])}
        g = 'again' if 'again' in L else 'plain'; out['nr'] = judge(L['plain'], L[g], L['nr'], s['plain']['chars'], s[g]['chars'], s['nr']['chars'])
    except Exception as e: out['error'] = str(e)[:100]
    print(json.dumps(out), flush=True)
