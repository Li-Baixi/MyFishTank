const fs = require('fs');
let s = fs.readFileSync('app.js', 'utf8');
const i = s.indexOf("  const notes = [\n    ['材料'");
const b = s.indexOf('  return notes;\n}');
if (i < 0 || b < i) throw new Error('notes anchors');
s = s.slice(0, i) + fs.readFileSync('test/_notes.js', 'utf8') + '}\n' + s.slice(b + '  return notes;\n}'.length);
const rep = (a, b2) => { if (!s.includes(a)) throw new Error('app missing ' + a.slice(0, 70)); s = s.replace(a, b2); };
rep("  const d = D.dims, c = D.checks, col = { clear: '透明', white: '瓷白', black: '黑色' }[P.color] || '透明';\n  const notes = [", "  const d = D.dims, c = D.checks, st = c.struct, col = { clear: '透明', white: '瓷白', black: '黑色' }[P.color] || '透明';\n  const notes = [");
// fmt with decimals
rep("import { build, uniqueParts, DEFAULTS, fmt, serialize, parse } from './model.js';", "import { build, uniqueParts, DEFAULTS, serialize, parse } from './model.js';\nconst fmt = (n, dec = 1) => (Number.isInteger(n) ? String(n) : Number(n).toFixed(Math.min(dec, 2)).replace(/\\.?0+$/, ''));");
// structure block
rep("function renderStats() {\n  const d = D.dims, c = D.checks;", "function renderStats() {\n  const d = D.dims, c = D.checks, st = c.struct;\n  $('#structStats').innerHTML = [\n    row('每只抽屉的滤材重', `${fmt(st.mediaLoad, 2)}<small> kg，按湿陶瓷环</small>`),\n    row('底板下挠', `${fmt(st.defl, 2)}<small> mm</small>`),\n    row('粘接线剪应力', `${fmt(st.shearK, 0)}<small> kPa</small>`),\n    row('粘接边应力', `${fmt(st.edgeM, 2)}<small> MPa</small>`),\n    row('手按 30 N 时的应力', `${fmt(st.pressM, 1)}<small> MPa</small>${st.pressM > st.creepM ? ' <small>偏高</small>' : ''}`),\n    row('蠕变阈值', `${st.creepM}<small> MPa，浇铸亚克力</small>`)\n  ].join('');");
// where
rep("A06: '抽屉之间', A07: '左端内侧，耳孔托雨淋管', A08: '右端内侧，下沿有通水缺口',", "A06: '抽屉之间，托住上层抽屉的支腿', A07: '左端内侧', A08: '右端内侧，耳孔托雨淋管，下沿有通水缺口', C01: '雨淋区左端', C02: '雨淋区左端', C03: '雨淋区左端', C05: '雨淋区左端',");
// bought-in parts
rep("    <tr><td>立管</td><td class=\"num r\">${d.nBars}</td><td class=\"num\">Ø${od}</td><td>从水泵出口的三通到弯头，装好后按实际长度截取</td></tr>\n    <tr><td>弯头（上水）</td><td class=\"num r\">${d.nBars}</td><td class=\"num\">90°，Ø${od}</td><td>承口外径 ${fmt(d.socketOd)} mm 以内，立板耳孔是按它留的</td></tr>${tee}\n",
    "    <tr><td>立管</td><td class=\"num r\">1</td><td class=\"num\">Ø${od}</td><td>${d.chamber ? '从水泵出水口到分水盒底板，上口与分水盒底板齐平，装好后按实际长度截取' : '从水泵出水口到弯头，装好后按实际长度截取'}</td></tr>\n    ${d.plumb.elbows ? `<tr><td>弯头（上水）</td><td class=\"num r\">${d.plumb.elbows}</td><td class=\"num\">90°，Ø${od}</td><td>承口外径 ${fmt(d.socketOd)} mm 以内，立板耳孔是按它留的</td></tr>` : ''}\n");
rep("tee = d.nBars === 2 ? `<tr><td>三通（上水）</td><td class=\"num r\">1</td><td class=\"num\">Ø${od}</td><td>在水泵出水口，把水分给两根立管</td></tr>` : '';", "const tee = '';");
// captions
rep("[sideSection(D), '侧剖面 A-A', '剖切面穿过抽屉区。支腿把抽屉底板架空；后面的右立板下沿开着通水缺口', 0]", "[sideSection(D), '侧剖面 A-A', '剖切面穿过抽屉区。支腿把抽屉底板架空，滑道框中间敞开；后板上方留有透气缝', 0]");
rep("[planSection(D), '俯视剖面 B-B', '去掉顶盖，在上层开口一半高度处剖切。虚线是上方的雨淋管和下方的孔', 1]", "[planSection(D), '俯视剖面 B-B', '去掉顶盖，在上层开口一半高度处剖切。虚线是上方的分水盒、雨淋管和下方的孔', 1]");
// print cover
rep("<tr><th scope=\"row\">结构</th><td>三层抽屉，上层过滤棉，下层两层滤材，滴流式，雨淋管 ${d.nBars} 根</td></tr>", "<tr><th scope=\"row\">结构</th><td>三层抽屉，上层过滤棉，下层两层滤材，滴流式。一根立管经分水盒分成 ${d.nBars} 根雨淋管</td></tr>");
rep("底板左端立管孔 ${d.nBars} × Ø${fmt(d.riserHole)}，右端下水管孔 Ø${fmt(d.outlet.d)}", "底板左端立管孔 Ø${fmt(d.riserHole)}，右端下水管孔 Ø${fmt(d.outlet.d)}");
// part list label for sides
fs.writeFileSync('app.js', s);
let h = fs.readFileSync('index.html', 'utf8');
const ha = "          <section class=\"result\" aria-labelledby=\"ch\">\n            <h2 class=\"spec__head\" id=\"ch\">水力校核</h2>\n            <dl class=\"stats\" id=\"checks\"></dl>\n          </section>";
if (!h.includes(ha)) throw new Error('html anchor');
h = h.replace(ha, ha + "\n          <section class=\"result\" aria-labelledby=\"st\">\n            <h2 class=\"spec__head\" id=\"st\">抽屉强度</h2>\n            <dl class=\"stats\" id=\"structStats\"></dl>\n          </section>");
fs.writeFileSync('index.html', h);
let c = fs.readFileSync('app.css', 'utf8');
const ca = ".results { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-lg); }";
if (!c.includes(ca)) throw new Error('css anchor');
c = c.replace(ca, ".results { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-lg); }");
const cb = "  .results { grid-template-columns: minmax(0, 1fr); }\n  .tab {";
if (!c.includes(cb)) throw new Error('css anchor 2');
c = c.replace(cb, "  .tab {");
const cc = "  .sliders { grid-template-columns: repeat(2, minmax(0, 1fr)); }";
if (!c.includes(cc)) throw new Error('css anchor 3');
c = c.replace(cc, cc + "\n  .results { grid-template-columns: minmax(0, 1fr); }");
fs.writeFileSync('app.css', c);
console.log('ok');
