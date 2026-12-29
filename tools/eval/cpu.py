"""Summarises a processor and memory benchmark (see replay.mjs).

    python3 tools/eval/cpu.py <out dir>

For each page and set-up it takes the median of the repeats, then reports what each set-up
adds on top of the plain page. Writes <out dir>/cpu.json.
"""
import json, sys, statistics as st
from collections import defaultdict

if len(sys.argv) < 2:
    sys.exit(__doc__)
OUT = sys.argv[1].rstrip('/')
NAMES = {'plain': 'No dark mode', 'nr': 'Night Reader', 'dr': 'Dark Reader', 'chrome': 'Chrome built-in'}
runs = defaultdict(lambda: defaultdict(list)); failed = defaultdict(int)
for line in open(f'{OUT}/runs.jsonl', encoding='utf-8'):
    r = json.loads(line)
    if r.get('error') or r.get('task') is None: failed[f"{r['page']}/{r['cond']}"] += 1; continue
    runs[r['page']][r['cond']].append(r)
setups = [c for c in dict.fromkeys(c for by in runs.values() for c in by) if c != 'plain']
med = lambda xs: st.median(xs)
pages = {}
for page, by in runs.items():
    if 'plain' not in by or any(c not in by for c in setups): continue
    row = {'elements': by['plain'][0].get('elements', 0), 'plainSpread': round(max(r['task'] for r in by['plain']) - min(r['task'] for r in by['plain']), 3)}
    for c in ['plain'] + setups:
        row[c] = {k: round(med([r[k] for r in by[c]]), 3) for k in ('task', 'script', 'style', 'layout', 'loadMs')}
        for k in ('browserMB', 'heapMB'):
            got = [r[k] for r in by[c] if r.get(k) is not None]
            if got: row[c][k] = round(med(got), 1)
    pages[page] = row
print(f"{'page':12s} {'elements':>8s} {'plain':>7s} | seconds added to the plain page: " + ' '.join(f"{NAMES.get(c, c):>16s}" for c in setups))
for page, row in pages.items():
    print(f"{page:12s} {row['elements']:8d} {row['plain']['task']:7.2f} |                                  " + ' '.join(f"{row[c]['task'] - row['plain']['task']:16.2f}" for c in setups))
summary = {}
print()
for c in setups:
    added = [row[c]['task'] - row['plain']['task'] for row in pages.values()]
    load = [row[c]['loadMs'] - row['plain']['loadMs'] for row in pages.values()]
    part = {k: round(st.mean(row[c][k] - row['plain'][k] for row in pages.values()), 3) for k in ('script', 'style', 'layout')}
    summary[c] = {'addedMedian': round(med(added), 3), 'addedMean': round(st.mean(added), 3), 'addedMin': round(min(added), 3), 'addedMax': round(max(added), 3),
                  'addedTotal': round(sum(added), 2), 'loadDelayMedianMs': round(med(load)), 'meanAddedByKind': part}
    s = summary[c]
    print(f"{NAMES.get(c, c):16s} added main-thread seconds per page: median {s['addedMedian']:.2f} | mean {s['addedMean']:.2f} | least {s['addedMin']:.2f} | most {s['addedMax']:.2f} | all {len(added)} pages together {s['addedTotal']:.2f} | load event later by (median) {s['loadDelayMedianMs']} ms")
    print(f"{'':16s} of the mean: script {part['script']:.2f} | style {part['style']:.2f} | layout {part['layout']:.2f}")
print('\nrun-to-run spread of the plain page (largest minus smallest), median over pages:', round(med([row['plainSpread'] for row in pages.values()]), 2), 's')
# Memory, where replay.mjs could measure it (Linux).
measured = [row for row in pages.values() if all('browserMB' in row[c] and 'heapMB' in row[c] for c in ['plain'] + setups)]
if measured:
    try: idle = json.load(open(f'{OUT}/idle.json'))
    except OSError: idle = {}
    print(f"\nMemory in MB, median over {len(measured)} pages. Whole browser with the one page open; the page's JavaScript memory after a clean-up.")
    print(f"{NAMES['plain']:16s} whole browser {med([r['plain']['browserMB'] for r in measured]):6.0f} | page JavaScript {med([r['plain']['heapMB'] for r in measured]):5.1f} | browser with an empty tab {idle.get('plain') or 0:.0f}")
    for c in setups:
        m = {'browserAddedMedianMB': round(med([r[c]['browserMB'] - r['plain']['browserMB'] for r in measured]), 1), 'browserAddedMaxMB': round(max(r[c]['browserMB'] - r['plain']['browserMB'] for r in measured), 1),
             'heapAddedMedianMB': round(med([r[c]['heapMB'] - r['plain']['heapMB'] for r in measured]), 1), 'heapAddedMaxMB': round(max(r[c]['heapMB'] - r['plain']['heapMB'] for r in measured), 1)}
        if idle.get(c) is not None and idle.get('plain') is not None: m['emptyTabAddedMB'] = round(idle[c] - idle['plain'], 1)
        summary[c]['memory'] = m
        print(f"{NAMES.get(c, c):16s} added to the whole browser: median {m['browserAddedMedianMB']:+.0f} | most {m['browserAddedMaxMB']:+.0f} | added to the page's JavaScript: median {m['heapAddedMedianMB']:+.1f} | most {m['heapAddedMaxMB']:+.1f}" + (f" | with an empty tab {m['emptyTabAddedMB']:+.0f}" if 'emptyTabAddedMB' in m else ''))
if failed: print('runs that failed and were left out:', dict(failed))
json.dump({'summary': summary, 'pages': pages, 'failedRuns': dict(failed)}, open(f'{OUT}/cpu.json', 'w'), indent=1)
