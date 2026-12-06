"""Download the public-domain (CC0) Met quilt images the swatches are cut from.

    python fetch_met.py <folder>

Uses The Metropolitan Museum of Art Open Access API; only objects with isPublicDomain true.
"""
import json, os, sys, urllib.request

IDS = [855671, 19724, 701310, 855677, 13878, 13886, 14197, 16295]
out = sys.argv[1]
os.makedirs(out, exist_ok=True)
for i in IDS:
    with urllib.request.urlopen(f'https://collectionapi.metmuseum.org/public/collection/v1/objects/{i}', timeout=30) as r:
        o = json.load(r)
    assert o.get('isPublicDomain'), f'{i} is not public domain'
    urllib.request.urlretrieve(o['primaryImageSmall'], os.path.join(out, f'{i}.jpg'))
    print(i, o['title'])
