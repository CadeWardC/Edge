# Make the colours of the land from NASA's Blue Marble: Next Generation (public domain; July 2004, with
# topography and bathymetry, 5400x2700: world.topo.bathy.200407.3x5400x2700.jpg from NASA Visible Earth):
#   python3 Whereabouts/tools/make-land.py <blue marble jpg> Whereabouts/data     (needs numpy, scipy, Pillow)
# Land is brightened into clear greens, tans and whites; lakes become one flat blue; the sea is painted over
# with the colour of the nearest land, so the coastline (drawn from the country shapes) never shows a dark fringe.
# Writes land-w.jpg and land-e.jpg (the western and eastern halves at full size, each small enough for any
# phone's graphics chip) and land-s.jpg (the whole world, small, for when the whole globe is in view).
import sys, numpy as np
from PIL import Image, ImageFilter
from scipy import ndimage as nd
Image.MAX_IMAGE_PIXELS = None
src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert('RGB')
a = np.asarray(im).astype(np.float32) / 255
r, g, b = a[..., 0], a[..., 1], a[..., 2]
k = im.width / 2048  # sizes below were tuned on a picture 2048 across
water = ((b > r * 1.15) & (b > g * 1.02) & (r < 0.45)) | (a.max(axis=2) < 0.07)
water = nd.binary_opening(water, iterations=round(k))
lab, n = nd.label(water)
size = nd.sum(water, lab, range(1, n + 1))
big = np.zeros(n + 1, bool); big[1:] = size > 6000 * k * k
sea = big[lab]; lake = water & ~sea
# Grade the land: lift the shadows, then push the colour.
land = a ** 0.55
grey = land.mean(axis=2, keepdims=True)
land = np.clip(grey + (land - grey) * 1.5, 0, 1)
land = land * np.array([1.0, 1.06, 0.9]) + np.array([0.03, 0.04, 0.0])
land = np.clip(land, 0, 1)
# The shore itself is a murky mix of both, so the colour comes from a few pixels inland.
far = nd.binary_dilation(water, iterations=2)
far &= nd.binary_dilation(~far, iterations=12) | sea  # small islands and narrow necks of land keep what they have
land[lake & ~sea] = np.array([0.20, 0.42, 0.60])
idx = nd.distance_transform_edt(sea | (far & ~lake), return_distances=False, return_indices=True)
land = land[idx[0], idx[1]]
res = Image.fromarray((land * 255).astype(np.uint8)).filter(ImageFilter.UnsharpMask(radius=2, percent=60, threshold=2))
w, h = res.size
res.crop((0, 0, w // 2, h)).save(out + '/land-w.jpg', quality=82, optimize=True)
res.crop((w // 2, 0, w, h)).save(out + '/land-e.jpg', quality=82, optimize=True)
res.resize((1024, 512), Image.LANCZOS).save(out + '/land-s.jpg', quality=84, optimize=True)
