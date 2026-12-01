Cuts the black-and-white collage photo (Drive: IMG_1789.HEIC) into the layers in
`public/visual-thinking/assets/dance/`.

    python rect.py                      # needs png/IMG_1789_full.jpg -> rect_full.png (flattened sheet)
    python seg.py layers                # rect_full.png -> layers/*.webp + manifest.json (+ debug_*.jpg)
    python export.py layers ../../../public/visual-thinking/assets/dance 1.0

Edit the polygons / pivots in seg.py to change how the dancer is cut. Coordinates are
pixels in rect_full.png (paper sits at 60..2262 x 60..1749).
Requires Pillow, pillow-heif, numpy, scipy, scikit-image.
