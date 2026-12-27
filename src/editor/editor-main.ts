/**
 * 编辑器入口：搭建 Phaser 实例、左侧瓦片面板、右侧属性/校验/仿真/保存面板，
 * 并在编辑器场景与试玩场景之间切换。
 */

import Phaser from 'phaser';
import { LevelRegistry } from '../levels/registry';
import { validateGrid } from '../core/validate.ts';
import { simulateGrid } from '../core/simulate.ts';
import { generateMap } from '../core/generator.ts';
import { buildRouteGraph } from '../core/route-graph.ts';
import type { RouteResult } from '../core/route-graph.ts';
import { EditorScene } from './editor-scene.ts';
import { Audio } from '../core/audio.ts';
import { PlayScene } from './play-scene.ts';
import { editorState, newLevel, setMeta, setPhysics, setRows, subscribe, width, height } from './state.ts';
import { DEFAULT_ENV } from '../core/physics-env.ts';
import type { PhysicsEnv } from '../core/physics-env.ts';
import { kindsToRows } from './tile-painter.ts';
import { openSaveDialog, isDev } from './save.ts';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'editor-canvas',
  backgroundColor: '#0e121d',
  pixelArt: true,
  roundPixels: true,
  width: 960,
  height: 540,
  scale: { mode: Phaser.Scale.FIT, autoCenter: Phaser.Scale.CENTER_BOTH },
  scene: [EditorScene, PlayScene],
});

// 调试句柄（浏览器冒烟测试用，可删除）
declare global {
  interface Window {
    __parkourEditor?: { game: Phaser.Game };
  }
}
window.__parkourEditor = { game };

const $ = (id: string): HTMLElement => document.getElementById(id)!;

// ---------- Toast ----------

function toast(msg: string, kind: 'success' | 'error' | '' = '') {
  const root = document.getElementById('toast-root');
  if (!root) return;
  const el = document.createElement('div');
  el.className = 'toast' + (kind ? ` ${kind}` : '');
  el.textContent = msg;
  root.appendChild(el);
  setTimeout(() => el.remove(), 2800);
}

// ---------- 工具面板 ----------

interface ToolDef {
  ch: string;
  label: string;
  color: string;
}

const TOOLS: ToolDef[] = [
  { ch: '#', label: '实心', color: '#4d5a5e' },
  { ch: '=', label: '单向', color: '#b08552' },
  { ch: '-', label: '横木', color: '#7a5c3e' },
  { ch: '^', label: '尖刺', color: '#d6dde3' },
  { ch: '~', label: '岩浆', color: '#f26438' },
  { ch: 'o', label: '金币', color: '#f5c451' },
  { ch: 'S', label: '出生', color: '#a8d898' },
  { ch: 'E', label: '终点', color: '#ffd27a' },
  { ch: 'C', label: '检查点', color: '#e8a84c' },
  { ch: 'B', label: '弹跳', color: '#8cc084' },
  { ch: '>', label: '加速→', color: '#e0a93e' },
  { ch: '<', label: '加速←', color: '#e0a93e' },
  { ch: 'M', label: '平台M', color: '#9a8fb8' },
  { ch: 'm', label: '平台m', color: '#9a8fb8' },
  { ch: '.', label: '橡皮', color: '#1a2c34' },
];

let activeToolCh = '#';

function buildPalette(editor: EditorScene) {
  const palette = $('palette');
  palette.innerHTML = '';
  for (const t of TOOLS) {
    const btn = document.createElement('button');
    btn.className = 'palette-btn' + (t.ch === activeToolCh ? ' active' : '');
    btn.innerHTML = `<span class="swatch" style="background:${t.color}"></span>${t.label}`;
    btn.title = `放置「${t.ch}」`;
    btn.addEventListener('click', () => {
      activeToolCh = t.ch;
      editor.setTool(t.ch);
      palette.querySelectorAll('.palette-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      updateStatus();
    });
    palette.appendChild(btn);
  }
}

// ---------- 面板 ----------

function bindMeta() {
  const id = $('f-id') as HTMLInputElement;
  const name = $('f-name') as HTMLInputElement;
  const hint = $('f-hint') as HTMLInputElement;
  const theme = $('f-theme') as HTMLSelectElement;

  const sync = () => {
    id.value = editorState.meta.id;
    name.value = editorState.meta.name;
    hint.value = editorState.meta.hint;
    theme.value = editorState.meta.theme;
  };
  sync();

  id.addEventListener('input', () => setMeta({ id: id.value }));
  name.addEventListener('input', () => setMeta({ name: name.value }));
  hint.addEventListener('input', () => setMeta({ hint: hint.value }));
  theme.addEventListener('change', () => setMeta({ theme: theme.value as 'forest' | 'cave' | 'sky' | '' }));
  subscribe(sync);
}

function updateSize() {
  $('size-info').textContent = `${height()} 行 × ${width()} 列（${width() * 16}×${height() * 16}px）`;
}

// ---------- 物理环境面板 ----------

const PHYS_FIELDS: Array<[string, keyof PhysicsEnv]> = [
  ['phys-gravity-y', 'gravityY'],
  ['phys-gravity-x', 'gravityX'],
  ['phys-wind-x', 'windX'],
  ['phys-wind-y', 'windY'],
  ['phys-air-drag', 'airDrag'],
  ['phys-time-scale', 'timeScale'],
];

function syncPhysicsPanel() {
  for (const [id, key] of PHYS_FIELDS) {
    const el = $(id) as HTMLInputElement;
    if (document.activeElement !== el) el.value = String(editorState.physics[key]);
  }
}

function bindPhysicsPanel() {
  for (const [id, key] of PHYS_FIELDS) {
    const el = $(id) as HTMLInputElement;
    el.addEventListener('change', () => {
      const v = Number(el.value);
      if (Number.isFinite(v)) setPhysics({ [key]: v });
    });
  }
  $('btn-physics-reset').addEventListener('click', () => {
    setPhysics({ ...DEFAULT_ENV });
    syncPhysicsPanel();
  });
  syncPhysicsPanel();
  subscribe(syncPhysicsPanel);
}

function updateValidate() {
  const panel = $('validate-panel');
  const r = validateGrid(editorState.rows);
  if (r.ok) {
    panel.className = 'panel-box ok';
    const base = `✓ 结构通过（S:${r.spawns} E:${r.exits}，${r.height}×${r.width}）`;
    panel.innerHTML =
      base +
      (r.warnings.length
        ? `<br/><span style="color:#e8c56a">⚠ ${r.warnings.length} 条提示：<br/>${r.warnings
            .map((e) => `· ${e.msg}`)
            .join('<br/>')}</span>`
        : '');
  } else {
    panel.className = 'panel-box bad';
    panel.innerHTML = [
      ...r.errors.map((e) => `✗ ${e.msg}`),
      ...r.warnings.map((e) => `⚠ ${e.msg}`),
    ].join('<br/>');
  }
}

function updateSimulate() {
  const panel = $('simulate-panel');
  const r = simulateGrid(editorState.rows, editorState.physics);
  if (r.spawnEmbedded) {
    panel.className = 'panel-box bad';
    panel.textContent = `✗ ${r.reason ?? '出生点嵌在方块里'}`;
    return;
  }
  const ok = r.reached && r.deaths === 0;
  panel.className = ok ? 'panel-box ok' : 'panel-box bad';
  panel.textContent = ok
    ? `✓ 可通关：0 死亡到达终点（推进 x=${Math.round(r.maxX)}）`
    : `⚠ bot 未找到零死亡路线（到达=${r.reached} 死亡=${r.deaths} 推进到 x=${Math.round(r.maxX)}${r.reason ? `，${r.reason}` : ''}）——不代表绝对不可通关`;
}

let simTimer: number | undefined;
function scheduleSimulate() {
  window.clearTimeout(simTimer);
  simTimer = window.setTimeout(updateSimulate, 700);
}

// ---------- 路线可视化 ----------

let routeSeq = 0;
let routeTimer: number | undefined;

function editorScene(): EditorScene {
  return game.scene.getScene('editor') as EditorScene;
}

function updateRoutePanel(r: RouteResult | null) {
  const panel = $('route-panel');
  if (!r) {
    panel.className = 'panel-box';
    panel.textContent = '尚未计算';
    return;
  }
  const s = r.stats;
  if (s.eReachable) {
    panel.className = 'panel-box ok';
    panel.innerHTML = `✓ 终点可达<br/>路线格 ${s.viableTiles} / 可达格 ${s.reachableTiles}<br/>平台段 ${s.ledges} · 边 ${s.edges}`;
  } else {
    panel.className = 'panel-box bad';
    panel.innerHTML = `⚠ 未找到路线（算法未覆盖，不代表绝对不可达）<br/>可达格 ${s.reachableTiles} · 平台段 ${s.ledges} · 边 ${s.edges}<br/>S 种子 ${s.spawnSeeds} / E 种子 ${s.exitSeeds}`;
  }
}

function computeRoute() {
  const seq = ++routeSeq;
  const panel = $('route-panel');
  panel.className = 'panel-box';
  panel.textContent = '计算中…';
  window.setTimeout(() => {
    if (seq !== routeSeq) return;
    const r = buildRouteGraph(editorState.rows, editorState.physics);
    editorScene().setRoute(r);
    updateRoutePanel(r);
  }, 0);
}

function scheduleRoute() {
  window.clearTimeout(routeTimer);
  routeTimer = window.setTimeout(computeRoute, 450);
}

function bindRoutePanel() {
  const show = $('route-show') as HTMLInputElement;
  const opacity = $('route-opacity') as HTMLInputElement;
  show.addEventListener('change', () => editorScene().setRouteVisible(show.checked));
  opacity.addEventListener('input', () => editorScene().setRouteOpacity(Number(opacity.value) / 100));
  $('btn-route').addEventListener('click', computeRoute);
  editorScene().setRouteOpacity(Number(opacity.value) / 100);
}

// ---------- 自动生成 ----------

function bindGenPanel() {
  const diff = $('gen-diff') as HTMLInputElement;
  const diffVal = $('gen-diff-val');
  const width = $('gen-width') as HTMLInputElement;
  const theme = $('gen-theme') as HTMLSelectElement;
  const seed = $('gen-seed') as HTMLInputElement;
  const result = $('gen-result');

  const sync = () => {
    diffVal.textContent = Number(diff.value).toFixed(2);
  };
  diff.addEventListener('input', sync);
  sync();

  $('btn-gen').addEventListener('click', () => {
    const d = Number(diff.value);
    const w = Math.max(48, parseInt(width.value, 10) || 80);
    const seedRaw = seed.value.trim();
    const s = seedRaw === '' ? undefined : parseInt(seedRaw, 10);
    const t = theme.value as 'forest' | 'cave' | 'sky';

    const res = generateMap({ difficulty: d, width: w, seed: s });
    if (!res) {
      result.className = 'panel-box bad';
      result.textContent = '✗ 生成失败：连续 12 次结构/理论/难度门禁未过，请调整参数重试';
      toast('生成失败，调整难度/宽度重试', 'error');
      return;
    }
    setRows(res.rows);
    setMeta({ id: res.id, name: res.name, hint: res.hint, theme: t });
    setPhysics({ ...DEFAULT_ENV });

    const sim = res.simulate
      ? res.botOk
        ? '仿真：bot 零死亡通关'
        : `仿真：bot ${res.simulate.deaths} 死（推进 x=${Math.round(res.simulate.maxX)}，bot 局限，理论可通关）`
      : '仿真：未运行';
    result.className = 'panel-box ok';
    result.textContent = `✓ ${res.height}×${res.width} 种子=${res.seed}  高差=${res.verticalSpan} 冲刺坑=${res.dashGaps} 路线=${res.routeOk ? '可达' : '未覆盖'}  ${sim}`;
    toast(`已生成「${res.name}」（种子 ${res.seed}），可继续编辑 / 试玩 / 保存`, 'success');
  });
}

function bindLoadExisting() {
  const sel = $('load-existing') as HTMLSelectElement;
  sel.innerHTML = '<option value="">— 选择现有地图 —</option>';
  LevelRegistry.all.forEach((lv, i) => {
    const opt = document.createElement('option');
    opt.value = String(i);
    opt.textContent = `${i + 1}. ${lv.name}`;
    sel.appendChild(opt);
  });
  sel.addEventListener('change', () => {
    const i = Number(sel.value);
    if (Number.isNaN(i) || i < 0 || i >= LevelRegistry.count()) return;
    const lv = LevelRegistry.get(i);
    setRows(kindsToRows(lv.grid));
    setMeta({ id: lv.id, name: lv.name, hint: lv.hint ?? '', theme: lv.theme ?? '' });
    setPhysics({ ...(lv.physics ?? DEFAULT_ENV) });
    sel.value = '';
    toast(`已载入「${lv.name}」`, 'success');
  });
}

// ---------- 状态栏 ----------

function updateStatus(extra = '') {
  const bar = $('status-bar');
  const tool = TOOLS.find((t) => t.ch === activeToolCh);
  bar.innerHTML = [
    `<span>工具：${tool?.label ?? '?'}</span>`,
    `<span>尺寸：${height()}×${width()}</span>`,
    `<span id="status-cursor">光标：—</span>`,
    `<span>${isDev ? '开发模式：可写入项目' : '静态构建：保存用下载/复制'}</span>`,
    extra ? `<span>${extra}</span>` : '',
  ].join('');
}

// ---------- 场景切换 ----------

function goPlay() {
  Audio.init();
  Audio.unlock(true);
  game.scene.stop('editor');
  game.scene.start('play', {
    rows: [...editorState.rows],
    theme: editorState.meta.theme || 'forest',
    physics: editorState.physics,
  });
  toast('试玩中：←→/↑↓ 或 AD/WS 移动，C 跳，X 冲刺，Esc 返回编辑', '');
}

function backToEditor() {
  Audio.stopBgm();
  game.scene.stop('play');
  game.scene.start('editor');
  updateStatus();
}

// ---------- 启动 ----------

game.events.once(Phaser.Core.Events.READY, () => {
  const editor = game.scene.getScene('editor') as EditorScene;
  const play = game.scene.getScene('play') as PlayScene;

  buildPalette(editor);
  bindMeta();
  bindLoadExisting();
  bindGenPanel();
  bindPhysicsPanel();
  bindRoutePanel();
  updateSize();
  updateValidate();
  updateSimulate();
  scheduleRoute();
  updateStatus();

  subscribe(() => {
    updateSize();
    updateValidate();
    scheduleSimulate();
    scheduleRoute();
    updateStatus();
  });

  editor.events.on('editor:cursor', (t: { x: number; y: number; ch: string } | null) => {
    const el = document.getElementById('status-cursor');
    if (el) el.textContent = t ? `光标：(${t.x}, ${t.y}) ${t.ch}` : '光标：—';
  });
  editor.events.on('editor:tool', (ch: string) => {
    activeToolCh = ch;
    updateStatus();
  });

  play.events.on('play:win', (d: { deaths: number; ms: number }) => {
    toast(`通关！死亡 ${d.deaths} 次，用时 ${(d.ms / 1000).toFixed(1)}s`, 'success');
    setTimeout(backToEditor, 900);
  });
  play.events.on('play:exit', () => backToEditor());
  play.events.on('play:died', (deaths: number) => {
    updateStatus(`死亡 ${deaths} 次`);
  });
  play.events.on('play:tick', (d: { ms: number; deaths: number }) => {
    updateStatus(`死亡 ${d.deaths} 次 · ${(d.ms / 1000).toFixed(1)}s`);
  });

  $('btn-new').addEventListener('click', () => {
    const hasContent = editorState.rows.some((r) => /[^.\s]/.test(r));
    if (hasContent && !window.confirm('清空当前网格，新建默认模板关卡？')) return;
    newLevel();
    toast('已新建模板关卡', 'success');
  });
  $('btn-play').addEventListener('click', () => goPlay());
  $('btn-save').addEventListener('click', () => openSaveDialog(toast));
  $('btn-simulate').addEventListener('click', updateSimulate);
});
