Prepares the charcoal portrait (the woman in the veil with four black rectangles,
img1117, photographed sideways) as `public/visual-thinking/assets/portrait/`. Run from a
folder containing orig/img1117_full.jpg (the full-res original):

    python rect.py orig/img1117_full.jpg portrait/rect.jpg   # rotate upright, flatten the sheet -> 2400x2805
    python prep.py portrait/rect.jpg <out folder>            # even the lighting -> portrait.webp + manifest.json

The four black rectangles were measured by hand on gridded close-ups of rect.jpg (the
hair is as dark as the rectangles, so finding them automatically didn't work). Their
corners live in WINDOWS at the top of prep.py, along with which part of the camera
each one shows (`crop`: centre x, centre y, height, as shares of the frame) and how far
behind in time it runs (`lag`, seconds). prep.py writes them into manifest.json.

If webp encoding fails with "encoding error 1", lower `method` to 4 in prep.py.
