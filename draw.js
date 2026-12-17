// SVG engineering drawings generated from the model: one dimensioned flat pattern per part.
// Colours come from tokens (--d-*) so the same SVG reads white on blue on screen and blue
// on white on paper. Every number on a drawing is read from the model, none is typed in.

import { fmt } from './model.js';

const r = (n) => Math.round(n * 100) / 100;
const groupBy = (arr, key) => arr.reduce((m, x) => { (m[key(x)] = m[key(x)] || []).push(x); return m; }, {});
const textW = (s, ts = 12) => [...String(s)].reduce((w, ch) => w + (ch.charCodeAt(0) > 0x2e80 ? ts : ts * 0.6), 0);
const uniqSorted = (arr) => [...new Set(arr.map((v) => r(v)))].sort((a, b) => a - b);

export const FEATURE_NAME = {
  slot: '漏水孔', tslot: '沥水孔', lidgrip: '抠手孔', grip: '抠手槽', tovflow: '溢流孔（抽屉堵水时用）', rdrain: '抠手位排水孔',
  riser: '立管孔', outlet: '下水管孔', tabL: '耳孔（穿弯头）', tabR: '耳孔（托雨淋管）',
  fdrain: '边条漏水孔', vent: '透气孔', cbar: '雨淋管孔', criser: '立管孔', stand: '应急溢流管孔'
};
export function featureName(h) {
  if (!h.label) return h.k === 'c' ? '圆孔' : '矩形孔';
  if (h.label.startsWith('抽屉口')) return '抽屉口（' + ['下层', '中层', '上层'][+h.label.slice(-1)] + '）';
  return FEATURE_NAME[h.label] || h.label;
}

export const STANDALONE = { ink: '#102a4c', ink2: '#3a5578', fill: 'rgba(16,42,76,0.06)', flow: '#102a4c', paper: '#ffffff' };
export const SHEET_CSS = `
.drawing { max-width: 100%; height: auto; overflow: visible; }
.drawing .ol { stroke: var(--d-ink); stroke-width: 1.5; stroke-linejoin: round; fill-rule: evenodd; }
.drawing .hl { stroke: var(--d-ink); stroke-width: 1; }
.drawing .dl { stroke: var(--d-ink); stroke-width: 1; }
.drawing .de { stroke: var(--d-ink-2); stroke-width: 1; }
.drawing .dt { font-family: var(--font-outlier); font-size: var(--ts, 12px); font-weight: 500; fill: var(--d-ink); }
.drawing .lb { font-family: var(--font-body); font-size: var(--ts, 12px); font-weight: 500; fill: var(--d-ink); }
.drawing .lg { font-family: var(--font-body); font-size: 14px; font-weight: 500; fill: var(--d-ink); }
.drawing .dash { stroke: var(--d-ink-2); stroke-width: 1; stroke-dasharray: 6 4; fill: none; }
.drawing .cut { fill: url(#hatch); stroke: var(--d-ink); stroke-width: 1.3; }
.drawing .loose { fill: var(--d-fill); stroke: var(--d-ink); stroke-width: 1.3; }
.drawing .pipe { fill: var(--d-fill); stroke: var(--d-ink); stroke-width: 1.3; }
.drawing .flow { stroke: var(--d-flow); stroke-width: 2; fill: none; marker-end: url(#arw); }
.drawing .flowline { stroke: var(--d-flow); stroke-width: 1.6; fill: none; stroke-dasharray: 2 5; }
  .drawing .water { fill: var(--d-flow); fill-opacity: .1; stroke: var(--d-flow); stroke-width: 1; }
  .drawing .basket { fill: none; stroke: var(--d-ink-2); stroke-width: 1.2; stroke-dasharray: 3 2; }
.drawing .bal { fill: var(--d-paper); stroke: var(--d-ink); stroke-width: 1.2; }
.drawing .face { stroke: var(--d-ink); stroke-width: 1; stroke-linejoin: round; fill-rule: evenodd; }
.drawing .arwh { fill: var(--d-flow); stroke: none; }
`;

class Sheet {
  constructor(w, h, ts = 12) { this.w = w; this.h = h; this.o = []; this.ts = ts; }
  add(s) { this.o.push(s); return this; }
  line(x1, y1, x2, y2, cls = 'dl') { return this.add(`<line x1="${r(x1)}" y1="${r(y1)}" x2="${r(x2)}" y2="${r(y2)}" class="${cls}"/>`); }
  path(d, cls, fill = 'none') { return this.add(`<path d="${d}" class="${cls}" fill="${fill}"/>`); }
  circle(cx, cy, rad, cls, fill = 'none') { return this.add(`<circle cx="${r(cx)}" cy="${r(cy)}" r="${r(rad)}" class="${cls}" fill="${fill}"/>`); }
  rect(x, y, w, h, cls, fill = 'none') { return this.add(`<rect x="${r(x)}" y="${r(y)}" width="${r(w)}" height="${r(h)}" class="${cls}" fill="${fill}"/>`); }
  text(x, y, s, cls = 'lb', anchor = 'middle', rot = 0) {
    const t = rot ? ` transform="rotate(${rot} ${r(x)} ${r(y)})"` : '';
    return this.add(`<text x="${r(x)}" y="${r(y)}" class="${cls}" text-anchor="${anchor}"${t}>${s}</text>`);
  }
  tick(x, y) { return this.line(x - 5, y + 5, x + 5, y - 5, 'dl'); }
  // Dimension string: hairline, 45 degree ticks, extension lines, the value above.
  dimH(x1, x2, y, label, yFrom) {
    this.line(x1, y, x2, y); this.tick(x1, y); this.tick(x2, y);
    if (yFrom != null) { const d = Math.sign(y - yFrom) || 1; [x1, x2].forEach((x) => this.line(x, yFrom + 4 * d, x, y + 3 * d, 'de')); }
    if (Math.abs(x2 - x1) >= textW(label, this.ts) + 6) this.text((x1 + x2) / 2, y - 4, label, 'dt');
    else this.text(Math.min(x1, x2) - 8, y - 4, label, 'dt', 'end');
    return this;
  }
  dimV(x, y1, y2, label, xFrom) {
    this.line(x, y1, x, y2); this.tick(x, y1); this.tick(x, y2);
    if (xFrom != null) { const d = Math.sign(x - xFrom) || 1; [y1, y2].forEach((y) => this.line(xFrom + 4 * d, y, x + 3 * d, y, 'de')); }
    if (Math.abs(y2 - y1) >= textW(label, this.ts) + 6) this.text(x - 4, (y1 + y2) / 2, label, 'dt', 'middle', -90);
    else this.text(x - 4, Math.min(y1, y2) - 8, label, 'dt', 'start');
    return this;
  }
  // A run of dimension strings end to end through a list of coordinates.
  chainH(xs, y, yFrom) { for (let i = 0; i + 1 < xs.length; i++) this.dimH(xs[i], xs[i + 1], y, fmt(r(Math.abs((xs[i + 1] - xs[i]) / this.s))), yFrom); return this; }
  chainV(ys, x, xFrom) { for (let i = 0; i + 1 < ys.length; i++) this.dimV(x, ys[i], ys[i + 1], fmt(r(Math.abs((ys[i + 1] - ys[i]) / this.s))), xFrom); return this; }
  leader(x1, y1, x2, y2, label, anchor = 'start') { this.line(x1, y1, x2, y2, 'de'); return this.text(x2 + (anchor === 'start' ? 4 : -4), y2 + 4, label, 'lb', anchor); }
  defs() {
    return `<defs><pattern id="hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="7" class="hl"/></pattern>
    <marker id="arw" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" class="arwh"/></marker>
    <marker id="dot" viewBox="0 0 6 6" refX="3" refY="3" markerWidth="5" markerHeight="5"><circle cx="3" cy="3" r="2.4" class="arwh"/></marker></defs>`;
  }
  svg(label, standalone = false) {
    const css = standalone ? `<style>${SHEET_CSS.replace(/var\(--d-([a-z0-9-]+)\)/g, (m, k) => `var(--d-${k},${STANDALONE[k] || '#102a4c'})`)}svg{--d-face-1:rgba(16,42,76,.26);--d-face-2:rgba(16,42,76,.13);--d-face-3:rgba(16,42,76,.06)}.arwh{fill:#102a4c}</style>` : '';
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${this.w} ${this.h}" width="${this.w}" height="${this.h}" class="drawing" style="--ts:${this.ts}px" role="img" aria-label="${label}">${this.defs()}${css}${this.o.join('')}</svg>`;
  }
}

function rrPath(x, y, w, h, rad) {
  const k = Math.min(rad, w / 2, h / 2);
  if (k <= 0.01) return `M${r(x)} ${r(y)}h${r(w)}v${r(h)}h${r(-w)}z`;
  return `M${r(x + k)} ${r(y)}h${r(w - 2 * k)}a${r(k)} ${r(k)} 0 0 1 ${r(k)} ${r(k)}v${r(h - 2 * k)}a${r(k)} ${r(k)} 0 0 1 ${r(-k)} ${r(k)}h${r(-(w - 2 * k))}a${r(k)} ${r(k)} 0 0 1 ${r(-k)} ${r(-k)}v${r(-(h - 2 * k))}a${r(k)} ${r(k)} 0 0 1 ${r(k)} ${r(-k)}z`;
}

// ---- One part: flat pattern with dimensions ------------------------------------------------
// Datum: the sheet's lower left corner. Four or more identical rects are a pattern and get
// first position, count x pitch and size; anything else is dimensioned one by one.
export function partDrawing(q, opt = {}) {
  const rects = q.holes.filter((h) => h.k === 'r'), circs = q.holes.filter((h) => h.k === 'c');
  const rectG = Object.values(groupBy(rects, (h) => `${h.w}|${h.h}`));
  const slotG = rectG.filter((g) => g.length >= 4), singles = rectG.filter((g) => g.length < 4).flat();
  // circles of one size and one job: a drain row and a hole grid of the same diameter are two groups
  const circG = Object.values(groupBy(circs, (h) => `${h.d}|${h.label || ''}`)).sort((a, b) => b[0].x - a[0].x);
  // circles. A staggered grid gets its pitches and one label. Anything else is sorted into runs
  // (a row: same y; a column: same x), by the orientation that covers the most holes with the fewest
  // runs. Each run is dimensioned from the datum to its first hole, then count x pitch. Other holes get both coordinates.
  // a row of equal spaces the way a drawing states it: spaces x pitch = span (one space less than holes)
  const pat = (n, pitch) => (n > 1 ? `${n} × ${fmt(r(pitch))} = ${fmt(r(n * pitch))}` : fmt(r(n * pitch)));
  const runsOf = (list) => {
    const groupBy = (key) => { const m = new Map(); list.forEach((h) => { const k = key(h); if (!m.has(k)) m.set(k, []); m.get(k).push(h); }); return [...m.values()]; };
    const rows = groupBy((h) => h.y).filter((g) => g.length > 1), cols = groupBy((h) => h.x).filter((g) => g.length > 1);
    const cov = (a) => a.reduce((s, g) => s + g.length, 0);
    const useCols = cov(cols) > cov(rows) || (cov(cols) === cov(rows) && cols.length < rows.length);
    const runs = useCols ? cols : rows, inRun = new Set(runs.flat());
    return { useCols, runs, singles: list.filter((h) => !inRun.has(h)), grid: list.length > 8 && uniqSorted(list.map((h) => h.x)).length > 3 && uniqSorted(list.map((h) => h.y)).length > 2 };
  };
  const extraOf = (list) => { if (list.length < 2) return 0; const r0 = runsOf(list); return r0.grid ? 0 : r0.runs.length + r0.singles.length - 1; };
  const extraB = circG.reduce((s, list) => s + extraOf(list), 0), extraL = extraB;
  // singles: one x chain per distinct x extent above the view, y chains to the right
  const xG = Object.values(groupBy(singles, (h) => `${h.x}|${h.w}`));
  const oneChain = xG.length <= 1;
  const yEx = Object.values(groupBy(singles, (h) => `${h.y}|${h.h}`)).map((g) => g[0]);
  const nTop = Math.max(xG.length, 0), nRight = (oneChain ? (yEx.length ? 1 : 0) : xG.length) + slotG.length + (q.notch ? 1 : 0);
  const nBottom = circG.length + slotG.length + (q.notch ? 1 : 0), nLeft = circG.length;

  const s = Math.min((opt.maxW || 660) / q.w, (opt.maxH || 400) / q.h, 5);
  const vw = q.w * s, vh = q.h * s;
  const padT = 40 + 30 * nTop + 20 * circG.length, padR = 38 + 32 * Math.max(nRight, 1) + 110;
  const padB = 34 + 32 * (nBottom + extraB) + 12, padL = 38 + 32 * (nLeft + extraL) + 46;
  const sh = new Sheet(Math.ceil(vw + padL + padR), Math.ceil(vh + padT + padB));
  sh.s = s;
  const X = (u) => padL + u * s, Y = (v) => padT + (q.h - v) * s;
  const xL = X(0), xR = X(q.w), yB = Y(0), yT = Y(q.h);

  // outline and holes as one even-odd path
  const d = [q.outline.map((p, i) => `${i ? 'L' : 'M'}${r(X(p[0]))} ${r(Y(p[1]))}`).join(' ') + 'Z'];
  q.holes.forEach((h) => d.push(h.k === 'c'
    ? `M${r(X(h.x) + h.d / 2 * s)} ${r(Y(h.y))}a${r(h.d / 2 * s)} ${r(h.d / 2 * s)} 0 1 0 ${r(-h.d * s)} 0a${r(h.d / 2 * s)} ${r(h.d / 2 * s)} 0 1 0 ${r(h.d * s)} 0z`
    : rrPath(X(h.x), Y(h.y + h.h), h.w * s, h.h * s, (h.r || 0) * s)));
  sh.path(d.join(''), 'ol', 'var(--d-fill)');

  sh.dimH(xL, xR, yB + 34, fmt(q.w), yB);
  sh.dimV(xL - 38, yB, yT, fmt(q.h), xL);

  // singles: x chain per distinct x extent above the view
  xG.forEach((g, i) => {
    const h = g[0], y = yT - 28 - i * 30;
    sh.chainH([0, h.x, h.x + h.w, q.w].map(X), y, yT);
  });
  // singles: y chain to the right of the view
  const yLv = xG.length ? 0 : -1;
  if (oneChain && singles.length) sh.chainV(uniqSorted([0, ...singles.flatMap((h) => [h.y, h.y + h.h]), q.h]).map(Y), xR + 38, xR);
  else xG.forEach((g, i) => { const ys = uniqSorted([0, ...g.flatMap((h) => [h.y, h.y + h.h]), q.h]); sh.chainV(ys.map(Y), xR + 38 + i * 32, xR); });
  singles.forEach((h) => {
    const t = `${fmt(h.w)} × ${fmt(h.h)}`;
    if (h.w * s >= textW(t) + 12 && h.h * s >= 18) sh.text(X(h.x + h.w / 2), Y(h.y + h.h / 2) + 4, t, 'lb');
    else sh.leader(X(h.x + h.w) - 4 * s, Y(h.y + h.h) + 4 * s, xR + 44, yT - 14, `${t} ${featureName(h)}`);
  });

  // patterns of slots
  slotG.forEach((list, gi) => {
    const h0 = list[0];
    const xs = uniqSorted(list.map((h) => h.x)), last = xs[xs.length - 1];
    const yD = yB + 34 + 32 * (circG.length + gi + 1), xD = xR + 38 + 32 * (yLv + 1 + gi);
    sh.chainH([0, h0.x].map(X), yD, yB);
    if (xs.length > 1) {
      sh.dimH(X(h0.x), X(last), yD, pat(xs.length - 1, (last - h0.x) / (xs.length - 1)), yB);
      sh.dimH(X(last + h0.w), xR, yD, fmt(r(q.w - last - h0.w)), yB);
    } else sh.dimH(X(h0.x), X(h0.x + h0.w), yD, fmt(h0.w), yB);
    sh.chainV([0, h0.y, h0.y + h0.h].map(Y), xD, xR);
    sh.line(X(last + h0.w), Y(h0.y + h0.h / 2), xD + 10, yT - 16 - gi * 18, 'de');
    sh.text(xD + 14, yT - 12 - gi * 18, `${list.length} 槽 ${fmt(h0.w)} × ${fmt(h0.h)}`, 'lb', 'start');
  });


  circG.forEach((list, ci) => {
    const h0 = list[0];
    const yD = yB + 34 + 32 * (ci + 1), xD = xL - 38 - 32 * (ci + 1), rad = h0.d / 2 * s;
    const ys = uniqSorted(list.map((h) => h.y)), xs = uniqSorted(list.map((h) => h.x));
    const perRow = {};
    list.forEach((h) => { perRow[h.y] = (perRow[h.y] || 0) + 1; });
    const cols = Math.max(...Object.values(perRow));
    const t = list.length + ' × Ø' + fmt(h0.d);
    const rr = list.length > 1 ? runsOf(list) : null;
    let bx = 0, by = 0;
    if (!rr || rr.grid) { sh.chainH([0, h0.x].map(X), yD, yB); sh.chainV([0, h0.y].map(Y), xD, xL); }
    if (rr && rr.grid) {
      const pitch = r(2 * (xs[1] - xs[0])), rowPitch = r(ys[1] - ys[0]);
      sh.dimH(X(h0.x), X(h0.x + (cols - 1) * pitch), yD, pat(cols - 1, pitch), yB);
      sh.dimV(xD, Y(h0.y), Y(h0.y + (ys.length - 1) * rowPitch), pat(ys.length - 1, rowPitch), xL);
      const last = list[list.length - 1];
      sh.leader(X(last.x), Y(last.y), xR + 46, yT - 14 - 18 * ci, t + '，交错排列');
    } else if (rr) {
      // a run's position from the datum, then its length as count x pitch, each run on its own levels
      rr.runs.forEach((g) => {
        const c = uniqSorted(g.map((h) => (rr.useCols ? h.y : h.x))), fixed = rr.useCols ? g[0].x : g[0].y;
        const lbl = pat(g.length - 1, (c[c.length - 1] - c[0]) / (g.length - 1));
        const y2 = yB + 34 + 32 * (ci + 1 + bx++), x2 = xL - 38 - 32 * (ci + 1 + by++);
        if (rr.useCols) { sh.chainH([0, fixed].map(X), y2, yB); sh.chainV([0, c[0]].map(Y), x2, xL); sh.dimV(x2, Y(c[0]), Y(c[c.length - 1]), lbl, xL); }
        else { sh.chainH([0, c[0]].map(X), y2, yB); sh.dimH(X(c[0]), X(c[c.length - 1]), y2, lbl, yB); sh.chainV([0, fixed].map(Y), x2, xL); }
      });
      rr.singles.forEach((h) => {
        const y2 = yB + 34 + 32 * (ci + 1 + bx++), x2 = xL - 38 - 32 * (ci + 1 + by++);
        sh.chainH([0, h.x].map(X), y2, yB); sh.chainV([0, h.y].map(Y), x2, xL);
      });
      // the callout: under the first hole when the run leaves room for it inside the sheet,
      // beside a vertical run, else on a leader into the top margin (one row per group)
      const h1 = rr.runs.length ? rr.runs[0][0] : rr.singles[0];
      if (rr.runs.length && !rr.useCols && Y(h1.y) + rad + 22 < yB - 2) sh.text(X(h1.x) - rad, Y(h1.y) + rad + 22, t, 'lb', 'start');
      else if (rr.runs.length && rr.useCols && X(h1.x) + rad + textW(t, sh.ts) + 12 < xR) sh.text(X(h1.x) + rad + 10, Y(h1.y) + 4, t, 'lb', 'start');
      // or on the left of a column that runs close to the right edge of the sheet
      else if (rr.runs.length && rr.useCols && X(h1.x) - rad - textW(t, sh.ts) - 12 > xL) { const g = rr.runs[0]; sh.text(X(h1.x) - rad - 10, Y(g.reduce((v, h) => v + h.y, 0) / g.length) + 4, t, 'lb', 'end'); }
      else sh.leader(X(h1.x) + rad * 0.7, Y(h1.y) - rad * 0.7, xR + 44, yT - 34 - ci * 18, t);
    } else if (rad >= 14) sh.text(X(h0.x), Y(h0.y) + 4, 'Ø' + fmt(h0.d), 'lb');
    else sh.leader(X(h0.x) + rad * 0.7, Y(h0.y) - rad * 0.7, X(h0.x) + rad + 14, Y(h0.y) - rad - 12, 'Ø' + fmt(h0.d));
  });

  // open notch in the outline edge (tray side wall legs)
  if (q.notch) {
    const n = q.notch;
    sh.chainH([0, n.x, n.x + n.w, q.w].map(X), yB + 34 + 32 * (circG.length + slotG.length + 1), yB);
    sh.dimV(xR + 38 + 32 * (yLv + 1 + slotG.length), Y(0), Y(n.h), fmt(n.h), xR);
  }
  return sh.svg(`${q.id} ${q.name}`);
}

// Solid intervals of a sheet along the line u = const (even-odd rule over outline and holes).
export function cutV(q, u) {
  const xs = [];
  q.outline.forEach((p, i) => { const a = q.outline[(i + 1) % q.outline.length]; if ((p[0] - u) * (a[0] - u) < 0) xs.push(p[1] + (u - p[0]) / (a[0] - p[0]) * (a[1] - p[1])); });
  q.holes.forEach((h) => {
    if (h.k === 'c') { const dx = u - h.x; if (Math.abs(dx) < h.d / 2) { const dy = Math.sqrt((h.d / 2) ** 2 - dx * dx); xs.push(h.y - dy, h.y + dy); } }
    else if (u > h.x && u < h.x + h.w) xs.push(h.y, h.y + h.h);
  });
  xs.sort((a, b) => a - b);
  const out = [];
  for (let i = 0; i + 1 < xs.length; i += 2) out.push([xs[i], xs[i + 1]]);
  return out;
}
// Solid intervals of a sheet along the line v = const.
export function cutU(q, v) {
  const flipped = { ...q, outline: q.outline.map((p) => [p[1], p[0]]), holes: q.holes.map((h) => (h.k === 'c' ? { ...h, x: h.y, y: h.x } : { ...h, x: h.y, y: h.x, w: h.h, h: h.w })) };
  return cutV(flipped, v);
}

export { Sheet, rrPath, r };

