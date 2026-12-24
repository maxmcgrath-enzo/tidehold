# Painted sheets (walk, blow and maybe wait, 4x2 cells on flat magenta) become one motion sheet for the game, 8 cells for each row:
# uv run --with pillow --with numpy python scripts/motion-sheet.py walk.png,blow.png public/art/army.webp <cell> public/art/<kind>Motion.webp
# The first frame of the blow is painted in the pose of the still picture, so it gives the size and the place.
import sys
import numpy as np
from PIL import Image

# A still picture is 256 wide here. The cell has more room for a weapon: 24 below it, 40 above it and 32 on each side.
STILL, CELL, BELOW = 256, 320, 24


def frames(path):
    a = np.array(Image.open(path).convert('RGB').resize((1536, 1024))).astype(float)
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    magenta = np.where(np.abs(r - b) < 70, np.clip((np.minimum(r, b) - g) / 255, 0, 1), 0)
    alpha = np.clip(1 - (magenta - 0.12) / 0.6, 0, 1)[..., None]
    color = np.where(alpha > 0.02, (a - np.array([255, 0, 255.0]) * (1 - alpha)) / np.maximum(alpha, 0.02), 0)
    # The background colors the edges and the fur a little. Take that magenta away.
    spill = np.clip(np.minimum(color[..., 0], color[..., 2]) - color[..., 1], 0, None)
    color[..., 0] -= spill
    color[..., 2] -= spill
    out = np.dstack([np.clip(color, 0, 255), alpha * 255]).astype('uint8')
    return [Image.fromarray(out[i // 4 * 512 : i // 4 * 512 + 512, i % 4 * 384 : i % 4 * 384 + 384]) for i in range(8)]


def box(image):
    solid = np.array(image)[..., 3] > 60
    ys, xs = np.where(solid.any(1))[0], np.where(solid.any(0))[0]
    return xs[0], ys[0], xs[-1] + 1, ys[-1] + 1


painted, sheet, cell, target = sys.argv[1:5]
painted = painted.split(',')
# Optional: the scale of each row, when a raised weapon in the still picture makes its height useless. 0 is automatic.
given = [float(x) for x in sys.argv[5:]]
cell = int(cell)
still = Image.open(sheet).convert('RGBA').crop((cell % 3 * 512, cell // 3 * 512, cell % 3 * 512 + 512, cell // 3 * 512 + 512))
sx0, sy0, sx1, sy1 = box(still)
out = Image.new('RGBA', (CELL * 8, CELL * len(painted)))
for row, pictures in enumerate(map(frames, painted)):
    boxes = [box(p) for p in pictures]
    edge = [i + 1 for i, (x0, y0, x1, y1) in enumerate(boxes) if x0 < 2 or y0 < 2 or x1 > 382 or y1 > 510]
    if edge:
        print('row', row + 1, 'CUT at the cell edge, frames', edge)
    # The middle height of all steps is the height of a walker, and one frame is that of the still picture for the blow.
    height = np.median([y1 - y0 for _, y0, _, y1 in boxes]) if row != 1 else boxes[0][3] - boxes[0][1]
    x0, x1 = min(b[0] for b in boxes), max(b[2] for b in boxes)
    y0, foot = min(b[1] for b in boxes), int(np.median([b[3] for b in boxes]))
    scale = given[row] if given and given[row] else (sy1 - sy0) / 2 / height
    first = boxes[0]
    left = (CELL - STILL) / 2 + (sx0 + sx1) / 4 - (first[0] + first[2]) / 2 * scale
    left = min(max(left, 2 - x0 * scale), CELL - 2 - x1 * scale)
    top = CELL - BELOW - STILL + sy1 / 2 - foot * scale
    if top + y0 * scale < 2 or top + max(b[3] for b in boxes) * scale > CELL - 2 or (x1 - x0) * scale > CELL - 4:
        print('row', row + 1, 'DOES NOT FIT')
    print('row', row + 1, 'scale', round(scale, 3), 'width', round((x1 - x0) * scale), 'top', round(top + y0 * scale), 'feet', [int(b[3]) - foot for b in boxes])
    for i, p in enumerate(pictures):
        small = p.convert('RGBa').resize((round(384 * scale), round(512 * scale)), Image.LANCZOS).convert('RGBA')
        tile = Image.new('RGBA', (CELL, CELL))
        tile.paste(small, (round(left), round(top)))
        out.paste(tile, (i * CELL, row * CELL))
out.save(target, quality=93, method=6)
