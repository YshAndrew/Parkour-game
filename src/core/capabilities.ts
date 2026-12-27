/**
 * 角色能力轨迹库（Fan）：在空世界里驱动真实 Platformer 采样。
 * 空世界不铺地板，起跳靠手动设置 onGround/vx，轨迹可落到起跳面以下。
 */

import { PLAYER, TILE } from './config.ts';
import { GridPhysics } from './grid-physics.ts';
import { Platformer } from './physics-player.ts';
import { DEFAULT_ENV, envHash } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';

export interface FanSample {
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
  return new GridPhysics(WORLD_W, WORLD_H, () => false, () => false, env);
}

function spawnAt(): { x: number; y: number } {
  return { x: 8 * TILE + TILE / 2, y: 10 * TILE };
}

function center(p: Platformer) {
  return { x: p.body.x + p.body.w / 2, y: p.body.y + p.body.h / 2 };
}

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
    samples.push({ x: c.x - origin.x, y: c.y - origin.y, vx: p.body.vx, vy: p.body.vy });
  };

  if (kind === 'bounce') {
    p.body.vy = PLAYER.bounceVy;
    p.body.onGround = false;
    p.syncBody();
    origin = center(p);
  }
  push();

  for (let f = 0; f < MAX_FRAMES; f++) {
    const isJump = kind === 'jump' || kind === 'jumpDash';
    const jumpPressed = isJump && f === 0;
    const jumpHeld = isJump && f < hold;
    const dashPressed = kind === 'jumpDash' && dashDelay >= 0 && f === dashDelay;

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

export function buildFans(env: PhysicsEnv = DEFAULT_ENV): Fan[] {
  const key = envHash(env);
  const hit = cache.get(key);
  if (hit) return hit;

  const phys = makeWorld(env);
  const fans: Fan[] = [];

  const walk = sample(phys, env, 'walkOff', 0, -1, 10, true);
  if (walk) fans.push(walk);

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
  for (const airRight of [true, false]) {
    const bounce = sample(phys, env, 'bounce', 0, -1, 0, airRight);
    if (bounce) fans.push(bounce);
  }

  cache.set(key, fans);
  return fans;
}

export function clearFanCache() {
  cache.clear();
}
