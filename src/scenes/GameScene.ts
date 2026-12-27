/**
 * 主游戏场景：把纯逻辑关卡数据渲染成 Phaser 世界。
 * 玩法物理全部由 Platformer（自研 AABB）驱动，不依赖 Arcade Physics。
 * 实体/判定/流程复用 LevelWorld，本场景只负责瓦片视觉、相机、输入与 UI 事件。
 */

import Phaser from 'phaser';
import { CAMERA } from '../core/config';
import { actionFor } from '../core/controls';
import type { LevelData } from '../core/map-format';
import { parseLevel } from '../core/map-format';
import { Save } from '../core/save-data';
import type { RegisteredLevel } from '../levels/registry';
import { LevelRegistry } from '../levels/registry';
import { LevelWorld } from './LevelWorld';
import { Audio } from '../core/audio';
import { ParallaxBackdrop, THEME_ART, bakeLevelTiles, preloadArt, resolveTheme } from '../render/levelArt';
import type { ArtTheme } from '../render/levelArt';
import { TILE } from '../core/config';
import { getStoryById } from '../core/story-data';
import type { StoryLevelData } from '../core/story-data';
import { equippedTrailColor, evaluateStars } from '../core/story-shop';
import { StoryBar } from '../ui/story-bar';

const PROP_FRAME_PURGE_PLATE = 4;

export class GameScene extends Phaser.Scene {
  private level!: RegisteredLevel;
  /** 无限模式：由外部动态传入 LevelData（不写存档、不解锁） */
  private isInfinity = false;
  private world!: LevelWorld;
  private backdrop!: ParallaxBackdrop;
  private theme: ArtTheme = 'forest';

  private state: 'menu' | 'playing' | 'paused' | 'win' = 'menu';

  private cam!: Phaser.Cameras.Scene2D.Camera;
  private storyBar: StoryBar | null = null;
  private storyRelicDone = new Set<string>();
  private furnaceLit = new Set<number>();
  private furnaceGlows: Phaser.GameObjects.Image[] = [];
  private equippedSkinCache = '';

  constructor() {
    super('game');
  }

  init(data: { levelIndex?: number; level?: LevelData }) {
    if (data.level) {
      // 无限模式：动态关卡（生成器产出），index 用 -1 占位
      this.isInfinity = true;
      this.level = { ...parseLevel(data.level), index: -1, sourcePath: 'infinity' };
    } else {
      this.isInfinity = false;
      const idx = data.levelIndex ?? 0;
      const lv = LevelRegistry.get(idx);
      if (!lv) throw new Error(`关卡 ${idx} 不存在`);
      this.level = lv;
    }
    this.theme = resolveTheme(this.level.theme);
    this.state = 'menu';
  }

  preload() {
    preloadArt(this);
  }

  create() {
    const safe = [this.level.spawn, ...this.level.exits];
    const baked = bakeLevelTiles(this, this.level.grid, this.theme, safe);
    const story = this.isInfinity ? undefined : getStoryById(this.level.id);

    this.storyRelicDone.clear();
    this.furnaceLit.clear();
    this.furnaceGlows = [];
    this.equippedSkinCache = Save.data.equippedSkinId;

    this.cam = this.cameras.main;
    this.cam.setBounds(0, 0, this.level.pixelWidth, this.level.pixelHeight);
    this.cam.setBackgroundColor(THEME_ART[this.theme].bgColor);
    this.cam.setZoom(2);
    this.cam.setDeadzone(CAMERA.deadzoneX * 4, CAMERA.deadzoneY * 4);
    this.cam.setFollowOffset(-CAMERA.ahead, 0);

    this.world = new LevelWorld(this, this.level, {
      theme: this.theme,
      ...baked,
      campaign: !!story && !this.isInfinity,
      trailColor: equippedTrailColor(this.equippedSkinCache),
      onCoinCollected: (tx, ty) => {
        if (story && !this.isInfinity) {
          Save.addCoinToWallet(`${this.level.id}@${tx},${ty}`);
        }
      },
      onCheckpointActivated: (orderedIndex) => {
        if (story) this.storyBar?.notifyCheckpointActivated(orderedIndex);
      },
    });
    this.cam.startFollow(this.world.playerGfx, false, CAMERA.lerp, CAMERA.lerp);
    this.backdrop = new ParallaxBackdrop(this, this.theme, this.cam);
    this.bindInput();
    Audio.init();
    Audio.duckBgm(false);
    Audio.playBgm(this.theme);

    if (story) {
      this.buildStoryScenery(story);
      this.storyBar = new StoryBar(this.level.id, story);
    } else {
      this.storyBar = null;
      StoryBar.showIdleDecoration();
    }

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.storyBar?.destroy();
      this.storyBar = null;
    });

    // 注意：事件名必须避开 Phaser 内置场景事件（如 'ready'/'pause'/'resume'），
    // 否则会在 init() 之前就被触发，导致关卡状态被重置。统一加 game: 前缀。
    this.events.emit('game:ready');
    this.game.events.emit('game:scene-ready');
  }

  // ---------- 视觉 ----------


  // ---------- 输入 ----------

  private bindInput() {
    this.input.keyboard!.on('keydown', (e: KeyboardEvent) => {
      // 非游玩态（菜单 / 暂停 / 结算）的键盘输入全部交给 DOM UI 菜单处理，
      // 不写入物理 Input，避免菜单按 C/X 后在恢复或下一关瞬间误触跳跃/冲刺。
      if (this.state !== 'playing') return;
      const action = actionFor(e.code);
      if (action) e.preventDefault();
      this.world.ctl.handleDown(e);
      if (action === 'pause') this.togglePause();
      if (action === 'restart' && this.world.state === 'playing') this.world.kill();
    });
    this.input.keyboard!.on('keyup', (e: KeyboardEvent) => this.world.ctl.handleUp(e));
  }

  // ---------- 流程 ----------

  startLevel() {
    this.state = 'playing';
    this.world.ctl.clearJust();
    this.world.start();
    this.storyBar?.startOpeningS();
    Audio.duckBgm(false);
    Audio.playBgm(this.theme);
  }

  /** 关卡场景摆件（纯视觉、不进碰撞网格）与排压铜盘暖光、休眠霜偶残像 */
  private buildStoryScenery(story: StoryLevelData) {
    const purgeProps = story.props
      .filter((p) => p.frame === PROP_FRAME_PURGE_PLATE)
      .sort((a, b) => a.tx - b.tx);

    for (const p of story.props) {
      const px = p.tx * TILE + TILE / 2;
      const py = (p.ty + 1) * TILE;
      this.add.image(px, py, 'art:story-props', p.frame).setOrigin(0.5, 1).setDepth(1);
      if (p.frame === 0) {
        // 常亮驿灯暖金辉光
        this.add
          .image(px, py - 20, 'art:world', 'glow')
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xffbe55)
          .setAlpha(0.3)
          .setScale(0.5)
          .setDepth(1);
      }
    }

    for (const tp of purgeProps) {
      const px = tp.tx * TILE + TILE / 2;
      const py = (tp.ty + 1) * TILE - 8;
      const glow = this.add
        .image(px, py, 'art:world', 'glow')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xff9e4a)
        .setAlpha(0.08)
        .setScale(0.7)
        .setDepth(1);
      this.furnaceGlows.push(glow);
    }

    for (const h of story.huskDecor) {
      this.add
        .image(h.tx * TILE + TILE / 2, (h.ty + 1) * TILE, 'art:frost-husk', 0)
        .setOrigin(0.5, 1)
        .setAlpha(0.38)
        .setTint(0x9ec7d6)
        .setDepth(1);
    }
  }

  /** 不可绕行的整列触发带：穿过区间即触发（封闭走廊几何保证，死亡不丢已触发状态） */
  private updateStoryTriggers(dt: number) {
    const story = this.isInfinity ? undefined : getStoryById(this.level.id);
    if (!story || this.state !== 'playing') return;
    const cx = this.world.player.cx;
    const cy = this.world.player.cy;

    for (const t of story.relicTriggers) {
      const key = `${t.kind}@${t.x0}`;
      if (this.storyRelicDone.has(key)) continue;
      const left = t.x0 * TILE;
      const right = t.x1 * TILE;
      if (cx >= left && cx < right) {
        this.storyRelicDone.add(key);
        this.world.burstStars(cx, cy - 8);
        Audio.sfx('coin');
      }
    }

    for (const t of story.furnaceTriggers) {
      if (this.furnaceLit.has(t.index)) continue;
      const left = t.x0 * TILE;
      const right = t.x1 * TILE;
      if (cx >= left && cx < right) {
        this.furnaceLit.add(t.index);
        const glow = this.furnaceGlows[t.index];
        const gx = glow ? glow.x : (t.x0 + t.x1) * TILE / 2;
        const gy = glow ? glow.y - 10 : cy;
        this.world.burstStars(gx, gy);
        Audio.sfx('boost');
        if (glow) {
          glow.setAlpha(0.7);
          this.tweens.add({ targets: glow, alpha: 0.45, duration: 900, ease: 'Sine.easeOut' });
        }
        this.spawnSteamBurst(gx, (t.floorY) * TILE - 2);
      }
    }

    for (let i = 0; i < this.furnaceGlows.length; i++) {
      if (this.furnaceLit.has(i)) {
        const g = this.furnaceGlows[i];
        g.setScale(0.68 + Math.sin(this.time.now * 0.006 + i) * 0.06);
      }
    }
    void dt;
  }

  private spawnSteamBurst(x: number, floorY: number) {
    for (let i = 0; i < 12; i++) {
      const sx = x + (Math.random() - 0.5) * 28;
      const img = this.add
        .image(sx, floorY - Math.random() * 8, 'px')
        .setTint(0xeef2f5)
        .setAlpha(0.85)
        .setScale(2.2 + Math.random() * 1.4)
        .setDepth(6);
      this.tweens.add({
        targets: img,
        y: floorY - 28 - Math.random() * 26,
        scale: 4.2,
        alpha: 0,
        duration: 650 + Math.random() * 450,
        ease: 'Quad.easeOut',
        onComplete: () => img.destroy(),
      });
    }
  }

  private togglePause() {
    this.state = this.state === 'paused' ? 'playing' : 'paused';
    Audio.duckBgm(this.state === 'paused');
    this.events.emit(this.state === 'paused' ? 'game:paused' : 'game:resumed');
  }

  /** 供 UI 暂停菜单“继续”按钮调用 */
  resumeGame() {
    if (this.state === 'paused') {
      this.state = 'playing';
      this.world.ctl.clearJust();
      Audio.duckBgm(false);
      this.events.emit('game:resumed');
    }
  }

  private onWorldDied(deaths: number) {
    this.storyBar?.onDeath();
    this.events.emit('game:died', deaths);
  }

  private onWorldWin(ms: number, deaths: number, coins: number, totalCoins: number) {
    if (this.state !== 'playing') return;
    this.state = 'win';
    this.storyBar?.onWin();
    Audio.duckBgm(true);
    if (!this.isInfinity) {
      const story = getStoryById(this.level.id);
      const starEval = story ? evaluateStars(story.stars, { ms, deaths, coins, totalCoins }) : undefined;
      Save.recordLevel(this.level.id, ms, deaths, coins, totalCoins, starEval);
      Save.unlock(this.level.index + 1);

      if (this.level.id === 'tide-of-dawn-gate') {
        // 触 E 撞响信号铃三声（三处铜管同闻）+ 屏幕暖金晨光渐亮
        for (const delay of [0, 300, 600]) {
          this.time.delayedCall(delay, () => Audio.sfx('checkpoint'));
        }
        const z = this.cam.zoom;
        const warm = this.add
          .rectangle(0, 0, this.cam.width / z + 20, this.cam.height / z + 20, 0xffd27a)
          .setOrigin(0, 0)
          .setScrollFactor(0, 0)
          .setAlpha(0)
          .setDepth(90);
        this.tweens.add({
          targets: warm,
          alpha: 0.2,
          duration: 1600,
          ease: 'Sine.easeInOut',
        });
      }
    }
    this.events.emit('game:win', {
      levelId: this.level.id,
      levelIndex: this.level.index,
      ms,
      deaths,
      coins,
      totalCoins,
      isInfinity: this.isInfinity,
    });
  }

  // ---------- 帧循环 ----------

  update(_time: number, delta: number) {
    const dt = Math.min(delta / 1000, 1 / 30);
    this.backdrop?.update(dt);
    this.world?.updateVisualOnly(dt);
    if (Save.data.equippedSkinId !== this.equippedSkinCache) {
      this.equippedSkinCache = Save.data.equippedSkinId;
      this.world?.setTrailColor(equippedTrailColor(this.equippedSkinCache));
    }
    if (this.state !== 'playing') return;
    this.world.update(dt, {
      onDied: (deaths) => this.onWorldDied(deaths),
      onWin: (ms, deaths, coins, totalCoins) => this.onWorldWin(ms, deaths, coins, totalCoins),
      onTick: (ms, deaths, coins, totalCoins) => {
        this.events.emit('game:tick', { ms, deaths, coins, totalCoins });
      },
    });
    this.storyBar?.update(dt);
    this.updateStoryTriggers(dt);
  }
}
