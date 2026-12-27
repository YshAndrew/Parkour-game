/** 星级荣誉章与皮肤残影纯函数（无 DOM/Phaser 依赖） */

import type { LevelStarEvaluation, StarCriteria } from './p2-contracts.ts';
import { DEFAULT_SKIN_ID, SHOP_SKINS, skinById } from './story-data.ts';

export function evaluateStars(
  criteria: StarCriteria,
  result: { ms: number; deaths: number; coins: number; totalCoins: number },
): LevelStarEvaluation {
  const speedClear = result.ms <= criteria.targetMs;
  const allCoins = result.coins >= criteria.requiredCoins && result.totalCoins > 0;
  const noDeath = result.deaths === 0 && criteria.requireNoDeath;
  const stars = ((speedClear ? 1 : 0) + (allCoins ? 1 : 0) + (noDeath ? 1 : 0)) as 0 | 1 | 2 | 3;
  return { stars, speedClear, allCoins, noDeath };
}

/** 当前装备皮肤的残影主色数值（未装备皮肤时返回 null，沿用经典金/青双色残影） */
export function equippedTrailColor(equippedSkinId: string): number | null {
  if (equippedSkinId === DEFAULT_SKIN_ID) return null;
  return skinById(equippedSkinId)?.trailHexNum ?? null;
}

export function isPurchasedSkinId(id: string): boolean {
  return SHOP_SKINS.some((s) => s.id === id);
}
