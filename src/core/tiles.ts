/**
 * 瓦片语义契约 —— 校验器 / 仿真 / 路线图 / 编辑器共用同一套判定。
 *
 * 历史教训：各处各写 `c === '#'` / `'='` 的白名单，导致
 *  - 单向平台上的尖刺被误报“下方不是实心”
 *  - 弹跳板 / 移动平台被当成墙或空气
 *  - 死亡判定按整格算，比真实手感宽一圈
 * 因此「能不能站、会不会死、能不能触发」全部收口到本文件。
 */

import { PLAYER, TILE } from './config.ts';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** 实心块：挡路、挡视线、可承重 */
export const isSolid = (c: string) => c === '#';

/** 单向平台：只从上方承重 */
export const isOneWay = (c: string) => c === '=';

/** 静止支撑面（含弹跳板顶面，弹跳板本身可站） */
export const isStaticSupport = (c: string) => c === '#' || c === '=' || c === 'B';

/** 移动平台（水平 / 垂直） */
export const isMoving = (c: string) => c === 'M' || c === 'm';

/** 可落脚：静止支撑 ∪ 移动平台 */
export const isFooting = (c: string) => isStaticSupport(c) || isMoving(c);

/** 致命格：尖刺 / 岩浆 */
export const isHazard = (c: string) => c === '^' || c === '~';

export const isBounce = (c: string) => c === 'B';

export const isBoost = (c: string) => c === '>' || c === '<';

/** 挡头（站立时身体高 18px，会占住头顶一格；单向平台不挡头） */
export const isHeadBlocker = isSolid;

/**
 * 危险格的真实命中盒（与 LevelWorld.checkHazards 同口径）：
 *  - 尖刺只占格子下方 8px，左右各留 2px
 *  - 岩浆只占格子下方 12px
 * 按整格判死会把手感上“擦着刺尖跳过去”的路线误杀。
 */
export function hazardHitbox(c: string, tx: number, ty: number): Rect | null {
  const x = tx * TILE;
  const y = ty * TILE;
  if (c === '^') return { x: x + 2, y: y + 8, w: TILE - 4, h: TILE - 8 };
  if (c === '~') return { x, y: y + 4, w: TILE, h: TILE - 4 };
  return null;
}

/**
 * 以脚底中心 (fx, fy) 为参考，危险格的“死亡区”：
 * 按角色体积膨胀 —— 左右各扩半身宽（5px）、向下扩全身高（18px）。
 * 用于路线图 / 校验器的快速判定，避免每格都构造角色矩形。
 */
export function feetDeathRect(c: string, tx: number, ty: number): Rect | null {
  const hb = hazardHitbox(c, tx, ty);
  if (!hb) return null;
  return {
    x: hb.x - PLAYER.width / 2,
    y: hb.y,
    w: hb.w + PLAYER.width,
    h: hb.h + PLAYER.height,
  };
}

/** 角色身体矩形（左上角坐标）是否与危险格相交 */
export function bodyHitsHazard(body: Rect, c: string, tx: number, ty: number): boolean {
  const hb = hazardHitbox(c, tx, ty);
  if (!hb) return false;
  return rectsOverlap(body, hb);
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

/** 终点触发框（12×30，中心比瓦片中心高 20px；与 LevelWorld 的 exitRects 一致） */
export function exitTriggerRect(tx: number, ty: number): Rect {
  return {
    x: tx * TILE + TILE / 2 - 6,
    y: ty * TILE + TILE / 2 - 20,
    w: 12,
    h: 30,
  };
}

/** 站在 (tx,ty) 时角色身体矩形（脚底贴该格底面） */
export function standBodyRect(tx: number, ty: number): Rect {
  return {
    x: tx * TILE + TILE / 2 - PLAYER.width / 2,
    y: (ty + 1) * TILE - PLAYER.height,
    w: PLAYER.width,
    h: PLAYER.height,
  };
}

export type TileQuery = (x: number, y: number) => string;

/** 下方 depth 格内最近的可落脚格距离；找不到返回 -1 */
export function footingDepthBelow(at: TileQuery, tx: number, ty: number, depth = 3): number {
  for (let d = 1; d <= depth; d++) {
    if (isFooting(at(tx, ty + d))) return d;
  }
  return -1;
}

/**
 * 该格能否让角色“站住”（脚底贴其底面，身体不嵌墙、不碰危险）：
 *  - 本格非实心、非危险
 *  - 头顶一格非实心（18px 身体会占到上一格）
 */
export function isStandableTile(at: TileQuery, tx: number, ty: number): boolean {
  const here = at(tx, ty);
  if (isSolid(here) || isHazard(here)) return false;
  if (isHeadBlocker(at(tx, ty - 1))) return false;
  return true;
}
