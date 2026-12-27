/**
 * 全局物理环境参数（重力 / 风 / 空气阻力 / 时间倍率）。
 *
 * 目前是关卡级全局参数，不做风区/重力区；所有物理入口（游戏、编辑器试玩、
 * 仿真、路线图、生成器）共用同一份结构，缺省值保持旧手感不变。
 */

import { GRAVITY } from './config.ts';

export interface PhysicsEnv {
  /** 水平重力 px/s²（默认 0） */
  gravityX: number;
  /** 垂直重力 px/s²（默认 GRAVITY=1600，y 向下） */
  gravityY: number;
  /** 全局风：水平加速度 px/s²（默认 0） */
  windX: number;
  /** 全局风：垂直加速度 px/s²（默认 0） */
  windY: number;
  /** 空气阻力系数（0 = 关） */
  airDrag: number;
  /** 时间倍率（1 = 正常） */
  timeScale: number;
}

export const DEFAULT_ENV: Readonly<PhysicsEnv> = Object.freeze({
  gravityX: 0,
  gravityY: GRAVITY,
  windX: 0,
  windY: 0,
  airDrag: 0,
  timeScale: 1,
});

function num(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** 把外部（地图文件 / 编辑器输入）的部分字段补成完整环境 */
export function normalizeEnv(partial?: Partial<PhysicsEnv> | null): PhysicsEnv {
  return {
    gravityX: num(partial?.gravityX, DEFAULT_ENV.gravityX),
    gravityY: num(partial?.gravityY, DEFAULT_ENV.gravityY),
    windX: num(partial?.windX, DEFAULT_ENV.windX),
    windY: num(partial?.windY, DEFAULT_ENV.windY),
    airDrag: Math.max(0, num(partial?.airDrag, DEFAULT_ENV.airDrag)),
    timeScale: Math.max(0.05, num(partial?.timeScale, DEFAULT_ENV.timeScale)),
  };
}

export function isDefaultEnv(env: PhysicsEnv): boolean {
  return (
    env.gravityX === DEFAULT_ENV.gravityX &&
    env.gravityY === DEFAULT_ENV.gravityY &&
    env.windX === DEFAULT_ENV.windX &&
    env.windY === DEFAULT_ENV.windY &&
    env.airDrag === DEFAULT_ENV.airDrag &&
    env.timeScale === DEFAULT_ENV.timeScale
  );
}

/** 稳定短哈希，用于能力轨迹库 / 路线图缓存键 */
export function envHash(env: PhysicsEnv): string {
  const s = [env.gravityX, env.gravityY, env.windX, env.windY, env.airDrag, env.timeScale]
    .map((v) => Math.round(v * 1000) / 1000)
    .join(',');
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
