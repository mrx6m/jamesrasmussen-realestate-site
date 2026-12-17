# Makes the link-preview picture (1200x630) for every page in dist/, into assets/share/.
# Run after a build, then build again so the pages point at their own picture:
#   node build.mjs && python3 tools/share-cards.py && node build.mjs
# Needs Python with Pillow. Fonts (SIL Open Font License) are in tools/fonts/.
import html, json, os, re, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DIST, OUT, FONTS = os.path.join(ROOT, 'dist'), os.path.join(ROOT, 'assets', 'share'), os.path.join(ROOT, 'tools', 'fonts')
os.makedirs(OUT, exist_ok=True)
cfg = json.load(open(os.path.join(ROOT, 'config.json')))
W, H = 1200, 630
CHAMP, INK, MUTED = (220, 198, 160), (244, 240, 232), (170, 170, 165)
serif = lambda s: ImageFont.truetype(os.path.join(FONTS, 'CormorantGaramond-Medium.ttf'), s)
italic = lambda s: ImageFont.truetype(os.path.join(FONTS, 'CormorantGaramond-Italic.ttf'), s)
sans = lambda s: ImageFont.truetype(os.path.join(FONTS, 'Manrope-Medium.ttf'), s)

def base():
    im = Image.new('RGB', (W, H), (12, 15, 19))
    px = im.load()
    for y in range(H):  # dusk over the bay: deep blue at the top, warm low glow near the bottom
        f = y / H
        c = (int(14 + 40 * f ** 3), int(18 + 22 * f ** 3), int(28 + 6 * f))
        for x in range(W):
            px[x, y] = c
    glow = Image.new('L', (W, H), 0)
    ImageDraw.Draw(glow).ellipse((-200, 420, 900, 900), fill=70)
    glow = glow.filter(ImageFilter.GaussianBlur(120))
    im = Image.composite(Image.new('RGB', (W, H), (190, 130, 80)), im, glow)
    return im

portrait = Image.open(os.path.join(ROOT, 'assets', 'james-rasmussen.jpg')).convert('RGB')
P = 300
side = min(portrait.size)
portrait = portrait.crop(((portrait.width - side) // 2, 0, (portrait.width + side) // 2, side)).resize((P, P), Image.LANCZOS)
pmask = Image.new('L', (P * 4, P * 4), 0); ImageDraw.Draw(pmask).ellipse((0, 0, P * 4 - 1, P * 4 - 1), fill=255); pmask = pmask.resize((P, P), Image.LANCZOS)
logo = Image.open(os.path.join(ROOT, 'assets', 'brand', 'compass-wordmark.png')).convert('RGBA')
logo = logo.resize((150, int(150 * logo.height / logo.width)), Image.LANCZOS)

def wrap(d, text, font, width):
    words, lines, cur = text.split(), [], ''
    for w in words:
        t = (cur + ' ' + w).strip()
        if d.textlength(t, font=font) <= width or not cur: cur = t
        else: lines.append(cur); cur = w
    if cur: lines.append(cur)
    return lines

def card(kind, title, dest):
    im = base(); d = ImageDraw.Draw(im)
    X = 110 + P + 80; TW = W - X - 90
    ring = Image.new('L', (P + 12, P + 12), 0); ImageDraw.Draw(ring).ellipse((0, 0, P + 11, P + 11), outline=255, width=2)
    im.paste(Image.new('RGB', ring.size, CHAMP), (104, (H - P) // 2 - 6), ring)
    im.paste(portrait, (110, (H - P) // 2), pmask)
    d.text((X, 120), kind.upper(), font=sans(22), fill=CHAMP, spacing=4)
    size = 66
    while True:
        f = serif(size); lines = wrap(d, title, f, TW)
        if len(lines) <= 3 or size <= 44: break
        size -= 4
    lines = lines[:3]
    y = 170
    for ln in lines:
        d.text((X, y), ln, font=f, fill=INK); y += int(size * 1.08)
    d.line((X, y + 26, X + 90, y + 26), fill=CHAMP, width=2)
    d.text((X, H - 150), 'James Rasmussen', font=italic(40), fill=INK)
    dre = f"CA DRE #{cfg['dre']}  |  Minchen Team" if cfg.get('dre') else 'Minchen Team'
    d.text((X, H - 100), dre, font=sans(20), fill=MUTED)
    im.paste(logo, (W - 90 - logo.width, H - 96), logo)
    im.save(dest, 'JPEG', quality=84, optimize=True, progressive=True)

KIND = [('/neighborhoods/', 'Neighborhood guide'), ('/blog/', 'Journal'), ('/minchen-team-sales/', 'Minchen Team at Compass'), ('/sell/', 'Free home valuation')]
made = 0
for dirpath, _, files in os.walk(DIST):
    if 'index.html' not in files: continue
    rel = '/' + os.path.relpath(dirpath, DIST).replace(os.sep, '/') + '/'
    rel = '/' if rel == '/./' else rel
    if rel in ('/thanks/',): continue
    page = open(os.path.join(dirpath, 'index.html'), encoding='utf-8').read()
    m = re.search(r'<h1[^>]*>(.*?)</h1>', page, re.S)
    title = html.unescape(re.sub(r'<[^>]+>', ' ', m.group(1))) if m else 'San Francisco real estate'
    title = re.sub(r'\s+', ' ', title).strip()
    kind = next((k for p, k in KIND if rel.startswith(p) and rel != p), 'San Francisco residential real estate')
    key = 'home' if rel == '/' else rel.strip('/').replace('/', '--')
    card(kind, title, os.path.join(OUT, key + '.jpg')); made += 1
print('made', made, 'cards in assets/share/')
