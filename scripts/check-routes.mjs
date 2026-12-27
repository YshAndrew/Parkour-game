#!/usr/bin/env node
/**
 * 路线可达集回归夹具（RouteGraph）
 * ================================
 * 覆盖：平地、坑宽 6/7/9/11、上台阶 3/4、低重力、悬空终点、单向平台上的尖刺。
 * 断言的是“算法应给出的集合”，不是 bot 行为。
 *
 * 用法：node scripts/check-routes.mjs
 */
import { buildRouteGraph } from '../src/core/route-graph.ts';
import { validateGrid } from '../src/core/validate.ts';
import { DEFAULT_ENV } from '../src/core/physics-env.ts';

let failed = 0;

function ok(name, cond, detail = '') {
  console.log(`${cond ? '✓' : '✗'} ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}

function blank(W, H) {
  return Array.from({ length: H }, () => Array(W).fill('.'));
}
function rows(g) {
  return g.map((r) => r.join(''));
}

function flat(W = 40, H = 18) {
  const g = blank(W, H);
  for (let x = 0; x < W; x++) g[13][x] = '#';
  g[12][1] = 'S';
  g[12][W - 2] = 'E';
  return rows(g);
}

function gap(width) {
  const W = 40;
  const g = blank(W, 18);
  for (let x = 0; x < W; x++) g[13][x] = '#';
  for (let x = 14; x < 14 + width; x++) g[13][x] = '.';
  g[12][1] = 'S';
  g[12][W - 2] = 'E';
  return rows(g);
}

function stepUp(up) {
  const W = 40;
  const H = 20;
  const g = blank(W, H);
  for (let x = 0; x < 20; x++) g[15][x] = '#';
  for (let x = 20; x < W; x++) g[15 - up][x] = '#';
  g[14][1] = 'S';
  g[14 - up][W - 2] = 'E';
  return rows(g);
}

function floatingExit() {
  const g = blank(40, 18);
  for (let x = 0; x < 40; x++) g[13][x] = '#';
  g[12][1] = 'S';
  g[9][38] = 'E';
  return rows(g);
}

// ---------- 路线集 ----------
{
  const r = buildRouteGraph(flat());
  ok('平地：终点可达', r.stats.eReachable);
  ok('平地：存在路线格', r.stats.viableTiles > 0, `${r.stats.viableTiles}`);
}

for (const w of [6, 7, 9]) {
  const r = buildRouteGraph(gap(w));
  ok(`坑宽 ${w}：可过`, r.stats.eReachable && r.stats.viableTiles > 0);
}
{
  const r = buildRouteGraph(gap(11));
  ok('坑宽 11：不可过（保守拒绝）', !r.stats.eReachable);
}

for (const up of [3, 4]) {
  const r = buildRouteGraph(stepUp(up));
  ok(`上台阶 ${up}：${up <= 3 ? '可过' : '不可过'}`, up <= 3 ? r.stats.eReachable : !r.stats.eReachable);
}

{
  const r = buildRouteGraph(stepUp(4), { ...DEFAULT_ENV, gravityY: 800 });
  ok('低重力：上台阶 4 变为可过', r.stats.eReachable);
}

{
  const r = buildRouteGraph(floatingExit());
  ok('终点悬空 3 格：反向无种子', !r.stats.eReachable && r.stats.exitSeeds === 0);
}

// ---------- 校验器误判 ----------
{
  const g = blank(20, 18);
  for (let x = 0; x < 20; x++) g[13][x] = '=';
  g[12][1] = 'S';
  g[12][18] = 'E';
  g[12][9] = '^';
  g[12][5] = 'B';
  const r = validateGrid(rows(g));
  ok('尖刺/弹跳板放在单向平台上：不再误报', r.ok, r.errors.map((e) => e.msg).join('; '));
}

// ---------- 生成图抽样 ----------
{
  const r = buildRouteGraph(flat(240, 32), DEFAULT_ENV);
  ok('240×32 平地：路线计算不崩', r.stats.eReachable && r.stats.viableTiles > 0);
}

console.log(failed === 0 ? '\n✓ 路线夹具全部通过' : `\n✗ ${failed} 项失败`);
process.exit(failed ? 1 : 0);
