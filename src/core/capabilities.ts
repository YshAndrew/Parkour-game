/**
 * 角色能力轨迹库（真实物理采样，不是解析近似）
 * =============================================
 * 用与游戏完全同一份 Platformer / physics-engine，在**空世界**里采样“从静止/满速起跳”
 * 之后每一帧的脚底中心轨迹，得到一组 Fan（扇形轨迹族）：
 *   - 不同按住跳跃的帧数（可变跳高）
 *   - 是否在起跳后第 N 帧按下冲刺（空中冲刺）
 *   - 走路掉落（不跳）/ 弹跳板弹起
 *
 * 关键实现约定（都是踩过的坑）：
 *  1) 必须在空世界采样：如果铺地板，轨迹会在起跳面高度被“落地”提前截断，跨坑边全丢。
 *  2) 起跳前手动设 onGround=true / vx，因为空世界里没有接触点，第一帧不会自动判地面。
 *  3) 采样只做一次，按 envHash 缓存；路线图逐格平移这份轨迹做碰撞查询，避免每格都跑物理。
 */

import { PLAYER, TILE } from './config.ts';
import { GridPhysics } from './grid-physics.ts';
import { Platformer } from './physics-player.ts';
import { DEFAULT_ENV, envHash } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';

const DT_MS = 1000 / 60;

/** 轨迹点：相对起跳点（脚底中心）的偏移，单位 px；dy 向下为正 */
export interface FanPoint {
  dx: number;
  dy: number;
}

export interface Fan {
  kind: 'jump' | 'walk' | 'bounce';
  /** 水平方向；-1 的轨迹由 +1 镜像得到 */
  dir: 1 | -1;
  /** 按住跳跃的帧数（walk 为 0） */
  hold: number;
  /** 起跳后第几帧冲刺；-1 表示不冲刺 */
  dashDelay: number;
  /** 起跳水平速度绝对值（0 = 原地跳） */
  speed: number;
  points: FanPoint[];
}

/** 采样帧数：覆盖最长的冲刺跳抛物线（≈1.2s） */
const FRAMES = 96;
const HOLDS = [1, 4, 8, 16, 28, 36];
const DASH_DELAYS = [0, 8, 16, 24];
const SPEEDS = [0, PLAYER.maxRunSpeed, Math.round(PLAYER.maxRunSpeed * PLAYER.boostMult)];

/** 空世界：64×48 格足够容纳最远轨迹，且不会有任何墙/地面干扰 */
const EMPTY_W = 64;
const EMPTY_H = 48;
const START_CX = 24 * TILE;
const START_FEET_Y = 24 * TILE;

function sampleFan(
  env: PhysicsEnv,
  kind: Fan['kind'],
  hold: number,
  dashDelay: number,
  speed: number,
): FanPoint[] {
  const world = new GridPhysics(EMPTY_W, EMPTY_H, () => false, () => false, env);
  const p = new Platformer(world, START_CX, START_FEET_Y - PLAYER.height / 2, env);
  // 手动给出“站在平台上、已有水平速度”的初始状态（空世界没有接触面）
  p.body.vx = speed;
  p.body.vy = kind === 'bounce' ? PLAYER.bounceVy : 0;
  p.body.onGround = kind !== 'bounce';
  p.syncBody();
  p.clearJumpBuffer();

  const startCx = p.cx;
  const startFeet = p.body.y + p.body.h;
  const points: FanPoint[] = [];
  for (let t = 0; t < FRAMES; t++) {
    const input = {
      left: false,
      right: true,
      up: false,
      jumpHeld: t < hold,
      jumpPressed: kind === 'jump' && t === 0,
      dashPressed: dashDelay >= 0 && t === dashDelay,
      down: false,
    };
    p.step(input, DT_MS);
    points.push({ dx: p.cx - startCx, dy: p.body.y + p.body.h - startFeet });
    if (p.body.y > EMPTY_H * TILE) break;
  }
  return points;
}

function mirror(points: FanPoint[]): FanPoint[] {
  return points.map((q) => ({ dx: -q.dx, dy: q.dy }));
}

const cache = new Map<string, Fan[]>();

/** 取当前物理环境下的全部 Fan（同参数复用缓存） */
export function getFans(env: PhysicsEnv = DEFAULT_ENV): Fan[] {
  const key = envHash(env);
  const hit = cache.get(key);
  if (hit) return hit;

  const fans: Fan[] = [];
  const symmetric = env.windX === 0;

  for (const speed of SPEEDS) {
    // 走路掉下去（不跳）：只有满速有意义
    if (speed > 0) {
      const pts = sampleFan(env, 'walk', 0, -1, speed);
      fans.push({ kind: 'walk', dir: 1, hold: 0, dashDelay: -1, speed, points: pts });
      if (!symmetric) fans.push({ kind: 'walk', dir: -1, hold: 0, dashDelay: -1, speed, points: mirror(pts) });
    }

    for (const hold of HOLDS) {
      for (const dashDelay of [-1, ...DASH_DELAYS]) {
        const pts = sampleFan(env, 'jump', hold, dashDelay, speed);
        const fan: Fan = { kind: 'jump', dir: 1, hold, dashDelay, speed, points: pts };
        fans.push(fan);
        if (!symmetric) fans.push({ ...fan, dir: -1, points: mirror(pts) });
      }
    }

    // 弹跳板：竖直初速度 PLAYER.bounceVy，水平速度由起跳速度决定
    const bpts = sampleFan(env, 'bounce', 0, -1, speed);
    fans.push({ kind: 'bounce', dir: 1, hold: 0, dashDelay: -1, speed, points: bpts });
    if (!symmetric) fans.push({ kind: 'bounce', dir: -1, hold: 0, dashDelay: -1, speed, points: mirror(bpts) });
  }

  // 对称环境下补齐 dir=-1 的镜像版本（物理左右对称，镜像精确成立）
  if (symmetric) {
    const bases = fans.slice();
    for (const f of bases) fans.push({ ...f, dir: -1, points: mirror(f.points) });
  }

  cache.set(key, fans);
  return fans;
}

/** 仅供测试/调试：清空缓存 */
export function clearFanCache() {
  cache.clear();
}
