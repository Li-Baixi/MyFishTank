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
  legH: 6,       // drawer legs: the tray bottom rides this far above its slide frame
  topClear: 2,   // the drawer body passes this far under the top edge of its opening
  legLen: 30,    // tray legs length along the depth
  gT: 12,        // open gap above a drawer front: the finger hold of a handleless drawer
  gB: 3,          // gap under a drawer front: wide enough that water below never reaches an outside gap
  backDrop: 2,   // the tray back wall stops this far below its rim: the full width crest of a flooded tray
  ovDrop: 10,    // centres of the row of overflow holes under that edge, below the rim
  recess: 20,    // depth of the finger recess between a drawer front and its splash wall
  sill: 75,       // solid front wall under the bottom drawer; leaves a 70 mm deep lower bio chamber
  outletStandH: 35, // normal return standpipe sets the lower chamber water level
  standH: 55,     // two independent emergency overflow standpipes return water if the main drain blocks
  Oh: [62, 62, 62], // opening heights of the three layers: equal, so the three drawers are one drawing
  Rz: 48,        // rain zone clear height above the top tray
  pipeOd: 25,    // rain bar / riser pipe outside diameter (20, 25, 32)
  bars: 1,       // one bar is simpler to plumb and bond; select 2 only if more even spread is needed
  downOd: 32,    // down pipe outside diameter (DN20 = 25, DN25 = 32)
  nozzleId: 28,  // near-full-bore return; orient toward glass or along the bottom for a gentle current
  flow: 400,     // measured flow entering the filter at the installed pump head, litres per hour
  mediaDepth: 30,  // media bed depth in a tray, for the volume figures: it stays below the overflow holes
  sumpMediaDepth: 25, // removable lower bio-media basket depth; must stay below the normal waterline
  tankL: 450, tankD: 350, tankH: 500, tankWater: 460, tankVolumeL: 65, // aquarium context and net water volume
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
  const errors = [];
  const warn = [];
  const bounds = {
    L: [300, 1200], W: [150, 200], t: [5, 8], tt: [3, 5], flow: [100, 3000],
    Rz: [36, 120], legH: [4, 20], mediaDepth: [10, 120], sumpMediaDepth: [10, 50], nozzleId: [10, 60],
    sill: [60, 100], outletStandH: [20, 50], standH: [30, 65],
    tankL: [200, 2000], tankD: [150, 2000], tankH: [200, 2000],
    tankWater: [10, 1990], tankVolumeL: [1, 10000]
  };
  Object.entries(bounds).forEach(([key, [min, max]]) => {
    if (!Number.isFinite(p[key]) || p[key] < min || p[key] > max) errors.push(`${key} 参数需在 ${min}–${max} 范围内`);
  });
  p.Oh.forEach((o, i) => { if (!Number.isFinite(o) || o < 30 || o > 140) errors.push(`第 ${i + 1} 层开口高需在 30–140 mm 范围内`); });
  if (![150, 180, 200].includes(W)) errors.push('箱体深度只能选 150、180 或 200 mm');
  if (![5, 8].includes(t)) errors.push('箱体板厚只能选 5 或 8 mm');
  if (![3, 4, 5].includes(tt)) errors.push('抽屉板厚只能选 3、4 或 5 mm');
  if (![20, 25, 32].includes(p.pipeOd)) errors.push('雨淋管外径只能选 20、25 或 32 mm');
  if (![25, 32, 40].includes(downOd)) errors.push('下水管外径只能选 25、32 或 40 mm');
  if (![1, 2].includes(p.bars)) errors.push('雨淋管只能选单排或双排');
  if (p.standH <= p.outletStandH + 5) errors.push('应急溢流管口需至少高于正常回水立管 5 mm');
  if (!(tankWater < tankH)) errors.push('鱼缸水位必须低于鱼缸内高');
  if (Math.abs(L - p.tankL) > 2) warn.push(`过滤盒长 ${L} mm 与鱼缸外长 ${p.tankL} mm 不一致；下单前确认承托方式和悬挑`);
  if (W > p.tankD) warn.push(`过滤盒深 ${W} mm 大于鱼缸外深 ${p.tankD} mm；确认没有悬空边和点载荷`);
  const nBars = p.bars === 1 ? 1 : 2;
  const cw = p.cw || Math.max(pipeOd + 11, downOd + 6);   // end channel: the elbow socket, and 3 mm of floor left around the down pipe holes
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
  const z1 = t + p.sill;                   // top of the sill under the bottom drawer = bottom of opening 1
  const z2 = z1 + p.Oh[0];                   // shelf 1 bottom
  const z3 = z2 + t;                         // shelf 1 top = middle opening bottom
  const z4 = z3 + p.Oh[1];                   // shelf 2 bottom
  const z5 = z4 + t;                         // shelf 2 top = top opening bottom
  const z6 = z5 + p.Oh[2];                   // top of the top opening = rain zone floor
  const z7 = z6 + Rz;                        // lid underside
  const H = z7 + t;
  const openLo = [z1, z3, z5];
  const shelfTop = openLo;                // shelf upper faces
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
  const chamber = nBars === 2 ? { hgt: round1(pipeOd + 2 * (2.5 + t)), wid: round1(barGap + pipeOd + 2 * (2.5 + t)), x0: t, x1: Math.max(t + 50, divL1 + t) } : null;
  if (chamber) chamber.len = round1(chamber.x1 - chamber.x0);
  if (chamber) { chamber.y0 = round1(z6 + (Rz - chamber.hgt) / 2); chamber.z0 = round1(W / 2 - chamber.wid / 2); }
  const outlet = { x: round1(L - t - cw / 2), z: round1(W / 2), d: downOd }; // one hole for the down pipe
  // Two more holes in the same channel, each with a short stub standing standH above the floor: if the
  // down pipe ever blocks, the water rises to their rims and returns to the tank there, below the sill.
  const standOff = downOd + 8;               // far enough from the down pipe hole to leave a web
  const stands = [-standOff, standOff].map((dz) => round1(W / 2 + dz));

  p.Oh.forEach((o, i) => {
    if (o - p.topClear - legH - tt < 20) errors.push(`第 ${i + 1} 层开口高度太小：内腔净高需不小于 20 mm`);
  });
  if (zoneW < 200) errors.push('抽屉区长度不足 200 mm，请加长箱体或缩小管槽');
  if (Di < 100) errors.push('箱体深度太小');
  if (cw < socketOd + 3) errors.push('管槽净宽放不下弯头承口');
  if (cw < downOd + 3) errors.push('管槽净宽放不下下水管');

  // Openings that are outline notches
  const cableNotch = { x: t + 6, w: 16, h: 10 };                       // rear wall, bottom edge, left end
  const drainNotch = { x: 20, w: round1(Di - 40), h: Math.max(12, p.sill - 2 * t - 1) };   // right divider, bottom edge: under the lowest slide frame, and taller than the water ever stands
  const outHole = downOd + 1;                     // floor holes for the down pipe and the stubs: half a millimetre a side

  const floorHoles = [
    { ...circ(r1(riser.x - t), r1(riser.z - t), riserHole), label: 'riser' },
    { ...circ(r1(outlet.x - t), r1(outlet.z - t), outHole), label: 'outlet' },
    ...stands.map((z) => ({ ...circ(r1(outlet.x - t), r1(z - t), outHole), label: 'stand' }))
  ];

  const parts = [];

  parts.push(part({
    id: 'A01', name: '底板', th: t, group: 'body', w: Li, h: Di, holes: floorHoles,
    fr: frame(X, Zc, [t, t, t]),
    note: '四周与四块立板内壁粘接，底面与立板下沿齐平'
  }));

  // ---- Front wall with the three drawer openings and nothing else. It carries no overflow slot:
  // every drawer's finger hold is backed by its splash wall up to the drawer rim. In a total blockage the
  // water rises to the solid sill under the bottom drawer and leaves through the gap under that drawer
  // front, down the front face, into the tank.
  const frontHoles = p.Oh.map((o, i) => ({ ...rect(zoneX0, openLo[i], zoneW, o, 1.2), label: '抽屉口' + i }));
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
  const endNote = '左右各一，同一张图。夹在前板与后板之间';
  parts.push(part({ id: 'A04', name: '端板', th: t, group: 'body', w: Di, h: H, holes: [], fr: frame(Zc, Yc, [t, 0, t]), note: endNote }));
  parts.push(part({ id: 'A05', name: '端板', th: t, group: 'body', w: Di, h: H, holes: [], fr: frame(Zc, Yc, [L, 0, t]), note: endNote }));

  // ---- Slide frames, one under each drawer. Two side members carry the four legs of the drawer
  // above, a front member backs the thin rail of the front wall under an opening, and the middle
  // is open: water from the drawer bottom falls straight onto the media below. The bottom drawer
  // stands on a frame too, above the solid sill of the front wall: its whole body lies inside its
  // opening, so it slides out through it like the other two.
  const sideW = 12, frontW = 14;
  const frameOutline = [[0, 0], [sideW, 0], [sideW, Di - frontW], [zoneW - sideW, Di - frontW], [zoneW - sideW, 0], [zoneW, 0], [zoneW, Di], [0, Di]];
  const frameHoles = [];
  for (let v = 18; v <= Di - frontW - 12; v += 22) [6, zoneW - 6].forEach((u) => frameHoles.push({ ...circ(u, round1(v), 6), label: 'fdrain' }));
  // the front member's holes sit toward the inside: they take the drips from the finger recess above
  for (let u = sideW + 14; u <= zoneW - sideW - 14; u += 20) frameHoles.push({ ...circ(round1(u), Di - frontW + 6, 6), label: 'fdrain' });
  shelfTop.forEach((yt, i) => parts.push(part({
    id: 'A06', name: '滑道框', th: t, group: 'body', w: zoneW, h: Di, outline: frameOutline, layer: i + 1, holes: frameHoles,
    fr: frame(X, Zc, [zoneX0, yt, t]),
    note: '三只同一张图。两条边条托住上面抽屉的四条支腿，中间敞开，水直接滴到下层'
  })));

  // ---- Manifold chamber: one riser in, two rain bars out. Five sheets bonded against the
  // inside of the left end wall, which closes its left side. Closed and full of water, so both
  // bars are fed at the same pressure whatever the level of the box. The top sheet is sealed
  // with silicone, not solvent, so the chamber can be opened and rinsed if silt ever builds up.
  if (chamber) {
    const c = chamber, y0 = c.y0, z0 = c.z0, zi = z0 + t, zs = z0 + c.wid - t;
    const fit = round1(pipeOd + 2), cp = (o) => parts.push(part({ ...o, th: t, group: 'body', sub: 'chamber' }));
    cp({ id: 'C01', name: '分水盒底板', w: c.len - t, h: c.wid, holes: [{ ...circ(r1(riser.x - t), r1(c.wid / 2), pipeOd + 2), label: 'criser' }], fr: frame(X, Zc, [t, y0 + t, z0]), note: '左边粘在箱体左端那块端板的内壁上；立管穿过孔，上口与板面齐平，管边的缝在盒内用中性硅酮胶封严' });
    cp({ id: 'C02', name: '分水盒顶板', w: c.len - t, h: c.wid, holes: [], fr: frame(X, Zc, [t, y0 + c.hgt, z0]), note: '用中性硅酮胶封在四面上，不溶剂粘，日后可割开清洗' });
    // front and back panels are two parts of one drawing
    [[zs, '前'], [z0, '后']].forEach(([z, f]) => cp({ id: 'C03', name: '分水盒前后板', side: f, w: c.len - t, h: c.hgt - 2 * t, holes: [], fr: frame(X, Yc, [t, y0 + t, z]), note: '前、后各一块，同一张图' }));
    cp({ id: 'C05', name: '分水盒右板', w: c.wid, h: c.hgt, holes: barZ.map((z) => ({ ...circ(r1(z - z0), r1(barY - y0), fit), label: 'cbar' })), fr: frame(Zc, Yc, [c.x1, y0, z0]), note: '两个孔穿两根雨淋管，托住管的左端。最后套进管端再粘，管边一圈在盒内用中性硅酮胶封' });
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

  // ---- Trays. Each rests with its four legs on the slide frame under its opening, just clear of
  // it; nothing passes through a front panel. The pull is the open gap above it (gT), a handleless
  // drawer's finger hold. That gap does not open into the media chamber: a full height splash wall
  // (B05) stands a finger's depth behind the front panel, so the water in a drawer can rise to its
  // rim without reaching the room. The bottom gap is wider too (gB): the water lying on the floor or
  // on the frame below never reaches an outside gap. The body of the drawer ends topClear under the
  // top edge of its opening and starts at its lower edge, so the whole drawer slides out through the
  // opening. A drawer whose bottom clogs leaves through the row of overflow holes under the top of
  // its back wall (too small for the media), then over that wall's top edge, into the 1 mm gap
  // behind the drawer and down into the box: never out of the front. The three drawers are one
  // drawing whenever the three openings are equally high.
  const trays = [];
  const fitC = 0.5;                                          // room for a sheet that goes between two others
  const bw = round1(Wd - 2 * tt - fitC), bd = round1(Dd - 2 * tt - fitC);   // tray bottom, between the other walls
  const mediaD = round1(bd - tt - p.recess);               // media area, back wall to splash wall
  const trayGrid = holeGrid(bw, mediaD, 6, 11, 7);
  const ovD = 8, ovPitch = 11, ovEdge = 9;                 // overflow holes in the back wall
  const nOv = Math.max(3, Math.floor((bw - 2 * ovEdge) / ovPitch) + 1);
  const ovX0 = round1((bw - (nOv - 1) * ovPitch) / 2);
  const drainD = 6, drainPitch = 20;                       // drains of the finger recess, in the tray bottom
  const nDrain = Math.max(2, Math.floor((bw - 20) / drainPitch) + 1);
  const drainX0 = round1((bw - (nDrain - 1) * drainPitch) / 2);
  const drainV = round1(bd - p.recess / 2);                // centre line of the recess strip
  p.Oh.forEach((o, i) => {
    const leg = legH;                           // this tray's leg height
    const rim = openLo[i] + o - p.topClear;     // top of the side walls and the splash wall
    const Hd = o - p.gT - p.gB;                 // front panel height
    const yLeg = openLo[i];                     // the legs stand on the frame: its top is the lower edge of the opening
    const yFront = openLo[i] + p.gB;            // bottom edge of the front panel, in its opening
    const zBack = W - Dd;                       // tray rear outer face
    const fx = zoneX0 + g;                      // tray left outer face
    const T = (o2) => part({ ...o2, group: 'tray', layer: i });
    parts.push(T({
      id: 'B01', name: '抽屉前面板', th: tt, w: Wd, h: Hd, holes: [],
      fr: frame(X, Yc, [fx, yFront, W - tt]), loose: true,
      note: '整板无孔。嵌进前板抽屉口，外表面与前板齐平；上方的通缝就是抠手位'
    }));
    const yBot = yLeg + leg;                   // underside of the tray bottom
    parts.push(T({
      id: 'B02', name: '抽屉底板', th: tt, w: bw, h: bd,
      holes: [...trayGrid.holes.map((h) => ({ ...h, label: 'tslot' })), ...Array.from({ length: nDrain }, (__, k) => ({ ...circ(round1(drainX0 + k * drainPitch), drainV, drainD), label: 'rdrain' }))],
      fr: frame(X, Zc, [fx + tt, yBot + tt, zBack + tt]), loose: true,
      note: `圆孔沥水，嵌在四块板之间，底面与侧板主下沿齐平。靠前一排 ${nDrain} 个 Ø${drainD} 孔在挡水板前面的抠手位里，排掉溅进去的水`
    }));
    // left and right side walls are two parts of one drawing; legs at both ends of the lower edge
    const sw = Dd - tt, Hs = round1(rim - yLeg);
    const sideNotch = { x: legLen, w: round1(sw - 2 * legLen), h: leg };
    [['L', frame(Zc, Yc, [fx + tt, yLeg, zBack])], ['R', frame(Zc, Yc, [zoneX1 - g, yLeg, zBack])]].forEach(([side, fr]) => parts.push(T({
      id: 'B03', name: '抽屉侧板', th: tt, w: sw, h: Hs, outline: outlineOf(sw, Hs, sideNotch), notch: sideNotch, holes: [], side,
      fr, loose: true, note: '三只抽屉同一张图。左右各一块，同一张图。下沿两端各留一条支腿，中间为腿口'
    })));
    // back wall: its top edge sits backDrop below the rim, and one row of overflow holes runs
    // ovDrop below the rim. Both are lower than the splash wall and the side walls.
    const Hb = round1(rim - p.backDrop - yBot);
    parts.push(T({
      id: 'B04', name: '抽屉后板', th: tt, w: bw, h: Hb,
      holes: Array.from({ length: nOv }, (__, k) => ({ ...circ(round1(ovX0 + k * ovPitch), round1(Hb + p.backDrop - p.ovDrop), ovD), label: 'tovflow' })),
      fr: frame(X, Yc, [fx + tt, yBot, zBack]), loose: true,
      note: `上沿比侧板低 ${fmt(p.backDrop)} mm。下面一排 ${nOv} 个 Ø${ovD} 孔是抽屉堵水时的溢流孔，滤材粒径要大于孔径。推到位时顶到箱体后板内壁，即为抽屉的止位`
    }));
    // splash wall: on the tray bottom, a finger's depth behind the front panel, up to the rim
    parts.push(T({
      id: 'B05', name: '抽屉挡水板', th: tt, w: bw, h: round1(rim - yBot - tt), holes: [],
      fr: frame(X, Yc, [fx + tt, yBot + tt, W - tt - p.recess - tt]), loose: true,
      note: `立在底板上，距前面板 ${fmt(p.recess)} mm，上沿与侧板齐平。抠手缝后面是它围出的抠手位，不是滤材仓：抽屉里的水涨得再高也到不了抠手缝`
    }));
    trays.push({ i, yLo: openLo[i], yTop: openLo[i] + o, yLeg, yFront, yBot, rim, leg, inner: round1(rim - yBot - tt), ov: round1(rim - p.ovDrop), ovTop: round1(rim - p.backDrop), Wd, Dd, Hd, Hs, openW: zoneW, openH: o, recess: p.recess, mediaD });
  });

  // ---- Plumbing
  const pipeId = pipeOd - 4;
  // with a chamber the bars pass through its right wall and end 10 mm inside it
  const bar = { x0: chamber ? round1(chamber.x1 - t - 10) : round1(riser.x + rb), x1: round1(L - t - 8), y: barY, zs: barZ, od: pipeOd };
  const barStart = chamber ? bar.x0 : round1(bar.x0 - socketDepth);     // left end of the pipe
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
    standH: p.outletStandH,
    yRun: -(tankH - 36),      // axis of the horizontal run, 36 mm above the tank bottom
    run: 120,                 // length of the horizontal run
    yElbow: barY
  };
  const plumb = {
    nBars, socketOd, socketDepth, rb,
    barLen: round1(bar.x1 - barStart), barStart,
    elbows: nBars === 1 ? 1 : 0,
    caps: nBars,
    down
  };
  // ---- Bought-in parts: one list for the 3D labels, the shopping table and the print. `at` is
  // where the label sits in the box frame; `kind` separates pipes from fittings for the display.
  const pumpY = -(tankH - 70), pumpZ = pumpY - 32;
  const skX = riser.x + 20, skZ = outlet.z + 96, surf = -(tankH - tankWater);
  const cm = (mm) => Math.ceil(mm / 50) * 5;
  const riserTopY = chamber ? chamber.y0 + t : barY - rb, downLen = t + p.outletStandH - (down.yRun + rb) + socketDepth;
  const skLen = surf + 6 - pumpZ;
  const skOd = 20;                           // the skimmer branch at the pump intake: 20 is the common size
  const fittings = [
    { n: 1, kind: 'fit', key: 'pump', name: '水泵', spec: `装机目标 ${flow} L/h`, qty: 1, where: '缸内左后角，箱体左管槽下方', note: `从鱼缸水面到雨淋管的静扬程约 ${round1(barY + tankH - tankWater)} mm；按泵曲线计入管损后选型，装好后实测调到目标流量`, buy: '潜水泵', at: [riser.x + 20, pumpZ, riser.z] },
    { n: 2, kind: 'pipe', key: 'riser', name: '立管', spec: `外径 ${pipeOd}，约 ${cm(riserTopY - pumpY)} cm`, qty: 1, where: '水泵转接头上面，到分水盒底板', note: '装好后按实际长度截取' + (chamber ? '；上口穿过分水盒底板，与板面齐平，管边一圈在盒内用中性硅酮胶封严' : ''), buy: `直管 外径 ${pipeOd}，1 米`, at: [riser.x, (pumpY + riserTopY) / 2, riser.z] },
    chamber
      ? { n: 3, kind: 'made', key: 'chamber', name: '分水盒', spec: '亚克力 5 块板', qty: 1, where: '箱体左端内侧，雨淋区', note: '随箱体由厂家加工，不用另买；顶板用中性硅酮胶封', buy: '', at: [chamber.x0 + chamber.len / 2, chamber.y0 + chamber.hgt / 2, chamber.z0 + chamber.wid / 2] }
      : { n: 3, kind: 'fit', key: 'elbowUp', name: '弯头（上水）', spec: `90°，内径 ${pipeOd}`, qty: 1, where: '立管上端，转向雨淋管', note: `承口外径不超过 ${socketOd} mm，立板耳孔按它留`, buy: `90度弯头 内径 ${pipeOd}`, at: [riser.x + rb / 2, barY - rb / 2, riser.z] },
    { n: 4, kind: 'pipe', key: 'bar', name: '雨淋管', spec: `外径 ${pipeOd}，长 ${plumb.barLen} mm，每根 ${rain.perBar} 个 Ø${rain.holeD} 孔`, qty: nBars, where: nBars === 2 ? '雨淋区，前后各一根' : '雨淋区，居中一根', note: '按钻孔图在管子最低点钻孔' + (chamber ? '；左端插进分水盒，右端穿进右立板的耳孔' : '；右端穿进右立板的耳孔'), buy: `直管 外径 ${pipeOd}，1 米`, at: [bar.x0 + (bar.x1 - bar.x0) * 0.6, barY, barZ[barZ.length - 1]] },
    { n: 5, kind: 'fit', key: 'cap', name: '管堵', spec: `内径 ${pipeOd}（插外径 ${pipeOd} 的管）`, qty: nBars, where: '雨淋管右端，右水槽内', note: '封住管尾，不让水从管尾直接流进右水槽', buy: `堵头 内径 ${pipeOd}`, at: [bar.x1 - 4, barY, barZ[barZ.length - 1]] },
    { n: 6, kind: 'pipe', key: 'down', name: '主回水管（含正常立管）', spec: `外径 ${downOd}，上口高 ${p.outletStandH} mm`, qty: 1, where: '底板右端下水孔，向下到缸底附近', note: `同一根管穿过底板并向上延伸 ${p.outletStandH} mm，开口边缘设定底仓正常水位；管边与底板间用中性硅酮胶封严，下端插进弯头`, buy: `直管 外径 ${downOd}，1 米`, at: [down.x, (t + p.outletStandH + down.yRun) / 2, down.z] },
    { n: 7, kind: 'fit', key: 'elbowDown', name: '弯头（下水）', spec: `90°，内径 ${downOd}`, qty: 1, where: '下水管下端，转向水泵一侧', note: '先用它摆出贴底那一段的方向，再量再锯', buy: `90度弯头 内径 ${downOd}`, at: [down.x - rb / 2, down.yRun + rb / 2, down.z] },
    { n: 8, kind: 'pipe', key: 'run', name: '水平段', spec: `外径 ${downOd}，约 ${Math.ceil((down.run + socketDepth) / 5) * 5} mm`, qty: 1, where: '弯头之后，贴着缸底', note: '用下水管同一根料裁', buy: `用外径 ${downOd} 直管的余料裁`, at: [down.x - rb - down.run / 2, down.yRun, down.z] },
    { n: 9, kind: 'fit', key: 'nozzle', name: '喷口', spec: `堵头 内径 ${downOd}，正中钻 Ø${nozzleId} 孔`, qty: 1, where: '水平段末端', note: '买 2 个，钻坏 1 个还有备用。装在水平段末端，孔朝向水泵', buy: `堵头 内径 ${downOd}`, at: [down.x - rb - down.run - 6, down.yRun, down.z] },
    ...stands.map((z, k) => ({ n: 10, kind: 'pipe', key: 'stand', name: '应急溢流管', spec: `外径 ${downOd}，长 ${p.standH + t} mm`, qty: k === 0 ? 2 : 0, where: '右水槽底板上，主回水管两侧', note: `管口高出底板上表面 ${p.standH} mm；下端顶到孔底，所以长度要加上底板的 ${t} mm。孔里涂中性硅酮胶；主回水堵塞时这两路各自回缸`, buy: '用下水管余料，不用另买', at: [outlet.x, p.standH / 2, z] })),
    // optional: the surface skimmer branch, inside the tank. Its size follows the pump intake.
    { n: 11, kind: 'fit', key: 'skTee', name: '进水三通', spec: `内径 ${skOd}`, qty: 1, where: '水泵进水口', note: '除油膜分支，可选。规格按水泵进水口定', buy: `三通 内径 ${skOd}`, opt: true, at: [skX, pumpZ, skZ] },
    { n: 12, kind: 'fit', key: 'skValve', name: '微调阀', spec: `内径 ${skOd}`, qty: 1, where: '下进水一路', note: '关小它，水改从水面进。微调阀只能调小，关不死', buy: `微调阀 内径 ${skOd}`, opt: true, at: [skX + 44, pumpZ, skZ] },
    { n: 13, kind: 'fit', key: 'skStrainer', name: '进水帽', spec: `内径 ${skOd}`, qty: 1, where: '下进水口', note: '用水泵原配的进水网也可以', buy: `进水帽 内径 ${skOd}`, opt: true, at: [skX + 86, pumpZ, skZ] },
    { n: 14, kind: 'pipe', key: 'skPipe', name: '水面进水管', spec: `外径 25，约 ${cm(skLen)} cm`, qty: 1, where: '上进水一路，从三通到水面', note: '上口接除油膜头，装好后按水面高度截取；外径要和除油膜头对得上', buy: pipeOd === 25 ? '直管 外径 25，用立管的余料' : '直管 外径 25，1 米', opt: true, at: [skX, (pumpZ + surf) / 2, skZ] },
    { n: 15, kind: 'fit', key: 'skHead', name: '除油膜头', spec: '接外径 25 管', qty: 1, where: '水面', note: '浮动式的自己贴着水面；花篮式的不会浮，要调管子高度，让花篮的齿刚好跨在水面上', buy: '除油膜头或除油膜花篮，接外径 25 管', opt: true, at: [skX, surf + 4, skZ] },
    { n: 16, kind: 'cons', key: 'glue', name: 'PVC 胶水', spec: '一小罐', qty: 1, where: '所有承插接口', note: '弯头、管堵、水平段都要粘牢', buy: 'u-pvc水管专用胶' },
    { n: 17, kind: 'cons', key: 'seal', name: '中性硅酮胶', spec: '一支', qty: 1, where: '分水盒顶板；立管与分水盒底板、雨淋管与分水盒右板、下水管和溢流短管与箱体底板之间的缝', note: '管件店里通常没有，五金店或鱼店买；不要用酸性胶', buy: '中性硅酮密封胶' },
    { n: 18, kind: 'cons', key: 'pad', name: '垫块', spec: '厚约 8 mm', qty: 4, where: '箱底四角', note: '给走线的电线留出高度', buy: '橡胶垫块或亚克力余料' },
    { n: 19, kind: 'fit', key: 'pumpLink', name: '水泵转接头', spec: `直通 内径 ${pipeOd}，加宝塔转接 ${pipeOd} 转软管`, qty: 1, where: '水泵出水口与立管下端之间', note: '水泵出水口多是软管接头：先量它接的软管内径（常见 12 或 16 mm），按这个选宝塔转接头。中间接一小段软管，立管的位置就不受水泵位置影响', buy: `直通 内径 ${pipeOd}，加宝塔转接 ${pipeOd}×软管内径` },
    { n: 20, kind: 'cons', key: 'sucker', name: '管夹吸盘', spec: `${pipeOd}mm 和 ${downOd}mm 各一包，4 个装`, qty: 2, where: '立管 1 个，下水管 2 个', note: '把管子吸在缸后玻璃上；回水口对着玻璃或缸底缓流，避免直冲鱼体', buy: `吸盘 4 个装，${pipeOd}mm 和 ${downOd}mm` },
    { n: 21, kind: 'cons', key: 'sumpBasket', name: '底仓生化网篮', spec: `约 ${fmt(zoneW - 24)} × ${fmt(Dd - 2 * tt - 8)} × ${p.sumpMediaDepth} mm`, qty: 1, where: '最低层抽屉下方，底部湿式培菌仓', note: `装松散生化滤材，篮高 ${p.sumpMediaDepth} mm；四周留过水缝，不能盖住右侧回水管与两根应急溢流管；提篮后可吸走沉积粪便`, buy: '可提拉的塑料滤材篮或打孔篮' }
  ];
  plumb.fittings = fittings;
  plumb.pump = { x: riser.x + 20, yTop: pumpY, z: riser.z };
  plumb.sk = { x: skX, y: pumpZ, z: skZ, surface: surf };

  const Q = flow / 3600 * 1e-3;            // m^3/s
  const aPipe = Math.PI * (pipeId * 1e-3) ** 2 / 4;
  const ratio = nHoles * holeD * holeD / (nBars * pipeId * pipeId);     // holes per bar over its bore
  const vPipe = (Q / nBars) / aPipe;        // m/s in one rain bar
  const jetV = Q / (nHoles * Math.PI * (holeD * 1e-3) ** 2 / 4 * 0.62); // m/s out of a hole
  const headMm = jetV * jetV / (2 * G) * 1000; // water head inside a rain bar

  // Level in the right channel at this flow, over the single down pipe inlet. Below the bore
  // it acts as a weir, above it as an orifice; solve by bisection on the weir curve (the cautious one).
  const Lw = Math.PI * downId * 1e-3;
  const outletHead = (Q / ((2 / 3) * 0.6 * Math.sqrt(2 * G) * Lw)) ** (2 / 3) * 1000;
  const outletLevel = round1(p.outletStandH + outletHead);
  const floorClear = p.sill - t;              // floor top to the underside of the lowest slide frame

  // If the down pipe blocks, the two stubs take the whole flow: level = stub height + weir head.
  const hStand = (Q / ((2 / 3) * 0.6 * Math.sqrt(2 * G) * 2 * Math.PI * downId * 1e-3)) ** (2 / 3) * 1000;
  const failLevel = round1(p.standH + hStand);

  // Nozzle at the tank bottom: its head loss must fit between the tank water line and the box floor.
  const vNoz = Q / (Math.PI * (nozzleId * 1e-3) ** 2 / 4);
  const nozzleHead = round1(3.5 * vNoz * vNoz / (2 * G) * 1000);
  const nozzleRoom = round1((tankH - tankWater) + t + outletLevel); // sump surface to the aquarium free surface

  // Film depth on the floor at the far end of the bottom tray: laminar sheet flow toward the
  // outlet, water arriving uniformly over the tray footprint.
  const Lf = (zoneW - 2 * g - 2 * tt) * 1e-3;
  const iRate = Q / (Lf * (Dd - 2 * tt) * 1e-3);   // m/s per m^2 of floor
  const film = (6 * 1e-3 * iRate / (1000 * G) * Lf * Lf) ** 0.25 * 1000; // mm
  const sumpArea = (zoneW + cw) * Math.max(0, Di - 2 * t);
  const sumpWaterL = round1(sumpArea * outletLevel / 1e6);
  const sumpEmergencyL = round1(sumpArea * failLevel / 1e6);
  const sumpBasketW = Math.max(0, zoneW - 24), sumpBasketD = Math.max(0, Dd - 2 * tt - 8);
  const sumpMediaVol = round1(sumpBasketW * sumpBasketD * p.sumpMediaDepth / 1e6);

  if (ratio > 0.95) warn.push('雨淋管孔总面积偏大，沿程出水会不均，建议加大管径或减少孔数');
  if (vPipe > 0.6) warn.push(`雨淋管内流速 ${vPipe.toFixed(2)} m/s 偏高，建议用大一档管径`);
  if (stands.some((z) => z - downOd / 2 < t + 1 || z + downOd / 2 > W - t - 1)) errors.push('箱体深度放不下下水管孔和两个溢流孔：请加宽箱体，或换小一号下水管');
  if (outletLevel > p.standH + 0.5) warn.push(`正常水位 ${outletLevel} mm 已高过应急溢流管口 ${p.standH} mm；部分水会走应急回水，需加高应急管口或降低实测流量`);
  if (failLevel > floorClear - 3) warn.push(`主回水堵住时应急水位约 ${failLevel} mm，已接近最低滑道框下沿 ${floorClear} mm；加高挡水沿或降低实测流量，并做实物堵塞试验`);
  if (outletLevel > p.sill - 4) warn.push(`右水槽水位约 ${outletLevel} mm，接近挡水沿 ${p.sill} mm`);
  if (p.gT < 10) warn.push('抠手缝不到 10 mm，手指伸不进去');
  // A drawer whose bottom is fully clogged: the whole flow leaves through its overflow holes. Up
  // to their tops they act as a weir on the hole bottoms (the cautious curve), above that as
  // orifices on their centres. How far the level then stays below the drawer rim, which is the
  // height of the splash wall that stands between the water and the finger hold:
  const weirHead = (len) => (Q / ((2 / 3) * 0.6 * Math.sqrt(2 * G) * len)) ** (2 / 3) * 1000;
  const orfHead = (area) => (Q / (0.6 * area * Math.sqrt(2 * G))) ** 2 * 1000;
  const floodBelow = (n) => {
    const hw = weirHead(n * ovD * 1e-3);
    return round1(hw <= ovD ? p.ovDrop + ovD / 2 - hw : p.ovDrop - Math.max(ovD / 2, orfHead(n * Math.PI * (ovD * 1e-3) ** 2 / 4)));
  };
  const trayFlood = floodBelow(nOv), trayFloodHalf = floodBelow(Math.floor(nOv / 2));
  if (trayFlood < 3) warn.push(`抽屉底完全堵死时，按所填流量抽屉里的水会涨到离上沿 ${trayFlood} mm，太贴近抠手缝：请加高开口或换小泵`);
  if (trayFloodHalf < 0) warn.push('后板溢流孔有一半被滤材挡住时，按所填流量水会漫过抽屉上沿：滤材少放一些，或降低实测流量');
  else if (trayFloodHalf < 5) warn.push(`后板溢流孔有一半被挡时，水位只比抽屉上沿低 ${trayFloodHalf} mm；余量很小，需降低实测流量或通过实物堵塞试验确认`);
  // and should water ever go over a drawer's rim, the drains of its finger recess must take it
  const drainCap = Math.round(0.6 * nDrain * Math.PI * (drainD * 1e-3) ** 2 / 4 * Math.sqrt(2 * G * Math.max(0, trays[trays.length - 1].inner - 4) * 1e-3) * 3.6e6);
  if (drainCap < flow) warn.push(`抽屉抠手位里的排水孔最多排 ${drainCap} L/h，小于水泵流量：请加多排水孔`);
  if (outletLevel > floorClear - 3) warn.push(`底仓正常水位约 ${outletLevel} mm，接近最低滑道框下沿（底板上方 ${floorClear} mm），请降低水位或加高滑道框`);
  if (p.sumpMediaDepth > outletLevel - 5) warn.push(`底仓网篮滤材高 ${p.sumpMediaDepth} mm，正常水面仅高出 ${round1(outletLevel - p.sumpMediaDepth)} mm；请降低滤材层或提高正常水位`);
  if (film > floorClear - 3) warn.push(`底板远端水膜约 ${film.toFixed(1)} mm，接近最下层滑道框的下沿，建议加高挡水沿`);
  if (barY - socketOd / 2 - z6 < 8) warn.push('弯头承口距上层抽屉上沿不足 8 mm，请加高雨淋区');
  if (z7 - (barY + socketOd / 2) < 5) warn.push('弯头承口距顶盖不足 5 mm，请加高雨淋区');
  if (barY + holeL / 2 > z7 - tabClear - 4) warn.push('立板耳孔上沿离耳顶不足 4 mm，请加高雨淋区');
  if (barY - holeL / 2 < z6 + 4) warn.push('立板耳孔下沿离上层抽屉上沿不足 4 mm，请加高雨淋区');
  if (nozzleHead > nozzleRoom - 8) warn.push(`喷口水头约 ${nozzleHead} mm，缸水面到箱底只有 ${nozzleRoom} mm，下水管会回灌进箱体，请加大喷口`);
  if (chamber && (chamber.z0 < t + 3 || chamber.z0 + chamber.wid > W - t - 3)) warn.push('箱体深度放不下分水盒，两条雨淋管改不了一转二：请加宽箱体，或雨淋管选单排');
  if (chamber && chamber.hgt > Rz - 2) errors.push(`雨淋区净高放不下分水盒，至少 ${fmt(chamber.hgt + 2)} mm`);

  // ---- Drawer structure under the media load. Wet ceramic rings at 0.75 kg/L are the heaviest
  // media anyone is likely to use. The tray bottom is a plate on four bonded edges.
  const trayIn0 = { w: bw, d: mediaD };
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
    pressM: Math.round(30 * bb / 4 / (Iw * 1e-12 / tb) / 1e5) / 10                 // MPa under that press; screening estimate only
  };

  // ---- Volumes and masses
  const trayIn = { w: bw, d: mediaD, h: trays[trays.length - 1].inner };
  const bedVol = round1(trayIn.w * trayIn.d * p.mediaDepth / 1e6); // litres
  const acrylicKg = round1(parts.filter((q) => q.group === 'body').reduce((s, q) => s + q.mass, 0)
    + 3 * parts.filter((q) => q.group === 'tray' && q.layer === 0).reduce((s, q) => s + q.mass, 0));
  const mediaKg = round1(bedVol * 2 * 0.7 + bedVol * 0.06 + sumpMediaVol * 0.7);
  const turnover = round1(flow / p.tankVolumeL);
  const staticLiftMm = round1(barY + tankH - tankWater);
  const dims = {
    L, W, H: round1(H), t, tt, g, gB: p.gB, topClear: p.topClear, fitC, sill: p.sill, floorClear, outletStandH: p.outletStandH, standH: p.standH, stubLen: p.standH + t, stands, failLevel, sumpBasketW, sumpBasketD, sumpMediaVol, sumpArea, yLeg: trays.map((tr) => tr.yLeg), yFront: trays.map((tr) => tr.yFront), legH, legLen, Rz, cw, Di, Li, zoneX0, zoneX1, zoneW, railW,
    divL0, divL1, z1, z2, z3, z4, z5, z6, z7, hDiv, tabClear, openLo, shelfTop, Oh: p.Oh,
    Wd, Dd, Hd: trays.map((tr) => tr.Hd), Hs: trays.map((tr) => tr.Hs), rim: trays.map((tr) => tr.rim), ov: trays.map((tr) => tr.ov), legs: trays.map((tr) => tr.leg), trayIn, riserHole, outletD: downOd, outletHole: outHole, socketOd, socketDepth, rb,
    trayGrid, bar, barLen: round1(bar.x1 - bar.x0), rain, riser, outlet, plumb, down, chamber, struct, gT: p.gT, backDrop: p.backDrop, ovDrop: p.ovDrop, ovD, nOv, nDrain, recess: p.recess,
    holeL, holeR, cableNotch, drainNotch, pipeOd, pipeId, nBars
  };
  return {
    p, dims, parts, trays,
    checks: { flow, turnover, staticLiftMm, vPipe: r1(vPipe), ratio: Math.round(ratio * 100) / 100, headMm: round1(headMm), jetV: round1(jetV), outletLevel, failLevel, failClear: round1(floorClear - failLevel), sumpWaterL, sumpEmergencyL, sumpMediaVol, film: round1(film), vNoz: r1(vNoz), nozzleHead, nozzleRoom, bedVol, acrylicKg, mediaKg, totalKg: round1(acrylicKg + mediaKg), trayFlood, trayFloodHalf, drainCap, struct },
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

// A part id as it is written everywhere: three characters, a size letter in lower case (B01b)
export const pid = (id) => (/^[A-Z][0-9]{2}[a-z]$/.test(id) ? id : id.toUpperCase());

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

