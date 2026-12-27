#!/usr/bin/env node
/** 路线可达集回归夹具：node scripts/check-routes.mjs */
import { buildRouteGraph, mainRoute } from '../src/core/route-graph.ts';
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
  const g = blank(40, 18);
  for (let x = 0; x < 40; x++) g[13][x] = '#';
  for (let x = 14; x < 14 + width; x++) g[13][x] = '.';
  g[12][1] = 'S';
  g[12][38] = 'E';
  return rows(g);
}
function stepUp(up) {
  const g = blank(40, 20);
  for (let x = 0; x < 20; x++) g[15][x] = '#';
  for (let x = 20; x < 40; x++) g[15 - up][x] = '#';
  g[14][1] = 'S';
  g[14 - up][38] = 'E';
  return rows(g);
}
function floatingExit() {
  const g = blank(40, 18);
  for (let x = 0; x < 40; x++) g[13][x] = '#';
  g[12][1] = 'S';
  g[9][38] = 'E';
  return rows(g);
}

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
{
  const r = buildRouteGraph(flat(240, 32), DEFAULT_ENV);
  ok('240×32 平地：路线计算不崩', r.stats.eReachable && r.stats.viableTiles > 0);
}
{
  // 移动平台电梯：左侧地面 row19、右侧平台 row12，中间 10 格深坑只有一根垂直平台 m
  const g = blank(40, 24);
  for (let x = 0; x < 14; x++) for (let y = 19; y < 24; y++) g[y][x] = '#';
  for (let x = 24; x < 40; x++) g[12][x] = '#';
  g[17][20] = 'm';
  g[17][21] = 'm';
  g[18][1] = 'S';
  g[11][38] = 'E';
  const noMover = rows(g).map((r, y) => (y === 17 ? r.replace(/m/g, '.') : r));
  ok('移动平台：拆掉平台后不可过（对照组）', !buildRouteGraph(noMover).stats.eReachable);
  const r = buildRouteGraph(rows(g));
  ok('移动平台：垂直升降可上到右侧平台', r.stats.eReachable && r.stats.needsTiming);
}
{
  // 加速带：11 格坑，只有踩加速带才能过
  const g = blank(44, 18);
  for (let x = 0; x < 44; x++) g[13][x] = '#';
  for (let x = 20; x < 31; x++) g[13][x] = '.';
  for (let x = 18; x < 20; x++) g[12][x] = '>';
  g[12][1] = 'S';
  g[12][42] = 'E';
  const noBoost = rows(g).map((r, y) => (y === 12 ? r.replace(/>/g, '.') : r));
  ok('加速带：去掉后 11 格坑不可过（对照组）', !buildRouteGraph(noBoost).stats.eReachable);
  ok('加速带：踩带后可通过 11 格坑', buildRouteGraph(rows(g)).stats.eReachable);
}

{
  // 代表路线：平地应给出从 S 到 E 的完整瓦片序列，且每格都在 viable 里
  const r = buildRouteGraph(flat());
  const path = mainRoute(r);
  const first = path[0];
  const last = path[path.length - 1];
  ok(
    '代表路线：起点贴近 S、终点贴近 E',
    path.length >= 2 && first.y === 12 && first.x <= 2 && last.y === 12 && Math.abs(last.x - 38) <= 1,
    `${path.length} 格：${first.x},${first.y} → ${last.x},${last.y}`,
  );
  let outside = 0;
  for (const p of path) if (!r.viable[p.y * r.width + p.x]) outside++;
  ok('代表路线：所有点都在 viable 集合内', outside === 0, `${outside} 格越界`);
  // 加权最短路：平地必须一路走过去，不能用长跳“跳过”整段平台
  let jumps = 0;
  for (let i = 1; i < path.length; i++) if (r.parentKind[path[i].y * r.width + path[i].x] === 1) jumps++;
  ok('代表路线：平地全走不吃跳（贴地）', path.length >= 30 && jumps === 0, `${path.length} 格，跳跃 ${jumps} 次`);
}
{
  const r = buildRouteGraph(floatingExit());
  ok('代表路线：无路线时返回空数组', mainRoute(r).length === 0);
}
{
  const r = buildRouteGraph(gap(9));
  const path = mainRoute(r);
  let maxStep = 0;
  for (let i = 1; i < path.length; i++) maxStep = Math.max(maxStep, Math.abs(path[i].x - path[i - 1].x));
  ok('代表路线：跨坑步长不超过冲刺跳上限', path.length > 0 && maxStep <= 12, `最大步长 ${maxStep}`);
}

console.log(failed === 0 ? '\n✓ 路线夹具全部通过' : `\n✗ ${failed} 项失败`);
process.exit(failed ? 1 : 0);
