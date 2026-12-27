/**
 * 布局规划：决定整张图由哪些地形段、按什么顺序组成。
 *
 * 布局模型（"阶段 + 地形段"）：
 *   开场坑 → [中段 → 垂直段] × N → 填充段 → 终点
 * 垂直段至少一升一降（长图按难度增加到 2~4 个），保证主线真的上下起伏；
 * 中段负责节奏与机关；机关至少 2 类落在主线上。
 *
 * 规划器只产出"类型 + 参数"，具体落笔与可通关校验在 builder 里逐段进行，
 * 所以这里的宽度估算与实际完全一致（同一份 buildMotif）。
 */

import { START_LEN, GOAL_PLAT_LEN } from './constants.ts';
import { minVerticalSpan } from './difficulty.ts';
import { buildMotif, rollParams, type MotifCtx } from './motifs.ts';
import type { Rng } from './rng.ts';
import type { DiffParams, Mechanism, MotifKind, MotifParams, PlanSpec } from './types.ts';

export interface Plan {
  specs: PlanSpec[];
  startRow: number;
}

/** 中段可选的地形段 */
const MID_KINDS: MotifKind[] = ['pit', 'dash', 'boost', 'corridor', 'bounce', 'stairsUp', 'stairsDown'];

/**
 * 能提供"新机关类型"的段：低难度只放 2 类（走廊 + 加速带），
 * 难度 ≥ 0.4 或强度 ≥ 0.5 才解锁弹跳板 —— 机关种类数随难度单调增加。
 */
function mechPool(D: DiffParams): MotifKind[] {
  const out: MotifKind[] = ['corridor', 'boost'];
  if (D.diff >= 0.4 || D.inten >= 0.5) out.push('bounce');
  return out;
}

function pickMid(rng: Rng, D: DiffParams, bounceOk: boolean): MotifKind {
  const w = [3, D.pDash * 9, D.pMech * 2.5, D.pMech * 2.5, bounceOk ? D.pMech * 1.2 : 0, 0.5, 0.5];
  return MID_KINDS[rng.weighted(w)];
}

export function planMap(rng: Rng, width: number, D: DiffParams, log?: string[]): Plan | null {
  const note = (msg: string): void => {
    if (log) log.push(msg);
  };
  const startRow = rng.int(16, 20);
  const ctx: MotifCtx = {
    width,
    x: START_LEN,
    row: startRow,
    tailLen: START_LEN,
    diff: D.diff,
    inten: D.inten,
    rng,
  };
  const specs: PlanSpec[] = [];
  const mechs = new Set<Mechanism>();
  const pool = mechPool(D);
  const bounceOk = pool.includes('bounce');
  let minRow = startRow;
  let maxRow = startRow;
  const goalW = D.goalGap + GOAL_PLAT_LEN;

  /** 试着放一段；放不下（宽度或约束不满足）就返回 false，不改变任何状态 */
  const add = (kind: MotifKind, p: MotifParams): boolean => {
    const inst = buildMotif(kind, ctx, p, D);
    if (!inst) return false;
    // 后面至少还要留出"填充段 + 终点"
    if (width - inst.x1 - goalW < 4) return false;
    specs.push({ kind, p });
    ctx.x = inst.x1;
    ctx.row = inst.rowOut;
    ctx.tailLen = inst.tailX1 - inst.tailX0;
    if (inst.rowOut < minRow) minRow = inst.rowOut;
    if (inst.rowOut > maxRow) maxRow = inst.rowOut;
    for (const m of inst.mechs) mechs.add(m);
    return true;
  };

  const tryKinds = (kinds: MotifKind[], tries: number): boolean => {
    for (let t = 0; t < tries; t++) {
      const k = rng.pick(kinds);
      if (add(k, rollParams(k, ctx, D, rng))) return true;
    }
    return false;
  };

  /** 一定能放下的最小台阶（兜底用）：上行净升 2 行 / 下行净降 4 行 */
  const addSafeSteps = (up: boolean): boolean => {
    const steps = up
      ? [
          { gap: 1, len: 3, dy: 1 },
          { gap: 1, len: 3, dy: 1 },
        ]
      : [
          { gap: 1, len: 3, dy: 2 },
          { gap: 1, len: 3, dy: 2 },
        ];
    const base = rollParams(up ? 'stairsUp' : 'stairsDown', ctx, D, rng);
    return add(up ? 'stairsUp' : 'stairsDown', { ...base, steps });
  };

  /**
   * 一个垂直段：尽量让表面行净变化 ≥ 4 行，返回实际净变化（可能小于 4，
   * 由后面的"跨度补足"循环兜底，不再因为单段不足而整体放弃）。
   */
  const vertical = (up: boolean): number => {
    const before = ctx.row;
    const n = width >= 140 && rng.chance(0.5) ? 2 : 1;
    for (let k = 0; k < n; k++) {
      const kinds: MotifKind[] = up
        ? bounceOk
          ? ['tower', 'bounce', 'stairsUp']
          : ['tower', 'stairsUp']
        : ['shaft', 'stairsDown'];
      if (!tryKinds(kinds, 8) && !addSafeSteps(up)) break;
    }
    return up ? before - ctx.row : ctx.row - before;
  };

  // ---- 开场：一段简单的坑，先让玩家热身 ----
  {
    const p = rollParams('pit', ctx, D, rng);
    p.gap = rng.int(2, Math.max(2, Math.min(D.maxGap, 3)));
    p.dy = 0;
    p.spike = 0;
    p.len = rng.int(3, Math.max(3, Math.min(D.maxPlat, 6)));
    if (!add('pit', p)) {
      note('开场坑放不下');
      return null;
    }
  }

  // ---- 垂直结构：一升一降交替，长图按难度增加段数 ----
  const vcount = Math.min(D.nVert, Math.max(2, Math.floor((width - 30) / 45)));
  const firstUp = rng.chance(0.5);
  const vphases: boolean[] = [];
  for (let i = 0; i < vcount; i++) vphases.push((i % 2 === 0) === firstUp);

  for (let i = 0; i < vphases.length; i++) {
    const later = vphases.length - 1 - i;
    // 给后面的垂直段、填充段和终点预留列数
    const reserve = goalW + 4 + 12 * later + 14;
    let n = 0;
    while (n < 6 && width - ctx.x - reserve > 8) {
      // 机关还不够 2 类时，前两个中段强制放机关段
      const forceMech = mechs.size < 2 && n < 2;
      const prevKind = specs.length > 0 ? specs[specs.length - 1].kind : '';
      let k = forceMech ? rng.pick(pool) : pickMid(rng, D, bounceOk);
      // 连续两段不重复同一种地形：既避免"一路走廊"，也让相邻地图的差异更大
      for (let t = 0; t < 3 && k === prevKind; t++) {
        k = forceMech ? rng.pick(pool) : pickMid(rng, D, bounceOk);
      }
      if (k === prevKind) k = prevKind === 'pit' ? 'corridor' : 'pit';
      if (!add(k, rollParams(k, ctx, D, rng))) {
        if (!tryKinds(['pit', 'corridor'], 2)) break;
      }
      n++;
    }
    if (!vertical(vphases[i]) && vphases[i]) {
      note(`第 ${i + 1} 个垂直段（上升）净变化不足 4 行`);
    }
  }

  // ---- 垂直跨度不足时继续往更远的方向加一段 ----
  const need = minVerticalSpan(width);
  for (let guard = 0; guard < 4 && maxRow - minRow < need; guard++) {
    const up = ctx.row > (minRow + maxRow) / 2;
    if (vertical(up) < 1) break;
  }
  if (maxRow - minRow < need) {
    note(`垂直跨度 ${maxRow - minRow} < ${need}`);
    return null;
  }

  // ---- 机关不足 2 类时补一段 ----
  if (mechs.size < 2) {
    let ok = false;
    for (let t = 0; t < 8 && !ok; t++) {
      const k = rng.pick(pool);
      ok = add(k, rollParams(k, ctx, D, rng));
    }
    if (!ok) {
      note('机关只有 1 类且补不下第二类');
      return null;
    }
  }

  return { specs, startRow };
}
