"""Cut the flattened butterfly collage (butterfly/rect_full.png, 1820x1760) into layers.

- the solid black butterfly (its lower lobe overlaps the black square; there the outline
  follows the faint edge of the paper by hand)
- the meadow butterfly that fills the butterfly-shaped hole in the black square
- the ground: the sheet with the black butterfly's spot re-filled with meadow, and the
  hole filled with black paper, so you can see where each butterfly came from
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

OUT = sys.argv[1] if len(sys.argv) > 1 else 'butterfly/layers'
os.makedirs(OUT, exist_ok=True)
A = np.asarray(Image.open('butterfly/rect_full.png').convert('RGB')).astype(np.float32)
H, W = A.shape[:2]
lum = ndimage.gaussian_filter(A @ np.array([0.299, 0.587, 0.114], np.float32), 1.2)

def poly(pts, blur=0.0):
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in pts], fill=255)
    if blur:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32) / 255

def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

# black paper is ~20; even the meadow's darkest flecks are above ~30
dark = 1 - smooth(ndimage.gaussian_filter(lum, 1.5), 24, 32)
SQUARE_TOP = 550  # the black square starts here

# --- the solid black butterfly (traced on a 1:1 crop offset by (300, 80))
o = (300, 80)
BLACK = [(x + o[0], y + o[1]) for x, y in [
    (220, 40), (375, 35), (382, 130), (430, 132), (502, 198), (472, 262), (640, 335), (642, 422),
    (572, 447), (476, 462), (476, 482), (456, 540), (386, 568), (300, 563), (254, 520), (238, 432),
    (150, 382), (72, 332), (76, 228), (150, 186), (220, 186)]]
pb = poly(BLACK, 1.0)
above = np.zeros((H, W), np.float32); above[:SQUARE_TOP] = 1
above = ndimage.gaussian_filter(above, 2)
# over meadow: the one solid patch of dark paper (not the meadow's own dark flecks);
# over the square: the traced edge
solid = (pb > 0.5) & ((dark > 0.5) | (above < 0.5))
lab, _ = ndimage.label(solid)
solid = lab == lab[396, 646]
solid = ndimage.binary_fill_holes(ndimage.binary_opening(solid, iterations=3))
black_a = ndimage.gaussian_filter(solid.astype(np.float32), 1.0) * pb

# --- the meadow butterfly in the square's hole
HOLE_BOX = [(220, 670), (790, 670), (790, 1090), (220, 1090)]
hole_a = poly(HOLE_BOX) * (1 - dark)
hole_a = ndimage.binary_fill_holes(ndimage.binary_closing(ndimage.binary_opening(hole_a > 0.5, iterations=2), iterations=6)).astype(np.float32)  # the meadow's own dark flecks are part of it
hole_a = ndimage.gaussian_filter(hole_a, 0.8)

def tile_from(y0, y1, x0, x1):
    p = A[y0:y1, x0:x1]
    p = np.concatenate([p, p[:, ::-1]], 1)
    p = np.concatenate([p, p[::-1]], 0)
    reps = (H // p.shape[0] + 2, W // p.shape[1] + 2, 1)
    return np.tile(p, reps)[:H, :W]

paper_black = tile_from(580, 680, 160, 250)

# meadow to grow back where the black butterfly sat: the same painting, borrowed from a
# little further right (or up and right), avoiding the white lines and the butterfly itself
bright = ndimage.binary_dilation(lum > 130, iterations=12)  # the white lines, with their soft edges
meadow = np.zeros_like(A)
taken = np.zeros((H, W), bool)
for dx, dy in [(640, 0), (640, -170), (760, -60), (900, 0), (520, -230)]:
    ys, xs = np.mgrid[0:H, 0:W]
    sy, sx = ys + dy, xs + dx
    ok = (sy >= 60) & (sy < SQUARE_TOP) & (sx >= 0) & (sx < W - 40) & ~taken
    sy_c, sx_c = np.clip(sy, 0, H - 1), np.clip(sx, 0, W - 1)
    ok &= ~bright[sy_c, sx_c]
    meadow[ok] = A[sy_c[ok], sx_c[ok]]
    taken |= ok

ground = A.copy()
# where the black butterfly sat over meadow, meadow grows back
grow = ndimage.gaussian_filter(ndimage.binary_dilation(pb * above > 0.3, iterations=4).astype(np.float32), 1.5)
ground = ground * (1 - grow[..., None]) + meadow * grow[..., None]
# the hole becomes black paper
fillh = ndimage.gaussian_filter(ndimage.binary_dilation(hole_a > 0.3, iterations=3).astype(np.float32), 1.0)
ground = ground * (1 - fillh[..., None]) + paper_black * fillh[..., None]

def save(name, rgb, alpha):
    ys, xs = np.where(alpha > 0.01)
    x0, x1, y0, y1 = max(xs.min() - 2, 0), min(xs.max() + 3, W), max(ys.min() - 2, 0), min(ys.max() + 3, H)
    rgba = np.dstack([rgb[y0:y1, x0:x1], alpha[y0:y1, x0:x1] * 255]).clip(0, 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, name + '.webp'), quality=88, method=4)
    return [int(x0), int(y0), int(x1 - x0), int(y1 - y0)]

man = {'width': W, 'height': H, 'butterflies': []}
for bid, a in (('black', black_a), ('meadow', hole_a)):
    box = save('butterfly-' + bid, A, a)
    ys, xs = np.where(a > 0.5)
    man['butterflies'].append({'id': bid, 'src': 'butterfly-' + bid + '.webp', 'box': box,
                               'center': [float(xs.mean()), float(ys.mean())]})
Image.fromarray(ground.clip(0, 255).astype(np.uint8)).save(os.path.join(OUT, 'ground.webp'), quality=86, method=4)
man['ground'] = 'ground.webp'
json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)

# debug views
dbg = A * 0.5
dbg[..., 0] += black_a * 120
dbg[..., 2] += hole_a * 160
Image.fromarray(dbg.clip(0, 255).astype(np.uint8)).resize((W // 2, H // 2)).save('butterfly/debug.jpg', quality=85)
Image.fromarray(ground.clip(0, 255).astype(np.uint8)).resize((W // 2, H // 2)).save('butterfly/ground_prev.jpg', quality=85)
print(json.dumps(man))
