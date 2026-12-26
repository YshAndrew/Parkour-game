/**
 * 程序化像素音频引擎（Web Audio API 实时合成，零外部音频文件）
 * ==========================================================
 * - SFX：方波 / 三角波 / 锯齿波扫频 + 白噪声包络，覆盖跳跃、二段跳、蹬墙跳、落地、
 *   冲刺、超级冲刺、弹跳板、加速带、金币、检查点、死亡、通关、UI 点击。
 * - BGM：前瞻调度（lookahead scheduler）的 16 分音符 chiptune 循环器，内置菜单与
 *   森林 / 苔窟 / 云海三主题关卡循环乐段。
 * - 边界约束（PRD §6.3）：
 *   1) 音频失败绝不阻断玩法：所有入口 try/catch，不支持 AudioContext 的环境全部 no-op；
 *   2) BGM / SFX 开关关闭即对应总线静音（不影响另一方）；
 *   3) 首次用户手势（pointerdown / keydown / 按钮点击）解锁 AudioContext；
 *   4) Node 环境（npm run check / simulate）无 window，完全不触碰 AudioContext。
 */

import { Settings } from './settings.ts';

export type SfxName =
  | 'jump'
  | 'airJump'
  | 'wallJump'
  | 'land'
  | 'dash'
  | 'superdash'
  | 'bounce'
  | 'boost'
  | 'coin'
  | 'checkpoint'
  | 'death'
  | 'win'
  | 'ui';

export type BgmTrack = 'menu' | 'forest' | 'cave' | 'sky';

interface BgmSpec {
  bpm: number;
  /** 4 小节 = 64 个 16 分步，每 16 步对应一个和弦根音 */
  roots: number[];
  /** 主旋律（三角波，0 为休止符） */
  lead: number[];
  /** 高频分解和弦（方波，音量压得很低作点缀） */
  arp: number[];
}

const N = (arr: number[]) => arr;

const TRACKS: Record<BgmTrack, BgmSpec> = {
  menu: {
    bpm: 90,
    roots: [45, 41, 48, 43], // Am - F - C - G
    lead: N([
      69, 0, 72, 0, 76, 0, 72, 0, 74, 0, 72, 0, 69, 0, 0, 0,
      65, 0, 69, 0, 72, 0, 69, 0, 67, 0, 69, 0, 65, 0, 0, 0,
      67, 0, 72, 0, 76, 0, 79, 0, 76, 0, 72, 0, 74, 0, 0, 0,
      67, 0, 71, 0, 74, 0, 71, 0, 67, 0, 64, 0, 67, 0, 0, 0,
    ]),
    arp: N([
      57, 60, 64, 60, 57, 60, 64, 60, 57, 60, 64, 60, 57, 60, 64, 60,
      53, 57, 60, 57, 53, 57, 60, 57, 53, 57, 60, 57, 53, 57, 60, 57,
      48, 55, 60, 55, 48, 55, 60, 55, 48, 55, 60, 55, 48, 55, 60, 55,
      55, 59, 62, 59, 55, 59, 62, 59, 55, 59, 62, 59, 55, 59, 62, 59,
    ]),
  },
  forest: {
    bpm: 124,
    roots: [48, 43, 45, 41], // C - G - Am - F
    lead: N([
      72, 0, 76, 0, 79, 0, 76, 74, 0, 72, 0, 74, 76, 0, 0, 0,
      71, 0, 74, 0, 79, 0, 74, 72, 0, 71, 0, 67, 71, 0, 0, 0,
      69, 0, 72, 0, 76, 0, 79, 76, 0, 72, 0, 76, 74, 0, 72, 0,
      77, 0, 76, 0, 74, 0, 72, 69, 0, 67, 0, 69, 72, 0, 0, 0,
    ]),
    arp: N([
      60, 64, 67, 64, 60, 64, 67, 64, 60, 64, 67, 64, 60, 64, 67, 64,
      55, 59, 62, 59, 55, 59, 62, 59, 55, 59, 62, 59, 55, 59, 62, 59,
      57, 60, 64, 60, 57, 60, 64, 60, 57, 60, 64, 60, 57, 60, 64, 60,
      53, 57, 60, 57, 53, 57, 60, 57, 53, 57, 60, 57, 55, 59, 62, 59,
    ]),
  },
  cave: {
    bpm: 108,
    roots: [38, 38, 41, 45], // Dm - Dm - F - A（低音紧凑神秘洞穴感）
    lead: N([
      62, 0, 0, 65, 0, 0, 69, 0, 68, 0, 65, 0, 62, 0, 0, 0,
      62, 0, 0, 65, 0, 0, 67, 0, 69, 0, 67, 0, 65, 0, 0, 0,
      65, 0, 0, 69, 0, 0, 72, 0, 69, 0, 67, 0, 65, 0, 0, 0,
      69, 0, 0, 68, 0, 0, 69, 0, 64, 0, 61, 0, 62, 0, 0, 0,
    ]),
    arp: N([
      50, 0, 57, 0, 62, 0, 57, 0, 50, 0, 57, 0, 62, 0, 57, 0,
      50, 0, 57, 0, 62, 0, 57, 0, 50, 0, 57, 0, 62, 0, 57, 0,
      53, 0, 57, 0, 60, 0, 57, 0, 53, 0, 57, 0, 60, 0, 57, 0,
      57, 0, 61, 0, 64, 0, 61, 0, 57, 0, 61, 0, 64, 0, 61, 0,
    ]),
  },
  sky: {
    bpm: 130,
    roots: [41, 48, 43, 45], // F - C - G - Am（明亮高空感）
    lead: N([
      77, 0, 76, 77, 0, 79, 0, 81, 79, 0, 76, 0, 72, 0, 0, 0,
      76, 0, 79, 0, 84, 0, 79, 76, 0, 74, 0, 72, 74, 0, 0, 0,
      79, 0, 74, 79, 0, 83, 0, 86, 83, 0, 79, 0, 74, 0, 0, 0,
      76, 0, 72, 76, 0, 81, 0, 79, 76, 0, 74, 0, 72, 0, 0, 0,
    ]),
    arp: N([
      65, 69, 72, 77, 72, 69, 65, 69, 65, 69, 72, 77, 72, 69, 65, 69,
      60, 64, 67, 72, 67, 64, 60, 64, 60, 64, 67, 72, 67, 64, 60, 64,
      55, 59, 62, 67, 62, 59, 55, 59, 55, 59, 62, 67, 62, 59, 55, 59,
      57, 60, 64, 69, 64, 60, 57, 60, 57, 60, 64, 69, 64, 60, 57, 60,
    ]),
  },
};

/** 同类音效最短重触发间隔（毫秒），防止连帧刷屏或机关驻留时爆音 */
const MIN_SFX_INTERVAL_MS: Record<SfxName, number> = {
  jump: 45,
  airJump: 45,
  wallJump: 45,
  land: 110,
  dash: 50,
  superdash: 60,
  bounce: 90,
  boost: 130,
  coin: 35,
  checkpoint: 120,
  death: 180,
  win: 300,
  ui: 40,
};

const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

type Ctor = new () => AudioContext;

function getAudioCtor(): Ctor | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
  return w.AudioContext ?? w.webkitAudioContext ?? null;
}

interface AudioContextWithHook extends AudioContext {
  datasetHooked?: boolean;
}

class ChiptuneAudio {
  private ctx: AudioContextWithHook | null = null;
  private masterGain: GainNode | null = null;
  private bgmGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private noiseBuf: AudioBuffer | null = null;

  private inited = false;
  private gestureSeen = false;
  private bgmTimer: ReturnType<typeof setInterval> | null = null;
  private currentTrack: BgmTrack | null = null;
  private wantedTrack: BgmTrack | null = null;
  private stepIndex = 0;
  private nextNoteTime = 0;
  private bgmDucked = false;

  private lastSfxAt: Record<string, number> = {};
  private activeVoices = 0;
  private totalSfxPlayed = 0;

  /** 初始化事件监听与设置订阅（可重复调用，幂等） */
  init() {
    if (this.inited) return;
    this.inited = true;
    try {
      Settings.subscribe(() => this.applySettings());
      if (typeof window !== 'undefined') {
        const onGesture = (e: Event) => {
          if (e.isTrusted) this.gestureSeen = true;
          this.unlock();
        };
        window.addEventListener('pointerdown', onGesture, { passive: true });
        window.addEventListener('keydown', onGesture, { passive: true });
        window.addEventListener('touchstart', onGesture, { passive: true });
      }
    } catch {}
  }

  /**
   * 创建 / 恢复 AudioContext。首次真实用户手势前不创建 AudioContext，
   * 避免触发 Chrome 的 "AudioContext was not allowed to start" 自动播放警告；
   * BGM 意图会先记在 wantedTrack，手势解锁后自动开播。
   */
  unlock(forceGesture = false): boolean {
    try {
      const C = getAudioCtor();
      if (!C) return false;
      if (forceGesture) this.gestureSeen = true;
      if (!this.ctx && !this.gestureSeen) return false;
      if (!this.ctx) {
        const ctx = new C();
        this.ctx = ctx;
        this.masterGain = ctx.createGain();
        this.bgmGain = ctx.createGain();
        this.sfxGain = ctx.createGain();
        this.bgmGain.connect(this.masterGain);
        this.sfxGain.connect(this.masterGain);
        this.masterGain.connect(ctx.destination);

        // 预生成 0.5s 白噪声 buffer
        const len = Math.floor(ctx.sampleRate * 0.5);
        const buf = ctx.createBuffer(1, len, ctx.sampleRate);
        const ch = buf.getChannelData(0);
        for (let i = 0; i < len; i++) ch[i] = Math.random() * 2 - 1;
        this.noiseBuf = buf;
        this.applySettings();
      }
      if (this.ctx.state === 'suspended') {
        const ctx = this.ctx;
        void ctx.resume().then(() => {
          if (ctx.state === 'running' && this.wantedTrack && Settings.data.bgmEnabled) {
            this.ensureBgmLoop();
          }
        }).catch(() => {});
      }
      // 监听状态迁移：浏览器异步把状态切到 running 后立即拉起 BGM 循环器
      if (!this.ctx.datasetHooked) {
        this.ctx.datasetHooked = true;
        this.ctx.addEventListener('statechange', () => {
          if (this.ctx && this.ctx.state === 'running' && this.wantedTrack && Settings.data.bgmEnabled) {
            this.ensureBgmLoop();
          }
        });
      }
      if (this.ctx.state === 'running' && this.wantedTrack && Settings.data.bgmEnabled) {
        this.ensureBgmLoop();
      }
      return true;
    } catch {
      return false;
    }
  }

  /** 把 Settings 里的音量与开关同步到 GainNode（关闭开关即对应总线归零） */
  applySettings() {
    try {
      if (!this.ctx || !this.masterGain || !this.bgmGain || !this.sfxGain) return;
      const now = this.ctx.currentTime;
      const d = Settings.data;
      this.masterGain.gain.setTargetAtTime(d.masterVolume, now, 0.02);
      this.bgmGain.gain.setTargetAtTime(d.bgmEnabled ? d.bgmVolume * (this.bgmDucked ? 0.4 : 1) : 0, now, 0.03);
      this.sfxGain.gain.setTargetAtTime(d.sfxEnabled ? d.sfxVolume : 0, now, 0.02);
      if (d.bgmEnabled && this.wantedTrack && this.ctx.state === 'running') {
        this.ensureBgmLoop();
      }
    } catch {}
  }

  /** 设置 BGM 开关之外的临时压音量（如暂停时压低背景音乐，开关仍严格由 Settings 决定） */
  duckBgm(ducked: boolean) {
    this.bgmDucked = ducked;
    this.applySettings();
  }

  /** 请求播放某轨 BGM（循环）。未解锁时先记住意图，首次交互后自动开始。 */
  playBgm(track: BgmTrack) {
    this.init();
    try {
      this.wantedTrack = track;
      if (!this.ctx || this.ctx.state !== 'running') {
        this.unlock();
        return;
      }
      if (this.currentTrack !== track || !this.bgmTimer) {
        this.stopLoopOnly();
        this.currentTrack = track;
        this.stepIndex = 0;
        this.nextNoteTime = this.ctx.currentTime + 0.06;
        this.ensureBgmLoop();
      }
      if (!Settings.data.bgmEnabled) return;
    } catch {}
  }

  stopBgm() {
    this.wantedTrack = null;
    this.stopLoopOnly();
  }

  private stopLoopOnly() {
    if (this.bgmTimer !== null) {
      clearInterval(this.bgmTimer);
      this.bgmTimer = null;
    }
    this.currentTrack = null;
  }

  private ensureBgmLoop() {
    if (this.bgmTimer !== null || !this.wantedTrack || !Settings.data.bgmEnabled) return;
    const ctx = this.ctx;
    if (!ctx || ctx.state !== 'running') return;
    this.currentTrack = this.wantedTrack;
    if (this.nextNoteTime < ctx.currentTime) this.nextNoteTime = ctx.currentTime + 0.05;
    this.bgmTimer = setInterval(() => this.scheduleBgm(), 40);
  }

  private scheduleBgm() {
    try {
      const ctx = this.ctx;
      if (!ctx || !this.currentTrack || ctx.state !== 'running') return;
      if (!Settings.data.bgmEnabled) {
        // 开关关闭时不继续排音符，重新开启时由 applySettings 拉起循环
        clearInterval(this.bgmTimer!);
        this.bgmTimer = null;
        return;
      }
      const spec = TRACKS[this.currentTrack];
      const stepSec = 60 / spec.bpm / 4;
      // 标签页切后台节流后追赶保护：丢弃积压步，保持节奏不叠音
      if (this.nextNoteTime < ctx.currentTime - 0.25) {
        this.nextNoteTime = ctx.currentTime + 0.05;
      }
      const lookahead = ctx.currentTime + 0.14;
      while (this.nextNoteTime < lookahead) {
        this.scheduleStep(spec, this.stepIndex % 64, this.nextNoteTime, stepSec);
        this.nextNoteTime += stepSec;
        this.stepIndex++;
      }
    } catch {}
  }

  private scheduleStep(spec: BgmSpec, idx: number, t: number, stepSec: number) {
    const bgm = this.bgmGain;
    if (!bgm) return;
    const bar = Math.floor(idx / 16);
    const inBar = idx % 16;
    const root = spec.roots[bar];

    // 低音：每拍根音，后半拍五度，稳重不抢耳
    if (inBar % 4 === 0) {
      this.voice(bgm, 'triangle', mtof(root - 12), mtof(root - 12), t, stepSec * 2.6, 0.22);
    } else if (inBar === 6 || inBar === 14) {
      this.voice(bgm, 'triangle', mtof(root - 5), mtof(root - 5), t, stepSec * 1.6, 0.14);
    }

    // 主旋：三角波温暖旋律
    const lead = spec.lead[idx];
    if (lead) {
      const dur = this.heldSteps(spec.lead, idx) * stepSec * 0.88;
      this.voice(bgm, 'triangle', mtof(lead), mtof(lead), t, dur, 0.16);
    }

    // 分解和弦点缀：方波小音量，隔步发声避免密集刺耳
    const arp = spec.arp[idx];
    if (arp && inBar % 2 === 0) {
      this.voice(bgm, 'square', mtof(arp), mtof(arp), t, stepSec * 0.8, 0.028);
    }
  }

  private heldSteps(arr: number[], idx: number): number {
    let n = 1;
    while (idx + n < arr.length && arr[idx + n] === 0 && n < 4) n++;
    return n;
  }

  /** 播放一个像素音效 */
  sfx(name: SfxName) {
    try {
      if (!Settings.data.sfxEnabled) return;
      const ctx = this.ctx;
      const out = this.sfxGain;
      if (!ctx || !out || ctx.state !== 'running') return;
      const nowMs = performance.now();
      if (nowMs - (this.lastSfxAt[name] ?? -1e9) < MIN_SFX_INTERVAL_MS[name]) return;
      if (this.activeVoices > 48) return;
      this.lastSfxAt[name] = nowMs;
      this.totalSfxPlayed++;

      const t = ctx.currentTime + 0.005;
      switch (name) {
        case 'jump':
          this.voice(out, 'square', 300, 620, t, 0.11, 0.085);
          break;
        case 'airJump':
          this.voice(out, 'square', 480, 940, t, 0.12, 0.08);
          this.voice(out, 'triangle', 720, 1240, t + 0.02, 0.12, 0.1);
          break;
        case 'wallJump':
          this.voice(out, 'square', 410, 790, t, 0.09, 0.08);
          this.noise(out, t, 0.05, 0.08, 1800);
          break;
        case 'land':
          this.voice(out, 'triangle', 150, 62, t, 0.075, 0.15);
          this.noise(out, t, 0.045, 0.06, 700);
          break;
        case 'dash':
          this.voice(out, 'sawtooth', 920, 230, t, 0.13, 0.07, 1600);
          this.noise(out, t, 0.09, 0.09, 1400);
          break;
        case 'superdash':
          this.voice(out, 'sawtooth', 260, 980, t, 0.18, 0.08, 2400);
          this.voice(out, 'square', 520, 1320, t + 0.03, 0.16, 0.06);
          break;
        case 'bounce':
          this.voice(out, 'square', 260, 660, t, 0.09, 0.09);
          this.voice(out, 'square', 660, 1040, t + 0.07, 0.11, 0.085);
          break;
        case 'boost':
          this.voice(out, 'triangle', 620, 1240, t, 0.09, 0.13);
          this.voice(out, 'square', 880, 1320, t + 0.03, 0.07, 0.04);
          break;
        case 'coin':
          // 经典双音金币：B5 → E6
          this.voice(out, 'square', 987.77, 987.77, t, 0.07, 0.075);
          this.voice(out, 'square', 1318.51, 1318.51, t + 0.07, 0.16, 0.075);
          break;
        case 'checkpoint': {
          const notes = [523.25, 659.25, 783.99, 1046.5];
          notes.forEach((f, i) => {
            this.voice(out, 'square', f, f, t + i * 0.075, 0.11, 0.06);
            this.voice(out, 'triangle', f, f, t + i * 0.075, 0.13, 0.1);
          });
          break;
        }
        case 'death':
          this.voice(out, 'sawtooth', 440, 85, t, 0.32, 0.1, 1200);
          this.voice(out, 'square', 330, 60, t + 0.05, 0.3, 0.07);
          this.noise(out, t, 0.2, 0.12, 900);
          break;
        case 'win': {
          const notes = [392, 523.25, 659.25, 783.99];
          notes.forEach((f, i) => {
            this.voice(out, 'square', f, f, t + i * 0.09, 0.11, 0.065);
            this.voice(out, 'triangle', f, f, t + i * 0.09, 0.14, 0.11);
          });
          this.voice(out, 'square', 1046.5, 1046.5, t + 0.38, 0.36, 0.075);
          this.voice(out, 'triangle', 1046.5, 1046.5, t + 0.38, 0.4, 0.14);
          break;
        }
        case 'ui':
          this.voice(out, 'square', 740, 980, t, 0.045, 0.05);
          break;
      }
    } catch {}
  }

  private voice(
    dest: GainNode,
    type: OscillatorType,
    f0: number,
    f1: number,
    start: number,
    dur: number,
    peak: number,
    lowpassHz?: number,
  ) {
    const ctx = this.ctx;
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, f0), start);
    if (Math.abs(f1 - f0) > 0.5) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), start + dur);
    }
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);

    if (lowpassHz) {
      const filt = ctx.createBiquadFilter();
      filt.type = 'lowpass';
      filt.frequency.setValueAtTime(lowpassHz, start);
      osc.connect(filt);
      filt.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(dest);

    this.activeVoices++;
    osc.onended = () => {
      this.activeVoices = Math.max(0, this.activeVoices - 1);
      try {
        osc.disconnect();
        g.disconnect();
      } catch {}
    };
    osc.start(start);
    osc.stop(start + dur + 0.02);
  }

  private noise(dest: GainNode, start: number, dur: number, peak: number, bandHz: number) {
    const ctx = this.ctx;
    const buf = this.noiseBuf;
    if (!ctx || !buf) return;
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const filt = ctx.createBiquadFilter();
    filt.type = 'bandpass';
    filt.frequency.setValueAtTime(bandHz, start);
    filt.Q.setValueAtTime(0.8, start);
    const g = ctx.createGain();
    g.gain.setValueAtTime(peak, start);
    g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
    src.connect(filt);
    filt.connect(g);
    g.connect(dest);
    src.start(start, Math.random() * 0.2);
    src.stop(start + dur + 0.02);
  }

  /** 供自动化验收读取内部状态（不暴露敏感信息） */
  debugState() {
    return {
      supported: getAudioCtor() !== null,
      created: this.ctx !== null,
      state: this.ctx?.state ?? 'none',
      bgmTrack: this.currentTrack,
      wantedBgm: this.wantedTrack,
      bgmScheduling: this.bgmTimer !== null,
      masterGain: this.masterGain?.gain.value ?? null,
      bgmGain: this.bgmGain?.gain.value ?? null,
      sfxGain: this.sfxGain?.gain.value ?? null,
      activeVoices: this.activeVoices,
      totalSfxPlayed: this.totalSfxPlayed,
    };
  }
}

export const Audio = new ChiptuneAudio();
