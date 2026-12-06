# flatten the charcoal portrait (Drive: IMG_1117.HEIC, shot sideways on a table)
import sys
import numpy as np
from PIL import Image, ImageDraw
src_path, out_path = sys.argv[1], sys.argv[2]
im = Image.open(src_path).rotate(-90, expand=True)  # upright: her face up
# a quad just inside the paper (the photo crops the sheet's top edge), in full-res px
Q = np.array([[880, 360], [3990, 40], [4300, 3670], [1200, 4000]], float)
W, H = 2400, 2805  # output; ~ the quad's own proportions (1563 x 1827 at half res)
dst = np.array([[0, 0], [W, 0], [W, H], [0, H]], float)
# PIL wants coefficients mapping OUTPUT -> INPUT
A, b = [], []
for (x, y), (u, v) in zip(dst, Q):
    A.append([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.append(u)
    A.append([0, 0, 0, x, y, 1, -v * x, -v * y]); b.append(v)
coef = np.linalg.solve(np.array(A), np.array(b))
out = im.transform((W, H), Image.PERSPECTIVE, tuple(coef), Image.BICUBIC)
out.save(out_path, quality=95)
v = out.copy(); v.thumbnail((800, 800)); s = W / v.width; d = ImageDraw.Draw(v)
for X in range(0, W, 100):
    x = X / s; d.line([(x, 0), (x, v.height)], fill=(255, 0, 0) if X % 500 == 0 else (255, 200, 200))
    if X % 500 == 0: d.text((x + 2, 2), str(X), fill=(255, 0, 0))
for Y in range(0, H, 100):
    y = Y / s; d.line([(0, y), (v.width, y)], fill=(255, 0, 0) if Y % 500 == 0 else (255, 200, 200))
    if Y % 500 == 0: d.text((2, y + 2), str(Y), fill=(255, 0, 0))
v.save(out_path.replace('.jpg', '_grid.jpg'), quality=85)
print(out.size)
