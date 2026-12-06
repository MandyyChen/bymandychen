Cuts the torn-paper collage (Drive: "computer", HEIC) into the pieces in
`public/visual-thinking/assets/torn/`. Run from a folder containing torn/half.jpg — the photo
converted to JPEG and downscaled to half size (2142x2856):

    python torn/seg.py <out folder>    # -> ground.webp, piece-NN.webp, manifest.json (+ torn/debug*.jpg)

seg.py evens out the light, and cuts 16 pieces (torn sheets, glued clusters, the frame's four
sides) from hand-traced polygons in half-res photo px, bottom to top. Where a piece is covered
by one above it, its hidden paper is filled in; under all of them the table is plain paper + grain.
Requires Pillow, pillow-heif, numpy, scipy.

Then stand it upright (a quarter turn counter-clockwise: screen on top, keyboard below, mouse beside):

    python torn/upright.py <out folder>
