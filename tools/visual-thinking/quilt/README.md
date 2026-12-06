The quilt drawing: hover and the pencil patches become real quilt fabric.

    python fetch_met.py met                       # public-domain Met quilt photos (see SOURCES.md)
    python prep.py <drawing> met ../../../public/visual-thinking/assets/quilt

`<drawing>` is currently a 1123x1368 screenshot of the drawing; when a straight-on photo of
the original turns up, re-run prep.py on it (flatten it first if it's at an angle). prep.py
finds the drawn patches (strokes via a black-top-hat, seeds between them and in the shaded
patches, a watershed to fill the rest) and writes the label map the piece looks patches up in.
