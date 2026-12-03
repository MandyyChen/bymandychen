# flatten the diorama board from the straight-down carpet photo (IMG_2717)
import numpy as np
from PIL import Image, ImageDraw
from skimage.transform import ProjectiveTransform, warp
im = np.asarray(Image.open('png/IMG_2717_full.jpg')).astype(np.float32) / 255
W, pad = 2250, 140
H = round(W / 0.603)   # the board's proportions (measured on the earlier, flatter photo)
src = np.array([[822, 1063], [2713, 962], [3021, 4514], [724, 4657]], float)
dst = np.array([[pad, pad], [W + pad, pad], [W + pad, H + pad], [pad, H + pad]], float)
t = ProjectiveTransform.from_estimate(dst, src)
out = warp(im, t, output_shape=(H + 2 * pad, W + 2 * pad), order=3)
o = Image.fromarray((out * 255).clip(0, 255).astype(np.uint8))
o.save('rooms2/rect_full.png')
v = o.resize((o.width // 4, o.height // 4)); d = ImageDraw.Draw(v)
for X in range(0, o.width, 100):
    x = X / 4; d.line([(x, 0), (x, v.height)], fill=(255, 0, 0) if X % 500 == 0 else (255, 190, 190))
    if X % 500 == 0: d.text((x + 2, 2), str(X), fill=(255, 0, 0))
for Y in range(0, o.height, 100):
    y = Y / 4; d.line([(0, y), (v.width, y)], fill=(255, 0, 0) if Y % 500 == 0 else (255, 190, 190))
    if Y % 500 == 0: d.text((2, y + 2), str(Y), fill=(255, 0, 0))
v.save('rooms2/grid.jpg', quality=88)
print(o.size, v.size)
