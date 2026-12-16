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
  W: 180,        // box depth (150, 180 or 200)
  t: 5,          // body sheet thickness
  tt: 5,         // tray sheet thickness (5 keeps one sheet stock for the whole job)
  g: 1,          // reveal gap around a drawer front
  legH: 14,      // tray legs: clearance under the tray bottom (drainage gap)
  legLen: 30,    // tray legs length along the depth
  airGap: 8,      // the tray back wall sits this far below its rim: an air slot up through the layers
  Oh: [72, 72, 72], // opening height of the three layers, bottom to top
  Rz: 48,        // rain zone clear height above the top tray
  pipeOd: 25,    // rain bar / riser pipe outside diameter (20, 25, 32)
  bars: 2,       // rain bars: 1 down the middle, or 2 side by side
  downOd: 32,    // down pipe outside diameter (DN20 = 25, DN25 = 32)
  nozzleId: 24,  // bore of the bottom-blowing nozzle at the end of the down pipe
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
// An open notch cut in from the bottom edge is outline, not a hole.
function outlineOf(w, h, notch) {
  const pts = [[0, 0]];
  if (notch) pts.push([notch.x, 0], [notch.x, notch.h], [notch.x + notch.w, notch.h], [notch.x + notch.w, 0]);
  pts.push([w, 0], [w, h], [0, h]);
  return pts;
}
const area2 = (pts) => Math.abs(pts.reduce((s, p, i) => { const q = pts[(i + 1) % pts.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;

// Staggered grid of round holes, centred in the panel: rows pitch*sqrt(3)/2 apart,
// every other row shifted half a pitch. Returns the holes and the pattern figures.
export function holeGrid(w, h, d, pitch, edge) {
  const rowPitch = pitch * Math.sqrt(3) / 2;
  const cols = Math.max(1, Math.floor((w - 2 * edge - d) / pitch) + 1);
  const rows = Math.max(1, Math.floor((h - 2 * edge - d) / rowPitch) + 1);
  const x0 = (w - (cols - 1) * pitch) / 2, y0 = (h - (rows - 1) * rowPitch) / 2;
  const holes = [];
  for (let r = 0; r < rows; r++) {
    const odd = r % 2 === 1;
    for (let c = 0; c < (odd ? cols - 1 : cols); c++) holes.push(circ(r1(x0 + (odd ? pitch / 2 : 0) + c * pitch), r1(y0 + r * rowPitch), d));
  }
  return { holes, cols, rows, x0: r1(x0), y0: r1(y0), pitch, rowPitch: r1(rowPitch), d, n: holes.length };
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
  const sig = JSON.stringify([outline, o.th, o.holes.map((h) => [h.k, h.x, h.y, h.d || '', h.w || '', h.h || ''])]);
  return { ...o, outline, area, mass: Math.round(area * o.th * ACRYLIC_DENSITY * 1000) / 1000, qty: 1, sig, group: o.group || 'body' };
}

export function build(pIn) {
  const p = { ...DEFAULTS, ...pIn, Oh: [...(pIn.Oh || DEFAULTS.Oh)] };
  const { L, W, t, tt, g, legH, legLen, Rz, pipeOd, flow, downOd, nozzleId, tankH, tankWater } = p;
  const nBars = p.bars === 1 ? 1 : 2;
  const cw = p.cw || Math.max(pipeOd + 11, downOd + 4);   // end channel: fits the elbow socket and the down pipe
  const socketOd = pipeOd + 6.5;             // PVC socket outside diameter
  const socketDepth = round1(pipeOd * 0.75); // how far a pipe sits in a socket
  const rb = round1(pipeOd * 1.2);           // centreline bend radius of the fittings
  const riserHole = pipeOd + 5;              // floor hole a riser passes through
  const Di = W - 2 * t;                      // inner depth
  const Li = L - 2 * t;                      // inner length between the end walls
  const divL0 = t + cw, divL1 = t + cw + t;  // left divider x range
  const zoneX0 = divL1, zoneX1 = L - t - cw - t; // tray zone
  const zoneW = zoneX1 - zoneX0;
  const railW = t + cw + t;                  // front stile width at each end

  // Vertical stack, from the floor top: opening 1, shelf 1, opening 2, shelf 2,
  // opening 3, rain zone, lid.
  const z1 = t;
  const z2 = z1 + p.Oh[0];                   // shelf 1 bottom
  const z3 = z2 + t;                         // shelf 1 top = middle opening bottom
  const z4 = z3 + p.Oh[1];                   // shelf 2 bottom
  const z5 = z4 + t;                         // shelf 2 top = top opening bottom
  const z6 = z5 + p.Oh[2];                   // top of the top opening = rain zone floor
  const z7 = z6 + Rz;                        // lid underside
  const H = z7 + t;
  const openLo = [z1, z3, z5];
  const shelfTop = [z3, z5];                // shelf upper faces
  const tabClear = 2;                        // lid clearance over the divider tabs
  const hDiv = round1(z7 - tabClear - t);   // dividers run up under the lid: their tabs carry the rain bars

  // Tray dimensions (drawer front inset in the opening, legs on the shelf below)
  const Wd = zoneW - 2 * g;          // tray outer width
  const Dd = Di + t - 1;             // tray outer depth: front face flush, 1 mm stop clearance

  // Rain bars: one on the centre line, or two at the quarter points of the tray depth
  const barGapHalf = round1((Dd - 2 * tt) / 4);
  const barZ = nBars === 1 ? [round1(W / 2)] : [round1(W / 2 - barGapHalf), round1(W / 2 + barGapHalf)];
  const barY = round1(z6 + Rz / 2);
  const holeL = round1(socketOd + 2.5);      // left tab: the elbow socket passes through
  const holeR = pipeOd + 2;                  // right tab: a close fit on the bare pipe

  // Floor openings, in world coordinates
  const riser = { x: round1(t + cw / 2), z: round1(W / 2) };     // one riser up the middle of the left channel
  // One riser feeds two bars through a small bonded chamber (the manifold) at the left end of the rain zone.
  const barGap = nBars === 2 ? round1(barZ[1] - barZ[0]) : 0;
  const chamber = nBars === 2 ? { hgt: 40, wid: round1(barGap + 40), x0: t, x1: Math.max(t + 50, divL1 + t) } : null;
  if (chamber) chamber.len = round1(chamber.x1 - chamber.x0);
  if (chamber) { chamber.y0 = round1(z6 + (Rz - chamber.hgt) / 2); chamber.z0 = round1(W / 2 - chamber.wid / 2); }
  const outlet = { x: round1(L - t - cw / 2), z: round1(W / 2), d: downOd }; // one hole for the down pipe

  const errors = [];
  const warn = [];
  p.Oh.forEach((o, i) => {
    if (o - 2 * g - legH - tt < 20) errors.push(`第 ${i + 1} 层开口高度太小：内腔净高需不小于 20 mm`);
  });
  if (zoneW < 200) errors.push('抽屉区长度不足 200 mm，请加长箱体或缩小管槽');
  if (Di < 100) errors.push('箱体深度太小');
  if (cw < socketOd + 3) errors.push('管槽净宽放不下弯头承口');
  if (cw < downOd + 3) errors.push('管槽净宽放不下下水管');

  // Openings that are outline notches
  const cableNotch = { x: t + 6, w: 16, h: 10 };                       // rear wall, bottom edge, left end
  const drainNotch = { x: 20, w: round1(Di - 40), h: legH + 2 };       // right divider, bottom edge

  const floorHoles = [
    { ...circ(r1(riser.x - t), r1(riser.z - t), riserHole), label: 'riser' },
    { ...circ(r1(outlet.x - t), r1(outlet.z - t), downOd), label: 'outlet' }
  ];

  const parts = [];

  parts.push(part({
    id: 'A01', name: '底板', th: t, group: 'body', w: Li, h: Di, holes: floorHoles,
    fr: frame(X, Zc, [t, t, t]),
    note: '四周与四块立板内壁粘接，底面与立板下沿齐平'
  }));

  // ---- Front wall with three openings and the emergency overflow
  const frontHoles = p.Oh.map((o, i) => ({ ...rect(zoneX0, openLo[i], zoneW, o, 1.2), label: '抽屉口' + i }));
  // A slot in the top rail over the tank side: if the outlet blocks, the whole pump flow
  // leaves here back into the tank instead of over the lid seams.
  const ovW = 60, ovH = 16;
  const overflow = p.overflow === false ? null : { x: round1(zoneX1 - 12 - ovW), y: round1(z6 + 8), w: ovW, h: ovH, sill: round1(z6 + 8) };
  if (overflow) frontHoles.push({ ...rect(overflow.x, overflow.y, ovW, ovH, 3), label: 'overflow' });
  parts.push(part({
    id: 'A02', name: '前板', th: t, group: 'body', w: L, h: H,
    holes: frontHoles, fr: frame(X, Yc, [0, 0, W - t]),
    note: '三个抽屉口，抽屉前面板嵌入后与前面齐平'
  }));

  // ---- Rear wall with the cable notch in its bottom edge
  parts.push(part({
    id: 'A03', name: '后板', th: t, group: 'body', w: L, h: H, outline: outlineOf(L, H, cableNotch), notch: cableNotch, holes: [],
    fr: frame(X, Yc, [0, 0, 0]), note: '下沿左端开走线缺口，电线从这里引到缸后'
  }));
  const endNote = '夹在前板与后板之间';
  parts.push(part({ id: 'A04', name: '左端板', th: t, group: 'body', w: Di, h: H, holes: [], fr: frame(Zc, Yc, [t, 0, t]), note: endNote }));
  parts.push(part({ id: 'A05', name: '右端板', th: t, group: 'body', w: Di, h: H, holes: [], fr: frame(Zc, Yc, [L, 0, t]), note: endNote }));

  // ---- Slide frames between the drawer levels. Two side members carry the four legs of the
  // drawer above, a front member backs the thin rail of the front wall between two openings,
  // and the middle is open: water from the drawer bottom falls straight onto the media below.
  const sideW = 12, frontW = 14;
  const frameOutline = [[0, 0], [sideW, 0], [sideW, Di - frontW], [zoneW - sideW, Di - frontW], [zoneW - sideW, 0], [zoneW, 0], [zoneW, Di], [0, Di]];
  const frameHoles = [];
  for (let v = 18; v <= Di - frontW - 12; v += 22) [6, zoneW - 6].forEach((u) => frameHoles.push({ ...circ(u, round1(v), 6), label: 'fdrain' }));
  for (let u = sideW + 14; u <= zoneW - sideW - 14; u += 24) frameHoles.push({ ...circ(round1(u), Di - frontW / 2, 8), label: 'fdrain' });
  [0, 1].forEach((i) => parts.push(part({
    id: 'A06', name: '滑道框', th: t, group: 'body', w: zoneW, h: Di, outline: frameOutline, layer: i + 1, holes: frameHoles,
    fr: frame(X, Zc, [zoneX0, shelfTop[i], t]),
    note: '两条边条托住上层抽屉的四条支腿，中间敞开，水直接滴到下层'
  })));

  // ---- Manifold chamber: one riser in, two rain bars out. Five sheets bonded against the
  // inside of the left end wall, which closes its left side. Closed and full of water, so both
  // bars are fed at the same pressure whatever the level of the box. The top sheet is sealed
  // with silicone, not solvent, so the chamber can be opened and rinsed if silt ever builds up.
  if (chamber) {
    const c = chamber, y0 = c.y0, z0 = c.z0, zi = z0 + t, zs = z0 + c.wid - t;
    const fit = round1(pipeOd + 0.5), cp = (o) => parts.push(part({ ...o, th: t, group: 'body', sub: 'chamber' }));
    cp({ id: 'C01', name: '分水盒底板', w: c.len - t, h: c.wid, holes: [{ ...circ(r1(riser.x - t), r1(c.wid / 2), pipeOd + 1), label: 'criser' }], fr: frame(X, Zc, [t, y0 + t, z0]), note: '左沿和后沿靠在箱体左端板上；孔穿立管，立管上口与板面齐平' });
    cp({ id: 'C02', name: '分水盒顶板', w: c.len - t, h: c.wid, holes: [], fr: frame(X, Zc, [t, y0 + c.hgt, z0]), note: '用中性硅酮胶封在四面上，不溶剂粘，日后可割开清洗' });
    // front and back panels are two parts of one drawing
    [[zs - t, '前'], [z0, '后']].forEach(([z, f]) => cp({ id: 'C03', name: '分水盒前后板', side: f, w: c.len - t, h: c.hgt - 2 * t, holes: [], fr: frame(X, Yc, [t, y0 + t, z]), note: '前、后各一块，同一张图' }));
    cp({ id: 'C05', name: '分水盒右板', w: c.wid, h: c.hgt, holes: barZ.map((z) => ({ ...circ(r1(z - z0), r1(barY - y0), fit), label: 'cbar' })), fr: frame(Zc, Yc, [c.x1, y0, z0]), note: '两个孔穿两根雨淋管，雨淋管左端由这块板托住' });
  }

  // ---- Dividers. The right one runs up under the lid: its tab carries the right ends of the rain
  // bars and its bottom edge has the drain notch. The left one only has a tab when a single bar
  // is fed through it by an elbow; with two bars the chamber carries their left ends instead.
  const divNote = '与底板、前板、后板、滑道框端头粘接';
  const tabHoles = (d, lab) => barZ.map((z) => ({ ...circ(r1(z - t), r1(barY - t), d), label: lab }));
  const leftTab = nBars === 1;
  parts.push(part({
    id: 'A07', name: '左立板', th: t, group: 'body', w: Di, h: leftTab ? hDiv : round1(z6 - t),
    holes: leftTab ? tabHoles(holeL, 'tabL') : [], fr: frame(Zc, Yc, [divL1, t, t]),
    note: divNote + (leftTab ? '；上端耳孔内穿过弯头承口' : '；上端到上层抽屉口为止，雨淋管左端由分水盒托住')
  }));
  parts.push(part({ id: 'A08', name: '右立板', th: t, group: 'body', w: Di, h: hDiv, outline: outlineOf(Di, hDiv, drainNotch), notch: drainNotch, holes: tabHoles(holeR, 'tabR'), fr: frame(Zc, Yc, [L - t - cw, t, t]), note: divNote + '；上端耳孔托住雨淋管右端，下沿的通水缺口让底板的水进右水槽' }));

  // ---- Lid (inset, flush top) and its four stops
  const lidW = Li - 2 * g, lidD = Di - 2 * g;
  const lidHole = circ(round1(lidW / 2), round1(lidD - 18), 25);
  parts.push(part({
    id: 'A09', name: '顶盖', th: t, group: 'body', w: lidW, h: lidD, holes: [{ ...lidHole, label: 'lidgrip' }, ...(p.vents === false ? [] : [0.2, 0.4, 0.6, 0.8].map((k) => ({ ...circ(round1(lidW * k), 12, 10), label: 'vent' })))],
    fr: frame(X, Zc, [t + g, H, t + g]), loose: true, note: '活动件，不粘接，落在四个限位块上'
  }));
  const stop = 12;
  [[t, t], [L - t - stop, t], [t, W - t - stop], [L - t - stop, W - t - stop]].forEach(([x, z]) => parts.push(part({
    id: 'A10', name: '顶盖限位块', th: t, group: 'body', w: stop, h: stop, holes: [],
    fr: frame(X, Zc, [x, z7, z]), tiny: true, note: '顶盖限位块，贴内角粘接'
  })));

  // ---- Trays
  const trays = [];
  const trayGrid = holeGrid(Wd - 2 * tt, Dd - 2 * tt, 6, 11, 7);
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
      holes: trayGrid.holes.map((h) => ({ ...h, label: 'tslot' })),
      fr: frame(X, Zc, [fx + tt, y0 + legH + tt, zBack + tt]), loose: true,
      note: '圆孔沥水，嵌在四块侧板之间，底面与侧板主下沿齐平'
    }));
    // Side walls butt against the back face of the front panel; legs front and back, notch between.
    const sw = Dd - tt;
    const sideNotch = { x: legLen, w: round1(sw - 2 * legLen), h: legH };
    // left and right side walls are two parts of one drawing
    [['L', frame(Zc, Yc, [fx + tt, y0, zBack])], ['R', frame(Zc, Yc, [zoneX1 - g, y0, zBack])]].forEach(([side, fr]) => parts.push(T({
      id: 'B03', name: '抽屉侧板', th: tt, w: sw, h: Hd, outline: outlineOf(sw, Hd, sideNotch), notch: sideNotch, holes: [], side,
      fr, loose: true, note: '左右各一块，同一张图。下沿两端各留一条支腿，中间为腿口'
    })));
    parts.push(T({
      id: 'B04', name: '抽屉后板', th: tt, w: bw, h: round1(Hd - legH - p.airGap),
      holes: [], fr: frame(X, Yc, [fx + tt, y0 + legH, zBack]), loose: true,
      note: '比两侧侧板低一段，留出透气缝；推到位时顶到箱体后板内壁，即为抽屉的止位'
    }));
    trays.push({ i, yLo, yTop: yLo + o, inner: round1(Hd - legH - tt), Wd, Dd, Hd, openW: zoneW, openH: o });
  });

  // ---- Plumbing
  const pipeId = pipeOd - 4;
  const bar = { x0: chamber ? round1(chamber.x1 - t) : round1(riser.x + rb), x1: round1(L - t - 8), y: barY, zs: barZ, od: pipeOd };
  const holeD = 3.5;
  const perBar = Math.max(3, Math.round(0.7 * (pipeId * pipeId) / (holeD * holeD) / nBars));
  const nHoles = perBar * nBars;
  const span0 = zoneX0 + 30, span1 = zoneX1 - 30;
  const pitch = round1((span1 - span0) / perBar);
  const xs = [];
  for (let k = 0; k < perBar; k++) xs.push(round1(span0 + (k + 0.5) * pitch));
  const rain = { holeD, n: nHoles, perBar, pitch, firstX: xs[0], lastX: xs[xs.length - 1], span0, span1, xs };

  const downId = downOd - 4;
  const down = {
    x: outlet.x, z: outlet.z, od: downOd, id: downId, nozzleId,
    yRun: -(tankH - 36),      // axis of the horizontal run, 36 mm above the tank bottom
    run: 120,                 // length of the horizontal run
    yElbow: barY
  };
  const plumb = {
    nBars, socketOd, socketDepth, rb,
    barLen: round1(bar.x1 - bar.x0 + (chamber ? t : socketDepth)),
    elbows: nBars === 1 ? 1 : 0,
    caps: nBars,
    down
  };

  const Q = flow / 3600 * 1e-3;            // m^3/s
  const aPipe = Math.PI * (pipeId * 1e-3) ** 2 / 4;
  const ratio = nHoles * holeD * holeD / (nBars * pipeId * pipeId);     // holes per bar over its bore
  const vPipe = (Q / nBars) / aPipe;        // m/s in one rain bar
  const jetV = Q / (nHoles * Math.PI * (holeD * 1e-3) ** 2 / 4 * 0.62); // m/s out of a hole
  const headMm = jetV * jetV / (2 * G) * 1000; // water head inside a rain bar

  // Level in the right channel at this flow, over the single down pipe inlet. Below the bore
  // it acts as a weir, above it as an orifice; solve by bisection on the weir curve (the cautious one).
  const Lw = Math.PI * downId * 1e-3, Ao = Math.PI * (downId * 1e-3) ** 2 / 4;
  const weirQ = (hm) => (2 / 3) * 0.6 * Math.sqrt(2 * G) * Lw * (hm / 1000) ** 1.5;
  const orfQ = (hm) => 0.6 * Ao * Math.sqrt(2 * G * hm / 1000);
  let lo = 0, hi = 200;
  for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (weirQ(m) < Q && orfQ(m) < Q) lo = m; else hi = m; }
  const outletLevel = round1((lo + hi) / 2);

  // Nozzle at the tank bottom: its head loss must fit between the tank water line and the box floor.
  const vNoz = Q / (Math.PI * (nozzleId * 1e-3) ** 2 / 4);
  const nozzleHead = round1(3.5 * vNoz * vNoz / (2 * G) * 1000);
  const nozzleRoom = round1((tankH - tankWater) - t);

  // Film depth on the floor at the far end of the bottom tray: laminar sheet flow toward the
  // outlet, water arriving uniformly over the tray footprint.
  const Lf = (zoneW - 2 * g - 2 * tt) * 1e-3;
  const iRate = Q / (Lf * (Dd - 2 * tt) * 1e-3);   // m/s per m^2 of floor
  const film = (6 * 1e-3 * iRate / (1000 * G) * Lf * Lf) ** 0.25 * 1000; // mm

  if (ratio > 0.95) warn.push('雨淋管孔总面积偏大，沿程出水会不均，建议加大管径或减少孔数');
  if (vPipe > 0.6) warn.push(`雨淋管内流速 ${vPipe.toFixed(2)} m/s 偏高，建议用大一档管径`);
  if (outletLevel > legH - 2) warn.push(`右水槽水位约 ${outletLevel} mm，接近或超过抽屉底部的排水间隙 ${legH} mm，建议加高支腿或加大下水管`);
  if (film > legH - 2) warn.push(`底板远端水膜约 ${film.toFixed(1)} mm，接近排水间隙，建议加高支腿`);
  if (barY - socketOd / 2 - z6 < 8) warn.push('弯头承口距上层抽屉上沿不足 8 mm，请加高雨淋区');
  if (z7 - (barY + socketOd / 2) < 5) warn.push('弯头承口距顶盖不足 5 mm，请加高雨淋区');
  if (barY + holeL / 2 > z7 - tabClear - 4) warn.push('立板耳孔上沿离耳顶不足 4 mm，请加高雨淋区');
  if (barY - holeL / 2 < z6 + 4) warn.push('立板耳孔下沿离上层抽屉上沿不足 4 mm，请加高雨淋区');
  if (nozzleHead > nozzleRoom - 8) warn.push(`喷口水头约 ${nozzleHead} mm，缸水面到箱底只有 ${nozzleRoom} mm，下水管会回灌进箱体，请加大喷口`);
  if (chamber && (chamber.z0 < t + 3 || chamber.z0 + chamber.wid > W - t - 3)) warn.push('箱体深度放不下分水盒，两条雨淋管改不了一转二：请加宽箱体，或雨淋管选单排');
  if (chamber && chamber.hgt > Rz - 6) errors.push('雨淋区净高放不下分水盒，至少 46 mm');

  // ---- Drawer structure under the media load. Wet ceramic rings at 0.75 kg/L are the heaviest
  // media anyone is likely to use. The tray bottom is a plate on four bonded edges.
  const trayIn0 = { w: Wd - 2 * tt, d: Dd - 2 * tt };
  const mediaLoad = round1(trayIn0.w * trayIn0.d * p.mediaDepth * 0.75e-6);        // kg in one drawer
  const Fn = mediaLoad * G, press = Fn / (trayIn0.w * trayIn0.d * 1e-6);           // N, Pa
  const Eb = 3e9, tb = tt * 1e-3, bb = trayIn0.d * 1e-3, Db = Eb * tb ** 3 / (12 * (1 - 0.35 * 0.35));
  const open = trayGrid.n * Math.PI * 9 / (trayIn0.w * trayIn0.d);                 // share of the bottom that is holes
  const soft = 1 / (1 - 0.9 * open);                                               // perforation lowers stiffness
  const Iw = (0.5 * trayIn0.d * (1 - open)) * tt ** 3 / 12;                        // mm^4, hand press case
  const r2 = (v) => Math.round(v * 100) / 100;
  const struct = {
    mediaLoad, legN: round1(Fn / 4),
    defl: r2(press * bb ** 4 / (384 * Db) * soft * 1000),                         // mm, under the media
    shearK: Math.round(Fn / (tt * 2 * (trayIn0.w + trayIn0.d)) * 1000),             // kPa on the bottom's bond line
    edgeM: r2(press * bb ** 2 / (2 * tb ** 2) * soft / 1e6),                      // MPa at the bonded edge
    pressDefl: r2(30 * (bb ** 3) / (48 * Eb * Iw * 1e-12) * 1000),                 // mm under a 30 N hand press
    pressM: Math.round(30 * bb / 4 / (Iw * 1e-12 / tb) / 1e5) / 10,                // MPa under that press
    creepM: 25                                                                    // MPa, creep threshold reported for cast acrylic
  };

  if (struct.pressM > struct.creepM) warn.push(`按 30 N 的手按力估算，${fmt(tt)} mm 抽屉底板应力约 ${fmt(struct.pressM)} MPa，超过浇铸亚克力约 25 MPa 的蠕变阈值，建议抽屉板加厚`);

  // ---- Volumes and masses
  const trayIn = { w: round1(Wd - 2 * tt), d: round1(Dd - 2 * tt), h: trays[0].inner };
  const bedVol = round1(trayIn.w * trayIn.d * p.mediaDepth / 1e6); // litres
  const acrylicKg = round1(parts.filter((q) => q.group === 'body').reduce((s, q) => s + q.mass, 0)
    + 3 * parts.filter((q) => q.group === 'tray' && q.layer === 0).reduce((s, q) => s + q.mass, 0));
  const shelfGrid = { n: 0 };
  const mediaKg = round1(bedVol * 2 * 0.7 + bedVol * 0.06);
  const floodL = round1(Li * Di * ((overflow ? overflow.sill : z7) - t) / 1e6);
  // what the overflow slot passes before the water reaches the lid: weir flow at a head 6 mm short of it
  const ovCap = overflow ? Math.round((2 / 3) * 0.6 * Math.sqrt(2 * G) * (ovW * 1e-3) * ((ovH + 6) * 1e-3) ** 1.5 * 3.6e6) : 0;
  if (overflow && ovCap < flow) warn.push(`应急溢流口在水位到达顶盖前最多排 ${ovCap} L/h，小于水泵流量，请加宽溢流口或换小泵`);

  const dims = {
    L, W, H: round1(H), t, tt, g, legH, legLen, Rz, cw, Di, Li, zoneX0, zoneX1, zoneW, railW,
    divL0, divL1, z1, z2, z3, z4, z5, z6, z7, hDiv, tabClear, openLo, shelfTop, Oh: p.Oh,
    Wd, Dd, Hd: p.Oh.map((o) => o - 2 * g), trayIn, riserHole, outletD: downOd, socketOd, socketDepth, rb,
    trayGrid, bar, barLen: round1(bar.x1 - bar.x0), rain, overflow, riser, outlet, plumb, down, chamber, struct, airGap: p.airGap,
    holeL, holeR, cableNotch, drainNotch, pipeOd, pipeId, nBars
  };
  return {
    p, dims, parts, trays,
    checks: { flow, vPipe: r1(vPipe), ratio: Math.round(ratio * 100) / 100, headMm: round1(headMm), jetV: round1(jetV), outletLevel, film: round1(film), vNoz: r1(vNoz), nozzleHead, nozzleRoom, bedVol, acrylicKg, mediaKg, totalKg: round1(acrylicKg + mediaKg), floodL, ovCap, struct },
    errors, warn
  };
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
// and the 2D exploded view, so both read the same drawing. Out along x for the end
// walls, toward the room (+z) for the trays and then the front wall, up for the lid.
export function explodeOffset(q, k) {
  if (!k) return [0, 0, 0];
  const i = q.layer || 0;
  if (q.id === 'A01') return [0, -50 * k, 0];
  if (q.id === 'A02') return [0, 0, 330 * k];
  if (q.id === 'A03') return [0, 0, -50 * k];
  if (q.id === 'A04') return [-70 * k, 0, 0];
  if (q.id === 'A05') return [70 * k, 0, 0];
  if (q.id === 'A09') return [0, 150 * k, 0];
  if (q.sub === 'chamber') return [0, 70 * k, 0];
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
