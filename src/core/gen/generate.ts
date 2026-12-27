/**
 * 对外入口：generateMap。
 *
 * 失败处理：
 *  - 单段过不了 → 降级链改参数重画（builder 内）；
 *  - 整张图过不了 → 换派生种子重来，最多 MAX_ATTEMPTS 次；
 *  - 全部失败 → 返回 null（绝不抛异常，也绝不返回不可通关的图）。
 * 重试只按"次数"收敛，不看墙上时钟，因此结果完全确定。
 */

import { GRID_H } from './constants.ts';
import { diffParams } from './difficulty.ts';
import { toRows, maxFlatOf } from './grid.ts';
import { World } from './physics.ts';
import { Rng, hash32, clamp } from './rng.ts';
import { analyzeRoute, validateGrid } from './verify.ts';
import { buildAttempt, placeMoving, replayRoute, type BuildOut } from './builder.ts';
import type { DiffParams, GenOptions, GenResult, Mechanism } from './types.ts';

/** 换种子重试的最大次数（含首次） */
export const MAX_ATTEMPTS = 12;

const MECH_NAME: Record<Mechanism, string> = {
  oneway: '单向平台',
  bounce: '弹跳板',
  boost: '加速带',
  corridor: '低天花板走廊',
  moving: '移动平台',
};

export interface ResolvedOptions {
  diff: number;
  inten: number;
  width: number;
  seed: number;
  simulate: boolean;
}

/** 缺省种子：取当前时间。它只用来"选一个种子"，地图内容完全由该种子决定 */
function defaultSeed(): number {
  return hash32(Date.now() & 0x7fffffff, 0x1f2e3d);
}

export function resolveOptions(opts?: GenOptions): ResolvedOptions {
  const o = opts ?? {};
  const diff =
    typeof o.difficulty === 'number' && Number.isFinite(o.difficulty)
      ? clamp(o.difficulty, 0.05, 1)
      : 0.5;
  const inten =
    typeof o.intensity === 'number' && Number.isFinite(o.intensity) ? clamp(o.intensity, 0, 1) : 0;
  const rawW =
    typeof o.width === 'number' && Number.isFinite(o.width) ? Math.floor(o.width) : 240;
  const width = clamp(rawW, 48, 4096);
  const seed =
    typeof o.seed === 'number' && Number.isFinite(o.seed)
      ? Math.floor(o.seed) >>> 0
      : defaultSeed();
  const simulate = o.simulate !== false;
  return { diff, inten, width, seed, simulate };
}

function buildHint(out: BuildOut, hasMoving: boolean): string {
  const labels: string[] = [];
  for (const inst of out.insts) {
    if (inst.kind === 'start') continue;
    if (labels[labels.length - 1] !== inst.label) labels.push(inst.label);
  }
  const head = labels.slice(0, 9).join(' → ') + (labels.length > 9 ? ' → …' : '');
  const mechs = out.mechs.map((m) => MECH_NAME[m]);
  if (hasMoving) mechs.push(MECH_NAME.moving);
  return `${head}；机关：${mechs.join('、')}`;
}

/** 收尾：整图重放 → 放可选移动平台 → 结构校验 → 最终重放与统计 */
function finalize(out: BuildOut, o: ResolvedOptions, D: DiffParams, why?: string[]): GenResult | null {
  // 1) 装饰前先整图重放一遍，拿到主线经过的格子
  const trace1: number[] = [];
  const r1 = replayRoute(out, trace1);
  if (!r1.ok) {
    if (why) why.push(`整图重放失败：${r1.reason}`);
    return null;
  }
  const stats1 = analyzeRoute(new World(out.grid), trace1, out.grid);

  // 2) 可选移动平台：必须完全避开主线
  placeMoving(out.grid, out.insts, D, new Rng(hash32(out.seed, 0x4d4f)), stats1.visited, out.issues);

  // 3) 最终重放（含全部装饰）+ 统计
  const trace2: number[] = [];
  const r2 = replayRoute(out, trace2);
  if (!r2.ok) {
    if (why) why.push(`装饰后重放失败：${r2.reason}`);
    return null;
  }
  const stats = analyzeRoute(new World(out.grid), trace2, out.grid);

  // 4) 结构与公平性硬校验
  const problems = validateGrid(out.grid, out.mechs, stats.verticalSpan);
  if (problems.length > 0) {
    if (why) why.push(`结构校验：${problems.join('；')}`);
    return null;
  }

  const rows = toRows(out.grid);
  const maxFlat = maxFlatOf(out.grid);
  let hasMoving = false;
  for (const row of rows) {
    if (row.indexOf('M') >= 0 || row.indexOf('m') >= 0) {
      hasMoving = true;
      break;
    }
  }

  return {
    rows,
    width: o.width,
    height: GRID_H,
    seed: o.seed,
    diff: o.diff,
    verticalSpan: stats.verticalSpan,
    dashGaps: stats.dashGaps,
    maxFlat,
    routeOk: true,
    botOk: o.simulate,
    simulate: o.simulate ? { reached: true, deaths: r2.deaths, maxX: stats.maxX } : null,
    id: `gen-w${o.width}-d${o.diff.toFixed(2)}-i${o.inten.toFixed(2)}-s${o.seed}`,
    name: `自动关卡 #${o.seed}`,
    hint: buildHint(out, hasMoving),
    issues: out.issues,
  };
}

/** 生成一张可通关的地图；实在生成不出来时返回 null */
export function generateMap(opts?: GenOptions): GenResult | null {
  let o: ResolvedOptions;
  try {
    o = resolveOptions(opts);
  } catch {
    return null;
  }
  const D = diffParams(o.diff, o.inten);
  for (let a = 0; a < MAX_ATTEMPTS; a++) {
    try {
      const attemptSeed = a === 0 ? o.seed : hash32(o.seed, 0x5eed + a);
      const out = buildAttempt(attemptSeed, o.width, D);
      if (!out) continue;
      const res = finalize(out, o, D);
      if (res) return res;
    } catch {
      // 任何意外都不外抛：换下一个派生种子
    }
  }
  return null;
}

/** 诊断用：返回每次尝试的结果（不影响 generateMap 的行为） */
export function generateMapDetailed(opts?: GenOptions): {
  result: GenResult | null;
  attempts: { seed: number; built: boolean; reason: string }[];
} {
  const o = resolveOptions(opts);
  const D = diffParams(o.diff, o.inten);
  const attempts: { seed: number; built: boolean; reason: string }[] = [];
  let result: GenResult | null = null;
  for (let a = 0; a < MAX_ATTEMPTS && !result; a++) {
    const attemptSeed = a === 0 ? o.seed : hash32(o.seed, 0x5eed + a);
    let built = false;
    let reason = '';
    const log: string[] = [];
    try {
      const out = buildAttempt(attemptSeed, o.width, D, log);
      if (out) {
        built = true;
        const res = finalize(out, o, D, log);
        if (res) {
          result = res;
          reason = '成功';
        } else {
          reason = log.join('；') || '收尾失败（重放 / 结构校验）';
        }
      } else {
        reason = log.join('；') || '构建失败';
      }
    } catch (e) {
      reason = `异常：${(e as Error).message}`;
    }
    attempts.push({ seed: attemptSeed, built, reason });
  }
  return { result, attempts };
}
