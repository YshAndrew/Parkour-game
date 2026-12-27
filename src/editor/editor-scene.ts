/**
 * 编辑器场景：网格瓦片渲染 + 鼠标绘制（放置/擦除/连续画）+ 相机（缩放/平移）+ 撤销。
 */

import Phaser from 'phaser';
import { TILE } from '../core/config.ts';
import { getCell, setCell, snapshotForUndo, undo, width, height, subscribe } from './state.ts';
import { tileColor } from './tile-painter.ts';
import { hazardHitbox, isHazard } from '../core/tiles.ts';
import { mainRoute } from '../core/route-graph.ts';
import type { RouteResult } from '../core/route-graph.ts';

export class EditorScene extends Phaser.Scene {
  private gfx!: Phaser.GameObjects.Graphics;
  /** 路线叠加层：绿=可站且能到 E，蓝=能到达但到不了 E，红=危险区 */
  private routeGfx!: Phaser.GameObjects.Graphics;
  private route: RouteResult | null = null;
  /** 代表路线（黄色）：viable 子图上 S→E 的最短瓦片序列 */
  private mainPath: Array<{ x: number; y: number }> = [];
  private showRoute = true;
  private chars = new Map<string, Phaser.GameObjects.Text>();
  private cursor!: Phaser.GameObjects.Rectangle;
  private cam!: Phaser.Cameras.Scene2D.Camera;
  private dirty = false;
  private tool = '#';
  private strokeActive = false;
  private erasing = false;
  private panning = false;
  private panStart = { x: 0, y: 0 };
  private lastCell = { x: -1, y: -1 };
  private unsub: (() => void) | null = null;
  /** 每帧最多新建的 Text 数（分批渲染，避免大图一次性创建上千 Text 卡死） */
  private static readonly CHARS_PER_FRAME = 200;

  constructor() {
    super('editor');
  }

  setTool(ch: string) {
    this.tool = ch;
    this.events.emit('editor:tool', ch);
  }

  /** 由 editor-main 在防抖后调用：传入路线结果与是否显示 */
  setRoute(route: RouteResult | null, show: boolean) {
    this.route = route;
    this.showRoute = show;
    this.mainPath = route ? mainRoute(route) : [];
    this.drawRoute();
  }

  create() {
    this.cam = this.cameras.main;
    this.cam.setBackgroundColor('#15252e');
    this.cam.setZoom(2);
    this.updateBounds();

    this.gfx = this.add.graphics();
    this.routeGfx = this.add.graphics().setDepth(2);
    this.cursor = this.add
      .rectangle(0, 0, TILE, TILE, 0xffffff, 0.16)
      .setStrokeStyle(1, 0xffffff, 0.9)
      .setDepth(10);

    this.input.mouse?.disableContextMenu();

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => this.onDown(p));
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => this.onMove(p));
    this.input.on('pointerup', () => this.onUp());
    this.input.on('wheel', (p: Phaser.Input.Pointer, _go: unknown, _dx: number, dy: number) =>
      this.onWheel(p, dy),
    );

    this.input.keyboard?.on('keydown', (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ') {
        e.preventDefault();
        undo();
      }
      const step = 32;
      if (e.code === 'ArrowLeft') this.cam.scrollX = Math.max(0, this.cam.scrollX - step);
      if (e.code === 'ArrowRight') this.cam.scrollX += step;
      if (e.code === 'ArrowUp') this.cam.scrollY = Math.max(0, this.cam.scrollY - step);
      if (e.code === 'ArrowDown') this.cam.scrollY += step;
    });

    this.unsub = subscribe(() => {
      this.dirty = true;
      this.updateBounds();
    });
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsub?.());

    this.dirty = true;
    this.events.emit('editor:ready');
  }

  private updateBounds() {
    this.cam.setBounds(0, 0, Math.max(1, width()) * TILE, Math.max(1, height()) * TILE);
  }

  // ---------- 坐标 ----------

  private tileAt(pointer: Phaser.Input.Pointer): { x: number; y: number } | null {
    const p = this.cam.getWorldPoint(pointer.x, pointer.y);
    const x = Math.floor(p.x / TILE);
    const y = Math.floor(p.y / TILE);
    if (x < 0 || y < 0) return null;
    return { x, y };
  }

  private emitCursor() {
    const p = this.input.activePointer;
    const t = this.tileAt(p);
    this.events.emit('editor:cursor', t ? { x: t.x, y: t.y, ch: getCell(t.x, t.y) } : null);
  }

  // ---------- 输入 ----------

  private onDown(p: Phaser.Input.Pointer) {
    if (p.button === 1) {
      this.panning = true;
      this.panStart = { x: p.x, y: p.y };
      return;
    }
    if (p.button === 0) {
      snapshotForUndo();
      this.strokeActive = true;
      this.paint(this.tool);
    } else if (p.button === 2) {
      snapshotForUndo();
      this.erasing = true;
      this.erase();
    }
  }

  private onMove(p: Phaser.Input.Pointer) {
    this.emitCursor();
    if (this.panning) {
      const dx = p.x - this.panStart.x;
      const dy = p.y - this.panStart.y;
      this.panStart = { x: p.x, y: p.y };
      this.cam.scrollX = Math.max(0, this.cam.scrollX - dx / this.cam.zoom);
      this.cam.scrollY = Math.max(0, this.cam.scrollY - dy / this.cam.zoom);
      return;
    }
    if (this.strokeActive) this.paintLine(this.tool);
    else if (this.erasing) this.paintLine('.');
  }

  private onUp() {
    this.strokeActive = false;
    this.erasing = false;
    this.panning = false;
  }

  private onWheel(p: Phaser.Input.Pointer, dy: number) {
    const before = this.cam.getWorldPoint(p.x, p.y);
    const next = Phaser.Math.Clamp(this.cam.zoom * (dy > 0 ? 1 / 1.12 : 1.12), 0.5, 8);
    this.cam.setZoom(next);
    const after = this.cam.getWorldPoint(p.x, p.y);
    this.cam.scrollX += before.x - after.x;
    this.cam.scrollY += before.y - after.y;
    this.dirty = true;
  }

  // ---------- 绘制 ----------

  private paint(ch: string) {
    const p = this.input.activePointer;
    const t = this.tileAt(p);
    if (!t) return;
    this.lastCell = t;
    setCell(t.x, t.y, ch === '.' ? '.' : ch);
    this.dirty = true;
  }

  private erase() {
    this.paint('.');
  }

  /** 拖拽连画：从上一格到当前格走 Bresenham 直线，避免快速拖动漏格 */
  private paintLine(ch: string) {
    const p = this.input.activePointer;
    const t = this.tileAt(p);
    if (!t) return;
    const a = this.lastCell;
    if (a.x === t.x && a.y === t.y) {
      this.paint(ch);
      return;
    }
    const dx = Math.abs(t.x - a.x);
    const dy = Math.abs(t.y - a.y);
    const sx = a.x < t.x ? 1 : -1;
    const sy = a.y < t.y ? 1 : -1;
    let err = dx - dy;
    let x = a.x;
    let y = a.y;
    for (;;) {
      setCell(x, y, ch === '.' ? '.' : ch);
      if (x === t.x && y === t.y) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        x += sx;
      }
      if (e2 < dx) {
        err += dx;
        y += sy;
      }
    }
    this.lastCell = t;
    this.dirty = true;
  }

  // ---------- 渲染 ----------

  update() {
    if (this.showRoute) this.drawRoute();
    if (!this.dirty) return;
    this.dirty = false;
    this.redraw();

    // 光标格跟随
    const p = this.input.activePointer;
    const t = this.tileAt(p);
    if (t) {
      this.cursor.setPosition(t.x * TILE + TILE / 2, t.y * TILE + TILE / 2);
      this.cursor.setVisible(true);
    } else {
      this.cursor.setVisible(false);
    }
  }

  private redraw() {
    const gfx = this.gfx;
    gfx.clear();

    // 网格线（细暗线）
    gfx.lineStyle(1, 0x233840, 0.5);
    for (let x = 0; x <= width(); x++) gfx.lineBetween(x * TILE, 0, x * TILE, height() * TILE);
    for (let y = 0; y <= height(); y++) gfx.lineBetween(0, y * TILE, width() * TILE, y * TILE);

    // 瓦片色块（按颜色批量设置样式，避免每格切换 fillStyle/lineStyle 的开销）
    const h = height();
    const w = width();
    const byColor = new Map<number, { x: number; y: number }[]>();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = getCell(x, y);
        if (ch === '.' || ch === ' ') continue;
        const c = tileColor(ch);
        if (c === 0) continue;
        let arr = byColor.get(c);
        if (!arr) byColor.set(c, (arr = []));
        arr.push({ x, y });
      }
    }
    for (const [c, cells] of byColor) {
      gfx.fillStyle(c, 0.9);
      gfx.lineStyle(1, 0x101c24, 0.9);
      for (const { x, y } of cells) {
        gfx.fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
        gfx.strokeRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
      }
    }

    // 字符叠加（复用 Text 对象池；新建分批进行，每帧最多 CHARS_PER_FRAME 个）
    // 目标字符集：key → ch
    const target = new Map<string, string>();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const ch = getCell(x, y);
        if (ch === '.' || ch === ' ') continue;
        target.set(`${x},${y}`, ch);
      }
    }
    // 移除已不存在/被覆盖的 Text
    for (const [key, t] of this.chars) {
      if (!target.has(key)) {
        t.destroy();
        this.chars.delete(key);
      } else if (t.text !== target.get(key)) {
        t.setText(target.get(key)!);
      }
    }
    // 收集需要新建的字符，每帧最多建 CHARS_PER_FRAME 个；有剩余 → 下帧继续（避免单帧卡死）
    let budget = EditorScene.CHARS_PER_FRAME;
    let remaining = 0;
    for (const [key, ch] of target) {
      if (this.chars.has(key)) continue;
      if (budget <= 0) {
        remaining++;
        continue;
      }
      const [cx, cy] = key.split(',').map(Number);
      const t = this.add
        .text(cx * TILE + TILE / 2, cy * TILE + TILE / 2, ch, {
          fontFamily: 'Consolas, monospace',
          fontSize: '9px',
          color: '#ffffff',
        })
        .setOrigin(0.5)
        .setDepth(5);
      t.setStroke('#0b0e17', 2);
      this.chars.set(key, t);
      budget--;
    }
    if (remaining > 0) this.dirty = true;
  }

  /** 按相机视野裁剪绘制路线叠加层（整图逐格填色在大图上会爆帧） */
  private drawRoute() {
    const g = this.routeGfx;
    g.clear();
    const route = this.route;
    if (!this.showRoute || !route) return;

    const view = this.cam.worldView;
    const x0 = Math.max(0, Math.floor(view.x / TILE) - 1);
    const y0 = Math.max(0, Math.floor(view.y / TILE) - 1);
    const x1 = Math.min(width() - 1, Math.ceil((view.x + view.width) / TILE));
    const y1 = Math.min(height() - 1, Math.ceil((view.y + view.height) / TILE));

    // 路线格：绿=viable，蓝=可达但回不了终点
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const i = y * route.width + x;
        if (i < 0 || i >= route.viable.length) continue;
        if (route.viable[i]) {
          g.fillStyle(0x7ef29a, 0.26);
          g.fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
        } else if (route.reachable[i]) {
          g.fillStyle(0x6fa8ff, 0.16);
          g.fillRect(x * TILE + 1, y * TILE + 1, TILE - 2, TILE - 2);
        }
      }
    }

    // 危险区（按角色体积膨胀后的真实命中盒）
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        const ch = getCell(x, y);
        if (!isHazard(ch)) continue;
        const hb = hazardHitbox(ch, x, y);
        if (!hb) continue;
        g.fillStyle(0xff5a5a, 0.38);
        g.fillRect(hb.x, hb.y, hb.w, hb.h);
      }
    }

    // 代表路线：实线＝走，虚线＝跳/落（直线连接会把跳跃画成“穿墙”，所以用虚线区分）
    if (this.mainPath.length > 1) {
      const pts = this.mainPath;
      g.lineStyle(2, 0xffd54a, 0.95);
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1];
        const b = pts[i];
        const ax = a.x * TILE + TILE / 2;
        const ay = a.y * TILE + TILE / 2;
        const bx = b.x * TILE + TILE / 2;
        const by = b.y * TILE + TILE / 2;
        const idx = b.y * route.width + b.x;
        if (route.parentKind[idx] === 1) {
          // 虚线：每段 6px 实线 + 6px 空隙
          const len = Math.hypot(bx - ax, by - ay);
          const steps = Math.max(1, Math.ceil(len / 12));
          for (let k = 0; k < steps; k++) {
            const t0 = k / steps;
            const t1 = Math.min(1, (k + 0.5) / steps);
            g.lineBetween(ax + (bx - ax) * t0, ay + (by - ay) * t0, ax + (bx - ax) * t1, ay + (by - ay) * t1);
          }
        } else {
          g.lineBetween(ax, ay, bx, by);
        }
      }
      g.fillStyle(0xffd54a, 1);
      for (const p of pts) {
        if (p.x < x0 - 1 || p.x > x1 + 1 || p.y < y0 - 1 || p.y > y1 + 1) continue;
        g.fillCircle(p.x * TILE + TILE / 2, p.y * TILE + TILE / 2, 2.5);
      }
    }
  }
}
