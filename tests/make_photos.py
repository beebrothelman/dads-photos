"""Makes the test photos for the virtual phone from the face library's own sample pictures.  make_photos.py <samples dir> <out dir>"""
import datetime, math, os, random, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
src, out = sys.argv[1:3]
def s(n): im = Image.open(f'{src}/sample{n}.jpg').convert('RGB'); im.thumbnail((1600, 1600)); return im
now = datetime.datetime.now().replace(hour=9, minute=0, second=0)
def add(im, path, when=None):
    f = os.path.join(out, path); os.makedirs(os.path.dirname(f), exist_ok=True); ex = Image.Exif()
    if when: ex.get_ifd(0x8769)[0x9003] = when.strftime('%Y:%m:%d %H:%M:%S'); ex[0x0132] = when.strftime('%Y:%m:%d %H:%M:%S')
    im.save(f, quality=90, exif=ex)
t = lambda d, m=0, sec=0: now - datetime.timedelta(days=d) + datetime.timedelta(minutes=m, seconds=sec)
a = s(6)
add(a.filter(ImageFilter.GaussianBlur(11)), 'DCIM/Camera/a1.jpg', t(1)); add(a, 'DCIM/Camera/a2.jpg', t(1, 0, 3)); add(a.crop((25, 15, 1580, 1240)), 'DCIM/Camera/a3.jpg', t(1, 0, 6))
add(s(3), 'DCIM/Camera/b1.jpg', t(1, 30)); add(s(2), 'DCIM/Camera/c1.jpg', t(1, 60)); add(s(4), 'DCIM/Camera/c2.jpg', t(1, 60, 5))
# One big dish at a market, photographed from five sides (Dad's chapulines, Dec 30 2026), and another stall a minute later.
def heap(seed, kind, size=(1280, 960)):
    """A big dish at a market, from a different side each time: the same things lying differently, nearer or further, other light."""
    r = random.Random(seed); W, H = size; im = Image.new('RGB', size, {'bugs': (150, 120, 90), 'limes': (70, 90, 130)}[kind]); d = ImageDraw.Draw(im)
    x, y, R, q = W * r.uniform(.42, .58), H * r.uniform(.44, .56), W * r.uniform(.36, .46), r.uniform(.55, .85)
    d.ellipse((x - R * 1.12, y - R * q * 1.12, x + R * 1.12, y + R * q * 1.12), fill={'bugs': (225, 220, 210), 'limes': (120, 70, 40)}[kind])
    for _ in range(2600 if kind == 'bugs' else 420):
        a, t = r.uniform(0, 6.283), R * math.sqrt(r.random()); cx, cy = x + t * math.cos(a), y + t * math.sin(a) * q
        if kind == 'bugs':
            l, w, b = r.uniform(26, 46), r.uniform(7, 12), r.uniform(0, 6.283); s = Image.new('L', (100, 100)); e = ImageDraw.Draw(s); e.ellipse((50 - l / 2, 50 - w / 2, 50 + l / 2, 50 + w / 2), fill=255); e.line((50, 50, 50 + l * .6, 50 + w), fill=255, width=2); s = s.rotate(math.degrees(b)); k = r.uniform(.6, 1.25)
            im.paste((int(130 * k), int(52 * k), int(28 * k)), (int(cx - 50), int(cy - 50)), s)
        else:
            k, z = r.uniform(.7, 1.2), r.uniform(30, 42); d.ellipse((cx - z, cy - z * .9, cx + z, cy + z * .9), fill=(int(95 * k), int(165 * k), int(45 * k)), outline=(40, 80, 20)); d.ellipse((cx - z * .5, cy - z * .5, cx - z * .1, cy - z * .2), fill=(215, 240, 180))
    f = r.uniform(.88, 1.1); return im.filter(ImageFilter.GaussianBlur(.8)).point(lambda v: min(255, int(v * f)))

for i in range(5): add(heap(i, 'bugs') if i != 1 else heap(i, 'bugs').filter(ImageFilter.GaussianBlur(5)), f'DCIM/Camera/g{i + 1}.jpg', t(1, 50, i * 11))
add(heap(9, 'limes'), 'DCIM/Camera/l1.jpg', t(1, 51, 30))
# The same thing twice, a minute and a half apart, from a step away: closer, tilted, brighter (Dad's two photos of one sign, Dec 30 2026).
e = s(5); add(e, 'DCIM/Camera/e1.jpg', t(1, 45)); W, H = e.size
add(e.transform((W, H), Image.QUAD, (W * .16, H * .10, W * .12, H * .88, W * .86, H * .93, W * .90, H * .05), Image.BICUBIC).point(lambda v: min(255, int(v * 1.1 + 6))), 'DCIM/Camera/e2.jpg', t(1, 46, 30))
H, W = 900, 1280; b = np.zeros((H, W, 3)); y = np.arange(H)
for i in y: b[i] = np.array([120, 175, 220]) * (1 - i / 2200) if i < 380 else ([50, 110, 140] if i < 470 else [214, 190, 150])
n = np.array(Image.fromarray((np.random.default_rng(1).random((H // 3, W // 3)) * 255).astype('uint8')).resize((W, H), 3)).astype(float) - 128
beach = Image.fromarray((b + (n * np.where(y < 380, .03, .22)[:, None])[..., None]).clip(0, 255).astype('uint8'))
big = Image.open(f'{src}/sample6.jpg').convert('RGB')
beach.paste(big.crop((1480, 140, 1800, 900)).resize((66, 157)), (180, 400)); beach.paste(big.crop((640, 190, 1010, 1100)).resize((330, 811)), (700, 89)); add(beach, 'DCIM/Camera/beach.jpg', t(1, 90))
add(s(1), 'Pictures/Old album/IMG_19980704_101500.jpg'); add(s(5), 'Pictures/Scans/scan3.jpg'); add(s(5), 'Download/scan3 copy.jpg')
add(s(4).crop((0, 0, 900, 900)), 'Pictures/Holidays/l.jpg', t(365 * 3 + 2)); add(s(3).crop((300, 0, 1500, 1000)), 'Pictures/Holidays/k.jpg', t(365 * 12))
