/**
 * 剧情战役专项门禁：node scripts/check-story.mjs
 * 校验：
 *  1) 内置地图恰为 12 张，文件名排序后的 meta.id 与 story-data.ts 完全一致；
 *  2) 每关恰 1 S、1 E、2 C、6 枚安全金币；validateGrid / measureMap(cov>=0.75) / simulateGrid(零死) 全过；
 *  3) 每条关键物与排压铜盘触发带通过「封闭走廊割集」检查（封住触发带则 E 不可达）；
 *  4) 全部 S/C/E 中英文长度在自设硬上限内，且触发摆件/图标帧索引合法、商店总价为 48（容错 24）。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateGrid } from '../src/core/validate.ts';
import { measureMap } from '../src/core/metrics.ts';
import { simulateGrid } from '../src/core/simulate.ts';
import {
  STORY_LEVELS,
  STORY_LEVEL_IDS,
  SHOP_SKINS,
  SHOP_TRINKETS,
  SHOP_TOTAL_COST,
  DEFAULT_SKIN_ID,
} from '../src/core/story-data.ts';

const here = dirname(fileURLToPath(import.meta.url));
const dir = join(here, '../src/levels/maps');
const files = readdirSync(dir).filter((f) => f.endsWith('.ts')).sort();

let failed = 0;
function ok(name, cond, detail = '') {
  if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗'} ${name}${detail ? `  (${detail})` : ''}`);
}

ok('内置地图数量恰为 12 张', files.length === 12, `实际 ${files.length}`);
ok('商店总价 48 / 币池 72（容错 24）', SHOP_TOTAL_COST === 48 && SHOP_SKINS.length === 3 && SHOP_TRINKETS.length === 3,
  `skins=${SHOP_SKINS.map((s) => s.costCoins)} trinkets=${SHOP_TRINKETS.map((t) => t.costCoins)}`);
ok('默认皮肤 id 非购买项', DEFAULT_SKIN_ID === 'default' && !SHOP_SKINS.some((s) => s.id === DEFAULT_SKIN_ID));

const metaIds = [];
let totalCoinsPool = 0;

files.forEach((file, idx) => {
  const src = readFileSync(join(dir, file), 'utf8');
  const m = src.match(/grid:\s*\[([\s\S]*?)\]/);
  if (!m) {
    ok(`${file} 含 grid`, false);
    return;
  }
  const rows = [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
  const idMatch = src.match(/id:\s*'([^']+)'/);
  const metaId = idMatch ? idMatch[1] : '';
  metaIds.push(metaId);

  const all = rows.join('');
  const cnt = (ch) => all.split('').filter((c) => c === ch).length;
  const cCount = cnt('C');
  const oCount = cnt('o');
  totalCoinsPool += oCount;

  const v = validateGrid(rows);
  const mm = measureMap(rows);
  const sim = simulateGrid(rows);
  const width = Math.max(...rows.map((r) => r.length));
  const st = STORY_LEVELS[idx];
  const tag = `${file} (${metaId})`;

  ok(`${tag} 结构/2C/6币`, v.ok && cnt('S') === 1 && cnt('E') === 1 && cCount === 2 && oCount === 6 && st?.id === metaId,
    `C=${cCount} o=${oCount} vErr=${v.errors.length}`);
  ok(`${tag} 可达与覆盖率 ≥75%`, mm.eReachable && mm.coverage >= 0.75, `coverage=${(mm.coverage * 100).toFixed(1)}%`);
  ok(`${tag} bot 零死亡通关`, sim.reached && sim.deaths === 0 && !sim.spawnEmbedded, `maxX=${Math.round(sim.maxX)}`);

  if (!st) return;
  let bandsOk = true;
  const bands = [...st.relicTriggers, ...st.furnaceTriggers];
  for (const b of bands) {
    // 走廊上方到第 0 行应全为实心岩顶（保证触发带不能从上方绕行）
    for (let x = b.x0; x < b.x1; x++) {
      if (rows[b.floorY - 4]?.[x] !== '#') bandsOk = false;
    }
    const mod = rows.map((r) => r.padEnd(width, '.').split(''));
    for (let x = b.x0; x < b.x1; x++) {
      for (let y = 0; y < b.floorY; y++) if (mod[y][x] !== '#') mod[y][x] = '#';
    }
    if (measureMap(mod.map((r) => r.join(''))).eReachable) bandsOk = false;
  }
  // 若本关有炉盘触发，应恰好有同数量的排压铜盘摆件且数量匹配索引
  const purgePropCount = st.props.filter((p) => p.frame === 4).length;
  const purgeMatch = st.furnaceTriggers.length === purgePropCount;
  const propFramesOk = st.props.every((p) => p.frame >= 0 && p.frame < 12);
  ok(`${tag} 关键物触发带割集 + 摆件帧合法`, bandsOk && purgeMatch && propFramesOk,
    `bands=${bands.length} purgeProps=${purgePropCount}`);

  // 文案长度硬上限
  const lenOk =
    st.story.length <= 26 && st.storyEn.length <= 60 &&
    st.winStory.length <= 132 && st.winStoryEn.length <= 350 &&
    st.echoes.length === 2 && st.echoes.every((e) => e.text.length <= 24 && e.textEn.length <= 80);
  ok(`${tag} S/C/E 中英文长度达标`, lenOk);
});

ok('STORY_LEVEL_IDS 与地图注册顺序一致', JSON.stringify(metaIds) === JSON.stringify(STORY_LEVEL_IDS));
ok('全战役金币总数 72 枚', totalCoinsPool === 72, `total=${totalCoinsPool}`);

if (failed > 0) {
  console.error(`\ncheck-story 失败 ${failed} 项`);
  process.exit(1);
}
console.log('\n剧情战役专项门禁全部通过。');
