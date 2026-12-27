/**
 * 结果校验与统计。
 *
 * - validateGrid：结构与公平性硬校验（任何一条不过，这张图就作废）；
 * - analyzeRoute：从 bot 实际走出来的轨迹里统计 verticalSpan / dashGaps / maxX，
 *   并记录主线经过的所有格子（用于确认移动平台不会挡路）。
 * 统计一律来自真实网格与真实轨迹，不做估算。
 */

import {
  GRID_H,
  BAND_TOP,
  BAND_BOTTOM,
  LAVA_TOP,
  MAX_FLAT,
  MAX_SPIKE_W,
  MAX_LAVA_W,
  SPIKE_MARGIN,
  GOAL_RUNWAY,
  TILE,
  P_W,
  P_H,
} from './constants.ts';
import { minVerticalSpan } from './difficulty.ts';
import {
  surfaceStandable,
  columnHasStandable,
  hazardNear,
  isSurfaceCh,
  isHazardCh,
  maxFlatOf,
  VALID_CHARS,
  type CharGrid,
} from './grid.ts';
import { World, C_SOLID, C_ONEWAY } from './physics.ts';
import type { Mechanism } from './types.ts';

export interface RouteStats {
  verticalSpan: number;
  dashGaps: number;
  maxX: number;
  /** 主线经过的格子（含 1 格安全边距） */
  visited: Uint8Array;
}

/** 轨迹格式：每帧 [x, y, grounded] */
export function analyzeRoute(world: World, trace: number[], grid: CharGrid): RouteStats {
  const w = world.w;
  const h = world.h;
  const visited = new Uint8Array(w * h);
  let minRow = 99;
  let maxRow = -1;
  let maxX = 0;
  let dashGaps = 0;

  // 当前"落地区间"：连续站在同一块平台上的支撑列范围
  let epRow = -1;
  let epC0 = -1;
  let epC1 = -1;
  let airMin = 99;
  let airMax = -1;

  for (let f = 0; f + 2 < trace.length; f += 3) {
    const x = trace[f];
    const y = trace[f + 1];
    const grounded = trace[f + 2] === 1;

    const c0 = Math.max(0, Math.floor((x - 8) / TILE));
    const c1 = Math.min(w - 1, Math.floor((x + P_W + 8) / TILE));
    const r0 = Math.max(0, Math.floor((y - 8) / TILE));
    const r1 = Math.min(h - 1, Math.floor((y + P_H + 8) / TILE));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) visited[r * w + c] = 1;
    }
    const right = Math.min(w - 1, Math.floor((x + P_W) / TILE));
    if (right > maxX) maxX = right;

    if (grounded) {
      const row = Math.floor((y + P_H + 0.01) / TILE);
      const bc0 = Math.floor(x / TILE);
      const bc1 = Math.floor((x + P_W - 0.001) / TILE);
      let sc0 = -1;
      let sc1 = -1;
      for (let c = bc0; c <= bc1; c++) {
        const code = world.code(c, row);
        if (code === C_SOLID || code === C_ONEWAY) {
          if (sc0 < 0) sc0 = c;
          sc1 = c;
        }
      }
      if (sc0 >= 0) {
        if (row - 1 < minRow) minRow = row - 1;
        if (row - 1 > maxRow) maxRow = row - 1;
        // 落地那一帧身体只压到平台的几列，展开成整块平台的列范围，
        // 这样"跨越跨度"才是真实的坑宽（否则会把落点平台算进坑里）
        let p0 = sc0;
        let p1 = sc1;
        while (p0 > 0) {
          const code = world.code(p0 - 1, row);
          if (code !== C_SOLID && code !== C_ONEWAY) break;
          p0--;
        }
        while (p1 < w - 1) {
          const code = world.code(p1 + 1, row);
          if (code !== C_SOLID && code !== C_ONEWAY) break;
          p1++;
        }
        const sameRun = epRow === row && p0 <= epC1 + 1 && p1 >= epC0 - 1;
        if (!sameRun) {
          if (epRow >= 0) {
            // 刚完成一次跨越：统计水平跨度与中间是否有可站立点
            const span = p0 - epC1 - 1;
            if (span >= 7) {
              let blocked = false;
              for (let c = epC1 + 1; c < p0 && !blocked; c++) {
                if (columnHasStandable(grid, c, airMin - 1, airMax + 1)) blocked = true;
              }
              if (!blocked) dashGaps++;
            }
          }
          epRow = row;
          epC0 = p0;
          epC1 = p1;
        } else {
          if (p0 < epC0) epC0 = p0;
          if (p1 > epC1) epC1 = p1;
        }
      }
      airMin = 99;
      airMax = -1;
    } else {
      const fr0 = Math.floor(y / TILE);
      const fr1 = Math.floor((y + P_H - 0.001) / TILE);
      if (fr0 < airMin) airMin = fr0;
      if (fr1 > airMax) airMax = fr1;
    }
  }

  return {
    verticalSpan: maxRow >= 0 ? maxRow - minRow : 0,
    dashGaps,
    maxX,
    visited,
  };
}

/** 结构与公平性校验；返回问题列表（空 = 合格） */
export function validateGrid(grid: CharGrid, mechs: Mechanism[], verticalSpan: number): string[] {
  const bad: string[] = [];
  const h = grid.length;
  const w = h > 0 ? grid[0].length : 0;
  const at = (c: number, r: number): string =>
    r >= 0 && r < h && c >= 0 && c < w ? grid[r][c] : '.';

  if (h !== GRID_H) bad.push(`行数应为 ${GRID_H}，实际 ${h}`);

  let sCount = 0;
  let eCount = 0;
  let sC = -1;
  let sR = -1;
  let eC = -1;
  let eR = -1;
  for (let r = 0; r < h; r++) {
    if (grid[r].length !== w) {
      bad.push(`第 ${r} 行长度 ${grid[r].length} ≠ ${w}`);
      continue;
    }
    for (let c = 0; c < w; c++) {
      const ch = grid[r][c];
      if (VALID_CHARS.indexOf(ch) < 0) bad.push(`非法字符 '${ch}' @(${c},${r})`);
      if (ch === 'S') {
        sCount++;
        sC = c;
        sR = r;
      } else if (ch === 'E') {
        eCount++;
        eC = c;
        eR = r;
      }
    }
  }
  if (sCount !== 1) bad.push(`S 数量应为 1，实际 ${sCount}`);
  if (eCount !== 1) bad.push(`E 数量应为 1，实际 ${eCount}`);

  // ---- 起点 ----
  if (sC >= 0) {
    if (!isSurfaceCh(at(sC, sR + 1))) bad.push('S 没有站在可站立面上');
    if (isSurfaceCh(at(sC, sR)) || isHazardCh(at(sC, sR))) bad.push('S 被嵌在实心 / 危险格');
    if (isSurfaceCh(at(sC, sR - 1)) || isHazardCh(at(sC, sR - 1))) bad.push('S 头顶被堵');
    for (let k = 1; k <= 3; k++) {
      for (let r = sR - 1; r <= sR; r++) {
        const ch = at(sC - k, r);
        if (isSurfaceCh(ch) || isHazardCh(ch)) bad.push(`S 身后第 ${k} 格有障碍或危险`);
      }
    }
  }

  // ---- 终点 ----
  if (eC >= 0) {
    if (eC !== w - 2) bad.push(`E 必须在倒数第 2 列，实际第 ${eC} 列（宽 ${w}）`);
    if (!isSurfaceCh(at(eC, eR + 1))) bad.push('E 没有站在可站立面上');
    if (isSurfaceCh(at(eC, eR)) || isHazardCh(at(eC, eR))) bad.push('E 被嵌在实心 / 危险格');
    if (isSurfaceCh(at(eC, eR - 1))) bad.push('E 上方有实心');
    if (isSurfaceCh(at(eC, eR - 2))) bad.push('E 上方两格内有实心');
    for (let k = 1; k <= GOAL_RUNWAY; k++) {
      const c = eC - k;
      if (!surfaceStandable(grid, c, eR + 1)) bad.push(`E 前第 ${k} 格不是安全跑道`);
      if (isHazardCh(at(c, eR)) || isHazardCh(at(c, eR - 1))) bad.push(`E 前第 ${k} 格有危险`);
    }
  }

  // ---- 平台带与岩浆 ----
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const ch = grid[r][c];
      if (r < BAND_TOP && ch !== '.') {
        bad.push(`第 ${r} 行（可玩带之上）出现 '${ch}'`);
        break;
      }
      if (r >= LAVA_TOP && ch !== '.' && ch !== '~') {
        bad.push(`第 ${r} 行（可玩带之下）出现 '${ch}'`);
        break;
      }
    }
  }
  for (let r = LAVA_TOP; r < h; r++) {
    let all = true;
    let run = 0;
    for (let c = 0; c < w; c++) {
      if (grid[r][c] !== '~') {
        all = false;
        run = 0;
      } else {
        run++;
        if (run > MAX_LAVA_W) {
          bad.push(`第 ${r} 行岩浆池宽度超过 ${MAX_LAVA_W}`);
          break;
        }
      }
    }
    if (all) bad.push(`第 ${r} 行是整行岩浆`);
  }
  for (let r = LAVA_TOP; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (grid[r][c] === '~' && r <= BAND_BOTTOM) bad.push('岩浆出现在可玩带内');
    }
  }

  // ---- 尖刺：必须放在实心上、宽度受限、前后各留 2 格 ----
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (grid[r][c] !== '^') continue;
      if (at(c, r + 1) !== '#') bad.push(`尖刺 @(${c},${r}) 下方不是实心`);
      // 向左 / 向右数出这一组的范围
      let a = c;
      let b = c;
      while (at(a - 1, r) === '^') a--;
      while (at(b + 1, r) === '^') b++;
      if (b - a + 1 > MAX_SPIKE_W) bad.push(`尖刺组 @(${a},${r}) 宽度 ${b - a + 1} 超过 ${MAX_SPIKE_W}`);
      for (let k = 1; k <= SPIKE_MARGIN; k++) {
        if (!surfaceStandable(grid, a - k, r + 1) || !surfaceStandable(grid, b + k, r + 1)) {
          bad.push(`尖刺组 @(${a},${r}) 前后的落脚 / 助跑空间不足 ${SPIKE_MARGIN} 格`);
          break;
        }
      }
    }
  }

  // ---- 弹跳板 / 加速带必须放在实心上 ----
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      const ch = grid[r][c];
      if ((ch === 'B' || ch === '>' || ch === '<') && at(c, r + 1) !== '#') {
        bad.push(`机关 '${ch}' @(${c},${r}) 下方不是实心`);
      }
    }
  }

  // ---- 检查点：可站立且周围安全 ----
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (grid[r][c] !== 'C') continue;
      if (!surfaceStandable(grid, c, r + 1)) bad.push(`检查点 @(${c},${r}) 不可站立`);
      if (hazardNear(grid, c, r, 1)) bad.push(`检查点 @(${c},${r}) 周围有危险`);
    }
  }

  // ---- 金币：不在危险附近，且脚下 3 格内有可站立面 ----
  for (let r = 0; r < h; r++) {
    for (let c = 0; c < w; c++) {
      if (grid[r][c] !== 'o') continue;
      if (hazardNear(grid, c, r, 2)) bad.push(`金币 @(${c},${r}) 紧邻危险`);
      let ok = false;
      for (let k = 1; k <= 3 && !ok; k++) {
        if (surfaceStandable(grid, c, r + k)) ok = true;
      }
      // 支线奖励：紧贴移动平台正上方 1 格的金币也算有落点（游戏里 M / m 是实体平台）
      if (!ok && (at(c, r + 1) === 'M' || at(c, r + 1) === 'm')) ok = true;
      if (!ok) bad.push(`金币 @(${c},${r}) 悬在无落点的位置`);
    }
  }

  // ---- 节奏与结构 ----
  const flat = maxFlatOf(grid);
  if (flat > MAX_FLAT) bad.push(`最长连续可站立面 ${flat} 超过 ${MAX_FLAT}`);
  const need = minVerticalSpan(w);
  if (verticalSpan < need) bad.push(`垂直跨度 ${verticalSpan} 小于 ${need}`);
  const real = mechs.filter((m) => m !== 'moving');
  if (real.length < 2) bad.push(`主线上真正起作用的机关只有 ${real.length} 类`);

  return bad;
}
