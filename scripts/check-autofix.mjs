#!/usr/bin/env node
/** 自动修复回归夹具：node scripts/check-autofix.mjs */
import { suggestFixes, applyFix } from '../src/core/autofix.ts';
import { validateGrid } from '../src/core/validate.ts';
import { buildRouteGraph } from '../src/core/route-graph.ts';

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

// 1) 干净的平地：不应给出任何修复
{
  const r = flat();
  const fixes = suggestFixes(r);
  ok('干净平地：无建议', fixes.length === 0, `${fixes.length} 条`);
}

// 2) 悬空尖刺：下方补实心，warning 消失且不引入新 error
{
  const g = blank(40, 18);
  for (let x = 0; x < 40; x++) g[13][x] = '#';
  g[12][1] = 'S';
  g[12][38] = 'E';
  g[9][20] = '^';
  const r = rows(g);
  const before = validateGrid(r);
  ok('悬空尖刺：原本有 warning', before.warnings.length > 0 && before.ok);
  const fixes = suggestFixes(r);
  const f = fixes.find((x) => x.kind === 'support' && x.x === 20 && x.y === 10);
  ok('悬空尖刺：给出下方补实心', !!f, f ? f.reason : fixes.map((x) => x.reason).join('; '));
  if (f) {
    const after = validateGrid(applyFix(r, f));
    ok('悬空尖刺：应用后 warning 归零且无 error', after.warnings.length === 0 && after.ok);
  }
}

// 3) 终点悬空 3 格：补落脚后路线可达
{
  const g = blank(40, 18);
  for (let x = 0; x < 40; x++) g[13][x] = '#';
  g[12][1] = 'S';
  g[9][38] = 'E';
  const r = rows(g);
  ok('终点悬空：原本路线不可达', !buildRouteGraph(r).stats.eReachable);
  const fixes = suggestFixes(r);
  const f = fixes.find((x) => x.kind === 'platform' && x.x === 38 && x.y === 10);
  ok('终点悬空：给出下方补单向平台', !!f);
  if (f) {
    const after = applyFix(r, f);
    ok('终点悬空：应用后路线可达且结构合法', buildRouteGraph(after).stats.eReachable && validateGrid(after).ok);
  }
}

// 4) 13 格宽坑：补小岛后路线可达
{
  const r = gap(13);
  ok('宽坑 13：原本路线不可达', !buildRouteGraph(r).stats.eReachable);
  const fixes = suggestFixes(r);
  const f = fixes.find((x) => x.kind === 'platform');
  ok('宽坑 13：给出坑中补岛', !!f, f ? `${f.x},${f.y}` : '无');
  if (f) {
    const after = applyFix(r, f);
    ok('宽坑 13：应用后路线可达', buildRouteGraph(after).stats.eReachable);
  }
}

// 5) E 被实心挡住：挖空后 error 消失
{
  const g = blank(40, 18);
  for (let x = 0; x < 40; x++) g[13][x] = '#';
  g[12][1] = 'S';
  g[12][38] = 'E';
  g[11][38] = '#';
  const r = rows(g);
  ok('E 被挡住：原本是 error', validateGrid(r).errors.length > 0);
  const fixes = suggestFixes(r);
  const f = fixes.find((x) => x.kind === 'carve' && x.x === 38 && x.y === 11);
  ok('E 被挡住：给出挖空正上方', !!f, fixes.map((x) => x.reason).join('; '));
  if (f) {
    const after = applyFix(r, f);
    ok('E 被挡住：应用后结构通过', validateGrid(after).ok && validateGrid(after).errors.length === 0);
  }
}

// 6) 所有建议都不得引入新 error（批量检查）
{
  const g = blank(40, 18);
  for (let x = 0; x < 40; x++) g[13][x] = '#';
  g[12][1] = 'S';
  g[12][38] = 'E';
  g[9][20] = '^';
  g[8][28] = '~';
  g[10][6] = 'B';
  const r = rows(g);
  const base = validateGrid(r);
  const baseErrors = new Set(base.errors.map((e) => e.msg));
  const fixes = suggestFixes(r);
  let bad = 0;
  for (const f of fixes) {
    const nv = validateGrid(applyFix(r, f));
    if (nv.errors.some((e) => !baseErrors.has(e.msg))) bad++;
  }
  ok('批量：每条建议都不引入新 error', fixes.length >= 3 && bad === 0, `建议 ${fixes.length} 条，新增 error ${bad}`);
}

console.log(failed === 0 ? '\n✓ 自动修复夹具全部通过' : `\n✗ ${failed} 项失败`);
process.exit(failed ? 1 : 0);
