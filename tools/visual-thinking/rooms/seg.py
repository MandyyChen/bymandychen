"""Cut the flattened rooms diorama (rect_full.png) into layers.

Coordinates are pixels of rect_full.png (2140x3390; board ~105..2005 x 120..3265).
Polygons below were traced on a 1/3-scale grid, hence the *3.
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

OUT = sys.argv[1] if len(sys.argv) > 1 else 'rooms/layers'
os.makedirs(OUT, exist_ok=True)
img = Image.open('rooms/rect_full.png').convert('RGB')
W, H = img.size
A = np.asarray(img).astype(np.float32)
lum = A @ np.array([0.299, 0.587, 0.114], np.float32)

x3 = lambda pts: [(int(x * 3), int(y * 3)) for x, y in pts]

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

BOARD = x3([(41, 48), (200, 44), (360, 45), (520, 50), (650, 46), (664, 50), (665, 1085), (41, 1086)])
ROOMS = {
    'red': dict(
        outline=x3([(28, 45), (95, 28), (335, 18), (362, 30), (366, 110), (352, 115), (356, 368),
                    (120, 368), (100, 345), (62, 310), (58, 60)]),
        sky=[('poly', x3([(165, 153), (301, 154), (300, 243), (166, 242)]))]),
    'blue': dict(
        outline=x3([(396, 350), (598, 350), (606, 315), (614, 311), (621, 546), (391, 546), (392, 529)]),
        sky=[('ellipse', (487 * 3, 421 * 3, 37 * 3, 36 * 3))]),
    'outside': dict(
        outline=x3([(130, 566), (332, 566), (341, 575), (345, 778), (360, 778), (360, 801), (104, 799), (128, 774)]),
        sky=[('poly', x3([(134, 569), (328, 569), (328, 776), (134, 776)]))]),
    'yellow': dict(
        outline=x3([(289, 878), (331, 861), (641, 868), (649, 916), (612, 919), (612, 1062), (336, 1063),
                    (300, 1073), (287, 1062)]),
        # only the blue glass, not the curtain and wall around it
        sky=[('glass', x3([(338, 908), (552, 908), (552, 996), (338, 996)]))]),
}
# the wire, from where it enters at the top to the yellow room
WIRE = x3([(100, 32), (90, 60), (95, 130), (112, 250), (118, 300), (122, 350), (130, 400), (160, 450),
           (180, 480), (185, 520), (178, 560), (150, 610), (128, 650), (120, 700), (125, 790), (150, 830),
           (205, 858), (250, 862), (300, 870)])

# snap each wire point to the darkest pixel nearby, so the glow sits on the real wire
dark = ndimage.gaussian_filter(lum, 1.0)
snapped = []
for x, y in WIRE:
    r = 22
    win = dark[max(0, y - r):y + r, max(0, x - r):x + r]
    iy, ix = np.unravel_index(np.argmin(win), win.shape)
    snapped.append((int(max(0, x - r) + ix), int(max(0, y - r) + iy)))

def save(name, rgb, alpha, scale=1.0):
    ys, xs = np.where(alpha > 0.01)
    x0, x1, y0, y1 = max(xs.min() - 2, 0), min(xs.max() + 3, W), max(ys.min() - 2, 0), min(ys.max() + 3, H)
    rgba = np.dstack([rgb[y0:y1, x0:x1], alpha[y0:y1, x0:x1] * 255]).clip(0, 255).astype(np.uint8)
    im = Image.fromarray(rgba, 'RGBA')
    im.save(os.path.join(OUT, name + '.webp'), quality=88, method=4)
    return [int(x0), int(y0), int(x1 - x0), int(y1 - y0)]

def save_mask(name, mask, box):
    x, y, w, h = box
    m = (mask[y:y + h, x:x + w] * 255).clip(0, 255).astype(np.uint8)
    rgba = np.dstack([np.full_like(m, 255)] * 3 + [m])
    Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, name + '.webp'), quality=80, method=4)

board = poly(BOARD, 1.0)
manifest = {'width': W, 'height': H, 'board': [min(p[0] for p in BOARD), min(p[1] for p in BOARD),
                                               max(p[0] for p in BOARD), max(p[1] for p in BOARD)],
            'rooms': [], 'wire': snapped}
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
    # where the wire passes closest to this room's middle
    cx, cy = box[0] + box[2] / 2, box[1] + box[3] / 2
    near = int(np.argmin([(px - cx) ** 2 + (py - cy) ** 2 for px, py in snapped]))
    manifest['rooms'].append({'id': rid, 'box': box, 'src': 'room-' + rid + '.webp',
                              'sky': 'sky-' + rid + '.webp', 'wire': near})
ground_alpha = np.maximum(board, room_any)
manifest['ground'] = save('ground', A, ground_alpha)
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
dr.line(snapped, fill=(255, 255, 0), width=6)
dr.polygon(BOARD, outline=(0, 255, 255))
d.resize((W // 3, H // 3)).save('rooms/debug.jpg', quality=85)
print(json.dumps(manifest)[:400])
