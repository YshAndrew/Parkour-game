/**
 * 常量定义：地图规格、公平性上限、角色物理能力。
 * 全部是纯数据，不依赖任何运行时环境（浏览器 / Node 均可）。
 *
 * 物理参数与游戏本体保持一致，并在设计时再留一层余量
 * （例如最大跳高理论 3.05 格，设计上只用到 2 格）。
 */

/** 单格像素边长 */
export const TILE = 16;
/** 地图固定行数 */
export const GRID_H = 32;

/** 可玩平台带：所有实心 / 平台 / 机关格必须落在 [BAND_TOP, BAND_BOTTOM] 行内 */
export const BAND_TOP = 6;
export const BAND_BOTTOM = 26;
/** 岩浆池允许出现的行范围（27~31 行只允许 '.' 或 '~'） */
export const LAVA_TOP = 27;
export const LAVA_BOTTOM = 31;
/** 表面行（实心 / 平台格所在行）取值范围；站立行 = 表面行 - 1 */
export const SURF_MIN = 8;
export const SURF_MAX = 25;

/** 起点：S 所在列、起点平台长度 */
export const START_COL = 5;
export const START_LEN = 10;
/** 终点：E 固定在倒数第 2 列，其前留 2 格安全跑道，其后留 1 格 */
export const GOAL_RUNWAY = 2;
export const GOAL_TAIL = 1;
export const GOAL_PLAT_LEN = GOAL_RUNWAY + 1 + GOAL_TAIL; // = 4

/** ---- 公平性硬上限（设计约束） ---- */
export const MAX_FLAT = 18; // 任意一行最长连续可站立面
export const MAX_NORMAL_GAP = 6; // 普通必过坑最大宽度
export const MAX_DASH_GAP = 9; // 冲刺坑最大宽度
export const MIN_DASH_RUNUP = 4; // 冲刺坑起跳前助跑格数
export const MIN_DASH_LANDING = 5; // 冲刺坑落点平台宽度
export const MIN_LANDING = 2; // 普通落点平台最小宽度
export const SPIKE_MARGIN = 2; // 尖刺组前后最小落脚 / 助跑空间
export const MAX_SPIKE_W = 4; // 尖刺组最大宽度
export const MAX_LAVA_W = 9; // 单个岩浆池最大宽度
/** 机关段与上一段尾平台合并后，同一行连续可站立面不得超过该值（留 4 格余量） */
export const RUN_BUDGET = 14;

/** ---- 角色物理（与游戏一致的保守取值） ---- */
export const P_W = 10; // 碰撞体宽（px）
export const P_H = 18; // 碰撞体高（px）
export const GRAVITY = 1600; // px/s²
export const MAX_FALL = 720; // px/s
export const RUN_SPEED = 210; // px/s
export const GROUND_ACCEL = 1800; // px/s²
export const GROUND_DECEL = 2400; // px/s²
export const AIR_ACCEL = 1300; // px/s²
export const AIR_DECEL = 300; // px/s²
export const JUMP_V = -395; // px/s
export const COYOTE = 0.09; // s
export const JUMP_BUFFER = 0.1; // s
export const DASH_SPEED = 420; // px/s
export const DASH_TIME = 0.14; // s
export const WALL_SLIDE = 120; // px/s（生成器不依赖墙跳，仅登记）
export const WALL_JUMP_VX = 220; // px/s
export const WALL_JUMP_VY = -380; // px/s
export const BOUNCE_V = -620; // px/s
export const BOOST_SPEED = 336; // px/s
export const BOOST_DECAY = 300; // px/s²，超过跑速的余速按此衰减（保守）
/** 固定仿真步长（60Hz） */
export const DT = 1 / 60;

/** 弹跳板起跳点表面行下限：保证 7.5 格弹起后头部仍在地图内 */
export const BOUNCE_MIN_ROW = 11;
