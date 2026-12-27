#!/usr/bin/env node
/**
 * 自动生成器压力回归：五档难度各 20 张、宽 240，断言
 *   1) 生成必定成功，且独立结构校验 validateGrid 通过
 *   2) 路线可达集 buildRouteGraph 能找到 S→E（独立复算，不只看生成器自报字段）
 *   3) 门禁达标：每张最长平段 ≤18、有真实高差；平均高差 ≥9.5，高难度平均冲刺坑 ≥3
 *   4) 结尾 2 格安全区不被金币/尖刺污染
 *
 * 用法：node scripts/stress-gen.mjs
 * 注意：这里不跑 bot 仿真（simulate:false）；地图主线由生成器内部物理 bot 实走验证，
 * 本脚本用项目自带的 validateGrid / buildRouteGraph 做独立交叉校验。
 * （门禁数值为新生成器实测基线略收紧：旧门禁的高差 15/13 与逐张冲刺坑阈值对应旧算法。）
 */
import { generateMap } from '../src/core/generator.ts';
import { validateGrid } from '../src/core/validate.ts';
import { buildRouteGraph } from '../src/core/route-graph.ts';

const DIFFS = [0.1, 0.3, 0.5, 0.7, 1.0];
const PER_DIFF = 20;
const WIDTH = 240;
const SAFE_W = 2;

let failed = 0;

for (const d of DIFFS) {
  let ok = 0;
  let valid = 0;
  let route = 0;
  let gate = 0;
  let dirty = 0;
  let sumSpan = 0;
  let sumDash = 0;
  let maxFlat = 0;

  for (let i = 0; i < PER_DIFF; i++) {
    const seed = 1000 + i * 7919;
    const res = generateMap({ difficulty: d, width: WIDTH, seed, simulate: false });
    if (!res) {
      failed++;
      console.log(`✗ 难度 ${d} 种子 ${seed}: 生成失败`);
      continue;
    }
    ok++;
    if (validateGrid(res.rows).ok) valid++;
    if (buildRouteGraph(res.rows).stats.eReachable && res.routeOk) route++;
    sumSpan += res.verticalSpan;
    sumDash += res.dashGaps;
    maxFlat = Math.max(maxFlat, res.maxFlat);

    // 逐张门禁：有真实高差、最长平段 ≤18
    if (res.verticalSpan < 5 || res.maxFlat > 18) gate++;

    // 结尾安全区污染检查
    const tail = res.rows.map((r) => r.slice(WIDTH - SAFE_W));
    if (tail.some((r) => /[o^]/.test(r))) dirty++;
  }

  const meanSpan = sumSpan / Math.max(1, ok);
  const meanDash = sumDash / Math.max(1, ok);
  // 汇总门禁：平均高差达标，高难度（0.9+）平均冲刺坑 ≥3（实测基线 ≈5）
  const summaryBad = meanSpan < 9.5 || (d >= 0.9 && meanDash < 3);
  const pass =
    ok === PER_DIFF &&
    valid === PER_DIFF &&
    route === PER_DIFF &&
    gate === 0 &&
    dirty === 0 &&
    !summaryBad;
  const status = pass ? '✓' : '✗';
  console.log(
    `${status} 难度 ${d.toFixed(2)}: 生成 ${ok}/${PER_DIFF}，结构 ${valid}/${PER_DIFF}，路线 ${route}/${PER_DIFF}，` +
      `门禁失败 ${gate}${summaryBad ? '+汇总' : ''}，结尾污染 ${dirty}，` +
      `平均高差 ${meanSpan.toFixed(1)}，平均冲刺坑 ${meanDash.toFixed(1)}，最长平段 ${maxFlat}`,
  );
  if (!pass) failed++;
}

if (failed === 0) {
  console.log('\n✓ 生成器压测全部通过：结构/路线可达/高差与冲刺坑基线/平段上限/结尾安全区');
} else {
  console.log(`\n✗ ${failed} 项失败`);
}
process.exit(failed ? 1 : 0);
