Cuts the fruit-pattern painting (Drive: "fruit pattern.HEIC", IMG_3387) into the layers in
`public/visual-thinking/assets/fruit/`: the four-panel board with the fruit painted out
(ground.webp), one webp per fruit, and manifest.json (each fruit's box and colour group).

    python fruit/seg.py png/IMG_3387_full.jpg fruit/layers   # (+ fruit/debug.jpg, fruit/ground_preview.jpg)

Corners of the board and the colour-group rules (hue/brightness per fruit) are in seg.py;
the flattened board is cached next to the script as rect_cache.png.
Requires Pillow, pillow-heif, numpy, scipy, scikit-image.
