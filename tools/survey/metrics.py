# The failure rate, batch by batch: is Night Reader getting better on sites it has never been tuned on?
# Reads results.jsonl (and control.jsonl, reviewed.jsonl if they are there). Used by tracker.py as well.
import json, os, random, collections
H = os.path.dirname(os.path.abspath(__file__))
# (By the time of the test: when several computers push, git puts their lines one after the other, and the last line for a site needn't be the newest.)
def lines(f): return sorted((json.loads(l) for l in open(H + '/' + f) if l.strip()), key=lambda x: x.get('at', '')) if os.path.exists(H + '/' + f) else []
JUDGE = 3 # (see run.mjs: results of an older test can't be compared, and don't count)
def counts(x): return (x.get('judge') or (2 if x['at'] >= '2027-01-02T07:59Z' else 1)) >= JUDGE
def pages(x): # every page of one site that could be tested: (address, failed?)
    return [(x['url'], x['home'] == 'fail')] + [(i['url'], i['verdict'] == 'fail') for i in x.get('inner', []) if i['verdict'] in ('pass', 'fail')] if x.get('pages') and x['verdict'] != 'adult' else [] # (sites that are left out don't count, whatever was seen before that was noticed)
def rate(sites): # share of pages that fail, and where it lies in 95 of 100 draws (sites are drawn, not pages: pages of one site fail together)
    P = [[f for _, f in pages(x)] for x in sites]; P = [p for p in P if p]; n = sum(map(len, P))
    if not n: return None
    r = random.Random(7); D = []
    for _ in range(2000):
        d = [f for p in r.choices(P, k=len(P)) for f in p]; D.append(sum(d) / len(d))
    D.sort(); return {'pages': n, 'bad': sum(map(sum, P)), 'sites': len(P), 'badSites': sum(any(p) for p in P), 'low': round(100 * D[50], 1), 'high': round(100 * D[1949], 1)}
def batches():
    R, C, V = [x for x in lines('results.jsonl') if counts(x)], lines('control.jsonl'), lines('control-1.4.6.jsonl'); seen = {(v['batch'], v['page']): v for v in lines('reviewed.jsonl')}; out = []
    for k in sorted({x['batch'] for x in R if x.get('batch')}):
        first = {}; later = {}; old = {}; v146 = {x['url']: x for x in V if x.get('batch') == k} # (the same pages on the version in the stores)
        for x in R:
            if x.get('batch') != k: continue
            if x.get('again'): later[x['url']] = x
            else: first.setdefault(x['url'], x)
        for x in C:
            if x.get('batch') == k: old[x['url']] = x
        bad = {u for x in first.values() for u, f in pages(x) if f}; looked = [seen[k, u] for u in bad if (k, u) in seen]
        both = [u for u in first if u in old and pages(first[u]) and pages(old[u])]
        shop = [u for u in first if u in v146 and pages(first[u]) and pages(v146[u])]
        out.append({'batch': k, 'build': collections.Counter(x['build'] for x in first.values()).most_common(1)[0][0], 'first': rate(first.values()), 'after': rate(later.values()),
            'oldBuild': rate([old[u] for u in both]), 'sameSites': rate([first[u] for u in both]), 'released': rate([v146[u] for u in shop]), 'sameReleased': rate([first[u] for u in shop]), 'looked': len(looked), 'false': sum(not v['real'] for v in looked),
            'missed': sum(v.get('missed', 0) for v in seen.values() if v['batch'] == k and v['page'] == 'passes'), 'passesLooked': sum(v.get('n', 0) for v in seen.values() if v['batch'] == k and v['page'] == 'passes'),
            'reasons': dict(collections.Counter(r for x in first.values() for i in [x] + x.get('inner', []) for r in (i.get('reasons') or []) if i is not x or x.get('home') == 'fail').most_common())})
    return out
if __name__ == '__main__':
    s = lambda r: f"{100 * r['bad'] / r['pages']:5.1f}% ({r['bad']}/{r['pages']} pages, {r['low']} to {r['high']}; {r['badSites']}/{r['sites']} sites)" if r else '-'
    for b in batches():
        print(f"Batch {b['batch']}, build {b['build']}\n  first try on new sites   {s(b['first'])}\n  same pages after fixing  {s(b['after'])}")
        if b['oldBuild']: print(f"  same sites, first build  {s(b['oldBuild'])}\n  same sites, its build    {s(b['sameSites'])}")
        if b['released']: print(f"  same sites, 1.4.6        {s(b['released'])}\n  same sites, its build    {s(b['sameReleased'])}")
        print(f"  looked at by eye: {b['looked']} failing pages, {b['false']} false alarms; {b['passesLooked']} passing pages, {b['missed']} with a fault the test missed\n  {b['reasons']}")
