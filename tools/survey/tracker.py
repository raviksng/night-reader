# Writes page/data.json for the tracker page and prints the totals.
import json, os, datetime, zoneinfo, collections
H = os.path.dirname(os.path.abspath(__file__)); PT = zoneinfo.ZoneInfo('America/Los_Angeles'); hist = collections.defaultdict(list)
for l in open(H + '/results.jsonl'):
    x = json.loads(l); hist[x['url']].append(x)
fixed = collections.defaultdict(list)
for u, v in hist.items():
    if v[-1]['verdict'] != 'pass': continue
    f = max((i for i, x in enumerate(v) if x['verdict'] == 'fail'), default=None)
    if f is None or v[f]['build'] == v[f + 1]['build']: continue
    d = datetime.datetime.fromisoformat(v[f + 1]['at'].replace('Z', '+00:00')).astimezone(PT).date().isoformat(); fixed[d].append(u.split('//')[1])
# A site passes only if its whole page was looked at (full). Until 2 January 2027 only the first screen was: those
# passes are kept apart, and are not counted as passes.
short = lambda x: 'first screen only' if x['verdict'] == 'pass' and not x.get('full') else x['verdict']
S = sorted([x['rank'], u.split('//')[1].removeprefix('www.'), short(x), x.get('reasons', []) if x['verdict'] in ('pass', 'fail') else x.get('why', ''), x.get('kind')] for u, v in hist.items() for x in [v[-1]])
total = sum(1 for l in open(H + '/sites-us.txt') if l.strip()); now = datetime.datetime.now(PT).strftime('%-I:%M %p, %b %-d'); c = collections.Counter(s[2] for s in S)
json.dump({'version': 'Unreleased build for 1.4.7', 'updated': now + ' Pacific', 'total': total, 'fixed': [[d, sorted(v)] for d, v in sorted(fixed.items())], 'sites': S}, open(H + '/page/data.json', 'w'))
b = collections.Counter(v[-1]['build'] for v in hist.values() if v[-1]['verdict'] == 'pass' and v[-1].get('full'))
# (As on the page: only the top of the list, down to the first site that still waits for a test of its whole page.)
front = min([s[0] for s in S if s[2] == 'first screen only'], default=total + 1) - 1; T = collections.Counter(s[2] for s in S if s[0] <= front); n = sum(T.values())
print('whole-page tests are through the top', front, 'of', total, dict(T), f"PASS RATE {100 * T['pass'] / max(1, n):.1f}% of those checked; {100 * T['pass'] / max(1, T['pass'] + T['fail']):.1f}% of those that could be tested")
print(now, 'all results', len(S), 'of', total, dict(c), f"{100 * c['pass'] / max(1, len(S)):.1f}% of all checked; {100 * c['pass'] / max(1, c['pass'] + c['fail']):.1f}% of those that could be tested"); print('fixed', {d: len(v) for d, v in sorted(fixed.items())}); print('kinds', dict(collections.Counter(s[4] for s in S if s[4]))); print('passes by build', b.most_common(6))
