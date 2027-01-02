"""Draws the small test pictures in fixtures/. Needs Pillow and a DejaVu Sans Bold font.

    python3 tools/checks/make-fixtures.py

The pictures are kept in the repository, so this only needs running to change one. Each is
drawn here; none is taken from a website. The last lines print roughly what Night Reader's
own measure (pixelFacts in background.js, same thresholds) makes of each picture, to show
that each one falls clearly on the side of the line its check needs.
"""
import os, random
from PIL import Image, ImageDraw, ImageFilter, ImageFont

out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'fixtures') + os.sep
os.makedirs(out, exist_ok=True)
random.seed(11)

def photo(background, lo, hi, name):
    im = Image.new('RGB', (640, 400), background); d = ImageDraw.Draw(im)
    for _ in range(70):
        x, y, r = random.randint(0, 640), random.randint(0, 400), random.randint(15, 80)
        d.ellipse([x - r, y - r, x + r, y + r], fill=tuple(random.randint(lo, hi) for _ in range(3)))
    for _ in range(40):
        x, y = random.randint(0, 640), random.randint(0, 400)
        d.rectangle([x, y, x + random.randint(10, 90), y + random.randint(10, 60)], fill=tuple(random.randint(lo, hi) for _ in range(3)))
    im.save(out + name, quality=85)

photo((90, 110, 140), 20, 235, 'photo.jpg')           # an ordinary photo: mixed light and dark
photo((236, 236, 240), 130, 255, 'photo-light.jpg')   # a light photo with real detail in it

# Pale and featureless: the kind of picture a page uses as a backdrop, not a photo.
soft = Image.new('RGB', (640, 400)); px = soft.load()
for y in range(400):
    for x in range(640): px[x, y] = (int(238 + 12 * x / 640), int(232 + 14 * y / 400), int(246 - 8 * x * y / 256000))
soft.filter(ImageFilter.GaussianBlur(6)).save(out + 'backdrop-soft.jpg', quality=85)

font = lambda size: ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', size)

# A black logo on a see-through background.
logo = Image.new('RGBA', (240, 80), (0, 0, 0, 0))
ImageDraw.Draw(logo).text((8, 14), 'EXAMPLE', font=font(44), fill=(0, 0, 0, 255))
logo.save(out + 'logo-ink.png')

# A title banner: two coloured emblems, then lettering, on a see-through background.
def banner(lettering, name):
    im = Image.new('RGBA', (1240, 120), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    d.ellipse([6, 6, 114, 114], fill=(0, 105, 180, 255)); d.ellipse([28, 28, 92, 92], fill=(255, 255, 255, 255))
    d.ellipse([126, 6, 234, 114], fill=(200, 40, 50, 255)); d.ellipse([150, 30, 210, 90], fill=(120, 170, 230, 255))
    d.text((260, 14), 'NATIONAL EXAMPLE SERVICE', font=font(64), fill=lettering)
    d.text((262, 90), 'N A T I O N A L   T E S T   A D M I N I S T R A T I O N', font=font(18), fill=lettering)
    im.save(out + name)

banner((0, 0, 0, 255), 'banner-dark-lettering.png')
banner((255, 255, 255, 255), 'banner-white-lettering.png')

# A faint white pattern, almost entirely see-through, to lay over a solid colour.
pattern = Image.new('RGBA', (240, 240), (0, 0, 0, 0)); d = ImageDraw.Draw(pattern)
for i in range(0, 240, 40):
    d.line([(i, 0), (i + 120, 240)], fill=(255, 255, 255, 40), width=2)
    d.ellipse([i, (i * 3) % 200, i + 26, (i * 3) % 200 + 26], outline=(255, 255, 255, 50), width=2)
pattern.save(out + 'pattern-see-through.png')

# A dark magnifying-glass icon on a see-through background, for an icon button.
icon = Image.new('RGBA', (70, 80), (0, 0, 0, 0)); d = ImageDraw.Draw(icon)
d.ellipse([14, 16, 46, 48], outline=(30, 30, 30, 255), width=6); d.line([(42, 46), (58, 66)], fill=(30, 30, 30, 255), width=7)
icon.save(out + 'icon-search.png')

# A school's sign-in pattern: a drawing in one plain colour on white.
paper = Image.new('RGB', (1200, 800), 'white'); d = ImageDraw.Draw(paper)
for x, y in [(0, 60), (140, 140), (1060, 140), (1200, 60)]:
    d.regular_polygon((x, y, 80), 6, outline=(0, 160, 90), width=14)
paper.save(out + 'drawing-on-white.png')

# Rough light paper, a small picture to be repeated across a block.
grain = random.Random(5)
paper = Image.new('RGB', (100, 100)); paper.putdata([(v, v, v - 4) for v in (grain.randint(226, 250) for _ in range(100 * 100))])
paper.save(out + 'light-texture.png')

# A dark bar behind a menu: the same in every column, lighter at the top.
bar = Image.new('RGB', (1000, 30)); d = ImageDraw.Draw(bar)
for y in range(30): d.line([(0, y), (999, y)], fill=(80 - y, 80 - y, 84 - y))
bar.save(out + 'dark-bar.png')

# A photo cut out along a curve at its left, set beside a page's opening words.
cut = Image.open(out + 'photo.jpg').convert('RGBA'); mask = Image.new('L', cut.size, 255)
ImageDraw.Draw(mask).ellipse([-260, -120, 250, 520], fill=0); cut.putalpha(mask)
cut.save(out + 'cutout-photo.png')

# A person with dark hair and skin, cut out of a photo: as dark as a black logo, but in very many shades.
face = Image.open(out + 'photo.jpg').convert('RGB').crop((100, 60, 400, 300)).point(lambda v: int(v * 0.42))
mask = Image.new('L', face.size, 0); d = ImageDraw.Draw(mask)
d.ellipse([88, 14, 212, 176], fill=255); d.ellipse([30, 170, 270, 350], fill=255); face.putalpha(mask)
face.save(out + 'portrait.png')

# One line of a dark blue column with grey edges, to be repeated down a page.
strip = Image.new('RGB', (900, 1), (24, 52, 138)); d = ImageDraw.Draw(strip)
d.line([(0, 0), (7, 0)], fill=(150, 150, 155)); d.line([(892, 0), (899, 0)], fill=(150, 150, 155))
strip.save(out + 'dark-strip.png')

# An orange menu bar with a faint pattern of large shapes.
bar = Image.new('RGB', (1300, 80), (192, 84, 17)); d = ImageDraw.Draw(bar)
d.polygon([(0, 80), (260, 0), (620, 80)], fill=(200, 92, 26)); d.polygon([(700, 0), (980, 80), (1300, 0)], fill=(186, 80, 15))
bar.save(out + 'orange-bar.jpg', quality=90)

# White things photographed on white: soft grey shades, a few black parts, all of it in one place.
white = Image.new('RGB', (1262, 580), (245, 245, 247)); d = ImageDraw.Draw(white)
for cx in (540, 720):
    for k in range(100, 0, -1):
        tone = round(255 - 95 * (k / 100) ** 3)
        d.ellipse([cx - 80 * k / 100, 360 - 120 * k / 100, cx + 80 * k / 100, 360 + 120 * k / 100], fill=(tone, tone, tone))
    d.ellipse([cx - 14, 274, cx + 14, 326], fill=(8, 8, 8))
white.save(out + 'white-things.jpg', quality=90)

# A white panel drawn as a picture, as old sites set their words on: white, with a soft grey shadow along its foot and a
# row of colour samples down its left edge, so that it is no strip of one colour and no drawing in a few plain colours.
panel = Image.new('RGB', (1015, 805), 'white'); d = ImageDraw.Draw(panel)
for k in range(40): d.line([(0, 804 - k), (1014, 804 - k)], fill=(150 + round(2.6 * k),) * 3)
for k, c in enumerate([(200, 30, 40), (240, 140, 20), (250, 210, 40), (60, 160, 70), (30, 120, 200), (90, 60, 170), (120, 80, 50), (20, 20, 20)]):
    d.rectangle([0, 40 + 80 * k, 70, 110 + 80 * k], fill=c)
panel.save(out + 'white-panel.png')

# Roughly what Night Reader's measure makes of each picture (the thresholds of pixelFacts).
linear = [(c / 255 / 12.92) if c / 255 <= 0.04045 else ((c / 255 + 0.055) / 1.055) ** 2.4 for c in range(256)]
for name in sorted(os.listdir(out)):
    pixels = list(Image.open(out + name).convert('RGBA').resize((64, 64), Image.BILINEAR).getdata())
    clear = sum(1 for p in pixels if p[3] < 16) / len(pixels)
    solid = [p for p in pixels if p[3] >= 128]
    dark = sum(1 for p in solid if 0.2126 * linear[p[0]] + 0.7152 * linear[p[1]] + 0.0722 * linear[p[2]] < 0.1) / max(1, len(solid))
    print(f"{name:28s} see-through {clear:.2f} | dark share of the rest {dark:.2f} | ink {clear >= .15 and dark >= .6} | lettering {clear >= .15 and dark >= .4}")
