#!/usr/bin/env node
/**
 * CI 指标回归（P4）：把高差 / 冲刺坑 / 最长平段 / 路线覆盖率写入报告。
 *
 * 用法：node scripts/metrics.mjs
 *
 * 两部分：
 *  1) 8 张内置地图：结构校验通过、路线可达、覆盖率不低于下限；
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
const CASES = [
  { diff: 0.1, minSpan: 4.0, minDash: 0, maxFlat: 24 },
  { diff: 0.3, minSpan: 7.5, minDash: 0, maxFlat: 24 },
  { diff: 0.5, minSpan: 10.0, minDash: 0, maxFlat: 24 },
  { diff: 0.7, minSpan: 10.0, minDash: 0, maxFlat: 24 },
  { diff: 1.0, minSpan: 12.0, minDash: 2.5, maxFlat: 24 },
];
const PER_CASE = 10;
const WIDTH = 240;

for (const c of CASES) {
  let okCount = 0;
  let routeCount = 0;
  let span = 0;
  let dash = 0;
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
    maxFlat = Math.max(maxFlat, mm.maxFlat);
    coverage += mm.coverage;
    if (mm.eReachable) routeCount++;
  }
  const avgSpan = span / Math.max(1, okCount);
  const avgDash = dash / Math.max(1, okCount);
  const avgCov = coverage / Math.max(1, okCount);
  const pass =
    okCount === PER_CASE &&
    routeCount === PER_CASE &&
    avgSpan >= c.minSpan &&
    avgDash >= c.minDash &&
    maxFlat <= c.maxFlat &&
    avgCov >= 0.95;
  ok(
    `难度 ${c.diff.toFixed(2)}`,
    pass,
    `生成 ${okCount}/${PER_CASE}｜路线 ${routeCount}/${PER_CASE}｜平均高差 ${avgSpan.toFixed(1)}（≥${c.minSpan}）｜` +
      `平均冲刺坑 ${avgDash.toFixed(1)}（≥${c.minDash}）｜最长平段 ${maxFlat}（≤${c.maxFlat}）｜` +
      `覆盖率 ${(avgCov * 100).toFixed(1)}%（≥95%）`,
  );
}

console.log(failed === 0 ? '\n✓ 指标回归全部通过' : `\n✗ ${failed} 项指标不达标`);
process.exit(failed ? 1 : 0);
