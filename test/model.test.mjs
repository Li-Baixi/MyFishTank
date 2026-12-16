// Dimensional self-consistency checks for the parametric model. Run: node test/model.test.mjs
import { build, uniqueParts } from '../model.js';

let failed = 0;
const ok = (cond, msg) => { if (!cond) { failed++; console.log('  FAIL ' + msg); } };
const near = (a, b, tol = 0.05) => Math.abs(a - b) <= tol;

// world AABB of a placed part
function aabb(q) {
  const { U, V, N, origin } = q.fr;
  const pts = [];
  for (const n of [0, q.th]) for (const [a, b] of [[0, 0], [q.w, 0], [0, q.h], [q.w, q.h]]) {
    pts.push([0, 1, 2].map((i) => origin[i] + a * U[i] + b * V[i] + n * N[i]));
  }
  const lo = [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i])));
  const hi = [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i])));
  return { lo, hi };
}
const overlap = (A, B) => [0, 1, 2].every((i) => A.lo[i] < B.hi[i] - 1e-6 && B.lo[i] < A.hi[i] - 1e-6);

function check(p, label) {
  const D = build(p);
  const d = D.dims;
  console.log(`\n[${label}] ${d.L} x ${d.W} x ${d.H} mm, errors: ${D.errors.length}, warnings: ${D.warn.length}`);
  D.errors.forEach((e) => console.log('  error: ' + e));
  D.warn.forEach((e) => console.log('  warn: ' + e));
  ok(D.errors.length === 0, label + ': model reports errors');

  // stack-up: openings and shelves fill the front wall exactly between floor and rain zone
  ok(near(d.z6 + d.Rz + d.t, d.H), 'height stack-up');
  ok(near(d.zoneX0, d.railW) && near(d.zoneX1 + d.railW, d.L), 'stiles equal at both ends');

  // trays fit their opening with the reveal gap, legs stand 1 mm above the shelf, front flush
  D.trays.forEach((tr) => {
    ok(near(tr.Wd + 2 * d.g, d.zoneW), 'tray width + gaps = opening width');
    ok(near(tr.Hd + 2 * d.g, tr.openH), 'tray height + gaps = opening height');
    ok(near(d.Dd, d.Di + d.t - 1), 'tray depth = inner depth + front wall - 1');
    ok(tr.inner >= 20, 'tray inner height >= 20');
  });
  const trayParts = D.parts.filter((q) => q.group === 'tray');
  trayParts.forEach((q) => {
    const b = aabb(q);
    ok(b.lo[2] >= -1e-6 && b.hi[2] <= d.W + 1e-6, `${q.id} within depth`);
    ok(b.lo[0] >= d.zoneX0 + d.g - 1e-6 && b.hi[0] <= d.zoneX1 - d.g + 1e-6, `${q.id} within opening width`);
  });
  // the tray, assembled, is one closed box: no two tray parts of a layer overlap
  for (let i = 0; i < trayParts.length; i++) for (let j = i + 1; j < trayParts.length; j++) {
    const a = trayParts[i], b = trayParts[j];
    if (a.layer === b.layer) ok(!overlap(aabb(a), aabb(b)), `tray parts ${a.id}/${b.id} overlap (layer ${a.layer})`);
  }

  // closed drawers must clear the fixed body: shelves above them, floor and rear wall behind them
  const around = D.parts.filter((q) => q.group === 'body' && !q.loose && !q.tiny && q.id !== 'A02');
  trayParts.forEach((a) => around.forEach((b) => ok(!overlap(aabb(a), aabb(b)), `tray part ${a.id} (layer ${a.layer}) hits body part ${b.id}`)));
  // each shelf sits exactly between two openings
  [0, 1].forEach((i) => {
    const s = D.parts.find((q) => q.id === 'A06' && q.layer === i + 1), b = aabb(s);
    ok(near(b.lo[1], D.dims.openLo[i] + D.dims.Oh[i]) && near(b.hi[1], D.dims.openLo[i + 1]), `shelf ${i + 1} between its openings`);
  });
  // body: fixed parts must not overlap each other (touching is fine)
  const body = D.parts.filter((q) => q.group === 'body' && !q.loose && !q.tiny);
  for (let i = 0; i < body.length; i++) for (let j = i + 1; j < body.length; j++) {
    ok(!overlap(aabb(body[i]), aabb(body[j])), `body parts ${body[i].id}/${body[j].id} overlap`);
  }
  body.forEach((q) => {
    const b = aabb(q);
    ok(b.lo[0] >= -1e-6 && b.hi[0] <= d.L + 1e-6 && b.lo[1] >= -1e-6 && b.hi[1] <= d.H + 1e-6 && b.lo[2] >= -1e-6 && b.hi[2] <= d.W + 1e-6, `${q.id} inside the box`);
  });
  // lid rests on the stops and is flush with the top
  const lid = D.parts.find((q) => q.id === 'A09');
  ok(near(aabb(lid).hi[1], d.H), 'lid flush with the top');
  D.parts.filter((q) => q.tiny).forEach((s) => { const b = aabb(s); ok(near(b.hi[1], d.z7) && b.lo[1] >= d.z6, 'stop under the lid, in the rain zone'); });

  // holes: every hole inside its sheet with at least 2 mm to the edge
  D.parts.forEach((q) => q.holes.forEach((h, k) => {
    const [x0, x1, y0, y1] = h.k === 'c' ? [h.x - h.d / 2, h.x + h.d / 2, h.y - h.d / 2, h.y + h.d / 2] : [h.x, h.x + h.w, h.y, h.y + h.h];
    const tabFlag = (q.id === 'A07' || q.id === 'A08') && D.warn.some((w) => w.includes('耳孔'));
    ok(tabFlag || (x0 >= 2 && x1 <= q.w - 2 && y0 >= 2 && y1 <= q.h - 2), `${q.id} hole ${k} too close to the sheet edge`);
    if (h.k === 'c') ok(h.d > 0, 'hole diameter');
  }));

  // openings of the front wall do not run into each other or the sheet edge
  const front = D.parts.find((q) => q.id === 'A02');
  const openings = front.holes.filter((h) => h.k === 'r' && h.h >= 30);
  ok(openings.length === 3, 'three openings');
  openings.slice(1).forEach((o, k) => ok(o.y >= openings[k].y + openings[k].h + 4, 'shelf thickness between openings'));

  // ---- water way: riser, chamber, bars, trays, floor, drain notch, down pipe
  ok(d.riserHole < d.cw && d.outletD < d.cw, 'holes narrower than the channel');
  ok(d.riser.x - d.riserHole / 2 >= d.t && d.riser.x + d.riserHole / 2 <= d.divL0 && d.riser.z - d.riserHole / 2 >= d.t && d.riser.z + d.riserHole / 2 <= d.W - d.t, 'riser hole inside the left channel');
  d.bar.zs.forEach((z) => ok(z > d.W - d.Dd + d.tt && z < d.W - d.tt, 'rain bar over the tray'));
  ok(d.outlet.x - d.outletD / 2 >= d.L - d.t - d.cw && d.outlet.x + d.outletD / 2 <= d.L - d.t && d.outlet.z - d.outletD / 2 >= d.t && d.outlet.z + d.outletD / 2 <= d.W - d.t, 'down pipe hole inside the right channel');
  ok(d.rain.firstX > d.zoneX0 && d.rain.lastX < d.zoneX1, 'rain bar holes over the tray zone');
  ok(d.bar.x0 >= d.t + 20 - 1e-6 && d.bar.x1 < d.L - d.t, 'rain bar runs from its left support to inside the right channel');
  // the right divider carries the right end of every bar
  const rd = D.parts.find((q) => q.id === 'A08'), ld = D.parts.find((q) => q.id === 'A07'), top = d.z7 - d.tabClear;
  ok(rd.holes.length === d.nBars && rd.holes.every((h) => h.d === d.holeR), 'right divider carries every rain bar');
  rd.holes.forEach((h) => ok(h.x - h.d / 2 >= 3 && h.x + h.d / 2 <= rd.w - 3 && h.y - h.d / 2 >= d.z6 - d.t + 2 && h.y + h.d / 2 <= top - d.t - 3, 'right divider tab hole clear of the tab edges'));
  if (d.nBars === 1) {
    ok(ld.holes.length === 1 && ld.holes[0].d === d.holeL, 'a single bar is fed through the left divider tab');
    ok(d.bar.y - d.socketOd / 2 - d.z6 >= 8 && d.z7 - (d.bar.y + d.socketOd / 2) >= 5, 'the elbow fits between the top drawer and the lid');
  } else {
    // one riser, a bonded chamber, two bars
    ok(!ld.holes.length && Math.abs(aabb(ld).hi[1] - d.z6) < 0.01, 'left divider stops at the top opening when there is a chamber');
    const c = d.chamber, cp = D.parts.filter((q) => q.sub === 'chamber');
    ok(cp.length === 5, 'the chamber has five panels');
    ok(c.z0 >= d.t + 3 && c.z0 + c.wid <= d.W - d.t - 3 && c.y0 >= d.z6 + 2 && c.y0 + c.hgt <= d.z7 - 2 && c.x1 <= d.zoneX0 + 15, 'chamber inside the rain zone, at the left end');
    for (let a = 0; a < cp.length; a++) for (let b = a + 1; b < cp.length; b++) ok(!overlap(aabb(cp[a]), aabb(cp[b])), 'chamber panels ' + cp[a].id + '/' + cp[b].id + ' overlap');
    const right = cp.find((q) => q.id === 'C05');
    ok(right.holes.length === 2 && d.bar.zs.every((z, k) => near(right.holes[k].x + c.z0, z) && near(right.holes[k].y + c.y0, d.bar.y)), 'the chamber hands out both bars at their places');
    ok(near(cp.find((q) => q.id === 'C01').holes[0].x + d.t, d.riser.x) && near(d.bar.x0, c.x1 - d.t), 'the riser enters the chamber, the bars leave through its right panel');
    ok(Math.abs(aabb(cp[0]).lo[0] - d.t) < 0.01 && c.x1 >= d.divL1, 'the chamber closes the top of the left channel');
  }
  // the way out for the water: the right divider is open at the bottom, higher than the tray legs
  ok(rd.notch && rd.notch.h >= d.legH + 1 && rd.notch.x >= 10 && rd.notch.x + rd.notch.w <= rd.w - 10, 'right divider has the drain notch');
  ok(!ld.notch, 'left divider stays closed');
  // cable notch in the rear wall, under the left channel
  const rw = D.parts.find((q) => q.id === 'A03');
  ok(rw.notch && rw.notch.x >= d.t && rw.notch.x + rw.notch.w <= d.divL0 && rw.notch.h >= 10, 'cable notch under the left channel');
  ok(D.checks.nozzleHead <= D.checks.nozzleRoom - 8 || D.warn.some((w) => w.includes('喷口')), 'nozzle head fits, or the model flags it');

  // ---- drawers: two side walls each, standing on the floor or on the side members of a frame
  D.trays.forEach((tr) => {
    const walls = D.parts.filter((q) => q.id === 'B03' && q.layer === tr.i);
    ok(walls.length === 2 && walls.some((q) => q.side === 'L') && walls.some((q) => q.side === 'R'), 'drawer ' + tr.i + ' has a left and a right side wall');
    const [wl, wr] = [walls.find((q) => q.side === 'L'), walls.find((q) => q.side === 'R')].map((q) => aabb(q));
    ok(near(wl.lo[0], d.zoneX0 + d.g) && near(wr.hi[0], d.zoneX1 - d.g) && wl.hi[0] - wl.lo[0] >= 2, 'the two side walls sit at the two sides of the drawer');
    const back = D.parts.filter((q) => q.id === 'B04' && q.layer === tr.i).map(aabb)[0];
    ok(near(d.Hd[tr.i] - (back.hi[1] - tr.yLo), d.airGap - d.g), 'the back wall leaves the air slot above it');
    const front = D.parts.filter((q) => q.id === 'B01' && q.layer === tr.i).map(aabb)[0];
    ok(near(front.hi[1] - front.lo[1], d.Hd[tr.i]), 'the front panel fills the opening height less the gaps');
    if (tr.i === 0) ok(near(wl.lo[1], tr.yLo + d.g), 'bottom drawer stands on the floor');
    else {
      const fr = D.parts.find((q) => q.id === 'A06' && q.layer === tr.i), fb = aabb(fr);
      ok(near(wl.lo[1], fb.hi[1] + d.g), 'drawer ' + tr.i + ' stands on its frame');
      // the four legs land on the side members, along the whole depth they sweep
      [wl, wr].forEach((wb) => {
        const u0 = wb.lo[0] - d.zoneX0, u1 = wb.hi[0] - d.zoneX0;
        ok(u0 >= 0 && u1 <= 12 + 1e-6 || u0 >= d.zoneW - 12 - 1e-6 && u1 <= d.zoneW + 1e-6, 'legs stay on a side member of the frame');
      });
      fr.holes.forEach((h) => {
        const inSide = (h.x >= 3 && h.x <= 9) || (h.x >= d.zoneW - 9 && h.x <= d.zoneW - 3), inFront = h.y >= d.Di - 14 + 4 && h.y <= d.Di - 4;
        ok((inSide && h.y <= d.Di - 14) || (inFront && h.x >= 12 + 4 && h.x <= d.zoneW - 16), 'frame drain holes sit in the members, not in the open window');
      });
    }
  });
  ok(D.checks.struct.edgeM < D.checks.struct.creepM / 10, 'drawer bottom far below the creep threshold under the media');
  ok(D.checks.struct.pressM < D.checks.struct.creepM || D.warn.some((w) => w.includes('抽屉板加厚')), 'drawer bottom under a hand press: safe, or flagged');
  if (d.overflow) {
    ok(d.overflow.y > d.z6 && d.overflow.y + d.overflow.h < d.z7 - 6 && d.overflow.x > d.zoneX0 && d.overflow.x + d.overflow.w < d.zoneX1, 'overflow slot inside the top rail, over the tray zone');
    ok(D.checks.ovCap >= D.checks.flow, 'overflow slot passes the pump flow');
  }

  // numbers are finite
  Object.values(D.checks).filter((v) => typeof v !== 'object').forEach((v) => ok(Number.isFinite(v), 'finite check value'));
  Object.values(D.checks.struct).forEach((v) => ok(Number.isFinite(v), 'finite structure value'));
  return D;
}

const base = check({}, 'default 450x180');
const c = base.checks;
console.log('  checks', JSON.stringify(c));
console.log('  parts', uniqueParts(base.parts).map((q) => `${q.id} x${q.qty} ${q.w}x${q.h}x${q.th}`).join(' | '));

// expected values for the default design
ok(base.dims.H === 284, 'default height 284');
ok(near(c.vPipe, 0.241, 0.005), 'rain bar velocity ~0.24 m/s');
ok(base.dims.bar.zs.length === 2 && base.dims.outletD === 32, 'two rain bars, one down pipe hole');
ok(near(c.vNoz, 0.368, 0.02), 'nozzle jet ~0.37 m/s');
ok(near(base.trays[0].inner, 51, 0.01), 'tray inner height 51 mm');
ok(uniqueParts(base.parts).find((q) => q.id === 'B03').qty === 6, 'six drawer side walls in the cut list');
ok(uniqueParts(base.parts).filter((q) => q.th !== 5).length === 0, 'every part is cut from 5 mm sheet');
ok(base.dims.rain.n === 26 && near(c.ratio, 0.36, 0.01), '26 holes, ratio 0.36');
ok(c.outletLevel < base.dims.legH - 2, 'outlet level below the drainage gap');
  uniqueParts(base.parts).forEach((q) => ok(q.mass >= 0.001 && Number.isFinite(q.mass), q.id + ' has a positive mass in grams'));
ok(c.film < base.dims.legH - 2, 'film below the drainage gap');

const variants = [
  ['width 150', { W: 150 }],
  ['body 8 mm', { t: 8 }],
  ['tray 5 mm', { tt: 5 }],
  ['tray 3 mm', { tt: 3 }],
  ['unequal layers', { Oh: [70, 62, 58] }],
  ['pipe 20', { pipeOd: 20 }],
  ['pipe 32', { pipeOd: 32 }],
  ['flow 300', { flow: 300 }],
  ['flow 1200', { flow: 1200 }],
  ['tall rain zone', { Rz: 70 }],
  ['no overflow', { overflow: false }],
  ['single bar', { bars: 1 }],
  ['4 mm trays', { tt: 4 }],
  ['no vents', { vents: false }],
  ['down pipe DN20', { downOd: 25, nozzleId: 18 }],
  ['down pipe DN32', { downOd: 40, nozzleId: 28 }],
  ['150 + 8mm + pipe 32', { W: 150, t: 8, pipeOd: 32, Oh: [72, 66, 60] }]
];
variants.forEach(([label, v]) => check(v, label));

console.log(failed ? `\n${failed} FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
