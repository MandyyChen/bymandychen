"""Cut the flattened rooms diorama (rooms2/rect_full.png, from IMG_2717) into layers.

Coordinates are pixels of rect_full.png (2530x4011; board ~140..2390 x 140..3870).
The blue strip leaning off the bathroom is painted out with the white board.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

OUT = sys.argv[1] if len(sys.argv) > 1 else 'rooms2/layers'
os.makedirs(OUT, exist_ok=True)
img = Image.open('rooms2/rect_full.png').convert('RGB')
W, H = img.size
A = np.asarray(img).astype(np.float32)

def poly(pts, blur=0.0):
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    if blur:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32) / 255

def ellipse(cx, cy, rx, ry, blur=0.0):
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).ellipse([cx - rx, cy - ry, cx + rx, cy + ry], fill=255)
    if blur:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32) / 255

# ---------------------------------------------------------------- paint out the blue strip
STRIP = [(735, 1610), (1426, 1612), (1428, 1722), (735, 1722)]  # down past its shadow
strip = poly(STRIP, 2.0)
# the board just above and below the strip, blended down the gap, plus the board's own grain
above = A[1560:1600, 735:1430].mean(0)
below = A[1735:1775, 735:1430].mean(0)
fill = A.copy()
ys = np.arange(1600, 1735)
for i, y in enumerate(ys):
    k = i / (len(ys) - 1)
    fill[y, 735:1430] = above * (1 - k) + below * k
grain = A[1430:1575, 735:1430] - ndimage.uniform_filter(A[1430:1575, 735:1430], (9, 9, 1))
fill[1600:1735, 735:1430] += grain[: 1735 - 1600]
A = A * (1 - strip[..., None]) + fill * strip[..., None]
img = Image.fromarray(A.clip(0, 255).astype(np.uint8))

BOARD = [(148, 178), (700, 172), (1300, 176), (2000, 170), (2384, 178), (2384, 3864), (148, 3866)]
ROOMS = {
    'red': dict(
        outline=[(172, 276), (240, 250), (1200, 136), (1256, 224), (1284, 416), (1256, 450), (1264, 1350),
                 (360, 1326), (320, 1140), (300, 280)],
        sky=[('poly', [(580, 616), (1070, 616), (1070, 910), (580, 910)])]),
    'blue': dict(
        outline=[(1423, 1300), (2043, 1295), (2110, 1107), (2130, 1113), (2143, 1830), (2087, 1967),
                 (1428, 1963), (1400, 1820), (1423, 1808)],
        sky=[('ellipse', (1717, 1503, 120, 118))]),
    'outside': dict(
        outline=[(456, 2060), (1172, 2056), (1252, 2080), (1256, 2730), (1280, 2744), (1276, 2800),
                 (436, 2770), (430, 2710), (456, 2700)],
        sky=[('poly', [(460, 2064), (1164, 2064), (1164, 2716), (460, 2716)])]),
    'yellow': dict(
        outline=[(1032, 3100), (1124, 3072), (2110, 3060), (2244, 3086), (2250, 3126), (2136, 3132),
                 (2130, 3700), (1216, 3706), (1070, 3760), (1044, 3750)],
        # only the blue glass, not the curtain and wall around it
        sky=[('glass', [(1250, 3160), (1800, 3160), (1800, 3440), (1250, 3440)])]),
}

def save(name, rgb, alpha):
    ys, xs = np.where(alpha > 0.01)
    x0, x1, y0, y1 = max(xs.min() - 2, 0), min(xs.max() + 3, W), max(ys.min() - 2, 0), min(ys.max() + 3, H)
    rgba = np.dstack([rgb[y0:y1, x0:x1], alpha[y0:y1, x0:x1] * 255]).clip(0, 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, name + '.webp'), quality=90, method=4)
    return [int(x0), int(y0), int(x1 - x0), int(y1 - y0)]

def save_mask(name, mask, box):
    x, y, w, h = box
    m = (mask[y:y + h, x:x + w] * 255).clip(0, 255).astype(np.uint8)
    rgba = np.dstack([np.full_like(m, 255)] * 3 + [m])
    Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, name + '.webp'), quality=80, method=4)

board = poly(BOARD, 1.0)
# the top of the sheet is a torn edge against grey carpet: keep the paper, not the carpet
lum = ndimage.gaussian_filter(A @ np.array([0.299, 0.587, 0.114], np.float32), 1.2)
paper = np.clip((lum - 165) / 30, 0, 1)
band = np.zeros((H, W), np.float32)
band[:280] = 1
band = ndimage.gaussian_filter(band, 6)
board = board * (1 - band + band * paper)
manifest = {'width': W, 'height': H,
            'board': [min(p[0] for p in BOARD), min(p[1] for p in BOARD), max(p[0] for p in BOARD), max(p[1] for p in BOARD)],
            'rooms': [], 'wire': []}
room_any = np.zeros((H, W), np.float32)
for rid, r in ROOMS.items():
    a = poly(r['outline'], 0.8)
    room_any = np.maximum(room_any, a)
    box = save('room-' + rid, A, a)
    sky = np.zeros((H, W), np.float32)
    for kind, g in r['sky']:
        if kind == 'poly':
            m = poly(g, 1.5)
        elif kind == 'glass':
            b_r = ndimage.gaussian_filter(A[..., 2] - A[..., 0], 2.0)
            m = poly(g, 1.5) * np.clip((b_r - 24) / 26, 0, 1)
        else:
            m = ellipse(*g, blur=1.5)
        sky = np.maximum(sky, m)
    save_mask('sky-' + rid, sky * a, box)
    manifest['rooms'].append({'id': rid, 'box': box, 'src': 'room-' + rid + '.webp', 'sky': 'sky-' + rid + '.webp', 'wire': 0})
manifest['ground'] = save('ground', A, np.maximum(board, room_any))
manifest['ground_src'] = 'ground.webp'
json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)

# debug overlay
dbg = A * 0.6
cols = {'red': (255, 0, 0), 'blue': (0, 90, 255), 'outside': (0, 200, 0), 'yellow': (255, 200, 0)}
for r in manifest['rooms']:
    x, y, w, h = r['box']
    a = np.asarray(Image.open(os.path.join(OUT, r['src'])))[..., 3] / 255.0
    s = np.asarray(Image.open(os.path.join(OUT, r['sky'])))[..., 3] / 255.0
    sub = dbg[y:y + h, x:x + w]
    sub[:] = sub * (1 - a[..., None] * 0.35) + np.array(cols[r['id']]) * a[..., None] * 0.35
    sub[:] = sub * (1 - s[..., None] * 0.6) + np.array([255, 0, 255]) * s[..., None] * 0.6
d = Image.fromarray(dbg.clip(0, 255).astype(np.uint8))
dr = ImageDraw.Draw(d)
dr.polygon(BOARD, outline=(0, 255, 255))
# the floors the figure stands on, to check against the picture
FLOORS = [(380, 1240, 1320), (1430, 2130, 1820), (1280, 1460, 1950), (1150, 1295, 2104), (450, 1265, 2722),
          (1080, 2120, 3700), (140, 2390, 3870), (1130, 2240, 3096), (1375, 1530, 2665), (1460, 1745, 2365)]
for x0, x1, y in FLOORS:
    dr.line([(x0, y), (x1, y)], fill=(0, 255, 0), width=8)
d.resize((W // 4, H // 4)).save('rooms2/debug.jpg', quality=85)
print(json.dumps(manifest)[:300])
