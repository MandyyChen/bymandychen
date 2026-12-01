import numpy as np
from PIL import Image, ImageDraw
from skimage.transform import ProjectiveTransform, warp
im = np.asarray(Image.open('png/IMG_1789_full.jpg')).astype(np.float32)/255
W,H = 2200,1700
pad = 60  # keep a sliver of wall around for edge detail
src = np.array([[844,710],[4825,866],[4823,3954],[697,3912]],float)
dst = np.array([[pad,pad],[W+pad,pad],[W+pad,H+pad],[pad,H+pad]],float)
t = ProjectiveTransform(); t.estimate(dst, src)
out = warp(im, t, output_shape=(H+2*pad, W+2*pad), order=3)
o = Image.fromarray((out*255).clip(0,255).astype(np.uint8))
o.save('rect_full.png')
v = o.resize(((W+2*pad)//2,(H+2*pad)//2)); d = ImageDraw.Draw(v)
for x in range(0,v.width,50): d.line([(x,0),(x,v.height)],fill=(255,0,0) if x%250==0 else (255,170,170))
for y in range(0,v.height,50): d.line([(0,y),(v.width,y)],fill=(255,0,0) if y%250==0 else (255,170,170))
v.save('rect_grid.jpg', quality=88)
print(o.size)
