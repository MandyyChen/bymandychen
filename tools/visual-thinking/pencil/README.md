Cuts the three pencil drawings of old art tools (Drive: objects.HEIC — a zoetrope, a
music horn, an ink bottle) into the layers in `public/visual-thinking/assets/pencil/`.
Run from a folder containing png/IMG_1178_full.jpg:

    python pencil/rect.py               # -> pencil/{zoetrope,music,ink}.png (each sheet flattened)
    python pencil/cut.py <out folder>   # -> sheets with even light, the zoetrope's figures cut out
                                        #    (and painted out of the sheet), the drum's slit band,
                                        #    and the music sheet's swirl lines on their own layer

Sheet corners are in rect.py; figure boxes, the slit band, the horn's mouth and the
ink bottle's mouth are in cut.py and end up in manifest.json.
Requires Pillow, pillow-heif, numpy, scipy, scikit-image.
