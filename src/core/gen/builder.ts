/**
 * 增量构建器：按规划逐段摆放地形段，每放一段就用 bot 实际走一遍。
 *
 * 流程：
 *   规划 → [落笔 → bot 校验 → 失败则按降级链改参数重画] → 装饰（检查点 / 金币）
 * 任何一段始终过不了，就放弃本次尝试（外层换派生种子重来）。
 * 因为每段都是"走通了才留下"，最终地图的主线必然可通关。
 */

import { TILE, START_COL, START_LEN, P_H, GOAL_PLAT_LEN, BAND_TOP, MAX_FLAT } from './constants.ts';
import { makeCharGrid, surfaceStandable, hazardNear, maxFlatOf, type CharGrid } from './grid.ts';
import { World, makeState, cloneState, type PState } from './physics.ts';
import { solveMove, runTactic } from './bot.ts';
import { buildMotif, baseParams, repairList, type MotifCtx } from './motifs.ts';
import { planMap } from './planner.ts';
import { Rng, clamp } from './rng.ts';
import type {
  CellOp,
  DiffParams,
  Mechanism,
  MotifInstance,
  MotifKind,
  MotifParams,
  MoveSpec,
  Tactic,
} from './types.ts';

export interface BuildOut {
  grid: CharGrid;
  moves: MoveSpec[];
  tactics: Tactic[];
  insts: MotifInstance[];
  issues: string[];
  mechs: Mechanism[];
  startRow: number;
  seed: number;
}

function paintOps(grid: CharGrid, ops: CellOp[]): string[] {
  const prev: string[] = [];
  for (const op of ops) {
    prev.push(grid[op.r][op.c]);
    grid[op.r][op.c] = op.ch;
  }
  return prev;
}

function unpaintOps(grid: CharGrid, ops: CellOp[], prev: string[]): void {
  for (let i = ops.length - 1; i >= 0; i--) grid[ops[i].r][ops[i].c] = prev[i];
}

/** 检查点：长图每隔 5~10 段一个，放在主线航点上 */
function placeCheckpoints(
  grid: CharGrid,
  insts: MotifInstance[],
  D: DiffParams,
  issues: string[],
): void {
  const n = insts.length; // 含起点与终点
  const spots: number[] = [];
  if (n >= 10) {
    for (let i = D.cpInterval; i < n - 2; i += D.cpInterval) spots.push(i);
  } else if (n >= 6) {
    spots.push(Math.floor(n / 2));
  }
  let placed = 0;
  for (const i of spots) {
    const inst = insts[i];
    const c = inst.exitCol;
    const r = inst.rowOut - 1;
    if (c < 0 || c >= grid[0].length || r < 0 || r >= grid.length) continue;
    if (grid[r][c] !== '.') continue;
    if (!surfaceStandable(grid, c, r + 1)) continue;
    if (hazardNear(grid, c, r, 1)) continue;
    grid[r][c] = 'C';
    placed++;
  }
  if (spots.length > 0 && placed < spots.length) {
    issues.push(`检查点只放下 ${placed}/${spots.length} 个（其余位置不安全）`);
  }
}

/** 金币：只放在主线上方、脚下 3 格内有可站立面、且远离危险的位置 */
function placeCoins(
  grid: CharGrid,
  insts: MotifInstance[],
  D: DiffParams,
  rng: Rng,
): void {
  for (const inst of insts) {
    if (inst.kind === 'goal') continue; // 结尾保持干净
    for (const pl of inst.plats) {
      const len = pl.x1 - pl.x0;
      const k = Math.floor(len / D.coinEvery);
      for (let j = 0; j < k; j++) {
        const c = pl.x0 + 1 + j * D.coinEvery + rng.int(0, 1);
        if (c < pl.x0 || c >= pl.x1 - 1) continue;
        const r = pl.row - 1 - rng.int(0, 2);
        if (r < BAND_TOP || r >= grid.length) continue; // 不能跑到可玩带之外
        if (grid[r][c] !== '.') continue;
        if (hazardNear(grid, c, r, 2)) continue;
        // 脚下 3 格内必须有可站立面（与最终校验同一把尺子）
        let supported = false;
        for (let d = 1; d <= 3 && !supported; d++) {
          if (surfaceStandable(grid, c, r + d)) supported = true;
        }
        if (!supported) continue;
        grid[r][c] = 'o';
      }
    }
  }
}

/**
 * 可选移动平台：只作为支线（上方带一枚金币），绝不挡主线。
 * visited 是主线实际经过的格子（含 1 格余量），扫掠范围与之相交就放弃。
 */
export function placeMoving(
  grid: CharGrid,
  insts: MotifInstance[],
  D: DiffParams,
  rng: Rng,
  visited: Uint8Array,
  issues: string[],
): void {
  const w = grid[0].length;
  const h = grid.length;
  const clear = (c: number, r: number, ch: string): boolean => {
    const dc = ch === 'M' ? 3 : 1;
    const dr = ch === 'M' ? 1 : 3;
    for (let rr = r - dr; rr <= r + dr; rr++) {
      for (let cc = c - dc; cc <= c + dc; cc++) {
        if (rr < 0 || rr >= h || cc < 0 || cc >= w) return false;
        if (grid[rr][cc] !== '.') return false;
        if (visited[rr * w + cc]) return false;
      }
    }
    return true;
  };
  let placed = 0;
  let rejected = 0;
  for (const inst of insts) {
    if (inst.kind !== 'pit' && inst.kind !== 'stairsUp' && inst.kind !== 'stairsDown') continue;
    if (inst.tailX1 - inst.tailX0 < 4) continue;
    if (!rng.chance(D.pMove)) continue;
    const c = Math.floor((inst.tailX0 + inst.tailX1) / 2);
    const r = inst.rowOut - 6;
    if (r < BAND_TOP + 1) continue;
    const ch = rng.chance(0.7) ? 'M' : 'm';
    if (!clear(c, r, ch)) {
      rejected++;
      continue;
    }
    grid[r][c] = ch;
    // 平台正上方放一枚金币：站上去就能吃到，属于支线奖励而不是主线必经
    if (r - 1 >= BAND_TOP && grid[r - 1][c] === '.' && !hazardNear(grid, c, r - 1, 2)) {
      grid[r - 1][c] = 'o';
    }
    placed++;
    if (placed >= 3) break;
  }
  if (rejected > 0) issues.push(`${rejected} 个候选移动平台因贴近主线被放弃`);
}

/** 一次完整的构建尝试；失败返回 null。log 给定时记录失败原因（诊断用） */
export function buildAttempt(
  seed: number,
  width: number,
  D: DiffParams,
  log?: string[],
): BuildOut | null {
  const root = new Rng(seed);
  const planLog: string[] = [];
  const plan = planMap(root.fork(1), width, D, planLog);
  if (!plan) {
    if (log) log.push(`规划失败：${planLog.join('；') || '未知原因'}`);
    return null;
  }

  const rng = root.fork(2);
  const grid = makeCharGrid(width);
  const ctx: MotifCtx = {
    width,
    x: START_LEN,
    row: plan.startRow,
    tailLen: START_LEN,
    diff: D.diff,
    inten: D.inten,
    rng,
  };
  const issues: string[] = [];
  const moves: MoveSpec[] = [];
  const tactics: Tactic[] = [];
  const insts: MotifInstance[] = [];
  const goalW = D.goalGap + GOAL_PLAT_LEN;

  // ---- 起点 ----
  const start = buildMotif('start', ctx, baseParams(), D);
  if (!start) return null;
  paintOps(grid, start.ops);
  insts.push(start);
  let state: PState = makeState(START_COL * TILE + 3, plan.startRow * TILE - P_H);

  /**
   * 放一段地形：落笔 → bot 逐个移动走通 → 通过则保留；
   * 否则按降级链换参数重画。所有降级都不会让段变宽。
   * mode：normal = 后面还要留出"填充段 + 终点"；final = 恰好填满到终点前；goal = 恰好铺到地图右端。
   */
  const place = (kind: MotifKind, p0: MotifParams, mode: 'normal' | 'final' | 'goal' = 'normal'): boolean => {
    const variants = [p0, ...repairList(kind, p0)];
    let lastReason = '所有变体都无法构造（宽度或公平性约束不满足）';
    for (let k = 0; k < variants.length; k++) {
      const inst = buildMotif(kind, ctx, variants[k], D);
      if (!inst) continue;
      if (mode === 'normal' && width - inst.x1 - goalW < 4) {
        lastReason = '剩余空间不足';
        continue;
      }
      if (mode === 'final' && inst.x1 !== width - goalW) {
        lastReason = '无法恰好填满剩余列';
        continue;
      }
      if (mode === 'goal' && inst.x1 !== width) {
        lastReason = '终点位置不对';
        continue;
      }
      const prev = paintOps(grid, inst.ops);
      // 同一行连续可站立面不得超过 MAX_FLAT（相邻地形段的平台会连成一条）
      if (maxFlatOf(grid) > MAX_FLAT) {
        lastReason = `会让同一行连续可站立面超过 ${MAX_FLAT}`;
        unpaintOps(grid, inst.ops, prev);
        continue;
      }
      const world = new World(grid);
      let s = cloneState(state);
      const tacs: Tactic[] = [];
      let ok = true;
      let reason = '';
      for (let i = 0; i < inst.moves.length; i++) {
        const mv = inst.moves[i];
        const r = solveMove(world, s, mv);
        if (!r.ok) {
          ok = false;
          reason = `第 ${i} 步 ${mv.kind}：${r.reason}`;
          break;
        }
        s = r.end as PState;
        tacs.push(r.tactic as Tactic);
      }
      if (!ok) {
        lastReason = reason;
        unpaintOps(grid, inst.ops, prev);
        continue;
      }
      if (k > 0) issues.push(`「${inst.label}」降级 ${k} 次后通过（原因：${reason}）`);
      state = s;
      for (let i = 0; i < inst.moves.length; i++) {
        moves.push(inst.moves[i]);
        tactics.push(tacs[i]);
      }
      insts.push(inst);
      ctx.x = inst.x1;
      ctx.row = inst.rowOut;
      ctx.tailLen = inst.tailX1 - inst.tailX0;
      return true;
    }
    if (log) log.push(`${kind}@列${ctx.x}/行${ctx.row} 全部变体失败（${lastReason}）`);
    return false;
  };

  // ---- 规划好的主体 ----
  for (const spec of plan.specs) {
    if (!place(spec.kind, spec.p)) return null;
  }

  // ---- 填充段：吸收剩余列数（降级会让前面的段变窄，所以这里要重新量） ----
  // 每次至少吃掉 4 列，所以循环次数以宽度为上限必然收敛。
  for (let guard = 0; guard < width && width - ctx.x - goalW > 14; guard++) {
    const f = width - ctx.x - goalW;
    const p = baseParams();
    p.gap = rng.int(2, Math.max(2, Math.min(D.maxGap, 4)));
    p.len = clamp(f - 8, 3, 8);
    p.dy = 0;
    p.spike = 0;
    p.lava = rng.chance(D.pLava);
    if (!place('pit', p)) return null;
  }
  {
    const f = width - ctx.x - goalW;
    if (f < 4) {
      if (log) log.push(`收尾前只剩 ${f} 列，不足 4 列`);
      return null;
    }
    const p = baseParams();
    p.len = clamp(f - 2, 2, 12);
    p.gap = f - p.len;
    if (p.gap < 2) {
      p.gap = 2;
      p.len = f - 2;
    }
    if (p.gap > 6 || p.len < 2 || p.len > 14) {
      if (log) log.push(`收尾填充段参数不合法（剩余 ${f} 列 → 坑 ${p.gap} / 平台 ${p.len}）`);
      return null;
    }
    p.dy = p.gap === 6 ? -1 : 0;
    p.spike = 0;
    p.lava = rng.chance(D.pLava);
    if (!place('pit', p, 'final')) return null;
  }
  if (ctx.x !== width - goalW) {
    if (log) log.push(`收尾后光标 ${ctx.x} ≠ ${width - goalW}`);
    return null;
  }

  // ---- 终点 ----
  if (!place('goal', { ...baseParams(), gap: D.goalGap, dy: 0 }, 'goal')) return null;

  // ---- 装饰 ----
  placeCheckpoints(grid, insts, D, issues);
  placeCoins(grid, insts, D, rng);

  const mechSet = new Set<Mechanism>();
  for (const inst of insts) for (const m of inst.mechs) mechSet.add(m);

  return {
    grid,
    moves,
    tactics,
    insts,
    issues,
    mechs: Array.from(mechSet),
    startRow: plan.startRow,
    seed,
  };
}

/** 供测试 / 调试：把一次构建尝试的轨迹重放出来 */
export function replayRoute(
  out: BuildOut,
  trace?: number[],
): { ok: boolean; reason: string; deaths: number; end: PState } {
  const world = new World(out.grid);
  let s = makeState(START_COL * TILE + 3, out.startRow * TILE - P_H);
  for (let i = 0; i < out.moves.length; i++) {
    const r = runTactic(world, s, out.moves[i], out.tactics[i], false, trace);
    if (!r.ok) return { ok: false, reason: `第 ${i} 步：${r.reason}`, deaths: 1, end: r.end };
    s = r.end;
  }
  if (!s.reached) return { ok: false, reason: '没有碰到 E', deaths: 0, end: s };
  return { ok: true, reason: '', deaths: 0, end: s };
}
