/**
 * 「暮色苔岩遗迹」视觉层：素材预载、三主题视差远景、分块 RenderTexture 静态地形烘焙与环境粒子。
 * 只改视觉，不改任何瓦片/机关碰撞与物理网格。
 */

import Phaser from 'phaser';
import { TILE } from '../core/config.ts';
import type { TileKind } from '../core/map-format.ts';

export type ArtTheme = 'forest' | 'cave' | 'sky';

export interface ThemeArtInfo {
  bgColor: string;
  bgHex: number;
  moteTint: number;
  moteAlpha: number;
}

export const THEME_ART: Record<ArtTheme, ThemeArtInfo> = {
  forest: { bgColor: '#1d2b3a', bgHex: 0x1d2b3a, moteTint: 0xffd97a, moteAlpha: 0.5 },
  cave: { bgColor: '#101c26', bgHex: 0x101c26, moteTint: 0x8fe6cc, moteAlpha: 0.45 },
  sky: { bgColor: '#e6bea8', bgHex: 0xe6bea8, moteTint: 0xffe8b0, moteAlpha: 0.45 },
};

export function resolveTheme(t?: string): ArtTheme {
  return t === 'cave' || t === 'sky' ? t : 'forest';
}

const BASE = (import.meta.env.BASE_URL || './').replace(/\/?$/, '/');

const queuedByGame = new WeakMap<Phaser.Game, Set<string>>();

function markQueued(game: Phaser.Game, key: string): boolean {
  let set = queuedByGame.get(game);
  if (!set) {
    set = new Set();
    queuedByGame.set(game, set);
  }
  if (set.has(key) || game.textures.exists(key)) return false;
  set.add(key);
  return true;
}

/** 在场景 preload 中调用；已加载或已排队（含并发加载中）的纹理自动跳过。 */
export function preloadArt(scene: Phaser.Scene): void {
  const load = scene.load;
  load.off('loaderror');
  load.on('loaderror', (file: Phaser.Loader.File) => {
    // 失败后移出排队集合，下次进入场景可重试
    const gset = queuedByGame.get(scene.game);
    gset?.delete(file.key);
  });

  if (markQueued(scene.game, 'art:world')) {
    load.atlas('art:world', `${BASE}assets/art/world-atlas.png`, `${BASE}assets/art/world-atlas.json`);
  }
  if (markQueued(scene.game, 'art:hero')) {
    load.spritesheet('art:hero', `${BASE}assets/art/hero-sheet.png`, {
      frameWidth: 64,
      frameHeight: 64,
    });
  }
  if (markQueued(scene.game, 'art:story-icons')) {
    load.spritesheet('art:story-icons', `${BASE}assets/art/story-icons.png`, {
      frameWidth: 32,
      frameHeight: 32,
    });
  }
  if (markQueued(scene.game, 'art:story-props')) {
    load.spritesheet('art:story-props', `${BASE}assets/art/story-props.png`, {
      frameWidth: 32,
      frameHeight: 32,
    });
  }
  if (markQueued(scene.game, 'art:frost-husk')) {
    load.spritesheet('art:frost-husk', `${BASE}assets/art/frost-husk.png`, {
      frameWidth: 32,
      frameHeight: 32,
    });
  }
  const themes: ArtTheme[] = ['forest', 'cave', 'sky'];
  for (const th of themes) {
    if (markQueued(scene.game, `art:bg-far-${th}`)) {
      load.image(`art:bg-far-${th}`, `${BASE}assets/art/bg-far-${th}.png`);
    }
    if (markQueued(scene.game, `art:bg-mid-${th}`)) {
      load.image(`art:bg-mid-${th}`, `${BASE}assets/art/bg-mid-${th}.png`);
    }
  }
  if (!scene.textures.exists('px')) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xffffff, 1).fillRect(0, 0, 4, 4);
    g.generateTexture('px', 4, 4);
    g.destroy();
  }
}

/** 确保主角各状态帧动画已注册。 */
export function ensureHeroAnims(scene: Phaser.Scene): void {
  const add = (key: string, frames: number[], frameRate: number) => {
    if (scene.anims.exists(key)) return;
    scene.anims.create({
      key,
      frames: frames.map((f) => ({ key: 'art:hero', frame: f })),
      frameRate,
      repeat: -1,
    });
  };
  add('hero-idle', [0], 2);
  add('hero-run', [1, 2, 3, 4], 14);
  add('hero-jump', [5], 10);
  add('hero-fall', [6], 10);
  add('hero-dash', [7], 10);
  add('hero-wall', [8], 10);
}

/**
 * 三层视差背景 + 世界粒子氛围层：
 *  1. far 远景大图（factor X 0.10 / Y 0.04 + 1.5px/s 自主云漂移）
 *  2. mid 中景遗迹/植被剪影 RGBA（factor X 0.38 / Y 0.18，透明度按主题调校）
 *  3. mist 山谷薄雾过渡层（程序化无缝径向雾带，置于 mid 之上形成大气透视，factor X 0.20 / Y 0.08 + 4px/s 漂雾）
 * 全部由 scrollFactor(0,0) 固定屏幕尺寸覆盖，只改 tilePosition 偏移，不与相机缩放错位。
 */
const PARALLAX_FACTORS = {
  far: { x: 0.1, y: 0.04 },
  mid: { x: 0.38, y: 0.18 },
  mist: { x: 0.2, y: 0.08 },
} as const;

const MID_ALPHA: Record<ArtTheme, number> = { forest: 0.62, cave: 0.56, sky: 0.34 };
const MIST_TINT: Record<ArtTheme, number> = { forest: 0xb8d4c2, cave: 0x7cc8be, sky: 0xffe8da };
const MIST_ALPHA: Record<ArtTheme, number> = { forest: 0.14, cave: 0.15, sky: 0.1 };

/** 生成 256×64 水平无缝、上下羽化透明的柔和雾带纹理（只需创建一次） */
function ensureMistTexture(scene: Phaser.Scene): string {
  const key = 'art:bg-mist-band';
  if (scene.textures.exists(key)) return key;
  const canvas = scene.textures.createCanvas(key, 256, 64);
  if (!canvas) return key;
  const ctx = canvas.getContext();
  const blobs: Array<[number, number, number, number]> = [
    [32, 32, 42, 20],
    [96, 26, 52, 22],
    [160, 36, 46, 20],
    [224, 28, 44, 22],
  ];
  ctx.fillStyle = '#ffffff';
  for (const [bx, by, rx, ry] of blobs) {
    // 在 -256 / 0 / +256 三处重复绘制，保证左右边界 alpha 连续
    for (const ox of [-256, 0, 256]) {
      ctx.save();
      ctx.translate(bx + ox, by);
      ctx.scale(rx, ry);
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
      g.addColorStop(0, 'rgba(255,255,255,0.95)');
      g.addColorStop(0.55, 'rgba(255,255,255,0.45)');
      g.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 1, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
  canvas.refresh();
  return key;
}

export class ParallaxBackdrop {
  private far: Phaser.GameObjects.TileSprite;
  private mid: Phaser.GameObjects.TileSprite;
  private mist: Phaser.GameObjects.TileSprite;
  private cam: Phaser.Cameras.Scene2D.Camera;
  private drift = 0;

  constructor(scene: Phaser.Scene, theme: ArtTheme, cam: Phaser.Cameras.Scene2D.Camera) {
    this.cam = cam;
    this.far = scene.add
      .tileSprite(0, 0, 480, 270, `art:bg-far-${theme}`)
      .setOrigin(0, 0)
      .setScrollFactor(0, 0)
      .setDepth(-200);
    this.mid = scene.add
      .tileSprite(0, 0, 480, 270, `art:bg-mid-${theme}`)
      .setOrigin(0, 0)
      .setScrollFactor(0, 0)
      .setDepth(-190)
      .setAlpha(MID_ALPHA[theme]);
    this.mist = scene.add
      .tileSprite(0, 0, 256, 64, ensureMistTexture(scene))
      .setOrigin(0, 0)
      .setScrollFactor(0, 0)
      .setDepth(-188)
      .setTint(MIST_TINT[theme])
      .setAlpha(MIST_ALPHA[theme]);
    this.update(0);
  }

  update(dt: number): void {
    this.drift += dt;
    const cam = this.cam;
    const z = cam.zoom;
    // scrollFactor(0,0) 下，屏幕左上角对应的本地坐标：
    // local = origin * (1 - 1/zoom)，显示尺寸 = viewport / zoom
    const ox = cam.x + cam.width * 0.5;
    const oy = cam.y + cam.height * 0.5;
    const x0 = ox * (1 - 1 / z);
    const y0 = oy * (1 - 1 / z);
    const w = cam.width / z;
    const h = cam.height / z;
    this.far.setPosition(x0, y0).setDisplaySize(w, h);
    this.mid.setPosition(x0, y0).setDisplaySize(w, h);
    // 薄雾覆盖屏幕中下部（25%~100%），上下羽化不露头
    this.mist.setPosition(x0, y0 + h * 0.25).setDisplaySize(w, h * 0.75);

    const wx = cam.worldView.x;
    const wy = cam.worldView.y;
    this.far.tilePositionX = wx * PARALLAX_FACTORS.far.x + this.drift * 1.5;
    this.far.tilePositionY = wy * PARALLAX_FACTORS.far.y;
    this.mid.tilePositionX = wx * PARALLAX_FACTORS.mid.x;
    this.mid.tilePositionY = wy * PARALLAX_FACTORS.mid.y;
    this.mist.tilePositionX = wx * PARALLAX_FACTORS.mist.x + this.drift * 4;
    this.mist.tilePositionY = wy * PARALLAX_FACTORS.mist.y;
  }

  /** 调试验收用：返回各层当前纹理偏移与视差系数 */
  debugState() {
    return {
      factors: PARALLAX_FACTORS,
      camWorldView: { x: this.cam.worldView.x, y: this.cam.worldView.y },
      far: { x: this.far.tilePositionX, y: this.far.tilePositionY },
      mid: { x: this.mid.tilePositionX, y: this.mid.tilePositionY },
      mist: { x: this.mist.tilePositionX, y: this.mist.tilePositionY },
    };
  }

  destroy(): void {
    this.far.destroy();
    this.mid.destroy();
    this.mist.destroy();
  }
}

function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = (h ^ (h >>> 13)) * 1274126177;
  return (h ^ (h >>> 16)) >>> 0;
}

export interface BakedLevelInfo {
  lavaSpots: Array<{ x: number; y: number }>;
  lanternGlows: Array<{ x: number; y: number }>;
}

/**
 * 把静态瓦片按 32×32 格（512×512 世界像素）分块烘焙到 RenderTexture。
 * 大地图也不会有上千个 GameObject。返回岩浆表面点与装饰灯柱灯位供动态光效使用。
 */
export function bakeLevelTiles(
  scene: Phaser.Scene,
  grid: TileKind[][],
  theme: ArtTheme,
  safePoints: Array<{ x: number; y: number }>,
): BakedLevelInfo {
  const h = grid.length;
  const w = grid.reduce((m, r) => Math.max(m, r.length), 0);
  const CHUNK = 32; // tiles per chunk side
  const chunksX = Math.ceil(w / CHUNK);
  const chunksY = Math.ceil(h / CHUNK);
  const lavaSpots: Array<{ x: number; y: number }> = [];
  const lanternGlows: Array<{ x: number; y: number }> = [];

  const at = (x: number, y: number): TileKind | '' => (x < 0 || x >= w || y < 0 || y >= h ? '' : grid[y][x] ?? 'empty');
  const isSolid = (x: number, y: number): boolean => at(x, y) === 'solid';

  const isSafeDecor = (tx: number, ty: number): boolean => {
    const px = tx * TILE + 8;
    const py = ty * TILE;
    for (const p of safePoints) {
      if (Math.hypot(p.x - px, p.y - (py + 16)) < 56) return false;
    }
    for (let dy = -3; dy <= 1; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const kind = at(tx + dx, ty + dy);
        if (kind !== '' && kind !== 'empty' && kind !== 'solid' && kind !== 'bridge' && kind !== 'exit') {
          return false;
        }
      }
    }
    return true;
  };

  const solidFrame = (x: number, y: number): string => {
    const top = !isSolid(x, y - 1);
    const left = !isSolid(x - 1, y);
    const right = !isSolid(x + 1, y);
    let suffix = 'inner';
    if (top && left) suffix = 'top-left';
    else if (top && right) suffix = 'top-right';
    else if (top) suffix = 'top';
    else if (left) suffix = 'left';
    else if (right) suffix = 'right';
    return `${theme}:solid-${suffix}`;
  };

  const stamp = scene.make.image({ key: 'art:world', frame: `${theme}:solid-inner`, add: false });
  stamp.setOrigin(0, 0);

  for (let cy = 0; cy < chunksY; cy++) {
    for (let cx = 0; cx < chunksX; cx++) {
      const xStart = cx * CHUNK;
      const yStart = cy * CHUNK;
      const xEnd = Math.min(w, xStart + CHUNK);
      const yEnd = Math.min(h, yStart + CHUNK);
      const rt = scene.add
        .renderTexture(xStart * TILE, yStart * TILE, CHUNK * TILE, CHUNK * TILE)
        .setOrigin(0, 0)
        .setDepth(0);

      for (let y = yStart; y < yEnd; y++) {
        for (let x = xStart; x < xEnd; x++) {
          const kind = at(x, y);
          const lx = (x - xStart) * TILE;
          const ly = (y - yStart) * TILE;
          let frame: string | null = null;
          switch (kind) {
            case 'solid':
              frame = solidFrame(x, y);
              break;
            case 'platform':
              frame = 'platform';
              break;
            case 'bridge':
              frame = 'bridge';
              break;
            case 'spike':
              frame = 'spike';
              break;
            case 'lava':
              frame = `lava-${hash2(x, y) % 4}`;
              if (at(x, y - 1) !== 'lava') {
                lavaSpots.push({ x: x * TILE + TILE / 2, y: y * TILE + 5 });
              }
              break;
            case 'bounce':
              // 由 LevelWorld 创建动态精灵（支持踩压回弹动画），不进静态烘焙
              break;
            case 'boost-right':
            case 'boost-left':
              // 由 LevelWorld 创建动态精灵（支持流光动画），不进静态烘焙
              break;
            default:
              break;
          }
          if (frame) {
            stamp.setFrame(frame);
            stamp.setPosition(lx, ly);
            stamp.setAlpha(1);
            rt.draw(stamp);
          }

          // 稀疏苔柱石灯装饰（只放在安全的苔藓顶面，不遮挡机关/出生点/金币）
          if (kind === 'solid' && !isSolid(x, y - 1) && isSafeDecor(x, y)) {
            const hv = hash2(x, y);
            if (hv % 53 === 0) {
              stamp.setFrame('decor-pillar');
              stamp.setPosition(lx - 2, ly - 29);
              rt.draw(stamp);
              lanternGlows.push({ x: x * TILE + 4, y: y * TILE - 16 });
            }
          }
        }
      }
    }
  }
  stamp.destroy();
  return { lavaSpots, lanternGlows };
}
