"""Compose store screenshots: a headline over a framed app capture, with the card
that matters enlarged, for every language.

  python3 scripts/store-shots.py <captures dir> [lang ...]

ONLY=accounts makes just that picture and leaves the others as they are.

<captures dir>/<lang>/<shot>.png come from scripts/capture-shots.sh (1320x2868).
Headlines (captions) and second lines (subs) come from
assets/store/generic/listings/<lang>.json, in the order of SHOTS.
Output: build/store-out/<lang>/<set>/<prefix>-<n>-<shot>.png. build/ is not committed:
this script can always remake the images.
"""
import glob
import json
import os
import subprocess
import sys
import tempfile
from PIL import Image, ImageDraw, ImageFilter, ImageFont

src = sys.argv[1]
only = sys.argv[2:]
one = os.environ.get('ONLY')
LISTINGS = 'assets/store/generic/listings'
OUT = 'build/store-out'
OUTFIT = 'node_modules/@expo-google-fonts/outfit/%s/Outfit_%s.ttf'
SYS = '/System/Library/Fonts/'
LATIN = ((OUTFIT % (('800ExtraBold',) * 2), 0), (OUTFIT % (('600SemiBold',) * 2), 0))
# (headline, second line). Outfit has only Latin letters (Turkish included).
FONTS = {
    'ru': ((SYS + 'HelveticaNeue.ttc', 1), (SYS + 'HelveticaNeue.ttc', 10)),
    'kk': ((SYS + 'HelveticaNeue.ttc', 1), (SYS + 'HelveticaNeue.ttc', 10)),
    'ja': ((SYS + 'ヒラギノ角ゴシック W8.ttc', 0), (SYS + 'ヒラギノ角ゴシック W6.ttc', 0)),
    'zh': ((SYS + 'Hiragino Sans GB.ttc', 2), (SYS + 'Hiragino Sans GB.ttc', 2)),
    'ko': ((SYS + 'AppleSDGothicNeo.ttc', 14), (SYS + 'AppleSDGothicNeo.ttc', 4)),
}
MINT, CREAM, INK, BEZEL = (0, 224, 158), (246, 241, 230), (9, 20, 17), (18, 20, 24)
SHOTS = ['home', 'month', 'privacy', 'plan', 'event', 'breakdown', 'accounts', 'themes']
# Pictures whose subject belongs to Flow Pro say so.
PRO = {'breakdown', 'themes'}
SETS = [('play', 'phone', 1080, 1920), ('appstore-6.9', 'iphone', 1320, 2868), ('appstore-6.5', 'iphone', 1284, 2778), ('appstore-6.3', 'iphone', 1206, 2622)]
# The camera cutout; simctl leaves it out of some captures.
ISLAND = (474, 42, 846, 151)
W = 1320  # everything is laid out at this width and scaled to the set


# Written right to left. Pillow cannot join these letters here, Chrome can.
RTL = {'ar', 'ur'}
CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
# The system draws Urdu in Nastaliq, whose lines slope into each other at headline size.
FACE = {'ur': 'Geeza Pro'}
_drawn = {}


def drawn(text, size, weight, max_w, lang, align='center', gap=1.3):
    """Right-to-left text as a transparent picture, cut to its ink, no wider than max_w."""
    key = (text, size, weight, max_w, lang, align)
    while key not in _drawn:
        with tempfile.TemporaryDirectory() as tmp:
            open(f'{tmp}/t.html', 'w').write(
                f'<html dir=rtl lang={lang}><meta charset=utf-8><body style="margin:40px;font:{weight} {size}px/{gap} {FACE.get(lang, "-apple-system")};'
                f'color:rgb{INK};text-align:{align};white-space:pre">{text}')
            subprocess.run([CHROME, '--headless', '--disable-gpu', '--hide-scrollbars', '--default-background-color=00000000',
                            f'--user-data-dir={tmp}/p', '--window-size=2400,900', f'--screenshot={tmp}/t.png', f'file://{tmp}/t.html'],
                           check=True, stderr=subprocess.DEVNULL, timeout=60)
            im = Image.open(f'{tmp}/t.png').convert('RGBA')
        im = im.crop(im.getbbox())
        if im.width > max_w:
            size = min(size - 2, int(size * max_w / im.width))
            continue
        _drawn[key] = im
    return _drawn[key]


def rounded(im, r):
    im = im.convert('RGBA')
    mask = Image.new('L', (im.width * 2, im.height * 2), 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, im.width * 2 - 1, im.height * 2 - 1], r * 2, fill=255)
    im.putalpha(mask.resize(im.size, Image.LANCZOS))
    return im


def shadow(c, x, y, w, h, r, blur, alpha, dy):
    layer = Image.new('RGBA', c.size, (0, 0, 0, 0))
    ImageDraw.Draw(layer).rounded_rectangle([x, y + dy, x + w, y + h + dy], r, fill=(0, 0, 0, alpha))
    c.alpha_composite(layer.filter(ImageFilter.GaussianBlur(blur)))


def card_edges(im, x, y):
    """Top and bottom of the first card below y, looking down column x."""
    bg = im.getpixel((x, y))
    differs = lambda v: sum(abs(a - b) for a, b in zip(im.getpixel((x, v)), bg)) > 6
    top = next(v for v in range(y, im.height) if differs(v))
    bottom = next(v for v in range(top + 60, im.height) if not any(differs(v + k) for k in range(6)))
    return top, bottom


def food_row(im, rtl=False):
    """Top of the Food row. Rows sort by amount and the sample amounts vary, so
    look for its pink icon."""
    pink = lambda p: abs(p[0] - 255) < 14 and abs(p[1] - 107) < 22 and abs(p[2] - 138) < 26
    side = range(1200, 1280) if rtl else range(40, 120)
    icon = next(y for y in range(1000, im.height) if any(pink(im.getpixel((x, y))) for x in side))
    return icon - 58  # row padding above the icon


class Picture:
    def __init__(self, lang, bg, height):
        self.lang, self.H = lang, height
        self.c = Image.new('RGBA', (W, height), bg + (255,))
        self.big, self.small = FONTS.get(lang, LATIN)

    def capture(self, name):
        im = Image.open(f'{src}/{self.lang}/{name}.png').convert('RGB')
        ImageDraw.Draw(im).rounded_rectangle(ISLAND, (ISLAND[3] - ISLAND[1]) // 2, fill=(0, 0, 0))
        return im

    def font(self, face, text, size, max_w):
        """The largest size up to `size` at which every line fits."""
        d = ImageDraw.Draw(self.c)
        while size > 30 and max(d.textlength(l, font=ImageFont.truetype(face[0], size, index=face[1])) for l in text.split('\n')) > max_w:
            size -= 2
        return ImageFont.truetype(face[0], size, index=face[1])

    def text(self, face, text, y, size):
        if self.lang in RTL:
            # A two-line headline gets the same block as the other languages'.
            im = drawn(text, size, 800 if face is self.big else 600, W - 120, self.lang)
            self.c.alpha_composite(im, ((W - im.width) // 2, y + (max(0, 330 - im.height) // 2 if face is self.big else 0)))
            return
        f = self.font(face, text, size, W - 120)
        ImageDraw.Draw(self.c).multiline_text((W / 2, y), text, font=f, fill=INK, anchor='ma', align='center', spacing=round(size * .06))

    def head(self, caption, sub):
        # Lines share a baseline grid whatever the size, so pictures line up.
        self.text(self.big, caption, 130, 150)
        self.text(self.small, sub, 520, 58)

    def checks(self, caption, sub):
        d = ImageDraw.Draw(self.c)
        rtl = self.lang in RTL
        f = None if rtl else self.font(self.big, caption, 134, W - 244 - 60)
        y = 130
        if rtl:
            size = 134
            while max(drawn(l, size, 800, 2300, self.lang).width for l in caption.split('\n')) > W - 244 - 60:
                size -= 6
        for line in caption.split('\n'):
            if rtl:
                d.ellipse([W - 208, y + 22, W - 84, y + 146], fill=INK)
                d.line([(W - 178, y + 88), (W - 156, y + 110), (W - 116, y + 62)], fill=MINT, width=15, joint='curve')
                im = drawn(line, size, 800, 2300, self.lang)
                self.c.alpha_composite(im, (W - 244 - im.width, y + 84 - im.height // 2))
                y += 196
                continue
            d.ellipse([84, y + 22, 208, y + 146], fill=INK)
            d.line([(116, y + 88), (138, y + 110), (178, y + 62)], fill=MINT, width=15, joint='curve')
            d.text((244, y + 84), line, font=f, fill=INK, anchor='lm')
            y += 196
        self.text(self.small, sub, 750, 58)

    def phone(self, name, w, y, x=None):
        im = self.capture(name)
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        x = (W - w) // 2 if x is None else x
        b, r = round(w * .019), round(w * .125)
        shadow(self.c, x - b, y - b, w + 2 * b, im.height + 2 * b, r + b, 45, 110, 26)
        ImageDraw.Draw(self.c).rounded_rectangle([x - b, y - b, x + w + b, y + im.height + b], r + b, fill=BEZEL)
        im = rounded(im, r)
        left = max(0, -x)
        self.c.alpha_composite(im.crop((left, 0, min(w, W - x), min(im.height, self.H - y))), (max(0, x), y))

    def zoom(self, name, box, y, w=1240, r=60):
        im = self.capture(name).crop(box)
        im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        x = (W - w) // 2
        y = min(y, self.H - im.height - 40)  # the 9:16 set is much shorter
        shadow(self.c, x, y, w, im.height, r, 60, 150, 34)
        self.c.alpha_composite(rounded(im, r), (x, y))

    def pro(self):
        f = ImageFont.truetype(LATIN[0][0], 40)
        d = ImageDraw.Draw(self.c)
        w = d.textlength('Flow Pro', font=f) + 56
        d.rounded_rectangle([(W - w) / 2, 618, (W + w) / 2, 684], 33, fill=INK)
        d.text((W / 2, 651), 'Flow Pro', font=f, fill=MINT, anchor='mm')


def compose(lang, shot, caption, sub, height):
    p = Picture(lang, CREAM if SHOTS.index(shot) % 2 else MINT, height)
    if shot == 'privacy':
        p.checks(caption, sub)
        p.phone('arc', 1060, 900)
        return p.c
    p.head(caption, sub)
    if shot in PRO:
        p.pro()
    if shot == 'themes':
        p.phone('theme-graphite', 760, 1010, -250)
        p.phone('theme-espresso', 760, 1010, 810)
        p.phone('theme-ink', 880, 800)
        return p.c
    screen = {'month': 'home', 'breakdown': 'activity'}.get(shot, shot)
    p.phone(screen, 1040, 740)
    im = p.capture(screen)
    # Where the enlarged card starts looking on the capture, and where it lands.
    # Nastaliq in the app itself makes every line of text taller.
    tall = lang == 'ur'
    # The date line sits above the first card, on the reading side.
    home_x = 300 if lang in RTL else 700
    if shot == 'home':
        top, bottom = card_edges(im, home_x, 420)
        p.zoom(screen, (48, top, 1272, bottom), 1030)
    elif shot == 'month':
        _, above = card_edges(im, home_x, 420)
        top, bottom = card_edges(im, 700, above + 10)
        p.zoom(screen, (48, top, 1272, bottom), 1290)
    elif shot == 'plan':
        top, bottom = card_edges(im, 300, 780 if tall else 600)
        p.zoom(screen, (48, top, 1272, bottom), 1225)
    elif shot == 'event':
        top, bottom = card_edges(im, 700, 360 if tall else 320)
        p.zoom(screen, (48, top, 1272, bottom), 1010)
    elif shot == 'breakdown':
        top = food_row(im, lang in RTL)
        p.zoom(screen, (0, top, 1320, top + 520), 740 + round(top * 1040 / W) - 85)
    elif shot == 'accounts':
        top, bottom = card_edges(im, 300, 470)
        p.zoom(screen, (48, top, 1272, bottom), 1180 if tall else 1110)
    return p.c


langs = sorted(d for d in os.listdir(src) if os.path.isdir(f'{src}/{d}'))
if only:
    langs = [l for l in langs if l in only]
for lang in langs:
    texts = json.load(open(f'{LISTINGS}/{lang}.json'))
    for set_name, prefix, w, h in SETS:
        out = f'{OUT}/{lang}/{set_name}'
        os.makedirs(out, exist_ok=True)
        # Pictures of an earlier set must not end up in an upload.
        for old in glob.glob(f'{out}/{prefix}-[0-9]-*.png'):
            if not one or old.endswith(f'-{one}.png'):
                os.remove(old)
        for i, shot in enumerate(SHOTS):
            if one and shot != one:
                continue
            im = compose(lang, shot, texts['captions'][i], texts['subs'][i], round(h * W / w))
            im.convert('RGB').resize((w, h), Image.LANCZOS).save(f'{out}/{prefix}-{i + 1}-{shot}.png')
    print('composed', lang)
