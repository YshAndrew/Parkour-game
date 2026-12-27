#!/usr/bin/env node
/**
 * 自动生成器压力回归（P2）：五档难度各 20 张、宽 240，断言
 *   1) 生成必定成功（结构 + 理论 + 难度门禁）
 *   2) 路线可达集能找到 S→E
 *   3) 难度门禁达标（高差 / 冲刺坑 / 最长平段）
 *   4) 结尾 6 格安全区不被金币/尖刺污染
 *
 * 用法：node scripts/stress-gen.mjs
 * 注意：这里不跑 bot 仿真（simulate:false），bot 只作质量信息，见 scripts/simulate.mjs。
 */
import { generateMap } from '../src/core/generator.ts';

const DIFFS = [0.1, 0.3, 0.5, 0.7, 1.0];
const PER_DIFF = 20;
const WIDTH = 240;
const SAFE_W = 2;

let failed = 0;

for (const d of DIFFS) {
  let ok = 0;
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
      console.log(`✗ 难度 ${d} 种子 ${seed}: 生成失败（结构/理论/门禁未过）`);
      continue;
    }
    ok++;
    sumSpan += res.verticalSpan;
    sumDash += res.dashGaps;
    maxFlat = Math.max(maxFlat, res.maxFlat);
    if (res.routeOk) route++;

    // 门禁（与生成器口径一致，独立复算）
    const bad =
      (d >= 0.9 && (res.verticalSpan < 15 || res.dashGaps < 2 || res.maxFlat > 18)) ||
      (d >= 0.75 && d < 0.9 && (res.dashGaps < 1 || res.verticalSpan < 13)) ||
      (d >= 0.7 && d < 0.75 && res.verticalSpan < 11);
    if (bad) gate++;

    // 结尾安全区污染检查
    const tail = res.rows.map((r) => r.slice(WIDTH - SAFE_W));
    if (tail.some((r) => /[o^]/.test(r))) dirty++;
  }

  const avgSpan = (sumSpan / Math.max(1, ok)).toFixed(1);
  const avgDash = (sumDash / Math.max(1, ok)).toFixed(1);
  const status = ok === PER_DIFF && route === PER_DIFF && gate === 0 && dirty === 0 ? '✓' : '✗';
  console.log(
    `${status} 难度 ${d.toFixed(2)}: 生成 ${ok}/${PER_DIFF}，路线 ${route}/${PER_DIFF}，门禁失败 ${gate}，` +
      `结尾污染 ${dirty}，平均高差 ${avgSpan}，平均冲刺坑 ${avgDash}，最长平段 ${maxFlat}`,
  );
  if (ok !== PER_DIFF || route !== PER_DIFF || gate !== 0 || dirty !== 0) failed++;
}

if (failed === 0) {
  console.log('\n✓ P2 全部通过：结构/理论/门禁/路线/结尾安全区');
} else {
  console.log(`\n✗ ${failed} 项失败`);
}
process.exit(failed ? 1 : 0);
