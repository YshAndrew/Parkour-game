/**
 * P2 阶段预留接口与数据结构契约（本期仅铺接口，不实现完整业务逻辑与 UI）
 *
 * 覆盖四项能力：
 *  1. 关卡星级评价（时间 / 金币 / 无伤三档）
 *  2. 无限模式成绩持久化
 *  3. 金币消耗与皮肤/角色解锁体系
 *  4. 移动平台纳入主线玩法与仿真的扩展位
 */

// ---------- 1. 关卡星级评价 ----------

export type StarTier = 0 | 1 | 2 | 3;

export interface StarCriteria {
  /** 达成速通星级的最大耗时（毫秒） */
  targetMs: number;
  /** 达成收集星级所需最少金币数 */
  requiredCoins: number;
  /** 是否要求零死亡达成无伤星级 */
  requireNoDeath: boolean;
}

export interface LevelStarEvaluation {
  stars: StarTier;
  speedClear: boolean;
  allCoins: boolean;
  noDeath: boolean;
}

export interface StarEvaluatorPort {
  evaluate(
    criteria: StarCriteria,
    result: { ms: number; deaths: number; coins: number; totalCoins: number },
  ): LevelStarEvaluation;
}

// ---------- 2. 无限模式成绩持久化 ----------

export interface InfinityRunRecord {
  runId: string;
  clearedRounds: number;
  maxDifficulty: number;
  totalCoins: number;
  totalDeaths: number;
  totalMs: number;
  finishedAt: number;
}

export interface InfinityLeaderboardPort {
  saveRun(record: InfinityRunRecord): void;
  listBestRuns(limit?: number): InfinityRunRecord[];
  clearRuns(): void;
}

// ---------- 3. 金币消耗与皮肤/角色解锁 ----------

export interface PlayerSkinDefinition {
  id: string;
  nameKey: string;
  costCoins: number;
  /** 像素染色/滤镜预设 */
  tintHex: string;
  trailHex: string;
}

export interface SkinWalletState {
  spendableCoins: number;
  unlockedSkinIds: string[];
  equippedSkinId: string;
}

export interface SkinUnlockPort {
  getState(): SkinWalletState;
  unlockSkin(skin: PlayerSkinDefinition): { ok: boolean; reason?: 'insufficient_coins' | 'already_unlocked' };
  equipSkin(skinId: string): boolean;
}

// ---------- 4. 移动平台主线与仿真扩展位 ----------

export interface MovingPlatformSimConfig {
  /** 仿真时间采样步长（秒） */
  phaseStepSec: number;
  /** 是否允许 bot 主动等待移动平台靠近 */
  allowWaitOnPlatform: boolean;
}

export interface MovingPlatformSimAdapter {
  /** 返回相对 origin 的偏移量：平台轴坐标 = origin + samplePositionAt(...) */
  samplePositionAt(
    origin: number,
    range: number,
    speed: number,
    timeSec: number,
  ): number;
}
