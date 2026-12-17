#!/usr/bin/env python3
"""Generates the LocalDrop icon set (web PWA + Expo app + theme variants).

Run:  python scripts/generate-icons.py
Requires Pillow (`pip install pillow`).
"""

from __future__ import annotations

from pathlib import Path

from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "apps" / "web" / "public"
MOBILE = ROOT / "apps" / "mobile" / "assets"

SIZE = 1024
ORANGE = (255, 107, 26)
RED = (220, 38, 38)
DARK = (15, 10, 9)

# Glyph geometry is authored on a 1024 canvas and scaled from there.
ARROW_RIGHT = [
    (214, 402), (628, 402), (628, 316), (790, 468), (628, 620),
    (628, 534), (214, 534),
]
ARROW_LEFT = [
    (810, 622), (396, 622), (396, 536), (234, 688), (396, 840),
    (396, 754), (810, 754),
]


def gradient(size: int, start: tuple[int, int, int] = ORANGE, end: tuple[int, int, int] = RED) -> Image.Image:
    """Diagonal gradient between two RGB colors, drawn without numpy."""
    base = Image.new("RGB", (size, size))
    pixels = base.load()
    for y in range(size):
        for x in range(0, size, 2):
            t = (x + y) / (2 * (size - 1))
            color = (
                round(start[0] + (end[0] - start[0]) * t),
                round(start[1] + (end[1] - start[1]) * t),
                round(start[2] + (end[2] - start[2]) * t),
            )
            pixels[x, y] = color
            if x + 1 < size:
                pixels[x + 1, y] = color
    return base


def draw_glyph(canvas: Image.Image, scale: float = 1.0, ink: tuple[int, int, int] = (255, 255, 255)) -> None:
    """Draws the two exchange arrows, scaled around the centre."""
    overlay = Image.new("RGBA", canvas.size, (0, 0, 0, 0))
    draw = ImageDraw.Draw(overlay)

    def scaled(points: list[tuple[int, int]]) -> list[tuple[float, float]]:
        cx = cy = canvas.size[0] / 2
        return [(cx + (x - cx) * scale, cy + (y - cy) * scale) for x, y in points]

    draw.polygon(scaled(ARROW_RIGHT), fill=ink + (255,))
    draw.polygon(scaled(ARROW_LEFT), fill=ink + (165,))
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
    # Default Ember app icon: deep orange -> fiery red.
    plate = rounded(gradient(SIZE, ORANGE, RED).convert("RGBA"))
    draw_glyph(plate, 0.94)
    save(plate, MOBILE / "icon.png", 1024)
    save(plate, WEB / "icon-512.png", 512)
    save(plate, WEB / "icon-192.png", 192)
    save(plate, WEB / "apple-touch-icon.png", 180)
    save(plate, WEB / "favicon.png", 32)

    # Maskable icon: full-bleed background, glyph inside the 80% safe circle.
    maskable = gradient(SIZE, ORANGE, RED).convert("RGBA")
    draw_glyph(maskable, 0.62)
    save(maskable, WEB / "icon-maskable-512.png", 512)

    # Android adaptive foreground: full-bleed fiery orange-red gradient with glyph in safe zone.
    foreground = gradient(SIZE, ORANGE, RED).convert("RGBA")
    draw_glyph(foreground, 0.56)
    save(foreground, MOBILE / "adaptive-icon.png", 1024)

    # Splash mark.
    splash = rounded(gradient(SIZE, ORANGE, RED).convert("RGBA"))
    draw_glyph(splash, 0.72)
    save(splash, MOBILE / "splash-icon.png", 512)

    # Theme-matched alternate Android/iOS launcher icons.
    variants = [
        ("icon-crimson.png", (239, 68, 68), (127, 16, 9), (255, 255, 255)),
        ("icon-solar.png", (251, 146, 60), (234, 88, 12), (255, 255, 255)),
        ("icon-glass.png", (56, 56, 66), (24, 24, 30), (255, 255, 255)),
        ("icon-monochrome.png", (38, 38, 42), (14, 14, 16), (255, 255, 255)),
    ]
    for filename, start, end, ink in variants:
        variant = gradient(SIZE, start, end).convert("RGBA")
        draw_glyph(variant, 0.58, ink)
        save(variant, MOBILE / filename, 1024)


if __name__ == "__main__":
    main()
