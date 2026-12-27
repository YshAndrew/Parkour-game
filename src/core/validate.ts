/**
 * 地图结构校验 —— 纯逻辑、无 Phaser/Node 依赖。
 * 编辑器实时校验与 scripts/validate-maps.mjs 共用同一份规则。
 *
 * 三态结果：
 *  - error：结构性不可能（S 嵌墙、终点触发框够不到、S 数量不对等），会阻止保存/生成
 *  - warning：可疑但可玩（尖刺/弹跳板悬空、C 在移动平台上等），只提示
 *  - ok = 没有 error
 *
 * 瓦片语义统一来自 tiles.ts，避免与仿真/LevelWorld 漂移。
 */

import {
  TILE_BOUNCE,
  TILE_CHECKPOINT,
  TILE_EXIT,
  TILE_SPAWN,
  TILE_SPIKE,
  exitTriggerRect,
  isDynamicSupport,
  isFooting,
  isMoving,
  isSolid,
  isStaticSupport,
  rectsOverlap,
  standBodyRect,
} from './tiles.ts';
import type { Rect } from './tiles.ts';
import { TILE } from './config.ts';

export interface ValidateIssue {
  msg: string;
  x?: number;
  y?: number;
  level: 'error' | 'warning';
}

export interface ValidateResult {
  ok: boolean;
  /** 兼容旧调用方：errors + warnings */
  issues: ValidateIssue[];
  errors: ValidateIssue[];
  warnings: ValidateIssue[];
  width: number;
  height: number;
  spawns: number;
  exits: number;
}

export function validateGrid(rows: string[]): ValidateResult {
  const height = rows.length;
  const width = Math.max(0, ...rows.map((r) => r.length));
  const errors: ValidateIssue[] = [];
  const warnings: ValidateIssue[] = [];

  const at = (x: number, y: number): string =>
    y >= 0 && y < rows.length ? (rows[y][x] ?? '.') : '.';

  const err = (msg: string, x?: number, y?: number) => errors.push({ msg, x, y, level: 'error' });
  const warn = (msg: string, x?: number, y?: number) => warnings.push({ msg, x, y, level: 'warning' });

  const solidIn = (r: Rect): boolean => {
    const x0 = Math.floor(r.x / TILE);
    const y0 = Math.floor(r.y / TILE);
    const x1 = Math.floor((r.x + r.w - 0.01) / TILE);
    const y1 = Math.floor((r.y + r.h - 0.01) / TILE);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (isSolid(at(x, y))) return true;
    return false;
  };

  const footingWithin = (x: number, y: number, depth = 3): boolean => {
    for (let d = 1; d <= depth; d++) if (isFooting(at(x, y + d))) return true;
    return false;
  };

  /** 终点触发框是否有可站立的位置（触发框高 30px，允许 E 比地面高 2 格） */
  const exitTriggerReachable = (x: number, y: number): boolean => {
    const trigger = exitTriggerRect(x, y);
    for (let ty = y - 2; ty <= y + 3; ty++) {
      for (let tx = x - 2; tx <= x + 2; tx++) {
        if (!footingWithin(tx, ty, 1)) continue;
        if (!rectsOverlap(standBodyRect(tx, ty), trigger)) continue;
        if (!solidIn(standBodyRect(tx, ty))) return true;
      }
    }
    return false;
  };

  let spawns = 0;
  let exits = 0;
  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const c = row[x];

      if (c === TILE_SPAWN) {
        spawns++;
        if (!footingWithin(x, y)) err(`S(${x},${y}) 下方 3 格无落脚`, x, y);
        if (solidIn(standBodyRect(x, y))) err(`S(${x},${y}) 身体嵌在实心方块里`, x, y);
        if (isMoving(at(x, y + 1))) warn(`S(${x},${y}) 站在移动平台上，出生点不稳定`, x, y);
      }

      if (c === TILE_EXIT) {
        exits++;
        if (!footingWithin(x, y)) err(`E(${x},${y}) 下方 3 格无落脚`, x, y);
        if (solidIn(standBodyRect(x, y))) err(`E(${x},${y}) 身体嵌在实心方块里`, x, y);
        if (isMoving(at(x, y + 1))) err(`E(${x},${y}) 站在移动平台上，终点不稳定`, x, y);
        if (!exitTriggerReachable(x, y)) err(`E(${x},${y}) 触发框内没有可站立位置（悬空过高）`, x, y);
      }

      if (c === TILE_CHECKPOINT) {
        if (!footingWithin(x, y)) err(`C(${x},${y}) 下方 3 格无落脚`, x, y);
        if (solidIn(standBodyRect(x, y))) err(`C(${x},${y}) 身体嵌在实心方块里`, x, y);
        if (isMoving(at(x, y + 1))) warn(`C(${x},${y}) 站在移动平台上，复活点会漂移`, x, y);
      }

      if (c === TILE_BOUNCE) {
        const below = at(x, y + 1);
        if (!isStaticSupport(below) && !isDynamicSupport(below)) {
          warn(`B(${x},${y}) 下方不是实心/单向平台（弹跳板悬空）`, x, y);
        }
      }

      if (c === TILE_SPIKE) {
        const below = at(x, y + 1);
        // 尖刺可以贴在单向平台/移动平台上，也可以悬空（伤害框独立），悬空只提示
        if (!isStaticSupport(below) && !isDynamicSupport(below)) {
          warn(`^(${x},${y}) 悬空放置（可玩，但视觉上无支撑）`, x, y);
        }
      }
    }
  }

  if (spawns !== 1) err(`出生点数量=${spawns}，必须恰好 1 个`);
  if (exits < 1) err('缺少终点 E');

  const issues = [...errors, ...warnings];
  return {
    ok: errors.length === 0,
    issues,
    errors,
    warnings,
    width,
    height,
    spawns,
    exits,
  };
}
