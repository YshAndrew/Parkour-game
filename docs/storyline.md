# 像素跑酷：暮色苔岩遗迹 —— 完整故事线与实装设定

> 本文档与 `src/core/story-data.ts`、`src/levels/maps/*.ts` 同源生成（生成脚本见 `art_src/story/build_story_data.cjs` 与 `build_maps.mjs`）。所有引号内的 S / C / E / hint 实装文案均已在代码中逐条落地。

## 一、故事内核

**一句话故事**：太阳被锁死在落山前最后一刻的第三年，苔灯集的灯油只够再烧七夜。戴浅色面具的年轻跑者燧沿着十二段门径驿路跑过苔林、冷窟与云海，去把锁在日晷环里的师父带回来——最后他明白，要救师父，不是闯进去替他死，也不是把他硬拖出来，而是把冻裂的旁管接通，让三个岗位上的人一起伸手。

**主题命题**：以爱为名的「替你决定」，有时会活成一座牢笼。真正的守护不是把同伴锁进安全区，也不是替对方走完他的路，而是在他想停下来的时候肯在底下等一等，在需要一起用力的时候不松手。守灯人的老话：**「灯亮着，就不算输。」**

叙事口吻：克制、短句、白描，多让人物自己开口，少旁白评判。

## 二、世界设定

### 1. 暮垣与三大区域
石墙是低饱和青灰砖石（16×16 瓦片），顶面生苔绿，灯火与门拱是暖金黄铜色。
- **暮色苔林与石拱长堤（`forest`）**：山腰苔林与古石拱高架桥，远处一线暖金地平线。聚居点 **苔灯集** 建在林中大石拱站内，靠祖传「母灯」取暖引燃灯炉。
- **冷苔窟（`cave`）**：地底蓝灰钟乳拱廊、冷青色微光孢子（`0x8fe6cc`），漏热处汇成暗红岩浆（`~`）。废弃三十年的 **灯器铸坊** 有并排三座高炉；几十年间灯匠后人在外围加装了 **辅助旁管（`bypass pipe`）**，内闸原厂老图上没画这些后加的管子。
- **云海浮空遗迹（`sky`）**：浮岛、断拱与旧磁轨，粉霞地平（`#e6bea8`）。最高处悬浮巨型石环 **日晷环（the Day-Dial）**。

### 2. 灯柱、围巾火种与回声铜芯（点 C 与实时通讯完全分离）
- **灯柱（检查点 `C`）是自带灯芯油盏的古路灯**：底座封着耐放的古灯芯油，三年没人来、灯芯冷透熄火。顶芯嵌一段多孔「回声铜芯」，**铜芯必须被灯柱自己的灯火热起来后才会共鸣放出以前录存的旧声纹**。
- **围巾尾结的母火火种就是点 C 引火物**：母亲苏蘅在封环夜当天早上给燧织紧围巾，在尾结火绒里封了一粒母火火种（长燃不熄）。燧点 C 时从尾结引出火星点亮灯柱灯芯——游戏内点亮暖金辉光与星芒即此动作的故事对应。围巾全程戴在燧脖子上，尾结火种也从没用完。
- **实时对话只发生在起点 S 与终点 E 的常亮驿灯旁**：起点灯与门基灯一直燃着、铜芯常年温热。因此主线实时对话 100% 不依赖玩家途中点亮几盏 `C`；`C` 弹出的所有文本统一是 **铜芯播放的旧录音**，即使字幕在队列里晚几秒才播，也百分之百是回放，不会穿帮成隔空实时对讲。
- **金拱门基接管回路**：每段驿路终点金拱 `E` 的石基压着本段主管道接口铜座，触碰 `E` 即推开金拱并把本段主管并入外环散热回路——切潮律所需主管网接通 100% 由必达的 `E` 保证，零踩 `C` 直达 `E` 同样成立。

### 3. 苔脉、潮律与锁死机械（三句话能懂）
- **苔脉与潮律**：地底苔脉是菌丝—铜矿共生网络，靠晨昏冷暖交替开花结「灯芯苔」籽榨灯油。日晷环正常档位叫 **潮律（the Tide-Turn）**（白话：让昼夜重新转起来）；一直停在锁死黄昏档，苔脉不开花结籽，菌丝根冬天也会枯死。
- **焚野事故与死别**：外环铜管多年欠修锈塞，三年前霜月十九夜三条支管堵死、腔内高热压聚顶（若失控喷泄会烧毁苔脉根系并震塌山体，同时热被抽聚山顶导致山下铜管失热结霜）。长庚在内闸压杆分身乏术，**主动提议**派岑远、苏蘅带两名学徒去最锈最险的西外环开分流阀。西线铜管冻裂回灌，二人把学徒推出石拱后没能回来。长庚打进一根铜楔卡住旧档换档齿轮，把日晷环硬锁在偏离标准轨道的锁死黄昏档按住焚野。
- **三年离不了座与主杆机构**：换档 **主杆（the main lever）** 像有强力回弹的大手刹，松手就会被残余热压推回。应急黄昏偏位档自带锁扣扣不上，只能打进铜楔卡齿再由人死压着。潮律标准扇齿轨则有原厂两件套：
  1. **分段棘爪**：主杆推过标准轨一颗棘齿，棘爪便落齿托住防坠（中途手滑最多滑回上一颗棘齿被咬住，绝不会整杆弹飞）；
  2. **自锁弹簧扣**：主杆推到潮律本位时自动落扣「咔」扣住主杆，代替人手拉住主杆。
- **泄压阀与托杆撑爪**：第 8 关总泄压阀与检修托杆撑爪一体联动，金拱门轴拉开泄压阀时高压卸进储压腔、撑爪落下托住主杆底座。撑爪管「静态托住不掉」，切档推杆仍要克服机构阻力与肌肉力气；长庚能松手直腰，不等于从此推杆不用使劲。
- **油尺账本与封底油**：母灯油尺按整夜粗刻度直接标剩余夜数（显示「剩 1 夜」= 今晚够烧、撑不过下一个深夜），底部粗红线以下是 **封底油（base oil）**——母火根油，舀走母火当场熄灭。红线以上的存油供着全集聚热管网，每一夜份额都紧，分一桶就提前熄灯集一夜，所以灯集只能用「修好旁管把地热分过去」来救外荒，不能分存油。
- **长庚三年为何不与藜细谈旁管**：内闸古补给竖井管通灯集后仓，头半年灯集吊过密封口粮与水，他收下后从里锁死小铁门；他曾喊「别动外管」却被当成「偷光人」，心灰意冷后把通往灯集方向的铜管联络阀关小了一半，只留能听见动静的缝、非必要不回话（藜几次核对旁管他只回了「别管外管」四字便沉默）。这是信息差的人为成因，也是他自我隔绝的壳。

### 4. 油尺账本与讨火期限（唯一账本）
| 位置 | 油尺读数 | 发生了什么（实装文本明写位置） |
| --- | --- | --- |
| 第 1 关 S1 | **7 夜** | 满油出发（S1 明写） |
| 第 3 关 E3 | **5 夜**（7−2） | 第 1–3 关正路耗 2 夜（E3 明写） |
| 第 6 关 E6 | **3 夜**（5−2） | 主旋梯不锁本可当夜直达，绕矿轨折返在野外多烧 2 夜油，油尺 5→3（E6 明写对比基准与读数） |
| 第 9 关 S9 | **只剩最后 1 夜**（3−2） | 第 7–8 关再耗 2 夜进入最后 1 夜：今晚够烧、撑不过明晚（S9 明写） |
| 第 9–12 关 | **最后 1 夜的同一夜通宵** | 第 9 关入夜抢修 → 第 10 关后半夜 → 第 11 关黎明前长阶 → 第 12 关天亮破晓，全部连续发生在一夜内 |

- **石坎讨火队（Ash-raiders）**：雾海边缘冻土聚落断火，已有孩子冻死。矿队旧队长石坎带人来讨 **母灯封底油**——那点根油根本烧不热全村一冬，却能让他的火种点着外驿废炉，这是他绝望里抓住的稻草，不全信母火会熄、也不肯细算。第 5 关撂话「最后一夜见不着热气就自己拿」：第 5–7 关他在西口寒地等，第 8 关末进入最后这一夜时铁斗推到栅外，第 9 关当夜撞门；被取暖派拽住、听见藜的公灯交易后退开三步却不走，抱臂守到天亮（外部压力延续到破晓兑现地热公灯）。第 10 关 E 与后记 2 交代火把与公灯落点，不做无兑现的假赌约。
- **霜偶（Frost-husks）与战斗预留**：失温废铜管与石偶碎块凝成的脆性躯壳，内腔青白吸热核、趋近热源。当前驿路上的霜偶早已被打散或封在厚冰壳里休眠，游戏内只以非碰撞远景冰壳残像与灯志图鉴出现；外荒黑驿仍有活动个体。主角八向冲刺与下冲设定为早年灯匠用来撞碎冰壳、打断扑击的身法。素材库已按图鉴标准制作霜偶 `idle-a / idle-b / lunge-windup / lunge-strike / shatter-a / shatter-b` 六帧像素序列（含前摇、扑击、碎裂），供未来加入战斗时直接挂动画状态机；当前关卡无攻击键、不碰撞、不写撞碎效果。

## 三、角色

1. **燧（Sui）—— 17 岁**：浅色石陶面具（全程戴，与精灵一致）、靛蓝披风、暖橘金围巾（尾结封母火火种），第 5 关起腰间挂旧铜哨。碰撞盒 10×18、视觉高约 26px。十四岁封环夜在断桥口被师父强行拽离桥面、命他独自跑回灯集，当晚亲眼看着西边父母的灯号熄灭——最怕「被留在原地等别人的消息」，也最恨别人替他说「为你好」。第 10 关 E 亲口说出最怕铜管再也不响；第 11 关收师父的「灯亮着就不算输」；第 12 关把这句话还给师父并伸手压稳杆身，完成从「恨被留下」到「懂得等别人」的闭环。
2. **长庚（Changgeng）—— 45 岁，前守灯总长**：玄青厚披风、深铜护肩、裂纹密布的旧面具，鬓角花白身形佝偻。因主动提议派西线害死岑远夫妇自认命债，把自囚当赎罪。三次转变全部落在必见文本：第 6 关 E 当面承认「西线是我提的……命债我认」（对父母的死认账，而非只谈护燧）与「锁日子」无言；第 9 关 E 听见三炉热通与外荒普通人之手说「原来伸手的不止我一个」；第 11 关 E「按你的步子来」；第 12 关力竭滑齿时不是被哨声当工具催命，而是听到徒弟把许可还给他后**自己缓过来敲管提出再来一次**。终章摘下自己的裂纹旧面具挂灯柱（燧的浅色面具始终戴着）。
3. **藜（Lí）—— 20 岁，灯集守火人与灯匠**：和燧一起长大，第 1 关 E 明写身份。天天拆灯柱测管壁，早知道外圈旁管壁厚有余温、堵的是霜，缺的是核心阀位参数与预热次序（内闸老图没画旁管、长庚半闭铜管阀不肯核对）。第 7 关她把双管草图与改造档案对上后，因急于抢时间而想先开一线阀化表层霜，低估了老化管水锤冲到红区，猛关阀认账「我手还在抖」，转回慢热化霜方案并指出母图在门闩堡；第 8 关风动铜管把阀位母图直接送到她手里（不靠燧中途停步念数），她核完次序回话；第 9 关用铁千斤顶压住过载闸（不徒手碰红铁）并与石坎谈判公灯交易。终章后记柏叔的信（含柏叔补记与同门关系）收进灯志。
4. **石坎（Shikan）—— 外荒讨火队长**：村里冻死过孩子，讨火动机极硬；有硬抢派也有拖家带口只想取暖的人。撞裂一根木横档后在取暖派拉扯与藜的可兑现交易下退开三步，但绝不当场变好友——抱臂守到天亮，第 10 关火把仍在，直到破晓公灯真亮、后记 2 才住进旧驿站修管。
5. **柏叔与已故父母**：柏叔是长庚同门师兄、老灯匠，封环夜前夜收信，在背面补记霜月十九夜真派人与未归结果；封环夜后伤病缠身、在前年病故前把蜡封信托藜转交，信封写明「等燧肯问那年的事了再拆」。燧从第 1 关起就背着这封信（不打野外寻宝巧合），第 6 关拆信（图鉴全文在等级解锁到第 6 关时开放查阅）。父母姓名岑远、苏蘅与死因、十四岁断桥前史全部写在第 2 关 E 必见文本里。

## 四、游戏机制映射（承诺 = 实际）

| 游戏元素 | 世界观解释 | 实际兑现边界 |
| --- | --- | --- |
| **浅色面具** | 护脸面甲，内侧薄铜片贴近灯柱铜管口导声。 | 外观与 10×18 碰撞盒不变；终章挂柱的是长庚自己的裂纹旧面具。 |
| **暖橘金围巾与母火火种** | 尾结封着长燃点灯火种，点 C 即引火点灯。 | 写进 E1 实装文本与灯志词条，并在后记 1 以「火种仍温红」收束；纯叙事表现，不改物理数值。 |
| **检查点 `C`** | 自带灯芯油盏古路灯 + 回声铜芯，点亮后播放旧录音。 | 每关恰 2 盏；首次由未亮变亮激活边沿入队，播回响字幕；复活逻辑沿用现有 0.38s。 |
| **终点金拱 `E`** | 门基接管铜座 + 常亮门灯；门轴机械联动泄压阀（L8）与闸楼信号铃三响（L12）。 | 触碰 `E` 即通关并触发结算故事栏（E 文案与第 12 关两段后记不受字幕开关影响照常显示）。高潮三声铃以音效+天色暖金渐变表现，结算栏同页可读全文。 |
| **灯芯币 `o`** | 暖铜流通币，灯器小铺换购货币。 | 每关 6 枚共 72 枚全放主路安全站立格；不上尖刺、不逼跳险路、不卡结局；无限模式金币只计当局成绩不进主线钱包。 |
| **单向板 `=` / 横木 `-`** | `=` 驿路木板（整面可踩）；`-` 纯装饰旧垫板。 | hint 准确描述下穿（`{down}+{jump}` 占位由 `prettyKey` 动态替换）。 |
| **弹跳板 `B`** | 热息黄铜苔囊踏板。 | 第 3 关主路岩浆弹跳教学（上方净空充足）；第 12 关宽台支线点缀；主路均保留普通跳跃连接。 |
| **加速带 `>`** | 古石道导风槽（中文统一「加速带」，英文 `boost strip`），水平推力。 | 第 6、10、12 关地面加速带与冲刺沟组合；第 10 关采用**无风方案**（不启用 `windX`），S/E/C 均不承诺逆风流场。 |
| **移动平台 `M` `m`** | 空转运矿旧浮台。 | 仅第 5 关高处小支线各 1 台，主线固定宽台可通。 |
| **尖刺 `^` / 岩浆 `~`** | 锈铁齿霜棱 / 外泄热流。 | 尖刺坐实宽台留助跑；冲刺沟均做浅沟底（只低 2 格）杜绝跌落后困死。 |

### 关键物与排压铜盘的「物理不可绕行」保证（比口头保证更强的几何割集）
第 3 关刻刀石龛、第 5 关铜哨铁柜、第 8 关阀位图柜风动管、第 9 关三处排压铜盘，全部放在 **封闭水平走廊** 内：
- 走廊地板为实心 `#`，内部净高 3 行（48px，容得下 18px 角色与 32px 摆件）；
- 走廊岩顶是 `#` **一直封到网格第 0 行**，上方没有任何可站立或跳跃翻越面，走廊宽度全程连接主路两端；
- 触发带是走廊内部连续若干列的整段 x 区间（宽 ≥4 格 = 64px，角色单帧最大位移约 14px 绝无穿帧漏检），只要角色 `cx` 穿过该区间即触发（对应铜盘喷汽发光 / 风动铜管送图 / 铁柜弹开收哨）。
- `art_src/story/build_maps.mjs` 对每条触发带做 **割集测试**：把触发带 x 区间内从第 0 行到地板的所有格子临时填成实心墙后重新跑路线图可达性，12 关全部验证为「封住触发带后 E 不可达」——数学上证明没有任何通往 E 的路线能绕过触发带。
- 触发记录在本关当局状态（`gotRelic` / `litFurnace[i]` 布尔集合），死亡从灯柱复活保留、不重复给奖励；对应场景道具随第一次触发喷星芒、铜管发光或蒸汽粒子，增强可读反馈。第 8 关风动铜管在穿过图柜走廊瞬间自动把母图送走，E8 无需玩家中途停步念数字。第 12 关外环传动杆与三铃摆件就摆在 `E` 旁，触 E 推门动作即燧压下外环传动杆并碰响铃舌连杆（位置紧邻，无「铃响人未到位」空档）。

## 五、12 关完整剧情与游戏内实装文案

### 篇幅标准与投递规则
- 实测并写入脚本自检的硬上限：**S 中文 ≤26 字、英文 ≤60 字符**（横条显示 5s）；**C 中文 ≤24 字、英文 ≤80 字符**（横条显示 4.5s）；**E 中文 ≤132 字、英文 ≤350 字符**（结算面板故事栏不限时显示，当前实装最大 132 / 348）。每关严格 **1 S + 1 E + 2 C**（12/12/24），地图每关 **恰 2 盏 C、6 枚金币**。
- 键位占位：hint 中 `{jump}`、`{dash}`、`{down}` 由 UI/选关渲染时替换为 `prettyKey(KEYMAP[action][0])`（默认键位：跳跃 C、冲刺 X、下穿 ↓+C）。hint 长度在选关卡片自动折行显示。

### 第 1 关：苔林外驿（`moss-outpost` · `forest` · 88×18）
- 剧情与实装定位：和燧一起长大的灯集守火人藜送燧出门，替他紧了紧暖橘金围巾，把柏叔留下的封蜡信塞进他背包。燧从围巾尾结的母火火种引火星点亮第一盏熄了三年的灯柱（铜芯受热放出母亲摇篮调旧录音）。推开第一段金拱，门基铜座并入主管回路，铜管里师父三年来第一次回燧的话竟是「别往前走」。
- 空间与触发：纯主路地形，无特殊必经触发物。
- 实装 S：「油只够七夜。燧出发去找锁死黄昏的师父。」 / "Oil for seven nights. Sui seeks the master who locked dusk."
- 实装 E：「一起长大的守火人藜送燧出门，把老灯匠柏叔的封蜡信塞进他包里。燧从围巾尾结封着的母火火种引火星，点着了第一盏灯柱。推开金拱，门基亮起暖光，铜管里长庚三年来第一次回他的话：『别往前走。』」 / "Li, the hearth-keeper who grew up with Sui, slips a letter from old lamplighter Bo into his pack. Sui lights his first lantern post with the tinder sealed in his scarf knot. Pushing open the golden gate, he sees its base glow warm, and Changgeng speaks through the pipe—his first reply in three years: 'Don't go on.'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯旧录音：母亲哼的半首摇篮调。」 / "An old recording in the core: half of his mother's lullaby." ②「铜芯旧录音里师父叮嘱：『风大抓稳围巾。』」 / "Changgeng's old recording: 'Hold your scarf tight in high wind.'"
- `hint`：「按 {jump} 跳过尖刺，点亮灯柱留复活点」 / "Press {jump} to jump over spikes; light lantern posts to save your spot"

### 第 2 关：断拱深坑（`broken-arches` · `forest` · 96×18）
- 剧情与实装定位：穿过门径来到苔林西外环断桥旧地。断桥正中青石留有两行凿字与父母名字、双圈刻痕，石缝刻字让燧第一次看清父母那晚离把路修通只差一根管，十四岁被师父强行拽离桥头的记忆随之撞回。
- 空间与触发：纯主路地形，无特殊必经触发物。
- 实装 S：「断桥青石上，刻着父母当年的名字。」 / "Two names are carved into the old bridge stone."
- 实装 E：「青石上刻着岑远与苏蘅——燧的父亲与母亲，旁边画着母亲惯画的双圈。三年前就在这座桥头，师父把十四岁的燧拽回来逼他独自走，当晚两人再没回来。石缝刻字：『西三灯差一管，接上回家。』燧这才读懂，他们离回家只差一根管。」 / "Cen Yuan and Su Heng—Sui's father and mother—carved beside her twin circles. At this bridgehead three years ago Changgeng pulled fourteen-year-old Sui off the line and sent him home alone; they never came back. In a crack of stone: 'One pipe short. Hook it in and we go home.' Sui finally sees how close they came."
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯旧录音里父亲说：『阿燧，跑慢点，路长。』」 / "His father's old recording: 'Slow down, Sui—the road is long.'" ②「铜芯旧录音：母亲哼歌，针脚跟着打拍。」 / "An old recording in the core: his mother humming over knitting needles."
- `hint`：「按 {dash} 冲刺过沟；按 {down}+{jump} 下穿单向板」 / "Press {dash} to dash across gaps; {down}+{jump} drops through one-way platforms"

### 第 3 关：冷窟热息（`cold-moss-vein` · `cave` · 96×20）
- 剧情与实装定位：坠入冷苔窟热管沟——父亲当年下沟开阀的地方。燧踩弹跳板过岩浆，在封闭管槽走廊（全断面必经）找到柄刻「岑」的刻刀与双管草图，在终点常亮门灯旁第一次正面质问师父「凭什么锁太阳」。
- 空间与触发：关键物触发带 `chisel` 位于 x∈[54,58) 封闭走廊（地板行 13）。
- 实装 S：「热气顺着铜管往地底走，那个声音也越来越近。」 / "Heat hums down the pipes. The voice grows nearer."
- 实装 E：「油尺只剩五夜。管槽石龛里燧找到父亲的刻刀和一张双管草图：『主管堵了，辅路也能走热。』他把刻刀收进怀里，在终点常亮门灯旁冲铜管喊：『你活着！凭什么锁太阳？』长庚低声答：『叫藜省着油……回来吧。』」 / "Five nights of oil left. In a pipe-side niche Sui finds his father's engraving knife and a sketch of paired pipes: 'Block the main, and heat still runs the side way.' He tucks the knife away. At the lit gate lamp he shouts: 'You're alive! Why lock the sun?' Changgeng answers, hoarse: 'Tell Li to save oil... come home.'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯旧录音里师父教他：『看准了再跳。』」 / "An early recording of his master: 'See the landing first, then jump.'" ②「铜芯里父亲的口头禅录音：『管子顺，心也顺。』」 / "His father's old saying on record: 'Pipes clear, heart light.'"
- `hint`：「踩弹跳板过岩浆，落点选宽台」 / "Use bounce pads over magma and land on wide ledges"

### 第 4 关：望霞断塔（`sky-spire-gate` · `sky` · 88×28）
- 剧情与实装定位：乘地热磁井老架冲上粉霞云海。断塔主旋梯口铜链铁闸已从核心拉下，燧沿宽台绕上断塔顶，隔着铜管听师父把铜楔、主杆手刹回弹、三年不离座、热聚山顶山下结霜与金拱接回主管的道理讲透。
- 空间与触发：纯主路地形，无特殊必经触发物。
- 实装 S：「登上云海断塔，去敲日晷环锁死的门。」 / "Climb the cloud spire to the ring's locked gate."
- 实装 E：「断塔铁闸上的铜链是从核心拉紧的。长庚在铜管里说：『铜楔卡住齿轮，才没让高热烧山；主杆像弹簧手刹，得有人压着，我三年没离座。热聚山顶，山下管冷透；外管锈死，硬开照样烧山。』每推开一座金拱就接回一段主管。燧道：『那就修管。』」 / "Changgeng pulls the chain tight from the core. Over the pipe he says: 'A copper wedge holds the gears and kept heat from burning the mountain. The main lever springs back unless pressed—three years I've stayed. Heat pools at the peak, lower pipes froze. Force rusted pipes and we burn.' Each gate opened joins a pipe back. Sui: 'Then we mend them.'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯里师父的旧录音：『再压一格就稳了……』」 / "Changgeng's old recording: 'One more notch and it'll hold...'" ②「铜芯录着一段走调山曲，哼到一半停了。」 / "An old recording of a tuneless mountain hum, stopping halfway."
- `hint`：「贴墙滑跳或踩宽台绕上断塔顶」 / "Wall-jump or take the wide ledges up the broken spire"

### 第 5 关：磁轨浮岛（`ore-drift-isles` · `sky` · 100×20）
- 剧情与实装定位：主旋梯封死，燧走矿轨绕远路，在矿队待命棚铁柜走廊（全断面必经）找回十岁铜哨与包哨纸赠言。石坎讨火的压力第一次正面压来：要母灯封底油，藜隔管拒绝并许诺修管送热，石坎把期限压到最后一夜。
- 空间与触发：关键物触发带 `locker` 位于 x∈[44,48) 封闭走廊（地板行 14）。
- 实装 S：「主旋梯被封，去矿场待命棚绕远路。」 / "Main stairs barred. Take the ore tracks past the depot."
- 实装 E：「待命棚铁柜里，铜哨裹着包哨纸：『哨子吹得响，脚下要稳，别学你爹娘往险处跑。』燧揉皱又展平。石坎来话要母灯封底油救外荒孩子——可那点底油烧不热一村，舀走反而让母火立熄。藜拒绝借油，许诺修管送热。石坎撂话：最后一夜还不见热气，他自己拿。」 / "In the depot locker the whistle sits in its old wrapping: 'Loud whistle, steady feet. Don't chase danger like your parents.' Sui crumples it, then smooths it. Shikan wants the mother-lamp's base oil—too little for a village, yet draining it snuffs our flame. Li refuses and promises pipe heat. Shikan swears to take it on the last night."
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯里师父旧录音笑骂：『毛手毛脚，像你爹。』」 / "An old recording of his master laughing: 'Clumsy, just like your dad.'" ②「铜芯存着矿队旧点名录音，末尾一声『到』。」 / "An old mine roll-call recording in the core, ending in a warm 'here'."
- `hint`：「主线走固定宽台，{dash} 过浮岛断口」 / "Take the fixed wide ledges and press {dash} across island gaps"

### 第 6 关：风吼峡道（`gale-canyon` · `forest` · 104×20）
- 剧情与实装定位：绕矿轨折返在野外多烧了两夜油，油尺跌到三夜。风口歇息时燧终于拆开一直揣在包里的柏叔封蜡信：信写于封环夜前夜，写明了长庚主动提议派西线的预案，背面是柏叔补记的真实结局。燧第一次正面逼问父母之命债，长庚认账。
- 空间与触发：纯主路地形，无特殊必经触发物。
- 实装 S：「绕了两天远路，包里那封信该拆了。」 / "Two days of detours. Bo's letter is ready to be opened."
- 实装 E：「主旋梯不锁本可当夜直达，绕矿轨折返却在野外多烧两夜油，油尺从五夜跌到三夜。拆开的信写于封环夜前夜：长庚提议派岑远、苏蘅去最险西线，柏叔补记两人未归。燧问：『凭什么派我爹娘、撵我回去？』长庚哑声道：『西线是我提的……命债我认。』燧顶回：『所以你就替所有人锁了日子？』」 / "Open main stairs would have reached it that night; detours cost two extra nights of oil, five down to three. Written the night before, the letter has Changgeng proposing Cen Yuan and Su Heng for the west line. Bo's note: they died. 'Why my parents? Why send me back?'—'I named the west line. That debt is mine.'—'So you locked everyone's days?'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯里柏叔生前的录音：『腊月的管子最易炸。』」 / "Bo's old recording in the core: 'Pipes burst easiest in deep frost.'" ②「铜芯录着风大时驿站门环的碰撞声。」 / "A recording in the core: station door-rings knocking in strong wind."
- `hint`：「踩加速带提速，接 {dash} 跨宽沟」 / "Ride boost strips, then press {dash} to cross wide gaps"

### 第 7 关：蚀铁深窟（`rusted-quench-works` · `cave` · 96×18）
- 剧情与实装定位：在淬炼铸区控高短跳躲铁齿，燧把第 3 关双管草图与总图室改造档案附页对上：旁管是后人加装的，原厂图没画，长庚又半闭联络阀三年不听核对。藜在灯集试开母灯阀被水锤顶进红区，猛关阀后转为提出慢热化霜方案，只差门闩堡阀位母图。
- 空间与触发：纯主路地形，无特殊必经触发物。
- 实装 S：「铁齿逼他小步跳。铜管那头，藜的声音很急。」 / "Spikes slow his steps. Li's voice on the pipe is urgent."
- 实装 E：「双管草图对上了改造档案：旁管是后人加装的，原厂图没画，长庚又半闭铜管阀三年不听核对。档案写明：锁死黄昏苔脉冬天也枯根，须切回潮律（让昼夜重新转起来）。藜试开母灯阀想化表层霜，水锤却把表顶进红区，她猛关阀：『慢火才行……我手还在抖。去门闩堡找阀位母图！』」 / "The sketch matches a retrofit archive of bypass pipes added later, missing from Changgeng's factory map. Locked dusk starves moss-veins by winter: only the Tide-Turn (turning day and night again) saves them. Li cracks a valve and water-hammer slams the gauge red. She shuts it: 'Slow heat... My hands shake. Bolted Citadel—get its valve map!'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯里旧口诀录音：『慢火烘管，急火伤铜。』」 / "An old rule in the core: 'Warm pipes slow; haste cracks brass.'" ②「铜芯里母亲的话录音：『别怕慢，怕乱。』」 / "His mother's words on an old recording: 'Fear haste, not slow going.'"
- `hint`：「轻点 {jump} 短跳过铁齿，踩稳宽踏台」 / "Tap {jump} for short hops over spikes and land on wide ledges"

### 第 8 关：壁跃门闩（`bolt-citadel` · `cave` · 94×22）
- 剧情与实装定位：门闩堡压在地底总泄压阀上方。燧穿过图柜封闭走廊（全断面必经），风动铜管自动把阀位母图送往灯集，藜核完预热次序回了话。燧推开终点金拱，门轴联动拉开总泄压阀、放下托杆撑爪，长庚三年来第一次松手直腰——但他仍想把推杆独自扛下，被燧顶回。
- 空间与触发：关键物触发带 `valve-map` 位于 x∈[15,21) 封闭走廊（地板行 18）。
- 实装 S：「下井进图柜廊，把阀位母图交给藜。」 / "Into the map vault—get the valve chart to Li."
- 实装 E：「穿过图柜廊时，风动铜管自动把母图送到灯集，藜核完次序回了话。推开金拱，门轴拉开泄压阀、放下撑爪托住主杆，长庚三年第一次松手（铜楔仍在）。铭牌：『换档泄热无旁路则伤人；推到潮律，自锁落扣。』长庚道：『我推杆，你去找藜。』燧答：『我去通旁管。别一个人扛，等我回来。』」 / "In the map vault a pneumatic tube sends the valve map to Li; she confirms the sequence. The gate opens the relief valve and drops a brace under the main lever—Changgeng lets go after three years (wedge in). Plate: 'Heat unvented breaks pipes; at the Tide-Turn it self-locks.' 'I'll push,' he says. Sui: 'I'll clear the pipes. Don't go alone.'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯里长庚旧录音：『这机关倔，得哄着来。』」 / "Changgeng's old recording: 'Stubborn machinery—coax it gently.'" ②「铜芯老检修工录音：『托杆落座，才敢喘气。』」 / "An old fitter's recording: 'Once the brace holds, a man may breathe.'"
- `hint`：「沿宽台绕过铁闸，稳步推进到金拱」 / "Take the wide ledges past the iron gates to reach the golden arch"

### 第 9 关：三炉铸坊（`three-furnace-foundry` · `cave` · 124×20）
- 剧情与实装定位：进入最后一夜通宵抢修。一条主廊依次穿过三座封闭炉区走廊，燧踩亮三处排压铜盘（各自全断面必经），低压热流顺着旁管化霜；藜在灯集用铁千斤顶压住过载闸。外栅石坎铁斗撞裂横档，被只想取暖的人拽住，藜隔窗提出修旁管点外驿公灯的交易——人群退开三步却不走，监工到天亮。
- 空间与触发：排压铜盘 #1 触发带 x∈[24,30)（地板行 15）；排压铜盘 #2 触发带 x∈[58,64)（地板行 15）；排压铜盘 #3 触发带 x∈[92,98)（地板行 15）。
- 实装 S：「油尺只剩最后一夜。踩铜盘叫醒三座冷炉。」 / "One night left on the gauge. Wake the three cold furnaces."
- 实装 E：「排压铜盘被踩亮，余热顺着旁管化了霜。藜用铁千斤顶压住过载闸，母灯罩裂细纹仍稳。铁斗撞裂横档后被取暖的人拽住。藜隔窗喊：『修好旁管就点外驿公灯，出人一起修管！』人群退开三步却不走。石坎抱臂站在雪里：『天亮前我们在这儿看着。』长庚低声道：『原来伸手的不止我一个。』」 / "Steam vents; heat thaws the bypass pipes. Li's jack holds the hearth valve—glass cracks a line, yet holds. The cart cracks a rail; those who came for warmth hold it back. Li calls: 'Mend the bypass pipes, light outer lamps—help!' They step three paces off, yet stay. Shikan folds his arms: 'Till dawn, we watch.' Changgeng: 'Other hands reach too.'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯老铸师录音：『一炉开，别家炉也跟着喘。』」 / "An old founder's recording: 'Warm one furnace and the rest breathe too.'" ②「铜芯老铸工踩盘时的录音：『通了！』」 / "An old caster's recording as a plate went down: 'It's through!'"
- `hint`：「踩亮排压铜盘引热，宽台稳步前进」 / "Cross the purge plates to vent heat and push forward on wide ledges"

### 第 10 关：霜风悬廊（`frostwind-viaduct` · `sky` · 110×20）
- 剧情与实装定位：后半夜，旁管热通鼓起的上行热风井把燧托上日晷环下方的输风悬廊。燧第一次对铜管说出十四岁最怕铜管再也不响的软肋；三人定下闸楼三声铃暗号与三岗分工。
- 空间与触发：纯主路地形，无特殊必经触发物。
- 实装 S：「后半夜了。乘热风井升上高台。」 / "Past midnight. Ride the hot air shaft to the terrace."
- 实装 E：「后半夜，离天亮不远，栅外火把还亮着。燧第一次对铜管说软话：『当年跑回灯集，我最怕铜管再也不响。』三人约定：闸楼信号铃连响三声就动手——长庚在内闸挑铜楔推主杆，燧在闸楼压外环传动杆，藜在灯集稳母灯阀。长庚道：『你管你那头，我管我这头。』」 / "Past midnight; torches burn beyond the fence. Sui speaks softly into the pipe at last: 'Running home back then, I feared the pipe going quiet forever.' Signal: three bell-strokes on the shared line—Changgeng hooks out the wedge and pushes, Sui takes the outer lever, Li the hearth valve. 'You take your end,' he says, 'I'll take mine.'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯里长庚早年录音：『风廊风硬，别怕它。』」 / "Changgeng's old voice in the core: 'The viaduct wind bites hard—don't fear it.'" ②「铜芯里早年守夜人换班的低语录音。」 / "An old recording in the core: night watchers murmuring at shift change."
- `hint`：「踩加速带接 {dash}，越过宽沟」 / "Chain boost strips into {dash} dashes across wide gaps"

### 第 11 关：登日长阶（`sunward-ascent` · `sky` · 88×30）
- 剧情与实装定位：攀上日晷环外壁长阶抵达外环露台（外环传动杆在下一关闸楼里，不在此露台）。筋疲力尽的燧凑近露台常亮灯铜管口吹响铜哨，长庚立刻敲管回应，把「灯亮着就不算输」与「按你的步子来」交给他。
- 空间与触发：纯主路地形，无特殊必经触发物。
- 实装 S：「最后一段长阶通往外环露台。」 / "One last stairway to the outer terrace."
- 实装 E：「燧爬上露台最后一级宽台，腿抖着扶住栏杆，把旧铜哨凑近门旁常亮灯的铜管口吹了一长声。铜管里长庚立刻用扳手敲回清脆的两声：『不急。灯亮着，就不算输。』顿了顿，他又说：『按你的步子来——闸楼就在前面，我在那头等你。』」 / "Sui climbs the terrace's last wide step, legs shaking on the rail, and blows one long note on his old whistle into the pipe-mouth by the gate lamp. Changgeng answers at once with two wrench-taps: 'No hurry. As long as the lamp burns, you haven't lost.' Then, after a pause: 'At your own pace—the gatehouse is just ahead, and I'll be waiting.'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯早年录音里，师父的哨声在打拍。」 / "An old recording: his master's whistle keeping time for young Sui." ②「长庚旧录音里一声低笑：『跑得动就好。』」 / "In an old recording Changgeng laughs softly: 'As long as you can run.'"
- `hint`：「踩稳宽台与歇脚台，沿长阶登上露台」 / "Climb the wide ledges and rest terraces up to the high terrace"

### 第 12 关：潮律之门（`tide-of-dawn-gate` · `sky` · 108×20）
- 剧情与实装定位：跑过最后配重道进入金拱闸楼，压下外环传动杆触发三声铃。长庚挑出铜楔推主杆，力竭滑回一颗棘齿被棘爪托住，燧压稳杆身把「灯亮着就不算输」还给师父；长庚自主选择再战，三人随哨拍把主杆推到底，自锁扣落扣，潮律恢复。
- 空间与触发：纯主路地形，无特殊必经触发物。
- 实装 S：「闸楼里有外环传动杆。去推门。」 / "The outer lever waits inside the gatehouse."
- 实装 E：「三声铃落，燧压下外环传动杆，长庚挑铜楔推主杆；手一软滑回一颗棘齿便被棘爪咬住。燧帮他压稳杆，把师父的话还回去：『不急。灯亮着，就不算输。』长庚自己敲管两下：『再来一次，听你的拍子。』三人随哨拍推到底，锁扣『咔』地扣上。晨光里长庚摘下裂纹旧面具挂上灯柱：『回家。』」 / "Three bells: Sui leans on the outer lever as Changgeng hooks out the wedge and pushes—his arm slips, caught by the pawl one tooth back. Sui braces it: 'No hurry. As long as the lamp burns, you haven't lost.' His own taps: 'Once more, on your beat.' They push home on the whistle; the catch clicks. At dawn his cracked mask goes on a post. 'Home.'"
- `C` 回响（全为旧录音，格子按 x 升序、同 x 按 y 降序排序后第 1 盏绑 0、第 2 盏绑 1）：①「铜芯早年录音：『天亮前，铜管最暖。』」 / "An old recording in the core: 'Before dawn, the pipes run warmest.'" ②「铜芯录着多年前师徒一前一后的起跑哨。」 / "An old recording: two starting whistles, a beat apart."
- `hint`：「冲过最后险沟，稳稳跑进金拱闸楼」 / "Clear the last gaps and run into the golden gatehouse"

## 六、终章后记与无限模式叙事位置

第 12 关通关时，结算面板在 E12 引语下方紧接着展示以下两段后记（中英双语，无金币门槛、不受字幕开关影响）：

### 潮起（The Turning Tide）
- 中文：「破晓后第三天，潮律终于走稳，太阳在傍晚重新落山。地管余热顺着修好的旁管暖进每一户，母灯改用地热与苔油混燃，新一批灯芯苔刚抽芽。父亲的刻刀放进万灯壁前的小木龛，那封信、包哨纸与日志抄件都收在灯志里。长庚在铺子里修灯柱，手背旧疤不再遮掩。燧洗净围巾晾在窗前——尾结里封了四年的母火火种，还是温温地红着。小孩问长庚当年为什么锁太阳，他停下手里的铜螺丝说：『那时候怕把你们都弄丢了。』」
- 英文："On the third evening after the dawn, the cycle finally settles and the sun sets on time. Heat from the mended bypass pipes warms house after house, and the mother-lamp runs on geothermal heat mixed with moss oil until the new moss-caps seed. Sui sets his father's engraving knife in the niche before the Wall of Lamps and files the letter and wrapping note as copies in the Chronicle. Changgeng mends lantern posts in the shop, his scarred hands uncovered. Washing his scarf, Sui finds the tinder sealed in its knot four years ago still glowing faintly red. A child asks why he locked the sun. Pausing over a brass screw, Changgeng says: 'Back then I was afraid of losing all of you.'"

### 灯路未尽（The Road of Lamps Goes On）
- 中文：「外驿的公灯亮起来了。石坎的人住在旧驿站里修管，来烤火的人往炉膛里添柴——最后那夜在栅外举着的火把，如今插在雪地里给修路人照路。灯会散场那晚，铜管里传来几声新铃：更远的雾里还有没点灯的驿路。燧戴着他的浅色面具，推门走进了雾里。」
- 英文："The outer public lamps are lit now. Shikan's people stay in the old stations mending pipes, and travelers stopping for warmth toss wood into their stoves—the torches raised beyond our fence on that last night now stand in the snow to light workers' hands. On the night the lantern fair ends, new bells sound down the pipes: unlit roads still wait in the fog beyond. Wearing his pale mask, Sui opens the door and walks into the mist."

- **无限模式「雾外巡灯」**：完全复用现有无限模式生成与难度规则，不新增机制契约；叙事包装为雾海古驿路因冷热交替不断重排（对应随机种子），燧深入雾中点亮远桩。无限模式每过一轮的自动衔接过渡期在画布上方显示约 0.64s 的轻横幅 toast「雾外灯号：第 N 座远桩已亮」/ "Beyond-fog signal: beacon #N lit"（若打开无限结算面板也同样显示此行；纯文案，不改计分与难度，金币不计入主线钱包）。普通剧情关卡通关后弹出结算故事栏而非静默自动跳关，保证玩家一定能读到 E 文本与第 12 关后记。

## 七、字幕系统（画布外横条与两态状态机，真实代码一致）

- **布局与样式**：页面外层 `#app` 为纵向 flex 容器（`height:100vh; height:100dvh; overflow:hidden`），上方 `#stage`（`flex:1; min-height:0; position:relative`）容纳 Phaser 容器与 HUD/覆盖层（Phaser 用 `Scale.FIT` 等比缩放），画布正下方文档流内放 `#story-bar` 横条（**固定高 `46px`**，字号 13px、行高 17px、内边距 5px 10px，居中白字暖金顶边，**无 `opacity:0` 起始动画**）。窄屏媒体查询 `@media (max-width:560px)` 将字号调为 10.5px、行高 15px，两行 30px 放进 34px 内容盒充裕。横条在空闲/未播字幕时保留同一 46px 槽位显示为暗色灯纹空槽（绝不切换 `display:none`）——这样字幕弹出与消失**不会触发 Phaser `Scale.FIT` 重算画布高度**，跳跃途中画面绝不缩放跳动。字幕横条在画布外，也**永远不会挡住跑酷视线**，因此排队 C 播完立即接下一项、不需要等落地或 rest 间隔。
- **两态状态机**（实现于 `src/ui/story-bar.ts` 的 `StoryBar` 类实例，字段全带 `this.`）：
  - 字段：`uiState: 'idle' | 'show'`、`timer: number`、`queue: number[]`（FIFO 存待播 C 序号 0/1）、`currentKind: 's' | 'c' | null`、`runShown: Set<number>`（当局已播去重）、`storyShown: boolean`（本实例是否已处理过开场 S——构造时即置 `true`，若开关开启才在首帧播 S 并把 `currentKind` 设为 `'s'`；这样即使开局关字幕、中途再打开字幕也绝不会在半路补播 S）。
  - **C 映射唯一规则**：关卡加载时取出全部 2 盏 C 的格子坐标，按 **x 升序、若 x 相同按 y 降序** 排序：第 1 个绑 `echoes[0]`（idx 0）、第 2 个绑 `echoes[1]`（idx 1）。只在灯柱首次由未点亮变为点亮的激活边沿触发一次；若 `!runShown.has(idx) && !queue.includes(idx)` 则入 `queue` 尾部，并在柱顶冒一小撮金色星芒（沿用现有星芒特效）。
  - **唯一开播函数 `startNext()`**（无论 S 计时结束、C 计时结束还是 idle 状态，续播全部调这一个方法，杜绝两处取队列口径不一）：
    1. 若字幕开关关闭 → `hideBar()` 并 return（队列保持清空态由开关逻辑保证）。
    2. 从 `queue.shift()` 取出队首 `idx`（无则保持 idle 并隐藏横条）。**同一个函数内原子完成**：`runShown.add(idx)` → 若 `Save.data.journalEchoIds` 不含 `${levelId}:c:${idx}` 则加入 → `Save.persistDebounced()`（防抖 150ms 异步落盘，避免精准跳跃途中同步 localStorage 写盘卡顿）→ 置 `currentKind='c'`、`uiState='show'`、`timer=4.5` → 填充双语当前语言文本并显示横条。灯志可见性**永远只查 `journalEchoIds`** 这一个数组。
  - **更新循环（Phaser 场景 update 的 dt，暂停不走）**：开关关闭时执行 `clearPlayback()`（清 `queue`、置 `uiState='idle'; timer=0; currentKind=null; hideBar()`）并 return。开关开启且 `uiState==='show'` 时 `timer -= dt`，归零后隐藏当前条、复位 `uiState='idle'; timer=0; currentKind=null` 并**立即调用 `startNext()`**。若处于 idle 且有队列项也调 `startNext()`。
  - **死亡**：正在播的文本直接结束（复位 `uiState/timer/currentKind` 并 `hideBar()`），未播的 `queue` 保留，下一帧 `startNext()` 继续播。已开始的 C 早已写入 `journalEchoIds`，灯志可读。
  - **到达 E 通关**：把本关 idx 0 和 1 对应的 `journalEchoIds` **全部写入存档**并 `Save.persist()`（立即落盘），清空 `queue` 并完整复位 `uiState='idle'; timer=0; currentKind=null`、`hideBar()`（不留尾计时器）。结算页小字提示「本关全部灯柱回响已开放，可在灯志查阅」——提示语如实写「开放查阅」而不谎称逐条已播看过。
  - **重开本关**：只有场景重启（重进本关、暂停菜单点「重新开始」、下一关切换）才重建字幕器实例（`runShown`/`queue` 清空、`storyShown` 重新按开关处理）；按 R 键或死亡触刺走的是引擎原有 `world.kill()` 检查点复活（与触刺完全同一行为），不会清空当局 `coinsTaken` 或灯柱点亮状态。
  - **字幕开关伪代码**（设置项 `Settings.storySubtitles`，默认 true，与 `StoryBar.applyToggle(on)` 一致）：
    ```ts
    function applyToggle(on: boolean): void {
      if (!on) {
        this.hideBar();
        this.queue.length = 0;
        this.uiState = 'idle';
        this.timer = 0;
        this.currentKind = null;
        this.storyShown = true; // 重开开关时绝不补播开场 S
      }
    }
    ```
    开 → 开只恢复正常接收后续 C 触发；未播的 C 若通关会统一全解锁进灯志。E 结算文案与后记不受开关影响。

## 八、灯志、图鉴与星级荣誉章

- **灯志（Chronicle）面板**：从标题菜单、暂停菜单和通关结算页均可进入，遵循 Celeste 菜单规则（↑↓ 移动焦点、C/Enter 确认、X/Esc 返回上级，面板无 `opacity:0` 默认动画，窄屏面板可纵向滚动）。
  - 「关卡回声」页签：按 12 关列出已解锁关卡的 S 引语与 E 故事（已通关显示 E 全文），每条 C 回响只在 `journalEchoIds` 包含对应 key 时显示正文（未解锁显示「未开放」占位，已开放未播显示正文并标「灯志已开放」）。这样玩家即便漏踩 C 通关也能补齐本关文本，不必强迫回刷。
  - 「图鉴与信物」页签：展示下方 7 条灯志档案与图鉴词条（含像素图标或霜偶图）。词条可见条件为 `Save.data.unlocked >= entry.unlockIndex`（即玩家解锁进度到达对应关卡；例如柏叔信全文在第 6 关解锁时开放——对应第 6 关拆信节点）。霜偶词条附带一只可切换播放的霜偶像素动画预览（蛰伏两帧 / 蓄力前扑 / 碎裂三态演示按钮，纯展示不涉战斗数值），为未来战斗留好图鉴与素材接口。
- **星级荣誉章**：用 `p2-contracts.ts` 的 `StarCriteria` 结构（每关 `targetMs` 速通阈值、`requiredCoins = 6`、`requireNoDeath = true`）在结算与选关卡片上计算并展示纯荣誉小标签「疾风」「拾穗」「不折」，无数值加成、不卡解锁。

## 九、金币商店、钱包守恒与一次性存档迁移

- **固定币池与坐标键**：12 关每关恰 6 枚共 **72 枚**，全放主路安全站立格（不贴尖刺、不在沟底）。每枚币生成坐标键 `coinKey = levelId + '@' + tileX + ',' + tileY`。
- **当局与钱包口径**：
  - `coinsTaken`（HUD 的 runCoins 与结算「金币 x/6」）沿用引擎当前已拾格计数；`Coin.taken` 一旦置真**死亡复活后不会重生金币格**，所以死亡复活绝不重复刷当局金币；按 R 或死亡都走同一复活语义（完整重开只发生在场景重启时）。
  - 主线 `walletCoins` 只在 `collectedCoinIds` 尚未包含该 `coinKey` 时 +1，同时把 `coinKey` 推入 `collectedCoinIds` 并 `Save.persistDebounced()`。重复拾取（例如重进旧关）仍正常加当局 `coinsTaken` 供结算与「拾穗」章使用，但**不重复加钱包**。无限模式拾币只加当局 `coinsTaken`，绝不碰 `walletCoins` 与 `collectedCoinIds`。
- **加载守恒修复**（存档 `Save.data` 读取时执行）：
  1. `collectedCoinIds` 过滤为当前 12 关真实存在的币坐标键集合并去重；
  2. `purchasedIds` 过滤为已知商店 SKU（3 皮肤 + 3 摆件）并去重；
  3. `walletCoins` 重算为 `max(0, 有效唯一已捡币数 − 已购 SKU 价格总和)`（所有字段非数组/非数字时安全回退默认，杜绝刷币与负数余额）；若发生修正立即持久化。
- **一次性战役迁移（`campaignTag`）**：存档新增 `campaignTag?: string`。本作品将旧 8 张试验内置图整体替换为新的 12 关强剧情战役（世界观与关卡全新），因此首次加载当 `campaignTag !== 'dusk-moss-story'` 时只执行一次迁移：清理 `levels` 中非新 12 个 `id` 的旧关卡记录、把 `unlocked`（已核实为 0-based 最大已解锁下标）重置为 **0**、写入 `campaignTag = 'dusk-moss-story'` 并立即 `Save.persist()`。`collectedCoinIds` 与 `walletCoins` 是本次战役全新字段，不存在覆盖老版货币余额的问题。之后再启动标志匹配绝不重复迁移。语言、音量、键位等设置在独立键 `pixel_parkour_settings_v1` 中完全不受影响。
- **灯器小铺（固定总价 48 币，币池 72，容错 24 枚）**：
  - 皮肤染色 3 款各 **12 币**（小计 36）：「初霁橙」「苔青影」「霜原白」，另提供已默认拥有的「原色残影」可随时免费切换装备。装备效果只改变冲刺残影与落地/脚步星火的颜色（`trailHex`），`tintHex` 仅作商店色卡展示——**绝不整体染色主角精灵，浅色面具、靛蓝披风、暖橘围巾外观承诺完全保留**。
  - 纪念摆件 3 款各 **4 币**（小计 12）：「公灯」「旧灯罩」「铜哨架」，使用专门绘制的像素图标在商店橱窗陈列架上摆出来展示（已购摆件显示在橱窗，未购显示暗色轮廓或空位）。
  - 全商店总价 `SHOP_TOTAL_COST` 在代码里直接求和断言为 **48**（36+12），玩家即使漏捡 24 枚币也能买齐全部商品；普通玩家顺路拾 40 枚可按喜好组合（例如 2 款皮肤 24 币 + 2 件摆件 8 币 = 32 币，共 4 件；或 1 款皮肤 12 + 3 件摆件 12 = 24 币，共 4 件）。购买校验余额充足且未购，原子扣款并入已购、一次 `Save.persist()` 落盘；皮肤支持购买后即时装备。主线结局、后记与灯志结局文本**没有任何金币门槛**。

## 十、工程契约、美术扩充与诚实边界

1. **剧情数据解耦挂载**：`src/core/story-data.ts` 按 `meta.id` 提供文案与触发带配置，不改 `LevelMeta`/`LevelData` 接口；程序生成图与编辑器图 `getStoryById` 返回 undefined，自动不挂字幕、不出商店摆件。
2. **Forge 素材扩充管线**：本地平级安装并集成 `agent-sprite-forge` 五个技能（`codeart2d`、`generate2dsprite`、`generate2dmap`、`generate2dmedia`、`video2dsprite`）至 `~/.workbuddy/skills/`，经 `forge_doctor.py` 校验 5 技能齐备、共享 vendored 文件一致、numpy/Pillow/scipy 依赖通过。美术由 `art_src/scripts/build_story_sprites.py` 以共享暮色调色板编写 `codeart2d.pixelspec.v1` 规格，调用技能官方 `render_pixelspec.py` 渲染、再用 `pixel_qa.py --strict` 验证 0 半透明像素与 0 越调色板颜色后打包为：
   - `public/assets/art/story-icons.png`（16 帧 32×32 横向精灵表）：人物/面具徽章、火种结、铜哨纸、刻刀、封蜡信、阀位图、回声铜芯、苔籽、日晷环、3 款商店摆件、星徽；
   - `public/assets/art/story-props.png`（12 帧 32×32）：常亮驿灯管口、刻刀石龛、铁柜、风动图柜、排压铜盘、蒸汽阀表、暖铜管、三铃架、断桥碑、铜链铁闸、外环传动杆、主杆撑爪座；
   - `public/assets/art/frost-husk.png`（6 帧 32×32 霜偶序列）：蛰伏两帧、蓄力、前扑、裂解、碎散（游戏内关卡用于远景休眠冰壳残像，灯志图鉴内做动态图鉴展示，未来战斗可直接复用）。
   既有 `hero-sheet.png`（64×64×9 帧）与 `world-atlas.png` 帧完全不变，新素材独立精灵表由 `levelArt.ts` 预载。
3. **三重门禁实测基线**：12 张内置图全部实测通过 `validateGrid`（0 错误、C 均落在实心支撑面上）、`measureMap`（`eReachable === true` 且 `coverage >= 0.75`，实测范围 79.6%–100%）与 `simulateGrid`（`reached && deaths === 0`）。已并入 `npm run check` 的地图校验脚本与专门的 `scripts/check-story.mjs`（校验关卡数、id 顺序、C/币数、文案长度、触发带割集与商店算术）。关于覆盖率口径：`coverage = viableTiles / standTiles`，其中 `standTiles` 为路线图中全部可站立瓦片数，`viableTiles` 为从 S 可达连通图覆盖到的可站立瓦片数（详情见 `src/core/metrics.ts` 与 `route-graph.ts`）。蹬墙跳/墙滑在断塔与门闩堡场景中可直接使用，主线同时铺有宽台保证新手与 bot 可通（hint 文案与实际通路一致，不强迫悬空炫技）。
4. **长庚物理与感知边界**：三年未离内闸热压座（第 8 关松手直腰但未出内闸，第 12 关合闸锁扣落扣后才从侧门出到外环台——发生在结算文本叙述内）；远程只用铜链与扳手敲管；只听铜管传声（判断燧靠脚步、呼吸与主动说话）。
5. **诚实呈现边界**：本作叙事以画布外短字幕、铜芯录音回响与结算故事栏承载，无强制中途运镜、无语音配音、无实时剧情战斗。触 E 后引擎进入通关态并停止关卡物理推进，因此第 12 关高潮采用「触 E 后三声铃音效 + 屏幕暖金晨光渐变 + 结算栏 E12 与两段后记连续阅读」呈现（玩家可随时按键进入下一幕/选关，不会锁在不可跳过动画里）。灯器小铺摆件陈列于商店橱窗、不挤占关卡平台；皮肤只改残影与星火色；未来加入战斗时，霜偶前摇/扑击/碎裂帧与既有冲刺/下冲动作及预留敌源设定可直接接入。
