// Assembly drawings from the model: front elevation, side section, plan section,
// axonometric exploded view, the flow schematic, the rain bar drilling layout and the
// surface skimmer branch. Sections are true cuts: each polygon is the solid material of
// a part where the cutting plane passes through it.

import { Sheet, r, cutV, cutU } from './draw.js';
import { fmt, explodeOffset } from './model.js';

const wp = (q, u, v, n, fr) => { const f = fr || q.fr; return [0, 1, 2].map((i) => f.origin[i] + u * f.U[i] + v * f.V[i] + n * f.N[i]); };
const poly = (pts, X, Y) => pts.map((p, i) => `${i ? 'L' : 'M'}${r(X(p))} ${r(Y(p))}`).join(' ') + 'Z';
function SheetTs(w, h) { return new Sheet(w, h, 14); }
const STACK = (d) => [d.t, d.Oh[0], d.t, d.Oh[1], d.t, d.Oh[2], d.Rz, d.t];
const part = (D, id) => D.parts.find((q) => q.id === id);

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
  sh.s = s;
  const X = (z) => padL + z * s, Y = (y) => padT + (d.H - y) * s;
  const xL = X(0), xR = X(d.W), yB = Y(0), yT = Y(d.H);

  D.parts.forEach((q) => {
    const b = box(q);
    if (!(xc > b.lo[0] + 1e-6 && xc < b.hi[0] - 1e-6)) return;
    const u = (xc - q.fr.origin[0]) / q.fr.U[0];
    cutV(q, u).forEach(([v0, v1]) => sh.path(poly([wp(q, u, v0, 0), wp(q, u, v1, 0), wp(q, u, v1, q.th), wp(q, u, v0, q.th)], (w) => X(w[2]), (w) => Y(w[1])), q.loose ? 'loose' : 'cut'));
  });
  // visible behind the cut: each tray's right side wall with its legs
  D.parts.filter((q) => q.id === 'B03' && q.side === 'R').forEach((q) => {
    sh.path(poly(q.outline.map((p) => wp(q, p[0], p[1], 0)), (w) => X(w[2]), (w) => Y(w[1])), 'hl');
  });
  // and the right divider: its tab with the bearing hole, its drain notch at the bottom
  const rd = part(D, 'A08');
  sh.path(poly(rd.outline.map((p) => wp(rd, p[0], p[1], 0)), (w) => X(w[2]), (w) => Y(w[1])), 'hl');
  rd.holes.forEach((h) => sh.circle(X(h.x + d.t), Y(h.y + d.t), h.d / 2 * s, 'hl'));
  // rain bars in cross section
  d.bar.zs.forEach((z) => sh.circle(X(z), Y(d.bar.y), d.pipeOd / 2 * s, 'pipe', 'var(--d-fill)'));

  sh.dimH(xL, xR, yB + 34, fmt(d.W), yB);
  sh.dimV(xL - 38, yB, yT, fmt(d.H), xL);
  let y = 0;
  STACK(d).forEach((h) => { sh.dimV(xR + 206, Y(y), Y(y + h), fmt(h), xR); y += h; });

  const lab = (z, yy, tx, ty, t, anchor = 'start') => sh.leader(X(z), Y(yy), tx, ty, t, anchor);
  lab(d.W - d.t / 2, d.z7 + d.t / 2, xR + 24, yT + 6, '顶盖（活动件）');
  lab(d.bar.zs[d.bar.zs.length - 1], d.bar.y, xR + 24, yT + 28, `雨淋管 ${d.nBars} 根，Ø${fmt(d.pipeOd)}`);
  lab(d.bar.zs[d.bar.zs.length - 1], d.bar.y, xR + 24, yT + 50, '右端由耳孔托住');
  lab(d.W - d.Dd / 2, d.shelfTop[1] - d.t / 2, xR + 24, yT + 84, '滑道框：托住支腿，中间敞开');
  lab(d.W - d.tt / 2, d.openLo[1] + d.Oh[1] / 2, xR + 24, yT + 118, '抽屉前面板');
  lab(d.t / 2, d.H * 0.55, xL - 10, yT + 20, '后板', 'end');
  lab(d.W - d.Dd + d.tt / 2, d.openLo[1] + d.g + d.legH + d.Hd[1] - d.airGap, xL - 10, yT + 44, '透气缝', 'end');
  if (d.chamber) lab(d.bar.zs[0] - d.pipeOd, d.chamber.y0 + d.chamber.hgt / 2, xR + 24, yT - 12, `分水盒：一根立管进，${d.nBars} 根雨淋管出`);
  lab(d.Li / 2, d.t / 2, X(d.Li / 2) + 20, yB + 46, '底板');
  const tray0 = D.parts.find((q) => q.id === 'B03' && q.side === 'R');
  const zLeg = wp(tray0, d.legLen / 2, 0, 0)[2];
  lab(zLeg, d.openLo[0] + d.g + d.legH / 2, xL - 10, yB + 26, '支腿', 'end');
  lab(d.W - d.Dd + 40, d.openLo[0] + d.g + d.legH + d.tt / 2, xL - 10, yB + 50, '抽屉底板', 'end');
  lab(d.drainNotch.x + d.t + d.drainNotch.w / 2, d.t + d.drainNotch.h, xR + 24, yB + 22, '通水缺口');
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
  // above and below the cut: rain bars, riser holes, the down pipe hole
  d.bar.zs.forEach((z) => sh.rect(X(d.bar.x0), Y(z - d.pipeOd / 2), (d.bar.x1 - d.bar.x0) * s, d.pipeOd * s, 'dash'));
  sh.circle(X(d.riser.x), Y(d.riser.z), d.riserHole / 2 * s, 'dash');
  if (d.chamber) sh.rect(X(d.chamber.x0), Y(d.chamber.z0), d.chamber.len * s, d.chamber.wid * s, 'dash');
  sh.circle(X(d.outlet.x), Y(d.outlet.z), d.outlet.d / 2 * s, 'dash');

  sh.dimH(xL, xR, yB + 34, fmt(d.L), yB);
  sh.chainH([0, d.zoneX0, d.zoneX1, d.L].map(X), yB + 66, yB);
  sh.chainH([0, d.riser.x].map(X), yB + 98, yB);
  sh.dimH(X(d.outlet.x), xR, yB + 98, fmt(r(d.L - d.outlet.x)), yB);
  sh.chainV([0, ...d.bar.zs, d.W].map(Y), xL - 38, xL);
  sh.chainV([d.t, d.t + d.cw].map(Y), xL - 70, xL);
  sh.dimV(xR + 38, Y(d.outlet.z - d.outlet.d / 2), Y(d.outlet.z + d.outlet.d / 2), 'Ø' + fmt(d.outlet.d), xR);

  const lab = (x, z, tx, ty, t, anchor = 'start') => sh.leader(X(x), Y(z), tx, ty, t, anchor);
  lab(d.L * 0.58, d.t / 2, X(d.L * 0.58) + 34, yT - 10, '后板（靠墙一侧）');
  lab(d.bar.x1 - 36, d.bar.zs[d.bar.zs.length - 1], X(300), yT - 30, `雨淋管 ${d.nBars} 根（在剖切面上方）`, 'end');
  lab(d.L - d.t - d.cw - d.t / 2, d.t + 4, X(d.L - d.t - d.cw) + 12, yT - 30, '右立板');
  lab(d.t + d.cw / 2, d.t + 22, X(d.t + d.cw / 2) + 34, yT - 10, d.chamber ? '分水盒在左管槽上方，一转二' : '左管槽，内走立管');
  lab(d.L - d.t - d.cw / 2, d.t + 22, X(d.L - d.t - d.cw / 2) + 30, yT - 10, '右水槽，出水');
  lab(d.riser.x, d.riser.z, xL - 92, Y(d.riser.z) + 40, '立管孔（底板）', 'end');
  lab(d.outlet.x, d.outlet.z - d.outlet.d / 2, xR + 96, Y(d.outlet.z) - 8, '下水管孔（底板）');
  lab(d.L * 0.7, d.W - d.t / 2, xR + 96, Y(d.W - d.t / 2) + 18, '前板');
  lab(d.zoneX0 + d.zoneW / 2, d.W * 0.76, X(d.zoneX0 + d.zoneW / 2), Y(d.W * 0.76), '抽屉区（俯视为上层抽屉）');
  return sh.svg('俯视剖面');
}

// ---- Front elevation, drawers closed --------------------------------------------------------
export function frontElevation(D, opt = {}) {
  const d = D.dims;
  const s = Math.min((opt.maxW || 660) / d.L, (opt.maxH || 420) / d.H, 4);
  const padL = 70, padR = 210, padT = 70, padB = 118;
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
  // hidden: rain bars, risers, the cable notch in the rear wall, the down pipe below the floor
  sh.rect(X(d.bar.x0), Y(d.bar.y + d.pipeOd / 2), (d.bar.x1 - d.bar.x0) * s, d.pipeOd * s, 'dash');
  sh.rect(X(d.riser.x - d.pipeOd / 2), Y(d.bar.y), d.pipeOd * s, d.bar.y * s, 'dash');
  if (d.chamber) sh.rect(X(d.chamber.x0), Y(d.chamber.y0 + d.chamber.hgt), d.chamber.len * s, d.chamber.hgt * s, 'dash');
  sh.rect(X(d.cableNotch.x), Y(d.cableNotch.h), d.cableNotch.w * s, d.cableNotch.h * s, 'dash');
  sh.rect(X(d.outlet.x - d.down.od / 2), Y(0), d.down.od * s, (d.down.od) * s, 'dash');

  sh.dimH(xL, xR, yB + 34, fmt(d.L), yB);
  sh.chainH([0, d.zoneX0, d.zoneX1, d.L].map(X), yB + 66, yB);
  sh.dimV(xL - 38, yB, yT, fmt(d.H), xL);
  let y = 0;
  STACK(d).forEach((h) => { sh.dimV(xR + 38, Y(y), Y(y + h), fmt(h), xR); y += h; });
  sh.leader(X(d.riser.x), Y(d.openLo[0] + 14), X(d.riser.x) + 40, yT - 12, '立管（内藏）');
  if (d.chamber) sh.leader(X(d.chamber.x1 - 8), Y(d.chamber.y0 + d.chamber.hgt), X(d.chamber.x1) + 10, yT - 34, '分水盒，一转二（内藏）');
  sh.leader(X(d.bar.x1 - 150), Y(d.bar.y), X(d.bar.x1 - 150), yT - 12, `雨淋管 ${d.nBars} 根（内藏）`);
  sh.text(xR + 34, yB + 24, '虚线为内部构件', 'lb', 'start');
  if (d.overflow) sh.leader(X(d.overflow.x + d.overflow.w / 2), Y(d.overflow.y + d.overflow.h), X(d.overflow.x) + 60, yT - 34, '应急溢流口');
  sh.leader(X(d.cableNotch.x + d.cableNotch.w), Y(d.cableNotch.h / 2), X(d.cableNotch.x) + 150, yB + 44, '后板走线缺口');
  return sh.svg('正视图');
}

// ---- Axonometric exploded view ---------------------------------------------------------------
const AX = (p) => [(p[0] - p[2]) / Math.SQRT2, -(-p[0] + 2 * p[1] - p[2]) / Math.sqrt(6)];

export function exploded(D, opt = {}) {
  const d = D.dims, lift = 110;
  const items = D.parts.map((q) => ({ q, b: box(q, 1), pipe: false }));
  const ro = d.pipeOd / 2, dn = d.down;
  const boxOf = (id, lo, hi) => ({ q: { id, name: id, th: 0 }, pipe: true, b: { lo, hi } });
  d.bar.zs.forEach((z) => {
    items.push(boxOf('P01', d.chamber ? [d.riser.x - ro, -20, d.riser.z - ro] : [d.riser.x - ro, -20, z - ro], d.chamber ? [d.riser.x + ro, d.chamber.y0 + 70, d.riser.z + ro] : [d.riser.x + ro, d.bar.y + lift - d.rb, z + ro]));
    items.push(boxOf('P02', [d.bar.x0, d.bar.y + lift - ro, z - ro], [d.bar.x1, d.bar.y + lift + ro, z + ro]));
  });
  items.push(boxOf('P03', [dn.x - dn.od / 2, dn.yRun - dn.od / 2, dn.z - dn.od / 2], [dn.x + dn.od / 2, -d.rb, dn.z + dn.od / 2]));
  items.push(boxOf('P03', [dn.x - d.rb - dn.run, dn.yRun - dn.od / 2, dn.z - dn.od / 2], [dn.x - d.rb, dn.yRun + dn.od / 2, dn.z + dn.od / 2]));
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
    if (it.q.outline) face(it.q.outline.map((p) => wp(it.q, p[0], p[1], it.q.th)), 'var(--d-face-1)');
    else face([c(0, 1, 0), c(1, 1, 0), c(1, 1, 1), c(0, 1, 1)], 'var(--d-face-2)');
    face([c(0, 0, 1), c(1, 0, 1), c(1, 1, 1), c(0, 1, 1)], it.pipe ? 'var(--d-face-3)' : 'var(--d-face-2)');
    face([c(1, 0, 0), c(1, 1, 0), c(1, 1, 1), c(1, 0, 1)], 'var(--d-face-3)');
    if (it.q.id === 'A02') it.q.holes.filter((h) => h.k === 'r').forEach((h) => face([wp(it.q, h.x, h.y, it.q.th), wp(it.q, h.x + h.w, h.y, it.q.th), wp(it.q, h.x + h.w, h.y + h.h, it.q.th), wp(it.q, h.x, h.y + h.h, it.q.th)], 'var(--d-face-3)'));
  });
  // balloons: one per part id, on the first instance
  const seen = new Set();
  items.forEach((it) => {
    const key = it.q.sub === 'chamber' ? '分水盒' : it.q.id;
    if (seen.has(key)) return; seen.add(key);
    const { lo, hi } = it.b;
    const p = P([(lo[0] + hi[0]) / 2, hi[1], (lo[2] + hi[2]) / 2]);
    sh.circle(p[0], p[1] - 16, key.length > 3 ? 20 : 13, 'bal');
    sh.text(p[0], p[1] - 11, key, 'lb');
  });
  return sh.svg('爆炸图');
}

// ---- Flow schematic: the box in front section, broken off, then the tank bottom at the same scale ----
export function flowSchematic(D, opt = {}) {
  const d = D.dims, T = D.p, below = 110, insetH = 180;
  const s = Math.min((opt.maxW || 640) / d.L, (opt.maxH || 430) / (d.H + below), 3.5);
  const padL = 60, padR = 280, padT = 76, padB = insetH + 30;
  const sh = new SheetTs(Math.ceil(d.L * s + padL + padR), Math.ceil((d.H + below) * s + padT + padB));
  sh.s = s;
  const yTop = 44;
  const X = (x) => padL + x * s, Y = (y) => padT + (d.H - y) * s;
  const yCut = Y(-below);
  sh.rect(X(0), Y(d.H), d.L * s, d.H * s, 'ol', 'var(--d-fill)');
  sh.rect(X(d.zoneX0), Y(d.z6), d.zoneW * s, (d.z6 - d.t) * s, 'hl');
  d.openLo.forEach((y0, i) => sh.rect(X(d.zoneX0 + d.g), Y(y0 + d.Oh[i] - d.g), (d.zoneW - 2 * d.g) * s, (d.Oh[i] - 2 * d.g) * s, 'loose'));
  d.shelfTop.forEach((yt) => sh.line(X(d.zoneX0), Y(yt), X(d.zoneX1), Y(yt), 'ol'));
  const names = ['下层：滤材', '中层：滤材', '上层：过滤棉'];
  d.openLo.forEach((y0, i) => sh.text(X(d.zoneX0 + d.zoneW * 0.34), Y(y0 + d.Oh[i] / 2) + 14, names[i], 'lb'));
  // the dividers as seen from the front: the left one closed, the right one open at the bottom
  sh.rect(X(d.divL0), Y(d.z6), d.t * s, (d.z6 - d.t) * s, 'cut');
  sh.rect(X(d.zoneX1), Y(d.z6), d.t * s, (d.z6 - d.t - d.drainNotch.h) * s, 'cut');
  // pipes, from the fittings down to where the view breaks
  const ro = d.pipeOd / 2, dn = d.down;
  sh.rect(X(d.riser.x - ro), Y(d.bar.y - d.rb), d.pipeOd * s, (d.bar.y - d.rb + below) * s, 'pipe', 'var(--d-fill)');
  if (d.chamber) sh.rect(X(d.chamber.x0), Y(d.chamber.y0 + d.chamber.hgt), d.chamber.len * s, d.chamber.hgt * s, 'pipe', 'var(--d-fill)');
  sh.rect(X(d.riser.x), Y(d.bar.y + ro), (d.bar.x1 - d.riser.x) * s, d.pipeOd * s, 'pipe', 'var(--d-fill)');
  d.rain.xs.forEach((x) => sh.line(X(x), Y(d.bar.y - ro), X(x), Y(d.z6 - d.g), 'flowline'));
  sh.rect(X(dn.x - dn.od / 2), Y(2), dn.od * s, (2 + below) * s, 'pipe', 'var(--d-fill)');
  const surf = -(T.tankH - T.tankWater);
  sh.line(X(d.t), Y(surf), X(d.L - d.t), Y(surf), 'dash');
  sh.text(X(d.riser.x + ro + 12), Y(surf) - 8, '缸内水面（示意）', 'lb', 'start');
  const brk = (x, w) => sh.path(`M${r(X(x) - w * s - 6)} ${r(yCut)}L${r(X(x) - w * s / 2)} ${r(yCut - 6)}L${r(X(x) + w * s / 2)} ${r(yCut + 6)}L${r(X(x) + w * s + 6)} ${r(yCut)}`, 'hl');
  brk(d.riser.x, ro + 3); brk(dn.x, dn.od / 2 + 3);
  // the tank bottom, same scale: pump, down pipe, elbow, run and nozzle
  const pumpTop = -T.tankH + 70, yb = yCut + 46, base = dn.yRun + dn.od / 2 + 26;
  const I = (y) => yb + (base - y) * s;
  sh.text(X(0), yb - 12, '缸底详图，比例同上', 'lb', 'start');
  sh.line(X(0), I(-T.tankH), X(d.L), I(-T.tankH), 'ol');
  sh.rect(X(d.riser.x - 10), I(pumpTop), 56 * s, 60 * s, 'pipe', 'var(--d-fill)');
  sh.text(X(d.riser.x + 18), I(pumpTop - 30) + 4, '水泵', 'lb');
  sh.rect(X(d.riser.x - ro), yb, d.pipeOd * s, I(pumpTop) - yb, 'pipe', 'var(--d-fill)');
  sh.rect(X(dn.x - dn.od / 2), yb, dn.od * s, I(dn.yRun) - yb, 'pipe', 'var(--d-fill)');
  sh.rect(X(dn.x - d.rb - dn.run), I(dn.yRun + dn.od / 2), (dn.run + d.rb) * s, dn.od * s, 'pipe', 'var(--d-fill)');
  const nz = X(dn.x - d.rb - dn.run);
  sh.rect(nz - 10, I(dn.yRun + dn.nozzleId / 2), 10, dn.nozzleId * s, 'hl');
  sh.leader(nz - 5, I(dn.yRun - dn.od / 2), nz - 4, I(-T.tankH) + 26, `喷口 Ø${fmt(dn.nozzleId)}，离缸底 ${fmt(dn.yRun - dn.od / 2 + T.tankH)} mm`, 'end');
  // the path
  const mid = d.zoneX0 + d.zoneW * 0.74, yr = d.t + d.legH / 2;
  const P = (x, y) => `${r(X(x))} ${r(Y(y))}`, PI = (x, y) => `${r(X(x))} ${r(I(y))}`;
  sh.path(`M${P(d.riser.x, -20)} L${P(d.riser.x, d.bar.y - d.rb - 6)}`, 'flow');
  sh.path(`M${P(d.bar.x0, d.bar.y)} L${P(d.bar.x1 - 14, d.bar.y)}`, 'flow');
  sh.path(`M${P(mid, d.z6 - 2)} L${P(mid, yr + 10)}`, 'flow');
  sh.path(`M${P(mid, yr)} L${P(d.outlet.x - dn.od / 2 - 2, yr)}`, 'flow');
  sh.path(`M${PI(dn.x, yb - 40 / s)} L${PI(dn.x, dn.yRun + 16)}`, 'flow');
  sh.path(`M${PI(dn.x - d.rb, dn.yRun)} L${PI(dn.x - d.rb - dn.run - 26, dn.yRun)}`, 'flow');
  const steps = [[d.riser.x, -96, '1'], [d.bar.x1 - 4, d.bar.y + 22, '2'], [mid + 24, (d.z6 + d.z5) / 2, '3'], [d.zoneX1 + d.t + 22, yr + 16, '4'], [d.outlet.x + 24, -60, '5']];
  const stepsInset = [[dn.x - d.rb - dn.run - 46, dn.yRun + 22, '6']];
  const legend = ['1  水泵出水，经底板立管孔上升', '2  分水盒一转二，接入前后两根雨淋管', '3  雨淋孔自上而下滴流三层', '4  底板汇流，经右立板下沿的通水缺口进右水槽', '5  下水管下到缸底附近', '6  喷口贴底，吹向水泵一侧'];
  steps.forEach(([x, y, n]) => { sh.circle(X(x), Y(y), 11, 'bal'); sh.text(X(x), Y(y) + 4, n, 'lb'); });
  stepsInset.forEach(([x, y, n]) => { sh.circle(X(x), I(y), 11, 'bal'); sh.text(X(x), I(y) + 4, n, 'lb'); });
  legend.forEach((t, i) => sh.text(X(d.L) + 44, Y(d.H) + 20 + i * 26, t, 'lg', 'start'));
  sh.dimH(X(0), X(d.L), yTop - 28, fmt(d.L), yTop);
  sh.dimV(X(0) - 38, Y(0), Y(d.H), fmt(d.H), X(0));
  return sh.svg('水路示意');
}

// ---- Rain bar: the developed drilling layout, one of the identical bars -------------------------
export function rainBar(D, opt = {}) {
  const d = D.dims, b = d.bar, circ = Math.PI * d.pipeOd;
  const s = Math.min((opt.maxW || 760) / d.barLen, (opt.maxH || 300) / circ, 5);
  const padL = 96, padR = 170, padT = 56, padB = 100;
  const sh = new SheetTs(Math.ceil(d.barLen * s + padL + padR), Math.ceil(circ * s + padT + padB));
  sh.s = s;
  const X = (u) => padL + u * s, Y = (v) => padT + (circ - v) * s;
  const xL = X(0), xR = X(d.barLen), yB = Y(0), yT = Y(circ), uc = circ / 2;
  sh.rect(xL, yT, d.barLen * s, circ * s, 'ol', 'var(--d-fill)');
  sh.line(xL - 12, Y(uc), xR + 12, Y(uc), 'dash');
  const first = d.rain.firstX - b.x0, last = d.rain.lastX - b.x0;
  d.rain.xs.forEach((x) => sh.circle(X(x - b.x0), Y(uc), d.rain.holeD / 2 * s, 'hl'));
  sh.dimH(xL, xR, yB + 34, fmt(d.barLen), yB);
  sh.chainH([0, first].map(X), yB + 66, yB);
  sh.dimH(X(first), X(last), yB + 66, d.rain.perBar + ' × ' + fmt(r(d.rain.pitch)), yB);
  sh.dimH(X(last), xR, yB + 66, fmt(r(d.barLen - last)), yB);
  sh.chainV([0, uc].map(Y), xL - 38, xL);
  sh.leader(X(first), Y(uc), X(first) + 16, yT - 12, d.rain.perBar + ' × Ø' + fmt(d.rain.holeD), 'start');
  sh.text(xL, yT - 12, '左端插弯头', 'lb', 'start');
  sh.text(xR, yT - 12, '右端加管堵', 'lb', 'end');
  sh.text(xR + 16, Y(uc) + 4, '中心线 = 管的最低点，孔口朝下', 'lb', 'start');
  sh.text(xL, yB + 96, `共 ${d.nBars} 根，每根 ${d.rain.perBar} 个孔。孔在中心线上，单排。`, 'lb', 'start');
  return sh.svg('雨淋管展开图');
}

// ---- Surface skimmer branch on the pump intake, seen from the side -----------------------------
export function skimmerSchematic(D, opt = {}) {
  const T = D.p, d = D.dims, top = 40;
  const s = Math.min((opt.maxW || 330) / T.tankD, (opt.maxH || 470) / (T.tankH + top), 1.1);
  const padL = 70, padR = 300, padT = 20, padB = 50;
  const sh = new SheetTs(Math.ceil(T.tankD * s + padL + padR), Math.ceil((T.tankH + top) * s + padT + padB));
  sh.s = s;
  const X = (z) => padL + z * s, Y = (y) => padT + top * s - y * s;
  const wz = d.outlet.z, surf = T.tankWater - T.tankH, bottom = -T.tankH, pz = wz + 64, py = bottom + 50;
  const rect = (x0, y0, x1, y1, cls = 'pipe', fill = 'var(--d-fill)') => sh.rect(Math.min(X(x0), X(x1)), Math.min(Y(y0), Y(y1)), Math.abs(X(x1) - X(x0)), Math.abs(Y(y1) - Y(y0)), cls, fill);
  sh.rect(X(0), Y(0), T.tankD * s, T.tankH * s, 'ol');
  sh.line(X(0), Y(surf), X(T.tankD), Y(surf), 'dash');
  rect(wz - 30, bottom + 10, wz + 32, bottom + 68);                 // pump
  rect(wz + 32, py - 3.5, pz + 3.5, py + 3.5);                      // stub to the tee
  rect(pz - 3.5, py - 3.5, pz + 3.5, surf + 2);                     // surface intake pipe
  rect(pz - 17, surf + 2, pz + 17, surf + 15);                      // float head
  rect(pz - 5, py - 7, pz + 5, py + 7, 'hl', 'none');               // tee body
  rect(pz + 3.5, py - 3.5, pz + 20, py + 3.5);
  rect(pz + 20, py - 6, pz + 30, py + 6, 'hl', 'none');             // valve
  rect(pz + 30, py - 3.5, pz + 74, py + 3.5);
  sh.circle(X(pz + 84), Y(py), 11, 'hl');                           // strainer
  const balloon = (z, y, n, dx = 0, dy = 0) => { sh.circle(X(z) + dx, Y(y) + dy, 11, 'bal'); sh.text(X(z) + dx, Y(y) + dy + 4, n, 'lb'); };
  balloon(wz + 32, bottom + 68, '1', 22, -14);
  balloon(pz, py, '2', 22, 14);
  balloon(pz + 25, py, '3', 0, 22);
  balloon(pz + 84, py, '4', 0, -24);
  balloon(pz, (surf + py) / 2, '5', 24, 0);
  balloon(pz, surf + 8, '6', 30, -4);
  const legend = ['1  水泵', '2  三通', '3  调节阀：调下进水的水量', '4  下进水口，带进水网', '5  伸缩立管：调高度', '6  浮式除油膜头：贴水面吸油膜'];
  legend.forEach((t, i) => sh.text(X(T.tankD) + 40, Y(0) + i * 30, t, 'lg', 'start'));
  sh.text(X(T.tankD) + 40, Y(0) + 200, `水面低于缸口 ${fmt(T.tankH - T.tankWater)} mm。`, 'lg', 'start');
  sh.text(X(T.tankD) + 40, Y(0) + 230, '关小调节阀，水改从水面进；', 'lg', 'start');
  sh.text(X(T.tankD) + 40, Y(0) + 260, '油膜被吸走。全部关死则只吸水面。', 'lg', 'start');
  sh.dimV(X(0) - 24, Y(0), Y(surf), fmt(T.tankH - T.tankWater), X(0));
  return sh.svg('除油膜分支示意');
}
