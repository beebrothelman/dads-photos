"""Makes pictures from the face library's samples and checks Same.java on them: the same view from a step away must match, and
different pictures must not.  same.py <samples dir> <work dir>"""
import os, random, subprocess, sys
from PIL import Image
src, out = sys.argv[1:3]; os.makedirs(out + '/pics', exist_ok=True); random.seed(4); here = os.path.dirname(os.path.abspath(__file__))
for n in range(1, 7):
    im = Image.open(f'{src}/sample{n}.jpg').convert('RGB'); im.thumbnail((1200, 1200)); im.save(f'{out}/pics/{n}-0.png'); W, H = im.size
    for k in (1, 2, 3):
        j = lambda: random.uniform(-.03, .03); a, b, z = random.uniform(.03, .2), random.uniform(.03, .2), random.uniform(.65, .77)
        q = ((a + j()) * W, (b + j()) * H, (a + j()) * W, (b + z + j()) * H, (a + z + j()) * W, (b + z + j()) * H, (a + z + j()) * W, (b + j()) * H); f = random.uniform(.8, 1.2)
        im.transform((W, H), Image.QUAD, q, Image.BICUBIC).point(lambda v: min(255, int(v * f))).save(f'{out}/pics/{n}-{k}.png')
subprocess.run(['javac', '-d', out + '/classes', here + '/../android/app/src/main/java/media/cj/photos/Same.java', here + '/SameTest.java'], check=True)
bad = 0
for l in subprocess.run(['java', '-cp', out + '/classes', 'media.cj.photos.SameTest', out + '/pics'], check=True, capture_output=True, text=True).stdout.splitlines():
    s, a, b = l.split()
    if (a[0] == b[0]) != (int(s) >= 30) and (a[0] != b[0] or '-0' in a + b): bad += 1; print('FAIL', l)
print('PASS same view, different view' if not bad else f'{bad} wrong'); sys.exit(bool(bad))
