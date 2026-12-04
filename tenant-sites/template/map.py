"""Build one static map for a location and cache it.

Tiles are downloaded once from OpenStreetMap, with a named User-Agent,
then written under tenant-sites/assets. Pages never request tiles.
"""

import math
import os
import time
import urllib.request
from PIL import Image, ImageDraw

ROOT = os.path.join(os.path.dirname(__file__), "..", "assets", "locations")
AGENT = "OhLaLaTenantSites/1.0 (static map build; https://ohlalasalonstudio.com)"
TILE = 256
ZOOM = 16
WIDTH = 640
HEIGHT = 420


def tile_xy(lat, lng, zoom):
    n = 2 ** zoom
    x = (lng + 180.0) / 360.0 * n
    lat_rad = math.radians(lat)
    y = (1 - math.log(math.tan(lat_rad) + 1 / math.cos(lat_rad)) / math.pi) / 2 * n
    return x, y


def fetch(url):
    request = urllib.request.Request(url, headers={"User-Agent": AGENT})
    with urllib.request.urlopen(request, timeout=30) as response:
        return response.read()


def build(lat, lng, dest_dir):
    os.makedirs(dest_dir, exist_ok=True)
    webp = os.path.join(dest_dir, "map.webp")
    avif = os.path.join(dest_dir, "map.avif")
    if os.path.exists(webp) and os.path.exists(avif) and "--force" not in os.sys.argv:
        print(f"cached {webp}")
        return
    center_x, center_y = tile_xy(lat, lng, ZOOM)
    tile_x = math.floor(center_x)
    tile_y = math.floor(center_y)
    canvas = Image.new("RGB", (TILE * 3, TILE * 3))
    for row in range(3):
        for col in range(3):
            tx = tile_x - 1 + col
            ty = tile_y - 1 + row
            url = f"https://tile.openstreetmap.org/{ZOOM}/{tx}/{ty}.png"
            raw = fetch(url)
            path = os.path.join(dest_dir, f"_z{ZOOM}_{tx}_{ty}.png")
            with open(path, "wb") as handle:
                handle.write(raw)
            canvas.paste(Image.open(path).convert("RGB"), (col * TILE, row * TILE))
            time.sleep(1.1)
    px = (center_x - (tile_x - 1)) * TILE
    py = (center_y - (tile_y - 1)) * TILE
    left = max(0, min(canvas.width - WIDTH, round(px - WIDTH / 2)))
    top = max(0, min(canvas.height - HEIGHT, round(py - HEIGHT / 2)))
    image = canvas.crop((left, top, left + WIDTH, top + HEIGHT))
    draw = ImageDraw.Draw(image)
    pin_x = px - left
    pin_y = py - top
    draw.ellipse((pin_x - 8, pin_y - 8, pin_x + 8, pin_y + 8), fill=(110, 47, 42), outline=(255, 248, 244), width=3)
    credit = "© OpenStreetMap contributors"
    draw.rectangle((8, HEIGHT - 28, 8 + 8 * len(credit), HEIGHT - 8), fill=(255, 248, 244))
    draw.text((12, HEIGHT - 24), credit, fill=(27, 25, 22))
    image.save(webp, "WEBP", quality=80, method=6)
    image.save(avif, "AVIF", quality=50)
    for name in os.listdir(dest_dir):
        if name.startswith("_"):
            os.remove(os.path.join(dest_dir, name))
    print(f"{image.width} {image.height} {webp}")


if __name__ == "__main__":
    import sys
    lat, lng = float(sys.argv[1]), float(sys.argv[2])
    out = sys.argv[3] if len(sys.argv) > 3 else os.path.join(ROOT, "summerville")
    build(lat, lng, out)
