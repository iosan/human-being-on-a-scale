"""Cut art/scale_variable.jpeg (magenta background) into moving parts.

    python tools/slice_scale.py

Writes site/assets/scale/: base (column with the bar's anchor and ornament, stands
still), bar_left and bar_right (tilt from the anchor's edge), needle, bolt, pan_left,
pan_right, and scale.json, which says where they go when the beam is level.
The bolt and the top ornament are missing in the sheet; they are taken from
scale_flat_pan.png, which has the same geometry.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art"
OUT = ROOT / "site" / "assets" / "scale"
PIVOT = (1152, 340)
PAN_SHIFT = (12, -188)       # from the sheet to hanging in the beam's hook
HANG = (412, 480)            # where the left pan hangs on the beam
FRONT = (412, 425, 50, 80)   # part of the left beam hook in front of the pan's hook
HINGE = (1085, 1219)         # x of the anchor's edges, where the two arms tilt
ORNAMENT = [(1080, 60), (1224, 60), (1206, 215), (1203, 238), (1190, 250), (1170, 257),
            (1152, 259), (1135, 257), (1115, 250), (1102, 238), (1098, 215)]
BOLT = (1152, 344, 24)


def shape_mask(size, points):
    mask = Image.new("L", size)
    ImageDraw.Draw(mask).polygon(points, fill=255)
    return np.asarray(mask) > 0


def key(img):
    """Magenta to transparency; brass never has more blue than green."""
    rgb = np.asarray(img.convert("RGB")).astype(float)
    magenta = np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]
    alpha = np.clip((1 - magenta / 254 - 0.06) / 0.88, 0, 1)
    solid = np.maximum(alpha, 0.05)[..., None]
    rgb = ((rgb - (1 - alpha[..., None]) * (255, 0, 255)) / solid).clip(0, 255)
    edge = ndimage.minimum_filter(alpha, 13) < 0.98  # JPEG colour bleeds this far
    g = rgb[..., 1]
    rgb[..., 0] = np.where(edge, np.minimum(rgb[..., 0], g * 1.28 + 4), rgb[..., 0])
    rgb[..., 2] = np.where(edge, np.minimum(rgb[..., 2], g * 0.8 + 4), rgb[..., 2])
    return np.dstack([rgb, alpha * 255]).round().astype(np.uint8)


def only(rgba, mask):
    out = rgba.copy()
    out[~mask] = 0
    return Image.fromarray(out)


def main():
    sheet = Image.open(ART / "scale_variable.jpeg")
    size = sheet.size
    rgba = key(sheet)
    labels, n = ndimage.label(rgba[..., 3] > 20, np.ones((3, 3)))
    sizes = np.bincount(labels.ravel())
    big = [i for i in range(1, n + 1) if sizes[i] > 5000]
    if len(big) != 4:
        raise SystemExit(f"expected 4 separate parts, found {len(big)}")
    centre = {i: ndimage.center_of_mass(labels == i) for i in big}
    frame, = [i for i in big if sizes[i] == max(sizes[big])]
    left, needle, right = sorted((i for i in big if i != frame), key=lambda i: centre[i][1])

    # fixed column with the anchor, and the two arms
    yy, xx = np.mgrid[:size[1], :size[0]]
    low = 395                # below it, next to the anchor, the collar begins
    on_arm = np.where((xx > 800) & (xx < 1500), yy < low, yy < 560) & (labels == frame)
    base = only(rgba, (labels == frame) & ~(on_arm & ((xx < HINGE[0]) | (xx > HINGE[1]))))
    bar_left = only(rgba, on_arm & (xx < HINGE[0] + 4))   # reaching a little under the anchor
    bar_right = only(rgba, on_arm & (xx > HINGE[1] - 4))

    # needle, with its hole on the pivot
    piece = only(rgba, labels == needle)
    body = ndimage.binary_fill_holes(labels == needle)
    hole, count = ndimage.label(body & (labels != needle))
    ring = 1 + np.argmax(np.bincount(hole.ravel())[1:])
    hy, hx = ndimage.center_of_mass(hole == ring)
    pointer = Image.new("RGBA", size)
    pointer.paste(piece, (round(PIVOT[0] - hx), round(PIVOT[1] + 3 - hy)))

    # ornament and bolt
    flat = np.asarray(Image.open(ART / "scale_flat_pan.png").convert("RGBA"))
    base.alpha_composite(only(flat, shape_mask(size, ORNAMENT)))
    bolt = only(flat, (xx - BOLT[0]) ** 2 + (yy - BOLT[1]) ** 2 <= BOLT[2] ** 2)

    OUT.mkdir(exist_ok=True)
    parts = {}

    def save(name, image, shift=(0, 0)):
        box = image.getbbox()
        image.crop(box).save(OUT / f"{name}.webp", quality=90, method=4)
        parts[name] = {"x": box[0] + shift[0], "y": box[1] + shift[1]}

    w = size[0]
    save("base", base)
    save("bar_left", bar_left)
    save("bar_right", bar_right)
    save("needle", pointer)
    save("bolt", bolt)
    save("pan_left", only(rgba, labels == left), PAN_SHIFT)
    save("pan_right", only(rgba, labels == right), (-PAN_SHIFT[0], PAN_SHIFT[1]))
    x, y, fw, fh = FRONT
    info = {
        "width": w, "height": size[1], "pivot": PIVOT, "hinge": HINGE, "parts": parts,
        "hang": {"pan_left": HANG, "pan_right": (w - HANG[0], HANG[1])},
        "front": [FRONT, (w - x - fw, y, fw, fh)],
    }
    (OUT / "scale.json").write_text(json.dumps(info, indent=2) + "\n")
    print("done", {k: (OUT / f"{k}.webp").stat().st_size // 1024 for k in parts}, "kB")


if __name__ == "__main__":
    main()
