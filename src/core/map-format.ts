/**
 * 地图数据格式与解析器。
 *
 * 新地图 = 往 src/levels/maps/ 里丢一个 .ts 文件即可（见该目录下任意示例）。
 */

import { PLAYER, TILE } from './config';
import { normalizeEnv } from './physics-env';
import type { PhysicsEnv } from './physics-env';

/**
 * 把格子坐标换算成“站在该格底面上”的角色中心点。
 * 注意：角色高度(18px)比 tile(16px)高，若直接用格子中心会让脚底
 * 嵌入下一格 1px，碰撞解算时会被误判为横向碰撞而挤飞。
 */
export function standPos(tileX: number, tileY: number) {
  return {
    x: tileX * TILE + TILE / 2,
    y: (tileY + 1) * TILE - PLAYER.height / 2,
  };
}

/** 单个瓦片的符号表 */
export const LEGEND = {
  '#': 'solid', // 实心地面/墙
  '=': 'platform', // 单向平台（从下方可跳过）
  '-': 'bridge', // 装饰横木（无碰撞）
  '^': 'spike', // 尖刺（伤害）
  '~': 'lava', // 岩浆（立即死亡）
  o: 'coin', // 金币
  S: 'spawn', // 出生点
  E: 'exit', // 终点传送门
  C: 'checkpoint', // 检查点旗帜
  '>': 'boost-right', // 加速带
  '<': 'boost-left',
  B: 'bounce', // 弹跳板
  M: 'moving', // 移动平台（水平）
  m: 'moving-v', // 移动平台（垂直）
  '.': 'empty',
  ' ': 'empty',
} as const;

export type TileKind = (typeof LEGEND)[keyof typeof LEGEND];

export type LevelTheme = 'forest' | 'cave' | 'sky';

export interface LevelMeta {
  id: string;
  name: string;
  /** 英文关卡名（i18n 语言为 en 时优先显示，缺省回退 name） */
  nameEn?: string;
  author?: string;
  hint?: string; // 选关界面小提示
  hintEn?: string; // 英文提示（缺省回退 hint）
  theme?: LevelTheme; // 场景视觉主题（暮色森林 / 苔窟 / 云海浮空遗迹）
}

export interface LevelData {
  meta: LevelMeta;
  /** 每行字符串长度可不一致，解析时自动按最长行补齐 '.' */
  grid: string[];
  /** 关卡级物理环境（重力方向/风…）；缺省为默认手感 */
  physics?: Partial<PhysicsEnv>;
}

export interface ParsedLevel extends LevelMeta {
  grid: TileKind[][];
  width: number; // 瓦片数
  height: number;
  pixelWidth: number;
  pixelHeight: number;
  spawn: { x: number; y: number };
  exits: { x: number; y: number }[];
  coins: { x: number; y: number }[];
  totalCoins: number;
  /** 规范化后的关卡物理环境 */
  physics: PhysicsEnv;
}

export function parseLevel(data: LevelData): ParsedLevel {
  // 空网格防御：Math.max() 无参返回 -Infinity，会污染后续尺寸计算
  const width = Math.max(0, ...data.grid.map((r) => r.length));
  const height = data.grid.length;
  const grid: TileKind[][] = [];
  let spawn = standPos(1, 1);
  const exits: { x: number; y: number }[] = [];
  const coins: { x: number; y: number }[] = [];

  for (let y = 0; y < height; y++) {
    const row: TileKind[] = [];
    for (let x = 0; x < width; x++) {
      const ch = data.grid[y][x] ?? '.';
      // 替换双重断言：未知字符一律按 'empty' 处理，不再走 as unknown as
      const kind = LEGEND[ch as keyof typeof LEGEND] ?? 'empty';
      row.push(kind);
      if (kind === 'spawn') spawn = standPos(x, y);
      if (kind === 'exit') exits.push({ x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 });
      if (kind === 'coin') coins.push({ x: x * TILE + TILE / 2, y: y * TILE + TILE / 2 });
    }
    grid.push(row);
  }

  return {
    ...data.meta,
    grid,
    width,
    height,
    pixelWidth: width * TILE,
    pixelHeight: height * TILE,
    spawn,
    exits,
    coins,
    totalCoins: coins.length,
    physics: normalizeEnv(data.physics),
  };
}
