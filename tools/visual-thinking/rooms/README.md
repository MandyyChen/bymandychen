Cuts the rooms diorama photo (Drive: IMG_2717.HEIC, the straight-down shot on the carpet)
into the layers in `public/visual-thinking/assets/rooms/`. Run from a folder containing
png/IMG_2717_full.jpg (and png/IMG_2718_full.jpg + rooms/rect_full.png for the texture):

    python rooms2/rect.py                # -> rooms2/rect_full.png (flattened board)
    python rooms2/seg.py rooms2/layers   # -> rooms2/layers/*.webp + manifest.json (+ rooms2/debug.jpg)
    python rooms/gouache.py              # -> gouache.webp, brush texture for the stick figure

seg.py paints out the blue strip, and traces the room outlines, window ("sky") areas, and
(in its debug overlay) the floors the figure stands on; the same floors live in
src/visual-thinking/pieces/rooms/index.ts. Requires Pillow, pillow-heif, numpy, scipy, scikit-image.
