# even out the photo's lighting and make it clean charcoal-on-paper, then export for the web
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage
OUT = sys.argv[1]
os.makedirs(OUT, exist_ok=True)
im = np.asarray(Image.open('car/rect_full.jpg').convert('L')).astype(np.float32)
# the paper's brightness everywhere (the brightest nearby pixels, smoothed) -> divide it out
paper = ndimage.gaussian_filter(ndimage.maximum_filter(im[::4, ::4], 15), 20)
paper = np.array(Image.fromarray(paper).resize(im.shape[::-1], Image.BILINEAR))
flat = np.clip(im / np.maximum(paper, 1), 0, 1.2)
# levels: paper -> warm off-white, darkest charcoal -> near black
lo, hi = np.percentile(flat, 0.6), np.percentile(flat, 92)
v = np.clip((flat - lo) / (hi - lo), 0, 1)
v = v ** 1.08
white = np.array([238, 234, 226], np.float32)
black = np.array([28, 27, 26], np.float32)
rgb = black + (white - black) * v[..., None]
o = Image.fromarray(rgb.clip(0, 255).astype(np.uint8))
TARGET = 3600
o = o.resize((TARGET, round(o.height * TARGET / o.width)), Image.LANCZOS)
o.save(os.path.join(OUT, 'street.webp'), quality=80, method=4)
o.resize((o.width // 3, o.height // 3)).save('car/prep_preview.jpg', quality=85)
print(o.size, os.path.getsize(os.path.join(OUT, 'street.webp')) // 1024, 'KB')
