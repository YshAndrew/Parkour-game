/**
 * 地图结构校验 —— 纯逻辑、无 Phaser/Node 依赖。
 * 编辑器实时校验、CLI（scripts/validate-maps.mjs）与自动生成器共用同一份规则。
 *
 * 三态结果：
 *  - errors   硬错误，地图不可发布（缺 S/E、出生点嵌墙、终点嵌墙…）
 *  - warnings 可疑但合法（尖刺悬空、终点只能擦边触发…），只提示不阻断
 *  - ok       = errors.length === 0
 * `issues` 保留为 errors + warnings 的合并视图，兼容旧脚本。
 *
 * 语义统一走 tiles.ts，避免「单向平台上的尖刺被误报」「弹跳板被当墙」这类历史误判。
 */

import {
  exitTriggerRect,
  footingDepthBelow,
  isHazard,
  isSolid,
  standBodyRect,
  type Rect,
} from './tiles.ts';

export interface ValidateIssue {
  msg: string;
  x?: number;
  y?: number;
}

export interface ValidateResult {
  ok: boolean;
  errors: ValidateIssue[];
  warnings: ValidateIssue[];
  /** errors + warnings（旧接口兼容） */
  issues: ValidateIssue[];
  width: number;
  height: number;
  spawns: number;
  exits: number;
}

/** 校验逐行字符串网格（每行可不等长，越界视为空气） */
export function validateGrid(rows: string[]): ValidateResult {
  const height = rows.length;
  const width = Math.max(0, ...rows.map((r) => r.length));
  const errors: ValidateIssue[] = [];
  const warnings: ValidateIssue[] = [];

  const at = (x: number, y: number): string =>
    y >= 0 && y < rows.length ? (rows[y][x] ?? '.') : '.';

  /** 矩形覆盖到的格子里是否有实心 */
  const rectHitsSolid = (r: Rect): boolean => {
    const x0 = Math.floor(r.x / 16);
    const y0 = Math.floor(r.y / 16);
    const x1 = Math.floor((r.x + r.w - 0.01) / 16);
    const y1 = Math.floor((r.y + r.h - 0.01) / 16);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (isSolid(at(x, y))) return true;
    return false;
  };

  const rectHitsHazard = (r: Rect): boolean => {
    const x0 = Math.floor(r.x / 16);
    const y0 = Math.floor(r.y / 16);
    const x1 = Math.floor((r.x + r.w - 0.01) / 16);
    const y1 = Math.floor((r.y + r.h - 0.01) / 16);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (isHazard(at(x, y))) return true;
    return false;
  };

  let spawns = 0;
  let exits = 0;
  let exitHasStandable = false;
  const exitRects: Rect[] = [];

  for (let y = 0; y < height; y++) {
    const row = rows[y];
    for (let x = 0; x < row.length; x++) {
      const c = row[x];

      if (c === 'S' || c === 'C') {
        if (c === 'S') spawns++;
        const body = standBodyRect(x, y);
        if (rectHitsSolid(body)) {
          errors.push({ msg: `${c}(${x},${y}) 嵌在实心里`, x, y });
        } else if (footingDepthBelow(at, x, y, 3) < 0) {
          if (c === 'S') errors.push({ msg: `S(${x},${y}) 下方 3 格无落脚`, x, y });
          else warnings.push({ msg: `C(${x},${y}) 下方 3 格无落脚（可能只能空中擦过）`, x, y });
        }
        if (c === 'S' && rectHitsHazard(body)) {
          errors.push({ msg: `S(${x},${y}) 出生即碰危险格`, x, y });
        }
      }

      if (c === 'E') {
        exits++;
        const trig = exitTriggerRect(x, y);
        exitRects.push(trig);
        // 终点格自身与头顶都不能是实心（触发框贴住脚下平台是正常的，不能算嵌墙）
        if (isSolid(at(x, y)) || isSolid(at(x, y - 1))) {
          errors.push({ msg: `E(${x},${y}) 被实心挡住`, x, y });
        }
        // 触发框内只要有一格“可站立”，就认为终点有落点
        const x0 = Math.floor(trig.x / 16);
        const x1 = Math.floor((trig.x + trig.w - 0.01) / 16);
        const y0 = Math.floor(trig.y / 16);
        const y1 = Math.floor((trig.y + trig.h - 0.01) / 16);
        for (let ty = y0; ty <= y1 && !exitHasStandable; ty++) {
          for (let tx = x0; tx <= x1; tx++) {
            const t = at(tx, ty);
            if (isSolid(t) || isHazard(t)) continue;
            if (isSolid(at(tx, ty - 1))) continue;
            if (footingDepthBelow(at, tx, ty, 3) >= 0) {
              exitHasStandable = true;
              break;
            }
          }
        }
      }

      // 危险 / 弹跳板的“坐实”检查：允许坐在单向平台（=）上，这是合法设计
      if (c === '^' || c === '~' || c === 'B') {
        const under = at(x, y + 1);
        const supported = isSolid(under) || (c !== '~' && under === '=') || (c === '^' && under === '~');
        if (!supported) {
          warnings.push({ msg: `${c}(${x},${y}) 下方不是实心/岩浆/单向平台`, x, y });
        }
      }
    }
  }

  if (spawns !== 1) errors.push({ msg: `出生点数量=${spawns}，必须恰好 1 个` });
  if (exits < 1) errors.push({ msg: '缺少终点 E' });
  else if (!exitHasStandable) {
    warnings.push({ msg: 'E 的触发框内没有可站立位置（只能高速擦边触发）' });
  }

  // 终点触发框内有危险格 → 提示（可能是有意的险境终点）
  for (const r of exitRects) {
    if (rectHitsHazard(r)) warnings.push({ msg: 'E 触发框与危险格重叠' });
  }

  const issues = [...errors, ...warnings];
  return { ok: errors.length === 0, errors, warnings, issues, width, height, spawns, exits };
}
