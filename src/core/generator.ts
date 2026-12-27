/**
 * 自动地图生成器核心（浏览器 + CLI 共享的纯 TS 模块）。
 *
 * P2 布局（240×32、多层地形、难度门禁）：
 *  - 平台带不再是一条折线：run / gap / dashGap / step / chasm / islands / tower 组合
 *  - 0.75 起允许主线 7 格冲刺坑，1.0 允许 8–9 格；冲刺坑必须有助跑与落点
 *  - 最后约 56 列为终局区：冲刺双坑 / 尖刺走廊，之后 2 格安全跑道直接进 E（到边缘即过关）
 *  - 金币沿跳跃抛物线或稀疏地面摆放，结尾不再铺连续金币平路
 *
 * 通过标准 = 结构校验（validateGrid）+ 理论可达（theoreticalCheck）+ 难度门禁；
 * 路线可达集（route-graph）与 bot 仿真作为质量信息，不把“未覆盖”当成不可通关。
 */

import { validateGrid } from './validate.ts';
import { simulateGrid } from './simulate.ts';
import { buildRouteGraph } from './route-graph.ts';
import { DEFAULT_ENV } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';

// ---------- 网格常量 ----------

/** 生成网格总行数（P2：32 行，可玩高度 6–26） */
export const GEN_ROWS = 32;
/** 局部岩浆池所在行（不再整条铺满；掉出底部由虚空死亡接管） */
const LAVA_ROW = 29;
const ROW_MIN = 6; // 平台带最高行
const ROW_MAX = 26; // 平台带最低行
const ROW_START = 22; // 起始平台带行

// 玩家能力（与 capabilities.ts 的实测轨迹一致）
const JUMP_GAP = 6; // 普通跑跳水平坑宽上限
const DASH_GAP = 9; // 跳跃 + 空中冲刺坑宽上限（10 只作可选挑战）
const SPIKE_MAX_W = 4;
const STEP_UP_MAX = 2;
const STEP_DOWN_MAX = 8;
/** 终点前的安全跑道宽度（格）：只留 2 格，避免每张图结尾拖一段长平地 */
const SAFE_W = 2;
/** 终局区最大宽度（格）；窄图按比例缩小，避免 80 宽时终局吃掉整张图 */
const FINALE_MAX_W = 56;
/** 终局区占图宽比例（240 宽时取上限 56） */
const FINALE_RATIO = 0.28;

/** 终局区宽度：宽图固定 56，窄图按比例缩到 24 */
function finaleWidthOf(width: number): number {
  return Math.min(FINALE_MAX_W, Math.max(24, Math.round(width * FINALE_RATIO)));
}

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
  /** 额外强度 0~1（无限模式后期）：更密尖刺/冲刺坑、更少落脚与金币；默认 0 */
  intensity?: number;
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
  /** 理论/结构问题（正常应为空数组） */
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
/**
 * 难度导向的整数分布：难度越高越偏向区间大值，
 * 避免 1.0 仍是均匀散布的小坑（“1.0 还是很简单的”根因之一）。
 */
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
  islandsChance: number;
  chasmChance: number;
  coinEvery: number;
  checkpointEvery: number;
  climb: boolean;
}

function difficultyParams(diff: number, intensity = 0): GenParams {
  const d = clamp(diff, 0.05, 1.0);
  const ex = clamp(intensity, 0, 1);
  return {
    diff: d,
    maxGap: Math.round(lerp(2, JUMP_GAP, d)),
    // 冲刺坑只在 0.75 起进入主线，1.0 时 7~9 格
    dashGapMax: d >= 0.75 ? 7 + Math.round(2 * ((d - 0.75) / 0.25)) : 0,
    dashGapChance: d >= 0.75 ? Math.min(0.8, lerp(0.2, 0.45, (d - 0.75) / 0.25) + 0.25 * ex) : 0,
    spikeW: d < 0.3 ? 1 : d < 0.55 ? 2 : d < 0.8 ? 3 : SPIKE_MAX_W,
    spikeChance: Math.min(0.95, 0.15 + 0.5 * d + 0.2 * ex),
    runway: Math.max(2, Math.max(3, 6 - Math.round(3 * d)) - Math.round(ex)),
    islandsChance: d >= 0.5 ? 0.08 + 0.12 * d + 0.06 * ex : 0,
    chasmChance: Math.min(0.6, 0.12 + 0.12 * d + 0.1 * ex),
    coinEvery: Math.round(3 + 3 * d) + Math.round(3 * ex),
    checkpointEvery: Math.round(5 + 6 * d) + Math.round(4 * ex),
    climb: d >= 0.6,
  };
}

// ---------- 布局 ----------

interface Seg {
  x0: number;
  x1: number;
  row: number;
  /** 平台表面瓦片：默认实心 #，浮岛可用单向平台 = */
  surf?: '#' | '=';
}
interface Link {
  kind: 'gap' | 'dashGap' | 'step';
  fromRow: number;
  toRow: number;
  /** 坑宽（step 为 0） */
  w: number;
  /** 左侧段索引 */
  left: number;
  /** 右侧段索引 */
  right: number;
}
interface Layout {
  segs: Seg[];
  links: Link[];
  /** 该段是否属于终局挑战/安全区（不放随机机关） */
  finaleFrom: number;
  /** 地形基调：爬升 / 下潜 / 起伏（影响台阶方向偏好） */
  profile: 'climb' | 'descent' | 'wave';
}

interface Placed {
  spikes: { x0: number; w: number }[];
  /** 低天花板走廊（平台上方 2 格净空的实心顶） */
  corridors: { x0: number; x1: number; row: number; seg: Seg }[];
}

function generateLayout(rng: () => number, p: GenParams, width: number): Layout {
  const segs: Seg[] = [];
  const links: Link[] = [];
  const finaleW = finaleWidthOf(width);
  // 起始高度小幅随机（19~24 行），避免每张图都从同一行起跳
  let row = clamp(ROW_START + randInt(rng, -3, 2), ROW_MIN + 4, ROW_MAX - 4);
  let x = 0;

  // 地形基调：爬升 / 下潜 / 起伏，直接改变台阶方向概率
  const profileRoll = rng();
  const profile: Layout['profile'] = profileRoll < 0.34 ? 'climb' : profileRoll < 0.67 ? 'descent' : 'wave';
  const upBias = profile === 'climb' ? 0.72 : profile === 'descent' ? 0.28 : 0.5;

  const pushRun = (len: number, surf: '#' | '=' = '#') => {
    const x1 = Math.min(x + Math.max(1, len) - 1, width - 1);
    segs.push({ x0: x, x1, row, surf });
    x = x1 + 1;
  };
  const pushGap = (w: number, kind: 'gap' | 'dashGap', toRow = row) => {
    links.push({ kind, fromRow: row, toRow, w, left: segs.length - 1, right: segs.length });
    x += w;
    row = toRow;
  };
  const pushStep = (delta: number) => {
    links.push({ kind: 'step', fromRow: row, toRow: row + delta, w: 0, left: segs.length - 1, right: segs.length });
    row += delta;
  };
  /**
   * 铺一段长跑道，但按 14 格切成数段、中间插 2~3 格小坑，
   * 避免终局助跑/落地形成超长纯平段（P2 门禁 maxFlat ≤ 24；末尾还会并进 6 格安全区）。
   */
  const pushLongRun = (len: number) => {
    let left = len;
    while (left > 18) {
      pushRun(14);
      left -= 14;
      const gw = Math.min(3, Math.max(2, p.maxGap));
      pushGap(gw, 'gap');
      left -= gw;
    }
    if (left > 0) pushRun(left);
  };
  /** 冲刺坑前的助跑道：切段后必须留下 ≥8 格助跑（不并安全区，不按 18 收尾） */
  const pushDashRun = (len: number) => {
    let left = len;
    while (left > 24) {
      pushRun(14);
      left -= 14;
      const gw = Math.min(3, Math.max(2, p.maxGap));
      pushGap(gw, 'gap');
      left -= gw;
    }
    if (left > 0) pushRun(left);
  };

  // 1) 开场跑段
  pushRun(randInt(rng, 10, 15));

  // 2) 爬升块：每段上抬 2 行，难度越高爬得越高（保证垂直跨度）
  //    窄图要留出填充/终局空间，爬升段数收窄
  if (p.diff >= 0.25) {
    const baseSteps = p.diff >= 0.8 ? 5 : p.diff >= 0.6 ? 4 : p.diff >= 0.4 ? 3 : 2;
    const steps = width < 140 ? Math.min(baseSteps, 2) : baseSteps;
    for (let i = 0; i < steps; i++) {
      if (row - STEP_UP_MAX < ROW_MIN) break;
      pushStep(-STEP_UP_MAX);
      pushRun(randInt(rng, 4, 6));
    }
  }

  // 3) 主填充：在终局区之前
  let forcedDropDone = false;
  let verticalDone = false;
  const chasmRate = p.chasmChance * (profile === 'descent' ? 1.5 : profile === 'climb' ? 0.6 : 1);
  // 窄图的冲刺坑不需要 30 格窗口，否则填充区根本放不下
  const dashRoom = width < 140 ? 24 : 30;
  while (x < width - finaleW - 6) {
    const remaining = width - finaleW - x;
    if (remaining < 18) break;
    const r = rng();

    // 首个填充特征强制一次峡谷（制造向下跨度，避免一直往上堆）
    if (!forcedDropDone && p.diff >= 0.6 && remaining > 26 && ROW_MAX - row >= 4) {
      forcedDropDone = true;
      const drop = randInt(rng, 4, Math.min(STEP_DOWN_MAX, ROW_MAX - row));
      if (drop >= 3) {
        pushGap(randInt(rng, 2, Math.min(5, p.maxGap)), 'gap', row + drop);
        pushRun(randInt(rng, 5, 8));
        continue;
      }
      forcedDropDone = true;
    }

    // 垂直塔/竖井：3~5 层短平台，每层贴边升/降 2 行，强制主线出现真正的垂直段。
    // 每张图至少来一次，之后按概率追加。
    if (remaining > 24 && (!verticalDone || rng() < 0.38)) {
      const up = rng() < 0.5;
      const levels = randInt(rng, 3, 5);
      let moved = 0;
      for (let i = 0; i < levels; i++) {
        const d = up ? -STEP_UP_MAX : Math.min(3, STEP_UP_MAX);
        if ((up && row + d < ROW_MIN) || (!up && row + d > ROW_MAX)) break;
        pushStep(d);
        pushRun(randInt(rng, 2, 4));
        moved++;
      }
      if (moved > 0) {
        verticalDone = true;
        pushRun(randInt(rng, 4, 7));
        continue;
      }
    }

    // 冲刺坑（前一段必须有 ≥8 格助跑，否则路线图判定跳不过去）
    const prevSeg = segs[segs.length - 1];
    const hasRunway = !!prevSeg && prevSeg.x1 - prevSeg.x0 + 1 >= 8;
    if (p.dashGapMax > 0 && r < p.dashGapChance && remaining > dashRoom && hasRunway) {
      const w = randInt(rng, Math.max(7, p.dashGapMax - 2), p.dashGapMax);
      pushGap(w, 'dashGap');
      pushRun(randInt(rng, 5, 8));
      continue;
    }

    // 峡谷：宽坑 + 落低
    if (r < p.dashGapChance + chasmRate && remaining > 24 && ROW_MAX - row >= 4) {
      const drop = randInt(rng, 3, Math.min(STEP_DOWN_MAX, ROW_MAX - row));
      if (drop >= 3) {
        pushGap(randInt(rng, 2, Math.min(5, p.maxGap)), 'gap', row + drop);
        pushRun(randInt(rng, 5, 8));
        continue;
      }
    }

    // 浮岛：2~3 个窄单向平台，高度小幅漂移（0.5+ 才出现；窄图提高概率）
    const islandP = p.islandsChance * (width < 120 ? 2 : 1);
    if (islandP > 0 && rng() < islandP && remaining > 26) {
      const n = randInt(rng, 2, 3);
      for (let i = 0; i < n; i++) {
        const drift = randInt(rng, -1, 1);
        pushGap(
          randInt(rng, 2, Math.max(2, Math.min(JUMP_GAP, p.maxGap))),
          'gap',
          clamp(row + drift, ROW_MIN, ROW_MAX),
        );
        pushRun(randInt(rng, 2, 4), '=');
      }
      pushRun(randInt(rng, 4, 7));
      continue;
    }

    // 普通坑
    if (r < 0.62) {
      pushGap(randIntBias(rng, 1, p.maxGap, p.diff), 'gap');
      pushRun(randInt(rng, 5, 8));
      continue;
    }

    // 台阶 / 塔（方向偏好由地形基调决定；两端到头时只允许反方向，避免行号越界）
    const upMax = Math.min(STEP_UP_MAX, row - ROW_MIN);
    const downMax = Math.min(STEP_DOWN_MAX, Math.max(0, ROW_MAX - row));
    const up = upMax > 0 && (downMax === 0 || rng() < upBias);
    const delta = randInt(rng, 1, up ? upMax : Math.max(1, downMax));
    pushStep(up ? -delta : delta);
    pushRun(randInt(rng, 4, 7));
  }

  // 4) 终局区：挑战段恰好填满 [x, safeStart)，最后 SAFE_W 格是安全跑道
  //    跑道只留 2 格：到边缘即进终点，避免结尾拖一段长平地
  const finaleFrom = segs.length;
  const safeStart = width - SAFE_W;
  // 先与填充段断开，避免终局助跑与上一段同高合并成长平路
  pushGap(Math.min(3, Math.max(2, p.maxGap)), 'gap');
  const avail = safeStart - x;

  const dashFinale = p.dashGapMax > 0 && avail >= 38;
  let built = false;
  if (dashFinale) {
    const g1 = Math.min(DASH_GAP, p.dashGapMax);
    const g2 = Math.max(7, g1 - 1);
    // 中间岛要当第二段冲刺的助跑道：至少 9 格（8 格助跑 + 1 格落点余量）
    const island = 9;
    const rest = avail - (g1 + island + g2);
    // 落地段压到 5~6 格，避免安全区并入后形成拖沓的长平路
    const landing = Math.min(6, Math.max(5, Math.floor(rest / 3)));
    const takeoff = rest - landing;
    if (takeoff >= 8) {
      pushDashRun(takeoff);
      pushGap(g1, 'dashGap');
      pushRun(island);
      pushGap(g2, 'dashGap');
      pushRun(landing);
      built = true;
    }
  }
  if (!built) {
    // 尖刺走廊版本：助跑 → 小坑 → 短落地 → 安全区（长段切成 ≤18 格）
    const gapW = Math.min(4, Math.max(2, p.maxGap));
    const landingWant = 4;
    const takeoff = Math.max(7, avail - gapW - landingWant);
    pushLongRun(takeoff);
    pushGap(gapW, 'gap');
    pushRun(Math.max(2, safeStart - x));
  }
  // 5) 安全跑道（与挑战落地段同高）
  if (x < width) pushRun(width - x);

  return { segs, links, finaleFrom, profile };
}

// ---------- 网格渲染 ----------

function newGrid(width: number): string[][] {
  const g: string[][] = [];
  for (let y = 0; y < GEN_ROWS; y++) g.push(new Array(width).fill('.'));
  return g;
}

function put(g: string[][], x: number, y: number, ch: string): boolean {
  if (y < 0 || y >= GEN_ROWS || x < 0 || x >= g[0].length) return false;
  if (g[y][x] !== '.') return false;
  g[y][x] = ch;
  return true;
}

/** 该格是否为空（越界视为不空） */
function isEmpty(g: string[][], x: number, y: number): boolean {
  return y >= 0 && y < GEN_ROWS && x >= 0 && x < g[0].length && g[y][x] === '.';
}

/**
 * 装饰性机关：让生成图不再只有 `#` + 坑 + 尖刺。
 *  - 高空单向平台（`=`）+ 弹跳板 `B`：可选奖金路线，不占主线
 *  - 加速带 `>`：只放在“后面是 ≤6 格普通坑”的段尾，避免把 bot 送进深坑
 *  - 移动平台 `M/m`：横在普通坑上方的高空，作为可选吃金币路线
 *
 * 全部只写空格；失败就跳过，不影响主线结构/理论校验。
 */
function decorate(
  g: string[][],
  layout: Layout,
  rng: () => number,
  p: GenParams,
  width: number,
  placed: Placed,
) {
  const safeStart = width - SAFE_W;
  let isles = 0;
  let boosts = 0;
  let movers = 0;
  const maxIsles = p.diff >= 0.5 ? 2 : 1;
  // 窄图段落少，机关概率相应提高，保证“每张图都有点不一样的东西”
  const narrow = width < 120;
  const isleChance = narrow ? 0.55 : 0.35;
  const boostChance = narrow ? 0.45 : 0.32;
  const moverChance = narrow ? 0.42 : 0.28;

  for (let i = 1; i < layout.finaleFrom; i++) {
    const seg = layout.segs[i];
    if (seg.surf === '=') continue;
    if (seg.x1 >= safeStart - 2) continue;
    if (placed.corridors.some((c) => c.seg === seg)) continue;
    const segW = seg.x1 - seg.x0 + 1;
    const surfRow = seg.row - 1;

    // 高空弹跳小岛：3~5 格单向平台，中间一格弹跳板，上面撒金币
    if (isles < maxIsles && segW >= (narrow ? 6 : 9) && rng() < isleChance) {
      const skyW = randInt(rng, 3, 5);
      const skyRow = seg.row - 5 - randInt(rng, 0, 1);
      const sx0 = randInt(rng, seg.x0 + 1, Math.max(seg.x0 + 1, seg.x1 - skyW));
      let ok = skyRow >= 3;
      for (let x = sx0; x < sx0 + skyW && ok; x++) {
        for (let y = skyRow - 2; y <= skyRow; y++) if (!isEmpty(g, x, y)) ok = false;
      }
      if (ok) {
        for (let x = sx0; x < sx0 + skyW; x++) g[skyRow][x] = '=';
        g[skyRow - 1][sx0 + Math.floor(skyW / 2)] = 'B';
        for (let x = sx0; x < sx0 + skyW; x += 2) put(g, x, skyRow - 2, 'o');
        isles++;
      }
    }

    // 加速带：仅当本段后接 ≤6 格普通坑（方向向右，与主线推进一致）
    if (boosts < 3 && segW >= (narrow ? 5 : 8) && rng() < boostChance) {
      const nextGap = layout.links.find((l) => l.left === i && l.kind === 'gap' && l.w <= 6);
      const bx = seg.x1 - 1;
      if (nextGap && bx - 1 > seg.x0 && isEmpty(g, bx, surfRow) && isEmpty(g, bx - 1, surfRow)) {
        g[surfRow][bx] = '>';
        g[surfRow][bx - 1] = '>';
        boosts++;
      }
    }
  }

  // 移动平台：普通坑上方 4 行的高空，可选路线
  for (const link of layout.links) {
    if (movers >= 3 || link.kind !== 'gap' || link.w < 3) continue;
    if (rng() >= moverChance) continue;
    const left = layout.segs[link.left];
    const right = layout.segs[link.right];
    if (!left || !right) continue;
    const cx = left.x1 + 1 + Math.floor(link.w / 2);
    const my = Math.min(left.row, right.row) - 4;
    if (my < 3 || !isEmpty(g, cx, my) || !isEmpty(g, cx, my - 1)) continue;
    g[my][cx] = rng() < 0.5 ? 'M' : 'm';
    for (let d = 1; d <= 3; d++) put(g, cx, my - d, 'o');
    movers++;
  }
}

function renderGrid(layout: Layout, rng: () => number, p: GenParams, width: number) {
  const g = newGrid(width);
  const placed: Placed = { spikes: [], corridors: [] };

  // 1) 平台带（浮岛段用单向平台，让生成图不再只有实心方块）
  for (const seg of layout.segs) {
    const surf = seg.surf ?? '#';
    for (let x = seg.x0; x <= seg.x1; x++) g[seg.row][x] = surf;
  }

  // 2) 低天花板走廊：平台上方 3 行铺顶（净空 2 行），两端各留 2 格开口
  if (p.diff >= 0.45) {
    for (let i = 1; i < layout.finaleFrom; i++) {
      const seg = layout.segs[i];
      const segW = seg.x1 - seg.x0 + 1;
      const ceilRow = seg.row - 3;
      if (segW < 12 || ceilRow < 2 || rng() >= 0.18) continue;
      let ok = true;
      for (let x = seg.x0 + 2; x <= seg.x1 - 2; x++) {
        if (g[ceilRow][x] !== '.' || g[ceilRow - 1][x] !== '.') ok = false;
      }
      if (!ok) continue;
      for (let x = seg.x0 + 2; x <= seg.x1 - 2; x++) g[ceilRow][x] = '#';
      placed.corridors.push({ x0: seg.x0 + 2, x1: seg.x1 - 2, row: ceilRow, seg });
    }
  }

  const first = layout.segs[0];
  const last = layout.segs[layout.segs.length - 1];
  put(g, 1, first.row - 1, 'S');
  put(g, width - 2, last.row - 1, 'E');

  const safeStart = width - SAFE_W;

  // 2.2) 局部岩浆池：底部不再整条铺满，只在部分坑下方放 2~4 格岩浆；
  //      掉到没有岩浆的空隙就是虚空死亡（LevelWorld / simulate 已有底部坠落判定）。
  const poolChance = 0.32 + 0.35 * p.diff;
  for (const link of layout.links) {
    if (link.kind === 'step' || link.w < 2) continue;
    if (rng() > poolChance) continue;
    const left = layout.segs[link.left];
    if (!left) continue;
    const n = Math.min(link.w, randInt(rng, 2, 4));
    const px0 = left.x1 + 1 + randInt(rng, 0, Math.max(0, link.w - n));
    for (let x = px0; x < px0 + n; x++) put(g, x, LAVA_ROW, '~');
  }

  // 2.5) 装饰性机关（高空单向平台 + 弹跳板 / 加速带 / 移动平台），不改变主线结构
  decorate(g, layout, rng, p, width, placed);

  // 2) 段内机关（不进终局区）
  for (let i = 0; i < layout.segs.length; i++) {
    const seg = layout.segs[i];
    const isFirst = i === 0;
    const isFinale = i >= layout.finaleFrom;
    if (isFirst) continue;

    const objRow = seg.row - 1;
    const segW = seg.x1 - seg.x0 + 1;

    // 低天花板走廊：只放贴地金币，不放尖刺/检查点（避免把净空 2 行的走廊堵死）
    const corridor = placed.corridors.find((c) => c.seg === seg);
    if (corridor) {
      let cx = seg.x0 + 1;
      while (cx <= seg.x1 - 1) {
        put(g, cx, objRow, 'o');
        cx += p.coinEvery;
      }
      continue;
    }

    if (!isFinale && i % p.checkpointEvery === 0 && segW >= 6) {
      const cx = seg.x0 + Math.floor(segW / 2);
      if (cx < safeStart - 2) put(g, cx, objRow, 'C');
    }

    if (!isFinale && segW >= p.runway * 2 + 2 && rng() < p.spikeChance) {
      const maxW = Math.min(p.spikeW, segW - p.runway * 2);
      const W = randIntBias(rng, 1, Math.max(1, maxW), p.diff);
      const sx = randInt(rng, seg.x0 + p.runway, seg.x1 - p.runway - W + 1);
      let ok = true;
      for (let k = 0; k < W; k++) if (g[objRow][sx + k] !== '.') ok = false;
      if (ok && sx + W <= safeStart) {
        for (let k = 0; k < W; k++) g[objRow][sx + k] = '^';
        placed.spikes.push({ x0: sx, w: W });
      }
    }

    // 地面金币（稀疏；安全区不放）
    let coinX = seg.x0 + 1;
    while (coinX <= seg.x1 - 1) {
      if (coinX < safeStart - 1) put(g, coinX, seg.row - 3, 'o');
      coinX += p.coinEvery;
    }
  }

  // 3) 坑上方的抛物线金币（跳过去的奖励，不制造“平路金币带”）
  for (const link of layout.links) {
    if (link.kind === 'step') continue;
    const gapStart = layout.segs.find((s, i) => {
      const next = layout.segs[i + 1];
      return next && s.x1 + 1 + link.w === next.x0 && s.row === link.fromRow;
    });
    if (!gapStart) continue;
    const peak = 2 + Math.floor(link.w / 3);
    for (let k = 0; k < link.w; k++) {
      const t = link.w === 1 ? 0.5 : k / (link.w - 1);
      const lift = Math.round(peak * Math.sin(Math.PI * t));
      put(g, gapStart.x1 + 1 + k, link.fromRow - 2 - lift, 'o');
    }
  }

  return { g, placed };
}

// ---------- 指标 ----------

function maxFlatRun(rows: string[], skipRows?: Set<number>): number {
  let best = 0;
  for (let y = 0; y < LAVA_ROW; y++) {
    if (skipRows?.has(y)) continue;
    let run = 0;
    for (let x = 0; x < rows[y].length; x++) {
      const solid = rows[y][x] === '#';
      const above = y > 0 ? rows[y - 1][x] : '.';
      if (solid && above !== '^' && above !== '~') {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
  }
  return best;
}

function verticalSpanOf(layout: Layout): number {
  let lo = Infinity;
  let hi = -Infinity;
  for (const s of layout.segs) {
    lo = Math.min(lo, s.row);
    hi = Math.max(hi, s.row);
  }
  return hi - lo;
}

// ---------- 理论可达性校验 ----------

function theoreticalCheck(layout: Layout, p: GenParams, placed: Placed, width: number): string[] {
  const issues: string[] = [];
  const segs = layout.segs;
  const links = layout.links;

  for (const link of links) {
    const left = segs[link.left];
    const right = segs[link.right];
    if (!left || !right) {
      issues.push('连接缺少左右平台段');
      continue;
    }
    if (link.kind === 'step') {
      const up = link.toRow < link.fromRow;
      const d = Math.abs(link.toRow - link.fromRow);
      if (up && d > STEP_UP_MAX) issues.push(`上台阶 ${d} 超过 ${STEP_UP_MAX}`);
      if (!up && d > STEP_DOWN_MAX) issues.push(`下台阶 ${d} 超过 ${STEP_DOWN_MAX}`);
      if (right.x0 !== left.x1 + 1) issues.push(`台阶两侧应相邻列`);
      if (right.row !== link.toRow) issues.push(`台阶落点行与链接不一致`);
      continue;
    }
    const maxW = link.kind === 'dashGap' ? DASH_GAP : p.maxGap;
    if (link.w > maxW) issues.push(`${link.kind} 坑宽 ${link.w} 超过 ${maxW}`);
    // 冲刺坑前必须有足够助跑：4~6 格的爬升段后直接接 7~9 格坑，路线图会判定跳不过去
    if (link.kind === 'dashGap' && left.x1 - left.x0 + 1 < 8) {
      issues.push(`冲刺坑前助跑段不足（${left.x1 - left.x0 + 1} < 8）`);
    }
    if (left.row !== link.fromRow || right.row !== link.toRow) issues.push(`坑两侧高度与链接不一致`);
    if (right.x0 !== left.x1 + 1 + link.w) issues.push(`坑宽与段间距不一致`);
    // 浮岛允许 2 格窄落点（路线图会决定它是否真的能落）
    const need = link.kind === 'dashGap' ? 5 : 2;
    if (right.x1 - right.x0 + 1 < need) issues.push(`坑后平台过窄（${right.x1 - right.x0 + 1} < ${need}）`);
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
    if (leftFlat < p.runway) issues.push(`尖刺前平地 ${leftFlat} < ${p.runway}`);
    if (rightFlat < p.runway) issues.push(`尖刺后平地 ${rightFlat} < ${p.runway}`);
  }

  // 终局安全区：最后 SAFE_W 列必须是连续平台，且无尖刺/金币
  const safeStart = width - SAFE_W;
  const lastSeg = segs[segs.length - 1];
  if (lastSeg.x1 < width - 1 || lastSeg.x0 > safeStart) issues.push('结尾缺少安全跑道');
  for (let x = safeStart; x < width; x++) {
    if (!lastSeg || x < lastSeg.x0 || x > lastSeg.x1) issues.push(`安全区 ${x} 不在平台上`);
  }

  // 低天花板走廊：净空 2 行、两端各留 ≥2 格开口
  for (const c of placed.corridors) {
    const len = c.x1 - c.x0 + 1;
    if (len < 6) issues.push(`低天花板走廊过短（${len} < 6）`);
    if (c.x0 - c.seg.x0 < 2 || c.seg.x1 - c.x1 < 2) issues.push('走廊两端开口不足 2 格');
    if (c.row !== c.seg.row - 3) issues.push('走廊净空不是 2 行');
  }

  return issues;
}

/** 难度门禁：不满足直接换种子（这是“1.0 还是很简单”的硬约束）。
 *  窄图（<160 列）按比例放宽高差/冲刺坑要求，否则 80 宽的无限模式永远过不了。 */
function difficultyGates(diff: number, span: number, dashGaps: number, maxFlat: number, width = 240): string[] {
  const issues: string[] = [];
  const spanScale = Math.min(1, width / 160);
  const needSpan = (v: number) => Math.max(3, Math.round(v * spanScale));
  if (diff >= 0.9) {
    if (span < needSpan(15)) issues.push(`高差 ${span} < ${needSpan(15)}（0.9+ 需要明显垂直跨度）`);
    if (width >= 140 && dashGaps < 2) issues.push(`冲刺坑 ${dashGaps} < 2`);
    if (maxFlat > 18) issues.push(`最长平段 ${maxFlat} > 18`);
  } else if (diff >= 0.75) {
    if (span < needSpan(13)) issues.push(`高差 ${span} < ${needSpan(13)}`);
    if (width >= 140 && dashGaps < 1) issues.push('0.75+ 至少 1 个 7~9 格冲刺坑');
  } else if (diff >= 0.7) {
    if (span < needSpan(11)) issues.push(`高差 ${span} < ${needSpan(11)}`);
  }
  return issues;
}

// ---------- 对外入口 ----------

/**
 * 生成一张满足“结构 + 理论 + 门禁”的地图。
 * 最多尝试 12 个种子：结构/理论/门禁是硬条件；路线可达与 bot 零死亡是质量信息。
 * 返回优先级：botOk → routeOk → 首个合格结果；全失败返回 null。
 */
export function generateMap(opts: GenOptions = {}): GenResult | null {
  const diff = clamp(opts.difficulty ?? 0.5, 0.05, 1.0);
  const p = difficultyParams(diff, opts.intensity ?? 0);
  const width = Math.max(48, Math.floor(opts.width ?? 240));
  const doSim = opts.simulate ?? true;
  const env = opts.env ?? DEFAULT_ENV;
  const baseSeed = opts.seed ?? Math.floor(Math.random() * 1e9);

  let best: GenResult | null = null;
  let botOk: GenResult | null = null;

  // 24 次种子重试：结构/理论/门禁 + 路线可达都是硬条件；
  // 绝不能把“路线未覆盖”的图交给玩家（否则编辑器会出现“平台上的路走不了”）。
  for (let attempt = 0; attempt < 24; attempt++) {
    const seed = baseSeed + attempt;
    const rng = mulberry32(seed);
    const layout = generateLayout(rng, p, width);
    const { g, placed } = renderGrid(layout, rng, p, width);
    const rows = g.map((r) => r.join(''));

    if (!validateGrid(rows).ok) continue;

    const issues = theoreticalCheck(layout, p, placed, width);
    if (issues.length > 0) continue;

    const span = verticalSpanOf(layout);
    const dashGaps = layout.links.filter((l) => l.kind === 'dashGap').length;
    const maxFlat = maxFlatRun(rows, new Set(placed.corridors.map((c) => c.row)));
    if (difficultyGates(diff, span, dashGaps, maxFlat, width).length > 0) continue;

    const route = buildRouteGraph(rows, env);
    if (!route.stats.eReachable) continue;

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
      hint: `难度 ${diff.toFixed(2)}，高差 ${span} 格，冲刺坑 ${dashGaps} 个，坑宽上限 ${p.maxGap} 格`,
      issues: [],
      simulate: sim ? { reached: sim.reached, deaths: sim.deaths, maxX: sim.maxX, reason: sim.reason } : null,
      botOk: !!(sim && sim.reached && sim.deaths === 0),
      routeOk: true,
      verticalSpan: span,
      dashGaps,
      maxFlat,
    };

    if (!best) best = res;
    if (res.botOk) {
      botOk = res;
      break;
    }
    // 不跑仿真时，第一个路线可达的合格图就够用
    if (!doSim) break;
  }

  return botOk ?? best;
}

/** 调试：返回单次生成的布局、指标与问题（不跑仿真） */
export function debugGenerate(diff = 1.0, width = 240, seed = 42) {
  const p = difficultyParams(diff);
  const rng = mulberry32(seed);
  const layout = generateLayout(rng, p, width);
  const { g, placed } = renderGrid(layout, rng, p, width);
  const rows = g.map((r) => r.join(''));
  const v = validateGrid(rows);
  const route = buildRouteGraph(rows);
  return {
    rows,
    layout,
    errors: v.errors.map((e) => e.msg),
    warnings: v.warnings.map((e) => e.msg),
    issues: theoreticalCheck(layout, p, placed, width),
    span: verticalSpanOf(layout),
    dg: layout.links.filter((l) => l.kind === 'dashGap').length,
    mf: maxFlatRun(rows, new Set(placed.corridors.map((c) => c.row))),
    routeOk: route.stats.eReachable,
    ledges: route.stats.ledges,
    edges: route.stats.edges,
    viableTiles: route.stats.viableTiles,
  };
}
