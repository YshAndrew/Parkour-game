# AABB Platformer Engine · 从 Parkour-game 抽离的旧版自研引擎

Parkour-game 原本用它自己的 **自研 AABB 平台跳跃引擎**（`src/core/platformer.ts` 的 `Platformer` 手感状态机）。
这个目录把它原样抽了出来，像根目录的 `physics-engine/` 一样，成为一个可以单独拿走、零依赖的独立包。

- 纯逻辑、无 DOM、无构建步骤、**零依赖**
- 同时支持：浏览器全局脚本、ESM `import`、CommonJS `require`
- 手感与原来的 Platformer 逐事件一致（用 4000 步随机输入对比，body/state/facing 零差异）
- 手感参数默认值就是 Parkour-game 的 `src/core/config.ts` 的 `PLAYER`；原 `Settings` 的两个开关改成构造参数
- 游戏现在已经改用 `physics-engine/`；这个包只保留旧引擎，不再被游戏运行时引用

## 文件

| 文件 | 说明 |
| --- | --- |
| `aabb-engine.js` | UMD：浏览器 `<script>` 后 `window.AABBPlatformer`；Node `require` |
| `aabb-engine.mjs` | ESM 包装（与 .js 是同一份实现） |
| `aabb-engine.d.mts` / `.d.ts` | TypeScript 声明 |
| `package.json` | 独立包元数据（`exports` 三路） |

## 用法

### 浏览器 `<script>`

```html
<script src="aabb-engine.js"></script>
<script>
  const { Platformer } = window.AABBPlatformer;
  const player = new Platformer(0, 0);
  player.respawn(spawn.x, spawn.y); // 参数是角色中心点
</script>
```

### ESM / Node

```js
import { Platformer } from './aabb-engine/aabb-engine.mjs';
// 或 CommonJS: const { Platformer } = require('./aabb-engine/aabb-engine.js');

const player = new Platformer(0, 0);
player.respawn(120, 800);

// 旧引擎不内置网格：碰撞查询由游戏层注入（和原来 GameScene 里一样）
const world = {
  isSolid: (r) => rectHitsSolidGrid(r), // r 是左上角矩形 {x,y,w,h}
  oneWayTop: (r) => topOfOverlappedOneWayTiles(r), // 与 r 重叠的最高单向平台顶面 y，无则 null
};

const input = {
  left: false, right: true, up: false, down: false,
  jumpHeld: true, jumpPressed: true, dashPressed: false,
};
player.step(input, 1 / 60, world); // dt 单位为秒，直接传帧时间
console.log(player.cx, player.cy, player.body.vx, player.body.vy, player.state);
```

`world.isSolid(r)` 必须在整个矩形 `r` 完全无重叠时才返回 false；`oneWayTop(r)` 返回与 `r` 重叠的
单向平台中**最小**的顶面 y（即最高那块的顶部），没有返回 `null`。只把实心 `#` 交给 `isSolid`，
单向 `=` 只交给 `oneWayTop` —— 和原 GameScene 的分工一致。

## `new Platformer(x, y, options?)`

`x, y` 是初始**中心**坐标（随后通常立即 `respawn(cx, cy)` 定位）。`options` 全部可选：

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `tuning` | `DEFAULT_TUNING` | 覆盖任意手感参数（见下表） |
| `gravity` | `1600` | px/s² |
| `maxFall` | `720` | 最大下落速度 px/s |
| `tile` | `16` | 仅用于 `tileX/tileY` 与解卡上限（3 格） |
| `doubleJump` | `false` | 原 `Settings.data.doubleJump`：二段跳 1 次 |
| `doubleDash` | `false` | 原 `Settings.data.doubleDash`：每段滞空 2 次冲刺 |

### 手感参数 `DEFAULT_TUNING`（与原 PLAYER 一致）

| 字段 | 值 | | 字段 | 值 |
| --- | --- | --- | --- | --- |
| `width` / `height` | 10 / 18 | | `jumpSpeed` | -395 |
| `runAccel` | 2400 | | `wallJumpHSpeed` | 220 |
| `runDecel` | 2600 | | `wallJumpVSpeed` | -380 |
| `maxRunSpeed` | 210 | | `coyoteTime` | 0.09 s |
| `airAccelMult` | 0.85 | | `jumpBuffer` | 0.1 s |
| `airDecelMult` | 0.45 | | `dashSpeed` / `dashTime` | 420 / 0.14 s |
| `dashEndKeep` | 0.6 | | `superdashMult` | 1.6 |
| `wallSlideSpeed` | 120 | | | |

字段都是普通可写属性：`player.tuning.maxRunSpeed = 180`。`player.doubleJump` / `player.doubleDash` 也是可写开关。

### 实例字段

- `body: { x, y, w, h, vx, vy, onGround, onWall, wallDir, dropping }`
  - `x/y` 为**左上角**坐标；`vx/vy` 为 px/s；`wallDir`：-1 左墙 / 1 右墙；`dropping`：正在下穿单向平台
- `state`: `'idle' | 'run' | 'air' | 'wall-slide' | 'dash' | 'dead' | 'win'`
- `facing`: `1 | -1`
- `cx / cy`: 中心坐标（只读 getter）；`tileX / tileY`: 中心所在格（只读 getter）

### 方法

| 方法 | 说明 |
| --- | --- |
| `step(input, dt, world)` | 推进一帧；`dt` 单位秒。内部无固定步，帧时间直接进来（与原游戏一致） |
| `respawn(cx, cy)` | 重生到中心点：位置/速度/计时器/充能/state 重置（不重置 onGround 等 —— 与原版一致） |
| `consumeLanded()` / `consumeWallJumped()` / `consumeJumped()` | 取走并清空“本帧刚落地/刚蹬墙跳/刚起跳”事件标志 |
| `clearJumpBuffer()` | 清空跳跃缓冲（bot 决策前调用） |

### FrameInput

```ts
{ left, right, up, down, jumpHeld, jumpPressed, dashPressed } // 全部 boolean
```

`jumpPressed` / `dashPressed` 是边沿触发；`jumpHeld` 用于可变跳高（松开即截断上升）；
冲刺方向由按住的方向键决定（8 向归一化，无方向沿 facing 水平冲）。

## 行为摘要

- 跑动加减速、空中加速/减速倍率、最大跑速；
- 土狼时间、跳跃缓冲、可变跳高（松键 `vy *= 0.92`）、二段跳（`doubleJump`，空中跳速 ×0.94）；
- 贴墙滑行（下落钳到 120 px/s）、蹬墙跳（`wallJumpHSpeed/VSpeed`，facing 反向）；
- 8 向冲刺（`dashSpeed` × `dashTime`）、触地/触墙恢复充能、下冲触地超级冲刺（`superdashMult`）、
  水平冲刺收尾保留 0.9 最大跑速、非水平保留 `dashEndKeep`；
- 单向平台：下落且上一帧脚底 `<= top + 2` 才能落脚；`↓ + 跳` 下穿（脚下是实心地面时不触发）；
- `isSolid` 命中时先水平贴边（0.5px 回退），再垂直贴边/落脚；卡入地形时向上解卡最多 3 格。

## 注意

- 引擎不包含任何渲染、输入、音效逻辑。`world` 的两种查询由使用方提供。
- 原版在 `GameScene` 里对移动平台（M/m）是**游戏层**的单向载人逻辑，不在这个引擎里；
  迁移时对 mover 的手动 `body.x += dx; body.y = ...; body.vy = 0; body.onGround = true` 写法照样可用。
- 这里保留的是**旧版**引擎的原始行为（包括它的 0.5px 回退、浮点边缘特性），没有移植 physics-engine 的改动。
