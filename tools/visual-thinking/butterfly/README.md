Cuts the butterfly collage (Drive: "butterfly left collage.HEIC" — the left of the two
works in the photo) into the layers in `public/visual-thinking/assets/butterfly/`.
Run from a folder containing png/IMG_1830_full.jpg (the HEIC converted, upright):

    python butterfly/rect.py                  # -> butterfly/rect_full.png (the sheet, flattened)
    python butterfly/seg.py butterfly/layers  # -> ground.webp, butterfly-*.webp, manifest.json (+ debug jpgs)

seg.py traces the black butterfly (by hand where it overlaps the black square), lifts the
meadow butterfly out of the square's hole, regrows meadow where the black one sat and
fills the hole with black paper. Requires Pillow, pillow-heif, numpy, scipy, scikit-image.
