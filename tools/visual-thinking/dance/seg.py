"""Cut the rectified collage into transparent paper layers.

Coordinates are in rect_full.png space (2320x1820; paper sits at 60..2260 x 60..1760).
"""
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

SRC = 'rect_full.png'
OUT = sys.argv[1] if len(sys.argv) > 1 else 'layers'
DEBUG = 'debug_overlay.jpg'
os.makedirs(OUT, exist_ok=True)

img = Image.open(SRC).convert('RGB')
W, H = img.size
A = np.asarray(img).astype(np.float32)
lum = A @ np.array([0.299, 0.587, 0.114], np.float32)

def poly_mask(pts, blur=0):
    m = Image.new('L', (W, H), 0)
    ImageDraw.Draw(m).polygon([tuple(p) for p in pts], fill=255)
    if blur:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32) / 255

def smooth(x, a, b):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)

white = smooth(lum, 95, 165)   # soft paper-white mask with natural edge falloff
dark = 1 - white

# ---------------------------------------------------------------- tape
TAPE = {
    'tape-top': [(698, 0), (1004, 0), (1006, 70), (1770, 70), (1772, 158), (1112, 162), (1010, 156), (700, 152)],
    'tape-bottom': [(835, 1630), (1475, 1640), (1478, 1820), (830, 1820)],
}

# ---------------------------------------------------------------- dancer pieces
# pivot = joint in rect coords; parent = piece it hangs from
PIECES = {
    'torso': dict(parent=None, pivot=(1180, 1060), poly=[
        (925, 655), (1290, 692), (1300, 704), (1245, 784), (1236, 800),
        (1190, 930), (1175, 1000), (1212, 1145), (1262, 1192), (1330, 1205),
        (1330, 1335), (1060, 1345), (905, 1345), (900, 1100), (915, 900), (960, 760)]),
    'head': dict(parent='torso', pivot=(1120, 665), poly=[
        (1000, 640), (995, 470), (1010, 380), (1060, 340), (1180, 320), (1290, 330),
        (1400, 450), (1510, 560), (1560, 680), (1530, 742), (1480, 745), (1400, 768),
        (1300, 704), (1290, 692), (1180, 680), (1060, 660)],
        solid=[(1286, 612), (1505, 625), (1505, 745), (1400, 770), (1300, 706)]),
    'arm-upper': dict(parent='torso', pivot=(955, 640), poly=[
        (858, 452), (1012, 420), (1005, 520), (1004, 600), (1000, 640), (925, 655),
        (880, 640), (840, 580), (838, 500)]),
    'arm-fore': dict(parent='arm-upper', pivot=(935, 440), poly=[
        (900, 158), (1160, 158), (1130, 260), (1040, 330), (1012, 420), (858, 452),
        (870, 360), (920, 260)]),
    'arm-out': dict(parent='torso', pivot=(1255, 795), poly=[
        (1236, 800), (1245, 784), (1300, 704), (1400, 770), (1480, 745), (1590, 742),
        (1640, 960), (1560, 920), (1450, 840), (1300, 815)]),
    'leg-left': dict(parent='torso', pivot=(1110, 1320), poly=[
        (905, 1345), (1060, 1345), (1330, 1335), (1478, 1462), (1478, 1820),
        (700, 1820), (760, 1600), (880, 1500)]),
    'leg-right': dict(parent='torso', pivot=(1400, 1300), poly=[
        (1330, 1205), (1470, 1188), (1660, 1240), (1800, 1258), (1965, 1420),
        (2010, 1820), (1478, 1820), (1478, 1462), (1330, 1335)]),
}

paper = poly_mask([(60, 60), (2262, 60), (2262, 1749), (60, 1749)], 0.7)
# the bottom-left corner of the real sheet hangs a little past the quad
paper = np.maximum(paper, poly_mask([(52, 1600), (62, 1600), (62, 1752), (52, 1752)]) * (lum < 120))

tape_all = np.zeros((H, W), np.float32)
for pts in TAPE.values():
    tape_all = np.maximum(tape_all, poly_mask(pts, 1))

# under the tape the paper reads washed-out; push it back to black/white paper
under = A.copy()
lt = ndimage.gaussian_filter(lum, 6)
t = smooth(lt, 204, 216) * poly_mask(TAPE['tape-top']) + smooth(lt, 184, 198) * poly_mask(TAPE['tape-bottom'])
blackish = np.array([24, 24, 26], np.float32)
whiteish = np.array([232, 230, 224], np.float32)
noise = (lum - ndimage.uniform_filter(lum, 9))[..., None] * 0.25
detaped = (blackish * (1 - t[..., None]) + whiteish * t[..., None]) + noise
base = A * (1 - tape_all[..., None]) + detaped * tape_all[..., None]
base_lum = base @ np.array([0.299, 0.587, 0.114], np.float32)
base_white = smooth(base_lum, 95, 165)

manifest = {'width': W, 'height': H, 'paper': [60, 60, 2262, 1749], 'pieces': [], 'tape': []}

def save_rgba(name, rgb, alpha):
    ys, xs = np.where(alpha > 0.01)
    x0, x1, y0, y1 = xs.min(), xs.max() + 1, ys.min(), ys.max() + 1
    x0, y0 = max(x0 - 2, 0), max(y0 - 2, 0)
    x1, y1 = min(x1 + 2, W), min(y1 + 2, H)
    rgba = np.dstack([rgb[y0:y1, x0:x1], alpha[y0:y1, x0:x1] * 255]).clip(0, 255).astype(np.uint8)
    Image.fromarray(rgba, 'RGBA').save(os.path.join(OUT, name + '.webp'), quality=88, method=6)
    return [int(x0), int(y0), int(x1 - x0), int(y1 - y0)]

hole = np.zeros((H, W), np.float32)
for pid, p in PIECES.items():
    pm = poly_mask(p['poly'], 0.8)
    a = pm * base_white
    if 'solid' in p:
        sm = poly_mask(p['solid'], 0.8)
        a = np.maximum(a, pm * sm * np.clip(dark * 1.4, 0, 1))
    a = a * paper
    box = save_rgba(pid, base, a)
    hole = np.maximum(hole, a)
    manifest['pieces'].append({'id': pid, 'parent': p['parent'], 'pivot': list(p['pivot']), 'box': box,
                               'src': pid + '.webp'})

# ---------------------------------------------------------------- ground (everything else)
# fill the dancer's silhouette with black paper sampled from the left face
hole_d = ndimage.binary_dilation(hole > 0.08, iterations=4)
patch = base[690:910, 140:360]  # plain black paper (left profile)
ph, pw = patch.shape[:2]
tile = np.tile(np.concatenate([patch, patch[:, ::-1]], 1), (H // ph + 2, W // (2 * pw) + 2, 1))
off_y, off_x = 37, 91
filler = tile[off_y:off_y + H, off_x:off_x + W]
soft = ndimage.gaussian_filter(hole_d.astype(np.float32), 1.2)
ground = base * (1 - soft[..., None]) + filler * soft[..., None]

# ---------------------------------------------------------------- the two watching faces
# each is one connected sheet of black paper; beneath it is the white backing sheet
FACES = {'face-left': dict(seed=(250, 900), pivot=(70, 1560)),
         'face-right': dict(seed=(2150, 700), pivot=(2262, 1190))}
dark_hard = ndimage.gaussian_filter(lum, 1.5) < 110
lab, _ = ndimage.label(dark_hard)
# white backing texture: the cleanest white patch we can find
best = None
for (y0, x0) in [(380, 1840), (300, 1900), (1300, 2100), (1450, 2150), (900, 450), (1100, 520), (1500, 1100)]:
    pt = base[y0:y0 + 120, x0:x0 + 120]
    if pt.shape[:2] == (120, 120):
        score = (pt @ np.array([0.299, 0.587, 0.114])).min()
        if best is None or score > best[0]:
            best = (score, pt)
wp = best[1]
ref = np.median(base[(base_white > 0.97) & (paper > 0.5)], axis=0)
wp = wp * (ref / wp.reshape(-1, 3).mean(0))
wtile = np.tile(np.concatenate([wp, wp[:, ::-1]], 1), (H // 120 + 2, W // 240 + 2, 1))[13:13 + H, 7:7 + W]
manifest['faces'] = []
for fid, f in FACES.items():
    comp = lab == lab[f['seed'][1], f['seed'][0]]
    comp = ndimage.binary_dilation(comp, iterations=3)
    a = comp.astype(np.float32) * (1 - base_white) * paper
    a = np.maximum(a, ndimage.gaussian_filter(comp.astype(np.float32), 0.6) * (1 - base_white))
    box = save_rgba(fid, base, a)
    manifest['faces'].append({'id': fid, 'pivot': list(f['pivot']), 'box': box, 'src': fid + '.webp'})
    under = ndimage.gaussian_filter(ndimage.binary_erosion(comp, iterations=2).astype(np.float32), 1.0)
    ground = ground * (1 - under[..., None]) + wtile * under[..., None]

manifest['ground'] = save_rgba('ground', ground, paper)
manifest['ground_src'] = 'ground.webp'

for tid, pts in TAPE.items():
    tm = poly_mask(pts, 1.0)
    # tape is translucent; keep it slightly see-through so the paper reads beneath
    box = save_rgba(tid, A, tm * 0.97)
    manifest['tape'].append({'id': tid, 'box': box, 'src': tid + '.webp'})

json.dump(manifest, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)

# ---------------------------------------------------------------- debug view
cols = [(255, 60, 60), (60, 200, 60), (60, 120, 255), (255, 180, 0), (200, 60, 255), (0, 200, 200), (255, 100, 180)]
dbg = A * 0.55
for i, p in enumerate(manifest['pieces']):
    x, y, w, h = p['box']
    a = np.asarray(Image.open(os.path.join(OUT, p['id'] + '.webp')))[..., 3].astype(np.float32) / 255
    sub = dbg[y:y + h, x:x + w]
    sub[:] = sub * (1 - a[..., None] * 0.6) + np.array(cols[i % len(cols)]) * a[..., None] * 0.6
d = Image.fromarray(dbg.clip(0, 255).astype(np.uint8))
dr = ImageDraw.Draw(d)
for p in manifest['pieces']:
    px, py = p['pivot']
    dr.ellipse([px - 9, py - 9, px + 9, py + 9], outline=(255, 255, 0), width=4)
for pts in TAPE.values():
    dr.polygon(pts, outline=(255, 255, 255))
d.resize((W // 2, H // 2)).save(DEBUG, quality=88)
Image.fromarray(ground.clip(0, 255).astype(np.uint8)).resize((W // 2, H // 2)).save('debug_ground.jpg', quality=85)
print(json.dumps(manifest)[:600])
