# Make data/land.jpg, the colours of the land, from NASA's Blue Marble (public domain; a 4096x2048 copy ships in
# the three-globe npm package as example/img/earth-blue-marble.jpg):
#   python3 Whereabouts/tools/make-land.py <blue marble jpg> Whereabouts/data/land.jpg     (needs numpy, scipy, Pillow)
# Land is brightened into clear greens, tans and whites; lakes become one flat blue; the sea is painted over
# with the colour of the nearest land, so the coastline (drawn from the country shapes) never shows a dark fringe.
import sys, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB').resize((2048, 1024), Image.LANCZOS)
a = np.asarray(im).astype(np.float32) / 255
r, g, b = a[..., 0], a[..., 1], a[..., 2]
water = ((b > r * 1.15) & (b > g * 1.02) & (r < 0.45)) | (a.max(axis=2) < 0.07)
water = nd.binary_opening(water, iterations=1)
lab, n = nd.label(water)
size = nd.sum(water, lab, range(1, n + 1))
big = np.zeros(n + 1, bool); big[1:] = size > 6000
sea = big[lab]; lake = water & ~sea
# Grade the land: lift the shadows, then push the colour.
land = a ** 0.55
grey = land.mean(axis=2, keepdims=True)
land = np.clip(grey + (land - grey) * 1.5, 0, 1)
land = land * np.array([1.0, 1.06, 0.9]) + np.array([0.03, 0.04, 0.0])
land = np.clip(land, 0, 1)
land[lake] = np.array([0.20, 0.42, 0.60])
# Sea pixels take the colour of the nearest land pixel.
# The shore itself is a murky mix of both, so the colour comes from a few pixels inland.
far = nd.binary_dilation(water, iterations=3)
far &= nd.binary_dilation(~far, iterations=40) | sea  # tiny islands keep what they have
land[lake & ~sea] = np.array([0.20, 0.42, 0.60])
idx = nd.distance_transform_edt(sea | (far & ~lake), return_distances=False, return_indices=True)
land = land[idx[0], idx[1]]
res = Image.fromarray((land * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
res.save(out, quality=84, optimize=True)
