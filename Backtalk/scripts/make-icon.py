#!/usr/bin/env python3
"""Draws Backtalk's app icon (a waveform running into a backwards arrow) into Backtalk/Assets.xcassets."""
import os
from PIL import Image, ImageDraw

S = 1024
img = Image.new("RGB", (S, S))
px = img.load()
top, bottom = (70, 38, 150), (22, 14, 60)
for y in range(S):
    t = y / (S - 1)
    c = tuple(int(top[i] + (bottom[i] - top[i]) * t) for i in range(3))
    for x in range(S):
        px[x, y] = c
d = ImageDraw.Draw(img, "RGBA")
cream, gold = (255, 248, 235, 255), (255, 200, 87, 255)
# the arrow head, pointing left
d.polygon([(150, 512), (400, 330), (400, 694)], fill=gold)
# the sound, loud near the arrow and fading away from it
heights = [150, 420, 250, 560, 330, 210, 110]
x, w, gap = 450, 46, 28
for h in heights:
    d.rounded_rectangle((x, 512 - h / 2, x + w, 512 + h / 2), radius=w / 2, fill=cream)
    x += w + gap
out = os.path.join(os.path.dirname(__file__), "..", "Backtalk", "Assets.xcassets", "AppIcon.appiconset", "AppIcon.png")
img.save(out)
print("wrote", os.path.normpath(out))
