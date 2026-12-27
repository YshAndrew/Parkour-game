/**
 * 移动平台载人纯逻辑：判定“这一帧是否踩在平台上”以及把平台位移应用到角色。
 *
 * 放在独立模块的原因：LevelWorld 依赖 Phaser，无法在 Node 里直接跑夹具；
 * 这里只做纯数学，`scripts/check-movers.mjs` 可以反复模拟 120 帧验证不抖。
 */

export interface RideCheck {
  /** 上一帧是否在乘坐 */
  wasRiding: boolean;
  /** 横向是否仍有重叠 */
  horizontallyOn: boolean;
  /** 角色中心是否在平台横向范围内（新落地用） */
  centerOver: boolean;
  /** 物理步进前脚底 y */
  feet: number;
  /** 平台上一帧的顶面 y（= 本帧 top - dy） */
  prevTop: number;
  /** 平台本帧顶面 y */
  top: number;
  /** 物理步进前 vy */
  vy: number;
  onGround: boolean;
}

/**
 * 乘坐判定：
 *  - 已在平台上：脚底仍贴着“上一帧平台顶面”（±8px 容差，覆盖平台上下移动），且没有起跳；
 *  - 新落地：空中下落、中心在平台上方、脚底进入平台顶面 4~10px。
 * 关键点：用 prevTop 而不是当前 top，平台下行时不会因为“顶面跑了”而误判脱离。
 */
export function shouldRide(c: RideCheck): boolean {
  if (c.wasRiding && c.horizontallyOn && c.vy > -40 && Math.abs(c.feet - c.prevTop) <= 8) {
    return true;
  }
  return (
    c.centerOver &&
    !c.onGround &&
    c.vy > 60 &&
    c.feet >= c.top - 4 &&
    c.feet <= c.top + 10
  );
}

export interface RideBody {
  x: number;
  y: number;
  h: number;
  vy: number;
  onGround: boolean;
}

/** 把平台位移应用到角色：横向跟随 + 脚底精确贴顶 + 清零竖直速度（在物理步进之后调用） */
export function applyRide(body: RideBody, top: number, dx: number): void {
  body.x += dx;
  // 用目标顶面直接对齐（top 已含平台本帧的竖直位移），避免二次位移
  body.y = top - body.h;
  body.vy = 0;
  body.onGround = true;
}
