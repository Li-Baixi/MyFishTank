// Writes an HTML gallery of every drawing (white sheet) for visual inspection.
import { build, uniqueParts } from '../model.js';
import { partDrawing, SHEET_CSS } from '../draw.js';
import { sideSection, planSection, frontElevation, exploded, flowSchematic } from '../assembly.js';
import { writeFileSync, mkdirSync } from 'node:fs';
const D = build({});
const svgs = [];
uniqueParts(D.parts).forEach((q) => svgs.push(partDrawing(q)));
svgs.push(frontElevation(D), sideSection(D), planSection(D), exploded(D), flowSchematic(D));
mkdirSync('test/out', { recursive: true });
const ff = ['chakra-petch-latin-600-normal.woff2:Chakra Petch:600', 'ibm-plex-sans-latin-400-normal.woff2:IBM Plex Sans:400', 'ibm-plex-sans-latin-500-normal.woff2:IBM Plex Sans:500', 'ibm-plex-mono-latin-500-normal.woff2:IBM Plex Mono:500']
  .map((s) => { const [f, fam, w] = s.split(':'); return `@font-face{font-family:'${fam}';font-weight:${w};src:url(../../fonts/${f}) format('woff2')}`; }).join('');
const html = `<!doctype html><meta charset="utf-8"><style>${ff}
:root{--d-ink:#102a4c;--d-ink-2:#3a5578;--d-fill:rgba(16,42,76,0.06);--d-flow:#102a4c;--d-paper:#fff;--d-face-1:rgba(16,42,76,.26);--d-face-2:rgba(16,42,76,.13);--d-face-3:rgba(16,42,76,.06);
--font-display:'Chakra Petch',sans-serif;--font-body:'IBM Plex Sans','Microsoft YaHei',sans-serif;--font-outlier:'IBM Plex Mono',monospace;--tracking-display:-0.012em}
body{margin:0;background:#e9e9e9;font-family:var(--font-body)} .w{background:#fff;margin:8px;padding:8px;display:inline-block;vertical-align:top}
${SHEET_CSS}</style><body><div id=a></div><script>
const svgs=${JSON.stringify(svgs)};
const q=new URLSearchParams(location.search).get('q');
const list=q?q.split(',').map(i=>svgs[+i]):svgs;
document.getElementById('a').innerHTML=list.map(s=>'<div class=w>'+s+'</div>').join('');
</script></body>`;
writeFileSync('test/out/gallery.html', html);
console.log('ok', svgs.length);
