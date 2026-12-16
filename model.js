// Parametric model of the acrylic top filter box (three drawer trays, trickle flow).
// Single source of truth: the 3D scene, the part drawings, the cut list and the DXF
// export are all derived from build(). All lengths in mm.
//
// Model frame (right handed, same as three.js):
//   x  length, 0 = left end seen from the room, L = right end
//   y  height, 0 = bottom face of the box
//   z  depth,  0 = rear face (wall side), W = front face (drawer side, room side)
// The tank sits below the box (y < 0), its rear face flush with the box rear face.
//
// Every part is a flat sheet: an outline (w x h) with holes, in its own sheet frame
// (u right, v up), plus a frame placing it in 3D: world = origin + u*U + v*V + n*N,
// with N = U x V and n running 0..thickness.

export const DEFAULTS = {
  L: 450,        // box length
  W: 180,        // box depth (150 or 180)
  t: 5,          // body sheet thickness
  tt: 4,         // tray sheet thickness
  g: 1,          // reveal gap around a drawer front
  legH: 8,       // tray legs: clearance under the tray bottom (drainage gap)
  legLen: 30,    // tray legs length along the depth
  Oh: [66, 66, 66], // opening height of the three layers, bottom to top
  Rz: 48,        // rain zone clear height above the top tray
  pipeOd: 25,    // rain bar / riser pipe outside diameter (20, 25, 32)
  flow: 600,     // pump flow rate, litres per hour
  mediaDepth: 50,  // media bed depth in a tray, for the volume figures
  tankL: 450, tankD: 350, tankH: 500, tankWater: 460, // context only
  color: 'clear' // acrylic look for the preview: clear | black | white
};

export const ACRYLIC_DENSITY = 1.19e-6; // kg per mm^3
const G = 9.81;

const round1 = (n) => Math.round(n * 10) / 10;
const r1 = (n) => Math.round(n * 1000) / 1000;

function rect(x, y, w, h, rad = 0) { return { k: 'r', x, y, w, h, r: rad }; }
function circ(x, y, d) { return { k: 'c', x, y, d }; }
// Sheet outline as a polygon, counter clockwise from the lower left corner.
// An open notch cut in from one edge is outline, not a hole.
function outlineOf(w, h, notch) {
  const pts = [[0, 0]];
  if (notch) pts.push([notch.x, 0], [notch.x, notch.h], [notch.x + notch.w, notch.h], [notch.x + notch.w, 0]);
  pts.push([w, 0], [w, h], [0, h]);
  return pts;
}
const area2 = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

// Centre a run of n slots of width sw inside a span, returning their start coordinates.
function slotRun(span, sw, pitch, edge) {
  const n = Math.max(1, Math.floor((span - 2 * edge - sw) / pitch) + 1);
  const total = (n - 1) * pitch + sw;
  const start = (span - total) / 2;
  const out = [];
  for (let i = 0; i < n; i++) out.push(round1(start + i * pitch));
  return { n, start, end: round1(start + (n - 1) * pitch + sw), xs: out };
}

function frame(U, V, origin) {
  // N = U x V
  const N = [U[1] * V[2] - U[2] * V[1], U[2] * V[0] - U[0] * V[2], U[0] * V[1] - U[1] * V[0]];
  return { U, V, N, origin };
}

const X = [1, 0, 0], Yc = [0, 1, 0], Zc = [0, 0, 1];

function part(o) {
  const outline = o.outline || outlineOf(o.w, o.h);
  const area = area2(outline) - o.holes.reduce((s, h) => s + (h.k === 'c' ? Math.PI * h.d * h.d / 4 : h.w * h.h), 0);
  const sig = JSON.stringify([outline, o.th, o.holes]);
  return { ...o, outline, area, mass: Math.round(area * o.th * ACRYLIC_DENSITY * 1000) / 1000, qty: 1, sig, group: o.group || 'body' };
}

export function build(pIn) {
  const p = { ...DEFAULTS, ...pIn, Oh: [...(pIn.Oh || DEFAULTS.Oh)] };
  const { L, W, t, tt, g, legH, legLen, Rz, pipeOd, flow } = p;
  const cw = p.cw || pipeOd + 11;            // end channel clear width (fits the elbow socket)
  const socketOd = pipeOd + 6.5;             // PVC socket outside diameter
  const riserHole = pipeOd + 5;              // floor hole the riser passes through
  const outletD = pipeOd + 2;                // outlet holes take the same pipe as a down pipe
  const Di = W - 2 * t;                      // inner depth
  const Li = L - 2 * t;                      // inner length between the end walls
  const divL0 = t + cw, divL1 = t + cw + t;  // left divider x range
  const zoneX0 = divL1, zoneX1 = L - t - cw - t; // tray zone
  const zoneW = zoneX1 - zoneX0;
  const railW = t + cw + t;                  // front stile width at each end

  // Vertical stack
  const z1 = t;                              // floor top = bottom opening bottom
  // From the floor top: opening 1, shelf 1, opening 2, shelf 2, opening 3, rain zone, lid.
  const z2 = z1 + p.Oh[0];                   // shelf 1 bottom
  const z3 = z2 + t;                         // shelf 1 top = middle opening bottom
  const z4 = z3 + p.Oh[1];                   // shelf 2 bottom
  const z5 = z4 + t;                         // shelf 2 top = top opening bottom
  const z6 = z5 + p.Oh[2];                   // top of the top opening = rain zone floor
  const z7 = z6 + Rz;                        // lid underside
  const H = z7 + t;
  const openLo = [z1, z3, z5];
  const shelfTop = [z3, z5];                // shelf upper faces
  const hDiv = z6 - t;

  const errors = [];
  const warn = [];
  p.Oh.forEach((o, i) => {
    if (o - 2 * g - legH - tt < 20) errors.push(`第 ${i + 1} 层开口高度太小：内腔净高需不小于 20 mm`);
  });
  if (zoneW < 200) errors.push('抽屉区长度不足 200 mm，请加长箱体或缩小管槽');
  if (Di < 100) errors.push('箱体深度太小');

  // ---- Tray dimensions (drawer front inset in the opening, legs on the shelf below)
  const Wd = zoneW - 2 * g;          // tray outer width
  const Dd = Di + t - 1;             // tray outer depth: front face flush, 1 mm stop clearance

  // ---- Floor. Sheet frame: u = x - t, v = z - t (top view)
  const riser = { x: round1(t + cw / 2), z: round1(W / 2) };          // world
  const outlet = { x: round1(L - t - cw / 2), zs: [-32, 0, 32].map((d) => round1(W / 2 + d)) }; // world z
  const floorHoleList = [{ ...circ(r1(riser.x - t), r1(riser.z - t), riserHole), label: '立管孔' }];
  outlet.zs.forEach((z) => floorHoleList.push({ ...circ(r1(outlet.x - t), r1(z - t), outletD), label: '出水孔' }));

  const parts = [];

  parts.push(part({
    id: 'A01', name: '底板', th: t, group: 'body', w: Li, h: Di,
    holes: floorHoleList,
    fr: frame(X, Zc, [t, t, t]),
    note: '四周与四块立板内壁粘接，底面与立板下沿齐平'
  }));

  // ---- Front wall with three openings and the emergency overflow
  const frontHoles = p.Oh.map((o, i) => ({ ...rect(zoneX0, openLo[i], zoneW, o, 1.2), label: '抽屉口' + i }));
  // Emergency overflow: a slot in the top rail over the tank side. If the outlet blocks, the
  // whole pump flow leaves here back into the tank instead of over the lid seams.
  const ovW = 60, ovH = 16;
  const overflow = p.overflow === false ? null : { x: round1(zoneX1 - 12 - ovW), y: round1(z6 + 8), w: ovW, h: ovH, sill: round1(z6 + 8) };
  if (overflow) frontHoles.push({ ...rect(overflow.x, overflow.y, ovW, ovH, 3), label: 'overflow' });
  parts.push(part({
    id: 'A02', name: '前板', th: t, group: 'body', w: L, h: H,
    holes: frontHoles, fr: frame(X, Yc, [0, 0, W - t]),
    note: '三个抽屉口，抽屉前面板嵌入后与前面齐平'
  }));

  parts.push(part({
    id: 'A03', name: '后板', th: t, group: 'body', w: L, h: H, holes: [],
    fr: frame(X, Yc, [0, 0, 0]), note: '整板无孔'
  }));
  const endNote = '夹在前板与后板之间';
  parts.push(part({ id: 'A04', name: '左端板', th: t, group: 'body', w: Di, h: H, holes: [], fr: frame(Zc, Yc, [t, 0, t]), note: endNote }));
  parts.push(part({ id: 'A05', name: '右端板', th: t, group: 'body', w: Di, h: H, holes: [], fr: frame(Zc, Yc, [L, 0, t]), note: endNote }));

  // ---- Shelves between the dividers, slotted
  const shelfSlots = slotRun(zoneW, 12, 24, 8);
  const shelfHoles = shelfSlots.xs.map((x) => ({ ...rect(x, 10, 12, Di - 20, 1), label: 'slot' }));
  [0, 1].forEach((i) => parts.push(part({
    id: 'A06', name: '层板', th: t, group: 'body', w: zoneW, h: Di, holes: shelfHoles, layer: i + 1,
    fr: frame(X, Zc, [zoneX0, shelfTop[i], t]),
    note: '长槽漏水，兼作上层抽屉的滑道面'
  })));

  parts.push(part({ id: 'A07', name: '左立板', th: t, group: 'body', w: Di, h: hDiv, holes: [], fr: frame(Zc, Yc, [divL1, t, t]), note: '与底板、前板、后板、层板端头粘接' }));
  parts.push(part({ id: 'A08', name: '右立板', th: t, group: 'body', w: Di, h: hDiv, holes: [], fr: frame(Zc, Yc, [L - t - cw, t, t]), note: '与底板、前板、后板、层板端头粘接' }));

  // ---- Lid (inset, flush top) and its four stops
  const lidW = Li - 2 * g, lidD = Di - 2 * g;
  const lidHole = circ(round1(lidW / 2), round1(lidD - 18), 25);
  parts.push(part({
    id: 'A09', name: '顶盖', th: t, group: 'body', w: lidW, h: lidD, holes: [{ ...lidHole, label: 'lidgrip' }],
    fr: frame(X, Zc, [t + g, H, t + g]), loose: true, note: '活动件，不粘接，落在四个限位块上'
  }));
  const stop = 12;
  [[t, t], [L - t - stop, t], [t, W - t - stop], [L - t - stop, W - t - stop]].forEach(([x, z], i) => parts.push(part({
    id: 'A10', name: '顶盖限位块', th: t, group: 'body', w: stop, h: stop, holes: [],
    fr: frame(X, Zc, [x, z7, z]), tiny: true, note: '顶盖限位块，贴内角粘接'
  })));

  // ---- Trays
  const trays = [];
  const traySlot = slotRun(Wd - 2 * tt, 5, 12, 8);
  p.Oh.forEach((o, i) => {
    const yLo = openLo[i];
    const Hd = o - 2 * g;          // front panel and side walls height
    const zBack = W - Dd;          // tray rear outer face
    const fx = zoneX0 + g;         // tray left outer face
    const gripV = Hd - 10 - 12;    // finger slot bottom edge
    const y0 = yLo + g;
    const T = (o2) => part({ ...o2, group: 'tray', layer: i });
    parts.push(T({
      id: 'B01', name: '抽屉前面板', th: tt, w: Wd, h: Hd,
      holes: [{ ...rect(round1(Wd / 2 - 35), round1(gripV), 70, 12, 6), label: 'grip' }],
      fr: frame(X, Yc, [fx, y0, W - tt]), loose: true,
      note: '嵌入前板抽屉口，外表面与前板齐平；中部抠手槽'
    }));
    const bw = Wd - 2 * tt, bd = Dd - 2 * tt;
    parts.push(T({
      id: 'B02', name: '抽屉底板', th: tt, w: bw, h: bd,
      holes: traySlot.xs.map((x) => ({ ...rect(x, 8, 5, bd - 16, 2.5), label: 'tslot' })),
      fr: frame(X, Zc, [fx + tt, y0 + legH + tt, zBack + tt]), loose: true,
      note: '长槽沥水，嵌在四块侧板之间，底面与侧板主下沿齐平'
    }));
    // Side walls butt against the back face of the front panel; legs front and back, notch between.
    const sw = Dd - tt;
    const sideNotch = { x: legLen, w: round1(sw - 2 * legLen), h: legH };
    const sideOutline = outlineOf(sw, Hd, { x: legLen, w: round1(sw - 2 * legLen), h: legH });
    parts.push(T({
      id: 'B03', name: '抽屉侧板', th: tt, w: sw, h: Hd, outline: sideOutline, notch: sideNotch, holes: [],
      fr: frame(Zc, Yc, [fx + tt, y0, zBack]), loose: true, mirror: [frame(Zc, Yc, [zoneX1 - g, y0, zBack])],
      note: '下沿两端各留一条支腿，中间为腿口；两件同一张图'
    }));
    parts.push(T({
      id: 'B04', name: '抽屉后板', th: tt, w: bw, h: round1(Hd - legH),
      holes: [], fr: frame(X, Yc, [fx + tt, y0 + legH, zBack]), loose: true,
      note: '推到位时顶到后板内壁，即为抽屉的止位'
    }));
    trays.push({ i, yLo, yTop: yLo + o, inner: round1(Hd - legH - tt), Wd, Dd, Hd, openW: zoneW, openH: o });
  });

  // ---- Plumbing
  const pipeId = pipeOd - 4;
  const bar = { x0: riser.x, x1: round1(L - t - 8), y: round1(z6 + Rz / 2), z: round1(W / 2), od: pipeOd };
  const barLen = round1(bar.x1 - bar.x0);
  const holeD = 3.5;
  const nHoles = 2 * Math.max(4, Math.round(0.7 * (Math.PI * pipeId * pipeId / 4) / (Math.PI * holeD * holeD / 4) / 2));
  const span0 = zoneX0 + 30, span1 = zoneX1 - 30;
  const perRow = nHoles / 2;
  const pitch = round1((span1 - span0) / (perRow - 1));
  const holeXs = [];
  for (let k = 0; k < perRow; k++) holeXs.push(round1(span0 + k * pitch + pitch / 2));
  const rain = { holeD, n: nHoles, pitch, firstX: holeXs[0], lastX: holeXs[holeXs.length - 1], span0, span1, xs: holeXs };
  const Q = flow / 3600 * 1e-3;            // m^3/s
  const aPipe = Math.PI * (pipeId * 1e-3) ** 2 / 4;
  const ratio = nHoles * holeD * holeD / (pipeId * pipeId);          // hole area / pipe bore area
  const vPipe = Q / aPipe;                  // m/s in the rain bar
  const jetV = Q / (nHoles * Math.PI * (holeD * 1e-3) ** 2 / 4 * 0.62); // m/s out of a hole
  const headMm = jetV * jetV / (2 * G) * 1000; // water head inside the rain bar

  // Outlet: level in the right channel at this flow. Below the hole diameter it acts as a weir,
  // above it as an orifice; solve for the level by bisection.
  const Do = outletD * 1e-3, Ao = 3 * Math.PI * Do * Do / 4, Lw = 3 * Math.PI * Do;
  const outQ = (hm) => {
    const h = hm / 1000;
    if (h >= Do) return 0.6 * Ao * Math.sqrt(2 * G * h);
    return (2 / 3) * 0.6 * Math.sqrt(2 * G) * Lw * h ** 1.5;
  };
  let lo = 0, hi = 120;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (outQ(m) < Q) lo = m; else hi = m; }
  const outletLevel = round1((lo + hi) / 2);

  // Film depth on the floor at the far end of the bottom tray: laminar sheet flow toward the
  // outlet, water arriving uniformly over the tray footprint.
  const Lf = (zoneW - 2 * g - 2 * tt) * 1e-3;
  const iRate = Q / (Lf * (Dd - 2 * tt) * 1e-3);   // m/s per m^2 of floor
  const film = (6 * 1e-3 * iRate / (1000 * G) * Lf * Lf) ** 0.25 * 1000; // mm

  if (ratio > 0.95) warn.push('雨淋管孔总面积偏大，沿程出水会不均，建议加大管径或减少孔数');
  if (vPipe > 0.6) warn.push(`雨淋管内流速 ${vPipe.toFixed(2)} m/s 偏高，建议用大一档管径`);
  if (outletLevel > legH - 2) warn.push(`右端水槽水位约 ${outletLevel} mm，接近或超过抽屉底部的排水间隙 ${legH} mm，建议加大出水孔或减小流量`);
  if (film > legH - 2) warn.push(`底板远端水膜约 ${film.toFixed(1)} mm，接近排水间隙，建议加高支腿`);
  if (bar.y - pipeOd / 2 - z6 < 8) warn.push('雨淋管距上层抽屉上沿不足 8 mm，请加高雨淋区');
  if (z7 - (bar.y + pipeOd / 2) < 8) warn.push('雨淋管距顶盖不足 8 mm，请加高雨淋区');
  if (cw < socketOd + 3) errors.push('管槽净宽放不下弯头承口');

  // ---- Volumes and masses
  const trayIn = { w: round1(Wd - 2 * tt), d: round1(Dd - 2 * tt), h: trays[0].inner };
  const bedVol = round1(trayIn.w * trayIn.d * p.mediaDepth / 1e6); // litres
  const acrylicKg = round1(parts.filter((q) => q.group === 'body').reduce((s, q) => s + q.mass, 0)
    + 3 * parts.filter((q) => q.group === 'tray' && q.layer === 0).reduce((s, q) => s + q.mass, 0));
  const mediaKg = round1(bedVol * 2 * 0.7 + bedVol * 0.06);
  const floodL = round1(Li * Di * ((overflow ? overflow.sill : z7) - t) / 1e6);
  // what the overflow slot passes before the water reaches the lid: weir flow at a head 6 mm short of it
  const ovCap = overflow ? Math.round((2 / 3) * 0.6 * Math.sqrt(2 * G) * (ovW * 1e-3) * ((ovH + 6) * 1e-3) ** 1.5 * 3.6e6) : 0;
  if (overflow && ovCap < flow) warn.push(`应急溢流口在水位到达顶盖前最多排 ${ovCap} L/h，小于水泵流量，请加宽溢流口或换小泵`);

  const dims = {
    L, W, H: round1(H), t, tt, g, legH, legLen, Rz, cw, Di, Li, zoneX0, zoneX1, zoneW, railW,
    divL0, divL1, z1, z2, z3, z4, z5, z6, z7, hDiv, openLo, shelfTop, Oh: p.Oh,
    Wd, Dd, Hd: p.Oh.map((o) => o - 2 * g), trayIn, riserHole, outletD, socketOd,
    shelfSlots, traySlot, bar, barLen, rain, overflow, riser, outlet, pipeOd, pipeId
  };
  return { p, dims, parts, trays, checks: { flow, vPipe: r1(vPipe), ratio: Math.round(ratio * 100) / 100, headMm: round1(headMm), jetV: round1(jetV), outletLevel, film: round1(film), bedVol, acrylicKg, mediaKg, totalKg: round1(acrylicKg + mediaKg), floodL, ovCap }, errors, warn };
}

// Merge identical parts into line items for the cut list and the drawing set.
export function uniqueParts(parts) {
  const map = new Map();
  parts.forEach((q) => {
    const it = map.get(q.sig);
    if (it) { it.qty += 1; it.layers.push(q.layer); it.placements.push(q.fr); if (q.mirror) it.mirrors.push(q.mirror[0]); }
    else map.set(q.sig, { ...q, qty: 1, layers: q.layer === undefined ? [] : [q.layer], placements: [q.fr], mirrors: q.mirror ? [q.mirror[0]] : [] });
  });
  const list = [...map.values()];
  // one id, several sizes (layers of different heights): letter the id
  const byId = {};
  list.forEach((q) => { (byId[q.id] = byId[q.id] || []).push(q); });
  Object.values(byId).forEach((arr) => {
    if (arr.length > 1) arr.sort((a, b) => Math.min(...a.layers) - Math.min(...b.layers)).forEach((q, k) => { q.id = q.id + String.fromCharCode(97 + k); });
  });
  return list.sort((a, b) => a.id.localeCompare(b.id));
}

// Where a part travels when the assembly explodes (k = 0..1). Shared by the 3D scene
// and the 2D exploded view, so both read the same drawing.
export function explodeOffset(q, k) {
  if (!k) return [0, 0, 0];
  const i = q.layer || 0;
  if (q.id === 'A01') return [0, -50 * k, 0];
  if (q.id === 'A02') return [0, 0, 330 * k];
  if (q.id === 'A03') return [0, 0, -50 * k];
  if (q.id === 'A04') return [-70 * k, 0, 0];
  if (q.id === 'A05') return [70 * k, 0, 0];
  if (q.id === 'A09') return [0, 150 * k, 0];
  if (q.id.startsWith('A10')) return [0, 80 * k, 0];
  if (q.group === 'tray') return [0, 14 * i * k, (100 + 70 * i) * k];
  return [0, 0, 0];
}

export const fmt = (n, u = '') => (Number.isInteger(n) ? String(n) : String(round1(n))) + u;

export function serialize(p) {
  const o = {};
  Object.keys(DEFAULTS).forEach((k) => { if (k === 'Oh') o.oh = p.Oh.join('.'); else if (p[k] !== DEFAULTS[k]) o[k] = p[k]; });
  return o;
}

export function parse(hash) {
  const o = {};
  new URLSearchParams(hash.replace(/^#/, '')).forEach((v, k) => {
    if (k === 'oh') o.Oh = v.split('.').map(Number);
    else if (k in DEFAULTS) { const n = Number(v); o[k] = v === 'true' || v === 'false' ? v === 'true' : (Number.isNaN(n) ? v : n); }
    else o[k] = v;
  });
  return o;
}
