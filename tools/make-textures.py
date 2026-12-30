#!/usr/bin/env python3
"""Builds the game's texture set. Sources (see ASSET_LICENSES.md) are passed as a folder; everything else is drawn here."""
import sys, numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage as nd
SRC, OUT = sys.argv[1], sys.argv[2]
rng = np.random.default_rng(7)
def load(p): return np.asarray(Image.open(f'{SRC}/{p}').convert('RGB')).astype(np.float32) / 255
def save(a, n, q=88): Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).save(f'{OUT}/{n}', quality=q)
def normal(h, s): # height -> tangent normal (wraps)
    dx = (np.roll(h, -1, 1) - np.roll(h, 1, 1)) * s; dy = (np.roll(h, -1, 0) - np.roll(h, 1, 0)) * s
    l = np.sqrt(dx * dx + dy * dy + 1); return np.stack([-dx / l * .5 + .5, dy / l * .5 + .5, 1 / l * .5 + .5], -1)
def quilt(src, region, N=1024, P=192): # crack-free tile from random feathered patches of one region
    x0, y0, x1, y1 = region; C = src.shape[2]; acc = np.zeros((N, N, C), np.float32); w = np.zeros((N, N, 1), np.float32)
    r = np.linspace(-1, 1, P); m = np.clip(1.15 - np.maximum(*np.meshgrid(np.abs(r), np.abs(r))), 0, 1)[..., None] ** 2 + 1e-4; mean = src[y0:y1, x0:x1].mean((0, 1))
    for _ in range(900):
        sx, sy = rng.integers(x0, x1 - P), rng.integers(y0, y1 - P); p = src[sy:sy + P, sx:sx + P]; p = p - nd.uniform_filter(p, (P, P, 1)).mean((0, 1)) * .8 + mean * .8
        dx, dy = rng.integers(0, N, 2); ix = (np.arange(P) + dx) % N; iy = (np.arange(P) + dy) % N; k = m * rng.uniform(.05, 1) ** 3
        g = np.ix_(iy, ix); keep = (k > w[g]); a = acc[g]; ww = w[g]; b = np.clip((k - ww) * 40 + .5, 0, 1); acc[g] = a * (1 - b) + p * b; w[g] = np.maximum(ww, k)
    return acc
d = load('asphalt_02_diff_1k.jpg'); r = load('asphalt_02_rough_1k.jpg')
both = np.concatenate([d, r[..., :1]], -1); clean = quilt(both, (170, 0, 620, 1024))
g = clean[..., :3].mean(-1); save(clean[..., :3] / g.mean() * .17 ** (1 / 2.2) * .98, 'asphalt.jpg')
n = normal(g - nd.gaussian_filter(g, 12, mode='wrap'), 2.2); save(np.stack([n[..., 0], n[..., 1], np.clip(clean[..., 3], 0, 1)], -1), 'asphalt_nr.webp', 92)
# cracks mask from the original scan
L = d.mean(-1); crack = np.clip((nd.gaussian_filter(L, 14, mode='wrap') - nd.gaussian_filter(L, 1.2, mode='wrap')) * 9 - .35, 0, 1); save(np.stack([crack] * 3, -1), 'cracks.webp', 80)
gr = load('grasslight-big.jpg'); gr = np.asarray(Image.fromarray((gr * 255).astype(np.uint8)).resize((1024, 1024), 3)).astype(np.float32) / 255
lum = gr.mean(-1, keepdims=True); gr = lum * .62 + gr * .38; gr *= np.array([.80, .86, .58]); save(gr, 'grass.jpg')
sd = load('sand.jpg'); sd = np.asarray(Image.fromarray((sd * 255).astype(np.uint8)).resize((512, 512), 3)).astype(np.float32) / 255; ls = sd.mean(-1, keepdims=True); save((ls * .6 + sd * .4) * np.array([1.02, 1, .95]), 'sand.jpg')
def fbm(N, octs, base=4): # spectral noise: tiles perfectly
    f = np.hypot(np.fft.fftfreq(N)[:, None], np.fft.fftfreq(N)[None]) * N; amp = np.where(f < base * .5, 0, 1 / np.maximum(f, 1) ** 1.65); amp[0, 0] = 0
    z = np.fft.ifft2(amp * np.exp(2j * np.pi * rng.random((N, N)))).real; z = (z - z.mean()) / z.std(); return np.clip(z * .19 + .5, 0, 1).astype(np.float32)
# noise: r = broad fbm, g = fine fbm, b = streaks
a, b = fbm(512, 5, 3), fbm(512, 7, 24); s = nd.gaussian_filter1d(rng.random((512, 512)), 24, 0, mode='wrap'); s = nd.gaussian_filter1d(s, .8, 1, mode='wrap'); nz = lambda v: (v - v.min()) / np.ptp(v)
save(np.stack([a, b, nz(s)], -1), 'noise.png')
Image.open(f'{SRC}/waternormals.jpg').resize((512, 512), 3).save(f'{OUT}/water_n.jpg', quality=90)
# palm frond: a rachis with drooping leaflets, drawn at 4x and reduced
def frond(W, H, dry=0):
    k = 4; im = Image.new('RGBA', (W * k, H * k), (0, 0, 0, 0)); dr = ImageDraw.Draw(im); cx = W * k / 2
    for i in range(150):
        t = i / 150; y = H * k * (.985 - t * .94); ln = W * k * .49 * (np.sin(np.pi * min(1, t * .93 + .10)) ** .55) * rng.uniform(.88, 1.03)
        for sd_ in (-1, 1):
            up = (.38 + .5 * t) * ln * rng.uniform(.85, 1.15); x1 = cx + sd_ * ln * .93; y1 = y - up; w = W * k * .0105 * (1.15 - t * .5); mx, my = (cx * .45 + x1 * .55), (y * .45 + y1 * .55) - up * .10
            v = rng.uniform(.72, 1.12); c = (int(70 * v + 25 * t), int(92 * v + 16 * t), int(36 * v)) if not dry else (int(140 * v), int(112 * v), int(70 * v))
            nx, ny = -(y1 - y), (x1 - cx); l = np.hypot(nx, ny) + 1e-6; nx, ny = nx / l * w, ny / l * w
            dr.polygon([(cx, y + w * .5), (mx + nx, my + ny), (x1, y1), (mx - nx, my - ny), (cx, y - w * .5)], fill=c + (255,)); c2 = tuple(int(q * .72) for q in c); dr.line([(cx, y), (mx, my), (x1, y1)], fill=c2 + (255,), width=max(1, int(w * .28)))
    dr.polygon([(cx - W * k * .017, H * k), (cx + W * k * .017, H * k), (cx + 2, H * k * .05), (cx - 2, H * k * .05)], fill=(128, 128, 70, 255)); return im.resize((W, H), 1)
F = Image.new('RGBA', (512, 1024), (0, 0, 0, 0)); F.paste(frond(512, 1024), (0, 0))
def bleed(im): # spread colour under transparent pixels so mipmaps do not get dark fringes
    a = np.asarray(im).astype(np.float32); al = a[..., 3:] / 255; acc = a[..., :3] * al; w = al.copy(); col = acc.copy()
    for s_ in (2, 6, 18, 60): wb = np.stack([nd.gaussian_filter(w[..., 0], s_)], -1); cb = np.stack([nd.gaussian_filter(acc[..., i], s_) for i in range(3)], -1); m = (col.sum(-1, keepdims=True) == 0) | (al < .02); col = np.where(m & (wb > 1e-3), cb / np.maximum(wb, 1e-3), col)
    col = np.where(al > .02, a[..., :3], col); return Image.fromarray(np.concatenate([col, a[..., 3:]], -1).clip(0, 255).astype(np.uint8))
bleed(F).save(f'{OUT}/palm.webp', quality=86)
lf = Image.open(f'{SRC}/oak_color.png').convert('RGBA').resize((512, 512), 1); lfa = np.asarray(lf).astype(np.float32); m = lfa[..., :3].mean(-1, keepdims=True); lfa[..., :3] = (m * .45 + lfa[..., :3] * .55) * np.array([.66, .72, .55]); bleed(Image.fromarray(lfa.clip(0, 255).astype(np.uint8))).save(f'{OUT}/leaf.webp', quality=86)
Image.open(f'{SRC}/oak_color_1k.jpg').resize((256, 512), 1).save(f'{OUT}/bark.jpg', quality=86)
# palm bark: ring scars
y, x = np.mgrid[0:512, 0:256]; ring = (np.sin((y + 5 * np.sin(x / 256 * 6.283 * 2) + 3 * np.sin(x / 256 * 6.283 * 5)) / 512 * 6.283 * 16) * .5 + .5) ** 6; f = nz(fbm(512, 7, 8))[:, :256]; v = .50 + .16 * f - .16 * ring; save(np.stack([v * 1.0, v * .95, v * .86], -1), 'palmbark.jpg')
print('textures done')
