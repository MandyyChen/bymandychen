"""Flatten the fruit-pattern board (IMG_3387) and cut every painted fruit out as its own sprite.

usage: python fruit/seg.py <photo.jpg> <out folder>
Writes ground.webp (the board with the fruit painted out), fruit-NN.webp, manifest.json,
and fruit/debug.jpg (each fruit outlined, coloured by group) for checking.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage
from skimage.transform import ProjectiveTransform, warp
from skimage.color import rgb2hsv

SRC, OUT = sys.argv[1], sys.argv[2]
os.makedirs(OUT, exist_ok=True)

# ---------------------------------------------------------------- flatten
W, H = 2880, 3556  # the four panels together are ~0.81 as wide as they are tall
corners = np.array([[283, 452], [3837, 555], [4031, 4903], [312, 5127]], float)
inset = 10  # trim the board's very edge, where it meets the black table
dst = np.array([[-inset, -inset], [W + inset, -inset], [W + inset, H + inset], [-inset, H + inset]], float)
CACHE = os.path.join(os.path.dirname(__file__), 'rect_cache.png')
if os.path.exists(CACHE):
    A = np.asarray(Image.open(CACHE).convert('RGB'))
else:
    img = np.asarray(Image.open(SRC).convert('RGB')).astype(np.float32) / 255
    t = ProjectiveTransform.from_estimate(dst, corners)
    rect = warp(img, t, output_shape=(H, W), order=1)
    del img
    A = (rect * 255).clip(0, 255).astype(np.uint8)
    del rect
    Image.fromarray(A).save(CACHE)

# ---------------------------------------------------------------- find the paint
hsv = rgb2hsv(A[::2, ::2])  # half res is plenty to find the blobs
sat, val, hue = hsv[..., 1], hsv[..., 2], hsv[..., 0] * 360
paint = (sat > 0.28) | ((val < 0.45) & (sat > 0.22))  # dark grapes/limes are less saturated; grey seams aren't
paint = ndimage.binary_opening(paint, iterations=1)
# the gaps between the four panels are thin grey lines: drop long skinny bits
grow = ndimage.binary_dilation(paint, iterations=3)  # stems and leaves join their fruit
lab, n = ndimage.label(grow)
fruits = []
for i, sl in enumerate(ndimage.find_objects(lab)):
    region = (lab[sl] == i + 1) & paint[sl]
    area = region.sum()
    hgt, wid = sl[0].stop - sl[0].start, sl[1].stop - sl[1].start
    if area < 900 or max(hgt, wid) / max(1, min(hgt, wid)) > 6:
        continue
    hs = hue[sl][region]
    ss = sat[sl][region]
    vs = val[sl][region]
    vivid = (ss > 0.5) & (vs > 0.45)
    h = np.median(hs[vivid]) if vivid.sum() > 50 else np.median(hs)
    hr = ((hs[vivid] + 180) % 360).mean() - 180 if vivid.sum() > 50 else h  # reds wrap around 0
    v = np.median(vs)
    # reds wrap around 0: strawberries sit just below/around it, oranges a little above and brighter
    if -25 < hr < 7 or (7 <= hr < 35 and v < 0.66):
        group = 'strawberry'
    elif 7 <= hr < 35:
        group = 'orange'
    elif 35 <= h < 68:
        group = 'banana'
    elif 68 <= h < 140 and v > 0.33:
        group = 'lime'
    elif 180 <= h < 255 and v > 0.4:
        group = 'blueberry'
    else:
        group = 'grape'  # the dark purple ones, whatever hue the shadows read as
    fruits.append((i + 1, sl, group))
    print(f'{group:10s} hue {hr:6.1f} val {v:.2f} at {sl[1].start*2},{sl[0].start*2}')

# ---------------------------------------------------------------- export
full_mask = np.zeros((H, W), bool)
manifest = {'width': W, 'height': H, 'ground': 'ground.webp', 'fruit': []}
debug = Image.fromarray(A).resize((W // 4, H // 4))
dd = ImageDraw.Draw(debug)
COLS = {'strawberry': (255, 0, 0), 'orange': (255, 140, 0), 'banana': (230, 200, 0), 'lime': (0, 170, 0),
        'blueberry': (0, 80, 255), 'grape': (140, 0, 160)}
for k, (lid, sl, group) in enumerate(fruits):
    small = np.zeros(lab.shape, bool)
    small[sl] = (lab[sl] == lid) & paint[sl]
    small = ndimage.binary_closing(small, iterations=3)  # stitch over the panel seams
    small = ndimage.binary_fill_holes(small)
    ys, xs = np.nonzero(small)
    pad = 6
    y0, y1 = max(0, ys.min() * 2 - pad), min(H, ys.max() * 2 + 2 + pad)
    x0, x1 = max(0, xs.min() * 2 - pad), min(W, xs.max() * 2 + 2 + pad)
    m = np.asarray(Image.fromarray((small * 255).astype(np.uint8)).resize((lab.shape[1] * 2, lab.shape[0] * 2), Image.BILINEAR))
    m = m[:H, :W][y0:y1, x0:x1].astype(np.float32) / 255
    m = ndimage.gaussian_filter(m, 1.0)
    alpha = np.clip((m - 0.25) / 0.5, 0, 1)
    full_mask[y0:y1, x0:x1] |= alpha > 0.02
    rgba = np.dstack([A[y0:y1, x0:x1], (alpha * 255).astype(np.uint8)])
    name = f'fruit-{k:02d}.webp'
    try:
        Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, name), quality=88, method=6)
    except ValueError:
        Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, name), quality=88, method=4)
    manifest['fruit'].append({'src': name, 'box': [int(x0), int(y0), int(x1 - x0), int(y1 - y0)], 'group': group})
    dd.rectangle([x0 / 4, y0 / 4, x1 / 4, y1 / 4], outline=COLS[group], width=2)

# ---------------------------------------------------------------- ground: paint the fruit out
hole = ndimage.binary_dilation(full_mask, iterations=5)
q = 8  # work out the paper colour coarsely, so even the biggest fruit hole gets filled
hs_, ws_ = H // q, W // q
small = np.asarray(Image.fromarray(A).resize((ws_, hs_), Image.BOX)).astype(np.float32)
keep_s = np.asarray(Image.fromarray((~hole).astype(np.uint8) * 255).resize((ws_, hs_), Image.BOX)).astype(np.float32) / 255
keep_s = (keep_s > 0.98).astype(np.float32)
paper = np.empty_like(small)
for c in range(3):
    num = ndimage.gaussian_filter(small[..., c] * keep_s, 22)
    den = ndimage.gaussian_filter(keep_s, 22)
    paper[..., c] = num / np.maximum(den, 1e-4)
# shadows and the table at the edges drag the blur darker than the paper really is
white = np.median(small[keep_s > 0.5], axis=0)
paper = np.maximum(paper, white * 0.97)
paper = np.asarray(Image.fromarray(paper.clip(0, 255).astype(np.uint8)).resize((W, H), Image.BILINEAR))
soft = ndimage.gaussian_filter(hole.astype(np.float32), 3)[..., None]
G = (A.astype(np.float32) * (1 - soft) + paper.astype(np.float32) * soft).clip(0, 255).astype(np.uint8)
# a little paper grain in the filled areas so they don't look airbrushed
rng = np.random.default_rng(3)
grain = rng.normal(0, 2.2, (H, W)).astype(np.float32)
G = (G.astype(np.float32) + grain[..., None] * soft).clip(0, 255).astype(np.uint8)
try:
    Image.fromarray(G).save(os.path.join(OUT, 'ground.webp'), quality=84, method=6)
except ValueError:
    Image.fromarray(G).save(os.path.join(OUT, 'ground.webp'), quality=84, method=4)
Image.fromarray(G).resize((W // 4, H // 4)).save(os.path.join(os.path.dirname(__file__), 'ground_preview.jpg'), quality=85)
debug.save(os.path.join(os.path.dirname(__file__), 'debug.jpg'), quality=85)
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
from collections import Counter
print(len(fruits), 'fruit', Counter(g for _, _, g in fruits))
