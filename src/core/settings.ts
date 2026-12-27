/**
 * 全局设置（localStorage 持久化）
 * 存储键保持 pixel_parkour_settings_v1，向后兼容旧版键位与二段跳/二段冲刺设置；
 * 在 v2 分支（未完成版）基础上合入多语言 locale 与音频音量/开关字段（未采用 CRT 扫描线，保持暮色苔岩画风）。
 * 浏览器与 Node 通用：Node 下 localStorage 不存在时静默回退默认值，不抛异常。
 */

export type Locale = 'zh' | 'en';

const STORAGE_KEY = 'pixel_parkour_settings_v1';

export interface SettingsData {
  /** 仅存被改过的主键（action -> key code），空对象表示全部默认键位（与原版格式完全一致） */
  keymap: Record<string, string>;
  doubleJump: boolean;
  doubleDash: boolean;
  locale: Locale;
  bgmEnabled: boolean;
  sfxEnabled: boolean;
  /** 0~1 主音量 */
  masterVolume: number;
  /** 0~1 音乐音量 */
  bgmVolume: number;
  /** 0~1 音效音量 */
  sfxVolume: number;
  /** 剧情字幕（画布外横条 S/C 显示开关；E 结算文案不受影响） */
  storySubtitles: boolean;
}

type SettingsListener = (data: SettingsData) => void;

const listeners = new Set<SettingsListener>();

function clamp01(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : fallback;
}

function isLocale(v: unknown): v is Locale {
  return v === 'zh' || v === 'en';
}

function cloneDefaults(): SettingsData {
  return {
    keymap: {},
    doubleJump: false,
    doubleDash: false,
    locale: 'zh',
    bgmEnabled: true,
    sfxEnabled: true,
    masterVolume: 0.75,
    bgmVolume: 0.5,
    sfxVolume: 0.85,
    storySubtitles: true,
  };
}

function normalize(data: Partial<SettingsData>): SettingsData {
  const def = cloneDefaults();
  const km: Record<string, string> = {};
  if (data.keymap && typeof data.keymap === 'object') {
    for (const [k, v] of Object.entries(data.keymap)) {
      if (typeof v === 'string' && v.length > 0) km[k] = v;
    }
  }
  return {
    keymap: km,
    doubleJump: typeof data.doubleJump === 'boolean' ? data.doubleJump : def.doubleJump,
    doubleDash: typeof data.doubleDash === 'boolean' ? data.doubleDash : def.doubleDash,
    locale: isLocale(data.locale) ? data.locale : def.locale,
    bgmEnabled: typeof data.bgmEnabled === 'boolean' ? data.bgmEnabled : def.bgmEnabled,
    sfxEnabled: typeof data.sfxEnabled === 'boolean' ? data.sfxEnabled : def.sfxEnabled,
    masterVolume: clamp01(data.masterVolume, def.masterVolume),
    bgmVolume: clamp01(data.bgmVolume, def.bgmVolume),
    sfxVolume: clamp01(data.sfxVolume, def.sfxVolume),
    storySubtitles: typeof data.storySubtitles === 'boolean' ? data.storySubtitles : def.storySubtitles,
  };
}

function load(): SettingsData {
  try {
    if (typeof localStorage === 'undefined') return cloneDefaults();
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return normalize(JSON.parse(raw) as Partial<SettingsData>);
  } catch {}
  return cloneDefaults();
}

function persist(data: SettingsData) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {}
}

function notify() {
  for (const fn of listeners) fn(Settings.data);
}

export const Settings = {
  data: load(),

  save() {
    persist(Settings.data);
  },

  subscribe(fn: SettingsListener): () => void {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },

  setKey(action: string, code: string) {
    Settings.data.keymap[action] = code;
    persist(Settings.data);
    notify();
  },

  resetKeymap() {
    Settings.data.keymap = {};
    persist(Settings.data);
    notify();
  },

  setDoubleJump(v: boolean) {
    Settings.data.doubleJump = !!v;
    persist(Settings.data);
    notify();
  },

  setDoubleDash(v: boolean) {
    Settings.data.doubleDash = !!v;
    persist(Settings.data);
    notify();
  },

  setLocale(v: Locale) {
    if (!isLocale(v)) return;
    Settings.data.locale = v;
    persist(Settings.data);
    notify();
  },

  setBgmEnabled(v: boolean) {
    Settings.data.bgmEnabled = !!v;
    persist(Settings.data);
    notify();
  },

  setSfxEnabled(v: boolean) {
    Settings.data.sfxEnabled = !!v;
    persist(Settings.data);
    notify();
  },

  setMasterVolume(v: number) {
    Settings.data.masterVolume = clamp01(v, Settings.data.masterVolume);
    persist(Settings.data);
    notify();
  },

  setBgmVolume(v: number) {
    Settings.data.bgmVolume = clamp01(v, Settings.data.bgmVolume);
    persist(Settings.data);
    notify();
  },

  setSfxVolume(v: number) {
    Settings.data.sfxVolume = clamp01(v, Settings.data.sfxVolume);
    persist(Settings.data);
    notify();
  },

  setStorySubtitles(v: boolean) {
    Settings.data.storySubtitles = !!v;
    persist(Settings.data);
    notify();
  },
};
