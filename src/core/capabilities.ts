/**
 * 角色能力轨迹库（Fan）
 * ======================
 * 在空世界里直接驱动真实的 Platformer，采样「跑/站 × 跳跃按住时长 × 空中冲刺延迟」
 * 的标准轨迹。路线图把 Fan 平移到起跳点，用身体 AABB 做遮挡/危险/落地判定。
 *
 * 关键点：Fan 来自真实物理，不是解析公式；风/重力变化时按 envHash 重建。
 * 当前按默认设置（单跳、单冲刺）采样；二段跳/二段冲刺只影响可选路线，不参与生成。
 */

import { PLAYER, TILE } from './config.ts';
import { GridPhysics } from './grid-physics.ts';
import { Platformer } from './physics-player.ts';
import { DEFAULT_ENV, envHash } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';

export interface FanSample {
  /** 相对起跳点（身体中心）的位移 */
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Fan {
  id: string;
  kind: 'walkOff' | 'jump' | 'jumpDash' | 'bounce';
  hold: number;
  dashDelay: number;
  startVx: number;
  requiresDash: boolean;
  /** 空中是否按住右方向（false = 竖直跳，用于向上平台） */
  airRight: boolean;
  samples: FanSample[];
}

const WORLD_W = 64;
const WORLD_H = 60;
const DT = 1000 / 60;
const MAX_FRAMES = 150;

const HOLDS = [1, 2, 4, 6, 8, 14, 20, 28, 36];
const DASH_DELAYS = [8, 16, 24];

function makeWorld(env: PhysicsEnv) {
  // 空世界：不铺地板。起跳靠手动设置 onGround/vx，轨迹可以一直落到起跳面以下，
  // 这样路线图才能识别“跳到更低的平台”。
  const phys = new GridPhysics(WORLD_W, WORLD_H, () => false, () => false, env);
  return phys;
}

function spawnAt(): { x: number; y: number } {
  return { x: 8 * TILE + TILE / 2, y: 10 * TILE };
}

function center(p: Platformer) {
  return { x: p.body.x + p.body.w / 2, y: p.body.y + p.body.h / 2 };
}

/**
 * 从当前物理世界采样一条宏动作。
 * @param runFrames 起跳前向右助跑的帧数（0 = 原地）
 * @param kind jump / jumpDash / walkOff / bounce
 */
function sample(
  phys: GridPhysics,
  env: PhysicsEnv,
  kind: Fan['kind'],
  hold: number,
  dashDelay: number,
  runFrames: number,
  airRight: boolean,
): Fan | null {
  const spawn = spawnAt();
  const p = new Platformer(phys, spawn.x, spawn.y, env);
  p.respawn(spawn.x, spawn.y);

  // 手动给出起跳初速度：助跑 = 满速，原地 = 0；起跳瞬间视为站在地面上
  p.body.vx = runFrames > 0 ? PLAYER.maxRunSpeed : 0;
  p.body.vy = kind === 'bounce' ? PLAYER.bounceVy : 0;
  p.body.onGround = kind !== 'bounce';
  p.syncBody();
  const startVx = p.body.vx;
  const samples: FanSample[] = [];
  let origin = center(p);
  let started = kind !== 'walkOff';
  let leftGround = false;

  const push = () => {
    const c = center(p);
    samples.push({
      x: c.x - origin.x,
      y: c.y - origin.y,
      vx: p.body.vx,
      vy: p.body.vy,
    });
  };

  if (kind === 'bounce') {
    p.body.vy = PLAYER.bounceVy;
    p.body.onGround = false;
    p.syncBody();
    origin = center(p);
    push();
  } else {
    push();
  }

  for (let f = 0; f < MAX_FRAMES; f++) {
    const jumpPressed = kind === 'jump' || kind === 'jumpDash' ? f === 0 : false;
    const jumpHeld =
      kind === 'jump' || kind === 'jumpDash' ? f >= 0 && f < hold : false;
    const dashPressed =
      kind === 'jumpDash' && dashDelay >= 0 && f === dashDelay ? true : false;

    p.step(
      {
        left: false,
        right: kind === 'walkOff' ? true : airRight,
        up: false,
        jumpHeld,
        jumpPressed,
        dashPressed,
        down: false,
      },
      DT,
    );

    if (!started) {
      if (!p.body.onGround) {
        origin = center(p);
        started = true;
        samples.length = 0;
        push();
      }
      continue;
    }

    if (!p.body.onGround) leftGround = true;
    push();

    if (p.state === 'dead') break;
    if (leftGround && p.body.onGround && f > 3) break;
    if (p.body.y > WORLD_H * TILE + 40) break;
  }

  if (samples.length < 2) {
    p.dispose();
    return null;
  }
  const fan: Fan = {
    id: `${kind}-${hold}-${dashDelay}-${runFrames}-${airRight ? 'r' : 'v'}`,
    kind,
    hold,
    dashDelay,
    startVx: Math.round(startVx),
    requiresDash: kind === 'jumpDash',
    airRight,
    samples,
  };
  p.dispose();
  return fan;
}

const cache = new Map<string, Fan[]>();

/** 按环境生成/复用轨迹库（右方向；左方向由路线图镜像） */
export function buildFans(env: PhysicsEnv = DEFAULT_ENV): Fan[] {
  const key = envHash(env);
  const hit = cache.get(key);
  if (hit) return hit;

  const phys = makeWorld(env);
  const fans: Fan[] = [];

  // 走落（从平台边缘跑出去）
  const walk = sample(phys, env, 'walkOff', 0, -1, 10, true);
  if (walk) fans.push(walk);

  // 原地跳 / 原地冲刺跳（横跳 + 竖直跳两种）
  for (const hold of HOLDS) {
    for (const airRight of [true, false]) {
      const f = sample(phys, env, 'jump', hold, -1, 0, airRight);
      if (f) fans.push(f);
    }
  }
  for (const hold of [14, 28]) {
    for (const delay of DASH_DELAYS) {
      for (const airRight of [true, false]) {
        const f = sample(phys, env, 'jumpDash', hold, delay, 0, airRight);
        if (f) fans.push(f);
      }
    }
  }

  // 助跑跳 / 助跑冲刺跳（保留向右惯性）
  for (const hold of HOLDS) {
    const f = sample(phys, env, 'jump', hold, -1, 22, true);
    if (f) fans.push(f);
  }
  for (const hold of [14, 28]) {
    for (const delay of DASH_DELAYS) {
      const f = sample(phys, env, 'jumpDash', hold, delay, 22, true);
      if (f) fans.push(f);
    }
  }

  // 弹跳板（水平 / 竖直两种起跳）
  for (const airRight of [true, false]) {
    const bounce = sample(phys, env, 'bounce', 0, -1, 0, airRight);
    if (bounce) fans.push(bounce);
  }

  cache.set(key, fans);
  return fans;
}

/** 测试/热更新用：清空缓存 */
export function clearFanCache() {
  cache.clear();
}
