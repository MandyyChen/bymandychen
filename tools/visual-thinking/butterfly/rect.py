# flatten the butterfly collage sheet (left work in IMG_1830) to a straight-on rectangle
import numpy as np
from PIL import Image, ImageDraw
from skimage.transform import ProjectiveTransform, warp
im = np.asarray(Image.open('png/IMG_1830_full.jpg')).astype(np.float32) / 255
W, H = 1820, 1760
src = np.array([[186, 1984], [2004, 1994], [1989, 3732], [244, 3739]], float)
dst = np.array([[0, 0], [W, 0], [W, H], [0, H]], float)
t = ProjectiveTransform.from_estimate(dst, src)
out = warp(im, t, output_shape=(H, W), order=3)
o = Image.fromarray((out * 255).clip(0, 255).astype(np.uint8))
o.save('butterfly/rect_full.png')
v = o.resize((W // 2, H // 2)); d = ImageDraw.Draw(v)
for X in range(0, W, 50):
    x = X / 2; d.line([(x, 0), (x, v.height)], fill=(255, 0, 0) if X % 250 == 0 else (255, 190, 190))
    if X % 250 == 0: d.text((x + 2, 2), str(X), fill=(255, 0, 0))
for Y in range(0, H, 50):
    y = Y / 2; d.line([(0, y), (v.width, y)], fill=(255, 0, 0) if Y % 250 == 0 else (255, 190, 190))
    if Y % 250 == 0: d.text((2, y + 2), str(Y), fill=(255, 0, 0))
v.save('butterfly/rgrid.jpg', quality=85)
