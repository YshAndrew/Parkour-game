/**
 * 全局常量与可调参数
 */

export const TILE = 16; // 像素瓦片大小（视觉）
export const GRAVITY = 1600;
export const MAX_FALL = 720;

export const PLAYER = {
  width: 10,
  height: 18,
  runAccel: 2400,
  runDecel: 2600,
  maxRunSpeed: 210,
  airAccelMult: 0.85,
  airDecelMult: 0.45,
  jumpSpeed: -395,
  wallJumpHSpeed: 220,
  wallJumpVSpeed: -380,
  coyoteTime: 0.09, // 秒
  jumpBuffer: 0.1, // 秒
  dashSpeed: 420,
  dashTime: 0.14,
  /** 冲刺结束保留的冲刺速度比例（非水平冲的收尾） */
  dashEndKeep: 0.6,
  /** 下冲触地弹射（超级冲刺）的水平速度倍率（相对 maxRunSpeed） */
  superdashMult: 1.6,
  wallSlideSpeed: 120,
  /** 弹跳板触发的竖直初速度（游戏场景与仿真共用同一数值，避免手感漂移） */
  bounceVy: -620,
  /** 加速带把水平速度推到的倍率（相对 maxRunSpeed） */
  boostMult: 1.6,
} as const;

export const CAMERA = {
  lerp: 0.08,
  ahead: 40,
  deadzoneX: 8,
  deadzoneY: 6,
} as const;

/**
 * 打击感与动画表现参数（合并自旧未完成版 FEEL 方向，全部只作用于表现层）：
 * 顿帧（hitstop）只冻结 LevelWorld 的推进时间，不改动 PLAYER 物理参数与 simulate 结果。
 */
export const FEEL = {
  hitstopDash: 0.03,
  hitstopSuperdash: 0.045,
  hitstopBounce: 0.025,
  hitstopDeath: 0.08,
  hitstopAirJump: 0.018,
  hitstopWallJump: 0.018,
  hitstopHeavyLand: 0.02,
  heavyLandImpactVy: 290,
  shakeSuperdash: 0.0035,
  shakeBounce: 0.0022,
  shakeDurationMs: 95,
} as const;

export const COLORS = {
  skyTop: '#0b0e17',
  skyBottom: '#1f2233',
  tileBody: '#3e3f4a',
  tileEdge: '#5c5d6e',
  playerBody: '#ffcd75',
  playerHat: '#ef7d8a',
  spike: '#c0392b',
  coin: '#ffd866',
  coinShine: '#fff6d5',
  portal: '#8ff0a4',
} as const;
