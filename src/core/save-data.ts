/**
 * 本地存档：关卡成绩、已解锁下标、剧情灯志、皮肤/摆件商店钱包与一次性战役迁移。
 * 存储键保持 pixel_parkour_v1；Settings（语言/音量/键位/字幕开关）存独立键不受影响。
 */

import type { LevelStarEvaluation } from './p2-contracts.ts';
import {
  DEFAULT_SKIN_ID,
  SHOP_SKINS,
  SHOP_TRINKETS,
  STORY_CAMPAIGN_TAG,
  STORY_LEVEL_IDS,
} from './story-data.ts';
import { LevelRegistry } from '../levels/registry.ts';

const KEY = 'pixel_parkour_v1';

export interface LevelSave {
  bestMs: number | null; // null = 未通关
  deaths: number;
  coins: number;
  totalCoins: number;
  starEval?: LevelStarEvaluation;
}

export interface SaveData {
  unlocked: number; // 0-based 最大已解锁关卡下标
  levels: Record<string, LevelSave>;
  fullscreen: boolean;
  walletCoins: number;
  collectedCoinIds: string[];
  purchasedIds: string[];
  equippedSkinId: string;
  journalEchoIds: string[];
  campaignTag?: string;
}

const STORY_ID_SET = new Set(STORY_LEVEL_IDS);
const SKU_PRICE = new Map<string, number>();
for (const s of SHOP_SKINS) SKU_PRICE.set(s.id, s.costCoins);
for (const t of SHOP_TRINKETS) SKU_PRICE.set(t.id, t.costCoins);
const PURCHASABLE_SKIN_IDS = new Set(SHOP_SKINS.map((s) => s.id));

/** 当前 12 关真实存在的金币 coinKey 集合（按 levelId -> Set 索引） */
const VALID_COINS_BY_LEVEL = new Map<string, Set<string>>();
for (const lv of LevelRegistry.all) {
  const set = new Set<string>();
  for (const c of lv.coins) {
    const tx = Math.round((c.x - 8) / 16);
    const ty = Math.round((c.y - 8) / 16);
    set.add(`${lv.id}@${tx},${ty}`);
  }
  VALID_COINS_BY_LEVEL.set(lv.id, set);
}

export function isValidStoryCoinKey(key: string): boolean {
  const at = key.indexOf('@');
  if (at <= 0) return false;
  const levelId = key.slice(0, at);
  return VALID_COINS_BY_LEVEL.get(levelId)?.has(key) ?? false;
}

function isValidEchoKey(key: string): boolean {
  const m = /^([a-z0-9-]+):c:([01])$/.exec(key);
  return !!m && STORY_ID_SET.has(m[1]);
}

function uniqueStrings(v: unknown): string[] {
  if (!Array.isArray(v)) return [];
  return Array.from(new Set(v.filter((x): x is string => typeof x === 'string')));
}

const defaults = (): SaveData => ({
  unlocked: 0,
  levels: {},
  fullscreen: false,
  walletCoins: 0,
  collectedCoinIds: [],
  purchasedIds: [],
  equippedSkinId: DEFAULT_SKIN_ID,
  journalEchoIds: [],
  campaignTag: STORY_CAMPAIGN_TAG,
});

function read(): SaveData {
  let data = defaults();
  try {
    if (typeof localStorage === 'undefined') return data;
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<SaveData>;
      data = {
        ...data,
        unlocked:
          typeof p.unlocked === 'number' && Number.isFinite(p.unlocked) && p.unlocked >= 0
            ? Math.floor(p.unlocked)
            : 0,
        levels: p.levels && typeof p.levels === 'object' ? { ...p.levels } : {},
        fullscreen: typeof p.fullscreen === 'boolean' ? p.fullscreen : false,
        walletCoins:
          typeof p.walletCoins === 'number' && Number.isFinite(p.walletCoins) ? p.walletCoins : 0,
        collectedCoinIds: uniqueStrings(p.collectedCoinIds),
        purchasedIds: uniqueStrings(p.purchasedIds),
        equippedSkinId: typeof p.equippedSkinId === 'string' ? p.equippedSkinId : DEFAULT_SKIN_ID,
        journalEchoIds: uniqueStrings(p.journalEchoIds),
        campaignTag: typeof p.campaignTag === 'string' ? p.campaignTag : undefined,
      };
    }
  } catch {
    return defaults();
  }

  // 一次性战役迁移：旧 8 张试验图替换为 12 关剧情战役，从头解锁（只跑一次）
  if (data.campaignTag !== STORY_CAMPAIGN_TAG) {
    data.levels = {};
    data.unlocked = 0;
    data.campaignTag = STORY_CAMPAIGN_TAG;
  }

  // 清理非本战役关卡记录
  for (const k of Object.keys(data.levels)) {
    if (!STORY_ID_SET.has(k)) delete data.levels[k];
  }

  // 钱包与已购守恒修复
  data.collectedCoinIds = data.collectedCoinIds.filter(isValidStoryCoinKey);
  data.purchasedIds = data.purchasedIds.filter((id) => SKU_PRICE.has(id));
  let spent = 0;
  for (const id of data.purchasedIds) spent += SKU_PRICE.get(id) ?? 0;
  data.walletCoins = Math.max(0, data.collectedCoinIds.length - spent);
  if (!data.purchasedIds.includes(data.equippedSkinId) && data.equippedSkinId !== DEFAULT_SKIN_ID) {
    data.equippedSkinId = DEFAULT_SKIN_ID;
  }
  data.journalEchoIds = data.journalEchoIds.filter(isValidEchoKey);

  write(data);
  return data;
}

function write(data: SaveData) {
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(KEY, JSON.stringify(data));
  } catch {}
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

export const Save = {
  data: read(),

  persist() {
    if (persistTimer !== null) {
      clearTimeout(persistTimer);
      persistTimer = null;
    }
    write(Save.data);
  },

  /** 跑酷途中拾币/开回响的防抖落盘（避免精准跳跃帧内同步 localStorage 卡顿），关页前自动 flush */
  persistDebounced(delayMs = 150) {
    if (typeof window === 'undefined') {
      write(Save.data);
      return;
    }
    if (persistTimer !== null) clearTimeout(persistTimer);
    persistTimer = setTimeout(() => {
      persistTimer = null;
      write(Save.data);
    }, delayMs);
  },

  level(id: string): LevelSave {
    if (!Save.data.levels[id]) {
      Save.data.levels[id] = { bestMs: null, deaths: 0, coins: 0, totalCoins: 0 };
    }
    return Save.data.levels[id];
  },

  unlock(index: number) {
    Save.data.unlocked = Math.max(Save.data.unlocked, index);
    Save.persist();
  },

  recordLevel(
    id: string,
    ms: number,
    deaths: number,
    coins: number,
    totalCoins: number,
    starEval?: LevelStarEvaluation,
  ) {
    const lv = Save.level(id);
    lv.deaths += deaths;
    if (lv.bestMs === null || ms < lv.bestMs) lv.bestMs = ms;
    lv.coins = Math.max(lv.coins, coins);
    lv.totalCoins = Math.max(lv.totalCoins, totalCoins);
    if (starEval) {
      lv.starEval = {
        stars: Math.max(lv.starEval?.stars ?? 0, starEval.stars) as LevelStarEvaluation['stars'],
        speedClear: !!(lv.starEval?.speedClear || starEval.speedClear),
        allCoins: !!(lv.starEval?.allCoins || starEval.allCoins),
        noDeath: !!(lv.starEval?.noDeath || starEval.noDeath),
      };
    }
    Save.persist();
  },

  /** 主线拾币：首次拾取某坐标币时入钱包并记录 coinKey，返回是否为新入钱包币 */
  addCoinToWallet(coinKey: string): boolean {
    if (!isValidStoryCoinKey(coinKey) || Save.data.collectedCoinIds.includes(coinKey)) return false;
    Save.data.collectedCoinIds.push(coinKey);
    Save.data.walletCoins += 1;
    Save.persistDebounced();
    return true;
  },

  addEchoToJournal(echoKey: string) {
    if (!isValidEchoKey(echoKey)) return;
    if (!Save.data.journalEchoIds.includes(echoKey)) {
      Save.data.journalEchoIds.push(echoKey);
      Save.persistDebounced();
    }
  },

  /** 购买商店 SKU（皮肤或摆件）：原子扣款入已购并立即落盘 */
  buySku(id: string, costCoins: number): { ok: boolean; reason?: 'owned' | 'poor' } {
    if (Save.data.purchasedIds.includes(id)) return { ok: false, reason: 'owned' };
    if (Save.data.walletCoins < costCoins) return { ok: false, reason: 'poor' };
    Save.data.walletCoins -= costCoins;
    Save.data.purchasedIds.push(id);
    Save.persist();
    return { ok: true };
  },

  equipSkin(id: string): boolean {
    if (id !== DEFAULT_SKIN_ID && !Save.data.purchasedIds.includes(id)) return false;
    if (!PURCHASABLE_SKIN_IDS.has(id) && id !== DEFAULT_SKIN_ID) return false;
    Save.data.equippedSkinId = id;
    Save.persist();
    return true;
  },
};

// 关闭/刷新页面前确保防抖中的钱包写入落盘
if (typeof window !== 'undefined') {
  window.addEventListener('beforeunload', () => Save.persist());
}
