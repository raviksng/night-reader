# Lists the sites that fail and lays their pictures side by side in /tmp/night-reader-survey/report
# (original left, Night Reader right). Pictures of other people's sites stay out of the repository.
import json, os, glob, sys
from PIL import Image, ImageDraw
H = os.path.dirname(os.path.abspath(__file__)); W = '/tmp/night-reader-survey'; O = W + '/report'; os.makedirs(O, exist_ok=True)
for f in glob.glob(O + '/*.png'): os.remove(f)
L = {}
for x in sorted((json.loads(l) for l in open(H + '/results.jsonl') if l.strip()), key=lambda x: x['at']): L[x['url']] = x # (the newest one counts)
F = [x for x in sorted(L.values(), key=lambda x: x['rank']) if x['verdict'] == 'fail']
# (Adult and dating sites: listed, but their pictures are not looked at.)
UNSEEN = {'m.adam4adamsfw.com', 'flingpals.com', 'bangtender.com', 'meltingme.com', 'spicywives.com'}
S = [x for x in F if x['url'].split('//')[1] not in UNSEEN and os.path.exists(f"{W}/shots/{x['url'].split('//')[1]}-nr.png")]
print(len(F), 'fail,', len(S), 'with pictures from this machine')
for x in F: print(x['rank'], x['url'], '/'.join(x['reasons']), x['build'])
for p in range(0, len(S), 8):
    G = S[p:p + 8]; s = Image.new('RGB', (1390, len(G) * 475), (128, 0, 128)); d = ImageDraw.Draw(s)
    for i, x in enumerate(G):
        h = x['url'].split('//')[1]
        for j, k in enumerate(('plain', 'nr')):
            if os.path.exists(f'{W}/shots/{h}-{k}.png'): s.paste(Image.open(f'{W}/shots/{h}-{k}.png').convert('RGB').resize((690, 455)), (j * 700, i * 475 + 18))
        d.text((4, i * 475 + 3), f"{x['rank']} {h}: {', '.join(x['reasons'])}", fill=(255, 255, 255))
    s.save(f'{O}/fails-{p // 8 + 1:02d}.png')
