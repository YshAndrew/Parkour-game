/**
 * 关卡指标（CI 回归用）
 * =====================
 * 只依赖 rows 与路线图，给内置地图与生成样本算同一套指标：
 *  - verticalSpan 高差：代表路线（或可站立面）跨过的行数
 *  - dashGaps    冲刺坑：代表路线里一次横跨 ≥7 格的次数
 *  - maxFlat     最长平段：连续 `#` 且正上方无危险的最长行
 *  - coverage    路线覆盖率：viableTiles / standTiles
 *
 * 口径说明：dashGaps 统计的是“算法选出的最短代表路线”上的大跨步，
 * 与生成器内部的 layout 口径不完全等价，只用于同口径的纵向回归对比。
 */

import { DEFAULT_ENV } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';
import { buildRouteGraph, mainRoute } from './route-graph.ts';
import { isFooting, isHazard, isSolid } from './tiles.ts';

/** 一次横跨 ≥ 该格数视为冲刺坑（与生成器的 7–9 格冲刺坑对应） */
export const DASH_GAP_MIN = 7;

export interface MapMetrics {
  width: number;
  height: number;
  verticalSpan: number;
  dashGaps: number;
  /** 垂直步数：代表路线里小跨度上下移动的次数（近邻跨行） */
  verticalSteps: number;
  maxFlat: number;
  viableTiles: number;
  standTiles: number;
  /** viableTiles / standTiles，0~1 */
  coverage: number;
  routeSteps: number;
  eReachable: boolean;
}

/** 逐行字符串网格的纯指标计算（不含校验） */
export function measureMap(rows: string[], env: PhysicsEnv = DEFAULT_ENV): MapMetrics {
  const height = rows.length;
  const width = Math.max(0, ...rows.map((r) => r.length));
  const at = (x: number, y: number): string => {
    if (y < 0 || y >= height) return '.';
    return rows[y][x] ?? '.';
  };

  const route = buildRouteGraph(rows, env);
  const path = mainRoute(route);

  // 高差：优先用代表路线；无路线时退化为可站立面的行跨度
  let lo = Infinity;
  let hi = -Infinity;
  if (path.length > 0) {
    for (const p of path) {
      lo = Math.min(lo, p.y);
      hi = Math.max(hi, p.y);
    }
  } else {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (!isFooting(at(x, y + 1))) continue;
        if (isSolid(at(x, y)) || isHazard(at(x, y)) || isSolid(at(x, y - 1))) continue;
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    }
  }
  const verticalSpan = Number.isFinite(lo) ? hi - lo : 0;

  let dashGaps = 0;
  const standAt = (x: number, y: number): boolean =>
    isFooting(at(x, y + 1)) && !isSolid(at(x, y)) && !isHazard(at(x, y)) && !isSolid(at(x, y - 1));
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (Math.abs(b.x - a.x) < DASH_GAP_MIN || Math.abs(b.y - a.y) > 1) continue;
    // 中途列都站不住才算“坑”，否则只是同一平台内的一次长跳
    let blocked = false;
    for (let x = Math.min(a.x, b.x) + 1; x < Math.max(a.x, b.x); x++) {
      if (standAt(x, a.y) || standAt(x, b.y)) {
        blocked = true;
        break;
      }
    }
    if (!blocked) dashGaps++;
  }

  // 垂直步数：近邻跨行（±4 行内、水平 ≤4 格），用来约束“只有水平跑酷”的退化
  let verticalSteps = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    if (b.y !== a.y && Math.abs(b.y - a.y) <= 4 && Math.abs(b.x - a.x) <= 4) verticalSteps++;
  }

  // 最长平段：连续 `#`，排除危险正上方与岩浆行及其下方（与生成器 maxFlat 同口径）
  let maxFlat = 0;
  let lavaRow = height;
  for (let y = 0; y < height; y++) {
    let lava = 0;
    let solidish = 0;
    for (let x = 0; x < width; x++) {
      const c = at(x, y);
      if (c === '~') lava++;
      if (c !== '.' && c !== ' ') solidish++;
    }
    if (solidish > 0 && lava / solidish > 0.8) {
      lavaRow = y;
      break;
    }
  }
  for (let y = 0; y < lavaRow; y++) {
    let run = 0;
    for (let x = 0; x < width; x++) {
      const above = at(x, y - 1);
      if (at(x, y) === '#' && !isHazard(above)) {
        run++;
        if (run > maxFlat) maxFlat = run;
      } else {
        run = 0;
      }
    }
  }

  const { viableTiles, standTiles, eReachable } = route.stats;
  return {
    width,
    height,
    verticalSpan,
    dashGaps,
    verticalSteps,
    maxFlat,
    viableTiles,
    standTiles,
    coverage: standTiles > 0 ? viableTiles / standTiles : 0,
    routeSteps: path.length,
    eReachable,
  };
}
