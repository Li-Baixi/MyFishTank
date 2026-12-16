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
const wpt = (q, u, v) => [0, 1, 2].map((i) => q.fr.origin[i] + u * q.fr.U[i] + v * q.fr.V[i]);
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

  // trays fit their opening with the reveal gaps, legs stand on the floor or on their frame
  D.trays.forEach((tr) => {
    ok(near(tr.Wd + 2 * d.g, d.zoneW), 'tray width + gaps = opening width');
    ok(near(tr.Hd + d.gB + d.gT, tr.openH), 'tray height + gaps = opening height');
    ok(near(d.Dd, d.Di + d.t - 1), 'tray depth = inner depth + front wall - 1');
    ok(tr.inner >= 20, 'tray inner height >= 20');
    // the whole drawer lies between the lower and the upper edge of its opening, front panel included:
    // it slides out through the opening, in front of the solid sill of the front wall
    D.parts.filter((q) => q.group === 'tray' && q.layer === tr.i).forEach((q) => {
      const b = aabb(q);
      ok(b.lo[1] >= tr.yLo - 1e-6 && b.hi[1] <= tr.yLo + tr.openH + 1e-6, q.id + ' of drawer ' + tr.i + ' lies inside the height of its opening');
    });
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
  // each slide frame lies under an opening: its top face is level with the rail of the front wall
  [0, 1, 2].forEach((i) => {
    const f = D.parts.find((q) => q.id === 'A06' && q.layer === i + 1), b = f ? aabb(f) : null;
    ok(b && near(b.hi[1], D.dims.openLo[i]) && near(b.lo[1], D.dims.openLo[i] - d.t), 'slide frame ' + (i + 1) + ' under its opening, top face level with the front wall rail');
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
  ok(d.riserHole < d.cw && d.outletHole < d.cw, 'holes narrower than the channel');
  ok(d.riser.x - d.riserHole / 2 >= d.t + 2.5 - 1e-6 && d.riser.x + d.riserHole / 2 <= d.divL0 - 2.5 + 1e-6 && d.riser.z - d.riserHole / 2 >= d.t && d.riser.z + d.riserHole / 2 <= d.W - d.t, 'riser hole inside the left channel');
  d.bar.zs.forEach((z) => ok(z > d.W - d.Dd + d.tt && z < d.W - d.tt, 'rain bar over the tray'));
  ok(d.outlet.x - d.outletD / 2 >= d.L - d.t - d.cw && d.outlet.x + d.outletD / 2 <= d.L - d.t && d.outlet.z - d.outletD / 2 >= d.t && d.outlet.z + d.outletD / 2 <= d.W - d.t, 'down pipe hole inside the right channel');
  ok(d.rain.firstX > d.zoneX0 && d.rain.lastX < d.zoneX1, 'rain bar holes over the tray zone');
  ok(d.bar.x0 >= d.t + 20 - 1e-6 && d.bar.x1 < d.L - d.t, 'rain bar runs from its left support to inside the right channel');
  // nothing solid in the way of a rain bar: wherever the bar's box meets a fixed part, that part has a hole for it
  d.bar.zs.forEach((z) => {
    const bar = { lo: [d.bar.x0, d.bar.y - d.pipeOd / 2, z - d.pipeOd / 2], hi: [d.bar.x1, d.bar.y + d.pipeOd / 2, z + d.pipeOd / 2] };
    D.parts.filter((q) => q.group !== 'tray' && !q.loose && !q.tiny).forEach((q) => {
      if (!overlap(bar, aabb(q))) return;
      ok(q.holes.some((h) => h.k === 'c' && h.d >= d.pipeOd + 1 && near(wpt(q, h.x, h.y)[1], d.bar.y) && near(wpt(q, h.x, h.y)[2], z)), q.id + ' is in the way of a rain bar and has no hole for it');
    });
  });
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
    ok(c.z0 >= d.t + 3 && c.z0 + c.wid <= d.W - d.t - 3 && c.y0 >= d.z6 + 0.5 - 1e-6 && c.y0 + c.hgt <= d.z7 - 0.5 + 1e-6 && c.x1 <= d.zoneX0 + 15, 'chamber inside the rain zone, at the left end');
    for (let a = 0; a < cp.length; a++) for (let b = a + 1; b < cp.length; b++) ok(!overlap(aabb(cp[a]), aabb(cp[b])), 'chamber panels ' + cp[a].id + '/' + cp[b].id + ' overlap');
    const right = cp.find((q) => q.id === 'C05');
    ok(right.holes.length === 2 && d.bar.zs.every((z, k) => near(right.holes[k].x + c.z0, z) && near(right.holes[k].y + c.y0, d.bar.y)), 'the chamber hands out both bars at their places');
    ok(near(cp.find((q) => q.id === 'C01').holes[0].x + d.t, d.riser.x) && near(d.bar.x0, c.x1 - d.t - 10), 'the riser enters the chamber, the bars leave through its right panel');
    // the pipes sit in oversize holes, sealed with silicone from inside: the closed panels can
    // always be slipped over the pipes during assembly
    ok(cp.find((q) => q.id === 'C01').holes[0].d >= d.pipeOd + 1 && right.holes.every((h) => h.d >= d.pipeOd + 1 && h.d <= d.pipeOd + 3), 'chamber holes give the pipes room and a silicone joint');
    ok(d.plumb.barLen === d.bar.x1 - d.plumb.barStart && d.plumb.barStart >= d.t + d.t + 5, 'the bar ends inside the chamber, clear of the end wall');
    // the chamber can be built: its right panel goes on last, over the bar ends, from the tray side
    ok(Math.abs(aabb(cp.find((q) => q.id === 'C05')).lo[0] - (c.x1 - d.t)) < 0.01 && c.x1 <= d.zoneX0 + 15, 'the right panel of the chamber faces the tray zone');
    ok(Math.abs(aabb(cp[0]).lo[0] - d.t) < 0.01 && c.x1 >= d.divL1, 'the chamber closes the top of the left channel');
    const cfs = cp.filter((q) => q.id === 'C03').map(aabb);
    ok(cfs.length === 2 && near(Math.max(...cfs.map((b) => b.hi[2])), c.z0 + c.wid) && near(Math.min(...cfs.map((b) => b.lo[2])), c.z0), 'the chamber closes flush with its front and back panels');
  }
  // the way out for the water: the right divider is open at the bottom, higher than the tray legs
  ok(rd.notch && rd.notch.h >= 10 && rd.notch.h + d.t <= d.openLo[0] - d.t + 1e-6 && rd.notch.x >= 10 && rd.notch.x + rd.notch.w <= rd.w - 10, 'right divider has the drain notch, under the lowest slide frame');
  ok(!ld.notch, 'left divider stays closed');
  // cable notch in the rear wall, under the left channel
  const rw = D.parts.find((q) => q.id === 'A03');
  ok(rw.notch && rw.notch.x >= d.t && rw.notch.x + rw.notch.w <= d.divL0 && rw.notch.h >= 10, 'cable notch under the left channel');
  ok(D.checks.nozzleHead <= D.checks.nozzleRoom - 8 || D.warn.some((w) => w.includes('喷口')), 'nozzle head fits, or the model flags it');

  // ---- drawers: two side walls each, standing on the floor or on the side members of a frame
  D.trays.forEach((tr) => {
    const of = (id) => D.parts.filter((q) => q.id === id && q.layer === tr.i);
    const walls = of('B03');
    ok(walls.length === 2 && walls.some((q) => q.side === 'L') && walls.some((q) => q.side === 'R'), 'drawer ' + tr.i + ' has a left and a right side wall');
    const [wl, wr] = [walls.find((q) => q.side === 'L'), walls.find((q) => q.side === 'R')].map((q) => aabb(q));
    ok(near(wl.lo[0], d.zoneX0 + d.g) && near(wr.hi[0], d.zoneX1 - d.g) && wl.hi[0] - wl.lo[0] >= 2, 'the two side walls sit at the two sides of the drawer');
    const backP = of('B04')[0], back = aabb(backP), frontP = of('B01')[0], front = aabb(frontP);
    ok(near(tr.rim - back.hi[1], d.backDrop), 'the back wall stops below the rim');
    ok(near(wl.hi[1], tr.rim) && near(tr.rim - (tr.yLo + tr.openH), -d.topClear) && d.topClear >= 1.5, 'side walls rise to the rim, clear of the opening by topClear');
    ok(near(front.hi[1] - front.lo[1], tr.Hd) && near(tr.rim - front.hi[1], d.gT - d.topClear), 'front panel height: the finger hold is the open gap above it');
    ok(near(front.lo[1] - tr.yLo, d.gB), 'front panel: wide gap below');
    ok(frontP.holes.length === 0, 'nothing passes through a front panel');
    // the splash wall: one per drawer, on the tray bottom, between the side walls, up to the rim,
    // a finger's depth behind the front panel. Everything that can hold water in the drawer (side
    // walls, back wall) ends at or below its top edge, so the finger hold never opens into the tray
    const damP = of('B05'), dam = damP.length ? aabb(damP[0]) : null, bot = aabb(of('B02')[0]);
    ok(damP.length === 1, 'drawer ' + tr.i + ' has one splash wall');
    ok(dam && dam.lo[0] - wl.hi[0] >= 0 && dam.lo[0] - wl.hi[0] <= 1 && wr.lo[0] - dam.hi[0] >= 0 && wr.lo[0] - dam.hi[0] <= 1, 'the splash wall closes the finger hold from side wall to side wall');
    ok(dam && near(dam.hi[1], tr.rim) && near(dam.lo[1], bot.hi[1]), 'the splash wall stands on the tray bottom and rises to the rim');
    ok(dam && near(dam.hi[1], wl.hi[1]) && back.hi[1] <= dam.hi[1] - 1 && dam.hi[1] >= front.hi[1] + d.gT - d.topClear - 0.01, 'no wall of the drawer stands higher than the splash wall, the finger hold lies below its top');
    const rec = front.lo[2] - dam.hi[2];
    ok(near(rec, d.recess) && rec >= 15 && rec <= 40 && dam.lo[2] > d.W - d.Dd + 2 * d.tt + 20, 'the finger recess is a finger deep, in front of the splash wall');
    ok(damP[0].holes.length === 0, 'nothing passes through a splash wall');
    // and its floor drains: a row of holes in the tray bottom, inside the recess strip
    const dr = of('B02')[0].holes.filter((h) => h.label === 'rdrain'), zRear = of('B02')[0].fr.origin[2];
    ok(dr.length === d.nDrain && dr.length >= 2 && dr.every((h) => zRear + h.y - h.d / 2 > dam.hi[2] && zRear + h.y + h.d / 2 < front.lo[2] + d.tt) && dr.every((h, k) => k === 0 || h.x - dr[k - 1].x > 2 * h.d), 'the finger recess drains through its own row of holes');
    // the overflow of a clogged drawer: one row of holes under the top of the back wall, each one
    // too small for filter media, their tops kept below the wall's edge, the row opening most of the wall
    const ov = backP.holes.filter((h) => h.label === 'tovflow');
    ok(backP.holes.length === ov.length && ov.length === d.nOv && ov.length >= 3 && d.nOv * d.ovD >= 0.6 * backP.w, 'a full row of overflow holes in the back wall');
    ok(ov.every((h) => h.d === d.ovD && h.d <= 10 && near(tr.yBot + h.y, tr.ov) && h.y + h.d / 2 <= backP.h - 2 && h.x - h.d / 2 >= 2 && h.x + h.d / 2 <= backP.w - 2) && ov.every((h, k) => k === 0 || h.x - ov[k - 1].x >= d.ovD + 2.5), 'overflow holes where the model says, clear of the wall edges and of each other');
    ok(near(tr.ov + d.ovD / 2, tr.rim) || tr.ov + d.ovD / 2 < tr.rim, 'overflow holes below the rim');
    ok((tr.ov - d.ovD / 2) - (tr.yBot + d.tt) >= 0.45 * tr.inner, 'more than half of the drawer depth lies below the overflow holes');
    ok(D.checks.trayFlood >= 2 || D.warn.some((w) => w.includes('抽屉里的水')), 'a clogged drawer stays below its rim at the pump flow, or the model flags it');
    ok(D.checks.drainCap >= D.checks.flow || D.warn.some((w) => w.includes('排水孔')), 'the finger recess can drain the pump flow, or the model flags it');
    ok(tr.inner >= 20, 'inner height sane');
    {
      const fr = D.parts.find((q) => q.id === 'A06' && q.layer === tr.i + 1), fb = fr ? aabb(fr) : null;
      ok(fb && near(wl.lo[1], fb.hi[1]) && near(fb.hi[1], tr.yLo), 'drawer ' + tr.i + ' stands on its frame, whose top is the lower edge of the opening');
      // the four legs land on the side members, along the whole depth they sweep
      [wl, wr].forEach((wb) => {
        const u0 = wb.lo[0] - d.zoneX0, u1 = wb.hi[0] - d.zoneX0;
        ok(u0 >= 0 && u1 <= 12 + 1e-6 || u0 >= d.zoneW - 12 - 1e-6 && u1 <= d.zoneW + 1e-6, 'legs stay on a side member of the frame');
      });
      if (!fb) return;
      fr.holes.forEach((h) => {
        const inSide = h.x - h.d / 2 >= 2 && h.x + h.d / 2 <= 10 || h.x - h.d / 2 >= d.zoneW - 10 && h.x + h.d / 2 <= d.zoneW - 2;
        const inFront = h.y - h.d / 2 >= d.Di - 12 && h.y + h.d / 2 <= d.Di - 3;
        ok((inSide && h.y + h.d / 2 <= d.Di - 14) || (inFront && h.x - h.d / 2 >= 12 + 2 && h.x + h.d / 2 <= d.zoneW - 14), 'frame drain holes sit in the members, not in the open window');
      });
    }
  });  // ---- No way out for water except the down pipe. Every opening that leads from a wet surface
  // to the outside of the box must sit above the highest water that surface can carry.
  // the lowest outside gap of the bottom drawer is the sill plus the bottom gap
  ok(d.openLo[0] - d.t >= d.failLevel + 3 || D.warn.some((w) => w.includes('挡水沿')), 'sill above the blocked-case water level, or flagged');
  ok(d.openLo[0] - d.t >= D.checks.outletLevel + 4, 'sill above the normal water level');
  ok(d.failLevel > d.standH, 'overflow stubs raise the level when they take the flow');
  ok(near(d.stubLen, d.standH + d.t), 'the stubs are cut a floor thickness longer than the height of their rims');
  ok(d.standH >= D.checks.outletLevel + 2 || D.warn.some((w) => w.includes('溢流短管')), 'overflow stubs well above the normal level, or flagged');
  ok(near(d.outletHole, d.outletD + 1), 'floor holes for the down pipe and the stubs: a millimetre over the pipe');
  // the overflow holes: inside the right channel, with webs between them and the down pipe hole
  d.stands.forEach((z, k) => {
    ok(d.outlet.x - d.outletHole / 2 >= d.L - d.t - d.cw + 2.5 && d.outlet.x + d.outletHole / 2 <= d.L - d.t - 2.5 && z - d.outletHole / 2 >= d.t + 2.5 && z + d.outletHole / 2 <= d.W - d.t - 2.5, 'overflow hole inside the right channel, 2.5 mm of floor left around it');
    ok(Math.abs(z - d.outlet.z) - d.outletHole >= 4 && (k === 0 || Math.abs(z - d.stands[0]) - d.outletHole >= 4), 'webs between the outlet holes');
  });
  // the cable notch opens into the left channel only, whose floor drains through the riser hole
  ok(rw.notch.x + rw.notch.w <= d.divL0 && !ld.notch, 'cable notch stays out of every wet zone');
  // the front wall is solid from the floor up to the sill under the bottom drawer
  const fw = D.parts.find((q) => q.id === 'A02');
  ok(fw.holes.every((h) => h.k === 'c' || h.y >= d.openLo[0]), 'front wall solid below the bottom opening');
  ok(D.checks.struct.pressM < D.checks.struct.creepM || D.warn.some((w) => w.includes('抽屉板加厚')), 'drawer bottom under a hand press: safe, or flagged');
  // and no other way out: the front wall carries the three drawer openings and nothing else
  ok(fw.holes.length === 3 && fw.holes.every((h) => h.k === 'r' && h.h >= 30), 'front wall: three drawer openings, no other hole');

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
ok(base.dims.H === 280, 'default height 280');
ok(near(c.vPipe, 0.241, 0.005), 'rain bar velocity ~0.24 m/s');
ok(base.dims.bar.zs.length === 2 && base.dims.outletD === 32, 'two rain bars, one down pipe hole');
ok(near(c.vNoz, 0.368, 0.02), 'nozzle jet ~0.37 m/s');
ok(base.trays.every((tr) => near(tr.inner, 49, 0.01)), 'three drawers of one height: inner 49 mm');
ok(uniqueParts(base.parts).filter((q) => q.group === 'tray').length === 5 && !uniqueParts(base.parts).some((q) => /^[A-Z]\d\d[a-z]$/.test(q.id)), 'three identical drawers: five tray drawings, no size letters');
ok(uniqueParts(base.parts).filter((q) => /^B03/.test(q.id)).reduce((n, q) => n + q.qty, 0) === 6, 'six drawer side walls in the cut list');
ok(['B01', 'B02', 'B04', 'B05'].every((id) => uniqueParts(base.parts).filter((q) => q.id.startsWith(id)).reduce((n, q) => n + q.qty, 0) === 3), 'three of every other drawer part');
ok(uniqueParts(base.parts).filter((q) => /^B0/.test(q.id)).reduce((n, q) => n + q.qty, 0) === 18, 'eighteen drawer sheets: six per drawer');
ok(near(c.trayFlood, 8.6, 1.5) && c.trayFloodHalf > 1 && c.drainCap > c.flow, 'a clogged drawer floods well below its rim; the finger recess drains the pump flow');
ok(base.dims.H === 280 && near(c.bedVol, 1.4, 0.1), 'default bed volume about 1.4 L a drawer');
ok(uniqueParts(base.parts).filter((q) => q.th !== 5).length === 0, 'every part is cut from 5 mm sheet');
ok(base.dims.rain.n === 26 && near(c.ratio, 0.36, 0.01), '26 holes, ratio 0.36');
ok(c.outletLevel < base.dims.floorClear - 3, 'outlet level below the lowest slide frame');
  uniqueParts(base.parts).forEach((q) => ok(q.mass >= 0.001 && Number.isFinite(q.mass), q.id + ' has a positive mass in grams'));
ok(c.film < base.dims.floorClear - 3, 'film below the lowest slide frame');

const variants = [
  ['width 150', { W: 150 }],
  ['body 8 mm', { t: 8 }],
  ['tray 5 mm', { tt: 5 }],
  ['tray 3 mm', { tt: 3 }],
  ['unequal layers', { Oh: [70, 62, 58] }],
  ['pipe 20', { pipeOd: 20 }],
  ['pipe 32', { pipeOd: 32, Rz: 70 }],
  ['flow 300', { flow: 300 }],
  ['flow 1200', { flow: 1200 }],
  ['tall rain zone', { Rz: 70 }],
  ['single bar', { bars: 1 }],
  ['4 mm trays', { tt: 4 }],
  ['no vents', { vents: false }],
  ['down pipe DN20', { downOd: 25, nozzleId: 18 }],
  ['down pipe DN32', { downOd: 40, nozzleId: 28 }],
  ['150 + 8mm + pipe 32', { W: 150, t: 8, pipeOd: 32, Rz: 80, Oh: [72, 66, 60] }],
];
variants.forEach(([label, v]) => check(v, label));

console.log(failed ? `\n${failed} FAILED` : '\nall checks passed');
process.exit(failed ? 1 : 0);
