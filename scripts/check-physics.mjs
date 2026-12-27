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

// ---- 2) 跳跃高度（满跳 ≈ 3 格，松键一次性截断） ----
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
  assert.ok(h > 47 && h < 51, `满跳高度应约 3 格（47~51px），实际 ${h.toFixed(2)}`);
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

// ---- 4) 冲刺：时长 ≈140ms、位移 ≈60px（旧实现 dashTimer 双扣，只有 83ms / 35px） ----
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
  let maxSpeed = 0;
  p.step({ ...NONE, right: true, dashPressed: true }, DT);
  let steps = 1;
  while (p.state === 'dash' && steps < 20) {
    p.step({ ...NONE, right: true }, DT);
    maxSpeed = Math.max(maxSpeed, p.body.vx);
    steps++;
  }
  const dist = p.body.x - x0;
  assert.ok(maxSpeed > 400, `冲刺速度应达 420，实际 ${maxSpeed.toFixed(0)}`);
  assert.ok(steps >= 8 && steps <= 10, `冲刺应约 9 步（140ms），实际 ${steps} 步`);
  assert.ok(dist > 55 && dist < 70, `冲刺位移应约 60px，实际 ${dist.toFixed(1)}px`);
  console.log(`✓ 冲刺 OK (${steps} 步 / ${dist.toFixed(0)}px / 峰值 ${maxSpeed.toFixed(0)})`);
}

// ---- 5) 外部动量（加速带 / 超级冲刺）不被跑速上限瞬间钳杀 ----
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
  p.body.vx = 210 * 1.6;
  p.syncBody();
  const seq = [];
  for (let i = 0; i < 20; i++) { p.step({ ...NONE, right: true }, DT); seq.push(p.body.vx); }
  assert.ok(seq[2] > 300, `加速带速度应保持数帧，实际第 3 步 ${seq[2].toFixed(0)}`);
  assert.ok(seq[19] > 200 && seq[19] < 220, `超速应自然回落到 210，实际 ${seq[19].toFixed(0)}`);
  console.log(`✓ 外部动量回落 OK (${seq.slice(0, 4).map((v) => v.toFixed(0)).join(',')} … ${seq[19].toFixed(0)})`);
}

// ---- 6) 弹跳板高度不依赖是否按住跳跃键 ----
{
  const rows = [
    '....................', '....................', '....................', '....................',
    '....................', '....................', '....................', 'S...................',
    '####################', '####################',
  ];
  function bounceHeight(hold) {
    const p = new Platformer(make(rows), 24, 119);
    p.respawn(24, 119);
    for (let i = 0; i < 20; i++) p.step(NONE, DT);
    const y0 = p.body.y;
    p.body.vy = -620;
    p.body.onGround = false;
    p.clearJumpCut();
    p.syncBody();
    let minY = y0;
    for (let i = 0; i < 70; i++) { p.step({ ...NONE, jumpHeld: hold }, DT); minY = Math.min(minY, p.body.y); }
    return y0 - minY;
  }
  const hHold = bounceHeight(true);
  const hFree = bounceHeight(false);
  assert.ok(Math.abs(hHold - 115) < 6, `按住跳的弹跳高度应 ≈115px，实际 ${hHold.toFixed(1)}`);
  assert.ok(Math.abs(hFree - hHold) < 3, `松键不应截断弹跳，实际 ${hFree.toFixed(1)} vs ${hHold.toFixed(1)}`);
  console.log(`✓ 弹跳板 OK (按住 ${hHold.toFixed(1)}px / 不按 ${hFree.toFixed(1)}px)`);
}

// ---- 7) 空中松手保持动量（不再一松方向就急刹） ----
{
  const rows = [
    '....................', '....................', '....................', '....................',
    '....................', '....................', '....................', 'S...................',
    '####################', '####################',
  ];
  const p = new Platformer(make(rows), 24, 119);
  p.respawn(24, 119);
  for (let i = 0; i < 30; i++) p.step({ ...NONE, right: true }, DT);
  p.step({ ...NONE, right: true, jumpPressed: true, jumpHeld: true }, DT);
  for (let i = 0; i < 9; i++) p.step({ ...NONE, jumpHeld: true }, DT);
  assert.ok(p.body.vx > 140, `空中松方向 0.15s 后应保留大部分速度，实际 ${p.body.vx.toFixed(0)}`);
  console.log(`✓ 空中动量 OK (${p.body.vx.toFixed(0)}px/s)`);
}

// ---- 8) 蹬墙跳：按住朝墙方向也应先被推离 ----
{
  const rows = [
    '............................',
    '............................',
    '..#.........................',
    '..#.........................',
    '..#.........................',
    '..#.........................',
    '..#.........................',
    '..#.........................',
    '############################',
    '############################',
  ];
  const p = new Platformer(make(rows), 80, 120);
  p.respawn(80, 120);
  for (let i = 0; i < 20; i++) p.step(NONE, DT);
  p.step({ ...NONE, jumpPressed: true, jumpHeld: true, left: true }, DT);
  let slid = false;
  for (let i = 0; i < 50; i++) {
    p.step({ ...NONE, left: true, jumpHeld: true }, DT);
    if (p.body.onWall) { slid = true; break; }
  }
  assert.equal(slid, true, '应能贴到左墙');
  p.step({ ...NONE, left: true, jumpPressed: true, jumpHeld: true }, DT);
  assert.ok(p.body.vx > 200, `蹬墙瞬间应获得向外的速度，实际 ${p.body.vx.toFixed(0)}`);
  for (let i = 0; i < 5; i++) p.step({ ...NONE, left: true, jumpHeld: true }, DT);
  assert.ok(p.body.vx > 150, `按住朝墙方向 5 步后仍应保持推离，实际 ${p.body.vx.toFixed(0)}`);
  console.log(`✓ 蹬墙跳锁定 OK (${p.body.vx.toFixed(0)}px/s)`);
}

// ---- 9) 下冲触地超级冲刺：正常高度即可触发（含宽限期） ----
{
  const rows = [
    '....................', '....................', '....................', '....................',
    '....................', '....................', '....................', 'S...................',
    '####################', '####################',
  ];
  for (const y of [70, 50]) {
    const p = new Platformer(make(rows), 70, y);
    p.respawn(70, y);
    p.step(NONE, DT);
    p.step({ ...NONE, down: true, dashPressed: true }, DT);
    let superdash = false;
    for (let i = 0; i < 40; i++) {
      p.step({ ...NONE, right: true }, DT);
      if (p.events.superdashed) { superdash = true; break; }
      if (p.body.onGround) break;
    }
    assert.equal(superdash, true, `从 y=${y} 下冲应触发超级冲刺`);
  }
  console.log('✓ 超级冲刺触发 OK');
}

console.log('\n✓ physics-engine 接入回归全部通过');
