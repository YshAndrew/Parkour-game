# PhysicsEngine · 从 Physics Lab 抽离的 2D 物理引擎

面向 **2D 平台跳跃 / 跑酷游戏** 的独立刚体仿真引擎：固定 60Hz 步进、高速防穿透（CCD）、斜面/圆弧曲面、绳索、序列化、碰撞事件、地面检测与射线检测。

- 纯逻辑、无 DOM、无构建步骤
- 依赖 [Matter.js](https://brm.io/matter-js/) 0.20.x（浏览器用全局 `Matter`，Node 用 `matter-js` 包）
- 同时支持：浏览器全局脚本、ESM `import`、CommonJS `require`
- 核心文件只有 `physics-engine.js`（UMD）与 `physics-engine.mjs`（ESM 包装）；把本目录拷进你的游戏工程即可

## 嫁接到另一个 2D 跑酷游戏

### 1. 浏览器（script 标签，零构建）

```html
<script src="vendor/matter.min.js"></script>
<script src="physics-engine/physics-engine.js"></script>
<script>
  const PE = window.PhysicsEngine;
  const world = PE.createWorld({ gravityPx: 2000 });
  const ground = world.addGround(2000, 950, 5000, 100);
  const player = world.addBox(120, 800, 36, 56, { friction: 0.05, restitution: 0, label: 'player' });
</script>
```

### 2. 浏览器 ES Module

```html
<script type="module">
  import PE, { createWorld } from './physics-engine/physics-engine.mjs';
  const world = createWorld({ gravityPx: 2000 });
</script>
```

### 3. Node / 打包器（ESM 或 CommonJS）

```bash
npm install matter-js
```

```js
// ESM
import PE, { createWorld } from './physics-engine/physics-engine.mjs';
// CommonJS
const PE = require('./physics-engine/physics-engine.js');
```

若你的环境不能自动解析 `matter-js`，先调用 `PE.bindMatter(Matter)`。

## 跑酷最小示例

```js
const world = PE.createWorld({
  gravityPx: 2000,                 // 像素重力 px/s²；也可用 gravity: 9.81（m/s²）
  bounds: { x0: 0, y0: 0, x1: 4000, y1: 1000, restitution: 0.35 }, // 关卡边界解析反弹
  antiTunneling: true,             // 高速防穿透（默认开）
});

world.addGround(2000, 950, 5000, 100);          // 静态地面
world.addBox(900, 700, 40, 200, { isStatic: true, friction: 0.2 }); // 墙/平台
world.addRamp(1300, 800, 300, 150, true, { friction: 0.1 });        // 斜面
world.addCurve({ cx: 1800, cy: 820, r: 260, kind: 'valley' });      // 圆弧槽（滑板 U 池）

const player = world.addBox(120, 800, 36, 56, { friction: 0.05, restitution: 0, label: 'player' });

world.on('collisionStart', (evt) => {
  // evt.pairs: Matter 原始碰撞对，可用 pair.bodyA / pair.bodyB 判断
});

// 游戏主循环（requestAnimationFrame）
function frame(dtMs) {
  const grounded = world.isGrounded(player);
  if (grounded && input.jumpPressed) world.setVelocityPx(player, vx, -900); // px/s
  else if (grounded) world.setVelocityPx(player, vx, world.getVelocityPx(player).y);

  world.advance(dtMs); // 固定 60Hz 累加器，可传真实帧间隔（ms）
  render();
}
```

### 渲染插值（可选）

每次 `step` 前引擎会把上一物理步位置存入 `body.plugin._px/_py/_pa`，`world.alpha` 是当前累加器占一步的比例：

```js
const a = world.alpha;
const x = b.plugin._px + (b.position.x - b.plugin._px) * a;
const y = b.plugin._py + (b.position.y - b.plugin._py) * a;
```

## 坐标与单位

- 世界坐标即 Matter 像素坐标，**y 向下**；`1 m = PX_PER_M ≈ 101.94 px`
- `world.setGravity(9.81)` / `createWorld({ gravity })` 用 m/s²（默认 9.81）；
  `world.setGravityPx(2000)` / `createWorld({ gravityPx })` 用 px/s²（`gravity.y=1` ↔ 1000 px/s²）
- 速度辅助方法默认 **px/s**（`1 px/step = 60 px/s`）：
  `setVelocityPx / getVelocityPx / addVelocityPx`；SI 版本：`setVelocityMs / getVelocityMs`
- 恒力 `setForce(body, fx, fy)` 单位为牛顿（N），直接写 `body.plugin.fx/fy`
- 内部每步自动清零 `frictionAir`（Matter 默认 0.01 会暗中阻尼），需要空气阻力请用 `setAirDrag`

## `createWorld(options)` / `PhysicsWorld`

| 选项 | 默认 | 说明 |
|---|---|---|
| `gravity` | `9.81` | m/s² |
| `gravityPx` | - | px/s²，优先于 `gravity` |
| `fixedDt` | `1000/60` | 固定步长 ms（单位标定基于 60Hz，建议保持默认） |
| `maxStepsPerFrame` | `5` | `advance()` 单帧最多步数，超出丢弃累加器防死循环 |
| `timeScale` | `1` | 时间倍率（慢动作/暂停可设 0） |
| `airDrag` | `{on:false,k:0.5,model:'linear',perMass:false}` | 线性/二次空气阻力；`perMass:true` 时 k 按单位质量计 |
| `frictionless` | `false` | 所有物体摩擦置 0（可随时开/关恢复原值） |
| `antiTunneling` | `true` | 每步扫掠 SAT 防高速穿透 |
| `bounds` | `null` | `{x0,y0,x1,y1,restitution}` 解析边界钳制+反弹 |
| `sleeping` | `false` | 开启 Matter 休眠 |
| `positionIterations` / `velocityIterations` | `10` / `8` | Matter 求解迭代 |

### 世界方法

- 步进：`step()` 单步（返回 `{broken,boundsHits,ccdCount,dt}`）；`advance(dtMs)` 累加器推进返回步数；`world.time` / `world.steps` / `world.alpha`
- 物体：`add` / `remove` / `clear` / `bodies` / `bodyById(idOrLabel)` / `world.engine` / `world.world`
- 工厂（加入世界并返回 body）：
  - `addBox(x,y,w,h,opts)`、`addCircle(x,y,r,opts)`、`addPolygon(x,y,verts,opts)`
  - `addGround(x,y,w,h,opts)`（默认静态，摩擦 0.5）
  - `addRamp(cx,cy,w,h,isLeft,opts)`（直角三角形斜面，补偿质心偏移）
  - `addCurve(opts)`（圆弧谷/丘，分段静态体）
  - `addRope(bodyA,start,end,bodyB,opts)`、`addPulley(pulley,a,b,opts)`
- 运动：`setVelocityPx` / `setVelocityMs` / `setVelocity`（px/s 别名）/ `getVelocityPx` / `getVelocityMs` / `addVelocityPx` / `setPosition` / `setAngle` / `setForce` / `clearForce` / `setStatic`
- 状态：`isGrounded(body, opts)`（接触法线向上判定，`opts.minNormalY` 默认 0.5，可传 `filter`）；`contacts(body, opts)`；`raycast(start, end, opts)`
- 环境：`setGravity` / `setGravityPx` / `setTimeScale` / `setAirDrag` / `setFrictionless` / `setBounds`
- 关卡：`toJSON(extra)` / `save`（schema v2）/ `load(data)`
- 事件 `on(evt, fn) → off()`：`collisionStart` / `collisionEnd` / `collisionActive`（Matter 原始事件，含 `pairs`）、`step` / `beforeStep` / `afterStep`（`{time,steps,broken,dt}`）、`ropeBreak`、`boundsHit`

### 射线检测

`world.raycast({x,y}, {x,y}, opts)` 返回最近命中：`{ body, part, point, normal, distance, fraction }`，无命中返回 `null`。

- 支持凸多边形与圆，自动遍历 compound `parts`
- `opts.ignore`：body 或 id（数组/单个）；`opts.filter(body, part)`；`opts.includeSensors`（默认跳过传感器）

### 碰撞事件与触发器

传感器直接用 Matter 选项 `{ isSensor: true }`，配合 `world.on('collisionStart'/'collisionEnd', evt => ...)` 即可做金币/检查点/陷阱触发。

## 低层 API（直接操作 Matter engine 时使用）

引擎同时导出与 Physics Lab 共用的纯函数，签名都接受显式 `Matter`：

- 固定管线：`stepSimulation(Matter, engine, opts)` —— 与网页/MCP 完全相同的步进顺序
- 力与运动学：`applyCustomForces` / `analyzeForces` / `contactForces` / `kinematics` / `trackAccel`
- CCD：`captureMotion` / `preventTunneling`；边界：`boxedBounds`
- 绳索/滑轮：`makeRope` / `enforceRopes` / `ropeInfo` / `setRopeTuning` / `rebuildRope` / `ropeTensions` / `checkRopeBreak` / `cutRope` / `makePulley` / `solvePulleys` / `listPulleys`
- 曲面：`createCurve` / `setCurve` / `deleteCurve` / `curveFromThreePoints` / `curveArcBounds`
- 序列化：`serializeScene(engine, extra)` / `deserializeScene(Matter, engine, data)`（schema v2）
- 单位常数：`G0` `PX_PER_M` `VEL_TO_MS` `IMPULSE_TO_N` `FORCE_TO_MATTER` `SPRING_K_TO_MATTER`
- 工具：`clamp` / `num` / `polygonCentroid` / `rampVertices` / `cloneBody` / `localVertices` / `anchorWorld` / `bindMatter`

## 注意事项 / 边界

- **固定步长**：默认 60Hz 下单位/恒力换算才精确；`advance(dtMs)` 已做累加和单帧步数封顶，直接把帧间隔传进来即可。
- **静态摩擦回写**：Matter `Body.setStatic` 会把 `friction` 强写为 1，工厂方法已自动回写原值；直接 `world.add(Bodies.rectangle(..., {isStatic:true}))` 时不会自动修复。
- **未内置角色控制器/单向平台**：跳跃、蹬墙、土狼时间等手感逻辑由游戏层用 `setVelocityPx` / `isGrounded` / `raycast` / 接触事件实现；平台可全部用静态 `addBox`/`addGround`/`addRamp`/`addCurve` 搭建。
- **未包含**：渲染、输入、音效、教学预设/关系曲线/AI/MCP 相关内容（这些留在 Physics Lab 的 `src/lab-core.js` 与页面层）。
