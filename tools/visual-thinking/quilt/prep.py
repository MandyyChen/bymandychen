"""Prepare the quilt drawing piece.

    python prep.py <drawing image> <met folder> <out folder>

<drawing image>  photo/scan of the pencil drawing (currently a 1123x1368 screenshot; swap in a
                 better photo later and re-run — if it isn't straight-on, flatten it first)
<met folder>     where the Met Open Access quilt images were downloaded as <objectID>.jpg
                 (see SOURCES.md; fetch with fetch_met.py)
<out folder>     public/visual-thinking/assets/quilt

Writes drawing.webp (clean graphite on warm paper), patches.png (8-bit label map: 0 = paper,
1..n = one drawn patch each), fabric-*.webp (square swatches cut from real quilts) and
manifest.json.
"""
import json
import os
import sys

import numpy as np
from PIL import Image
from scipy import ndimage
from skimage import filters, measure, morphology, segmentation

src, met, out = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(out, exist_ok=True)

# ---------------------------------------------------------------- the drawing
im = np.asarray(Image.open(src).convert('L')).astype(np.float32)
H, W = im.shape
# divide out the uneven lighting (the paper's brightness, smoothed), then levels
paper = ndimage.gaussian_filter(ndimage.maximum_filter(im, 41), 25)
flat = np.clip(im / np.maximum(paper, 1), 0, 1)
lo, hi = np.percentile(flat, 0.5), np.percentile(flat, 90)
v = np.clip((flat - lo) / (hi - lo), 0, 1) ** 1.05
white = np.array([240, 236, 228], np.float32)
graphite = np.array([52, 52, 56], np.float32)
rgb = graphite + (white - graphite) * v[..., None]
Image.fromarray(rgb.astype(np.uint8)).save(os.path.join(out, 'drawing.webp'), quality=88, method=4)

# ---------------------------------------------------------------- the patches
# thin dark strokes = the drawn patch borders (and stitches, hatching)
bh = morphology.black_tophat(flat, morphology.disk(5))
lines = morphology.remove_small_objects(bh > 0.09, max_size=30)
# the cup, straw and wrappers: anywhere with graphite, closed up and filled
obj = ndimage.binary_closing(ndimage.binary_dilation((flat < 0.9) | lines, iterations=3), iterations=12)
obj = ndimage.binary_fill_holes(obj)
obj = morphology.remove_small_objects(obj, max_size=4000)
obj = ndimage.binary_erosion(obj, iterations=6)
sm = ndimage.gaussian_filter(flat, 5)
# seeds: clean areas between solid lines, plus the darkly shaded patches
seeds = np.zeros((H, W), np.int32)
n = 0
lab = measure.label(obj & ~ndimage.binary_dilation(lines, iterations=1), connectivity=1)
for p in measure.regionprops(lab):
    if p.area > 500:
        n += 1
        seeds[lab == p.label] = n
dl = measure.label(ndimage.binary_erosion(obj & (sm < 0.62) & (seeds == 0), iterations=4))
for p in measure.regionprops(dl):
    if p.area > 400:
        n += 1
        seeds[dl == p.label] = n
# grow the seeds until every bit of the objects belongs to a patch, stopping at strong edges
labels = segmentation.watershed(filters.sobel(sm) + bh * 0.6, seeds, mask=obj).astype(np.uint8)
Image.fromarray(labels, 'L').save(os.path.join(out, 'patches.png'), optimize=True)
patches = []
for p in measure.regionprops(labels):
    y0, x0, y1, x1 = p.bbox
    patches.append({'id': int(p.label), 'box': [int(x0), int(y0), int(x1 - x0), int(y1 - y0)],
                    'center': [round(float(p.centroid[1]), 1), round(float(p.centroid[0]), 1)]})

# ---------------------------------------------------------------- fabric swatches
# (object id, crop box x0,y0,x1,y1 in the Met's primaryImageSmall) — inside the quilt,
# away from borders and the museum background
SWATCHES = [
    (855671, (170, 140, 430, 400)),  # pieced triangles
    (19724, (110, 110, 470, 470)),   # crazy quilt
    (701310, (120, 110, 470, 460)),  # crazy quilt, felt
    (855677, (110, 110, 450, 450)),  # strips
    (13878, (70, 70, 260, 260)),     # honeycomb hexagons
    (13886, (170, 150, 430, 410)),   # chintz strips
    (14197, (130, 150, 390, 410)),   # floral strips
    (16295, (50, 50, 300, 300)),     # tulip blocks
]
fabrics = []
for k, (oid, box) in enumerate(SWATCHES):
    f = Image.open(os.path.join(met, f'{oid}.jpg')).convert('RGB').crop(box).resize((320, 320), Image.LANCZOS)
    name = f'fabric-{k + 1}.webp'
    f.save(os.path.join(out, name), quality=80, method=4)
    fabrics.append({'src': name, 'met': oid})

json.dump({'width': W, 'height': H, 'drawing': 'drawing.webp', 'labels': 'patches.png',
           'patches': patches, 'fabrics': fabrics}, open(os.path.join(out, 'manifest.json'), 'w'), indent=1)
print(f'{len(patches)} patches, {len(fabrics)} fabrics, {W}x{H}')
