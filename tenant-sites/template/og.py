import sys
from PIL import Image, ImageDraw, ImageFont

src, dest, name, bg, ink, example = sys.argv[1:7]
logo = sys.argv[7] if len(sys.argv) > 7 and sys.argv[7] else ""
photo = Image.open(src).convert("RGB")
width, height = 1200, 630
scale = max(width / photo.width, (height - 120) / photo.height)
resized = photo.resize((int(photo.width * scale), int(photo.height * scale)))
left = (resized.width - width) // 2
top = (resized.height - (height - 120)) // 2
crop = resized.crop((left, top, left + width, top + height - 120))
canvas = Image.new("RGB", (width, height), bg)
canvas.paste(crop, (0, 0))
draw = ImageDraw.Draw(canvas)
draw.rectangle((0, height - 120, width, height), fill=bg)
try:
    font = ImageFont.load_default(42)
except TypeError:
    font = ImageFont.load_default()
text_x = 48
if logo:
    mark = Image.open(logo).convert("RGBA")
    target = 78
    mark = mark.resize((int(mark.width * target / mark.height), target))
    canvas.paste(mark, (36, height - 120 + (120 - target) // 2), mark)
    text_x = 36 + mark.width + 28
draw.text((text_x, height - 84), name[:42], fill=ink, font=font)
if example == "1":
    try:
        small = ImageFont.load_default(22)
    except TypeError:
        small = ImageFont.load_default()
    label = "EXAMPLE PHOTO"
    box = draw.textbbox((0, 0), label, font=small)
    pad = 14
    x, y = 36, height - 120 - (box[3] - box[1]) - 28
    draw.rounded_rectangle((x, y, x + (box[2] - box[0]) + pad * 2, y + (box[3] - box[1]) + pad), radius=6, fill="#1B1916")
    draw.text((x + pad, y + pad // 2), label, fill="#FFF8F4", font=small)
canvas.save(dest, "PNG")
