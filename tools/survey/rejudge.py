# Judges the pictures of a kept round anew (run.mjs --keep NAME), after measure.py was changed, and says what would come out differently:
#   python3 tools/survey/rejudge.py NAME
import json, sys, collections, concurrent.futures as cf, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import measure as M
W = '/tmp/night-reader-survey/keep/' + sys.argv[1]
def one(l):
    r = json.loads(l); m = M.measure(r['shots']); w = []
    if 'error' not in m: w = [(x, r['k'], '') for x in m['nr']['reasons']] + [('words invisible', r['k'], t) for t in m['unseen']] + [('picture negative', r['k'], t) for t in m['negative']]
    return r['url'], r['try'], w
if __name__ == '__main__':
    T = collections.defaultdict(lambda: {1: [], 2: None})
    with cf.ProcessPoolExecutor() as ex:
        for u, t, w in ex.map(one, open(W + '/tries.jsonl'), chunksize=4): T[u][t] = (T[u][t] or []) + w
    n = bad = 0
    for u, t in T.items():
        n += 1
        both = [b for b in t[2] or [] if any(a[0] == b[0] and a[2] == b[2] and (b[2] or abs(a[1] - b[1]) <= 1) for a in t[1])]
        if both: bad += 1; print('FAIL', u, sorted({(b[0], b[1] + 1) for b in both})[:6])
        elif t[1] and t[2] is None: print('first try only, needs a second', u, sorted({(b[0], b[1] + 1) for b in t[1]})[:4])
    print(bad, 'of', n, 'pages fail')
