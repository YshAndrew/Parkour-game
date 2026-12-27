import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { GameScene } from './scenes/GameScene';
import { LevelRegistry } from './levels/registry';
import { Save } from './core/save-data';
import { Settings } from './core/settings.ts';
import { Audio } from './core/audio';
import { levelName, infinityLabel, infinityBeaconLabel } from './core/i18n';
import { generateMap } from './core/generator';
import type { LevelData } from './core/map-format';
import { UI } from './ui/ui';
import { StoryBar } from './ui/story-bar';

Audio.init();

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  backgroundColor: '#14222c',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 960,
    height: 540,
  },
  scene: [BootScene, GameScene],
};

const game = new Phaser.Game(config);

// ---------- 全局 UI 与场景桥接 ----------

let currentLevelIndex = 0;
let wired = false;
let hudVisible = false;
let hudLabelGetter: (() => string) | null = null;

// ---------- 无限模式状态 ----------
let infinityMode = false;
const infinity = {
  round: 0,
  deaths: 0,
  coins: 0,
  /** 起始难度（设置页/难度选单传入），之后每关 +0.08 递增 */
  baseDiff: 0.3,
  level: null as LevelData | null,
  label: '',
};

/** 无限模式难度：递增更快，约第 9 关到 1.0 后保持 */
function infinityDifficulty(round: number): number {
  return Math.min(1.0, infinity.baseDiff + round * 0.08);
}

/** 无限模式地图宽度：随关卡增长（80 → 200），避免每关都是同样短的图 */
function infinityWidth(round: number): number {
  return Math.min(200, 80 + round * 10);
}

/** 自动进入下一关的定时器（通关后不再弹确认面板） */
let autoNextTimer: number | undefined;
function clearAutoNext() {
  if (autoNextTimer !== undefined) {
    window.clearTimeout(autoNextTimer);
    autoNextTimer = undefined;
  }
}

function getScene() {
  return game.scene.getScene('game') as unknown as GameScene;
}

/** 用动态关卡数据（无限模式）或普通索引启动一关 */
function launchLevel(data: { levelIndex?: number; level?: LevelData }, labelGetter: () => string) {
  const scene = getScene();
  Audio.duckBgm(false);
  UI.hideOverlay();
  UI.hidePause();
  game.scene.resume('game');
  scene.events.once('game:ready', () => {
    hudLabelGetter = labelGetter;
    hudVisible = true;
    UI.showHUD(labelGetter());
    scene.startLevel();
  });
  scene.scene.restart(data);
}

function startLevel(index: number) {
  clearAutoNext();
  infinityMode = false;
  currentLevelIndex = index;
  launchLevel({ levelIndex: index }, () => levelName(LevelRegistry.get(index)));
}

/** 无限模式：生成一张随机关卡并开始（难度与宽度逐关递增） */
function loadInfinityLevel() {
  clearAutoNext();
  const round = infinity.round;
  const diff = infinityDifficulty(round);
  const width = infinityWidth(round);
  // 难度到顶后继续加“强度”：更密尖刺/冲刺坑、更少落脚
  const intensity = Math.min(1, Math.max(0, (round - 8) / 12));
  // simulate:false —— 生成器内部已用物理 bot 逐段实走验证可通关，
  // 这里不再跑项目自带仿真（单次约 0.4s），保证过图切换即时。
  let res = generateMap({ difficulty: diff, width, intensity, simulate: false });
  if (!res) res = generateMap({ difficulty: Math.max(0.2, diff - 0.1), width, intensity, simulate: false }); // 极小概率兜底
  if (!res) {
    infinityMode = false;
    UI.showTitle();
    return;
  }
  const themes = ['forest', 'cave', 'sky'] as const;
  const theme = themes[Math.floor(Math.random() * themes.length)];
  infinity.level = {
    meta: {
      id: res.id,
      name: `无限模式 · 第 ${round + 1} 关`,
      hint: res.hint,
      theme,
    },
    grid: res.rows,
  };
  infinity.label = infinityLabel(round + 1, diff);
  launchLevel({ level: infinity.level }, () => infinityLabel(infinity.round + 1, diff));
}

function startInfinity(diff?: number) {
  infinityMode = true;
  infinity.round = 0;
  infinity.deaths = 0;
  infinity.coins = 0;
  infinity.baseDiff = typeof diff === 'number' ? diff : 0.3;
  loadInfinityLevel();
}

function showMenu() {
  hudVisible = false;
  hudLabelGetter = null;
  StoryBar.showIdleDecoration();
  Audio.duckBgm(false);
  Audio.playBgm('menu');
  UI.hideHUD();
  UI.showTitle();
  game.scene.pause('game');
}

// 场景 → UI（GameScene 实例跨 restart 复用同一个 events emitter，只需绑定一次）
game.events.once('game:scene-ready', () => {
  if (wired) return;
  wired = true;
  const scene = getScene();

  scene.events.on(
    'game:tick',
    (d: { ms: number; deaths: number; coins: number; totalCoins: number }) => UI.updateHUD(d),
  );
  scene.events.on('game:died', () => UI.flashDeath());
  scene.events.on(
    'game:win',
    (d: {
      levelId: string;
      levelIndex: number;
      ms: number;
      deaths: number;
      coins: number;
      totalCoins: number;
      isInfinity?: boolean;
    }) => {
      clearAutoNext();
      const isLast = d.levelIndex + 1 >= LevelRegistry.count();
      if (d.isInfinity) {
        infinity.deaths += d.deaths;
        infinity.coins += d.coins;
        // 无限模式「雾外巡灯」灯号轻文案过渡，随后自动衔接下一轮
        UI.showToast(infinityBeaconLabel(infinity.round + 1), 640);
        autoNextTimer = window.setTimeout(() => {
          autoNextTimer = undefined;
          infinity.round++;
          loadInfinityLevel();
        }, 650);
      } else {
        // 剧情战役每关展示结算故事栏（E 文案与第 12 关后记对玩家可见）
        UI.showWin({ ...d, isLast });
      }
    },
  );
  scene.events.on('game:paused', () => UI.showPause(() => scene.resumeGame()));
  scene.events.on('game:resumed', () => UI.hidePause());

  UI.bindCanvas();

  // 深链：?level=2 直接打开第 2 关（方便调试新地图）
  const wanted = Number(new URLSearchParams(location.search).get('level'));
  if (Number.isInteger(wanted) && wanted >= 1 && wanted <= LevelRegistry.count()) {
    startLevel(wanted - 1);
  } else {
    showMenu();
  }
});

// 开发期调试入口（生产构建里不存在）
if (import.meta.env.DEV) {
  (window as unknown as Record<string, unknown>).__parkour = { game, UI, LevelRegistry, startLevel, Audio, Settings };
}

// UI → 场景
UI.on('play-next', (next?: number) =>
  startLevel(next ?? Math.min(Save.data.unlocked, LevelRegistry.count() - 1)),
);
UI.on('play-level', (index: number) => startLevel(index));
UI.on('play-infinity', (diff?: number) => startInfinity(diff));
UI.on('infinity-next', () => {
  infinity.round++;
  loadInfinityLevel();
});
UI.on('restart', () => {
  clearAutoNext();
  if (infinityMode && infinity.level) {
    launchLevel({ level: infinity.level }, () => infinityLabel(infinity.round + 1, infinityDifficulty(infinity.round)));
  } else {
    startLevel(currentLevelIndex);
  }
});
UI.on('go-menu', () => {
  clearAutoNext();
  infinityMode = false;
  showMenu();
});

// 仅语言变化时重绘当前面板（音量/开关/键位由各自控件原地更新，避免拖动滑条时 DOM 被重建）；
// 关卡内 HUD 标题若变化也同步刷新
let lastLocale = Settings.data.locale;
Settings.subscribe(() => {
  if (Settings.data.locale !== lastLocale) {
    lastLocale = Settings.data.locale;
    UI.refreshLocale();
  }
  if (hudVisible && hudLabelGetter) UI.setHudTitle(hudLabelGetter());
});

UI.init();
