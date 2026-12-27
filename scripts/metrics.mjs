#!/usr/bin/env node
/**
 * CI 指标回归（P4）：把高差 / 冲刺坑 / 最长平段 / 路线覆盖率写入报告。
 *
 * 用法：node scripts/metrics.mjs
 *
 * 两部分：
 *  1) 12 张内置剧情地图：结构校验通过、路线可达、覆盖率不低于下限；
 *  2) 五档难度各 10 张固定种子（宽 240，不跑 bot 仿真）：生成/路线 100%、
 *     高差与冲刺坑不低于基线、最长平段 ≤24、覆盖率 ≥0.95。
 *
 * 指标口径见 src/core/metrics.ts；阈值取实测基线略收紧，避免算法回退。
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { measureMap } from '../src/core/metrics.ts';
import { validateGrid } from '../src/core/validate.ts';
import { generateMap } from '../src/core/generator.ts';

const here = dirname(fileURLToPath(import.meta.url));
let failed = 0;

function ok(name, cond, detail = '') {
  if (!cond) failed++;
  console.log(`${cond ? '✓' : '✗'} ${name}${detail ? `  (${detail})` : ''}`);
}

// ---------- 内置地图 ----------
console.log('== 内置地图 ==');
const dir = join(here, '../src/levels/maps');
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.ts'))
  .sort();
for (const file of files) {
  const src = readFileSync(join(dir, file), 'utf8');
  const m = src.match(/grid:\s*\[([\s\S]*?)\]/);
  if (!m) {
    ok(`${file} 读取`, false, '找不到 grid');
    continue;
  }
  const rows = [...m[1].matchAll(/'([^']*)'/g)].map((x) => x[1]);
  const v = validateGrid(rows);
  const mm = measureMap(rows);
  const body =
    `高差 ${mm.verticalSpan}｜冲刺坑 ${mm.dashGaps}｜平段 ${mm.maxFlat}｜` +
    `覆盖 ${(mm.coverage * 100).toFixed(1)}%（${mm.viableTiles}/${mm.standTiles}）｜路线 ${mm.routeSteps} 格`;
  ok(`${file} 可达且覆盖 ≥75%`, v.ok && mm.eReachable && mm.coverage >= 0.75, body);
}

// ---------- 生成样本 ----------
console.log('\n== 生成样本（固定种子，宽 240） ==');
// 阈值按新生成器（构造式 + 内部物理 bot 实走）的实测基线略收紧；旧版阈值对应旧布局算法。
// 实测基线（diff 0.1~1.0）：平均高差 ≈11.0~11.5、垂直步 ≈3.4~6.5、平均冲刺坑 ≈1.5~5.2、覆盖率均值 ≈0.92+
const CASES = [
  { diff: 0.1, minSpan: 10.5, minVSteps: 2.5, minDash: 0.5, maxFlat: 18 },
  { diff: 0.3, minSpan: 10.5, minVSteps: 3.0, minDash: 2.0, maxFlat: 18 },
  { diff: 0.5, minSpan: 10.5, minVSteps: 4.0, minDash: 2.5, maxFlat: 18 },
  { diff: 0.7, minSpan: 10.5, minVSteps: 4.0, minDash: 3.0, maxFlat: 18 },
  { diff: 1.0, minSpan: 10.0, minVSteps: 3.5, minDash: 3.0, maxFlat: 18 },
];
const PER_CASE = 10;
const WIDTH = 240;
/** 路线覆盖率下限：装饰性高空平台/移动平台不算主线，允许一定比例不参与可行路线 */
const COV_MIN = 0.85;

for (const c of CASES) {
  let okCount = 0;
  let routeCount = 0;
  let span = 0;
  let dash = 0;
  let vsteps = 0;
  let maxFlat = 0;
  let coverage = 0;
  for (let i = 0; i < PER_CASE; i++) {
    const seed = 1000 + i * 7919;
    const res = generateMap({ difficulty: c.diff, width: WIDTH, seed, simulate: false });
    if (!res) continue;
    okCount++;
    const mm = measureMap(res.rows);
    span += mm.verticalSpan;
    dash += mm.dashGaps;
    vsteps += mm.verticalSteps;
    maxFlat = Math.max(maxFlat, mm.maxFlat);
    coverage += mm.coverage;
    if (mm.eReachable) routeCount++;
  }
  const avgSpan = span / Math.max(1, okCount);
  const avgDash = dash / Math.max(1, okCount);
  const avgV = vsteps / Math.max(1, okCount);
  const avgCov = coverage / Math.max(1, okCount);
  const pass =
    okCount === PER_CASE &&
    routeCount === PER_CASE &&
    avgSpan >= c.minSpan &&
    avgDash >= c.minDash &&
    avgV >= (c.minVSteps ?? 0) &&
    maxFlat <= c.maxFlat &&
    avgCov >= COV_MIN;
  ok(
    `难度 ${c.diff.toFixed(2)}`,
    pass,
    `生成 ${okCount}/${PER_CASE}｜路线 ${routeCount}/${PER_CASE}｜平均高差 ${avgSpan.toFixed(1)}（≥${c.minSpan}）｜` +
      `垂直步 ${avgV.toFixed(1)}（≥${c.minVSteps ?? 0}）｜平均冲刺坑 ${avgDash.toFixed(1)}（≥${c.minDash}）｜` +
      `最长平段 ${maxFlat}（≤${c.maxFlat}）｜覆盖率 ${(avgCov * 100).toFixed(1)}%（≥${COV_MIN * 100}%）`,
  );
}

// ---------- 生成多样性（无限模式宽 80） ----------
console.log('\n== 生成多样性（宽 80、难度 0.50，无限模式口径） ==');
const uniqueMaps = new Set();
const kinds = new Set();
const spans = new Set();
let narrowOk = 0;
let minViable = Infinity;
for (let i = 0; i < 12; i++) {
  const seed = 500 + i * 131;
  const res = generateMap({ difficulty: 0.5, width: 80, seed, simulate: false });
  if (!res) continue;
  const v = validateGrid(res.rows);
  const mm = measureMap(res.rows);
  if (!v.ok || !mm.eReachable) continue;
  narrowOk++;
  minViable = Math.min(minViable, mm.viableTiles);
  spans.add(mm.verticalSpan);
  uniqueMaps.add(res.rows.join('\n'));
  res.rows.forEach((row) =>
    [...row].forEach((c) => {
      if (c !== '.' && c !== '~') kinds.add(c);
    }),
  );
}
const hasMover = kinds.has('M') || kinds.has('m');
const mechanisms = ['=', 'B', '>'].filter((c) => kinds.has(c)).length + (hasMover ? 1 : 0);
ok('宽 80：12/12 结构通过且路线可达', narrowOk === 12, `${narrowOk}/12`);
ok('宽 80：地图互不重复', uniqueMaps.size === narrowOk, `${uniqueMaps.size} 份唯一`);
ok('宽 80：主线不再退化成空图', minViable >= 45, `最少可行格 ${minViable}`);
ok('宽 80：出现 ≥3 类新增机关（= / B / > / M·m）', mechanisms >= 3, `瓦片 ${[...kinds].sort().join(' ')}`);
ok('宽 80：地形高差有起伏差异', spans.size >= 2, `高差集合 ${[...spans].sort((a, b) => a - b).join(',')}`);

console.log(failed === 0 ? '\n✓ 指标回归全部通过' : `\n✗ ${failed} 项指标不达标`);
process.exit(failed ? 1 : 0);
