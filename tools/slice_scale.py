"""Cut the scale's art (magenta background) into moving parts.

    python tools/slice_scale.py

scale_variante_b.jpeg  pole, bar and needle, all seen from the front
scale_variable.jpeg    flat pans with chains, hooks, and the dial
scale_flat_pan.png     bolt

Writes site/assets/scale/: base (pole, stands still), bar and needle (turn around the
pivot), bolt, pan_left and pan_right (hang in the holes at the bar's ends), and
scale.json, which says where they go when the bar is level.
"""
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art"
OUT = ROOT / "site" / "assets" / "scale"
SIZE = (2304, 1728)
REACH = 740                  # from the pivot to where a pan hangs
BOLT = (1152, 344, 24)
DIAL = (562, 760)            # between these heights the column is the pans' sheet's
SEAM = 8                     # over this height one column fades into the other
SHAFT = np.s_[780:1020, 1105:1200]  # plain column in both, to match the colours

# The left pan hangs on a link: the curl of the pan's own hook, continued by the
# hook that was on the old bar. The right side is its mirror image.
CURL = np.s_[640:715, 370:430]
OLD_HOOK = np.s_[405:505, 375:455]
CURL_TO_HOOK = (9, -304)     # puts the curl on top of the old hook
CURL_INSIDE = 669            # the curl rests on the bar's hole here
BACK_LIMB = 402              # right of it, the curl passes behind the bar's ring
PAN_TO_HOOK = (12, -188)
HOOK_FRONT = np.s_[425:505, 412:462]  # part of the old hook in front of the pan's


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
    return out


def parts_of(rgba):
    """The separate pieces of a sheet as masks, largest first."""
    labels, n = ndimage.label(rgba[..., 3] > 20, np.ones((3, 3)))
    sizes = np.bincount(labels.ravel())
    return [labels == i for i in sorted(range(1, n + 1), key=lambda i: -sizes[i]) if sizes[i] > 5000]


def holes_of(mask):
    """Centres (x, y) of the holes in a piece, largest first."""
    labels, n = ndimage.label(ndimage.binary_fill_holes(mask) & ~mask)
    sizes = np.bincount(labels.ravel())
    order = sorted(range(1, n + 1), key=lambda i: -sizes[i])
    return [np.array(ndimage.center_of_mass(labels == i))[::-1] for i in order]


def place(rgba, source, target, scale=1.0, turn=0.0):
    """Move `source` to `target`, enlarged and turned (radians, clockwise) around it."""
    src = rgba.astype(float)
    src[..., :3] *= src[..., 3:] / 255  # no dark seams along the edges
    yy, xx = np.mgrid[:SIZE[1], :SIZE[0]]
    dx, dy = (xx - target[0]) / scale, (yy - target[1]) / scale
    x = source[0] + dx * np.cos(turn) + dy * np.sin(turn)
    y = source[1] - dx * np.sin(turn) + dy * np.cos(turn)
    out = np.dstack([ndimage.map_coordinates(src[..., c], (y, x), order=1) for c in range(4)])
    out[..., :3] *= 255 / np.maximum(out[..., 3:], 1)
    return out.clip(0, 255).round().astype(np.uint8)


def stack(*layers):
    out = Image.fromarray(layers[0])
    for layer in layers[1:]:
        out.alpha_composite(Image.fromarray(layer))
    return np.asarray(out)


def make_base(pole, old):
    """The pole, with the dial of the pans' sheet instead of its own."""
    pole, old = pole.astype(float), old.astype(float)
    pole[..., :3] *= old[SHAFT][..., :3].mean((0, 1)) / pole[SHAFT][..., :3].mean((0, 1))
    middle = SIZE[0] // 2
    pole[DIAL[0] - 20:DIAL[0] + SEAM, :middle - 110] = 0  # tips of its own dial
    pole[DIAL[0] - 20:DIAL[0] + SEAM, middle + 110:] = 0
    y = np.arange(SIZE[1])[:, None, None]
    fade = np.minimum((y - DIAL[0]) / SEAM, (DIAL[1] - y) / SEAM).clip(0, 1)
    return (pole * (1 - fade) + old * fade).clip(0, 255).round().astype(np.uint8)


def make_pan(old, pan, hang, hole, ring):
    """A left pan with its link, hanging in the hole at `hang`."""
    link = np.zeros_like(old)
    curl = link.copy()
    curl[CURL] = old[CURL]
    curl = np.roll(curl, CURL_TO_HOOK[::-1], (0, 1))
    link[OLD_HOOK] = old[OLD_HOOK]
    link[:416, 418:] = 0  # the curl brings its own tip
    link = stack(link, curl)

    down = round(hang[1] + hole - (CURL_INSIDE + CURL_TO_HOOK[1]))
    front = np.zeros_like(old)
    front[HOOK_FRONT] = old[HOOK_FRONT]
    whole = stack(link, np.roll(pan, PAN_TO_HOOK[::-1], (0, 1)), front)
    whole = np.roll(whole, down, 0)

    yy, xx = np.mgrid[:SIZE[1], :SIZE[0]]
    distance = np.hypot(xx - hang[0], yy - hang[1])
    behind = (distance > hole) & (distance < ring) & (xx > BACK_LIMB + CURL_TO_HOOK[0]) & (yy > hang[1])
    whole[behind] = 0
    return whole, down


def main():
    sheet = key(Image.open(ART / "scale_variante_b.jpeg"))
    sheet[..., 3] = ((sheet[..., 3].astype(float) - 130) * 255 / 70).clip(0, 255)  # crisp outlines
    pieces = parts_of(sheet)
    pole = pieces[0]
    def top(mask): return np.nonzero(mask.any(1))[0][0]
    def width(mask): return np.ptp(np.nonzero(mask.any(0))[0])
    bar = max(pieces[1:], key=width)
    needle = min((p for p in pieces if p is not bar and p is not pole), key=top)
    pivot = min(holes_of(pole), key=lambda h: h[1]).round()

    # bar: level, with its end holes REACH away from the pivot
    ends = sorted(holes_of(bar), key=lambda h: h[0])
    ends = [ends[0], ends[len(ends) // 2], ends[-1]]
    grow = 2 * REACH / (ends[2][0] - ends[0][0])
    long_bar = place(only(sheet, bar), ends[1], pivot, grow)
    hang = [pivot + (end - ends[1]) * grow for end in (ends[0], ends[2])]
    row = long_bar[round(hang[0][1]), :, 3] > 128
    x = round(hang[0][0])
    hole = np.argmax(row[x:])                  # radius of the hole
    ring = x - np.argmax(row)                  # and of the ring around it

    # needle: pointing straight down
    hub = holes_of(needle)
    ys, xs = np.nonzero(needle)
    tip = np.array((xs[np.argmin(ys)], ys.min()))
    hub = min(hub, key=lambda h: abs(np.hypot(*(h - tip)) - 366))
    turn = np.arctan2(*(tip - hub))            # 0 is down
    pointer = place(only(sheet, needle), hub, pivot, 1, turn)

    # the pans, with what was on the old bar
    old = key(Image.open(ART / "scale_variable.jpeg"))
    old_parts = parts_of(old)
    middle = lambda mask: ndimage.center_of_mass(mask)[1]
    left, right = sorted((p for p in old_parts[1:] if width(p) > 500), key=middle)
    pan_left, down = make_pan(old, only(old, left), hang[0], hole, ring)
    mirror = lambda image: image[:, ::-1]
    far = (SIZE[0] - 1 - hang[1][0], hang[1][1])
    pan_right = mirror(make_pan(mirror(old), mirror(only(old, right)), far, hole, ring)[0])

    flat = np.asarray(Image.open(ART / "scale_flat_pan.png").convert("RGBA"))
    yy, xx = np.mgrid[:SIZE[1], :SIZE[0]]
    bolt = only(flat, np.hypot(xx - BOLT[0], yy - BOLT[1]) <= BOLT[2])
    bolt = place(bolt, BOLT[:2], pivot)

    OUT.mkdir(exist_ok=True)
    for file in OUT.glob("*.webp"):
        file.unlink()
    places = {}
    images = {"base": make_base(only(sheet, pole), only(old, old_parts[0])), "bar": long_bar,
              "needle": pointer, "bolt": bolt, "pan_left": pan_left, "pan_right": pan_right}
    for name, image in images.items():
        image = Image.fromarray(image)
        box = image.getchannel("A").point(lambda a: 255 * (a > 8)).getbbox()
        image.crop(box).save(OUT / f"{name}.webp", quality=90, method=4)
        places[name] = {"x": box[0], "y": box[1]}
    whole = lambda point: [round(float(v)) for v in point]
    info = {"width": SIZE[0], "height": SIZE[1], "pivot": whole(pivot), "parts": places,
            "hang": {"pan_left": whole(hang[0]), "pan_right": whole(hang[1])}}
    (OUT / "scale.json").write_text(json.dumps(info, indent=2) + "\n")
    print("done", {k: (OUT / f"{k}.webp").stat().st_size // 1024 for k in places}, "kB")
    print(f"the pans hang {down} lower than on the old bar; ring {ring}, hole {hole}")


if __name__ == "__main__":
    main()
