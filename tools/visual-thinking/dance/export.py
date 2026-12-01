import json, os, sys
from PIL import Image
src, dst, S = sys.argv[1], sys.argv[2], float(sys.argv[3])
os.makedirs(dst, exist_ok=True)
m = json.load(open(os.path.join(src, 'manifest.json')))
def sc(v): return round(v * S, 2)
def conv(item):
    x, y, w, h = item['box']
    im = Image.open(os.path.join(src, item['src']))
    W2, H2 = max(1, round(w * S)), max(1, round(h * S))
    im = im.resize((W2, H2), Image.LANCZOS)
    im.save(os.path.join(dst, item['src']), quality=86, method=6)
    item['box'] = [sc(x), sc(y), W2, H2]
for p in m['pieces']:
    conv(p); p['pivot'] = [sc(v) for v in p['pivot']]
for t in m['tape']: conv(t)
for f in m.get('faces', []):
    conv(f); f['pivot'] = [sc(v) for v in f['pivot']]
g = {'box': m['ground'], 'src': m['ground_src']}; conv(g); m['ground'] = g['box']
m['width'], m['height'] = sc(m['width']), sc(m['height'])
m['paper'] = [sc(v) for v in m['paper']]
json.dump(m, open(os.path.join(dst, 'manifest.json'), 'w'), indent=1)
tot = sum(os.path.getsize(os.path.join(dst, f)) for f in os.listdir(dst))
print('total KB', tot // 1024); print(json.dumps(m)[:300])
