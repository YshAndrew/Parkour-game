/**
 * 路线可达图（RouteGraph）
 * ========================
 * 节点 = 连续可站立平台段（Ledge）；边 = 用真实物理轨迹库（Fan）验证过的跳跃/走落。
 * 从 S 前向 BFS、从 E 反向 BFS，交集即「至少存在于一条 S→E 路线上」的格子。
 *
 * 正确性口径：
 *  - Sound：每条边都有真实 Fan 采样轨迹，过身体 AABB 遮挡与危险判定，所以不会画假绿；
 *  - Incomplete：有限宏动作基 + Ledge 抽象，可能漏掉极限路线；找不到时调用方应显示
 *    「未找到路线（算法未覆盖）」，而不是「绝对不可达」。
 *
 * 移动平台 M/m 在 P1 按静态中心处理，相关边标 needsTiming（编辑器画虚线）；
 * P3 再扩成 (ledge, phaseBucket) 的计时图。
 */

import { PLAYER, TILE } from './config.ts';
import { buildFans } from './capabilities.ts';
import type { Fan } from './capabilities.ts';
import { DEFAULT_ENV } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';
import {
  bodyHitsHazard,
  exitTriggerRect,
  isFooting,
  isHazard,
  isMoving,
  isSolid,
  rectsOverlap,
  standBodyRect,
} from './tiles.ts';
import type { Rect } from './tiles.ts';

export interface RouteLedge {
  id: number;
  x0: number;
  x1: number;
  /** 支撑平台所在行（站立格 = row - 1） */
  row: number;
  support: string;
  moving: boolean;
}

export interface RouteEdge {
  from: number;
  to: number;
  kind: Fan['kind'];
  needsDash: boolean;
  needsTiming: boolean;
  frames: number;
}

export interface RouteStats {
  ledges: number;
  edges: number;
  reachableTiles: number;
  viableTiles: number;
  /** 终点是否能从 S 到达 */
  eReachable: boolean;
  spawnSeeds: number;
  exitSeeds: number;
}

export interface RouteResult {
  width: number;
  height: number;
  ledges: RouteLedge[];
  edges: RouteEdge[];
  /** 每格：从 S 可达 */
  reachable: Uint8Array;
  /** 每格：能到达 E（反向可达） */
  canExit: Uint8Array;
  /** 每格：在至少一条 S→E 路线上 */
  viable: Uint8Array;
  stats: RouteStats;
}

interface Grid {
  W: number;
  H: number;
  at: (x: number, y: number) => string;
}

function makeGrid(rows: string[]): Grid {
  const H = rows.length;
  const W = Math.max(0, ...rows.map((r) => r.length));
  return {
    W,
    H,
    at: (x, y) => (y >= 0 && y < H ? (rows[y][x] ?? '.') : '.'),
  };
}

function rectCells(r: Rect): { x0: number; y0: number; x1: number; y1: number } {
  return {
    x0: Math.floor(r.x / TILE),
    y0: Math.floor(r.y / TILE),
    x1: Math.floor((r.x + r.w - 0.01) / TILE),
    y1: Math.floor((r.y + r.h - 0.01) / TILE),
  };
}

function blockedBySolid(g: Grid, r: Rect): boolean {
  const c = rectCells(r);
  for (let y = c.y0; y <= c.y1; y++) {
    for (let x = c.x0; x <= c.x1; x++) if (isSolid(g.at(x, y))) return true;
  }
  return false;
}

function touchesHazard(g: Grid, r: Rect): boolean {
  const c = rectCells(r);
  for (let y = c.y0; y <= c.y1; y++) {
    for (let x = c.x0; x <= c.x1; x++) {
      const ch = g.at(x, y);
      if (isHazard(ch) && bodyHitsHazard(r, x, y, ch)) return true;
    }
  }
  return false;
}

/** 站立格是否成立：脚下有支撑、脚下这一格不是实心/危险、头顶不是实心 */
function standableAt(g: Grid, x: number, y: number): boolean {
  const support = g.at(x, y + 1);
  if (!isFooting(support)) return false;
  if (isSolid(g.at(x, y)) || isHazard(g.at(x, y))) return false;
  if (isSolid(g.at(x, y - 1))) return false;
  return true;
}

interface LedgeBuild {
  ledges: RouteLedge[];
  /** standing cell (row-1, x) → ledge id */
  ledgeAt: Int32Array;
}

function buildLedges(g: Grid): LedgeBuild {
  const ledges: RouteLedge[] = [];
  const ledgeAt = new Int32Array(g.W * g.H).fill(-1);

  for (let y = 0; y < g.H; y++) {
    let x = 0;
    while (x < g.W) {
      if (!standableAt(g, x, y)) {
        x++;
        continue;
      }
      const support = g.at(x, y + 1);
      if (support === 'B') {
        // 弹跳板不做普通站立节点（踩上会弹起），P1 暂不接入 bounce 主线
        x++;
        continue;
      }
      let x2 = x;
      while (
        x2 + 1 < g.W &&
        standableAt(g, x2 + 1, y) &&
        g.at(x2 + 1, y + 1) !== 'B' &&
        isMoving(g.at(x2 + 1, y + 1)) === isMoving(support)
      ) {
        x2++;
      }
      const id = ledges.length;
      ledges.push({
        id,
        x0: x,
        x1: x2,
        row: y + 1,
        support,
        moving: isMoving(support),
      });
      for (let xx = x; xx <= x2; xx++) ledgeAt[y * g.W + xx] = id;
      x = x2 + 1;
    }
  }

  return { ledges, ledgeAt };
}

function takeoffPoints(l: RouteLedge): number[] {
  const pts = new Set<number>();
  pts.add(l.x0);
  pts.add(l.x1);
  if (l.x1 - l.x0 >= 2) {
    pts.add(l.x0 + 2);
    pts.add(l.x1 - 2);
  }
  const mid = Math.floor((l.x0 + l.x1) / 2);
  pts.add(mid);
  for (let x = l.x0 + 6; x < l.x1 - 2; x += 6) pts.add(x);
  return [...pts].sort((a, b) => a - b);
}

/** 从 (x,y) 向下找第一个可落脚支撑，返回站立格行（y 本身或更低） */
function dropToStand(g: Grid, x: number, y: number, maxDrop = 4): number | null {
  for (let d = 0; d <= maxDrop; d++) {
    const ty = y + d;
    if (standableAt(g, x, ty)) return ty;
    if (isSolid(g.at(x, ty + 1))) return null;
  }
  return null;
}

export function buildRouteGraph(rows: string[], env: PhysicsEnv = DEFAULT_ENV): RouteResult {
  const g = makeGrid(rows);
  const { ledges, ledgeAt } = buildLedges(g);
  const fans = buildFans(env);
  const L = ledges.length;
  const edges: RouteEdge[] = [];
  const edgeSeen = new Map<number, number>(); // from*L+to → edge index
  const out: number[][] = Array.from({ length: L }, () => []);
  const rev: number[][] = Array.from({ length: L }, () => []);

  const addEdge = (e: RouteEdge) => {
    const key = e.from * L + e.to;
    const prev = edgeSeen.get(key);
    if (prev !== undefined) {
      const old = edges[prev];
      if (old.needsDash && !e.needsDash) edges[prev] = e;
      else if (old.needsDash === e.needsDash && e.frames < old.frames) edges[prev] = e;
      return;
    }
    edgeSeen.set(key, edges.length);
    edges.push(e);
    out[e.from].push(e.to);
    rev[e.to].push(e.from);
  };

  // 预计算每条 fan 的水平/垂直范围，快速跳过不可能触达的
  const fanInfo = fans.map((f) => {
    let maxDx = 0;
    let minDy = 0;
    let maxDy = 0;
    for (const s of f.samples) {
      maxDx = Math.max(maxDx, s.x);
      minDy = Math.min(minDy, s.y);
      maxDy = Math.max(maxDy, s.y);
    }
    return { fan: f, maxDx, minDy, maxDy };
  });

  for (const l of ledges) {
    const takeoffs = takeoffPoints(l);
    for (const tx of takeoffs) {
      const canRunR = tx - l.x0 >= 1;
      const canRunL = l.x1 - tx >= 1;
      const baseY = l.row * TILE - PLAYER.height / 2;
      const baseX = tx * TILE + TILE / 2;

      for (const info of fanInfo) {
        const f = info.fan;
        // 助跑/原地选择：起点速度 210 的 fan 需要身后至少 1 格助跑
        const isRun = f.startVx > 100;
        for (const dir of [1, -1] as const) {
          if (isRun && !(dir === 1 ? canRunR : canRunL)) continue;
          if (info.maxDx < 4 && dir === -1) {
            // 竖直 fan 镜像后仍可能落在同一列，保留；这里不提前跳过
          }

          let prevFeet = 0;
          let hasPrev = false;
          let landed = false;

          for (let si = 0; si < f.samples.length; si++) {
            const s = f.samples[si];
            const cx = baseX + s.x * dir;
            const cy = baseY + s.y;
            const body: Rect = {
              x: cx - PLAYER.width / 2,
              y: cy - PLAYER.height / 2,
              w: PLAYER.width,
              h: PLAYER.height,
            };
            const feet = body.y + body.h;

            // 先判落地：落点脚底会压进平台顶几像素，不能先按实心遮挡否决
            if (hasPrev && s.vy > 0) {
              const sy = Math.floor((feet + 0.01) / TILE);
              const top = sy * TILE;
              if (prevFeet <= top && feet >= top) {
                const c = rectCells(body);
                for (let col = c.x0; col <= c.x1; col++) {
                  if (!isFooting(g.at(col, sy))) continue;
                  if (g.at(col, sy) === 'B') continue;
                  const standRow = sy - 1;
                  if (standRow < 0) continue;
                  const target = ledgeAt[standRow * g.W + col];
                  if (target < 0) continue;
                  if (target === l.id) {
                    // 起跳后前几帧仍压在原平台上：忽略，继续找更低的落点
                    if (si >= 8) landed = true;
                    break;
                  }
                  addEdge({
                    from: l.id,
                    to: target,
                    kind: f.kind,
                    needsDash: f.requiresDash,
                    needsTiming: l.moving || ledges[target].moving,
                    frames: si,
                  });
                  landed = true;
                  break;
                }
                if (landed) break;
              }
            }

            if (blockedBySolid(g, body) || touchesHazard(g, body)) break;
            if (cx < 0 || cx > g.W * TILE || cy > g.H * TILE) break;

            prevFeet = feet;
            hasPrev = true;
          }
        }
      }
    }
  }

  // ---------- 前向 / 反向 BFS ----------
  const forward = new Uint8Array(L);
  const backward = new Uint8Array(L);
  const q: number[] = [];
  let spawnSeeds = 0;

  const seedLedgeAtCell = (x: number, y: number): number => {
    if (x < 0 || x >= g.W || y < 0 || y >= g.H) return -1;
    return ledgeAt[y * g.W + x];
  };

  for (let y = 0; y < g.H; y++) {
    for (let x = 0; x < g.W; x++) {
      if (g.at(x, y) !== 'S') continue;
      const sy = dropToStand(g, x, y);
      if (sy === null) continue;
      const id = seedLedgeAtCell(x, sy);
      if (id >= 0 && !forward[id]) {
        forward[id] = 1;
        spawnSeeds++;
        q.push(id);
      }
    }
  }

  while (q.length) {
    const id = q.shift()!;
    for (const to of out[id]) if (!forward[to]) (forward[to] = 1), q.push(to);
  }

  const exitSeeds: number[] = [];
  for (let y = 0; y < g.H; y++) {
    for (let x = 0; x < g.W; x++) {
      if (g.at(x, y) !== 'E') continue;
      const trigger = exitTriggerRect(x, y);
      for (let ty = Math.max(0, y - 2); ty <= Math.min(g.H - 1, y + 3); ty++) {
        for (let tx = Math.max(0, x - 2); tx <= Math.min(g.W - 1, x + 2); tx++) {
          const id = seedLedgeAtCell(tx, ty);
          if (id < 0) continue;
          if (!rectsOverlap(standBodyRect(tx, ty), trigger)) continue;
          if (!backward[id]) {
            backward[id] = 1;
            exitSeeds.push(id);
          }
        }
      }
    }
  }

  const q2 = [...exitSeeds];
  while (q2.length) {
    const id = q2.shift()!;
    for (const from of rev[id]) if (!backward[from]) (backward[from] = 1), q2.push(from);
  }

  const reachable = new Uint8Array(g.W * g.H);
  const canExit = new Uint8Array(g.W * g.H);
  for (const l of ledges) {
    const standRow = l.row - 1;
    if (standRow < 0) continue;
    for (let x = l.x0; x <= l.x1; x++) {
      const i = standRow * g.W + x;
      if (i < 0 || i >= reachable.length) continue;
      if (forward[l.id]) reachable[i] = 1;
      if (backward[l.id]) canExit[i] = 1;
    }
  }

  const viable = new Uint8Array(g.W * g.H);
  let reachableTiles = 0;
  let viableTiles = 0;
  for (let i = 0; i < viable.length; i++) {
    if (reachable[i]) reachableTiles++;
    if (reachable[i] && canExit[i]) {
      viable[i] = 1;
      viableTiles++;
    }
  }

  const eReachable = exitSeeds.some((id) => forward[id] === 1);

  return {
    width: g.W,
    height: g.H,
    ledges,
    edges,
    reachable,
    canExit,
    viable,
    stats: {
      ledges: L,
      edges: edges.length,
      reachableTiles,
      viableTiles,
      eReachable,
      spawnSeeds,
      exitSeeds: exitSeeds.length,
    },
  };
}
