# flatten the diorama board (IMG_2718) to a straight-on rectangle
import numpy as np
from PIL import Image, ImageDraw
from skimage.transform import ProjectiveTransform, warp
im = np.asarray(Image.open('png/IMG_2718_full.jpg')).astype(np.float32) / 255
W, H, pad = 1900, 3150, 120
src = np.array([[1520, 1520], [3342, 1177], [3478, 4728], [1458, 4540]], float)
dst = np.array([[pad, pad], [W + pad, pad], [W + pad, H + pad], [pad, H + pad]], float)
t = ProjectiveTransform.from_estimate(dst, src)
out = warp(im, t, output_shape=(H + 2 * pad, W + 2 * pad), order=3)
o = Image.fromarray((out * 255).clip(0, 255).astype(np.uint8))
o.save('rooms/rect_full.png')
v = o.resize((o.width // 3, o.height // 3)); d = ImageDraw.Draw(v)
for X in range(0, o.width, 100):
    x = X / 3; d.line([(x, 0), (x, v.height)], fill=(255, 0, 0) if X % 500 == 0 else (255, 180, 180))
    if X % 500 == 0: d.text((x + 2, 2), str(X), fill=(255, 0, 0))
for Y in range(0, o.height, 100):
    y = Y / 3; d.line([(0, y), (v.width, y)], fill=(255, 0, 0) if Y % 500 == 0 else (255, 180, 180))
    if Y % 500 == 0: d.text((2, y + 2), str(Y), fill=(255, 0, 0))
v.save('rooms/grid.jpg', quality=88)
print(o.size, v.size)
