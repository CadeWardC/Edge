#!/usr/bin/env python3
"""Draws Tally's app icon (money in beside money out) into Tally/Assets.xcassets."""
import os
from PIL import Image, ImageDraw

S = 1024
img = Image.new("RGB", (S, S), (16, 32, 58))
d = ImageDraw.Draw(img)
base = 770
for x, top, color in [(252, 250, (51, 140, 237)), (540, 430, (244, 114, 48))]:
    d.rounded_rectangle((x, top, x + 232, base), radius=44, fill=color)
    d.rectangle((x, base - 60, x + 232, base), fill=color)
d.rounded_rectangle((180, base + 24, S - 180, base + 48), radius=12, fill=(214, 224, 240))

out = os.path.join(os.path.dirname(__file__), "..", "Tally", "Assets.xcassets", "AppIcon.appiconset", "AppIcon.png")
img.save(out)
print("wrote", os.path.normpath(out))
