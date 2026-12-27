import json
import math
import os
import struct
import urllib.request
import zlib

os.makedirs("vendor/three", exist_ok=True)
os.makedirs("data", exist_ok=True)

HEADERS = {"User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64)"}


def download_file(url, dest):
    print(f"Downloading {url} -> {dest}")
    req = urllib.request.Request(url, headers=HEADERS)
    with urllib.request.urlopen(req, timeout=30) as resp:
        data = resp.read()
    with open(dest, "wb") as f:
        f.write(data)
    print(f"  Saved {len(data)} bytes")


# 1. Download Three.js core and OrbitControls (patched import)
download_file(
    "https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.module.min.js",
    "vendor/three/three.module.min.js",
)
download_file(
    "https://cdn.jsdelivr.net/npm/three@0.172.0/build/three.core.min.js",
    "vendor/three/three.core.min.js",
)
download_file(
    "https://cdn.jsdelivr.net/npm/three@0.172.0/examples/jsm/controls/OrbitControls.js",
    "vendor/three/OrbitControls.js",
)

# 2. Download Taiwan County GeoJSON (simplified/clean)
geojson_urls = [
    "https://raw.githubusercontent.com/g0v/twgeojson/master/json/twCounty2010.geo.json",
    "https://raw.githubusercontent.com/codeforamerica/click_that_hood/master/public/data/taiwan.geojson",
]
geojson_saved = False
for url in geojson_urls:
    try:
        download_file(url, "data/taiwan-counties.geojson")
        geojson_saved = True
        break
    except Exception as e:
        print(f"  Failed {url}: {e}")

if not geojson_saved:
    raise RuntimeError("Could not download Taiwan county GeoJSON")


# 3. Pure-Python PNG decoder for AWS Mapzen Terrarium tiles
def decode_png_rgb(png_bytes):
    if png_bytes[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError("Not a PNG")
    pos = 8
    width = height = 0
    bit_depth = color_type = 0
    idat = bytearray()
    while pos < len(png_bytes):
        length = struct.unpack(">I", png_bytes[pos : pos + 4])[0]
        chunk_type = png_bytes[pos + 4 : pos + 8]
        chunk_data = png_bytes[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if chunk_type == b"IHDR":
            width, height, bit_depth, color_type = struct.unpack(">IIBB", chunk_data[:10])
        elif chunk_type == b"IDAT":
            idat.extend(chunk_data)
        elif chunk_type == b"IEND":
            break

    raw = zlib.decompress(bytes(idat))
    bpp = 3 if color_type == 2 else (4 if color_type == 6 else 1)
    stride = width * bpp
    pixels = bytearray(height * stride)

    def paeth(a, b, c):
        p = a + b - c
        pa = abs(p - a)
        pb = abs(p - b)
        pc = abs(p - c)
        if pa <= pb and pa <= pc:
            return a
        if pb <= pc:
            return b
        return c

    in_pos = 0
    for y in range(height):
        ftype = raw[in_pos]
        in_pos += 1
        row_start = y * stride
        prev_start = (y - 1) * stride
        for x in range(stride):
            val = raw[in_pos]
            in_pos += 1
            a = pixels[row_start + x - bpp] if x >= bpp else 0
            b = pixels[prev_start + x] if y > 0 else 0
            c = pixels[prev_start + x - bpp] if (y > 0 and x >= bpp) else 0
            if ftype == 0:
                recon = val
            elif ftype == 1:
                recon = (val + a) & 0xFF
            elif ftype == 2:
                recon = (val + b) & 0xFF
            elif ftype == 3:
                recon = (val + ((a + b) >> 1)) & 0xFF
            elif ftype == 4:
                recon = (val + paeth(a, b, c)) & 0xFF
            else:
                raise ValueError(f"Unsupported PNG filter {ftype}")
            pixels[row_start + x] = recon
    return width, height, bpp, pixels


def latlon_to_tile(lat, lon, z):
    lat_rad = math.radians(lat)
    n = 2.0 ** z
    xtile = (lon + 180.0) / 360.0 * n
    ytile = (1.0 - math.asinh(math.tan(lat_rad)) / math.pi) / 2.0 * n
    return xtile, ytile


# Taiwan bounding box (covering main island + Penghu + Xiaoliuqiu + Green Island + Orchid Island)
MIN_LON, MAX_LON = 119.3, 122.1
MIN_LAT, MAX_LAT = 21.85, 25.35
COLS = 180
ROWS = 220
ZOOM = 9

tile_cache = {}


def get_elevation(lat, lon):
    xt, yt = latlon_to_tile(lat, lon, ZOOM)
    tx = int(math.floor(xt))
    ty = int(math.floor(yt))
    px = min(255, max(0, int((xt - tx) * 256)))
    py = min(255, max(0, int((yt - ty) * 256)))
    key = (tx, ty)
    if key not in tile_cache:
        url = f"https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{ZOOM}/{tx}/{ty}.png"
        print(f"Fetching DEM tile {ZOOM}/{tx}/{ty}...")
        req = urllib.request.Request(url, headers=HEADERS)
        with urllib.request.urlopen(req, timeout=30) as resp:
            tile_cache[key] = decode_png_rgb(resp.read())
    w, h, bpp, pixels = tile_cache[key]
    idx = (py * w + px) * bpp
    r, g, b = pixels[idx], pixels[idx + 1], pixels[idx + 2]
    elev = (r * 256.0 + g + b / 256.0) - 32768.0
    return elev


print("Sampling Taiwan DEM grid...")
elevations = []
max_elev = -9999.0
for r in range(ROWS):
    # row 0 = north (MAX_LAT), row ROWS-1 = south (MIN_LAT)
    lat = MAX_LAT - (r / (ROWS - 1)) * (MAX_LAT - MIN_LAT)
    for c in range(COLS):
        lon = MIN_LON + (c / (COLS - 1)) * (MAX_LON - MIN_LON)
        e = get_elevation(lat, lon)
        if e < 0:
            e = 0.0
        if e > max_elev:
            max_elev = e
        elevations.append(round(e, 1))

dem = {
    "bounds": {
        "minLon": MIN_LON,
        "maxLon": MAX_LON,
        "minLat": MIN_LAT,
        "maxLat": MAX_LAT,
    },
    "cols": COLS,
    "rows": ROWS,
    "maxElevation": round(max_elev, 1),
    "elevations": elevations,
}

with open("data/taiwan-dem.json", "w", encoding="utf-8") as f:
    json.dump(dem, f, separators=(",", ":"))
print(f"Saved data/taiwan-dem.json (max elevation: {max_elev:.1f}m, {len(elevations)} points)")
