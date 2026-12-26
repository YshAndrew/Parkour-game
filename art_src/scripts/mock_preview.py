from PIL import Image
import numpy as np, json
atlas = Image.open('public/assets/art/world-atlas.png').convert('RGBA')
a = np.array(atlas)
j = json.load(open('public/assets/art/world-atlas.json'))['frames']
for name in ['spike', 'coin', 'portal', 'mover', 'checkpoint-post', 'star']:
    f = j[name]['frame']
    sub = a[f['y']:f['y']+f['h'], f['x']:f['x']+f['w']]
    print(name, sub.shape[:2], 'opaque share:', round(float((sub[...,3]==255).mean()), 3), 'corner:', sub[0,0].tolist())
bg = Image.open('public/assets/art/bg-far-forest.png').convert('RGBA')
mid = Image.open('public/assets/art/bg-mid-forest.png').convert('RGBA')
mid_a = mid.copy(); mid_a.putalpha(140)
bg.alpha_composite(mid_a)
def fr(name):
    f = j[name]['frame']
    return atlas.crop((f['x'], f['y'], f['x']+f['w'], f['y']+f['h']))
canvas = bg.copy()
for i, x in enumerate(range(24, 240, 16)):
    key = 'forest:solid-top'
    if i == 0: key = 'forest:solid-top-left'
    canvas.alpha_composite(fr(key), (x, 180))
    if i % 3 != 1:
        canvas.alpha_composite(fr('forest:solid-inner'), (x, 196))
canvas.alpha_composite(fr('platform'), (140, 160))
canvas.alpha_composite(fr('platform'), (156, 160))
canvas.alpha_composite(fr('spike'), (88, 164))
canvas.alpha_composite(fr('bounce'), (120, 164))
canvas.alpha_composite(fr('boost-right'), (168, 164))
canvas.alpha_composite(fr('mover'), (230, 140))
canvas.alpha_composite(fr('coin'), (145, 140))
canvas.alpha_composite(fr('checkpoint-post'), (205, 148))
canvas.alpha_composite(fr('portal'), (212, 146))
canvas.alpha_composite(fr('decor-pillar'), (250, 150))
canvas.alpha_composite(fr('lava-0'), (40, 196))
hero = Image.open('public/assets/art/hero-sheet.png').convert('RGBA').crop((0,0,64,64))
canvas.alpha_composite(hero, (24, 180-58+9))
canvas.resize((960, 540), Image.NEAREST).save('art_src/world_mock3.png')
props_bg = Image.new('RGBA', (520, 150), (32, 40, 44, 255))
names = ['platform','bridge','spike','lava-0','bounce','boost-right','mover','portal','coin','checkpoint-post','decor-pillar','star']
px, py = 10, 10
for nm in names:
    im = fr(nm)
    props_bg.alpha_composite(im, (px, py))
    px += im.width + 14
    if px > 440: px = 10; py += 44
props_bg.resize((1040, 300), Image.NEAREST).save('art_src/props_zoom3.png')
