#!/usr/bin/env node
/**
 * 移动平台载人夹具：node scripts/check-movers.mjs
 *
 * 模拟 240 帧横/竖平台，验证：
 *  - 乘坐判定始终为 true（不会因为平台下行而掉帧）
 *  - 应用位移后脚底与平台顶面误差为 0（不再抖）
 *  - 起跳瞬间能解除乘坐
 */
import { shouldRide, applyRide } from '../src/core/mover-ride.ts';

let failed = 0;
function ok(name, cond, detail = '') {
  console.log(`${cond ? '✓' : '✗'} ${name}${detail ? `  (${detail})` : ''}`);
  if (!cond) failed++;
}

const dt = 1 / 60;
const SPEED = 1.6;
const RANGE = 32;

function simulate(axis) {
  const origin = axis === 'y' ? 200 : 100;
  const top0 = origin - 8; // 平台高 16，中心 origin
  const body = { x: 100, y: top0 - 18, h: 18, vy: 0, onGround: true };
  let feets = [];
  let released = 0;

  for (let f = 0; f < 240; f++) {
    const t = f * dt;
    const off = Math.sin(t * SPEED) * RANGE;
    const prevTop = top0 + Math.sin((t - dt) * SPEED) * RANGE;
    const top = top0 + off;
    const dx = axis === 'x' ? top - prevTop : 0;

    const riding = shouldRide({
      wasRiding: true,
      horizontallyOn: true,
      centerOver: true,
      feet: body.y + body.h,
      prevTop,
      top,
      vy: body.vy,
      onGround: true,
    });
    if (!riding) released++;
    if (riding) applyRide(body, top, dx);

    // 物理步进：未乘坐时受重力下落（这里只验证乘坐稳定性，不模拟落地）
    if (!riding) body.vy += 980 * dt;
    feets.push(body.y + body.h - top);
  }

  return { err: Math.max(...feets.map((v) => Math.abs(v))), released, body };
}

for (const axis of ['x', 'y']) {
  const r = simulate(axis);
  ok(`${axis} 向平台：240 帧不掉乘`, r.released === 0, `掉乘 ${r.released} 次`);
  ok(`${axis} 向平台：脚底误差为 0`, r.err < 1e-6, `最大误差 ${r.err.toFixed(3)}px`);
}

// 起跳解除：竖直速度足够负时不再判乘坐
const jumped = shouldRide({
  wasRiding: true,
  horizontallyOn: true,
  centerOver: true,
  feet: 100,
  prevTop: 100,
  top: 100,
  vy: -200,
  onGround: true,
});
ok('起跳后解除乘坐', jumped === false);

// 新落地：空中下落、脚底进入平台顶面
const landed = shouldRide({
  wasRiding: false,
  horizontallyOn: true,
  centerOver: true,
  feet: 104,
  prevTop: 100,
  top: 100,
  vy: 180,
  onGround: false,
});
ok('空中下落能落到平台', landed === true);

console.log(failed === 0 ? '\n✓ 移动平台夹具全部通过' : `\n✗ ${failed} 项失败`);
process.exit(failed ? 1 : 0);
