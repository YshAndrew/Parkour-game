import os, json
from collections import deque
import numpy as np
from PIL import Image, ImageDraw

ROOT = r"D:\files\code\Parkour-game"
OUT_PUB = os.path.join(ROOT, "public", "assets", "art")
os.makedirs(OUT_PUB, exist_ok=True)


def components_mask(alpha, keep_ratio=0.02, min_area=20):
    h, w = alpha.shape
    sh, sw = h // 4, w // 4
    small = alpha[:sh*4, :sw*4].reshape(sh, 4, sw, 4).mean(axis=(1, 3)) > 100
    seen = np.zeros_like(small, dtype=bool)
    comps = []
    for y in range(sh):
        for x in range(sw):
            if small[y, x] and not seen[y, x]:
                stack = [(y, x)]
                seen[y, x] = True
                cells = []
                while stack:
                    cy, cx = stack.pop()
                    cells.append((cy, cx))
                    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < sh and 0 <= nx < sw and small[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            stack.append((ny, nx))
                comps.append(cells)
    if not comps:
        return alpha > 128
    comps.sort(key=len, reverse=True)
    keep = np.zeros_like(small, dtype=bool)
    main_n = len(comps[0])
    for cells in comps:
        if len(cells) < max(min_area, main_n * keep_ratio):
            continue
        for cy, cx in cells:
            keep[cy, cx] = True
    return np.repeat(np.repeat(keep, 4, axis=0), 4, axis=1)


def key_magenta(im):
    """Binary chroma key on opaque props: border-estimated magenta + border flood fill."""
    arr = np.array(im.convert("RGBA"))
    h, w = arr.shape[:2]
    ring = np.concatenate([
        arr[:14, :, :3].reshape(-1, 3), arr[-14:, :, :3].reshape(-1, 3),
        arr[:, :14, :3].reshape(-1, 3), arr[:, -14:, :3].reshape(-1, 3),
    ], axis=0)
    bg = np.median(ring, axis=0)
    rgb = arr[..., :3].astype(np.float32)
    dist = np.sqrt(np.sum((rgb - bg[None, None, :]) ** 2, axis=2))
    cand = dist < 105
    visited = np.zeros((h, w), dtype=bool)
    dq = deque()
    for x in range(w):
        for y in (0, h - 1):
            if cand[y, x] and not visited[y, x]:
                visited[y, x] = True
                dq.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if cand[y, x] and not visited[y, x]:
                visited[y, x] = True
                dq.append((y, x))
    while dq:
        cy, cx = dq.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = cy + dy, cx + dx
            if 0 <= ny < h and 0 <= nx < w and cand[ny, nx] and not visited[ny, nx]:
                visited[ny, nx] = True
                dq.append((ny, nx))
    fg = ~visited
    arr[..., 3] = np.where(fg, 255, 0).astype(np.uint8)
    arr[..., 3] = np.where(components_mask(arr[..., 3], keep_ratio=0.005, min_area=30), arr[..., 3], 0)
    return arr


def cell_crops(keyed, rows, cols, pad=4):
    H, W = keyed.shape[:2]
    ch, cw = H // rows, W // cols
    crops = []
    for r in range(rows):
        for c in range(cols):
            sub = keyed[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw].copy()
            keep = components_mask(sub[..., 3], keep_ratio=0.04, min_area=20)
            sub[..., 3] = np.where(keep, sub[..., 3], 0)
            ys, xs = np.where(sub[..., 3] > 128)
            if len(xs) == 0:
                crops.append(Image.new("RGBA", (8, 8), (0, 0, 0, 0)))
                continue
            x0, x1 = max(0, xs.min() - pad), min(cw, xs.max() + pad + 1)
            y0, y1 = max(0, ys.min() - pad), min(ch, ys.max() + pad + 1)
            sub_c = sub[y0:y1, x0:x1].copy()
            sub_c[..., 3] = np.where(sub_c[..., 3] > 128, 255, 0).astype(np.uint8)
            rgb = sub_c[..., :3].astype(np.float32)
            mag = (rgb[..., 0] > 190) & (rgb[..., 2] > 160) & (rgb[..., 1] < 95)
            sub_c[..., 3][mag] = 0
            ys2, xs2 = np.where(sub_c[..., 3] > 128)
            sub_c = sub_c[max(0, ys2.min() - 1):min(sub_c.shape[0], ys2.max() + 2),
                          max(0, xs2.min() - 1):min(sub_c.shape[1], xs2.max() + 2)]
            crops.append(Image.fromarray(sub_c, "RGBA"))
    return crops


def kmeans_palette(rgb, k):
    n = len(rgb)
    if n == 0:
        return np.zeros((1, 3), dtype=np.uint8)
    rng = np.random.default_rng(42)
    centers = [rgb[int(rng.integers(n))]]
    for _ in range(1, k):
        d2 = np.min([np.sum((rgb - c) ** 2, axis=1) for c in centers], axis=0)
        if d2.sum() < 1e-3:
            centers.append(rgb[int(rng.integers(n))])
        else:
            probs = d2 / d2.sum()
            centers.append(rgb[int(rng.choice(n, p=probs))])
    centers = np.array(centers, dtype=np.float32)
    for _ in range(18):
        dist = np.sum((rgb[:, None, :] - centers[None, :, :]) ** 2, axis=2)
        lab = np.argmin(dist, axis=1)
        for j in range(k):
            m = lab == j
            if m.any():
                centers[j] = rgb[m].mean(axis=0)
    lum = centers[:, 0] * 0.299 + centers[:, 1] * 0.587 + centers[:, 2] * 0.114
    centers = centers[np.argsort(lum)]
    return np.clip(np.round(centers), 0, 255).astype(np.uint8)


def pixelize(im, size, colors=5, outline=True, alpha_thresh=150):
    w, h = size
    src = np.array(im.convert("RGBA"), dtype=np.float32)
    a = src[..., 3:4] / 255.0
    prem = src[..., :3] * a
    pimg = Image.fromarray(np.clip(prem, 0, 255).astype(np.uint8), "RGB").resize((w, h), Image.LANCZOS)
    aimg = Image.fromarray(src[..., 3].astype(np.uint8), "L").resize((w, h), Image.LANCZOS)
    pa = np.array(aimg, dtype=np.float32)
    prgb = np.array(pimg, dtype=np.float32)
    safe_a = np.maximum(pa[..., None] / 255.0, 1e-4)
    unprem = np.clip(prgb / safe_a, 0, 255)
    mask = pa >= alpha_thresh
    out = np.zeros((h, w, 4), dtype=np.uint8)
    if mask.sum() > 0:
        pal = kmeans_palette(unprem[mask], colors)
        px = unprem[mask]
        d = np.sum((px[:, None, :] - pal[None, :, :]) ** 2, axis=2)
        out[..., :3][mask] = pal[np.argmin(d, axis=1)]
        out[..., 3][mask] = 255
        if outline:
            dark = pal[0]
            m4 = np.zeros_like(mask)
            m4[1:, :] |= mask[:-1, :]
            m4[:-1, :] |= mask[1:, :]
            m4[:, 1:] |= mask[:, :-1]
            m4[:, :-1] |= mask[:, 1:]
            ol = m4 & (~mask)
            out[ol] = (int(dark[0]), int(dark[1]), int(dark[2]), 255)
    return Image.fromarray(out, "RGBA")


def seamless_x(arr, palette=None):
    H, W = arr.shape[:2]
    N = max(8, W // 12)
    P = W - N
    out = arr[:, :P].copy().astype(np.float32)
    t = np.linspace(0, 1, N)
    s = (t * t * (3 - 2 * t))[None, :, None]
    for x in range(N):
        out[:, x] = (1 - s[0, x, 0]) * arr[:, x + P].astype(np.float32) + s[0, x, 0] * arr[:, x].astype(np.float32)
    if palette is not None:
        pal = np.array(palette, dtype=np.float32)
        flat = out.reshape(-1, 3)
        d = np.sum((flat[:, None, :] - pal[None, :, :]) ** 2, axis=2)
        out = pal[np.argmin(d, axis=1)].reshape(out.shape)
    return np.clip(np.round(out), 0, 255).astype(np.uint8)


props_key = key_magenta(Image.open(os.path.join(ROOT, "art_src/raw/props_sheet.png")))
items_key = key_magenta(Image.open(os.path.join(ROOT, "art_src/raw/items_sheet.png")))
props = cell_crops(props_key, 3, 3)
items = cell_crops(items_key, 2, 2)

THEMES = {
    "forest": {"stone": ["#2c2e35", "#434750", "#5d636d", "#7a818b"], "moss": ["#35432a", "#4f633b", "#6c8449", "#8ba35d"]},
    "cave": {"stone": ["#1f272e", "#323e48", "#485864", "#647987"], "moss": ["#1f3b36", "#2e574f", "#41766b", "#5c9889"]},
    "sky": {"stone": ["#3e3c38", "#595750", "#7b786f", "#9c978b"], "moss": ["#42452c", "#60653f", "#7e844e", "#9ea465"]},
}


def hex2rgb(h):
    h = h.lstrip("#")
    return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))


atlas_frames = {}


def add_frame(name, im):
    assert name not in atlas_frames, name
    atlas_frames[name] = im.convert("RGBA")


for tname, palhex in THEMES.items():
    st = [hex2rgb(c) for c in palhex["stone"]]
    mo = [hex2rgb(c) for c in palhex["moss"]]
    mortar, shadow, base, light = st

    def base_body(variant):
        im = Image.new("RGBA", (16, 16), base + (255,))
        d = ImageDraw.Draw(im)
        for vx in (7,):
            for y in range(0, 5):
                d.point((vx, y), fill=shadow)
        for vx in (3, 11):
            for y in range(6, 11):
                d.point((vx, y), fill=shadow)
        for vx in (7,):
            for y in range(12, 16):
                d.point((vx, y), fill=shadow)
        for my in (5, 11):
            for x in range(16):
                d.point((x, my), fill=mortar)
        for (hx, hy) in [(1, 1), (9, 2), (5, 7), (13, 8), (2, 13), (10, 14)]:
            d.point((hx, hy), fill=light)
            d.point((hx + 1, hy), fill=light)
        for (px, py) in [(4, 3), (12, 4), (9, 9)]:
            d.point((px, py), fill=shadow)
        has_top = variant.startswith("top")
        if "left" in variant:
            for y in range(0, 16):
                if not has_top or y >= 4:
                    d.point((0, y), fill=light)
        if "right" in variant:
            for y in range(0, 16):
                if not has_top or y >= 4:
                    d.point((15, y), fill=shadow)
        if has_top:
            for y in range(0, 3):
                for x in range(16):
                    d.point((x, y), fill=mo[2])
            for x in range(16):
                d.point((x, 0), fill=mo[3])
                d.point((x, 3), fill=mo[1])
                d.point((x, 4), fill=mo[0])
            for tx in (2, 9, 13):
                d.point((tx, 4), fill=mo[2])
            d.point((2, 5), fill=mo[1])
            d.point((9, 5), fill=mo[1])
            if "left" in variant:
                for y in range(4, 16):
                    d.point((0, y), fill=light)
                d.point((0, 0), fill=mo[3])
                d.point((0, 1), fill=mo[2])
        return im

    add_frame(f"{tname}:solid-inner", base_body("inner"))
    add_frame(f"{tname}:solid-top", base_body("top"))
    add_frame(f"{tname}:solid-left", base_body("left"))
    add_frame(f"{tname}:solid-right", base_body("right"))
    add_frame(f"{tname}:solid-top-left", base_body("top-left"))
    add_frame(f"{tname}:solid-top-right", base_body("top-right"))

# Crisp 16px planks
plat = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
pd = ImageDraw.Draw(plat)
for y, col in [(2, (178, 130, 84, 255)), (3, (132, 90, 56, 255)), (4, (104, 70, 44, 255)), (5, (52, 38, 30, 255))]:
    for x in range(16):
        pd.point((x, y), fill=col)
for bx in (0, 1, 14, 15):
    for by in (2, 3, 4):
        pd.point((bx, by), fill=(62, 66, 72, 255))
pd.point((0, 2), fill=(130, 138, 148, 255)); pd.point((15, 2), fill=(130, 138, 148, 255))
for gx in (5, 10):
    pd.point((gx, 3), fill=(86, 58, 36, 255))
add_frame("platform", plat)
br = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
for y, col in [(6, (120, 84, 54, 255)), (7, (86, 60, 40, 255)), (8, (48, 35, 27, 255))]:
    for x in range(16):
        ImageDraw.Draw(br).point((x, y), fill=col)
add_frame("bridge", br)

# Spikes: taller, bright cold-steel tips
spike = pixelize(props[3], (16, 12), colors=4, outline=False)
sa = np.array(spike)
lum_s = sa[..., 0].astype(int) + sa[..., 1].astype(int) + sa[..., 2].astype(int)
bright = (sa[..., 3] > 0) & (lum_s > 360)
sa[bright] = (226, 236, 244, 255)
sp_im = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
sp_im.alpha_composite(Image.fromarray(sa, "RGBA"), (0, 4))
add_frame("spike", sp_im)

# Lava: 4 hand-crafted horizontally seamless molten variants (period-16 wave math)
lava_ramp = [
    (112, 26, 24, 255),   # dark cooled crust
    (186, 48, 26, 255),   # deep red-orange
    (242, 102, 34, 255),  # molten orange
    (255, 178, 58, 255),  # bright amber flow
    (255, 232, 122, 255), # hot yellow surface line
]
import math as _math
def _lc_hash(x, salt):
    h = ((x * 374761393) ^ (salt * 668265263)) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) % 1000) / 1000.0
for fi in range(4):
    la = np.zeros((16, 16, 4), dtype=np.uint8)
    salt = fi * 17 + 3
    # 随机起伏高度（1~3px），用环绕插值保证左右首尾连续
    heights = [int(round(1.2 + 1.8 * _lc_hash(x // 2, salt))) for x in range(16)]
    # 平滑一点：把奇数列取与邻列均值
    for x in range(0, 16, 2):
        heights[x + 1] = heights[x]
    for x in range(16):
        th = (x / 16.0) * 2.0 * _math.pi
        surf = 6 - heights[x]
        for y in range(surf, 16):
            rel = y - surf
            n = _lc_hash(x + y * 7, salt)
            if rel == 0:
                idx = 4 if n > 0.18 else 3
            elif rel == 1:
                idx = 3 if n > 0.25 else 2
            elif rel <= 3:
                idx = 3 if n > 0.62 else (2 if n > 0.22 else 1)
            else:
                # 冷却硬壳斑块与暗红流道交错
                crust = (_math.sin(th * 3 + surf) + _math.cos(th * 2 - y * 0.7 + salt))
                idx = 0 if (crust < -0.5 and n < 0.7) else (1 if n < 0.82 else 2)
            la[y, x] = lava_ramp[idx]
    add_frame(f"lava-{fi}", Image.fromarray(la, "RGBA"))

bounce = pixelize(props[5], (16, 9), colors=5, outline=True)
bm = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
bm.alpha_composite(bounce, (0, 7))
add_frame("bounce", bm)

# Boost plate: brass strip + 3 clear chevron arrows
bsr = Image.new("RGBA", (16, 16), (0, 0, 0, 0))
bd = ImageDraw.Draw(bsr)
for y, col in [(11, (232, 186, 84, 255)), (12, (156, 110, 46, 255)), (13, (126, 88, 36, 255)), (14, (66, 48, 26, 255))]:
    for x in range(16):
        bd.point((x, y), fill=col)
for ax in (1, 6, 11):
    for dx, dy in [(0, 0), (1, 0), (2, 1), (1, 2), (0, 2)]:
        bd.point((ax + dx, 11 + dy), fill=(255, 238, 150, 255))
add_frame("boost-right", bsr)
add_frame("boost-left", bsr.transpose(Image.FLIP_LEFT_RIGHT))

add_frame("mover", pixelize(props[7], (40, 10), colors=5, outline=True))
add_frame("portal", pixelize(props[8], (26, 34), colors=8, outline=True))
add_frame("coin", pixelize(items[0], (12, 12), colors=5, outline=True))
add_frame("checkpoint-post", pixelize(items[1], (18, 32), colors=7, outline=True))
add_frame("decor-pillar", pixelize(items[2], (20, 30), colors=7, outline=True))

items3 = items[3]
w3, h3 = items3.size
c_sub = items3.crop((int(w3 * 0.25), int(h3 * 0.1), int(w3 * 0.78), int(h3 * 0.78)))
add_frame("star", pixelize(c_sub, (10, 10), colors=4, outline=False))

gsize = 64
yy, xx = np.mgrid[0:gsize, 0:gsize]
rr = np.sqrt((xx - 31.5) ** 2 + (yy - 31.5) ** 2) / 31.5
ga = np.clip(1 - rr, 0, 1) ** 2.2
glow_arr = np.zeros((gsize, gsize, 4), dtype=np.uint8)
glow_arr[..., :3] = 255
glow_arr[..., 3] = np.round(ga * 255).astype(np.uint8)
add_frame("glow", Image.fromarray(glow_arr, "RGBA"))

pad, max_w = 2, 1024
x, y, row_h = pad, pad, 0
positions = {}
for name in sorted(atlas_frames.keys()):
    im = atlas_frames[name]
    if x + im.width + pad > max_w:
        x = pad
        y += row_h + pad
        row_h = 0
    positions[name] = (x, y, im.width, im.height)
    x += im.width + pad
    row_h = max(row_h, im.height)
atlas_h = 1 << (y + row_h + pad - 1).bit_length()
atlas_im = Image.new("RGBA", (max_w, atlas_h), (0, 0, 0, 0))
frames_json = {}
for name, im in atlas_frames.items():
    px, py, pw, ph = positions[name]
    atlas_im.alpha_composite(im, (px, py))
    frames_json[name] = {
        "frame": {"x": px, "y": py, "w": pw, "h": ph},
        "rotated": False, "trimmed": False,
        "sourceSize": {"w": pw, "h": ph},
        "spriteSourceSize": {"x": 0, "y": 0, "w": pw, "h": ph},
    }
atlas_im.save(os.path.join(OUT_PUB, "world-atlas.png"))
with open(os.path.join(OUT_PUB, "world-atlas.json"), "w", encoding="utf-8") as f:
    json.dump({"frames": frames_json, "meta": {"image": "world-atlas.png", "size": {"w": max_w, "h": atlas_h}, "scale": "1"}}, f, indent=2)
print("atlas", atlas_im.size, "frames", len(frames_json))

for th in ("forest", "cave", "sky"):
    pdir = os.path.join(ROOT, "art_src/plates", th)
    plate = np.array(Image.open(os.path.join(pdir, "plate.png")).convert("RGBA"))[..., :3]
    pj = json.load(open(os.path.join(pdir, "palette.json"), encoding="utf-8"))
    cols = None
    if isinstance(pj, dict):
        for k, v in pj.items():
            if isinstance(v, list) and v and isinstance(v[0], str) and v[0].startswith("#"):
                cols = [hex2rgb(s) for s in v]
                break
    sm = seamless_x(plate, cols)
    Image.fromarray(sm, "RGB").resize((480, 270), Image.NEAREST).save(os.path.join(OUT_PUB, f"bg-far-{th}.png"))

    sil = Image.open(os.path.join(ROOT, f"art_src/raw/sil_{th}.png")).convert("RGB").resize((520, 270), Image.LANCZOS)
    sarr = np.array(sil, dtype=np.float32)
    alpha = np.where(sarr.mean(axis=2) < 140, 255.0, 0.0)
    N, W = 40, 520
    P = W - N
    sm_mask = np.zeros((270, P), dtype=np.float32)
    t_arr = np.linspace(0, 1, N)
    s_arr = t_arr * t_arr * (3 - 2 * t_arr)
    src_m = alpha / 255.0
    for i in range(N):
        sm_mask[:, i] = (1 - s_arr[i]) * src_m[:, i + P] + s_arr[i] * src_m[:, i]
    sm_mask[:, N:] = src_m[:, N:P]
    bin_mask = sm_mask > 0.5
    tints = {"forest": (24, 34, 38), "cave": (14, 22, 28), "sky": (92, 82, 104)}
    out = np.zeros((270, P, 4), dtype=np.uint8)
    out[..., :3] = tints[th]
    out[..., 3] = np.where(bin_mask, 255, 0).astype(np.uint8)
    Image.fromarray(out, "RGBA").save(os.path.join(OUT_PUB, f"bg-mid-{th}.png"))
print("backgrounds & silhouettes written")
