// Assembly drawings from the model: front elevation, side section, plan section,
// axonometric exploded view, the flow schematic, the rain bar drilling layout and the
// surface skimmer branch. Sections are true cuts: each polygon is the solid material of
// a part where the cutting plane passes through it.

import { Sheet, r, cutV, cutU } from './draw.js';
import { fmt, explodeOffset, uniqueParts, pid } from './model.js';

const wp = (q, u, v, n, fr) => { const f = fr || q.fr; return [0, 1, 2].map((i) => f.origin[i] + u * f.U[i] + v * f.V[i] + n * f.N[i]); };
const poly = (pts, X, Y) => pts.map((p, i) => `${i ? 'L' : 'M'}${r(X(p))} ${r(Y(p))}`).join(' ') + 'Z';
function SheetTs(w, h) { return new Sheet(w, h, 14); }
const STACK = (d) => [d.t + d.sill, d.Oh[0], d.t, d.Oh[1], d.t, d.Oh[2], d.Rz, d.t];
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
  const padL = 196, padR = 330, padT = 30, padB = 92;
  const sh = new SheetTs(Math.ceil(d.W * s + padL + padR), Math.ceil(d.H * s + padT + padB));
  sh.s = s;
  const X = (z) => padL + z * s, Y = (y) => padT + (d.H - y) * s;
  const xL = X(0), xR = X(d.W), yB = Y(0), yT = Y(d.H);

  // The lower compartment stays flooded at the normal standpipe level; the lift-out basket
  // holds biological media without occupying the separate right-hand drain channel.
  sh.rect(X(d.t), Y(d.t + D.checks.outletLevel), (d.W - 2 * d.t) * s, D.checks.outletLevel * s, 'water');
  const basketZ0 = (d.W - d.sumpBasketD) / 2;
  sh.rect(X(basketZ0), Y(d.t + D.p.sumpMediaDepth), d.sumpBasketD * s, D.p.sumpMediaDepth * s, 'basket');
  for (let k = 1; k < 6; k++) sh.line(X(basketZ0 + d.sumpBasketD * k / 6), Y(d.t), X(basketZ0 + d.sumpBasketD * k / 6), Y(d.t + D.p.sumpMediaDepth), 'dash');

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
  // The main return standpipe sets the running level; two higher independent stubs are the backup.
  sh.rect(X(d.W / 2 - d.outletD / 2), Y(d.t + d.outletStandH), d.outletD * s, d.outletStandH * s, 'pipe', 'var(--d-fill)');
  d.stands.forEach((z) => sh.rect(X(z - d.outletD / 2), Y(d.t + d.standH), d.outletD * s, d.standH * s, 'hl'));
  sh.line(X(d.t), Y(d.t + D.checks.outletLevel), X(d.W - d.t), Y(d.t + D.checks.outletLevel), 'dash');
  // rain bars in cross section
  d.bar.zs.forEach((z) => sh.circle(X(z), Y(d.bar.y), d.pipeOd / 2 * s, 'pipe', 'var(--d-fill)'));

  sh.dimH(xL, xR, yB + 34, fmt(d.W), yB);
  // the stack of thicknesses and openings hangs on the left of the view, the overall height outside it:
  // the right side stays free for the numbered notes
  let y = 0;
  const ys = [0];
  STACK(d).forEach((h) => { y += h; ys.push(y); });
  sh.chainV(ys.map((v) => Y(v)), xL - 112, xL);
  sh.dimV(xL - 160, yB, yT, fmt(d.H), xL - 112);

  // notes: a numbered balloon on the part, the text in a column beside the view
  const notes = [];
  const tag = (z, yy, text) => { notes.push(text); sh.circle(X(z), Y(yy), 11, 'bal'); sh.text(X(z), Y(yy) + 4, String(notes.length), 'lb'); };
  tag(d.W - d.t / 2, d.z7 + d.t / 2, '顶盖（活动件）');
  tag(d.bar.zs[d.bar.zs.length - 1], d.bar.y, `雨淋管 ${d.nBars} 根，Ø${fmt(d.pipeOd)}`);
  if (d.chamber) tag(d.bar.zs[0] - d.pipeOd, d.chamber.y0 + d.chamber.hgt / 2, '分水盒：一根立管进，两根雨淋管出');
  tag(d.W - d.tt / 2, d.rim[1] - d.gT / 2, '抠手缝：后面是挡水板围出的抠手位，不通滤材仓');
  tag(d.W - d.tt / 2, d.yFront[1] + d.Hd[1] / 2, '抽屉前面板，整板无孔');
  tag(d.W - d.Dd / 2, d.shelfTop[1] - d.t / 2, '滑道框 3 只：托住支腿，中间敞开');
  tag(d.W - d.Dd + d.tt / 2, d.ov[1], `后板溢流孔 Ø${d.ovD}：抽屉堵水时从这里翻进箱内`);
  tag(d.W - d.tt - d.recess - d.tt / 2, D.trays[1].yBot + d.tt + (d.rim[1] - D.trays[1].yBot - d.tt) * 0.62, '挡水板：上沿与侧板齐平，水到不了抠手缝');
  tag(d.W - d.t / 2, (d.t + d.openLo[0]) / 2, `挡水沿 ${fmt(d.sill)}：保护底仓，不让水从前缝流出`);
  tag(d.W / 2, d.t + d.outletStandH / 2, `主回水立管口 ${fmt(d.outletStandH)} mm：设定底仓水位`);
  tag(d.stands[d.stands.length - 1], d.t + d.standH / 2, `应急管 2 根，管口 ${fmt(d.standH)} mm：主回水堵塞时回缸`);
  tag((d.W - d.sumpBasketD) / 2 + 18, d.t + D.p.sumpMediaDepth / 2, `可提生化网篮 ${fmt(D.p.sumpMediaDepth)} mm；下方湿仓便于吸除沉积物`);
  tag(d.drainNotch.x + d.t + d.drainNotch.w / 2, d.t + d.drainNotch.h, '通水缺口：底板的水进右水槽');
  notes.forEach((t, k) => sh.text(xR + 24, yT + 14 + k * 26, k + 1 + '  ' + t, 'lb', 'start'));
  const lab = (z, yy, tx, ty, t, anchor = 'start') => sh.leader(X(z), Y(yy), tx, ty, t, anchor);
  lab(d.t / 2, d.H * 0.6, xL - 12, yT - 10, '后板', 'end');
  lab(d.Li / 2, d.t / 2, X(d.Li / 2) + 20, yB + 46, '底板');
  const tray0 = D.parts.find((q) => q.id === 'B03' && q.side === 'R');
  const zLeg = wp(tray0, d.legLen / 2, 0, 0)[2];
  lab(zLeg, d.yLeg[0] + d.legH / 2, xL - 12, yB + 26, '支腿', 'end');
  lab(d.W - d.Dd + 40, d.yLeg[0] + d.legH + d.tt / 2, xL - 12, yB + 50, '抽屉底板', 'end');
  sh.text(xR + 24, yB - 40, `支腿高 ${fmt(d.legH)} mm：抽屉底板下面的间隙`, 'lb', 'start');
  sh.text(xR + 24, yB - 16, `底仓正常水深约 ${fmt(D.checks.outletLevel)} mm（虚线）`, 'lb', 'start');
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
  d.stands.forEach((z) => sh.circle(X(d.outlet.x), Y(z), d.outlet.d / 2 * s, 'dash'));

  sh.dimH(xL, xR, yB + 34, fmt(d.L), yB);
  sh.chainH([0, d.zoneX0, d.zoneX1, d.L].map(X), yB + 66, yB);
  sh.chainH([0, d.riser.x].map(X), yB + 98, yB);
  sh.dimH(X(d.outlet.x), xR, yB + 98, fmt(r(d.L - d.outlet.x)), yB);
  sh.chainV([0, ...d.bar.zs, d.W].map(Y), xL - 38, xL);
  sh.chainV([d.t, d.t + d.cw].map(Y), xL - 70, xL);
  sh.dimV(xR + 38, Y(d.outlet.z - d.outlet.d / 2), Y(d.outlet.z + d.outlet.d / 2), 'Ø' + fmt(d.outlet.d), xR);

  const lab = (x, z, tx, ty, t, anchor = 'start') => sh.leader(X(x), Y(z), tx, ty, t, anchor);
  lab(d.L * 0.74, d.t / 2, X(d.L * 0.74) + 34, yT - 10, '后板（靠墙一侧）');
  lab(d.bar.x1 - 36, d.bar.zs[d.bar.zs.length - 1], X(300), yT - 30, `雨淋管 ${d.nBars} 根（在剖切面上方）`, 'end');
  lab(d.L - d.t - d.cw - d.t / 2, d.t + 4, X(d.L - d.t - d.cw) + 12, yT - 30, '右立板');
  lab(d.t + d.cw / 2, d.t + 22, X(d.t + d.cw / 2) + 34, yT - 10, d.chamber ? '分水盒在左管槽上方，一转二' : '左管槽，内走立管');
  lab(d.L - d.t - d.cw / 2, d.t + 22, X(d.L - d.t - d.cw / 2) + 30, yT - 10, '右水槽，出水');
  lab(d.riser.x, d.riser.z, xL - 92, Y(d.riser.z) + 40, '立管孔（底板）', 'end');
  lab(d.outlet.x, d.outlet.z + d.outlet.d / 2, xR + 96, Y(d.outlet.z) - 8, '下水管孔和两个溢流孔');
  lab(d.L * 0.7, d.W - d.t / 2, xR + 96, Y(d.W - d.t / 2) + 18, '前板');
  lab(d.zoneX0 + d.zoneW / 2, d.W * 0.76, X(d.zoneX0 + d.zoneW / 2), Y(d.W * 0.76), '抽屉区（俯视为上层抽屉）');
  lab(d.L / 2, d.W - d.t / 2, X(d.L / 2) + 40, yB + 44, '前板（下层抽屉下方是挡水沿）');
  return sh.svg('俯视剖面');
}

// ---- Front elevation, drawers closed --------------------------------------------------------
export function frontElevation(D, opt = {}) {
  const d = D.dims;
  const s = Math.min((opt.maxW || 660) / d.L, (opt.maxH || 420) / d.H, 4);
  const padL = 70, padR = 210, padT = 92, padB = 118;
  const sh = new SheetTs(Math.ceil(d.L * s + padL + padR), Math.ceil(d.H * s + padT + padB));
  sh.s = s;
  const X = (x) => padL + x * s, Y = (y) => padT + (d.H - y) * s;
  const xL = X(0), xR = X(d.L), yB = Y(0), yT = Y(d.H);
  sh.rect(xL, yT, d.L * s, d.H * s, 'ol', 'var(--d-fill)');
  const names = ['下层：生化滤材', '中层：生化滤材', '上层：粗海绵/薄过滤棉'];
  d.openLo.forEach((y0, i) => {
    sh.rect(X(d.zoneX0), Y(y0 + d.Oh[i]), d.zoneW * s, d.Oh[i] * s, 'hl');
    sh.rect(X(d.zoneX0 + d.g), Y(y0 + d.Oh[i]), (d.zoneW - 2 * d.g) * s, d.gT * s, 'hl', 'var(--d-fill)');
    sh.rect(X(d.zoneX0 + d.g), Y(d.yFront[i] + d.Hd[i]), (d.zoneW - 2 * d.g) * s, d.Hd[i] * s, 'loose', 'var(--d-paper)');
    sh.text(X(d.zoneX0 + d.zoneW / 2), Y(d.yFront[i] + d.Hd[i] / 2) + 4, names[i], 'lb');
  });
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
  // the riser's leader runs up beside its hidden outline, so it crosses no other label
  sh.leader(X(d.riser.x + d.pipeOd / 2), Y(d.openLo[0] + 14), X(d.riser.x + d.pipeOd / 2) + 14, yT - 12, '立管（内藏）');
  if (d.chamber) sh.leader(X(d.chamber.x1 - 8), Y(d.chamber.y0 + d.chamber.hgt), X(d.chamber.x1) + 10, yT - 34, '分水盒，一转二（内藏）');
  sh.leader(X(d.bar.x1 - 150), Y(d.bar.y), X(d.bar.x1 - 150), yT - 12, `雨淋管 ${d.nBars} 根（内藏）`);
  sh.text(xR + 34, yB + 24, '虚线为内部构件', 'lb', 'start');
  sh.leader(X(d.cableNotch.x + d.cableNotch.w), Y(d.cableNotch.h / 2), X(d.cableNotch.x) + 150, yB + 44, '后板走线缺口');
  sh.leader(X(d.zoneX0 + d.zoneW * 0.4), Y(d.openLo[0]), X(d.zoneX0) + 110, Y(d.openLo[0]) + 30, `挡水沿 ${fmt(d.sill)}`, 'end');
  sh.leader(X(d.zoneX0 + d.zoneW * 0.22), Y(d.openLo[2] + d.gT / 2), X(d.zoneX0 + d.zoneW * 0.08), yT - 56, '抠手缝，每层一条，后面有挡水板');
  return sh.svg('正视图');
}

// ---- One drawer taken apart. The two upper drawers are one drawing (ids ending in b); the bottom
// drawer goes together the same way with taller walls (ids ending in a). Seen from the front right
// corner, above; every sheet has moved a little along the direction it is fitted in.
const AX = (p) => [(p[0] - p[2]) / Math.SQRT2, (p[0] - 2 * p[1] + p[2]) / Math.sqrt(6)];

export function drawerExploded(D, opt = {}) {
  const layer = opt.layer == null ? D.trays.length - 1 : opt.layer;
  const uq = uniqueParts(D.parts);
  const move = { B01: [0, 0, 210], B05: [0, 0, 100], B04: [0, 0, -45], B02: [0, -45, 0] };
  const items = D.parts.filter((q) => q.group === 'tray' && q.layer === layer).map((q) => ({
    q, off: q.id === 'B03' ? [q.side === 'L' ? -55 : 55, 0, 0] : move[q.id],
    id: pid((uq.find((u) => u.sig === q.sig) || q).id)
  }));
  const faces = [];
  items.forEach((it) => {
    const { q, off } = it, { U, V, N } = q.fr, dot = (a) => a[0] + a[1] + a[2];
    const w = (u, v, n) => wp(q, u, v, n).map((c, k) => c + off[k]);
    const face = (rings) => faces.push({ rings, big: rings.length > 1, depth: rings[0].reduce((s, p) => s + dot(p), 0) / rings[0].length });
    // the large face, on the side that looks at the viewer: the outline and every hole in it
    const n = dot(N) > 0 ? q.th : 0;
    const ring = (cx, cy, rr) => Array.from({ length: 8 }, (__, k) => w(cx + rr * Math.cos(k * Math.PI / 4), cy + rr * Math.sin(k * Math.PI / 4), n));
    const rectRing = (h) => [[h.x, h.y], [h.x + h.w, h.y], [h.x + h.w, h.y + h.h], [h.x, h.y + h.h]].map((p) => w(p[0], p[1], n));
    face([q.outline.map((p) => w(p[0], p[1], n)), ...q.holes.map((h) => (h.k === 'c' ? ring(h.x, h.y, h.d / 2) : rectRing(h)))]);
    // the cut edges of the sheet, those that look at the viewer. The notched lower edge of a side
    // wall is left to the drawing of its outline.
    const edge = (v0, v1) => face([[w(0, v0, 0), w(q.w, v0, 0), w(q.w, v1, q.th), w(0, v1, q.th)]]);
    if (dot(U) > 0) face([[w(q.w, 0, 0), w(q.w, q.h, 0), w(q.w, q.h, q.th), w(q.w, 0, q.th)]]);
    else face([[w(0, 0, 0), w(0, q.h, 0), w(0, q.h, q.th), w(0, 0, q.th)]]);
    if (dot(V) > 0) edge(q.h, q.h);
    else if (!q.notch) edge(0, 0);
  });
  const ax = faces.flatMap((f) => f.rings.flat()).map(AX);
  const minx = Math.min(...ax.map((p) => p[0])), maxx = Math.max(...ax.map((p) => p[0])), miny = Math.min(...ax.map((p) => p[1])), maxy = Math.max(...ax.map((p) => p[1]));
  const m = 60, padR = opt.legend === false ? 0 : 240;
  const scale = Math.min((opt.maxW || 600) / (maxx - minx), (opt.maxH || 430) / (maxy - miny), 1.3);
  const sh = new SheetTs(Math.ceil((maxx - minx) * scale + 2 * m + padR), Math.ceil((maxy - miny) * scale + 2 * m));
  const P = (p) => { const a = AX(p); return [m + (a[0] - minx) * scale, m + (a[1] - miny) * scale]; };
  faces.sort((a, b) => a.depth - b.depth).forEach((f) => {
    sh.path(f.rings.map((pts) => poly(pts.map(P), (p) => p[0], (p) => p[1])).join(' '), 'face', f.big ? 'var(--d-face-1)' : 'var(--d-face-3)');
  });
  // one balloon per cut-list id, over the middle of the sheet's top edge, kept apart
  const seen = new Set(), balls = [];
  items.forEach((it) => {
    if (seen.has(it.id)) return; seen.add(it.id);
    const { q, off } = it, pts = [];
    for (const n of [0, q.th]) for (const [a, b] of [[0, 0], [q.w, 0], [0, q.h], [q.w, q.h]]) pts.push(wp(q, a, b, n).map((c, k) => c + off[k]));
    const lo = [0, 1, 2].map((i) => Math.min(...pts.map((c) => c[i]))), hi = [0, 1, 2].map((i) => Math.max(...pts.map((c) => c[i])));
    const p = P([(lo[0] + hi[0]) / 2, hi[1], (lo[2] + hi[2]) / 2]);
    balls.push({ x: p[0], y: p[1] - 22, id: it.id, name: q.name.replace('抽屉', '') });
  });
  for (let pass = 0; pass < 12; pass++) for (let a = 0; a < balls.length; a++) for (let b = a + 1; b < balls.length; b++) {
    const A = balls[a], B = balls[b];
    if (Math.abs(A.x - B.x) < 48 && Math.abs(A.y - B.y) < 30) (A.y > B.y ? A : B).y += 30;
  }
  balls.forEach((b) => { sh.circle(b.x, b.y, 21, 'bal'); sh.text(b.x, b.y + 4, b.id, 'lb'); });
  if (padR) {
    const x0 = m + (maxx - minx) * scale + m + 30;
    const same = new Set(D.parts.filter((q) => q.id === 'B01').map((q) => q.sig)).size === 1;
    sh.text(x0, m + 8, same ? '三只抽屉同一张图，每只 6 块板' : layer === 0 ? '下层抽屉，6 块板' : '上面两层抽屉，每只 6 块板', 'lg', 'start');
    balls.sort((a, b) => a.id.localeCompare(b.id)).forEach((b, k) => { sh.text(x0, m + 46 + k * 46, b.id, 'lg', 'start'); sh.text(x0, m + 66 + k * 46, b.name, 'lb', 'start'); });
    const lines = same || layer > 0 ? ['两块侧板是同一张图。', '挡水板立在底板上，在前面板后面；', '挡水板后面才是滤材仓。'] : ['装法与上面两层相同，', '只是侧板、后板、挡水板更高，', '前面板也更宽。'];
    lines.forEach((t, k) => sh.text(x0, m + 46 + balls.length * 46 + 20 + k * 22, t, 'lb', 'start'));
  }
  return sh.svg('抽屉装配图');
}

// ---- Flow schematic: the box in front section, broken off, then the tank bottom at the same scale ----
export function flowSchematic(D, opt = {}) {
  const d = D.dims, T = D.p, below = 110, insetH = 180;
  const s = Math.min((opt.maxW || 640) / d.L, (opt.maxH || 430) / (d.H + below), 3.5);
  const padL = 60, padR = 420, padT = 76, padB = insetH + 30;
  const sh = new SheetTs(Math.ceil(d.L * s + padL + padR), Math.ceil((d.H + below) * s + padT + padB));
  sh.s = s;
  const yTop = 44;
  const X = (x) => padL + x * s, Y = (y) => padT + (d.H - y) * s;
  const yCut = Y(-below);
  sh.rect(X(0), Y(d.H), d.L * s, d.H * s, 'ol', 'var(--d-fill)');
  sh.rect(X(d.t), Y(d.t + D.checks.outletLevel), (d.L - 2 * d.t) * s, D.checks.outletLevel * s, 'water');
  sh.rect(X(d.zoneX0 + 12), Y(d.t + T.sumpMediaDepth), (d.zoneW - 24) * s, T.sumpMediaDepth * s, 'basket');
  for (let k = 1; k < 8; k++) sh.line(X(d.zoneX0 + 12 + (d.zoneW - 24) * k / 8), Y(d.t), X(d.zoneX0 + 12 + (d.zoneW - 24) * k / 8), Y(d.t + T.sumpMediaDepth), 'dash');
  sh.rect(X(d.zoneX0), Y(d.z6), d.zoneW * s, (d.z6 - d.t) * s, 'hl');
  D.trays.forEach((tr) => sh.rect(X(d.zoneX0 + d.g), Y(tr.rim), (d.zoneW - 2 * d.g) * s, (tr.rim - tr.yLeg) * s, 'loose'));
  d.shelfTop.forEach((yt) => sh.line(X(d.zoneX0), Y(yt), X(d.zoneX1), Y(yt), 'ol'));
  const names = ['下层：生化滤材', '中层：生化滤材', '上层：粗海绵/薄过滤棉'];
  D.trays.forEach((tr, i) => sh.text(X(d.zoneX0 + d.zoneW * 0.34), Y((tr.rim + tr.yLeg) / 2) + 14, names[i], 'lb'));
  // the dividers as seen from the front: the left one closed, the right one open at the bottom
  sh.rect(X(d.divL0), Y(d.z6), d.t * s, (d.z6 - d.t) * s, 'cut');
  sh.rect(X(d.zoneX1), Y(d.z6), d.t * s, (d.z6 - d.t - d.drainNotch.h) * s, 'cut');
  // pipes, from the fittings down to where the view breaks
  const ro = d.pipeOd / 2, dn = d.down;
  sh.rect(X(d.riser.x - ro), Y(d.bar.y - d.rb), d.pipeOd * s, (d.bar.y - d.rb + below) * s, 'pipe', 'var(--d-fill)');
  if (d.chamber) sh.rect(X(d.chamber.x0), Y(d.chamber.y0 + d.chamber.hgt), d.chamber.len * s, d.chamber.hgt * s, 'pipe', 'var(--d-fill)');
  sh.rect(X(d.riser.x), Y(d.bar.y + ro), (d.bar.x1 - d.riser.x) * s, d.pipeOd * s, 'pipe', 'var(--d-fill)');
  d.rain.xs.forEach((x) => sh.line(X(x), Y(d.bar.y - ro), X(x), Y(d.z6 - d.g), 'flowline'));
  sh.rect(X(dn.x - dn.od / 2), Y(d.t + d.outletStandH), dn.od * s, (d.t + d.outletStandH + below) * s, 'pipe', 'var(--d-fill)');
  // In this front projection the two separate emergency tubes are offset slightly to reveal both.
  [-1, 1].forEach((k) => sh.rect(X(dn.x + k * 18 - dn.od / 2), Y(d.t + d.standH), dn.od * s, (d.t + d.standH) * s, 'hl', 'var(--d-paper)'));
  sh.line(X(d.t), Y(d.t + D.checks.outletLevel), X(d.L - d.t), Y(d.t + D.checks.outletLevel), 'dash');
  sh.text(X(d.zoneX1 - 6), Y(d.t + D.checks.outletLevel) - 7, `底仓水位 ${fmt(D.checks.outletLevel)} mm`, 'lb', 'end');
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
  const mid = d.zoneX0 + d.zoneW * 0.74, yr = d.t + D.checks.outletLevel - 3;
  const P = (x, y) => `${r(X(x))} ${r(Y(y))}`, PI = (x, y) => `${r(X(x))} ${r(I(y))}`;
  sh.path(`M${P(d.riser.x, -20)} L${P(d.riser.x, d.bar.y - d.rb - 6)}`, 'flow');
  sh.path(`M${P(d.bar.x0, d.bar.y)} L${P(d.bar.x1 - 14, d.bar.y)}`, 'flow');
  sh.path(`M${P(mid, d.z6 - 2)} L${P(mid, yr + 10)}`, 'flow');
  sh.path(`M${P(mid, yr)} L${P(d.outlet.x - dn.od / 2 - 2, yr)}`, 'flow');
  sh.path(`M${r(X(dn.x))} ${r(yb)} L${PI(dn.x, dn.yRun + 16)}`, 'flow');
  sh.path(`M${PI(dn.x - d.rb, dn.yRun)} L${PI(dn.x - d.rb - dn.run - 26, dn.yRun)}`, 'flow');
  const steps = [[d.riser.x, -96, '1'], [d.bar.x1 - 4, d.bar.y + 22, '2'], [mid + 24, (d.z6 + d.z5) / 2, '3'], [mid, d.t + T.sumpMediaDepth / 2, '4'], [d.outlet.x + 24, -60, '5']];
  const stepsInset = [[dn.x - d.rb - dn.run - 46, dn.yRun + 22, '6']];
  const legend = ['1  水泵出水，经底板立管孔上升', '2  ' + (d.nBars === 1 ? '经标准弯头进入单根雨淋管' : '分水盒一转二，接入前后两根雨淋管'), '3  上层拦截粪便，下两层做滴流生化过滤', '4  水汇入湿仓，经过可提拉的底部生化网篮', '5  水位越过主回水立管口后重力回缸', '6  主回水堵塞时，两根高位应急管独立回缸'];
  steps.forEach(([x, y, n]) => { sh.circle(X(x), Y(y), 11, 'bal'); sh.text(X(x), Y(y) + 4, n, 'lb'); });
  stepsInset.forEach(([x, y, n]) => { sh.circle(X(x), I(y), 11, 'bal'); sh.text(X(x), I(y) + 4, n, 'lb'); });
  legend.forEach((t, i) => sh.text(X(d.L) + 44, Y(d.H) + 20 + i * 26, t, 'lg', 'start'));
  sh.dimH(X(0), X(d.L), yTop - 28, fmt(d.L), yTop);
  sh.dimV(X(0) - 38, Y(0), Y(d.H), fmt(d.H), X(0));
  return sh.svg('水路示意');
}

// ---- Fittings diagram: the same front schematic as the flow, without the arrows, every bought-in
// part numbered as in the fittings list of the model
export function plumbingDiagram(D, opt = {}) {
  const d = D.dims, T = D.p, below = 110, insetH = 180, fits = d.plumb.fittings;
  const s = Math.min((opt.maxW || 640) / d.L, (opt.maxH || 460) / (d.H + below), 3.5);
  const padL = 60, padR = 400, padT = 62, padB = insetH + 30;
  const sh = new SheetTs(Math.ceil(d.L * s + padL + padR), Math.ceil((d.H + below) * s + padT + padB));
  sh.s = s;
  const X = (x) => padL + x * s, Y = (y) => padT + (d.H - y) * s;
  const yCut = Y(-below), ro = d.pipeOd / 2, dn = d.down, c = d.chamber;
  sh.rect(X(0), Y(d.H), d.L * s, d.H * s, 'ol');
  D.trays.forEach((tr) => sh.rect(X(d.zoneX0 + d.g), Y(tr.rim), (d.zoneW - 2 * d.g) * s, (tr.rim - tr.yLeg) * s, 'dash'));
  d.shelfTop.forEach((yt) => sh.line(X(d.zoneX0), Y(yt), X(d.zoneX1), Y(yt), 'dash'));
  const pipe = (x0, y0, x1, y1, cls = 'pipe') => sh.rect(Math.min(X(x0), X(x1)), Math.min(Y(y0), Y(y1)), Math.abs(X(x1) - X(x0)), Math.abs(Y(y1) - Y(y0)), cls, 'var(--d-fill)');
  pipe(d.riser.x - ro, -below, d.riser.x + ro, d.bar.y - d.rb);
  if (c) pipe(c.x0, c.y0, c.x1, c.y0 + c.hgt, 'loose');
  d.bar.zs.forEach((z, k) => { sh.text(X(d.bar.x0 + (d.bar.x1 - d.bar.x0) * 0.78), Y(d.bar.y) + 4, k === 0 ? '后雨淋管' : '前雨淋管', 'lb'); });
  pipe(d.bar.x0, d.bar.y - ro, d.bar.x1, d.bar.y + ro);
  pipe(d.bar.x1 - 8, d.bar.y - ro - 1.5, d.bar.x1, d.bar.y + ro + 1.5, 'loose');
  pipe(dn.x - dn.od / 2, d.t + d.outletStandH, dn.x + dn.od / 2, -below);   // raised open rim sets the wet-sump level
  // the two overflow stubs flank the down pipe in this view (they really sit behind and in front of it)
  [-1, 1].forEach((k) => pipe(dn.x + k * dn.od / 2 + (k > 0 ? 3 : -7), 0, dn.x + k * dn.od / 2 + (k > 0 ? 7 : -3), d.t + d.standH, 'loose'));
  const yb = yCut + 46, base = dn.yRun + dn.od / 2 + 26, I = (y) => yb + (base - y) * s;
  sh.line(X(0), I(-T.tankH), X(d.L), I(-T.tankH), 'ol');
  const pumpTop = d.plumb.pump.yTop;
  sh.rect(X(d.riser.x - 14), I(pumpTop), 56 * s, 60 * s, 'loose', 'var(--d-fill)');
  // the pipes below the break start at yb (the base line of the detail, I(base)), not above it
  const Ipipe = (x0, y0, x1, y1) => sh.rect(Math.min(X(x0), X(x1)), Math.min(I(y0), I(y1)), Math.abs(X(x1) - X(x0)), Math.abs(I(y1) - I(y0)), 'pipe', 'var(--d-fill)');
  Ipipe(d.riser.x - ro, pumpTop, d.riser.x + ro, base);
  Ipipe(dn.x - dn.od / 2, dn.yRun, dn.x + dn.od / 2, base);
  // the view breaks between the box and the tank bottom: same scale, the pipes cut at yCut
  const brk = (x, w) => sh.path(`M${r(X(x) - w * s - 6)} ${r(yCut)}L${r(X(x) - w * s / 2)} ${r(yCut - 6)}L${r(X(x) + w * s / 2)} ${r(yCut + 6)}L${r(X(x) + w * s + 6)} ${r(yCut)}`, 'hl');
  brk(d.riser.x, ro + 3); brk(dn.x, dn.od / 2 + 3);
  sh.circle(X(dn.x - d.rb), I(dn.yRun + d.rb), d.rb * s, 'dash');
  Ipipe(dn.x - d.rb - dn.run, dn.yRun + dn.od / 2, dn.x - d.rb, dn.yRun - dn.od / 2);
  Ipipe(dn.x - d.rb - dn.run - 12, dn.yRun + dn.nozzleId / 2 + 1.5, dn.x - d.rb - dn.run, dn.yRun - dn.nozzleId / 2 - 1.5, 'pipe');
  sh.rect(Math.min(X(dn.x - d.rb - dn.run - 12), X(dn.x - d.rb - dn.run)), I(dn.yRun + dn.nozzleId / 2 + 1.5), 12 * s, dn.nozzleId * s + 3 * s, 'loose', 'var(--d-fill)');
  sh.text(X(0), yb - 12, '缸底详图，比例同上', 'lb', 'start');
  // numbers of the fittings list, placed beside each part
  const at = (n, x, y) => { sh.circle(x, y, 12, 'bal'); sh.text(x, y + 4, String(n), 'lb'); };
  const f = (k) => fits.find((q) => q.key === k).n;
  at(f('riser'), X(d.riser.x) - 28, Y((d.bar.y - d.rb - 20) / 2));
  at(f(c ? 'chamber' : 'elbowUp'), X(c ? c.x0 + c.len / 2 : d.riser.x + d.rb) , Y(d.bar.y - d.rb) - 18);
  at(f('bar'), X(d.bar.x0 + (d.bar.x1 - d.bar.x0) * 0.45), Y(d.bar.y) - 22);
  at(f('cap'), X(d.bar.x1) - 30, Y(d.bar.y + ro) + 24);
  at(f('down'), X(dn.x + dn.od / 2) + 22, Y(-60));
  at(f('stand'), X(dn.x), Y(d.t + d.standH) - 16);
  at(f('pump'), X(d.riser.x + 14) - 4, I(pumpTop - 30));
  at(f('elbowDown'), X(dn.x) + 4, I(dn.yRun) + 26);
  at(f('run'), X(dn.x - d.rb - dn.run / 2), I(dn.yRun - dn.od / 2) + 22);
  at(f('nozzle'), X(dn.x - d.rb - dn.run - 6), I(dn.yRun) - 20);
  // the list itself, on the right
  let ly = 40;
  fits.filter((q) => q.at && q.qty > 0 && !q.opt).forEach((q) => {
    sh.text(X(d.L) + 40, ly, q.n + '  ' + q.name + (q.qty > 1 ? ' ×' + q.qty : ''), 'lg', 'start');
    sh.text(X(d.L) + 40, ly + 20, q.spec, 'lb', 'start');
    ly += 44;
  });
  return sh.svg('管件编号');
}

// ---- Rain bar: the developed drilling layout, one of the identical bars -------------------------
export function rainBar(D, opt = {}) {
  const d = D.dims, circ = Math.PI * d.pipeOd, len = d.plumb.barLen, x0 = d.plumb.barStart;
  const s = Math.min((opt.maxW || 760) / len, (opt.maxH || 300) / circ, 5);
  const padL = 96, padR = 60, padT = 56, padB = 124;
  const sh = new SheetTs(Math.ceil(len * s + padL + padR), Math.ceil(circ * s + padT + padB));
  sh.s = s;
  const X = (u) => padL + u * s, Y = (v) => padT + (circ - v) * s;
  const xL = X(0), xR = X(len), yB = Y(0), yT = Y(circ), uc = circ / 2;
  sh.rect(xL, yT, len * s, circ * s, 'ol', 'var(--d-fill)');
  sh.line(xL - 12, Y(uc), xR + 12, Y(uc), 'dash');
  const first = d.rain.firstX - x0, last = d.rain.lastX - x0;
  d.rain.xs.forEach((x) => sh.circle(X(x - x0), Y(uc), d.rain.holeD / 2 * s, 'hl'));
  sh.dimH(xL, xR, yB + 34, fmt(len), yB);
  sh.chainH([0, first].map(X), yB + 66, yB);
  sh.dimH(X(first), X(last), yB + 66, (d.rain.perBar - 1) + ' × ' + fmt(r(d.rain.pitch)) + ' = ' + fmt(r(d.rain.lastX - d.rain.firstX)), yB);
  sh.dimH(X(last), xR, yB + 66, fmt(r(len - last)), yB);
  sh.chainV([0, uc].map(Y), xL - 38, xL);
  sh.leader(X(first), Y(uc), X(first) + 16, yT - 12, d.rain.perBar + ' × Ø' + fmt(d.rain.holeD), 'start');
  sh.text(xL, yT - 12, d.chamber ? '左端插进分水盒' : '左端插弯头', 'lb', 'start');
  sh.text(xR, yT - 12, '右端加管堵', 'lb', 'end');
  sh.text(xL, yB + 96, `共 ${d.nBars} 根，每根 ${d.rain.perBar} 个孔。虚线是中心线，也就是管的最低点：孔都在这条线上，单排，孔口朝下。`, 'lb', 'start');
  sh.text(xL, yB + 116, `尺寸从管的左端量起，总长 ${fmt(len)} mm。先摆到位再量再锯，宁长勿短。`, 'lb', 'start');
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
  const fn = (k) => d.plumb.fittings.find((q) => q.key === k).n;
  balloon(wz + 32, bottom + 68, String(d.plumb.fittings[0].n), 22, -14);
  balloon(pz, py, String(fn('skTee')), 22, 14);
  balloon(pz + 25, py, String(fn('skValve')), 0, 22);
  balloon(pz + 84, py, String(fn('skStrainer')), 0, -24);
  balloon(pz, (surf + py) / 2, String(fn('skPipe')), 24, 0);
  balloon(pz, surf + 8, String(fn('skHead')), 30, -4);
  const nm = (k, note) => { const q = d.plumb.fittings.find((x) => x.key === k); return q.n + '  ' + q.name + '：' + note; };
  const legend = [nm('skTee', '把进水分成两路'), nm('skValve', '调下进水的水量'), nm('skStrainer', '下进水口'), nm('skPipe', '调到水面'), nm('skHead', '贴水面吸油膜')];
  legend.forEach((t, i) => sh.text(X(T.tankD) + 40, Y(0) + i * 30, t, 'lg', 'start'));
  sh.text(X(T.tankD) + 40, Y(0) - 34, '可选，编号接主清单', 'lb', 'start');
  sh.text(X(T.tankD) + 40, Y(0) + 200, `水面低于缸口 ${fmt(T.tankH - T.tankWater)} mm。`, 'lg', 'start');
  sh.text(X(T.tankD) + 40, Y(0) + 230, '关小微调阀，水改从水面进；', 'lg', 'start');
  sh.text(X(T.tankD) + 40, Y(0) + 260, '油膜被吸走。全部关死则只吸水面。', 'lg', 'start');
  sh.dimV(X(0) - 24, Y(0), Y(surf), fmt(T.tankH - T.tankWater), X(0));
  return sh.svg('除油膜分支示意');
}

