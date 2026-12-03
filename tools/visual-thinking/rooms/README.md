Cuts the rooms diorama photo (Drive: IMG_2718.HEIC) into the layers in
`public/visual-thinking/assets/rooms/`. Run from a folder containing png/IMG_2718_full.jpg:

    python rooms/rect.py               # -> rooms/rect_full.png (flattened board)
    python rooms/seg.py rooms/layers   # -> rooms/layers/*.webp + manifest.json (+ rooms/debug.jpg)

Room outlines, window ("sky") areas and the wire path are traced in seg.py on a 1/3-scale grid.
Requires Pillow, pillow-heif, numpy, scipy, scikit-image.
    python rooms/gouache.py            # -> rooms/layers/gouache.webp, brush texture for the stick figure
