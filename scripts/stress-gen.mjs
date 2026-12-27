#!/usr/bin/env node
/**
 * P2 自动生成器压力回归：240×32、多难度批量生成，断言
 *   1) 生成必定成功（结构 + 理论可达）
 *   2) 路线可达集能找到 S→E
 *   3) 难度门禁：0.9+ 高差 ≥10 行、冲刺坑 ≥2、纯平段 ≤24
 *   4) 结尾 6 格安全区不再有连续金币/尖刺
 *
 * 用法：node scripts/stress-gen.mjs
 */
import { generateMap } from '../src/core/generator.ts';

const DIFFS = [0.1, 0.3, 0.5, 0.7, 1.0];
const PER_DIFF = 20;
const WIDTH = 240;

let failed = 0;

for (const d of DIFFS) {
  let ok = 0;
  let routeOk = 0;
  let gateFail = 0;
  let tailDirty = 0;
  let maxFlat = 0;
  let sumVs = 0;
  let sumDash = 0;

  for (let i = 0; i < PER_DIFF; i++) {
    const seed = 1000 + i * 7919;
    const res = generateMap({ difficulty: d, width: WIDTH, seed, simulate: false });
    if (!res) {
      failed++;
      console.log(`✗ 难度 ${d} 种子 ${seed}: 生成失败`);
      continue;
    }
    ok++;
    if (res.routeOk) routeOk++;
    sumVs += res.verticalSpan;
    sumDash += res.dashGaps;
    maxFlat = Math.max(maxFlat, res.maxFlat);

    const needDash = d >= 0.9 ? 2 : d >= 0.75 ? 1 : 0;
    const needVs = d >= 0.9 ? 10 : d >= 0.7 ? 8 : 0;
    if (res.verticalSpan < needVs || res.dashGaps < needDash || (d >= 0.9 && res.maxFlat > 24)) {
      gateFail++;
    }

    // 结尾 6 格安全区：不允许连续金币/尖刺
    for (const row of res.rows) {
      const tail = row.slice(-6);
      if (tail.includes('o') || tail.includes('^')) {
        tailDirty++;
        break;
      }
    }
  }

  const status = ok === PER_DIFF && routeOk === PER_DIFF && gateFail === 0 && tailDirty === 0 ? '✓' : '✗';
  console.log(
    `${status} 难度 ${d.toFixed(2)}: 生成 ${ok}/${PER_DIFF}，路线 ${routeOk}/${PER_DIFF}，门禁失败 ${gateFail}，结尾污染 ${tailDirty}，平均高差 ${(sumVs / Math.max(1, ok)).toFixed(1)}，平均冲刺坑 ${(sumDash / Math.max(1, ok)).toFixed(1)}，最长平段 ${maxFlat}`,
  );
  if (ok !== PER_DIFF || routeOk !== PER_DIFF || gateFail > 0 || tailDirty > 0) failed++;
}

console.log(failed === 0 ? '\n✓ P2 全部通过' : `\n✗ ${failed} 项失败`);
process.exit(failed ? 1 : 0);
