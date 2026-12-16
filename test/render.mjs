// Builds every drawing once in Node: catches runtime errors and reports sizes.
import { build, uniqueParts } from '../model.js';
import { partDrawing } from '../draw.js';
import { sideSection, planSection, frontElevation, exploded, flowSchematic } from '../assembly.js';
import { dxfParts, layoutRows } from '../dxf.js';
import { writeFileSync, mkdirSync } from 'node:fs';
const D = build({});
const svgs = {};
uniqueParts(D.parts).forEach((q) => { svgs[q.id] = partDrawing(q); });
Object.assign(svgs, { side: sideSection(D), plan: planSection(D), front: frontElevation(D), exploded: exploded(D), flow: flowSchematic(D) });
mkdirSync('test/out', { recursive: true });
Object.entries(svgs).forEach(([k, s]) => { writeFileSync(`test/out/${k}.svg`, s); const m = s.match(/viewBox="([^"]+)"/); console.log(k.padEnd(9), m[1]); });
const dx = dxfParts(layoutRows(uniqueParts(D.parts).map((q) => ({ ...q }))));
writeFileSync('test/out/all.dxf', dx);
console.log('dxf bytes', dx.length, 'entities', (dx.match(/\n  0\n/g) || []).length);
