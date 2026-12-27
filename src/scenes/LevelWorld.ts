/**
 * 共享关卡世界：把「碰撞网格 + 实体 + 玩家 + 机关判定 + 死亡/通关流程」从
 * GameScene（正式游玩）与 PlayScene（编辑器试玩）中抽出来，两处共用同一份逻辑，
 * 保证手感与判定口径完全一致（编辑器所见即所得）。
 *
 * 视觉层：「暮色苔岩遗迹」精灵与程序化动画（序列帧切换 + 挤压拉伸 + 残影 + 粒子 + 辉光），
 * 不改动任何碰撞网格、物理参数或触发判定框。
 */

import Phaser from 'phaser';
import { FEEL, PLAYER, TILE } from '../core/config';
import { Audio } from '../core/audio';
import { Input } from '../core/controls';
import { GridPhysics } from '../core/grid-physics';
import { Platformer } from '../core/physics-player';
import { applyRide, shouldRide } from '../core/mover-ride';
import type { Rect } from '../core/physics-player';
import { standPos } from '../core/map-format';
import type { ParsedLevel } from '../core/map-format';
import { THEME_ART, ensureHeroAnims, resolveTheme } from '../render/levelArt';
import type { ArtTheme } from '../render/levelArt';

export interface Coin {
  sprite: Phaser.GameObjects.Image;
  x: number;
  y: number;
  phase: number;
  taken: boolean;
}
export interface Checkpoint {
  x: number;
  y: number;
  tileX: number;
  tileY: number;
  flag: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  activated: boolean;
}
export interface Mover {
  rect: Rect;
  gfx: Phaser.GameObjects.Image;
  axis: 'x' | 'y';
  origin: number;
  range: number;
  speed: number;
  t: number;
  dx: number;
  dy: number;
  /** 本帧是否判定为乘坐（物理步进后据此应用位移） */
  riding?: boolean;
}

export type WorldState = 'playing' | 'dead' | 'win';

export interface WorldHooks {
  /** 玩家死亡时回调（deaths = 累计死亡数） */
  onDied?: (deaths: number) => void;
  /** 通关时回调（毫秒 / 死亡 / 本关金币 / 金币总数） */
  onWin?: (ms: number, deaths: number, coins: number, totalCoins: number) => void;
  /** 每帧推进回调 */
  onTick?: (ms: number, deaths: number, coins: number, totalCoins: number) => void;
}

export interface LevelWorldOptions {
  theme?: ArtTheme;
  lavaSpots?: Array<{ x: number; y: number }>;
  lanternGlows?: Array<{ x: number; y: number }>;
  /** 主线剧情战役开关：控制钱包入账等主线专属回调（编辑器/无限模式关闭） */
  campaign?: boolean;
  /** 皮肤残影主色（null/undefined = 默认金青双色） */
  trailColor?: number | null;
  onCoinCollected?: (tileX: number, tileY: number) => void;
  onCheckpointActivated?: (orderedIndex: number, x: number, y: number) => void;
}

/** 死亡后自动重生的延迟（秒） */
const DEATH_RESPAWN_S = 0.38;
/** 像素序列图脚底锚点（finish.json anchor.y = 58 / 64） */
const FOOT_ANCHOR = 58 / 64;
const FEET_Y = PLAYER.height / 2;

export class LevelWorld {
  /** 由 buildPlayer() 在构造函数中初始化（useDefineForClassFields 下无法在方法内写 readonly） */
  player!: Platformer;
  playerGfx!: Phaser.GameObjects.Container;
  playerSprite!: Phaser.GameObjects.Sprite;
  playerShadow!: Phaser.GameObjects.Graphics;
  readonly ctl = new Input();
  readonly theme: ArtTheme;

  coins: Coin[] = [];
  checkpoints: Checkpoint[] = [];
  movers: Mover[] = [];
  private exitRects: Phaser.Geom.Rectangle[] = [];
  private solids: boolean[][] = [];
  private platforms: boolean[][] = [];
  private gridPhysics!: GridPhysics;

  private portalGlows: Phaser.GameObjects.Image[] = [];
  private portalSprites: Phaser.GameObjects.Image[] = [];
  private lanternGlows: Phaser.GameObjects.Image[] = [];
  private lavaSpots: Array<{ x: number; y: number }> = [];
  private bounces: Array<{
    img: Phaser.GameObjects.Image;
    animT: number;
    cdT: number;
  }> = [];
  private boosts: Array<{
    img: Phaser.GameObjects.Image;
    cx: number;
    dir: number;
    cdT: number;
  }> = [];
  private boostDots: Array<{
    img: Phaser.GameObjects.Image;
    cx: number;
    cy: number;
    dir: number;
    offset: number;
  }> = [];
  private fxSquare!: Phaser.GameObjects.Particles.ParticleEmitter;
  private fxStar!: Phaser.GameObjects.Particles.ParticleEmitter;
  private fxMote!: Phaser.GameObjects.Particles.ParticleEmitter;

  // 程序化动画状态
  private visTime = 0;
  private prevOnGround = true;
  private prevVy = 0;
  private stretchT = 0;
  private squashT = 0;
  private runStepT = 0;
  private wallDustT = 0;
  private ghostT = 0;
  private moteT = 0;
  private emberT = 0;
  private portalStarT = 0;
  private hitstopT = 0;
  private heroBaseVisible = true;

  state: WorldState = 'playing';
  elapsed = 0;
  deaths = 0;
  coinsTaken = 0;

  /** 当前帧的 hooks（update 每帧写入；供键盘等场景外部调用 kill 时取用） */
  private hooks: WorldHooks = {};
  private respawnPoint = { x: 0, y: 0 };
  private deadTimer = 0;
  private opts: LevelWorldOptions;
  private orderedCheckpoints: Checkpoint[] = [];
  private trailColor: number | null;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly level: ParsedLevel,
    options: LevelWorldOptions = {},
  ) {
    this.opts = options;
    this.trailColor = options.trailColor ?? null;
    this.theme = resolveTheme(options.theme ?? level.theme);
    this.lavaSpots = options.lavaSpots ?? [];
    this.buildCollisionGrids();
    this.buildParticles();
    this.buildEntities();
    // C 与回响映射唯一顺序：x 升序，同 x 按 y 降序
    this.orderedCheckpoints = [...this.checkpoints].sort((a, b) =>
      a.tileX !== b.tileX ? a.tileX - b.tileX : b.tileY - a.tileY,
    );
    this.buildPlayer();

    for (const lp of options.lanternGlows ?? []) {
      const g = scene.add
        .image(lp.x, lp.y, 'art:world', 'glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xffb856)
        .setAlpha(0.22)
        .setScale(0.42)
        .setDepth(1);
      this.lanternGlows.push(g);
    }
  }

  /** 当前复活点（初始为出生点，踩检查点后更新） */
  get spawn() {
    return { ...this.respawnPoint };
  }

  get totalCoins() {
    return this.level.totalCoins;
  }

  /** 开始/重开一关：清零统计并从出生点复活 */
  start() {
    this.elapsed = 0;
    this.deaths = 0;
    this.coinsTaken = 0;
    this.state = 'playing';
    this.respawn(this.level.spawn.x, this.level.spawn.y);
  }

  // ---------- 碰撞 ----------

  private buildCollisionGrids() {
    const { width, height, grid } = this.level;
    this.solids = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => grid[y][x] === 'solid'),
    );
    this.platforms = Array.from({ length: height }, (_, y) =>
      Array.from({ length: width }, (_, x) => grid[y][x] === 'platform'),
    );
    this.gridPhysics = new GridPhysics(
      width,
      height,
      (x, y) => this.solids[y]?.[x] === true,
      (x, y) => this.platforms[y]?.[x] === true,
      this.level.physics,
    );
  }

  // ---------- 视觉构建 ----------

  private buildParticles() {
    const scene = this.scene;
    this.fxSquare = scene.add
      .particles(0, 0, 'px', {
        emitting: false,
        speed: { min: 35, max: 130 },
        gravityY: 420,
        lifespan: { min: 240, max: 520 },
        scale: { start: 1.15, end: 0.15 },
      })
      .setDepth(30);
    this.fxStar = scene.add
      .particles(0, 0, 'art:world', {
        frame: 'star',
        emitting: false,
        speed: { min: 25, max: 95 },
        gravityY: 90,
        lifespan: { min: 320, max: 650 },
        scale: { start: 0.95, end: 0 },
        alpha: { start: 1, end: 0 },
      })
      .setDepth(31);
    this.fxMote = scene.add
      .particles(0, 0, 'px', {
        emitting: false,
        speedX: { min: -9, max: 9 },
        speedY: { min: -15, max: -5 },
        lifespan: 2600,
        scale: { start: 0.5, end: 0.1 },
        alpha: { start: 0.55, end: 0 },
      })
      .setDepth(-2);
  }

  private buildEntities() {
    const scene = this.scene;
    // 金币：叶纹金币 + 3D 翻转与悬浮（拾取判定用固定中心矩形，不受缩放影响）
    this.level.coins.forEach((c, i) => {
      const img = scene.add.image(c.x, c.y, 'art:world', 'coin').setDepth(3);
      this.coins.push({ sprite: img, x: c.x, y: c.y, phase: i * 0.85, taken: false });
    });

    // 检查点 / 移动平台
    for (let y = 0; y < this.level.height; y++) {
      for (let x = 0; x < this.level.width; x++) {
        const kind = this.level.grid[y][x];
        const px = x * TILE + TILE / 2;
        const py = y * TILE + TILE / 2;

        if (kind === 'checkpoint') {
          const flag = scene.add
            .image(px, py + 8, 'art:world', 'checkpoint-post')
            .setOrigin(0.5, 1)
            .setDepth(2);
          const glow = scene.add
            .image(px - 2, py - 12, 'art:world', 'glow')
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(0xffbe55)
            .setAlpha(0)
            .setScale(0.62)
            .setDepth(2);
          this.checkpoints.push({ x: px, y: py, tileX: x, tileY: y, flag, glow, activated: false });
        }

        if (kind === 'bounce') {
          // 底部锚定在格子底边，踩压时向下压缩不悬空（坐标与静态帧完全一致）
          const img = scene.add
            .image(x * TILE, (y + 1) * TILE, 'art:world', 'bounce')
            .setOrigin(0, 1)
            .setDepth(2);
          this.bounces.push({ img, animT: 0, cdT: 0 });
        }

        if (kind === 'boost-right' || kind === 'boost-left') {
          const dir = kind === 'boost-right' ? 1 : -1;
          const img = scene.add
            .image(x * TILE, y * TILE, 'art:world', kind === 'boost-right' ? 'boost-right' : 'boost-left')
            .setOrigin(0, 0)
            .setDepth(2);
          this.boosts.push({ img, cx: px, dir, cdT: 0 });
          for (let k = 0; k < 2; k++) {
            const dot = scene.add
              .image(px, py + 4, 'px')
              .setScale(2.5, 1.5)
              .setTint(0xfff1c4)
              .setBlendMode(Phaser.BlendModes.ADD)
              .setAlpha(0.75)
              .setDepth(3);
            this.boostDots.push({ img: dot, cx: px, cy: py + 4, dir, offset: k * 6 + (x % 3) * 1.5 });
          }
        }

        if (kind === 'moving' || kind === 'moving-v') {
          const w = TILE * 2.5; // 40，与 mover 帧一致
          const h = 10;
          const gfx = scene.add.image(px, py, 'art:world', 'mover').setDepth(2);
          this.movers.push({
            rect: { x: px - w / 2, y: py - h / 2, w, h },
            gfx,
            axis: kind === 'moving' ? 'x' : 'y',
            origin: kind === 'moving' ? px : py,
            range: TILE * 2,
            speed: 1.6, // 角速度 rad/s
            t: 0,
            dx: 0,
            dy: 0,
          });
        }
      }
    }

    // 出口传送门：苔岩拱门 + 呼吸暖金辉光
    for (const e of this.level.exits) {
      const glow = scene.add
        .image(e.x, e.y - 3, 'art:world', 'glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xffd27a)
        .setAlpha(0.36)
        .setScale(0.78)
        .setDepth(2);
      this.portalGlows.push(glow);
      const portalImg = scene.add
        .image(e.x, e.y + 11, 'art:world', 'portal')
        .setOrigin(0.5, 1)
        .setDepth(3);
      this.portalSprites.push(portalImg);
      this.exitRects.push(new Phaser.Geom.Rectangle(e.x - 6, e.y - 20, 12, 30));
    }
  }

  private buildPlayer() {
    ensureHeroAnims(this.scene);
    this.player = new Platformer(this.gridPhysics, this.level.spawn.x, this.level.spawn.y, this.level.physics);
    this.respawnPoint = { ...this.level.spawn };

    this.playerGfx = this.scene.add.container(this.player.cx, this.player.cy).setDepth(10);
    this.playerShadow = this.scene.add.graphics();
    this.playerShadow.fillStyle(0x000000, 0.24).fillEllipse(0, FEET_Y, 13, 3.5);
    this.playerSprite = this.scene.add
      .sprite(0, FEET_Y, 'art:hero', 0)
      .setOrigin(0.5, FOOT_ANCHOR);
    this.playerSprite.play('hero-idle');
    this.playerGfx.add([this.playerShadow, this.playerSprite]);
  }

  private respawn(x: number, y: number) {
    this.hitstopT = 0;
    this.player.respawn(x, y);
    this.playerGfx.setPosition(this.player.cx, this.player.cy);
    this.playerGfx.setScale(this.player.facing, 1);
    this.playerGfx.setAlpha(1);
    this.heroBaseVisible = true;
    this.playerSprite.setVisible(true);
    this.playerShadow.setVisible(true);
    this.stretchT = 0;
    this.squashT = 0;
    this.fxStar.explode(8, x, y - 4);
  }

  // ---------- 流程 ----------

  /** 请求死亡（触雷/掉出地图/R 键重开等）：立即进入 dead 态，计时后自动复活 */
  kill() {
    if (this.state !== 'playing') return;
    this.state = 'dead';
    this.deaths++;
    this.deadTimer = DEATH_RESPAWN_S;
    this.playerSprite.setVisible(false);
    this.playerShadow.setVisible(false);
    this.hitstopT = Math.max(this.hitstopT, FEEL.hitstopDeath);
    Audio.sfx('death');

    // 角色配色碎片 + 暖金星芒 + 轻震屏
    this.fxStar.explode(10, this.player.cx, this.player.cy);
    this.fxSquare.setParticleTint(0xf5b942);
    this.fxSquare.explode(8, this.player.cx, this.player.cy);
    this.fxSquare.setParticleTint(0x5d639c);
    this.fxSquare.explode(10, this.player.cx, this.player.cy);
    this.fxSquare.setParticleTint(0xeef2f5);
    this.fxSquare.explode(5, this.player.cx, this.player.cy);
    this.scene.cameras.main.shake(110, 0.005);

    this.hooks.onDied?.(this.deaths);
  }

  // ---------- 帧循环 ----------

  update(dt: number, hooks: WorldHooks = {}) {
    this.hooks = hooks;

    if (this.state === 'dead') {
      // 死亡顿帧期间先冻结复活倒计时，让碎片与死亡音先出效果
      if (this.hitstopT > 0) {
        this.hitstopT = Math.max(0, this.hitstopT - dt);
      } else {
        this.deadTimer -= dt;
      }
      if (this.deadTimer <= 0) {
        this.respawn(this.respawnPoint.x, this.respawnPoint.y);
        this.state = 'playing';
      }
      return;
    }
    if (this.state !== 'playing') return;

    // 打击感顿帧：只冻结 LevelWorld 的推进时钟（物理、移动平台、计时同步停顿），
    // 不改动 Platformer 的步进参数与 simulate 物理结果；顿帧中的按键不 clearJust，
    // 保留到顿帧结束后的第一帧消费（等效额外输入缓冲，手感更跟手）。
    if (this.hitstopT > 0) {
      this.hitstopT = Math.max(0, this.hitstopT - dt);
      return;
    }
    this.elapsed += dt;

    // 移动平台先行，并载人
    this.updateMovers(dt);

    const inp = {
      left: this.ctl.down('left'),
      right: this.ctl.down('right'),
      up: this.ctl.down('up'),
      jumpHeld: this.ctl.down('jump'),
      jumpPressed: this.ctl.just('jump'),
      dashPressed: this.ctl.just('dash'),
      down: this.ctl.down('down'),
    };
    this.ctl.clearJust();

    // physics-engine 固定 60Hz 步进：传入渲染帧间隔（ms），内部按累加器执行 0~N 步
    this.player.step(inp, dt * 1000);
    // 载人位移必须在物理步进之后应用，否则会被重力/碰撞抵消成抖动
    this.applyMoverCarry();

    this.playerGfx.setPosition(this.player.cx, this.player.cy);
    this.playerGfx.setScale(this.player.facing, 1);

    this.consumeActionEvents();

    this.checkHazards();
    this.checkCoins();
    this.checkCheckpoints();
    this.checkExit();

    if (this.player.cy > this.level.pixelHeight + 60) this.kill();

    hooks.onTick?.(Math.floor(this.elapsed * 1000), this.deaths, this.coinsTaken, this.level.totalCoins);
  }

  /** 把物理帧事件翻译为音效、顿帧与挤压拉伸（正式关卡与编辑器试玩共用） */
  private consumeActionEvents() {
    const ev = this.player.events;
    const b = this.player.body;
    if (ev.jumped) {
      Audio.sfx('jump');
      this.stretchT = Math.max(this.stretchT, 0.1);
    }
    if (ev.airJumped) {
      Audio.sfx('airJump');
      this.hitstopT = Math.max(this.hitstopT, FEEL.hitstopAirJump);
      this.stretchT = Math.max(this.stretchT, 0.13);
      this.fxStar.explode(4, this.player.cx, b.y + b.h - 1);
    }
    if (ev.wallJumped) {
      Audio.sfx('wallJump');
      this.hitstopT = Math.max(this.hitstopT, FEEL.hitstopWallJump);
      this.stretchT = Math.max(this.stretchT, 0.11);
    }
    if (ev.dashed) {
      Audio.sfx('dash');
      this.hitstopT = Math.max(this.hitstopT, FEEL.hitstopDash);
      this.squashT = Math.max(this.squashT, 0.1);
      if (this.trailColor !== null) {
        this.dustBurst(this.player.cx, b.y + b.h - 4, 6, this.trailColor);
      }
    }
    if (ev.superdashed) {
      Audio.sfx('superdash');
      this.hitstopT = Math.max(this.hitstopT, FEEL.hitstopSuperdash);
      this.squashT = Math.max(this.squashT, 0.14);
      this.dustBurst(this.player.cx, b.y + b.h, 8, 0xffd166);
      this.scene.cameras.main.shake(FEEL.shakeDurationMs, FEEL.shakeSuperdash);
    }
    if (ev.landed && ev.landImpactVy >= FEEL.heavyLandImpactVy) {
      Audio.sfx('land');
      this.hitstopT = Math.max(this.hitstopT, FEEL.hitstopHeavyLand);
    }
  }

  /** 纯视觉动画：在场景 update 中每帧调用一次（菜单/暂停/死亡时同样保持鲜活） */
  updateVisualOnly(dt: number) {
    this.visTime += dt;
    const t = this.visTime;
    const cam = this.scene.cameras.main;

    for (let i = 0; i < this.portalGlows.length; i++) {
      const g = this.portalGlows[i];
      g.setScale(0.76 + Math.sin(t * 3.4 + i) * 0.08);
      g.setAlpha(0.34 + Math.sin(t * 3.4 + i) * 0.1);
    }
    for (let i = 0; i < this.portalSprites.length; i++) {
      // 门体微脉动 + 金色碎星环绕上升
      this.portalSprites[i].setAlpha(0.9 + Math.sin(t * 5.2 + i * 1.3) * 0.1);
    }
    this.portalStarT -= dt;
    if (this.portalStarT <= 0 && this.level.exits.length > 0) {
      this.portalStarT = 0.24;
      const e = this.level.exits[Math.floor(Math.random() * this.level.exits.length)];
      if (Math.abs(e.x - cam.worldView.centerX) < 300 && Math.abs(e.y - cam.worldView.centerY) < 180) {
        this.fxStar.emitParticle(1, e.x + (Math.random() - 0.5) * 12, e.y + 2);
      }
    }

    // 弹跳板：踩压后阻尼弹簧回弹（体积守恒反向缩放）
    for (const bp of this.bounces) {
      if (bp.cdT > 0) bp.cdT = Math.max(0, bp.cdT - dt);
      if (bp.animT <= 0) {
        bp.img.setScale(1, 1);
        continue;
      }
      bp.animT = Math.max(0, bp.animT - dt);
      const elapsed = 0.26 - bp.animT;
      const k = Math.exp(-6.5 * elapsed) * Math.cos(elapsed * 30);
      const sy = 1 - 0.42 * k;
      bp.img.setScale(1 + (1 - sy) * 0.8, sy);
    }

    // 加速带：呼吸亮度 + 沿方向流动的金色能量点
    for (const bs of this.boosts) {
      if (bs.cdT > 0) bs.cdT = Math.max(0, bs.cdT - dt);
      bs.img.setAlpha(0.9 + Math.sin(t * 7 + bs.cx * 0.05) * 0.1);
    }
    for (const d of this.boostDots) {
      const travel = ((t * 18 + d.offset) % 12) - 6;
      d.img.setPosition(d.cx + travel * d.dir, d.cy);
      d.img.setAlpha(0.35 + 0.55 * Math.sin(((travel + 6) / 12) * Math.PI));
    }
    for (let i = 0; i < this.lanternGlows.length; i++) {
      this.lanternGlows[i].setAlpha(0.2 + Math.sin(t * 4.1 + i * 1.7) * 0.04);
    }

    // 环境孢子 / 萤光
    this.moteT -= dt;
    if (this.moteT <= 0) {
      this.moteT = 0.2;
      const info = THEME_ART[this.theme];
      this.fxMote.setParticleTint(info.moteTint);
      this.fxMote.emitParticle(
        1,
        cam.worldView.x + Math.random() * cam.worldView.width,
        cam.worldView.y + Math.random() * cam.worldView.height,
      );
    }

    // 岩浆上升火星
    this.emberT -= dt;
    if (this.emberT <= 0 && this.lavaSpots.length > 0) {
      this.emberT = 0.08;
      const s = this.lavaSpots[Math.floor(Math.random() * this.lavaSpots.length)];
      if (s && Math.abs(s.x - cam.worldView.centerX) < 290 && Math.abs(s.y - cam.worldView.centerY) < 170) {
        this.fxSquare.setParticleTint(0xff8c3a);
        this.fxSquare.emitParticle(1, s.x + (Math.random() - 0.5) * 12, s.y);
      }
    }

    // 金币翻转与悬浮
    for (const c of this.coins) {
      if (c.taken) continue;
      const ph = t * 3.4 + c.phase;
      const sx = Math.cos(ph);
      c.sprite.setScale(0.3 + 0.7 * Math.abs(sx), 1);
      c.sprite.y = c.y + Math.sin(t * 2.6 + c.phase) * 1.4;
    }

    this.updatePlayerSprite(dt);
  }

  private updatePlayerSprite(dt: number) {
    const p = this.player;
    const b = p.body;
    const s = this.playerSprite;
    const state = p.state;

    if (this.state === 'dead') {
      s.setVisible(false);
      this.playerShadow.setVisible(false);
      return;
    }
    if (!s.visible && this.heroBaseVisible) {
      s.setVisible(true);
      this.playerShadow.setVisible(true);
    }

    if (!this.prevOnGround && b.onGround) {
      if (this.prevVy > 150) {
        this.squashT = 0.13;
        this.dustBurst(p.cx, b.y + b.h, 6, 0x9a9484);
      }
    }
    if (this.prevOnGround && !b.onGround && b.vy < -80) {
      this.stretchT = 0.13;
      this.dustBurst(p.cx, b.y + b.h, 4, 0x9a9484);
    }
    this.prevOnGround = b.onGround;
    this.prevVy = b.vy;

    this.stretchT = Math.max(0, this.stretchT - dt);
    this.squashT = Math.max(0, this.squashT - dt);

    let key = 'hero-idle';
    let sx = 1;
    let sy = 1;

    if (state === 'dash') {
      key = 'hero-dash';
      sx = 1.2;
      sy = 0.84;
      this.ghostT -= dt;
      if (this.ghostT <= 0) {
        this.ghostT = 0.022;
        this.spawnGhost();
      }
    } else if (state === 'wall-slide') {
      key = 'hero-wall';
      const faceWall = b.wallDir !== 0 ? (b.wallDir === 1 ? 1 : -1) : p.facing;
      this.playerGfx.setScale(faceWall, 1);
      sx = 0.98;
      sy = 1.02;
      this.wallDustT -= dt;
      if (this.wallDustT <= 0) {
        this.wallDustT = 0.075;
        this.fxSquare.setParticleTint(0xb8b0a0);
        this.fxSquare.emitParticle(1, b.wallDir === 1 ? b.x + b.w + 1 : b.x - 1, p.cy + 3);
      }
    } else if (state === 'air') {
      if (b.vy < 25) {
        key = 'hero-jump';
        sy = 1.06;
        sx = 0.94;
      } else {
        key = 'hero-fall';
        sy = 0.98;
        sx = 1.02;
      }
    } else if (state === 'run') {
      key = 'hero-run';
      const ratio = Phaser.Math.Clamp(Math.abs(b.vx) / PLAYER.maxRunSpeed, 0.55, 1.55);
      if (s.anims.currentAnim?.key !== key) s.play(key);
      s.anims.timeScale = ratio;
      sx = 1.03;
      sy = 0.98;
      this.runStepT -= dt;
      if (this.runStepT <= 0) {
        this.runStepT = 0.17 / ratio;
        this.fxSquare.setParticleTint(0xb8b0a0);
        this.fxSquare.emitParticle(1, p.cx - p.facing * 4, b.y + b.h);
      }
    }

    if (this.squashT > 0) {
      const k = this.squashT / 0.13;
      sx *= 1 + 0.24 * k;
      sy *= 1 - 0.22 * k;
    }
    if (this.stretchT > 0) {
      const k = this.stretchT / 0.13;
      sx *= 1 - 0.13 * k;
      sy *= 1 + 0.15 * k;
    }

    if (key === 'hero-idle') {
      if (s.anims.currentAnim?.key !== key) s.play(key);
      const breath = Math.sin(this.visTime * 3.4) * 0.028;
      sy *= 1 + breath;
      sx *= 1 - breath * 0.5;
      s.anims.timeScale = 1;
    } else if (key !== 'hero-run') {
      if (s.anims.currentAnim?.key !== key) s.play(key);
      s.anims.timeScale = 1;
    }

    s.setScale(sx, sy);
    s.setPosition(0, FEET_Y);
  }

  setTrailColor(c: number | null) {
    this.trailColor = c;
  }

  /** 剧情关键物/排压铜盘触发时的金色星芒反馈 */
  burstStars(x: number, y: number) {
    this.fxStar.explode(14, x, y);
  }

  private spawnGhost() {
    const s = this.playerSprite;
    const tint = this.trailColor ?? (Math.random() < 0.5 ? 0xffc96b : 0x9fe8d8);
    const ghost = this.scene.add
      .image(this.playerGfx.x, this.playerGfx.y, 'art:hero', s.frame.name)
      .setOrigin(0.5, FOOT_ANCHOR)
      .setScale(this.playerGfx.scaleX * s.scaleX, s.scaleY)
      .setTint(tint)
      .setAlpha(0.48)
      .setDepth(9);
    this.scene.tweens.add({
      targets: ghost,
      alpha: 0,
      scaleX: ghost.scaleX * 0.88,
      scaleY: ghost.scaleY * 0.88,
      duration: 190,
      onComplete: () => ghost.destroy(),
    });
  }

  private dustBurst(x: number, y: number, count: number, tint: number) {
    this.fxSquare.setParticleTint(tint);
    this.fxSquare.emitParticle(count, x, y - 1);
  }

  private updateMovers(dt: number) {
    for (const m of this.movers) {
      m.t += dt;
      const off = Math.sin(m.t * m.speed) * m.range;
      const nx = m.axis === 'x' ? m.origin + off : m.rect.x + m.rect.w / 2;
      const ny = m.axis === 'y' ? m.origin + off : m.rect.y + m.rect.h / 2;
      m.dx = nx - (m.rect.x + m.rect.w / 2);
      m.dy = ny - (m.rect.y + m.rect.h / 2);
      m.rect.x = nx - m.rect.w / 2;
      m.rect.y = ny - m.rect.h / 2;
      m.gfx.setPosition(nx, ny);

      // 只做“本帧是否乘坐”的判定，不改角色坐标；
      // 真正的位移在 player.step() 之后统一应用，避免物理步进把吸附结果再顶回去（抖动根因）。
      const b = this.player.body;
      const feet = b.y + b.h;
      const horizontallyOn = b.x + b.w > m.rect.x && b.x < m.rect.x + m.rect.w;
      const centerOver = b.x + b.w / 2 > m.rect.x && b.x + b.w / 2 < m.rect.x + m.rect.w;
      m.riding = shouldRide({
        wasRiding: m.riding === true,
        horizontallyOn,
        centerOver,
        feet,
        prevTop: m.rect.y - m.dy,
        top: m.rect.y,
        vy: b.vy,
        onGround: b.onGround,
      });
    }
  }

  /** 物理步进后应用移动平台位移：横向跟随、脚底贴顶、清零竖直速度 */
  private applyMoverCarry() {
    const b = this.player.body;
    for (const m of this.movers) {
      if (!m.riding) continue;
      // 本帧已起跳/被弹起则放弃承载，避免把角色按回平台
      if (b.vy < -20) {
        m.riding = false;
        continue;
      }
      if (b.x + b.w <= m.rect.x || b.x >= m.rect.x + m.rect.w) {
        m.riding = false;
        continue;
      }
      applyRide(b, m.rect.y, m.dx);
    }
  }

  private overlapsPlayer(x: number, y: number, w: number, h: number) {
    const b = this.player.body;
    return b.x < x + w && b.x + b.w > x && b.y < y + h && b.y + b.h > y;
  }

  private checkHazards() {
    const b = this.player.body;
    const x0 = Math.floor(b.x / TILE);
    const y0 = Math.floor(b.y / TILE);
    const x1 = Math.floor((b.x + b.w) / TILE);
    const y1 = Math.floor((b.y + b.h) / TILE);

    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const kind = this.level.grid[y]?.[x];
        if (!kind) continue;
        const px = x * TILE;
        const py = y * TILE;

        if (kind === 'spike' && this.overlapsPlayer(px + 2, py + 8, TILE - 4, TILE - 8)) {
          this.kill();
          return;
        }
        if (kind === 'lava' && this.overlapsPlayer(px, py + 4, TILE, TILE - 4)) {
          this.kill();
          return;
        }
        if (kind === 'bounce' && this.overlapsPlayer(px, py + 10, TILE, 6) && b.vy >= 0) {
          b.vy = PLAYER.bounceVy;
          b.onGround = false;
          this.player.syncBody();
          this.stretchT = Math.max(this.stretchT, 0.14);
          const pad = this.bounces.find((bp) => Math.abs(bp.img.x - px) < 1 && Math.abs(bp.img.y - (py + TILE)) < 1);
          if (pad && pad.cdT <= 0) {
            pad.animT = 0.26;
            pad.cdT = 0.12;
            this.hitstopT = Math.max(this.hitstopT, FEEL.hitstopBounce);
            Audio.sfx('bounce');
            this.fxSquare.setParticleTint(0xd9e6b8);
            this.fxSquare.explode(7, px + TILE / 2, py + TILE - 2);
            this.scene.cameras.main.shake(FEEL.shakeDurationMs, FEEL.shakeBounce);
          }
        }
        if (kind === 'boost-right' && this.overlapsPlayer(px, py + 12, TILE, 4)) {
          b.vx = Math.max(b.vx, PLAYER.maxRunSpeed * PLAYER.boostMult);
          const bs = this.boosts.find((s) => Math.abs(s.cx - (px + TILE / 2)) < 1 && s.dir === 1);
          if (bs && bs.cdT <= 0) {
            bs.cdT = 0.22;
            Audio.sfx('boost');
            this.fxSquare.setParticleTint(0xffe28a);
            this.fxSquare.explode(5, px + TILE, py + TILE - 2);
          }
        }
        if (kind === 'boost-left' && this.overlapsPlayer(px, py + 12, TILE, 4)) {
          b.vx = Math.min(b.vx, -PLAYER.maxRunSpeed * PLAYER.boostMult);
          const bs = this.boosts.find((s) => Math.abs(s.cx - (px + TILE / 2)) < 1 && s.dir === -1);
          if (bs && bs.cdT <= 0) {
            bs.cdT = 0.22;
            Audio.sfx('boost');
            this.fxSquare.setParticleTint(0xffe28a);
            this.fxSquare.explode(5, px, py + TILE - 2);
          }
        }
      }
    }
  }

  private checkCoins() {
    for (const c of this.coins) {
      if (c.taken) continue;
      if (this.overlapsPlayer(c.x - 6, c.y - 6, 12, 12)) {
        c.taken = true;
        c.sprite.setVisible(false);
        this.fxStar.explode(7, c.x, c.y);
        this.fxSquare.setParticleTint(0xffd166);
        this.fxSquare.explode(5, c.x, c.y);
        this.coinsTaken++;
        Audio.sfx('coin');
        if (this.opts.campaign && this.opts.onCoinCollected) {
          const tx = Math.round((c.x - TILE / 2) / TILE);
          const ty = Math.round((c.y - TILE / 2) / TILE);
          this.opts.onCoinCollected(tx, ty);
        }
      }
    }
  }

  private checkCheckpoints() {
    for (const cp of this.checkpoints) {
      if (cp.activated) continue;
      if (this.overlapsPlayer(cp.x - 8, cp.y - 12, 16, 24)) {
        cp.activated = true;
        Audio.sfx('checkpoint');
        cp.flag.setTint(0xfff2cc);
        cp.glow.setAlpha(0.62);
        this.scene.tweens.add({
          targets: cp.glow,
          alpha: { from: 0.85, to: 0.48 },
          duration: 420,
          ease: 'Sine.easeOut',
        });
        this.fxStar.explode(12, cp.x - 2, cp.y - 14);
        this.fxSquare.setParticleTint(0xffd166);
        this.fxSquare.explode(10, cp.x, cp.y - 10);
        // 站在旗帜所在格的底面上，避免脚底嵌入下方方块
        this.respawnPoint = standPos(cp.tileX, cp.tileY);
        if (this.opts.campaign && this.opts.onCheckpointActivated) {
          const orderedIndex = this.orderedCheckpoints.indexOf(cp);
          this.opts.onCheckpointActivated(orderedIndex, cp.x, cp.y - 14);
        }
      }
    }
  }

  private checkExit() {
    for (const r of this.exitRects) {
      if (this.overlapsPlayer(r.x, r.y, r.width, r.height)) {
        this.win();
        return;
      }
    }
  }

  private win() {
    if (this.state !== 'playing') return;
    this.state = 'win';
    Audio.sfx('win');
    this.hitstopT = 0;
    this.fxStar.explode(20, this.player.cx, this.player.cy - 4);
    this.fxSquare.setParticleTint(0xffd166);
    this.fxSquare.explode(12, this.player.cx, this.player.cy);
    const ms = Math.floor(this.elapsed * 1000);
    this.hooks.onWin?.(ms, this.deaths, this.coinsTaken, this.level.totalCoins);
  }
}
