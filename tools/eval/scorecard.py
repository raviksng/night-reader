"""Old build against new build, measure by measure: did anything get worse?

    python3 tools/eval/scorecard.py --old old --new nr [--again old2]
        [--side out/side] [--fixed out/fixed.json] [--cpu out/cpu] [--flash out/flash] [--md scorecard.md]

Run the other scripts first with the old build and the new build as two set-ups in the SAME
run (and, to learn how much the numbers move by themselves, the old build a second time):

    SETUPS="plain=none old=<folder of the released build> old2=<the same folder> nr=. dr=... chrome=forcedark"

--old, --new and --again are the set-up names used there. Each of --side, --fixed, --cpu and
--flash is the output of one script (score.py, fixed-tests.mjs with FIXED_JSON, cpu.py,
flash.mjs); leave out the ones you did not run.

How a measure is judged:
  - The difference between two runs of the SAME old build is noise. A change in the new build
    counts only if it is more than twice that noise and more than the floor listed for the
    measure (the smallest change worth caring about).
  - "worse" on any measure means the build is not ready: fix it, or write down why the change
    is accepted. The script exits with status 1 so a release script can stop there.

It also lists every site whose own result moved between the old and the new build by more
than it moved between the two old runs. Look at those screenshots before believing a total.
"""
import argparse, json, sys

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('--old', required=True); ap.add_argument('--new', required=True); ap.add_argument('--again')
ap.add_argument('--side'); ap.add_argument('--fixed'); ap.add_argument('--cpu'); ap.add_argument('--flash'); ap.add_argument('--md')
a = ap.parse_args()
OLD, NEW, AGAIN = a.old, a.new, a.again

# (group, measure, which way is better, floor, how to print, value for one set-up)
measures = []
def add(group, name, better, floor, fmt, get):
    measures.append({'group': group, 'name': name, 'better': better, 'floor': floor, 'fmt': fmt, 'get': get})

site_notes = []
if a.side:
    scores = json.load(open(f"{a.side.rstrip('/')}/scores.json", encoding='utf-8'))
    S = scores['summary']['setups']; rows = scores['sites']
    light = scores['summary']['lightSites']
    add('Live sites', f'light sites that ended dark (of {light})', 'higher', 1, '{:.0f}', lambda c: S[c]['endedDark'])
    add('Live sites', 'sites where a dark section turned light', 'lower', 1, '{:.0f}', lambda c: len(S[c]['lighterOver10pct']))
    add('Live sites', 'text with 4.5:1 contrast or better, mean site', 'higher', 0.01, '{:.3f}', lambda c: S[c]['readableMean'])
    add('Live sites', 'text with 4.5:1 contrast or better, median site', 'higher', 0.01, '{:.3f}', lambda c: S[c]['readableMedian'])
    add('Live sites', 'text under 3:1 contrast, mean site', 'lower', 0.01, '{:.3f}', lambda c: S[c]['poorMean'])
    add('Live sites', 'sites where text got worse by 10 points or more', 'lower', 1, '{:.0f}', lambda c: len(S[c]['textWorseBy10Points']))
    add('Live sites', 'photo colour change, median photo', 'lower', 0.005, '{:.1%}', lambda c: S[c]['photoChangeMedian'])
    add('Live sites', 'photos changed by more than 15%', 'lower', 2, '{:.0f}', lambda c: S[c]['photosOver15pct'])
    # Site by site: what moved between old and new by more than between the two old runs.
    for r in rows:
        o, n, g = r[OLD], r[NEW], r.get(AGAIN) if AGAIN else None
        for key, label, least in (('bright', 'share of the screen that is bright', 0.05), ('lighter', 'share of the screen lighter than the plain page', 0.05), ('readable', 'readable text', 0.10), ('poor', 'low-contrast text', 0.10)):
            if o.get(key) is None or n.get(key) is None: continue
            noise = abs(o[key] - g[key]) if g and g.get(key) is not None else 0
            if abs(n[key] - o[key]) > max(least, 2 * noise):
                site_notes.append(f"{r['site']}: {label} {o[key]:.2f} -> {n[key]:.2f}" + (f" (the two old runs differed by {noise:.2f})" if g else ''))
if a.fixed:
    F = json.load(open(a.fixed, encoding='utf-8'))
    add('Fixed tests', 'photo colour error on the colour chart (0 = exact)', 'lower', 0.5, '{:.1f}', lambda c: F['colourError'][c])
    add('Fixed tests', 'brightness of an embedded frame (0 = black)', 'lower', 0.05, '{:.2f}', lambda c: F['frameBrightness'][c])
if a.cpu:
    C = json.load(open(f"{a.cpu.rstrip('/')}/cpu.json", encoding='utf-8'))['summary']
    add('Processor', 'main-thread seconds added per page, median', 'lower', 0.05, '{:.2f}', lambda c: C[c]['addedMedian'])
    add('Processor', 'main-thread seconds added per page, mean', 'lower', 0.05, '{:.2f}', lambda c: C[c]['addedMean'])
    add('Processor', 'script seconds added per page, mean', 'lower', 0.03, '{:.2f}', lambda c: C[c]['meanAddedByKind']['script'])
    add('Processor', 'delay of the load event, median, ms', 'lower', 50, '{:.0f}', lambda c: C[c]['loadDelayMedianMs'])
    if 'memory' in C.get(NEW, {}):
        add('Memory', 'MB added to the whole browser, median page', 'lower', 5, '{:+.0f}', lambda c: C[c]['memory']['browserAddedMedianMB'])
        add('Memory', "MB added to the page's JavaScript, median page", 'lower', 1, '{:+.1f}', lambda c: C[c]['memory']['heapAddedMedianMB'])
if a.flash:
    L = json.load(open(f"{a.flash.rstrip('/')}/flash.json", encoding='utf-8'))
    ok = lambda c: [r for r in L if r['cond'] == c and not r.get('error')]
    add('White flash', 'recorded pages that ended dark', 'higher', 1, '{:.0f}', lambda c: sum(1 for r in ok(c) if r['endsDark']))
    add('White flash', 'pages light for 50 ms or more on the way to dark', 'lower', 1, '{:.0f}', lambda c: sum(1 for r in ok(c) if r['endsDark'] and r['lightMs'] >= 50))
if not measures:
    sys.exit('nothing to compare: give at least one of --side, --fixed, --cpu, --flash')

results, worse = [], 0
for m in measures:
    old, new = m['get'](OLD), m['get'](NEW)
    again = m['get'](AGAIN) if AGAIN else None
    noise = abs(old - again) if again is not None else 0
    tolerance = max(m['floor'], 2 * noise)
    gain = (new - old) if m['better'] == 'higher' else (old - new)
    verdict = 'better' if gain > tolerance else 'worse' if gain < -tolerance else 'same'
    worse += verdict == 'worse'
    results.append({'group': m['group'], 'measure': m['name'], 'better': m['better'], 'old': old, 'oldAgain': again, 'new': new, 'tolerance': round(tolerance, 4), 'verdict': verdict,
                    'text': [m['fmt'].format(old), m['fmt'].format(again) if again is not None else '', m['fmt'].format(new)]})

width = max(len(r['measure']) for r in results)
print(f"{'measure':{width}s}  {'better':6s}  {'old':>8s}  {'old again':>9s}  {'new':>8s}  verdict")
group = None
for r in results:
    if r['group'] != group: group = r['group']; print(f"\n{group}")
    print(f"{r['measure']:{width}s}  {r['better']:6s}  {r['text'][0]:>8s}  {r['text'][1]:>9s}  {r['text'][2]:>8s}  {r['verdict']}")
counts = {v: sum(1 for r in results if r['verdict'] == v) for v in ('better', 'same', 'worse')}
print(f"\n{counts['better']} better, {counts['same']} the same, {counts['worse']} worse, out of {len(results)} measures.")
if site_notes:
    print('\nSites to look at (moved more between old and new than between the two old runs):')
    for n in site_notes: print('  ' + n)
json.dump({'old': OLD, 'new': NEW, 'again': AGAIN, 'counts': counts, 'measures': [{k: v for k, v in r.items() if k != 'text'} for r in results], 'sitesToLookAt': site_notes},
          open((a.md.rsplit('.', 1)[0] if a.md else 'scorecard') + '.json', 'w', encoding='utf-8'), indent=1)
if a.md:
    with open(a.md, 'w', encoding='utf-8') as f:
        f.write('| Measure | Better is | Old build | Old build, second run | New build | Verdict |\n|---|---|---|---|---|---|\n')
        for r in results:
            f.write(f"| {r['group']}: {r['measure']} | {r['better']} | {r['text'][0]} | {r['text'][1]} | {r['text'][2]} | {r['verdict']} |\n")
sys.exit(1 if worse else 0)
