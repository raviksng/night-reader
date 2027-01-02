# Lays the pictures of a kept round side by side, to be looked at: python3 tools/survey/sheet.py NAME fails | passes [how many]
# Writes /tmp/night-reader-survey/keep/NAME/sheet-*.png (as designed left, Night Reader right). They stay out of the repository.
import json, sys, glob, os, re, random
from PIL import Image, ImageDraw
W = '/tmp/night-reader-survey/keep/' + sys.argv[1]; what = sys.argv[2]; n = int(sys.argv[3]) if len(sys.argv) > 3 else 10
for f in glob.glob(W + f'/sheet-{what}-*.png'): os.remove(f)
url = {}
for l in open(W + '/tries.jsonl'): r = json.loads(l); url[r['tag']] = r['url']
bad = {os.path.basename(f)[:-len('-plain.png')] for f in glob.glob(W + '/*-plain.png')}; J = []
if what == 'fails': J = [(t, f'{W}/{t}-plain.png', f'{W}/{t}-nr.png') for t in sorted(bad)]
else:
    for t in random.Random(3).sample(sorted(set(url) - bad), min(n, len(set(url) - bad))):
        K = sorted(int(re.search(r'-(\d+)\.png$', f)[1]) for f in glob.glob(f'{W}/{t}-plain-[0-9]*.png') if not re.search(r'-2-\d+\.png$', f) or re.search(r'plain-2\.png$', f))
        for k in sorted({K[0], K[len(K) // 2], K[-1]}): J.append((t, f'{W}/{t}-plain-{k}.png', f'{W}/{t}-nr-{k}.png'))
for p in range(0, len(J), 8):
    s = Image.new('RGB', (1390, 475 * len(J[p:p + 8])), (128, 0, 128)); d = ImageDraw.Draw(s)
    for i, (t, a, b) in enumerate(J[p:p + 8]):
        for j, f in enumerate((a, b)):
            if os.path.exists(f): s.paste(Image.open(f).convert('RGB').resize((690, 455)), (j * 700, i * 475 + 18))
        d.text((4, i * 475 + 3), f'{t}  {url.get(t, "")[:150]}', fill=(255, 255, 255))
    s.save(f'{W}/sheet-{what}-{p // 8 + 1:02d}.png')
print(len(J), 'pairs')
