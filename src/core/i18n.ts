/**
 * 多语言（中 / 英）国际化字典与辅助函数
 * 字典主体沿用旧未完成版（pixel-parkour-source.zip）src/gameplay/i18n.ts，
 * 针对当前 Phaser 工程实际情况做了对齐：
 *  - 副标题改为暮色苔岩遗迹，不再写 8-BIT / CRT；
 *  - 跳跃默认无二段跳（设置可开），操作说明写「跳跃」而非「跳跃 / 二段跳」；
 *  - 无限模式四档起始难度与当前工程一致：0.2 / 0.5 / 0.75 / 1.0；
 *  - 语言实时读取 Settings.data.locale，切换后无需刷新页面。
 */

import { Settings } from './settings.ts';
import type { Locale } from './settings.ts';
import type { LevelMeta } from './map-format.ts';

export const TRANSLATIONS = {
  zh: {
    appTitle: '像素跑酷',
    appSubtitle: '暮色苔岩遗迹 · DUSK MOSS RUINS',
    tagline: '苔岩石拱间的精准跑酷 · 墙滑冲刺与弹跳机关',
    btnPlay: '开始游戏',
    btnContinue: '继续',
    btnInfinity: '无限模式',
    btnLevelSelect: '选关',
    btnEditor: '地图编辑器',
    btnSettings: '设置',
    btnBack: '返回',
    btnResume: '继续',
    btnRestart: '重来',
    btnRestartFull: '重新开始',
    btnNextLevel: '下一关',
    btnMenu: '回菜单',
    btnMenuShort: '菜单',
    controlsTitle: '操作按键',
    ctrlMove: '移动',
    ctrlJump: '跳跃',
    ctrlDash: '8 向冲刺',
    ctrlDrop: '下穿平台',
    ctrlRestart: '重来',
    ctrlPause: '暂停',
    titleDashNote: '冲刺方向由按住的 ←→↑↓ / WASD 决定',
    hudCoins: '金币',
    hudDeaths: '死亡次数',
    hudTime: '用时',
    levelSelectTitle: '选关',
    levelLocked: '通关上一关解锁',
    levelBest: '最佳',
    levelCoinsWord: '金币',
    infinityTitle: '无限模式',
    infinityDesc: '选择起始难度（之后每关 +0.05 递增）',
    diffRelax: '轻松',
    diffNormal: '普通',
    diffHard: '困难',
    diffExtreme: '极限',
    infinityDiffLabel: '难度',
    pauseTitle: '暂停',
    winTitle: '关卡完成！',
    winAllCleared: '全关卡通关！感谢游玩 🎉',
    statTime: '用时',
    statDeaths: '死亡',
    statCoins: '金币',
    settingsTitle: '设置',
    setLang: '语言 / Language',
    setLangZh: '简体中文',
    setLangEn: 'English',
    setAudio: '音频与音量',
    setBgm: '背景音乐 (BGM)',
    setSfx: '动作音效 (SFX)',
    setMasterVol: '主音量',
    setBgmVol: '音乐音量',
    setSfxVol: '音效音量',
    setGameplay: '难度辅助',
    setDoubleJump: '二段跳（滞空时可再跳一次）',
    setDoubleDash: '二段冲刺（滞空时可冲刺两次）',
    setKeys: '键位（点击按键重新绑定，Esc 取消）',
    setKeyListening: '按任意键…',
    setKeyReset: '恢复默认键位',
    setKeyModifierWarn: '不支持修饰键/组合键，请按一个普通键',
    on: '开启',
    off: '关闭',
    keyLeft: '左移',
    keyRight: '右移',
    keyUp: '上（方向）',
    keyDown: '下（方向）',
    keyJump: '跳',
    keyDash: '冲刺',
    keyPause: '暂停',
    keyRestart: '重来',
    themeForest: '森林',
    themeCave: '苔窟',
    themeSky: '云海',
    menuHintCeleste: '菜单操作：↑↓ 选择 · C 确认 · X 返回',
    ctrlMenuSelect: '菜单选择',
    ctrlMenuConfirm: '菜单确认 / 下一关',
    ctrlMenuCancel: '菜单取消 / 返回',
    winHintNext: '快捷键：C 下一关 · X 返回选关',
    winHintNextInfinity: '快捷键：C 继续下一轮 · X 返回选关',
    winHintLast: '快捷键：C 前往选关 · X 回主菜单',
    btnJournal: '灯志',
    btnShop: '灯器小铺',
    btnTabEchoes: '关卡回声',
    btnTabCodex: '信物与图鉴',
    journalLocked: '尚未抵达这段驿路',
    journalOpenHint: '通关关卡会自动开放本关全部灯柱回响供查阅。',
    echoOpenTag: '已开放',
    echoLockedTag: '未开放',
    setStorySubtitles: '剧情字幕（画布外横条）',
    winStoryLabel: '门径纪事',
    winEchoUnlockedNote: '本关全部灯柱回响已开放，可在灯志查阅',
    shopWallet: '钱包灯芯币',
    shopTotalPool: '战役固定币池共 72 枚，全部商品总价 48 币。主线结局不设金币门槛。',
    shopSkinsTitle: '残影染色（不改变面具、披风与围巾配色）',
    shopTrinketsTitle: '纪念摆件橱窗',
    shopBuy: '购买',
    shopEquip: '装备',
    shopEquipped: '装备中',
    shopOwned: '已拥有',
    shopPoor: '币不足',
    skinDefaultName: '原色残影',
    skinDefaultDesc: '暖金与苔青双色冲刺残影（默认经典配色）。',
    starSpeed: '疾风',
    starCoins: '拾穗',
    starNoHit: '不折',
    bestiaryPlayHint: '点击下方按钮切换霜偶动作预览（图鉴演示，非关卡内战斗）',
    huskIdleBtn: '蛰伏',
    huskLungeBtn: '扑击',
    huskShatterBtn: '碎裂',
    journalSLabel: '引语',
  },
  en: {
    appTitle: 'PIXEL PARKOUR',
    appSubtitle: 'DUSK MOSS RUINS',
    tagline: 'Tight movement among mossy arches · Wall-jumps, dashes & bounce pads',
    btnPlay: 'START GAME',
    btnContinue: 'CONTINUE',
    btnInfinity: 'INFINITY MODE',
    btnLevelSelect: 'LEVEL SELECT',
    btnEditor: 'MAP EDITOR',
    btnSettings: 'SETTINGS',
    btnBack: 'BACK',
    btnResume: 'RESUME',
    btnRestart: 'RESTART',
    btnRestartFull: 'RESTART',
    btnNextLevel: 'NEXT LEVEL',
    btnMenu: 'MAIN MENU',
    btnMenuShort: 'MENU',
    controlsTitle: 'CONTROLS',
    ctrlMove: 'Move',
    ctrlJump: 'Jump',
    ctrlDash: '8-Way Dash',
    ctrlDrop: 'Drop Through',
    ctrlRestart: 'Restart',
    ctrlPause: 'Pause',
    titleDashNote: 'Dash follows your held arrow / WASD direction',
    hudCoins: 'Coins',
    hudDeaths: 'Deaths',
    hudTime: 'Time',
    levelSelectTitle: 'LEVEL SELECT',
    levelLocked: 'Clear previous level to unlock',
    levelBest: 'BEST',
    levelCoinsWord: 'COINS',
    infinityTitle: 'INFINITY MODE',
    infinityDesc: 'Pick a starting difficulty (rises +0.05 every clear)',
    diffRelax: 'CASUAL',
    diffNormal: 'NORMAL',
    diffHard: 'HARD',
    diffExtreme: 'EXTREME',
    infinityDiffLabel: 'DIFF',
    pauseTitle: 'PAUSED',
    winTitle: 'STAGE CLEAR!',
    winAllCleared: 'ALL STAGES CLEARED! THANKS FOR PLAYING!',
    statTime: 'TIME',
    statDeaths: 'DEATHS',
    statCoins: 'COINS',
    settingsTitle: 'SETTINGS',
    setLang: 'Language / 语言',
    setLangZh: '简体中文',
    setLangEn: 'English',
    setAudio: 'AUDIO & VOLUME',
    setBgm: 'Music (BGM)',
    setSfx: 'Sound Effects (SFX)',
    setMasterVol: 'Master Volume',
    setBgmVol: 'Music Volume',
    setSfxVol: 'SFX Volume',
    setGameplay: 'ASSISTS',
    setDoubleJump: 'Double Jump (extra mid-air jump)',
    setDoubleDash: 'Double Dash (two air dashes)',
    setKeys: 'KEY BINDINGS (click to rebind, Esc cancels)',
    setKeyListening: 'PRESS ANY KEY...',
    setKeyReset: 'Reset Defaults',
    setKeyModifierWarn: 'Modifier / combo keys not supported',
    on: 'ON',
    off: 'OFF',
    keyLeft: 'Move Left',
    keyRight: 'Move Right',
    keyUp: 'Up (Aim)',
    keyDown: 'Down (Aim)',
    keyJump: 'Jump',
    keyDash: 'Dash',
    keyPause: 'Pause',
    keyRestart: 'Restart',
    themeForest: 'Forest',
    themeCave: 'Cave',
    themeSky: 'Sky',
    menuHintCeleste: 'Menu: ↑↓ Select · C Confirm · X Back',
    ctrlMenuSelect: 'Menu Select',
    ctrlMenuConfirm: 'Menu Confirm / Next',
    ctrlMenuCancel: 'Menu Back / Cancel',
    winHintNext: 'Shortcuts: C Next level · X Level select',
    winHintNextInfinity: 'Shortcuts: C Next round · X Level select',
    winHintLast: 'Shortcuts: C Level select · X Main menu',
    btnJournal: 'CHRONICLE',
    btnShop: 'LAMP SHOP',
    btnTabEchoes: 'STAGE ECHOES',
    btnTabCodex: 'RELICS & CODEX',
    journalLocked: 'Road not reached yet',
    journalOpenHint: 'Clearing a stage unlocks both of its lantern echoes for reading here.',
    echoOpenTag: 'UNLOCKED',
    echoLockedTag: 'LOCKED',
    setStorySubtitles: 'Story Subtitles (below canvas)',
    winStoryLabel: 'JOURNEY NOTE',
    winEchoUnlockedNote: 'All lantern echoes of this stage are unlocked in the Chronicle.',
    shopWallet: 'WALLET COINS',
    shopTotalPool: '72 fixed campaign coins; full shop costs 48. Endings never require coins.',
    shopSkinsTitle: 'Trail Dyes (mask, cloak and scarf colors unchanged)',
    shopTrinketsTitle: 'Keepsake Display Shelf',
    shopBuy: 'BUY',
    shopEquip: 'EQUIP',
    shopEquipped: 'EQUIPPED',
    shopOwned: 'OWNED',
    shopPoor: 'NOT ENOUGH',
    skinDefaultName: 'Original Trail',
    skinDefaultDesc: 'Warm gold and teal dash afterimages (default classic trail).',
    starSpeed: 'GALE',
    starCoins: 'GLEANER',
    starNoHit: 'UNBROKEN',
    bestiaryPlayHint: 'Use buttons below to preview husk motion (codex demo, non-combat).',
    huskIdleBtn: 'Dormant',
    huskLungeBtn: 'Lunge',
    huskShatterBtn: 'Shatter',
    journalSLabel: 'INTRO',
  },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS.zh;

/** 指定语言查词（带中文回退兜底，应对未来漏翻的 key） */
export function tFor(locale: Locale, key: TranslationKey): string {
  const dict = TRANSLATIONS[locale] as Record<string, string>;
  return dict[key] ?? (TRANSLATIONS.zh as Record<string, string>)[key] ?? String(key);
}

/** 当前语言查词 */
export function t(key: TranslationKey): string {
  return tFor(Settings.data.locale, key);
}

export function getLocale(): Locale {
  return Settings.data.locale;
}

/** 关卡显示名（英文缺 nameEn 时回退中文名） */
export function levelName(lv: Pick<LevelMeta, 'name' | 'nameEn'>): string {
  if (Settings.data.locale === 'en' && lv.nameEn) return lv.nameEn;
  return lv.name;
}

/** 关卡提示（英文缺 hintEn 时回退中文提示） */
export function levelHint(lv: Pick<LevelMeta, 'hint' | 'hintEn'>): string {
  if (Settings.data.locale === 'en' && lv.hintEn) return lv.hintEn;
  return lv.hint ?? '';
}

/** 无限模式 HUD / 关卡标签 */
export function infinityLabel(roundNum: number, diff: number): string {
  if (Settings.data.locale === 'en') {
    return `INFINITY · STAGE ${roundNum} (${t('infinityDiffLabel')} ${diff.toFixed(2)})`;
  }
  return `无限模式 · 第 ${roundNum} 关（${t('infinityDiffLabel')} ${diff.toFixed(2)}）`;
}

export function infinityRoundWinTitle(roundNum: number): string {
  if (Settings.data.locale === 'en') return `STAGE ${roundNum} CLEAR!`;
  return `第 ${roundNum} 关完成！`;
}

export function infinityContinueLabel(nextRoundNum: number): string {
  if (Settings.data.locale === 'en') return `NEXT STAGE (STAGE ${nextRoundNum})`;
  return `继续无限（第 ${nextRoundNum} 关）`;
}

export function infinityRunSummary(roundNum: number, runDeaths: number, runCoins: number): string {
  if (Settings.data.locale === 'en') {
    return `RUN TOTAL: <b>${roundNum}</b> STAGES · <b>${runDeaths}</b> ${t('statDeaths')} · <b>${runCoins}</b> ${t('statCoins')}`;
  }
  return `无限累计：通关 <b>${roundNum}</b> 关 · 死亡 <b>${runDeaths}</b> · 金币 <b>${runCoins}</b>`;
}

export function keyConflictMessage(code: string, actionLabel: string): string {
  if (Settings.data.locale === 'en') {
    return `"${code}" is already bound to "${actionLabel}"`;
  }
  return `「${code}」已被「${actionLabel}」占用，请换一个键`;
}

export function infinityBeaconLabel(n: number): string {
  return Settings.data.locale === 'en'
    ? `Beyond-fog signal: beacon #${n} lit`
    : `雾外灯号：第 ${n} 座远桩已亮`;
}

export function formatTimeMs(ms: number): string {
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const remS = s % 60;
  const cs = Math.floor((ms % 1000) / 10);
  return `${String(m).padStart(2, '0')}:${String(remS).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}
