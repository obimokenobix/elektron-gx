"""Zeichnet die Bilddaten aus dem Preview-Programm als Tastatur mit Leuchten.
Aufruf: python3 render_preview.py daten.txt ausgabe-ordner [bildnummern,...]"""
import sys, os
from PIL import Image, ImageDraw, ImageFilter, ImageFont

src, out = sys.argv[1], sys.argv[2]
pick = [int(x) for x in sys.argv[3].split(',')] if len(sys.argv) > 3 else None
lines = open(src).read().strip().split('\n')
keys = []
for k in lines[0].split(';'):
    x, y, w, h, label = k.split(',', 4)
    keys.append((float(x), float(y), float(w), float(h), label))
frames = lines[1:]
S = 3.2  # Pixel pro mm
PAD = 40
W = int(max(k[0] + k[2] for k in keys) * S) + PAD * 2
H = int(max(k[1] + k[3] for k in keys) * S) + PAD * 2
os.makedirs(out, exist_ok=True)
try:
    font = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', 13)
except Exception:
    font = ImageFont.load_default()


def draw(idx):
    cols = frames[idx].split(' ')
    light = Image.new('RGB', (W, H), (0, 0, 0))
    ld = ImageDraw.Draw(light)
    for (x, y, w, h, _), c in zip(keys, cols):
        rgb = tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
        ld.rounded_rectangle([PAD + x * S + 2, PAD + y * S + 2, PAD + (x + w) * S - 2, PAD + (y + h) * S - 2], 6, fill=rgb)
    glow = light.filter(ImageFilter.GaussianBlur(14))
    img = Image.new('RGB', (W, H), (10, 10, 14))
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([12, 12, W - 12, H - 12], 18, fill=(18, 18, 22))
    img = Image.blend(img, glow, 0.0)
    img = Image.composite(img, img, Image.new('L', (W, H), 255))
    # Glow addieren
    from PIL import ImageChops
    img = ImageChops.add(img, glow)
    d = ImageDraw.Draw(img)
    for (x, y, w, h, label), c in zip(keys, cols):
        rgb = tuple(int(c[i:i + 2], 16) for i in (0, 2, 4))
        box = [PAD + x * S + 3, PAD + y * S + 3, PAD + (x + w) * S - 3, PAD + (y + h) * S - 3]
        d.rounded_rectangle(box, 6, fill=(22, 22, 26), outline=rgb, width=2)
        if label:
            d.text(((box[0] + box[2]) / 2, (box[1] + box[3]) / 2), label, fill=rgb, font=font, anchor='mm')
    return img


idxs = pick if pick else range(len(frames))
for i in idxs:
    draw(i).save(os.path.join(out, f'f{i:04d}.png'))
