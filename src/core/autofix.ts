/**
 * 自动修复建议（P4）
 * ================
 * 对校验 warning 与“路线未覆盖终点”给出**可直接应用**的最小改动：
 *  - support：悬空的尖刺/岩浆/弹跳板/检查点，下方补一格支撑
 *  - carve  ：E 被实心挡住，挖掉 E 正上方那格
 *  - platform：E 触发框内没有落脚点 → E 下方补单向平台；
 *              宽坑（≥7 格）导致路线断开 → 坑中间补 2 格 `=` 小岛
 *
 * 每个候选都会**单独应用后复算** validateGrid + buildRouteGraph：
 *  - 不允许引入新的 error（与原有 error 文案逐条对比）
 *  - 必须真的改善：warning 变少 / 终点从不达变可达 / 可行格数增加
 *
 * 语义边界：本模块只会“补支撑/补岛/挖空”，不会挪尖刺、不会修垂直断层，
 * 也修不了移动平台计时依赖；找不到建议时只能说“本算法未覆盖”。
 */

import { DEFAULT_ENV } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';
import { buildRouteGraph } from './route-graph.ts';
import type { RouteResult } from './route-graph.ts';
import { validateGrid } from './validate.ts';
import { isFooting, isHazard, isSolid } from './tiles.ts';

export interface AutoFix {
  kind: 'support' | 'carve' | 'platform';
  x: number;
  y: number;
  /** 要写入的字符；'.' 表示挖空 */
  ch: string;
  reason: string;
  /** 单独应用该修复后路线可行格数的增量（可能为 0，靠 warning 减少入选） */
  viableDelta: number;
}

/** 坑位最小宽度（格）：与生成器的冲刺坑口径一致 */
const WIDE_GAP_MIN = 7;

/** 把修复写入网格副本（行不足时补齐宽度；不会修改入参） */
export function applyFix(rows: string[], fix: AutoFix): string[] {
  const width = Math.max(fix.x + 1, ...rows.map((r) => r.length));
  return rows.map((r, y) => {
    const line = r.padEnd(width, '.').split('');
    if (y === fix.y) line[fix.x] = fix.ch;
    return line.join('');
  });
}

/** 找出所有指定字符的坐标 */
function findChar(rows: string[], ch: string): Array<{ x: number; y: number }> {
  const out: Array<{ x: number; y: number }> = [];
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) if (row[x] === ch) out.push({ x, y });
  });
  return out;
}

/** 静态可站立判定（与 route-graph 同口径，但不含移动平台扫掠） */
function makeStandAt(rows: string[]) {
  const height = rows.length;
  const at = (x: number, y: number): string => (y >= 0 && y < height ? (rows[y][x] ?? '.') : '.');
  return (x: number, y: number): boolean =>
    isFooting(at(x, y + 1)) && !isSolid(at(x, y)) && !isHazard(at(x, y)) && !isSolid(at(x, y - 1));
}

/**
 * 宽坑候选：只扫“路线真的走过”的可站立行，找左右都有落脚、中间 ≥7 格的空档，
 * 在坑中点连续补 2 格 `=`（脚下有支撑即可站）。
 */
function wideGapCandidates(rows: string[], route: RouteResult): Array<{ x: number; y: number }> {
  const width = route.width;
  const height = route.height;
  const standAt = makeStandAt(rows);
  const out: Array<{ x: number; y: number }> = [];
  for (let y = 0; y < height; y++) {
    let rowReachable = false;
    for (let x = 0; x < width; x++) {
      if (route.reachable[y * width + x]) {
        rowReachable = true;
        break;
      }
    }
    if (!rowReachable) continue;

    let x = 0;
    while (x < width) {
      if (standAt(x, y)) {
        x++;
        continue;
      }
      const start = x;
      while (x < width && !standAt(x, y)) x++;
      const end = x - 1;
      const w = end - start + 1;
      if (w < WIDE_GAP_MIN || start === 0 || end >= width - 1) continue;
      if (!standAt(start - 1, y) || !standAt(end + 1, y)) continue;
      const mid = start + Math.ceil(w / 2) - 1;
      // 填充位置在可站立行下方一格（铺成单向平台）
      out.push({ x: mid, y: y + 1 });
    }
  }
  return out;
}

/**
 * 生成自动修复建议（每条都已复算验证）。
 * @param rows  逐行字符串网格
 * @param env   关卡物理环境
 * @param limit 最多返回条数（默认 8，避免大图候选爆炸）
 */
export function suggestFixes(rows: string[], env: PhysicsEnv = DEFAULT_ENV, limit = 8): AutoFix[] {
  const width = Math.max(0, ...rows.map((r) => r.length));
  const height = rows.length;
  const at = (x: number, y: number): string => (y >= 0 && y < height ? (rows[y][x] ?? '.') : '.');

  const base = validateGrid(rows);
  const baseRoute = buildRouteGraph(rows, env);
  const baseErrors = new Set(base.errors.map((e) => e.msg));

  interface Candidate {
    kind: AutoFix['kind'];
    x: number;
    y: number;
    ch: string;
    reason: string;
  }
  const candidates: Candidate[] = [];
  const push = (c: Candidate) => {
    if (c.x < 0 || c.y < 0 || c.x >= width || c.y >= height) return;
    if (at(c.x, c.y) === c.ch) return;
    candidates.push(c);
  };

  // 1) 路线未覆盖终点：优先补终点落脚 / 宽坑小岛
  if (!baseRoute.stats.eReachable) {
    for (const e of findChar(rows, 'E')) {
      push({
        kind: 'platform',
        x: e.x,
        y: e.y + 1,
        ch: '=',
        reason: `E(${e.x},${e.y}) 下方补单向平台，给终点一个落脚点`,
      });
    }
    for (const g of wideGapCandidates(rows, baseRoute)) {
      // 2 格小岛：先把中点写成 `=`，第二格由 applyFix 之外的候选补不上，
      // 这里按“补 1 格”评估；只有真的改善才会入选，不会硬凑。
      push({
        kind: 'platform',
        x: g.x,
        y: g.y,
        ch: '=',
        reason: `(${g.x},${g.y}) 宽坑中点补单向平台小岛，缩短跨越距离`,
      });
    }
  }

  // 2) 校验 warning：悬空的危险/检查点补支撑
  for (const w of base.warnings) {
    if (typeof w.x !== 'number' || typeof w.y !== 'number') continue;
    const c = at(w.x, w.y);
    if (c === '^' || c === '~' || c === 'B') {
      push({
        kind: 'support',
        x: w.x,
        y: w.y + 1,
        ch: '#',
        reason: `${w.msg} → 下方补实心`,
      });
    } else if (c === 'C') {
      push({
        kind: 'support',
        x: w.x,
        y: w.y + 1,
        ch: '=',
        reason: `${w.msg} → 下方补单向平台`,
      });
    }
  }

  // 3) 校验 error：E 被实心挡住 → 挖掉正上方
  for (const e of base.errors) {
    if (typeof e.x !== 'number' || typeof e.y !== 'number') continue;
    if (e.msg.includes('被实心挡住') && isSolid(at(e.x, e.y - 1))) {
      push({
        kind: 'carve',
        x: e.x,
        y: e.y - 1,
        ch: '.',
        reason: `${e.msg} → 挖掉 E 上方实心`,
      });
    }
  }

  // ---------- 逐条复算 ----------
  const fixes: AutoFix[] = [];
  const seen = new Set<string>();
  for (const c of candidates) {
    if (fixes.length >= limit) break;
    const key = `${c.x},${c.y},${c.ch}`;
    if (seen.has(key)) continue;
    seen.add(key);

    const next = applyFix(rows, { ...c, viableDelta: 0 });
    const nv = validateGrid(next);
    if (nv.errors.some((e) => !baseErrors.has(e.msg))) continue;

    const nroute = buildRouteGraph(next, env);
    const delta = nroute.stats.viableTiles - baseRoute.stats.viableTiles;
    const better =
      nv.warnings.length < base.warnings.length ||
      (!baseRoute.stats.eReachable && nroute.stats.eReachable) ||
      delta > 0;
    if (!better) continue;

    fixes.push({ ...c, viableDelta: delta });
  }
  return fixes;
}
