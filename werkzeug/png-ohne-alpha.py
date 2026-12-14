#!/usr/bin/env python3
"""Speichert alle PNG unter einem Ordner als RGB-PNG ohne Alphakanal (App Store nimmt keine Bilder mit Alpha).
Durchsichtige Stellen (falls es welche gibt) werden auf Weiß gelegt und gemeldet.
Aufruf: python3 werkzeug/png-ohne-alpha.py <ordner>   (braucht Pillow)"""
import pathlib, sys
from PIL import Image

wurzel = pathlib.Path(sys.argv[1]); n = 0; fehler = 0
for p in sorted(wurzel.rglob("*.png")):
    with Image.open(p) as b:
        b.load(); modus = b.mode
        if modus == "RGB":
            continue
        if "A" in b.getbands() or modus in ("P", "LA"):
            rgba = b.convert("RGBA")
            lo = rgba.getchannel("A").getextrema()[0]
            if lo < 255:
                print(f"Hinweis {p}: durchsichtige Stellen (Alpha ab {lo}) auf Weiß gelegt")
            neu = Image.new("RGB", rgba.size, (255, 255, 255)); neu.paste(rgba, mask=rgba.getchannel("A"))
        else:
            neu = b.convert("RGB")
    neu.save(p, format="PNG", optimize=True); n += 1
for p in sorted(wurzel.rglob("*.png")):
    with Image.open(p) as b:
        if b.mode != "RGB":
            print(f"➡ {p}: noch {b.mode}"); fehler += 1
print(f"RGB ohne Alpha: {n} Bilder umgewandelt, {fehler} Fehler")
sys.exit(1 if fehler else 0)
