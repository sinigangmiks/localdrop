#!/usr/bin/env python3
"""Generates the LocalDrop icon set (web PWA + Expo app) from one drawing.

Run:  python scripts/generate-icons.py
Requires Pillow (bundled with the DSH Python runtime, or `pip install pillow`).
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "apps" / "web" / "public"
MOBILE = ROOT / "apps" / "mobile" / "assets"

SIZE = 1024
GREEN = (74, 222, 128)
CYAN = (34, 211, 238)
DARK = (7, 11, 20)

# Glyph geometry is authored on a 1024 canvas and scaled from there.
ARROW_RIGHT = [
    (214, 402), (628, 402), (628, 316), (790, 468), (628, 620),
    (628, 534), (214, 534),
]
ARROW_LEFT = [
    (810, 622), (396, 622), (396, 536), (234, 688), (396, 840),
    (396, 754), (810, 754),
]


def gradient(size: int) -> Image.Image:
    """Diagonal green -> cyan gradient, drawn without numpy."""
    base = Image.new("RGB", (size, size))
    pixels = base.load()
    for y in range(size):
        for x in range(0, size, 2):
            t = (x + y) / (2 * (size - 1))
            color = (
                round(GREEN[0] + (CYAN[0] - GREEN[0]) * t),
                round(GREEN[1] + (CYAN[1] - GREEN[1]) * t),
                round(GREEN[2] + (CYAN[2] - GREEN[2]) * t),
            )
            pixels[x, y] = color
            if x + 1 < size:
                pixels[x + 1, y] = color
    return base


def draw_glyph(canvas: Image.Image, scale: float = 1.0) -> None:
    """Draws the two exchange arrows, scaled around the centre."""
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    def scaled(points: list[tuple[int, int]]) -> list[tuple[float, float]]:
        cx = cy = canvas.size[0] / 2
        return [(cx + (x - cx) * scale, cy + (y - cy) * scale) for x, y in points]

    draw.polygon(scaled(ARROW_RIGHT), fill=(255, 255, 255, 255))
    draw.polygon(scaled(ARROW_LEFT), fill=(255, 255, 255, 150))
    canvas.alpha_composite(overlay)


def rounded(image: Image.Image, radius_ratio: float = 0.225) -> Image.Image:
    mask = Image.new("L", image.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (0, 0, image.size[0] - 1, image.size[1] - 1),
        radius=round(image.size[0] * radius_ratio),
        fill=255,
    )
    out = image.copy()
    out.putalpha(mask)
    return out


def save(image: Image.Image, path: Path, size: int) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image.resize((size, size), Image.LANCZOS).save(path, "PNG", optimize=True)
    print(f"{path.relative_to(ROOT)}  {size}x{size}")


def main() -> None:
    # App icon: gradient plate with rounded corners.
    plate = rounded(gradient(SIZE).convert("RGBA"))
    draw_glyph(plate, 0.94)
    save(plate, MOBILE / "icon.png", 1024)
    save(plate, WEB / "icon-512.png", 512)
    save(plate, WEB / "icon-192.png", 192)
    save(plate, WEB / "apple-touch-icon.png", 180)
    save(plate, WEB / "favicon.png", 32)

    # Maskable icon: full-bleed background, glyph inside the 80% safe circle.
    maskable = gradient(SIZE).convert("RGBA")
    draw_glyph(maskable, 0.62)
    save(maskable, WEB / "icon-maskable-512.png", 512)

    # Android adaptive foreground: transparent, glyph within the safe zone.
    foreground = Image.new("RGBA", (SIZE, SIZE), (0, 0, 0, 0))
    draw_glyph(foreground, 0.56)
    save(foreground, MOBILE / "adaptive-icon.png", 1024)

    # Splash mark on the app background colour.
    splash = Image.new("RGBA", (SIZE, SIZE), DARK + (255,))
    draw_glyph(splash, 0.72)
    save(splash, MOBILE / "splash-icon.png", 512)


if __name__ == "__main__":
    main()
