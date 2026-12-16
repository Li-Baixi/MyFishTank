// Assembly drawings from the model: front elevation, side section, plan section,
// axonometric exploded view and the flow schematic. Sections are true cuts: each
// polygon is the solid material of a part where the cutting plane passes through it.

import { Sheet, r, cutV, cutU } from './draw.js';
import { fmt, explodeOffset } from './model.js';

const wp = (q, u, v, n, fr) => { const f = fr || q.fr; return [0, 1, 2].map((i) => f.origin[i] + u * f.U[i] + v * f.V[i] + n * f.N[i]); };
const poly = (pts, X, Y) => pts.map((p, i) => `${i ? 'L' : 'M'}${r(X(p))} ${r(Y(p))}`).join(' ') + 'Z';
function SheetTs(w, h) { return new Sheet(w, h, 14); }
const STACK = (d) => [d.t, d.Oh[0], d.t, d.Oh[1], d.t, d.Oh[2], d.Rz, d.t];

// Bounding box of a placed part, with its explode travel.
function box(q, k = 0) {
  const off = explodeOffset(q, k), pts = [];
  for (const n of [0, q.th]) for (const [a, b] of [[0, 0], [q.w, 0], [0, q.h], [q.w, q.h]]) pts.push(wp(q, a, b, n));
  return { lo: [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i])) + off[i]), hi: [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])) + off[i]), off };
}

// An x inside the tray zone where the shelves and tray bottoms are solid (a clean section).
export function findSolidX(D) {
  const d = D.dims;
  const targets = D.parts.filter((q) => q.id.startsWith('A06') || q.id.startsWith('B02'));
  for (let x = 6; x < d.zoneW - 6; x += 0.5) {
    const wx = d.zoneX0 + x;
    if (targets.every((q) => cutV(q, (wx - q.fr.origin[0]) / q.fr.U[0]).some(([, b]) => b > 0.9 * q.h))) return wx;
  }
  return d.zoneX0 + d.zoneW / 2;
}

// ---- Side section: cut through the tray zone, looking toward +x ------------------------------
export function sideSection(D, opt = {}) {
  const d = D.dims, xc = findSolidX(D);
  const s = Math.min((opt.maxW || 330) / d.W, (opt.maxH || 440) / d.H, 4);
  const padL = 76, padR = 300, padT = 30, padB = 92;
  const sh = new SheetTs(Math.ceil(d.W * s + padL + padR), Math.ceil(d.H * s + padT + padB));
  const X = (z) => padL + z * s, Y = (y) => padT + (d.H - y) * s;
  const xL = X(0), xR = X(d.W), yB = Y(0), yT = Y(d.H);

  D.parts.forEach((q) => {
    const b = box(q);
    if (!(xc > b.lo[0] + 1e-6 && xc < b.hi[0] - 1e-6)) return;
    const u = (xc - q.fr.origin[0]) / q.fr.U[0];
    cutV(q, u).forEach(([v0, v1]) => sh.path(poly([wp(q, u, v0, 0), wp(q, u, v1, 0), wp(q, u, v1, q.th), wp(q, u, v0, q.th)], (w) => X(w[2]), (w) => Y(w[1])), q.loose ? 'loose' : 'cut'));
  });
  // visible behind the cut: the right side wall of each tray, with its legs
  D.parts.filter((q) => q.id.startsWith('B03') && q.mirror).forEach((q) => {
    sh.path(poly(q.outline.map((p) => wp(q, p[0], p[1], 0, q.mirror[0])), (w) => X(w[2]), (w) => Y(w[1])), 'hl');
  });
  // rain bar cross section
  sh.circle(X(d.bar.z), Y(d.bar.y), d.pipeOd / 2 * s, 'pipe', 'var(--d-fill)');

  sh.dimH(xL, xR, yB + 34, fmt(d.W), yB);
  sh.dimV(xL - 38, yB, yT, fmt(d.H), xL);
  let y = 0;
  STACK(d).forEach((h) => { sh.dimV(xR + 206, Y(y), Y(y + h), fmt(h), xR); y += h; });

  const lab = (z, yy, tx, ty, t, anchor = 'start') => sh.leader(X(z), Y(yy), tx, ty, t, anchor);
  lab(d.W - d.t / 2, d.z7 + d.t / 2, xR + 24, yT + 6, '顶盖（活动件）');
  lab(d.bar.z, d.bar.y, xR + 24, yT + 28, `雨淋管 Ø${fmt(d.pipeOd)}`);
  lab(d.W - d.tt / 2, d.openLo[1] + d.Oh[1] / 2, xR + 24, yT + 96, '抽屉前面板');
  lab(d.W - d.Dd / 2, d.shelfTop[1] - d.t / 2, xR + 24, yT + 62, '层板');
  lab(d.t / 2, d.H * 0.55, xL - 10, yT + 20, '后板', 'end');
  lab(d.Li / 2, d.t / 2, X(d.Li / 2) + 20, yB + 46, '底板');
  const tray0 = D.parts.find((q) => q.id.startsWith('B03') && q.mirror);
  const zLeg = wp(tray0, d.legLen / 2, 0, 0, tray0.mirror[0])[2];
  lab(zLeg, d.openLo[0] + d.g + d.legH / 2, xL - 10, yB + 26, '支腿', 'end');
  lab(d.W - d.Dd + 40, d.openLo[0] + d.g + d.legH + d.tt / 2, xL - 10, yB + 50, '抽屉底板', 'end');
  sh.text(xR + 24, yB + 76, `支腿高 ${fmt(d.legH)}：抽屉底板与层板之间的排水间隙`, 'lb', 'start');
  return sh.svg('侧剖面');
}

// ---- Plan section: cut at mid height of the top opening, lid removed -------------------------
export function planSection(D, opt = {}) {
  const d = D.dims, yc = d.openLo[2] + d.Oh[2] / 2;
  const s = Math.min((opt.maxW || 640) / d.L, (opt.maxH || 330) / d.W, 4);
  const padL = 240, padR = 270, padT = 64, padB = 112;
  const sh = new SheetTs(Math.ceil(d.L * s + padL + padR), Math.ceil(d.W * s + padT + padB));
  sh.s = s;
  const X = (x) => padL + x * s, Y = (z) => padT + z * s;
  const xL = X(0), xR = X(d.L), yT = Y(0), yB = Y(d.W);

  D.parts.forEach((q) => {
    const b = box(q);
    if (!(yc > b.lo[1] + 1e-6 && yc < b.hi[1] - 1e-6)) return;
    const polys = [];
    if (Math.abs(q.fr.V[1]) > 0.5) {
      const v = (yc - q.fr.origin[1]) / q.fr.V[1];
      cutU(q, v).forEach(([u0, u1]) => polys.push([wp(q, u0, v, 0), wp(q, u1, v, 0), wp(q, u1, v, q.th), wp(q, u0, v, q.th)]));
    } else {
      const n = (yc - q.fr.origin[1]) / q.fr.N[1];
      if (n < -1e-6 || n > q.th + 1e-6) return;
      polys.push(q.outline.map((p) => wp(q, p[0], p[1], n)));
    }
    polys.forEach((p) => sh.path(poly(p, (w) => X(w[0]), (w) => Y(w[2])), q.loose ? 'loose' : 'cut'));
  });
  // above and below the cut: rain bar, riser hole, outlet holes
  sh.rect(X(d.bar.x0), Y(d.bar.z - d.pipeOd / 2), (d.bar.x1 - d.bar.x0) * s, d.pipeOd * s, 'dash');
  sh.circle(X(d.riser.x), Y(d.riser.z), d.riserHole / 2 * s, 'dash');
  d.outlet.zs.forEach((z) => sh.circle(X(d.outlet.x), Y(z), d.outletD / 2 * s, 'dash'));

  sh.dimH(xL, xR, yB + 34, fmt(d.L), yB);
  sh.chainH([0, d.zoneX0, d.zoneX1, d.L].map(X), yB + 66, yB);
  sh.chainH([0, d.riser.x].map(X), yB + 98, yB);
  sh.dimH(X(d.outlet.x), xR, yB + 98, fmt(r(d.L - d.outlet.x)), yB);
  sh.dimV(xL - 38, yT, yB, fmt(d.W), xL);
  sh.chainV([0, d.riser.z].map(Y), xL - 70, xL);
  sh.chainV([d.t, d.t + d.cw].map(Y), xL - 102, xL);
  const z0 = d.outlet.zs[0], z2 = d.outlet.zs[d.outlet.zs.length - 1];
  sh.dimV(xR + 38, Y(z0), Y(z2), `${d.outlet.zs.length} × ${fmt(r((z2 - z0) / (d.outlet.zs.length - 1)))}`, xR);

  const lab = (x, z, tx, ty, t, anchor = 'start') => sh.leader(X(x), Y(z), tx, ty, t, anchor);
  lab(d.L * 0.58, d.t / 2, X(d.L * 0.58) + 34, yT - 10, '后板（靠墙一侧）');
  lab(d.bar.x1 - 36, d.bar.z, X(300), yT - 30, '雨淋管（在剖切面上方）', 'end');
  lab(d.L - d.t - d.cw - d.t / 2, d.t + 4, X(d.L - d.t - d.cw) + 12, yT - 30, '右立板');
  lab(d.t + d.cw / 2, d.t + 22, X(d.t + d.cw / 2) + 34, yT - 10, '左管槽，内走立管');
  lab(d.L - d.t - d.cw / 2, d.t + 22, X(d.L - d.t - d.cw / 2) + 30, yT - 10, '右水槽，出水');
  lab(d.riser.x, d.riser.z, xL - 92, Y(d.riser.z) + 40, '立管孔（底板）', 'end');
  lab(d.outlet.x, z2 + d.outletD / 2, xR + 96, Y(z2) - 8, '出水孔（底板）');
  lab(d.L * 0.7, d.W - d.t / 2, xR + 96, Y(d.W - d.t / 2) + 18, '前板');
  lab(d.zoneX0 + d.zoneW / 2, d.W * 0.74, X(d.zoneX0 + d.zoneW / 2), Y(d.W * 0.74), '抽屉区（俯视为上层抽屉）');
  return sh.svg('俯视剖面');
}

// ---- Front elevation, drawers closed --------------------------------------------------------
export function frontElevation(D, opt = {}) {
  const d = D.dims;
  const s = Math.min((opt.maxW || 660) / d.L, (opt.maxH || 420) / d.H, 4);
  const padL = 70, padR = 210, padT = 70, padB = 108;
  const sh = new SheetTs(Math.ceil(d.L * s + padL + padR), Math.ceil(d.H * s + padT + padB));
  sh.s = s;
  const X = (x) => padL + x * s, Y = (y) => padT + (d.H - y) * s;
  const xL = X(0), xR = X(d.L), yB = Y(0), yT = Y(d.H);
  sh.rect(xL, yT, d.L * s, d.H * s, 'ol', 'var(--d-fill)');
  const names = ['下层：滤材', '中层：滤材', '上层：过滤棉'];
  d.openLo.forEach((y0, i) => {
    sh.rect(X(d.zoneX0), Y(y0 + d.Oh[i]), d.zoneW * s, d.Oh[i] * s, 'hl');
    sh.rect(X(d.zoneX0 + d.g), Y(y0 + d.Oh[i] - d.g), (d.zoneW - 2 * d.g) * s, (d.Oh[i] - 2 * d.g) * s, 'loose', 'var(--d-paper)');
    sh.rect(X(d.zoneX0 + d.zoneW / 2 - 35), Y(y0 + d.Oh[i] - d.g - 10), 70 * s, 12 * s, 'hl');
    sh.text(X(d.zoneX0 + d.zoneW / 2), Y(y0 + d.Oh[i] / 2) + 14, names[i], 'lb');
  });
  if (d.overflow) sh.rect(X(d.overflow.x), Y(d.overflow.y + d.overflow.h), d.overflow.w * s, d.overflow.h * s, 'hl');
  // hidden: rain bar and riser
  sh.rect(X(d.bar.x0), Y(d.bar.y + d.pipeOd / 2), (d.bar.x1 - d.bar.x0) * s, d.pipeOd * s, 'dash');
  sh.rect(X(d.riser.x - d.pipeOd / 2), Y(d.bar.y), d.pipeOd * s, d.bar.y * s, 'dash');

  sh.dimH(xL, xR, yB + 34, fmt(d.L), yB);
  sh.chainH([0, d.zoneX0, d.zoneX1, d.L].map(X), yB + 66, yB);
  sh.dimV(xL - 38, yB, yT, fmt(d.H), xL);
  let y = 0;
  STACK(d).forEach((h) => { sh.dimV(xR + 38, Y(y), Y(y + h), fmt(h), xR); y += h; });
  sh.leader(X(d.riser.x), Y(d.openLo[0] + 14), X(d.riser.x) + 40, yT - 12, '立管（内藏）');
  sh.leader(X(d.bar.x1 - 150), Y(d.bar.y), X(d.bar.x1 - 150), yT - 12, '雨淋管（内藏）');
  sh.text(xR + 34, yB + 24, '虚线为内部构件', 'lb', 'start');
  if (d.overflow) sh.leader(X(d.overflow.x + d.overflow.w / 2), Y(d.overflow.y + d.overflow.h), X(d.overflow.x + d.overflow.w / 2) + 30, yT - 34, '应急溢流口');
  return sh.svg('正视图');
}

// ---- Axonometric exploded view ---------------------------------------------------------------
const AX = (p) => [(p[0] - p[2]) / Math.SQRT2, -(-p[0] + 2 * p[1] - p[2]) / Math.sqrt(6)];

export function exploded(D, opt = {}) {
  const d = D.dims, lift = 110;
  const items = D.parts.map((q) => ({ q, b: box(q, 1), pipe: false }));
  const ro = d.pipeOd / 2;
  items.push({ q: { id: 'P01', name: '雨淋管', th: 0 }, pipe: true, b: { lo: [d.bar.x0, d.bar.y + lift - ro, d.bar.z - ro], hi: [d.bar.x1, d.bar.y + lift + ro, d.bar.z + ro] } });
  items.push({ q: { id: 'P02', name: '立管', th: 0 }, pipe: true, b: { lo: [d.riser.x - ro, -20, d.riser.z - ro], hi: [d.riser.x + ro, d.bar.y + lift - ro, d.riser.z + ro] } });
  const corners = (b) => { const o = []; for (const a of [0, 1]) for (const e of [0, 1]) for (const c of [0, 1]) o.push([b.lo[0] + a * (b.hi[0] - b.lo[0]), b.lo[1] + e * (b.hi[1] - b.lo[1]), b.lo[2] + c * (b.hi[2] - b.lo[2])]); return o; };
  const pr = items.flatMap((it) => corners(it.b).map(AX));
  const minx = Math.min(...pr.map((p) => p[0])), maxx = Math.max(...pr.map((p) => p[0]));
  const miny = Math.min(...pr.map((p) => p[1])), maxy = Math.max(...pr.map((p) => p[1]));
  const m = 70, scale = Math.min((opt.maxW || 760) / (maxx - minx), (opt.maxH || 470) / (maxy - miny), 1.2);
  const sh = new SheetTs(Math.ceil((maxx - minx) * scale + 2 * m), Math.ceil((maxy - miny) * scale + 2 * m));
  const P = (p) => { const a = AX(p); return [m + (a[0] - minx) * scale, m + (a[1] - miny) * scale]; };
  const order = items.map((it, i) => ({ i, depth: it.b.lo[0] + it.b.hi[0] + it.b.lo[1] + it.b.hi[1] + it.b.lo[2] + it.b.hi[2] })).sort((a, b) => a.depth - b.depth);
  const face = (pts4, fill) => sh.path(poly(pts4, (p) => P(p)[0], (p) => P(p)[1]), 'face', fill);
  order.forEach(({ i }) => {
    const it = items[i], { lo, hi } = it.b;
    const c = (a, b, e) => [a ? hi[0] : lo[0], b ? hi[1] : lo[1], e ? hi[2] : lo[2]];
    face([c(0, 1, 0), c(1, 1, 0), c(1, 1, 1), c(0, 1, 1)], it.pipe ? 'var(--d-face-2)' : 'var(--d-face-1)');
    face([c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)], it.pipe ? 'var(--d-face-3)' : 'var(--d-face-2)');
    face([c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1)], 'var(--d-face-3)');
    if (it.q.id === 'A02') it.q.holes.filter((h) => h.k === 'r').forEach((h) => face([wp(it.q, h.x, h.y, it.q.th), wp(it.q, h.x + h.w, h.y, it.q.th), wp(it.q, h.x + h.w, h.y + h.h, it.q.th), wp(it.q, h.x, h.y + h.h, it.q.th)], 'var(--d-face-3)'));
  });
  // balloons: one per part id, on the first instance
  const seen = new Set();
  items.forEach((it) => {
    const key = it.q.id.replace(/[a-z]$/, '');
    if (seen.has(key)) return; seen.add(key);
    const { lo, hi } = it.b;
    const p = P([(lo[0] + hi[0]) / 2, hi[1], (lo[2] + hi[2]) / 2]);
    sh.circle(p[0], p[1] - 16, 13, 'bal');
    sh.text(p[0], p[1] - 11, key, 'lb');
  });
  return sh.svg('爆炸图');
}

// ---- Flow schematic -----------------------------------------------------------------------------
export function flowSchematic(D, opt = {}) {
  const d = D.dims, below = 100;
  const s = Math.min((opt.maxW || 640) / d.L, (opt.maxH || 500) / (d.H + below), 3.5);
  const padL = 60, padR = 260, padT = 62, padB = 40;
  const sh = new SheetTs(Math.ceil(d.L * s + padL + padR), Math.ceil((d.H + below) * s + padT + padB));
  const yTop = 30;
  const X = (x) => padL + x * s, Y = (y) => padT + (d.H - y) * s;
  sh.rect(X(0), Y(d.H), d.L * s, d.H * s, 'ol', 'var(--d-fill)');
  sh.rect(X(d.zoneX0), Y(d.z6), d.zoneW * s, (d.z6 - d.t) * s, 'hl');
  d.openLo.forEach((y0, i) => sh.rect(X(d.zoneX0 + d.g), Y(y0 + d.Oh[i] - d.g), (d.zoneW - 2 * d.g) * s, (d.Oh[i] - 2 * d.g) * s, 'loose'));
  d.shelfTop.forEach((yt) => sh.line(X(d.zoneX0), Y(yt), X(d.zoneX1), Y(yt), 'ol'));
  const names = ['下层：滤材', '中层：滤材', '上层：过滤棉'];
  d.openLo.forEach((y0, i) => sh.text(X(d.zoneX0 + d.zoneW * 0.36), Y(y0 + d.Oh[i] / 2) + 14, names[i], 'lb'));
  // pipes
  const ro = d.pipeOd / 2;
  sh.rect(X(d.riser.x - ro), Y(d.bar.y), d.pipeOd * s, (d.bar.y + below - 24) * s, 'pipe', 'var(--d-fill)');
  sh.rect(X(d.riser.x), Y(d.bar.y + ro), (d.bar.x1 - d.riser.x) * s, d.pipeOd * s, 'pipe', 'var(--d-fill)');
  d.rain.xs.forEach((x) => sh.line(X(x), Y(d.bar.y - ro), X(x), Y(d.z6 - d.g), 'flowline'));
  sh.line(X(d.t), Y(-24), X(d.L - d.t), Y(-24), 'dash');
  sh.text(X(d.riser.x + ro + 10), Y(-24) - 12, '缸内水面（示意）', 'lb', 'start');
  // path
  const mid = d.zoneX0 + d.zoneW * 0.72, yr = d.openLo[0] + d.g + d.legH + d.tt / 2;
  const P = (x, y) => `${r(X(x))} ${r(Y(y))}`;
  sh.path(`M${P(d.riser.x, -70)} L${P(d.riser.x, d.bar.y)}`, 'flow');
  sh.path(`M${P(d.riser.x, d.bar.y)} L${P(d.bar.x1 - 14, d.bar.y)}`, 'flow');
  sh.path(`M${P(mid, d.z6 - 2)} L${P(mid, yr + 10)}`, 'flow');
  sh.path(`M${P(mid, yr)} L${P(d.outlet.x - 12, yr)}`, 'flow');
  sh.path(`M${P(d.outlet.x, yr)} L${P(d.outlet.x, -62)}`, 'flow');
  const steps = [[d.riser.x, -84, '1'], [d.bar.x1 - 4, d.bar.y + 20, '2'], [mid + 24, (d.z6 + d.z5) / 2, '3'], [d.outlet.x + 24, yr + 14, '4'], [d.outlet.x + 24, -40, '5']];
  const legend = ['1  水泵出水经底板立管孔进入', '2  立管上升，弯头接入雨淋管', '3  雨淋均布，自上而下滴流三层', '4  底板汇流，经腿口进右水槽', '5  出水孔落回鱼缸'];
  steps.forEach(([x, y, n]) => { sh.circle(X(x), Y(y), 11, 'bal'); sh.text(X(x), Y(y) + 4, n, 'lb'); });
  legend.forEach((t, i) => sh.text(X(d.L) + 44, Y(d.H) + 20 + i * 26, t, 'lg', 'start'));
  sh.dimH(X(0), X(d.L), yTop - 28, fmt(d.L), yTop);
  sh.dimV(X(0) - 38, Y(0), Y(d.H), fmt(d.H), X(0));
  return sh.svg('水路示意');
}

// ---- Rain bar: the developed drilling layout ------------------------------------------------
export function rainBar(D, opt = {}) {
  const d = D.dims, b = d.bar, circ = Math.PI * d.pipeOd, off = circ * 0.55 / (Math.PI * 2), uc = circ / 2;
  const s = Math.min((opt.maxW || 760) / d.barLen, (opt.maxH || 300) / circ, 5);
  const padL = 96, padR = 170, padT = 56, padB = 100;
  const sh = new SheetTs(Math.ceil(d.barLen * s + padL + padR), Math.ceil(circ * s + padT + padB));
  sh.s = s;
  const X = (u) => padL + u * s, Y = (v) => padT + (circ - v) * s;
  const xL = X(0), xR = X(d.barLen), yB = Y(0), yT = Y(circ);
  sh.rect(xL, yT, d.barLen * s, circ * s, 'ol', 'var(--d-fill)');
  sh.line(xL - 12, Y(uc), xR + 12, Y(uc), 'dash');
  const xs = d.rain.xs.map((x) => r(x - b.x0)), last = xs[xs.length - 1];
  xs.forEach((u) => [uc - off, uc + off].forEach((v) => sh.circle(X(u), Y(v), d.rain.holeD / 2 * s, 'hl')));
  sh.dimH(xL, xR, yB + 34, fmt(d.barLen), yB);
  sh.chainH([0, xs[0]].map(X), yB + 66, yB);
  sh.dimH(X(xs[0]), X(last), yB + 66, xs.length + ' × ' + fmt(r(d.rain.pitch)), yB);
  sh.dimH(X(last), xR, yB + 66, fmt(r(d.barLen - last)), yB);
  sh.chainV([0, uc - off].map(Y), xL - 38, xL);
  sh.dimV(xL - 38, Y(uc - off), Y(uc + off), fmt(r(2 * off)), xL);
  sh.chainV([uc + off, circ].map(Y), xL - 38, xL);
  sh.leader(X(xs[(xs.length - 1) >> 1]), Y(uc - off), X(xs[(xs.length - 1) >> 1]), yT - 12, d.rain.n + ' × Ø' + fmt(d.rain.holeD));
  sh.text(xL, yT - 12, '左端插弯头', 'lb', 'start');
  sh.text(xR, yT - 12, '右端加管堵', 'lb', 'end');
  sh.text(xR + 16, Y(uc) + 4, '中心线 = 管的最低点', 'lb', 'start');
  return sh.svg('雨淋管展开图');
}
