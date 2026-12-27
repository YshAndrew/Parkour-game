/**
 * 难度映射：把 difficulty（0.05~1.0）与 intensity（0~1）翻译成具体的生成参数。
 *
 * 设计原则：两个参数都只做"单调"的事 ——
 *   difficulty 越大：坑越宽、平台越短、尖刺越多、机关越密、垂直段越多、冲刺坑越多；
 *   intensity  越大：尖刺更密更宽、冲刺坑比例更高、检查点与金币更稀、岩浆更多。
 * 具体数值见 README 的难度映射表。
 */

import { clamp } from './rng.ts';
import type { DiffParams } from './types.ts';

export function diffParams(diff: number, inten: number): DiffParams {
  const d = clamp(diff, 0.05, 1);
  const i = clamp(inten, 0, 1);
  return {
    diff: d,
    inten: i,
    // 普通坑最大宽度：2 → 6（6 格坑要求落点至少低 1 行）
    maxGap: Math.min(6, 2 + Math.floor(3.2 * d) + (i >= 0.5 ? 1 : 0)),
    minPlat: 2,
    // 平台最大长度：11 → 6
    maxPlat: Math.max(4, Math.floor(11.5 - 5 * d)),
    // 冲刺坑概率：0 → 0.44（intensity 再加 0.2）
    pDash: clamp((d - 0.2) * 0.55 + 0.2 * i, 0, 0.7),
    // 冲刺坑宽度上限固定 8：游戏真实物理（Platformer）下 9 格需要极限助跑，
    // 且超出项目路线可达图的轨迹采样窗口
    dashMax: 8,
    // 平台带尖刺概率：0.15 → 0.62
    pSpike: clamp(0.12 + 0.5 * d + 0.25 * i, 0, 0.85),
    // 尖刺组最大宽度：1 → 3（intensity≥0.5 时 +1，上限 4）
    spikeMax: Math.min(4, 1 + Math.floor(2 * d) + (i >= 0.5 ? 1 : 0)),
    // 中段选机关段的概率：0.235 → 0.55
    pMech: clamp(0.2 + 0.35 * d + 0.15 * i, 0, 0.8),
    // 长图垂直段数量：2 → 4
    nVert: 2 + Math.round(2 * d),
    // 上升塔层数固定 2（净升 4 行）：3 层以上的折返高度在真实物理里容错太低
    towerLevels: 2,
    // 弹跳板上升行数固定 4：弹起 −620 后还要水平落到单向板，5 行容错太低
    bounceRise: 4,
    // 坑底岩浆概率：0.28 → 0.55
    pLava: clamp(0.25 + 0.3 * d + 0.3 * i, 0, 0.9),
    // 金币密度：平均每 3 → 5 格一枚
    coinEvery: 3 + Math.round(2 * d) + Math.round(2 * i),
    // 检查点间隔：每 5 → 7 段一个
    cpInterval: 5 + Math.round(2 * d) + Math.round(2 * i),
    // 终点前坑宽：2 或 3
    goalGap: d >= 0.6 ? 3 : 2,
    // 可选移动平台出现概率
    pMove: clamp(0.3 + 0.2 * (1 - d) + 0.2 * i, 0, 0.8),
    // 冲刺坑要求的助跑格数：4 → 6（强度越大，起跳前要跑的路越长）
    runup: 4 + Math.round(2 * i),
  };
}

/** 垂直跨度的最低要求（列数越小越宽松） */
export function minVerticalSpan(width: number): number {
  if (width >= 100) return 6;
  if (width >= 70) return 5;
  return 4;
}
