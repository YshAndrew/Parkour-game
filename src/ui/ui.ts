/**
 * DOM UI 控制器 —— 菜单、暂停、结算、设置覆盖层
 * 文案统一走 i18n（Settings.data.locale，中/英实时切换）；
 * 关卡显示名与提示在英文模式下优先取 nameEn / hintEn（缺省回退中文）。
 */

import { LevelRegistry } from '../levels/registry';
import { Save } from '../core/save-data';
import { Settings } from '../core/settings.ts';
import { Audio } from '../core/audio';
import { KEYMAP, refreshKeymap } from '../core/controls';
import type { Action } from '../core/controls';
import {
  t,
  levelName,
  levelHint,
  infinityRoundWinTitle,
  infinityContinueLabel,
  infinityRunSummary,
  keyConflictMessage,
} from '../core/i18n';
import type { TranslationKey } from '../core/i18n';

const hud = document.getElementById('hud') as HTMLElement;
const overlay = document.getElementById('overlay') as HTMLElement;
const flash = document.getElementById('flash') as HTMLElement;
const levelTitle = document.getElementById('hud-level') as HTMLElement;
const coinText = document.getElementById('hud-coins') as HTMLElement;
const deathText = document.getElementById('hud-deaths') as HTMLElement;
const timeText = document.getElementById('hud-time') as HTMLElement;

/** 把 KeyC / ArrowLeft 等 code 转成紧凑易读的 C / ← 显示标签 */
export function prettyKey(code: string): string {
  const arrowMap: Record<string, string> = {
    ArrowLeft: '←',
    ArrowRight: '→',
    ArrowUp: '↑',
    ArrowDown: '↓',
    Space: 'Space',
    Escape: 'Esc',
  };
  if (arrowMap[code]) return arrowMap[code];
  if (code.startsWith('Key') && code.length === 4) return code.slice(3).toUpperCase();
  if (code.startsWith('Digit') && code.length === 6) return code.slice(5);
  return code;
}

const KEY_LABEL_KEYS: Record<Action, TranslationKey> = {
  left: 'keyLeft',
  right: 'keyRight',
  up: 'keyUp',
  down: 'keyDown',
  jump: 'keyJump',
  dash: 'keyDash',
  pause: 'keyPause',
  restart: 'keyRestart',
};

/** 设置页内提示信息（重绑冲突等），下次渲染时展示 */
let settingsMsg = '';

/** 当前打开的面板（供切换语言时就地重绘） */
type PanelState =
  | { kind: 'title' }
  | { kind: 'select' }
  | { kind: 'infinity' }
  | { kind: 'settings'; back: () => void }
  | { kind: 'pause'; onResume: () => void }
  | { kind: 'win'; data: WinData }
  | null;

let activePanel: PanelState = null;
let rebindCleanup: (() => void) | null = null;

// Celeste 式菜单导航状态：C 确认、X 取消/返回、方向键移动焦点
let kbIndex = -1;
let lastPanelKind: string | null = null;
let panelShownAt = 0;

export interface WinData {
  levelId: string;
  levelIndex: number;
  ms: number;
  deaths: number;
  coins: number;
  totalCoins: number;
  isLast: boolean;
  isInfinity?: boolean;
  round?: number;
  runDeaths?: number;
  runCoins?: number;
}

/** HUD 节流：每帧都收 game:tick，但只在数值变化或 ≥100ms 时才真正写 DOM */
const hudCache = { ms: -1, deaths: -1, coins: -1, totalCoins: -1 };
let hudLastWrite = 0;

export const UI = {
  init() {
    Audio.init();
    document.documentElement.lang = Settings.data.locale === 'en' ? 'en' : 'zh-CN';
    UI.showOverlay();
    UI.showTitle();
    window.addEventListener('resize', () => UI.syncHudToCanvas());
    // 捕获阶段拦截菜单按键，防止 Pause 界面的 C/X/Esc 漏进 Phaser 物理输入
    window.addEventListener('keydown', onMenuKeyDown, true);
    overlay.addEventListener('pointerover', onMenuPointerOver);
  },

  /** 调试/验收用：返回当前面板、键盘焦点位置与焦点文本 */
  getMenuDebug() {
    const items = menuItems();
    return {
      panel: activePanel?.kind ?? null,
      overlayActive: overlay.classList.contains('active'),
      rebinding: Boolean(rebindCleanup),
      kbIndex,
      focusedText: items[kbIndex]?.textContent ?? null,
      focusedRole: (items[kbIndex]?.dataset.menuRole ?? null) as string | null,
      itemCount: items.length,
    };
  },

  /** 语言切换后就地刷新当前打开的面板与 HUD 图标提示 */
  refreshLocale() {
    document.documentElement.lang = Settings.data.locale === 'en' ? 'en' : 'zh-CN';
    document.title = Settings.data.locale === 'en' ? 'Pixel Parkour — Dusk Moss Ruins' : '像素跑酷 Pixel Parkour';
    coinText.title = t('hudCoins');
    deathText.title = t('hudDeaths');
    timeText.title = t('hudTime');

    const p = activePanel;
    if (!p) return;
    // 若用户正在键位监听态切语言，取消旧监听避免悬挂
    if (rebindCleanup) rebindCleanup();
    switch (p.kind) {
      case 'title':
        UI.showTitle();
        break;
      case 'select':
        UI.showLevelSelect();
        break;
      case 'infinity':
        UI.showInfinitySelect();
        break;
      case 'settings':
        UI.showSettings(p.back);
        break;
      case 'pause':
        UI.showPause(p.onResume);
        break;
      case 'win':
        UI.showWin(p.data);
        break;
    }
  },

  /** 由 main 在 Phaser 画布创建完成后调用，绑定尺寸监听 */
  bindCanvas() {
    const canvas = document.querySelector('#game-container canvas');
    if (canvas && typeof ResizeObserver !== 'undefined') {
      new ResizeObserver(() => UI.syncHudToCanvas()).observe(canvas);
    }
    UI.syncHudToCanvas();
  },

  /** 把 HUD 覆盖层对齐到 canvas 的实际显示区域，避免落在黑边上 */
  syncHudToCanvas() {
    const app = document.getElementById('app');
    const canvas = document.querySelector('#game-container canvas') as HTMLCanvasElement | null;
    if (!app || !canvas) return;
    const a = app.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    hud.style.left = `${c.left - a.left}px`;
    hud.style.top = `${c.top - a.top}px`;
    hud.style.width = `${c.width}px`;
    hud.style.height = `${c.height}px`;
  },

  // ---------- 菜单 ----------

  showTitle() {
    activePanel = { kind: 'title' };
    UI.clearOverlay();
    UI.showOverlay();
    const dashKey = prettyKey(KEYMAP.dash[0] ?? 'X');
    const jumpKey = prettyKey(KEYMAP.jump[0] ?? 'C');
    const panel = UI.panel([
      UI.h1(t('appTitle')),
      UI.p(t('appSubtitle')),
      UI.controlsTable({
        [`${t('ctrlMove')}:`]: '← → ↑ ↓ / A D W S',
        [`${t('ctrlJump')}:`]: jumpKey,
        [`${t('ctrlDash')}:`]: `${dashKey}（←→↑↓）`,
        [`${t('ctrlDrop')}:`]: `↓ + ${jumpKey}`,
        [`${t('ctrlPause')}:`]: 'Esc',
        [`${t('ctrlRestart')}:`]: 'R',
      }),
      UI.btn(t('btnPlay'), () => UI.emit('play-next'), '', 'primary'),
      UI.btn(t('btnInfinity'), () => UI.showInfinitySelect(), 'secondary'),
      UI.btn(t('btnLevelSelect'), () => UI.showLevelSelect(), 'secondary'),
      UI.btn(t('btnSettings'), () => UI.showSettings(UI.showTitle), 'secondary'),
      UI.btn(
        t('btnEditor'),
        () => {
          window.location.href = './editor.html';
        },
        'secondary',
      ),
      UI.p(t('menuHintCeleste'), 'menu-hint'),
    ]);
    overlay.appendChild(panel);
    setupPanelFocus();
  },

  showLevelSelect() {
    activePanel = { kind: 'select' };
    UI.clearOverlay();
    UI.showOverlay();
    const panel = UI.panel([UI.h1(t('levelSelectTitle')), UI.div('level-grid')]);
    const grid = panel.querySelector('.level-grid') as HTMLDivElement;

    for (const lv of LevelRegistry.all) {
      const unlocked = lv.index <= Save.data.unlocked;
      const save = Save.level(lv.id);
      const card = document.createElement('div');
      card.className = unlocked ? 'level-card' : 'level-card dim';
      if (!unlocked) card.style.pointerEvents = 'none';
      const themeBadge: Record<string, string> = { forest: '#9fd089', cave: '#8fd8c8', sky: '#f3b8a8' };
      const badgeColor = themeBadge[lv.theme ?? 'forest'] ?? '#f0be62';
      card.style.setProperty('--theme', unlocked ? badgeColor : '#5b6b70');
      card.innerHTML = `
        <div class="num" style="background:${unlocked ? badgeColor : '#4c585e'}">${lv.index + 1}</div>
        <div class="name">${levelName(lv)}</div>
        <div class="hint">${unlocked ? levelHint(lv) : t('levelLocked')}</div>
        <div class="best">${save.bestMs !== null ? `${t('levelBest')} ${UI.fmtTime(save.bestMs)} · ${t('levelCoinsWord')} ${save.coins}/${save.totalCoins}` : ''}</div>
      `;
      card.addEventListener('click', () => {
        Audio.unlock(true);
        Audio.sfx('ui');
        UI.emit('play-level', lv.index);
      });
      grid.appendChild(card);
    }

    panel.appendChild(UI.btn(t('btnBack'), () => UI.showTitle(), 'secondary', 'back'));
    overlay.appendChild(panel);
    setupPanelFocus();
  },

  // ---------- 无限模式难度选单 ----------

  showInfinitySelect() {
    activePanel = { kind: 'infinity' };
    UI.clearOverlay();
    UI.showOverlay();
    const panel = UI.panel([
      UI.h1(t('infinityTitle')),
      UI.p(t('infinityDesc')),
      UI.btn(`${t('diffRelax')} 0.2`, () => UI.emit('play-infinity', 0.2)),
      UI.btn(`${t('diffNormal')} 0.5`, () => UI.emit('play-infinity', 0.5)),
      UI.btn(`${t('diffHard')} 0.75`, () => UI.emit('play-infinity', 0.75)),
      UI.btn(`${t('diffExtreme')} 1.0`, () => UI.emit('play-infinity', 1.0), 'secondary'),
      UI.btn(t('btnBack'), () => UI.showTitle(), 'secondary', 'back'),
    ]);
    overlay.appendChild(panel);
    setupPanelFocus();
  },

  // ---------- 设置 ----------

  showSettings(back: () => void) {
    activePanel = { kind: 'settings', back };
    UI.clearOverlay();
    UI.showOverlay();
    const d = Settings.data;
    const panel = UI.panel([UI.h1(t('settingsTitle'))]);

    // 语言切换
    const langSection = UI.div('settings-section', '');
    langSection.appendChild(makeLangRow(back));
    panel.appendChild(langSection);

    // 音频开关与音量
    const audioSection = UI.div('settings-section', `<h2>${t('setAudio')}</h2>`);
    audioSection.appendChild(
      makeToggle(t('setBgm'), d.bgmEnabled, (v) => {
        Settings.setBgmEnabled(v);
      }),
    );
    audioSection.appendChild(
      makeToggle(t('setSfx'), d.sfxEnabled, (v) => {
        Settings.setSfxEnabled(v);
      }),
    );
    audioSection.appendChild(
      makeSlider(t('setMasterVol'), d.masterVolume, (v) => Settings.setMasterVolume(v)),
    );
    audioSection.appendChild(
      makeSlider(t('setBgmVol'), d.bgmVolume, (v) => Settings.setBgmVolume(v)),
    );
    audioSection.appendChild(
      makeSlider(t('setSfxVol'), d.sfxVolume, (v) => Settings.setSfxVolume(v)),
    );
    panel.appendChild(audioSection);

    // 键位
    const keySection = UI.div('settings-section', `<h2>${t('setKeys')}</h2>`);
    const keyRows = document.createElement('div');
    keyRows.className = 'settings-rows';
    for (const action of Object.keys(KEYMAP) as Action[]) {
      const row = document.createElement('div');
      row.className = 'key-row';
      const label = document.createElement('span');
      label.textContent = t(KEY_LABEL_KEYS[action]);
      const btn = document.createElement('button');
      btn.className = 'key-bind';
      btn.textContent = prettyKey(KEYMAP[action][0]);
      btn.addEventListener('click', () => beginRebind(action, btn, back));
      row.append(label, btn);
      keyRows.appendChild(row);
    }
    keySection.appendChild(keyRows);
    keySection.appendChild(
      UI.btn(
        t('setKeyReset'),
        () => {
          Settings.resetKeymap();
          refreshKeymap();
          UI.showSettings(back);
        },
        'secondary',
      ),
    );
    panel.appendChild(keySection);

    const diffSection = UI.div('settings-section', `<h2>${t('setGameplay')}</h2>`);
    diffSection.appendChild(
      makeToggle(t('setDoubleJump'), d.doubleJump, (v) => {
        Settings.setDoubleJump(v);
      }),
    );
    diffSection.appendChild(
      makeToggle(t('setDoubleDash'), d.doubleDash, (v) => {
        Settings.setDoubleDash(v);
      }),
    );
    panel.appendChild(diffSection);

    if (settingsMsg) {
      const msg = UI.div('settings-msg', settingsMsg);
      settingsMsg = '';
      panel.appendChild(msg);
    }
    panel.appendChild(UI.btn(t('btnBack'), back, 'secondary', 'back'));
    overlay.appendChild(panel);
    setupPanelFocus();
  },

  // ---------- 游戏内 ----------

  showHUD(levelNameText: string) {
    UI.syncHudToCanvas();
    hud.classList.remove('hidden');
    levelTitle.textContent = levelNameText;
    UI.refreshLocale();
    coinText.textContent = '0 / 0';
    deathText.textContent = '0';
    timeText.textContent = '0.0s';
    hudCache.ms = -1;
    hudCache.deaths = -1;
    hudCache.coins = -1;
    hudCache.totalCoins = -1;
    hudLastWrite = 0;
  },
  setHudTitle(text: string) {
    levelTitle.textContent = text;
  },
  hideHUD() {
    hud.classList.add('hidden');
  },

  updateHUD({ ms, deaths, coins, totalCoins }: { ms: number; deaths: number; coins: number; totalCoins: number }) {
    const now = performance.now();
    const urgent = deaths !== hudCache.deaths || coins !== hudCache.coins || totalCoins !== hudCache.totalCoins;
    if (!urgent && now - hudLastWrite < 100) return;
    hudCache.ms = ms;
    hudCache.deaths = deaths;
    hudCache.coins = coins;
    hudCache.totalCoins = totalCoins;
    hudLastWrite = now;
    coinText.textContent = `${coins} / ${totalCoins}`;
    deathText.textContent = `${deaths}`;
    timeText.textContent = `${(ms / 1000).toFixed(1)}s`;
  },

  flashDeath() {
    flash.classList.add('on');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => flash.classList.remove('on'));
    });
  },

  // ---------- 暂停 ----------

  showPause(onResume: () => void) {
    activePanel = { kind: 'pause', onResume };
    UI.clearOverlay();
    overlay.classList.add('active');
    const panel = UI.panel([
      UI.h1(t('pauseTitle')),
      UI.btn(
        t('btnResume'),
        () => {
          overlay.classList.remove('active');
          onResume();
        },
        '',
        'resume',
      ),
      UI.btn(t('btnRestart'), () => UI.emit('restart')),
      UI.btn(t('btnSettings'), () => UI.showSettings(() => UI.showPause(onResume))),
      UI.btn(t('btnMenu'), () => UI.emit('go-menu')),
      UI.p(t('menuHintCeleste'), 'menu-hint'),
    ]);
    overlay.appendChild(panel);
    setupPanelFocus();
  },

  hidePause() {
    if (activePanel?.kind === 'pause') {
      activePanel = null;
      lastPanelKind = null;
      kbIndex = -1;
    }
    overlay.classList.remove('active');
    UI.clearOverlay();
  },

  // ---------- 结算 ----------

  showWin(data: WinData) {
    activePanel = { kind: 'win', data };
    UI.clearOverlay();
    overlay.classList.add('active');
    const save = Save.level(data.levelId);
    const isBest = save.bestMs !== null && data.ms <= save.bestMs;
    const panel = UI.panel([
      UI.h1(data.isInfinity ? infinityRoundWinTitle(data.round ?? 1) : t('winTitle')),
      UI.div('stats', `
        <div class="stat">${t('statTime')} <b class="${isBest ? 'new-best' : ''}">${UI.fmtTime(data.ms)}</b></div>
        <div class="stat">${t('statDeaths')} <b>${data.deaths}</b></div>
        <div class="stat">${t('statCoins')} <b>${data.coins} / ${data.totalCoins}</b></div>
        ${
          data.isInfinity
            ? `<div class="stat">${infinityRunSummary(data.round ?? 0, data.runDeaths ?? 0, data.runCoins ?? 0)}</div>`
            : ''
        }
      `),
      data.isInfinity
        ? UI.btn(infinityContinueLabel((data.round ?? 0) + 1), () => UI.emit('infinity-next'), '', 'next')
        : data.isLast
          ? UI.p(t('winAllCleared'))
          : UI.btn(t('btnNextLevel'), () => UI.emit('play-next', data.levelIndex + 1), '', 'next'),
      UI.btn(t('btnLevelSelect'), () => UI.showLevelSelect(), 'secondary', 'back'),
      UI.btn(t('btnMenuShort'), () => UI.emit('go-menu'), 'secondary'),
      UI.p(
        data.isLast
          ? t('winHintLast')
          : data.isInfinity
            ? t('winHintNextInfinity')
            : t('winHintNext'),
        'menu-hint win-hint',
      ),
    ]);
    overlay.appendChild(panel);
    setupPanelFocus();
  },

  // ---------- 工具 ----------

  showOverlay() {
    overlay.classList.add('active');
  },
  hideOverlay() {
    activePanel = null;
    lastPanelKind = null;
    kbIndex = -1;
    overlay.classList.remove('active');
    UI.clearOverlay();
  },
  clearOverlay() {
    overlay.innerHTML = '';
  },

  fmtTime(ms: number) {
    const s = (ms / 1000).toFixed(2);
    return `${s}s`;
  },

  // DOM 工厂
  panel(children: HTMLElement[]) {
    const el = document.createElement('div');
    el.className = 'panel';
    for (const c of children) el.appendChild(c);
    return el;
  },
  h1(text: string) {
    const el = document.createElement('h1');
    el.textContent = text;
    return el;
  },
  p(text: string, cls = 'sub') {
    const el = document.createElement('div');
    el.className = cls;
    el.textContent = text;
    return el;
  },
  btn(label: string, onClick: () => void, cls = '', role?: string) {
    const el = document.createElement('button');
    el.className = 'px-btn' + (cls ? ' ' + cls : '');
    if (role) el.dataset.menuRole = role;
    el.textContent = label;
    el.addEventListener('click', () => {
      Audio.unlock(true);
      Audio.sfx('ui');
      onClick();
    });
    return el;
  },
  div(cls: string, html?: string) {
    const el = document.createElement('div');
    el.className = cls;
    if (html) el.innerHTML = html;
    return el;
  },
  controlsTable(map: Record<string, string>) {
    const el = document.createElement('div');
    el.className = 'controls-table';
    for (const [k, v] of Object.entries(map)) {
      const row = document.createElement('div');
      const kbd = document.createElement('kbd');
      kbd.textContent = k;
      row.append(kbd, document.createTextNode(' ' + v));
      el.appendChild(row);
    }
    return el;
  },

  // 简单事件总线
  listeners: new Map<string, Set<(d?: any) => void>>(),
  on(event: string, fn: (d?: any) => void) {
    if (!UI.listeners.has(event)) UI.listeners.set(event, new Set());
    UI.listeners.get(event)!.add(fn);
  },
  emit(event: string, data?: any) {
    UI.listeners.get(event)?.forEach((f) => f(data));
  },
};

// ---------- 设置页内部 ----------

/** 点击键位行进入"按任意键…"监听态 */
function beginRebind(action: Action, btn: HTMLButtonElement, back: () => void) {
  if (rebindCleanup) rebindCleanup();
  btn.textContent = t('setKeyListening');
  btn.classList.add('listening');
  const cleanup = () => {
    window.removeEventListener('keydown', handler, true);
    btn.classList.remove('listening');
    rebindCleanup = null;
  };
  rebindCleanup = cleanup;
  const handler = (e: KeyboardEvent) => {
    e.preventDefault();
    e.stopPropagation();
    cleanup();

    if (e.key === 'Escape') {
      settingsMsg = '';
      UI.showSettings(back);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey || ['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) {
      settingsMsg = t('setKeyModifierWarn');
      UI.showSettings(back);
      return;
    }
    const code = e.code;
    const conflict = (Object.keys(KEYMAP) as Action[]).find(
      (a) => a !== action && KEYMAP[a].includes(code),
    );
    if (conflict) {
      settingsMsg = keyConflictMessage(code, t(KEY_LABEL_KEYS[conflict]));
      UI.showSettings(back);
      return;
    }
    settingsMsg = '';
    Settings.setKey(action, code);
    refreshKeymap();
    UI.showSettings(back);
  };
  window.addEventListener('keydown', handler, true);
}

/** 开关行（音频 / 难度辅助设置） */
function makeToggle(label: string, on: boolean, onChange: (v: boolean) => void) {
  const row = document.createElement('div');
  row.className = 'toggle-row';
  const lbl = document.createElement('span');
  lbl.textContent = label;
  const sw = document.createElement('button');
  sw.className = 'switch' + (on ? ' on' : '');
  sw.setAttribute('aria-pressed', String(on));
  sw.addEventListener('click', () => {
    Audio.unlock(true);
    const v = !sw.classList.contains('on');
    sw.classList.toggle('on', v);
    sw.setAttribute('aria-pressed', String(v));
    onChange(v);
    Audio.sfx('ui');
  });
  row.append(lbl, sw);
  return row;
}

/** 音量滑条行（0~100% 步进 5%） */
function makeSlider(label: string, value: number, onChange: (v: number) => void) {
  const row = document.createElement('div');
  row.className = 'toggle-row slider-row';
  const lbl = document.createElement('span');
  lbl.textContent = label;
  const wrap = document.createElement('div');
  wrap.className = 'slider-wrap';
  const input = document.createElement('input');
  input.type = 'range';
  input.className = 'px-range';
  input.min = '0';
  input.max = '1';
  input.step = '0.05';
  input.value = String(value);
  const val = document.createElement('b');
  val.className = 'vol-val';
  val.textContent = `${Math.round(value * 100)}%`;
  input.addEventListener('input', () => {
    Audio.unlock(true);
    const v = Number(input.value);
    val.textContent = `${Math.round(v * 100)}%`;
    onChange(v);
  });
  input.addEventListener('change', () => Audio.sfx('ui'));
  wrap.append(input, val);
  row.append(lbl, wrap);
  return row;
}

/** 语言切换行（中文 / English 并排按钮，就地高亮当前语言） */
function makeLangRow(back: () => void) {
  const row = document.createElement('div');
  row.className = 'toggle-row';
  const lbl = document.createElement('span');
  lbl.textContent = t('setLang');
  const wrap = document.createElement('div');
  wrap.className = 'lang-btns';
  for (const [loc, label] of [
    ['zh', t('setLangZh')],
    ['en', t('setLangEn')],
  ] as const) {
    const b = document.createElement('button');
    b.className = 'lang-btn' + (Settings.data.locale === loc ? ' active' : '');
    b.textContent = label;
    b.dataset.locale = loc;
    b.addEventListener('click', () => {
      Audio.unlock(true);
      Settings.setLocale(loc);
      Audio.sfx('ui');
      UI.showSettings(back);
    });
    wrap.appendChild(b);
  }
  row.append(lbl, wrap);
  return row;
}

// ---------- Celeste 式全局菜单键盘导航（C 确认 / X 取消） ----------

const MENU_ITEM_SELECTOR =
  '.px-btn, .level-card:not(.dim), .key-bind, .switch, .lang-btn, .px-range';
const NAV_CODES = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
]);

function menuItems(): HTMLElement[] {
  return Array.from(overlay.querySelectorAll<HTMLElement>(MENU_ITEM_SELECTOR)).filter(
    (el) => el.getClientRects().length > 0,
  );
}

function markKbFocus(index: number, scroll: boolean) {
  const items = menuItems();
  overlay.querySelectorAll('.kb-focus').forEach((el) => el.classList.remove('kb-focus'));
  if (!items.length) {
    kbIndex = -1;
    return;
  }
  kbIndex = ((index % items.length) + items.length) % items.length;
  const target = items[kbIndex];
  target.classList.add('kb-focus');
  if (scroll) target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

function defaultFocusIndex(): number {
  const items = menuItems();
  if (!items.length) return -1;
  const kind = activePanel?.kind;
  const roleSelector =
    kind === 'win'
      ? '[data-menu-role="next"]'
      : kind === 'pause'
        ? '[data-menu-role="resume"]'
        : kind === 'title'
          ? '[data-menu-role="primary"]'
          : null;
  if (roleSelector) {
    const el = overlay.querySelector(roleSelector);
    const idx = el ? items.indexOf(el as HTMLElement) : -1;
    if (idx >= 0) return idx;
  }
  if (kind === 'select') {
    const firstCard = items.findIndex((el) => el.classList.contains('level-card'));
    if (firstCard >= 0) return firstCard;
  }
  return 0;
}

/** 渲染完一个面板后恢复/初始化键盘焦点；同类型面板重绘（切语言等）保留当前位置 */
function setupPanelFocus() {
  const kind = activePanel?.kind ?? null;
  const sameKind = lastPanelKind !== null && lastPanelKind === kind;
  lastPanelKind = kind;
  panelShownAt = performance.now();
  if (sameKind && kbIndex >= 0 && kbIndex < menuItems().length) markKbFocus(kbIndex, false);
  else markKbFocus(defaultFocusIndex(), false);
}

/** 方向移动（选关网格上下按同列跨行移动；滑条左右由调用方单独处理） */
function moveKbFocus(dir: number, vertical: boolean) {
  const items = menuItems();
  if (!items.length) return;
  const cur = items[((kbIndex % items.length) + items.length) % items.length] ?? items[0];
  if (vertical && cur.classList.contains('level-card')) {
    const cards = items.filter((el) => el.classList.contains('level-card'));
    const curTop = cur.offsetTop;
    const sameRow = cards.filter((el) => Math.abs(el.offsetTop - curTop) < 4);
    const col = Math.max(0, sameRow.indexOf(cur));
    const nextRows = cards
      .map((el) => el.offsetTop)
      .filter((top) => (dir > 0 ? top > curTop + 4 : top < curTop - 4));
    if (nextRows.length) {
      const targetTop = dir > 0 ? Math.min(...nextRows) : Math.max(...nextRows);
      const targetRow = cards.filter((el) => el.offsetTop === targetTop);
      const pick = targetRow[Math.min(col, targetRow.length - 1)];
      if (pick) markKbFocus(items.indexOf(pick), true);
      return;
    }
  }
  markKbFocus(kbIndex + dir, true);
}

function doMenuCancel() {
  Audio.unlock(true);
  if (!activePanel) return;
  // Celeste：暂停界面按取消键（X）直接回到游戏；其余面板回到上一级
  const selector =
    activePanel.kind === 'pause' ? '[data-menu-role="resume"]' : '[data-menu-role="back"]';
  const btn = overlay.querySelector<HTMLElement>(selector);
  btn?.click();
}

function onMenuKeyDown(e: KeyboardEvent) {
  if (!activePanel || !overlay.classList.contains('active')) return;
  if (rebindCleanup) return; // 键位重绑监听态完全交给重绑处理器，C/X 可被正常绑成按键
  if (e.ctrlKey || e.metaKey || e.altKey) return;

  const code = e.code;
  const isC = code === 'KeyC' || code === 'Enter'; // Enter 保留为兼容别名
  const isX = code === 'KeyX' || code === 'Escape'; // Esc 保留为兼容别名
  if (!isC && !isX && !NAV_CODES.has(code)) return;

  // 拦截在捕获阶段：Phaser KeyboardPlugin 收不到这些键，不会污染物理输入
  e.preventDefault();
  e.stopPropagation();

  // 防止长按自动连发跳过多关/连按多下确认
  if (e.repeat && !NAV_CODES.has(code)) return;

  if (NAV_CODES.has(code)) {
    const vertical = code === 'ArrowUp' || code === 'KeyW' || code === 'ArrowDown' || code === 'KeyS';
    const dir = code === 'ArrowUp' || code === 'KeyW' || code === 'ArrowLeft' || code === 'KeyA' ? -1 : 1;
    if (!vertical) {
      const items = menuItems();
      const cur = items[kbIndex];
      if (cur && cur.classList.contains('px-range')) {
        Audio.unlock(true);
        const range = cur as HTMLInputElement;
        const next = Math.min(1, Math.max(0, Number(range.value) + dir * 0.05));
        range.value = next.toFixed(2);
        range.dispatchEvent(new Event('input', { bubbles: true }));
        range.dispatchEvent(new Event('change', { bubbles: true }));
        return;
      }
    }
    moveKbFocus(dir, vertical);
    return;
  }

  // 打开面板瞬间的极短窗口防抖（同一次按键切换不立刻二次触发）
  if (performance.now() - panelShownAt < 60) return;

  if (isC) {
    const items = menuItems();
    const target = items[kbIndex] ?? items[defaultFocusIndex()];
    target?.click();
  } else if (isX) {
    doMenuCancel();
  }
}

/** 鼠标悬停与键盘焦点同步，避免鼠标指着一个按钮、键盘却确认另一个 */
function onMenuPointerOver(e: PointerEvent) {
  if (!activePanel) return;
  const target = (e.target as HTMLElement | null)?.closest(MENU_ITEM_SELECTOR);
  if (!(target instanceof HTMLElement)) return;
  const items = menuItems();
  const idx = items.indexOf(target);
  if (idx >= 0 && idx !== kbIndex) markKbFocus(idx, false);
}
