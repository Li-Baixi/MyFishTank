// Lists every non-ASCII code point in the project sources, so a stray homoglyph cannot hide.
import { readFileSync, readdirSync } from 'node:fs';
const files = readdirSync('.').filter((f) => /\.(js|mjs|html|css)$/.test(f)).concat(readdirSync('test').filter((f) => f.endsWith('.mjs')).map((f) => 'test/' + f));
const allowed = (cp) => (cp >= 0x3000 && cp <= 0x303f) || (cp >= 0x4e00 && cp <= 0x9fff) || (cp >= 0xff00 && cp <= 0xffef) || [0xd7, 0xd8, 0xb7, 0xb2, 0xfeff, 0x2212, 0x201c, 0x201d, 0xb0, 0xb1, 0x2264, 0x2265, 0x2248, 0x2192, 0x2013, 0x2014, 0x2026, 0x2260].includes(cp);
let bad = 0;
for (const f of files) {
  const s = readFileSync(f, 'utf8');
  const seen = new Map();
  [...s].forEach((ch) => { const cp = ch.codePointAt(0); if (cp > 127 && !allowed(cp)) seen.set(ch, (seen.get(ch) || 0) + 1); });
  if (seen.size) { bad++; console.log(f + ': ' + [...seen].map(([ch, n]) => `U+${ch.codePointAt(0).toString(16).toUpperCase()}(${ch})x${n}`).join(' ')); }
}
console.log(bad ? `unexpected non-ASCII in ${bad} file(s)` : 'ascii check clean (' + files.length + ' files)');
