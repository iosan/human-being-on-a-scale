"""Cut the green sprite sheets in art/ into transparent, aligned frames.

    python tools/slice_sheets.py

Sheets are 12 x 4 figures on green, each row standing on a thin line.
Frames are numbered 1-48, left to right, top to bottom. SEQUENCES says which
frames form each small action; edit it and run again to change the timing.
Every frame is cut so that the line is at the same height (LINE_Y).
"""
import io
import itertools
import shutil
from pathlib import Path

import numpy as np
from PIL import Image
from scipy import ndimage

ROOT = Path(__file__).resolve().parent.parent
ART = ROOT / "art"
HUMAN = ROOT / "site" / "assets" / "human"
COLS, ROWS = 12, 4
SHEET_W = 2986                     # other sheet sizes are scaled to this
FIRST_X, STEP_X = 186.0, 237.6     # figure centres in a sheet
FRAME_W, FRAME_H, LINE_Y = 280, 360, 280

# The sheets draw the person taller at the start and end than while acting, and
# the feet not always at the same level. Standing feet are moved to SOLE_Y, and
# nobody may be taller than MAX_HEIGHT; the body is shortened, not the head.
SOLE_Y = LINE_Y + 3
MAX_HEIGHT = 238
HEAD = 68                          # height of the head in a frame
STAND = "stand_smaler"             # single picture between all sequences
STAND_W = 1210                     # scaled to this width its head matches the sheets


BALANCE = "human_set_13_out_of_balance"
BALANCE_W = 2545                   # its figures are drawn larger
# where the figures stand, as fractions of the width (they are not evenly spaced)
BALANCE_X = [[107, 232, 362, 487, 620, 757, 903, 1045, 1180, 1337, 1493],
             [107, 255, 385, 509, 628, 750, 877, 1000, 1120, 1244, 1368, 1493]]

# faces.jpeg: position of the point between the eyes, in a 1600 px wide sheet
FACES = {
    "happy": (240, 160), "sad": (612, 163), "angry": (983, 155), "surprised": (1354, 150),
    "scared": (240, 450), "excited": (612, 448), "confused": (983, 455), "tired": (1355, 455),
    "disgusted": (240, 735), "proud": (613, 733), "shy": (983, 738), "bored": (1355, 735),
    "crying": (241, 1000), "sneaky": (613, 1000), "worried": (983, 1000), "calm": (1355, 1005),
}
FACE_ROWS = [(50, 268), (355, 556), (645, 824), (915, 1092)]  # without the captions
FACE_SCALE = 0.222                 # from the 1600 px sheet to a frame


def r(a, b):
    return list(range(a, b + 1))


MIX, DANGLE, SIT, ANGRY, HAPPY, SAD, AFRAID, WONDER, ARGUE = (
    "human_set_04", "human_set_05_dangling", "human_set_06_sit_dowjn_stand_up",
    "human_set_07_angry", "human_set_08_happy", "human_set_09_sad",
    "human_set_10_afraid", "human_set_11_wondering", "human_set_12_arguing")
SLIDE, TRIP = "human_set_14_slide_stumble", "human_set_15_other_stumble"



def hold(frames, n):
    """Show each frame n times, for actions with only a few drawings."""
    return [k for k in frames for _ in range(n)]


def face(name, sheet, frames, times=4):
    """Frames with another face, which moves a little to stay alive."""
    return sheet, [(k, name, tilt) for tilt in (0, 4, 0, -4) for k in frames for _ in range(times)]


# Every sequence begins and ends with the STAND picture, so they join seamlessly.
# sequence: (way in, {action: frames}, way out). Frames are (sheet, numbers).
# The actions repeat until the user chooses something else.
SEQUENCES = {
    "01_stand": (None, {}, None),
    "02_sit": (
        (SIT, r(2, 12)),
        {
            "look_left": (DANGLE, r(1, 16)),
            "lean": (DANGLE, hold(r(17, 21), 2)),
            "look_right": (DANGLE, r(22, 35)),
            "dream": (DANGLE, hold(r(36, 48), 2)),
            "swing_legs": (SIT, r(13, 26)),
            "worry": (SIT, hold(r(27, 30), 3)),
            "smile": face("happy", DANGLE, [2, 46], 3),
            "calm": face("calm", DANGLE, [1], 6),
            "proud": face("proud", DANGLE, [30, 31], 3),
            "shy": face("shy", DANGLE, [18, 19], 3),
            "surprised": face("surprised", DANGLE, [1, 2], 2),
            "sad": face("sad", DANGLE, [47, 48], 3),
        },
        (SIT, r(31, 44)),
    ),
    "03_happy": (
        (HAPPY, r(2, 2)),
        {
            "hand_on_heart": (HAPPY, r(3, 8)),
            "laugh": (HAPPY, hold([9, 10], 2)),
            "clap": (HAPPY, [11, 12, 13, 14, 13, 14]),
            "cheer": (HAPPY, hold([15, 16, 17], 2)),
            "jump": (HAPPY, [18, 19, 19, 20, 21, 21]),
            "thank": (HAPPY, hold(r(22, 27), 2)),
            "open_arms": (HAPPY, r(28, 35)),
            "wave": (HAPPY, [37, 38, 39, 38]),
        },
        (HAPPY, r(40, 44)),
    ),
    "04_sad": (
        (SAD, r(2, 5)),
        {
            "downcast": (SAD, hold(r(6, 9), 2)),
            "heartache": (SAD, hold(r(10, 16), 2)),
            "restless": (SAD, hold(r(17, 20), 2)),
            "withdrawn": (SAD, hold(r(21, 24), 3)),
            "crushed": (SAD, hold(r(25, 27), 4)),
        },
        (SAD, r(28, 38)),
    ),
    "05_angry": (
        (ANGRY, r(2, 3)),
        {
            "cross_arms": (ANGRY, hold(r(4, 6), 2)),
            "shout": (ANGRY, hold(r(7, 8), 3)),
            "point": (ANGRY, hold(r(9, 12), 2)),
            "shake_fist": (ANGRY, hold(r(13, 15), 2)),
            "despair": (ANGRY, hold(r(16, 19), 2)),
            "rage": (ANGRY, hold(r(20, 22), 2)),
            "fight": (ANGRY, hold(r(23, 25), 2)),
            "kick": (ANGRY, r(26, 31)),
            "stomp": (ANGRY, hold(r(32, 34), 2)),
            "glare": (ANGRY, hold(r(35, 39), 3)),
        },
        (ANGRY, r(40, 47)),
    ),
    "06_afraid": (
        (AFRAID, r(2, 6)),
        {"tremble": (AFRAID, r(7, 13))},
        (AFRAID, r(41, 46)),
    ),
    "07_hide": (
        (AFRAID, r(2, 23)),
        {"cower": (AFRAID, r(24, 32))},
        (AFRAID, r(33, 46)),
    ),
    "08_wondering": (
        (WONDER, r(2, 4)),
        {
            "think": (WONDER, hold(r(5, 13), 2)),
            "scratch_head": (WONDER, r(14, 18)),
            "puzzled": (WONDER, hold(r(19, 21), 3)),
            "shrug": (WONDER, hold(r(22, 29), 2)),
            "doubt": (WONDER, hold(r(30, 34), 3)),
        },
        (WONDER, r(35, 43)),
    ),
    "09_arguing": (
        (ARGUE, r(2, 3)),
        {
            "accuse": (ARGUE, hold([4, 5, 10, 11], 2)),
            "explain": (ARGUE, hold([6, 7, 8, 12, 13, 14, 15, 16], 2)),
            "plead": (ARGUE, hold([17, 18], 4)),
            "outburst": (ARGUE, hold([19, 20], 3)),
            "refuse": (ARGUE, hold(r(21, 24), 2)),
            "despair": (ARGUE, hold([25, 26], 4)),
            "dismiss": (ARGUE, hold(r(27, 30), 2)),
            "shrug": (ARGUE, hold(r(31, 33), 3)),
            "defiant": (ARGUE, hold(r(35, 37), 4)),
        },
        (ARGUE, r(38, 43)),
    ),
    "10_protest": (
        None,
        {
            "cross_arms": (MIX, hold(r(25, 27), 4)),
            "argue": (MIX, hold(r(28, 31), 2)),
            "despair": (MIX, hold([32, 33], 4)),
            "kick": (MIX, r(34, 37)),
            "stomp": (MIX, hold([38, 39], 2)),
            "hands_on_hips": (MIX, hold(r(40, 42), 3)),
        },
        (MIX, r(43, 46)),
    ),
    "11_sulk": (
        (MIX, r(2, 11)),
        {"sulk": (MIX, hold([12, 13], 12))},
        (MIX, r(14, 18)),
    ),
    "12_balance": (
        (BALANCE, [2]),
        {"stumble": (BALANCE, [3, 4, 5, 5, 4, 3, 5, 5])},
        (BALANCE, r(6, 19)),
    ),
    "13_faces": (
        None,
        {
            "happy": face("happy", HAPPY, [36]),
            "excited": face("excited", HAPPY, [9, 10], 2),
            "proud": face("proud", ANGRY, [36]),
            "calm": face("calm", HAPPY, [24]),
            "shy": face("shy", SAD, [21]),
            "sneaky": face("sneaky", HAPPY, [25, 26], 2),
            "surprised": face("surprised", HAPPY, [28, 29], 2),
            "confused": face("confused", WONDER, [20]),
            "bored": face("bored", WONDER, [33]),
            "tired": face("tired", SAD, [17, 18], 3),
            "worried": face("worried", SAD, [12]),
            "sad": face("sad", SAD, [8]),
            "crying": face("crying", SAD, [13, 14], 2),
            "angry": face("angry", ANGRY, [35, 37], 2),
            "disgusted": face("disgusted", ARGUE, [21], 3),
            "scared": face("scared", AFRAID, [2, 3], 2),
        },
        None,
    ),
    "14_slide": (
        (SLIDE, r(2, 7)),
        {"slip": (SLIDE, [8, 9, 10, 11, 10, 9])},
        (SLIDE, r(13, 33) + [35, 38, 41, 43, 45]),  # 12 has a smudged mouth
    ),
    "15_trip": (
        (TRIP, r(2, 6)),
        {"trip": (TRIP, r(7, 11))},
        (TRIP, r(12, 31) + [35, 38, 41, 43, 45]),
    ),
}


def find_lines(lum, rows):
    """Vertical centre of the ground line of each row."""
    profile = np.median(lum, axis=1)
    dark = profile < ndimage.median_filter(profile, 61) - 15
    labels, n = ndimage.label(ndimage.binary_closing(dark, iterations=3) | dark)
    if n != rows:
        raise SystemExit(f"expected {rows} ground lines, found {n}")
    return [c[0] for c in ndimage.center_of_mass(dark, labels, range(1, n + 1))]


def level(frame):
    """Put standing feet on SOLE_Y and shorten people taller than MAX_HEIGHT."""
    labels, _ = ndimage.label(np.asarray(frame)[..., 3] > 128)
    figure = labels == np.argmax(np.bincount(labels.ravel())[1:]) + 1
    rows = np.flatnonzero(figure.any(axis=1))
    top, sole = int(rows[0]), int(rows[-1])
    if abs(sole - SOLE_Y) <= 9:  # otherwise jumping or sitting: leave as it is
        moved = Image.new("RGBA", frame.size)
        moved.paste(frame, (0, SOLE_Y - sole))
        frame, top = moved, top + SOLE_Y - sole
    excess = (SOLE_Y - top) - MAX_HEIGHT
    if excess <= 0:
        return frame
    neck = top + HEAD
    body = frame.crop((0, neck, FRAME_W, LINE_Y)).convert("RGBa")
    body = body.resize((FRAME_W, body.height - excess), Image.LANCZOS).convert("RGBA")
    out = Image.new("RGBA", frame.size)
    out.paste(frame.crop((0, 0, FRAME_W, neck)), (0, excess))
    out.paste(body, (0, neck + excess))
    out.paste(frame.crop((0, LINE_Y, FRAME_W, FRAME_H)), (0, LINE_Y))
    return out


def cut_sheet(name):
    """Returns {number: frame}, numbered left to right, top to bottom."""
    if name == STAND:
        width, centres = STAND_W, [[STAND_W / 2]]
    elif name == BALANCE:
        width, centres = BALANCE_W, [[x / 1600 * BALANCE_W for x in row] for row in BALANCE_X]
    else:
        width, centres = SHEET_W, [[FIRST_X + STEP_X * i for i in range(COLS)]] * ROWS
    rows = len(centres)
    places = [(row, x) for row, xs in enumerate(centres) for x in xs]
    img = Image.open(ART / f"{name}.jpeg").convert("RGB")
    if img.width != width:
        img = img.resize((width, round(img.height * width / img.width)), Image.LANCZOS)
    rgb = np.asarray(img).astype(float)
    lines = find_lines(rgb.mean(axis=2), rows)

    # The figure is grey-scale, so any green in a pixel is background.
    green = rgb[..., 1] - (rgb[..., 0] + rgb[..., 2]) / 2
    is_bg = green > np.median(green) * 0.85
    bg = np.median(rgb[is_bg], axis=0)
    raw = 1 - green / np.median(green[is_bg])
    alpha = np.clip((raw - 0.14) / 0.78, 0, 1)
    for y in lines:  # the line is only partly opaque, the outline fully
        band = slice(round(y) - 5, round(y) + 6)
        alpha[band] = np.clip((raw[band] - 0.72) / 0.2, 0, 1)
    solid = np.maximum(alpha, 1e-3)[..., None]
    grey = ((rgb - (1 - alpha[..., None]) * bg) / solid).mean(axis=2).clip(0, 255)

    # Every blob belongs to the nearest figure, so neighbours never leak in.
    labels, n = ndimage.label(alpha > 0.1, np.ones((3, 3)))
    ids = np.arange(1, n + 1)
    sizes = ndimage.sum_labels(np.ones_like(alpha), labels, ids)
    boxes = ndimage.find_objects(labels)
    owner = np.zeros(n + 1, int)  # 0: noise, else frame number
    figures = np.zeros_like(labels)
    for i in ids[sizes > 3000]:
        ys, xs = boxes[i - 1]
        row = int(np.argmin([abs((ys.start + ys.stop) / 2 - (y - 100)) for y in lines]))
        x = (xs.start + xs.stop) / 2
        owner[i] = 1 + min((k for k, p in enumerate(places) if p[0] == row), key=lambda k: abs(places[k][1] - x))
        figures[labels == i] = owner[i]
    if sorted(owner[owner > 0]) != r(1, len(places)):
        raise SystemExit(f"{name}: could not find exactly one figure per cell")
    near = ndimage.distance_transform_edt(figures == 0, return_distances=False, return_indices=True)
    for i in ids[(sizes >= 12) & (sizes <= 3000)]:
        y, x = np.argwhere(labels[boxes[i - 1]] == i)[0]
        y, x = y + boxes[i - 1][0].start, x + boxes[i - 1][1].start
        owner[i] = figures[near[0][y, x], near[1][y, x]]
    owners = owner[labels]

    frames = {}
    for k, (row, x) in enumerate(places):
        left = round(x - FRAME_W / 2)
        top = round(lines[row]) - LINE_Y
        out = np.zeros((FRAME_H, FRAME_W, 4), np.uint8)
        y0, y1 = max(top, 0), min(top + FRAME_H, alpha.shape[0])
        x0, x1 = max(left, 0), min(left + FRAME_W, alpha.shape[1])
        src = np.s_[y0:y1, x0:x1]
        dst = np.s_[y0 - top:y1 - top, x0 - left:x1 - left]
        a = alpha[src] * (owners[src] == k + 1)
        out[dst][..., :3] = (grey[src] * (a > 0))[..., None]
        out[dst][..., 3] = np.round(a * 255)
        frames[k + 1] = level(Image.fromarray(out))
    return frames


def cut_faces():
    """The black drawing of every face, with the point between the eyes in the centre."""
    img = Image.open(ART / "faces.jpeg").convert("RGB").resize((1600, 1200), Image.LANCZOS)
    rgb = np.asarray(img).astype(float)
    magenta = np.minimum(rgb[..., 0], rgb[..., 2]) - rgb[..., 1]
    alpha = np.clip((1 - magenta / np.median(magenta) - 0.1) / 0.8, 0, 1)
    ink = np.where(rgb[..., 1] > 150, 255, 0)  # only the tears are white
    pixels = np.dstack([ink, ink, ink, alpha * 255]).astype(np.uint8)
    faces = {}
    for i, (name, (x, y)) in enumerate(FACES.items()):
        top, bottom = FACE_ROWS[i // 4]
        tile = Image.new("RGBA", (300, 300))
        tile.paste(Image.fromarray(pixels[top:bottom, x - 150:x + 150]), (0, 150 - y + top))
        side = round(300 * FACE_SCALE)
        faces[name] = tile.convert("RGBa").resize((side, side), Image.LANCZOS).convert("RGBA")
    return faces


def put_face(frame, drawing, tilt):
    """Replace the face of a person whose head is not covered by hands."""
    px = np.asarray(frame).copy()
    top = int(np.flatnonzero((px[..., 3] > 128).any(axis=1))[0])
    cy = top + 34
    xs = np.flatnonzero(px[cy, :, 3] > 128)
    cx = (xs[0] + xs[-1]) / 2
    yy, xx = np.mgrid[:FRAME_H, :FRAME_W]
    inside = (xx - cx) ** 2 + (yy - cy) ** 2 < 29 ** 2
    dark = inside & (px[..., 0] < 120)
    # the old face shows where the head is turned to
    dx = np.clip(xx[dark].mean() - cx, -8, 8)
    dy = np.clip(yy[dark].mean() - cy - 4, -4, 5)
    px[inside] = (252, 252, 252, 255)
    out = Image.fromarray(px)
    turned = drawing.rotate(tilt, Image.BICUBIC)
    half = turned.width / 2
    layer = Image.new("RGBA", out.size)
    layer.paste(turned, (round(cx + dx - half), round(cy + dy - 1 - half)))
    out.alpha_composite(layer)
    return out


def encode(image):
    data = io.BytesIO()
    image.save(data, "webp", quality=85, method=2)
    return data.getvalue()


def main():
    sheets, files, faces = {}, {}, cut_faces()

    def write(folder, *parts):
        folder.mkdir(parents=True)
        wanted = [(sheet, k) for sheet, numbers in filter(None, parts) for k in numbers]
        for n, ((sheet, k), group) in enumerate(itertools.groupby(wanted), 1):
            if sheet not in sheets:
                print("cutting", sheet, flush=True)
                sheets[sheet] = cut_sheet(sheet)
            if (sheet, k) not in files:
                if isinstance(k, tuple):
                    number, name, tilt = k
                    image = put_face(sheets[sheet][number], faces[name], tilt)
                else:
                    image = sheets[sheet][k]
                files[sheet, k] = encode(image)
            times = len(list(group))
            suffix = f"_x{times}" if times > 1 else ""  # server.js repeats it
            (folder / f"{n:03}{suffix}.webp").write_bytes(files[sheet, k])

    for name, (way_in, actions, way_out) in SEQUENCES.items():
        if (HUMAN / name).exists():
            shutil.rmtree(HUMAN / name)
        write(HUMAN / name / "00_in", (STAND, [1]), way_in)
        for i, (action, part) in enumerate(actions.items(), 1):
            write(HUMAN / name / f"{i:02}_act_{action}", part)
        if actions:
            write(HUMAN / name / "99_out", way_out, (STAND, [1]))
    print("done")


if __name__ == "__main__":
    main()
