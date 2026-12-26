import os, sys, json
import numpy as np
from PIL import Image, ImageDraw

SKILLS = r"C:\Users\Andrew\AppData\Local\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills"
sys.path.insert(0, os.path.join(SKILLS, "video2dsprite", "scripts"))
import forge_matte

ROOT = r"D:\files\code\Parkour-game"
# order -> frame index in spritesheet
POSES = [
    ("idle", os.path.join(ROOT, "art_src/raw_poses/idle.png")),
    ("run1", os.path.join(ROOT, "art_src/raw_poses/run1.png")),
    ("run2", os.path.join(ROOT, "art_src/raw_poses/run2.png")),
    ("run3", os.path.join(ROOT, "art_src/raw_poses/run3.png")),
    ("run4", os.path.join(ROOT, "art_src/raw_poses/run4.png")),
    ("jump", os.path.join(ROOT, "art_src/raw_poses/jump.png")),
    ("fall", os.path.join(ROOT, "art_src/raw/hero_action.png")),
    ("dash", os.path.join(ROOT, "art_src/raw_poses/dash.png")),
    ("wall", os.path.join(ROOT, "art_src/raw_poses/wall.png")),
]

def largest_components_mask(alpha, keep_ratio=0.012):
    # Downsample by 4 for fast BFS component labelling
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
                    for dy, dx in ((1,0),(-1,0),(0,1),(0,-1)):
                        ny, nx = cy + dy, cx + dx
                        if 0 <= ny < sh and 0 <= nx < sw and small[ny, nx] and not seen[ny, nx]:
                            seen[ny, nx] = True
                            stack.append((ny, nx))
                comps.append(cells)
    if not comps:
        return np.ones_like(alpha, dtype=bool)
    comps.sort(key=len, reverse=True)
    keep = np.zeros_like(small, dtype=bool)
    main_n = len(comps[0])
    for cells in comps:
        if len(cells) < max(12, main_n * keep_ratio):
            continue
        for cy, cx in cells:
            keep[cy, cx] = True
    return np.repeat(np.repeat(keep, 4, axis=0), 4, axis=1)

out_keyed = os.path.join(ROOT, "art_src/hero/keyed")
os.makedirs(out_keyed, exist_ok=True)
frames_dir = os.path.join(ROOT, "art_src/hero/frames_reg")
os.makedirs(frames_dir, exist_ok=True)

for name, path in POSES:
    im = Image.open(path).convert("RGBA")
    rgba_arr = np.array(im)
    r = rgba_arr[..., 0].astype(np.float32)
    g = rgba_arr[..., 1].astype(np.float32)
    b = rgba_arr[..., 2].astype(np.float32)
    # Remove magenta/purple ground shadow streaks and wall guide lines BEFORE keying:
    # magenta-family pixels have high R and B with low G; keep cape indigo (B >> R or G close to R).
    magenta_streak = (r > 115) & (b > 105) & (g < 0.62 * np.minimum(r, b)) & ((r + b) * 0.5 - g > 85)
    rgba_arr[magenta_streak] = (255, 0, 255, 255)
    im2 = Image.fromarray(rgba_arr, "RGBA")
    cut, info = forge_matte.key_still(im2, quality="soft", key="#FF00FF")
    arr = np.array(cut)
    a = arr[..., 3]
    keep = largest_components_mask(a)
    arr[..., 3] = np.where(keep, a, 0)
    # Crop to alpha bbox with 8px pad
    ys, xs = np.where(arr[..., 3] > 10)
    y0, y1 = max(0, ys.min() - 8), min(arr.shape[0], ys.max() + 9)
    x0, x1 = max(0, xs.min() - 8), min(arr.shape[1], xs.max() + 9)
    crop = Image.fromarray(arr[y0:y1, x0:x1], "RGBA")
    crop.save(os.path.join(frames_dir, f"{len(os.listdir(frames_dir)):03d}_{name}.png"))
    print(name, "bbox", (x1-x0, y1-y0), "matte_qa", info.get("qa", "n/a"))
print("saved", len(os.listdir(frames_dir)), "frames to", frames_dir)
