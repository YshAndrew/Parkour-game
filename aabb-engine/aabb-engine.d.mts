/**
 * aabb-engine 的 TypeScript 声明（对应 aabb-engine.mjs / aabb-engine.js 的 UMD 导出）。
 */

export interface Rect { x: number; y: number; w: number; h: number }

export interface Body extends Rect {
  vx: number;
  vy: number;
  onGround: boolean;
  onWall: boolean;
  wallDir: number;
  dropping: boolean;
}

export interface FrameInput {
  left: boolean;
  right: boolean;
  up: boolean;
  jumpHeld: boolean;
  jumpPressed: boolean;
  dashPressed: boolean;
  down: boolean;
}

export interface AABBWorld {
  isSolid: (r: Rect) => boolean;
  oneWayTop: (r: Rect) => number | null;
}

export type PlayerState = 'idle' | 'run' | 'air' | 'wall-slide' | 'dash' | 'dead' | 'win';

export interface PlatformerTuning {
  width: number; height: number; runAccel: number; runDecel: number; maxRunSpeed: number;
  airAccelMult: number; airDecelMult: number; jumpSpeed: number; wallJumpHSpeed: number;
  wallJumpVSpeed: number; coyoteTime: number; jumpBuffer: number; dashSpeed: number; dashTime: number;
  dashEndKeep: number; superdashMult: number; wallSlideSpeed: number;
}

export interface PlatformerOptions {
  tuning?: Partial<PlatformerTuning>;
  gravity?: number;
  maxFall?: number;
  tile?: number;
  doubleJump?: boolean;
  doubleDash?: boolean;
}

export class Platformer {
  constructor(x: number, y: number, options?: PlatformerOptions);
  body: Body;
  state: PlayerState;
  facing: 1 | -1;
  tuning: PlatformerTuning;
  gravity: number;
  maxFall: number;
  tile: number;
  doubleJump: boolean;
  doubleDash: boolean;
  readonly maxAirJumps: number;
  readonly maxDashCharges: number;
  readonly cx: number;
  readonly cy: number;
  readonly tileX: number;
  readonly tileY: number;
  respawn(x: number, y: number): void;
  step(input: FrameInput, dt: number, world: AABBWorld): void;
  consumeLanded(): boolean;
  consumeWallJumped(): boolean;
  consumeJumped(): boolean;
  clearJumpBuffer(): void;
}

export function createPlatformer(x: number, y: number, options?: PlatformerOptions): Platformer;
export const DEFAULT_TUNING: PlatformerTuning;
export const TILE: number;
export const GRAVITY: number;
export const MAX_FALL: number;

declare const AABBPlatformer: {
  Platformer: typeof Platformer;
  createPlatformer: typeof createPlatformer;
  DEFAULT_TUNING: PlatformerTuning;
  TILE: number;
  GRAVITY: number;
  MAX_FALL: number;
};
export default AABBPlatformer;
