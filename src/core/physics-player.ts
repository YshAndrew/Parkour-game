/**
 * 平台跳跃手感核心（physics-engine / Matter 版）
 * ==============================================
 * 与旧的自研 AABB 版 Platformer 同样的手感状态机（土狼时间 / 跳跃缓冲 / 可变跳高 /
 * 蹬墙跳 / 8 向冲刺 / 下冲超级冲刺 / 单向平台下穿），但碰撞、重力与固定步进全部
 * 交给 physics-engine：
 *   · GridPhysics 把 # 实心格与 = 单向平台变成 Matter 静态刚体 + 玩家刚体
 *   · 控制器每个固定步写入玩家速度（world.setVelocityPx）→ world.step()（引擎重力/求解/CCD）
 *   · 每一步后读回位置/速度，用 world.contacts() 的法线判断 onGround / onWall
 *   · 使用引擎的 60Hz 固定步长累加器；渲染帧间隔按 ms 传入 step()
 *
 * 对外 body 字段（x/y 为左上角，vx/vy 为 px/s）与旧版完全兼容，
 * GameScene / 编辑器试玩 / simulate 的机关判定可以直接读写。
 */

import { PLAYER, GRAVITY, MAX_FALL, TILE } from './config.ts';
import { Settings } from './settings.ts';
import { GridPhysics } from './grid-physics.ts';
import type { MatterBody } from '../../physics-engine/physics-engine.mjs';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Body extends Rect {
  vx: number;
  vy: number;
  onGround: boolean;
  onWall: boolean;
  wallDir: number; // -1 左墙 1 右墙
  dropping: boolean; // 正在下穿单向平台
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

export type PlayerState = 'idle' | 'run' | 'air' | 'wall-slide' | 'dash' | 'dead' | 'win';

/**
 * 单次 step()（渲染帧）聚合的动作事件，供音效 / 顿帧 / 挤压拉伸消费。
 * 只累加、不参与物理计算，也不写入 PlayerSnapshot，对 simulate 回溯零影响。
 */
export interface PlatformerEvents {
  jumped: boolean;
  airJumped: boolean;
  wallJumped: boolean;
  landed: boolean;
  landImpactVy: number;
  dashed: boolean;
  superdashed: boolean;
  dashDX: number;
  dashDY: number;
}

function emptyEvents(): PlatformerEvents {
  return {
    jumped: false,
    airJumped: false,
    wallJumped: false,
    landed: false,
    landImpactVy: 0,
    dashed: false,
    superdashed: false,
    dashDX: 0,
    dashDY: 0,
  };
}

/** 引擎内部速度单位是 px/step；×60 还原成游戏用的 px/s */
const PX_PER_SECOND = 60;
const FIXED_MS = 1000 / 60;

/** simulate 的 lookahead 用来做回溯的快照（全部是可序列化的标量） */
export interface PlayerSnapshot {
  body: Body;
  state: PlayerState;
  facing: 1 | -1;
  coyote: number;
  jumpBuf: number;
  airJumpsLeft: number;
  dashCharges: number;
  dashTimer: number;
  dashDX: number;
  dashDY: number;
  justLanded: boolean;
  justWallJumped: boolean;
  justJumped: boolean;
  jumpAscending: boolean;
  wallJumpLockT: number;
  superDashGrace: number;
  pendingJump: boolean;
  pendingDash: boolean;
  accumulator: number;
  standingOnSolid: boolean;
}

export class Platformer {
  body: Body;
  state: PlayerState = 'idle';
  facing: 1 | -1 = 1;

  private coyote = 0;
  private jumpBuf = 0;
  private airJumpsLeft = 0;
  private dashCharges = 1;
  private dashTimer = 0;
  private dashDX = 0;
  private dashDY = 0;
  private justLanded = false;
  private justWallJumped = false;
  private justJumped = false;
  /** 本次上升是否由玩家起跳/蹬墙跳发起：松键截断只作用于它，不误伤弹跳板与上冲 */
  private jumpAscending = false;
  /** 蹬墙跳后的水平输入锁定时长（秒） */
  private wallJumpLockT = 0;
  /** 下冲结束后的超级冲刺宽限（秒） */
  private superDashGrace = 0;

  /** physics-engine 世界（瓦片静态刚体 + 玩家刚体） */
  readonly physics: GridPhysics;
  private mb: MatterBody;
  /** 固定步累加器（ms） */
  private accumulator = 0;
  /** 帧间锁存：本渲染帧的 justPressed 若没赶上一个固定步，要等下一步消费 */
  private pendingJump = false;
  private pendingDash = false;
  /** 上一物理步的支撑接触里有没有实心地面（用于 下+跳 区分单向平台） */
  private standingOnSolid = false;
  /** 当前渲染帧的动作事件（每次 step() 开始时清零并累加本帧所有固定步事件） */
  readonly events: PlatformerEvents = emptyEvents();

  constructor(physics: GridPhysics, x: number, y: number) {
    this.physics = physics;
    this.body = {
      x: x - PLAYER.width / 2,
      y: y - PLAYER.height / 2,
      w: PLAYER.width,
      h: PLAYER.height,
      vx: 0,
      vy: 0,
      onGround: false,
      onWall: false,
      wallDir: 0,
      dropping: false,
    };
    this.mb = physics.createPlayerBody(x, y);
    this.airJumpsLeft = this.maxAirJumps;
    this.dashCharges = this.maxDashCharges;
  }

  /** 二段跳次数（设置开关，默认关） */
  private get maxAirJumps() {
    return Settings.data.doubleJump ? 1 : 0;
  }
  /** 冲刺充能上限（设置开关"二段冲刺"，默认 1 次/段滞空） */
  private get maxDashCharges() {
    return Settings.data.doubleDash ? 2 : 1;
  }

  respawn(x: number, y: number) {
    this.body.x = x - this.body.w / 2;
    this.body.y = y - this.body.h / 2;
    this.body.vx = 0;
    this.body.vy = 0;
    this.body.onGround = false;
    this.body.onWall = false;
    this.body.wallDir = 0;
    this.body.dropping = false;
    this.state = 'idle';
    this.coyote = 0;
    this.jumpBuf = 0;
    this.dashTimer = 0;
    this.airJumpsLeft = this.maxAirJumps;
    this.dashCharges = this.maxDashCharges;
    this.justLanded = this.justWallJumped = this.justJumped = false;
    this.jumpAscending = false;
    this.wallJumpLockT = 0;
    this.superDashGrace = 0;
    this.pendingJump = false;
    this.pendingDash = false;
    this.accumulator = 0;
    this.standingOnSolid = false;
    this.physics.world.setAngle(this.mb, 0);
    this.physics.resetOneWay();
    this.syncToMatter();
  }

  get cx() {
    return this.body.x + this.body.w / 2;
  }
  get cy() {
    return this.body.y + this.body.h / 2;
  }

  /**
   * 渲染用位置：60Hz 物理步之间的剩余时间按速度外推。
   * 高刷新率屏幕上每帧都读 body 会逐帧“跳一下”，外推后视觉连续且不增加输入延迟。
   */
  get renderX() {
    return this.body.x + this.body.vx * (Math.min(this.accumulator, FIXED_MS) / 1000);
  }
  get renderY() {
    return this.body.y + this.body.vy * (Math.min(this.accumulator, FIXED_MS) / 1000);
  }
  get renderCx() {
    return this.renderX + this.body.w / 2;
  }
  get renderCy() {
    return this.renderY + this.body.h / 2;
  }

  /**
   * 推进一帧。dtMs 为渲染帧间隔（毫秒），内部按 physics-engine 的 60Hz 固定步累加推进。
   * 返回本帧实际执行的固定步数。
   */
  step(input: FrameInput, dtMs: number): number {
    Object.assign(this.events, emptyEvents());
    if (input.jumpPressed) this.pendingJump = true;
    if (input.dashPressed) this.pendingDash = true;
    if (!(dtMs > 0)) return 0;
    this.accumulator += dtMs;
    let n = 0;
    // 单帧最多 8 个固定步（GameScene 已把帧间隔钳到 1/30s，正常 1~2 步）
    while (this.accumulator >= FIXED_MS - 1e-6 && n < 8) {
      this.accumulator -= FIXED_MS;
      const stepInput: FrameInput = {
        ...input,
        jumpPressed: this.pendingJump,
        dashPressed: this.pendingDash,
      };
      this.pendingJump = false;
      this.pendingDash = false;
      this.fixedStep(stepInput, FIXED_MS / 1000);
      n++;
    }
    if (this.accumulator < 0) this.accumulator = 0;
    return n;
  }

  /** 一个固定步（dt 秒）——与旧 Platformer.step 同样的状态机顺序，碰撞部分交给引擎 */
  private fixedStep(input: FrameInput, dt: number) {
    const b = this.body;
    this.justLanded = false;
    this.justWallJumped = false;
    this.justJumped = false;

    if (this.state === 'dead' || this.state === 'win') {
      b.vx = 0;
      return;
    }

    this.coyote -= dt;
    this.jumpBuf -= dt;
    if (this.wallJumpLockT > 0) this.wallJumpLockT = Math.max(0, this.wallJumpLockT - dt);
    if (this.superDashGrace > 0) this.superDashGrace = Math.max(0, this.superDashGrace - dt);

    // 冲刺充能恢复：触地 / 触墙（Celeste 式）
    if (b.onGround || b.onWall) this.dashCharges = this.maxDashCharges;

    if (input.jumpPressed) this.jumpBuf = PLAYER.jumpBuffer;
    if (input.dashPressed && this.dashCharges > 0 && this.dashTimer <= 0) {
      this.startDash(input);
      this.dashCharges--;
    }

    if (this.dashTimer > 0) {
      this.stepDash(dt);
      return;
    }

    // ---------- 水平 ----------
    const accel = b.onGround ? PLAYER.runAccel : PLAYER.runAccel * PLAYER.airAccelMult;
    const decel = b.onGround ? PLAYER.runDecel : PLAYER.runDecel * PLAYER.airDecelMult;
    const maxV = PLAYER.maxRunSpeed;

    // 加速带 / 超级冲刺等外部动量：按 overspeedDecel 缓慢回落到跑速上限。
    // 不能用输入的 Math.min(..., maxRunSpeed) 直接钳，否则机关速度一帧就被吃掉。
    if (Math.abs(b.vx) > maxV) {
      const sign = Math.sign(b.vx);
      b.vx = sign * Math.max(maxV, Math.abs(b.vx) - PLAYER.overspeedDecel * dt);
    }

    // 蹬墙跳后短暂锁水平输入：玩家通常还按着朝墙方向，不锁会立刻抵消推离速度
    if (this.wallJumpLockT <= 0) {
      if (input.left && !input.right) {
        this.facing = -1;
        if (b.vx > -maxV) b.vx = Math.max(b.vx - accel * dt, -maxV);
      } else if (input.right && !input.left) {
        this.facing = 1;
        if (b.vx < maxV) b.vx = Math.min(b.vx + accel * dt, maxV);
      } else if (Math.abs(b.vx) <= maxV) {
        const d = decel * dt;
        b.vx = Math.abs(b.vx) <= d ? 0 : b.vx - Math.sign(b.vx) * d;
      }
    }

    // ---------- 跳跃 ----------
    const canGroundJump = b.onGround || this.coyote > 0;
    const canWallJump = !b.onGround && b.onWall;

    // 下 + 跳：下穿单向平台（只有脚下不是实心地面时才生效）
    if (this.jumpBuf > 0 && input.down && b.onGround && !this.standingOnSolid) {
      this.jumpBuf = 0;
      b.dropping = true;
      b.y += 2;
      b.onGround = false;
    } else if (this.jumpBuf > 0 && (canGroundJump || canWallJump || this.airJumpsLeft > 0)) {
      this.jumpBuf = 0;
      if (canWallJump) {
        b.vx = -b.wallDir * PLAYER.wallJumpHSpeed;
        b.vy = PLAYER.wallJumpVSpeed;
        this.facing = b.wallDir === 1 ? -1 : 1;
        this.justWallJumped = true;
        this.events.wallJumped = true;
        this.wallJumpLockT = PLAYER.wallJumpLock;
      } else {
        b.vy = PLAYER.jumpSpeed * (canGroundJump ? 1 : 0.94);
        if (!canGroundJump) {
          this.airJumpsLeft--;
          this.events.airJumped = true;
        } else {
          this.events.jumped = true;
        }
        this.justJumped = true;
        this.wallJumpLockT = 0;
      }
      this.jumpAscending = true;
      this.superDashGrace = 0;
      b.onGround = false;
      this.coyote = 0;
    }

    // 松开跳跃键 → 一次性截断上升（可变跳高）。
    // 只作用于玩家自己发起的跳跃/蹬墙跳：弹跳板、上冲等外部冲量不受跳键影响。
    if (this.jumpAscending && !input.jumpHeld) {
      if (b.vy < 0) b.vy *= PLAYER.jumpReleaseCut;
      this.jumpAscending = false;
    }

    // 重力由 physics-engine 在 world.step() 内施加（GRAVITY、终端速度、贴墙下滑在 physicsStep 里约束）
    this.physicsStep(dt, false);

    // 下冲在宽限期内落地 → 超级冲刺（避免冲刺计时差一帧就整个机关失效）
    if (this.superDashGrace > 0 && this.dashDY > 0 && b.onGround) this.applySuperdash();
    if (b.vy >= 0) this.jumpAscending = false;

    // ---------- 状态 ----------
    if (b.onGround) {
      this.coyote = PLAYER.coyoteTime;
      this.airJumpsLeft = this.maxAirJumps;
      this.jumpAscending = false;
      this.state = Math.abs(b.vx) > 10 ? 'run' : 'idle';
    } else if (b.onWall) {
      this.state = 'wall-slide';
    } else {
      this.state = 'air';
    }
  }

  /** 方向键制冲刺：读取按住的方向键决定方向；无方向则沿 facing 水平冲 */
  private startDash(input: FrameInput) {
    let dx = 0;
    let dy = 0;
    if (input.left) dx -= 1;
    if (input.right) dx += 1;
    if (input.up) dy -= 1;
    if (input.down) dy += 1;
    if (dx === 0 && dy === 0) dx = this.facing; // 无方向 → 朝向

    const len = Math.hypot(dx, dy);
    this.dashDX = dx / len;
    this.dashDY = dy / len;
    this.dashTimer = PLAYER.dashTime;
    this.body.vx = this.dashDX * PLAYER.dashSpeed;
    this.body.vy = this.dashDY * PLAYER.dashSpeed;
    this.state = 'dash';
    this.events.dashed = true;
    this.events.dashDX = this.dashDX;
    this.events.dashDY = this.dashDY;
    this.jumpAscending = false;
    this.wallJumpLockT = 0;
    this.superDashGrace = 0;
  }

  private stepDash(dt: number) {
    const b = this.body;
    const wasGrounded = b.onGround;
    // 冲刺计时只在这里扣一次（旧实现 fixedStep 顶部也扣一次，导致冲刺只有一半时长）
    this.dashTimer -= dt;
    b.vx = this.dashDX * PLAYER.dashSpeed;
    b.vy = this.dashDY * PLAYER.dashSpeed;
    // 冲刺帧不走重力（与旧版一致）：临时把引擎重力设 0，步进后恢复
    this.physicsStep(dt, true);

    // 下冲触地 → 超级冲刺
    if (this.dashDY > 0 && b.onGround) {
      this.applySuperdash();
      return;
    }

    // 空中冲刺落地即收招：不在落地后继续以 420px/s 滑行，落地立刻恢复操作
    if (!wasGrounded && b.onGround) {
      this.finishDash(true);
      return;
    }

    if (this.dashTimer <= 0) this.finishDash();
  }

  /** 冲刺收尾：保留部分动量；下冲收尾给一小段宽限，落地仍可触发超级冲刺 */
  private finishDash(landed = false) {
    const b = this.body;
    if (this.dashDY === 0) {
      // 水平冲刺：保留水平动量
      b.vx = this.dashDX * PLAYER.maxRunSpeed * 0.9;
      b.vy = 0;
    } else {
      // 上/下/斜向：保留部分冲刺速度
      b.vx = this.dashDX * PLAYER.dashSpeed * PLAYER.dashEndKeep;
      b.vy = this.dashDY * PLAYER.dashSpeed * PLAYER.dashEndKeep;
      if (this.dashDY > 0) this.superDashGrace = PLAYER.superdashGrace;
    }
    if (landed) b.vy = 0;
    this.dashTimer = 0;
    this.state = 'air';
  }

  /** 下冲触地：沿 facing 向前弹射（速度高于跑速上限，由 overspeedDecel 自然回落） */
  private applySuperdash() {
    const b = this.body;
    b.vx = this.facing * PLAYER.maxRunSpeed * PLAYER.superdashMult;
    b.vy = 0;
    this.dashTimer = 0;
    this.superDashGrace = 0;
    this.jumpAscending = false;
    this.state = b.onGround ? 'run' : 'air';
    this.events.superdashed = true;
  }

  // ---------- 引擎同步 ----------

  /** 外部改了 body 字段（如仿真 probe 放置、机关改速度）后，手动把状态写进 Matter 刚体 */
  syncBody() {
    this.syncToMatter();
  }

  /** 把控制器里的位置/速度写入 Matter 玩家刚体（引擎每步从 body.position/velocity 出发） */
  private syncToMatter() {
    const b = this.body;
    this.physics.world.setPosition(this.mb, b.x + b.w / 2, b.y + b.h / 2);
    this.physics.world.setVelocityPx(this.mb, b.vx, b.vy);
  }

  /**
   * 推进一个固定步的物理：同步状态 → 开关单向平台 → world.step() → 读回位置/速度/接触。
   * noGravity=true 用于冲刺帧（引擎重力临时置 0）。
   */
  private physicsStep(dt: number, noGravity: boolean) {
    const b = this.body;
    const world = this.physics.world;

    if (!noGravity) {
      // 终端速度：引擎本步会给 vy 再加 GRAVITY*dt，所以先把「步后值」钳到 MAX_FALL
      const cap = MAX_FALL - GRAVITY * dt;
      if (b.vy > cap) b.vy = Math.max(0, cap);
      // 贴墙下滑减速：把步后 vy 钳到 wallSlideSpeed
      if (b.onWall && !b.onGround && b.vy + GRAVITY * dt > PLAYER.wallSlideSpeed) {
        b.vy = PLAYER.wallSlideSpeed - GRAVITY * dt;
      }
    }

    this.syncToMatter();
    this.physics.updateOneWay(this.mb, b.dropping);

    const wasGround = b.onGround;
    const preStepVy = b.vy;
    if (noGravity) world.setGravityPx(0);
    world.step();
    if (noGravity) world.setGravityPx(GRAVITY);

    // Matter 0.20 的 positionImpulse 是跨步热启动的穿透修正。我们每步都由控制器重写
    // 位置/速度，若不归零，旧碰撞的修正量会在之后没有碰撞的步骤里继续平移刚体
    // （表现为贴着墙角起跳时 y 被卡住不动）。读完本步结果后清掉。
    this.mb.positionImpulse.x = 0;
    this.mb.positionImpulse.y = 0;

    // 读回引擎里的结果（position 为刚体中心）
    const p = this.mb.position;
    const v = this.mb.velocity;
    b.x = p.x - b.w / 2;
    b.y = p.y - b.h / 2;
    b.vx = v.x * PX_PER_SECOND;
    b.vy = v.y * PX_PER_SECOND;
    if (b.vy > MAX_FALL) b.vy = MAX_FALL;

    // 接触法线：ny<0 是支撑（地面），|nx| 大是墙（法线指向玩家，所以墙在 -nx 一侧）
    const contacts = world.contacts(this.mb);
    let grounded = false;
    let onWall = false;
    let wallDir = 0;
    let solidGround = false;
    for (const c of contacts) {
      if (-c.ny >= 0.5) {
        grounded = true;
        if (c.body.plugin && c.body.plugin.kind === 'solid') solidGround = true;
      } else if (Math.abs(c.nx) >= 0.5) {
        onWall = true;
        wallDir = c.nx < 0 ? 1 : -1;
      }
    }
    b.onGround = grounded;
    this.standingOnSolid = solidGround;
    b.onWall = onWall;
    b.wallDir = onWall ? wallDir : 0;

    if (grounded) {
      if (!wasGround) {
        this.justLanded = true;
        this.events.landed = true;
        this.events.landImpactVy = Math.max(this.events.landImpactVy, preStepVy);
      }
      b.dropping = false;
      this.jumpAscending = false;
    } else if (b.dropping && !this.physics.playerOverlapsOneWay(b.x, b.y, b.w, b.h)) {
      b.dropping = false;
    }
  }

  consumeLanded() {
    const v = this.justLanded;
    this.justLanded = false;
    return v;
  }
  consumeWallJumped() {
    const v = this.justWallJumped;
    this.justWallJumped = false;
    return v;
  }
  consumeJumped() {
    const v = this.justJumped;
    this.justJumped = false;
    return v;
  }

  /** 清空跳跃缓冲（bot 决策前后调用，避免上一次未消费的输入污染下一次决策） */
  clearJumpBuffer() {
    this.jumpBuf = 0;
    this.pendingJump = false;
  }

  /** 外部竖直冲量（弹跳板等）触发后调用：不要被“松键截断”误伤 */
  clearJumpCut() {
    this.jumpAscending = false;
  }

  get tileX() {
    return Math.floor(this.cx / TILE);
  }
  get tileY() {
    return Math.floor(this.cy / TILE);
  }

  // ---------- 仿真用快照（同一世界内回溯，避免每次 lookahead 重建世界） ----------

  snapshot(): PlayerSnapshot {
    return {
      body: { ...this.body },
      state: this.state,
      facing: this.facing,
      coyote: this.coyote,
      jumpBuf: this.jumpBuf,
      airJumpsLeft: this.airJumpsLeft,
      dashCharges: this.dashCharges,
      dashTimer: this.dashTimer,
      dashDX: this.dashDX,
      dashDY: this.dashDY,
      justLanded: this.justLanded,
      justWallJumped: this.justWallJumped,
      justJumped: this.justJumped,
      jumpAscending: this.jumpAscending,
      wallJumpLockT: this.wallJumpLockT,
      superDashGrace: this.superDashGrace,
      pendingJump: this.pendingJump,
      pendingDash: this.pendingDash,
      accumulator: this.accumulator,
      standingOnSolid: this.standingOnSolid,
    };
  }

  restore(s: PlayerSnapshot) {
    Object.assign(this.body, s.body);
    this.state = s.state;
    this.facing = s.facing;
    this.coyote = s.coyote;
    this.jumpBuf = s.jumpBuf;
    this.airJumpsLeft = s.airJumpsLeft;
    this.dashCharges = s.dashCharges;
    this.dashTimer = s.dashTimer;
    this.dashDX = s.dashDX;
    this.dashDY = s.dashDY;
    this.justLanded = s.justLanded;
    this.justWallJumped = s.justWallJumped;
    this.justJumped = s.justJumped;
    this.jumpAscending = s.jumpAscending;
    this.wallJumpLockT = s.wallJumpLockT;
    this.superDashGrace = s.superDashGrace;
    this.pendingJump = s.pendingJump;
    this.pendingDash = s.pendingDash;
    this.accumulator = s.accumulator;
    this.standingOnSolid = s.standingOnSolid;
    // 把回溯后的位置/速度写回 Matter 刚体；下一次 world.step() 会重算接触对
    this.syncToMatter();
    this.physics.updateOneWay(this.mb, this.body.dropping);
  }
}
