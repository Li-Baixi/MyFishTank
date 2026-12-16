// Minimal ASCII DXF (R12 subset) writer for the flat parts. Units are millimetres.
// Only LINE, CIRCLE, ARC and TEXT entities are emitted, which every laser and CNC
// package reads. Each part sits on its own layer, named "<id>_<english name>".

const EN = {
  A01: 'floor', A02: 'front', A03: 'rear', A04: 'end', A05: 'end', A06: 'shelf', A07: 'divider', A08: 'divider',
  A09: 'lid', A10: 'lidstop', B01: 'trayfront', B02: 'traybottom', B03: 'trayside', B04: 'trayback'
};
export const english = (id) => EN[id.replace(/[a-z]$/, '')] || 'part';

const f = (n) => (Math.abs(n) < 1e-9 ? 0 : Number(n.toFixed(4)));

function ent(lines, layer, body) {
  lines.push(`  0\n${body.type}\n  8\n${layer}`);
  body.data.forEach(([code, val]) => lines.push(`  ${code}\n${f(val)}`));
}

// Closed outline of a hole, as lines and arcs. x,y is the lower left for rects, the centre for circles.
function holeEntities(h) {
  const out = [];
  if (h.k === 'c') { out.push({ type: 'CIRCLE', data: [[10, h.x], [20, h.y], [30, 0], [40, h.d / 2]] }); return out; }
  const { x, y, w, hh, r } = { x: h.x, y: h.y, w: h.w, hh: h.h, r: h.r || 0 };
  if (r <= 0) {
    [[x, y, x + w, y], [x + w, y, x + w, y + hh], [x + w, y + hh, x, y + hh], [x, y + hh, x, y]]
      .forEach(([a, b, c, d]) => out.push({ type: 'LINE', data: [[10, a], [20, b], [30, 0], [11, c], [21, d], [31, 0]] }));
    return out;
  }
  const L = (a, b, c, d) => out.push({ type: 'LINE', data: [[10, a], [20, b], [30, 0], [11, c], [21, d], [31, 0]] });
  const A = (cx, cy, a0, a1) => out.push({ type: 'ARC', data: [[10, cx], [20, cy], [30, 0], [40, r], [50, a0], [51, a1]] });
  const k = Math.min(r, w / 2, hh / 2);
  if (k < r) { h = { ...h, r: k }; return holeEntities(h); }
  L(x + k, y, x + w - k, y); L(x + w, y + k, x + w, y + hh - k); L(x + w - k, y + hh, x + k, y + hh); L(x, y + hh - k, x, y + k);
  if (k > 0) { A(x + k, y + k, 180, 270); A(x + w - k, y + k, 270, 360); A(x + w - k, y + hh - k, 0, 90); A(x + k, y + hh - k, 90, 180); }
  return out;
}

export function dxfParts(parts, title = 'FILTER_BOX') {
  const layers = [];
  const ents = [];
  parts.forEach((q, i) => {
    const layer = `${q.id.toUpperCase()}_${english(q.id).toUpperCase()}`;
    layers.push(layer);
    q.outline.forEach((p, k) => {
      const n = q.outline[(k + 1) % q.outline.length];
      ents.push({ layer, type: 'LINE', data: [[10, p[0] + q._dx], [20, p[1] + q._dy], [30, 0], [11, n[0] + q._dx], [21, n[1] + q._dy], [31, 0]] });
    });
    q.holes.forEach((h) => holeEntities(h).forEach((e) => ents.push({ ...e, layer, data: e.data.map(([c, v], j) => (j === 0 || j === 1 ? [c, v + (j === 0 ? q._dx : q._dy)] : [c, v])) })));
    ents.push({ layer, type: 'TEXT', data: [[10, q._dx], [20, q._dy - 7], [30, 0], [40, 6], [1, `${q.id.toUpperCase()} x${q.qty}  T${q.th}`]] });
  });

  const L = [];
  L.push('0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n4\n0\nENDSEC');
  L.push('0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n' + (layers.length + 1));
  L.push('0\nLAYER\n2\n0\n70\n0\n62\n7\n6\nCONTINUOUS');
  layers.forEach((name, i) => L.push(`0\nLAYER\n2\n${name}\n70\n0\n62\n${(i % 7) + 1}\n6\nCONTINUOUS`));
  L.push('0\nENDTAB\n0\nENDSEC');
  L.push('0\nSECTION\n2\nENTITIES');
  ents.forEach((e) => {
    L.push(`0\n${e.type}\n8\n${e.layer}`);
    if (e.type === 'TEXT') { e.data.forEach(([c, v]) => L.push(`${c}\n${typeof v === 'string' ? v : f(v)}`)); }
    else e.data.forEach(([c, v]) => L.push(`${c}\n${f(v)}`));
  });
  L.push('0\nENDSEC\n0\nEOF');
  return L.join('\n') + '\n';
}

// Place parts in rows (same thickness together) and give each its offset for a combined DXF.
export function layoutRows(parts, gap = 12) {
  const groups = {};
  parts.forEach((q) => { (groups[q.th] = groups[q.th] || []).push(q); });
  const out = [];
  let y = 0;
  Object.keys(groups).sort((a, b) => a - b).forEach((th) => {
    const list = groups[th].sort((a, b) => b.w - a.w);
    const maxWidth = Math.max(...list.map((q) => q.w), 500);
    let x = 0, rowH = 0, rowY = y;
    list.forEach((q) => {
      if (x > 0 && x + q.w > maxWidth + 400) { x = 0; rowY += rowH + gap + 8; rowH = 0; }
      out.push({ ...q, _dx: x, _dy: rowY, thGroup: th });
      x += q.w + gap; rowH = Math.max(rowH, q.h);
    });
    y = rowY + rowH + gap + 16;
  });
  return out;
}

export function download(name, text, mime = 'text/plain') {
  const blob = new Blob([text], { type: mime + ';charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
