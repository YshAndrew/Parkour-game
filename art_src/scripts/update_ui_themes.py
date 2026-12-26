"""One-off deterministic theme + editor palette patch (asserted exact matches)."""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

# 1. Map theme fields (01-06 only; 07 already has cave)
themes = {
    '01-tutorial.ts': 'forest',
    '02-oneway-and-gaps.ts': 'forest',
    '03-sky-tower.ts': 'sky',
    '04-lava-bounce.ts': 'cave',
    '05-moving-isles.ts': 'sky',
    '06-dash-canyon.ts': 'forest',
}
for fname, theme in themes.items():
    p = ROOT / 'src/levels/maps' / fname
    txt = p.read_text(encoding='utf-8')
    assert 'theme:' not in txt.split('grid:')[0], f'{fname} already has theme'
    idx = txt.index('  meta: {')
    id_line_end = txt.index('\n', idx)
    txt = txt[:id_line_end + 1] + f"    theme: '{theme}',\n" + txt[id_line_end + 1:]
    p.write_text(txt, encoding='utf-8')
    print('themed', fname, theme)

# 2. editor.css palette sync
css_p = ROOT / 'src/editor/editor.css'
css = css_p.read_text(encoding='utf-8')
css_map = {
    '#0b0e17': '#101c24',
    '#0e121d': '#16252e',
    '#141824': '#182830',
    '#262c3d': '#2b4048',
    '#343b4f': '#3d565c',
    '#434d66': '#54726f',
    '#161b29': '#1c3038',
    '#1d2333': '#20343d',
    '#2c3548': '#2d464e',
    '#ffcd75': '#f0be62',
    '#8ff0a4': '#a8d898',
    '#7ec8e3': '#9fd8d0',
    '#b8e6f5': '#c8efe8',
    '#dbe2ee': '#ece6d6',
    '#9aa6bd': '#a6b6b4',
    '#7d879c': '#849896',
    '#1d5c3a': '#7b5b27',
    '#2e8b57': '#c5964c',
    '#eafff3': '#fff5de',
}
for old, new in css_map.items():
    css = css.replace(old, new)
css_p.write_text(css, encoding='utf-8')
print('editor.css updated')

# 3. editor-scene background / grid
es_p = ROOT / 'src/editor/editor-scene.ts'
es = es_p.read_text(encoding='utf-8')
for old, new in [("#0e121d", "#15252e"), ("0x1a2133", "0x233840"), ("0x0b0e17", "0x101c24")]:
    assert old in es, old
    es = es.replace(old, new)
es_p.write_text(es, encoding='utf-8')

# 4. tile-painter tileColor palette
tp_p = ROOT / 'src/editor/tile-painter.ts'
tp = tp_p.read_text(encoding='utf-8')
tile_colors = {
    "'#':\n      return 0x3e3f4a;": "'#':\n      return 0x4d5a5e;",
    "'=':\n      return 0x6d6875;": "'=':\n      return 0xb08552;",
    "'^':\n      return 0xc0392b;": "'^':\n      return 0xd6dde3;",
    "'~':\n      return 0xe74c3c;": "'~':\n      return 0xf26438;",
    "'o':\n      return 0xffd866;": "'o':\n      return 0xf5c451;",
    "'S':\n      return 0x8ff0a4;": "'S':\n      return 0xa8d898;",
    "'E':\n      return 0x2ecc71;": "'E':\n      return 0xffd27a;",
    "'C':\n      return 0x95a5a6;": "'C':\n      return 0xe8a84c;",
    "'B':\n      return 0x27ae60;": "'B':\n      return 0x8cc084;",
    "'<':\n      return 0x3498db;": "'<':\n      return 0xe0a93e;",
    "'m':\n      return 0x9b59b6;": "'m':\n      return 0x9a8fb8;",
}
for old, new in tile_colors.items():
    assert old in tp, old
    tp = tp.replace(old, new)
tp_p.write_text(tp, encoding='utf-8')
print('tile-painter updated')

# 5. editor-main TOOLS swatches
em_p = ROOT / 'src/editor/editor-main.ts'
em = em_p.read_text(encoding='utf-8')
old_tools = em[em.index('const TOOLS: ToolDef[] = ['):em.index('];', em.index('const TOOLS: ToolDef[] = [')) + 2]
new_tools = """const TOOLS: ToolDef[] = [
  { ch: '#', label: '实心', color: '#4d5a5e' },
  { ch: '=', label: '单向', color: '#b08552' },
  { ch: '-', label: '横木', color: '#7a5c3e' },
  { ch: '^', label: '尖刺', color: '#d6dde3' },
  { ch: '~', label: '岩浆', color: '#f26438' },
  { ch: 'o', label: '金币', color: '#f5c451' },
  { ch: 'S', label: '出生', color: '#a8d898' },
  { ch: 'E', label: '终点', color: '#ffd27a' },
  { ch: 'C', label: '检查点', color: '#e8a84c' },
  { ch: 'B', label: '弹跳', color: '#8cc084' },
  { ch: '>', label: '加速→', color: '#e0a93e' },
  { ch: '<', label: '加速←', color: '#e0a93e' },
  { ch: 'M', label: '平台M', color: '#9a8fb8' },
  { ch: 'm', label: '平台m', color: '#9a8fb8' },
  { ch: '.', label: '橡皮', color: '#1a2c34' },
];"""
em = em.replace(old_tools, new_tools)
em_p.write_text(em, encoding='utf-8')
print('TOOLS updated')
