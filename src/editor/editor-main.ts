/**
 * 编辑器入口：搭建 Phaser 实例、左侧瓦片面板、右侧属性/校验/仿真/保存面板，
 * 并在编辑器场景与试玩场景之间切换。
 */

import Phaser from 'phaser';
import { LevelRegistry } from '../levels/registry';
import { validateGrid } from '../core/validate.ts';
import { simulateGrid } from '../core/simulate.ts';
import { generateMap } from '../core/generator.ts';
import { buildRouteGraph, mainRoute } from '../core/route-graph.ts';
import type { RouteResult } from '../core/route-graph.ts';
import type { PhysicsEnv } from '../core/physics-env.ts';
import { envHash } from '../core/physics-env.ts';
import { EditorScene } from './editor-scene.ts';
import { Audio } from '../core/audio.ts';
import { PlayScene } from './play-scene.ts';
import {
  editorState,
  newLevel,
  resetPhysics,
  setMeta,
  setPhysics,
  setRows,
  subscribe,
  width,
  height,
} from './state.ts';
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

function updateValidate() {
  const panel = $('validate-panel');
  const r = validateGrid(editorState.rows);
  if (r.ok) {
    panel.className = 'panel-box ok';
    const warn = r.warnings.length ? `<br/>⚠ ${r.warnings.map((w) => w.msg).join('<br/>⚠ ')}` : '';
    panel.innerHTML = `✓ 结构通过（S:${r.spawns} E:${r.exits}，${r.height}×${r.width}）${warn}`;
  } else {
    panel.className = 'panel-box bad';
    panel.innerHTML = r.errors.map((e) => `✗ ${e.msg}`).join('<br/>');
  }
}

// ---------- 路线可视化 ----------

let routeTimer: number | undefined;
/** rows+环境哈希缓存：同一张图重复请求（改属性、保存前）不再重算 */
const routeCache = new Map<string, RouteResult>();
const ROUTE_CACHE_MAX = 4;
/** Worker 计算失败时置真，后续请求直接走同步 */
let routeWorkerBroken = false;
let routeWorker: Worker | null = null;
let routeSeq = 0;
let pendingRoute: { id: number; rows: string[]; env: PhysicsEnv } | null = null;

function routeCacheKey(rows: string[], env: PhysicsEnv): string {
  return `${envHash(env)}|${rows.join('\n')}`;
}

function cacheRoute(key: string, r: RouteResult) {
  routeCache.delete(key);
  routeCache.set(key, r);
  while (routeCache.size > ROUTE_CACHE_MAX) {
    const first = routeCache.keys().next().value;
    if (first === undefined) break;
    routeCache.delete(first);
  }
}

function showRouteResult(r: RouteResult, show: boolean) {
  const panel = $('route-panel');
  const editor = game.scene.getScene('editor') as EditorScene | null;
  editor?.setRoute(r, show);
  const path = mainRoute(r);
  const okMsg =
    `绿 ${r.stats.viableTiles} 格（可站且能到 E）｜可达 ${r.stats.reachableTiles} 格｜` +
    `平台段 ${r.stats.ledges}｜边 ${r.stats.edges}｜代表路线 ${path.length} 格`;
  const timing = r.stats.needsTiming
    ? '<br/>⚠ 含移动平台：按 8 相位扫掠近似，落地相位需人工实机确认'
    : '';
  const breakHint = r.stats.eReachable
    ? ''
    : '<br/>蓝格＝S 能到达的范围；绿格要求整条路线都能到 E，任意一处断开会全图无绿（蓝格停下的地方就是断点）';
  panel.className = r.stats.eReachable ? 'panel-box ok' : 'panel-box bad';
  panel.innerHTML = r.stats.eReachable
    ? `✓ 找到 S→E 路线（黄线＝代表路线：实线走／虚线跳）<br/>${okMsg}${timing}`
    : `⚠ 本算法未找到 S→E 路线（不代表绝对不可通关）<br/>${okMsg}${timing}${breakHint}`;
}

/** 惰性创建路线 Worker；任何异常都永久回退同步，避免每次请求都尝试 */
function getRouteWorker(): Worker | null {
  if (routeWorkerBroken) return null;
  if (routeWorker) return routeWorker;
  try {
    const w = new Worker(new URL('./route-worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<{ id: number; route: RouteResult }>) => {
      if (!pendingRoute || e.data.id !== pendingRoute.id) return;
      const { rows, env } = pendingRoute;
      pendingRoute = null;
      cacheRoute(routeCacheKey(rows, env), e.data.route);
      const show = ($('route-show') as HTMLInputElement | null)?.checked ?? true;
      showRouteResult(e.data.route, show);
    };
    w.onerror = () => {
      routeWorkerBroken = true;
      routeWorker = null;
      const p = pendingRoute;
      pendingRoute = null;
      if (p) {
        const show = ($('route-show') as HTMLInputElement | null)?.checked ?? true;
        showRouteResult(buildRouteGraph(p.rows, p.env), show);
      }
    };
    routeWorker = w;
    return w;
  } catch {
    routeWorkerBroken = true;
    return null;
  }
}

function updateRoute() {
  const panel = $('route-panel');
  const show = ($('route-show') as HTMLInputElement | null)?.checked ?? true;
  const rows = editorState.rows;
  const env = editorState.physics;
  const key = routeCacheKey(rows, env);

  const cached = routeCache.get(key);
  if (cached) {
    pendingRoute = null;
    showRouteResult(cached, show);
    return;
  }

  panel.className = 'panel-box';
  panel.textContent = '计算中…';
  const id = ++routeSeq;
  const runSync = () => {
    const r = buildRouteGraph(rows, env);
    cacheRoute(key, r);
    showRouteResult(r, show);
  };
  const worker = getRouteWorker();
  if (!worker) {
    // 让浏览器先把「计算中」画出来（240×32 一次约 50~150ms）
    window.setTimeout(runSync, 0);
    return;
  }
  pendingRoute = { id, rows, env };
  window.setTimeout(() => worker.postMessage({ id, rows, env }), 0);
}

function scheduleRoute() {
  window.clearTimeout(routeTimer);
  routeTimer = window.setTimeout(updateRoute, 450);
}

// ---------- 物理环境 ----------

const ENV_FIELDS: [string, keyof typeof editorState.physics][] = [
  ['env-gx', 'gravityX'],
  ['env-gy', 'gravityY'],
  ['env-wx', 'windX'],
  ['env-wy', 'windY'],
  ['env-drag', 'airDrag'],
  ['env-ts', 'timeScale'],
];

function bindEnvPanel() {
  const sync = () => {
    for (const [id, key] of ENV_FIELDS) {
      const el = $(id) as HTMLInputElement;
      el.value = String(editorState.physics[key]);
    }
  };
  sync();
  for (const [id, key] of ENV_FIELDS) {
    const el = $(id) as HTMLInputElement;
    el.addEventListener('change', () => {
      const v = Number(el.value);
      if (!Number.isFinite(v)) return;
      setPhysics({ [key]: v } as never);
    });
  }
  $('btn-env-reset').addEventListener('click', () => {
    resetPhysics();
    toast('物理环境已恢复默认', 'success');
  });
  subscribe(sync);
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
    : `⚠ bot 未通过：到达=${r.reached} 死亡=${r.deaths} 推进到 x=${Math.round(r.maxX)}${r.reason ? `（${r.reason}）` : ''}。bot 决策有局限，不代表绝对不可通关`;
}

let simTimer: number | undefined;
function scheduleSimulate() {
  window.clearTimeout(simTimer);
  simTimer = window.setTimeout(updateSimulate, 700);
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
    const w = Math.max(48, parseInt(width.value, 10) || 240);
    const seedRaw = seed.value.trim();
    const s = seedRaw === '' ? undefined : parseInt(seedRaw, 10);
    const t = theme.value as 'forest' | 'cave' | 'sky' | '';
    const pickedTheme = t || (['forest', 'cave', 'sky'] as const)[Math.floor(Math.random() * 3)];

    const res = generateMap({ difficulty: d, width: w, seed: s });
    if (!res) {
      result.className = 'panel-box bad';
      result.textContent = '✗ 生成失败：连续 12 次结构/理论/门禁未过，请调整参数重试';
      toast('生成失败，调整难度/宽度重试', 'error');
      return;
    }
    setRows(res.rows);
    setMeta({ id: res.id, name: res.name, hint: res.hint, theme: pickedTheme });

    const sim = res.simulate
      ? res.botOk
        ? '仿真：bot 零死亡通关'
        : `仿真：bot ${res.simulate.deaths} 死（推进 x=${Math.round(res.simulate.maxX)}，bot 局限，非绝对不可通关）`
      : '仿真：未运行';
    result.className = 'panel-box ok';
    result.innerHTML =
      `✓ ${res.height}×${res.width} 种子=${res.seed} 主题=${pickedTheme}<br/>` +
      `高差 ${res.verticalSpan} 格｜冲刺坑 ${res.dashGaps} 个｜最长平段 ${res.maxFlat} 格<br/>` +
      `${sim}${res.routeOk ? '｜路线可达' : '｜路线未覆盖'}`;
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
    physics: { ...editorState.physics },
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
  bindEnvPanel();
  updateSize();
  updateValidate();
  updateSimulate();
  updateRoute();
  updateStatus();

  $('route-show').addEventListener('change', () => scheduleRoute());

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
