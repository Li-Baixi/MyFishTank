// Builds every drawing once in Node: catches runtime errors and reports sizes.
import { build, uniqueParts } from '../model.js';
import { partDrawing } from '../draw.js';
import { sideSection, planSection, frontElevation, flowSchematic, rainBar, skimmerSchematic, plumbingDiagram, drawerExploded } from '../assembly.js';
import { dxfParts, layoutRows } from '../dxf.js';
import { writeFileSync, mkdirSync } from 'node:fs';
import { SHEET_CSS } from '../draw.js';
const D = build({});
const svgs = {};
uniqueParts(D.parts).forEach((q) => { svgs[q.id] = partDrawing(q); });
Object.assign(svgs, { side: sideSection(D), plan: planSection(D), front: frontElevation(D), drawer: drawerExploded(D), drawer0: drawerExploded(D, { layer: 0 }), flow: flowSchematic(D), rain: rainBar(D), skim: skimmerSchematic(D), plumb: plumbingDiagram(D) });
mkdirSync('test/out', { recursive: true });
Object.entries(svgs).forEach(([k, s]) => { writeFileSync(`test/out/${k}.svg`, s); const m = s.match(/viewBox="([^"]+)"/); console.log(k.padEnd(6), m[1]); });
const dx = dxfParts(layoutRows(uniqueParts(D.parts).map((q) => ({ ...q }))));
writeFileSync('test/out/all.dxf', dx);
console.log('dxf bytes', dx.length);
// gallery page for visual inspection
const ff = ['chakra-petch-latin-600-normal.woff2:Chakra Petch:600', 'ibm-plex-sans-latin-400-normal.woff2:IBM Plex Sans:400', 'ibm-plex-sans-latin-500-normal.woff2:IBM Plex Sans:500', 'ibm-plex-mono-latin-500-normal.woff2:IBM Plex Mono:500']
  .map((s) => { const [f, fam, w] = s.split(':'); return `@font-face{font-family:'${fam}';font-weight:${w};src:url(../../fonts/${f}) format('woff2')}`; }).join('');
const list = Object.values(svgs);
const html = `<!doctype html><meta charset="utf-8"><style>${ff}
:root{--d-ink:#102a4c;--d-ink-2:#3a5578;--d-fill:rgba(16,42,76,0.06);--d-flow:#102a4c;--d-paper:#fff;--d-face-1:rgba(16,42,76,.26);--d-face-2:rgba(16,42,76,.13);--d-face-3:rgba(16,42,76,.06);
--font-display:'Chakra Petch',sans-serif;--font-body:'IBM Plex Sans','Microsoft YaHei',sans-serif;--font-outlier:'IBM Plex Mono',monospace;--tracking-display:-0.012em}
body{margin:0;background:#e9e9e9;font-family:var(--font-body)} .w{background:#fff;margin:8px;padding:8px;display:inline-block;vertical-align:top}
${SHEET_CSS}</style><body><div id=a></div><script>
const svgs=${JSON.stringify(list)};
const q=new URLSearchParams(location.search).get('q');
document.getElementById('a').innerHTML=(q?q.split(',').map(i=>svgs[+i]):svgs).map(s=>'<div class=w>'+s+'</div>').join('');
</script></body>`;
writeFileSync('test/out/gallery.html', html);
console.log('gallery', list.length, Object.keys(svgs).map((k, i) => k + '=' + i).join(' '));
