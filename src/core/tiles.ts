/**
 * 瓦片语义契约 —— 校验器 / 仿真 / 路线图 / LevelWorld 共用同一份口径。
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
export function isStaticSupport(c: string): boolean {
  return c === TILE_SOLID || c === TILE_ONEWAY;
}
export function isDynamicSupport(c: string): boolean {
  return c === TILE_BOUNCE || c === TILE_MOVER_H || c === TILE_MOVER_V;
}
export function isFooting(c: string): boolean {
  return isStaticSupport(c) || isDynamicSupport(c);
}
export function isHazard(c: string): boolean {
  return c === TILE_SPIKE || c === TILE_LAVA;
}
export function isMoving(c: string): boolean {
  return c === TILE_MOVER_H || c === TILE_MOVER_V;
}

/** 危险格伤害框（相对格子左上角）：尖刺下方 8px，岩浆下方 12px */
export function hazardHitbox(c: string): Rect | null {
  if (c === TILE_SPIKE) return { x: 2, y: 8, w: TILE - 4, h: TILE - 8 };
  if (c === TILE_LAVA) return { x: 0, y: 4, w: TILE, h: TILE - 4 };
  return null;
}

/** 终点传送门触发框（与 LevelWorld.exitRects 一致） */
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

/** 以脚底中心为参考点的死亡区：hitbox 向下扩 18px、左右各扩 5px */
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
