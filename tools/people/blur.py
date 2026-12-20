"""Prepare a speaker photo for the "Why on site" quote cards.

    python3 tools/people/blur.py <source image> <name>   -> assets/people/<name>.jpg

The blur is baked into the published file (the sharp face never ships),
then the card adds only a light CSS blur. 960px wide, JPEG q80.
"""
import sys
from PIL import Image, ImageFilter, ImageOps

src, name = sys.argv[1], sys.argv[2]
im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
w = 960
if im.width != w:
    im = im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
im = im.filter(ImageFilter.GaussianBlur(radius=22))
out = f'assets/people/{name}.jpg'
im.save(out, quality=80, optimize=True, progressive=True)
print(out, im.size)
