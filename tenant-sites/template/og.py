import sys
from PIL import Image, ImageDraw, ImageFont

src, dest, name, bg, ink = sys.argv[1:6]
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
draw.text((48, height - 84), name[:42], fill=ink, font=font)
canvas.save(dest, "PNG")
