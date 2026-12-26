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

export class GameScene extends Phaser.Scene {
  private level!: RegisteredLevel;
  /** 无限模式：由外部动态传入 LevelData（不写存档、不解锁） */
  private isInfinity = false;
  private world!: LevelWorld;
  private backdrop!: ParallaxBackdrop;
  private theme: ArtTheme = 'forest';

  private state: 'menu' | 'playing' | 'paused' | 'win' = 'menu';

  private cam!: Phaser.Cameras.Scene2D.Camera;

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

    this.cam = this.cameras.main;
    this.cam.setBounds(0, 0, this.level.pixelWidth, this.level.pixelHeight);
    this.cam.setBackgroundColor(THEME_ART[this.theme].bgColor);
    this.cam.setZoom(2);
    this.cam.setDeadzone(CAMERA.deadzoneX * 4, CAMERA.deadzoneY * 4);
    this.cam.setFollowOffset(-CAMERA.ahead, 0);

    this.world = new LevelWorld(this, this.level, { theme: this.theme, ...baked });
    this.cam.startFollow(this.world.playerGfx, false, CAMERA.lerp, CAMERA.lerp);
    this.backdrop = new ParallaxBackdrop(this, this.theme, this.cam);
    this.bindInput();
    Audio.init();
    Audio.duckBgm(false);
    Audio.playBgm(this.theme);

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
    Audio.duckBgm(false);
    Audio.playBgm(this.theme);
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
    // 死亡碎片粒子与震屏由 LevelWorld.kill() 统一触发（编辑器试玩共用同一表现）
    this.events.emit('game:died', deaths);
  }

  private onWorldWin(ms: number, deaths: number, coins: number, totalCoins: number) {
    if (this.state !== 'playing') return;
    this.state = 'win';
    Audio.duckBgm(true);
    if (!this.isInfinity) {
      Save.recordLevel(this.level.id, ms, deaths, coins, totalCoins);
      Save.unlock(this.level.index + 1);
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
    if (this.state !== 'playing') return;
    this.world.update(dt, {
      onDied: (deaths) => this.onWorldDied(deaths),
      onWin: (ms, deaths, coins, totalCoins) => this.onWorldWin(ms, deaths, coins, totalCoins),
      onTick: (ms, deaths, coins, totalCoins) => {
        this.events.emit('game:tick', { ms, deaths, coins, totalCoins });
      },
    });
  }
}
