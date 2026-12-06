"""Stand the cut collage upright: a quarter turn counter-clockwise, so the frame (the
screen) sits on top, the long strip (the keyboard) below it and the loose piece (the mouse)
beside it. Rewrites the layers and manifest.json made by seg.py, in place.

    python torn/upright.py <layers folder>
"""
import json, os, sys
from PIL import Image

D = sys.argv[1]
m = json.load(open(os.path.join(D, 'manifest.json')))
W = m['width']

def box(b):
    x, y, w, h = b
    return [y, W - x - w, h, w]

def turn(src):
    p = os.path.join(D, src)
    Image.open(p).transpose(Image.Transpose.ROTATE_90).save(p, quality=88, method=4)

turn(m['ground_src'])
m['ground'] = box(m['ground'])
for pc in m['pieces']:
    turn(pc['src'])
    pc['box'] = box(pc['box'])
    px, py = pc['pivot']
    pc['pivot'] = [py, W - px]
m['width'], m['height'] = m['height'], W
json.dump(m, open(os.path.join(D, 'manifest.json'), 'w'), indent=1)
print(m['width'], m['height'])
