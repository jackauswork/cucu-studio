#!/usr/bin/env python3
"""Compose storefront cover image: AI artwork + real typography.

The artwork comes from the image generator (script scene, no lettering); every
word of the cover is drawn here with Pillow so type is crisp, correctly spelled
and consistent across all 12 products.

usage: python3 compose_covers.py [--only SLUG] [--force]
"""

import json
import subprocess
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path("/home/rakazo/work/vol2/shop")
ART = ROOT / "public/art"
RAW = ART / "raw"
OUT = ROOT / "public/covers-hi"
PRODUCTS = ROOT / "data/products.json"

SERIF_BOLD = "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf"
SERIF_REG = "/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf"
SANS_BOLD = "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf"

W = H = 1024
BAND = 0.055  # fraction of height cropped from the bottom (provider watermark)

INK = (26, 33, 28)
CREAM = (247, 244, 233)
OLIVE = (198, 226, 92)
GREEN = (31, 92, 71)


def crop_watermark(img: Image.Image) -> Image.Image:
    """Trim the generator's bottom watermark strip, then square the frame."""
    w, h = img.size
    cut = int(h * BAND)
    img = img.crop((0, 0, w, h - cut))
    side = min(img.size)
    left = (img.size[0] - side) // 2
    top = int((img.size[1] - side) * 0.35)  # keep the upper part of the scene
    img = img.crop((left, top, left + side, top + side))
    return img.resize((W, H), Image.LANCZOS)


def wrap(draw, text, font, max_width):
    words = text.split()
    lines, cur = [], ""
    for word in words:
        trial = f"{cur} {word}".strip()
        if draw.textlength(trial, font=font) <= max_width:
            cur = trial
        else:
            if cur:
                lines.append(cur)
            cur = word
    if cur:
        lines.append(cur)
    return lines


def fit_text(draw, text, font_path, max_width, start=92, floor=44, max_lines=4):
    size = start
    while size > floor:
        font = ImageFont.truetype(font_path, size)
        lines = wrap(draw, text, font, max_width)
        if len(lines) <= max_lines and all(draw.textlength(l, font=font) <= max_width for l in lines):
            return font, lines, size
        size -= 2
    font = ImageFont.truetype(font_path, floor)
    return font, wrap(draw, text, font, max_width), floor


def subject_tag(subject):
    return subject.upper().replace("U.S.", "US")


def build(product, force=False):
    slug = product["slug"]
    out = OUT / f"{slug}.png"
    raw = RAW / f"{slug}.jpg"
    if out.exists() and not force:
        print(f"skip {slug}")
        return
    if not raw.exists():
        print(f"MISSING art for {slug}")
        return

    scene = crop_watermark(Image.open(raw).convert("RGB"))

    # darken the top third so a title can sit on the artwork
    scrim = Image.new("L", (W, H), 0)
    d = ImageDraw.Draw(scrim)
    for y in range(int(H * 0.78)):
        alpha = int(238 * (1 - y / (H * 0.78)) ** 1.05)
        d.line([(0, y), (W, y)], fill=alpha)
    veil = Image.new("RGB", (W, H), (12, 26, 20))
    scene = Image.composite(veil, scene, scrim).convert("RGB")

    # gentle warm tone to match the storefront palette
    warm = Image.new("RGB", (W, H), (250, 246, 232))
    scene = Image.blend(scene, warm, 0.06)

    img = scene.convert("RGBA")
    draw = ImageDraw.Draw(img)

    # hairline frame
    draw.rectangle([26, 26, W - 26, H - 26], outline=(247, 244, 233, 90), width=2)

    margin = 74
    max_w = W - margin * 2

    # eyebrow: subject
    f_tag = ImageFont.truetype(SANS_BOLD, 30)
    tag = subject_tag(product["subject"])
    draw.text((margin + 2, 84), "  ·  ".join([tag, "PRINTABLE"]), font=f_tag, fill=(198, 226, 92))

    # title
    f_title, lines, size = fit_text(draw, product["title"], SERIF_BOLD, max_w, start=104, floor=56, max_lines=3)
    y = 140
    for line in lines:
        draw.text((margin, y), line, font=f_title, fill=CREAM)
        y += int(size * 1.06)

    # rule + promise line
    y += 18
    draw.line([(margin, y), (margin + 120, y)], fill=(198, 226, 92), width=4)
    y += 26
    f_sub = ImageFont.truetype(SERIF_REG, 34)
    sub = product["blurb"].split(".")[0].strip()
    for line in wrap(draw, sub, f_sub, max_w)[:2]:
        draw.text((margin, y), line, font=f_sub, fill=(240, 243, 232))
        y += 44

    # bottom plaque: format + price band
    plaque_h = 132
    plaque = Image.new("RGBA", (W - margin * 2, plaque_h), (18, 28, 24, 226))
    pdraw = ImageDraw.Draw(plaque)
    f_label = ImageFont.truetype(SANS_BOLD, 26)
    f_big = ImageFont.truetype(SERIF_BOLD, 58)
    pdraw.text((30, 26), "PDF  ·  EDITABLE FILES  ·  INSTANT DOWNLOAD", font=f_label, fill=(198, 226, 92))
    pdraw.text((30, 62), f"AUD ${product['price']:.2f}", font=f_big, fill=CREAM)
    pdraw.text(
        (W - margin * 2 - 30 - pdraw.textlength("CUC CU STUDIO", font=f_label), 70),
        "CUC CU STUDIO",
        font=f_label,
        fill=(247, 244, 233),
    )
    img.alpha_composite(plaque, (margin, H - margin - plaque_h + 6))

    out.parent.mkdir(parents=True, exist_ok=True)
    img.convert("RGB").save(out, "PNG", optimize=True)
    kb = out.stat().st_size / 1024
    print(f"wrote {slug}.png  title={size}px lines={len(lines)}  {kb:.0f} KB")


def main():
    products = json.loads(PRODUCTS.read_text())
    only = None
    for a in sys.argv[1:]:
        if a.startswith("--only="):
            only = a.split("=", 1)[1]
    force = "--force" in sys.argv
    sel = [p for p in products if not only or p["slug"] == only or p["id"] == only]
    for p in sel:
        build(p, force)


if __name__ == "__main__":
    main()
