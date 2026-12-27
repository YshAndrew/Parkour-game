/**
 * 对外接口与内部数据结构。
 */

/** 生成参数 */
export interface GenOptions {
  /** 0.05 ~ 1.0，默认 0.5 */
  difficulty?: number;
  /** 列数，>= 48，默认 240 */
  width?: number;
  /** 随机种子；缺省时自行取一个并写回结果 */
  seed?: number;
  /** 默认 true；false 时不把仿真结果写入结果（内部仍会校验可通关） */
  simulate?: boolean;
  /** 0 ~ 1，默认 0；满难度后继续加码 */
  intensity?: number;
}

/** 生成结果 */
export interface GenResult {
  /** 32 行，每行恰好 width 个字符 */
  rows: string[];
  width: number;
  /** 固定 32 */
  height: number;
  seed: number;
  diff: number;
  /** 主线经过的最高与最低站立行之差 */
  verticalSpan: number;
  /** 主线中水平跨度 >= 7 且中间无可站立点的次数 */
  dashGaps: number;
  /** 任意一行中最长连续可站立面长度（含 #、=、-） */
  maxFlat: number;
  /** 必须为 true：生成器已自行确认可从 S 走到 E */
  routeOk: boolean;
  botOk: boolean;
  simulate: null | { reached: boolean; deaths: number; maxX: number; reason?: string };
  id: string;
  name: string;
  hint: string;
  issues: string[];
}

/** 机关类型 */
export type Mechanism = 'oneway' | 'bounce' | 'boost' | 'corridor' | 'moving';

/** 地形段类型 */
export type MotifKind =
  | 'start'
  | 'pit'
  | 'dash'
  | 'stairsUp'
  | 'stairsDown'
  | 'tower'
  | 'shaft'
  | 'bounce'
  | 'boost'
  | 'corridor'
  | 'goal';

/** 一次落笔：把 (c, r) 涂成 ch */
export interface CellOp {
  c: number;
  r: number;
  ch: string;
}

/** 一组连续尖刺 */
export interface SpikeStrip {
  c: number;
  w: number;
  row: number;
}

/** 一块平台（用于金币摆放与统计） */
export interface PlatInfo {
  x0: number;
  x1: number;
  row: number;
}

/** 路线上的一步移动：bot 需要从当前站立点走到目标平台 */
export interface MoveSpec {
  kind: 'walk' | 'jump' | 'jumpup' | 'drop' | 'bounce' | 'goalwalk';
  /** 前进方向 */
  dir: 1 | -1;
  /** 起跳参考线（像素）：坑跳 = 起跳平台边缘；贴墙跳 = 目标墙左边缘 */
  trigX: number;
  /** 起跳提前量候选（像素，正数 = 提前，负数 = 越过边缘后用土狼时间） */
  margins: number[];
  /** 目标站立格列候选（按优先级） */
  targets: number[];
  /** 目标表面行 */
  surfRow: number;
  /** 目标平台列范围 [px0, px1) */
  px0: number;
  px1: number;
  /** 是否需要空中冲刺 */
  dash: boolean;
  /** 是否要求"关闭加速带也能通过"（加速带段落的保守校验） */
  strictNoBoost: boolean;
  /** 走到碰到 E 为止 */
  untilReached: boolean;
  /** 途中碰到 E 也算通过（终点前的最后一跳：空中碰到 E 本来就是通关） */
  reachOk: boolean;
}

/** bot 的具体战术（由求解器在候选中挑出） */
export interface Tactic {
  /** 目标列 */
  target: number;
  /** 起跳提前量（px） */
  margin: number;
  /** 起跳后第几帧冲刺；-1 表示不冲刺 */
  dashDelay: number;
  /** 空中策略：0 = 全程按住方向，1 = 瞄准目标格，2 = 离开边缘后立即反向刹车 */
  policy: 0 | 1 | 2;
  /** 跳越尖刺时的起跳提前量（px） */
  hop: number;
  /** 空中瞄准点偏移（px），仅用于稳健性复核 */
  aim: number;
}

/** 地形段参数（规划器生成，修复时可改写） */
export interface MotifParams {
  /** 坑宽 */
  gap: number;
  /** 落点平台长度 */
  len: number;
  /** 落点相对当前表面行的偏移（负 = 更低，正 = 更高） */
  dy: number;
  /** 前置延伸平台长度（与上一段尾平台同层相连） */
  lead: number;
  /** 尖刺组宽度（0 = 无） */
  spike: number;
  /** 尖刺组在平台内的起始偏移 */
  spikeAt: number;
  /** 坑底是否放岩浆池 */
  lava: boolean;
  /** 阶梯的每一步 */
  steps: { gap: number; len: number; dy: number }[];
  /** 塔 / 竖井层数 */
  levels: number;
  /** 塔宽 / 竖井内宽 */
  wide: number;
  /** 弹跳上升行数 */
  rise: number;
  /** 弹跳落点水平偏移 */
  off: number;
  /** 走廊墙高 */
  wallH: number;
  /** 加速带段落差 */
  drop: number;
  /** 弹跳落点平台长度 */
  len2: number;
  /** 冲刺坑要求的助跑格数（随强度提高） */
  runup: number;
}

/** 一个已经实例化的地形段 */
export interface MotifInstance {
  kind: MotifKind;
  /** 占用列 [x0, x1) */
  x0: number;
  x1: number;
  /** 进入 / 离开时的表面行 */
  rowIn: number;
  rowOut: number;
  ops: CellOp[];
  moves: MoveSpec[];
  /** 出口航点列（站立格） */
  exitCol: number;
  /** 尾平台 */
  tailX0: number;
  tailX1: number;
  tailKind: '#' | '=' | '-';
  /** 本段真正影响主线的机关 */
  mechs: Mechanism[];
  spikes: SpikeStrip[];
  /** 本段内的坑（列区间），用于放岩浆池 */
  pits: { c0: number; c1: number }[];
  plats: PlatInfo[];
  /** 中文标签，用于生成提示文案 */
  label: string;
}

/** 规划结果：按顺序摆放的段规格 */
export interface PlanSpec {
  kind: MotifKind;
  p: MotifParams;
}

/** 难度映射后的具体参数 */
export interface DiffParams {
  diff: number;
  inten: number;
  /** 普通坑最大宽度 */
  maxGap: number;
  /** 落点平台最小 / 最大长度 */
  minPlat: number;
  maxPlat: number;
  /** 中段出现冲刺坑的概率 */
  pDash: number;
  /** 冲刺坑最大宽度 */
  dashMax: number;
  /** 平台带尖刺的概率 */
  pSpike: number;
  /** 尖刺组最大宽度 */
  spikeMax: number;
  /** 中段选择机关段的概率 */
  pMech: number;
  /** 长图垂直段数量 */
  nVert: number;
  /** 上升塔层数上限 */
  towerLevels: number;
  /** 弹跳板上升行数 */
  bounceRise: number;
  /** 坑底岩浆概率 */
  pLava: number;
  /** 平均每多少格放一枚金币 */
  coinEvery: number;
  /** 检查点间隔（段数） */
  cpInterval: number;
  /** 终点前坑宽 */
  goalGap: number;
  /** 可选移动平台出现概率 */
  pMove: number;
  /** 冲刺坑要求的助跑格数（4 → 6，随强度提高） */
  runup: number;
}
