# flatten the three pencil sheets from the overhead photo (Drive: objects.HEIC)
import numpy as np, json, sys
from PIL import Image, ImageDraw
from skimage.transform import ProjectiveTransform, warp
im = np.asarray(Image.open('png/IMG_1178_full.jpg').convert('RGB')).astype(np.float32) / 255
K = 0.6  # output scale vs photo px
SHEETS = {
    # TL, TR, BR, BL in photo px; sheets running off the photo use the photo edge
    'zoetrope': [(0, 1466), (2250, 1530), (2268, 4230), (0, 4262)],
    'music':    [(2232, 130), (4284, 62), (4284, 2826), (2265, 2866)],
    'ink':      [(2238, 2884), (4284, 2834), (4284, 5362), (2304, 5460)],
}
out = {}
for name, q in SHEETS.items():
    q = np.array(q, float)
    w = (np.hypot(*(q[1] - q[0])) + np.hypot(*(q[2] - q[3]))) / 2
    h = (np.hypot(*(q[3] - q[0])) + np.hypot(*(q[2] - q[1]))) / 2
    W, H = int(w * K), int(h * K)
    inset = 6
    dst = np.array([[-inset, -inset], [W + inset, -inset], [W + inset, H + inset], [-inset, H + inset]], float)
    t = ProjectiveTransform.from_estimate(dst, q)
    o = warp(im, t, output_shape=(H, W), order=3)
    Image.fromarray((o * 255).clip(0, 255).astype(np.uint8)).save(f'pencil/{name}.png')
    v = Image.open(f'pencil/{name}.png'); v = v.resize((W // 2, H // 2)); d = ImageDraw.Draw(v)
    for X in range(0, W, 50):
        x = X / 2; d.line([(x, 0), (x, v.height)], fill=(255, 0, 0) if X % 250 == 0 else (255, 200, 200))
        if X % 250 == 0: d.text((x + 2, 2), str(X), fill=(255, 0, 0))
    for Y in range(0, H, 50):
        y = Y / 2; d.line([(0, y), (v.width, y)], fill=(255, 0, 0) if Y % 250 == 0 else (255, 200, 200))
        if Y % 250 == 0: d.text((2, y + 2), str(Y), fill=(255, 0, 0))
    v.save(f'pencil/{name}_grid.jpg', quality=85)
    out[name] = [W, H]
print(out)
