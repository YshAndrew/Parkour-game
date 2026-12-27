/**
 * 路线执行 bot。
 *
 * 生成器把主线拆成若干"移动"（walk / jump / jumpup / drop / bounce / goalwalk），
 * 每个移动由一个闭环控制器执行；求解器在少量候选战术里挑第一个"能稳稳站到
 * 目标格"的战术，并对起跳时机做 ±3px / ±1 帧的扰动复核，
 * 相当于给每一步都留了余量 —— 地图不会依赖极限操作。
 */

import { TILE, P_W, P_H, GROUND_ACCEL, AIR_ACCEL } from './constants.ts';
import {
  World,
  type PState,
  type Input,
  cloneState,
  C_SPIKE,
  C_SOLID,
  C_ONEWAY,
  C_LAVA,
} from './physics.ts';
import type { MoveSpec, Tactic } from './types.ts';

export interface RunResult {
  ok: boolean;
  end: PState;
  frames: number;
  reason: string;
}

export interface SolveResult {
  ok: boolean;
  tactic: Tactic | null;
  end: PState | null;
  reason: string;
  tried: number;
}

/** 扰动：起跳提前量 ±3px、冲刺延后 / 提前 1 帧、空中瞄准点 ±4px */
const PERTURB: { m: number; f: number; a: number }[] = [
  { m: 3, f: 1, a: 4 },
  { m: -3, f: -1, a: -4 },
];

const MAX_FRAMES = 480;

function setDir(inp: Input, dir: number): void {
  inp.left = dir < 0;
  inp.right = dir > 0;
}

/** 表面格 (c, r) 是否严格可站立：站立格与头顶格都必须空且无危险 */
export function standableAt(world: World, c: number, r: number): boolean {
  const s = world.code(c, r);
  if (s !== C_SOLID && s !== C_ONEWAY) return false;
  const bad = (x: number): boolean =>
    x === C_SOLID || x === C_ONEWAY || x === C_SPIKE || x === C_LAVA;
  return !bad(world.code(c, r - 1)) && !bad(world.code(c, r - 2));
}

/** 助跑阶段：前方 margin 像素内、脚所在行是否有尖刺 */
function spikeAhead(world: World, s: PState, dir: number, margin: number): boolean {
  if (!s.grounded) return false;
  const r = Math.floor((s.y + P_H - 1) / TILE);
  const edge = dir > 0 ? s.x + P_W : s.x;
  const a = Math.floor((edge - 0.01) / TILE);
  const b = Math.floor((edge + margin * dir) / TILE);
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  for (let c = lo; c <= hi; c++) {
    if (world.code(c, r) === C_SPIKE) return true;
  }
  return false;
}

/** 身体横向范围 [x0, x1] 在第 r 行是否压着尖刺 */
function spikeInRow(world: World, r: number, x0: number, x1: number): boolean {
  const c0 = Math.floor(x0 / TILE);
  const c1 = Math.floor(x1 / TILE);
  for (let c = c0; c <= c1; c++) {
    if (world.code(c, r) === C_SPIKE) return true;
  }
  return false;
}

/** 落定阶段：从当前位置走到目标格之间是否有尖刺 */
function spikeBetween(world: World, s: PState, target: number): boolean {
  const r = Math.floor((s.y + P_H - 1) / TILE);
  const a = Math.floor((s.x - 0.01) / TILE);
  const b = Math.floor((s.x + P_W + 0.01) / TILE);
  const lo = Math.min(a, target);
  const hi = Math.max(b, target);
  for (let c = lo; c <= hi; c++) {
    if (world.code(c, r) === C_SPIKE) return true;
  }
  return false;
}

/** 严格完成：稳稳站在目标格上，且该格严格可站立 */
function finishedStrict(world: World, s: PState, mv: MoveSpec, t: Tactic): boolean {
  if (!s.grounded || s.dead) return false;
  if (Math.abs(s.vx) > 20) return false;
  const c = Math.floor((s.x + P_W / 2) / TILE);
  if (c !== t.target) return false;
  const row = world.supportRow(s);
  if (row !== mv.surfRow) return false;
  return standableAt(world, c, row);
}

/** 宽松完成（用于扰动复核）：没死、站在目标平台上 */
function finishedLoose(world: World, s: PState, mv: MoveSpec): boolean {
  if (!s.grounded || s.dead) return false;
  if (world.supportRow(s) !== mv.surfRow) return false;
  if (mv.kind === 'walk' || mv.kind === 'goalwalk') return true;
  return s.x >= mv.px0 * TILE - 0.5 && s.x + P_W <= mv.px1 * TILE + 0.5;
}

/**
 * 用战术 t 执行移动 mv。
 * loose = true 时只要求"安全落在目标平台上"（扰动复核用）。
 * trace 给定时逐帧追加 [x, y, grounded]。
 */
export function runTactic(
  world: World,
  start: PState,
  mv: MoveSpec,
  t: Tactic,
  loose: boolean,
  trace?: number[],
): RunResult {
  const s = cloneState(start);
  const inp: Input = { left: false, right: false, jump: false, dash: false };
  const dir = mv.dir;
  const tcx = t.target * TILE + TILE / 2;
  let phase = 0; // 0 助跑 / 1 跳越尖刺 / 2 空中 / 3 落定
  let dashAt = -1;
  let hopRow = -1;
  let frames = 0;

  const fail = (reason: string): RunResult => ({ ok: false, end: s, frames, reason });
  const done = (): RunResult => ({ ok: true, end: s, frames, reason: '' });

  for (frames = 0; frames < MAX_FRAMES; frames++) {
    if (s.reached) return mv.untilReached || mv.reachOk ? done() : fail('reached-early');
    inp.left = false;
    inp.right = false;
    inp.jump = false;
    inp.dash = false;

    if (phase === 0) {
      setDir(inp, dir);
      if (mv.kind === 'walk' || mv.kind === 'goalwalk') {
        if (s.grounded) {
          if (spikeAhead(world, s, dir, t.hop)) {
            inp.jump = true;
            hopRow = Math.floor((s.y + P_H - 1) / TILE);
            phase = 1;
          } else if (mv.kind === 'goalwalk') {
            if (s.reached) return done();
            if (s.x + P_W / 2 >= tcx - 26) phase = 3;
          } else if (s.x + P_W / 2 >= tcx - 26) {
            phase = 3;
          }
        }
      } else if (mv.kind === 'jump') {
        if (s.grounded) {
          if (spikeAhead(world, s, dir, t.hop)) {
            inp.jump = true;
            hopRow = Math.floor((s.y + P_H - 1) / TILE);
            phase = 1;
          } else {
            const lead = dir > 0 ? s.x + P_W : s.x;
            const passed = dir > 0 ? lead - mv.trigX : mv.trigX - lead;
            if (passed > 12) return fail('run-past-edge');
            if (passed >= -t.margin) {
              inp.jump = true;
              phase = 2;
              dashAt = t.dashDelay >= 0 ? frames + t.dashDelay : -1;
            }
          }
        }
      } else if (mv.kind === 'jumpup') {
        if (s.grounded) {
          inp.jump = true;
          phase = 2;
          dashAt = -1;
        }
      } else if (mv.kind === 'drop') {
        if (!s.grounded) phase = 2;
      } else if (mv.kind === 'bounce') {
        if (!s.grounded && s.vy < 0) phase = 2;
      }
    } else if (phase === 1) {
      // 跳越尖刺：压着尖刺就继续向前，越过整组尖刺后空中刹车
      if (s.grounded) {
        phase = 0;
      } else if (hopRow >= 0 && !spikeInRow(world, hopRow, s.x - 6, s.x + P_W + 6)) {
        setDir(inp, -dir);
        if (Math.abs(s.vx) <= 2) phase = 0;
      } else {
        setDir(inp, dir);
      }
    } else if (phase === 2) {
      if (dashAt >= 0 && frames === dashAt && !s.grounded) inp.dash = true;
      if (t.policy === 0) {
        setDir(inp, dir);
      } else if (t.policy === 1) {
        // 瞄准目标格：按"预测刹车点"修正方向（移动本身可能是向左走的）。
        // 只看当前位置会冲过头再往回摆，落点窄的平台会被甩出去；
        // 用 v²/2a 预估停下时的位置，够得着就不按键，够不着才反向刹车。
        const cx = s.x + P_W / 2;
        const aim = tcx + t.aim;
        const stop = (s.vx * s.vx) / (2 * AIR_ACCEL);
        const pred = cx + (s.vx > 0 ? stop : -stop);
        if (pred < aim - 2) setDir(inp, 1);
        else if (pred > aim + 2) setDir(inp, -1);
      } else {
        setDir(inp, -dir);
      }
      if (s.grounded) phase = 3;
    } else {
      // 落定：按刹车距离决定继续走还是刹车，最后微调到目标格中心
      if (!s.grounded) return fail('settle-fell');
      if (mv.untilReached) {
        if (s.reached) return done();
        setDir(inp, dir);
      } else {
        const cx = s.x + P_W / 2;
        const dx = tcx - cx;
        const v = s.vx;
        if (Math.abs(dx) <= 3 && Math.abs(v) <= 20) {
          const ok = loose ? finishedLoose(world, s, mv) : finishedStrict(world, s, mv, t);
          return ok ? done() : fail('settle-bad');
        }
        const stopDist = (v * v) / (2 * GROUND_ACCEL) + 1;
        if (Math.abs(v) > 2 && (Math.abs(dx) <= stopDist || Math.abs(dx) <= 0.5)) {
          if (v > 0) inp.left = true;
          else inp.right = true;
        } else {
          if (spikeBetween(world, s, t.target)) return fail('settle-spike');
          setDir(inp, dx > 0 ? 1 : -1);
        }
      }
    }

    world.step(s, inp);
    if (trace) trace.push(s.x, s.y, s.grounded ? 1 : 0);
    if (s.dead) return fail(s.deadReason || 'dead');
    if (s.reached) return mv.untilReached || mv.reachOk ? done() : fail('reached-early');
  }
  return fail('timeout');
}

/** 候选战术：按"最可能成功"的顺序排列 */
export function* candidates(mv: MoveSpec): Generator<Tactic> {
  const policies: (0 | 1 | 2)[] =
    mv.kind === 'jump' || mv.kind === 'jumpup' ? [1, 0] : [0, 1, 2];
  const dashes = mv.dash ? [14, 12, 16, 10, 8, 18] : [-1];
  for (const hop of [6, 3, 10]) {
    for (const target of mv.targets) {
      for (const margin of mv.margins) {
        for (const dashDelay of dashes) {
          for (const policy of policies) {
            yield { target, margin, dashDelay, policy, hop, aim: 0 };
          }
        }
      }
    }
  }
}

/**
 * 为一个移动挑战术：
 *  1. 严格通过；
 *  2. 起跳时机扰动后仍安全（留余量）；
 *  3. 加速带段落额外要求"关掉加速带也能过"。
 */
export function solveMove(
  world: World,
  start: PState,
  mv: MoveSpec,
  maxTries = 160,
): SolveResult {
  let tried = 0;
  for (const t of candidates(mv)) {
    if (++tried > maxTries) break;
    const r = runTactic(world, start, mv, t, false);
    if (!r.ok) continue;

    let robust = true;
    for (const d of PERTURB) {
      const t2: Tactic = {
        target: t.target,
        margin: t.margin + d.m,
        dashDelay: t.dashDelay >= 0 ? Math.max(0, t.dashDelay + d.f) : -1,
        policy: t.policy,
        hop: Math.max(1, t.hop + d.m),
        aim: t.aim + d.a,
      };
      if (!runTactic(world, start, mv, t2, true).ok) {
        robust = false;
        break;
      }
    }
    if (!robust) continue;

    if (mv.strictNoBoost) {
      const plain = world.withBoost(false);
      if (!runTactic(plain, start, mv, t, false).ok) continue;
    }
    return { ok: true, tactic: t, end: r.end, reason: '', tried };
  }
  return { ok: false, tactic: null, end: null, reason: 'no-tactic', tried };
}

/** 调试 / 测试用：列出某个移动的全部候选战术 */
export function listTactics(mv: MoveSpec): Tactic[] {
  return Array.from(candidates(mv));
}
