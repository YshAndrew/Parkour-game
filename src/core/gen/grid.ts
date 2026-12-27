/**
 * 字符网格工具：创建、读写、可站立判定、统计。
 * 网格用 string[][] 表示（方便原地改写），输出时再拼成 string[]。
 */

import { GRID_H } from './constants.ts';

export type CharGrid = string[][];

export function makeCharGrid(width: number): CharGrid {
  const g: CharGrid = [];
  for (let r = 0; r < GRID_H; r++) g.push(new Array<string>(width).fill('.'));
  return g;
}

export function toRows(g: CharGrid): string[] {
  return g.map((row) => row.join(''));
}

export function isSolidCh(ch: string): boolean {
  return ch === '#';
}

/** 单向平台 / 薄平台：只能从上方站立 */
export function isPlatformCh(ch: string): boolean {
  return ch === '=' || ch === '-';
}

export function isHazardCh(ch: string): boolean {
  return ch === '^' || ch === '~';
}

/** 可以承重的表面格 */
export function isSurfaceCh(ch: string): boolean {
  return ch === '#' || ch === '=' || ch === '-';
}

/** 地图里允许出现的字符 */
export const VALID_CHARS = '.#=-^~oSECBMm><';

/**
 * (c, r) 是表面格时，角色能否站在它上面。
 * 规则（按需求保守解释）：
 *  - 表面必须是 # / = / -；
 *  - 站立格（r-1）与头顶格（r-2）都必须是"空"的：
 *    不能是实心、不能是平台、不能被危险覆盖。
 */
export function surfaceStandable(g: CharGrid, c: number, r: number): boolean {
  if (r < 2 || r >= g.length) return false;
  if (c < 0 || c >= g[r].length) return false;
  if (!isSurfaceCh(g[r][c])) return false;
  const stand = g[r - 1][c];
  if (isSurfaceCh(stand) || isHazardCh(stand)) return false;
  const head = g[r - 2][c];
  if (isSurfaceCh(head) || isHazardCh(head)) return false;
  return true;
}

/** 任意一行中最长连续可站立面长度 */
export function maxFlatOf(g: CharGrid): number {
  let best = 0;
  for (let r = 0; r < g.length; r++) {
    let run = 0;
    for (let c = 0; c < g[r].length; c++) {
      if (surfaceStandable(g, c, r)) {
        run++;
        if (run > best) best = run;
      } else {
        run = 0;
      }
    }
  }
  return best;
}

/** 第 c 列在 [rMin, rMax] 行内是否存在可站立面 */
export function columnHasStandable(g: CharGrid, c: number, rMin: number, rMax: number): boolean {
  const lo = Math.max(2, rMin);
  const hi = Math.min(g.length - 1, rMax);
  for (let r = lo; r <= hi; r++) {
    if (surfaceStandable(g, c, r)) return true;
  }
  return false;
}

/** 以 (c, r) 为中心、切比雪夫半径 rad 内是否存在危险格 */
export function hazardNear(g: CharGrid, c: number, r: number, rad: number): boolean {
  for (let rr = r - rad; rr <= r + rad; rr++) {
    if (rr < 0 || rr >= g.length) continue;
    for (let cc = c - rad; cc <= c + rad; cc++) {
      if (cc < 0 || cc >= g[rr].length) continue;
      if (isHazardCh(g[rr][cc])) return true;
    }
  }
  return false;
}
