/* ============================================================
 * Physics Lab ? physics-engine.js????????????
 * ????????? / ?? / ?? / ???? / ???? / CCD /
 * ??? / ?? / ?? / ??? / ?????? / 2D ??????????
 * ? DOM???????Matter.js ??? Matter?bindMatter ? require ????
 *
 * ???: <script src="matter.min.js"></script>
 *         <script src="physics-engine.js"></script> ? window.PhysicsEngine
 * Node:   const PE = require('./physics-engine.js') ? import PE from './physics-engine.mjs'
 * ESM:    ???/Node ??? physics-engine.mjs???????/CommonJS ???
 * ============================================================ */
(function (root, factory) {
  var api = factory(root);
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.PhysicsEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  /* ---------------- Matter ?? / ?? ----------------
   * ??????? Matter??? bindMatter(M) ? Node require('matter-js')? */
  let _MatterRef = null;
  function bindMatter(M) { _MatterRef = M; return M; }
  function resolveMatter() {
    if (_MatterRef) return _MatterRef;
    if (typeof Matter !== 'undefined' && Matter) return Matter;
    if (root && root.Matter) return root.Matter;
    if (typeof require === 'function') {
      try { return require('matter-js'); } catch (e) { /* ???/????? */ }
    }
    return null;
  }
  function Matter_allConstraints(engine) {
    const M = resolveMatter();
    return M ? M.Composite.allConstraints(engine.world) : [];
  }
  function Matter_allBodies(engine) {
    const M = resolveMatter();
    return M ? M.Composite.allBodies(engine.world) : [];
  }

  /* ---------------- 单位制（经 matter-js 0.20.0 实证） ----------------
   * 引擎重力映射: gravity.y = g / 9.81，默认 gravity.scale = 0.001
   * 推导: gravity.y=1 时加速度 = 0.001 * (1000/60)^2 * 3600 = 1000 px/s²
   * 故 1m = 1000/9.81 px，所有换算由此派生。 */
  const G0 = 9.81;
  const PX_PER_M = 1000 / G0;          // ≈101.94 px/m
  const VEL_TO_MS = 60 / PX_PER_M;     // px/step → m/s ≈0.5886
  const IMPULSE_TO_N = 3600 / PX_PER_M; // 接触冲量 → N ≈35.316
  const FORCE_TO_MATTER = 1 / (G0 * 1000); // N → 引擎力单位 (÷9810)
  const SPRING_K_TO_MATTER = 1e-6;     // k(N/m)·Δx(px) → 引擎力（=1/(PX_PER_M·9810)）

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const num = (v, fallback) => {
    const n = parseFloat(v);
    return Number.isFinite(n) ? n : fallback;
  };

  /* ---------------- 几何 ---------------- */
  // 任意多边形面积质心（鞋带公式）；三角形退化为顶点均值
  function polygonCentroid(verts) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0; i < verts.length; i++) {
      const p = verts[i], q = verts[(i + 1) % verts.length];
      const cross = p.x * q.y - q.x * p.y;
      a += cross; cx += (p.x + q.x) * cross; cy += (p.y + q.y) * cross;
    }
    if (Math.abs(a) < 1e-9) {
      const n = verts.length;
      return { x: verts.reduce((s, v) => s + v.x, 0) / n, y: verts.reduce((s, v) => s + v.y, 0) / n };
    }
    a *= 0.5;
    return { x: cx / (6 * a), y: cy / (6 * a) };
  }

  // 直角三角形斜面顶点（局部坐标，外接矩形中心为原点）
  function rampVertices(w, h, isLeft) {
    return isLeft
      ? [{ x: -w / 2, y: h / 2 }, { x: w / 2, y: h / 2 }, { x: -w / 2, y: -h / 2 }]
      : [{ x: -w / 2, y: h / 2 }, { x: w / 2, y: h / 2 }, { x: w / 2, y: -h / 2 }];
  }

  // 斜面创建：补偿 fromVertices 的质心对齐偏移，使实体与预览框一致
  function createRampBody(Matter, cx, cy, w, h, isLeft, opts) {
    const verts = rampVertices(w, h, isLeft);
    const cen = polygonCentroid(verts);
    return Matter.Bodies.fromVertices(cx + cen.x, cy + cen.y, verts, Object.assign({
      isStatic: true, friction: 0.3, frictionStatic: 0.5, restitution: 0.1,
      density: 0.001, label: 'ramp',
    }, opts || {}));
  }

  // 约束锚点世界坐标（必须随物体旋转：angleA 为创建时角度）
  function anchorWorld(body, point, angleAtCreate) {
    const a = (body.angle || 0) - (angleAtCreate || 0);
    const px = point ? point.x : 0, py = point ? point.y : 0;
    const c = Math.cos(a), s = Math.sin(a);
    return { x: body.position.x + px * c - py * s, y: body.position.y + px * s + py * c };
  }


  /* ---------------- 曲面（圆弧槽/凸弧，静态分段组） ----------------
   * valley: 槽底 (cx,cy)，圆心在上方；hill: 顶点 (cx,cy)，圆心在下方。
   * 每 6° 一段静态矩形沿切向拼接（compound 凹形在无 poly-decomp 时不可靠），
   * 同组 plugin.curveId 贯穿，meta 存于每段 plugin.curve 供序列化/重建。 */
  /* Matter.Body.setStatic 会把 friction 强制置 1（frictionStatic 保留），
   * 导致静态体 options.friction 失效、接触 μ 退化为动态侧单方。静态创建后必须回写。 */
  function staticMu(b, f, fs) { b.friction = f; b.frictionStatic = fs; return b; }
  let _curveSeq = 0;
  const CURVE_DEFAULTS = { r: 2 * PX_PER_M, spanDeg: 120, thick: 0.15 * PX_PER_M, kind: 'valley', friction: 0.05, segDeg: 6 };
  function buildCurveSegs(Matter, meta) {
    const three = meta.a0 != null && meta.a1 != null; // 三点定位弧：角度区间直存，不再假设左右对称
    const spanRad = three ? (meta.a1 - meta.a0) : meta.spanDeg * Math.PI / 180;
    const n = Math.max(8, Math.round((spanRad * 180 / Math.PI) / (meta.segDeg || 6))); // segDeg 越小越光滑（ notch 冲击耗散↓）
    const half = spanRad / 2;
    const segs = [];
    const cyC = three ? meta.ocy : (meta.kind === 'hill' ? meta.cy + meta.r : meta.cy - meta.r);
    const cxC = three ? meta.ocx : meta.cx;
    for (let i = 0; i < n; i++) {
      const rr = meta.kind === 'hill' ? meta.r - meta.thick / 2 : meta.r + meta.thick / 2;
      let x, y, ang;
      if (three) {
        const th = meta.a0 + (i + 0.5) * (spanRad / n); // 标准圆参数角（+x 起，y 向下）
        x = cxC + Math.cos(th) * rr; y = cyC + Math.sin(th) * rr;
        ang = th + Math.PI / 2; // 长轴沿切线；valley/hill 差 π 不影响矩形朝向
      } else {
        const t = -half + (i + 0.5) * (2 * half / n);
        const sy = meta.kind === 'hill' ? -Math.cos(t) : Math.cos(t);
        x = meta.cx + Math.sin(t) * rr; y = cyC + sy * rr;
        ang = meta.kind === 'hill' ? t : -t;
      }
      const chord = 2 * rr * Math.sin(half / n) * 1.12; // 重叠 12% 防缝漏球
      const b = Matter.Bodies.rectangle(x, y, chord, meta.thick, {
        isStatic: true, friction: meta.friction, frictionStatic: meta.friction * 1.5, restitution: 0,
        angle: ang, label: '曲面',
      });
      b.plugin = { curveId: meta.curveId, curve: Object.assign({}, meta) };
      staticMu(b, meta.friction, meta.friction * 1.5);
      segs.push(b);
    }
    return segs;
  }
  /* 三点定弧：左端点/最低或最高点/右端点（点击顺序任意，按 x 排序归位）。
   * 外接圆唯一确定弧；存 ocx/ocy/a0/a1，cx/cy 仍为弧顶/弧底（面板与旧存档口径不变）。 */
  function curveFromThreePoints(p1, p2, p3) {
    const pts = [p1, p2, p3].filter(p => p && Number.isFinite(p.x) && Number.isFinite(p.y));
    if (pts.length < 3) return null;
    pts.sort((a, b) => a.x - b.x);
    const L = pts[0], M = pts[1], R = pts[2];
    if (Math.abs(M.x - L.x) < 1 || Math.abs(R.x - M.x) < 1) return null;
    const d = 2 * (L.x * (M.y - R.y) + M.x * (R.y - L.y) + R.x * (L.y - M.y));
    if (Math.abs(d) < 1e-6) return null; // 共线
    const l2 = L.x * L.x + L.y * L.y, m2 = M.x * M.x + M.y * M.y, r2 = R.x * R.x + R.y * R.y;
    const ox = (l2 * (M.y - R.y) + m2 * (R.y - L.y) + r2 * (L.y - M.y)) / d;
    const oy = (l2 * (R.x - M.x) + m2 * (L.x - R.x) + r2 * (M.x - L.x)) / d;
    const r = Math.hypot(L.x - ox, L.y - oy);
    if (r < 0.4 * PX_PER_M || r > 8 * PX_PER_M) return null;
    const kind = M.y > (L.y + R.y) / 2 ? 'valley' : 'hill';
    const ang = p => Math.atan2(p.y - oy, p.x - ox);
    const aL = ang(L), aM = ang(M), aR = ang(R);
    const norm = a => { while (a < 0) a += 2 * Math.PI; while (a >= 2 * Math.PI) a -= 2 * Math.PI; return a; };
    let a0 = aL, sweep = norm(aR - aL);
    if (norm(aM - aL) > sweep) { a0 = aR; sweep = norm(aL - aR); } // 取经过 M 的那一侧
    if (sweep > 300 * Math.PI / 180 || sweep < 8 * Math.PI / 180) return null;
    const a1 = a0 + sweep;
    // 弧顶/底：区间内取极值点（valley 取 maxY，hill 取 minY），否则退化为端点极值
    let apex = null;
    const cand = [a0, a1];
    const ext = kind === 'valley' ? Math.PI / 2 : -Math.PI / 2;
    for (let k = -2; k <= 2; k++) { const a = ext + k * 2 * Math.PI; if (a >= a0 && a <= a1) cand.push(a); }
    for (const a of cand) {
      const y = oy + Math.sin(a) * r;
      if (!apex || (kind === 'valley' ? y > apex.y : y < apex.y)) apex = { x: ox + Math.cos(a) * r, y };
    }
    return {
      cx: apex.x, cy: apex.y, r, kind, spanDeg: sweep * 180 / Math.PI,
      ocx: ox, ocy: oy, a0, a1,
    };
  }
  /* 弧的世界包围盒（采样）：创建夹取/预览/三点校验共用 */
  function curveArcBounds(meta, samples) {
    const n = samples || 24;
    const three = meta.a0 != null && meta.a1 != null;
    const cyC = three ? meta.ocy : (meta.kind === 'hill' ? meta.cy + meta.r : meta.cy - meta.r);
    const cxC = three ? meta.ocx : meta.cx;
    const a0 = three ? meta.a0 : (meta.kind === 'hill' ? -Math.PI / 2 - meta.spanDeg / 2 * Math.PI / 180 : Math.PI / 2 - meta.spanDeg / 2 * Math.PI / 180);
    const sweep = three ? (meta.a1 - meta.a0) : meta.spanDeg * Math.PI / 180;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let i = 0; i <= n; i++) {
      const a = a0 + sweep * i / n;
      const x = cxC + Math.cos(a) * meta.r, y = cyC + Math.sin(a) * meta.r;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
    return { x0, x1, y0, y1 };
  }
  function createCurve(Matter, engine, opts) {
    const meta = Object.assign({ curveId: 'curve_' + (_curveSeq++) }, CURVE_DEFAULTS, opts || {});
    const segs = buildCurveSegs(Matter, meta);
    Matter.Composite.add(engine.world, segs);
    return { curveId: meta.curveId, segs, meta };
  }
  function curveParts(engine, curveId) {
    return Matter_allBodies(engine).filter(b => b.plugin && b.plugin.curveId === curveId);
  }
  function setCurve(Matter, engine, curveId, patch) {
    const segs = curveParts(engine, curveId);
    if (!segs.length) return null;
    const meta = Object.assign({}, segs[0].plugin.curve, patch || {});
    // 面板改半径/跨度/凹凸 = 回到对称弧口径：丢弃三点角度区间（否则改参后弧不随参数走）
    if (meta.a0 != null && patch && (patch.r != null || patch.spanDeg != null || patch.kind != null)) {
      delete meta.a0; delete meta.a1; delete meta.ocx; delete meta.ocy;
    }
    Matter.Composite.remove(engine.world, segs);
    const ns = buildCurveSegs(Matter, meta);
    Matter.Composite.add(engine.world, ns);
    return { curveId, segs: ns, meta };
  }
  function deleteCurve(Matter, engine, curveId) {
    Matter.Composite.remove(engine.world, curveParts(engine, curveId));
  }

  /* ---------------- 接触力（真实牛顿） ----------------
   * 实证约定: F_onB = n·ΣnormalImpulse + t·ΣtangentImpulse，F_onA 取反。
   * 仅计 contact.vertex 存在的活动接触。支持力方向: bodyA 取 +n，bodyB 取 −n。 */
  function contactForces(engine, body) {
    const out = [];
    const pairs = engine.pairs.list;
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      if (!pair.isActive || !pair.collision) continue;
      if (pair.bodyA !== body && pair.bodyB !== body) continue;
      const n = pair.collision.normal;
      const t = { x: -n.y, y: n.x };
      let sN = 0, sT = 0, px = 0, py = 0, nc = 0;
      const contacts = pair.contacts || [];
      for (let j = 0; j < contacts.length; j++) {
        const c = contacts[j];
        if (!c.vertex) continue;
        sN += c.normalImpulse || 0;
        sT += c.tangentImpulse || 0;
        px += c.vertex.x; py += c.vertex.y; nc++;
      }
      if (nc === 0) continue;
      px /= nc; py /= nc;
      const isB = pair.bodyB === body;
      const sgn = isB ? 1 : -1;
      // 支持力（垂直接触面、指向本物体）
      const nd = isB ? { x: -n.x, y: -n.y } : { x: n.x, y: n.y };
      const N = Math.abs(sN) * IMPULSE_TO_N;
      // 摩擦力（冲量切向分量，天然含静摩擦）
      const fx = sgn * t.x * sT * IMPULSE_TO_N;
      const fy = sgn * t.y * sT * IMPULSE_TO_N;
      out.push({
        other: isB ? pair.bodyA : pair.bodyB,
        nx: nd.x, ny: nd.y, N,
        fx, fy, fMag: Math.hypot(fx, fy),
        px, py,
      });
    }
    return out;
  }

  /* ---------------- 完整受力分析 ----------------
   * 返回 [{type,label,fx,fy(N),px,py(世界作用点),mag}]
   * opts: { g(m/s²), accel:{x,y}(m/s²), dragK(N·s/m), dragOn } */
  function analyzeForces(engine, body, opts) {
    opts = opts || {};
    const g = opts.g != null ? opts.g : G0;
    const forces = [];
    const pos = body.position;
    const m = body.mass;
    if (!Number.isFinite(m) || body.isStatic) return forces;

    // 1. 重力
    forces.push({ type: 'gravity', label: 'G', fx: 0, fy: m * g, px: pos.x, py: pos.y, mag: m * g });

    // 2. 接触力（支持力 + 摩擦力）
    const contacts = contactForces(engine, body);
    let cFx = 0, cFy = 0;
    contacts.forEach((c, i) => {
      const suffix = contacts.length > 1 ? String(i + 1) : '';
      if (c.N > 0.05) {
        forces.push({ type: 'normal', label: 'N' + suffix, fx: c.nx * c.N, fy: c.ny * c.N, px: c.px, py: c.py, mag: c.N, other: c.other ? c.other.id : null });
      }
      if (c.fMag > 0.05) {
        forces.push({ type: 'friction', label: 'f' + suffix, fx: c.fx, fy: c.fy, px: c.px, py: c.py, mag: c.fMag, other: c.other ? c.other.id : null });
      }
      cFx += c.nx * c.N + c.fx; cFy += c.ny * c.N + c.fy;
    });

    // 3. 外加恒力 / 空气阻力（与所施加的力严格一致）
    const pl = body.plugin || {};
    let otherFx = 0, otherFy = 0;
    if (pl.fx || pl.fy) {
      const fx = pl.fx || 0, fy = pl.fy || 0;
      forces.push({ type: 'applied', label: 'F', fx, fy, px: pos.x, py: pos.y, mag: Math.hypot(fx, fy) });
      otherFx += fx; otherFy += fy;
    }
    const vxMs = body.velocity.x * VEL_TO_MS, vyMs = body.velocity.y * VEL_TO_MS;
    if (opts.dragOn && opts.dragK > 0) {
      let dx, dy;
      if (opts.dragModel === 'quadratic') { const sp = Math.hypot(vxMs, vyMs); dx = -opts.dragK * sp * vxMs; dy = -opts.dragK * sp * vyMs; }
      else { dx = -opts.dragK * vxMs; dy = -opts.dragK * vyMs; }
      if (Math.hypot(dx, dy) > 0.05) {
        forces.push({ type: 'airResistance', label: 'D', fx: dx, fy: dy, px: pos.x, py: pos.y, mag: Math.hypot(dx, dy) });
      }
      otherFx += dx; otherFy += dy;
    }

    // 4. 约束力
    const constraints = Matter_allConstraints(engine);
    const accel = opts.accel || { x: 0, y: 0 };
    // 动力学残差: F约束 = m·a − G − F接触 − F其他（用于杆/绳张力）
    const resFx = m * accel.x - 0 - cFx - otherFx;
    const resFy = m * accel.y - m * g - cFy - otherFy;
    constraints.forEach(c => {
      if (c.bodyA !== body && c.bodyB !== body) return;
      const isA = c.bodyA === body;
      const myBody = isA ? c.bodyA : c.bodyB;
      const otherBody = isA ? c.bodyB : c.bodyA;
      if (!myBody || !otherBody) return;
      const myPoint = anchorWorld(myBody, isA ? c.pointA : c.pointB, isA ? c.angleA : c.angleB);
      const otherPoint = anchorWorld(otherBody, isA ? c.pointB : c.pointA, isA ? c.angleB : c.angleA);
      const dx = otherPoint.x - myPoint.x, dy = otherPoint.y - myPoint.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1) return;
      const ux = dx / dist, uy = dy / dist;
      const kind = c.label;
      if (kind === 'spring' && c.plugin && c.plugin.k > 0) {
        // 真实胡克力: F = k·Δx（拉伸向内、压缩向外）
        const stretchM = (dist - c.length) / PX_PER_M;
        const F = c.plugin.k * stretchM;
        if (Math.abs(F) > 0.05) {
          forces.push({ type: 'spring', label: 'F弹', fx: ux * F, fy: uy * F, px: myPoint.x, py: myPoint.y, mag: Math.abs(F) });
        }
      } else if (kind === 'rod' || kind === 'rope_joint' || kind === 'rope') {
        // 张力 = 残差沿约束轴投影（杆可推可拉，绳只能拉）
        let T = resFx * ux + resFy * uy;
        if (kind !== 'rod' && T < 0) T = 0;
        if (Math.abs(T) > 0.05) {
          forces.push({ type: 'tension', label: 'T', fx: ux * T, fy: uy * T, px: myPoint.x, py: myPoint.y, mag: Math.abs(T) });
        }
      }
    });
    return forces;
  }

  /* ---------------- 每子步自定义力 ----------------
   * 真实弹簧（胡克+阻尼）、外加恒力、空气阻力。
   * 在 Engine.update 之前调用。 */
  function applyCustomForces(Matter, engine, opts) {
    opts = opts || {};
    const Body = Matter.Body;
    const constraints = Matter.Composite.allConstraints(engine.world);
    for (const c of constraints) {
      if (c.label !== 'spring' || !c.plugin || !(c.plugin.k > 0)) continue;
      const a = anchorWorld(c.bodyA, c.pointA, c.angleA);
      const b = anchorWorld(c.bodyB, c.pointB, c.angleB);
      const dx = b.x - a.x, dy = b.y - a.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 1e-6) continue;
      const ux = dx / dist, uy = dy / dist;
      const stretchM = (dist - c.length) / PX_PER_M;
      let F = c.plugin.k * stretchM; // N，拉伸时把两端拉近
      // 阻尼: 沿轴相对速度 (m/s)
      if (c.plugin.c > 0) {
        const va = c.bodyA.velocity, vb = c.bodyB.velocity;
        const relV = (vb.x - va.x) * ux + (vb.y - va.y) * uy;
        F += c.plugin.c * relV * VEL_TO_MS;
      }
      const Fm = F * FORCE_TO_MATTER;
      if (!c.bodyA.isStatic) Body.applyForce(c.bodyA, a, { x: ux * Fm, y: uy * Fm });
      if (!c.bodyB.isStatic) Body.applyForce(c.bodyB, b, { x: -ux * Fm, y: -uy * Fm });
    }
    const bodies = Matter.Composite.allBodies(engine.world);
    for (const b of bodies) {
      if (b.isStatic) continue;
      b.frictionAir = 0; // 清零引擎内置暗中阻尼，空气阻力唯一由 dragOn 控制（网页/Node/MCP 一致）
      const pl = b.plugin || {};
      if (pl.fx || pl.fy) {
        Body.applyForce(b, b.position, { x: (pl.fx || 0) * FORCE_TO_MATTER, y: (pl.fy || 0) * FORCE_TO_MATTER });
      }
      if (opts.dragOn) {
        const k = opts.dragPerMass ? opts.dragPerMass * b.mass : (opts.dragK || 0);
        if (k > 0) {
          const vx = b.velocity.x * VEL_TO_MS, vy = b.velocity.y * VEL_TO_MS; // m/s
          let fx, fy;
          if (opts.dragModel === 'quadratic') { const sp = Math.hypot(vx, vy); fx = -k * sp * vx; fy = -k * sp * vy; }
          else { fx = -k * vx; fy = -k * vy; }
          Body.applyForce(b, b.position, { x: fx * FORCE_TO_MATTER, y: fy * FORCE_TO_MATTER });
        }
      }
    }
  }

  /* 单步连续碰撞兜底：在 Engine.update 前记位置，约束解算后按实际位移扫掠。
   * 普通接触仍由 Matter 处理。按步末朝向平移凸多边形，不求旋转扫掠；
   * 每体每步只处理最早一次漏碰，余下时间不再积分。 */
  function captureMotion(Matter, engine) {
    const prev = new Map();
    for (const b of Matter.Composite.allBodies(engine.world)) {
      if (!b.isStatic && !b.isSensor && (b.collisionFilter.mask || b.collisionFilter.group > 0)) {
        prev.set(b, { x: b.position.x, y: b.position.y, spin: b.angularVelocity });
      }
    }
    return prev;
  }

  // Swept SAT：所有分离轴上重叠时间段的交集，最迟进入的轴即碰撞法线。
  function sweepHit(a, b, dx, dy) {
    let enter = -Infinity, exit = Infinity, nx = 0, ny = 0, depth = 0;
    for (const axes of [a.axes, b.axes]) {
      for (const { x, y } of axes) {
        let lo = Infinity, hi = -Infinity, left = Infinity, right = -Infinity;
        for (const p of a.vertices) {
          const q = p.x * x + p.y * y;
          lo = Math.min(lo, q); hi = Math.max(hi, q);
        }
        for (const p of b.vertices) {
          const q = p.x * x + p.y * y;
          left = Math.min(left, q); right = Math.max(right, q);
        }
        const v = dx * x + dy * y;
        if (Math.abs(v) < 1e-9) {
          if (hi <= left || lo >= right) return null;
          continue;
        }
        const near = v > 0 ? hi - left : right - lo;
        const far = v > 0 ? lo - right : left - hi;
        const t = 1 - near / Math.abs(v);
        if (t > enter) {
          enter = t; depth = near;
          nx = v > 0 ? -x : x; ny = v > 0 ? -y : y;
        }
        exit = Math.min(exit, 1 - far / Math.abs(v));
        if (enter >= exit || exit <= 0 || enter > 1) return null;
      }
    }
    // 忽略步初已深嵌的重叠及正常接触微穿透。容许上一步的 slop，
    // 否则贴墙时施加极大恒力会在第二步穿墙。
    const speed = -(dx * nx + dy * ny);
    if (depth <= 0.5 || depth - speed > 0.5) return null;
    return { t: Math.max(0, enter), nx, ny, a, b };
  }

  function resolveImpact(Matter, a, b, nx, ny) {
    const va = a.velocity, vb = b.velocity;
    const vn = (va.x - vb.x) * nx + (va.y - vb.y) * ny;
    if (vn >= 0) return; // 原生求解已反弹时不重复施加冲量
    const j = -(1 + Math.max(a.restitution, b.restitution)) * vn / (a.inverseMass + b.inverseMass);
    if (a.isSleeping) Matter.Sleeping.set(a, false);
    Matter.Body.setVelocity(a, { x: va.x + nx * j * a.inverseMass, y: va.y + ny * j * a.inverseMass });
    if (!b.isStatic) {
      if (b.isSleeping) Matter.Sleeping.set(b, false);
      Matter.Body.setVelocity(b, { x: vb.x - nx * j * b.inverseMass, y: vb.y - ny * j * b.inverseMass });
    }
  }

  function preventTunneling(Matter, engine, prev) {
    if (!prev || !prev.size) return 0;
    const bodies = Matter.Composite.allBodies(engine.world);
    const ground = bodies.find(b => b.label === 'ground' && b.isStatic && !b.isSensor && !b.angle);
    const candidates = [], contacts = [], corrected = new Set();
    for (const b of bodies) {
      const start = prev.get(b);
      if (b.isSensor || (!b.isStatic && !start)) continue;
      const dx = start ? b.position.x - start.x : 0, dy = start ? b.position.y - start.y : 0;
      const bounds = b.bounds;
      candidates.push({ b, dx, dy,
        x0: bounds.min.x - Math.max(dx, 0), x1: bounds.max.x - Math.min(dx, 0),
        y0: bounds.min.y - Math.max(dy, 0), y1: bounds.max.y - Math.min(dy, 0) });
    }
    // 按扫掠区间筛选，动态体间用相对位移。同一对只处理一次。
    candidates.sort((a, b) => a.x0 - b.x0);
    for (let i = 0; i < candidates.length; i++) {
      const p = candidates[i];
      for (let k = i + 1; k < candidates.length; k++) {
        const q = candidates[k];
        if (q.x0 > p.x1) break;
        if (q.y0 > p.y1 || p.y0 > q.y1 || (p.b.isStatic && q.b.isStatic)) continue;
        const a = p.b.isStatic ? q : p, b = p.b.isStatic ? p : q;
        const dx = a.dx - b.dx, dy = a.dy - b.dy;
        if (Math.abs(dx) + Math.abs(dy) < 0.5 || !Matter.Detector.canCollide(a.b.collisionFilter, b.b.collisionFilter)) continue;
        const hit = sweepHit(a.b, b.b, dx, dy);
        if (hit) contacts.push(hit);
      }
    }
    contacts.sort((a, b) => a.t - b.t);
    for (const { a, b, nx, ny, t } of contacts) {
      if (corrected.has(a) || corrected.has(b)) continue;
      resolveImpact(Matter, a, b, nx, ny);
      for (const body of [a, b]) {
        if (body.isStatic) continue;
        const start = prev.get(body);
        // 错侧接触有时还会注入巨大角速度，下一步直接转进墙内；保留原有自转。
        if (Math.abs(body.angularVelocity) > Math.abs(start.spin)) Matter.Body.setAngularVelocity(body, start.spin);
        body.positionImpulse.x = body.positionImpulse.y = 0; // 清掉 Matter 错侧推出的暖启动残量
        Matter.Body.setPosition(body, { x: start.x + t * (body.position.x - start.x), y: start.y + t * (body.position.y - start.y) });
        corrected.add(body);
      }
    }
    // 已在地面以下（旧档、约束拉入等）没有进入时刻，按真实最低顶点兜底。
    // Matter 的 bounds 含速度扩展，不能用于计算穿深。
    if (ground) for (const body of prev.keys()) {
      if (body.isStatic || body.isSensor || body.position.x < ground.bounds.min.x || body.position.x > ground.bounds.max.x) continue;
      if (body.bounds.max.y <= ground.bounds.min.y + 0.5 || !Matter.Detector.canCollide(body.collisionFilter, ground.collisionFilter)) continue;
      let bottom = -Infinity;
      for (const p of body.vertices) bottom = Math.max(bottom, p.y);
      const over = bottom - ground.bounds.min.y;
      if (over > 0.5) {
        resolveImpact(Matter, body, ground, 0, -1);
        Matter.Body.translate(body, { x: 0, y: -over });
        corrected.add(body);
      }
    }
    return corrected.size;
  }

  /* ---------------- 运动学（SI） ---------------- */
  function kinematics(body) {
    const vx = body.velocity.x * VEL_TO_MS, vy = body.velocity.y * VEL_TO_MS;
    const pl = body.plugin || {};
    const ax = pl._accel ? pl._accel.x : 0, ay = pl._accel ? pl._accel.y : 0;
    const speed = Math.hypot(vx, vy);
    return {
      vx, vy, speed, ax, ay, aMag: Math.hypot(ax, ay),
      ke: 0.5 * body.mass * speed * speed,
      px: body.mass * vx, py: body.mass * vy,
    };
  }

  // 每子步记录加速度（供数据面板与张力反推）
  function trackAccel(Matter, engine, dtSec) {
    const bodies = Matter.Composite.allBodies(engine.world);
    for (const b of bodies) {
      const pl = b.plugin || (b.plugin = {});
      const vx = b.velocity.x * VEL_TO_MS, vy = b.velocity.y * VEL_TO_MS;
      if (pl._prevV && dtSec > 0) {
        const rx = (vx - pl._prevV.x) / dtSec, ry = (vy - pl._prevV.y) / dtSec;
        pl._accelRaw = { x: rx, y: ry };
        // 自适应 EMA：真实动力学突变(>1m/s²)直跟保证响应；微小抖动走平滑止抽搐
        const d = pl._accel ? Math.hypot(rx - pl._accel.x, ry - pl._accel.y) : Infinity;
        const al = d > 1 ? 1 : 0.3;
        pl._accel = pl._accel ? { x: pl._accel.x + (rx - pl._accel.x) * al, y: pl._accel.y + (ry - pl._accel.y) * al } : { x: rx, y: ry };
      } else {
        pl._accel = { x: 0, y: 0 }; pl._accelRaw = { x: 0, y: 0 };
      }
      pl._prevV = { x: vx, y: vy };
    }
  }

  /* ---------------- 克隆 / 绳索 ---------------- */
  function localVertices(body) {
    const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
    return body.vertices.map(v => {
      const dx = v.x - body.position.x, dy = v.y - body.position.y;
      return { x: dx * c - dy * s, y: dx * s + dy * c };
    });
  }

  function cloneBody(Matter, body, offset) {
    offset = offset || 30;
    const opts = {
      isStatic: body.isStatic, friction: body.friction, frictionStatic: body.frictionStatic,
      restitution: body.restitution, density: body.density, angle: body.angle, label: body.label,
      isSensor: body.isSensor,
    };
    let nb;
    if (body.circleRadius) {
      nb = Matter.Bodies.circle(body.position.x + offset, body.position.y + offset, body.circleRadius, opts);
    } else if (body.label === 'ramp' || (body.vertices && body.vertices.length === 3)) {
      const lv = localVertices(body);
      const cen = polygonCentroid(lv);
      nb = Matter.Bodies.fromVertices(body.position.x + offset + cen.x, body.position.y + offset + cen.y, lv, opts);
    } else {
      // 用局部顶点包围盒尺寸，避免旋转后 bounds 膨胀
      const lv = localVertices(body);
      const xs = lv.map(v => v.x), ys = lv.map(v => v.y);
      const w = Math.max(...xs) - Math.min(...xs), h = Math.max(...ys) - Math.min(...ys);
      nb = Matter.Bodies.rectangle(body.position.x + offset, body.position.y + offset, w, h, opts);
    }
    if (nb) {
      nb.plugin = Object.assign({}, body.plugin, { _prevV: null, _accel: null, ropeId: null });
    }
    return nb;
  }
  let _ropeSeq = 1;
  const ROPE_DEFAULTS = { segLen: 0.16, stiffness: 1, damping: 0.1, density: 0.02, radius: 4, mode: 'virtual' }; // 理想轻质无摩擦不可拉伸细绳（题目默认）
  let _ropeGroupSeq = 1;
  function nextRopeId(engine) {
    const ids = new Set(Matter_allBodies(engine).map(b => b.plugin && b.plugin.ropeId));
    let id; do { id = 'rope_' + (_ropeSeq++); } while (ids.has(id));
    return id;
  }
  // 虚拟链节不与普通物体碰撞，但仍受场景地面约束；投影后也要清除入地速度。
  function clampRopeFloor(Matter, engine, links) {
    const bodies = Matter.Composite.allBodies(engine.world);
    const ground = bodies.find(b => b.label === 'ground' && b.isStatic && !b.isSensor);
    if (!ground) return;
    const { min, max } = ground.bounds;
    for (const b of links || bodies) {
      if (!b.plugin || !b.plugin.ropeId || b.position.x < min.x || b.position.x > max.x) continue;
      const y = min.y - (b.circleRadius || 0);
      if (b.position.y < y) continue;
      if (b.position.y > y) Matter.Body.setPosition(b, { x: b.position.x, y });
      if (b.velocity.y > 0) Matter.Body.setVelocity(b, { x: b.velocity.x, y: 0 });
    }
  }
  // 绳 = 链节链。mode: virtual(不碰撞,默认) / solid(链节间互不碰撞但可绕物体/滑轮)
  // 实体化关键：同绳链节共享负 collisionFilter.group → 彼此永不碰撞；与外部物体按 category/mask 正常碰撞
  function makeRope(Matter, engine, bodyA, start, end, bodyB, opts) {
    if (bodyA?.label === 'ground') start = { ...start, y: Math.min(start.y, bodyA.bounds.min.y) };
    if (bodyB?.label === 'ground') end = { ...end, y: Math.min(end.y, bodyB.bounds.min.y) };
    const meta = Object.assign({}, ROPE_DEFAULTS, opts || {});
    if (!meta.ropeId) meta.ropeId = nextRopeId(engine);
    meta.mode = meta.mode === 'solid' ? 'solid' : 'virtual';
    meta.segLen = clamp(num(meta.segLen, 0.16), 0.04, 1);
    meta.radius = clamp(num(meta.radius, 4), 1.5, 12);
    meta.density = clamp(num(meta.density, 0.2), 0.005, 5);
    meta.stiffness = clamp(num(meta.stiffness, 1), 0.02, 1);
    meta.damping = clamp(num(meta.damping, 0.1), 0, 1);
    const chainLen = Math.hypot(end.x - start.x, end.y - start.y);
    const segPx = Math.max(6, meta.segLen * PX_PER_M);
    const restPx = meta.length > 0 ? clamp(num(meta.length, 0), 0.1, 40) * PX_PER_M : chainLen;
    const linkCount = Math.max(2, Math.min(80, Math.round(restPx / segPx)));
    const dx = (end.x - start.x) / linkCount, dy = (end.y - start.y) / linkCount;
    const segActual = restPx / linkCount;
    const gid = -(_ropeGroupSeq++);
    // Matter 在每步按角度增量旋转 pointA/B，创建时须给世界轴偏移。
    const localA = bodyA ? { x: start.x - bodyA.position.x, y: start.y - bodyA.position.y } : null;
    const localB = bodyB && bodyB !== bodyA ? { x: end.x - bodyB.position.x, y: end.y - bodyB.position.y } : null;
    const links = [];
    let prev = bodyA;
    const mkJoint = (a, b, pa, pb) => {
      const ideal = meta.stiffness >= 0.9;
      const j = Matter.Constraint.create({ bodyA: a, bodyB: b, pointA: pa || { x: 0, y: 0 }, pointB: pb || { x: 0, y: 0 }, length: segActual, stiffness: ideal ? 0 : meta.stiffness, damping: meta.damping, label: 'rope_joint' });
      j.plugin = { ropeId: meta.ropeId, ideal }; // Constraint.create 会丢弃 plugin 选项，须创建后赋值；ideal 由 enforceRopes 独占求解
      if (ideal) j.stiffness = 0; // Constraint.create 对 stiffness:0 回落 1（|| 陷阱），须创建后直赋
      Matter.Composite.add(engine.world, j);
      return j;
    };
    // 自由端本身也是链节，不能少算最后一段；剪断后重建的游离首端同理。
    for (let i = bodyA ? 1 : 0; i <= linkCount - (localB ? 1 : 0); i++) {
      const link = Matter.Bodies.circle(start.x + dx * i, start.y + dy * i, meta.radius, { friction: 0.1, restitution: 0.05, label: 'rope_link' });
      Matter.Body.setMass(link, Math.max(0.001, meta.density * meta.segLen)); // 质量由线密度×段长导出；理想轻绳下限0.001
      link.collisionFilter = meta.mode === 'solid'
        ? { group: gid, category: 1, mask: 0xFFFFFFFF }
        : { group: 0, category: 1, mask: 0 };
      link.plugin = { ropeId: meta.ropeId, rope: Object.assign({}, meta), showForces: false }; // 链节不画受力箭头，防刷屏；绳级张力带保留
      Matter.Composite.add(engine.world, link);
      links.push(link);
      if (prev) mkJoint(prev, link, i === 1 ? localA : null, null);
      prev = link;
    }
    const hasB = !!localB;
    if (hasB) mkJoint(prev, bodyB, null, localB);
    meta.length = restPx / PX_PER_M;
    clampRopeFloor(Matter, engine, links);
    links.forEach(l => { l.plugin.rope = Object.assign({}, meta); });
    return { ropeId: meta.ropeId, links, meta };
  }
  function ropeParts(engine, ropeId) {
    return {
      links: Matter_allBodies(engine).filter(b => b.plugin && b.plugin.ropeId === ropeId),
      joints: Matter_allConstraints(engine).filter(c => c.plugin && c.plugin.ropeId === ropeId),
    };
  }
  function ropeInfo(engine, ropeId) {
    const { links, joints } = ropeParts(engine, ropeId);
    if (!links.length) return null;
    const meta = Object.assign({}, links[0].plugin.rope);
    // length = 实测跨距（含弹性伸长）；restLength = 自然长
    const span = joints.reduce((s, j) => {
      const pa = anchorWorld(j.bodyA, j.pointA, j.angleA), pb = anchorWorld(j.bodyB, j.pointB, j.angleB);
      return s + Math.hypot(pb.x - pa.x, pb.y - pa.y);
    }, 0) / PX_PER_M;
    return { ropeId, meta, linkCount: links.length, length: span, restLength: meta.length };
  }
  // 弹性/阻尼原地调（不重建链节）
  function setRopeTuning(Matter, engine, ropeId, tune) {
    const { links, joints } = ropeParts(engine, ropeId);
    joints.forEach(j => {
      if (tune.stiffness != null) { const sv = clamp(num(tune.stiffness, 1), 0.02, 1); const ideal = sv >= 0.9; j.stiffness = ideal ? 0 : sv; j.plugin.ideal = ideal; }
      if (tune.damping != null) j.damping = clamp(num(tune.damping, j.damping), 0, 1);
    });
    links.forEach(l => { Object.assign(l.plugin.rope, { stiffness: tune.stiffness == null ? l.plugin.rope.stiffness : clamp(num(tune.stiffness, 1), 0.02, 1), damping: joints[0] ? joints[0].damping : l.plugin.rope.damping }); });
    return ropeInfo(engine, ropeId);
  }
  /* ---------------- M9/M11 理想滑轮：绳不可伸长、两侧张力相等、只改方向（沿绳切向广义约束） ---------------- */
  const _pulleys = new Map(); // engine → [{id,pulley,a,b,sum0,T}]
  let _pulleySeq = 1;
  function pulleyTangent(p, b) {
    const fixed = b === p.a ? p.tA : p.tB;
    if (fixed) return fixed;
    const dx = p.pulley.position.x - b.position.x, dy = p.pulley.position.y - b.position.y;
    const L = Math.hypot(dx, dy) || 1;
    return { x: dx / L, y: dy / L };
  }
  function makePulley(Matter, engine, pulley, a, b, opts) {
    const list = _pulleys.get(engine) || [];
    const o = opts || {};
    const p = { id: 'pulley_' + (_pulleySeq++), pulley, a, b, tA: o.tA || null, tB: o.tB || null, sum0: 0, T: 0 };
    const ta = pulleyTangent(p, a), tb = pulleyTangent(p, b);
    p.sum0 = (a.position.x * ta.x + a.position.y * ta.y) + (b.position.x * tb.x + b.position.y * tb.y);
    list.push(p); _pulleys.set(engine, list);
    return p;
  }
  function listPulleys(engine) {
    return (_pulleys.get(engine) || []).map(p => ({ id: p.id, pulley: p.pulley.id, a: p.a.id, b: p.b.id, T: p.T }));
  }
  // 每步投影：沿绳切向速度约束 uA+uB=0（绳不可伸长），位置沿切向等分修正；张力 T=ma(a·t−g·t)
  function solvePulleys(Matter, engine, dtSec) {
    let list = _pulleys.get(engine) || [];
    const alive = new Set(Matter.Composite.allBodies(engine.world));
    list = list.filter(p => alive.has(p.a) && alive.has(p.b) && alive.has(p.pulley));
    _pulleys.set(engine, list);
    const g = engine.gravity.y * G0;
    list.forEach(p => {
      const ma = p.a.mass, mb = p.b.mass;
      if (!isFinite(ma) || !isFinite(mb) || ma <= 0 || mb <= 0) return;
      const ta = pulleyTangent(p, p.a), tb = pulleyTangent(p, p.b);
      const uA = p.a.velocity.x * ta.x + p.a.velocity.y * ta.y;
      const uB = p.b.velocity.x * tb.x + p.b.velocity.y * tb.y;
      // 静摩擦锁定：绳速差极小时跳过投影，交给接触摩擦锁住（避免理想投影与静摩擦打架产生蠕滑）
      if (Math.abs(uA + uB) < 0.3) {
        const accB0 = p.b.plugin && p.b.plugin._accel;
        const aTb0 = accB0 ? accB0.x * tb.x + accB0.y * tb.y : 0;
        p.T = Math.max(0, mb * (aTb0 - g * tb.y));
        return;
      }
      const inv = 1 / ma + 1 / mb;
      const lambda = -(uA + uB) / inv;
      Matter.Body.setVelocity(p.a, { x: p.a.velocity.x + lambda * ta.x / ma, y: p.a.velocity.y + lambda * ta.y / ma });
      Matter.Body.setVelocity(p.b, { x: p.b.velocity.x + lambda * tb.x / mb, y: p.b.velocity.y + lambda * tb.y / mb });
      const sA = p.a.position.x * ta.x + p.a.position.y * ta.y;
      const sB = p.b.position.x * tb.x + p.b.position.y * tb.y;
      const c = (sA + sB) - p.sum0;
      Matter.Body.setPosition(p.a, { x: p.a.position.x - c / 2 * ta.x, y: p.a.position.y - c / 2 * ta.y });
      Matter.Body.setPosition(p.b, { x: p.b.position.x - c / 2 * tb.x, y: p.b.position.y - c / 2 * tb.y });
      const accB = p.b.plugin && p.b.plugin._accel;
      const aTb = accB ? accB.x * tb.x + accB.y * tb.y : 0;
      p.T = Math.max(0, mb * (aTb - g * tb.y));
    });
  }
  // 绳张力估算：joint 张力 ≈ 下游链 Σ m(g−a) 沿 joint 方向投影（静/准静态精确，动态近似；忽略接触项）
  function ropeTensions(engine, ropeId) {
    const { joints } = ropeParts(engine, ropeId);
    if (!joints.length) return null;
    const g = engine.gravity.y * G0;
    // 从自由端累加到固定端；反向创建也须计入悬挂物，返回顺序仍与 joints 一致。
    const reverse = !joints[0].bodyA.isStatic && joints[joints.length - 1].bodyB.isStatic;
    const order = reverse ? joints : joints.slice().reverse();
    let fx = 0, fy = 0;
    const out = order.map(j => {
      const b = reverse ? j.bodyA : j.bodyB;
      if (!b.isStatic) {
        const a = b.plugin?._accel || { x: 0, y: 0 };
        fx -= b.mass * a.x; fy += b.mass * (g - a.y);
      }
      const p1 = anchorWorld(j.bodyA, j.pointA, j.angleA), p2 = anchorWorld(j.bodyB, j.pointB, j.angleB);
      const len = Math.hypot(p2.x - p1.x, p2.y - p1.y) || 1;
      const T = Math.max(0, (reverse ? -1 : 1) * (fx * (p2.x - p1.x) + fy * (p2.y - p1.y)) / len);
      return { T, p1, p2 };
    });
    if (!reverse) out.reverse();
    return {
      ropeId, tensions: out,
      maxT: out.reduce((m, t) => Math.max(m, t.T), 0),
      endA: out[0].T, endB: out[out.length - 1].T,
    };
  }
  // M11 绳断裂：meta.break>0 时，若最大 joint 张力超阈值则删该 joint（一次断裂后阈值清零防连断）
  // 在 joints[mi] 处拆分绳：下游链节/关节归新 ropeId（实体绳另分配碰撞 group）
  function splitRopeAt(Matter, engine, ropeId, mi, clearBreak) {
    const { links, joints } = ropeParts(engine, ropeId);
    const j = joints[mi];
    if (!j) return null;
    Matter.Composite.remove(engine.world, j);
    const newId = nextRopeId(engine);
    const newGroup = -(_ropeGroupSeq++);
    if (clearBreak) links.forEach(l => { if (l.plugin && l.plugin.rope) l.plugin.rope.break = 0; });
    const upLength = joints.slice(0, mi).reduce((s, joint) => s + joint.length, 0) / PX_PER_M;
    const downLength = joints.slice(mi + 1).reduce((s, joint) => s + joint.length, 0) / PX_PER_M;
    const split = links.indexOf(j.bodyB);
    const cut = split < 0 ? links.length : split;
    links.slice(0, cut).forEach(l => { l.plugin.rope.length = upLength; });
    links.slice(cut).forEach(l => {
      if (!l.plugin) return;
      l.plugin.ropeId = newId;
      l.plugin.rope = Object.assign({}, l.plugin.rope, { ropeId: newId, length: downLength, break: 0 });
      if (l.plugin.rope.mode === 'solid') l.collisionFilter = { group: newGroup, category: 1, mask: 0xFFFFFFFF };
    });
    joints.slice(mi + 1).forEach(jj => { jj.plugin = Object.assign({}, jj.plugin, { ropeId: newId }); });
    return newId;
  }
  function cutRope(Matter, engine, ropeId, idx) {
    const newId = splitRopeAt(Matter, engine, ropeId, idx, false);
    return newId ? { ropeId, newRopeId: newId } : null;
  }
  function checkRopeBreak(Matter, engine) {
    const broken = [];
    const metas = new Map();
    Matter.Composite.allBodies(engine.world).forEach(b => {
      if (b.plugin && b.plugin.ropeId && !metas.has(b.plugin.ropeId)) metas.set(b.plugin.ropeId, b.plugin.rope || {});
    });
    metas.forEach((meta, rid) => {
      const thr = num(meta.break, 0);
      if (!(thr > 0)) return;
      const t = ropeTensions(engine, rid);
      if (!t || t.maxT <= thr) return;
      const { joints } = ropeParts(engine, rid);
      let mi = 0;
      t.tensions.forEach((x, i) => { if (x.T > t.tensions[mi].T) mi = i; });
      if (!joints[mi]) return;
      const newId = splitRopeAt(Matter, engine, rid, mi, true);
      if (newId) broken.push({ ropeId: rid, newRopeId: newId, T: t.maxT, threshold: thr });
    });
    return broken;
  }
  // 重建绳：长度/段长/线密度/粗细/碰撞模式变化时按新参数重布链节，保留两端锚接
  function rebuildRope(Matter, engine, ropeId, patch) {
    const { links, joints } = ropeParts(engine, ropeId);
    if (!links.length || !joints.length) return null;
    const meta = Object.assign({}, links[0].plugin.rope, patch || {}, { ropeId });
    const isLink = b => b && b.plugin && b.plugin.ropeId === ropeId;
    const first = joints[0], last = joints[joints.length - 1];
    const bodyA = first.bodyA && !isLink(first.bodyA) ? first.bodyA : null;
    const hasB = last.bodyB && !isLink(last.bodyB);
    const bodyB = hasB ? last.bodyB : null;
    const start = bodyA ? anchorWorld(bodyA, first.pointA, first.angleA) : { x: links[0].position.x, y: links[0].position.y };
    const oldEnd = hasB ? anchorWorld(bodyB, last.pointB, last.angleB) : { x: links[links.length - 1].position.x, y: links[links.length - 1].position.y };
    const oldLen = Math.hypot(oldEnd.x - start.x, oldEnd.y - start.y) || 1;
    const newLenPx = clamp(num(meta.length, oldLen / PX_PER_M), 0.1, 40) * PX_PER_M;
    const end = hasB ? oldEnd : { x: start.x + (oldEnd.x - start.x) / oldLen * newLenPx, y: start.y + (oldEnd.y - start.y) / oldLen * newLenPx };
    links.forEach(b => Matter.Composite.remove(engine.world, b));
    joints.forEach(c => Matter.Composite.remove(engine.world, c));
    return makeRope(Matter, engine, bodyA, start, end, bodyB, meta);
  }
  // 暂停时手动旋转后 Matter 尚未更新 pointA/B，存档按当前姿态写入。
  function storedOffset(body, point, angle) {
    if (!body || !point) return point ? { ...point } : { x: 0, y: 0 };
    const p = anchorWorld(body, point, angle);
    return { x: p.x - body.position.x, y: p.y - body.position.y };
  }
  /* ---------------- 序列化 ---------------- */
  const SCHEMA_VERSION = 2;

  function serializeScene(engine, extra) {
    // 与 deserialize 同口径过滤非法坐标，保证 constraints/pulleys 索引对齐（修索引漂移）
    const bodies = Matter_allBodies(engine).filter(b => Number.isFinite(b.position.x) && Number.isFinite(b.position.y) && b.label !== 'view_wall'); // M38 屏幕墙不入序列化
    const constraints = Matter_allConstraints(engine);
    const idx = new Map();
    bodies.forEach((b, i) => idx.set(b, i));
    const data = {
      version: SCHEMA_VERSION,
      gravity: engine.gravity.y * G0,
      bodies: bodies.map(b => {
        const pl = b.plugin || {};
        const base = {
          id: b.id,
          label: b.label, x: b.position.x, y: b.position.y, angle: b.angle,
          vx: b.velocity.x, vy: b.velocity.y, av: b.angularVelocity,
          isStatic: b.isStatic, isSensor: !!b.isSensor,
          friction: b.friction, frictionStatic: b.frictionStatic,
          restitution: b.restitution, density: b.density,
          showForces: pl.showForces !== false,
          fx: pl.fx || 0, fy: pl.fy || 0,
          ropeId: pl.ropeId || null,
          rope: pl.rope || null,
          curveId: pl.curveId || null,
          curve: pl.curve || null,
          manualForces: Array.isArray(pl.manualForces) ? pl.manualForces.map(f => ({ label: f.label, fx: f.fx, fy: f.fy })) : null,
        };
        if (b.circleRadius) base.kind = 'circle', base.r = b.circleRadius;
        else if (b.label === 'ramp' || (b.vertices && b.vertices.length === 3)) {
          base.kind = 'polygon'; base.verts = localVertices(b);
        } else {
          base.kind = 'rect';
          // 用局部顶点包围盒尺寸，避免旋转后 bounds 膨胀
          const lv = localVertices(b);
          const xs = lv.map(v => v.x), ys = lv.map(v => v.y);
          base.w = Math.max(...xs) - Math.min(...xs);
          base.h = Math.max(...ys) - Math.min(...ys);
        }
        return base;
      }),
      constraints: constraints.map(c => ({
        label: c.label,
        bodyA: c.bodyA ? idx.get(c.bodyA) : null,
        bodyB: c.bodyB ? idx.get(c.bodyB) : null,
        pointA: storedOffset(c.bodyA, c.pointA, c.angleA),
        pointB: storedOffset(c.bodyB, c.pointB, c.angleB),
        length: c.length, stiffness: c.stiffness, damping: c.damping,
        k: c.plugin && c.plugin.k ? c.plugin.k : 0,
        c: c.plugin && c.plugin.c ? c.plugin.c : 0,
        ropeId: c.plugin && c.plugin.ropeId ? c.plugin.ropeId : null,
      })),
      pulleys: (_pulleys.get(engine) || []).map(p => ({ pulley: idx.get(p.pulley), a: idx.get(p.a), b: idx.get(p.b), tA: p.tA, tB: p.tB })),
      extra: extra || {},
    };
    return data;
  }
  function deserializeScene(Matter, engine, data) {
    if (!data || !Array.isArray(data.bodies)) throw new Error('无效场景数据');
    Matter.Composite.clear(engine.world, false);
    engine.gravity.y = (data.gravity != null ? data.gravity : G0) / G0;
    const ropeGid = new Map();
    const bodies = data.bodies.filter(bd => bd && Number.isFinite(bd.x) && Number.isFinite(bd.y)).map(bd => {
      bd = Object.assign({}, bd, { x: clamp(bd.x, -1e6, 1e6), y: clamp(bd.y, -1e6, 1e6) });
      if (Array.isArray(bd.verts)) bd.verts = bd.verts.filter(v => v && Number.isFinite(v.x) && Number.isFinite(v.y));
      const opts = {
        isStatic: !!bd.isStatic, isSensor: !!bd.isSensor,
        friction: num(bd.friction, 0.1), frictionStatic: num(bd.frictionStatic, 0.5),
        restitution: clamp(num(bd.restitution, 0.2), 0, 1),
        density: num(bd.density, 0.001), angle: num(bd.angle, 0), label: bd.label || 'body',
      };
      let b;
      if (bd.kind === 'circle') b = Matter.Bodies.circle(bd.x, bd.y, Math.max(2, num(bd.r, 20)), opts);
      else if (bd.kind === 'polygon' && Array.isArray(bd.verts) && bd.verts.length >= 3) {
        const cen = polygonCentroid(bd.verts);
        b = Matter.Bodies.fromVertices(bd.x + cen.x, bd.y + cen.y, bd.verts, opts);
        if (!b) b = Matter.Bodies.rectangle(bd.x, bd.y, 40, 40, opts);
      } else b = Matter.Bodies.rectangle(bd.x, bd.y, Math.max(4, num(bd.w, 40)), Math.max(4, num(bd.h, 40)), opts);
      if (opts.isStatic) staticMu(b, opts.friction, opts.frictionStatic); // setStatic 覆盖回写
      Matter.Body.setVelocity(b, { x: num(bd.vx, 0), y: num(bd.vy, 0) });
      Matter.Body.setAngularVelocity(b, num(bd.av, 0));
      b.plugin = {
        showForces: bd.showForces !== false,
        fx: clamp(num(bd.fx, 0), -500, 500), fy: clamp(num(bd.fy, 0), -500, 500),
        ropeId: bd.ropeId || null, _prevV: null, _accel: null,
        showForces: bd.rope ? (bd.showForces === true) : (bd.showForces !== false),
        rope: bd.rope || null,
        curveId: bd.curveId || null, curve: bd.curve || null,
        manualForces: Array.isArray(bd.manualForces) ? bd.manualForces.map(f => ({ label: f.label, fx: num(f.fx, 0), fy: num(f.fy, 0) })) : null,
      };
      if (bd.rope) {
        // 同绳链节共享负 group：彼此不碰撞、与外部物体碰撞（实体化）
        if (!ropeGid.has(bd.ropeId)) ropeGid.set(bd.ropeId, -(_ropeGroupSeq++));
        b.collisionFilter = bd.rope.mode === 'solid'
          ? { group: ropeGid.get(bd.ropeId), category: 1, mask: 0xFFFFFFFF }
          : { group: 0, category: 1, mask: 0 };
        Matter.Body.setMass(b, Math.max(0.001, num(bd.rope.density, 0.2) * num(bd.rope.segLen, 0.16)));
      }
      return b;
    });
    Matter.Composite.add(engine.world, bodies);
    if (ropeGid.size) clampRopeFloor(Matter, engine, bodies);
    (data.constraints || []).forEach(cd => {
      const bA = cd.bodyA != null ? bodies[cd.bodyA] : null;
      const bB = cd.bodyB != null ? bodies[cd.bodyB] : null;
      if (!bA || !bB) return;
      // 理想绳的 Matter 刚度为 0（自定义求解），旧档也可能存用户设定的高刚度。
      const ideal = cd.label === 'rope_joint' && (cd.stiffness === 0 || num(cd.stiffness, 0.9) >= 0.9);
      const c = Matter.Constraint.create({
        bodyA: bA, bodyB: bB, pointA: cd.pointA && { ...cd.pointA }, pointB: cd.pointB && { ...cd.pointB },
        length: Math.max(1, num(cd.length, 50)),
        stiffness: ideal ? 0 : clamp(num(cd.stiffness, 0.9), 0.0001, 1),
        damping: clamp(num(cd.damping, 0.05), 0, 1),
        label: cd.label || 'rod',
      });
      if (bA.label === 'ground') c.pointA.y = Math.min(c.pointA.y, bA.bounds.min.y - bA.position.y);
      if (bB.label === 'ground') c.pointB.y = Math.min(c.pointB.y, bB.bounds.min.y - bB.position.y);
      c.plugin = { k: num(cd.k, 0), c: num(cd.c, 0), ropeId: cd.ropeId || null, ideal };
      if (c.plugin.ideal) c.stiffness = 0; // 同 create 回落陷阱
      Matter.Composite.add(engine.world, c);
    });
    _pulleys.delete(engine);
    (data.pulleys || []).forEach(pd => {
      const pul = bodies[pd.pulley], a = bodies[pd.a], b = bodies[pd.b];
      if (pul && a && b) makePulley(Matter, engine, pul, a, b, { tA: pd.tA, tB: pd.tB });
    });
    return { bodies };
  }
  /* ---------------- M31 约束投影：拖拽/初速度不穿杆、不超绳长 ----------------
   * rod(刚度≥0.9)：精确投影到锚点圆；张紧绳：整绳自然长上限截断；弹簧不限制。 */
  function attachedConstraints(engine, body) {
    return Matter_allConstraints(engine).filter(c => c.bodyA === body || c.bodyB === body);
  }
  function constraintAnchor(c, body) {
    const other = c.bodyA === body ? c.bodyB : c.bodyA;
    const pt = c.bodyA === body ? c.pointB : c.pointA;
    if (!other) return { x: pt ? pt.x : 0, y: pt ? pt.y : 0 }; // 世界固定点
    return anchorWorld(other, pt, c.bodyA === body ? c.angleB : c.angleA);
  }
  function ropeRestAnchor(engine, c, body) {
    const rid = c.plugin && c.plugin.ropeId;
    const { joints } = ropeParts(engine, rid);
    if (!joints.length) return null;
    const rest = joints.reduce((s2, j) => s2 + j.length, 0);
    // 从 A 端拖拽时参考 B 端，不能把原始 A 自己作为圆心。
    if (body === joints[0].bodyA) {
      const last = joints[joints.length - 1];
      return { rest, other: last.bodyB, ra: anchorWorld(last.bodyB, last.pointB, last.angleB) };
    }
    const root = joints[0].bodyA;
    const ra = root ? anchorWorld(root, joints[0].pointA, joints[0].angleA) : { x: joints[0].pointA.x, y: joints[0].pointA.y };
    return { rest, ra, other: root };
  }
  /* 理想绳不可伸长：Matter 链式 stiff=1 在轻链节+重端块下病态（实测伸长 107%），
   * 故每步后做 Gauss-Seidel 位置投影（质量加权）+ 分离径向速度清理。仅 stiffness≥0.9 的 rope_joint。 */
  /* 松弛理想绳：距离只有上限而非定长。双向质量加权投影，禁止旧版逐段定长放样+清零速度。 */
  function enforceSlackRope(Matter, joints, iterations) {
    for (let it = 0; it < iterations; it++) {
      for (const c of joints) {
        const a = c.bodyA, b = c.bodyB;
        if (!a || !b) continue;
        const pa = anchorWorld(a, c.pointA, c.angleA), pb = anchorWorld(b, c.pointB, c.angleB);
        const dx = pb.x - pa.x, dy = pb.y - pa.y, d = Math.hypot(dx, dy) || 1e-9;
        if (d <= c.length) continue; // 松弛段完全自由，不恢复旧方向、不补速度
        const wa = a.isStatic ? 0 : a.inverseMass, wb = b.isStatic ? 0 : b.inverseMass, sum = wa + wb;
        if (sum <= 0) continue;
        const corr = (d - c.length) / d / sum;
        if (wa) Matter.Body.setPosition(a, { x: a.position.x + dx * corr * wa, y: a.position.y + dy * corr * wa });
        if (wb) Matter.Body.setPosition(b, { x: b.position.x - dx * corr * wb, y: b.position.y - dy * corr * wb });
      }
    }
    // 只消除让约束继续拉长的相对径向速度；切向与真实重力速度保留。
    for (const c of joints) {
      const a = c.bodyA, b = c.bodyB;
      if (!a || !b) continue;
      const pa = anchorWorld(a, c.pointA, c.angleA), pb = anchorWorld(b, c.pointB, c.angleB);
      const dx = pb.x - pa.x, dy = pb.y - pa.y, d = Math.hypot(dx, dy) || 1e-9;
      if (d < c.length - 0.5) continue;
      const wa = a.isStatic ? 0 : a.inverseMass, wb = b.isStatic ? 0 : b.inverseMass, sum = wa + wb;
      if (sum <= 0) continue;
      const ux = dx / d, uy = dy / d;
      const radial = (b.velocity.x - a.velocity.x) * ux + (b.velocity.y - a.velocity.y) * uy;
      if (radial > 0) {
        if (wa) Matter.Body.setVelocity(a, { x: a.velocity.x + ux * radial * wa / sum, y: a.velocity.y + uy * radial * wa / sum });
        if (wb) Matter.Body.setVelocity(b, { x: b.velocity.x - ux * radial * wb / sum, y: b.velocity.y - uy * radial * wb / sum });
      }
    }
  }
  // 两个可动端的张紧虚拟轻绳：只限制相对分离，按逆质量分摊，保留共同平移。
  function projectTautPair(M, js, a, b, pa, pb, span, rest) {
    const ux = (pb.x - pa.x) / span, uy = (pb.y - pa.y) / span;
    const wa = a.inverseMass / (a.inverseMass + b.inverseMass), wb = 1 - wa;
    const excess = Math.max(0, span - rest);
    const separating = Math.max(0, (b.velocity.x - a.velocity.x) * ux + (b.velocity.y - a.velocity.y) * uy);
    for (const [body, share] of [[a, wa], [b, -wb]]) {
      if (body.isSleeping && (excess || separating)) M.Sleeping.set(body, false);
      if (excess) M.Body.translate(body, { x: ux * share * excess, y: uy * share * excess });
      if (separating) M.Body.setVelocity(body, { x: body.velocity.x + ux * share * separating, y: body.velocity.y + uy * share * separating });
    }
    let distance = 0;
    for (const joint of js) {
      const link = joint.bodyB;
      if (link === b) break;
      distance += joint.length;
      const t = distance / rest, along = excess * wa + t * Math.min(span, rest);
      M.Body.setPosition(link, { x: pa.x + along * ux, y: pa.y + along * uy });
      M.Body.setVelocity(link, { x: a.velocity.x * (1-t) + b.velocity.x * t, y: a.velocity.y * (1-t) + b.velocity.y * t });
    }
  }
  function enforceRopes(Matter, engine, iterations, opts) {
    const compressSlack = !!(opts && opts.compressSlack); // 暂停拖拽随动时松弛绳压缩贴合；live 保持自然弯折
    const ropes = new Map();
    Matter_allConstraints(engine).forEach(c => {
      if (c.label === 'rope_joint' && c.plugin && c.plugin.ideal) {
        const id = c.plugin.ropeId;
        if (!ropes.has(id)) ropes.set(id, []);
        ropes.get(id).push(c);
      }
    });
    for (const [id, chain] of ropes) {
      // 固定端在 B 时反向放样，否则 A 端向外运动会不断拉长末段。只反转求解视图。
      const reverse = !chain[0].bodyA.isStatic && chain[chain.length - 1].bodyB.isStatic;
      const js = reverse ? chain.slice().reverse().map(c => ({
        bodyA: c.bodyB, bodyB: c.bodyA, pointA: c.pointB, pointB: c.pointA,
        angleA: c.angleB, angleB: c.angleA, length: c.length,
      })) : chain;
      const restTotal = js.reduce((s2, j) => s2 + j.length, 0);
      const rootBody = js[0].bodyA, endBody = js[js.length - 1].bodyB;
      const ra0 = anchorWorld(rootBody, js[0].pointA, js[0].angleA), rb0 = anchorWorld(endBody, js[js.length - 1].pointB, js[js.length - 1].angleB);
      const endpointSpan = Math.hypot(rb0.x - ra0.x, rb0.y - ra0.y);
      // M44（D 交付）：live 且整绳未张紧 → 柔性距离上限；张紧/暂停拖拽随动仍走原精确放样路径。
      if (!compressSlack && endpointSpan < restTotal - 0.5) {
        enforceSlackRope(Matter, js, Math.max(32, (iterations || 2) * 8));
        continue;
      }
      if (!rootBody.isStatic && !endBody.isStatic && endpointSpan > 0 && restTotal > 0 &&
          endpointSpan >= restTotal - 0.5 && rootBody.plugin?.ropeId !== id && endBody.plugin?.ropeId !== id &&
          js.slice(0, -1).every(c => !c.bodyB.isStatic && c.bodyB.plugin?.rope?.mode === 'virtual')) {
        projectTautPair(Matter, js, rootBody, endBody, ra0, rb0, endpointSpan, restTotal);
        continue;
      }
      for (let it = 0; it < (iterations || 2); it++) {
        let prevA = anchorWorld(js[0].bodyA, js[0].pointA, js[0].angleA);
        let dir = { x: 0, y: 1 };
        let compress = 0, cu = null;
        if (compressSlack) {
          const ej = js[js.length - 1], eb = ej.bodyB;
          if (eb) { // 拖拽随动上下文端点可能临时 static，亦需压缩贴合
            const ea = anchorWorld(eb, ej.pointB, ej.angleB), d0 = Math.hypot(ea.x - prevA.x, ea.y - prevA.y);
            if (d0 < restTotal - 0.5 && d0 > 1e-6) { compress = d0 / restTotal; cu = { x: (ea.x - prevA.x) / d0, y: (ea.y - prevA.y) / d0 }; }
          }
        }
        for (let k = 0; k < js.length; k++) {
          const c = js[k], b = c.bodyB;
          const isLink = b && b.plugin && b.plugin.ropeId === id;
          if (isLink) {
            // 链节=运动学载体：沿当前弯折方向精确放样到自然段长（保留滑轮搭绕形状）
            let dx = b.position.x - prevA.x, dy = b.position.y - prevA.y, d = Math.hypot(dx, dy);
            if (d < 1e-6) { dx = dir.x; dy = dir.y; d = 1; }
            dir = compress ? cu : { x: dx / d, y: dy / d };
            const segL = c.length * (compress || 1);
            const np = { x: prevA.x + dir.x * segL, y: prevA.y + dir.y * segL };
            const vx = np.x - b.position.x, vy = np.y - b.position.y;
            Matter.Body.setPosition(b, np);
            Matter.Body.setVelocity(b, { x: vx, y: vy }); // 速度同步，防下一步积分漂走
            prevA = anchorWorld(b, c.pointB, c.angleB);
          } else if (b && !b.isStatic) {
            // 端点：绳只能拉 → 锚点超自然长截断（全权，链节视为无质量；须用锚点而非质心）
            const pb = anchorWorld(b, c.pointB, c.angleB);
            const dx = pb.x - prevA.x, dy = pb.y - prevA.y, d = Math.hypot(dx, dy) || 1e-9;
            if (d > c.length) {
              const k2 = c.length / d;
              Matter.Body.setPosition(b, { x: b.position.x + (prevA.x + dx * k2 - pb.x), y: b.position.y + (prevA.y + dy * k2 - pb.y) });
            }
            prevA = anchorWorld(b, c.pointB, c.angleB);
          } else {
            prevA = anchorWorld(b, c.pointB, c.angleB);
          }
        }
        const r0 = js[0].bodyA;
        if (r0 && !r0.isStatic && !(r0.plugin && r0.plugin.ropeId === id)) {
          const a1 = anchorWorld(js[0].bodyB, js[0].pointB, js[0].angleB);
          const a0 = anchorWorld(r0, js[0].pointA, js[0].angleA);
          const dx = a0.x - a1.x, dy = a0.y - a1.y, d = Math.hypot(dx, dy) || 1e-9;
          if (d > js[0].length) { const k2 = js[0].length / d; Matter.Body.setPosition(r0, { x: r0.position.x + dx * (k2 - 1), y: r0.position.y + dy * (k2 - 1) }); }
        }
      }
      for (const c of js) {
        const pairs = [[c.bodyA, c.pointA, c.bodyB, c.pointB], [c.bodyB, c.pointB, c.bodyA, c.pointA]];
        for (const pr of pairs) {
          const mv = pr[0], other = pr[2];
          if (!mv || mv.isStatic || (mv.plugin && mv.plugin.ropeId === id)) continue;
          const pa = anchorWorld(mv, pr[1], mv === c.bodyA ? c.angleA : c.angleB), pb = anchorWorld(other, pr[3], other === c.bodyA ? c.angleA : c.angleB);
          const dx = pb.x - pa.x, dy = pb.y - pa.y, d = Math.hypot(dx, dy) || 1e-9;
          if (d >= c.length - 0.5) {
            const ux = dx / d, uy = dy / d, rad = mv.velocity.x * ux + mv.velocity.y * uy;
            if (rad < 0) Matter.Body.setVelocity(mv, { x: mv.velocity.x - ux * rad, y: mv.velocity.y - uy * rad });
          }
        }
      }
    }
    clampRopeFloor(Matter, engine);
  }
  function projectDrag(Matter, engine, body, target) {
    let p = { x: target.x, y: target.y };
    for (const c of attachedConstraints(engine, body)) {
      if (!(c.stiffness >= 0.9 || (c.plugin && c.plugin.ideal))) continue; // 弹簧/软绳不限制；理想绳(stiffness0+ideal)受约束
      // 约束作用于锚点而非质心：先换算锚点偏移，投影后再换回质心
      const att = anchorWorld(body, c.bodyB === body ? c.pointB : c.pointA, c.bodyB === body ? c.angleB : c.angleA);
      const off = { x: att.x - body.position.x, y: att.y - body.position.y };
      const q = { x: p.x + off.x, y: p.y + off.y };
      if (c.label === 'rod') {
        const a = constraintAnchor(c, body);
        const dx = q.x - a.x, dy = q.y - a.y, d = Math.hypot(dx, dy) || 1e-9;
        const k = c.length / d;
        p = { x: a.x + dx * k - off.x, y: a.y + dy * k - off.y };
      } else if (c.label === 'rope_joint') {
        const ra = ropeRestAnchor(engine, c, body);
        if (!ra) continue;
        const dx = q.x - ra.ra.x, dy = q.y - ra.ra.y, d = Math.hypot(dx, dy) || 1e-9;
        if (d > ra.rest) { const k = ra.rest / d; p = { x: ra.ra.x + dx * k - off.x, y: ra.ra.y + dy * k - off.y }; }
      }
    }
    return p;
  }
  function projectVelocity(Matter, engine, body, v) {
    let out = { x: v.x, y: v.y };
    for (const c of attachedConstraints(engine, body)) {
      if (!(c.stiffness >= 0.9 || (c.plugin && c.plugin.ideal))) continue;
      const att = anchorWorld(body, c.bodyB === body ? c.pointB : c.pointA, c.bodyB === body ? c.angleB : c.angleA);
      if (c.label === 'rod') {
        const a = constraintAnchor(c, body);
        const dx = att.x - a.x, dy = att.y - a.y, d = Math.hypot(dx, dy) || 1e-9;
        const ux = dx / d, uy = dy / d, rad = out.x * ux + out.y * uy;
        out = { x: out.x - ux * rad, y: out.y - uy * rad }; // 杆：径向分量全去（切向自由）
      } else if (c.label === 'rope_joint') {
        const ra = ropeRestAnchor(engine, c, body);
        if (!ra) continue;
        const dx = att.x - ra.ra.x, dy = att.y - ra.ra.y, d = Math.hypot(dx, dy) || 1e-9;
        if (d >= ra.rest - 0.5) {
          const v = ra.other?.velocity || { x: 0, y: 0 };
          const ux = dx / d, uy = dy / d, rad = (out.x - v.x) * ux + (out.y - v.y) * uy;
          if (rad > 0) out = { x: out.x - ux * rad, y: out.y - uy * rad }; // 绳：只去 outward
        }
      }
    }
    return out;
  }
  // M38 受限视野：解析边界钳制+反射。Matter static 墙对高速球会穿模/法向异常（实测 42.5px/step 直接穿过、
  // 低速碰墙法向反推），故边界用解析法保证"任何速度都过不去+反弹可控"；screenWallSpecs 保留供渲染/插件参考。
  function boxedBounds(Matter, engine, rect, rest) {
    let hits = 0;
    for (const b of Matter.Composite.allBodies(engine.world)) {
      if (b.isStatic) continue;
      // 几何半宽用 vertices（bounds 含速度膨胀，高速时会提前反弹/钳偏）
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const v of b.vertices) { if (v.x < minX) minX = v.x; if (v.x > maxX) maxX = v.x; if (v.y < minY) minY = v.y; if (v.y > maxY) maxY = v.y; }
      const hw = (maxX - minX) / 2, hh = (maxY - minY) / 2;
      let x = b.position.x, y = b.position.y, vx = b.velocity.x, vy = b.velocity.y, hit = false;
      if (x - hw < rect.x0) { x = rect.x0 + hw; vx = Math.abs(vx) * rest; hit = true; }
      else if (x + hw > rect.x1) { x = rect.x1 - hw; vx = -Math.abs(vx) * rest; hit = true; }
      if (y - hh < rect.y0) { y = rect.y0 + hh; vy = Math.abs(vy) * rest; hit = true; }
      else if (y + hh > rect.y1) { y = rect.y1 - hh; vy = -Math.abs(vy) * rest; hit = true; }
      if (hit) { Matter.Body.setPosition(b, { x, y }); Matter.Body.setVelocity(b, { x: vx, y: vy }); hits++; }
    }
    return hits;
  }
  // 受限视野：屏幕四边实体墙规格（内表面贴屏幕边、厚 t 世界单位），供渲染/插件参考。
  function screenWallSpecs(rect, t) {
    const w = rect.x1 - rect.x0, h = rect.y1 - rect.y0;
    return [
      { x: (rect.x0 + rect.x1) / 2, y: rect.y0 - t / 2, w: w + 2 * t, h: t },
      { x: (rect.x0 + rect.x1) / 2, y: rect.y1 + t / 2, w: w + 2 * t, h: t },
      { x: rect.x0 - t / 2, y: (rect.y0 + rect.y1) / 2, w: t, h: h },
      { x: rect.x1 + t / 2, y: (rect.y0 + rect.y1) / 2, w: t, h: h },
    ];
  }

  /* ==================== 2D 平台 / 跑酷游戏世界封装 ====================
   * 固定 60Hz 步进管线（与 Physics Lab 页面/MCP 同一套顺序）：
   *   清零 frictionAir → applyCustomForces → captureMotion → Engine.update
   *   → enforceRopes → solvePulleys → boxedBounds → preventTunneling
   *   → trackAccel → checkRopeBreak
   * 物理单位为 Matter 像素坐标系（y 向下），1 m = PX_PER_M ≈ 101.94 px；
   * 速度辅助方法默认用 px/s（1 px/step = 60 px/s），也可用 SI (m/s)。 */
  const FIXED_DT = 1000 / 60;
  const PX_PER_SECOND = 60;
  const WORLD_EVENTS = ['step', 'beforeStep', 'afterStep', 'collisionStart', 'collisionEnd', 'collisionActive', 'ropeBreak', 'boundsHit'];

  function clearEngineState(engine) { _pulleys.delete(engine); }

  function applyFrictionlessBody(b, on) {
    b.plugin = b.plugin || {};
    if (on) {
      if (!b.plugin._fric) b.plugin._fric = { f: b.friction, fs: b.frictionStatic };
      b.friction = 0; b.frictionStatic = 0;
    } else if (b.plugin._fric) {
      b.friction = b.plugin._fric.f; b.frictionStatic = b.plugin._fric.fs; delete b.plugin._fric;
    }
  }
  function setFrictionless(Matter, engine, on) {
    Matter.Composite.allBodies(engine.world).forEach(b => applyFrictionlessBody(b, !!on));
    return !!on;
  }
  // Matter.Body.setStatic 会把 friction 强写为 1（frictionStatic 保留），静态体创建后需回写。
  function applyStaticFriction(body, opts, defaults) {
    if (!body || !body.isStatic) return body;
    const f = opts && opts.friction != null ? +opts.friction : (defaults && defaults.friction != null ? defaults.friction : 0.1);
    const fs = opts && opts.frictionStatic != null ? +opts.frictionStatic : (defaults && defaults.frictionStatic != null ? defaults.frictionStatic : 0.5);
    return staticMu(body, f, fs);
  }

  /* 单步仿真管线；返回 { broken, boundsHits, ccdCount, dt }。 */
  function stepSimulation(Matter, engine, opts) {
    opts = opts || {};
    const dt = opts.dt != null && +opts.dt > 0 ? +opts.dt : FIXED_DT;
    const all = Matter.Composite.allBodies(engine.world);
    if (opts.frictionless) all.forEach(b => applyFrictionlessBody(b, true));
    for (const b of all) {
      if (b.frictionAir !== 0) b.frictionAir = 0; // 空气阻力唯一由 dragOn 控制
      b.plugin = b.plugin || {};
      if (opts.snapshot !== false) { b.plugin._px = b.position.x; b.plugin._py = b.position.y; b.plugin._pa = b.angle; }
    }
    const drag = opts.airDrag || {};
    const dragOn = drag.on != null ? drag.on : (opts.dragOn != null ? opts.dragOn : false);
    const dragK = drag.k != null ? drag.k : (drag.dragK != null ? drag.dragK : opts.dragK);
    const dragModel = drag.model != null ? drag.model : opts.dragModel;
    applyCustomForces(Matter, engine, {
      dragOn: !!dragOn,
      dragK: dragK,
      dragPerMass: drag.perMass ? drag.k : undefined,
      dragModel: dragModel,
    });
    const motion = captureMotion(Matter, engine);
    Matter.Engine.update(engine, dt);
    enforceRopes(Matter, engine, opts.ropeIterations, opts.ropeOpts);
    solvePulleys(Matter, engine, dt / 1000);
    const boundsHits = opts.bounds ? boxedBounds(Matter, engine, opts.bounds, opts.boundsRest != null ? opts.boundsRest : 0.6) : 0;
    const ccdCount = opts.antiTunneling === false ? 0 : preventTunneling(Matter, engine, motion);
    trackAccel(Matter, engine, dt / 1000);
    const broken = checkRopeBreak(Matter, engine);
    return { broken, boundsHits, ccdCount, dt };
  }

  /* 当前活动接触（法线指向本物体，即支持力方向；y 向下时向上为 ny<0）。 */
  function getContacts(engine, body, opts) {
    opts = opts || {};
    const out = [];
    const pairs = (engine.pairs && engine.pairs.list) || [];
    for (let i = 0; i < pairs.length; i++) {
      const pair = pairs[i];
      if (!pair.isActive || !pair.collision) continue;
      if (pair.bodyA !== body && pair.bodyB !== body) continue;
      const other = pair.bodyA === body ? pair.bodyB : pair.bodyA;
      if (!other) continue;
      if (other.isSensor && !opts.includeSensors) continue;
      if (typeof opts.filter === 'function' && !opts.filter(other)) continue;
      const n = pair.collision.normal;
      const isB = pair.bodyB === body;
      out.push({ body: other, other, nx: isB ? -n.x : n.x, ny: isB ? -n.y : n.y, pair });
    }
    return out;
  }
  function isGrounded(engine, body, opts) {
    opts = opts || {};
    const minUp = opts.minNormalY != null ? opts.minNormalY : 0.5;
    const contacts = getContacts(engine, body, opts);
    for (let i = 0; i < contacts.length; i++) if (-contacts[i].ny >= minUp) return true;
    return false;
  }

  /* 线段射线检测（凸多边形 + 圆，支持 compound parts）；返回最近命中或 null：
   * { body, part, point:{x,y}, normal:{x,y}, distance, fraction } */
  function raycast(engine, start, end, opts) {
    opts = opts || {};
    const M = resolveMatter();
    if (!M || !start || !end) return null;
    const sx = +start.x, sy = +start.y, ex = +end.x, ey = +end.y;
    if (!Number.isFinite(sx + sy + ex + ey)) return null;
    const dx = ex - sx, dy = ey - sy;
    const len = Math.hypot(dx, dy);
    if (!(len > 1e-9)) return null;
    const ux = dx / len, uy = dy / len;
    const filter = typeof opts.filter === 'function' ? opts.filter : null;
    const ignoreList = opts.ignore ? (Array.isArray(opts.ignore) ? opts.ignore : [opts.ignore]) : [];
    const ignore = new Set(ignoreList);
    const includeSensors = !!opts.includeSensors;
    let best = null;
    const bodies = M.Composite.allBodies(engine.world);
    const consider = (rootBody, part) => {
      if (rootBody.isSensor && !includeSensors) return;
      if (part.isSensor && !includeSensors) return;
      if (ignore.has(rootBody) || ignore.has(part) || ignore.has(rootBody.id) || ignore.has(part.id)) return;
      if (filter && !filter(rootBody, part)) return;
      if (part.circleRadius) {
        const cx = part.position.x, cy = part.position.y, r = part.circleRadius;
        const ox = sx - cx, oy = sy - cy;
        const b = ox * ux + oy * uy;
        const c = ox * ox + oy * oy - r * r;
        const disc = b * b - c;
        if (disc < 0) return;
        const sq = Math.sqrt(disc);
        let t = -b - sq;
        if (t < 0) {
          if (c <= 0) t = 0;
          else { t = -b + sq; if (t < 0) return; }
        }
        if (t > len + 1e-9) return;
        const dist = Math.max(0, Math.min(len, t));
        if (best && dist >= best.distance - 1e-9) return;
        const hx = sx + ux * dist, hy = sy + uy * dist;
        let nx = t === 0 ? -ux : (hx - cx) / (r || 1), ny = t === 0 ? -uy : (hy - cy) / (r || 1);
        if (nx * ux + ny * uy > 0) { nx = -nx; ny = -ny; }
        best = { body: rootBody, part, point: { x: hx, y: hy }, normal: { x: nx, y: ny }, distance: dist, fraction: dist / len };
        return;
      }
      const verts = part.vertices;
      if (!verts || verts.length < 3) return;
      const minX = part.bounds.min.x, maxX = part.bounds.max.x, minY = part.bounds.min.y, maxY = part.bounds.max.y;
      if (Math.max(sx, ex) < minX || Math.min(sx, ex) > maxX || Math.max(sy, ey) < minY || Math.min(sy, ey) > maxY) return;
      let inside = true, sign = 0;
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i], b = verts[(i + 1) % verts.length];
        const cr = (b.x - a.x) * (sy - a.y) - (b.y - a.y) * (sx - a.x);
        if (Math.abs(cr) < 1e-9) continue;
        const sg = cr > 0 ? 1 : -1;
        if (!sign) sign = sg; else if (sg !== sign) { inside = false; break; }
      }
      if (inside) {
        if (!best || best.distance > 0) best = { body: rootBody, part, point: { x: sx, y: sy }, normal: { x: -ux, y: -uy }, distance: 0, fraction: 0 };
        return;
      }
      for (let i = 0; i < verts.length; i++) {
        const a = verts[i], b = verts[(i + 1) % verts.length];
        const ex2 = b.x - a.x, ey2 = b.y - a.y;
        const den = dx * ey2 - dy * ex2;
        if (Math.abs(den) < 1e-12) continue;
        const qx = a.x - sx, qy = a.y - sy;
        const t = (qx * ey2 - qy * ex2) / den;
        const s = (qx * dy - qy * dx) / den;
        if (t < -1e-9 || t > 1 + 1e-9 || s < -1e-9 || s > 1 + 1e-9) continue;
        const dist = Math.max(0, Math.min(len, t * len));
        if (best && dist >= best.distance - 1e-9) continue;
        let nx = -ey2, ny = ex2;
        const nl = Math.hypot(nx, ny) || 1;
        nx /= nl; ny /= nl;
        if (nx * dx + ny * dy > 0) { nx = -nx; ny = -ny; }
        best = { body: rootBody, part, point: { x: sx + dx * t, y: sy + dy * t }, normal: { x: nx, y: ny }, distance: dist, fraction: dist / len };
      }
    };
    for (let i = 0; i < bodies.length; i++) {
      const rootBody = bodies[i];
      const parts = rootBody.parts && rootBody.parts.length > 1 ? rootBody.parts.slice(1) : [rootBody];
      for (let k = 0; k < parts.length; k++) consider(rootBody, parts[k]);
    }
    return best;
  }

  class PhysicsWorld {
    constructor(options) {
      const o = options || {};
      const M = o.Matter || resolveMatter();
      if (!M) throw new Error('PhysicsEngine.createWorld: 未找到 Matter.js，请先加载 matter.min.js / bindMatter(Matter) / 安装 matter-js');
      bindMatter(M);
      this.Matter = M;
      this.engine = M.Engine.create();
      const engine = this.engine;
      engine.positionIterations = o.positionIterations != null ? o.positionIterations : 10;
      engine.velocityIterations = o.velocityIterations != null ? o.velocityIterations : 8;
      if (o.sleeping) engine.enableSleeping = true;
      this.fixedDt = o.fixedDt != null && +o.fixedDt > 0 ? +o.fixedDt : FIXED_DT;
      this.maxStepsPerFrame = o.maxStepsPerFrame != null && +o.maxStepsPerFrame > 0 ? +o.maxStepsPerFrame : 5;
      this.timeScale = o.timeScale != null ? +o.timeScale : 1;
      this.accumulator = 0;
      this.time = 0;
      this.steps = 0;
      this.airDrag = Object.assign({ on: false, k: 0.5, model: 'linear', perMass: false }, o.airDrag || {});
      this.frictionless = !!o.frictionless;
      this.antiTunneling = o.antiTunneling !== false;
      this.bounds = null;
      this._boundsRest = 0.6;
      this._extra = {};
      this._listeners = {};
      this._matterHandlers = {};
      if (o.gravityPx != null) this.setGravityPx(o.gravityPx);
      else this.setGravity(o.gravity != null ? o.gravity : G0);
      if (o.bounds) this.setBounds(o.bounds, o.bounds.restitution);
      const self = this;
      ['collisionStart', 'collisionEnd', 'collisionActive'].forEach(function (name) {
        self._matterHandlers[name] = function (evt) { self._emit(name, evt); };
        M.Events.on(engine, name, self._matterHandlers[name]);
      });
    }
    get world() { return this.engine.world; }
    get alpha() { return this.fixedDt > 0 ? this.accumulator / this.fixedDt : 1; }
    on(evt, fn) {
      if (WORLD_EVENTS.indexOf(evt) < 0) throw new Error('PhysicsWorld: 未知事件 ' + evt + '（可用: ' + WORLD_EVENTS.join(', ') + '）');
      if (typeof fn !== 'function') throw new Error('PhysicsWorld.on 需要函数');
      (this._listeners[evt] = this._listeners[evt] || []).push(fn);
      return () => this.off(evt, fn);
    }
    off(evt, fn) {
      const a = this._listeners[evt]; if (!a) return;
      const i = a.indexOf(fn); if (i >= 0) a.splice(i, 1);
    }
    _emit(evt, payload) {
      (this._listeners[evt] || []).slice().forEach(fn => { try { fn(payload); } catch (e) { /* 回调异常不影响仿真 */ } });
    }
    setGravity(ms2) { this.engine.gravity.y = (+ms2 || 0) / G0; return this; }
    getGravity() { return this.engine.gravity.y * G0; }
    // gravity.y=1 ↔ 1000 px/s²（默认 9.81 m/s²）
    setGravityPx(pxPerSec2) { this.engine.gravity.y = (+pxPerSec2 || 0) / 1000; return this; }
    setTimeScale(scale) { this.timeScale = +scale || 0; return this; }
    setAirDrag(on, k, model, perMass) {
      if (typeof on === 'object' && on) Object.assign(this.airDrag, on);
      else {
        this.airDrag.on = !!on;
        if (k != null) this.airDrag.k = +k;
        if (model) this.airDrag.model = model === 'quadratic' ? 'quadratic' : 'linear';
        if (perMass != null) this.airDrag.perMass = !!perMass;
      }
      return Object.assign({}, this.airDrag);
    }
    setFrictionless(on) { this.frictionless = !!on; setFrictionless(this.Matter, this.engine, this.frictionless); return this.frictionless; }
    setBounds(rect, rest) {
      if (!rect) { this.bounds = null; return this; }
      this.bounds = { x0: +rect.x0, y0: +rect.y0, x1: +rect.x1, y1: +rect.y1 };
      this._boundsRest = rest != null ? +rest : (rect.restitution != null ? +rect.restitution : 0.6);
      return this;
    }
    add(item) {
      if (Array.isArray(item)) { item.forEach(b => this.add(b)); return item; }
      if (!item) return item;
      if (this.frictionless) applyFrictionlessBody(item, true);
      this.Matter.Composite.add(this.engine.world, item);
      return item;
    }
    remove(item) { this.Matter.Composite.remove(this.engine.world, item); return item; }
    clear() {
      this.Matter.Composite.clear(this.engine.world, false);
      clearEngineState(this.engine);
      this.accumulator = 0; this.time = 0; this.steps = 0;
      return this;
    }
    bodies() { return this.Matter.Composite.allBodies(this.engine.world).slice(); }
    bodyById(idOrLabel) {
      const all = this.bodies();
      return all.find(b => b.id === idOrLabel) || all.find(b => b.label === idOrLabel) || null;
    }
    _finish(body, opts, defaults) {
      applyStaticFriction(body, opts || {}, defaults || {});
      this.add(body);
      return body;
    }
    addBox(x, y, w, h, opts) {
      const o = Object.assign({ label: 'box' }, opts || {});
      return this._finish(this.Matter.Bodies.rectangle(x, y, w, h, o), o, { friction: 0.1, frictionStatic: 0.5 });
    }
    addCircle(x, y, r, opts) {
      const o = Object.assign({ label: 'circle' }, opts || {});
      return this._finish(this.Matter.Bodies.circle(x, y, r, o), o, { friction: 0.1, frictionStatic: 0.5 });
    }
    addPolygon(x, y, verts, opts) {
      const o = Object.assign({ label: 'polygon' }, opts || {});
      const vs = (verts || []).map(v => ({ x: +v.x, y: +v.y }));
      if (vs.length < 3) throw new Error('addPolygon: 至少需要 3 个顶点');
      const cen = polygonCentroid(vs);
      const body = this.Matter.Bodies.fromVertices(x + cen.x, y + cen.y, vs, o);
      if (!body) throw new Error('addPolygon: 无法由顶点创建刚体');
      return this._finish(body, o, { friction: 0.1, frictionStatic: 0.5 });
    }
    addRamp(cx, cy, w, h, isLeft, opts) {
      const o = Object.assign({ friction: 0.3, frictionStatic: 0.5, restitution: 0.1 }, opts || {});
      return this._finish(createRampBody(this.Matter, cx, cy, w, h, isLeft, o), o, { friction: 0.3, frictionStatic: 0.5 });
    }
    addGround(x, y, w, h, opts) {
      const o = Object.assign({ isStatic: true, friction: 0.5, frictionStatic: 0.5, restitution: 0, label: 'ground' }, opts || {});
      return this._finish(this.Matter.Bodies.rectangle(x, y, w != null ? w : 4000, h != null ? h : 40, o), o, { friction: 0.5, frictionStatic: 0.5 });
    }
    addCurve(opts) { return createCurve(this.Matter, this.engine, opts || {}); }
    addRope(bodyA, start, end, bodyB, opts) { return makeRope(this.Matter, this.engine, bodyA, start, end, bodyB, opts || {}); }
    addPulley(pulley, a, b, opts) { return makePulley(this.Matter, this.engine, pulley, a, b, opts || {}); }
    step() {
      this._emit('beforeStep', { time: this.time, steps: this.steps });
      const res = stepSimulation(this.Matter, this.engine, {
        dt: this.fixedDt,
        airDrag: this.airDrag,
        frictionless: this.frictionless,
        antiTunneling: this.antiTunneling,
        bounds: this.bounds,
        boundsRest: this._boundsRest,
      });
      this.time += res.dt / 1000;
      this.steps++;
      if (res.broken && res.broken.length) res.broken.forEach(b => this._emit('ropeBreak', b));
      if (res.boundsHits) this._emit('boundsHit', { count: res.boundsHits });
      const payload = { time: this.time, t: this.time, steps: this.steps, broken: res.broken, dt: res.dt };
      this._emit('step', payload);
      this._emit('afterStep', payload);
      return res;
    }
    advance(dtMs) {
      let ms = +dtMs;
      if (!Number.isFinite(ms) || ms < 0) ms = 0;
      this.accumulator += ms * (Number.isFinite(this.timeScale) ? this.timeScale : 1);
      let count = 0;
      while (this.accumulator >= this.fixedDt && count < this.maxStepsPerFrame) {
        this.step();
        this.accumulator -= this.fixedDt;
        count++;
      }
      if (count === this.maxStepsPerFrame) this.accumulator = 0;
      return count;
    }
    setVelocityPx(body, vxPerSec, vyPerSec) {
      this.Matter.Body.setVelocity(body, { x: (+vxPerSec || 0) / PX_PER_SECOND, y: (+vyPerSec || 0) / PX_PER_SECOND });
      return body;
    }
    setVelocityMs(body, vxMs, vyMs) {
      this.Matter.Body.setVelocity(body, { x: (+vxMs || 0) / VEL_TO_MS, y: (+vyMs || 0) / VEL_TO_MS });
      return body;
    }
    setVelocity(body, vxPerSec, vyPerSec) { return this.setVelocityPx(body, vxPerSec, vyPerSec); }
    addVelocityPx(body, dvxPerSec, dvyPerSec) {
      this.Matter.Body.setVelocity(body, { x: body.velocity.x + (+dvxPerSec || 0) / PX_PER_SECOND, y: body.velocity.y + (+dvyPerSec || 0) / PX_PER_SECOND });
      return body;
    }
    getVelocityPx(body) { return { x: body.velocity.x * PX_PER_SECOND, y: body.velocity.y * PX_PER_SECOND }; }
    getVelocityMs(body) { return { x: body.velocity.x * VEL_TO_MS, y: body.velocity.y * VEL_TO_MS }; }
    setPosition(body, x, y) { this.Matter.Body.setPosition(body, { x, y }); return body; }
    setAngle(body, angle) { this.Matter.Body.setAngle(body, angle); return body; }
    setStatic(body, isStatic) {
      const M = this.Matter;
      const pl = body.plugin = body.plugin || {};
      if (isStatic && !body.isStatic) {
        pl._staticFric = { f: body.friction, fs: body.frictionStatic };
        M.Body.setStatic(body, true);
        staticMu(body, pl._staticFric.f, pl._staticFric.fs);
      } else if (!isStatic && body.isStatic) {
        M.Body.setStatic(body, false);
        if (pl._staticFric) { staticMu(body, pl._staticFric.f, pl._staticFric.fs); delete pl._staticFric; }
      }
      return body;
    }
    setForce(body, fxN, fyN) {
      body.plugin = body.plugin || {};
      body.plugin.fx = +fxN || 0; body.plugin.fy = +fyN || 0;
      return body;
    }
    clearForce(body) { return this.setForce(body, 0, 0); }
    isGrounded(body, opts) { return isGrounded(this.engine, body, opts); }
    contacts(body, opts) { return getContacts(this.engine, body, opts); }
    raycast(start, end, opts) { return raycast(this.engine, start, end, opts); }
    toJSON(extra) { return serializeScene(this.engine, extra != null ? extra : this._extra); }
    load(data) {
      const r = deserializeScene(this.Matter, this.engine, data);
      this._extra = data && data.extra && typeof data.extra === 'object' ? Object.assign({}, data.extra) : {};
      this.accumulator = 0; this.time = 0; this.steps = 0;
      if (this.frictionless) setFrictionless(this.Matter, this.engine, true);
      return r;
    }
  }
  PhysicsWorld.prototype.save = PhysicsWorld.prototype.toJSON;

  function createWorld(options) { return new PhysicsWorld(options); }

  return {
    G0, PX_PER_M, VEL_TO_MS, IMPULSE_TO_N, FORCE_TO_MATTER, SPRING_K_TO_MATTER,
    screenWallSpecs, boxedBounds,
    clamp, num, polygonCentroid, rampVertices, createRampBody, anchorWorld,
    CURVE_DEFAULTS, createCurve, curveFromThreePoints, curveArcBounds, curveParts, setCurve, deleteCurve,
    projectDrag, projectVelocity, enforceRopes,
    contactForces, analyzeForces, applyCustomForces, kinematics, trackAccel,
    captureMotion, preventTunneling,
    localVertices, cloneBody, makeRope, serializeScene, deserializeScene,
    bindMatter, SCHEMA_VERSION,
    ROPE_DEFAULTS, ropeParts, ropeInfo, setRopeTuning, rebuildRope, ropeTensions, checkRopeBreak, cutRope,
    makePulley, listPulleys, solvePulleys,
    Matter_allBodies, Matter_allConstraints,
    FIXED_DT, PX_PER_SECOND, PhysicsWorld, createWorld, stepSimulation,
    setFrictionless, getContacts, isGrounded, raycast, clearEngineState, resolveMatter,
  };
});
