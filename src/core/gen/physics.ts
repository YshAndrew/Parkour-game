/**
 * 网格物理仿真（纯 TypeScript，无外部依赖）。
 *
 * 与游戏本体一致的规则：
 *  - 碰撞体 10×18 px，固定 60Hz 步进；
 *  - '#' 六面阻挡；'=' 与 '-' 只从上方支撑，可从下方穿过；
 *  - 尖刺 / 岩浆的伤害触发区在格子下半部；
 *  - 弹跳板把竖直速度置为 -620；加速带把水平速度推到 336；
 *  - 空中可冲刺一次（420px/s，0.14s，冲刺期间不受重力）；
 *  - 碰到 E 所在格即通关；碰到危险或掉出地图底部即死亡。
 *
 * 保守处理（宁可让地图更难，也不要高估角色能力）：
 *  - 冲刺结束后不保留 420 的速度，超出跑速的部分按 BOOST_DECAY 衰减；
 *  - 加速带只在"接触时"把速度推到 336，离带后同样衰减；
 *  - 移动平台 M / m 不参与碰撞（主线设计也不依赖它们）。
 */

import {
  TILE,
  P_W,
  P_H,
  GRAVITY,
  MAX_FALL,
  RUN_SPEED,
  GROUND_ACCEL,
  GROUND_DECEL,
  AIR_ACCEL,
  AIR_DECEL,
  JUMP_V,
  COYOTE,
  JUMP_BUFFER,
  DASH_SPEED,
  DASH_TIME,
  BOUNCE_V,
  BOOST_SPEED,
  BOOST_DECAY,
  DT,
} from './constants.ts';
import type { CharGrid } from './grid.ts';

export const C_AIR = 0;
export const C_SOLID = 1;
export const C_ONEWAY = 2;
export const C_SPIKE = 3;
export const C_LAVA = 4;
export const C_BOUNCE = 5;
export const C_BOOST_R = 6;
export const C_BOOST_L = 7;
export const C_GOAL = 8;
/** 金币 / 检查点 / 出生点 / 移动平台等不参与碰撞的装饰 */
export const C_DECOR = 9;

export function encodeChar(ch: string): number {
  switch (ch) {
    case '#':
      return C_SOLID;
    case '=':
    case '-':
      return C_ONEWAY;
    case '^':
      return C_SPIKE;
    case '~':
      return C_LAVA;
    case 'B':
      return C_BOUNCE;
    case '>':
      return C_BOOST_R;
    case '<':
      return C_BOOST_L;
    case 'E':
      return C_GOAL;
    case '.':
      return C_AIR;
    default:
      return C_DECOR;
  }
}

/** 角色状态（左上角坐标，单位 px） */
export interface PState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  grounded: boolean;
  /** 剩余土狼时间 */
  coyote: number;
  /** 剩余跳跃缓冲 */
  buffer: number;
  /** 剩余冲刺时间 */
  dashT: number;
  dashAvail: boolean;
  face: 1 | -1;
  dead: boolean;
  deadReason: string;
  reached: boolean;
  /** 连续离地帧数 */
  airFrames: number;
}

/** 一帧输入。jump / dash 为"本帧按下"（边沿触发） */
export interface Input {
  left: boolean;
  right: boolean;
  jump: boolean;
  dash: boolean;
}

export function makeState(x: number, y: number): PState {
  return {
    x,
    y,
    vx: 0,
    vy: 0,
    grounded: true,
    coyote: 0,
    buffer: 0,
    dashT: 0,
    dashAvail: true,
    face: 1,
    dead: false,
    deadReason: '',
    reached: false,
    airFrames: 0,
  };
}

export function cloneState(s: PState): PState {
  return {
    x: s.x,
    y: s.y,
    vx: s.vx,
    vy: s.vy,
    grounded: s.grounded,
    coyote: s.coyote,
    buffer: s.buffer,
    dashT: s.dashT,
    dashAvail: s.dashAvail,
    face: s.face,
    dead: s.dead,
    deadReason: s.deadReason,
    reached: s.reached,
    airFrames: s.airFrames,
  };
}

export class World {
  w: number;
  h: number;
  cells: Uint8Array;
  /** 关闭后加速带失效，用于"不依赖加速带也能过"的保守校验 */
  boostEnabled: boolean;

  constructor(grid: CharGrid | string[], boostEnabled = true) {
    this.h = grid.length;
    this.w = grid[0].length;
    this.boostEnabled = boostEnabled;
    this.cells = new Uint8Array(this.w * this.h);
    for (let r = 0; r < this.h; r++) {
      const row = grid[r];
      for (let c = 0; c < this.w; c++) {
        this.cells[r * this.w + c] = encodeChar(row[c]);
      }
    }
  }

  /** 共用同一份格子数据、但加速带开关不同的世界 */
  withBoost(on: boolean): World {
    const world = Object.create(World.prototype) as World;
    world.w = this.w;
    world.h = this.h;
    world.cells = this.cells;
    world.boostEnabled = on;
    return world;
  }

  /** 格子编码；左右边界视为墙，顶部视为天花板，底部之外为空 */
  code(c: number, r: number): number {
    if (c < 0 || c >= this.w) return C_SOLID;
    if (r < 0) return C_SOLID;
    if (r >= this.h) return C_AIR;
    return this.cells[r * this.w + c];
  }

  /** 推进一帧 */
  step(s: PState, inp: Input): void {
    if (s.dead || s.reached) return;
    const dt = DT;

    // ---- 计时器 ----
    s.coyote = s.grounded ? COYOTE : Math.max(0, s.coyote - dt);
    s.buffer = Math.max(0, s.buffer - dt);
    if (inp.jump) s.buffer = JUMP_BUFFER;

    const dir = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
    if (dir !== 0) s.face = dir > 0 ? 1 : -1;

    // ---- 冲刺 ----
    if (inp.dash && s.dashAvail && s.dashT <= 0) {
      s.dashAvail = false;
      s.dashT = DASH_TIME;
      s.vy = 0;
    }

    if (s.dashT > 0) {
      s.dashT -= dt;
      s.vx = s.face * DASH_SPEED;
      if (s.dashT < 0) s.dashT = 0;
    } else {
      // ---- 水平控制 ----
      const max = RUN_SPEED;
      const acc = s.grounded ? GROUND_ACCEL : AIR_ACCEL;
      const dec = s.grounded ? GROUND_DECEL : AIR_DECEL;
      if (dir !== 0) {
        const target = dir * max;
        // 同向余速（冲刺 / 加速带残留，超过跑速）按 BOOST_DECAY 缓慢衰减；
        // 其余情况（加速或反向刹车）按加速度处理。
        const rate = Math.abs(s.vx) > max && s.vx * dir > 0 ? Math.min(acc, BOOST_DECAY) : acc;
        if (s.vx < target) s.vx = Math.min(target, s.vx + rate * dt);
        else if (s.vx > target) s.vx = Math.max(target, s.vx - rate * dt);
      } else if (s.vx > 0) {
        const d2 = s.vx > max ? Math.min(dec, BOOST_DECAY) : dec;
        s.vx = Math.max(0, s.vx - d2 * dt);
      } else if (s.vx < 0) {
        const d2 = -s.vx > max ? Math.min(dec, BOOST_DECAY) : dec;
        s.vx = Math.min(0, s.vx + d2 * dt);
      }

      // ---- 跳跃 ----
      if (s.buffer > 0 && (s.grounded || s.coyote > 0)) {
        s.vy = JUMP_V;
        s.grounded = false;
        s.coyote = 0;
        s.buffer = 0;
      }

      // ---- 重力 ----
      s.vy += GRAVITY * dt;
      if (s.vy > MAX_FALL) s.vy = MAX_FALL;
    }

    // ---- 水平位移与碰撞 ----
    let nx = s.x + s.vx * dt;
    const maxX = this.w * TILE - P_W;
    if (nx < 0) {
      nx = 0;
      if (s.vx < 0) s.vx = 0;
    } else if (nx > maxX) {
      nx = maxX;
      if (s.vx > 0) s.vx = 0;
    }
    const r0 = Math.floor(s.y / TILE);
    const r1 = Math.floor((s.y + P_H - 0.001) / TILE);
    if (s.vx > 0) {
      const c = Math.floor((nx + P_W - 0.001) / TILE);
      for (let r = r0; r <= r1; r++) {
        if (this.code(c, r) === C_SOLID) {
          nx = c * TILE - P_W;
          s.vx = 0;
          break;
        }
      }
    } else if (s.vx < 0) {
      const c = Math.floor(nx / TILE);
      for (let r = r0; r <= r1; r++) {
        if (this.code(c, r) === C_SOLID) {
          nx = (c + 1) * TILE;
          s.vx = 0;
          break;
        }
      }
    }
    s.x = nx;

    // ---- 竖直位移与碰撞 ----
    const prevBottom = s.y + P_H;
    let ny = s.y + s.vy * dt;
    const c0 = Math.floor(s.x / TILE);
    const c1 = Math.floor((s.x + P_W - 0.001) / TILE);
    let landed = false;
    if (s.vy >= 0) {
      const prevRow = Math.floor((prevBottom - 0.001) / TILE);
      const feetRow = Math.floor((ny + P_H) / TILE);
      for (let r = prevRow + 1; r <= feetRow; r++) {
        const top = r * TILE;
        let hit = false;
        for (let c = c0; c <= c1; c++) {
          const code = this.code(c, r);
          if (code === C_SOLID) {
            hit = true;
            break;
          }
          if (code === C_ONEWAY && prevBottom <= top + 0.001) {
            hit = true;
            break;
          }
        }
        if (hit) {
          ny = top - P_H;
          s.vy = 0;
          landed = true;
          break;
        }
      }
    } else {
      const headRow = Math.floor(ny / TILE);
      if (headRow < 0) {
        ny = 0;
        s.vy = 0;
      } else {
        for (let c = c0; c <= c1; c++) {
          if (this.code(c, headRow) === C_SOLID) {
            ny = (headRow + 1) * TILE;
            s.vy = 0;
            break;
          }
        }
      }
    }
    s.y = ny;

    // ---- 落地判定 ----
    if (landed) {
      s.grounded = true;
      s.dashAvail = true;
      s.airFrames = 0;
    } else {
      let sup = false;
      if (s.vy >= 0) {
        const feet = s.y + P_H;
        const r = Math.floor((feet + 0.01) / TILE);
        if (Math.abs(feet - r * TILE) < 0.01) {
          for (let c = c0; c <= c1; c++) {
            const code = this.code(c, r);
            if (code === C_SOLID || code === C_ONEWAY) {
              sup = true;
              break;
            }
          }
        }
      }
      s.grounded = sup;
      if (sup) {
        s.dashAvail = true;
        s.airFrames = 0;
      } else {
        s.airFrames++;
      }
    }

    // ---- 触发器：弹跳板 / 加速带 / 危险 / 终点 ----
    const tr0 = Math.floor(s.y / TILE);
    const tr1 = Math.floor((s.y + P_H - 0.001) / TILE);
    const tc0 = Math.floor(s.x / TILE);
    const tc1 = Math.floor((s.x + P_W - 0.001) / TILE);
    for (let r = tr0; r <= tr1; r++) {
      for (let c = tc0; c <= tc1; c++) {
        const code = this.code(c, r);
        if (code === C_AIR || code === C_SOLID || code === C_ONEWAY || code === C_DECOR) continue;
        if (code === C_BOUNCE) {
          s.vy = BOUNCE_V;
          s.grounded = false;
          s.coyote = 0;
          s.dashAvail = true;
          s.airFrames = 1;
        } else if (code === C_BOOST_R) {
          if (this.boostEnabled && s.vx < BOOST_SPEED) s.vx = BOOST_SPEED;
          if (this.boostEnabled) s.face = 1;
        } else if (code === C_BOOST_L) {
          if (this.boostEnabled && s.vx > -BOOST_SPEED) s.vx = -BOOST_SPEED;
          if (this.boostEnabled) s.face = -1;
        } else if (code === C_SPIKE || code === C_LAVA) {
          // 伤害触发区：格子下半部
          if (s.y < (r + 1) * TILE && s.y + P_H > r * TILE + TILE / 2) {
            s.dead = true;
            s.deadReason = code === C_SPIKE ? 'spike' : 'lava';
            return;
          }
        } else if (code === C_GOAL) {
          s.reached = true;
          return;
        }
      }
    }

    // ---- 掉出地图底部 ----
    if (s.y > this.h * TILE) {
      s.dead = true;
      s.deadReason = 'fall';
    }
  }

  /** 站立时脚下表面所在行；未站立返回 -1 */
  supportRow(s: PState): number {
    if (!s.grounded) return -1;
    return Math.floor((s.y + P_H + 0.01) / TILE);
  }
}
