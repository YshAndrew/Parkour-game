/* ============================================================
 * AABB Platformer Engine —— 从 Parkour-game 抽离的旧版自研 AABB 引擎
 * ============================================================
 * 与 physics-engine 的定位相同：纯逻辑、无依赖、无构建步骤、浏览器 / ESM / CommonJS 通用。
 * 内容：原来的 Platformer 手感状态机 + 它依赖的 PLAYER/GRAVITY/MAX_FALL 参数。
 * 文件：aabb-engine.js（UMD）/ aabb-engine.mjs（ESM 包装）/ README.md
 *
 * 用法：
 *   <script src="aabb-engine.js"></script>  →  window.AABBPlatformer
 *   import { Platformer } from './aabb-engine.mjs';
 *   const { Platformer } = require('./aabb-engine.js');
 * ============================================================ */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.AABBPlatformer = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  /** 与 Parkour-game src/core/config.ts 的 PLAYER 完全一致的手感参数（可被 options.tuning 覆盖） */
  var DEFAULT_TUNING = {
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
    coyoteTime: 0.09,
    jumpBuffer: 0.1,
    dashSpeed: 420,
    dashTime: 0.14,
    dashEndKeep: 0.6,
    superdashMult: 1.6,
    wallSlideSpeed: 120,
  };

  var TILE = 16;
  var GRAVITY = 1600;
  var MAX_FALL = 720;

  /**
   * @param {number} x 初始中心 x（通常随后调用 respawn(cx, cy)）
   * @param {number} y 初始中心 y
   * @param {object} [options]
   *   - tuning: 覆盖 DEFAULT_TUNING 的任意字段
   *   - gravity / maxFall / tile: 覆盖全局常量
   *   - doubleJump / doubleDash: 原 Settings 的两个开关（默认 false）
   */
  function Platformer(x, y, options) {
    options = options || {};
    this.tuning = Object.assign({}, DEFAULT_TUNING, options.tuning || {});
    this.gravity = options.gravity != null ? +options.gravity : GRAVITY;
    this.maxFall = options.maxFall != null ? +options.maxFall : MAX_FALL;
    this.tile = options.tile != null ? +options.tile : TILE;
    this.doubleJump = !!options.doubleJump;
    this.doubleDash = !!options.doubleDash;

    this.state = 'idle';
    this.facing = 1;
    this.body = {
      x: x - this.tuning.width / 2,
      y: y - this.tuning.height / 2,
      w: this.tuning.width,
      h: this.tuning.height,
      vx: 0,
      vy: 0,
      onGround: false,
      onWall: false,
      wallDir: 0,
      dropping: false,
    };
    this.coyote = 0;
    this.jumpBuf = 0;
    this.airJumpsLeft = 0;
    this.dashCharges = 1;
    this.dashTimer = 0;
    this.dashDX = 0;
    this.dashDY = 0;
    this.justLanded = false;
    this.justWallJumped = false;
    this.justJumped = false;
  }

  /** 二段跳次数（开关，默认关） */
  Object.defineProperty(Platformer.prototype, 'maxAirJumps', {
    get: function () { return this.doubleJump ? 1 : 0; },
  });
  /** 冲刺充能上限（开关，默认 1 次/段滞空） */
  Object.defineProperty(Platformer.prototype, 'maxDashCharges', {
    get: function () { return this.doubleDash ? 2 : 1; },
  });

  Object.defineProperty(Platformer.prototype, 'cx', {
    get: function () { return this.body.x + this.body.w / 2; },
  });
  Object.defineProperty(Platformer.prototype, 'cy', {
    get: function () { return this.body.y + this.body.h / 2; },
  });
  Object.defineProperty(Platformer.prototype, 'tileX', {
    get: function () { return Math.floor(this.cx / this.tile); },
  });
  Object.defineProperty(Platformer.prototype, 'tileY', {
    get: function () { return Math.floor(this.cy / this.tile); },
  });

  Platformer.prototype.respawn = function (x, y) {
    this.body.x = x - this.body.w / 2;
    this.body.y = y - this.body.h / 2;
    this.body.vx = 0;
    this.body.vy = 0;
    this.state = 'idle';
    this.coyote = 0;
    this.jumpBuf = 0;
    this.dashTimer = 0;
    this.airJumpsLeft = this.maxAirJumps;
    this.dashCharges = this.maxDashCharges;
  };

  /**
   * 推进一帧。
   * @param {{left:boolean,right:boolean,up:boolean,jumpHeld:boolean,jumpPressed:boolean,dashPressed:boolean,down:boolean}} input
   * @param {number} dt 秒
   * @param {{isSolid:(r:{x:number,y:number,w:number,h:number})=>boolean, oneWayTop:(r:{x:number,y:number,w:number,h:number})=>number|null}} world
   */
  Platformer.prototype.step = function (input, dt, world) {
    var PLAYER = this.tuning;
    var b = this.body;
    this.justLanded = false;
    this.justWallJumped = false;
    this.justJumped = false;

    if (this.state === 'dead' || this.state === 'win') {
      b.vx = 0;
      return;
    }

    this.coyote -= dt;
    this.jumpBuf -= dt;
    this.dashTimer -= dt;

    // 冲刺充能恢复：触地 / 触墙（Celeste 式）
    if (b.onGround || b.onWall) this.dashCharges = this.maxDashCharges;

    if (input.jumpPressed) this.jumpBuf = PLAYER.jumpBuffer;
    if (input.dashPressed && this.dashCharges > 0 && this.dashTimer <= 0) {
      this.startDash(input);
      this.dashCharges--;
    }

    if (this.dashTimer > 0) {
      this.stepDash(dt, world);
      return;
    }

    // ---------- 水平 ----------
    var accel = b.onGround ? PLAYER.runAccel : PLAYER.runAccel * PLAYER.airAccelMult;
    var decel = b.onGround ? PLAYER.runDecel : PLAYER.runDecel * PLAYER.airDecelMult;

    if (input.left && !input.right) {
      b.vx = Math.max(b.vx - accel * dt, -PLAYER.maxRunSpeed);
      this.facing = -1;
    } else if (input.right && !input.left) {
      b.vx = Math.min(b.vx + accel * dt, PLAYER.maxRunSpeed);
      this.facing = 1;
    } else {
      var d = decel * dt;
      b.vx = Math.abs(b.vx) <= d ? 0 : b.vx - Math.sign(b.vx) * d;
    }

    // ---------- 跳跃 ----------
    var canGroundJump = b.onGround || this.coyote > 0;
    var canWallJump = !b.onGround && b.onWall;

    // 下 + 跳：下穿单向平台（只有脚下不是实心地面时才生效）
    var standingOnSolid = world.isSolid({ x: b.x, y: b.y + b.h, w: b.w, h: 2 });
    if (this.jumpBuf > 0 && input.down && b.onGround && !standingOnSolid) {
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
      } else {
        b.vy = PLAYER.jumpSpeed * (canGroundJump ? 1 : 0.94);
        if (!canGroundJump) this.airJumpsLeft--;
        this.justJumped = true;
      }
      b.onGround = false;
      this.coyote = 0;
    }

    // 松开跳跃键 → 截断上升（可变跳高）
    if (!input.jumpHeld && b.vy < 0) b.vy *= 0.92;

    // ---------- 重力 ----------
    b.vy = Math.min(b.vy + this.gravity * dt, this.maxFall);

    // 贴墙下滑减速
    if (b.onWall && !b.onGround && b.vy > PLAYER.wallSlideSpeed) {
      b.vy = Math.max(b.vy - this.gravity * 2.2 * dt, PLAYER.wallSlideSpeed);
    }

    // ---------- 位移与碰撞 ----------
    this.moveAndCollide(dt, world);

    // ---------- 状态 ----------
    if (b.onGround) {
      this.coyote = PLAYER.coyoteTime;
      this.airJumpsLeft = this.maxAirJumps;
      this.state = Math.abs(b.vx) > 10 ? 'run' : 'idle';
    } else if (b.onWall) {
      this.state = 'wall-slide';
    } else {
      this.state = 'air';
    }
  };

  /** 方向键制冲刺：读取按住的方向键决定方向；无方向则沿 facing 水平冲 */
  Platformer.prototype.startDash = function (input) {
    var PLAYER = this.tuning;
    var dx = 0;
    var dy = 0;
    if (input.left) dx -= 1;
    if (input.right) dx += 1;
    if (input.up) dy -= 1;
    if (input.down) dy += 1;
    if (dx === 0 && dy === 0) dx = this.facing; // 无方向 → 朝向

    var len = Math.hypot(dx, dy);
    this.dashDX = dx / len;
    this.dashDY = dy / len;
    this.dashTimer = PLAYER.dashTime;
    this.body.vx = this.dashDX * PLAYER.dashSpeed;
    this.body.vy = this.dashDY * PLAYER.dashSpeed;
    this.state = 'dash';
  };

  Platformer.prototype.stepDash = function (dt, world) {
    var PLAYER = this.tuning;
    var b = this.body;
    this.dashTimer -= dt;
    b.vx = this.dashDX * PLAYER.dashSpeed;
    b.vy = this.dashDY * PLAYER.dashSpeed;
    this.moveAndCollide(dt, world);

    // 下冲触地 → 超级冲刺（结束冲刺并沿 facing 向前弹射）
    if (this.dashDY > 0 && b.onGround) {
      b.vx = this.facing * PLAYER.maxRunSpeed * PLAYER.superdashMult;
      b.vy = 0;
      this.dashTimer = 0;
      this.state = b.onGround ? 'run' : 'air';
      return;
    }

    if (this.dashTimer <= 0) {
      if (this.dashDY === 0) {
        // 水平冲刺：沿用原收尾（保留水平动量）
        b.vx = this.dashDX * PLAYER.maxRunSpeed * 0.9;
        b.vy = 0;
      } else {
        // 上/下/斜向：保留部分冲刺速度（上冲有小跳、下冲快速下坠）
        b.vx = this.dashDX * PLAYER.dashSpeed * PLAYER.dashEndKeep;
        b.vy = this.dashDY * PLAYER.dashSpeed * PLAYER.dashEndKeep;
      }
      this.state = 'air';
    }
  };

  /** AABB：先水平后垂直，撞实心则贴边停下；单向平台只在下落时落脚 */
  Platformer.prototype.moveAndCollide = function (dt, world) {
    var PLAYER = this.tuning;
    var b = this.body;
    b.onWall = false;
    b.wallDir = 0;

    // 移动前就已嵌入地形？（例如出生点偏移、被移动平台推入墙体）
    // 这种情况必须交给 Y 轴向上解卡，绝不能在 X 轴上把角色横向挤飞。
    var wasStuck = world.isSolid(b);

    // X（b.onGround 此刻仍是上帧值，用于判断是否允许贴墙）
    b.x += b.vx * dt;
    if (!wasStuck && world.isSolid(b)) {
      var dir = Math.sign(b.vx) || 1;
      while (world.isSolid(b)) b.x -= dir * 0.5;
      b.vx = 0;
      if (!b.onGround) {
        b.onWall = true;
        b.wallDir = dir;
      }
    }

    // Y
    var prevBottom = b.y + b.h;
    var wasGround = b.onGround;
    b.onGround = false;
    b.y += b.vy * dt;

    if (wasStuck && world.isSolid(b)) {
      // 向上解卡：最多抬升 3 格，避免卡在方块里
      var guard = 0;
      while (world.isSolid(b) && guard++ < 3 * this.tile) b.y -= 1;
      b.vy = 0;
      b.onGround = true;
      if (!wasGround) this.justLanded = true;
    } else if (world.isSolid(b)) {
      var dirY = Math.sign(b.vy) || 1;
      while (world.isSolid(b)) b.y -= dirY * 0.5;
      if (dirY > 0) {
        b.onGround = true;
        if (!wasGround) this.justLanded = true;
      }
      b.vy = 0;
      b.dropping = false;
    } else if (b.vy >= 0) {
      if (b.dropping) {
        if (world.oneWayTop(b) === null) b.dropping = false;
      } else {
        var top = world.oneWayTop(b);
        if (top !== null && prevBottom <= top + 2) {
          b.y = top - b.h;
          b.vy = 0;
          b.onGround = true;
          if (!wasGround) this.justLanded = true;
        }
      }
    }
  };

  Platformer.prototype.consumeLanded = function () {
    var v = this.justLanded;
    this.justLanded = false;
    return v;
  };
  Platformer.prototype.consumeWallJumped = function () {
    var v = this.justWallJumped;
    this.justWallJumped = false;
    return v;
  };
  Platformer.prototype.consumeJumped = function () {
    var v = this.justJumped;
    this.justJumped = false;
    return v;
  };

  /** 清空跳跃缓冲（bot 决策前后调用，避免上一次未消费的输入污染下一次决策） */
  Platformer.prototype.clearJumpBuffer = function () {
    this.jumpBuf = 0;
  };

  function createPlatformer(x, y, options) { return new Platformer(x, y, options); }

  return {
    Platformer: Platformer,
    createPlatformer: createPlatformer,
    DEFAULT_TUNING: DEFAULT_TUNING,
    TILE: TILE,
    GRAVITY: GRAVITY,
    MAX_FALL: MAX_FALL,
  };
});
