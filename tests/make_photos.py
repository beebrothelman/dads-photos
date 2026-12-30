"""Makes the test photos for the virtual phone from the face library's own sample pictures.  make_photos.py <samples dir> <out dir>"""
import datetime, os, sys
import numpy as np
from PIL import Image, ImageFilter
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
