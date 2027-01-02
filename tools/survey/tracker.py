# Writes page/data.json for the tracker page and prints the totals.
import json, os, sys, datetime, zoneinfo, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); sys.dont_write_bytecode = True; import metrics
H = os.path.dirname(os.path.abspath(__file__)); PT = zoneinfo.ZoneInfo('America/Los_Angeles'); hist = collections.defaultdict(list)
for l in open(H + '/results.jsonl'):
    x = json.loads(l); hist[x['url']].append(x)
fixed = collections.defaultdict(list)
for u, v in hist.items():
    if v[-1]['verdict'] != 'pass': continue
    f = max((i for i, x in enumerate(v) if x['verdict'] == 'fail'), default=None)
    if f is None or v[f]['build'] == v[f + 1]['build']: continue
    d = datetime.datetime.fromisoformat(v[f + 1]['at'].replace('Z', '+00:00')).astimezone(PT).date().isoformat(); fixed[d].append(u.split('//')[1])
# A site passes only if its first page and pages behind it were looked at, from top to bottom (pages). Until 2 January 2027 only the
# first screen was, then for some hours only the first page: those passes are kept apart, and are not counted as passes.
short = lambda x: 'only in part' if x['verdict'] == 'pass' and not (x.get('pages') and metrics.counts(x)) else x['verdict']
S = sorted([x['rank'], u.split('//')[1].removeprefix('www.'), short(x), x.get('reasons', []) if x['verdict'] in ('pass', 'fail') else x.get('why', ''), x.get('kind'), x.get('pages', 0) if metrics.counts(x) else 0] for u, v in hist.items() for x in [v[-1]])
total = sum(1 for l in open(H + '/sites-us.txt') if l.strip()); now = datetime.datetime.now(PT).strftime('%-I:%M %p, %b %-d'); c = collections.Counter(s[2] for s in S)
json.dump({'version': 'Unreleased build for 1.4.7', 'updated': now + ' Pacific', 'total': total, 'fixed': [[d, sorted(v)] for d, v in sorted(fixed.items())], 'batches': metrics.batches(), 'sites': S}, open(H + '/page/data.json', 'w'))
b = collections.Counter(v[-1]['build'] for v in hist.values() if v[-1]['verdict'] == 'pass' and v[-1].get('pages') and metrics.counts(v[-1]))
F = collections.Counter(s[2] for s in S if s[5]); n = F['pass'] + F['fail']
print('tested with their inner pages:', n, 'sites,', F['pass'], 'work,', F['fail'], 'fail', f"({100 * F['pass'] / max(1, n):.1f}% work)")
print(now, 'all results', len(S), 'of', total, dict(c), f"{100 * c['pass'] / max(1, len(S)):.1f}% of all checked; {100 * c['pass'] / max(1, c['pass'] + c['fail']):.1f}% of those that could be tested"); print('fixed', {d: len(v) for d, v in sorted(fixed.items())}); print('kinds', dict(collections.Counter(s[4] for s in S if s[4]))); print('passes by build', b.most_common(6))
