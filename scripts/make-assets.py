#!/usr/bin/env python3
"""Generate Pixlane brand assets and labelled interface renders with PIL.

Outputs:
  docs/assets/logo.png            512x512
  docs/assets/banner.png          1280x400
  docs/assets/social-preview.png  1280x640
  docs/screenshots/studio-dark.png
  docs/screenshots/studio-light.png
  docs/screenshots/before-after.png

The screenshots are faithful stylized renders of the studio layout (top bar,
queue cards, preview with split slider, control panel, stats bar) and carry a
caption strip saying so. They are not photographs of a device.

Original artwork: an aperture whose blades double as lane markings.
Palette: ink #0B1020, coral #FF5C39, teal #14B8A6.
"""
import math
import os

from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ASSETS = os.path.join(ROOT, "docs", "assets")
SHOTS = os.path.join(ROOT, "docs", "screenshots")

INK = (11, 16, 32)        # #0B1020
INK_SOFT = (22, 29, 52)
CORAL = (255, 92, 57)     # #FF5C39
TEAL = (20, 184, 166)     # #14B8A6
AMBER = (245, 176, 65)
WHITE = (248, 250, 252)
MUTED_DARK = (148, 163, 184)
LIGHT_BG = (246, 247, 251)
LIGHT_CARD = (255, 255, 255)
LIGHT_TEXT = (15, 23, 42)
LIGHT_MUTED = (100, 116, 139)

FONT_CANDIDATES = [
    ("/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf",
     "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"),
    ("/usr/share/fonts/truetype/lato/Lato-Bold.ttf",
     "/usr/share/fonts/truetype/lato/Lato-Regular.ttf"),
    ("/usr/share/fonts/truetype/noto/NotoSans-Bold.ttf",
     "/usr/share/fonts/truetype/noto/NotoSans-Regular.ttf"),
]


def font(size, bold=False):
    for bold_path, regular_path in FONT_CANDIDATES:
        path = bold_path if bold else regular_path
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()


def rounded(draw, box, radius, **kwargs):
    draw.rounded_rectangle(box, radius=radius, **kwargs)


def draw_logo_mark(draw, cx, cy, r, on_dark=True):
    """Aperture ring with six blades; two blades read as lane stripes."""
    ring = WHITE if on_dark else INK
    width = max(4, int(r * 0.11))
    draw.ellipse([cx - r, cy - r, cx + r, cy + r], outline=ring, width=width)
    blade_colors = [CORAL, TEAL, ring, CORAL, TEAL, ring]
    inner = r * 0.42
    for i in range(6):
        angle = math.radians(i * 60 - 30)
        # Blade: from a point on the inner hexagon out to the ring, offset
        # tangentially, which is what makes an aperture read as an aperture.
        x1 = cx + inner * math.cos(angle)
        y1 = cy + inner * math.sin(angle)
        outer_angle = angle + math.radians(52)
        x2 = cx + (r - width * 0.4) * math.cos(outer_angle)
        y2 = cy + (r - width * 0.4) * math.sin(outer_angle)
        draw.line([x1, y1, x2, y2], fill=blade_colors[i], width=width)
    dot = r * 0.16
    draw.ellipse([cx - dot, cy - dot, cx + dot, cy + dot], fill=CORAL)


def make_logo():
    size = 512
    img = Image.new("RGB", (size, size), INK)
    draw = ImageDraw.Draw(img)
    # Lane stripes sweeping under the aperture.
    for i, color in enumerate([TEAL, CORAL]):
        y = size - 92 + i * 34
        draw.polygon([(0, y + 26), (size * 0.62, y), (size, y), (size, y + 18),
                      (size * 0.62, y + 18), (0, y + 44)], fill=color)
    rounded(draw, [28, 28, size - 28, size - 28], 96, outline=(38, 48, 78), width=3)
    draw_logo_mark(draw, size // 2, size // 2 - 34, 132)
    img.save(os.path.join(ASSETS, "logo.png"))
    return img


def pill(draw, x, y, text, fill, text_color, size=24):
    f = font(size, bold=True)
    bbox = draw.textbbox((0, 0), text, font=f)
    w = bbox[2] - bbox[0] + 36
    h = size + 22
    rounded(draw, [x, y, x + w, y + h], h // 2, fill=fill)
    draw.text((x + 18, y + 9), text, font=f, fill=text_color)
    return x + w + 16


def backdrop(draw, w, h):
    draw.rectangle([0, 0, w, h], fill=INK)
    # Soft lane arcs in the corner, flat shapes only.
    for i, color in enumerate([(18, 26, 48), (24, 34, 62), (30, 44, 78)]):
        r = 520 - i * 120
        draw.ellipse([w - r + 160, -r + 120, w + r + 160, r + 120], outline=color, width=26)
    draw.ellipse([w - 250, 60, w - 210, 100], fill=TEAL)
    draw.ellipse([w - 180, 150, w - 148, 182], fill=CORAL)


def make_banner():
    w, h = 1280, 400
    img = Image.new("RGB", (w, h), INK)
    draw = ImageDraw.Draw(img)
    backdrop(draw, w, h)
    draw_logo_mark(draw, 150, 190, 96)
    draw.text((290, 96), "Pixlane", font=font(104, bold=True), fill=WHITE)
    draw.text((296, 222), "Batch image studio. Private by design.",
              font=font(36), fill=MUTED_DARK)
    x = 296
    for text, fill, tc in [("No uploads", TEAL, INK), ("Target KB", CORAL, WHITE),
                           ("Social + icon packs", INK_SOFT, WHITE)]:
        x = pill(draw, x, 292, text, fill, tc, size=23)
    img.save(os.path.join(ASSETS, "banner.png"))


def make_social_preview():
    w, h = 1280, 640
    img = Image.new("RGB", (w, h), INK)
    draw = ImageDraw.Draw(img)
    backdrop(draw, w, h)
    draw_logo_mark(draw, 170, 210, 110)
    draw.text((330, 104), "Pixlane", font=font(128, bold=True), fill=WHITE)
    draw.text((338, 252), "Compress, convert and resize a whole batch",
              font=font(40), fill=WHITE)
    draw.text((338, 306), "of images — entirely in your browser.",
              font=font(40), fill=MUTED_DARK)
    x = 338
    for text, fill, tc in [("Offline PWA", TEAL, INK), ("EXIF + GPS report", CORAL, WHITE),
                           ("Palette export", INK_SOFT, WHITE)]:
        x = pill(draw, x, 386, text, fill, tc, size=25)
    # Mini queue cards along the bottom.
    labels = [("photo.jpg", "4.2 MB -> 380 KB", TEAL),
              ("poster.png", "-> WebP 1200x630", CORAL),
              ("logo.svg", "optimized -41%", AMBER)]
    for i, (name, sub, color) in enumerate(labels):
        x0 = 90 + i * 380
        rounded(draw, [x0, 486, x0 + 340, 584], 20, fill=INK_SOFT, outline=(42, 54, 88), width=2)
        draw.ellipse([x0 + 24, 514, x0 + 66, 556], fill=color)
        draw.text((x0 + 84, 508), name, font=font(28, bold=True), fill=WHITE)
        draw.text((x0 + 84, 544), sub, font=font(23), fill=MUTED_DARK)
    img.save(os.path.join(ASSETS, "social-preview.png"))


# --------------------------------------------------------------------------
# Studio interface renders
# --------------------------------------------------------------------------

def theme(dark):
    if dark:
        return dict(bg=INK, panel=INK_SOFT, card=(28, 37, 64), border=(44, 56, 92),
                    text=WHITE, muted=MUTED_DARK, track=(52, 66, 104))
    return dict(bg=LIGHT_BG, panel=LIGHT_CARD, card=(241, 245, 249),
                border=(226, 232, 240), text=LIGHT_TEXT, muted=LIGHT_MUTED,
                track=(203, 213, 225))


def photo_block(draw, box, seed):
    """A small stylized photo: sky, sun, hills. Deterministic per seed."""
    x0, y0, x1, y1 = box
    skies = [((56, 130, 196), (125, 211, 252)), ((249, 115, 22), (253, 186, 116)),
             ((13, 148, 136), (94, 234, 212)), ((124, 58, 237), (196, 181, 253))]
    top, bottom = skies[seed % len(skies)]
    steps = 24
    for i in range(steps):
        t = i / steps
        color = tuple(int(top[c] + (bottom[c] - top[c]) * t) for c in range(3))
        yy0 = y0 + (y1 - y0) * i / steps
        yy1 = y0 + (y1 - y0) * (i + 1) / steps + 1
        draw.rectangle([x0, yy0, x1, yy1], fill=color)
    sun_r = (x1 - x0) * 0.09
    sx = x0 + (x1 - x0) * (0.24 + 0.16 * (seed % 3))
    sy = y0 + (y1 - y0) * 0.30
    draw.ellipse([sx - sun_r, sy - sun_r, sx + sun_r, sy + sun_r], fill=(254, 240, 138))
    hill = (22, 101, 52) if seed % 2 == 0 else (21, 94, 117)
    draw.polygon([(x0, y1), (x0 + (x1 - x0) * 0.38, y0 + (y1 - y0) * 0.58),
                  (x0 + (x1 - x0) * 0.66, y1)], fill=hill)
    draw.polygon([(x0 + (x1 - x0) * 0.44, y1), (x0 + (x1 - x0) * 0.78, y0 + (y1 - y0) * 0.66),
                  (x1, y1)], fill=tuple(max(0, c - 28) for c in hill))


def slider(draw, x0, x1, y, frac, t, color=CORAL):
    draw.line([x0, y, x1, y], fill=t["track"], width=6)
    draw.line([x0, y, x0 + (x1 - x0) * frac, y], fill=color, width=6)
    cx = x0 + (x1 - x0) * frac
    draw.ellipse([cx - 11, y - 11, cx + 11, y + 11], fill=WHITE, outline=color, width=4)


def studio(dark=True, before_after=False):
    w, h = 1440, 900
    t = theme(dark)
    img = Image.new("RGB", (w, h), t["bg"])
    draw = ImageDraw.Draw(img)

    # Top bar
    draw.rectangle([0, 0, w, 72], fill=t["panel"])
    draw.line([0, 72, w, 72], fill=t["border"], width=2)
    draw_logo_mark(draw, 44, 36, 24, on_dark=dark)
    draw.text((84, 18), "Pixlane", font=font(32, bold=True), fill=t["text"])
    tabs = ["Compress", "Resize", "Social pack", "Icons", "Palette", "Privacy"]
    x = 272
    for i, tab in enumerate(tabs):
        f = font(21, bold=(i == 0))
        bbox = draw.textbbox((0, 0), tab, font=f)
        tw = bbox[2] - bbox[0]
        if i == 0:
            rounded(draw, [x - 14, 14, x + tw + 14, 58], 22, fill=CORAL)
            draw.text((x, 25), tab, font=f, fill=WHITE)
        else:
            draw.text((x, 25), tab, font=f, fill=t["muted"])
        x += tw + 40
    rounded(draw, [w - 300, 14, w - 28, 58], 22, fill=TEAL)
    draw.text((w - 262, 23), "Download ZIP", font=font(24, bold=True), fill=INK)

    # Queue column
    qx0, qx1 = 28, 392
    draw.text((qx0, 96), "QUEUE  ·  6 images", font=font(22, bold=True), fill=t["muted"])
    queue = [("campus-day.jpg", "4032x3024 · 4.2MB", "-91%", TEAL),
             ("poster-final.png", "2480x3508 · 8.7MB", "-84%", TEAL),
             ("product.webp", "1600x1200 · 612 KB", "-63%", CORAL),
             ("team-photo.jpg", "6000x4000 · 11.4MB", "GPS found", AMBER)]
    y = 140
    for i, (name, meta, badge, color) in enumerate(queue):
        rounded(draw, [qx0, y, qx1, y + 104], 18, fill=t["panel"],
                outline=CORAL if i == 0 else t["border"], width=3 if i == 0 else 2)
        photo_block(draw, [qx0 + 14, y + 14, qx0 + 104, y + 90], i)
        draw.text((qx0 + 120, y + 16), name, font=font(24, bold=True), fill=t["text"])
        draw.text((qx0 + 120, y + 50), meta, font=font(21), fill=t["muted"])
        f = font(21, bold=True)
        bw = draw.textbbox((0, 0), badge, font=f)[2] + 28
        rounded(draw, [qx1 - bw - 14, y + 72, qx1 - 14, y + 98], 13, fill=color)
        draw.text((qx1 - bw, y + 75), badge, font=f, fill=INK if color != CORAL else WHITE)
        y += 118
    # Drop zone
    rounded(draw, [qx0, y + 4, qx1, y + 88], 18, outline=t["border"], width=3)
    draw.text((qx0 + 78, y + 16), "Drop more images", font=font(25, bold=True), fill=t["text"])
    draw.text((qx0 + 58, y + 50), "They never leave this device", font=font(21), fill=t["muted"])

    # Preview with split slider
    px0, py0, px1, py1 = 424, 96, 1012, 700
    rounded(draw, [px0, py0, px1, py1], 20, fill=t["panel"], outline=t["border"], width=2)
    ix0, iy0, ix1, iy1 = px0 + 20, py0 + 20, px1 - 20, py1 - 76
    photo_block(draw, [ix0, iy0, ix1, iy1], 0)
    split = ix0 + int((ix1 - ix0) * (0.62 if before_after else 0.5))
    # "After" side: slightly desaturated overlay to suggest compression.
    overlay = Image.new("RGBA", (ix1 - split, iy1 - iy0), (255, 255, 255, 46))
    img.paste(overlay, (split, iy0), overlay)
    draw = ImageDraw.Draw(img)
    draw.line([split, iy0, split, iy1], fill=WHITE, width=4)
    draw.ellipse([split - 26, (iy0 + iy1) // 2 - 26, split + 26, (iy0 + iy1) // 2 + 26],
                 fill=CORAL, outline=WHITE, width=4)
    draw.text((split - 16, (iy0 + iy1) // 2 - 15), "<>", font=font(26, bold=True), fill=WHITE)
    for label, lx in [("Before · 4.2 MB", ix0 + 18), ("After · 380 KB", ix1 - 216)]:
        rounded(draw, [lx - 10, iy0 + 14, lx + 196, iy0 + 56], 12, fill=(11, 16, 32))
        draw.text((lx, iy0 + 22), label, font=font(22, bold=True), fill=WHITE)
    draw.text((px0 + 24, py1 - 52), "campus-day.jpg  ->  campus-day.webp",
              font=font(21), fill=t["muted"])
    draw.text((px1 - 168, py1 - 52), "1920x1440", font=font(22, bold=True), fill=t["text"])

    # Control panel
    cx0, cx1 = 1044, 1412
    rounded(draw, [cx0, 96, cx1, 700], 20, fill=t["panel"], outline=t["border"], width=2)
    draw.text((cx0 + 26, 122), "Output", font=font(28, bold=True), fill=t["text"])
    formats = ["JPEG", "PNG", "WebP", "AVIF"]
    x = cx0 + 26
    for i, fmt in enumerate(formats):
        f = font(21, bold=True)
        bw = draw.textbbox((0, 0), fmt, font=f)[2] + 26
        rounded(draw, [x, 168, x + bw, 214], 14, fill=TEAL if i == 2 else t["card"],
                outline=t["border"], width=2)
        draw.text((x + 13, 180), fmt, font=f, fill=INK if i == 2 else t["text"])
        x += bw + 10
    controls = [("Quality", "82", 0.82, CORAL), ("Max width", "1920 px", 0.64, TEAL),
                ("Target size", "400 KB", 0.40, AMBER), ("Sharpness", "Auto", 0.55, CORAL)]
    y = 244
    for label, value, frac, color in controls:
        draw.text((cx0 + 26, y), label, font=font(24), fill=t["text"])
        vw = draw.textbbox((0, 0), value, font=font(24, bold=True))[2]
        draw.text((cx1 - 26 - vw, y), value, font=font(24, bold=True), fill=t["text"])
        slider(draw, cx0 + 26, cx1 - 26, y + 48, frac, t, color)
        y += 78
    toggles = [("Strip EXIF + GPS", True), ("Keep file names", True), ("Watermark", False)]
    for label, on in toggles:
        draw.text((cx0 + 26, y + 3), label, font=font(22), fill=t["text"])
        rounded(draw, [cx1 - 88, y, cx1 - 26, y + 34], 17, fill=TEAL if on else t["track"])
        knob_x = cx1 - 43 if on else cx1 - 71
        draw.ellipse([knob_x - 13, y + 4, knob_x + 13, y + 30], fill=WHITE)
        y += 46

    # Stats bar
    rounded(draw, [28, 724, w - 28, 812], 20, fill=t["panel"], outline=t["border"], width=2)
    stats = [("6", "images queued"), ("25.1 MB", "original total"),
             ("2.3 MB", "optimized total"), ("-91%", "space saved"),
             ("0", "bytes uploaded")]
    x = 64
    for value, label in stats:
        draw.text((x, 740), value, font=font(38, bold=True),
                  fill=TEAL if value in ("-91%", "0") else t["text"])
        draw.text((x, 786), label, font=font(20), fill=t["muted"])
        x += 268

    # Caption strip: these are labelled interface renders, not device photos.
    draw.rectangle([0, h - 44, w, h], fill=INK if dark else LIGHT_TEXT)
    caption = "Pixlane studio — interface render"
    f = font(23, bold=True)
    cw = draw.textbbox((0, 0), caption, font=f)[2]
    draw.text(((w - cw) // 2, h - 36), caption, font=f, fill=WHITE)
    return img


def main():
    os.makedirs(ASSETS, exist_ok=True)
    os.makedirs(SHOTS, exist_ok=True)
    make_logo()
    make_banner()
    make_social_preview()
    studio(dark=True).save(os.path.join(SHOTS, "studio-dark.png"))
    studio(dark=False).save(os.path.join(SHOTS, "studio-light.png"))
    studio(dark=True, before_after=True).save(os.path.join(SHOTS, "before-after.png"))
    print("Assets written to docs/assets and docs/screenshots")


if __name__ == "__main__":
    main()
