/**
 * 自动地图生成器核心（浏览器 + CLI 共享的纯 TS 模块）。
 *
 * P2 布局（240×32、多层地形、难度评分门禁）：
 *  - 平台带不再是一条折线：run / gap / dashGap / step / chasm / islands / tower 组合
 *  - 0.75 起允许主线 7 格冲刺坑，1.0 允许 8–9 格；冲刺坑必须有助跑与落点
 *  - 最后 48 列为终局区：dash 双坑 / 尖刺走廊 / 上升台阶，之后 6 格安全跑道进 E
 *  - 金币沿跳跃抛物线/稀疏地面摆放，结尾不再铺连续金币平路
 *
 * 通过标准 = 结构校验（validateGrid）+ 理论可达（theoreticalCheck）；
 * 路线可达集（route-graph）与 bot 仿真作为质量信息，不把“未覆盖”当成不可通关。
 */

import { validateGrid } from './validate.ts';
import { simulateGrid } from './simulate.ts';
import { buildRouteGraph } from './route-graph.ts';
import { DEFAULT_ENV } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';

// ---------- 网格常量 ----------

/** 生成网格总行数（P2：32 行，可玩高度 5–28） */
export const GEN_ROWS = 32;
const LAVA_ROW = 29; // 底部岩浆整条
const BASE_ROW = 30; // 基岩 30/31
const ROW_MIN = 6; // 平台带最高行（越靠上越高）
const ROW_MAX = 26; // 平台带最低行（越接近岩浆）
const ROW_START = 22; // 起始平台带行

// 玩家能力（与 capabilities.ts 实测包络一致）
const JUMP_GAP = 6; // 普通跑跳水平坑宽上限
const DASH_GAP = 9; // 跳跃+空中冲刺坑宽上限（10 只作可选挑战，不进主线）
const SPIKE_MAX_W = 4;
const BOUNCE_RANGE = 10;
const STEP_UP_MAX = 2; // 上台阶最大高度（满跳约 3 格，留 1 格余量）
const STEP_DOWN_MAX = 8; // 下台阶允许大落差，制造峡谷

export interface GenOptions {
  /** 难度系数 0.05~1.0；默认 0.5 */
  difficulty?: number;
  /** 地图宽度（列），最小 48；默认 240 */
  width?: number;
  /** 随机种子；缺省随机。同种子可复现同一张图 */
  seed?: number;
  /** 是否跑仿真挑 bot 零死亡的种子；默认 true */
  simulate?: boolean;
  /** 关卡级物理环境；缺省默认重力/无风 */
  env?: PhysicsEnv;
}

export interface SimInfo {
  reached: boolean;
  deaths: number;
  maxX: number;
  reason?: string;
}

export interface GenResult {
  rows: string[];
  width: number;
  height: number;
  seed: number;
  diff: number;
  maxGap: number;
  spikeW: number;
  id: string;
  name: string;
  hint: string;
  /** 理论可达性问题（正常应为空数组） */
  issues: string[];
  /** 选中种子的仿真结果；simulate:false 时为 null */
  simulate: SimInfo | null;
  /** 是否 bot 零死亡 */
  botOk: boolean;
  /** 路线可达集是否找到 S→E */
  routeOk: boolean;
  /** 平台带垂直跨度（行） */
  verticalSpan: number;
  /** 主线冲刺坑数量（7–9 格） */
  dashGaps: number;
  /** 最长纯平段（格） */
  maxFlat: number;
}

// ---------- 工具 ----------

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v));
}
function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}
function randInt(rng: () => number, lo: number, hi: number) {
  return lo + Math.floor(rng() * (hi - lo + 1));
}
/** 难度导向的整数分布：难度越高越偏向较大值 */
function randIntBias(rng: () => number, lo: number, hi: number, diff: number) {
  if (hi <= lo) return lo;
  const span = hi - lo + 1;
  const e = clamp(1.6 - diff, 0.4, 2.0);
  return lo + Math.min(span - 1, Math.floor(Math.pow(rng(), e) * span));
}
/** mulberry32：可复现 PRNG */
function mulberry32(seed: number) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------- 难度参数 ----------

interface GenParams {
  diff: number;
  maxGap: number;
  dashGapMax: number;
  dashGapChance: number;
  spikeW: number;
  spikeChance: number;
  runway: number;
  onewayChance: number;
  bounceChance: number;
  boostChance: number;
  movingChance: number;
  coinEvery: number;
  checkpointEvery: number;
  stepChance: number;
  bonusChance: number;
  narrowChance: number;
  islandChance: number;
  chasmChance: number;
  towerChance: number;
}

function difficultyParams(diff: number): GenParams {
  const d = clamp(diff, 0.05, 1.0);
  return {
    diff: d,
    maxGap: Math.round(lerp(1, 6, d)),
    dashGapMax: d < 0.75 ? 0 : d < 0.9 ? 7 : 9,
    dashGapChance: d < 0.75 ? 0 : 0.25 + (0.35 * (d - 0.75)) / 0.25,
    spikeW: d < 0.3 ? 1 : d < 0.55 ? 2 : d < 0.8 ? 3 : 4,
    spikeChance: 0.12 + 0.55 * d,
    runway: Math.max(4, 7 - Math.round(3 * d)),
    onewayChance: Math.max(0, 0.35 - 0.25 * d),
    bounceChance: d >= 0.35 ? 0.12 + 0.25 * d : 0,
    boostChance: d >= 0.5 ? 0.2 + 0.25 * d : 0,
    movingChance: Math.max(0, 0.2 - 0.1 * d),
    coinEvery: Math.round(6 + 4 * d),
    checkpointEvery: Math.round(4 + 4 * d),
    stepChance: 0.3 + 0.4 * d,
    bonusChance: d >= 0.5 ? 0.25 : 0,
    narrowChance: d >= 0.7 ? 0.15 + (0.45 * (d - 0.7)) / 0.3 : 0,
    islandChance: d >= 0.6 ? 0.1 + 0.25 * d : 0,
    chasmChance: d >= 0.4 ? 0.1 + 0.2 * d : 0,
    towerChance: d >= 0.5 ? 0.08 + 0.18 * d : 0,
  };
}

// ---------- 布局生成 ----------

type SegKind = 'run' | 'island' | 'finale' | 'finaleSpike' | 'safe';

interface Seg {
  x0: number;
  x1: number;
  row: number;
  kind: SegKind;
}
type Conn =
  | { kind: 'gap'; x0: number; w: number; row: number; dash: boolean }
  | { kind: 'step'; fromRow: number; toRow: number }
  | null; // 相邻同高段

interface Layout {
  segs: Seg[];
  /** conns[i] = seg[i] 与 seg[i+1] 的连接 */
  conns: Conn[];
}

function pushSeg(segs: Seg[], conns: Conn[], conn: Conn, x0: number, x1: number, row: number, kind: SegKind) {
  if (segs.length > 0) conns.push(conn);
  segs.push({ x0, x1, row, kind });
}

/**
 * 主路径生成：run / gap / dashGap / step / chasm / islands / tower。
 * 构造即保证：普通坑 ≤6，冲刺坑 7–9，上台阶 ≤2，下台阶 ≤8。
 */
function generateLayout(rng: () => number, p: GenParams, width: number): Layout {
  const segs: Seg[] = [];
  const conns: Conn[] = [];

  let x = 0;
  let row = ROW_START;
  segs.push({ x0: 0, x1: randInt(rng, 12, 18) - 1, row, kind: 'run' });
  x = segs[0].x1 + 1;

  const finaleStart = Math.max(60, width - 48);
  let gapCount = 0;
  let dashCount = 0;
  let guard = 0;

  while (x < finaleStart - 14 && guard++ < 240) {
    const remaining = finaleStart - x;
    const roll = rng();

    // ---- 浮岛群：窄平台 + 普通/冲刺坑 ----
    if (roll < p.islandChance && remaining > 38) {
      const n = randInt(rng, 3, 4);
      let made = false;
      for (let k = 0; k < n; k++) {
        const useDash = p.dashGapMax > 0 && rng() < p.dashGapChance;
        const w = useDash ? randInt(rng, 7, p.dashGapMax) : randInt(rng, 3, Math.min(6, p.maxGap));
        const iw = rng() < p.narrowChance ? randInt(rng, 2, 4) : randInt(rng, 4, 6);
        if (x + w + iw + 14 > finaleStart) break;
        conns.push({ kind: 'gap', x0: x, w, row, dash: useDash });
        if (useDash) dashCount++;
        x += w;
        segs.push({ x0: x, x1: x + iw - 1, row, kind: 'island' });
        x += iw;
        made = true;
      }
      if (made) continue;
    }

    // ---- 峡谷：大落差下去，再两段爬回来 ----
    if (roll < p.islandChance + p.chasmChance && remaining > 42) {
      const downMax = Math.min(STEP_DOWN_MAX, ROW_MAX - row);
      if (downMax >= 3) {
        const down = randInt(rng, 3, downMax);
        conns.push({ kind: 'step', fromRow: row, toRow: row + down });
        row += down;
        const w = randInt(rng, 8, 12);
        if (x + w + 30 > finaleStart) break;
        segs.push({ x0: x, x1: x + w - 1, row, kind: 'run' });
        x += w;
        for (let k = 0; k < 2; k++) {
          const upMax = Math.min(STEP_UP_MAX, row - ROW_MIN);
          if (upMax <= 0) break;
          const up = randInt(rng, 1, upMax);
          const rw = randInt(rng, 5, 8);
          if (x + rw + 20 > finaleStart) break;
          conns.push({ kind: 'step', fromRow: row, toRow: row - up });
          row -= up;
          segs.push({ x0: x, x1: x + rw - 1, row, kind: 'run' });
          x += rw;
        }
        continue;
      }
    }

    // ---- 塔：连续上台阶，制造高度 ----
    if (roll < p.islandChance + p.chasmChance + p.towerChance && remaining > 34) {
      let made = false;
      const n = randInt(rng, 2, 3);
      for (let k = 0; k < n; k++) {
        const upMax = Math.min(STEP_UP_MAX, row - ROW_MIN);
        if (upMax <= 0) break;
        const up = randInt(rng, 1, upMax);
        const w = randInt(rng, 4, 7);
        if (x + w + 18 > finaleStart) break;
        conns.push({ kind: 'step', fromRow: row, toRow: row - up });
        row -= up;
        segs.push({ x0: x, x1: x + w - 1, row, kind: 'run' });
        x += w;
        made = true;
      }
      if (made) continue;
    }

    // ---- 普通台阶 ----
    if (rng() < p.stepChance) {
      const upMax = Math.min(STEP_UP_MAX, row - ROW_MIN);
      const downMax = Math.min(STEP_DOWN_MAX, ROW_MAX - row);
      if (upMax > 0 || downMax > 0) {
        const up = upMax > 0 && (downMax === 0 || rng() < 0.5);
        const delta = randInt(rng, 1, up ? upMax : downMax);
        const newRow = up ? row - delta : row + delta;
        const w = randInt(rng, 8, 14);
        if (x + w + 14 > finaleStart) break;
        conns.push({ kind: 'step', fromRow: row, toRow: newRow });
        row = newRow;
        segs.push({ x0: x, x1: x + w - 1, row, kind: 'run' });
        x += w;
        continue;
      }
    }

    // ---- 普通坑 / 冲刺坑 ----
    const forceDash = p.diff >= 0.9 && dashCount < 2 && gapCount % 2 === 0;
    const useDash = p.dashGapMax > 0 && (forceDash || rng() < p.dashGapChance);
    const gapW = useDash ? randInt(rng, 7, p.dashGapMax) : randIntBias(rng, 1, p.maxGap, p.diff);
    const minW = useDash
      ? rng() < p.narrowChance
        ? randInt(rng, 2, 4)
        : randInt(rng, 5, 8)
      : Math.max(8, gapW + 4);
    if (x + gapW + minW + 14 > finaleStart) break;
    conns.push({ kind: 'gap', x0: x, w: gapW, row, dash: useDash });
    if (useDash) dashCount++;
    gapCount++;
    x += gapW;
    const runW = randInt(rng, minW, minW + 6);
    const x1 = Math.min(x + runW - 1, finaleStart - 14);
    segs.push({ x0: x, x1, row, kind: 'run' });
    x = x1 + 1;
  }

  // 主路径末尾补到终局区入口
  if (x < finaleStart) {
    // 防止高难度出现过长的纯平段：太长就中间插一个普通坑
    const fillW = finaleStart - x;
    if (p.diff >= 0.8 && fillW > 20) {
      const gapW = randInt(rng, 3, Math.min(6, p.maxGap));
      const leftW = Math.floor((fillW - gapW) / 2);
      pushSeg(segs, conns, null, x, x + leftW - 1, row, 'run');
      pushSeg(segs, conns, { kind: 'gap', x0: x + leftW, w: gapW, row, dash: false }, x + leftW + gapW, finaleStart - 1, row, 'run');
      x = finaleStart;
    } else {
      pushSeg(segs, conns, null, x, finaleStart - 1, row, 'run');
      x = finaleStart;
    }
  }

  generateFinale(rng, p, segs, conns, x, row, width);
  return { segs, conns };
}

/** 终局区：冲刺双坑 / 尖刺走廊 / 上升台阶，然后 6 格安全跑道 */
function generateFinale(
  rng: () => number,
  p: GenParams,
  segs: Seg[],
  conns: Conn[],
  startX: number,
  startRow: number,
  width: number,
) {
  let x = startX;
  let row = startRow;
  const safeW = 6;
  const kinds = p.diff < 0.5 ? ['spike'] : p.dashGapMax === 0 ? ['spike', 'climb'] : ['dash', 'spike', 'climb'];
  const kind = kinds[randInt(rng, 0, kinds.length - 1)];

  if (kind === 'dash') {
    for (let k = 0; k < 2; k++) {
      const w = randInt(rng, 7, Math.max(7, p.dashGapMax || 7));
      const iw = randInt(rng, 3, 5);
      if (x + w + iw + safeW + 2 > width) break;
      conns.push({ kind: 'gap', x0: x, w, row, dash: true });
      x += w;
      segs.push({ x0: x, x1: x + iw - 1, row, kind: 'finale' });
      x += iw;
    }
  } else if (kind === 'climb') {
    for (let k = 0; k < 2; k++) {
      const upMax = Math.min(STEP_UP_MAX, row - ROW_MIN);
      if (upMax <= 0) break;
      const up = randInt(rng, 1, upMax);
      const w = randInt(rng, 4, 6);
      if (x + w + safeW + 2 > width) break;
      conns.push({ kind: 'step', fromRow: row, toRow: row - up });
      row -= up;
      segs.push({ x0: x, x1: x + w - 1, row, kind: 'finale' });
      x += w;
    }
  } else {
    const w = Math.min(16, width - x - safeW - 2);
    if (w >= 8) {
      pushSeg(segs, conns, null, x, x + w - 1, row, 'finaleSpike');
      x += w;
    }
  }

  // 安全区固定最后 6 格；挑战没占满终局区时，补一段跑段/尖刺段，避免结尾变成长平地
  const safeStart = width - safeW;
  if (x < safeStart) {
    const w = safeStart - x;
    pushSeg(segs, conns, null, x, safeStart - 1, row, p.diff >= 0.5 && w >= 8 ? 'finaleSpike' : 'run');
    x = safeStart;
  }
  if (x < width) {
    pushSeg(segs, conns, null, x, width - 1, row, 'safe');
  }
}

// ---------- 网格渲染 ----------

function newGrid(width: number): string[][] {
  const g: string[][] = [];
  for (let y = 0; y < GEN_ROWS; y++) g.push(new Array(width).fill('.'));
  for (let x = 0; x < width; x++) {
    g[LAVA_ROW][x] = '~';
    g[BASE_ROW][x] = '#';
    g[BASE_ROW + 1][x] = '#';
  }
  return g;
}

function put(g: string[][], x: number, y: number, ch: string): boolean {
  if (y < 0 || y >= GEN_ROWS || x < 0 || x >= g[0].length) return false;
  if (g[y][x] !== '.') return false;
  g[y][x] = ch;
  return true;
}

function isPlatformCol(g: string[][], x: number, row: number): boolean {
  return x >= 0 && x < g[0].length && g[row][x] === '#';
}

interface Placed {
  spikes: { x0: number; w: number }[];
  bounces: number[];
  checkpoints: number[];
}

/** 沿跳跃抛物线撒金币：起跳点 → 顶点 → 落点 */
function coinArc(g: string[][], x0: number, w: number, row: number) {
  const n = clamp(Math.floor(w / 2) + 2, 3, 5);
  for (let k = 0; k < n; k++) {
    const t = k / (n - 1);
    const x = Math.round(x0 - 1 + t * (w + 2));
    const y = Math.round(row - 1 - 2 * Math.sin(Math.PI * t));
    put(g, x, y, 'o');
  }
}

function renderGrid(layout: Layout, rng: () => number, p: GenParams, width: number) {
  const g = newGrid(width);
  const placed: Placed = { spikes: [], bounces: [], checkpoints: [] };

  // 1) 平台带
  for (const seg of layout.segs) {
    for (let x = seg.x0; x <= seg.x1; x++) g[seg.row][x] = '#';
  }

  // 2) S / E
  const first = layout.segs[0];
  const last = layout.segs[layout.segs.length - 1];
  put(g, 1, first.row - 1, 'S');
  put(g, width - 1, last.row - 1, 'E');

  // 3) 段内机关与金币
  for (let i = 0; i < layout.segs.length; i++) {
    const seg = layout.segs[i];
    const isFirst = i === 0;
    const isSafe = seg.kind === 'safe';
    const objRow = seg.row - 1;
    const segW = seg.x1 - seg.x0 + 1;

    if (!isFirst && !isSafe && seg.kind !== 'finale' && i % p.checkpointEvery === 0 && segW >= 6) {
      const cx = seg.x0 + Math.floor(segW / 2);
      if (put(g, cx, objRow, 'C')) placed.checkpoints.push(cx);
    }

    if (!isFirst && !isSafe && seg.kind === 'run' && rng() < p.bounceChance && segW >= 8) {
      const bx = randInt(rng, seg.x0 + 2, seg.x1 - 2);
      if (g[objRow][bx] === '.' && isPlatformCol(g, bx + BOUNCE_RANGE, seg.row)) {
        g[objRow][bx] = 'B';
        placed.bounces.push(bx);
      }
    }

    // 尖刺：普通段按概率；终局尖刺走廊必放
    const wantSpike =
      !isFirst &&
      !isSafe &&
      seg.kind !== 'island' &&
      seg.kind !== 'finale' &&
      (seg.kind === 'finaleSpike' || rng() < p.spikeChance);
    if (wantSpike && segW >= p.runway * 2 + 2) {
      const groups = seg.kind === 'finaleSpike' ? randInt(rng, 1, 2) : 1;
      for (let n = 0; n < groups; n++) {
        const maxW = Math.min(p.spikeW, segW - p.runway * 2);
        const W = randIntBias(rng, 1, Math.max(1, maxW), p.diff);
        const sx = randInt(rng, seg.x0 + p.runway, seg.x1 - p.runway - W + 1);
        let ok = true;
        for (let k = 0; k < W; k++) if (g[objRow][sx + k] !== '.') ok = false;
        if (ok) {
          for (let k = 0; k < W; k++) g[objRow][sx + k] = '^';
          placed.spikes.push({ x0: sx, w: W });
        }
      }
    }

    // 地面稀疏金币（安全区/终局窄岛不放）
    if (!isSafe && seg.kind !== 'island' && seg.kind !== 'finale') {
      for (let cx = seg.x0 + 2; cx <= seg.x1 - 2; cx += p.coinEvery) put(g, cx, objRow, 'o');
    }

    // 冲刺坑前必放加速带（提示并保证冲刺充能），普通坑按概率
    const conn = i < layout.conns.length ? layout.conns[i] : null;
    if (conn && conn.kind === 'gap' && !isSafe) {
      const wantBoost = conn.dash || rng() < p.boostChance;
      if (wantBoost && segW >= 5) {
        const n = conn.dash ? 2 : randInt(rng, 2, 3);
        let ok = true;
        for (let k = 0; k < n; k++) if (g[objRow][seg.x1 - 1 - k] !== '.') ok = false;
        if (ok) for (let k = 0; k < n; k++) g[objRow][seg.x1 - 1 - k] = '>';
      }
      if (!isSafe) coinArc(g, conn.x0, conn.w, conn.row);
    }

    // 台阶旁放 1–2 枚引导金币
    if (conn && conn.kind === 'step' && !isSafe) {
      put(g, seg.x1, Math.min(conn.fromRow, conn.toRow) - 1, 'o');
    }
  }

  // 4) 坑上方可选单向/移动平台
  for (let i = 0; i < layout.conns.length; i++) {
    const conn = layout.conns[i];
    if (!conn || conn.kind !== 'gap') continue;
    const cx = conn.x0 + Math.floor(conn.w / 2);
    if (!conn.dash && conn.w >= 2 && rng() < p.onewayChance) put(g, cx, conn.row - 2, '=');
    if (rng() < p.movingChance) put(g, cx, conn.row - 3, rng() < 0.5 ? 'M' : 'm');
  }

  // 5) 可选高空金币路线
  if (p.bonusChance > 0) {
    for (let i = 1; i < layout.segs.length - 1; i++) {
      const seg = layout.segs[i];
      if (seg.kind !== 'run') continue;
      if (placed.bounces.some((bx) => bx >= seg.x0 && bx <= seg.x1)) continue;
      if (rng() >= p.bonusChance) continue;
      const len = randInt(rng, 3, 4);
      const by = seg.row - 5;
      if (by < 2) continue;
      const bx = randInt(rng, seg.x0 + 2, Math.max(seg.x0 + 2, seg.x1 - len - 1));
      let ok = true;
      for (let k = 0; k < len; k++) if (g[by][bx + k] !== '.') ok = false;
      if (!ok) continue;
      for (let k = 0; k < len; k++) g[by][bx + k] = '=';
      for (let k = 0; k < len; k += 2) put(g, bx + k, by - 1, 'o');
    }
  }

  return { g, placed };
}

// ---------- 理论可达性校验 ----------

function theoreticalCheck(layout: Layout, p: GenParams, placed: Placed, width: number): string[] {
  const issues: string[] = [];
  const segs = layout.segs;
  const conns = layout.conns;

  for (let i = 0; i < conns.length; i++) {
    const conn = conns[i];
    const left = segs[i];
    const right = segs[i + 1];
    if (!conn) {
      if (left.x1 + 1 !== right.x0) issues.push(`段 ${i}→${i + 1} 无连接但不相邻`);
      continue;
    }
    if (conn.kind === 'gap') {
      if (conn.dash) {
        if (conn.w < 7 || conn.w > DASH_GAP) issues.push(`冲刺坑宽 ${conn.w} 不在 7–${DASH_GAP}`);
        if (right.x1 - right.x0 + 1 < 2) issues.push(`冲刺坑落点 <2 格`);
        if (left.row !== conn.row || right.row !== conn.row) issues.push(`冲刺坑两侧高度不一致`);
      } else {
        if (conn.w > p.maxGap) issues.push(`坑宽 ${conn.w} 超过 maxGap=${p.maxGap}`);
        if (conn.w > JUMP_GAP) issues.push(`普通坑宽 ${conn.w} 超过跑跳极限 ${JUMP_GAP}`);
        if (left.row !== conn.row || right.row !== conn.row) issues.push(`坑两侧高度不一致`);
        // 浮岛/终局窄岛允许 2 格起；普通跑段仍要求宽落点
        const narrow = right.kind === 'island' || right.kind === 'finale';
        const minRight = narrow ? 2 : Math.max(8, conn.w + 4);
        if (right.x1 - right.x0 + 1 < minRight) {
          issues.push(`坑后平台过窄（${right.x1 - right.x0 + 1} < ${minRight}）`);
        }
      }
    } else {
      const up = conn.toRow < conn.fromRow;
      const d = Math.abs(conn.toRow - conn.fromRow);
      if (up && d > STEP_UP_MAX) issues.push(`上台阶 ${d} 超过 ${STEP_UP_MAX}`);
      if (!up && d > STEP_DOWN_MAX) issues.push(`下台阶 ${d} 超过 ${STEP_DOWN_MAX}`);
      if (right.x0 !== left.x1 + 1) issues.push(`台阶应有相邻列`);
      if (right.x1 - right.x0 + 1 < 4) issues.push(`台阶后平台过窄`);
    }
  }

  for (const s of placed.spikes) {
    if (s.w > SPIKE_MAX_W) issues.push(`尖刺组宽 ${s.w} 超过 ${SPIKE_MAX_W}`);
    const seg = segs.find((r) => s.x0 >= r.x0 && s.x0 <= r.x1);
    if (!seg) {
      issues.push(`尖刺不在平台段内（x=${s.x0}）`);
      continue;
    }
    const leftFlat = s.x0 - seg.x0;
    const rightFlat = seg.x1 - (s.x0 + s.w - 1);
    if (leftFlat < p.runway) issues.push(`尖刺前平地 ${leftFlat} < runway ${p.runway}`);
    if (rightFlat < p.runway) issues.push(`尖刺后平地 ${rightFlat} < runway ${p.runway}`);
  }

  for (const bx of placed.bounces) {
    if (bx + BOUNCE_RANGE >= width) issues.push(`弹跳板 B 落点超出地图（x=${bx}）`);
  }

  return issues;
}

// ---------- 质量指标 ----------

function verticalSpan(layout: Layout): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of layout.segs) {
    lo = Math.min(lo, s.row);
    hi = Math.max(hi, s.row);
  }
  return hi - lo;
}

function dashGapCount(layout: Layout): number {
  return layout.conns.filter((c) => c && c.kind === 'gap' && c.dash).length;
}

/** 最长“同高度、上方无尖刺/岩浆”的连续平台长度（用渲染后的网格算，尖刺会打断平段） */
function maxFlatStretch(rows: string[]): number {
  let best = 0;
  for (let y = 0; y < LAVA_ROW; y++) {
    let cur = 0;
    for (let x = 0; x < rows[y].length; x++) {
      const above = y > 0 ? (rows[y - 1][x] ?? '.') : '.';
      if (rows[y][x] === '#' && above !== '^' && above !== '~') {
        cur++;
        best = Math.max(best, cur);
      } else {
        cur = 0;
      }
    }
  }
  return best;
}

// ---------- 对外入口 ----------

/**
 * 生成一张满足“结构 + 理论可达 + 难度门禁”的地图。
 * 最多尝试 12 个种子；优先返回 bot 零死亡且路线可达的结果。
 */
export function generateMap(opts: GenOptions = {}): GenResult | null {
  const diff = clamp(opts.difficulty ?? 0.5, 0.05, 1.0);
  const p = difficultyParams(diff);
  const width = Math.max(48, Math.floor(opts.width ?? 240));
  const doSim = opts.simulate ?? true;
  const env = opts.env ?? DEFAULT_ENV;
  const baseSeed = opts.seed ?? Math.floor(Math.random() * 1e9);

  let best: GenResult | null = null;
  let routeOnly: GenResult | null = null;
  let botOk: GenResult | null = null;

  for (let attempt = 0; attempt < 12; attempt++) {
    const seed = baseSeed + attempt;
    const rng = mulberry32(seed);
    const layout = generateLayout(rng, p, width);
    const { g, placed } = renderGrid(layout, rng, p, width);
    const issues = theoreticalCheck(layout, p, placed, width);
    const rows = g.map((r) => r.join(''));

    if (!validateGrid(rows).ok || issues.length > 0) continue;

    const vs = verticalSpan(layout);
    const dg = dashGapCount(layout);
    const mf = maxFlatStretch(rows);

    // 高难度质量门禁：必须有真实高差；0.75 起至少 1 个冲刺坑，0.9 起至少 2 个
    if (diff >= 0.9 && (vs < 10 || dg < 2 || mf > 24)) continue;
    if (diff >= 0.75 && dg < 1) continue;
    if (diff >= 0.7 && vs < 8) continue;

    const route = buildRouteGraph(rows, env);
    const routeOk = route.stats.eReachable;
    const sim = doSim ? simulateGrid(rows, env) : null;

    const res: GenResult = {
      rows,
      width,
      height: GEN_ROWS,
      seed,
      diff,
      maxGap: p.maxGap,
      spikeW: p.spikeW,
      id: 'auto-' + seed.toString(36),
      name: `自动生成·难度${diff.toFixed(2)}`,
      hint: `难度 ${diff.toFixed(2)}，普通坑≤${p.maxGap}，冲刺坑 ${dg} 个，高差 ${vs} 行`,
      issues: [],
      simulate: sim,
      botOk: !!(sim && sim.reached && sim.deaths === 0),
      routeOk,
      verticalSpan: vs,
      dashGaps: dg,
      maxFlat: mf,
    };

    if (!best) best = res;
    if (routeOk && !routeOnly) routeOnly = res;
    if (res.botOk && routeOk) {
      botOk = res;
      break;
    }
    if (res.botOk && !botOk) botOk = res;
    if (!doSim && routeOk) break;
  }

  return botOk ?? routeOnly ?? best;
}

/** 调试用：只跑一个种子，返回失败原因与布局指标 */
export function debugGenerate(diff: number, width = 240, seed = 42) {
  const p = difficultyParams(clamp(diff, 0.05, 1.0));
  const rng = mulberry32(seed);
  const layout = generateLayout(rng, p, width);
  const { g, placed } = renderGrid(layout, rng, p, width);
  const rows = g.map((r) => r.join(''));
  const issues = theoreticalCheck(layout, p, placed, width);
  const v = validateGrid(rows);
  const route = buildRouteGraph(rows);
  return {
    issues,
    errors: v.errors.map((e) => e.msg),
    warnings: v.warnings.map((e) => e.msg),
    vs: verticalSpan(layout),
    dg: dashGapCount(layout),
    mf: maxFlatStretch(rows),
    routeOk: route.stats.eReachable,
    ledges: route.stats.ledges,
    edges: route.stats.edges,
    segs: layout.segs.length,
    conns: layout.conns.length,
    layout,
    rows,
  };
}
