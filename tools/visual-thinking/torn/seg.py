"""Cut the torn-paper collage (Drive: "computer", HEIC) into scatterable pieces.

Input: torn/half.jpg (the photo at half resolution, 2142x2856). Polygons are in those px.
Output: <out>/ground.webp, piece-NN.webp, manifest.json (coordinates in output px), debug.jpg
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

OUT = sys.argv[1] if len(sys.argv) > 1 else 'torn/layers'
SCALE = 0.72  # export size relative to the half-res photo
os.makedirs(OUT, exist_ok=True)

CROP = (40, 380, 2090, 2840)  # the collage area on the table
img = Image.open('torn/half.jpg').convert('L').crop(CROP)
W, H = img.size
L = np.asarray(img).astype(np.float32)
ox, oy = CROP[0], CROP[1]

def poly(pts, blur=0.0):
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).polygon([(x - ox, y - oy) for x, y in pts], fill=255)
    if blur:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32) / 255

# a dark object pokes into the bottom-right corner of the photo: make it table
corner = poly([(1480, 2856), (2140, 2660), (2140, 2856)], 2)
# even out the light: divide by the brightest nearby values, smoothed
small = L[::4, ::4]
paper = ndimage.gaussian_filter(ndimage.maximum_filter(small, 13), 18)
paper = np.array(Image.fromarray(paper).resize((W, H), Image.BILINEAR))
flat = np.clip(L / np.maximum(paper, 1), 0, 1.15)
table_val = np.median(flat[corner < 0.5])
flat = flat * (1 - corner) + table_val * corner
lo, hi = np.percentile(flat, 0.5), np.percentile(flat, 85)
v = np.clip((flat - lo) / (hi - lo), 0, 1) ** 1.05
del small, paper, flat
white = np.array([236, 233, 226], np.float32)
dark = np.array([40, 38, 36], np.float32)

# pieces, bottom to top. Each is one torn sheet or a glued cluster that moves as one.
PIECES = [
    ('base', [(75, 548), (300, 560), (310, 2105), (108, 2118), (80, 1600)]),
    ('wavy', [(256, 650), (362, 656), (425, 669), (419, 681), (450, 700), (462, 712), (450, 775), (475, 875), (562, 987),
              (637, 1044), (700, 1056), (787, 1031), (790, 1150), (785, 1300), (795, 1545), (560, 1535), (536, 1440), (450, 1440),
              (330, 1430), (310, 1300), (300, 962), (262, 775)]),
    ('topdark', [(247, 450), (287, 475), (387, 512), (494, 575), (500, 619), (425, 669), (362, 656), (256, 650), (250, 562)]),
    ('upright', [(506, 581), (637, 569), (762, 572), (806, 590), (831, 712), (850, 837), (831, 937), (787, 1031), (700, 1056),
                 (637, 1044), (562, 987), (475, 875), (450, 775), (462, 712), (550, 700)]),
    ('ribbon', [(425, 644), (525, 656), (612, 669), (700, 700), (800, 737), (797, 756), (700, 740), (587, 719), (512, 727),
                (450, 700), (419, 681)]),
    ('lines', [(286, 1514), (393, 1421), (536, 1400), (550, 1507), (571, 1679), (593, 1821), (521, 1879), (364, 1893), (307, 1721)]),
    ('figures', [(550, 1507), (664, 1529), (793, 1557), (829, 1621), (829, 1864), (793, 1921), (650, 1921), (593, 1864), (571, 1679)]),
    ('lowleft', [(318, 1870), (364, 1879), (593, 1864), (793, 1921), (821, 1993), (807, 2050), (393, 2086), (328, 2105), (318, 1993)]),
    ('lowright', [(764, 1821), (850, 1793), (964, 1821), (1050, 1879), (1071, 2007), (1036, 2050), (936, 2043), (793, 2021), (764, 1921)]),
    ('apart', [(300, 2400), (480, 2220), (750, 2100), (960, 1995), (1045, 2030), (1065, 2280), (900, 2640), (840, 2830), (600, 2830), (330, 2835), (300, 2700), (285, 2460)]),
    ('dark', [(900, 1110), (1080, 1095), (1185, 1140), (1185, 1420), (1120, 1520), (1010, 1580), (920, 1590), (895, 1480), (894, 1290)]),
    ('frameL', [(1155, 1050), (1345, 1040), (1352, 1400), (1345, 1710), (1290, 1880), (1230, 1955), (1135, 1905), (1160, 1500), (1150, 1200)]),
    ('frameT', [(1160, 780), (1400, 740), (1700, 770), (1960, 800), (1975, 990), (1800, 1010), (1320, 1040), (1170, 1060)]),
    ('frameR', [(1785, 1000), (1975, 990), (2000, 1300), (1995, 1700), (1960, 1840), (1800, 1800), (1775, 1500), (1785, 1200)]),
    ('frameB', [(1200, 1700), (1500, 1720), (1820, 1700), (1960, 1840), (1900, 1880), (1500, 1870), (1280, 1860), (1200, 1820)]),
    ('sticker', [(1340, 1020), (1460, 1010), (1830, 990), (1840, 1200), (1780, 1295), (1560, 1305), (1345, 1290)]),
]

masks = [poly(p, 1.4) for _, p in PIECES]
# each pixel belongs to the topmost piece over it
owned = []
above = np.zeros((H, W), np.float32)
for m in reversed(masks):
    owned.append(np.clip(m - above, 0, 1))
    above = np.maximum(above, m)
owned = owned[::-1]
union = above

# the paper's own grain, from a plain patch of table (mirror-tiled so it has no seams)
gp = L[2000 - oy:2400 - oy, 1300 - ox:1700 - ox]
gp = (gp - ndimage.uniform_filter(gp, 9)) / 255.0
gp = np.concatenate([gp, gp[:, ::-1]], 1); gp = np.concatenate([gp, gp[::-1]], 0)
grain = np.tile(gp, (H // gp.shape[0] + 1, W // gp.shape[1] + 1))[:H, :W]
table_tone = np.clip(np.median(v[union < 0.05]), 0, 1)

def tone(x):
    return dark + (white - dark) * x[..., None]

sc = lambda a: round(a * SCALE, 2)
def save(name, rgb, alpha):
    ys, xs = np.where(alpha > 0.02)
    x0, x1, y0, y1 = max(xs.min() - 3, 0), min(xs.max() + 4, W), max(ys.min() - 3, 0), min(ys.max() + 4, H)
    rgba = np.dstack([rgb[y0:y1, x0:x1], alpha[y0:y1, x0:x1] * 255]).clip(0, 255).astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA')
    im = im.resize((max(1, round(im.width * SCALE)), max(1, round(im.height * SCALE))), Image.LANCZOS)
    try:
        im.save(os.path.join(OUT, name + '.webp'), quality=84, method=6)
    except ValueError:
        im.save(os.path.join(OUT, name + '.webp'), quality=84, method=4)
    return [sc(x0), sc(y0), im.width, im.height]

manifest = {'width': sc(W), 'height': sc(H), 'pieces': []}
for i, ((pid, pts), m, own) in enumerate(zip(PIECES, masks, owned)):
    # where this piece is covered by a piece above, invent its paper from its own visible paper
    vis = (own > 0.5).astype(np.float32) * m
    num = ndimage.gaussian_filter(v * vis, 24)
    den = ndimage.gaussian_filter(vis, 24)
    fill = np.where(den > 1e-3, num / np.maximum(den, 1e-3), table_tone)
    fill = np.clip(np.maximum(fill, 0.75) + grain * 0.6, 0, 1)  # covered parts read as plain paper
    k = np.clip(own / np.maximum(m, 1e-3), 0, 1)
    val = v * k + fill * (1 - k)
    box = save('piece-%02d' % i, tone(val), m)
    cx = np.mean([p[0] for p in pts]) - ox
    cy = np.mean([p[1] for p in pts]) - oy
    manifest['pieces'].append({'id': pid, 'src': 'piece-%02d.webp' % i, 'box': box, 'pivot': [sc(cx), sc(cy)]})

# the table under everything: plain paper tone + its grain where the pieces were
under = ndimage.gaussian_filter(union, 6)
# plain table where the pieces were: its typical tone (a touch below the median, since the
# table near the pieces is shadowed and smudged) plus its own grain
tbl = np.percentile(v[union < 0.05], 35)
bg = np.clip(tbl + grain * 0.8, 0, 1)
ground = v * (1 - under) + bg * under
manifest['ground'] = save('ground', tone(ground), np.ones((H, W), np.float32))
manifest['ground_src'] = 'ground.webp'
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)

# debug: each piece tinted
dbg = np.dstack([v * 255] * 3) * 0.7
rng = np.random.default_rng(3)
for own in owned:
    c = rng.integers(60, 255, 3)
    dbg = dbg * (1 - own[..., None] * 0.45) + c * own[..., None] * 0.45
Image.fromarray(dbg.clip(0, 255).astype(np.uint8)).resize((W // 3, H // 3)).save('torn/debug.jpg', quality=85)
Image.fromarray(tone(ground).clip(0, 255).astype(np.uint8)).resize((W // 3, H // 3)).save('torn/debug_ground.jpg', quality=85)
print(manifest['width'], manifest['height'], len(manifest['pieces']))
