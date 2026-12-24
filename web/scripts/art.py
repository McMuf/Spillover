"""Make the site's pictures from the scans listed in web/src/lib/art.ts.

Not part of the build: the finished files are in web/src/assets/art. To run it again, download the
scans into one folder under the names used below (fisk7.jpg is the full-size map), then:

    uv run --no-project --with pillow --with numpy --with scipy python web/scripts/art.py SCANS OUT
"""

import sys
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, uniform_filter1d

Image.MAX_IMAGE_PIXELS = None
SCANS, OUT = Path(sys.argv[1]), Path(sys.argv[2])
rng = np.random.default_rng(7)
PAGE = "#0b0b0a"

# name: scan, crop (left, top, right, bottom as shares), greys for ink and paper, then the colours
# above the wave (paper, ink) and below it (water, lines), then the height of the wave.
PLATES = {
    "fed": (
        "w37.jpg",
        (0.05, 0.29, 0.95, 0.98),
        (60, 205),
        "#e9dfca #23211c #3d5f73 #e9dfca",
        0.62,
    ),
    "cpi": ("wheat.png", (0.3, 0, 1, 0.95), (20, 235), "#ecd9a8 #2a241a #b8552f #f6e6c4", 0.6),
    "jobs": (
        "pins.jpg",
        (0.145, 0.112, 0.6, 0.8),
        (20, 235),
        "#dfe0c6 #20231a #59704a #e9ead2",
        0.6,
    ),
    "news": (
        "w28.jpg",
        (0.03, 0.14, 0.97, 0.64),
        (40, 190),
        "#e6ddd0 #25201d #9c3f36 #f2dfd0",
        0.62,
    ),
    "method": (
        "w23.jpg",
        (0.03, 0.07, 0.97, 0.45),
        (50, 215),
        "#e4e2d8 #1f2322 #2f6b6a #dfe9e0",
        0.62,
    ),
    "account": (
        "hands.jpg",
        (0.066, 0.498, 0.972, 0.905),
        (70, 205),
        "#ecdfc2 #2a2119 #a8702a #f7e9cb",
        0.64,
    ),
}


def rgb(hex_: str):
    return np.array([int(hex_[i : i + 2], 16) for i in (1, 3, 5)], float)


def save(a, name: str, quality: int) -> None:
    im = Image.fromarray(np.clip(a, 0, 255).astype("uint8"))
    im.save(OUT / name, quality=quality, method=6)


def grain(h: int, w: int, amount: float = 9):
    fine, soft, wide = (rng.normal(0, 1, (h, w)) for _ in range(3))
    n = 0.65 * fine + 1.98 * gaussian_filter(soft, 0.8) + 7 * gaussian_filter(wide, 14)
    return (n * amount / 1.6)[..., None]


def bezier(points):
    t = np.linspace(0, 1, 400)[:, None]
    terms = [(1 - t) ** 3, 3 * t * (1 - t) ** 2, 3 * t * t * (1 - t), t**3]
    return sum(c * np.array(p) for c, p in zip(terms, points, strict=True))


def under_wave(w: int, h: int, level: float, swell: float = 0.09):
    """1 below the basin's wave and 0 above it: the same two swells as src/lib/basin.ts."""
    left = bezier([(0, 0), (130 / 760, -1), (250 / 760, 0.88), (0.5, 0)])
    right = bezier([(0.5, 0), (510 / 760, -0.88), (630 / 760, -1), (1, 0)])
    c = np.vstack([left, right])
    y = level * h + np.interp(np.arange(w) / w, c[:, 0], c[:, 1]) * swell * h
    return np.clip(np.arange(h)[:, None] - y[None, :] + 0.5, 0, 1)[..., None]


def plate(name: str, w: int = 1200, h: int = 900) -> None:
    scan, box, (ink, paper), colours, level = PLATES[name]
    im = Image.open(SCANS / scan).convert("L")
    im = im.crop([int(b * s) for b, s in zip(box, im.size * 2, strict=True)])
    s = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    x, y = (im.width - w) // 2, (im.height - h) // 2
    grey = np.asarray(im.crop((x, y, x + w, y + h)), float)
    k = np.clip((paper - grey) / (paper - ink), 0, 1)[..., None]
    sheet, line, water, foam = (rgb(c) for c in colours.split())
    below = under_wave(w, h, level)
    a = (sheet * (1 - k) + line * k) * (1 - below) + (water * (1 - k) + foam * k) * below
    full = Image.fromarray(np.clip(a + grain(h, w), 0, 255).astype("uint8"))
    save(np.asarray(full.resize((960, 720), Image.LANCZOS)), f"{name}.webp", 72)
    save(np.asarray(full.resize((240, 180), Image.LANCZOS)), f"{name}-s.webp", 70)


def night(a):
    """The map after dark: paper goes black, lines go pale, every printed colour keeps its hue."""
    size = (a.shape[1], a.shape[0])
    lab = np.asarray(Image.fromarray(a.astype("uint8")).convert("LAB"), float)
    green_red, blue_yellow = (((lab[..., i] + 128) % 256) - 128 for i in (1, 2))
    green_red = green_red - np.median(green_red)
    blue_yellow = blue_yellow - 13
    colour = np.clip(np.hypot(green_red, blue_yellow) / 34, 0, 1)
    red = np.clip((green_red - 8) / 20, 0, 1)
    light = np.clip((225 - lab[..., 0]) / 150, 0, 1) ** 0.8 * 90 + colour * (112 - 14 * red) + 7
    turned = [np.clip(light, 0, 228), green_red * 1.32 % 256, (blue_yellow * 1.45 + red * 22) % 256]
    raw = np.stack(turned, -1).astype("uint8").tobytes()
    return np.asarray(Image.frombytes("LAB", size, raw).convert("RGB"), float)


def smear(a, axis: int, amount):
    """Slide from sharp (0) to a long smear along the river (1)."""
    widths = [0, 14, 40, 110, 280, 640]
    out = np.zeros_like(a)
    along = (None, slice(None), None) if axis == 1 else (slice(None), None, None)
    for i, n in enumerate(widths):
        s = a
        for size in (n, n, max(3, n // 2)) if n else ():
            s = uniform_filter1d(s, size, axis=axis, mode="nearest")
        out += s * np.clip(1 - abs(amount * (len(widths) - 1) - i), 0, 1)[along]
    return out


def river() -> None:
    sheet = Image.open(SCANS / "fisk7.jpg").convert("RGB")
    sheet = sheet.resize((3600, round(3600 * sheet.height / sheet.width)), Image.LANCZOS)

    turned = sheet.rotate(90, expand=True)
    w, h = turned.size
    part = turned.crop((int(0.03 * w), int(0.165 * h), int(0.97 * w), int(0.745 * h)))
    a = night(np.asarray(part.resize((2560, 1138), Image.LANCZOS), float))
    x = np.linspace(0, 1, 2560)
    wide = smear(a, 1, np.clip((0.74 - x) / 0.56, 0, 1) ** 0.9)
    shown = np.clip((x - 0.02) / 0.55, 0, 1) ** 1.1
    save(rgb(PAGE) + (wide - rgb(PAGE)) * shown[None, :, None], "river-wide.webp", 74)
    save(smear(a, 1, np.full(2560, 0.86))[300:760], "river-smear.webp", 60)
    save(a[150:850, 1500:2500], "river-detail.webp", 70)

    w, h = sheet.size
    part = sheet.crop((int(0.27 * w), int(0.05 * h), int(0.93 * w), int(0.58 * h)))
    a = night(np.asarray(part.resize((900, round(900 * part.height / part.width))), float))
    y = np.linspace(0, 1, a.shape[0])
    tall = smear(a, 0, np.clip((y - 0.3) / 0.6, 0, 1) ** 0.9)
    shown = np.clip((0.97 - y) / 0.6, 0, 1)
    save(rgb(PAGE) + (tall - rgb(PAGE)) * shown[:, None, None], "river-tall.webp", 70)


OUT.mkdir(parents=True, exist_ok=True)
for plate_name in PLATES:
    plate(plate_name)
river()
g = np.clip(128 + 26 * (rng.normal(0, 1, (220, 220)) + rng.normal(0, 0.6, (220, 220))), 0, 255)
save(g, "grain.webp", 60)
