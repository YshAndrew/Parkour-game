/**
 * 端到端实机冒烟测试（自起 Vite dev + 无头 Chrome CDP，零外部测试依赖）。
 * 运行：node art_src/verify/browser_smoke.mjs
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const SHOTS = path.join(ROOT, 'art_src/verify/shots');
fs.mkdirSync(SHOTS, { recursive: true });

const CHROME_CANDIDATES = [
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
];
const CHROME = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!CHROME) throw new Error('No Chrome/Edge found');

const PORT = 5199;
const CDP_PORT = 9333;
const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'parkour-smoke-'));

let viteProc = null;
let chromeProc = null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeoutMs = 30000, label = 'condition') {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {}
    await sleep(250);
  }
  throw new Error('Timeout waiting for ' + label);
}

async function main() {
  const results = [];
  const pageErrors = [];
  let ws = null;
  let nextId = 1;
  const pending = new Map();

  function check(name, cond, detail = '') {
    results.push({ name, ok: !!cond });
    console.log(`${cond ? 'PASS' : 'FAIL'} ${name}${detail ? '  -- ' + detail : ''}`);
  }

  async function send(method, params = {}) {
    const id = nextId++;
    return new Promise((resolve, reject) => {
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async function js(expression) {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) {
      throw new Error('JS eval error: ' + JSON.stringify(r.exceptionDetails).slice(0, 600));
    }
    return r.result?.value;
  }

  async function shot(name) {
    const r = await send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, name + '.png'), Buffer.from(r.data, 'base64'));
    console.log('  [screenshot]', name + '.png');
  }

  try {
    viteProc = spawn(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(PORT), '--strictPort', '--host', '127.0.0.1'], {
      cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'],
    });
    viteProc.stderr.on('data', () => {});

    await waitFor(async () => (await fetch(`http://127.0.0.1:${PORT}/`)).ok, 30000, 'vite ready');

    chromeProc = spawn(CHROME, [
      '--headless=new', '--no-sandbox', '--disable-gpu', '--disable-dev-shm-usage',
      `--remote-debugging-port=${CDP_PORT}`, `--user-data-dir=${PROFILE}`,
      '--window-size=1280,800', '--autoplay-policy=no-user-gesture-required',
      'about:blank',
    ], { stdio: 'ignore' });

    const targets = await waitFor(async () => {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`);
      const list = await r.json();
      return list.find((t) => t.type === 'page');
    }, 30000, 'cdp page target');

    ws = new WebSocket(targets.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && pending.has(msg.id)) {
        const { resolve, reject } = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method === 'Runtime.exceptionThrown') {
        pageErrors.push(msg.params.exceptionDetails?.exception?.description || JSON.stringify(msg.params));
      }
    };

    await send('Runtime.enable');
    await send('Page.enable');
    await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` });

    await waitFor(() => js(`!!(window.__parkour && document.querySelector('#game-container canvas'))`), 30000, 'game boot');
    await sleep(2000);

    // 1. 基础加载、一次性迁移与画布/字幕横条布局
    const layout = await js(`(() => {
      const P = window.__parkour;
      const bar = document.getElementById('story-bar');
      const cv = document.querySelector('#game-container canvas').getBoundingClientRect();
      const br = bar.getBoundingClientRect();
      return {
        count: P.LevelRegistry.count(),
        unlocked: (JSON.parse(localStorage.getItem('pixel_parkour_v1') || '{}').unlocked ?? 0),
        tag: JSON.parse(localStorage.getItem('pixel_parkour_v1') || '{}').campaignTag,
        barH: Math.round(br.height),
        barBelowCanvas: br.top >= cv.bottom - 1,
        canvasH: Math.round(cv.height),
        viewH: window.innerHeight,
        panelKind: P.UI.getMenuDebug().panel,
      };
    })()`);
    check('12 张剧情内置关卡注册且一次性迁移已执行', layout.count === 12 && layout.unlocked === 0 && layout.tag === 'dusk-moss-story', JSON.stringify(layout));
    check('字幕横条固定 46px 且紧贴画布下方', layout.barH === 46 && layout.barBelowCanvas && layout.canvasH < layout.viewH);
    await shot('01-title-menu');

    // 2. 灯志图鉴（霜偶帧与图标）与商店橱窗
    await js(`window.__parkour.UI.showJournal(() => window.__parkour.UI.showTitle(), 1)`);
    await sleep(500);
    await shot('02-journal-codex');
    const codexInfo = await js(`({
      cards: document.querySelectorAll('.codex-card').length,
      frostIcons: document.querySelectorAll('.px-sheet-img').length,
    })`);
    check('灯志图鉴页正常渲染词条', codexInfo.cards === 7 && codexInfo.frostIcons === 7, JSON.stringify(codexInfo));

    await js(`window.__parkour.UI.showShop(() => window.__parkour.UI.showTitle())`);
    await sleep(400);
    await shot('03-shop');
    check('商店陈列架含 3 个摆件槽位', (await js(`document.querySelectorAll('.trinket-slot').length`)) === 3);

    // 3. 启动第 1 关：S 字幕、拾币钱包入账、灯柱回响队列与灯志持久化
    await js(`window.__parkour.startLevel(0)`);
    await sleep(1600);
    const s1 = await js(`(() => {
      const bar = document.getElementById('story-bar');
      return { text: bar.textContent, h: Math.round(bar.getBoundingClientRect().height), hudHidden: document.getElementById('hud').classList.contains('hidden') };
    })()`);
    check('第 1 关开局显示 S 字幕且横条高度不变', s1.text.includes('油只够七夜') && s1.h === 46 && !s1.hudHidden, JSON.stringify(s1));
    await shot('04-level1-s-bar');

    // 依次传送到 6 枚金币位置拾取（验证真实拾取回调与钱包入账）
    const coinResult = await js(`(async () => {
      const P = window.__parkour;
      const scene = P.game.scene.getScene('game');
      const world = scene.world;
      for (const c of world.coins) {
        world.player.respawn(c.x, c.y);
        world.player.body.y = c.y - 9;
        world.player.body.vy = 0;
        world.player.syncBody();
        await new Promise(r => setTimeout(r, 60));
      }
      await new Promise(r => setTimeout(r, 260)); // 等待防抖持久化落盘
      const sv = JSON.parse(localStorage.getItem('pixel_parkour_v1') || '{}');
      return { taken: world.coinsTaken, walletMem: P.UI ? undefined : 0, rawWallet: sv.walletCoins, rawCoins: (sv.collectedCoinIds || []).length };
    })()`);
    await sleep(300);
    check('6 枚安全金币拾取计入当局且入钱包', coinResult.taken === 6 && coinResult.rawWallet === 6 && coinResult.rawCoins === 6, JSON.stringify(coinResult));

    // 点亮两盏灯柱（验证排序绑定与铜芯录音旧文本入队/播放/入灯志）
    const echoCheck = await js(`(async () => {
      const P = window.__parkour;
      const scene = P.game.scene.getScene('game');
      const world = scene.world;
      const cps = [...world.checkpoints].sort((a,b) => a.tileX - b.tileX);
      for (const cp of cps) {
        world.player.respawn(cp.x, (cp.tileY + 1) * 16 - 9);
        await new Promise(r => setTimeout(r, 150));
      }
      // 等 S 播完（约 5s）或直接把剩余计时清零加速验证字幕机续播
      scene.storyBar.timer = 0.01;
      await new Promise(r => setTimeout(r, 400));
      const txt1 = document.getElementById('story-bar').textContent;
      scene.storyBar.timer = 0.01;
      await new Promise(r => setTimeout(r, 400));
      const txt2 = document.getElementById('story-bar').textContent;
      const sv = JSON.parse(localStorage.getItem('pixel_parkour_v1'));
      return { txt1, txt2, journal: sv.journalEchoIds, barH: Math.round(document.getElementById('story-bar').getBoundingClientRect().height) };
    })()`);
    check('点 C 依次播放铜芯旧录音并写入灯志', echoCheck.journal.includes('moss-outpost:c:0') && echoCheck.journal.includes('moss-outpost:c:1') && echoCheck.txt1.includes('铜芯') && echoCheck.barH === 46, JSON.stringify(echoCheck));
    await shot('05-level1-c-echo');

    // 用拾得的 6 币在暂停小铺购买 4 币摆件，验证扣款与橱窗更新
    await js(`window.__parkour.game.scene.getScene('game').togglePause ? null : null; window.__parkour.UI.showShop(() => window.__parkour.UI.showPause(() => {}))`);
    await sleep(300);
    const buyResult = await js(`(() => {
      const before = JSON.parse(localStorage.getItem('pixel_parkour_v1')).walletCoins;
      const buyBtn = Array.from(document.querySelectorAll('.shop-item .px-btn')).find(b => b.textContent === '购买');
      if (buyBtn) buyBtn.click();
      const sv = JSON.parse(localStorage.getItem('pixel_parkour_v1'));
      return { before, after: sv.walletCoins, purchased: sv.purchasedIds, ownedSlots: document.querySelectorAll('.trinket-slot.owned').length };
    })()`);
    check('购买 4 币摆件扣款原子入账且橱窗点亮', buyResult.before === 6 && buyResult.after === 2 && buyResult.purchased.includes('trinket-lamp') && buyResult.ownedSlots === 1, JSON.stringify(buyResult));

    // 4. 第 1 关触 E：结算页 E 故事、两段回响自动开放、下一关正常跳转
    const win1 = await js(`(async () => {
      const P = window.__parkour;
      P.UI.hideOverlay();
      const scene = P.game.scene.getScene('game');
      if (scene.state !== 'playing') { scene.state = 'playing'; scene.world.state = 'playing'; }
      const e = P.LevelRegistry.get(0).exits[0];
      scene.world.player.respawn(e.x, e.y);
      await new Promise(r => setTimeout(r, 300));
      const sv = JSON.parse(localStorage.getItem('pixel_parkour_v1'));
      return {
        sceneState: scene.state,
        panel: P.UI.getMenuDebug().panel,
        winStoryDom: Array.from(document.querySelectorAll('.win-story')).map(x => x.textContent).join('|'),
        unlocked: sv.unlocked,
        journalCount: sv.journalEchoIds.filter(k => k.startsWith('moss-outpost:')).length,
      };
    })()`);
    check('触 E 弹出 E 故事结算且不静默跳关、灯志两条全开', win1.panel === 'win' && win1.winStoryDom.includes('一起长大的守火人藜') && win1.unlocked === 1 && win1.journalCount === 2, JSON.stringify(win1));
    await shot('06-level1-win-story');

    // 5. 第 9 关排压铜盘与第 12 关终章两段后记
    await js(`window.__parkour.startLevel(8)`);
    await sleep(1200);
    const f9 = await js(`(async () => {
      const P = window.__parkour;
      const scene = P.game.scene.getScene('game');
      const world = scene.world;
      const bands = scene.story ? null : null;
      // 直接穿过三处排压铜盘 x 位置（读 story-data 对应配置用 props 排盘中心）
      const plates = [27, 61, 95];
      for (const tx of plates) {
        const x = tx * 16 + 8;
        world.player.respawn(x, 14 * 16 + 7);
        await new Promise(r => setTimeout(r, 80));
      }
      await new Promise(r => setTimeout(r, 100));
      return { litCount: scene.furnaceLit.size, glowAlphas: scene.furnaceGlows.map(g => Number(g.alpha.toFixed(2))) };
    })()`);
    check('第 9 关三处排压铜盘全部触发亮管喷汽', f9.litCount === 3, JSON.stringify(f9));
    await shot('07-level9-furnaces');

    const win12 = await js(`(async () => {
      const P = window.__parkour;
      P.startLevel(11);
      await new Promise(r => setTimeout(r, 1100));
      const scene = P.game.scene.getScene('game');
      const e = P.LevelRegistry.get(11).exits[0];
      scene.world.player.respawn(e.x, e.y);
      await new Promise(r => setTimeout(r, 300));
      return {
        texts: Array.from(document.querySelectorAll('.win-story')).map(x => x.textContent),
        panel: P.UI.getMenuDebug().panel,
      };
    })()`);
    check('第 12 关通关展示 E12 + 潮起 + 灯路未尽（含火种温红收束）',
      win12.panel === 'win' && win12.texts.length === 3 &&
      win12.texts[0].includes('灯亮着，就不算输') &&
      win12.texts[1].includes('温温地红着') &&
      win12.texts[2].includes('浅色面具'),
      win12.texts.map((s) => s.length).join(','));
    await shot('08-level12-ending');

    // 6. 英文语言与 hint 动态键位展开（无残留占位符）
    const enCheck = await js(`(async () => {
      const P = window.__parkour;
      P.Settings.setLocale('en');
      await new Promise(r => setTimeout(r, 150));
      P.UI.showLevelSelect();
      await new Promise(r => setTimeout(r, 150));
      const hints = Array.from(document.querySelectorAll('.level-card .hint')).map(el => el.textContent);
      P.startLevel(0);
      await new Promise(r => setTimeout(r, 700));
      const sEn = document.getElementById('story-bar').textContent;
      return { leftover: hints.filter(h => h.includes('{')).length, sampleHint: hints[1], sEn };
    })()`);
    check('英文切换正常且 hint 键位占位全部动态替换', enCheck.leftover === 0 && enCheck.sEn.includes('Oil for seven nights'), JSON.stringify(enCheck));

    // 7. 字幕开关关闭不补 S、横条高度仍恒为 46
    const toggleCheck = await js(`(async () => {
      const P = window.__parkour;
      P.Settings.setLocale('zh');
      P.Settings.setStorySubtitles(false);
      P.startLevel(2);
      await new Promise(r => setTimeout(r, 500));
      const bar1 = document.getElementById('story-bar').textContent;
      P.Settings.setStorySubtitles(true);
      await new Promise(r => setTimeout(r, 400));
      const bar2 = document.getElementById('story-bar').textContent;
      const h = Math.round(document.getElementById('story-bar').getBoundingClientRect().height);
      return { bar1, bar2, h };
    })()`);
    check('关字幕开局再开字幕不补播 S 且横条高度恒定', toggleCheck.bar1 === '' && toggleCheck.bar2 === '' && toggleCheck.h === 46, JSON.stringify(toggleCheck));

    check('浏览器运行期间零未捕获异常', pageErrors.length === 0, pageErrors.join(' | ').slice(0, 400));

    const failedCount = results.filter((r) => !r.ok).length;
    console.log(`\nSmoke summary: ${results.length - failedCount}/${results.length} passed`);
    if (failedCount > 0) process.exitCode = 1;
  } catch (err) {
    console.error('Smoke crashed:', err);
    process.exitCode = 1;
  } finally {
    try { if (ws) { await new Promise((res) => { ws.onclose = res; try { ws.close(); } catch { res(); } }); } } catch {}
    if (chromeProc) chromeProc.kill('SIGKILL');
    if (viteProc) viteProc.kill('SIGKILL');
    setTimeout(() => {
      try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {}
      process.exit(process.exitCode || 0);
    }, 500);
  }
}

main();
