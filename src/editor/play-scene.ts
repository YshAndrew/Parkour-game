/**
 * 试玩场景：把当前网格渲染成游戏世界，用真实 Platformer 物理 + 游戏按键操作。
 * 实体/判定/流程复用 LevelWorld（与 GameScene 同一份逻辑），本场景只负责
 * 瓦片视觉、相机、输入与"返回编辑器"流程。不含存档/HUD/UI。
 * 通关或按 Esc 返回编辑器。
 */

import Phaser from 'phaser';
import { CAMERA, TILE } from '../core/config.ts';
import { actionFor } from '../core/controls.ts';
import type { LevelData } from '../core/map-format.ts';
import { parseLevel } from '../core/map-format.ts';
import { LevelWorld } from '../scenes/LevelWorld.ts';
import { Audio } from '../core/audio.ts';
import { normalizeEnv } from '../core/physics-env.ts';
import type { PhysicsEnv } from '../core/physics-env.ts';
import { ParallaxBackdrop, THEME_ART, bakeLevelTiles, preloadArt, resolveTheme } from '../render/levelArt.ts';
import type { ArtTheme } from '../render/levelArt.ts';

export class PlayScene extends Phaser.Scene {
  private rows: string[] = [];
  private w = 0;
  private h = 0;
  private theme: ArtTheme = 'forest';

  private world!: LevelWorld;
  private backdrop!: ParallaxBackdrop;
  private cam!: Phaser.Cameras.Scene2D.Camera;
  private physicsEnv: PhysicsEnv = normalizeEnv();

  constructor() {
    super('play');
  }

  init(data: { rows: string[]; theme?: string; physics?: Partial<PhysicsEnv> }) {
    this.rows = data.rows.map((r) => r);
    this.w = Math.max(0, ...this.rows.map((r) => r.length));
    this.h = this.rows.length;
    this.theme = resolveTheme(data.theme);
    this.physicsEnv = normalizeEnv(data.physics);
  }

  preload() {
    preloadArt(this);
  }

  create() {
    // 与 GameScene 同一份解析逻辑；rows 来自编辑器
    const level: LevelData = {
      meta: { id: 'editor-play', name: '', theme: this.theme },
      grid: this.rows,
      physics: this.physicsEnv,
    };
    const parsed = parseLevel(level);

    const baked = bakeLevelTiles(this, parsed.grid, this.theme, [parsed.spawn, ...parsed.exits]);

    this.cam = this.cameras.main;
    this.cam.setBounds(0, 0, this.w * TILE, this.h * TILE);
    this.cam.setBackgroundColor(THEME_ART[this.theme].bgColor);
    this.cam.setZoom(2);
    this.cam.setDeadzone(CAMERA.deadzoneX * 4, CAMERA.deadzoneY * 4);
    this.cam.setFollowOffset(-CAMERA.ahead, 0);

    this.world = new LevelWorld(this, parsed, { theme: this.theme, ...baked });
    this.cam.startFollow(this.world.playerGfx, false, CAMERA.lerp, CAMERA.lerp);
    this.backdrop = new ParallaxBackdrop(this, this.theme, this.cam);
    this.bindInput();
    Audio.init();
    Audio.duckBgm(false);
    Audio.playBgm(this.theme);
    this.events.once('shutdown', () => Audio.stopBgm());

    this.events.emit('play:ready', {
      width: this.w,
      height: this.h,
      spawn: this.world.spawn,
    });
  }

  // ---------- 输入 ----------

  private bindInput() {
    this.input.keyboard!.on('keydown', (e: KeyboardEvent) => {
      const action = actionFor(e.code);
      if (action) e.preventDefault();
      this.world.ctl.handleDown(e);
      if (action === 'pause' && this.world.state === 'playing') this.exitToEditor();
      if (action === 'restart' && this.world.state === 'playing') this.world.kill();
    });
    this.input.keyboard!.on('keyup', (e: KeyboardEvent) => this.world.ctl.handleUp(e));
  }

  private exitToEditor() {
    if (this.world.state === 'win') return;
    this.events.emit('play:exit');
  }

  // ---------- 帧循环 ----------

  update(_time: number, delta: number) {
    const dt = Math.min(delta / 1000, 1 / 30);
    this.backdrop?.update(dt);
    this.world?.updateVisualOnly(dt);
    this.world.update(dt, {
      onDied: (deaths) => this.events.emit('play:died', deaths),
      onWin: (ms, deaths) => {
        this.events.emit('play:win', { deaths, ms });
      },
      onTick: (ms, deaths) => {
        this.events.emit('play:tick', { ms, deaths });
      },
    });
  }
}
