The cube sculpture (Drive: four photos of the foam-board piece with the black cube on top,
IMG_4866 / IMG_1553 / ...) is built as a three.js model in
src/visual-thinking/pieces/cube/index.ts. The photos are only used for two small textures:

    python textures.py <out folder>   # -> black.webp (brush strokes on the cube), foam.webp (foam board grain)

Run it from a folder with png/IMG_4866_full.jpg and png/IMG_1553_full.jpg (the HEICs converted
to JPEG). Copy the two files to public/visual-thinking/assets/cube/.

The shapes, sizes and how springy each stacked part is live at the top of index.ts.
