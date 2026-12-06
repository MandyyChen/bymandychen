# flatten the street charcoal drawing (Drive: "car two", HEIC, shot sideways)
import numpy as np
from PIL import Image, ImageDraw
from skimage.transform import ProjectiveTransform, warp
im = np.asarray(Image.open('car/upright.jpg')).astype(np.float32) / 255  # rotated upright
W = 4400
H = round(W / 1.22)  # the sheet's proportions, from its edges in the photo
inset = 22           # trim the paper's very edge
src = np.array([[885, 427], [5160, 315], [5455, 3994], [741, 4055]], float)
dst = np.array([[-inset, -inset], [W + inset, -inset], [W + inset, H + inset], [-inset, H + inset]], float)
t = ProjectiveTransform.from_estimate(dst, src)
out = warp(im, t, output_shape=(H, W), order=3)
o = Image.fromarray((out * 255).clip(0, 255).astype(np.uint8))
o.save('car/rect_full.jpg', quality=95)
v = o.resize((W // 4, H // 4)); d = ImageDraw.Draw(v)
for X in range(0, W, 100):
    x = X / 4; d.line([(x, 0), (x, v.height)], fill=(255, 0, 0) if X % 500 == 0 else (255, 200, 200))
    if X % 500 == 0: d.text((x + 2, 2), str(X), fill=(255, 0, 0))
for Y in range(0, H, 100):
    y = Y / 4; d.line([(0, y), (v.width, y)], fill=(255, 0, 0) if Y % 500 == 0 else (255, 200, 200))
    if Y % 500 == 0: d.text((2, y + 2), str(Y), fill=(255, 0, 0))
v.save('car/grid.jpg', quality=85)
print(o.size)
