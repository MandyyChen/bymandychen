# clean up the three flattened pencil sheets and cut their moving parts
import json, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
PAPER = np.array([238, 234, 226], np.float32)
LEAD = np.array([46, 45, 44], np.float32)

def clean(name, crop=None):
    """even out the photo's light; pencil greys on warm paper"""
    g = np.asarray(Image.open(f'pencil/{name}.png').convert('L')).astype(np.float32)
    if crop:
        g = g[crop[1]:crop[3], crop[0]:crop[2]]
    small = g[::4, ::4]
    paper = ndimage.gaussian_filter(ndimage.maximum_filter(small, 11), 14)
    paper = np.array(Image.fromarray(paper).resize(g.shape[::-1], Image.BILINEAR))
    flat = np.clip(g / np.maximum(paper, 1), 0, 1.2)
    lo, hi = np.percentile(flat, 0.3), np.percentile(flat, 90)
    v = np.clip((flat - lo) / (hi - lo), 0, 1) ** 1.05
    return v  # 0 = darkest lead, 1 = paper

def rgb(v):
    return (LEAD + (PAPER - LEAD) * v[..., None]).clip(0, 255).astype(np.uint8)

def save(img, name, q=82):
    Image.fromarray(img).save(os.path.join(OUT, name), quality=q, method=4)

def save_rgba(v, alpha, name, box):
    """a line layer: flat graphite colour, the darkness carried by alpha (compresses well)"""
    x0, y0, x1, y1 = box
    a = (alpha[y0:y1, x0:x1] * 255).clip(0, 255).astype(np.uint8)
    flat = np.broadcast_to(LEAD.astype(np.uint8), a.shape + (3,))
    im = np.dstack([flat, a])
    Image.fromarray(im, 'RGBA').save(os.path.join(OUT, name), quality=88, method=4)

def poly(shape, pts, blur=0):
    m = Image.new('L', (shape[1], shape[0]), 0)
    ImageDraw.Draw(m).polygon(pts, fill=255)
    if blur:
        m = m.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(m).astype(np.float32) / 255

def unline(v, mask, size=9):
    """paint pencil lines out: fill the masked area from its surroundings only
    (a blur that ignores the masked pixels), then put back a little paper grain"""
    keep = (mask < 0.05).astype(np.float32)
    # from fine to coarse: use the finest blur that has enough kept pixels nearby to trust
    fill = np.full_like(v, float(np.median(v[keep > 0])))
    done = np.zeros_like(v, bool)
    for sig in (size * 0.8, size * 1.6, size * 3.2, size * 6.4):
        num = ndimage.gaussian_filter(v * keep, sig, mode='nearest')
        den = ndimage.gaussian_filter(keep, sig, mode='nearest')
        ok = (den > 0.25) & ~done
        fill[ok] = (num / np.maximum(den, 1e-3))[ok]
        done |= ok
    grain = v - ndimage.uniform_filter(v, 7)
    fill = fill + np.clip(grain * keep, -0.03, 0.03)
    return v * (1 - mask) + fill * mask

man = {}

# ---------------------------------------------------------------- zoetrope
z = clean('zoetrope')
H, W = z.shape
FIGS = [(868, 542, 978, 608), (922, 662, 1034, 752), (932, 816, 1038, 908), (866, 930, 972, 1018)]
lines = np.clip((0.82 - z) / 0.3, 0, 1)  # pencil marks darker than the drum's inner shading
ground = z.copy()
figs = []
for i, (x0, y0, x1, y1) in enumerate(FIGS):
    box = np.zeros_like(z); box[y0:y1, x0:x1] = 1
    box = ndimage.gaussian_filter(box, 2)
    a = lines * box
    save_rgba(z, a, f'figure-{i}.webp', (x0, y0, x1, y1))
    figs.append({'src': f'figure-{i}.webp', 'box': [x0, y0, x1 - x0, y1 - y0]})
    # the drum's inner wall behind the figures is an even light grey: fill with that tone
    hole = ndimage.binary_dilation(a > 0.03, iterations=5)
    m = np.clip(ndimage.gaussian_filter(hole.astype(np.float32), 2.5) * 1.8, 0, 1)
    wall = z[y0:y1, x0:x1][(a[y0:y1, x0:x1] < 0.02)]
    tone = float(np.percentile(wall, 60))
    grain = np.clip(z - ndimage.uniform_filter(z, 7), -0.03, 0.03) * 0.5
    ground = ground * (1 - m) + (tone + grain) * m
save(rgb(ground), 'zoetrope.webp')
BAND = [560, 420, 800, 1150]  # the slits, which scroll as the drum turns
x0, y0, x1, y1 = BAND
save(rgb(z[y0:y1, x0:x1]), 'drum-band.webp', 85)
man['zoetrope'] = {'src': 'zoetrope.webp', 'size': [W, H], 'figures': figs,
                   'band': {'src': 'drum-band.webp', 'box': [x0, y0, x1 - x0, y1 - y0], 'cy': 782, 'r': 388},
                   'drum': [470, 380, 900, 1190]}

# ---------------------------------------------------------------- music
m = clean('music', crop=(0, 75, 1221, 1650))
H, W = m.shape
SHELL = [(225, 480), (320, 340), (460, 290), (620, 285), (770, 315), (910, 390), (995, 525), (1015, 735), (1005, 935),
         (1035, 1050), (1040, 1170), (960, 1240), (820, 1300), (560, 1330), (310, 1290), (220, 1190), (210, 735)]
shell = poly(m.shape, SHELL, 6)
swirl_a = np.clip((0.95 - m) / 0.2, 0, 1) * (1 - shell)
swirl_a = ndimage.gaussian_filter(swirl_a, 0.6)
line = (swirl_a >= 0.12).astype(np.float32)  # drop paper grain, keep the lines
line[:, :24] = 0; line[:, -24:] = 0; line[:24] = 0; line[-24:] = 0  # not the sheet's edges
line = ndimage.gaussian_filter(line, 0.7)
swirl_a = np.clip(1 - m, 0, 1) * line  # alpha that reproduces the line's own grey over the paper
ground = unline(m, np.clip(ndimage.gaussian_filter((swirl_a > 0.02).astype(np.float32), 2.5) * 1.8, 0, 1), 11)
save(rgb(ground), 'music.webp')
ys, xs = np.where(swirl_a > 0.02)
bx = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]
save_rgba(m, swirl_a, 'music-swirls.webp', bx)
man['music'] = {'src': 'music.webp', 'size': [W, H],
                'swirls': {'src': 'music-swirls.webp', 'box': [bx[0], bx[1], bx[2] - bx[0], bx[3] - bx[1]]},
                'mouth': [735, 650], 'mouthR': [205, 275], 'shell': SHELL}

# ---------------------------------------------------------------- ink
k = clean('ink', crop=(0, 0, 1208, 1500))
H, W = k.shape
save(rgb(k), 'ink.webp')
man['ink'] = {'src': 'ink.webp', 'size': [W, H], 'mouth': [910, 500], 'mouthR': [62, 170]}

json.dump(man, open(os.path.join(OUT, 'manifest.json'), 'w'), indent=1)
# preview
prev = Image.new('RGB', (1355 + 1221 + 1208 + 40, 1650), (232, 230, 225))
x = 0
for n in ['zoetrope', 'music', 'ink']:
    s = Image.open(os.path.join(OUT, man[n]['src'])); prev.paste(s, (x, 0)); x += s.width + 20
prev.resize((prev.width // 3, prev.height // 3)).save('pencil/preview.jpg', quality=85)
sw = Image.open(os.path.join(OUT, 'music-swirls.webp')); bg = Image.new('RGB', sw.size, (255, 0, 255)); bg.paste(sw, (0, 0), sw)
bg.resize((sw.width // 3, sw.height // 3)).save('pencil/swirls_prev.jpg')
print(json.dumps({n: man[n]['size'] for n in man}), sum(os.path.getsize(os.path.join(OUT, f)) for f in os.listdir(OUT)) // 1024, 'KB')
