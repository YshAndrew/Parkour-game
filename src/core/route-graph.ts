/**
 * 路线可达图（RouteGraph）
 * ========================
 * 目标：回答“角色从 S 出发，哪些格子是真的能站住、并且还能走到 E 的”。
 *
 * 做法：
 *  1) 节点 = 可站立格（脚下有支撑、本格非实心/危险、头顶不挡）
 *  2) 边 = 走一步（相邻同高可站立）或「起跳轨迹落点」（capabilities 的真实物理 Fan）
 *  3) S 前向 BFS 得 reachable；E 反向 BFS 得 canExit；viable = 二者交集
 *
 * 语义约定（重要）：
 *  - 只承认采样到的轨迹，宁可不画也不画假路线
 *  - 找不到路线只能说“本算法未覆盖”，不能断言“绝对不可通关”
 *  - 空中扫过的区域不进入 viable；只有能站住且能通向 E 的格子才算路线
 */

import { PLAYER, TILE } from './config.ts';
import { DEFAULT_ENV } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';
import { getFans } from './capabilities.ts';
import type { Fan } from './capabilities.ts';
import {
  exitTriggerRect,
  isBoost,
  isFooting,
  isHazard,
  isMoving,
  isSolid,
  isStandableTile,
  rectsOverlap,
  standBodyRect,
} from './tiles.ts';

/** 落脚容差（px）：允许脚底在支撑顶面以上 4px 时“擦住”平台边缘 */
const LAND_TOL = 4;

/** 移动平台参数（与 LevelWorld.Mover 对齐：摆幅 32px、角速度 1.6rad/s、宽 40px） */
const MOVER_RANGE = 32;
const MOVER_W = 40;
/** 采样相位：sin 摆幅按 8 相位取样并吸附到 16px 网格 */
const MOVER_PHASES = 8;

export interface RouteStats {
  ledges: number;
  edges: number;
  reachableTiles: number;
  viableTiles: number;
  spawnSeeds: number;
  exitSeeds: number;
  eReachable: boolean;
  /** 图里是否包含移动平台（当前仅静态近似，需要计时仿真） */
  needsTiming: boolean;
}

export interface RouteResult {
  width: number;
  height: number;
  /** 前向可达（能从 S 站上去） */
  reachable: Uint8Array;
  /** 反向可达（站上去还能到 E） */
  canExit: Uint8Array;
  /** reachable ∩ canExit：编辑器里的绿色路线格 */
  viable: Uint8Array;
  stats: RouteStats;
}

function tileAt(rows: string[], x: number, y: number): string {
  if (y < 0 || y >= rows.length) return '.';
  const r = rows[y];
  if (x < 0 || x >= r.length) return '.';
  return r[x] ?? '.';
}

/** 该格是否可站立（脚下紧邻支撑，且不嵌墙/不碰危险） */
function standable(at: (x: number, y: number) => string, x: number, y: number): boolean {
  if (!isFooting(at(x, y + 1))) return false;
  return isStandableTile(at, x, y);
}

/**
 * 把一条 Fan 平移到起跳格，若轨迹能安全落到某格可站立处则返回落点。
 * 逐帧检查：危险格 → 死亡；实心格 → 撞墙/顶头；下降穿越支撑顶面 → 落脚。
 */
function traceEdge(
  fan: Fan,
  fromX: number,
  fromY: number,
  ctx: {
    at: (x: number, y: number) => string;
    stand: (x: number, y: number) => boolean;
    /** 该格是否是支撑面（静态 #/=/B 或移动平台扫过的位置） */
    footing: (x: number, y: number) => boolean;
    width: number;
    height: number;
  },
): { x: number; y: number } | null {
  const dir = fan.dir;
  // 起跳点默认在格子中心；若该方向没有相邻可站立格（悬崖边），贴到身体右侧的边沿
  const edgeShift = ctx.stand(fromX + dir, fromY) ? 0 : dir * (TILE / 2 - PLAYER.width / 2);
  const startFeetX = fromX * TILE + TILE / 2 + edgeShift;
  const startFeetY = (fromY + 1) * TILE;

  let prevFeetY = startFeetY;
  for (let i = 0; i < fan.points.length; i++) {
    const pt = fan.points[i];
    const feetX = startFeetX + pt.dx;
    const feetY = startFeetY + pt.dy;
    if (feetY > ctx.height * TILE + 64) return null;

    const bx = feetX - PLAYER.width / 2;
    const by = feetY - PLAYER.height;
    const body = { x: bx, y: by, w: PLAYER.width, h: PLAYER.height };

    const tx0 = Math.floor(bx / TILE);
    const tx1 = Math.floor((bx + body.w - 0.01) / TILE);
    const ty0 = Math.floor(by / TILE);
    const ty1 = Math.floor((by + body.h - 0.01) / TILE);

    let hazard = false;
    let solidHit = false;
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const c = ctx.at(tx, ty);
        if (isHazard(c)) hazard = true;
        else if (isSolid(c)) solidHit = true;
      }
    }
    if (hazard) return null;

    const descending = feetY >= prevFeetY;
    if (descending) {
      // 先判落脚：脚底越过某层支撑顶面（含容差）且其上一格可站立
      const feetTileX = Math.floor(feetX / TILE);
      const rFrom = Math.floor(prevFeetY / TILE);
      const rTo = Math.floor((feetY + LAND_TOL) / TILE);
      for (let r = rFrom; r <= rTo; r++) {
        if (!ctx.footing(feetTileX, r)) continue;
        const top = r * TILE;
        if (prevFeetY <= top + LAND_TOL && feetY >= top) {
          if (ctx.stand(feetTileX, r - 1)) {
            // 落点必须在本图内
            if (feetTileX >= 0 && feetTileX < ctx.width && r - 1 >= 0) {
              return { x: feetTileX, y: r - 1 };
            }
          }
        }
      }
    }

    if (solidHit) return null;
    prevFeetY = feetY;
  }
  return null;
}

/**
 * 构建路线可达图。
 * @param rows 逐行字符串网格
 * @param env  关卡物理环境（重力/风会影响轨迹与门限）
 */
export function buildRouteGraph(rows: string[], env: PhysicsEnv = DEFAULT_ENV): RouteResult {
  const height = rows.length;
  const width = Math.max(0, ...rows.map((r) => r.length));
  const N = width * height;

  const at = (x: number, y: number) => tileAt(rows, x, y);
  const standCache = new Int8Array(N).fill(-1);
  const standStatic = (x: number, y: number): boolean => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    const i = y * width + x;
    if (standCache[i] < 0) standCache[i] = standable(at, x, y) ? 1 : 0;
    return standCache[i] === 1;
  };

  // ---------- 移动平台：把 sin 摆动按 8 相位吸附到 16px 网格 ----------
  // 说明：玩家可以在平台/落点上等待任意相位，所以把“平台扫过的每个位置”都当作
  // 可站立格，并把同一平台的各相位位置串成“乘坐边”。这忽略了跳跃落地瞬间的相位
  // 匹配（乐观），但不会凭空造出平台不存在的位置；stats.needsTiming 会标记该图
  // 含计时依赖，编辑器据此提示“需人工确认”。
  const dynFoot = new Uint8Array(N);
  const dynStand = new Uint8Array(N);
  const rideLinks: Array<[number, number]> = [];
  let moverCount = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const ch = at(x, y);
      if (!isMoving(ch)) continue;
      moverCount++;
      const axisX = ch === 'M';
      const centerX = x * TILE + TILE / 2;
      const centerY = y * TILE + TILE / 2;
      const chain: number[] = [];
      for (let k = 0; k < MOVER_PHASES; k++) {
        const off = Math.round(Math.sin((k / MOVER_PHASES) * Math.PI * 2) * (MOVER_RANGE / TILE)) * TILE;
        const cx = axisX ? centerX + off : centerX;
        const cy = axisX ? centerY : centerY + off;
        const top = cy - TILE / 2;
        const left = cx - MOVER_W / 2;
        const right = cx + MOVER_W / 2;
        const supRow = Math.floor(top / TILE);
        const standRow = supRow - 1;
        const tx0 = Math.floor(left / TILE);
        const tx1 = Math.floor((right - 0.01) / TILE);
        for (let tx = Math.max(0, tx0); tx <= Math.min(width - 1, tx1); tx++) {
          if (supRow >= 0 && supRow < height) dynFoot[supRow * width + tx] = 1;
          if (standRow < 0 || standRow >= height) continue;
          const here = at(tx, standRow);
          if (isSolid(here) || isHazard(here) || isSolid(at(tx, standRow - 1))) continue;
          dynStand[standRow * width + tx] = 1;
        }
        // 平台中心的站立格（用于乘坐链）
        const stx = Math.floor(cx / TILE);
        if (standRow >= 0 && standRow < height && stx >= 0 && stx < width) {
          chain.push(standRow * width + stx);
        }
      }
      for (let k = 0; k + 1 < chain.length; k++) rideLinks.push([chain[k], chain[k + 1]]);
    }
  }

  const stand = (x: number, y: number): boolean => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    if (standStatic(x, y)) return true;
    return dynStand[y * width + x] === 1;
  };
  const footing = (x: number, y: number): boolean => {
    if (x < 0 || x >= width || y < 0 || y >= height) return false;
    return isFooting(at(x, y)) || dynFoot[y * width + x] === 1;
  };

  const ctx = { at, stand, footing, width, height };
  const fans = getFans(env);

  const reachable = new Uint8Array(N);
  const canExit = new Uint8Array(N);
  const viable = new Uint8Array(N);

  // ---------- 边 ----------
  const adj: number[][] = Array.from({ length: N }, () => [] as number[]);
  const radj: number[][] = Array.from({ length: N }, () => [] as number[]);
  let edges = 0;
  let ledges = 0;
  let needsTiming = false;
  const addEdge = (from: number, to: number) => {
    if (from === to) return;
    adj[from].push(to);
    radj[to].push(from);
    edges++;
  };

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!stand(x, y)) continue;
      const from = y * width + x;
      // 走路：左右相邻可站立格
      if (stand(x - 1, y)) addEdge(from, from - 1);
      if (stand(x + 1, y)) addEdge(from, from + 1);
      // 跳跃 / 掉落 / 弹跳；高速 Fan 只在方向一致的加速带上启用
      const here = at(x, y);
      for (const fan of fans) {
        if (fan.speed > PLAYER.maxRunSpeed) {
          const boosted = isBoost(here) && ((here === '>' && fan.dir === 1) || (here === '<' && fan.dir === -1));
          if (!boosted) continue;
        }
        const land = traceEdge(fan, x, y, ctx);
        if (land) addEdge(from, land.y * width + land.x);
      }
    }
  }
  // 乘坐边：同一移动平台的各相位位置互通（玩家可在平台上等待/乘坐）
  for (const [a, b] of rideLinks) {
    addEdge(a, b);
    addEdge(b, a);
  }
  needsTiming = needsTiming || moverCount > 0;

  // 平台段数量（连续可站立格）
  for (let y = 0; y < height; y++) {
    let run = false;
    for (let x = 0; x < width; x++) {
      const s = stand(x, y);
      if (s && !run) ledges++;
      run = s;
    }
  }

  // ---------- 种子 ----------
  const spawnSeeds: number[] = [];
  const exitSeeds: number[] = [];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const c = at(x, y);
      if (c === 'S') {
        for (let dy = -1; dy <= 2; dy++) {
          if (stand(x, y + dy)) spawnSeeds.push((y + dy) * width + x);
        }
      } else if (c === 'E') {
        const trig = exitTriggerRect(x, y);
        // 触发框覆盖到的所有可站立格都是“能进终点”的种子
        const x0 = Math.floor(trig.x / TILE);
        const x1 = Math.floor((trig.x + trig.w - 0.01) / TILE);
        const y0 = Math.floor(trig.y / TILE);
        const y1 = Math.floor((trig.y + trig.h - 0.01) / TILE);
        for (let ty = y0; ty <= y1; ty++) {
          for (let tx = x0; tx <= x1; tx++) {
            if (!stand(tx, ty)) continue;
            if (rectsOverlap(standBodyRect(tx, ty), trig)) exitSeeds.push(ty * width + tx);
          }
        }
      }
    }
  }

  // ---------- 双向 BFS ----------
  const bfs = (seeds: number[], graph: number[][], out: Uint8Array) => {
    const queue: number[] = [];
    for (const s of seeds) {
      if (s >= 0 && s < N && out[s] === 0) {
        out[s] = 1;
        queue.push(s);
      }
    }
    for (let head = 0; head < queue.length; head++) {
      for (const next of graph[queue[head]]) {
        if (out[next] === 0) {
          out[next] = 1;
          queue.push(next);
        }
      }
    }
  };
  bfs(spawnSeeds, adj, reachable);
  bfs(exitSeeds, radj, canExit);

  let reachableTiles = 0;
  let viableTiles = 0;
  let eReachable = false;
  for (let i = 0; i < N; i++) {
    if (reachable[i]) reachableTiles++;
    if (reachable[i] && canExit[i]) {
      viable[i] = 1;
      viableTiles++;
    }
  }
  for (const s of exitSeeds) if (reachable[s]) eReachable = true;

  const uniqSpawn = new Set(spawnSeeds).size;
  const uniqExit = new Set(exitSeeds).size;

  return {
    width,
    height,
    reachable,
    canExit,
    viable,
    stats: {
      ledges,
      edges,
      reachableTiles,
      viableTiles,
      spawnSeeds: uniqSpawn,
      exitSeeds: uniqExit,
      eReachable,
      needsTiming,
    },
  };
}
