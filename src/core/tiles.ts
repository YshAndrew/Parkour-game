/**
 * 瓦片语义契约 —— 校验器 / 仿真 / 路线图 / LevelWorld 共用同一份口径。
 *
 * 之前 validate、simulate、LevelWorld 各写一套「什么算落脚、什么算危险」，
 * 结果出现「尖刺放在单向平台上被误报」「S 嵌墙不报」等误判。这里统一收口。
 */

import { PLAYER, TILE } from './config.ts';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const TILE_SOLID = '#';
export const TILE_ONEWAY = '=';
export const TILE_BOUNCE = 'B';
export const TILE_MOVER_H = 'M';
export const TILE_MOVER_V = 'm';
export const TILE_SPIKE = '^';
export const TILE_LAVA = '~';
export const TILE_SPAWN = 'S';
export const TILE_EXIT = 'E';
export const TILE_CHECKPOINT = 'C';

export function isSolid(c: string): boolean {
  return c === TILE_SOLID;
}

export function isOneWay(c: string): boolean {
  return c === TILE_ONEWAY;
}

/** 静态可站立面（不会移动） */
export function isStaticSupport(c: string): boolean {
  return c === TILE_SOLID || c === TILE_ONEWAY;
}

/** 动态可站立面（仿真/路线图里需要额外处理时机） */
export function isDynamicSupport(c: string): boolean {
  return c === TILE_BOUNCE || c === TILE_MOVER_H || c === TILE_MOVER_V;
}

/** 所有可提供落脚的面（与旧 validate 的 FOOTING 一致，用于 S/E/C 落脚检查） */
export function isFooting(c: string): boolean {
  return isStaticSupport(c) || isDynamicSupport(c);
}

export function isHazard(c: string): boolean {
  return c === TILE_SPIKE || c === TILE_LAVA;
}

export function isMoving(c: string): boolean {
  return c === TILE_MOVER_H || c === TILE_MOVER_V;
}

/**
 * 危险格的伤害判定框（相对格子左上角，px）。
 * 与 LevelWorld.checkHazards / simulate.hazardAt 完全一致：
 *  - 尖刺只取下方 8px（上方 8px 是装饰）
 *  - 岩浆只取下方 12px
 */
export function hazardHitbox(c: string): Rect | null {
  if (c === TILE_SPIKE) return { x: 2, y: 8, w: TILE - 4, h: TILE - 8 };
  if (c === TILE_LAVA) return { x: 0, y: 4, w: TILE, h: TILE - 4 };
  return null;
}

/** 终点传送门的触发框（与 LevelWorld.exitRects 一致：中心上方 20px，12×30） */
export function exitTriggerRect(tileX: number, tileY: number): Rect {
  return {
    x: tileX * TILE + TILE / 2 - 6,
    y: tileY * TILE + TILE / 2 - 20,
    w: 12,
    h: 30,
  };
}

/** 角色站在 (tileX,tileY) 这一格底面时的身体 AABB */
export function standBodyRect(tileX: number, tileY: number): Rect {
  return {
    x: tileX * TILE + TILE / 2 - PLAYER.width / 2,
    y: (tileY + 1) * TILE - PLAYER.height,
    w: PLAYER.width,
    h: PLAYER.height,
  };
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/**
 * 以「脚底中心」为参考点时，危险格的死亡区（Minkowski 膨胀）。
 * 角色身体从脚底向上 18px、左右各 5px，因此：
 *   x ∈ [hx0 - 5, hx1 + 5]
 *   y ∈ [hy0, hy1 + 18]
 * 参考点进入该矩形 = 身体与伤害框相交 = 必死。
 */
export function deathRegionForFeet(tileX: number, tileY: number, c: string): Rect | null {
  const hb = hazardHitbox(c);
  if (!hb) return null;
  return {
    x: tileX * TILE + hb.x - PLAYER.width / 2,
    y: tileY * TILE + hb.y,
    w: hb.w + PLAYER.width,
    h: hb.h + PLAYER.height,
  };
}

/** 身体 AABB 是否与某格的危险框相交 */
export function bodyHitsHazard(body: Rect, tileX: number, tileY: number, c: string): boolean {
  const hb = hazardHitbox(c);
  if (!hb) return false;
  return rectsOverlap(body, {
    x: tileX * TILE + hb.x,
    y: tileY * TILE + hb.y,
    w: hb.w,
    h: hb.h,
  });
}
