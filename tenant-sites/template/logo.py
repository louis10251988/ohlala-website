"""Trim a tenant logo and write PNG, WebP, and AVIF at a fixed height.

Transparency is applied only when the corners are plain white and the mark
itself would survive. A pale or full-bleed logo keeps its background.
"""

import os
import sys
from PIL import Image, ImageDraw, ImageFont

def near_white(r, g, b):
    return min(r, g, b) >= 246 and max(r, g, b) - min(r, g, b) <= 10

def prepare(image):
    image = image.convert("RGBA")
    pixels = image.getdata()
    width, height = image.size
    corners = [
        pixels[0],
        pixels[width - 1],
        pixels[(height - 1) * width],
        pixels[height * width - 1],
    ]
    corners_white = all(near_white(r, g, b) for r, g, b, _a in corners)
    ink = 0
    for r, g, b, a in pixels:
        if a > 20 and not near_white(r, g, b):
            ink += 1
    safe = corners_white and ink > (width * height * 0.02)
    if not safe:
        return image
    out = []
    for r, g, b, a in pixels:
        if near_white(r, g, b):
            fade = min(r, g, b)
            alpha = 0 if fade >= 250 else int((250 - fade) * (255 / 12))
            out.append((r, g, b, min(a, max(0, min(255, alpha)))))
        else:
            out.append((r, g, b, a))
    image.putdata(out)
    return image

def trim(image):
    bbox = image.getbbox()
    if not bbox:
        return image
    # Ignore a fully transparent edge, and also a leftover white edge.
    pixels = image.load()
    width, height = image.size
    def empty(x, y):
        r, g, b, a = pixels[x, y]
        return a < 12 or near_white(r, g, b)
    left, top, right, bottom = 0, 0, width, height
    while left < right and all(empty(left, y) for y in range(height)):
        left += 1
    while right > left and all(empty(right - 1, y) for y in range(height)):
        right -= 1
    while top < bottom and all(empty(x, top) for x in range(left, right)):
        top += 1
    while bottom > top and all(empty(x, bottom - 1) for x in range(left, right)):
        bottom -= 1
    if right <= left or bottom <= top:
        return image.crop(bbox)
    return image.crop((left, top, right, bottom))

def load_font(size):
    for path in (
        "/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf",
        "/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf",
        "/usr/share/fonts/truetype/liberation/LiberationSans-Bold.ttf",
    ):
        if os.path.exists(path):
            return ImageFont.truetype(path, size)
    return ImageFont.load_default()

def text_box(font, text):
    box = font.getbbox(text)
    return box[2] - box[0], box[3] - box[1], box

def split_lines(text):
    words = text.split()
    if len(words) < 2:
        return None
    best = None
    for index in range(1, len(words)):
        left = " ".join(words[:index])
        right = " ".join(words[index:])
        score = abs(len(left) - len(right))
        if best is None or score < best[0]:
            best = (score, left, right)
    return best[1], best[2]

def ink_margins(image):
    pixels = image.convert("RGBA").load()
    width, height = image.size
    xs = []
    ys = []
    for y in range(height):
        for x in range(width):
            red, green, blue, alpha = pixels[x, y]
            if alpha > 30 and min(red, green, blue) < 230:
                xs.append(x)
                ys.append(y)
    if not xs:
        return None
    return min(xs), min(ys), width - 1 - max(xs), height - 1 - max(ys)

def paint_wordmark(text, second, font, height, width, pad, mark, gap, ink, accent):
    image = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    draw = ImageDraw.Draw(image)
    top = (height - mark) // 2
    draw.ellipse((pad, top, pad + mark, top + mark), outline=accent, width=max(2, mark // 14))
    inset = mark // 5
    draw.arc(
        (pad + inset, top + inset, pad + mark - inset, top + mark - inset),
        start=200, end=40, fill=accent, width=max(2, mark // 16),
    )
    x = pad + mark + gap
    if second:
        first_w, first_h, first_box = text_box(font, text)
        second_w, second_h, second_box = text_box(font, second)
        block = first_h + second_h + 4
        y = (height - block) // 2
        draw.text((x, y - first_box[1]), text, font=font, fill=ink)
        draw.text((x, y + first_h + 4 - second_box[1]), second, font=font, fill=ink)
    else:
        _w, text_h, box = text_box(font, text)
        y = (height - text_h) // 2 - box[1]
        draw.text((x, y), text, font=font, fill=ink)
    margins = ink_margins(image)
    if margins is None or min(margins) < 2:
        return None
    return image

def fit_wordmark(text, height, max_width, ink, accent):
    pad = max(6, height // 12)
    mark = int(height * 0.62)
    gap = max(8, height // 10)
    min_font = max(18, int(height * 0.28))
    for size in range(int(height * 0.52), min_font - 1, -1):
        font = load_font(size)
        text_w, text_h, _box = text_box(font, text)
        width = pad + mark + gap + text_w + pad
        if width <= max_width and text_h <= height - pad * 2:
            image = paint_wordmark(text, None, font, height, width, pad, mark, gap, ink, accent)
            if image is not None:
                return image
    parts = split_lines(text)
    if not parts:
        return None
    for size in range(int(height * 0.36), min_font - 1, -1):
        font = load_font(size)
        first_w, first_h, _a = text_box(font, parts[0])
        second_w, second_h, _b = text_box(font, parts[1])
        width = pad + mark + gap + max(first_w, second_w) + pad
        block = first_h + second_h + 4
        if width <= max_width and block <= height - pad * 2:
            image = paint_wordmark(parts[0], parts[1], font, height, width, pad, mark, gap, ink, accent)
            if image is not None:
                return image
    return None

def save_logo(image, out_dir):
    image.save(f"{out_dir}/logo.png", "PNG", optimize=True)
    image.save(f"{out_dir}/logo.webp", "WEBP", quality=82, method=6)
    image.save(f"{out_dir}/logo.avif", "AVIF", quality=50)

def hex_rgb(value, fallback):
    color = value if isinstance(value, str) and len(value) == 7 and value.startswith("#") else fallback
    return tuple(int(color[index:index + 2], 16) for index in (1, 3, 5))

def main():
    if len(sys.argv) >= 2 and sys.argv[1] == "--wordmark":
        text, out_dir, height_text, max_css = sys.argv[2:6]
        ink = "#241816"
        accent = "#7A3044"
        args = sys.argv[6:]
        if "--ink" in args:
            ink = args[args.index("--ink") + 1]
        if "--accent" in args:
            accent = args[args.index("--accent") + 1]
        height = int(height_text)
        max_width = int(float(max_css) * height / 40)
        image = fit_wordmark(text, height, max_width, hex_rgb(ink, "#241816"), hex_rgb(accent, "#7A3044"))
        if image is None:
            print("FALLBACK")
            return
        os.makedirs(out_dir, exist_ok=True)
        save_logo(image, out_dir)
        print(f"{image.width} {image.height}")
        return
    if len(sys.argv) >= 3 and sys.argv[1] == "--icon":
        color = sys.argv[2]
        dest = sys.argv[3]
        rgb = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
        icon = Image.new("RGB", (180, 180), rgb)
        icon.save(dest, "PNG")
        return
    source, out_dir, height_text = sys.argv[1:4]
    target = int(height_text)
    image = trim(prepare(Image.open(source)))
    pad = max(4, target // 16)
    canvas = Image.new("RGBA", (image.width + pad * 2, image.height + pad * 2), (0, 0, 0, 0))
    canvas.paste(image, (pad, pad), image)
    image = canvas
    width = max(1, round(image.width * target / image.height))
    image = image.resize((width, target), Image.Resampling.LANCZOS)
    max_css = int(sys.argv[4]) if len(sys.argv) > 4 else 260
    max_width = int(max_css * target / 40)
    if image.width > max_width:
        fitted = max(1, round(image.height * max_width / image.width))
        if fitted < int(target * 0.45):
            print("FALLBACK")
            return
        image = image.resize((max_width, fitted), Image.Resampling.LANCZOS)
        frame = Image.new("RGBA", (max_width, target), (0, 0, 0, 0))
        frame.paste(image, (0, (target - fitted) // 2), image)
        image = frame
    save_logo(image, out_dir)
    print(f"{image.width} {image.height}")

if __name__ == "__main__":
    main()
