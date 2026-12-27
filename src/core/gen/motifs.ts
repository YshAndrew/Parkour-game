/**
 * 地形段（motif）库：把"一段地形"翻译成落笔操作 + 主线移动。
 *
 * 每种地形段都以"上一段的尾平台右边缘"为起点，向右占用若干列，
 * 并以一块新的尾平台收尾；主线就是这些尾平台首尾相接。
 *
 * 公平性在构造期就写死（见各 build 函数的前置检查）：
 *  - 普通坑 ≤ 6 格（6 格坑落点必须更低）；冲刺坑 7~9 格，助跑 ≥ 4、落点 ≥ 5；
 *  - 尖刺组前后各留 ≥ 2 格；
 *  - 上升一次最多 2 行，且上升 2 行时坑 ≤ 3；
 *  - 同一行连续可站立面 ≤ RUN_BUDGET（14），给 maxFlat 18 留余量。
 */

import {
  TILE,
  START_COL,
  START_LEN,
  GOAL_PLAT_LEN,
  SURF_MIN,
  SURF_MAX,
  BAND_TOP,
  LAVA_TOP,
  SPIKE_MARGIN,
  MAX_SPIKE_W,
  MAX_NORMAL_GAP,
  MAX_DASH_GAP,
  MIN_DASH_RUNUP,
  MIN_DASH_LANDING,
  MIN_LANDING,
  RUN_BUDGET,
  BOUNCE_MIN_ROW,
  MAX_LAVA_W,
} from './constants.ts';
import type {
  CellOp,
  DiffParams,
  Mechanism,
  MotifInstance,
  MotifKind,
  MotifParams,
  MoveSpec,
  PlatInfo,
  SpikeStrip,
} from './types.ts';
import type { Rng } from './rng.ts';

/** 地形段的构造上下文：当前光标、当前表面行、上一段尾平台长度 */
export interface MotifCtx {
  width: number;
  x: number;
  row: number;
  tailLen: number;
  diff: number;
  inten: number;
  rng: Rng;
}

/** 坑跳的起跳提前量候选（px）：负数 = 越过边缘后靠土狼时间起跳 */
export const PIT_MARGINS = [-4, 0, 4, 8, 14];
/** 贴墙跳（目标平台紧邻且更高）的起跳提前量候选（px） */
export const WALL_MARGINS = [28, 20, 36, 12];

export function baseParams(): MotifParams {
  return {
    gap: 2,
    len: 3,
    dy: 0,
    lead: 0,
    spike: 0,
    spikeAt: SPIKE_MARGIN,
    lava: false,
    steps: [],
    levels: 2,
    wide: 6,
    rise: 4,
    off: 1,
    wallH: 5,
    drop: 1,
    len2: 4,
    runup: MIN_DASH_RUNUP,
  };
}

// ---------------------------------------------------------------- 落笔工具

function solid(ops: CellOp[], x0: number, x1: number, row: number, thick: number): void {
  for (let r = row; r < row + thick; r++) {
    for (let c = x0; c < x1; c++) ops.push({ c, r, ch: '#' });
  }
}

function thin(ops: CellOp[], x0: number, x1: number, row: number, ch: string): void {
  for (let c = x0; c < x1; c++) ops.push({ c, r: row, ch });
}

/** 坑底局部岩浆池：只画在 27~31 行，且宽度远小于整行 */
function lavaOps(ops: CellOp[], pits: { c0: number; c1: number }[], want: boolean): void {
  if (!want) return;
  for (const pit of pits) {
    const w = pit.c1 - pit.c0;
    if (w < 2) continue;
    const inset = w >= 4 ? 1 : 0;
    const a = pit.c0 + inset;
    const b = pit.c1 - inset;
    if (b - a > MAX_LAVA_W) continue;
    for (let r = LAVA_TOP + 2; r <= LAVA_TOP + 3; r++) {
      for (let c = a; c < b; c++) ops.push({ c, r, ch: '~' });
    }
  }
}

function mkMove(
  kind: MoveSpec['kind'],
  dir: 1 | -1,
  trigX: number,
  margins: number[],
  targets: number[],
  surfRow: number,
  px0: number,
  px1: number,
  dash = false,
  strictNoBoost = false,
  untilReached = false,
  reachOk = false,
): MoveSpec {
  return {
    kind,
    dir,
    trigX,
    margins,
    targets: targets.filter((c) => c >= px0 && c < px1),
    surfRow,
    px0,
    px1,
    dash,
    strictNoBoost,
    untilReached,
    reachOk,
  };
}

function walkMove(col: number, row: number): MoveSpec {
  return mkMove('walk', 1, 0, [0], [col], row, col, col + 1);
}

function mkInst(
  kind: MotifKind,
  ctx: MotifCtx,
  x1: number,
  rowOut: number,
  ops: CellOp[],
  moves: MoveSpec[],
  exitCol: number,
  tailX0: number,
  tailX1: number,
  tailKind: '#' | '=' | '-',
  mechs: Mechanism[],
  spikes: SpikeStrip[],
  pits: { c0: number; c1: number }[],
  plats: PlatInfo[],
  label: string,
): MotifInstance {
  return {
    kind,
    x0: ctx.x,
    x1,
    rowIn: ctx.row,
    rowOut,
    ops,
    moves,
    exitCol,
    tailX0,
    tailX1,
    tailKind,
    mechs,
    spikes,
    pits,
    plats,
    label,
  };
}

// ---------------------------------------------------------------- 各地形段

/** 起点：一块安全的出生平台，S 身后留足空地 */
function buildStart(ctx: MotifCtx): MotifInstance {
  const ops: CellOp[] = [];
  solid(ops, 0, START_LEN, ctx.row, 2);
  ops.push({ c: START_COL, r: ctx.row - 1, ch: 'S' });
  return mkInst(
    'start',
    { ...ctx, x: 0 },
    START_LEN,
    ctx.row,
    ops,
    [],
    START_COL,
    0,
    START_LEN,
    '#',
    [],
    [],
    [],
    [{ x0: 0, x1: START_LEN, row: ctx.row }],
    '起点',
  );
}

/** 普通坑：跳过去，落点平台可带一组尖刺 */
function buildPit(ctx: MotifCtx, p: MotifParams): MotifInstance | null {
  const row = ctx.row + p.dy;
  if (row < SURF_MIN || row > SURF_MAX) return null;
  if (p.gap < 2 || p.gap > MAX_NORMAL_GAP) return null;
  if (p.gap === MAX_NORMAL_GAP && p.dy > -1) return null; // 6 格坑落点必须更低
  if (p.dy >= 1 && p.gap > 4) return null; // 上升 1 行时坑不超过 4
  if (p.dy >= 2 && p.gap > 3) return null; // 上升 2 行时坑不超过 3
  if (p.len < MIN_LANDING) return null;

  const x0 = ctx.x;
  const px0 = x0 + p.gap;
  const px1 = px0 + p.len;
  if (px1 > ctx.width) return null;

  const ops: CellOp[] = [];
  solid(ops, px0, px1, row, p.len >= 4 ? 2 : 1);
  const spikes: SpikeStrip[] = [];
  if (p.spike > 0) {
    if (p.spike > MAX_SPIKE_W) return null;
    if (p.spikeAt < SPIKE_MARGIN || p.spikeAt + p.spike + SPIKE_MARGIN > p.len) return null;
    for (let i = 0; i < p.spike; i++) {
      ops.push({ c: px0 + p.spikeAt + i, r: row - 1, ch: '^' });
    }
    spikes.push({ c: px0 + p.spikeAt, w: p.spike, row: row - 1 });
  }
  const pits = [{ c0: x0, c1: px0 }];
  lavaOps(ops, pits, p.lava);

  const moves: MoveSpec[] = [mkMove('jump', 1, x0 * TILE, PIT_MARGINS, [px0], row, px0, px1)];
  const exitCol = p.len >= 3 ? px1 - 2 : px0;
  if (exitCol !== px0) moves.push(walkMove(exitCol, row));

  return mkInst(
    'pit',
    ctx,
    px1,
    row,
    ops,
    moves,
    exitCol,
    px0,
    px1,
    '#',
    [],
    spikes,
    pits,
    [{ x0: px0, x1: px1, row }],
    p.spike > 0 ? '尖刺坑' : '坑',
  );
}

/** 冲刺坑：先延伸一段助跑，再跨 7~9 格 */
function buildDash(ctx: MotifCtx, p: MotifParams): MotifInstance | null {
  const row = ctx.row + p.dy;
  if (row < SURF_MIN || row > SURF_MAX) return null;
  if (p.gap < 7 || p.gap > MAX_DASH_GAP) return null;
  if (p.len < MIN_DASH_LANDING) return null;
  if (p.dy > 0) return null;
  if (p.gap >= 9 && p.dy > -1) return null; // 9 格冲刺坑落点必须更低
  if (p.lead < 0) return null;
  if (ctx.tailLen + p.lead > RUN_BUDGET) return null;
  if (ctx.tailLen + p.lead < Math.max(MIN_DASH_RUNUP, p.runup)) return null;

  const x0 = ctx.x;
  const lx1 = x0 + p.lead;
  const px0 = lx1 + p.gap;
  const px1 = px0 + p.len;
  if (px1 > ctx.width) return null;

  const ops: CellOp[] = [];
  if (p.lead > 0) solid(ops, x0, lx1, ctx.row, 1);
  solid(ops, px0, px1, row, p.len >= 4 ? 2 : 1);
  const pits = [{ c0: lx1, c1: px0 }];
  lavaOps(ops, pits, p.lava);

  const exitCol = px1 - 2;
  const moves: MoveSpec[] = [
    mkMove('jump', 1, lx1 * TILE, PIT_MARGINS, [px0 + 1, px0], row, px0, px1, true),
    walkMove(exitCol, row),
  ];
  const plats: PlatInfo[] = [];
  if (p.lead > 0) plats.push({ x0, x1: lx1, row: ctx.row });
  plats.push({ x0: px0, x1: px1, row });

  return mkInst('dash', ctx, px1, row, ops, moves, exitCol, px0, px1, '#', [], [], pits, plats, '冲刺坑');
}

/** 加速带：助跑末端放 '>'，跨 7~8 格落到更低的宽平台 */
function buildBoost(ctx: MotifCtx, p: MotifParams): MotifInstance | null {
  const row = ctx.row - p.drop;
  if (row < SURF_MIN || row > SURF_MAX) return null;
  if (p.drop < 1 || p.drop > 2) return null;
  if (p.gap < 7 || p.gap > 8) return null;
  if (p.len < 6) return null;
  if (p.lead < 3) return null;
  if (ctx.tailLen + p.lead > RUN_BUDGET) return null;

  const x0 = ctx.x;
  const lx1 = x0 + p.lead;
  const px0 = lx1 + p.gap;
  const px1 = px0 + p.len;
  if (px1 > ctx.width) return null;

  const ops: CellOp[] = [];
  solid(ops, x0, lx1, ctx.row, 1);
  ops.push({ c: lx1 - 1, r: ctx.row - 1, ch: '>' });
  solid(ops, px0, px1, row, 2);
  const pits = [{ c0: lx1, c1: px0 }];
  lavaOps(ops, pits, p.lava);

  const exitCol = px1 - 2;
  const moves: MoveSpec[] = [
    // 冲刺 + 关掉加速带也能过：加速带只影响节奏，不作为通过的唯一依据
    mkMove('jump', 1, lx1 * TILE, PIT_MARGINS, [px0 + 1, px0], row, px0, px1, true, true),
    walkMove(exitCol, row),
  ];
  const plats: PlatInfo[] = [
    { x0, x1: lx1, row: ctx.row },
    { x0: px0, x1: px1, row },
  ];
  return mkInst(
    'boost',
    ctx,
    px1,
    row,
    ops,
    moves,
    exitCol,
    px0,
    px1,
    '#',
    ['boost'],
    [],
    pits,
    plats,
    '加速带',
  );
}

/** 阶梯：连续几级平台，逐级上升（up=+1）或下降（up=-1） */
function buildStairs(ctx: MotifCtx, p: MotifParams, up: 1 | -1): MotifInstance | null {
  if (p.steps.length === 0) return null;
  const ops: CellOp[] = [];
  const moves: MoveSpec[] = [];
  const plats: PlatInfo[] = [];
  const pits: { c0: number; c1: number }[] = [];
  let cur = ctx.x;
  let row = ctx.row;
  let lastLen = 0;

  for (const s of p.steps) {
    if (s.len < MIN_LANDING) return null;
    if (up > 0) {
      if (s.dy < 1 || s.dy > 2) return null;
      if (s.gap === 0 && s.dy > 1) return null; // 贴墙只允许上升 1 行
      if (s.gap === 0 && s.len < 3) return null; // 贴墙跳的落点至少 3 格，留足容错
      if (s.gap > 3) return null;
      if (s.dy === 2 && s.gap > 3) return null;
      if (s.dy === 1 && s.gap > 4) return null;
    } else {
      if (s.dy < 1 || s.dy > 3) return null;
      if (s.gap > 6) return null;
    }
    const sx0 = cur + s.gap;
    const sx1 = sx0 + s.len;
    row -= s.dy * up;
    if (row < SURF_MIN || row > SURF_MAX) return null;
    if (sx1 > ctx.width) return null;
    solid(ops, sx0, sx1, row, s.len >= 4 ? 2 : 1);
    if (s.gap > 0) pits.push({ c0: cur, c1: sx0 });

    if (up > 0) {
      if (s.gap === 0) {
        moves.push(mkMove('jump', 1, sx0 * TILE, WALL_MARGINS, [sx0, sx0 + 1], row, sx0, sx1));
      } else {
        moves.push(mkMove('jump', 1, cur * TILE, PIT_MARGINS, [sx0, sx0 + 1], row, sx0, sx1));
      }
    } else if (s.gap <= 1) {
      moves.push(mkMove('drop', 1, cur * TILE, [0], [sx0, sx0 + 1, sx0 + 2], row, sx0, sx1));
    } else {
      moves.push(mkMove('jump', 1, cur * TILE, PIT_MARGINS, [sx0, sx0 + 1], row, sx0, sx1));
    }
    plats.push({ x0: sx0, x1: sx1, row });
    cur = sx1;
    lastLen = s.len;
  }

  lavaOps(ops, pits, p.lava);
  const lastX0 = cur - lastLen;
  const exitCol = lastLen >= 3 ? cur - 2 : lastX0;
  moves.push(walkMove(exitCol, row));

  return mkInst(
    up > 0 ? 'stairsUp' : 'stairsDown',
    ctx,
    cur,
    row,
    ops,
    moves,
    exitCol,
    lastX0,
    cur,
    '#',
    [],
    [],
    pits,
    plats,
    up > 0 ? '台阶上行' : '台阶下行',
  );
}

/**
 * 上升塔：3 个槽位（左 / 中 / 右，每槽 2 格）里左右折返的单向平台，每层上升 2 行。
 * 主线必须靠"单向平台"才能上去 —— 机关真正影响路线。
 *
 * 硬约束（保证"站立格与头顶格都必须是空的"）：
 *  - 基座在左槽，所以第 1 层不能在左槽；
 *  - 相邻两层必须落在相邻槽位（列范围不相交），站立格头顶不会被上一层压住；
 *  - 顶层固定在右槽，主线从右侧继续。
 */
function towerSlots(n: number, rng: Rng): number[] | null {
  const out: number[] = [];
  const dfs = (k: number, prev: number): boolean => {
    if (k === n) return true;
    const opts: number[] = [];
    for (let s = 0; s <= 2; s++) {
      if (k === 0 && s === 0) continue; // 第 1 层不能压在基座正上方
      if (k > 0 && Math.abs(s - prev) !== 1) continue; // 相邻层必须错开
      if (k === n - 1 && s !== 2) continue; // 顶层在右槽
      opts.push(s);
    }
    for (let i = opts.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      const t = opts[i];
      opts[i] = opts[j];
      opts[j] = t;
    }
    for (const s of opts) {
      out.push(s);
      if (dfs(k + 1, s)) return true;
      out.pop();
    }
    return false;
  };
  return dfs(0, -1) ? out : null;
}

function buildTower(ctx: MotifCtx, p: MotifParams): MotifInstance | null {
  if (p.levels < 1 || p.levels > 4) return null;
  const slotW = 2;
  const wt = slotW * 3;
  const topRow = ctx.row - 2 * p.levels;
  if (topRow < SURF_MIN) return null;
  const x0 = ctx.x;
  const x1 = x0 + wt;
  if (x1 > ctx.width) return null;
  const slots = towerSlots(p.levels, ctx.rng);
  if (!slots) return null;

  const ops: CellOp[] = [];
  const moves: MoveSpec[] = [];
  const plats: PlatInfo[] = [];
  solid(ops, x0, x0 + slotW, ctx.row, 1);
  moves.push(walkMove(x0 + 1, ctx.row));
  plats.push({ x0, x1: x0 + slotW, row: ctx.row });

  for (let k = 1; k <= p.levels; k++) {
    const r = ctx.row - 2 * k;
    const s = slots[k - 1];
    const px0 = x0 + s * slotW;
    const px1 = px0 + slotW;
    // 只用 '=' 作单向平台：游戏本体只把 '=' 认作可支撑（'-' 是装饰）
    thin(ops, px0, px1, r, '=');
    const from = k === 1 ? 0 : slots[k - 2];
    const targets = from < s ? [px0, px0 + 1] : [px1 - 1, px1 - 2];
    moves.push(mkMove('jumpup', from < s ? 1 : -1, 0, [0], targets, r, px0, px1));
    plats.push({ x0: px0, x1: px1, row: r });
  }

  const exitCol = x1 - 2;
  moves.push(walkMove(exitCol, topRow));
  return mkInst(
    'tower',
    ctx,
    x1,
    topRow,
    ops,
    moves,
    exitCol,
    x1 - slotW,
    x1,
    '=',
    ['oneway'],
    [],
    [],
    plats,
    '上升塔',
  );
}

/**
 * 下降竖井：左右两堵实心墙夹着交替出现的平台，逐层下落到井底，
 * 再从右墙底部的 2 格高出口钻出去（出口同时就是"低天花板走廊"）。
 */
function buildShaft(ctx: MotifCtx, p: MotifParams): MotifInstance | null {
  const inner = p.wide;
  if (inner !== 5 && inner !== 6) return null;
  if (p.levels < 1 || p.levels > 3) return null;
  if (p.len < 3 || p.len > 4) return null;
  const bottomRow = ctx.row + 2 * p.levels + 3;
  if (bottomRow > SURF_MAX) return null;
  const x0 = ctx.x;
  const x1 = x0 + inner + p.len;
  if (x1 > ctx.width) return null;
  const pwL = 3;
  const pwR = inner - pwL;

  const ops: CellOp[] = [];
  const moves: MoveSpec[] = [];
  const plats: PlatInfo[] = [];
  // 左墙：挂在上一段尾平台最后一格的正下方
  for (let r = ctx.row + 1; r < bottomRow; r++) ops.push({ c: x0 - 1, r, ch: '#' });
  // 右墙：底部留 2 格高出口
  for (let r = ctx.row + 1; r <= bottomRow - 3; r++) ops.push({ c: x0 + inner, r, ch: '#' });

  for (let k = 1; k <= p.levels; k++) {
    const r = ctx.row + 2 * k;
    const left = k % 2 === 1;
    const px0 = left ? x0 : x0 + inner - pwR;
    const px1 = px0 + (left ? pwL : pwR);
    // 平台用单向板 '='：层间只隔 2 行（32px），角色身高 18px，
    // 实心平台会挡住"从上一层走到下一层"的路线，单向板则只从上方落脚。
    // （只用 '='：游戏本体只认 '=' 承重）
    thin(ops, px0, px1, r, '=');
    const dir: 1 | -1 = k === 1 ? 1 : left ? -1 : 1;
    const targets =
      k === 1 ? [px0 + 2, px0 + 1, px0] : left ? [px0, px0 + 1, px0 + 2] : [px1 - 1, px1 - 2];
    moves.push(mkMove('drop', dir, 0, [0], targets, r, px0, px1));
    plats.push({ x0: px0, x1: px1, row: r });
  }

  solid(ops, x0, x1, bottomRow, 2);
  const lastLeft = p.levels % 2 === 1;
  const bTargets = lastLeft
    ? [x0 + inner - 1, x0 + inner - 2, x0 + inner - 3]
    : [x0, x0 + 1, x0 + 2];
  moves.push(
    mkMove('drop', lastLeft ? 1 : -1, 0, [0], bTargets, bottomRow, x0, x1),
  );
  plats.push({ x0, x1: x1, row: bottomRow });

  const exitCol = x0 + inner + 1;
  moves.push(walkMove(exitCol, bottomRow));

  return mkInst(
    'shaft',
    ctx,
    x1,
    bottomRow,
    ops,
    moves,
    exitCol,
    x0 + inner + 1,
    x1,
    '#',
    // 井里的层板是单向平台（主线必须靠它们逐层下落），出口是低天花板走廊
    ['corridor', 'oneway'],
    [],
    [],
    plats,
    '下降竖井',
  );
}

/** 弹跳板：踩上去被弹起 4~5 行，落到右上方的一块单向平台上 */
function buildBounce(ctx: MotifCtx, p: MotifParams): MotifInstance | null {
  if (ctx.row < BOUNCE_MIN_ROW) return null;
  if (p.lead < 3 || p.lead > 6) return null;
  if (p.rise < 3 || p.rise > 5) return null;
  if (p.off < 1 || p.off > 3) return null;
  if (p.len2 < 4) return null;
  if (ctx.tailLen + p.lead > RUN_BUDGET) return null;
  const row = ctx.row - p.rise;
  if (row < SURF_MIN) return null;

  const x0 = ctx.x;
  const padCol = x0 + p.lead - 1;
  const tx0 = padCol + p.off;
  const tx1 = tx0 + p.len2;
  if (tx1 > ctx.width) return null;

  const ops: CellOp[] = [];
  solid(ops, x0, x0 + p.lead, ctx.row, 1);
  ops.push({ c: padCol, r: ctx.row - 1, ch: 'B' });
  thin(ops, tx0, tx1, row, '=');

  const exitCol = tx1 - 2;
  const moves: MoveSpec[] = [
    mkMove('bounce', 1, padCol * TILE, [0], [tx0 + 1, tx0], row, tx0, tx1),
    walkMove(exitCol, row),
  ];
  const plats: PlatInfo[] = [
    { x0, x1: x0 + p.lead, row: ctx.row },
    { x0: tx0, x1: tx1, row },
  ];
  return mkInst(
    'bounce',
    ctx,
    tx1,
    row,
    ops,
    moves,
    exitCol,
    tx0,
    tx1,
    '=',
    ['bounce', 'oneway'],
    [],
    [],
    plats,
    '弹跳板',
  );
}

/** 低天花板走廊：一堵实心墙，底部只留 2 格高的隧道，只能走不能跳 */
function buildCorridor(ctx: MotifCtx, p: MotifParams): MotifInstance | null {
  if (p.len < 4 || p.len > 7) return null;
  if (p.wallH < 5 || p.wallH > 7) return null;
  const top = ctx.row - 2 - p.wallH;
  if (top < BAND_TOP) return null;
  if (ctx.tailLen + p.len + 2 > RUN_BUDGET) return null;

  const x0 = ctx.x;
  const x1 = x0 + p.len + 2;
  if (x1 > ctx.width) return null;

  const ops: CellOp[] = [];
  solid(ops, x0, x1, ctx.row, 2);
  for (let r = ctx.row - 3; r >= top; r--) {
    for (let c = x0; c < x0 + p.len; c++) ops.push({ c, r, ch: '#' });
  }

  const exitCol = x0 + p.len;
  const moves: MoveSpec[] = [walkMove(exitCol, ctx.row)];
  return mkInst(
    'corridor',
    ctx,
    x1,
    ctx.row,
    ops,
    moves,
    exitCol,
    x0 + p.len,
    x1,
    '#',
    ['corridor'],
    [],
    [],
    [{ x0, x1, row: ctx.row }],
    '低天花板走廊',
  );
}

/** 终点：跨一个小坑，落在只有 4 格的平台上，E 在倒数第 2 列 */
function buildGoal(ctx: MotifCtx, p: MotifParams): MotifInstance | null {
  if (p.gap < 2 || p.gap > 3) return null;
  const row = ctx.row + p.dy;
  if (row < SURF_MIN || row > SURF_MAX) return null;
  const x0 = ctx.x;
  const px0 = x0 + p.gap;
  const px1 = px0 + GOAL_PLAT_LEN;
  if (px1 !== ctx.width) return null;

  const ops: CellOp[] = [];
  solid(ops, px0, px1, row, 2);
  ops.push({ c: px1 - 2, r: row - 1, ch: 'E' });

  const moves: MoveSpec[] = [
    mkMove('jump', 1, x0 * TILE, PIT_MARGINS, [px0], row, px0, px1, false, false, false, true),
    mkMove('goalwalk', 1, 0, [0], [px1 - 2], row, px0, px1, false, false, true),
  ];
  return mkInst(
    'goal',
    ctx,
    px1,
    row,
    ops,
    moves,
    px1 - 2,
    px0,
    px1,
    '#',
    [],
    [],
    [{ c0: x0, c1: px0 }],
    [{ x0: px0, x1: px1, row }],
    '终点',
  );
}

/** 按类型构造地形段；参数不满足公平性 / 边界约束时返回 null */
export function buildMotif(
  kind: MotifKind,
  ctx: MotifCtx,
  p: MotifParams,
  _D: DiffParams,
): MotifInstance | null {
  switch (kind) {
    case 'start':
      return buildStart(ctx);
    case 'pit':
      return buildPit(ctx, p);
    case 'dash':
      return buildDash(ctx, p);
    case 'boost':
      return buildBoost(ctx, p);
    case 'stairsUp':
      return buildStairs(ctx, p, 1);
    case 'stairsDown':
      return buildStairs(ctx, p, -1);
    case 'tower':
      return buildTower(ctx, p);
    case 'shaft':
      return buildShaft(ctx, p);
    case 'bounce':
      return buildBounce(ctx, p);
    case 'corridor':
      return buildCorridor(ctx, p);
    case 'goal':
      return buildGoal(ctx, p);
    default:
      return null;
  }
}

// ---------------------------------------------------------------- 参数随机

/** 按难度参数随机出一组地形段参数 */
export function rollParams(kind: MotifKind, ctx: MotifCtx, D: DiffParams, rng: Rng): MotifParams {
  const b = baseParams();
  switch (kind) {
    case 'pit': {
      const gap = rng.int(2, Math.max(2, D.maxGap));
      // 先决定要不要尖刺：带尖刺的平台至少要 2×留白+1 格，
      // 否则高难度（平台变短）时尖刺永远放不下，尖刺数反而随难度下降。
      const wantSpike = rng.chance(D.pSpike);
      const lenMin = wantSpike ? Math.max(2 * SPIKE_MARGIN + 1, D.minPlat) : D.minPlat;
      const len = rng.int(lenMin, Math.max(lenMin, D.maxPlat));
      let dy = 0;
      if (gap >= 6) dy = -rng.int(1, 2);
      else if (rng.chance(0.22)) dy = rng.pick([1, -1, -2]);
      if (dy > 0 && gap > 4) dy = 0;
      let spike = 0;
      let spikeAt = SPIKE_MARGIN;
      if (wantSpike && len >= 2 * SPIKE_MARGIN + 1) {
        const maxW = Math.min(D.spikeMax, len - 2 * SPIKE_MARGIN);
        spike = rng.int(1, Math.max(1, maxW));
        spikeAt = rng.int(SPIKE_MARGIN, len - SPIKE_MARGIN - spike);
      }
      return { ...b, gap, len, dy, spike, spikeAt, lava: rng.chance(D.pLava) };
    }
    case 'dash': {
      // 助跑要求随强度提高：need = 4 → 6 格
      const need = D.runup;
      const lead = ctx.tailLen >= need + 1 ? 0 : Math.max(2, need + 1 - ctx.tailLen);
      const gap = rng.int(7, Math.max(7, D.dashMax));
      const len = rng.int(MIN_DASH_LANDING, MIN_DASH_LANDING + 3);
      const dy = gap >= 9 ? -1 : rng.chance(0.3) ? -1 : 0;
      return { ...b, lead, gap, len, dy, lava: rng.chance(D.pLava), runup: need };
    }
    case 'boost': {
      return {
        ...b,
        lead: rng.int(3, 4),
        gap: rng.int(7, 8),
        len: rng.int(6, 8),
        drop: rng.int(1, 2),
        lava: rng.chance(D.pLava),
      };
    }
    case 'stairsUp': {
      const n = rng.int(2, 3);
      const steps: MotifParams['steps'] = [];
      for (let k = 0; k < n; k++) {
        const gap = rng.int(0, 2);
        steps.push({
          gap,
          len: gap === 0 ? rng.int(3, 4) : rng.int(2, 4),
          dy: gap === 0 ? 1 : rng.int(1, 2),
        });
      }
      return { ...b, steps };
    }
    case 'stairsDown': {
      const n = rng.int(2, 3);
      const steps: MotifParams['steps'] = [];
      for (let k = 0; k < n; k++) {
        steps.push({ gap: rng.int(0, 3), len: rng.int(2, 4), dy: rng.int(1, 3) });
      }
      return { ...b, steps };
    }
    case 'tower': {
      return {
        ...b,
        levels: rng.int(2, Math.max(2, D.towerLevels)),
      };
    }
    case 'shaft': {
      return {
        ...b,
        levels: rng.int(1, D.diff >= 0.5 ? 3 : 2),
        wide: D.diff >= 0.6 ? rng.pick([5, 6]) : 6,
        len: rng.int(3, 4),
      };
    }
    case 'bounce': {
      return {
        ...b,
        lead: rng.int(3, 5),
        rise: rng.int(4, Math.max(4, D.bounceRise)),
        off: rng.int(1, 3),
        len2: rng.int(4, 5),
      };
    }
    case 'corridor': {
      return { ...b, len: rng.int(4, 7), wallH: rng.int(5, 7) };
    }
    case 'goal': {
      return { ...b, gap: D.goalGap, dy: 0 };
    }
    default:
      return b;
  }
}

// ---------------------------------------------------------------- 降级修复

function stepsWidth(steps: MotifParams['steps']): number {
  let w = 0;
  for (const s of steps) w += s.gap + s.len;
  return w;
}

/**
 * 降级链：某个地形段始终过不了时，按"先降难度、再换结构"的顺序逐个尝试。
 * 所有降级都不会让地形段变宽（宽度只能不变或变窄），剩余列由结尾填充段吸收。
 */
export function repairList(kind: MotifKind, p: MotifParams): MotifParams[] {
  const out: MotifParams[] = [];
  const cl = (o: Partial<MotifParams>): MotifParams => ({ ...p, ...o });
  const b = baseParams();
  switch (kind) {
    case 'pit': {
      // 先收窄尖刺组，再整体去掉（尽量保住"有尖刺"这件事）
      if (p.spike > 1) out.push(cl({ spike: p.spike - 1 }));
      if (p.spike > 0) out.push(cl({ spike: 0 }));
      for (let g = p.gap - 1; g >= 2; g--) out.push(cl({ gap: g, len: p.len + (p.gap - g) }));
      if (p.dy > 0) out.push(cl({ dy: 0 }));
      if (p.dy < -1) out.push(cl({ dy: p.dy + 1 }));
      out.push(cl({ gap: 2, len: Math.max(3, p.len), dy: 0, spike: 0 }));
      break;
    }
    case 'dash': {
      for (let g = p.gap - 1; g >= 7; g--) out.push(cl({ gap: g, len: p.len + (p.gap - g) }));
      if (p.dy === 0) out.push(cl({ dy: -1 }));
      const total = p.lead + p.gap + p.len;
      const g2 = Math.min(p.gap, 5);
      out.push({ ...b, gap: g2, len: total - g2, dy: 0, lava: p.lava });
      out.push({ ...b, gap: 2, len: total - 2, dy: 0, lava: p.lava });
      break;
    }
    case 'boost': {
      for (let g = p.gap - 1; g >= 7; g--) out.push(cl({ gap: g, len: p.len + (p.gap - g) }));
      if (p.drop < 2) out.push(cl({ drop: 2 }));
      const total = p.lead + p.gap + p.len;
      const g2 = Math.min(p.gap, 5);
      out.push({ ...b, gap: g2, len: total - g2, dy: -1, lava: p.lava });
      out.push({ ...b, gap: 2, len: total - 2, dy: 0, lava: p.lava });
      break;
    }
    case 'stairsUp': {
      out.push(cl({ steps: p.steps.map((s) => ({ ...s, dy: 1 })) }));
      out.push(
        cl({
          steps: p.steps.map((s) => {
            const g = Math.min(s.gap, 1);
            return { ...s, dy: 1, gap: s.len >= 3 ? g : Math.max(1, g) };
          }),
        }),
      );
      out.push(
        cl({
          steps: p.steps.slice(0, 2).map((s) => ({ ...s, dy: 1, gap: s.len >= 3 ? 0 : 1 })),
        }),
      );
      const w = stepsWidth(p.steps);
      out.push({ ...b, gap: 2, len: Math.max(3, w - 2), dy: 0 });
      break;
    }
    case 'stairsDown': {
      out.push(cl({ steps: p.steps.map((s) => ({ ...s, dy: 1 })) }));
      out.push(cl({ steps: p.steps.map((s) => ({ ...s, dy: 1, gap: Math.min(s.gap, 1) })) }));
      const w = stepsWidth(p.steps);
      out.push({ ...b, gap: 2, len: Math.max(3, w - 2), dy: 0 });
      break;
    }
    case 'tower': {
      for (let n = p.levels - 1; n >= 1; n--) out.push(cl({ levels: n }));
      out.push({
        ...b,
        steps: [
          { gap: 0, len: 3, dy: 1 },
          { gap: 0, len: 3, dy: 1 },
        ],
      });
      break;
    }
    case 'shaft': {
      for (let n = p.levels - 1; n >= 1; n--) out.push(cl({ levels: n }));
      out.push(cl({ levels: 1, wide: 6 }));
      out.push({
        ...b,
        steps: [
          { gap: 0, len: 3, dy: 2 },
          { gap: 0, len: 3, dy: 2 },
        ],
      });
      break;
    }
    case 'bounce': {
      if (p.rise > 4) out.push(cl({ rise: 4 }));
      if (p.rise > 3) out.push(cl({ rise: 3 }));
      if (p.off > 1) out.push(cl({ off: 1 }));
      if (p.lead > 3) out.push(cl({ lead: p.lead - 1, len2: p.len2 + 1 }));
      const w = p.lead - 1 + p.off + p.len2;
      out.push({ ...b, gap: 2, len: Math.max(3, w - 2), dy: 0 });
      break;
    }
    case 'corridor': {
      for (let l = p.len - 1; l >= 4; l--) out.push(cl({ len: l }));
      const w = p.len + 2;
      out.push({ ...b, gap: 2, len: Math.max(3, w - 2), dy: 0 });
      break;
    }
    default:
      break;
  }
  return out;
}
