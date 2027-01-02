"""Prepare a speaker photo for the "Why on site" quote cards.

The person stays sharp; everything behind them is blurred (portrait mode).
The card's CSS then feathers the picture into the page at the edges.

    pip install rembg onnxruntime 'opencv-contrib-python-headless<5'

    python3 tools/people/portrait.py <src> <name> [--crop x0,y0,x1,y1]
        [--keep-x x0,x1] [--place sx,fx] [--fade-y y0,y1] [--upscale models/EDSR_x4.pb]
        [--backdrop [--size 0.64] [--top 0.08] [--fade-from 0.55]]
        -> assets/people/<name>.jpg  (1920x1080 frame plus a blurred margin, JPEG q82)

--crop      region of the source to use before anything else
--keep-x    keep only the part of the person mask between these x (source
            pixels) - drops other people in the frame into the blurred background
--place     sx,fx: for a narrow photo, fit it to the frame height and put the
            person's centre (share sx of the source width) at share fx of the
            frame; the blurred background is continued sideways
--fade-y    let the person melt into the blur between these y (cropped pixels),
            like a shallow depth of field, instead of a hard cut at a table edge
--upscale   EDSR x4 model for small sources (raw.githubusercontent.com/
            Saafke/EDSR_Tensorflow/master/models/EDSR_x4.pb)
--backdrop  for studio headshots: put the person, right of centre and a bit
            smaller, on a soft navy backdrop in the site palette instead of
            the studio wall
--soft-margin  blur the margin harder and sooner, for a person cut off sharply
            at the frame's edge (keeps stretched-edge streaks from showing)
--size      with --backdrop: the person's height as a share of the frame
--top       with --backdrop: gap above the person as a share of the frame (0.08)
--fade-from with --backdrop: where (share of the person's height) the bottom
            of the cut-out starts melting into the backdrop

Used so far:
    gaidon   sa-gaidon.jpg (SiliconANGLE) --crop 0,40,2220,1289 --keep-x 1160,2220 --fade-y 760,1080
    tedrake  Walden Robotics photo via IEEE Spectrum (2000 px) --place 0.45,0.70 --fade-y 1840,2000 --soft-margin
    brooks   people.csail.mit.edu/brooks (400 px) --upscale EDSR_x4.pb --backdrop --size 0.86 --fade-from 0.8
    goldberg goldberg.berkeley.edu/ken-photos (UC Berkeley headshot, 2147 px) --crop 250,480,1850,2080 --backdrop --size 0.66 --top 0
    gaidon-portrait  adriengaidon.com (814 px) --backdrop --size 0.5 --top 0.03
"""
import argparse
import numpy as np
from PIL import Image, ImageFilter
from rembg import new_session, remove

W, H = 1920, 1080

ap = argparse.ArgumentParser()
ap.add_argument('src'); ap.add_argument('name')
ap.add_argument('--crop'); ap.add_argument('--place'); ap.add_argument('--keep-x'); ap.add_argument('--fade-y'); ap.add_argument('--upscale')
ap.add_argument('--backdrop', action='store_true'); ap.add_argument('--soft-margin', action='store_true')
ap.add_argument('--size', type=float, default=0.64); ap.add_argument('--top', type=float, default=0.08); ap.add_argument('--fade-from', type=float, default=0.55)
a = ap.parse_args()

im = Image.open(a.src).convert('RGB')
if a.crop:
    im = im.crop(tuple(int(v) for v in a.crop.split(',')))
if a.upscale:
    import cv2
    sr = cv2.dnn_superres.DnnSuperResImpl_create(); sr.readModel(a.upscale); sr.setModel('edsr', 4)
    im = Image.fromarray(sr.upsample(np.asarray(im)[:, :, ::-1])[:, :, ::-1])

mask = remove(im, session=new_session('birefnet-portrait'), only_mask=True)
m = np.asarray(mask, dtype=np.float32) / 255
if a.keep_x:
    x0, x1 = (int(v) for v in a.keep_x.split(','))
    m[:, :x0] = 0; m[:, x1:] = 0
if a.fade_y:
    y0, y1 = (int(v) for v in a.fade_y.split(','))
    t = np.clip((np.arange(m.shape[0], dtype=np.float32) - y0) / (y1 - y0), 0, 1)
    m *= (1 - t * t * (3 - 2 * t))[:, None]


def blur(arr, r):
    return np.asarray(Image.fromarray(arr).filter(ImageFilter.GaussianBlur(r)), dtype=np.float32)


if a.backdrop:
    # tighten the matte a touch so no studio-white fringe shows on the dark backdrop
    m = np.clip((m - 0.12) / 0.88, 0, 1)
    # smaller and higher than a plain crop, so the face sits clear of the quote
    # on a phone; the cut-off shoulders melt into the backdrop
    ph = int(H * a.size); pw = round(im.width * ph / im.height)
    person = np.asarray(im.resize((pw, ph), Image.LANCZOS), dtype=np.float32)
    pm = np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((pw, ph), Image.LANCZOS), dtype=np.float32) / 255
    t = np.clip((np.arange(ph, dtype=np.float32) / ph - a.fade_from) / (1 - a.fade_from), 0, 1)
    # where the source frame cut the person off at the sides, melt that edge too
    u = np.clip(np.minimum(np.arange(pw), np.arange(pw)[::-1]).astype(np.float32) / (pw * 0.14), 0, 1)
    pm = (pm * (1 - t * t * (3 - 2 * t))[:, None] * (u * u * (3 - 2 * u))[None, :])[..., None]
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    glow = np.exp(-(((xx - W * 0.74) / (W * 0.42)) ** 2 + ((yy - H * 0.30) / (H * 0.75)) ** 2))[..., None]
    out = np.array([15, 23, 42], np.float32) * (1 - glow) + np.array([37, 72, 160], np.float32) * glow
    cx = int(W * 0.74) - pw // 2; top = int(H * a.top)
    region = out[top:top + ph, cx:cx + pw]
    out[top:top + ph, cx:cx + pw] = person * pm + region * (1 - pm)
else:
    rgb = np.asarray(im, dtype=np.float32)
    bgw = 1 - m
    r = im.width / 70
    # blur only the background so the person does not bleed into it
    num = np.stack([blur(np.clip(rgb[..., c] * bgw, 0, 255).astype(np.uint8), r) for c in range(3)], -1)
    den = blur((bgw * 255).astype(np.uint8), r)[..., None] / 255
    bg = np.where(den > 0.02, num / np.maximum(den, 1e-3), blur(np.asarray(im), r))
    out = rgb * m[..., None] + bg * (1 - m[..., None])
    if a.place:
        # a narrow (e.g. square) photo: fit its height to the frame, put the
        # person's centre (source share sx) at frame share fx, and continue its
        # blurred background sideways to fill the 16:9 frame
        sx, fx = (float(v) for v in a.place.split(','))
        w = round(im.width * H / im.height)
        img = np.asarray(Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).resize((w, H), Image.LANCZOS), dtype=np.float32)
        x0 = int(fx * W - sx * w)
        l, r = max(x0, 0), max(W - (x0 + w), 0)
        wide = np.pad(img, ((0, 0), (l, r), (0, 0)), mode='edge')[:, max(-x0, 0):max(-x0, 0) + W]
        soft = blur(np.clip(wide, 0, 255).astype(np.uint8), 120)
        xs = np.arange(W, dtype=np.float32)
        k = np.clip(np.maximum((l - xs) / (0.25 * W), (xs - (W - r)) / (0.25 * W)) + 0.35 * ((xs < l) | (xs >= W - r)), 0, 1)
        k = (k * k * (3 - 2 * k))[None, :, None]
        out = wide * (1 - k) + soft * k
    else:
        out = np.asarray(Image.fromarray(np.clip(out, 0, 255).astype(np.uint8)).resize((W, H), Image.LANCZOS), dtype=np.float32)

# Margin around the frame (PX of the width each side, PY of the height top and
# bottom), filled by stretching the frame's edge pixels and blurring hard. The
# card's photo layer reaches this far past the card (min.css: .vo-photo inset)
# and fades out over it, so the person keeps their size while the picture
# melts into the page over a long distance.
PX, PY = 0.12, 0.24
px, py = int(W * PX), int(H * PY)
pad = np.pad(out, ((py, py), (px, px), (0, 0)), mode='edge')
soft = blur(np.clip(pad, 0, 255).astype(np.uint8), 110 if a.soft_margin else 48)
yy, xx = np.mgrid[0:pad.shape[0], 0:pad.shape[1]].astype(np.float32)
dx = np.maximum(np.maximum(px - xx, xx - (px + W - 1)), 0) / px
dy = np.maximum(np.maximum(py - yy, yy - (py + H - 1)), 0) / py
k = np.clip(np.maximum(dx, dy) * (4 if a.soft_margin else 2.5), 0, 1)[..., None]
k = k * k * (3 - 2 * k)
out = pad * (1 - k) + soft * k

res = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
path = f'assets/people/{a.name}.jpg'
res.save(path, quality=82, optimize=True, progressive=True)
print(path, res.size)
