"""Scores a side-by-side run (see side-by-side.mjs).

    python3 tools/eval/score.py <out dir> [excluded.txt]

Needs Pillow and numpy. Prints a summary and writes <out dir>/scores.json with every
per-site number behind it. Every set-up is compared with the "plain" one from the same run.

What is measured, per site and set-up, from the screenshot of the first screen:
  bright     share of the screen brighter than 200 on a 0-255 scale. Under 0.12 counts as
             "ended dark". Photos and adverts are bright too, so a page with a large light
             photo can miss that mark with nothing wrong on it.
  readable   share of text boxes whose lightest and darkest pixels (3rd and 97th percentile)
             are at least 4.5:1 apart in contrast, the WCAG AA mark for body text.
  poor       share of text boxes under 3:1.
             Both are also compared with the same site as designed ("worse / better by 10 points").
  photos     for each photo found at the same place and size in both runs: mean colour
             difference between the plain page's pixels and the dark page's, 0 to 1.
  lighter    share of the screen that is clearly lighter than on the plain page (by more than
             a quarter of the way from black to white). Dark mode should make almost nothing
             lighter except text, so a large share points at a dark section that was turned
             light. A different advert on the second load shows up here too, so each site
             over 0.10 needs looking at.
"""
import json, sys, statistics as st
from collections import defaultdict
from PIL import Image, ImageChops, ImageStat
import numpy as np

if len(sys.argv) < 2:
    sys.exit(__doc__)
OUT = sys.argv[1].rstrip('/')
excluded = {}
if len(sys.argv) > 2:
    for line in open(sys.argv[2], encoding='utf-8'):
        url, _, why = line.partition('#')
        if url.strip(): excluded[url.strip()] = why.strip()
NAMES = {'plain': 'No dark mode', 'nr': 'Night Reader', 'dr': 'Dark Reader', 'chrome': 'Chrome built-in'}
DARK_MARK = 0.12

recs = defaultdict(dict)
for line in open(f'{OUT}/results.jsonl', encoding='utf-8'):
    r = json.loads(line)
    recs[r['url']][r['cond']] = r
setups = [c for c in dict.fromkeys(c for by in recs.values() for c in by) if c != 'plain']

def linear(c):
    c = c / 255.0
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)

def luminance(im):
    a = np.asarray(im.convert('RGB'), dtype=np.float32)
    return 0.2126 * linear(a[..., 0]) + 0.7152 * linear(a[..., 1]) + 0.0722 * linear(a[..., 2])

def blocked(r):
    """The site turned the test browser away (an error page or a human check)."""
    title = (r.get('title') or '').lower()
    return bool(r.get('error') or r.get('chars', 0) < 400
                or (r.get('status') in (403, 429, 503, None) and r.get('chars', 0) < 1500)
                or any(k in title for k in ('just a moment', 'access denied', 'attention required', 'robot', 'captcha', 'blocked', 'are you a human', 'pardon our interruption')))

def shot(r):
    return f"{OUT}/{r['i']:02d}-{r['cond']}.png"

def crop(im, box):
    return im.convert('RGB').crop((box[0], box[1], box[0] + box[2], box[1] + box[3]))

rows, left_out = [], []
for url, by in recs.items():
    if url in excluded:
        left_out.append((url, excluded[url])); continue
    missing = [c for c in ['plain'] + setups if c not in by or blocked(by[c])]
    if missing:
        left_out.append((url, 'did not load in: ' + ', '.join(missing))); continue
    row = {'site': url.split('/')[2].replace('www.', ''), 'url': url}
    images = {}
    for c in ['plain'] + setups:
        r = by[c]; im = Image.open(shot(r)); lum = luminance(im); images[c] = im
        grey = np.asarray(im.convert('L'), dtype=np.float32)
        m = {'meanBrightness': round(float(grey.mean() / 255), 4), 'bright': round(float((grey > 200).mean()), 4)}
        ratios = []
        for (x, y, w, h) in r.get('text', []):
            box = lum[max(0, y):y + h, max(0, x):x + w]
            if box.size < 60: continue
            lo, hi = np.percentile(box, 3), np.percentile(box, 97)
            ratios.append((hi + 0.05) / (lo + 0.05))
        m['textBoxes'] = len(ratios)
        m['readable'] = round(float(np.mean([q >= 4.5 for q in ratios])), 4) if ratios else None
        m['poor'] = round(float(np.mean([q < 3 for q in ratios])), 4) if ratios else None
        row[c] = m
    for c in setups:
        plain_photos = {p['src']: p for p in by['plain'].get('photos', [])}
        diffs = []
        for p in by[c].get('photos', []):
            q = plain_photos.get(p['src'])
            if not q or q['full'] != p['full'] or q['off'] != p['off'] or q['box'][2:] != p['box'][2:]: continue
            diffs.append(round(sum(ImageStat.Stat(ImageChops.difference(crop(images['plain'], q['box']), crop(images[c], p['box']))).mean) / 3 / 255, 4))
        row[c]['photoChange'] = diffs
        row[c]['pageChange'] = round(sum(ImageStat.Stat(ImageChops.difference(images['plain'].convert('RGB'), images[c].convert('RGB'))).mean) / 3 / 255, 4)
        grey = lambda im: np.asarray(im.convert('L'), dtype=np.float32) / 255
        row[c]['lighter'] = round(float(((grey(images[c]) - grey(images['plain'])) > 0.25).mean()), 4)
    rows.append(row)

light = [r for r in rows if r['plain']['meanBrightness'] > 0.4]
dark = [r for r in rows if r['plain']['meanBrightness'] <= 0.4]
summary = {'sitesInList': len(recs), 'sitesScored': len(rows), 'lightSites': len(light), 'darkSites': [r['site'] for r in dark],
           'leftOut': [{'url': u, 'why': w} for u, w in left_out], 'setups': {}}
print(f"sites in the list: {len(recs)} | scored (loaded in every set-up): {len(rows)} | light to begin with: {len(light)} | dark to begin with: {len(dark)} {summary['darkSites']}")
for u, w in left_out: print('  left out:', u, '-', w)
for c in ['plain'] + setups:
    ms = [r[c] for r in light]
    counted = [(r['site'], r[c]) for r in light if r[c]['readable'] is not None and r[c]['textBoxes'] >= 10]
    s = {'textSites': len(counted),
         'readableMedian': round(st.median(m['readable'] for _, m in counted), 3), 'readableMean': round(st.mean(m['readable'] for _, m in counted), 3),
         'poorMean': round(st.mean(m['poor'] for _, m in counted), 3)}
    worst = min(counted, key=lambda t: t[1]['readable']); s['worstTextSite'] = {'site': worst[0], 'readable': worst[1]['readable']}
    # Against the site's own design, over every scored site (the dark ones too): where did text get harder to read?
    drops = sorted(((r['site'], round(r[c]['readable'] - r['plain']['readable'], 3)) for r in rows
                    if c != 'plain' and r[c]['readable'] is not None and r['plain']['readable'] is not None and min(r[c]['textBoxes'], r['plain']['textBoxes']) >= 10), key=lambda t: t[1])
    print(f"\n{NAMES.get(c, c)}")
    if c != 'plain':
        s['endedDark'] = sum(1 for m in ms if m['bright'] < DARK_MARK)
        s['notDark'] = [{'site': r['site'], 'bright': r[c]['bright']} for r in light if r[c]['bright'] >= DARK_MARK]
        print(f"  light sites that ended dark (under {DARK_MARK:.0%} of the screen bright): {s['endedDark']} of {len(light)}")
        print('    not dark:', ', '.join(f"{x['site']} {x['bright']:.2f}" for x in s['notDark']))
    print(f"  text boxes with 4.5:1 contrast or better: mean site {s['readableMean']:.3f} | median site {s['readableMedian']:.3f} | under 3:1, mean site {s['poorMean']:.3f} | sites counted {s['textSites']}")
    print(f"    lowest site: {worst[0]} {worst[1]['readable']:.2f}")
    if c != 'plain':
        s['textWorseBy10Points'] = [{'site': k, 'change': v} for k, v in drops if v <= -0.10]
        s['textBetterBy10Points'] = [{'site': k, 'change': v} for k, v in drops if v >= 0.10]
        print(f"    against the site as designed: worse by 10 points or more on {len(s['textWorseBy10Points'])} of {len(drops)} sites ({', '.join(f'{k} {v:+.2f}' for k, v in drops if v <= -0.10)}); better by 10 or more on {len(s['textBetterBy10Points'])} ({', '.join(f'{k} {v:+.2f}' for k, v in drops if v >= 0.10)})")
    if c != 'plain':
        photos = [d for r in rows for d in r[c]['photoChange']]
        s['photos'] = len(photos)
        if photos:
            s['photoChangeMedian'] = round(st.median(photos), 4); s['photosOver5pct'] = sum(1 for d in photos if d > 0.05); s['photosOver15pct'] = sum(1 for d in photos if d > 0.15)
            print(f"  photos compared: {len(photos)} | median colour change {s['photoChangeMedian']:.1%} | changed by more than 5%: {s['photosOver5pct']} | by more than 15%: {s['photosOver15pct']}")
        s['lighterOver10pct'] = sorted(({'site': r['site'], 'lighter': r[c]['lighter']} for r in rows if r[c]['lighter'] > 0.10), key=lambda x: -x['lighter'])
        print('  sites where more than 10% of the screen became lighter:', ', '.join(f"{x['site']} {x['lighter']:.2f}" for x in s['lighterOver10pct']) or 'none')
        s['darkSitesPageChange'] = {r['site']: r[c]['pageChange'] for r in dark}
        if dark: print('  sites that were dark already, how much of the page changed:', ', '.join(f"{k} {v:.3f}" for k, v in s['darkSitesPageChange'].items()))
    summary['setups'][c] = s
json.dump({'summary': summary, 'sites': rows}, open(f'{OUT}/scores.json', 'w'), indent=1)
