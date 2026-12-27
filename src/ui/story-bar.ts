/**
 * 画布外剧情字幕横条 —— 两态状态机（'idle' | 'show' + timer + FIFO queue）
 *
 * 关键约束：
 * - 横条固定占 46px 文档流槽位（空闲时呈暗色灯纹空槽），绝不 display:none 切换高度，
 *   避免 Phaser Scale.FIT 因字幕弹出/消失重算画布尺寸。
 * - C 只在首次激活边沿入队；统一由 startNext() 唯一入口开播，
 *   runShown 与 journalEchoIds 只在 startNext() 内写入。
 * - 灯志可见性唯一数据源为 Save.data.journalEchoIds；持久化走防抖（150ms）。
 * - 横条在画布外不挡视线，C 播完立即取下一条，不等落地、无 rest/chainCount。
 */

import { Settings } from '../core/settings.ts';
import { Save } from '../core/save-data';
import type { StoryLevelData } from '../core/story-data.ts';
import type { Locale } from '../core/settings.ts';

export class StoryBar {
  private uiState: 'idle' | 'show' = 'idle';
  private timer = 0;
  private queue: number[] = [];
  private currentKind: 's' | 'c' | null = null;
  private runShown = new Set<number>();
  private storyShown = true;
  private currentIdx: number | null = null;
  private lastLocale: Locale = Settings.data.locale;

  private readonly bar: HTMLElement | null;
  private readonly inner: HTMLDivElement;

  constructor(
    private readonly levelId: string,
    private readonly story: StoryLevelData,
  ) {
    this.bar = document.getElementById('story-bar');
    this.inner = document.createElement('div');
    this.inner.className = 'story-bar-text';
    if (this.bar) {
      this.bar.classList.remove('story-bar--menu');
      this.bar.innerHTML = '';
      this.bar.appendChild(this.inner);
      this.bar.classList.add('story-bar--idle');
    }
  }

  /** 开局 S：在首次出生点启动时调用一次（开关关则不显示 S，但 storyShown 已置真） */
  startOpeningS(): void {
    this.storyShown = true;
    if (!Settings.data.storySubtitles) {
      this.hideBar();
      return;
    }
    this.currentKind = 's';
    this.currentIdx = null;
    this.uiState = 'show';
    this.timer = 5;
    this.showText(Settings.data.locale === 'en' ? this.story.storyEn : this.story.story);
  }

  /** 灯柱首次激活边沿（orderedIndex 已由 LevelWorld 按 x 升序、同 x y 降序绑定好 0/1） */
  notifyCheckpointActivated(orderedIndex: number): void {
    if (orderedIndex !== 0 && orderedIndex !== 1) return;
    if (this.runShown.has(orderedIndex) || this.queue.includes(orderedIndex)) return;
    this.queue.push(orderedIndex);
  }

  /** 唯一 C 开播入口：S/C 结束与 idle 有队列时全部调用这里 */
  private startNext(): void {
    if (!Settings.data.storySubtitles) return;
    if (this.queue.length === 0) return;
    const idx = this.queue.shift()!;
    this.runShown.add(idx);
    Save.addEchoToJournal(`${this.levelId}:c:${idx}`);
    this.currentKind = 'c';
    this.currentIdx = idx;
    this.uiState = 'show';
    this.timer = 4.5;
    const echo = this.story.echoes[idx];
    if (echo) this.showText(Settings.data.locale === 'en' ? echo.textEn : echo.text);
  }

  private finishCurrent(): void {
    this.uiState = 'idle';
    this.timer = 0;
    this.currentKind = null;
    this.currentIdx = null;
    this.hideBar();
  }

  private showText(text: string): void {
    if (!this.bar) return;
    this.inner.textContent = text;
    this.bar.classList.remove('story-bar--idle');
  }

  /** 横条回到暗色空闲槽（不清 queue 之外的状态，不隐藏 DOM 高度） */
  hideBar(): void {
    if (!this.bar) return;
    this.inner.textContent = '';
    this.bar.classList.add('story-bar--idle');
  }

  /** 字幕开关伪代码（与设置页 toggle 对应） */
  applyToggle(on: boolean): void {
    if (!on) {
      this.hideBar();
      this.queue.length = 0;
      this.uiState = 'idle';
      this.timer = 0;
      this.currentKind = null;
      this.currentIdx = null;
      this.storyShown = true; // 关掉后若重开，绝不补播开场 S
    }
  }

  update(dt: number): void {
    // 仅由 GameScene 在 state === 'playing' 时调用（暂停菜单期间不走字）
    if (!Settings.data.storySubtitles) {
      if (this.uiState !== 'idle' || this.queue.length > 0) this.applyToggle(false);
      return;
    }
    if (Settings.data.locale !== this.lastLocale) {
      this.lastLocale = Settings.data.locale;
      if (this.uiState === 'show') {
        if (this.currentKind === 's') {
          this.showText(Settings.data.locale === 'en' ? this.story.storyEn : this.story.story);
        } else if (this.currentKind === 'c' && this.currentIdx !== null) {
          const e = this.story.echoes[this.currentIdx];
          if (e) this.showText(Settings.data.locale === 'en' ? e.textEn : e.text);
        }
      }
    }

    if (this.uiState === 'show') {
      this.timer -= dt;
      if (this.timer <= 0) {
        this.finishCurrent();
        this.startNext();
      }
    } else if (this.queue.length > 0) {
      this.startNext();
    }
  }

  /** 死亡：结束当前在播文本，队列未播项保留待下一帧继续播 */
  onDeath(): void {
    this.finishCurrent();
  }

  /** 到达 E 通关：补全本关两条灯志解锁（持久化），清队列并复位状态机 */
  onWin(): void {
    Save.addEchoToJournal(`${this.levelId}:c:0`);
    Save.addEchoToJournal(`${this.levelId}:c:1`);
    this.queue.length = 0;
    this.finishCurrent();
    Save.persist();
  }

  get debugSnapshot() {
    return {
      uiState: this.uiState,
      timer: this.timer,
      queueLength: this.queue.length,
      runShown: this.runShown.size,
      storyShown: this.storyShown,
      currentKind: this.currentKind,
    };
  }

  destroy(): void {
    this.onWinCleanupOnly();
    if (this.bar) {
      this.bar.innerHTML = '';
      this.bar.classList.add('story-bar--idle');
      this.bar.classList.remove('story-bar--menu');
    }
  }

  private onWinCleanupOnly(): void {
    this.queue.length = 0;
    this.uiState = 'idle';
    this.timer = 0;
    this.currentKind = null;
    this.currentIdx = null;
    this.hideBar();
  }

  /** 菜单/非战役时把横条置为纯装饰模式 */
  static showIdleDecoration(): void {
    const bar = document.getElementById('story-bar');
    if (bar) {
      bar.innerHTML = '';
      bar.classList.add('story-bar--idle');
      bar.classList.remove('story-bar--menu');
    }
  }
}
