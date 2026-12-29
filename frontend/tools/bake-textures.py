"""Prepares the skin, face and cloth textures from the Rocketbox originals (MIT licence, see static/THIRD_PARTY.txt).

The printed kit, sponsor, badge and numbers are thrown away. Only the cloth folds and the outline of the
piping are kept, so the app can colour the kit itself. Run: python bake-textures.py <folder with the originals>
"""
import json
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

RAW, OUT = Path(sys.argv[1]), Path(__file__).parent.parent / "src" / "athlete"
OUT.mkdir(exist_ok=True)
HEADS = {"0": "m301", "1": "m300", "2": "m024", "3": "m007"}


def read(name, size=1024):
    return Image.open(RAW / f"{name}.tga").convert("RGB").resize((size, size), Image.LANCZOS)


def blur(a, r):
    fy, fx = np.fft.fftfreq(a.shape[0])[:, None], np.fft.rfftfreq(a.shape[1])[None]
    return np.fft.irfft2(np.fft.rfft2(a) * np.exp(-2 * (np.pi * r) ** 2 * (fx**2 + fy**2)), a.shape)


def gray(a):
    return Image.fromarray(np.clip(np.rint(a), 0, 255).astype(np.uint8), "L")


def planes(images, name, quality):
    """Store grey pictures side by side, because WebP blurs colour but keeps brightness sharp."""
    w, h = images[0].size
    sheet = Image.new("L", (w * len(images), h))
    for i, im in enumerate(images):
        sheet.paste(im, (w * i, 0))
    sheet.save(OUT / name, quality=quality, method=6)


def body():
    raw = np.asarray(Image.open(RAW / "m300_body_color.tga").convert("RGB")).astype(np.float32)
    n = raw.shape[0]
    y, x = np.mgrid[0:n, 0:n] / n
    r, g, b = raw[..., 0], raw[..., 1], raw[..., 2]
    light = raw.mean(2)
    centre = (x > 0.33) & (x < 0.67)
    # Orange piping, collar, cuffs and hems, but not the sponsor's name
    orange = (r > 70) & (r - g > 50) & (r - g > 2.2 * (g - b)) & (g < 0.45 * r)
    orange &= ~((x > 0.41) & (x < 0.59) & (y > 0.605) & (y < 0.7)) & ~((y > 0.206) & (y < 0.32) & ~centre) & (y < 0.62)
    orange = np.asarray(Image.fromarray((orange * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(5)).filter(ImageFilter.MinFilter(5))) > 0
    swoosh = (light > 110) & (y < 0.178) & ((x > 0.115) & (x < 0.19) | (x > 0.81) & (x < 0.885)) & ~((x > 0.15) & (y > 0.142) & (x < 0.5))
    bands = (light < 90) & (y > 0.34) & (y < 0.47) & ((x < 0.262) | (x > 0.738))
    trim = blur((orange | swoosh | bands).astype(np.float64) * 255, 2.6)
    # The front and back panel between the piping carries the stripes. Fill outwards from the middle of the chest and back.
    small = 512
    wall = np.asarray(Image.fromarray(((orange) * 255).astype(np.uint8)).resize((small, small), Image.BOX)) > 40
    yy, xx = np.mgrid[0:small, 0:small] / small
    free = ~wall & (xx > 0.345) & (xx < 0.655) & (yy > 0.005) & (yy < 0.93)
    panel = np.zeros_like(free)
    panel[int(0.75 * small), small // 2] = panel[int(0.25 * small), small // 2] = True
    while True:
        grown = panel.copy()
        grown[1:] |= panel[:-1]; grown[:-1] |= panel[1:]; grown[:, 1:] |= panel[:, :-1]; grown[:, :-1] |= panel[:, 1:]
        grown &= free
        if (grown == panel).all():
            break
        panel = grown
    half = small // 2
    panel[:, half:] = panel[:, :half][:, ::-1]  # both sides are the same
    grown = np.asarray(Image.fromarray((panel * 255).astype(np.uint8)).filter(ImageFilter.MaxFilter(7)))
    picture = read("m300_body_normal")
    # Smooth away the thin outlines that the printed sponsor and stripes left in the shirt
    picture.paste(picture.crop((345, 20, 680, 900)).filter(ImageFilter.MedianFilter(9)).filter(ImageFilter.GaussianBlur(1)), (345, 20))
    normal = np.asarray(picture).astype(np.float32) - 127.5
    # Folds darken where the surface dips. A dip is where neighbouring directions lean together.
    dip = sum(blur(np.gradient(normal[..., 0], axis=1) - np.gradient(normal[..., 1], axis=0), s) * s for s in (1.5, 4, 9))
    fold = np.clip(215 - dip * 0.8, 110, 255)
    planes([gray(normal[..., 0] + 127.5), gray(normal[..., 1] + 127.5), gray(fold), gray(trim).resize((1024, 1024), Image.BOX), gray(grown).resize((1024, 1024), Image.BILINEAR)], "body.webp", 82)
    skin = read("m300_body_color")
    cloth = Image.new("L", (1024, 1024), 0)
    for box in [(0, 0, 1024, 208), (0, 322, 1024, 585), (290, 0, 734, 1024)]:
        cloth.paste(255, box)
    for box in [(230, 740, 400, 1024), (624, 740, 794, 1024)]:
        cloth.paste(0, box)
    skin.paste((128, 96, 80), mask=cloth)
    white = read("m301_body_color")  # the white boots can take any colour
    for box in [(204, 730, 402, 1024), (622, 730, 820, 1024)]:
        keep = Image.new("L", (1024, 1024), 0)
        keep.paste(255, box)
        dark = np.asarray(skin).astype(int)
        keep = Image.fromarray((np.asarray(keep) * ~((dark[..., 0] - dark[..., 2]) > 45)).astype(np.uint8))
        skin.paste(white, mask=keep)
    skin.save(OUT / "skin.webp", quality=84, method=6)
    a = np.asarray(read("m300_body_color")).astype(np.float64)[700:860, 80:200] / 255
    return (a ** 2.2).mean((0, 1))


def head(item):
    key, code = item
    im = read(f"{code}_head_color")
    im.save(OUT / f"face{key}.webp", quality=84, method=6)
    n = np.asarray(read(f"{code}_head_normal", 512))
    planes([gray(n[..., 0].astype(float)), gray(n[..., 1].astype(float))], f"face{key}n.webp", 80)
    a = np.asarray(im).astype(np.float64) / 255
    if (RAW / f"{code}_opacity_color.tga").exists():
        Image.open(RAW / f"{code}_opacity_color.tga").convert("RGBA").resize((512, 512), Image.LANCZOS).save(OUT / f"hair{key}.webp", quality=84, method=6)
    return key, (a[640:690, 400:620] ** 2.2).mean((0, 1))  # the neck, which the arms and legs must match


with ThreadPoolExecutor(5) as pool:
    base, heads = pool.submit(body), list(pool.map(head, HEADS.items()))
arms = base.result()
tones = {k: [round(float(v), 3) for v in tone / arms] for k, tone in heads}
(OUT / "tones.json").write_text(json.dumps(tones))
print(tones, {p.name: p.stat().st_size // 1024 for p in sorted(OUT.iterdir())}, "KB")
