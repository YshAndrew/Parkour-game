/**
 * physics-engine 接入回归（Node 直接跑 TS，无浏览器）：
 *   node scripts/check-physics.mjs
 * 验证：重力落地、跑速、跳跃高度、单向平台落脚/下穿、冲刺 —— 与旧引擎手感一致。
 * 全部推理都走真实 physics-engine（Matter）世界，不是 mock。
 */
import assert from 'node:assert/strict';
import { GridPhysics } from '../src/core/grid-physics.ts';
import { Platformer } from '../src/core/physics-player.ts';

const DT = 1000 / 60;
const NONE = { left: false, right: false, up: false, jumpHeld: false, jumpPressed: false, dashPressed: false, down: false };

function make(rows) {
  const H = rows.length;
  const W = Math.max(...rows.map((r) => r.length));
  const at = (x, y) => (y >= 0 && y < H ? (rows[y][x] ?? '.') : '.');
  return new GridPhysics(W, H, (x, y) => at(x, y) === '#', (x, y) => at(x, y) === '=');
}

// ---- 1) 落地 / 跑速 ----
{
  const rows = [
    '....................', '....................', '....................', '....................',
    '....................', '....................', '....................', 'S...................',
    '####################', '####################',
  ];
  const gp = make(rows);
  const p = new Platformer(gp, 24, 119);
  p.respawn(24, 119);
  for (let i = 0; i < 30; i++) p.step(NONE, DT);
  assert.equal(p.body.onGround, true, '落地后 onGround 应为 true');
  assert.ok(Math.abs(p.body.y - 110.05) < 0.5, `落地 y 应贴地，实际 ${p.body.y}`);
  for (let i = 0; i < 30; i++) p.step({ ...NONE, right: true }, DT);
  assert.ok(Math.abs(p.body.vx - 210) < 0.01, `满跑速应 210，实际 ${p.body.vx}`);
  assert.ok(p.body.x > 70, '向右跑应明显位移');
  console.log('✓ 落地 / 跑速 OK');
}

// ---- 2) 跳跃高度（旧引擎 45.88px，新引擎 45.5px） ----
{
  const rows = [
    '....................', '....................', '....................', '....................',
    '....................', '....................', '....................', 'S...................',
    '####################', '####################',
  ];
  const gp = make(rows);
  const p = new Platformer(gp, 24, 119);
  p.respawn(24, 119);
  for (let i = 0; i < 30; i++) p.step(NONE, DT);
  const groundTop = p.body.y;
  p.step({ ...NONE, jumpPressed: true, jumpHeld: true }, DT);
  let minY = p.body.y;
  for (let i = 0; i < 60; i++) { p.step({ ...NONE, jumpHeld: true }, DT); minY = Math.min(minY, p.body.y); }
  const h = groundTop - minY;
  assert.ok(h > 44 && h < 47, `单跳高度应在 44~47px，实际 ${h.toFixed(2)}`);
  console.log(`✓ 跳跃高度 OK (${h.toFixed(2)}px)`);
}

// ---- 3) 单向平台：从下跳穿、脚落其上、↓+跳 下穿 ----
{
  const rows = [
    '....................', '....................', '....................', '....................',
    '....................', '....................', '......====..........', 'S...................',
    '####################', '####################',
  ];
  const gp = make(rows);
  const p = new Platformer(gp, 120, 119);
  p.respawn(120, 119);
  for (let i = 0; i < 10; i++) p.step(NONE, DT);
  p.step({ ...NONE, jumpPressed: true, jumpHeld: true }, DT);
  let landedOnOneWay = false;
  for (let i = 0; i < 70; i++) {
    p.step({ ...NONE, jumpHeld: true }, DT);
    if (p.body.onGround && i > 3) { landedOnOneWay = true; break; }
  }
  assert.equal(landedOnOneWay, true, '应能跳上单向平台');
  assert.ok(Math.abs(p.body.y - 78) < 0.5, `应站在单向平台顶面 y≈78，实际 ${p.body.y}`);
  for (let i = 0; i < 10; i++) p.step(NONE, DT);
  p.step({ ...NONE, down: true, jumpPressed: true, jumpHeld: true }, DT);
  for (let i = 0; i < 60; i++) { p.step({ ...NONE, jumpHeld: true }, DT); if (p.body.onGround) break; }
  assert.ok(Math.abs(p.body.y - 110.05) < 0.5, `↓+跳 应下穿回地面，实际 ${p.body.y}`);
  console.log('✓ 单向平台落脚 / 下穿 OK');
}

// ---- 4) 冲刺（水平冲刺应比跑步快） ----
{
  const rows = [
    '....................', '....................', '....................', '....................',
    '....................', '....................', '....................', 'S...................',
    '####################', '####################',
  ];
  const gp = make(rows);
  const p = new Platformer(gp, 24, 119);
  p.respawn(24, 119);
  for (let i = 0; i < 20; i++) p.step(NONE, DT);
  const x0 = p.body.x;
  p.step({ ...NONE, right: true, dashPressed: true }, DT);
  let maxSpeed = 0;
  for (let i = 0; i < 8; i++) { p.step({ ...NONE, right: true }, DT); maxSpeed = Math.max(maxSpeed, p.body.vx); }
  assert.ok(maxSpeed > 300, `冲刺速度应明显高于跑速，实际 ${maxSpeed}`);
  assert.ok(p.body.x - x0 > 30, '冲刺应有明显位移');
  console.log(`✓ 冲刺 OK (峰值 vx=${maxSpeed.toFixed(0)})`);
}

console.log('\n✓ physics-engine 接入回归全部通过');
