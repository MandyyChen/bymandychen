# a brush-texture tile taken from the red room's painted wall: dark and light
# streaks as black / white with alpha, to lay over anything painted in code
import numpy as np
from PIL import Image
from scipy import ndimage
im = np.asarray(Image.open('rooms/rect_full.png').convert('RGB')).astype(np.float32)
lum = im @ np.array([0.299, 0.587, 0.114], np.float32)
patch = lum[500:715, 368:452]  # plain painted wall left of the window
d = ndimage.gaussian_filter(patch, 1.0) - ndimage.gaussian_filter(patch, 12)
d /= d.std() * 3
# mirror it both ways: a mirrored tile always meets itself, so it can't seam
d = np.concatenate([d, d[:, ::-1]], 1)
d = np.concatenate([d, d[::-1]], 0)
T = 320
d = np.array(Image.fromarray(d).resize((T, int(T * d.shape[0] / d.shape[1]))))
a = np.clip(np.abs(d) * 0.42, 0, 0.45)
rgb = np.where(d[..., None] < 0, 0, 255).astype(np.float32) * np.ones(3)
out = np.dstack([rgb, a * 255]).astype(np.uint8)
Image.fromarray(out, 'RGBA').save('rooms/layers/gouache.webp', quality=85)
prev = Image.new('RGB', (out.shape[1] * 2, out.shape[0]), (238, 75, 134))
o = Image.fromarray(out, 'RGBA'); prev.paste(o, (0, 0), o); prev.paste(o, (out.shape[1], 0), o); prev.save('rooms/gouache_prev.jpg')
print(out.shape)
