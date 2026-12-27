/**
 * 关卡级物理环境参数（全局，一张图一套）。
 *
 * 这些参数同时驱动：真实物理（GridPhysics / Platformer）、无头仿真（simulate）、
 * 轨迹采样（capabilities）、路线可达图（route-graph）与编辑器预览。
 * 默认值必须严格等价于旧手感：重力 1600、无风、无阻力、1 倍时间。
 */

import { GRAVITY } from './config.ts';

export interface PhysicsEnv {
  /** 水平重力 px/s²（正 = 向右），默认 0 */
  gravityX: number;
  /** 竖直重力 px/s²（正 = 向下），默认 GRAVITY=1600 */
  gravityY: number;
  /** 水平风力加速度 px/s²（正 = 向右），默认 0 */
  windX: number;
  /** 竖直风力加速度 px/s²（正 = 向下），默认 0 */
  windY: number;
  /** 空中阻尼（1/s），vx/vy 每秒按 exp(-airDrag) 衰减；默认 0 */
  airDrag: number;
  /** 时间倍率（0.25~2），影响固定步累加，默认 1 */
  timeScale: number;
}

export const DEFAULT_ENV: PhysicsEnv = {
  gravityX: 0,
  gravityY: GRAVITY,
  windX: 0,
  windY: 0,
  airDrag: 0,
  timeScale: 1,
};

const NUM_KEYS: (keyof PhysicsEnv)[] = ['gravityX', 'gravityY', 'windX', 'windY', 'airDrag', 'timeScale'];

function num(v: unknown, fallback: number): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

const LIMITS: Record<keyof PhysicsEnv, [number, number]> = {
  gravityX: [-3000, 3000],
  gravityY: [-3000, 6000],
  windX: [-3000, 3000],
  windY: [-3000, 3000],
  airDrag: [0, 8],
  timeScale: [0.25, 2],
};

/** 把任意（可能残缺/超范围）输入规范成完整环境参数 */
export function normalizeEnv(p?: Partial<PhysicsEnv> | null): PhysicsEnv {
  const out = { ...DEFAULT_ENV };
  if (!p) return out;
  for (const k of NUM_KEYS) {
    const [lo, hi] = LIMITS[k];
    out[k] = Math.min(hi, Math.max(lo, num(p[k], DEFAULT_ENV[k])));
  }
  // 重力全为 0 时角色不会下落，几乎等同于不可玩；保留但不下限拦截，交由校验器提示
  return out;
}

export function isDefaultEnv(e: PhysicsEnv): boolean {
  return NUM_KEYS.every((k) => Math.abs(e[k] - DEFAULT_ENV[k]) < 1e-6);
}

/** 轨迹缓存键：同参数复用同一份采样轨迹 */
export function envHash(e: PhysicsEnv): string {
  return NUM_KEYS.map((k) => Math.round(e[k] * 1000)).join(',');
}
