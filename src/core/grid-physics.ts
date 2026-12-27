/**
 * GridPhysics —— 把瓦片网格变成 physics-engine（Matter）世界的桥。
 *
 * 只负责「把地图碰撞（# 实心 / = 单向平台）交给 physics-engine」：
 *  - # 实心块：按矩形合并后生成静态刚体（数量少，避免逐格接缝）
 *  - = 单向平台：每行连续段一个静态刚体；每个固定步前按玩家位置动态开关碰撞
 *    （从下方/上升时可穿过，从上方下落时可站立；下+跳 的 dropping 期间关闭）
 *  - 玩家刚体：friction=0、不可旋转；速度/位置由 Platformer 控制器逐固定步写入
 *
 * 该文件只做世界搭建，不含任何角色手感逻辑（见 physics-player.ts）。
 */
import Matter from 'matter-js';
import PE from '../../physics-engine/physics-engine.mjs';
import type { PhysicsWorld, MatterBody } from '../../physics-engine/physics-engine.mjs';
import { PLAYER, TILE } from './config.ts';
import { DEFAULT_ENV } from './physics-env.ts';
import type { PhysicsEnv } from './physics-env.ts';

// 浏览器里没有全局 Matter：把 npm 的 matter-js 绑定给 physics-engine（引擎要求使用方提供）
PE.bindMatter(Matter);

export const KIND_SOLID = 'solid';
export const KIND_ONEWAY = 'oneway';
export const KIND_PLAYER = 'player';

/** 碰撞类别位（Matter collisionFilter：同类别/掩码都非 0 才会碰撞） */
const CAT_PLAYER = 0x0001;
const CAT_ONEWAY = 0x0002;
const MASK_ALL = 0xffffffff;

/** 单向平台在「可站立」状态下的竖直容差（px，与旧引擎 prevBottom <= top + 2 同量级） */
const ONEWAY_SNAP = 1.5;

export interface OneWaySlot {
  body: MatterBody;
  /** 顶面 y（px） */
  top: number;
  left: number;
  right: number;
}

export class GridPhysics {
  readonly world: PhysicsWorld;
  readonly width: number;
  readonly height: number;
  readonly solidBodies: MatterBody[] = [];
  readonly oneWayBodies: OneWaySlot[] = [];
  readonly playerBodies: MatterBody[] = [];
  /** 关卡级物理环境（重力方向/大小由它决定，默认等价旧手感） */
  readonly env: PhysicsEnv;

  constructor(
    width: number,
    height: number,
    solidAt: (x: number, y: number) => boolean,
    oneWayAt: (x: number, y: number) => boolean,
    env: PhysicsEnv = DEFAULT_ENV,
  ) {
    this.width = width;
    this.height = height;
    this.env = env;
    // 关于 antiTunneling：physics-engine 的 CCD 把「从一个位置到另一个位置的整步位移」
    // 做扫掠 SAT，并把命中点回退到进入时刻。本游戏的 Platformer 是运动学控制器：
    // 每个固定步都会重写速度（持续按方向顶墙时，Matter 解决完接触后仍留下 slop 级
    // 重叠），CCD 会把这种正常接触误判为高速穿透并回退位置 —— 实测会让玩家贴墙
    // 起跳时 y 被钉住、在方块角落卡死（01 关第一处台阶 / 05 关浮岛均复现）。
    // 本项目速度上限：MAX_FALL 720px/s = 12px/步、dash 420px/s = 7px/步，
    // 都小于 16px 瓦片厚度，60Hz 固定步下 Matter 原生碰撞求解足够，故关闭 CCD。
    this.world = PE.createWorld({
      gravityPx: env.gravityY,
      fixedDt: 1000 / 60,
      maxStepsPerFrame: 8,
      antiTunneling: false, // 见上方注释：本游戏的运动学控制器会触发 CCD 误判
    });
    // setGravityPx 只写 y；水平重力直接写 Matter gravity.x（Matter 的 1 对应 1000px/s²）
    if (env.gravityX !== 0) this.world.engine.gravity.x = env.gravityX / 1000;
    this.buildSolids(solidAt);
    this.buildOneWays(oneWayAt);
  }

  /** 贪心矩形合并：每个实心块只生成一个静态刚体（相邻格不会在接缝处产生多余接触） */
  private buildSolids(solidAt: (x: number, y: number) => boolean) {
    const { width, height, world } = this;
    const visited: boolean[][] = Array.from({ length: height }, () => new Array(width).fill(false));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        if (visited[y][x] || !solidAt(x, y)) continue;
        let x2 = x;
        while (x2 + 1 < width && !visited[y][x2 + 1] && solidAt(x2 + 1, y)) x2++;
        let y2 = y;
        grow: while (y2 + 1 < height) {
          for (let xx = x; xx <= x2; xx++) {
            if (visited[y2 + 1][xx] || !solidAt(xx, y2 + 1)) break grow;
          }
          y2++;
        }
        for (let yy = y; yy <= y2; yy++) for (let xx = x; xx <= x2; xx++) visited[yy][xx] = true;
        const w = (x2 - x + 1) * TILE;
        const h = (y2 - y + 1) * TILE;
        const cx = x * TILE + w / 2;
        const cy = y * TILE + h / 2;
        const body = world.addBox(cx, cy, w, h, {
          isStatic: true,
          friction: 0,
          frictionStatic: 0,
          restitution: 0,
          label: KIND_SOLID,
          collisionFilter: { category: 1, mask: MASK_ALL, group: 0 },
        });
        body.plugin.kind = KIND_SOLID;
        this.solidBodies.push(body);
      }
    }
  }

  /** 单向平台：横向连续段合成一个刚体；初始 mask=0（不参与碰撞），每个固定步前再开关 */
  private buildOneWays(oneWayAt: (x: number, y: number) => boolean) {
    const { width, height, world } = this;
    for (let y = 0; y < height; y++) {
      let x = 0;
      while (x < width) {
        if (!oneWayAt(x, y)) {
          x++;
          continue;
        }
        let x2 = x;
        while (x2 + 1 < width && oneWayAt(x2 + 1, y)) x2++;
        const w = (x2 - x + 1) * TILE;
        const cx = x * TILE + w / 2;
        const body = world.addBox(cx, y * TILE + TILE / 2, w, TILE, {
          isStatic: true,
          friction: 0,
          frictionStatic: 0,
          restitution: 0,
          label: KIND_ONEWAY,
          collisionFilter: { category: CAT_ONEWAY, mask: 0, group: 0 },
        });
        body.plugin.kind = KIND_ONEWAY;
        this.oneWayBodies.push({ body, top: y * TILE, left: x * TILE, right: (x2 + 1) * TILE });
        x = x2 + 1;
      }
    }
  }

  /** 给这个世界加一个玩家刚体（中心坐标）。friction=0 + 不可旋转，手感全由控制器决定。 */
  createPlayerBody(cx: number, cy: number): MatterBody {
    const body = this.world.addBox(cx, cy, PLAYER.width, PLAYER.height, {
      friction: 0,
      frictionStatic: 0,
      restitution: 0,
      label: KIND_PLAYER,
      collisionFilter: { category: CAT_PLAYER, mask: MASK_ALL, group: 0 },
    });
    body.plugin.kind = KIND_PLAYER;
    this.world.Matter.Body.setInertia(body, Infinity);
    this.playerBodies.push(body);
    return body;
  }

  removePlayerBody(body: MatterBody) {
    this.world.remove(body);
    const i = this.playerBodies.indexOf(body);
    if (i >= 0) this.playerBodies.splice(i, 1);
  }

  /**
   * 每个固定物理步之前调用：根据玩家当前位置打开/关闭单向平台的碰撞。
   * 可站立 = 没在 dropping、不在上升、且脚底在平台顶面之上（含少量容差）。
   */
 updateOneWay(playerBody: MatterBody, dropping: boolean): void {
   if (this.oneWayBodies.length === 0) return;
    // 注意：Matter 的 body.bounds 会把 velocity 也算进去（Bounds.update 的 padding），
    // 必须用顶点求真实脚底 y，否则高速下落时会提前判定「已越过顶面」而关掉碰撞。
    let bottom = -Infinity;
    for (const v of playerBody.vertices) if (v.y > bottom) bottom = v.y;
   const vy = playerBody.velocity.y;
    const canStand = !dropping && vy >= -1e-4;
    for (const slot of this.oneWayBodies) {
      const active = canStand && bottom <= slot.top + ONEWAY_SNAP;
      // 注意：只在状态切换时写 collisionFilter.mask 以免无谓改 world 脏标记
      const mask = active ? MASK_ALL : 0;
      if (slot.body.collisionFilter.mask !== mask) slot.body.collisionFilter.mask = mask;
    }
  }

  /** 玩家矩形是否还与某个单向平台重叠（用于 dropping 状态解除，对应旧引擎 oneWayTop(b) === null） */
 playerOverlapsOneWay(x: number, y: number, w: number, h: number): boolean {
   for (const slot of this.oneWayBodies) {
      if (x < slot.right && x + w > slot.left && y < slot.top + TILE && y + h > slot.top) return true;
   }
   return false;
 }

  /** 关闭所有单向平台碰撞（重开 / 死亡后清理用） */
  resetOneWay(): void {
    for (const slot of this.oneWayBodies) slot.body.collisionFilter.mask = 0;
  }
}
