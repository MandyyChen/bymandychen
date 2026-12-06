# even the portrait's lighting, clean charcoal on warm paper, and record the black rectangles
import sys, os, json
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
src, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)
im = np.asarray(Image.open(src).convert('L')).astype(np.float32)
H, W = im.shape
# the paper's brightness everywhere (brightest nearby, smoothed), divided out
small = im[::4, ::4]
paper = ndimage.gaussian_filter(ndimage.maximum_filter(small, 31), 25)
paper = np.array(Image.fromarray(paper).resize((W, H), Image.BILINEAR))
flat = np.clip(im / np.maximum(paper, 1), 0, 1.2)
lo, hi = np.percentile(flat, 0.8), np.percentile(flat, 93)
v = np.clip((flat - lo) / (hi - lo), 0, 1) ** 1.12
white = np.array([238, 234, 226], np.float32)
black = np.array([22, 21, 20], np.float32)
rgb = black + (white - black) * v[..., None]

# the solid black rectangles, measured by hand on gridded close-ups (her hair is nearly as
# dark as the softer rectangles, so a threshold can't tell them apart). Each gets a crop of
# the viewer: what part of the camera frame shows in it, as [cx, cy, size] in 0..1 of the
# frame (size = share of the frame's height), and a little lag in seconds.
WINDOWS = [
    {'name': 'top', 'quad': [(803, 0), (1050, 0), (1058, 248), (803, 245)], 'crop': [0.5, 0.62, 0.22], 'lag': 0.35},
    {'name': 'right', 'quad': [(2144, 876), (2270, 893), (2265, 1455), (2157, 1450)], 'crop': [0.5, 0.45, 0.62], 'lag': 0.6},
    {'name': 'eye', 'quad': [(868, 1181), (1153, 1186), (1158, 1557), (870, 1555)], 'crop': [0.44, 0.38, 0.2], 'lag': 0.0},
    {'name': 'bottom', 'quad': [(983, 2238), (1296, 2232), (1300, 2779), (985, 2782)], 'crop': [0.5, 0.5, 0.78], 'lag': 0.2},
]
rects = [{'quad': w['quad']} for w in WINDOWS]
o = Image.fromarray(rgb.clip(0, 255).astype(np.uint8))
o.save(os.path.join(OUT, 'portrait.webp'), quality=82, method=4)
json.dump({'width': W, 'height': H, 'src': 'portrait.webp', 'windows': WINDOWS}, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
dbg = o.copy(); dr = ImageDraw.Draw(dbg)
for r in rects:
    dr.polygon(r['quad'], outline=(255, 0, 0), width=8)
dbg.thumbnail((800, 800)); dbg.save(os.path.join(os.path.dirname(src), 'prep_debug.jpg'), quality=85)
print(W, H, os.path.getsize(os.path.join(OUT, 'portrait.webp')) // 1024, 'KB')
