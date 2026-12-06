# Cut two small textures for the 3D cube sculpture from the photos:
#   black.webp — the brushy black paint on the cube (a flat patch of its top face)
#   foam.webp  — the white foam board's faint grain (the column's front face)
# Each is used once per face (not tiled), so there are no repeat seams.
# Run from a folder with png/IMG_4866_full.jpg and png/IMG_1553_full.jpg (the HEICs converted).
import sys, os
import numpy as np
from PIL import Image
from scipy import ndimage

OUT = sys.argv[1] if len(sys.argv) > 1 else '.'
os.makedirs(OUT, exist_ok=True)

# black: the cube's top face in IMG_4866, where the brush strokes catch the light
im = Image.open('png/IMG_4866_full.jpg')
s = im.width / 450
x0, y0, k = 140 * s, 130 * s, 130 * s / 400
patch = im.crop((int(x0 + 150 * k), int(y0 + 60 * k), int(x0 + 350 * k), int(y0 + 230 * k))).convert('L')
a = np.asarray(patch.resize((512, 512), Image.LANCZOS)).astype(np.float32)
detail = a - ndimage.gaussian_filter(a, 30)   # keep the strokes, drop the lighting
v = np.clip(24 + detail * 1.5, 12, 110)
Image.fromarray(np.dstack([v, v, v * 0.98]).astype(np.uint8)).save(os.path.join(OUT, 'black.webp'), quality=80)

# foam: the column's front face in IMG_1553 (flat, no edges)
im2 = Image.open('png/IMG_1553_full.jpg')
s2 = im2.width / 450
bx, by, f = 150 * s2, 380 * s2, 0.5 * s2
patch = im2.crop((int(bx + 145 * f), int(by + 105 * f), int(bx + 200 * f), int(by + 200 * f))).convert('L')
a = np.asarray(patch.resize((128, 256), Image.LANCZOS)).astype(np.float32)
detail = a - ndimage.gaussian_filter(a, 12)
v = np.clip(240 + detail * 1.4, 215, 252)
Image.fromarray(np.dstack([v, v * 0.995, v * 0.98]).astype(np.uint8)).save(os.path.join(OUT, 'foam.webp'), quality=82)
print('ok')
