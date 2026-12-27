/**
 * 自动地图生成器（浏览器 + CLI 共享的对外入口 / 适配层）。
 *
 * 实现已替换为「构造式 + 内置物理 bot 逐段实走」的新算法（核心在 ./gen/ 下，纯 TS）：
 *  1) 新算法把地图拆成首尾相接的地形段（坑 / 冲刺坑 / 加速带 / 台阶 / 上升塔 /
 *     下降竖井 / 弹跳板 / 低天花板走廊），逐段落笔后用内置物理仿真实际走通，
 *     走不通就按降级链改参数重画；返回的每张图都已被内部 bot 验证能从 S 走到 E。
 *  2) 本适配层再叠加项目原有的两道关卡级校验，保证与编辑器、CLI、路线高亮一致：
 *     - validateGrid：项目结构校验（S/E/落脚点/机关坐实心等）；
 *     - buildRouteGraph：项目路线可达图，必须存在 S→E（routeOk 口径与旧版一致）。
 *  3) simulate:true（默认）时还会用项目自带仿真 bot（simulateGrid，直接驱动真实
 *     Platformer）实跑，挑一个 bot 零死亡的候选；但为控制耗时最多只跑 MAX_SIM_CHECKS 次，
 *     都未零死亡则返回首个合格结果（botOk=false，simulate 如实填写）。
 *     自带仿真单次约 0.4s，因此无限模式建议传 simulate:false（路线已被内部 bot 验证）。
 *
 * 物理与瓦片约定与游戏本体对齐：单向平台一律用 '='（'-' 在游戏里不是支撑面），
 * 物理参数（重力 1600、跳 −395、跑 210、冲刺 420/0.14s、弹跳 −620、加速 ×1.6）一致。
 *
 * 旧版（理论门禁 + 路线可达优先）实现见 git 历史。
 */

import { validateGrid } from './validate.ts';
import { simulateGrid } from './simulate.ts';
import { buildRouteGraph } from './route-graph.ts';
import { measureMap } from './metrics.ts';
import { DEFAULT_ENV } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';
import { generateMap as generateCore } from './gen/generate.ts';
import { diffParams } from './gen/difficulty.ts';

// ---------- 网格常量 ----------

/** 生成网格总行数（32 行，可玩高度 6–26） */
export const GEN_ROWS = 32;

export interface GenOptions {
  /** 难度系数 0.05~1.0；默认 0.5 */
  difficulty?: number;
  /** 地图宽度（列），最小 48；默认 240 */
  width?: number;
  /** 随机种子；缺省随机。同种子可复现同一张图 */
  seed?: number;
  /** 是否跑项目自带仿真 bot 挑零死亡的候选；默认 true */
  simulate?: boolean;
  /** 关卡级物理环境（只影响项目路线可达图与自带仿真的校验口径）；缺省默认重力/无风 */
  env?: PhysicsEnv;
  /** 额外强度 0~1（无限模式后期）：更密尖刺/冲刺坑、更长助跑、更少落脚与金币；默认 0 */
  intensity?: number;
}

export interface SimInfo {
  reached: boolean;
  deaths: number;
  maxX: number;
  reason?: string;
}

export interface GenResult {
  rows: string[];
  width: number;
  height: number;
  seed: number;
  diff: number;
  maxGap: number;
  spikeW: number;
  id: string;
  name: string;
  hint: string;
  /** 理论/结构问题（正常应为空数组） */
  issues: string[];
  /** 选中种子的仿真结果；simulate:false 或未跑到仿真时为 null */
  simulate: SimInfo | null;
  /** 是否 bot 零死亡（项目自带仿真口径） */
  botOk: boolean;
  /** 路线可达集是否找到 S→E（只返回可达的图，故恒为 true） */
  routeOk: boolean;
  /** 平台带垂直跨度（行，measureMap 口径） */
  verticalSpan: number;
  /** 主线冲刺坑数量（measureMap 口径） */
  dashGaps: number;
  /** 最长纯平段（格） */
  maxFlat: number;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/** 候选种子数上限（结构校验 + 路线可达图不过时才换下一个） */
const MAX_CANDIDATES = 8;
/** 自带仿真 bot 最多跑几次（单次约 0.4s，控制编辑器与 CLI 的等待时间） */
const MAX_SIM_CHECKS = 3;

/**
 * 生成一张可通关地图：内部 bot 已验证 + 项目结构校验通过 + 路线可达图可达 E。
 * 失败处理：换下一个候选种子（seed + attempt，全部确定可复现）；全失败返回 null。
 */
export function generateMap(opts: GenOptions = {}): GenResult | null {
  const diff = clamp(opts.difficulty ?? 0.5, 0.05, 1);
  const intensity = clamp(opts.intensity ?? 0, 0, 1);
  const width = Math.min(4096, Math.max(48, Math.floor(opts.width ?? 240)));
  const doSim = opts.simulate ?? true;
  const env = opts.env ?? DEFAULT_ENV;
  const baseSeed = (opts.seed ?? Math.floor(Math.random() * 1e9)) >>> 0;
  const dp = diffParams(diff, intensity);

  let fallback: GenResult | null = null;
  let simChecks = 0;

  for (let attempt = 0; attempt < MAX_CANDIDATES; attempt++) {
    if (doSim && simChecks >= MAX_SIM_CHECKS) break;
    const seed = (baseSeed + attempt) >>> 0;
    // 新算法核心：内部已用物理仿真 bot 把主线走通
    const core = generateCore({ difficulty: diff, width, seed, intensity, simulate: true });
    if (!core) continue;
    const rows = core.rows;

    // 项目结构校验（与编辑器实时校验同源）
    if (!validateGrid(rows).ok) continue;
    // 项目路线可达图：必须 S→E 可达（routeOk 与旧版同口径）
    const route = buildRouteGraph(rows, env);
    if (!route.stats.eReachable) continue;

    const mm = measureMap(rows, env);
    const res: GenResult = {
      rows,
      width,
      height: GEN_ROWS,
      seed,
      diff,
      maxGap: dp.maxGap,
      spikeW: dp.spikeMax,
      id: 'auto-' + seed.toString(36),
      name: `自动生成·难度${diff.toFixed(2)}`,
      hint: core.hint,
      issues: [],
      simulate: null,
      botOk: false,
      routeOk: true,
      verticalSpan: mm.verticalSpan,
      dashGaps: mm.dashGaps,
      maxFlat: mm.maxFlat,
    };
    if (!doSim) return res;

    // 跑项目自带仿真 bot（真实 Platformer），挑零死亡的候选
    simChecks++;
    const s = simulateGrid(rows, env);
    res.simulate = { reached: s.reached, deaths: s.deaths, maxX: s.maxX, reason: s.reason };
    res.botOk = s.reached && s.deaths === 0;
    if (res.botOk) return res;
    if (!fallback) fallback = res;
  }

  return doSim ? fallback : null;
}
