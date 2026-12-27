# 像素跑酷 Parkour-game 开发与交接指南（dev_guide）

> **读者**：后续接手本项目做二次开发、美术迭代或排障的 AI agent / 开发者。按「看到文档就能直接上手改代码」的标准编写。
> **最后更新**：2026-12-27。
> **文档定位**：本文件同时承担**交接文档**与**长期规划**。原 `交接文档-合并.md` 已重命名为 `dev_guide.md`，今后只维护这一份。
> **合并来源**：本文件已完整吸收并取代根目录原 `交接文档1.md`～`交接文档4.md`（2026-10-07 四份分册）以及原 `交接文档-合并.md`（含 2026-10-07 合并收尾、2026-12-18 physics-engine v1.0.0 与 PR #2 `LevelWorld` 重构附录），同时新增 **2026-12-26～27「暮色苔岩遗迹」视觉与动画全量重做**（见 §10 与附录 C）以及 **2026-12-27 旧未完成版 `pixel-parkour-source.zip` 方向与模块合并**（音频体系、中英 i18n、顿帧与动态道具、P2 契约、第 8 关壁跃堡垒，见 **§15**）。原 `交接文档1~4.md` 已从工作区移除（仍可从 git HEAD 找回），今后**只维护这一份交接文档**。
> **冲突处理原则**：旧文档之间或旧文档与代码不一致时，一律以**当前代码现状**为准。旧文档中的过时结论已在 §0.3 集中纠偏，正文中不再保留错误说法。
> **项目根**：`D:\files\code\Parkour-game` ｜ **远程仓库**：`https://github.com/YshAndrew/Parkour-game.git`（公开）｜ **Pages 站点**：`https://YshAndrew.github.io/Parkour-game/`

---

## 0. 项目速览（30 秒上手）

### 0.1 技术栈与分层

- **技术栈**：Phaser **3.90** + TypeScript + **Vite 7**（`vite.config.ts` 设 `base: './'`，兼容 GitHub Pages 子路径）。
- **物理引擎**：**physics-engine**（根目录 `physics-engine/`，Matter.js 刚体 + 固定 60Hz 步进，v1.0.0 起正式替换自研 AABB）。接入层为 `src/core/grid-physics.ts`（网格→刚体与单向平台）和 `src/core/physics-player.ts`（Matter 版 `Platformer` 手感状态机）。旧自研 AABB 引擎仍保留在 `src/core/platformer.ts` 作对照，并抽出为独立包 `aabb-engine/`，**运行时不引用**。
- **分层原则**：
  - `src/core/`：纯 TS 玩法逻辑（无 Phaser 依赖，浏览器 / 编辑器 / CLI / Node 仿真共用）；
  - `src/scenes/` + `src/scenes/LevelWorld.ts`：Phaser 关卡世界（碰撞机关、角色、移动平台、死亡通关 + 角色视觉动画）；
  - `src/render/levelArt.ts`：主题视觉层（素材预载、双层视差背景、RenderTexture 分块瓦片烘焙、环境参数）；
  - `src/ui/ui.ts` + `src/style.css`：DOM 覆盖层 UI（菜单 / 选关 / 无限难度 / 设置 / 暂停 / 结算 / HUD）；
  - `src/editor/`：独立地图编辑器（`editor.html` 入口），试玩直接复用 `LevelWorld`。
- **地图是纯 ASCII 文本**：加一张图 = 在 `src/levels/maps/` 新建 `NN-xxx.ts`（两位数字前缀决定选关顺序），`src/levels/registry.ts` 用 `import.meta.glob('./maps/*.ts', { eager: true })` 自动注册，无需改其他代码。
- **本地与线上路径**：本地项目路径含中文/空格时无特殊问题；网页部署用相对路径，美术 URL 统一走 `(import.meta.env.BASE_URL || './')` 拼接（见 `levelArt.ts`）。

### 0.2 常用命令与调试入口

```bash
npm run dev           # 开发服务器：游戏 http://localhost:5173/ ，编辑器 http://localhost:5173/editor.html
npm run build         # tsc && vite build → dist/（含 public/ 静态美术资源拷贝）
npm run check         # ★ 一键全量回归：check:maps → check:physics → check:routes → check:metrics → check:autofix → check:gen → build
npm run check:maps    # 地图结构校验（硬性）+ bot 可通关仿真（信息性参考，见 §6）
npm run check:physics # physics-engine 接入回归（落地/跳跃 45.5px/单向平台/冲刺 420）
npm run check:routes  # 路线可达集夹具（平地/坑宽/台阶/低重力/终点悬空/240×32/代表路线）
npm run check:metrics # 指标回归：高差/冲刺坑/最长平段/路线覆盖率（CI 硬性闸门）
npm run check:autofix # 自动修复夹具（补支撑/补岛/挖空，逐条复算不引入新 error）
npm run check:gen     # 生成器压力回归（难度 0.1~1.0 各 20 张，宽 240）
npm run gen:map       # CLI 自动生成一张地图（选项见 §5.6）
```

- **调试单关深链**：`http://localhost:5173/?level=N`，**N 从 1 开始**（`?level=2` 打开第 2 关，合法范围 `1..LevelRegistry.count()`；`src/main.ts` 内部 `startLevel(wanted - 1)`）。
- **开发态全局句柄**（浏览器控制台可直接用）：
  - 游戏页：`window.__parkour`（**仅 `import.meta.env.DEV` 暴露**，含 `{ game, UI, LevelRegistry, startLevel, Audio, Settings }`；`startLevel(index)` 参数为 **0-based**）。
  - 编辑器页：`window.__parkourEditor.game`（无条件暴露，Phaser `Game` 实例）。
- **Node 平台事实**：Node v22.23.2 可直接运行 import `.ts` 的 ESM，但 **import 必须写显式 `.ts` 扩展名**（无扩展名报 `ERR_MODULE_NOT_FOUND`）；`tsconfig.json` 已开 `allowImportingTsExtensions`。`core/` 下部分文件 import 写 `.ts`、部分写无扩展名——在纯 Node 脚本里直接 import 无扩展名的模块会失败，需经 Vite/tsc 或绕开。

### 0.3 旧交接文档冲突纠偏表（重要）

| 主题 | 旧文档里的过时/错误说法 | 当前代码事实（以此为准） |
| --- | --- | --- |
| 物理引擎 | 交接1/4 写「自研 AABB 物理 `platformer.ts`」 | 已换 **physics-engine（Matter.js）**，封装在 `grid-physics.ts` + `physics-player.ts`，2026-12-18 `00a6dcb v1.0.0` 正式发布 |
| 共享关卡逻辑位置 | 旧 §9 写 `GameScene.ts` 与 `play-scene.ts` 各自实现 `updateMovers` / `isSolid` | PR #2 起抽取为 **`src/scenes/LevelWorld.ts`**（持有 `GridPhysics` + `Platformer`、机关、移动平台、死亡通关），两个场景是薄壳 |
| `?level=N` 起始序号 | 旧合并版 §0 写「N 从 0 开始」 | **1-based**：`?level=2` = 第 2 关；代码内 `startLevel(index)` 才是 0-based |
| 菜单按钮数量 | 交接1 写「主菜单 4 按钮」、旧表写「5 按钮」 | 主菜单 **7 按钮**：开始游戏 / 无限模式 / 选关 / 灯志 / 灯器小铺 / 设置 / 地图编辑器（`src/ui/ui.ts`） |
| 二段跳手感 | 部分文档默认开局有二段跳（换算「二段跳≈5 格」） | **设置页 `doubleJump` 默认 `false`**：默认空中无额外跳跃；开启后才 1 次空中跳。「二段跳≈5 格」仅为开启后的能力参考（`physics-player.ts` 的 `maxAirJumps`） |
| 移动平台在仿真中的处理 | 交接4 / README 旧版写「按停在中心位置的静态实体处理」；合并版 §3.3 又写「仿真按静态实体」 | **`simulate.ts` 的 `GridPhysics` 只传 `c==='#'`（实心）和 `c==='='`（单向），移动平台 `M`/`m` 完全不参与仿真碰撞**。主线必须由固定平台保证可通关，移动平台只作可选路线 |
| 内置地图 simulate 门禁 | 历史文档对旧 8 图门禁政策描述反复 | **现行硬规则（`scripts/simulate.mjs`）**：所有内置地图 `validateGrid` 通过 且 `simulateGrid` `reached=true && deaths=0` 均为硬门禁；当前 12 张剧情图全部满足（另有 `scripts/check-story.mjs` 检查触发带割集等） |
| `ci.yml` / `CONTRIBUTING.md` | 交接1/2/合并版写「尚未 git add、未跟踪」 | **均已纳入 git 跟踪**（`git ls-files` 可见） |
| `dist/` 是否被 git 跟踪 | 旧文一边写 `.gitignore` 忽略 dist、一边写 dist 全量被跟踪 | 两者半对半错：`.gitignore` 有 `dist/`，但 **git 索引里仍残留 4 个早期被跟踪的 `dist` 文件**。见 §11 |
| 角色视觉与动画 | 合并版末尾写「角色没有逐帧动画，像素方块+变色，改 `buildPlayer`」 | **已全面替换为「暮色苔岩遗迹」**：`hero-sheet.png` 9 帧序列精灵 + `LevelWorld.updateVisualOnly` 动画状态机 + 三主题视差背景/瓦片图集/粒子（§10） |
| 冲刺表现 | 交接2 写「冲刺只有变色 `0x8ff0a4`，粒子只有跳跃」 | 冲刺变色早已移除，现为 **dash 低身姿势帧 + 挤压 + 琥珀/青色残影渐隐补间**，并补齐跑步/起跳/落地/蹬墙/死亡粒子 |
| 生成器 `--seed` 短参数 | 交接1 写 `-s/--seed` | **只支持 `--seed`（无 `-s`）**；支持短参数的是 `-d`、`-l`、`-n`、`-t`、`-o`、`-c`、`-h` |
| AI 地图技能位置 | 旧文只写 `.user_skills/parkour-map-maker/` | 两处均存在：豆包本机用户技能目录 `.user_skills/parkour-map-maker/`（SKILL.md 在）以及项目内 `parkour-map-maker.SKILL/`（含 `SKILL.md` 与 `references/design-guide.md`） |
| 音频与语言 | 旧文档写「当前完全无音频」「UI 仅中文」 | **2026-12-27 已合入**：Web Audio 合成 BGM/SFX（`src/core/audio.ts`）与中英实时切换（`src/core/i18n.ts`），见 §15 |
| 菜单键盘快捷键 | 旧文档只写 Esc 暂停、R 重开，菜单只能鼠标点 | **2026-12-27 已上线全局 Celeste 菜单规则**：C 确认（结算页下一关）、X 取消/返回（暂停页恢复游戏）、方向键/WASD 选焦点（见 §16） |

---

## 1. 功能总清单与内置关卡

| 功能 | 入口/文件 | 状态 |
| --- | --- | --- |
| 暮色苔岩遗迹视觉与动画系统 | `src/render/levelArt.ts`、`src/scenes/LevelWorld.ts`、`public/assets/art/` | ✅ 2026-12-26 交付并实机验收 |
| DOM UI 换肤（苔岩石板 + 暖金黄铜） | `src/style.css`、`src/ui/ui.ts`、`index.html` favicon | ✅ |
| 地图编辑器（含 cave/sky/forest 主题试玩） | `editor.html` + `src/editor/*` | ✅ 已交付实测 |
| 共享校验/仿真核心 | `src/core/validate.ts`、`src/core/simulate.ts` | ✅ 编辑器/CLI/CI 共用 |
| 自动地图生成器 | `src/core/generator.ts` + `scripts/gen-map.mjs`（薄壳） | ✅ 编辑器面板 + CLI + 无限模式 |
| 无限模式（四档起始难度） | `src/main.ts` 状态机 + `GameScene` 动态关卡 | ✅ 已交付实测 |
| 玩家设置（键位重绑 / 二段跳 / 二段冲刺 / 语言 / BGM/SFX 开关与音量） | `src/core/settings.ts` + `src/ui/ui.ts` | ✅ |
| Web Audio 合成音效与循环 BGM | `src/core/audio.ts`（接入 `LevelWorld` / `GameScene` / `PlayScene` / `main.ts`） | ✅ 2026-12-27 合并并实测 |
| 中 / 英实时切换（主菜单/选关/无限/设置/HUD/暂停/结算） | `src/core/i18n.ts` + `src/ui/ui.ts` + `src/main.ts` | ✅ 2026-12-27 合并并实测 |
| 顿帧 hitstop + 物理帧事件 + 弹跳/加速动态表现 | `physics-player.ts`（`events`）、`config.ts`（`FEEL`）、`LevelWorld.ts` | ✅ 不改 `PLAYER` 参数 |
| P2 接口：星级荣誉章与皮肤钱包已实装，成绩榜/移动仿真仍预留 | `src/core/p2-contracts.ts`、`story-shop.ts`、`save-data.ts` | ✅ 部分落地（结局无门槛） |
| 键位 Celeste 化（C 跳、X 冲刺） | `src/core/controls.ts` | ✅ 用户点名硬约束 |
| 物理引擎切换（physics-engine） | `physics-engine/`、`src/core/grid-physics.ts`、`src/core/physics-player.ts` | ✅ v1.0.0 已发布 |
| PR 协作 CI + 投稿指南 | `.github/workflows/ci.yml` + `CONTRIBUTING.md` | ✅ 已 git 跟踪 |
| AI 地图技能 | 项目内 `parkour-map-maker.SKILL/` + 本机 `.user_skills/parkour-map-maker/` | ✅ |
| GitHub Pages 部署 | `.github/workflows/static.yml`（build 后上传 `dist/`） | ✅ 已生效 |

**当前 12 张内置剧情地图**（2026-12-27 起替换旧 8 张试验图；旧 8 图属于前期机制试验，不带入世界观。每关恰 2 盏 C、6 枚安全币；结构校验、路线覆盖率 ≥75% 与 bot 零死亡全过）：

| 文件 | `meta.id` | 关卡名 | 尺寸（行×列） | 核心机关与剧情锚点 | `theme` | simulate 实测 |
| --- | --- | --- | --- | --- | --- | --- |
| `01-moss-outpost.ts` | `moss-outpost` | 第一关：苔林外驿 | 18×88 | 稀疏尖刺跑跳、2C、12 格平地起点 | `forest` | 到达=true，死亡=0，覆盖 100.0% |
| `02-broken-arches.ts` | `broken-arches` | 第二关：断拱深坑 | 18×96 | 单向板 `=`、浅沟冲刺、断桥刻字碑 | `forest` | 到达=true，死亡=0，覆盖 90.7% |
| `03-cold-moss-vein.ts` | `cold-moss-vein` | 第三关：冷窟热息 | 20×96 | 岩浆 `~`、弹跳板 `B`、刻刀石龛必经走廊 | `cave` | 到达=true，死亡=0，覆盖 100.0% |
| `04-sky-spire-gate.ts` | `sky-spire-gate` | 第四关：望霞断塔 | 28×88 | 宽台斜梯攀升、铜链铁闸主景、支撑石柱 | `sky` | 到达=true，死亡=0，覆盖 91.3% |
| `05-ore-drift-isles.ts` | `ore-drift-isles` | 第五关：磁轨浮岛 | 20×100 | 固定宽台浮岛、铜哨铁柜必经走廊、M/m 高支线 | `sky` | 到达=true，死亡=0，覆盖 94.3% |
| `06-gale-canyon.ts` | `gale-canyon` | 第六关：风吼峡道 | 20×104 | 加速带 `>` 接冲刺沟（浅沟底） | `forest` | 到达=true，死亡=0，覆盖 100.0% |
| `07-rusted-quench-works.ts` | `rusted-quench-works` | 第七关：蚀铁深窟 | 18×96 | 1~3 格尖刺短跳 + ≥7 格宽踏台 | `cave` | 到达=true，死亡=0，覆盖 100.0% |
| `08-bolt-citadel.ts` | `bolt-citadel` | 第八关：壁跃门闩 | 22×94 | 风动图柜必经走廊、铁闸宽台绕路、泄压撑爪摆件 | `cave` | 到达=true，死亡=0，覆盖 100.0% |
| `09-three-furnace-foundry.ts` | `three-furnace-foundry` | 第九关：三炉铸坊 | 20×124 | 三座封闭炉区、排压铜盘三处必经触发带 | `cave` | 到达=true，死亡=0，覆盖 90.9% |
| `10-frostwind-viaduct.ts` | `frostwind-viaduct` | 第十关：霜风悬廊 | 20×110 | 无风方案：地面加速带 + 浅沟冲刺 | `sky` | 到达=true，死亡=0，覆盖 100.0% |
| `11-sunward-ascent.ts` | `sunward-ascent` | 第十一关：登日长阶 | 30×88 | 大型垂直宽台长阶与歇脚台、外环露台 E 常亮灯 | `sky` | 到达=true，死亡=0，覆盖 79.6% |
| `12-tide-of-dawn-gate.ts` | `tide-of-dawn-gate` | 第十二关：潮律之门 | 20×108 | 冲刺沟 + 弹跳支线 + ≥12 格跑道进闸楼（外环传动杆+三铃） | `sky` | 到达=true，死亡=0，覆盖 92.0% |

完整剧情、世界观、全部 S/C/E 实装文案与后记见 [`docs/storyline.md`](docs/storyline.md)。

--- | --- | --- | --- | --- | --- | --- |
| `01-tutorial.ts` | `tutorial` | 第一关：起步 | 16×64 | 基础跑跳、尖刺 | `forest` | 到达=true，死亡=0 |
| `02-oneway-and-gaps.ts` | `oneway-and-gaps` | 第二关：深坑与尖刺 | 16×68 | 单向平台 `=`、深坑 | `forest` | 到达=true，死亡=0 |
| `03-sky-tower.ts` | `sky-tower` | 第三关：天空之塔 | 26×48 | 垂直爬升、平台 | `sky` | 到达=true，死亡=0 |
| `04-lava-bounce.ts` | `lava-bounce` | 第四关：熔岩跳跃 | 18×68 | 弹跳板 `B`、岩浆 `~`、金币 | `cave` | 到达=true，死亡=0 |
| `05-moving-isles.ts` | `moving-isles` | 第五关：移动浮岛 | 18×65 | 移动平台 `M`/`m`、检查点 | `sky` | 到达=true，死亡=0 |
| `06-dash-canyon.ts` | `dash-canyon` | 第六关：冲刺峡谷 | 18×65 | 加速带 `>`、4~6 格大缺口 | `forest` | 到达=true，死亡=0 |
| `07-cave-hopping.ts` | `cave-hopping` | 第七关：洞穴寻宝 | 13×60 | 密集尖刺、精准跳跃 | `cave` | 到达=true，死亡=0 |
| `08-wall-citadel.ts` | `wall-citadel` | 第八关：壁跃堡垒 | 18×68 | 墙滑蹬墙竖井、下冲超级冲刺、岩浆 | `cave` | 到达=true，死亡=0 |

**04/05/06 关卡设计约定**（交接4 原始设计记录，后续改这三张图时参考）：
- 统一：底部 `y=15` 整条铺岩浆 `~`，`y=16/17` 铺基岩 `#`；主线平台带在 `y=12` 一带；`S` 出生、`E` 终点贴地靠右。
- **04**：主线缺口约 2 格；中段弹跳板 `B` 弹起约 7 格、水平飞约 10 格回到平台带；高空放奖励金币。
- **05**：主线固定平台带保证可通关；移动平台放在主线上方作**可选吃金币路线**（仿真不含移动平台，绝不能做唯一通道）。
- **06**：多处 4~6 格大缺口（跑跳≈6 格刚好），峡谷口加速带 `>`；最后 6 格宽峡谷是冲刺跳（≈9 格）展示位。

---

## 2. 架构与关键约定

- **地图数据结构** `LevelData`（`src/core/map-format.ts`）：
  ```ts
  interface LevelMeta {
    id: string;            // 全局唯一，存档 key
    name: string;
    hint?: string;         // 选关界面小提示
    author?: string;
    theme?: 'forest' | 'cave' | 'sky'; // 视觉主题，默认按 forest 处理；不影响物理与 grid
  }
  interface LevelData { meta: LevelMeta; grid: string[] }
  ```
  一格 16×16px（`TILE=16`）。解析见 `map-format.ts` 的 `parseLevel` / `standPos(tileX, tileY)`（`standPos` 返回角色中心点世界坐标，站在该格底面）。
- **TileKind 与 ASCII 映射**（`map-format.ts` 的 `LEGEND`，写渲染代码时**必须按 `TileKind` 判断，不要按 ASCII 字符判断**——这是本次美术重做踩过的坑）：
  - `.`/空格 → `empty`，`#` → `solid`，`=` → `platform`（单向木板），`-` → `bridge`（装饰横木，无碰撞）
  - `^` → `spike`，`~` → `lava`，`B` → `bounce`，`>` → `boost-right`，`<` → `boost-left`
  - `M` → `moving`（axis `'x'` 水平）、`m` → `moving-v`（axis `'y'` 垂直）
  - `S`/`E`/`C`/`o` 在 `parseLevel` 中被提取为 `spawn`/`exits`/`checkpoints`/`coins`（`grid` 中对应格为 `empty`），`S` 恰好 1 个、`E` ≥1。
- **分层与共享关卡世界**：
  - `GameScene`（正式游戏，含无限模式）与 `src/editor/play-scene.ts`（编辑器试玩）共用 `LevelWorld`。
  - `LevelWorld` 构造签名：`new LevelWorld(scene, parsed: ParsedLevel, options?: LevelWorldOptions)`，其中 `options = { theme?, lavaSpots?, lanternGlows? }`（后两者来自 `bakeLevelTiles` 返回值，驱动岩浆火星与装饰灯柱光晕）。
  - **每帧两个调用分工**（`GameScene` 和 `PlayScene` 均已接好，新增场景必须照做）：
    - 物理/机关/胜负推进：`world.update(dtSeconds, hooks)`，`hooks: WorldHooks = { onDied?(deaths), onWin?(ms, deaths, coins, totalCoins), onTick?(ms, deaths, coins, totalCoins) }`。注意 hooks 是 **`update` 的第二参**而非构造函数参数。
    - 纯视觉动画/粒子/视差联动：`world.updateVisualOnly(dtSeconds)` + `backdrop.update(dtSeconds)`。二者在菜单遮罩、暂停、死亡等待期间也照常调用，保证背景与角色动画不僵住；暂停时场景不调用 `world.update`。
  - `LevelWorld` 公开属性/getter：`playerGfx`（Container，外部相机 `startFollow` 的目标，内含 `playerShadow` + `playerSprite`）、`playerSprite`（`art:hero`）、`movers`、`coins`、`checkpoints`、`spawn`/`totalCoins` getter、`state`（`'playing'|'dead'|'win'`）、`start()`（开表计时）。死亡碎片粒子与相机 shake 统一放在 `LevelWorld.kill()` 内（编辑器试玩同效），`GameScene.onWorldDied` 只额外发 `game:died` 并触发 `UI.flashDeath()`，**不要再加一份重复粒子**。
- **场景职责**：
  - `BootScene`：预载全部美术（`preloadArt(this)`），背景 `#14222c`，进入 `GameScene`。
  - `GameScene`：`preload()` 调 `preloadArt`；`init(data)` 支持 `{ levelIndex? } | { level: LevelData }`（动态关卡走 `parseLevel(data.level)` + `index:-1`），解析 `resolveTheme(meta.theme)` → `bakeLevelTiles` → 相机设置 → `new LevelWorld` → 相机跟随 → `new ParallaxBackdrop` → 输入绑定 → 发 `game:ready` / `game:scene-ready`（**事件名带 `game:` 前缀，避开 Phaser 内置 `ready`/`scene-ready` 事件名**）→ `startLevel()`。
  - 相机：960×540 画布、`zoom = 2`（可视世界范围 480×270）、deadzone 与跟随偏移来自 `config.ts` 的 `CAMERA`（乘了缩放换算）。场景 `backgroundColor` 用 `THEME_ART[theme].bgColor`。
- **事件桥接**（`src/main.ts`）：
  - 场景发出的事件：`game:ready` / `game:tick` / `game:died` / `game:win` / `game:paused` / `game:resumed`（另有场景内部 `game:scene-ready`）。
  - UI 发给 `main.ts` 的事件（`main.ts` 的 6 个 `UI.on`）：`play-next` / `play-level` / `play-infinity` / `infinity-next` / `restart` / `go-menu`；暂停与继续由 UI/场景直接调 Phaser `scene.pause/resume` 并触发场景 `game:paused`/`game:resumed` 事件。
- **手感参数**（`src/core/config.ts` 的 `PLAYER`，调手感只改这里）：
  - `PLAYER.width = 10`、`PLAYER.height = 18`（**宽 10 不是 16，高 18 > 格子 16px**，故 `S/E/C/B` 放实心块上一格）。
  - `GRAVITY = 1600`、`maxRunSpeed = 210`、`dashSpeed = 420`、`dashTime = 0.14`、`dashEndKeep = 0.6`、`superdashMult = 1.6`、土狼时间 0.09s、跳跃缓冲 0.1s、`PLAYER.bounceVy` / `PLAYER.boostMult` 统一供 `LevelWorld` 与 `simulate` 使用。
  - 能力换算：单跳 ≈ 3 格、二段跳（开启设置后）≈ 5 格、跑跳 ≈ 6 格、冲刺跳 ≈ 9 格、弹跳板 ≈ 7 格。
- **编辑器 DOM id**（改面板用）：`f-id` / `f-name` / `f-hint` / `f-theme`、`size-info`、`btn-new` / `load-existing`（或按钮 id 前缀 `load-existing` 相关，见 `editor-main.ts`）、`gen-diff` / `gen-diff-val` / `gen-width` / `gen-theme` / `gen-seed` / `btn-gen` / `gen-result`、`validate-panel` / `simulate-panel`、`btn-simulate` / `btn-play` / `btn-save`、`status-bar` / `status-cursor`。
- **主页与编辑器互跳**：主菜单「地图编辑器」`window.location.href = './editor.html'`；编辑器左上「← 返回游戏」`./index.html`（相对路径保证 Pages 子路径可用）。

---

## 3. 地图格式与制作规则

### 3.1 字符表（一格 = 16×16 像素）

| 字符 | 含义 | 字符 | 含义 |
| --- | --- | --- | --- |
| `#` | 实心方块（墙/地面） | `S` | 出生点（每图**恰好 1 个**） |
| `=` | 单向平台（可从下往上跳穿，`↓`+跳 下落） | `E` | 终点传送门（至少 1 个，碰到即通关） |
| `-` | 装饰横木 `bridge`（无碰撞） | `C` | 检查点（死亡后复活于此） |
| `^` | 尖刺（触碰死亡，需坐实心块上） | `B` | 弹跳板（弹起约 7 格） |
| `~` | 岩浆（立即死亡） | `M` | **水平**移动平台（`moving`，axis `'x'`） |
| `o` | 金币 | `m` | **垂直**移动平台（`moving-v`，axis `'y'`） |
| `>` / `<` | 向右 / 向左加速带 | `.` 或空格 | 空气 |

> **M/m 方向权威是代码**：`map-format.ts` 的 `LEGEND` 将 `M → moving`（axis `'x'`）、`m → moving-v`（axis `'y'`），与 05 关注释「M 横移 / m 升降」一致。个别旧段落若写反，以本表为准。

### 3.2 物理手感换算（画图必守）

- 单跳高 ≈ 3 格；二段跳（设置开启时）≈ 5 格；跑跳水平 ≈ 6 格；冲刺跳 ≈ 9 格；弹跳板 ≈ 7 格。
- ✅ 落差 ≤ 2 格、水平间距 ≤ 5 格一定过得去；⚠️ 间距 > 6 格必须靠冲刺（或开启二段跳），别放主线必经路。
- 角色高 18px > 格子 16px：把 `S`/`E`/`C`/`B` 放在**实心块的上一格**。

### 3.3 硬性校验规则与放置规范

- `validateGrid`（`src/core/validate.ts`）返回 `{ ok, issues, spawns, exits, width, height }`：
  - `S` 恰好 1 个；`E` 至少 1 个；`S`/`E`/`C` 下方 3 格内必须有落脚方块（`#` `=` `B` `M` `m`）；
  - `B`/`^`/`~` 下方必须是实心 `#`。
- **移动平台不作主线**：仿真不含 `M`/`m` 碰撞，故移动平台只能当可选吃金币/捷径路线。
- **终点 `E` 放贴地、路线末尾（最右列最稳）**：bot 可能用冲刺/跳跃救援越过中途终点触发窗；贴地 + 右列让触发窗覆盖落点区。`E` 触发判定为角色盒与 E 中心 `(x*16+8, y*16+8)` 附近的小矩形重叠（触发框高约 30px）。

### 3.4 地图制作踩坑（04/06 实测沉淀）

1. **装饰高台与平台带垂直重叠 → 卡头**：两层间只留 1 格（16px）净空，而角色高 18px 会卡住。装饰高台必须与主平台带**水平错开**，保留至少 2 格净空。
2. **终点 E 上方有高台 → 跳过/飞过触发窗**：E 上方不要放可站立装饰平台；E 下方留足落地跑道（最后障碍物后至少 3~5 格平地）。
3. **检查点 C 落在平台缺口上方 → 报「下方 3 格无落脚」**：C 列坐标要对准连续平台段（如 06 中 `x31`/`x36` 一带），不要对着缺口。
4. **手改 grid 行错位/串行**：每次编辑后跑 `npm run check:maps`；报错先查 `grid` 数组行数与引号闭合。

### 3.5 `parkour-map-maker` 地图技能

- 项目内副本：`D:\files\code\Parkour-game\parkour-map-maker.SKILL\`（`SKILL.md` + `references/design-guide.md`）。
- 本机豆包技能目录：`C:\Users\Andrew\AppData\Local\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\parkour-map-maker\`。
- 内容面向「使用技能做图」（字符表、设计约束、CLI 自动生成用法），`src/core/generator.ts` 的内部算法改动以本交接文档 §5 为准。

---

## 4. 地图编辑器（editor.html）

**结构**：左侧工具栏（15 瓦片按钮 + 操作提示，色块已换成暮色苔岩配色）、中间画布 + 状态栏、右侧面板（关卡信息 / 画布 / 自动生成 / 校验 / 仿真 / 操作）、底部 toast。

- **编辑交互**：左键放置 / 右键擦除 / 拖拽 Bresenham 连画 / 中键平移 / 滚轮以光标为中心缩放（0.5x~8x）/ Ctrl+Z 撤销（最多 60 步）/ 方向键移相机。
- **实时校验与仿真**：每步改动跑 `validateGrid`；约 0.7s 防抖或点按钮跑 `simulateGrid`，与 `check:maps` 同一套 `src/core/` 逻辑。
- **试玩**（`play-scene.ts` 的 `PlayScene`）：
  - 与 `GameScene` 共用同一个 `LevelWorld`（真实 Matter 物理 + 同一套机关/死亡/通关/移动平台判定）+ 同一套美术视觉（`preloadArt`、`bakeLevelTiles`、`ParallaxBackdrop`、`world.updateVisualOnly`）。
  - 主题继承：`editor-main.ts` 的 `goPlay()` 执行 `game.scene.stop('editor'); game.scene.start('play', { rows: [...editorState.rows], theme: editorState.meta.theme || 'forest' })`；右侧「主题」下拉 `f-theme` 改动会写入 `editorState.meta.theme`，因此试玩会按所选主题渲染（仅视觉，地图 `rows` 不变）。
  - 试玩按键与游戏一致，Esc 返回编辑器、R 重开。胜利后自动返回编辑器并弹 toast（见 `editor-main.ts` 的 `play` 场景事件监听）。
- **保存三方式**：①写入项目 `maps/`（仅 dev）②下载 `.ts` ③复制内容。文件名白名单 `/^\d{2}-[a-z0-9_-]+\.ts$/`，非法名如 `../../evil.ts` 被 400 拦截（**这是特性，不要放宽**）。
- **关键文件**：`editor-main.ts`（入口/面板/事件/试玩进出）、`editor-scene.ts`（网格绘制+交互，背景 `#15252e`）、`play-scene.ts`（试玩）、`state.ts`（订阅式状态+撤销栈）、`tile-painter.ts`（`tileColor` 色板、`kindsToRows` 反向转换；旧 `paintPlayTile` 导出保留但试玩已不再用）、`save.ts`、`editor.css`（已换暮色苔岩色板）。
- **dev-only 端点**（`vite.config.ts` 的 `saveMapPlugin`）：`GET /__save-map/next`、`GET /__save-map/list`、`POST /__save-map`。生产构建不存在 → 编辑器自动降级提示「无法写入项目，请用下载/复制」（Pages 线上编辑器「自动生成」面板可用，仅「写入项目」不可用）。
- **渲染性能保护（勿回退）**：大图（300 列）若一帧内创建上千个 Text 对象会单帧卡死（实测 587ms）。`editor-scene.ts` 保留 `CHARS_PER_FRAME = 200` 分帧创建 Text 对象池，瓦片色块按颜色批量绘制。改编辑器画布渲染务必保留这两点。
- **编辑器改代码注意**：`window.__parkourEditor.game` 可用于自动化验收；但 Phaser 首次 boot 队列依赖事件循环微任务推进，测试脚本不要在页面加载后同一个同步 JS 任务里立刻点「试玩」（详见 §12.3 让出事件循环的要求）。

---

## 5. 自动地图生成器（`src/core/generator.ts`）

> **【最新说明：生成器实现已替换】**
> `src/core/generator.ts` 现在是**适配层**，真正的生成算法在 **`src/core/gen/`**（纯 TS 无第三方依赖）：
> - `difficulty.ts`：难度 / 强度 → 生成参数（坑宽、平台长、尖刺概率/组宽、冲刺坑概率、机关概率、助跑要求、金币与检查点间隔等）。
> - `motifs.ts`：地形段库（`pit / dash / boost / stairsUp / stairsDown / tower / shaft / bounce / corridor / goal`），含公平性前置检查与降级链 `repairList`。
> - `planner.ts`：布局规划（起点 → 开场坑 → `[中段×n → 垂直段]×N` → 填充 → 终点），垂直段一升一降交替，主线至少 2 类机关。
> - `builder.ts`：增量构建——逐段落笔，用 `physics.ts` + `bot.ts` 把该段主线实走一遍，失败按降级链重画；随后放检查点 / 金币 / 支线移动平台。
> - `bot.ts`：闭环控制器 + 战术搜索（起跳提前量、冲刺帧、空中瞄准策略），并做起跳 ±3px / 冲刺 ±1 帧 / 瞄准 ±4px 的余量复核。
> - `verify.ts` / `generate.ts`：整图重放、独立结构校验、统计与最多 12 次派生种子重试（全失败返回 `null`）。
>
> 适配层再要求每张图通过项目 `validateGrid` 与 `buildRouteGraph`（`routeOk` 口径不变），并按 `simulate` 参数最多跑 3 次项目自带 `simulateGrid`（单次约 0.4s）挑 bot 零死亡的候选。
> **与游戏本体的约定**：单向平台只用 `=`（`-` 在游戏里不是支撑面）；单向平台间层隔 2 行；冲刺坑宽 ≤8；上升塔 ≤2 层；弹跳上升固定 4 行——这些上限是为了让项目在真实物理与 fan 可达图下都稳定可达。
> 无限模式 `src/main.ts` 的 `generateMap` 已改为传 `simulate: false`（内部 bot 已实走验证，避免每次过图多等数秒仿真）。
> `scripts/stress-gen.mjs` 与 `scripts/metrics.mjs` 的生成样本门禁已按新生成器实测基线调整（结构 / 路线可达 / maxFlat≤18 / 结尾安全区等安全项保留）。
>
> **下文 §5.1～§5.x 描述的是旧版实现（历史参考）**，字段接口与三处调用方（`main.ts` / `editor-main.ts` / `scripts/gen-map.mjs`）保持不变。

### 5.0 演进脉络（为什么代码长这样）

| 阶段 | 做了什么 | 载体 |
| --- | --- | --- |
| v1 | 构造式平面带 + 坑（宽 ≤6），当时不用尖刺（bot 对平地尖刺有决策死区） | 单文件 `scripts/gen-map.mjs` |
| v2（独立工作区） | 用户锁定口径：**尖刺也要、不要求 bot 零死亡、只要理论可通关、难度系数控制冗余**；尖刺回归（宽 ≤4）+ 三层校验 + 参数化难度 | 工作区 `parkour-generator/gen-map.mjs` |
| 合并回项目 | v2 替换 v1，增加「质量优先：最多 6 种子挑 bot 零死亡」与路径探测 | 自包含 `scripts/gen-map.mjs` |
| 当前形态 | **核心抽成共享纯 TS 模块 `src/core/generator.ts`**；布局升级为多高度分段 + 台阶 + 高空金币奖励路线；CLI 变纯薄壳；同时供编辑器自动生成与无限模式调用 | `src/core/generator.ts` + `scripts/gen-map.mjs` |

**结论**：改算法只改 `src/core/generator.ts`，CLI / 编辑器 / 无限模式三处同时生效。

### 5.1 对外接口

```ts
export const GEN_ROWS = 18;
export interface GenOptions {
  difficulty?: number;  // 0.05~1.0，默认 0.5；只控制冗余/机关密度，不影响理论可过性
  width?: number;       // 列数，最小 48，默认 80
  seed?: number;        // 同种子可复现（mulberry32 PRNG）
  simulate?: boolean;   // 默认 true：跑仿真优先挑 bot 零死亡种子；false 时首个结构+理论合格即返回
}
export interface GenResult {
  rows: string[]; width: number; height: number;
  seed: number; diff: number; maxGap: number; spikeW: number;
  id: string; name: string; hint: string;
  issues: string[];               // 理论可达性问题，正常为空
  simulate: SimInfo | null; botOk: boolean;
}
export function generateMap(opts?: GenOptions): GenResult | null;
// null = 连续 6 个种子都过不了「结构 + 理论可达」（极罕见；无限模式有降难度兜底）
```

`SimInfo` 为 `{ reached, deaths, maxX, reason? }`。依赖方向：`main.ts` / `editor-main.ts` / `scripts/gen-map.mjs` → `generator.ts` → `validateGrid` + `simulateGrid`。

### 5.2 布局模型（分段变高）与 `renderGrid` 放置规则

- **Seg** `{ x0, x1, row, surf? }`，平台带高度 `row ∈ [6, 26]`（`ROW_MIN/ROW_MAX`），起始段默认 `ROW_START = 22` 且每张图在 19~24 随机；`GEN_ROWS = 32`，底部**不再铺基岩/整条岩浆**，掉出地图 = 虚空死亡；`LAVA_ROW = 29` 只用于局部岩浆池。`surf` 缺省 `#`，浮岛段用 `=`。
- **连接类型**：
  - **同高/落差坑 gap**：宽 `1..maxGap`（≤ `JUMP_GAP=6`，跑跳必可过）；峡谷带 3~8 行落差；
  - **冲刺坑 dashGap**：宽 7~9，**前一段必须有 ≥8 格助跑**，右侧落脚 ≥5 格；
  - **台阶 step**：相邻列无水平间隙，上 ≤ `STEP_UP_MAX(2)` / 下 ≤ `STEP_DOWN_MAX(8)`；
  - **垂直塔/竖井**：每图至少 1 次，3~5 层 2~4 格短平台上下交替（每层贴边 2 行），主线必须穿过；
  - **台阶与峡谷方向受每张图的 `profile`（climb/descent/wave）影响**。
- **布局不变式**（构造即保证、`theoreticalCheck` 复查）：
  - 坑后 / 台阶后平台宽 ≥ 8 格；首段 ≥ 10 格、收尾段 ≥ 12 格；
  - 循环前置空间检查（`remaining` 不足收尾）——**不会留下尾部窄平台段**（v2 修过的 bug，勿回退）；
  - **终局安全区只留 2 格**（`SAFE_W=2`），到地图右边缘即进 E，不再拖一段长平地。
- **`renderGrid` 放置规则**：
  - `S` / `E` 放首段/末段 `row - 1` 行，`E` 固定在倒数第 2 列贴地；
  - 机关相对段高：出生/终点/检查点/尖刺/加速带/弹跳板在 `row-1`，金币在 `row-2/-3`，高空单向小岛在 `row-5/-6`，移动平台在坑上方 `row-4`；
  - **局部岩浆池**：只在 30%~67% 坑（随难度）下方放 2~4 格 `~`，其余空隙直接是虚空；
  - 检查点 `C`：非首尾段、`i % checkpointEvery === 0` 时段中央；
  - 尖刺 `^`：非首尾段、段宽 ≥ `runway*2 + 2`，前后留 `runway` 平地；
  - 加速带 `>`：段尾 2 格，且仅当后接 ≤6 格普通坑；
  - 高空弹跳小岛：段上方 3~5 格 `=` + 中间 `B` + 金币，纯可选路线；
  - 移动平台 `M/m`：普通坑上方 4 行，配金币，纯可选路线。
- **关键常量**：`JUMP_GAP=6`、`DASH_GAP=9`、`SPIKE_MAX_W=4`、`BOUNCE_RANGE=10`、`STEP_UP_MAX=2`、`STEP_DOWN_MAX=8`、`ROW_MIN/MAX/START = 6/26/22`、`SAFE_W=2`、`LAVA_ROW=29`（仅局部岩浆）。改手感常量时与 `config.ts` 同步核对。

### 5.3 难度参数映射 `difficultyParams(d, intensity=0)`（难度高 = 冗余低）

| 参数 | 映射 | 说明 |
| --- | --- | --- |
| `maxGap` 坑宽上限 | `round(lerp(2,6,d))` | 2→6 格 |
| `dashGapMax` / `dashGapChance` | d≥0.75：7~9 格；概率 `0.2→0.45` | `intensity` 最多再 +0.25 概率 |
| `spikeW` 尖刺组宽上限 | d<0.3→1, <0.55→2, <0.8→3, 否则 4 | 4 = 可越上限 |
| `spikeChance` 尖刺概率 | `0.15 + 0.5d + 0.2·intensity` | 上限 0.95 |
| `runway` 尖刺前后平地 | `max(2, max(3, 6-round(3d)) - round(intensity))` | 高难度只留 2~3 格 |
| `islandsChance` 浮岛 | d≥0.5：`0.08 + 0.12d + 0.06·intensity` | 窄图（<120）内部再 ×2 |
| `chasmChance` 峡谷 | `0.12 + 0.12d + 0.1·intensity` | 上限 0.6 |
| `coinEvery` 金币间隔 | `round(3 + 3d + 3·intensity)` | 难度高金币稀 |
| `checkpointEvery` 检查点 | `round(5 + 6d + 4·intensity)` | 每 N 段一个 |
| `climb` 爬升块 | d≥0.6 | 窄图（<140）最多 2 段 |

`intensity` 是无限模式后期（round ≥ 8）额外强度，普通关卡与编辑器默认 0。

**难度门禁**：`maxFlat ≤ 18`；高差要求 0.9+ ≥15、0.75+ ≥13、0.7+ ≥11（窄图按 `width/160` 缩放）；0.75+ 还要求至少 1 个冲刺坑，0.9+ 至少 2 个。
| `bonusChance` 高空路线 | d≥0.5: 0.25，否则 0 | 可选金币路线 |

`randIntBias` 在高难度偏向抽更大的坑宽/尖刺组宽。

### 5.4 理论可达性 `theoreticalCheck`（失败即换种子）

- 坑：宽 ≤ maxGap 且 ≤ `JUMP_GAP(6)`；两侧同高；坑后平台 ≥ `max(8, w+4)`。
- 台阶：上 ≤ 2 / 下 ≤ 3；相邻列；台阶后平台 ≥ 8。
- 尖刺：宽 ≤ `SPIKE_MAX_W(4)`；在段内；前后平地 ≥ `runway`。
- 弹跳板：`bx + BOUNCE_RANGE(10) < width`；段无连接时须相邻（防御性断言）。

### 5.5 质量优先主循环（用户锁定口径，勿改）

```
for attempt in 0..5:                      # 最多 6 个种子（seed = baseSeed + attempt）
  生成 layout → renderGrid → theoreticalCheck
  if validateGrid 不过 or issues 非空: continue
  记录 best（最后一个合格的）
  if simulate 开启 and bot 零死亡: 立即返回（botOk）
  if simulate 关闭: 返回第一个合格
return 首个 botOk 结果 ?? best
```

**红线**：通过标准 = `validateGrid` 结构 + 理论可达；**不要求 bot 零死亡**；难度系数只控制玩家容错冗余。bot 卡关优先微调地图，不要为了 bot 改物理手感。

### 5.6 CLI 薄壳 `scripts/gen-map.mjs`

`node scripts/gen-map.mjs [选项]`（或 `npm run gen:map`）：

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `-d, --difficulty <0.05~1.0>` | 0.5 | 难度系数 |
| `-l, --length <列数>` | 80 | 地图宽度（最小 48） |
| `-n, --name <名称>` | 自动命名 | 关卡名 |
| `-t, --theme <forest/cave/sky>` | forest | 写入生成文件 `meta.theme` |
| `--seed <整数>` | 随机 | 同种子可复现（**无 `-s` 短参**） |
| `-o, --out <文件名>` | 自动编号 | 如 `08-auto.ts`（按目标目录最大编号+1） |
| `--out-dir <目录>` | 项目 maps | 路径解析候选：`scripts/../src/levels/maps` → `./src/levels/maps` → `./maps-out` |
| `-c, --count <张数>` | 1 | 批量；每张 seed = `baseSeed + i*7919` |
| `--no-simulate` | 关 | 只做结构 + 理论，不跑仿真 |
| `-h, --help` | — | 帮助；未知参数会 exit 1 |

Windows 下动态 import `.ts` 需用 `pathToFileURL`（已在脚本中处理）。生成文件 import 写 `'../../core/map-format'`，含 meta（`theme`）与 grid（带种子/难度/复现命令注释）。

### 5.7 扩展建议（改生成器时）

- 加新机关：在 `renderGrid` 加放置逻辑 + `theoreticalCheck` 加可达性断言 + `map-format.ts`/`validate.ts` 同步，并补人工试玩（生成图只保证可通关，不自动等于好玩）。
- 主题差异化：`meta.theme` 目前只改视觉，可按 theme 调整 `difficultyParams` 权重或装饰 `-`（当前生成图 grid 无装饰 `-`）。
- 地形多样性：双层平台带/洞穴夹层（当前每段单行高）；测试可固化成独立回归脚本。

---

## 6. 可通关性仿真（`simulate.ts` + bot）

- 入口：`simulateGrid(rows)` → `{ reached, deaths, maxX, reason?, spawnEmbedded }`。已验证编辑器仿真面板、`npm run check:maps`、CLI 对同一地图结论一致。
- **物理接入**：`buildWorld` 中 `new GridPhysics(W, H, (x,y)=>at(x,y)==='#', (x,y)=>at(x,y)==='=')`，跑的是与游戏完全相同的 Matter 物理与 `physics-player.ts` 的 `Platformer`。
- **移动平台口径（当前代码事实）**：`M`/`m` **不传入 `GridPhysics`**，bot 仿真中完全不把移动平台当落脚点（`README.md` 中两处旧描述已同步更正为「不参与仿真碰撞」）。因此主线必须靠固定平台/坑宽保证可通关。
- **危险判定口径必须与 `LevelWorld` 一致**（历史 bug 修复结论，勿回退成整格判定）：
  - 尖刺：只取格内下方 8px（`x: px+2, y: py+8, w: TILE-4, h: TILE-8`）；
  - 岩浆：只取格内下方 12px（`y: py+4, h: TILE-4`）；
  - 弹跳：`x,y` 底部 8px 且 `vy >= 0` 时施加 `PLAYER.bounceVy`。
- **bot 机制与阈值速查**：
  - lookahead 用 `Platformer.snapshot()` / `restore(snap)`（**Matter 刚体不能 `Object.create` 浅克隆**，这是换 physics-engine 时专门改的点）；
  - bot 决策前后调 `p.clearJumpBuffer()`，防止上一次模拟残留的跳跃缓冲污染下一次计划；
  - 危险救场 `wantRescue`：仅在空中下落（`vy>0`）且**下方 40px 内有 hazard** 时触发「向右 + 冲刺」，普通可落地的坑不触发；
  - 尖刺扫描 `spikeGapAhead` 只在同段连续平台带（下方为 `#`/`=`）上扫；lookahead 落点若距前方尖刺 `< 6px` 判为**决策死区**而拒绝该落点；尖刺前约 45px 提前起跳、出口优先步行区 80px、lookahead 110 帧且落点帧 `f>3`、计划集 `hold ∈ {0, 0.08, 0.16, 0.26, 0.5} × dash ∈ {false, true}`、bot 上限 240 帧 / iter 300、X 向推进约 3.5px/帧。
- **bot 失败 ≠ 地图不可通关**（平地尖刺决策死区是已知局限）。`check:maps` 中 `validate-maps.mjs` 是硬门禁，`simulate.mjs` 为参考；历史上官方 07 尖刺图曾模拟失败，**2026-12-26 实测 7 张全部 0 死亡到达**，但「不要求 bot 零死亡」的项目政策不变。
- 历史压力测试残余记录（1.0 难度批量 300 张约 4 例 bot 不过、理论可达）：1 例早期种子布局边缘 bug（种子 801819），其余为窄落地窗固定步长跳法限制。当前 `npm run check:gen` 仅断言 0.1~1.0 各 20 张「生成成功 + 高度非直线」，已连续全绿。

---

## 7. 无限模式（`src/main.ts` + `src/ui/ui.ts`）

- **入口与四档起始难度**：主菜单「无限模式」→ `UI.showInfinitySelect()`：
  - 轻松（0.2）/ 普通（0.5）/ 困难（0.75）/ 极限（1.0），发射 `UI.emit('play-infinity', diff)`；另有「返回」回标题。
- **难度与宽度曲线**：`startInfinity(diff?)` 记录 `infinity.baseDiff`（缺省 0.3），`round` 从 0 递增；每关 `difficulty = min(1.0, baseDiff + round*0.08)`（约第 9 关到顶），地图宽度 `min(200, 80 + round*10)`；round≥8 起额外 `intensity = min(1, (round-8)/12)` 传入生成器（更密尖刺/冲刺坑、更少助跑与金币）。主题从 `['forest','cave','sky']` 随机。
- **事件链**：`play-infinity` → `startInfinity` → `loadInfinityLevel` → `generateMap({difficulty, width, intensity})` → 失败（`null`）降难度 0.1 重试一次，仍失败退回标题 → 包装成 `LevelData` → `launchLevel` → `GameScene` 走 `data.level` 分支（`isInfinity = true`）。
- **自动进入下一关（无确认面板）**：`game:win` 不再调用 `UI.showWin`；累加 `infinity.deaths/coins` 后 650ms 自动 `round++` → `loadInfinityLevel()`。普通关卡同样自动衔接下一关，仅最后一关弹结算面板。`UI.on('restart')` 与死亡重开复用 `infinity.level` 当前缓存地图；`go-menu` / `restart` / `startLevel` 都会 `clearAutoNext()` 防止定时器串关。
- **不写存档、不解锁**：`GameScene.isInfinity` 跳过 `Save.recordLevel` / `Save.unlock`；`go-menu` 重置 `infinityMode` 状态。
- 加新难度档位：只改 `ui.ts` 的 `showInfinitySelect()` 按钮数据即可（`baseDiff` 语义统一由 `startInfinity` 处理）。

---

## 8. 键位与玩家设置（Celeste 化）

### 8.1 `src/core/settings.ts`

- 与游戏进度存档（localStorage 键 `pixel_parkour_v1`）**完全分离**；设置存储键为 `pixel_parkour_settings_v1`。
- `SettingsData`：`keymap: Record<string, string>`（**只存改过的主键 code**，默认 `{}`，未改项回落 `controls` 默认值——切勿改成字符串数组，否则 `controls.ts` 的 `typeof stored === "string"` 分支不兼容）、`doubleJump`（默认 `false`）、`doubleDash`（默认 `false`），以及 2026-12-27 新增：`locale: "zh" | "en"`（默认 `"zh"`）、`bgmEnabled`（默认 `true`）、`sfxEnabled`（默认 `true`）、`masterVolume`（默认 `0.75`）、`bgmVolume`（默认 `0.5`）、`sfxVolume`（默认 `0.85`）。
- `Settings` 单例方法：`data` / `save()` / `subscribe(fn)`（返回取消订阅函数，所有 setter 写完 localStorage 都会 `notify()`）/ `setKey(action, code)` / `resetKeymap()` / `setDoubleJump(v)` / `setDoubleDash(v)` / `setLocale(v)` / `setBgmEnabled(v)` / `setSfxEnabled(v)` / `setMasterVolume(v)` / `setBgmVolume(v)` / `setSfxVolume(v)`（三个音量 setter 内部 `clamp01` 限幅 0～1）。
- **导入后缀统一约定**：`src/` 中所有 `settings` 导入统一带 `.ts` 后缀（如 `from "./settings.ts"`、`from "./core/settings.ts"`），避免 Vite dev HMR `?t=` 图里无扩展名与显式 `.ts` 混用产生双 `Settings` 实例（实测踩过坑，见 §15.8）。
- **Node 环境降级**：`typeof localStorage === 'undefined'` 时读写全部跳过、使用默认值——因此 `check:maps`、`check:physics`、`check:gen` 在 Node 下可直接跑通，且 bot 默认在二段跳关闭、单冲刺充能设置下仿真。

### 8.2 `src/core/controls.ts` 默认绑定（用户硬约束，不要改回）

| 动作 | 主键（`[0]`） | `DEFAULT_KEYS` 备用项（`[1]`） |
| --- | --- | --- |
| jump | `KeyC` | 无 |
| dash | `KeyX` | 无 |
| up | `ArrowUp` | `KeyW` |
| down | `ArrowDown` | `KeyS` |
| left | `ArrowLeft` | `KeyA` |
| right | `ArrowRight` | `KeyD` |
| pause | `Escape` | 无 |
| restart | `KeyR` | 无 |

> 注：2026-12-27 核对 `controls.ts` 源码，`jump`/`dash` 当前只绑 `KeyC`/`KeyX`（无 Space/ShiftLeft 备用），此处已按代码纠偏。

- `DEFAULT_KEYS` / `KEYMAP` 为可变 Record；`refreshKeymap()` 在重绑后重建运行表；`actionFor(code)` 查动作；`Input` 维护 `pressed`/`justPressed`（`down(action)` / `just(action)` / `clearJust()`）。
- 变更动作集合需同步：`Action` 类型、`DEFAULT_KEYS`、`ui.ts` 的 `Object.keys(KEYMAP)` 循环与 `KEY_LABEL_KEYS` 标签映射（文案走 `t(...)`）、`LevelWorld` / 场景输入构造。

### 8.3 帧输入 `FrameInput` 与物理版 `Platformer`（`src/core/physics-player.ts`）

```ts
{ left, right, up, jumpHeld, jumpPressed, dashPressed, down } // 全部 boolean
```

**任何新场景/仿真构造帧输入必须包含 `up` 字段**（`LevelWorld.ts`、`simulate.ts` 均已包含；在 `LevelWorld.update` 里由 `this.ctl.down('left')` 等构造）。

`Platformer` 在 `physics-player.ts` 中的实现要点：
- 固定 60Hz 累加器：外层 `step(inp, dtMs)`，内部按固定步 `setPosition/setVelocityPx` → `world.step()` → 读回速度/位置并用 `world.contacts()` 法线判断 `onGround`/`onWall`。
- **二段跳**：`private get maxAirJumps() { return Settings.data.doubleJump ? 1 : 0; }`（`PLAYER.doubleJump` 字段已删除）。开关关闭时空中按 C 不触发额外跳跃（土狼时间内除外）。
- **冲刺**（Celeste 方向制 + 充能制）：
  - 8 向归一化 `dashDX/dashDY`（全无方向沿 `facing` 水平冲）；
  - 充能上限 `maxDashCharges = Settings.data.doubleDash ? 2 : 1`，触地或触墙恢复满；`dashTimer > 0` 期间每步重设 `vx = dashDX*dashSpeed`、`vy = dashDY*dashSpeed`；
  - 收尾：水平冲保留水平动量（`vx = dashDX*maxRunSpeed*0.9`、`vy=0`），非水平冲保留 `dashEndKeep=0.6`（`vx = dashDX*dashSpeed*dashEndKeep` 等）；
  - **下冲触地超级冲刺**：冲刺窗口内 `dashDY > 0` 且 `b.onGround` → `vx = facing * maxRunSpeed * superdashMult`（210×1.6 = 336），`dashTimer=0`，`state` 回 `run`。
- 其余机制：可变跳高（松键截断）、coyote time、jump buffer、蹬墙跳、单向平台下落（`down+jump`）。
- `respawn(x, y)`：参数为**中心点**（内部 `body.x = x-w/2, body.y = y-h/2`），重置速度，不强制设 `onGround`（无头测试落地首帧后才起跳需知此点）。
- `snapshot()` / `restore()` / `clearJumpBuffer()` 供仿真 lookahead 使用；旧 AABB 版同名方法在 `src/core/platformer.ts`（运行时不用）。
- **动作帧事件（2026-12-27 新增，纯只读聚合输出）**：`this.player.events: PlatformerEvents` 字段为 `{ jumped, airJumped, wallJumped, landed, landImpactVy, dashed, superdashed, dashDX, dashDY }`。每次 `step()` 入口清零，累加该渲染帧内全部固定步事件（二段跳走 `airJumped`，`jumped` 仅地面/土狼跳；`landImpactVy` 取落地前步进 `b.vy` 峰值）。**不写入 `PlayerSnapshot`**，`simulate` 回溯与 bot 决策完全不读它，对仿真结果零影响。

---

## 9. 移动平台机制（单向载人，统一在 `LevelWorld`）

- **生成与运动**（`LevelWorld.ts`）：
  - 遍历 `ParsedLevel.grid` 中 `kind === 'moving' | 'moving-v'` 建 `Mover`：`w = TILE*2.5 = 40`、`h = 10`、`speed = 1.6`、`range = TILE*2 = 32`、`origin` 为格子中心，`gfx` 为 `'art:world'` 图集 `'mover'` 帧的 Image（40×10，depth 2）；
  - `off = sin(m.t * m.speed) * m.range`，水平平台改 `x`、垂直平台改 `y`，每帧记录 `m.dx`（位移增量）并更新 `rect` 与 `gfx`。
- **碰撞语义（2026-10-07 单向化修复，迁移到 physics-engine 后仍保留）**：
  - 移动平台**不进入 `GridPhysics` 刚体碰撞**（`LevelWorld` 的 `solids`/`platforms` 也只含静态 `#` 与单向 `=`），不会把玩家顶起、夹死或挤穿墙；
  - 载人完全由 `LevelWorld.updateMovers(dt)` 处理（`GameScene` 与 `PlayScene` 不再各写一份，改这里一处即两边生效）。判定逻辑：

    ```
    onTop = feet ∈ [m.rect.y-3, m.rect.y+5]
         && 水平重叠(b.x+b.w > m.rect.x && b.x < m.rect.x+m.rect.w)
         && b.vy >= 0
         && (wasCarried || (!b.onGround && b.vy > 60 && centerOver))
    // centerOver = 严格 m.rect.x < b.x+b.w/2 < m.rect.x+m.rect.w
    // 成立时: b.x += m.dx; b.y = m.rect.y - b.h; b.vy = 0; b.onGround = true; m.carrying = true
    // 否则:   m.carrying = false
    ```
  - 历史根因（已消除）：旧 AABB `moveAndCollide` 对浮点擦边判 `wasStuck` 并向上解卡 + `isSolid` 含 mover → 平台从下方扫过会把站地玩家顶到平台上。单向化后无此路径。
  - **表现边界**：平台从侧面/下方穿过玩家身体时视觉上会重叠但**不推人、不压人**；从上方落上或跳上去踩平台正常载人（05 关路线可用）。
- 仿真中移动平台不参与（§6）。

---

## 10. 视觉与动画系统：「暮色苔岩遗迹」（2026-12-26～27 新增）

### 10.1 画风、主题与范围约束

- 画风基调：**暮色苔岩遗迹**——低饱和苔岩灰石（青灰石砖 + 苔绿顶边）+ 暖金黄铜灯火/传送门高光，主角用靛蓝披风 + 暖橘金围巾高辨识配色，不走高饱和荧光色。
- 三主题 `ArtTheme = 'forest' | 'cave' | 'sky'`（`levelArt.ts` 的 `resolveTheme(t)` 对非 `cave`/`sky` 值一律回落 `forest`）：

| 主题 | 视觉意象 | 底色 `bgColor` | 环境孢子 `moteTint` / alpha | 内置关卡 |
| --- | --- | --- | --- | --- |
| `forest` | 暮色苔林：远山暖金地平线、石拱高架桥剪影 | `#1d2b3a` | `0xffd97a` / 0.5 | 01、02、06 |
| `cave` | 地下苔窟：蓝灰钟乳石拱柱、冷色微光 | `#101c26` | `0x8fe6cc` / 0.45 | 04、07 |
| `sky` | 云海浮空遗迹：粉霞地平、浮岛断拱 | `#e6bea8` | `0xffe8b0` / 0.45 | 03、05 |

- **硬约束（已遵守）**：只改视觉，**不改碰撞盒、不改 `grid` 字符与物理网格、不改 `config.ts` 手感参数**。给 01~06 地图只新增了 `meta.theme` 字段（07 原本已有 `theme: 'cave'`）。
- **注意关卡序号映射**：主题绑定在 `meta.theme` 而非关卡序号硬编码——例如第 3 关（`index 2`）是 `sky`、第 4 关（`index 3`）是 `cave`，第 5 关（`index 4`）是 `sky`。自动化测试写「index 3 = cave」没错，但按「第几关」描述时要数对（1-based 第 4 关 = `cave`）。

### 10.2 运行时美术资源（`public/assets/art/`，共 9 个文件，构建自动拷入 `dist/assets/art/`）

| 文件 | 规格 | 说明 |
| --- | --- | --- |
| `hero-sheet.png` | 576×64，9 帧 × 64×64，无缩放整数邻接 | 角色序列帧：`0=idle, 1..4=run1..4, 5=jump, 6=fall, 7=dash, 8=wall`；脚底锚点 `(32, 58)`；19 色共享调色板、`alphaBinary: true` |
| `world-atlas.png` + `world-atlas.json` | 1024×128 图集，TexturePacker **Hash** JSON，共 **35 帧** | 三主题各 6 种实心块帧 `'<theme>:solid-{inner,top,left,right,top-left,top-right}'`（16×16）；通用帧 `platform`（木板 y2..5）、`bridge`（横梁 y6..8）、`spike`、`lava-0`~`lava-3`（4 个水平无缝熔岩变体，液面约 y3..5）、`bounce`、`boost-right`、`boost-left`、`mover`（40×10）、`portal`（26×34）、`coin`（12×12）、`checkpoint-post`（18×32 灯笼+旗杆）、`decor-pillar`（20×30 苔柱石灯）、`star`（10×10）、`glow`（64×64 软径向白光，配 `BlendModes.ADD` 用） |
| `bg-far-{forest,cave,sky}.png` | 均精确 **480×270**，不透明像素远景 | 远山/远景主层（Hibit 像素板收口） |
| `bg-mid-{forest,cave,sky}.png` | 均精确 **480×270**，RGBA 剪影层 | 中景遗迹剪影，`ParallaxBackdrop` 中 alpha：forest 0.5 / cave 0.42 / sky 0.28 |

### 10.3 渲染分工与关键实现（`src/render/levelArt.ts`）

- **`preloadArt(scene)`**：
  - 在 `BootScene`、`GameScene`、`PlayScene` 的 `preload()` 中调用；
  - 加载 `art:world`（atlas）、`art:hero`（spritesheet 64×64）、6 张 `art:bg-far-*` / `art:bg-mid-*`，并生成 4×4 纯白纹理 `'px'`；
  - **并发去重保护（本次新修）**：模块级 `WeakMap<Phaser.Game, Set<string>> queuedByGame` + `markQueued`——只要某个 key 已入库或已排队/在途就跳过，防止快速重启/切场景在首批图片异步加载未完成时二次入队同一 key，触发 Phaser `TextureManager.checkKey` 报 `console.error('Texture key already in use: art:...')`。`loaderror` 时把失败 key 从集合删除以允许下次重试（当前代码在监听前 `load.off('loaderror')` 清旧监听，若未来某场景额外注册自己的 `loaderror` 回调需注意）。
  - 纹理 key 全为游戏级共享，场景重启后不会重复加载。
- **`ensureHeroAnims(scene)`**：幂等注册 Phaser 帧动画 `hero-idle`（帧 0）、`hero-run`（1..4，基准 14fps）、`hero-jump`（5）、`hero-fall`（6）、`hero-dash`（7）、`hero-wall`（8）。实际切换与速度缩放由 `LevelWorld` 状态机控制。
- **`ParallaxBackdrop`**：far（depth -200，视差系数 X 0.12 / Y 0.06）与 mid（depth -190，X 0.34 / Y 0.14）两个 `TileSprite`，`scrollFactor(0,0)`、`origin(0,0)`。
  - 尺寸与坐标按 `zoom = 2` 精确计算：显示尺寸 `(cam.width/z, cam.height/z) = (480, 270)`，左上角本地位置 `x0 = ox*(1 - 1/z)`、`y0 = oy*(1 - 1/z)`（`ox = cam.x + cam.width/2`，`cam.x` 在 `scrollFactor(0,0)` 下非零，不能简单写死 `0,0`）。
  - **必须用 `cam.worldView.x/y` 计算 `tilePosition`，不能用 `cam.scrollX/scrollY`**：`scrollX/Y` 在 `preRender` 钳制前存在中间脏值（如 `-240/-135`），在 `zoom=2` 下会产生负 `tilePositionY` 卷绕出顶部暗带；改用 `worldView` 后已彻底消除。美术原图也必须精确为 480×270（不要给 `bg-far` 做交叉淡化导致宽度变成 440 后硬拉）。
- **`bakeLevelTiles(scene, grid: TileKind[][], theme, safePoints)` → `{ lavaSpots, lanternGlows }`**：
  - 按 **32×32 格（512×512 世界像素）分块创建 `RenderTexture`**（`setOrigin(0,0)`, depth 0），用离屏 `stamp` Image 逐格 `rt.draw(stamp)`，最后 `stamp.destroy()`。300 列大地图也不会生成上千个瓦片 GameObject。
  - `solid` 块根据上下左右邻居 `isSolid` 选 `solid-{inner,top,left,right,top-left,top-right}` 六种变体（优先角块判断，注意当前顺序为 top-left → top-right → top → left → right → inner）；
  - `lava` 帧按 `` `lava-${hash2(x, y) % 4}` `` 错列选 4 变体（打破周期壁纸感）；液面顶格（`at(x,y-1) !== 'lava'`）收集中心点进 `lavaSpots` 供上升火星粒子使用；
  - 通用帧映射（**按 `TileKind` 字符串**：`'platform'`/`'bridge'`/`'spike'`/`'lava'`）；**不烘焙的格子**：`moving`/`moving-v`（由 `LevelWorld.movers` 绘制）、`exit`（由 `LevelWorld` 动态 `portal` 精灵绘制）、**`bounce` 与 `boost-right`/`boost-left`（自 2026-12-27 起改由 `LevelWorld` 动态精灵绘制以支持踩压回弹与流光，切勿恢复烘焙否则重影）**；
  - 稀疏装饰石灯 `decor-pillar`：仅放在苔藓顶面（`solid` 且上方非 `solid`），`hash2(x,y)%53 === 0` 且通过 `isSafeDecor`（距出生点/检查点/金币等 `safePoints` ≥56px，且周围 3 格内无尖刺/岩浆/弹跳/加速/单向平台等机关）时绘在 `(lx-2, ly-29)`，并把 `(x*16+4, y*16-16)` 记入 `lanternGlows` 供暖金辉光用。

### 10.4 `LevelWorld` 角色精灵与动画状态机

- **显示结构**：外部相机跟随的 `this.playerGfx`（Container）保持不变；内部 `playerShadow`（脚下椭圆阴影）+ `playerSprite`（`art:hero` 帧 0，`origin(0.5, 58/64)`，相对位置 `(0, PLAYER.height/2)` = `(0, 9)`，使帧内 `y=58` 脚底恰好对齐物理盒底边）。
  - 角色精灵外观高度约 26px（略高于 18px 碰撞盒，类 Celeste 美术大于碰撞盒做法），碰撞仍严格用 `PLAYER.width=10, height=18`。
- **状态优先级与表现**（在 `updateVisualOnly(dt)` 中每帧运行，即使 `state !== 'playing'` 也更新环境/视差等视觉）：
  - `dash`（`state === 'dash'`）：`hero-dash` 姿势 + 水平挤压拉伸 + 每约 22ms 生成一枚当前帧快照残影（琥珀/青色交替）做渐隐补间销毁；
  - `wall-slide`（贴墙滑）：`hero-wall`，面朝墙方向 `faceWall`，附墙面滑尘屑；
  - `air`（空中）：按 `vy < 25` 分 `hero-jump`（上升伸展举手）/ `hero-fall`（下落舒展）；
  - `run`（地面移动）：`hero-run` 帧动画，`timeScale` 随 `|vx|` 缩放，附间歇跑步扬尘；
  - `idle`：单帧呼吸缩放（正弦微幅 scaleY）；
  - **挤压拉伸补偿**：起跳瞬间 `stretchT` 拉长、落地瞬间 `squashT` 压扁（均围绕脚底锚点，不破坏落点判定）；跳跃/冲刺/蹬墙起跳产生尘屑或尘团粒子。
- **动画与交互特效总览**：
  - 金币：`coin` 帧悬浮正弦 + `scaleX` 模拟 3D 翻转；拾取判定用**固定中心 12×12 矩形**（不随 `scaleX` 缩放导致擦边漏判），拾取后隐藏并爆 `star` 星芒；
  - 检查点：`checkpoint-post` 灯柱 + 独立 `glow` 光晕，未点亮 `glow.alpha = 0`，点亮后 `BlendModes.ADD` 暖金辉光脉冲 + 星芒爆发，复活点用 `standPos(cp.tileX, cp.tileY)`；
  - 终点：`portal` 金色石拱门（26×34，`origin(0.5,1)` 放在 `(e.x, e.y+11)` 使门底贴格底）+ 呼吸暖金 `glow`；触发框仍为原逻辑尺寸（约高 30px），视觉上已对齐石门框；
  - 环境粒子：3 个常驻复用 `ParticleEmitter`（`fxSquare` 用 `'px'` 像素方块、`fxStar` 用图集 `'star'`、`fxMote` 主题孢子用 `'px'` 调色）——避免每帧新建 emitter；岩浆表面从 `lavaSpots` 冒上升火星；
  - 死亡（`kill()`）：隐藏角色与阴影，`fxSquare` 喷出金围巾/靛蓝披风/浅色面具色碎片 + 星芒 + `cameras.main.shake(110, 0.005)`，`deadTimer = 0.38s`（`DEATH_RESPAWN_S`）后从 `respawnPoint` 复活。

### 10.5 DOM UI 与编辑器换肤

- **`src/style.css`** 全量重写：CSS 变量 `--paper: #f2ead8`、暖金 `--accent: #f0be62`、苔绿 `--accent-2`/`--moss`（`#a8d898` / `#9fd089`）；面板为半透明苔岩石板渐变 + 双层暖金/苔绿描边（不用纯白粗外框），菜单背景用径向暮色渐晕透出后面的实时游戏世界；主按钮暖金黄铜渐变、次按钮苔灰蓝石板描边；HUD 半透明苔岩小牌；死亡闪屏为暖白 `rgba(..., 0.42)`。
  - **坑（已修）**：曾给 `.panel` 加 `opacity` 从 0 开始的入场动画，在内置验收浏览器 RAF 冻结环境下会停在首帧 `opacity: 0` 导致面板全透明不可见——已删除该入场动画，面板直接全不透明。**UI 面板不要写「默认 `opacity: 0` 靠 CSS 动画拉回 1」的方案**。
- **`src/ui/ui.ts`**：选关卡片按 `lv.theme` 设置 CSS 变量 `--theme` 与数字徽章颜色（forest `#9fd089`、cave `#8fd8c8`、sky `#f3b8a8`，未解锁灰），DOM id 与结构未变；设置页开关、按键框同步换色。
- **`index.html`**：favicon 改为苔顶石砖 + 暖金灯火的内联 SVG。
- **编辑器**：`editor.css`、`editor-scene.ts`（背景 `#15252e`、网格线色）、`tile-painter.ts`（`tileColor`：实心 `#4d5a5e`、单向木板 `#b08552`、尖刺 `#d6dde3`、岩浆 `#f26438`、金币 `#f5c451`、加速 `#e0a93e`、移动台 `#9a8fb8` 等）、`editor-main.ts` 的 `TOOLS` 色块同步换色。

### 10.6 美术生成路线与复现链路（含回退原因，如实记录）

- **用到的技能**（豆包用户技能目录 `C:\Users\Andrew\AppData\Local\Doubao\User Data\Default\.doubao\agent_mode\workspace\.user_skills\` 下）：
  - `generate2dmedia`：Forge 路线诊断（`route_media.py`、`forge_doctor.py`）与 art source 选择规则；
  - `generate2dsprite`：master still 规范与角色像素收口规范（`master_still.py`）；
  - `video2dsprite`：抠像模块 `forge_matte` 与统一像素收口 `finish_frames.py pixel`；
  - `generate2dmap`：画风规则与 Hibit 像素背景板收口 `hibit_plate.py`。
  - **技能脚本调用契约**：运行任何上述技能的脚本前，先 Read 对应 `SKILL.md` 获取当前真实 CLI 参数，不要凭记忆拼参数。
- **为什么图片走宿主 `image_gen` / `image_edit`**：本机未配置 OpenAI/Gemini/xAI/BytePlus/FAL 等图片 API Key，也没有 Codex/Antigravity/Grok CLI，`route_media.py resolve` 对 image/video 均返回 `no-route`；但 `forge_doctor.py` 传入宿主工具后判定 `host_image ready`，故按技能规则使用宿主图片工具。`art_src/hero/master/master.json` 记录 `route: "host-image_gen"`，`.forge/doctor.json` 保存了能力检查报告。
- **为什么没走「视频逐帧抽帧」动画**：① 未配置视频生成 API Key / CLI；② 本机 `D:\tools\FFMPEG\ffmpeg.exe` 是**裁剪构建**（缺 H.264 解码器与 PNG 编码器，不能从 MP4 抽帧存 PNG）；③ 宿主 `video_generation` 受 `doubao-creative-video` 强制规则约束（弹确认卡、消耗用户额度、作为成品外发交付），不适合做中间角色动作素材。故按用户批准的回退方案执行：**AI 主立绘 + `image_edit` 派生同角色 8 个姿势 → `video2dsprite` 的 `finish_frames.py pixel` 统一像素化 → Phaser 程序化动画补间**。若未来用户配好视频 API/完整 ffmpeg，可按 `video2dsprite` 原路线重生成 `hero-sheet.png` 替换同名文件即可，代码无需改（只要帧序与锚点保持 §10.2 规格）。
- **像素收口参数与 QA 信封**（记录于 `art_src/hero/pixel/finish.json`）：
  - `mode: "pixel"`，`targetHeight: 26`（含描边），输出画布 64×64，`anchorMode: "feet"`、`anchor: [32, 58]`，`resampler: "box"`、nearest 采样、不抖动、alphaThreshold 0.5 二值透明、选择性 1px 深色外描边；
  - 色板 `palette.json`：**19 色共享调色板**（`transparentIndex: 255`）；
  - 量化检查项：`no-upscale`、`rest-height`（误差 0.0px）、`empty-frames`（0）、`pixel-reduction`（45.58）、`alpha-binary`（true）、`palette-fit`（offPaletteColors: 0，最大每帧色数 19）、`hysteresis`（noise flip 降低 28.6%）全部 `pass`；**脚本汇总 `qa.status` 为流程性默认值 `"needs-visual-review"`，非硬错误**——已人工查看 `review-contact.png` 与游戏实机帧确认角色造型一致、围巾朝左飘、脚底锚点稳定；`warnings: []`。
- **目录与脚本清单**（`art_src/` 保留在项目根，未删）：
  - `art_src/raw/`（主角与背景原图）、`art_src/raw_poses/`（8 个派生姿势原图）；
  - `art_src/hero/pixel/`（`frames/000_idle.png`~`008_wall.png`、`palette.json`、`finish.json`、`review-contact.png`）；`art_src/hero/frames_unified/`（送入收口前的 1800×1800 底部对齐统一输入帧）；`art_src/plates/`（Hibit 背景板处理目录）；
  - `art_src/scripts/prep_hero.py`：把 `raw_poses` + `raw/hero_action.png`（fall 帧）用 `forge_matte` 去洋红底、清理紫红地面残影色、保留最大连通域并裁 bbox，写出带序前缀的抠像帧（已执行完成）；
  - `art_src/scripts/build_world_assets.py`：**权威可复现世界素材脚本**（重跑安全），生成当前 35 帧 `world-atlas.png`/`world-atlas.json` 和 6 张精确 480×270 的 `bg-far-*`/`bg-mid-*` 到 `public/assets/art/`。内部包含边框中位色距离 + 洪泛去洋红背景（解决 AI 洋红底渐变被普通 soft matte 误判前景的问题）以及 4 变体无缝岩浆绘制逻辑；
  - `art_src/scripts/mock_preview.py`：离线静态拼合预览脚本（非游戏运行依赖）；
  - `art_src/scripts/update_ui_themes.py`：**一次性补丁脚本，已成功执行过一次，禁止重复执行**（其断言要求地图尚无 `theme` 字段，重跑会报错中断）；
  - 早期失败/已合并进主脚本的临时脚本（`prep_world.py`、`patch_props.py`）已删除，**不要去 git/临时目录翻出来重跑旧 `prep_world.py`（会覆盖精修后的 atlas）**。
- **重跑美术资产的顺序**：
  1. 世界素材与背景：`$env:PYTHONUTF8=1; python art_src/scripts/build_world_assets.py`（需要本机 Python 有 `numpy` 与 `Pillow`）；
  2. 角色（仅在重生成 `pixel/frames` 时需要）：`prep_hero.py` → 按 `video2dsprite/SKILL.md` 对齐 1800×1800 输入并用其 `finish_frames.py pixel` 输出到 `art_src/hero/pixel`；
  3. 从 `art_src/hero/pixel/frames/` 拼 `hero-sheet.png`（已存在的正式产物无需重拼；如需重拼，按文件名排序 `000_*.png`~`008_*.png` 共 9 张依次横向贴进 `576×64` 画布即可：`Image.new('RGBA',(576,64))` + `paste(im,(64*i,0))`）；
  4. `npm run check` 重新打包 `dist/`（`public/assets/art/` 自动拷贝到 `dist/assets/art/`）。
- **实机验收截图存档**：`art_src/verify/`（如 `01-title-world.png` 森林首屏、`anim-dash.png` 冲刺残影、`anim-jump.png` 跳跃、`theme-sky.png` 天空、`theme-cave.png` 洞穴、`theme-death.png` 死亡粒子、`portal-close.png` 传送门特写、`level-select-ui.png` 选关 UI、`editor-play.png` 编辑器洞穴主题试玩、`editor-dom.png` 编辑器 DOM 界面；另有早期的 `lava-fixed.png`、`editor-grid.png` 属于中间过程截图，不代表最终版）。

---

## 11. 部署、GitHub Actions 与 git 注意事项

- **白屏问题（已解决，结论可复用）**：根目录 `index.html` 是 Vite 开发入口（引用 `/src/main.ts` TS 源码），直接双击打开必然白屏。开发用 `npm run dev`；部署用 `npm run build` 后的 `dist/`（`dist/index.html` + `dist/editor.html`，`base: './'`）。遇到白屏先判断访问的是源码还是构建产物。
- **`static.yml`（Pages 部署，当前正确）**：监听 push `main` 或手动 `workflow_dispatch` → checkout → Node 22 + npm cache → `npm ci` → **`npm run build`** → `upload-pages-artifact@v3` 上传 **`path: 'dist'`** → `deploy-pages@v5`。
  - 仓库设置要求：**Settings → Pages → Source = "GitHub Actions"**。Pages 构建在云端从源码重新生成 `dist`，不依赖仓库里提交的 `dist/`。
  - 更新上线 = push 到 `main` 触发 Actions（本次视觉重做的代码改动**尚未 git commit / push**）。
- **`ci.yml`（PR 门禁，已 git 跟踪）**：`on: pull_request` → `npm ci` → `node scripts/validate-maps.mjs`（**硬性结构门禁**）→ `node scripts/simulate.mjs || true`（**参考**，bot 局限不阻断）→ `npm run build`。若要让 PR 必须绿才能合入 main，在 GitHub 仓库开 main 分支保护（要求 CI 检查通过）。
- **`dist/` 与 `.gitignore` 的残留状态（提交前必看）**：
  - `.gitignore` 已忽略 `dist/`、`node_modules/`、`maps-out/`、`*.log`；
  - 但早期有 **4 个 `dist` 文件已被加入 git 索引跟踪**（`git ls-files "dist/*"` 可查到，含 `dist/index.html`、`dist/editor.html` 和 2 个旧 hash bundle）。因此本地 `npm run build` 生成新 hash 文件后，git 会看到旧跟踪文件被修改/删除（`M`/`D`），而新生成的 hash 文件因 ignore **不会自动被 git add**。
  - 因为 Pages 由 Actions 云端 `npm run build` 生成新 `dist`，这不影响线上；若想清理仓库索引里的历史 `dist` 跟踪残留，可在用户确认后执行 `git rm -r --cached dist` 再提交（**未替用户执行任何 git 写索引/提交/push 操作**）。
  - 本地 `git status` 当前还会有大量本次视觉改动的未提交修改与未跟踪目录（`public/`、`src/render/`、`art_src/`、`.forge/`、以及编辑器旧的 dist 删除项），属正常交接前状态。
- **GitHub 网页删除限制**：网页端只能删文本文件；二进制文件需本地 `git rm <path>` 或 `git rm -r <dir>` 后 commit + push（历史示例：清理 `.trae-html-share-packages/`）。

---

## 12. 验证命令、二次开发指南与浏览器自动化验收

### 12.1 验证基线（2026-12-26～27 最终实测）

```bash
npm run check
```

最近一次完整运行结果（2026-12-27 终局缩短 + 无限模式加速之后）全部 exit 0：
- `check:maps`：**8/8 地图结构 ✓**；simulate **8/8 到达终点=true、死亡=0**；
- `check:physics`：落地/跑速 ✓、跳跃高度 **45.50px** ✓、单向平台落脚/下穿 ✓、冲刺峰值 **vx=420** ✓；
- `check:gen`：难度 0.1/0.3/0.5/0.7/1.0 各 20/20 生成通过；平均高差 15.7/17.2/16.5/15.0/17.1，最长平段 15/18/17/17/18；
- `check:metrics`：高差 15.0/16.9/17.0/14.4/16.3，垂直步 12.3/12.4/11.5/9.2/11.4，宽 80 多样性 12/12；
- `check:movers`：横/竖平台 240 帧不掉乘、脚底误差 0；`check:routes` 平地代表路线 38 格全走、0 跳跃；
- `build`：`tsc` 零错误 + `vite build` 成功（`chunk > 500 kB` 警告来自 Phaser 打包体积，属既有现象）；`dist/assets/art/` 9 个美术文件全部就位。

### 12.2 二次开发快速入口表

| 想做什么 | 改哪里 |
| --- | --- |
| 加一张图 | `src/levels/maps/NN-xxx.ts`（参照 `01-moss-outpost.ts`，`meta` 加 `theme: 'forest'/'cave'/'sky'`）→ 自动注册 → `npm run check:maps`；也可用编辑器画或 `parkour-map-maker` 技能 |
| 调冲刺/跳跃手感参数 | `src/core/config.ts` 的 `PLAYER`（速度/时间/倍率）；冲刺状态逻辑在 `src/core/physics-player.ts` 的 `startDash`/`stepDash`（旧 AABB 同名文件不在运行时链路） |
| 改角色动画/残影/粒子/死亡表现 | `src/scenes/LevelWorld.ts` 的 `updateVisualOnly`、`kill`、`checkPickups` 附近视觉逻辑；帧动画注册在 `src/render/levelArt.ts` 的 `ensureHeroAnims` |
| 改瓦片外观/主题背景色/视差系数 | `src/render/levelArt.ts`（`THEME_ART`、`ParallaxBackdrop`、`bakeLevelTiles`）+ 重跑 `build_world_assets.py`；图集帧名变了需同步 `bakeLevelTiles`/`LevelWorld` |
| 加新视觉主题（第 4 套） | `ArtTheme` 类型、`THEME_ART`、`resolveTheme`、`preloadArt` 主题列表、`bg-far/mid-<new>` 图片、`world-atlas` 中 `<theme>:solid-*` 6 帧、`map-format.ts` 的 `theme` 联合类型、编辑器主题下拉与 `ui.ts` 主题色映射 |
| 调生成器地形与权重 | `src/core/generator.ts`（`difficultyParams`、`ROW_*`/`STEP_*`、`generateLayout`） |
| 加键位动作 / 改默认键 | `controls.ts`（`Action` + `DEFAULT_KEYS`）+ `ui.ts`（`ACTIONS`/`KEY_LABELS` 设置行）+ 帧输入构造处（`LevelWorld`） |
| 改移动平台载人行为 | **只改 `src/scenes/LevelWorld.ts` 的 `updateMovers`**（游戏与编辑器试玩共用） |
| 改无限模式难度/曲线 | `ui.ts` 的 `showInfinitySelect()` + `main.ts` 的 `startInfinity` / `loadInfinityLevel` |
| 改编辑器面板/画布/保存 | `editor-main.ts` / `editor-scene.ts`（保留 `CHARS_PER_FRAME=200`）/ `play-scene.ts` / `save.ts` / `vite.config.ts` 的 `saveMapPlugin` |
| 改 UI 面板/配色 | `src/ui/ui.ts` + `src/style.css`（勿加依赖 RAF 才能完成的 `opacity:0` 入场动画） |
| 新增 Phaser 场景 | 需要美术就加 `preload() { preloadArt(this); }`；渲染关卡时按 `GameScene` 顺序 `bakeLevelTiles` → 相机 → `new LevelWorld` → `cam.startFollow` → `new ParallaxBackdrop`，`update` 里分别调 `world.update` 与 `world.updateVisualOnly`；帧输入必含 `up` |

### 12.3 当前豆包内置浏览器（`omni_device_use` + `bib`）实机验收要点

> 以下为 2026-12-26 实测验证过的环境特性；旧的 `computer_use_tool`（`plane="bu"`）段落不再适用当前工具链。使用前先 Read `browser-operator/SKILL.md`。

1. **标签创建与截图**：用 `gcu.createBrowserTab('bib', ...)` 建临时标签（验收完可 `tab.close()` 关闭自己的临时标签，不要动用户其它标签）。整页 DOM 截图用 `sh = await tab.screenshot({ emit: false })`（**必须 `{emit:false}`**，默认上传大图曾超时 `GUI_CODING_IMAGE_UPLOAD_FAILED`），拿到 `sh.path` 后用 `fsMod.copyFileSync(...)` 复制到项目目录再 `Read` 看图。
2. **本环境 RAF 完全冻结**：页面 `document.visibilityState` 即使是 `'visible'`，`requestAnimationFrame` 回调也不触发，CSS 动画也停在首帧 → Phaser 主循环不会自己推进，场景队列不跑。需要手动泵帧：
   - `window.__lt = window.__lt || g.loop.now; window.__lt += 16.667; g.loop.step(window.__lt);`
   - 外层 REPL 规则：`omni_device_use` 的持久 Node REPL 内**禁止 `let/const/var` 重复声明**，直接赋值（如 `mainExec = async ...`），工具结果不要 `gcu.write` 打印超大 base64。
3. **`tab.evaluate` 跑在隔离扩展世界（isolated world）**：与页面共享 DOM 但 **`window` 隔离**（直接读 `window.__parkour` 返回 `undefined`），且源码**必须有顶层 `return`**、不支持返回未 resolve 的 Promise。
   - **主世界执行器写法**（在持久 REPL 里定义一次后复用）：

     ```js
     mainExec = async (code) => {
       wrapped = 'try { document.documentElement.dataset.__mainOut = String((function(){' + code + '})()); } catch(e) { document.documentElement.dataset.__mainOut = "CATCH:" + String(e && (e.stack || e)); }';
       return await tab.evaluate('var s = document.createElement("script"); s.textContent = ' + JSON.stringify(wrapped) + '; document.documentElement.appendChild(s); s.remove(); var out = document.documentElement.dataset.__mainOut || "NO_OUT"; delete document.documentElement.dataset.__mainOut; return out;');
     };
     ```
     通过往页面 `document.documentElement` 同步插入内联 `<script>` 在页面**主世界**执行，把 `(function(){ code })()` 的返回值（传 JSON 字符串）写进 `dataset.__mainOut` 带回；`code` 内可直接 `return ...`。**切勿把裸 `return` 放在 IIFE 外的经典 `<script>` 顶层**，会报 `Illegal return statement` 导致脚本整段不执行、返回 `NO_OUT`（本轮实测踩坑）。另外本环境 `await tab.click(索引)` 曾报 `kInvalidDomNodeId`，对 DOM 按钮用 `mainExec` 里 `btn.click()` 或 CDP `await tab.pressKey('KeyC')` 更稳；测 Web Audio 解锁必须用真实 CDP `pressKey`（`isTrusted=true`）或用户点击，程序化 `dispatchEvent` 不解锁浏览器音频。
4. **抓 Phaser 纯画布 PNG（960×540）**：在 `mainExec` 的**同一个同步 JS 任务**里先泵若干帧 `g.loop.step(t)`，紧接着执行 `var png = document.querySelector('canvas').toDataURL('image/png');`（WebGL 没开 `preserveDrawingBuffer`，隔任务取像素会拿到空白）。把 `png.slice(png.indexOf(',')+1)` 放进返回 JSON，在 Node 外层 `Buffer.from(b64,'base64')` 写盘再 `Read`。
5. **异步图片加载必须让出事件循环（本次关键踩坑）**：
   - 同步 `for` 循环泵 150 帧**不会触发 `Image.onload`**，loader 会一直停在 `status: 3`（LOADING）；如果此时你又去点「试玩」或切场景，就会踩中加载队列/时序问题（`preloadArt` 的 `queuedByGame` 去重已是兜底，但测试仍应模拟真实时间）。
   - 正确做法：外层 Node 写 `sleepNode = (ms) => new Promise(r => setTimeout(r, ms))`，把泵帧分成小批次，**批次之间 `await sleepNode(60~120)` 让浏览器处理图片 onload 与微任务**，最后确认场景 `sys.settings.status === 5`（RUNNING；常量参考：`LOADING=3`、`CREATING=4`、`RUNNING=5`、`PAUSED=6`、`SHUTDOWN=8`）、`!!s.world`、`textures.exists('art:hero')`。
   - 刚 `tab.goto()` 后先 `await sleepNode(400)` 等 Phaser 首次 boot 队列（微任务）跑完，**不要一进页面就在同一个同步任务里既泵帧又点 `#btn-play`**——否则会出现 `EditorScene` 尚未 create 就被 stop/start 的测试假现象。
   - 编辑器试玩自动化按钮：`document.getElementById('btn-play').click()`；主题下拉 `document.getElementById('f-theme')`（赋值后 `dispatchEvent(new Event('change'))`）。
   - 键盘输入模拟：页面主世界 `window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', bubbles: true }))`（keyup 同理，注意代码读取的是 `event.code`）。
6. **控制台报错检查**：`await tab.dev.logs({ levels: ['error'], limit: 20 })`。切关/连点测试要确认没有 `Texture key already in use`、资源 404（检查 `network` 或 `textures.exists` 数量）。
7. **鼠标双端占用 / UAC 经验**（来自本机环境）：用户同时操作 Windows 桌面或存在带自我保护弹窗的软件时，优先命令行/页面脚本验证，少抢鼠标 GUI 点击。

---

## 13. 踩坑与红线总清单（快速防回退）

1. **物理已是 physics-engine（Matter）**：不要改回旧 AABB `src/core/platformer.ts`；碰撞网格/单向平台在 `grid-physics.ts`，手感状态机在 `physics-player.ts`；`antiTunneling`（CCD）在 `grid-physics.ts` 中**有意关闭**（控制器每步主动写速度、顶墙贴边会被引擎整步 SAT 扫掠误判穿透回退 → 贴墙跳被钉死；已写注释，速度上限 12px/步 < 16px 格宽，60Hz 原生求解足够，勿随手打开）。
2. **仿真危险盒缩边口径**：尖刺下方 8px、岩浆下方 12px，勿改回整格判定（否则擦顶误判死）。
3. **移动平台**：不进刚体碰撞（防顶穿/偷人），载人只走 `LevelWorld.updateMovers`；仿真也不含移动平台，地图主线不可只押移动平台。
4. **`meta.theme` 只管视觉**：地图字符表、碰撞盒（角色 10×18）、`config.ts` 手感不因美术改动。
5. **烘焙按 `TileKind` 而非 ASCII 字符**：`=` 对应 `platform`（木板）而非 `bridge`，`-` 对应 `bridge`；`M`/`m` 对应 `moving`/`moving-v` 不烘焙。
6. **视差 `TileSprite`**：`zoom=2` 下用 `cam.worldView.x/y` 算 `tilePosition`，位置按 `origin*(1-1/zoom)` 修正，背景贴图尺寸精确 480×270，避免出现顶部卷绕暗带或横向拉伸。
7. **纹理预载并发**：走 `preloadArt`（内置 `WeakMap` 排队去重 + `loaderror` 回滚），不要在别的文件里再重复 `scene.load.image('art:world', ...)`。
8. **大地图性能**：关卡静态瓦片用 `bakeLevelTiles` 的 32×32 分块 RenderTexture，不要退回逐格建 Image/TileSprite；编辑器网格字符保留每帧最多 200 个 Text 的分帧对象池；粒子 emitter 常驻复用（`.explode()`），不逐事件新建销毁。
9. **UI 动画勿用 `opacity:0` 初始态靠 CSS 动画恢复**：在不跑 RAF 的环境/冻结页里会让面板永久不可见。
10. **地图四坑**：装饰高台与平台重叠卡头、E 上方高台导致飞过终点、C 对准缺口报无落脚、手改 grid 串行（§3.4）。
11. **Node ESM import `.ts` 显式扩展名**；生成器 Windows 动态 import 用 `pathToFileURL`；CLI `--seed` 没有 `-s` 别名。
12. **生成器红线**：普通坑 ≤6（6 格坑落点更低）、冲刺坑 ≤8 且助跑 ≥4 / 落点 ≥5、尖刺宽 ≤4 且前后各留 ≥2 格可站立面、同一行连续可站立面 ≤18、E 在倒数第 2 列且前留 2 格安全跑道；单向平台用 `=`（不用 `-`）；通过标准 = 内部物理 bot 实走 + `validateGrid` + 路线可达，不要求自带仿真 bot 零死亡。
13. **0.5px 亚像素贴地抖动**：出生点下方结构边缘偶发 `onGround` 闪 false，不影响走跳，属碰撞精度边缘现象，不要当 bug 改物理。
14. **密钥/仓库安全与 git**：保存文件名白名单不能放宽；本次所有代码与文档改动均未 commit/push，提交与推送前先由用户确认（尤其注意 `dist` 旧索引跟踪残留与 `art_src/` 大体量原图是否要入库——`art_src/` 目前几十 MB 原图与截图，若不想进仓库可加 `.gitignore` 或挑选入仓，用户未表态前保留在工作区即可）。
15. **P2 只准铺接口**：PRD 分期硬边界——星级/无限榜/皮肤/移动平台仿真适配本期不得写成完整业务 UI（`p2-contracts.ts` 只放类型契约）。
16. **设置与存档存储键与格式**：`pixel_parkour_settings_v1`（`keymap` 必须是 `Record<string,string>` 主键覆盖对象）和 `pixel_parkour_v1` 不改名、不改结构；`settings` 导入统一写 `.ts` 后缀（防 Vite dev HMR 双实例）。
17. **顿帧与音效边界**：顿帧只在 `LevelWorld` 层冻结推进时钟，不得加进 `Platformer` 物理步或 `simulate`；顿帧期间不得 `clearJust()` 吞键；音效/BGM 一律走 `Audio` 单例（禁止散写 new AudioContext），首次真实手势前不得创建 AudioContext。
18. **弹跳/加速带双绘制禁令**：`bakeLevelTiles` 对 `bounce` 与 `boost-*` 跳过不烘焙，它们由 `LevelWorld` 动态绘制；改静态烘焙时切勿两边同时画。

---

## 14. 待办 / 后续可选项（当前未完成事项）

- **本次视觉重做未提交 git**：工作区包含 `src/`、`public/assets/art/`、`art_src/`、`README.md` 与合并交接文档等改动（最新代码与 `dist` 构建一致）。需要上线到 GitHub Pages 时，先让用户确认是否提交 `art_src/` 源素材、是否清理 `dist` 索引残留，再 commit + push。
- **「移动平台压死玩家」设定门禁**：用户早期原话是「仅在移动平台穿模问题确认解决后才加」。当前单向化修复在游戏与试玩中未再见顶穿穿模，但用户尚未明确复验确认该门禁——**未经用户点头不要加压死判定**。
- **角色视频逐帧动画升级（可选）**：当前是 AI 多姿势序列帧 + 程序化补间（个别相邻跑姿切换有轻微闪烁感，已由统一色板与滞后量化压低）。若未来配置视频生成 API/CLI 与完整 ffmpeg（带 H.264 解码和 PNG 编码），可用 `video2dsprite` 生成真连续动作序列替换 `public/assets/art/hero-sheet.png`（保持 64×64、9 帧或同步改 `ensureHeroAnims` 与 `FOOT_ANCHOR`）。
- **P2 玩法实现（本期按 PRD 刻意只留接口，见 §15.3）**：星级评价与结算星级展示（`StarEvaluatorPort` / `starEval` 槽位已备）、无限模式成绩榜持久化（`InfinityLeaderboardPort` 已备）、金币消费与皮肤染色解锁（`SkinUnlockPort` / `tintHex`/`trailHex` 已备，可在现有 `playerSprite.setTint` 与残影色上实现）、移动平台纳入仿真（`MovingPlatformSimAdapter` 已备）。
- **其余扩展（未实现）**：编辑器界面中英切换（字典主 UI 已双语，编辑器 DOM 面板当前保持中文工具界面）、设置页更多手感滑块、生成器按 `theme` 差异化机关权重、双层平台带地形、bot 前瞻跳法采样增强。
- **CI 分支保护与线上写回**：若要求 PR 必须 CI 绿才能合入，到 GitHub Settings → Branches 开规则（代码层面 `ci.yml` 已就绪）；编辑器「写入项目」在 Pages 生产环境仍是 dev-only（若要线上写回需改 GitHub API PR 流程，目前不在范围内）。

---

## 15. 旧未完成版（`pixel-parkour-source.zip`）方向合并记录（2026-12-27 新增）

> 本章是用户发来 `C:\Users\Andrew\Downloads\pixel-parkour-source.zip`（原话：「这是我之前的另一版本（未做完），你看着合并。有些方向写在里面了」）后的完整合并档案。zip 原文件未改动；侦察时隔离解压于系统 Temp（未覆盖项目根）。

### 15.1 zip 定性与总取舍原则

- **zip 是什么**：米塔（Miaoda）在线模板壳（`package.json` name `miaoda-template-freestyle`），技术栈 **React 19 + TSX + Tailwind**，混有 three / rapier / mediapipe / supabase 等一大堆模板依赖；`dev`/`build` 脚本是 `echo 'Do not use this command...'`，`src/App.tsx` 只有 190 字节占位（渲染 `<div>Hello, welcome to the App!</div>`）。
- **真正有价值的部分**：
  1. `docs/prd.md`：明确的 P3 本期范围（手感打击感、美术道具动画、音频体系、中英 i18n、仓库纯静态）与 **P2 本期只做接口、不做完整功能** 的分期红线；
  2. `src/gameplay/` 下的纯 TS 模块：`p2-contracts.ts`、`i18n.ts` 字典、扩展版 `settings.ts`（语言/音量字段）、`map-format.ts`（`nameEn`/`hintEn`）、`config.ts` 里的 `FEEL` 与 `platformer.ts` 的 `PlatformerEvents` 思路；
  3. `src/levels/maps.ts`：7 张地图的英文 meta，以及我们此前**没有的第 8 关** `wall-citadel`（壁跃堡垒），正好满足 PRD「7 个以上内置关卡」验收目标。
- **明确未合并（保护现有工程与视觉成果）**：
  - React / Tailwind / Tailwind 配置 / `@vitejs/plugin-react` / `biome` / `.rules` / Miaoda 模板脚本与依赖；
  - zip 自带的 `.env`、`.env-en`（模板平台密钥环境文件，未读未拷）；
  - 旧自研 AABB `src/gameplay/platformer.ts`（不替换我们 Matter 版 `physics-player.ts`）；
  - PRD 中的「高饱和复古绿棕配色 + 无圆角粗边框 UI」与 CRT 扫描线开关：与刚交付验收的「暮色苔岩遗迹」低饱和苔岩 + 圆角暖金石板冲突，**画风保留暮色苔岩**；
  - zip 的主角素材（青头巾橙衣少年，与当前靛蓝兜帽金围巾主角不是同一角色，且 `manifest.json` 里跑动条/岩浆/检查点等因 `http_402` 配额不足根本没生成成功）与紫色传送门 `portal_goal.png`：均未采用；
  - zip 把设置存储键改成 `pixel_parkour_settings_v2`、存档键改成 `pixel_parkour_v2` 的做法：**我们保留 `v1` 键**以免用户已有键位与关卡存档丢失；zip 本地自定义地图库（`pixel_parkour_custom_maps_v1`）未合并（PRD 未要求，编辑器走现有三选一保存）；
  - zip 的 `PLAYER` 参数微调（`runAccel 2500` 等）未采用（我们硬约束保持 `2400` 等原值）；`CAMERA.lerp` 保持 `0.08`；06 关 `theme` 保持我们的 `forest`（不改成 zip 的 `sky`）。

### 15.2 P3 合并落地明细（音频、i18n、顿帧、道具动画、关卡）

1. **程序化音频体系 `src/core/audio.ts`（零外部音频文件，纯 Web Audio API 实时合成）**
   - **音效 SFX（13 种）**：`jump` / `airJump` / `wallJump` / `land`（重落地）/ `dash` / `superdash` / `bounce` / `boost` / `coin`（经典 B5→E6 双音）/ `checkpoint`（四音上行琶音）/ `death` / `win`（通关号角）/ `ui`（菜单按钮）。合成手段为方波/三角波/锯齿波扫频 + 包络 + 预生成 0.5s 白噪声 buffer 滤波；同类音效有最短重触发间隔（`MIN_SFX_INTERVAL_MS`）与并发声部上限（48）。
   - **音乐 BGM（4 轨 chiptune 循环器）**：`'menu'`（90 BPM，Am-F-C-G 柔和暮色旋律）、`'forest'`（124 BPM，明亮欢快）、`'cave'`（108 BPM，D 小调洞穴低音回响）、`'sky'`（130 BPM，F 大调明亮高空）。三角波低音 + 三角波主旋律 + 极小声方波分解和弦（0.028 音量点缀，防刺耳）。采用 **40ms `setInterval` 前瞻调度（提前 140ms 排音符）**，并带后台节流积压步丢弃保护。
   - **音频节点链**：`Oscillator/Noise → 各自包络 Gain → bgmGain / sfxGain → masterGain → ctx.destination`。`applySettings()` 读取 `Settings.data`：`masterGain = masterVolume`；`bgmGain = bgmEnabled ? bgmVolume * (ducked ? 0.4 : 1) : 0`；`sfxGain = sfxEnabled ? sfxVolume : 0`（均用 `setTargetAtTime` 平滑过渡防爆音）。
   - **自动播放策略与零警告设计**：`Audio.init()` 监听 `window` 的 `pointerdown`/`keydown`/`touchstart`（仅 `e.isTrusted` 置 `gestureSeen=true`）并订阅 `Settings`；**首次真实手势前绝不 new AudioContext**（`gestureSeen=false` 时 `unlock()` 直接返回 false，`wantedTrack` 先记下音乐意图），因此初始加载 0 条 Chrome autoplay 警告；`AudioContext` 挂 `statechange` 监听 + `resume().then` 双保险，状态切到 `running` 后立即自动启动 `wantedTrack` 的循环器。UI 显式点击控件里调用 `Audio.unlock(true)`。
   - **降级边界（PRD 硬要求）**：所有公开方法内部 `try/catch`，无 `window`（Node 仿真/CLI）或无 `AudioContext` 时全部静默 no-op；开关关闭即对应总线静音且不推进 BGM 调度器，**音频失败绝不阻断玩法**。
   - **接入位置**：
     - `LevelWorld`：动作事件（`consumeActionEvents`）、`checkHazards`（bounce/boost）、`checkCoins`（coin）、`checkCheckpoints`、`kill()`（death）、`win()`（win）触发 SFX。因放在共享 `LevelWorld` 内，**正式游戏与编辑器试玩音效与打击感完全一致**。
     - `GameScene`：`create`/`startLevel` 播本关 theme BGM，`togglePause`/`resumeGame` 调 `Audio.duckBgm`（暂停压到 40% 音量），`onWorldWin` 压低音乐突出胜利号角。
     - `PlayScene`（编辑器试玩）：`create` 播当前 theme BGM，`shutdown` 事件停 BGM；`editor-main.ts` 的 `goPlay` 调 `Audio.init(); Audio.unlock(true)`，`backToEditor` 调 `Audio.stopBgm()`。
     - `main.ts`：`showMenu()` 播 `'menu'` BGM 并恢复非压低音量；所有 `UI.btn` 按钮点击先 `Audio.unlock(true)` 并播 `'ui'` 音效。

2. **中 / 英 i18n（`src/core/i18n.ts`）与 UI 本地化**
   - 字典主体沿用 zip 的 `TRANSLATIONS`（保留用户上一版英文文案风格），针对当前工程修正了 4 处口径：
     - 副标题改为 `暮色苔岩遗迹 · DUSK MOSS RUINS`（不写 8-BIT / CRT）；
     - 跳跃默认无二段跳，键位说明写 `跳跃`/`Jump`（不写 `跳跃 / 二段跳`）；
     - 无限模式四档起始难度文案对齐真实代码 `0.2 / 0.5 / 0.75 / 1.0`（zip 字典误写 0.15/0.30/0.55/0.80），按钮文案直接用真实档位名（轻松/普通/困难/极限 ↔ CASUAL/NORMAL/HARD/EXTREME）；
     - 增加了 `prettyKey`（`ui.ts` 内导出，把 `KeyC` 显示为 `C`、`ArrowLeft` 显示为 `←`）等当前 UI 需要的键与模板函数。
   - API：`t(key)`（直接读当前 `Settings.data.locale`）、`tFor(locale, key)`（缺 key 回退中文，未知 key 回退字符串本身）、`getLocale()`、`levelName(lv)` / `levelHint(lv)`（英文优先 `nameEn`/`hintEn`、缺省回退中文 `name`/`hint`）、`infinityLabel(roundNum, diff)`、`infinityRoundWinTitle`、`infinityContinueLabel`、`infinityRunSummary`、`keyConflictMessage(code, actionLabel)`、`formatTimeMs(ms)`。
   - `LevelMeta` 增加 `nameEn?: string`、`hintEn?: string`（另导出 `LevelTheme` 别名）；`parseLevel` 靠 `...data.meta` 自动把两字段带进 `ParsedLevel`，`LevelRegistry` 无需改动。01～07 的 `nameEn`/`hintEn` 直接从 zip `maps.ts` 提取写入，`grid` 一个字符未动。
   - `ui.ts`：标题、副标题、键位说明表（动态读取当前 `KEYMAP` 显示改绑后的键）、5 按钮、选关卡（含英文关卡名/提示与 `levelLocked` 锁定文案）、无限选单、设置（语言行、BGM/SFX 开关、3 个音量滑条、键位与辅助开关）、HUD 三个角标 `title` 提示、暂停、通关结算（含无限累计行）全部走 `t(...)`。
   - **就地刷新与重绑细节**：
     - `ui.ts` 用模块级 `activePanel` 记录当前打开的是哪个面板（settings 面板连同其 `back` 回调一起记），`UI.refreshLocale()` 重绘对应面板；
     - `main.ts` 里 `Settings.subscribe` **只在 `locale` 真正变化时**调用 `UI.refreshLocale()`（踩坑修复：原先任何设置变更都重绘面板，会导致拖动音量 `<input type=range>` 滑条时 DOM 被换掉、拖动中断）；
     - 设置面板的 `makeToggle` / `makeSlider` 原地改自己的 class 与百分比文本，无需整体重绘；
     - 键位重绑 `beginRebind` 用 `window.addEventListener('keydown', handler, true)`（捕获阶段，`e.preventDefault(); e.stopPropagation()` 防误触游戏键），并用模块级 `rebindCleanup` 保证重复点击或切语言重绘时旧监听被正确移除，不泄漏悬挂闭包；重绑冲突提示同样双语（`keyConflictMessage`）。
   - `main.ts`：HUD 关卡名通过 `hudLabelGetter` 保存当前来源（普通关 `levelName(LevelRegistry.get(index))` / 无限 `infinityLabel(...)`），语言变更或重开时重算，所以**暂停进设置切语言、返回游戏后 HUD 标题立即变成新语言**（实测 `第一关：起步` ↔ `Stage 1: Forest Dawn`）。
   - **编辑器界面未做中英切换**（PRD §6 第 4 条口径只要求主菜单、设置与关卡内可见文案；编辑器保持中文工具界面，避免无收益地大面积改动编辑器静态 DOM）。

3. **顿帧（hitstop）与动作事件反馈**
   - `config.ts` 新增 `FEEL` 常量（`PLAYER` 与 `CAMERA` 一个数值都没动）：
     `hitstopDash: 0.03`、`hitstopSuperdash: 0.045`、`hitstopBounce: 0.025`、`hitstopDeath: 0.08`、`hitstopAirJump: 0.018`、`hitstopWallJump: 0.018`、`hitstopHeavyLand: 0.02`、`heavyLandImpactVy: 290`、`shakeSuperdash: 0.0035`、`shakeBounce: 0.0022`、`shakeDurationMs: 95`。
   - `LevelWorld` 字段 `hitstopT`：
     - `update(dt)` 在 `playing` 态先检查 `if (this.hitstopT > 0)`：扣减 `hitstopT` 后**直接 return**，跳过 `this.elapsed += dt`、`updateMovers(dt)`、`player.step` 与所有碰撞判定，并且**不调用 `ctl.clearJust()`**——顿帧期间按下的跳跃/冲刺会保留到顿帧结束第一帧执行（Celeste 式手感，绝不吞键）；
     - 死亡态 `dead` 时也是先扣 `hitstopT` 再扣 `deadTimer`，让死亡顿帧期间碎片粒子与死亡音先出效果再计时复活；
     - 顿帧触发源：冲刺（`dash`）、超级冲刺、弹跳板、二段跳、蹬墙跳、重落地（`landImpactVy >= 290`）和死亡；普通吃金币与起跳**不加顿帧**（避免打断跑跳节奏）。
     - **不污染仿真**：顿帧只存在于 `LevelWorld`（渲染/场景层），`simulate.ts` 直接驱动 `Platformer.step` 不经过 `LevelWorld`，且 `physics-player.ts` 的 `PLAYER` 数值完全没变——`check:physics` 跳跃高仍为 **45.50px**、冲刺峰值仍为 **420**。
   - 动作音效与挤压拉伸由 `LevelWorld.consumeActionEvents()` 消费 `player.events` 统一触发（二段跳额外有脚下星芒环、超级冲刺有尘土团 + 轻震屏）。

4. **机关道具像素动态表现（`LevelWorld`）**
   - **弹跳板 `bounce`**：移出静态烘焙，`buildEntities` 中按 `(x*TILE, (y+1)*TILE)`、origin `(0,1)` 建动态 Image（底部锚死在格子底边，缩放不悬空，静止像素位置与旧静态帧完全一致）。踩压触发时该格 pad 的 `animT=0.26`、`cdT=0.12`，在 `updateVisualOnly` 里用阻尼弹簧公式 `k = exp(-6.5*e)*cos(30*e)` 做 `sy = 1 - 0.42*k`、`sx = 1 + (1-sy)*0.8` 体积守恒回弹；触发瞬间同时播 bounce 音效、顿帧、浅色碎片粒子与轻震屏。
   - **加速带 `boost-right` / `boost-left`**：移出静态烘焙，建动态 Image（呼吸亮度 `0.9±0.1`），每格叠加 2 颗 `'px'` 纹理暖白小光点沿 `dir` 方向以 18px/s 循环流动（ADD 混合 + 正弦透明度包络，限制在格内 ±6px）；玩家踩上时 `b.vx` 判定完全照旧，只在格子冷却 `cdT=0.22s` 到点时播 boost 音效与金色闪光粒子（防止站在加速带上音效连刷）。
   - **传送门**：保留苔岩拱门与呼吸暖金辉光，新增门体微脉动（alpha `0.9±0.1`）与每 0.24s 从门内飘出的星芒粒子（视野 300px 内才发射，省粒子开销）。
   - 以上位置与 `levelArt.ts` 的 `bakeLevelTiles` 约定绑定：**静态烘焙里 `bounce`/`boost` 分支为 `break`（不画 `frame`）**。若未来修改 `levelArt.ts` 恢复了静态绘制，务必同步删除 `LevelWorld.buildEntities` 的动态 Image，否则会看到两张叠图。

### 15.3 P2 契约（仅接口，刻意未实现完整功能）

- `src/core/p2-contracts.ts` 由 zip 同名文件**原样移植**（纯 TypeScript 类型/interface，零运行时依赖），包含：
  1. 星级评价：`StarTier`（`0|1|2|3`）、`StarCriteria`（`targetMs` / `requiredCoins` / `requireNoDeath`）、`LevelStarEvaluation`（`stars` / `speedClear` / `allCoins` / `noDeath`）、`StarEvaluatorPort.evaluate(...)`；
  2. 无限模式成绩持久化：`InfinityRunRecord`（`runId` / `clearedRounds` / `maxDifficulty` / `totalCoins` / `totalDeaths` / `totalMs` / `finishedAt`）、`InfinityLeaderboardPort`（`saveRun` / `listBestRuns(limit?)` / `clearRuns`）；
  3. 皮肤/角色解锁：`PlayerSkinDefinition`（含 `costCoins` / `tintHex` / `trailHex`）、`SkinWalletState`、`SkinUnlockPort`（`unlockSkin` 返回 `{ ok, reason?: 'insufficient_coins' | 'already_unlocked' }` 联合类型）；
  4. 移动平台仿真扩展位：`MovingPlatformSimConfig`（`phaseStepSec` / `allowWaitOnPlatform`）、`MovingPlatformSimAdapter.samplePositionAt(origin, range, speed, timeSec)`（注释已注明返回**相对 origin 的偏移**，与当前 `LevelWorld.updateMovers` 的 `off = Math.sin(m.t*m.speed)*m.range` 一致）。
- `src/core/save-data.ts` 的 `LevelSave` 增加可选字段 `starEval?: LevelStarEvaluation` 作为存档槽位。存储键仍是 `'pixel_parkour_v1'`，原有 `unlocked` / `levels` / `fullscreen` 字段与 `recordLevel` 逻辑全部不变。
- **分期红线**：PRD §5 与 §6.5 明确要求 P2「已预留接口与数据结构，且本期未实现完整功能」。因此本期**没有**写星级计算函数、星级 UI、皮肤商店或无限排行榜读写实现——后续做 P2 时再写适配器实现这些 Port，不要误以为漏做了。

### 15.4 第 8 关合入（`src/levels/maps/08-wall-citadel.ts`）

- 来源：zip `src/levels/maps.ts` 中的第 8 张图 `wall-citadel`，由 Python 正则直接从 zip 提取原数组生成文件（避免手工抄写 68 列字符串出错），meta：
  - `id: 'wall-citadel'`、`name: '第八关：壁跃堡垒'`、`nameEn: 'Stage 8: Wall-Jump Citadel'`
  - `hint: '贴墙滑行 + 蹬墙跳攀登高墙，下冲触地触发超级冲刺'`、`hintEn: 'Wall-slide & wall-jump up shafts; down-dash for superdash'`
  - `theme: 'cave'`。
- 尺寸 **18 行 × 68 列**，金币 6 枚；先在隔离测试脚本中用当前工程的 `validateGrid` 与 `simulateGrid` 实测通过，再写入 `src/levels/maps/08-wall-citadel.ts`，随后 `npm run check:maps` 确认 **01～08 全部结构通过且 bot 全部 `reached=true, deaths=0`**。
- 关卡加载仍走 `registry.ts` 的 `import.meta.glob('./maps/*.ts')`，未引入 zip 的 `BUILTIN_LEVELS` 单文件内联注册机制；编辑器「载入现有」与「自动生成建议下一个编号」自然延伸到 09。
- `?level=8` 深链（1-based）已验证可直达本关。

### 15.5 存储键与数据结构变更汇总（防丢档核查表）

| localStorage 键 | 是否改键名 | 本次变更 |
| --- | --- | --- |
| `pixel_parkour_settings_v1` | **不变** | 旧字段 `keymap`（`Record<string,string>`）、`doubleJump`、`doubleDash` 原样读取；新增 `locale`/`bgmEnabled`/`sfxEnabled`/`masterVolume`/`bgmVolume`/`sfxVolume` 缺省值回填，旧用户设置无损升级 |
| `pixel_parkour_v1`（游戏存档） | **不变** | 原字段不动；`LevelSave` 多一个可选 `starEval?`（旧数据没这字段也能正常读） |
| `pixel_parkour_v2` / `pixel_parkour_settings_v2` / `pixel_parkour_custom_maps_v1` | **未采用**（zip 的键名） | 本项目不存在，避免重复存储 |

### 15.6 本次合并文件清单

- **新增（4 个）**：`src/core/audio.ts`、`src/core/i18n.ts`、`src/core/p2-contracts.ts`、`src/levels/maps/08-wall-citadel.ts`。
- **修改源码（13 个）**：
  - `src/core/settings.ts`（扩字段 + `subscribe` + 保留 `keymap` 对象语义 + Node 安全）；
  - `src/core/save-data.ts`（`starEval?` 槽位 + import type）；
  - `src/core/map-format.ts`（`nameEn?`/`hintEn?`/`LevelTheme`）；
  - `src/core/config.ts`（新增 `FEEL`）；
  - `src/core/physics-player.ts`（`PlatformerEvents` + `this.events` 聚合累加）；
  - `src/render/levelArt.ts`（静态烘焙跳过 `bounce`/`boost-*`）；
  - `src/scenes/LevelWorld.ts`（顿帧、动作事件 SFX/特效、弹跳板/加速带动态精灵、传送门星芒）；
  - `src/scenes/GameScene.ts`（主题 BGM、暂停压低/恢复、通关压低）；
  - `src/editor/play-scene.ts`（试玩 BGM 与退出停音乐）、`src/editor/editor-main.ts`（试玩前音频解锁与返回停音乐）；
  - `src/ui/ui.ts`（整体接入 i18n、语言行、音量滑条、就地刷新、`prettyKey`、`activePanel` 跟踪）；
  - `src/main.ts`（菜单 BGM、`hudLabelGetter` 本地化、仅 locale 变化重绘、`__parkour` 挂 `Audio`/`Settings`）；
  - `src/style.css`（`.lang-btns`/`.lang-btn`/`.slider-wrap`/`.px-range`/`.vol-val` 暮色苔岩配色样式）。
- **文档**：`README.md`（关卡数、设置项、音频、i18n、P2 契约、目录结构与视觉章节同步）、本交接文档（新增 §15 并同步 §0/§1/§8/§10/§12/§13/§14）。
- 本次改动同样**未 git commit / 未 git push**（提交推送前先问用户；`dist` 旧索引残留仍未动）。

### 15.7 验证结果（Node 回归 + 实机浏览器）

1. **`npm run check` 全绿（exit 0）**：8/8 地图结构通过、simulate 8/8 `reached=true, deaths=0`；`check:physics` 落地/跳跃高 45.50px/单向平台/冲刺峰值 420 全过；`check:gen` 五档难度各 20/20 全过；`tsc && vite build` 成功。
2. **Node 单元冒烟**：`settings` 在 Node 无 `localStorage` 下返回默认对象且不抛错；`setMasterVolume(1.5)` 限幅到 1、`setBgmVolume(-2)` 限幅到 0；`locale` 切 `en` 后 `t('appTitle')` 为 `PIXEL PARKOUR`、`levelName`/`infinityLabel` 正确切换；`keymap` 为普通对象非数组。
3. **实机验收（干净 dev server 端口 5174，测试后已关闭临时服务器与测试 tab）**：
   - **音频**：首次真实手势前 `Audio.debugState()` 显示 `created:false, state:"none"`、控制台 **0 error / 0 warn**；CDP 真实按键解锁后自动创建并进入 `state:"running"`，菜单轨 `bgmTrack:"menu", bgmScheduling:true, activeVoices>0`，进第 8 关自动切 `bgmTrack:"cave"`；
   - **SFX/BGM 门控**：SFX 关闭期间调 `Audio.sfx('coin')` 的 `totalSfxPlayed` 增量为 0（确实静音拦截），开启后正常发声；BGM 关闭后 `bgmGain` 衰减趋近 0 且 `bgmScheduling:false`（定时器停止，不空转排音符），重开后调度器恢复、`bgmGain` 回到 0.5；主音量滑条拖到 0.25 时 `masterGain` 变为 0.25 且标签显示 `25%`，滑条 DOM 节点引用 `document.body.contains(range)` 保持 `true`（未被重绘替换）；
   - **中英文**：英文 `locale` 写入 localStorage，刷新后标题仍是 `PIXEL PARKOUR`；英文选关 8 张卡片显示 `Stage 1: Forest Dawn` ～ `Stage 8: Wall-Jump Citadel`；游戏中切语言 HUD 标题实时中英切换；
   - **第 8 关与机关**：`?level=8` 进入 `theme:"cave"`，按冲刺（合成键盘事件）后 `hitstopT === 0.03`（命中 `FEEL.hitstopDash`），冲刺 + 跳跃共触发 2 次 SFX；第 4 关把角色放到弹跳板上方落下，触发弹跳初速度（`vy < -400`）且弹跳板 `scaleY` 最低压到 **0.664** 并弹簧恢复；编辑器 `editor.html` 点「试玩」进入试玩正常。
   - **验收截图**（本地路径，未上传公网）：
     - `art_src/verify/merge-level-select-en.png`（英文选关 8 卡片）；
     - `art_src/verify/merge-level8-cave.png`（第 8 关苔窟实机画面 + 英文 HUD）。

### 15.8 本轮新增踩坑教训（重要，后续别重复踩）

1. **Vite dev HMR 的 `?t=` 时间戳 + 混合扩展名导入会造成「单例模块双实例」**：修改 `settings.ts` 触发 HMR 后，新模块图里 `main.ts` 引的 `settings.ts?t=<ts>` 与 `audio.ts` 引的无时间戳 `./settings.ts` 可能解析成两份模块对象，出现「UI 改了 `S.data.sfxEnabled=false`，但音频引擎里的 `Settings.data.sfxEnabled` 还是 `true`」的诡异现象。本次已把所有 `settings` 导入统一为显式 `.ts` 后缀；**改过核心单例模块后做浏览器验收，优先新开 tab 硬刷或重起 dev server**，不要在热更新叠加了多轮的旧页面上断定逻辑写错。
2. **给 `tab.click(索引)` 失败的环境准备备选方案**：`mainExec` 主世界脚本注入里的 `<script>` 是经典脚本，裸写顶层 `return` 会抛 `Illegal return statement`（整段不执行且只返回 `NO_OUT`）。统一用 `(function(){ ... })()` 包裹代码并把结果赋给 `dataset.__mainOut`。
3. **经典 AudioContext 自动播放警告源头**：只要在用户手势前 `new AudioContext()` 或 `ctx.resume()`，Chrome 就会打 `warn` 日志（哪怕随后 suspend）。用 `gestureSeen` 标志在首次真实手势前完全不创建 AudioContext，才能同时做到「零控制台警告」与「手势后 BGM 立即自动响起」。

---

## 16. 背景三层视差强化与全局 Celeste 菜单快捷键（2026-12-27 追加）

> 用户本轮原话：「背景有层次吗？会随人物移动而变化吗？下一关加快捷键c。全局沿用celeste的策略，c确认，x取消。」以下均已落盘、通过 `npm run check` 并完成浏览器实机验证。

### 16.1 背景层次与随人物移动的视差规则

- 实现在 `src/render/levelArt.ts` 的 `ParallaxBackdrop`（`GameScene` 与编辑器试玩 `PlayScene` 共用）。`scrollFactor(0,0)` 固定屏幕覆盖尺寸（沿用原有 `x0 = ox*(1-1/z)`、`w = cam.width/z` 公式），只改 `tilePosition` 偏移。
- 三层图像视差（从后到前）：
  - `far`（depth -200）：`art:bg-far-{theme}`，X 系数 **0.10**、Y 系数 **0.04**，另加 1.5px/s 自主漂移；
  - `mid`（depth -190）：`art:bg-mid-{theme}`（RGBA 剪影，alpha 通道实测 0～255），X 系数 **0.38**、Y 系数 **0.18**；alpha 从原先偏淡的 0.28/0.42/0.5 调整为 **sky 0.34 / cave 0.56 / forest 0.62**；
  - `mist`（depth -188，**本次新增**）：`ensureMistTexture` 用离屏 canvas 画 256×64 径向渐变椭圆雾团（在 -256/0/+256 三份绘制保证水平无缝），放在 `mid` 之上做大气透视，`setDisplaySize(w, h*0.75)` 覆盖屏幕中下 25%～100% 区域，X 系数 **0.20**、Y 系数 **0.08**，另加 4px/s 漂雾；主题色 `MIST_TINT`（forest `0xb8d4c2` / cave `0x7cc8be` / sky `0xffe8da`）与低透明度（0.10～0.15）。
- 背景图像之上还有世界空间环境粒子（孢子/萤光 `fxMote`、岩浆火星、传送门星芒，跟随镜头视口发射）与前景瓦片/角色层，整体纵深 5 层。
- **与镜头死区的关系（用户问起时的准确口径）**：视差偏移 = `cam.worldView × 系数`（+ 自主漂移项）。角色在相机死区内小步移动时，相机 `worldView` 不变，背景也只在原地缓慢漂雾；角色移动越出死区或落到更高/更低平台带动相机滚动时，远/中/雾三层按 0.10 / 0.38 / 0.20 的不同速度移动（中景比远景快约 3.8 倍）。第 1 关地图高 16 格 = 256px < 视口世界高 270px，相机纵向被边界锁死，所以第 1 关看不到纵向视差，第 3 关（26 格高 416px）等竖向关卡能看到。
- `ParallaxBackdrop.debugState()` 返回 `{ factors, camWorldView, far:{x,y}, mid:{x,y}, mist:{x,y} }` 供调试。`destroy()` 会销毁 far/mid/mist 三个 TileSprite。

### 16.2 全局 Celeste 菜单键盘规则实现细节

- 全部集中在 `src/ui/ui.ts`：
  - `MENU_ITEM_SELECTOR = '.px-btn, .level-card:not(.dim), .key-bind, .switch, .lang-btn, .px-range'`：只收集可见可选项，**锁定关卡卡片（`.dim`）自动跳过**。
  - `UI.btn(label, onClick, cls='', role?)` 新增第 4 参数写入 `data-menu-role`：标题「开始游戏」=`primary`、各面板「返回」=`back`、暂停「继续」=`resume`、结算「下一关/继续无限」=`next`、结算「选关」=`back`。
  - 键盘焦点用模块级 `kbIndex` + `.kb-focus` CSS 金框高亮（`style.css` 中 `.px-btn.kb-focus` / `.level-card.kb-focus` / `.px-range.kb-focus` 等暮色苔岩配色样式，非浏览器默认蓝框）。鼠标 `pointerover` 悬停会同步 `kbIndex`，避免鼠标指 A 键盘按 B。
  - `setupPanelFocus()` 在每个面板渲染完调用：**同类型面板重绘（如切语言）保留 `kbIndex`**，跨面板切换按角色重置默认焦点（win→`next`、pause→`resume`、title→`primary`、select→首张已解锁卡）。
  - `onMenuKeyDown` 注册在 `window` **捕获阶段**（`addEventListener('keydown', ..., true)`）：
    - 只在 `activePanel` 非空且 `overlay.classList.contains('active')` 时生效；`rebindCleanup` 非空（键位重绑监听中）或按住 Ctrl/Meta/Alt 时直接放行。
    - 只拦截 `KeyC`/`Enter`（确认）、`KeyX`/`Escape`（取消）、方向键与 `WASD`；命中后 `e.preventDefault(); e.stopPropagation()`，Phaser `KeyboardPlugin`（bubble 阶段）完全收不到，避免按 Esc 关设置时又触发 `GameScene` 的 `togglePause`。
    - 忽略 `e.repeat` 的非导航键（长按 C 不会连跳多关）；面板打开后 60ms 内忽略 C/X（防切换瞬间连击）；方向键支持重复长按连续移动。
    - 移动规则：上下在普通面板线性循环，在 `.level-card` 上网格内按 `offsetTop` 同列跨行；左右在 `.px-range` 上以 0.05 步进改 `value` 并派发 `input` + `change` 事件（滑条与音量数字实时更新），其余位置同前后移动。
    - `isC` 点击 `items[kbIndex]`（即触发正常按钮 click 处理，含 `Audio.unlock(true)` 和 ui 音效）。
    - `doMenuCancel()`（`X` / `Esc`）：`pause` 面板点击 `role="resume"` 直接恢复游戏；其余面板点击 `role="back"`（settings 走自身 `back` 闭包，所以暂停→设置按 X 回暂停；win 面板 `role="back"` 是「选关」，所以结算按 X 去选关；title 没有 `role="back"`，按 X 无操作）。
  - 菜单文案 i18n 新增 key：`menuHintCeleste`（标题与暂停底部提示行 `.menu-hint`）、`ctrlMenuSelect`/`ctrlMenuConfirm`/`ctrlMenuCancel`（预留）、`winHintNext`/`winHintNextInfinity`/`winHintLast`（结算页底部快捷键说明）。
- `src/scenes/GameScene.ts` 输入防污染修复：
  - `keydown` 先判断 `if (this.state !== 'playing') return;`（菜单/暂停/结算态不向 `world.ctl` 写键，也不触发 R 重开）；`keyup` 始终同步给 `world.ctl.handleUp` 防按键卡死。
  - `startLevel()` 与 `resumeGame()` 里补 `this.world.ctl.clearJust()`。
- **顺手修掉一个真实存量 UI bug**：原 `showTitle`/`showLevelSelect`/`showInfinitySelect`/`showSettings` 只 `UI.clearOverlay()` 不补 `overlay.active`，而 `main.ts` 的 `showMenu()`（返回菜单 `go-menu`）调用的是 `UI.showTitle()`，此前一旦 `launchLevel` 调过 `UI.hideOverlay()` 移除 `active` 类，返回主菜单就会出现 `#overlay` 无 `.active`（`pointer-events: none`）→ **鼠标点不动菜单、菜单快捷键也不响应**。本次在四个面板方法里都补上了 `UI.showOverlay()`，`go-menu` 回归菜单后 `overlayActive` 保持 `true`。

### 16.3 本轮验证数据与测试环境注意（`npm run check` + 实机）

1. `npm run check` 全绿（exit 0）：8/8 地图结构与 bot 0 死亡、物理 45.50px/420、生成器 100/100、`tsc && vite build` 成功。最终干净页面 `tab.dev.logs({levels:['error']})` 返回 **`[]`**。
2. 视差实测：
   - 固定相机位移 `camDelta.x = 320`：far ΔX = 32.22（ratio **0.101**）、mid ΔX = 121.6（ratio **0.38**）、mist ΔX = 64.58（ratio **0.20** + 漂移）；
   - 纵向 `far` Y 比例 **0.04**、`mid` Y 比例 **0.18**、`mist` Y 比例 **0.08** 全部精确命中；角色从高处落下镜头跟随时 `farY` 与 `midY` 同步按系数改变；
   - 平地人物奔跑带动镜头位移 84px 时：mid 偏移 32.3px（ratio **0.385**）、far 偏移 10.8px（含自主漂移）。
   - 验收截图：`art_src/verify/parallax-forest-layers.png`、`parallax-sky-layers.png`、`menu-cx-win-hint.png`。
3. C/X 实测全通过（使用 CDP 可信按键）：标题默认焦点「开始游戏」→ 方向键移到设置按 `c` 进设置 → 按 `x` 回标题 → 按 `c` 开局成功（`state: playing`、`hudHidden: false`）；暂停按 `x` 恢复且 `pressedX: false`、`justPressed: []`（零残留冲刺）；暂停→设置按 `x` 回 `pause` 且游戏保持 `paused`；结算默认焦点 `下一关` 按 `c` 直达下一关（第 6 关结算按 C 进入第 7 关）、按 `x` 去选关后方向选卡按 `c` 进入所选关；英文提示 `Menu: ↑↓ Select · C Confirm · X Back` / `Shortcuts: C Next level · X Level select` 正常；滑条键盘 ArrowRight 调节 0.75→0.80；重绑态按 `x` 只弹「已被冲刺占用」冲突提示不退出设置，恢复默认键位正常。
4. **本机内置浏览器（`bib`）自动化三个大坑（后续验收必读）**：
   - **`tab.pressKey` 的键名参数不接受 `'KeyC'`**（报 `actor_kTypeKeyDownSuppressed, msg: Unsupported key`），要传小写字符 `'c'`/`'x'`（方向键用 `'ArrowDown'`/`'ArrowRight'`，Esc 用 `'Escape'`），这样 CDP 发出的 DOM 事件 `e.code` 才是 `KeyC`/`KeyX`。
   - **`tab.evaluate` 默认在隔离世界执行**，读不到页面主世界的 `window.__parkour`（返回 undefined）；读 `window.__parkour` 必须用 `mainExec`（注入内联 `<script>` 并写 `dataset.__mainOut`，外层 IIFE 包裹）执行，且 REPL 外层禁 `const`/`let`/`var`（用直接赋值）。
   - **内置浏览器标签页可能被系统合成器判为后台/遮挡，导致原生 `requestAnimationFrame` 永远不回调**（本轮实测 `rafN: 0` 而 `setInterval` 正常），Phaser 主循环 `loop.frame` 卡在 0、所有 `scene.scene.restart()` 排进 `sm._queue` 永不消费（症状是「按 C 后 HUD 文本没更新、场景状态没切」）。**纯测试环境解法**：读取 `l = game.loop`，`cb = l.raf.callback; l.raf.stop(); l.raf.start(cb, true, 16)`（Phaser 原生支持 `forceSetTimeOut=true` 模式），立刻恢复 60fps 帧循环与 restart 队列处理。副作用是 `UI.flashDeath` 里嵌套的原生 `requestAnimationFrame` 也不触发导致 `#flash.on` 白屏闪层不消失——拍截图前手动 `document.getElementById('flash').classList.remove('on')` 即可（真实用户浏览器 RAF 正常，不存在这个问题）。此外注意别在测试中途点鼠标后用 `go-menu` 直接测焦点：鼠标停在哪个按钮上 `pointerover` 就会把焦点同步过去。

---

## 17. P0–P2 实现记录与长期规划（2026-12-27）

> 本节是本轮「地图生成器 / 检查器重做」的实现档案，同时承担后续 Roadmap。
> 维护规则：改 `tiles.ts` / `physics-env.ts` / `capabilities.ts` / `route-graph.ts` / `generator.ts` /
> `validate.ts` / `simulate.ts` 时，必须同步更新本节状态与指标。

### 17.1 本轮要解决的问题与结论

| 原始问题 | 根因 | 本轮处理 |
| --- | --- | --- |
| 难度 1.0 还是很简单的 | 坑宽/尖刺随难度只做均匀随机，无硬指标 | 冲刺坑 7–9 格进入主线 + 难度门禁（高差/冲刺坑/平段） |
| 检查器老是误判 | 各处各写 `'#'/'='` 白名单，尖刺按整格算 | `tiles.ts` 统一语义；危险命中盒按真实下方 8/12px；单向平台上的尖刺合法 |
| 几乎都是平地 | 平台带只在 9–13 行随机，台阶预算小 | 32 行地图 + 爬升块 + 峡谷下坠，0.7+ 高差 ≥8、0.9+ ≥10 |
| 结尾全是连续金币和平路 | 收尾段直接铺到最右 | 终局挑战（冲刺双坑/尖刺走廊）+ 固定 6 格安全区，安全区不放金币/尖刺 |
| 单图太小 | 默认 80×18 | 默认 **240×32**（编辑器/CLI 同步，上限 400） |
| 无法确认“哪些路真的能走” | 只有 bot 成败信息 | 编辑器路线可达集叠加层（绿/蓝/红）+ 统计面板 |

### 17.2 新增与改造的模块

| 文件 | 作用 |
| --- | --- |
| `src/core/tiles.ts` | 瓦片语义契约：`isSolid/isOneWay/isStaticSupport/isFooting/isHazard`、`hazardHitbox`、`feetDeathRect`、`exitTriggerRect`、`standBodyRect`、`isStandableTile` |
| `src/core/physics-env.ts` | 全局物理环境 `PhysicsEnv`（重力 X/Y、风 X/Y、空气阻力、时间倍率）、`normalizeEnv`、`isDefaultEnv`、`envHash` |
| `src/core/capabilities.ts` | 真实物理轨迹库：空世界采样跳跃/走落/弹跳 × 可变跳高 × 空中冲刺时机，按 `envHash` 缓存 |
| `src/core/route-graph.ts` | 路线可达图：可站立格为节点、Fan 落点为边、S 前向 BFS / E 反向 BFS，`viable = reachable ∩ canExit` |
| `src/core/validate.ts` | 三态校验 `errors / warnings / ok`（`issues` 保留兼容），改用 tiles 语义 |
| `src/core/simulate.ts` | 接入 `PhysicsEnv`；bot 增加延迟冲刺（起跳后 0/12/24 帧） |
| `src/core/generator.ts` | P2 重写：240×32、run/gap/dashGap/step/chasm/islands 组合、终局区、难度门禁、硬币抛物线 |
| `scripts/check-routes.mjs` | 路线夹具（12 条断言），已并入 `npm run check` |
| `scripts/stress-gen.mjs` | P2 压测：五档 × 20 张、宽 240，断言生成/路线/门禁/结尾安全区 |
| `src/editor/*` + `editor.html` | 路线叠加层、路线统计、物理环境面板、warnings 展示、生成宽度默认 240 |

### 17.3 路线集技术方案（为什么不是解析近似）

1. **真实物理采样**：用与游戏同一份 `Platformer` + `physics-engine`，在**空世界**里采样脚底中心逐帧轨迹。
   - 必须在空世界采样：铺地板会让轨迹在起跳面被“落地”截断，跨坑边全丢。
   - 起跳前手动设 `onGround=true / vx`，否则空世界第一帧不会判地面。
   - 采样维度：hold `[1,4,8,16,28,36]` 帧 × 冲刺延迟 `[-1,0,8,16,24]` 帧 × 起跳速度 `{0, 210}` × 方向镜像。
2. **逐格平移 + 网格查询**：把 Fan 平移到每个可站立格，逐帧查危险格（死）、实心格（撞墙/顶头）、
   下降穿越支撑顶面（落脚）。落点容差 `LAND_TOL = 4px` —— 这是 48px（3 格）台阶能“擦住”平台边缘的原因，
   与真实 Matter 的最小穿透轴解算一致；4 格（64px）仍不可达，夹具据此断言。
3. **双向 BFS**：节点是瓦片，边走一步或 Fan 落点；S 前向得 `reachable`，E 反向得 `canExit`。
4. **语义红线**：`viable` 只表示“本算法确认能站住且能到 E”；找不到只能报“未覆盖”，
   **不得写成“绝对不可通关”**。空中扫过的区域不进 viable。

### 17.4 难度模型与门禁（当前实测）

| 难度 | 普通坑宽 | 冲刺坑 | 高差（均值） | 最长平段 | 门禁 |
| --- | --- | --- | --- | --- | --- |
| 0.10 | 2 | 无 | 6.0 | 24 | — |
| 0.30 | 3 | 无 | 8.9 | 24 | — |
| 0.50 | 4 | 无 | 10.3 | 24 | — |
| 0.70 | 5 | 无 | 11.4 | 24 | 高差 ≥8 |
| 0.75–0.89 | 5–6 | 7–8 | ≥10 | ≤24 | 至少 1 个冲刺坑 |
| 0.90–1.00 | 6 | 7–9 | 13.3（5.5 个） | 20 | 高差 ≥10、冲刺坑 ≥2、平段 ≤24 |

压测结果（`npm run check:gen`，宽 240，每档 20 张）：生成 100/100、路线 100/100、门禁失败 0、结尾污染 0。
1.0 抽样种子 42 / 1000 / 7：bot 零死亡、`routeOk=true`、推进 x≈3801（宽 240 = 3840px）。

### 17.5 物理环境（全局关卡参数）

`PhysicsEnv` 六个字段：`gravityX`、`gravityY`（默认 1600）、`windX`、`windY`、`airDrag`（1/s）、`timeScale`。

- `GridPhysics`：`gravityY` 交给 `createWorld({ gravityPx })`；`gravityX` 直接写 `engine.gravity.x = gravityX / 1000`。
- `Platformer`：空中施加风加速度与 `exp(-airDrag·dt)` 阻尼；终端速度/贴墙下滑按 `gravityY` 计算；冲刺帧恢复 `gravityY`。
- `LevelData.physics?: Partial<PhysicsEnv>`；`parseLevel` 用 `normalizeEnv` 规范化；`LevelWorld` 把它传给 `GridPhysics` 与 `Platformer`。
- 编辑器面板可改，非默认时保存会写出 `physics: {...}`；「恢复默认」回到旧手感。
- 默认值必须严格等价旧手感，`check:physics` 的 45.5px 跳高/420 冲刺是回归闸门。

### 17.6 已知限制（不得当成“不可通关”证据）

- **移动平台**：路线图把 `M/m` 按 `sin(t·1.6)` 的 8 个相位（吸附 16px 网格）标成可站立位置，并用“乘坐边”把同一平台的各相位位置串起来，`needsTiming=true`。近似点：忽略“落地瞬间平台相位是否匹配”（乐观，可能多画边），含移动平台的路线仍需人工实机确认；`simulate.ts` 仍不含移动平台碰撞。
- **加速带 `>` `<`**：已建模。加速带格额外启用 336px/s（`maxRunSpeed × boostMult`）高速 Fan，方向必须与 `>`/`<` 一致；夹具对照：11 格坑无带不可过、有带可过。
- **弹跳板 `B`**：轨迹库里已有弹跳 Fan，但生成器不把弹跳链放进主线；手画图可能漏边。
- **bot**：固定步长决策 + 死区规避，存在“人类能过、bot 过不了”的情况；bot 失败只作信息。
- **自动修复**：只做“补支撑 / 补单向平台小岛 / 挖空 E 上方”三类最小改动，不挪尖刺、不修垂直断层，也修不了移动平台计时依赖；每条建议都是单独应用后复算 validate + route 的结果，多条建议一起改仍需人工复算。
- **路线 Worker**：编辑器优先用 module worker 算路线，浏览器不支持或加载失败时自动回退主线程同步计算；结果按 `rows + envHash` 缓存最近 4 份。
- **浏览器实机**：路线叠加层与物理面板尚未做自动化截图验收（本机 Vite dev 可跑，但未在真实浏览器点验手感）。

### 17.7 Roadmap

**P3（已完成，见 §17.8）**
1. [x] 移动平台纳入路线图：8 相位扫掠位置 + 乘坐边，`needsTiming` 标记。
2. [x] 低天花板走廊：平台上方 3 行铺顶（净空 2 行），两端各留 ≥2 格开口，走廊只放贴地金币。
3. [x] 加速带语义：336px/s 高速 Fan + 方向匹配，并修复超额速度被夹回 210 的问题。
4. [ ] 弹跳板状态转换（落地→弹起）仍未进路线图。
5. [ ] 移动平台严格计时（时间扩展图 `(tile, phase)`）留待 P4。

**P4（已完成，见 §17.9）**
1. [x] Web Worker / 增量计算：路线计算移入 module worker，按 `rows + envHash` 缓存，失败回退同步。
2. [x] 自动修复：对校验 warnings / 未覆盖终点给出最小改动建议（补支撑、补岛、挖空），逐条复算。
3. [x] 代表路线：`mainRoute()` 用 BFS 父指针还原 S→E 最短瓦片序列，编辑器黄色高亮并显示步数。
4. [x] CI 指标：高差/冲刺坑/平段/路线覆盖率写入 `check:metrics` 与 CI，低于基线即失败。

### 17.8 P3 实现记录（2026-12-27）

| 项 | 实现 | 验证 |
| --- | --- | --- |
| 移动平台 | 每个 `M/m` 按摆幅 32px、8 相位吸附 16px 网格生成扫掠位置（`dynFoot`/`dynStand`），同平台各相位位置加双向“乘坐边” | `check:routes`：拆掉平台时 10 格深坑不可过；有垂直平台可上到右侧高台 |
| 低天花板走廊 | 0.45+ 以 18% 概率给 ≥12 格平台段铺 3 行高的顶，净空 2 行、两端开口 ≥2 格，走廊只放贴地金币；`maxFlat` 统计排除天花板行 | `check:gen` 100/100；1.0 图 bot 仍零死亡 |
| 加速带 | 新增 336px/s 高速 Fan；路线图仅在方向一致的 `>`/`<` 格启用 | 夹具：11 格坑无带不可过、有带可过 |
| 动量修复 | `Platformer` 水平加速上限改为 `max(210, |vx|)`，不再把加速带/冲刺残留动量夹回 210 | `check:physics` 满跑速仍 210；8 张内置图 bot 全零死亡 |

> 动量修复只改“超额速度不被吸回”，不影响 0→210 的加速曲线；要削弱加速带请调 `PLAYER.boostMult`，不要恢复夹断。

### 17.9 P4 实现记录（2026-12-27）

| 项 | 实现 | 验证 |
| --- | --- | --- |
| CI 指标 | 新增 `src/core/metrics.ts`：`measureMap(rows, env)` 输出高差（代表路线行跨度）/冲刺坑（代表路线中跨 ≥7 格且中途站不住的次数）/最长平段/路线覆盖率（`viableTiles / standTiles`）；`scripts/metrics.mjs` 跑 8 张内置图 + 五档难度各 10 张固定种子 | `check:metrics` 全绿：内置图覆盖率 ≥86%（下限 75%）；1.0 平均高差 12.9、平均冲刺坑 3.3、最长平段 20、覆盖率 99.5%；已接入 `npm run check` 与 CI 硬性步骤 |
| 自动修复 | 新增 `src/core/autofix.ts`：`suggestFixes(rows, env)` 输出 `support`（悬空 `^ ~ B C` 下方补支撑）/`platform`（E 下方补 `=`、宽坑中点补岛）/`carve`（挖空 E 上方实心）；每条候选单独应用后复算 validate + route，拒绝新增 error，且必须 warning 减少 / 终点变为可达 / 可行格增加 | `check:autofix` 14 条断言全绿：悬空尖刺、终点悬空 3 格、13 格宽坑、E 被实心挡住四类均可一键修复；批量建议零新增 error |
| 代表路线 | `route-graph` 前向 BFS 记录 `parent` 与首个到达的终点 `target`，导出 `mainRoute(result)` 还原最短瓦片序列；编辑器黄线 + 圆点高亮，面板显示“代表路线 N 格” | `check:routes` 新增 4 条断言：起点贴 S、终点贴 E、所有点都在 viable 内、跨坑步长 ≤12 |
| 路线 Worker | 新增 `src/editor/route-worker.ts`（`new Worker(new URL(...), { type: 'module' })`）；`editor-main` 按 `rows + envHash` 缓存最近 4 份结果，worker 异常时自动回退同步计算 | `tsc --noEmit` 通过；`vite build` 产出独立 `route-worker-*.js` chunk；Node 夹具不受影响 |

### 17.10 生成器多样性修复（2026-12-27）

**反馈**：自动生成“一直是那几个场景，一点其他东西都没有”。

**根因（两条叠加）**

1. **窄图退化**：终局区宽度写死 `FINALE_W = 56`。无限模式用 `width: 80`，终局区占 70%，填充区被 `remaining < 18` 直接跳过 → 每张图只剩“开场跑段 + 2~3 段爬升 + 一条长跑道”，种子不同也几乎一样。
2. **瓦片单一**：生成器只写 `#`、`^`、`o`、`C`，从来不用 `=` / `B` / `>` / `<` / `M` / `m`，所以结构再变也只有“实心台 + 坑 + 尖刺”。

**改动**

| 项 | 实现 |
| --- | --- |
| 终局区宽度自适应 | `finaleWidthOf(width) = min(56, max(24, round(width×0.28)))`；240 宽仍为 56（保持既有基线），80 宽缩到 24 |
| 地形基调 | 每张图抽 `climb / descent / wave`，改变台阶上下方向概率与峡谷概率；起始行在 19~24 随机 |
| 单向浮岛 | 浮岛链改为 `=` 表面并允许 ±1 行漂移；窄图出现概率 ×2 |
| 高空机关岛 | 段上方 5~6 行放 3~5 格 `=` 小岛 + 中间 `B` 弹跳板 + 金币（不占主线） |
| 加速带 | 段尾 2 格 `>`，只放在后接 ≤6 格普通坑的位置，避免把 bot 送进深坑 |
| 移动平台 | 普通坑上方 4 行放 `M/m` 装饰 + 金币，作为可选路线 |
| 窄图难度门禁 | 高差阈值按 `min(1, width/160)` 缩放；冲刺坑硬性要求只在 `width ≥ 140` 生效；窄图爬升段数上限 2 |
| 编辑器主题 | 生成面板默认“随机主题”，每次生成在 forest/cave/sky 中抽取 |

**验证**

- `check:gen` 仍 100/100 生成与路线通过，1.0 平均高差 13.6、冲刺坑 5.6、最长平段 20。
- `check:metrics` 新增“生成多样性（宽 80）”5 条断言：12/12 结构通过且路线可达、12 张互不重复、最少可行格 ≥45、至少出现 3 类新增机关（实测 `=`/`B`/`>`/`M·m` 全出现）、高差集合有差异。
- 宽 48/80/120/240 × 难度 0.7/0.8/0.9/1.0 的 6 种子抽样均 100% 生成成功；宽 80 高难度 bot 零死亡（种子 201/202/203）。
- 240 宽样本中 `=`/`B`/`>` 出现率约 90~100%，`M/m` 约 55~85%。

### 17.11 路线面板与“代表路线”修复（2026-12-27）

**反馈**：生成图出现“平台上的路走不了”“下面放岩浆上面的路也没了”“最短路径是怎么回事”。

**根因**

1. **生成器允许返回路线未覆盖的图**：`generateMap` 在没有种子通过路线检查时，会把 `best`（只过了结构/理论/门禁）返回，编辑器于是出现“绿 0 格｜可达 34 格”。典型成因是冲刺坑前助跑段只有 4~6 格，路线图判定跳不过去。
2. **绿色是全局 viable**：`viable = 可达 ∩ 能到 E`。任意一处断开，全图绿格同时归零，看起来像“岩浆把上面平台的路也删了”，实际只是 E 不可达导致反向可达全灭。
3. **代表路线画法误导**：旧实现用 BFS 求“瓦片步数最少”，会优先用一次长跳跳过整段平台；编辑器再把瓦片中心用直线相连，看起来就是黄线穿墙、穿尖刺、无视角落，像一条假的“最短路径”。

**改动**

| 项 | 实现 |
| --- | --- |
| 生成保证 | `generateMap` 重试 24 个种子，**只接受路线可达的图**；全部失败返回 `null`（编辑器提示生成失败，无限模式降难度兜底），不再把断路图交给玩家 |
| 冲刺坑助跑 | `theoreticalCheck` 新增“冲刺坑前助跑段 ≥8 格”；终局双冲刺中间岛从 5 格加宽到 9 格（第二段冲刺的助跑道） |
| 平段门禁 | 拆分 `pushLongRun`（≤18 切段，避免并入安全区后 maxFlat >24）与 `pushDashRun`（≤24 切段，保证冲刺坑前 ≥8 格助跑） |
| 代表路线 | 前向搜索改为带权 Dijkstra：走一步 1 分，跳跃/下落 `4 + |dx| + max(0,dy)`；输出新增 `parentKind`（0 走 / 1 跳） |
| 编辑器画法 | 黄线：实线＝走，虚线＝跳/落；面板明确“蓝格＝S 能到的范围，绿格要求全程到 E，蓝格停下的地方就是断点” |

**验证**

- `check:routes` 新增断言：平地代表路线 38 格全程走、0 次跳跃（旧实现会 5 格长跳）。
- `check:gen` 100/100；`check:metrics` 五档全过（0.5 高差下限按新基线调至 9，1.0 冲刺坑按代表路线口径调至 1.8）。
- 宽度 48/80/120/240 × 难度 0.1~1.0 各 10 种子：全部 10/10 生成且 `routeOk=true`；240 与 80 宽 1.0 的种子 42/1000/202 bot 均零死亡。

### 17.12 无限模式难度/自动衔接与终局缩短（2026-12-27）

**反馈**：无限模式太简单、太单调，算法还得调；每张地图结尾都有一段平地，太拖沓，要求到地图边缘自动进入下一关并去掉确认。

**改动**

| 项 | 实现 |
| --- | --- |
| 终局缩短 | `SAFE_W` 6→2；`E` 固定在倒数第 2 列，终点触发框贴边缘；冲刺终局落地段压到 5~6 格，尖刺走廊落地 4 格 + 2 格安全区 |
| 无限难度曲线 | 每关 `+0.08`（约第 9 关到 1.0），宽度 `min(200, 80 + round*10)`，不再每关都是 80 宽短图 |
| 后期强度 | 新增 `GenOptions.intensity`（0~1）；round≥8 起 `(round-8)/12` 递增：尖刺/冲刺坑概率、峡谷概率提高，`runway` 最短 2 格、金币/检查点更稀 |
| 自动衔接 | `game:win` 不再弹结算确认：无限模式 650ms 后 `round++` 自动下一关；普通关卡自动下一关，仅最后一关保留结算面板；`clearAutoNext()` 在重开/回菜单/切关时清定时器，防串关 |
| 交接同步 | §5.2/§5.3/§7/§12 已按当前代码重写；本节为最新交接记录 |

**验证**

- `npm run check` 全绿：8/8 地图、物理、路线夹具、指标、自动修复、生成 100/100、构建成功。
- `check:gen` 五档平均高差 5.5/9.3/10.9/12.2/14.4，最长平段 15/18/18/18/24，1.0 冲刺坑 5.0。
- 80/160/200/240 宽 × 难度 0.5~1.0 × intensity 0~1 抽样：6/6 生成、`routeOk=true`、bot 零死亡。
- 未做浏览器实机验收（容器无 chromium）；自动衔接逻辑靠类型检查 + 构建验证，需实机确认 650ms 手感。

### 17.13 垂直度、虚空死亡与移动平台抖动（2026-12-27）

**反馈**：自动生成还是太单调，几乎只有水平、垂直很少，连续空地多；岩浆不用铺满地面，掉虚空就该死；站移动平台上会抖。

**根因与改动**

| 问题 | 根因 | 改动 |
| --- | --- | --- |
| 移动平台抖动 | `updateMovers` 在 `player.step` **之前**把玩家吸附到平台顶/横移，物理步进又施加一次重力与碰撞；垂直平台没有记录 `dy`，下行时误判脱离 | `Mover` 增加 `dy/riding`；物理步进前只判定乘坐，步进后再应用 `(dx, top)`：脚底精确贴顶、`vy=0`、`onGround=true`；起跳立即解除。逻辑抽到纯函数 `src/core/mover-ride.ts`，新增 `check:movers` 夹具 |
| 满地岩浆 | `newGrid` 整行铺 `~` + 两层基岩，玩家永远掉不进虚空 | 生成图底部改为空；只在 30%~67% 坑下方放 2~4 格局部岩浆池。`LevelWorld`/`simulate` 原有“掉出底部即死”直接生效 |
| 垂直少、平地多 | 布局是一条左→右平台带，`profile` 只改台阶方向；段宽 8~12、`maxFlat` 门禁 24 | 每图至少 1 个**垂直塔/竖井**（3~5 层 2~4 格短平台，贴边升降 2 行）；正常段宽压到 4~8；终局落地 5~6 格；`maxFlat` 门禁 18；高差门禁 0.7+/0.75+/0.9+ 提到 11/13/15（窄图按宽度缩放） |
| 代表路线跳过垂直段 | 跳跃代价太低，倾向一次长跳跨过整段台阶 | `jumpCost = 6 + 2|dx| + max(0,dy)`，代表路线优先走 + 小跳；`metrics` 新增 `verticalSteps` 并纳入指标门禁（0.1~0.5 ≥8，0.7 ≥6，1.0 ≥8） |

**验证**

- `npm run check` 全绿：`check:movers` 横/竖 240 帧 0 掉乘、脚底误差 0；`check:routes` 平地 38 格全走 0 跳；`check:gen` 五档 20/20、门禁 0 失败、结尾污染 0；`check:metrics` 全过。
- 生成基线：平均高差 15.7/17.2/16.5/15.0/17.1，垂直步 12.3/12.4/11.5/9.2/11.4，最长平段 ≤18。
- 生成+仿真抽检（80/160/240 宽、0.5/1.0）：全部 `routeOk=true`、bot 零死亡；240 宽单次生成约 0.5~0.6s。
- 已知限制：无 chromium，移动平台实际手感（尤其横向平台把玩家推墙）仍需你本地实机确认；若仍有抖动，下一步在 `applyMoverCarry` 里加实体碰撞夹取。

---

## 附录 A：历史演进与关键提交时间线（存档备查）

- **2026-10-06～07（交接1～4 与首次合并版）**：
  - 交付地图编辑器（15 瓦片、拖拽连画、撤销、实时校验、仿真、三选一保存、`vite.config.ts` dev 保存端点）与 `src/core/validate.ts` / `simulate.ts` 共享核心；
  - 并行交付生成器核心化、压力回归 `scripts/stress-gen.mjs`、`settings.ts`（键位重绑 + 二段跳/二段冲刺开关，默认关）、Celeste 键位与 8 向充能冲刺 / 超级冲刺；
  - 新增 04/05/06 三张地图（加上后续 07 共 7 张）及做图踩坑规范（高台净空、E 上方留空、C 对准平台段）；修复白屏问题（`static.yml` 从上传 `.` 改为上传 `dist`）；AI 做图技能 `parkour-map-maker`。
  - **2026-10-07 合并收尾三项修复**（附录 A 原始记录）：
    - ② 仿真误报：危险盒缩边对齐、尖刺前扫描与 6px 决策死区拒绝、45px 提前起跳、80px 出口步行优先、`wantRescue` 收紧为下方 40px 内有危险才冲刺救场、`Platformer.clearJumpBuffer()`、`randIntBias`；
    - ③ 编辑器大图卡死：字符 Text 每帧最多 200 个分帧建池 + 瓦片色块批量 fillStyle；
    - ④ 移动平台穿模：`isSolid`/`oneWayTop` 去 mover 单向化 + 载人条件收紧（`wasCarried || (!onGround && vy>60 && centerOver)`）+ `Mover.carrying` 标志。
- **2026-10 下旬～12-18（PR #2 + physics-engine v1.0.0，git 提交 `2bec08f`）**：
  - PR #2 `refactor/game-optimizations`：抽取 `src/scenes/LevelWorld.ts`，把碰撞网格、机关、移动平台、死亡/通关集中到共享世界类，`GameScene` 与 `PlayScene` 变薄壳；引入 `PLAYER.bounceVy/boostMult` 统一常量、HUD 节流、防御性修复、favicon、`.gitignore`（加入 `dist/`）、Pages 先 build 再上传产物、串起 `npm run check`（含 `check:physics`）；
  - `00a6dcb v1.0.0 更换物理引擎`：接入 `physics-engine/`（Matter.js，关 `antiTunneling`）、`src/core/grid-physics.ts`、`src/core/physics-player.ts`、抽出旧引擎到 `aabb-engine/`（与旧版 4000 步随机输入 body/state/facing 零差异），新增 `scripts/check-physics.mjs`；`simulate.ts` 的 lookahead 改为 `snapshot()/restore()`。当时合并后 7 张图 bot 全部 0 死亡通关。

## 附录 B：物理引擎包速查

| 路径 | 说明 |
| --- | --- |
| `physics-engine/` | 新引擎本体（`physics-engine.mjs`/`.js` UMD、README、`package.json`），根目录含项目补的 `physics-engine.d.mts` 类型声明 |
| `src/core/grid-physics.ts` | `#` 实心格贪心矩形合并静态刚体；`=` 单向平台每行一段刚体，用 collisionFilter 每步按玩家位置/下穿状态开关；`antiTunneling: false` |
| `src/core/physics-player.ts` | 手感状态机（加速/土狼/缓冲/可变跳高/墙滑/蹬墙/8 向冲刺/超级冲刺），固定 60Hz 累加器，每步 set 速度/位置 → `world.step()` → contacts 法线读状态 |
| `aabb-engine/`、`src/core/platformer.ts` | 旧自研 AABB 引擎的独立包与源码对照（UMD+ESM+类型+README，零运行依赖），游戏不引用 |

## 附录 C：本次（2026-12-26～27）视觉重做交付与验证记录摘要

- **改动文件**（相对 git HEAD 的工作区现状）：
  - 新建：`src/render/levelArt.ts`；`public/assets/art/`（hero-sheet、world-atlas 两文件、6 张背景）；`art_src/`（美术源图、中间像素产物、可复现脚本、`verify/` 验收截图）；`.forge/doctor.json`（技能能力检查记录）。
  - 修改：`src/scenes/LevelWorld.ts`（在原共享物理/机关逻辑上替换视觉层，加 `LevelWorldOptions` 第 3 参、`updateVisualOnly`、粒子/残影/灯柱/传送门视觉，不改 `step` 手感）、`src/scenes/GameScene.ts`（`preload` + 烘焙/视差/相机接入 + 去重死亡粒子与 shake）、`src/scenes/BootScene.ts`（预载与 `#14222c` 底色）、`src/editor/play-scene.ts`（同样接入视觉层与 `theme` init）、`src/editor/editor-main.ts`（`goPlay` 传 theme + 工具色板）、`src/editor/editor-scene.ts` / `editor.css` / `tile-painter.ts`（暮色色板）、`src/style.css`（全量换肤）、`src/ui/ui.ts`（主题色条与徽章色）、`index.html`（favicon）、`src/core/map-format.ts`（`theme` 注释）、`src/main.ts`（`backgroundColor: '#14222c'`）、`src/levels/maps/01~06.ts`（只加 `theme` 字段）、`README.md`（视觉与动画章节 + 修正移动平台仿真口径）。
- **验证方式**：`npm run check` 全绿（见 §12.1）；浏览器用 §12.3 的 `mainExec` + 分批让出泵帧在正式游戏深链/切关与编辑器页分别验收：森林首屏（`01-title-world.png`）、跳跃（`anim-jump.png`）、冲刺低身与残影（`anim-dash.png`）、天空（`theme-sky.png`）、洞穴（`theme-cave.png`）、死亡星芒碎片（`theme-death.png`）、传送门（`portal-close.png`）、选关 UI（`level-select-ui.png`）、编辑器试玩（`editor-play.png`，`PlayScene.status=5`、`world.theme='cave'`、`playerSprite.texture.key='art:hero'`）。修复 `preloadArt` 排队去重后，编辑器初始网格（`EditorScene.status=5`、`children=40`）→ 选 `cave` → 点试玩全流程控制台 `tab.dev.logs({levels:['error']})` 为空数组（0 条 `Texture key already in use`）。


---

## 附录 D：锁死黄昏剧情战役、Forge 素材扩充与灯志小铺（2026-12-27）

### D.1 故事线创作与评审过程留档
- 按需求共完成 **7 轮**故事创作与独立子代理盲评（每轮 3 名互不继承记忆、互不可见的新子代理；下发文本只放中性文件名 `storyline-review-input.md`，不含任何版本标识；评审记录与版本号只存工作区内部 `review-log.md`）。前 7 轮综合总分：78/58/73 → 76/81/82 → 80/80/80 → 83/87/78 → 85/87/78 → 86/86/81 → 77/57/62。
- 第 7 轮结束后用户指示「这轮结束就进入下一环节」，故在第 7 轮收束故事迭代进入制作。定稿前把第 7 轮指出的硬伤一次性修进唯一真源：E1「第一次回燧的话」+ 火种点 C 实装、E7 远程位置/取图主语统一、E6 命债正面认账与多耗 2 夜油的「正路当夜直达 vs 绕路多两夜」算术基准、E8 风动铜管自动送母图（不依赖中途停步）、E9 补入藜的公灯谈判条件、高潮改由标准轨分段棘爪防坠 + 燧压杆分担、字幕伪代码真类方法与唯一 `startNext()` 入口、钱包守恒与皮肤只改残影。定稿统一由 `art_src/story/story-content.cjs` 同源生成 `src/core/story-data.ts` 与 `docs/storyline.md`。

### D.2 agent-sprite-forge 安装与素材扩充
- 本地 `agent-sprite-forge` 五个平级技能（`codeart2d`、`generate2dsprite`、`generate2dmap`、`generate2dmedia`、`video2dsprite`）已完整复制安装到 WorkBuddy 用户技能目录 `C:\Users\Andrew\.workbuddy\skills\`（平级目录结构保证脚本间 `../generate2dmedia/...` 相对调用成立）。因未配置外部绘图 API Key 且不消耗宿主 ImageGen 额度，图像生成采用官方本地像素管线（`codeart2d` PixelSpec → `render_pixelspec.py` → `pixel_qa.py --strict`）。
- 诊断命令（使用带 numpy/Pillow/scipy 的 Python）：
  ```bash
  "C:/Users/Andrew/AppData/Local/Doubao/User Data/sandbox_runtime/bases/443d029cf52a32ab98529bf54f395ce1/python/python.exe"     "C:/Users/Andrew/.workbuddy/skills/generate2dmedia/scripts/forge_doctor.py" --host-tools image_gen,image_edit
  ```
  实测 `skills.present = all 5 skills`、`skills.vendored OK`、Python 3.13 + numpy 2.5.5 + Pillow 13.0.0 + scipy 1.18.1 全 OK、0 FAIL（仅缺可选 API Key / ffmpeg / resvg 的非阻断 WARN/MISSING）。注意 forge 原子发布约定：`render_pixelspec.py` 不覆盖已存在 `--output-dir`，重跑脚本会自动使用 `art_src/forge-out/run-N/` 新目录。
- 素材脚本：`python art_src/scripts/build_story_sprites.py` → 输出三张横向 32×32 精灵表到 `public/assets/art/`（原 `hero-sheet.png` 与 `world-atlas.png` 完全不动）：
  - `story-icons.png`（16 帧，512×32）：肖像徽章、火种结、铜哨纸、刻刀、封蜡信、阀位图、回声铜芯、苔籽、日晷环、3 摆件、星徽；
  - `story-props.png`（12 帧，384×32）：常亮驿灯、刻刀石龛、铁柜、风动图柜、排压铜盘（帧 4）、蒸汽阀表、暖铜管、三铃架、断桥碑、铜链铁闸、外环传动杆（帧 10）、主杆撑爪座（帧 11）；
  - `frost-husk.png`（6 帧，192×32）：蛰伏 idle-a/idle-b（帧 0/1）、蓄力/前扑（帧 2/3）、裂解/碎散（帧 4/5）——为后续战斗预留完整状态帧，当前用于关卡休眠冰壳残像与灯志动态图鉴。
  - 预载在 `src/render/levelArt.ts` 的 `preloadArt`（键 `art:story-icons` / `art:story-props` / `art:frost-husk`）；DOM 灯志与商店直接用 CSS `background-size` 2 倍整数缩放展示（`image-rendering: pixelated`）。

### D.3 代码架构与数据契约
- **剧情数据**：`src/core/story-data.ts` 按 `meta.id` 提供 `story/storyEn/winStory/winStoryEn/echoes[2]`、`relicTriggers`、`furnaceTriggers`、`props`、`huskDecor`、`stars`（不改 `LevelMeta`/`LevelData`；无限模式与编辑器图不挂载）。重生成顺序：先 `node art_src/story/build_maps.mjs`（重建网格并实测三重门禁+割集）再 `node art_src/story/build_story_data.cjs`（生成 TS 数据与 Markdown 文档）。
- **字幕状态机**：`src/ui/story-bar.ts` 的 `StoryBar`（字段全带 `this`，两态 `uiState: 'idle'|'show'` + `timer` + `queue: number[]`）。C 索引由 `LevelWorld` 内 `orderedCheckpoints` 固定按 `tileX` 升序、同 `tileX` 按 `tileY` 降序绑定为 0/1，首次激活边沿回调入队。统一 `startNext()` 内完成 `runShown` 去重与 `Save.addEchoToJournal()`（防抖落盘）。开局 `storyShown=true`，关字幕开局再打开绝不补 S；死亡只停当前项保留队列；到 E `onWin()` 把本关 0/1 都写入 `journalEchoIds` 并立即 `Save.persist()`。
  - **固定 46px 槽**：`index.html` 将页面改为 `#app`（纵向 flex 100dvh）→ `#stage`（flex:1 min-height:0，含 `#game-container`、`#hud`、`#overlay`、`#flash`）+ `#story-bar`（flex 0 0 46px）。空闲时横条保留暗色槽而不 `display:none`，所以字幕出现/消失永不改变 Phaser `Scale.FIT` 的画布尺寸（杜绝跳跃途中画面跳动）。`UI.syncHudToCanvas()` 改为对齐 `#stage` 坐标系；`Settings.storySubtitles` 控制开关。
- **关卡内触发与场景演出**：`GameScene` 构造 `LevelWorld` 时仅在主线传 `campaign: true` 及 `onCoinCollected`、`onCheckpointActivated` 钩子（`play-scene.ts` 编辑器不传，完全无影响）。关键物与排压铜盘放在岩顶封到第 0 行的封闭走廊里，按玩家 `cx` 进入触发 x 区间判定（宽 64px 远大于单帧位移），触发后星芒/蒸汽与铜盘暖光持久保留，死亡不丢。触 E 不再 650ms 静默跳关（普通剧情关全部弹 `UI.showWin` 显示 E 故事；无限模式保留 650ms 自动续关并显示「雾外灯号」toast）。第 12 关触 E 额外播三声铃音效与暖金晨光渐变，结算面板同页列出 E12 与两段后记，无锁输入长动画。
- **存档与商店**：`save-data.ts` 新增 `walletCoins`、`collectedCoinIds`、`purchasedIds`、`equippedSkinId`、`journalEchoIds`、`campaignTag`。加载时执行一次 `dusk-moss-story` 迁移（清旧试验图 `levels` 记录、`unlocked=0`、写标志）与钱包守恒重算 `max(0, 有效币数 - 已购价总和)`；金币键 `levelId@tx,ty` 与真实内置地图币格比对校验，无限模式不入钱包；`Save.persistDebounced()`（150ms）避免跑酷途中同步写 localStorage 卡顿，`beforeunload` 自动 flush。皮肤装备实时改 `LevelWorld` 残影与冲刺星火色（`trailHexNum`），面具/披风/围巾不变；星级用 `evaluateStars()` 输出 `LevelStarEvaluation` 并入 `Save.level(id).starEval`（历史最佳 OR 合并），选关与结算显示「疾风/拾穗/不折」纯荣誉章。
- **灯志与图鉴**：`UI.showJournal(back, tab)` 两个页签（关卡回声 / 信物与图鉴），已通关显示 E 全文，C 仅查 `journalEchoIds`。图鉴 7 条词条按 `Save.data.unlocked >= unlockIndex` 开放；霜偶词条带可切换「蛰伏/扑击/碎裂」的动态像素帧预览，定时器统一在 `UI.clearOverlay()` 清理无泄漏。全部面板遵循 Celeste 键盘规则（C 确认、X 返回 `role='back'`），无 `opacity:0` 起始隐藏。

### D.4 门禁与实机验证
- `package.json` 新增 `check:story`（`scripts/check-story.mjs`）并串入 `npm run check`。最后一次完整 `npm run check` 退出码 0（含 tsc 与 vite build）。
- 真实无头 Chrome 端到端冒烟脚本 `art_src/verify/browser_smoke.mjs`（自起 Vite dev 与独立临时 profile 的 Chrome，通过 CDP 驱动）：14/14 断言通过、零未捕获异常；截图存于 `art_src/verify/shots/`（01-title-menu、02-journal-codex、03-shop、04-level1-s-bar、05-level1-c-echo、06-level1-win-story、07-level9-furnaces、08-level12-ending）。
