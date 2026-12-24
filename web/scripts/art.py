"""Make the site's banners from the scans listed in web/src/lib/art.ts.

Every banner is two materials meeting at a torn seam, with one print carried across it: news on
one side, what came after on the other. Not part of the build: the finished files are in
web/src/assets/art. To run it again, download the scans into one folder under the names used below:

    uv run --no-project --with pillow --with numpy --with scipy \\
        python web/scripts/art.py SCANS OUT [NAME...]
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, gaussian_filter1d, map_coordinates

Image.MAX_IMAGE_PIXELS = None
SCANS, OUT, ONLY = Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3:]
rng = np.random.default_rng(7)

# name: scan; crop as shares; quarter turns; greys that become no ink and full ink; then the left
# sheet (paper, ink) and the right sheet (paper, ink); how wide the print is and where its left edge
# and middle sit, as shares of the wide banner; and the same three for a phone, where the sheet is
# torn across instead: the print on top, the title on the quiet sheet below.
BANNERS = {
    "browse": (
        "fern.jpg",
        (0.0, 0.02, 1, 0.98),
        1,
        (95, 165),
        "#16352a #3f7358 #dba65c #1d3527",
        (0.98, 0.10, 0.5),
        (1.7, -0.45, 0.5),
    ),
    "news": (
        "comet.png",
        (0.0, 0.0, 1, 1),
        0,
        (125, 45),
        "#6f2818 #c96a3d #e9b949 #1d1712",
        (0.64, 0.375, 0.56),
        (1.06, -0.03, 0.55),
    ),
    "method": (
        "rays.jpg",
        (0.04, 0.045, 0.955, 0.96),
        0,
        (120, 225),
        "#1d3138 #dfe4d8 #c4523a #f8e6cf",
        (1.0, 0.36, 0.5),
        (1.3, -0.12, 0.5),
    ),
    "account": (
        "hands.jpg",
        (0.066, 0.498, 0.972, 0.905),
        0,
        (190, 75),
        "#6e4520 #c08a4c #ece0c6 #271d14",
        (0.62, 0.40, 0.66),
        (1.02, -0.01, 0.58),
    ),
    "submit": (
        "durer.jpg",
        (0.055, 0.2, 0.7, 0.72),
        0,
        (190, 45),
        "#23343f #6c8c98 #a9c3c4 #14191b",
        (0.6, 0.41, 0.42),
        (1.05, -0.02, 0.4),
    ),
    "privacy": (
        "padlock.jpg",
        (0.0, 0.0, 1, 1),
        0,
        (195, 60),
        "#1a3a2f #4d7f66 #d5d9bf #15231c",
        (0.6, 0.41, 0.5),
        (1.05, 0.0, 0.42),
    ),
    "community": (
        "crew.jpg",
        (0.02, 0.03, 0.98, 0.93),
        0,
        (225, 60),
        "#3c2a1e #8d6a4c #dd8f5c #23170f",
        (0.66, 0.36, 0.55),
        (1.05, -0.02, 0.5),
    ),
    "compare": (
        "disc.png",
        (0.06, 0.2, 0.94, 0.985),
        0,
        (172, 85),
        "#17343a #5b9196 #e3bd85 #16393d",
        (0.6, 0.41, 0.5),
        (1.1, -0.05, 0.5),
    ),
    "questions": (
        "genoa.jpg",
        (0.03, 0.02, 0.97, 0.98),
        0,
        (30, 165),
        "#132c3a #4f86a0 #17405c #f3d592",
        (0.56, 0.47, 0.42),
        (1.05, -0.02, 0.36),
    ),
    "fed": (
        "w37.jpg",
        (0.05, 0.29, 0.95, 0.98),
        0,
        (205, 60),
        "#1b3240 #54798a #a7c4c6 #14212a",
        (0.6, 0.41, 0.52),
        (1.02, -0.01, 0.5),
    ),
    "cpi": (
        "wheat.png",
        (0.0, 0, 1, 0.95),
        0,
        (235, 20),
        "#74301c #98492d #efd189 #2a1c12",
        (0.9, 0.13, 0.42),
        (1.5, -0.5, 0.45),
    ),
    "jobs": (
        "pins.jpg",
        (0.1415, 0.1, 0.857, 0.396),
        0,
        (235, 20),
        "#24392b #6d9072 #c2cda0 #18221a",
        (1.24, -0.08, 0.5),
        (2.0, -0.45, 0.5),
    ),
}
WIDE, TALL = (2400, 800), (1000, 1000)
# How far down a phone picture is torn.
TORN = 0.56
SEAM = 0.52


def rgb(hex_: str):
    return np.array([int(hex_[i : i + 2], 16) for i in (1, 3, 5)], float)


def save(a, name: str, size, quality: int = 66) -> None:
    im = Image.fromarray(np.clip(a, 0, 255).astype("uint8")).resize(size, Image.LANCZOS)
    im.save(OUT / name, quality=quality, method=6)


def grain(h: int, w: int, amount: float = 9):
    fine, soft, wide = (rng.normal(0, 1, (h, w)) for _ in range(3))
    n = 0.65 * fine + 1.98 * gaussian_filter(soft, 0.8) + 7 * gaussian_filter(wide, 14)
    return (n * amount / 1.6)[..., None]


def paper(h: int, w: int):
    """The slow unevenness of old paper and hand-mixed ink, about one either side."""
    n = gaussian_filter(rng.normal(0, 1, (h // 8 + 1, w // 8 + 1)), 9)
    n = np.asarray(Image.fromarray((n / n.std()).astype("float32")).resize((w, h), Image.BICUBIC))
    return n[..., None]


def tear(h: int, x: float):
    """Where the seam is on each row: a sheet torn along a ruler."""
    rough = gaussian_filter1d(rng.normal(0, 1, h), 2.2) + 5 * gaussian_filter1d(
        rng.normal(0, 1, h), 26
    )
    return x + rough * 2.0


def join(left, right, x: float):
    """Two sheets side by side, with the pale torn edge of the left one showing."""
    h, w = left.shape[:2]
    at = tear(h, x)[:, None]
    col = np.arange(w)[None, :]
    over = np.clip(col - at + 0.5, 0, 1)[..., None]
    fibre = np.clip(2.4 + rng.normal(0, 0.8, h), 0.8, 5)[:, None]
    edge = np.clip(fibre - np.abs(col - at - fibre / 2), 0, 1)[..., None]
    shade = np.exp(-np.clip(col - at - fibre, 0, None) / 9)[..., None] * over * 0.35
    a = left * (1 - over) + right * (1 - shade) * over
    return a * (1 - edge) + rgb("#efe7d6") * edge


def tear_across(top, sheet: str, at: float):
    """A phone banner: the picture, torn along the bottom, on a sheet ending in a flat colour."""
    h, w = top.shape[:2]
    down = np.linspace(0, 1, h)[:, None, None]
    under = rgb(sheet) * (1 + 0.05 * paper(h, w)) + grain(h, w)
    flat = np.clip((down - 0.72) / 0.24, 0, 1)
    under = under * (1 - flat) + rgb(sheet) * flat

    # The same join, on its side.
    def turn(a):
        return np.transpose(a, (1, 0, 2))

    return turn(join(turn(top), turn(under), at * h))


def load(scan: str, box, turns: int, greys, width: int):
    """The print as ink, 0 to 1."""
    im = Image.open(SCANS / scan).convert("L")
    im = im.crop([round(b * s) for b, s in zip(box, im.size * 2, strict=True)])
    im = im.rotate(90 * turns, expand=True)
    im = im.resize((width, round(width * im.height / im.width)), Image.LANCZOS)
    none, full = greys
    return np.clip((np.asarray(im, float) - none) / (full - none), 0, 1)


def placed(k, w: int, h: int, shown: int, x: int, middle: float):
    """The print on a blank sheet, in the part of it that is shown."""
    out = np.zeros((h, w))
    y = round(middle * shown - k.shape[0] / 2)
    if k.shape[0] >= shown:
        y = min(0, max(shown - k.shape[0], y))
    x0, y0, x1, y1 = max(0, x), max(0, y), min(w, x + k.shape[1]), min(h, y + k.shape[0])
    out[y0:y1, x0:x1] = k[y0 - y : y1 - y, x0 - x : x1 - x]
    return out


def banner(name: str, size, tall: bool):
    scan, box, turns, greys, colours, wide_at, tall_at = BANNERS[name]
    w, h = size
    wide, left, middle = tall_at if tall else wide_at
    shown = round(h * TORN) + 12 if tall else h
    k = placed(load(scan, box, turns, greys, round(wide * w)), w, h, shown, round(left * w), middle)
    k = k[..., None]
    a_paper, a_ink, b_paper, b_ink = (rgb(c) for c in colours.split())
    x = np.linspace(0, 1, w)[None, :, None]
    rough = paper(h, w)
    two = b_paper * (1 + 0.035 * rough) * (1 - k) + b_ink * k
    if tall:
        return tear_across(two + grain(h, w), colours.split()[0], TORN)
    # Quiet where the title goes, louder towards the seam.
    begin = max(left, 0)
    loud = np.clip((x - begin) / (SEAM - begin + 0.02), 0, 1) ** 1.3 * 0.8
    one = a_paper * (1 + 0.05 * rough) + (a_ink - a_paper) * k * loud
    return join(one, two, SEAM * w) + grain(h, w)


def home(size, tall: bool):
    """The moon's edge on the left and the sun's on the right, as one horizon."""
    w, h = size
    seam = 0.44 if tall else 0.56
    cx, top = seam * w, (0.4 if tall else 0.66) * h
    r = 1.12 * w
    yy, xx = np.mgrid[0:h, 0:w].astype(float)
    dist = np.hypot(xx - cx, yy - (top + r))
    disc = np.clip(r - dist + 0.5, 0, 1)[..., None]

    # The moon fills most of its plate: find its middle and size in shares of the scan.
    m = Image.open(SCANS / "moon.jpg").convert("L")
    mw = m.width
    mx, my, mr = 0.4995 * mw, 0.5345 * mw, 0.3895 * mw
    s = mr / r
    # Turned a little, so its brighter highlands face the title.
    t = np.deg2rad(-24)
    dx, dy = (xx - cx) * s, (yy - (top + r)) * s
    u, v = mx + dx * np.cos(t) - dy * np.sin(t), my + dx * np.sin(t) + dy * np.cos(t)
    g = map_coordinates(np.asarray(m, float), [v, u], order=1, mode="nearest")
    light = np.clip((g - 25) / 190, 0, 1)[..., None]
    sky = rgb("#080808") * (1 + 0.10 * paper(h, w))
    # A green moon in half shadow: words are printed over it, so it only brightens at the seam.
    rock = rgb("#0b1711") * (1 - light) + rgb("#a9cdb4") * light
    reach = (0.1, 1.0) if tall else (0.6, 1.0)
    lit = np.clip((xx / (seam * w) - reach[0]) / (reach[1] - reach[0]), 0, 1)[..., None]
    rock = rock * (0.34 + 0.66 * lit**1.4)
    one = sky * (1 - disc) + rock * disc

    # Flares stand on the sun's edge: the flat plate is bent to the curve.
    f = Image.open(SCANS / "flares.jpg").convert("RGB")
    fw, fh = f.size
    f = f.crop((round(0.076 * fw), round(0.0725 * fh), round(0.921 * fw), round(0.4365 * fh)))
    span = (0.62 if tall else 0.47) * w
    z = f.width / span
    red = np.asarray(f, float)[..., 0]
    red = np.clip((red - 70) / 167, 0, 1)
    edge = top + r - np.sqrt(np.clip(r * r - (xx - cx) ** 2, 0, None))
    fy = f.height * 0.965 - (edge - yy) * z
    fx = (xx - cx + 0.02 * w) * z
    fire = map_coordinates(red, [fy, fx], order=1, mode="constant")[..., None]
    fire = fire * np.clip(fy / (0.12 * f.height), 0, 1)[..., None]
    night = rgb("#200b08") * (1 + 0.10 * paper(h, w))
    glow = np.exp(-np.clip(dist - r, 0, None) / (0.16 * h))[..., None]
    night = night + (rgb("#7a1f12") - night) * glow * 0.75
    hot = rgb("#c8321c") * (1 - fire) + rgb("#ffb25a") * fire
    two = night * (1 - np.clip(fire * 1.7, 0, 1)) + hot * np.clip(fire * 1.7, 0, 1)
    depth = np.clip((r - dist) / (0.34 * h), 0, 1)[..., None]
    churn = gaussian_filter(rng.normal(0, 1, (h, w)), (3, 9)) * 9
    churn = (churn + gaussian_filter(rng.normal(0, 1, (h, w)), (10, 34)) * 30)[..., None]
    sun = rgb("#f39a3e") * (1 - depth) + rgb("#b3311b") * depth
    sun = sun * (1 + 0.09 * churn)
    two = two * (1 - disc) + sun * disc
    both = join(one, two, seam * w) + grain(h, w)
    return tear_across(both, "#080808", 0.52) if tall else both


def side() -> None:
    """A fern to stand in an empty margin: clear glass except for the plant."""
    im = Image.open(SCANS / "fern.jpg").convert("L").crop((1950, 0, 3101, 3900))
    im = im.resize((620, round(620 * im.height / im.width)), Image.LANCZOS)
    k = np.clip((np.asarray(im, float) - 95) / 70, 0, 1)
    h, w = k.shape
    y, x = np.linspace(0, 1, h)[:, None], np.linspace(0, 1, w)[None, :]
    fade = np.clip(x / 0.35, 0, 1) * np.clip(y / 0.12, 0, 1) * np.clip((1 - y) / 0.4, 0, 1)
    k = k * fade * (0.86 + 0.14 * np.clip(rng.normal(0, 1, (h, w)), -1, 1))
    a = np.dstack([np.full((h, w, 3), rgb("#5b8d6f")), k * 255])
    Image.fromarray(np.clip(a, 0, 255).astype("uint8")).save(
        OUT / "side.webp", quality=55, alpha_quality=60, method=6
    )


def dusk(w: int = 2000, h: int = 520) -> None:
    """Last light over a long horizon, for the foot of every page."""
    x = np.linspace(-1, 1, w)[None, :]
    y = np.linspace(0, 1, h)[:, None] - 0.3 * (x - 0.2) ** 2
    stops = [0.0, 0.2, 0.44, 0.62, 0.74, 0.86, 1.05]
    colours = ["#080808", "#0b1a13", "#1f4a38", "#7f7a45", "#d99a52", "#b4532c", "#4a1c12"]
    a = np.dstack([np.interp(y, stops, [rgb(c)[i] for c in colours]) for i in range(3)])
    save(a + grain(h, w, 11) * np.clip(y * 3, 0, 1)[..., None], "dusk.webp", (1600, 416), 62)


def cards() -> None:
    """The bright sheet of four finished banners, square, for the cards people share."""
    (OUT / "card").mkdir(exist_ok=True)
    for name, x in {"fed": 1048, "cpi": 1260, "jobs": 1276, "news": 1040}.items():
        im = Image.open(OUT / f"{name}.webp").convert("RGB").crop((x, 0, x + 640, 640))
        im.save(OUT / "card" / f"{name}.jpg", quality=84, optimize=True)


OUT.mkdir(parents=True, exist_ok=True)
for one_name in ["home", *BANNERS]:
    if ONLY and one_name not in ONLY:
        continue
    for shape, is_tall in ((WIDE, False), (TALL, True)):
        if one_name == "home":
            shape = (1000, 1100) if is_tall else (2400, 1100)
            picture = home(shape, is_tall)
        else:
            picture = banner(one_name, shape, is_tall)
        out_size = (shape[0] * 4 // 5, shape[1] * 4 // 5)
        save(picture, f"{one_name}{'-tall' if is_tall else ''}.webp", out_size)
if not ONLY or "rest" in ONLY:
    side()
    dusk()
    g = np.clip(128 + 26 * (rng.normal(0, 1, (220, 220)) + rng.normal(0, 0.6, (220, 220))), 0, 255)
    save(g, "grain.webp", (220, 220), 60)
if not ONLY or "cards" in ONLY:
    cards()
