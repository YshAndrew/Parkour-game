/**
 * 构造 12 张内置剧情地图并实跑项目三重门禁 + 关键触发带割集验证。
 * 运行：node art_src/story/build_maps.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateGrid } from '../../src/core/validate.ts';
import { measureMap } from '../../src/core/metrics.ts';
import { simulateGrid } from '../../src/core/simulate.ts';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const MAP_DIR = path.join(ROOT, 'src/levels/maps');

const PROPS = {
  everlamp: 0, relicNiche: 1, locker: 2, mapCabinet: 3, purgePlate: 4, steamVent: 5,
  pipeBridge: 6, gateBell: 7, stoneTablet: 8, chainShutter: 9, outerLever: 10, mainLeverBrace: 11,
};

class Builder {
  constructor(W, H) {
    this.W = W; this.H = H;
    this.g = Array.from({ length: H }, () => Array(W).fill('.'));
    this.metaExtra = { relicTriggers: [], furnaceTriggers: [], props: [], huskDecor: [] };
  }
  px(x, y, ch) { if (x >= 0 && x < this.W && y >= 0 && y < this.H) this.g[y][x] = ch; }
  get(x, y) { return (y >= 0 && y < this.H && x >= 0 && x < this.W) ? this.g[y][x] : '.'; }
  rect(x0, y0, x1, y1, ch) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.px(x, y, ch); }
  ground(x0, x1, topRow) { this.rect(x0, topRow, x1, this.H - 1, '#'); }
  ledge(x, topRow, w, thick = 2) { this.rect(x, topRow, x + w - 1, topRow + thick - 1, '#'); }
  tunnel(x0, x1, floorTop) {
    this.ground(x0, x1, floorTop);
    // 岩顶一直封到第 0 行 → 隧道上方没有任何可站立绕行面
    this.rect(x0, 0, x1, floorTop - 4, '#');
    return { floorTop, x0, x1 };
  }
  relicTrigger(t, kind, bandX0, bandX1, propFrame, propTx) {
    this.metaExtra.relicTriggers.push({
      kind, x0: bandX0, x1: bandX1, floorY: t.floorTop, tunnelX0: t.x0, tunnelX1: t.x1,
    });
    this.prop(propFrame, propTx, t.floorTop - 1);
  }
  furnace(t, index, plateTx, bandX0, bandX1) {
    this.metaExtra.furnaceTriggers.push({
      index, x0: bandX0, x1: bandX1, floorY: t.floorTop,
    });
    this.prop(PROPS.purgePlate, plateTx, t.floorTop - 1);
  }
  prop(frame, tx, standRowY) {
    this.metaExtra.props.push({ frame, tx, ty: standRowY });
  }
  husk(tx, standRowY) { this.metaExtra.huskDecor.push({ tx, ty: standRowY }); }
  place(ch, tx, floorTop) {
    if (this.get(tx, floorTop) !== '#' && this.get(tx, floorTop) !== '=') {
      throw new Error(`No support under ${ch} at (${tx},${floorTop - 1}): got ${this.get(tx, floorTop)}`);
    }
    const y = floorTop - 1;
    const cur = this.get(tx, y);
    if (cur !== '.' && cur !== ch) throw new Error(`Overlap placing ${ch} at (${tx},${y}) over ${cur}`);
    this.px(tx, y, ch);
  }
  stairs(xStart, yStartTop, count, w = 6, rise = 2, gapX = 1, dir = 1) {
    // returns list of {x, top} non-overlapping platforms stepping up
    const list = [];
    let x = xStart, top = yStartTop;
    for (let i = 0; i < count; i++) {
      x = dir === 1 ? x : x - (w + gapX) + (i === 0 ? w + gapX : 0);
      // simpler explicit progression handled by caller via stairRun
      list.push({ x, top });
    }
    return list;
  }
  stairRun(startX, startTop, steps, { w = 6, rise = 2, gapX = 1, dir = 1 } = {}) {
    const out = [];
    let cx = startX;
    let cy = startTop;
    for (let i = 0; i < steps; i++) {
      cx = i === 0 ? startX : (dir === 1 ? cx + w + gapX : cx - w - gapX);
      cy = cy - rise;
      this.ledge(cx, cy, w, 2);
      out.push({ x: cx, top: cy, w });
    }
    return out;
  }
  rows() { return this.g.map((r) => r.join('')); }
}

const SPECS = [];

function addSpec(cfg, builderFn) {
  const b = new Builder(cfg.W, cfg.H);
  builderFn(b);
  SPECS.push({ cfg, b });
}

// 1. 苔林外驿：跑跳入门，12 格平地起点，稀疏尖刺，无 B 无强制冲刺
addSpec({
  file: '01-moss-outpost.ts', id: 'moss-outpost', theme: 'forest', W: 88, H: 18,
  name: '第一关：苔林外驿', nameEn: 'Stage 1: Moss Outpost',
  hint: '按 {jump} 跳过尖刺，点亮灯柱留复活点',
  hintEn: 'Press {jump} to jump over spikes; light lantern posts to save your spot',
}, (b) => {
  b.ground(0, 87, 14);
  // 稀疏 1~3 格尖刺（坐实地面 row 14）
  b.rect(21, 13, 22, 13, '^');
  b.rect(41, 13, 42, 13, '^');
  b.rect(60, 13, 62, 13, '^');
  b.place('S', 2, 14);
  b.place('C', 13, 14);
  b.place('C', 49, 14);
  b.place('E', 84, 14);
  b.prop(PROPS.everlamp, 82, 13);
  for (const x of [8, 27, 35, 46, 68, 77]) b.place('o', x, 14);
});

// 2. 断拱深坑：单向板、安全浅沟冲刺（浅沟底只低 2 格绝不困人）、断桥刻字碑
addSpec({
  file: '02-broken-arches.ts', id: 'broken-arches', theme: 'forest', W: 96, H: 18,
  name: '第二关：断拱深坑', nameEn: 'Stage 2: Broken Arches',
  hint: '按 {dash} 冲刺过沟；按 {down}+{jump} 下穿单向板',
  hintEn: 'Press {dash} to dash across gaps; {down}+{jump} drops through one-way platforms',
}, (b) => {
  // 全局底岩 row 17..18，主路面 row 14；浅沟底为 row 16（只深 2 格，随时能跳回主路）
  b.ground(0, 95, 17);
  b.ground(0, 23, 14); b.ground(29, 54, 14); b.ground(61, 95, 14);
  // 沟 24..28（5格宽）、55..60（6格宽）为 2~3 格深沟
  b.rect(24, 16, 28, 16, '#'); // 沟底 row16（顶面 row16 → 低 2 格）
  b.rect(55, 16, 60, 16, '#');
  b.ground(24, 28, 16); b.ground(55, 60, 16);
  // 单向板 `=` 横在沟上方：可直接跑跳穿板过沟，也可下穿到沟底
  b.ledge(24, 13, 5, 1); // 用 '=' 重写
  for (let x = 24; x <= 28; x++) b.px(x, 13, '=');
  for (let x = 55; x <= 60; x++) b.px(x, 13, '=');
  // 沟侧额外 '=' 支线台与 `-` 纯装饰木梁
  b.rect(36, 10, 40, 10, '=');
  b.rect(68, 10, 73, 10, '=');
  b.rect(16, 9, 20, 9, '-'); b.rect(76, 9, 80, 9, '-');
  b.place('S', 2, 14);
  b.place('C', 14, 14); b.place('C', 47, 14);
  b.prop(PROPS.stoneTablet, 19, 13);
  b.prop(PROPS.everlamp, 89, 13);
  b.place('E', 92, 14);
  for (const x of [8, 31, 43, 52, 65, 83]) b.place('o', x, 14);
});

// 3. 冷窟热息：岩浆 + 弹跳板 B 宽落台 + 刻刀与双管草图必经隧道
addSpec({
  file: '03-cold-moss-vein.ts', id: 'cold-moss-vein', theme: 'cave', W: 96, H: 20,
  name: '第三关：冷窟热息', nameEn: 'Stage 3: Cold Cavern, Hot Breath',
  hint: '踩弹跳板过岩浆，落点选宽台',
  hintEn: 'Use bounce pads over magma and land on wide ledges',
}, (b) => {
  b.ground(0, 95, 17);
  b.rect(0, 16, 95, 16, '~'); // 岩浆海 row16
  // 主路面 row 13（standing row 12），分四段宽台
  b.ground(0, 23, 13);
  b.ground(31, 68, 13); // B 落台 → 刻刀走廊都在这整段宽台
  b.ground(75, 95, 13);
  // 连接小段木桥单向台使无 B 跳法也有路（可选），主考 B
  for (let x = 24; x <= 27; x++) b.px(x, 13, '=');
  for (let x = 69; x <= 72; x++) b.px(x, 13, '=');
  // B 弹跳板放在第一段与第二段起点（弹跳板顶净空到第0行均无遮挡）
  b.place('B', 19, 13);
  b.place('B', 76, 13); // 放在后段偏右作为可选弹跳乐子？第三个 B 保持前段后宽台
  b.px(76, 12, '.'); // 清掉多余 B，避免顶上撞或误飞
  // 中间补一段岩浆池跨沟（跳跃/B）
  b.rect(46, 12, 47, 12, '.'); b.rect(46, 13, 47, 13, '~'); b.rect(46, 14, 47, 16, '~');
  // 刻刀与草图封闭走廊：x=51..65，floorTop=13
  const t = b.tunnel(51, 65, 13);
  b.relicTrigger(t, 'chisel', 54, 58, PROPS.relicNiche, 56);
  b.prop(PROPS.pipeBridge, 61, 12);
  b.place('S', 2, 13);
  b.place('C', 10, 13); b.place('C', 72, 13);
  b.prop(PROPS.everlamp, 91, 12);
  b.place('E', 93, 13);
  for (const x of [7, 16, 35, 42, 60, 84]) {
    if (b.get(x, 12) === '.') b.place('o', x, 13);
  }
  b.husk(24, 16); // 远处冰壳残像（放在下方岩沿安全装饰）→ 放到 row16 上方可能碰岩浆视觉，改在主路旁地面
  b.metaExtra.huskDecor = [{ tx: 66, ty: 12 }];
});

// 4. 望霞断塔：斜向宽台攀升 + 铁闸铜链封直梯主景 + 蹬墙井旁路宽台
addSpec({
  file: '04-sky-spire-gate.ts', id: 'sky-spire-gate', theme: 'sky', W: 88, H: 28,
  name: '第四关：望霞断塔', nameEn: 'Stage 4: Duskwatch Spire',
  hint: '贴墙滑跳或踩宽台绕上断塔顶',
  hintEn: 'Wall-jump or take the wide ledges up the broken spire',
}, (b) => {
  b.ground(0, 87, 25);
  // 底层直梯口铁闸基石（仅 1 格高可一步跨上）+ 铜链铁闸图腾在闸侧不挡路，主路踩宽台绕行
  b.ledge(13, 24, 3, 1);
  b.prop(PROPS.chainShutter, 11, 24);
  // 第一段绕闸宽台（非叠头斜梯：宽 7、rise 2、净距 1~2）
  b.ledge(16, 23, 7);
  b.ledge(25, 21, 7);
  b.ledge(34, 19, 9); // 中段宽台 1：C1
  // 第二段阶梯攀升
  b.ledge(45, 17, 7);
  b.ledge(54, 15, 7);
  b.ledge(63, 13, 9); // 中段宽台 2：C2
  // 蹬墙井段：支撑石柱从宽台向下延伸（绝不挡上方跳跃），两侧立壁在路线外侧
  b.rect(73, 12, 74, 24, '#'); // 支撑墩（从上方 E 台下伸到地底）
  b.ledge(74, 11, 6);
  // 顶部 E 大露台（x=78..87 row 8，右端实心护墙防冲出图外）
  b.ledge(80, 9, 8);
  b.rect(87, 0, 87, 27, '#');
  b.place('S', 2, 25);
  b.place('C', 37, 19); b.place('C', 67, 13);
  b.prop(PROPS.everlamp, 80, 8); // E 台 row9 顶 → standing row 8
  b.place('E', 84, 9);
  for (const [x, f] of [[7, 25], [19, 23], [28, 21], [48, 17], [57, 15], [76, 11]]) {
    if (b.get(x, f - 1) === '.') b.place('o', x, f);
  }
});

// 5. 磁轨浮岛：固定宽台主路 + 少量 4 格沟（带 2 格深安全沟底）+ M 小支线 + 铜哨铁柜必经隧道
addSpec({
  file: '05-ore-drift-isles.ts', id: 'ore-drift-isles', theme: 'sky', W: 100, H: 20,
  name: '第五关：磁轨浮岛', nameEn: 'Stage 5: Drifting Ore Isles',
  hint: '主线走固定宽台，{dash} 过浮岛断口',
  hintEn: 'Take the fixed wide ledges and press {dash} across island gaps',
}, (b) => {
  b.ground(0, 99, 17);
  b.ground(0, 29, 14);
  b.ground(34, 61, 14); // 30..33 沟（深 3 到 row17 → 把沟底抬到 row16 仅深2）
  b.ground(67, 99, 14);
  b.ground(30, 33, 16); b.ground(62, 66, 16);
  // M 移动平台只放高处小支线（主路完全走地面固定宽台）
  b.px(32, 10, 'M'); b.px(64, 10, 'm');
  // 铁柜封闭隧道 x=41..56（在第二段宽台 34..61 上）
  const t = b.tunnel(41, 56, 14);
  thisBox: {
    b.metaExtra.relicTriggers.push({ kind: 'locker', x0: 44, x1: 48, floorY: 14 });
    b.prop(PROPS.locker, 46, 13);
  }
  b.place('S', 2, 14);
  b.place('C', 12, 14); b.place('C', 75, 14);
  b.prop(PROPS.everlamp, 93, 13);
  b.place('E', 96, 14);
  for (const x of [8, 22, 37, 52, 70, 86]) {
    if (b.get(x, 13) === '.') b.place('o', x, 14);
  }
  b.husk(27, 13); b.husk(80, 13);
});

// 6. 风吼峡道：加速带 `>` + 适中冲刺沟（带浅沟底零困人）+ 拆随身信
addSpec({
  file: '06-gale-canyon.ts', id: 'gale-canyon', theme: 'forest', W: 104, H: 20,
  name: '第六关：风吼峡道', nameEn: 'Stage 6: Gale Canyon',
  hint: '踩加速带提速，接 {dash} 跨宽沟',
  hintEn: 'Ride boost strips, then press {dash} to cross wide gaps',
}, (b) => {
  b.ground(0, 103, 17);
  // 主路面 row 14；三段浅沟 x=26..31 (6), 52..57 (6), 78..84 (7? 收到6 → 78..83)
  b.ground(0, 25, 14); b.ground(32, 51, 14); b.ground(58, 77, 14); b.ground(84, 103, 14);
  b.ground(26, 31, 16); b.ground(52, 57, 16); b.ground(78, 83, 16);
  // 加速带放沟前平地 row 13（站格）
  for (const sx of [21, 22, 23, 47, 48, 49, 73, 74, 75]) b.px(sx, 13, '>');
  b.place('S', 2, 14);
  b.place('C', 13, 14); b.place('C', 64, 14);
  b.prop(PROPS.everlamp, 98, 13);
  b.place('E', 101, 14);
  for (const x of [8, 36, 44, 62, 69, 94]) {
    if (b.get(x, 13) === '.') b.place('o', x, 14);
  }
});

// 7. 蚀铁深窟：1~3 格尖刺短跳 + ≥7 格宽安全踏台 + ≥4 格净空
addSpec({
  file: '07-rusted-quench-works.ts', id: 'rusted-quench-works', theme: 'cave', W: 96, H: 18,
  name: '第七关：蚀铁深窟', nameEn: 'Stage 7: Rusted Quench Works',
  hint: '轻点 {jump} 短跳过铁齿，踩稳宽踏台',
  hintEn: 'Tap {jump} for short hops over spikes and land on wide ledges',
}, (b) => {
  b.ground(0, 95, 13);
  const spikes = [[18, 2], [29, 1], [40, 3], [53, 2], [65, 1], [77, 2]];
  for (const [x, w] of spikes) b.rect(x, 12, x + w - 1, 12, '^');
  // 小石墩台（可选站高看路，主路地面平推也可）
  b.rect(22, 10, 25, 10, '=');
  b.rect(58, 10, 61, 10, '=');
  b.place('S', 2, 13);
  b.place('C', 11, 13); b.place('C', 70, 13);
  b.prop(PROPS.pipeBridge, 33, 12); b.prop(PROPS.steamVent, 71, 12);
  b.prop(PROPS.everlamp, 90, 12);
  b.place('E', 93, 13);
  for (const x of [7, 25, 36, 48, 60, 87]) {
    if (b.get(x, 12) === '.' && b.get(x + 1, 12) === '.') b.place('o', x, 13);
  }
  // 确保恰好 6 币（上面循环只放满足条件的）
  let coins = b.g.flat().filter((c) => c === 'o').length;
  if (coins !== 6) throw new Error('L7 coin count ' + coins);
  b.husk(84, 12);
});

// 8. 壁跃门闩：开局必经图柜风动管走廊 → 宽台绕三道铁闸 → 总泄压阀/撑爪旁终点 E
addSpec({
  file: '08-bolt-citadel.ts', id: 'bolt-citadel', theme: 'cave', W: 94, H: 22,
  name: '第八关：壁跃门闩', nameEn: 'Stage 8: Bolted Citadel',
  hint: '沿宽台绕过铁闸，稳步推进到金拱',
  hintEn: 'Take the wide ledges past the iron gates to reach the golden arch',
}, (b) => {
  b.ground(0, 93, 19);
  b.ground(0, 30, 18);
  // 开局平地 + 图柜封闭走廊 x=10..30，floorTop=18（站 row17）
  const t = b.tunnel(10, 30, 18);
  b.relicTrigger(t, 'valve-map', 15, 21, PROPS.mapCabinet, 19);
  b.prop(PROPS.pipeBridge, 26, 17);
  b.ledge(33, 16, 7);
  b.prop(PROPS.chainShutter, 31, 18);
  b.ledge(42, 14, 7);
  b.ledge(51, 12, 8); // 中宽台（C2）
  b.prop(PROPS.chainShutter, 52, 11);
  b.ledge(61, 10, 7);
  b.ledge(70, 8, 7);
  // 终点总阀大厅宽台（row 8 → 连到高台 row 8）
  b.ledge(79, 8, 14, 2);
  b.prop(PROPS.mainLeverBrace, 83, 7);
  b.prop(PROPS.steamVent, 87, 7);
  b.prop(PROPS.everlamp, 89, 7);
  b.place('S', 2, 18);
  b.place('C', 5, 18); b.place('C', 55, 12);
  b.place('E', 91, 8);
  for (const [x, f] of [[35, 16], [45, 14], [58, 12], [64, 10], [73, 8], [85, 8]]) {
    if (b.get(x, f - 1) === '.') b.place('o', x, f);
  }
  b.husk(23, 17);
});

// 9. 三炉铸坊：三段封闭炉区走廊（排压铜盘全断面必经）+ 间区宽台/小障碍
addSpec({
  file: '09-three-furnace-foundry.ts', id: 'three-furnace-foundry', theme: 'cave', W: 124, H: 20,
  name: '第九关：三炉铸坊', nameEn: 'Stage 9: Three-Furnace Foundry',
  hint: '踩亮排压铜盘引热，宽台稳步前进',
  hintEn: 'Cross the purge plates to vent heat and push forward on wide ledges',
}, (b) => {
  b.ground(0, 123, 15);
  // 三座炉区走廊：floorTop=15（站 row14，内部开放 row12..14）
  const t1 = b.tunnel(16, 38, 15);
  const t2 = b.tunnel(50, 72, 15);
  const t3 = b.tunnel(84, 106, 15);
  b.furnace(t1, 0, 27, 24, 30);
  b.furnace(t2, 1, 61, 58, 64);
  b.furnace(t3, 2, 95, 92, 98);
  // 炉后背景铜管亮温装饰（地面安全处旁侧，不影响路线）
  b.prop(PROPS.steamVent, 32, 14);
  b.prop(PROPS.steamVent, 66, 14);
  b.prop(PROPS.steamVent, 100, 14);
  // 间区小障碍（尖刺 2 格宽，前后 ≥6 格平地助跑）与可选 `=` 高台
  b.rect(43, 14, 44, 14, '^');
  b.rect(77, 14, 78, 14, '^');
  b.rect(40, 10, 45, 10, '=');
  b.rect(74, 10, 79, 10, '=');
  b.place('S', 2, 15);
  b.place('C', 9, 15); b.place('C', 112, 15);
  b.prop(PROPS.everlamp, 117, 14);
  b.place('E', 120, 15);
  for (const x of [6, 21, 54, 88, 109, 116]) {
    if (b.get(x, 14) === '.') b.place('o', x, 15);
  }
});

// 10. 霜风悬廊：无风方案定稿 —— 地面加速带 + 适中浅沟冲刺（S/E/C 零风场假设）
addSpec({
  file: '10-frostwind-viaduct.ts', id: 'frostwind-viaduct', theme: 'sky', W: 110, H: 20,
  name: '第十关：霜风悬廊', nameEn: 'Stage 10: Frostwind Viaduct',
  hint: '踩加速带接 {dash}，越过宽沟',
  hintEn: 'Chain boost strips into {dash} dashes across wide gaps',
}, (b) => {
  b.ground(0, 109, 17);
  b.ground(0, 23, 14);
  b.ground(30, 49, 14);
  b.ground(56, 75, 14);
  b.ground(82, 109, 14);
  b.ground(24, 29, 16); b.ground(50, 55, 16); b.ground(76, 81, 16);
  for (const sx of [19, 20, 21, 45, 46, 47, 71, 72, 73]) b.px(sx, 13, '>');
  // 单向板装饰桥在沟内中高处（可跑上面也可走下面，绝不封主路）
  b.rect(25, 11, 28, 11, '=');
  b.rect(51, 11, 54, 11, '=');
  b.rect(77, 11, 80, 11, '=');
  b.prop(PROPS.steamVent, 6, 13);
  b.prop(PROPS.pipeBridge, 10, 13);
  b.place('S', 3, 14);
  b.place('C', 14, 14); b.place('C', 63, 14);
  b.prop(PROPS.everlamp, 103, 13);
  b.place('E', 106, 14);
  for (const x of [8, 34, 40, 60, 68, 94]) {
    if (b.get(x, 13) === '.' && b.get(x, 13) !== '>') b.place('o', x, 14);
  }
});

// 11. 登日长阶：大型垂直攀升（宽台阶梯 + 歇脚台弹跳板 + 下行支撑石柱）→ 外环露台 E + 常亮灯
addSpec({
  file: '11-sunward-ascent.ts', id: 'sunward-ascent', theme: 'sky', W: 88, H: 30,
  name: '第十一关：登日长阶', nameEn: 'Stage 11: Sunward Ascent',
  hint: '踩稳宽台与歇脚台，沿长阶登上露台',
  hintEn: 'Climb the wide ledges and rest terraces up to the high terrace',
}, (b) => {
  b.ground(0, 34, 28);
  b.ledge(8, 26, 6);
  b.ledge(15, 24, 6);
  b.ledge(22, 22, 10); // 歇脚台 A（C1）
  b.ledge(34, 20, 6);
  b.ledge(42, 18, 6);
  b.ledge(50, 16, 10); // 歇脚台 B（C2）row16 站 row15
  b.ledge(62, 14, 6);
  b.ledge(70, 12, 6);
  b.ledge(77, 10, 11, 2); // 顶部外环露台 E 大宽台（x=77..87 row 10）
  b.rect(25, 24, 26, 27, '#'); b.rect(54, 18, 55, 27, '#');
  b.rect(87, 0, 87, 29, '#');
  b.prop(PROPS.everlamp, 81, 9);
  b.prop(PROPS.gateBell, 77, 9);
  b.place('S', 2, 28);
  b.place('C', 24, 22); b.place('C', 52, 16);
  b.place('E', 84, 10);
  for (const [x, f] of [[11, 26], [18, 24], [36, 20], [45, 18], [64, 14], [72, 12]]) {
    b.place('o', x, f);
  }
});

// 12. 潮律之门：配重道终考（加速带+适中冲刺沟+B 宽台支线）+ ≥12 格安全跑道进 E 金拱闸楼（外环传动杆+三铃在 E 旁）
addSpec({
  file: '12-tide-of-dawn-gate.ts', id: 'tide-of-dawn-gate', theme: 'sky', W: 108, H: 20,
  name: '第十二关：潮律之门', nameEn: 'Stage 12: Gate of the Turning Dawn',
  hint: '冲过最后险沟，稳稳跑进金拱闸楼',
  hintEn: 'Clear the last gaps and run into the golden gatehouse',
}, (b) => {
  b.ground(0, 107, 17);
  b.ground(0, 23, 14); b.ground(30, 51, 14); b.ground(59, 107, 14);
  b.ground(24, 29, 16); b.ground(52, 58, 16);
  b.px(20, 13, '>'); b.px(21, 13, '>'); b.px(22, 13, '>');
  // 弹跳宽台小支线（主路 row14 地面直接可通，B 上方净空足）
  b.place('B', 39, 14);
  b.ledge(36, 7, 10); // B 弹起到 row7 高台吃 2 币支线（非必经）→ 2 币放这里会降低 coverage？站格都可达，无碍
  b.rect(38, 6, 39, 6, 'o');
  b.px(38, 6, '.'); b.px(39, 6, '.'); // 保持全 6 币在主路安全线内，绝不让玩家为全币绕险
  b.px(38, 7, '#'); b.px(39, 7, '#');
  b.ledge(52, 11, 6, 1); // 清掉非 '=' 干扰？ledge 用 # 在沟上方 → 可踩，主路安全
  for (let x = 52; x <= 57; x++) { b.px(x, 11, '='); b.px(x, 12, '.'); }
  b.place('S', 2, 14);
  b.place('C', 12, 14); b.place('C', 67, 14);
  // 闸楼前 ≥14 格绝对平地安全跑道（x=91..107 无尖刺无障碍）
  b.prop(PROPS.gateBell, 96, 13);
  b.prop(PROPS.outerLever, 100, 13);
  b.prop(PROPS.everlamp, 103, 13);
  b.place('E', 105, 14);
  for (const x of [7, 33, 45, 63, 76, 88]) {
    if (b.get(x, 13) === '.' && b.get(x, 13) !== '>') b.place('o', x, 14);
  }
});

// ---- 写文件与三重门禁 ----
const oldFiles = fs.readdirSync(MAP_DIR).filter((f) => f.endsWith('.ts'));
const newFileNames = new Set(SPECS.map((s) => s.cfg.file));

let allOk = true;
const runtimeMeta = {};

for (const { cfg, b } of SPECS) {
  let rows = b.rows();
  const width = Math.max(...rows.map((r) => r.length));
  rows = rows.map((r) => r.padEnd(width, '.'));
  const v = validateGrid(rows);
  const mm = measureMap(rows);
  const sim = simulateGrid(rows);

  // 关键触发带割集验证：把触发带区间内部所有开放行堵成实心墙后，E 必须不可达
  const cutBands = [
    ...b.metaExtra.relicTriggers.map((t) => ({ x0: t.x0, x1: t.x1, floorY: t.floorY })),
    ...b.metaExtra.furnaceTriggers.map((t) => ({ x0: t.x0, x1: t.x1, floorY: t.floorY })),
  ];
  let cutOk = true;
  for (const band of cutBands) {
    const mod = b.rows().map((r) => r.padEnd(width, '.').split(''));
    for (let x = band.x0; x < band.x1; x++) {
      for (let y = 0; y < band.floorY; y++) {
        if (mod[y][x] !== '#') mod[y][x] = '#';
      }
    }
    const m2 = measureMap(mod.map((r) => r.join('')));
    if (m2.eReachable) cutOk = false;
  }

  const counts = {
    C: rows.join('').split('').filter((c) => c === 'C').length,
    o: rows.join('').split('').filter((c) => c === 'o').length,
    S: rows.join('').split('').filter((c) => c === 'S').length,
    E: rows.join('').split('').filter((c) => c === 'E').length,
  };
  const pass = v.ok && mm.eReachable && mm.coverage >= 0.75 && sim.reached && sim.deaths === 0 && cutOk &&
    counts.C === 2 && counts.o === 6 && counts.S === 1 && counts.E === 1;
  if (!pass) allOk = false;

  console.log(
    `${pass ? 'PASS' : 'FAIL'} ${cfg.file}  size=${width}x${rows.length} cov=${(mm.coverage * 100).toFixed(1)}% ` +
    `reach=${mm.eReachable} sim=${sim.reached}/${sim.deaths} (maxX=${Math.round(sim.maxX)}) cut=${cutOk} ` +
    `C=${counts.C} o=${counts.o} vIssues=${v.errors.length}` +
    (v.errors.length ? ' ERR=' + v.errors.map((e) => e.msg).join('; ') : '') +
    (counts.o !== 6 ? ' coinCount=' + counts.o : ''),
  );
  if (!sim.reached || sim.deaths > 0) console.log('   trace tail:', sim.trace.slice(-25).join(' '));

  if (true) {
    const metaLines = [
      `    theme: '${cfg.theme}',`,
      `    id: '${cfg.id}',`,
      `    name: '${cfg.name}',`,
      `    hint: '${cfg.hint}',`,
      `    nameEn: '${cfg.nameEn}',`,
      `    hintEn: "${cfg.hintEn.replace(/"/g, '\\"')}",`,
    ].join('\n');
    const gridLines = rows.map((r) => `    '${r}',`).join('\n');
    const ts = `import type { LevelData } from '../../core/map-format';\n\nconst level: LevelData = {\n  meta: {\n${metaLines}\n  },\n  grid: [\n${gridLines}\n  ],\n};\n\nexport default level;\n`;
    fs.writeFileSync(path.join(MAP_DIR, cfg.file), ts, 'utf8');
    runtimeMeta[cfg.id] = {
      ...b.metaExtra,
      stars: { targetMs: Math.max(30000, Math.round(width * 550)), requiredCoins: 6, requireNoDeath: true },
    };
  }
}

// 删除旧 8 张试验图（只删除不在新 12 文件名单中的内置图文件）
for (const f of oldFiles) {
  if (!newFileNames.has(f)) {
    fs.unlinkSync(path.join(MAP_DIR, f));
    console.log('removed old trial map:', f);
  }
}

fs.writeFileSync(path.join(ROOT, 'art_src/story/map-runtime.json'), JSON.stringify(runtimeMeta, null, 2), 'utf8');
if (!allOk) {
  console.error('Some maps failed gates — not exiting clean.');
  process.exit(1);
}
console.log('All 12 maps passed all gates + cut checks.');
