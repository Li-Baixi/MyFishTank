// Shell logic: parameters in the URL hash, one rebuild of everything from the model,
// tabs, downloads and the print pack.
import { build, uniqueParts, DEFAULTS, serialize, parse, pid } from './model.js';
const fmt = (n, dec = 1) => (Number.isInteger(n) ? String(n) : Number(n).toFixed(Math.min(dec, 2)).replace(/\.?0+$/, ''));
import { partDrawing, featureName, SHEET_CSS } from './draw.js';
import { frontElevation, sideSection, planSection, drawerExploded, flowSchematic, rainBar, skimmerSchematic, plumbingDiagram } from './assembly.js';
import { dxfParts, layoutRows, download } from './dxf.js';
import { createScene } from './scene.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
const style = el('style', '', SHEET_CSS);
document.head.appendChild(style);

const TABS = ['model', 'assembly', 'parts', 'cut', 'plumb', 'notes'];
const form = $('#params');
const statusBox = $('#status');
let P = { ...DEFAULTS }, D = null, uniq = [], scene = null, sceneOk = true, curTab = 'model', curPart = null;
const dirty = { assembly: true, parts: true, cut: true, plumb: true, notes: true };
const timer = {};

function debounce(name, fn, ms = 140) { clearTimeout(timer[name]); timer[name] = setTimeout(fn, ms); }

// ---- state --------------------------------------------------------------------------------------
function readHash() {
  const h = parse(location.hash);
  if (h.tab && TABS.includes(h.tab)) curTab = h.tab;
  P = { ...DEFAULTS, ...h };
  if (!Array.isArray(P.Oh) || P.Oh.length !== 3) P.Oh = DEFAULTS.Oh;
  if (h.part) curPart = h.part;
  const pick = (k, ok) => { if (!ok.includes(P[k])) P[k] = DEFAULTS[k]; };
  pick('W', [150, 180, 200]); pick('t', [5, 8]); pick('tt', [3, 4, 5]); pick('pipeOd', [20, 25, 32]); pick('bars', [1, 2]); pick('downOd', [25, 32, 40]); pick('color', ['clear', 'white', 'black']);
  P.Oh = P.Oh.map((v) => (Number.isFinite(v) ? v : DEFAULTS.Oh[0]));
}
function writeHash() {
  const q = new URLSearchParams({ tab: curTab, ...serialize(P) });
  if (curPart) q.set('part', curPart);
  history.replaceState(null, '', '#' + q.toString());
}
function readForm() {
  form.querySelectorAll('input[type=number]').forEach((f) => f.setAttribute('aria-invalid', String(!f.checkValidity())));
  new FormData(form).forEach((v, k) => {
    const num = k !== 'color';
    const n = Number(v);
    if (k.startsWith('oh')) P.Oh[+k.slice(2)] = n;
    else P[k] = num ? n : v;
  });
}
function fillForm() {
  Object.keys(DEFAULTS).forEach((k) => {
    if (k === 'Oh') P.Oh.forEach((o, i) => { $(`#p-oh${i}`).value = o; });
    else if (typeof P[k] === 'number') { const f = $(`#p-${k}`); if (f) f.value = P[k]; }
  });
  ['W', 't', 'tt', 'pipeOd', 'bars', 'downOd', 'color'].forEach((k) => { const r = form.querySelector(`input[name="${k}"][value="${P[k]}"]`); if (r) r.checked = true; });
}

// ---- rebuild --------------------------------------------------------------------------------------
function rebuild() {
  readForm();
  D = build(P);
  uniq = uniqueParts(D.parts);
  if (scene) { scene.set('color', P.color); scene.setDesign(D); }
  renderStatus(); renderStats();
  Object.keys(dirty).forEach((k) => { dirty[k] = true; });
  if (curTab !== 'model') renderPanel(curTab);
  writeHash();
}

function renderStatus() {
  const bad = [...D.errors, ...D.warn];
  statusBox.innerHTML = bad.length ? `<ul>${bad.map((t) => `<li>${t}</li>`).join('')}</ul>` : '';
  const blocked = D.errors.length > 0;
  ['#printBtn', '#copyLink'].forEach((s) => $(s).toggleAttribute('aria-disabled', blocked));
}

const row = (k, v) => `<dt>${k}</dt><dd>${v}</dd>`;
const mass = (kg) => (kg < 1 ? Math.round(kg * 1000) + ' g' : fmt(kg) + ' kg');
function renderStats() {
  const d = D.dims, c = D.checks, st = c.struct;
  $('#structStats').innerHTML = [
    row('每只抽屉的滤材重', `${fmt(st.mediaLoad, 2)}<small> kg，按湿陶瓷环</small>`),
    row('底板下挠', `${fmt(st.defl, 2)}<small> mm</small>`),
    row('粘接线剪应力', `${fmt(st.shearK, 0)}<small> kPa</small>`),
    row('粘接边应力', `${fmt(st.edgeM, 2)}<small> MPa</small>`),
    row('手按 30 N 时的应力', `${fmt(st.pressM, 1)}<small> MPa</small>${st.pressM > st.creepM ? ' <small>偏高</small>' : ''}`),
    row('蠕变阈值', `${st.creepM}<small> MPa，浇铸亚克力</small>`)
  ].join('');
  $('#stats').innerHTML = [
    row('外形尺寸（长 × 宽 × 高）', `${fmt(d.L)} × ${fmt(d.W)} × ${fmt(d.H)}<small> mm</small>`),
    row('抽屉内腔（单层）', `${fmt(d.trayIn.w)} × ${fmt(d.trayIn.d)} × ${fmt(d.trayIn.h)}<small> mm</small>`),
    row('单层滤床体积', `${fmt(c.bedVol)}<small> L</small>`),
    row('滤材湿重（按陶瓷环估算）', `${fmt(c.mediaKg)}<small> kg</small>`),
    row('亚克力重量', `${fmt(c.acrylicKg)}<small> kg</small>`),
    row('装滤材后总重', `${fmt(c.totalKg)}<small> kg</small>`),
    row('滤材仓（后板到挡水板）', `${fmt(d.trayIn.w)} × ${fmt(d.trayIn.d)}<small> mm</small>`)
  ].join('');
  const flag = (on, t) => (on ? ` <small>${t}</small>` : '');
  renderLegend();
  $('#checks').innerHTML = [
    row('雨淋管内流速', `${fmt(c.vPipe)}<small> m/s，每根</small>${flag(c.vPipe > 0.6, '偏高')}`),
    row('雨淋孔', `${d.nBars} 根 × ${d.rain.perBar} 个 Ø${fmt(d.rain.holeD)}<small>，间距 ${fmt(d.rain.pitch)}</small>`),
    row('孔面积与管截面之比', `${fmt(c.ratio)}${flag(c.ratio > 0.95, '偏大')}`),
    row('雨淋管内水头', `${fmt(c.headMm)}<small> mm</small>`),
    row('右水槽水位', `${fmt(c.outletLevel)}<small> mm，低于溢流短管口 </small>${fmt(d.standH)}<small> mm</small>${flag(c.outletLevel > d.standH - 2, '偏高')}`),
    row('底板远端水膜', `${fmt(c.film)}<small> mm，到最下层滑道框还有 </small>${fmt(d.floorClear)}<small> mm</small>${flag(c.film > d.floorClear - 3, '偏厚')}`),
    row('喷口流速', `${fmt(c.vNoz)}<small> m/s，Ø${fmt(d.down.nozzleId)}</small>${flag(c.nozzleHead > c.nozzleRoom - 8, '会回灌')}`),
    row('抽屉堵死时水位', `离上沿 ${fmt(c.trayFlood)}<small> mm；溢流孔挡住一半时 </small>${fmt(c.trayFloodHalf)}<small> mm</small>${flag(c.trayFloodHalf < 0, '会漫出')}`),
    row('抠手位排水孔', `${fmt(c.drainCap)}<small> L/h，水泵 ${fmt(c.flow)}</small>${flag(c.drainCap < c.flow, '不足')}`)
  ].join('');
}

// ---- feature table of one part --------------------------------------------------------------------
function featureRows(q) {
  const groups = new Map();
  q.holes.forEach((h) => {
    const key = `${h.k}|${h.d || ''}|${h.w || ''}|${h.h || ''}|${h.label || ''}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(h);
  });
  return [...groups.values()].map((list, i) => {
    const h = list[0];
    const ys = [...new Set(list.map((x) => x.y))].sort((a, b) => a - b);
    const xs = [...new Set(list.map((x) => x.x))].sort((a, b) => a - b);
    const run = (arr) => (arr.length > 1 ? `${arr.length} × ${fmt((arr[arr.length - 1] - arr[0]) / (arr.length - 1))}` : '');
    const spec = h.k === 'c' ? `Ø${fmt(h.d)}` : `${fmt(h.w)} × ${fmt(h.h)}`;
    const pitch = run(xs) ? `横向 ${run(xs)}` : run(ys) ? `纵向 ${run(ys)}` : '';
    return `<tr><td class="num">F${i + 1}</td><td>${featureName(h)}</td><td class="num">${spec}</td><td class="num r">${fmt(h.x)}</td><td class="num r">${fmt(h.y)}</td><td class="num">${list.length > 1 ? `${list.length} 个` : '1 个'}</td><td class="num">${pitch}</td></tr>`;
  }).join('');
}
const featTable = (q, cls = '') => (q.holes.length ? `<div class="scroll ${cls}"><table class="reg"><caption class="visually-hidden">${q.id} 的特征坐标</caption><thead><tr><th scope="col">编号</th><th scope="col">特征</th><th scope="col">规格</th><th scope="col" class="r">X</th><th scope="col" class="r">Y</th><th scope="col">数量</th><th scope="col">间距</th></tr></thead><tbody>${featureRows(q)}</tbody></table></div>` : '<p class="part__note">本零件没有孔，按外形尺寸开料。</p>');

// ---- panels -----------------------------------------------------------------------------------------
// A downloaded SVG carries its own tokens, so it opens white on any machine.
const FILE_TOKENS = { ink: '#102a4c', 'ink-2': '#3a5578', fill: 'rgba(16,42,76,0.06)', flow: '#102a4c', paper: '#ffffff' };
const FILE_VARS = "svg{--d-face-1:rgba(16,42,76,.26);--d-face-2:rgba(16,42,76,.13);--d-face-3:rgba(16,42,76,.06);--font-display:'Chakra Petch',sans-serif;--font-body:'IBM Plex Sans','Microsoft YaHei',sans-serif;--font-outlier:'IBM Plex Mono',monospace;--tracking-display:-0.012em}";
function standalone(svg) {
  const css = SHEET_CSS.replace(/var\(--d-([a-z0-9-]+)\)/g, (m, k) => 'var(--d-' + k + ',' + (FILE_TOKENS[k] || '#102a4c') + ')');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' + svg.replace(/(<svg [^>]*>)/, '$1<style>' + css + FILE_VARS + '</style>');
}
function svgDownload(name, svg) {
  return () => download(name + '.svg', standalone(svg), 'image/svg+xml');
}
function renderAssembly() {
  const d = D.dims;
  const figs = [
    [sideSection(D), '侧剖面 A-A', '剖切面穿过抽屉区。支腿把抽屉底板架空，滑道框中间敞开；前板下方是挡水沿', 0],
    [drawerExploded(D), '抽屉装配图', '抽屉的六块板，沿安装方向拉开。编号对应零件图和开料清单', 1],
    [frontElevation(D), '正视图', '抽屉关闭时前面齐平。虚线是藏在箱体内的立管、雨淋管和缺口', 1],
    [planSection(D), '俯视剖面 B-B', '去掉顶盖，在上层开口一半高度处剖切。虚线是上方的分水盒、雨淋管和下方的孔', 1],
    [flowSchematic(D), '水路示意', '水从左下进，自上而下滴流三层，经右立板下沿的缺口进右水槽，从下水管贴底吹出。前板上没有任何穿孔', 1],
    [rainBar(D), '雨淋管展开钻孔图 P02', '前后各一根，按图钻孔。中心线是管的最低点，孔口朝下', 1],
    [skimmerSchematic(D), '除油膜分支示意', '加在水泵进水侧的缸内管路，箱体不用改。关小微调阀，水改从水面进', 0]
  ];
  $('#sheets').innerHTML = figs.map(([svg, title, text, wide], i) => `<figure class="sheet${wide ? ' sheet--wide' : ''}"><div class="sheet__fig">${svg}</div><figcaption><span><b>${title}</b> ${text}</span><button class="btn" type="button" data-svg="${i}">下载 SVG</button></figcaption></figure>`).join('');
  figs.forEach(([svg, title], i) => { $('[data-svg="' + i + '"]', $('#sheets')).addEventListener('click', svgDownload(String(i + 1).padStart(2, '0') + '-' + title.split(' ')[0], standalone(svg))); });
  const reg = `<section class="ledger"><h3>零件明细</h3><div class="scroll"><table class="reg"><thead><tr><th scope="col">编号</th><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col" class="r">厚</th><th scope="col" class="r">长 × 宽</th><th scope="col">所在位置</th></tr></thead><tbody>${uniq.map((q) => `<tr><td class="num">${pid(q.id)}</td><td>${q.name}</td><td class="num r">${q.qty}</td><td class="num r">${q.th}</td><td class="num r">${fmt(q.w)} × ${fmt(q.h)}</td><td>${where(q)}</td></tr>`).join('')}</tbody></table></div></section>`;
  let lg = $('.ledger', $('#panel-assembly'));
  if (lg) lg.outerHTML = reg; else $('#panel-assembly').insertAdjacentHTML('beforeend', reg);
}
function where(q) {
  if (q.group === 'tray') return `抽屉（${['下', '中', '上'][Math.min(...q.layers)]}层）`;
  return { A01: '箱体底', A02: '箱体前面', A03: '箱体后面', A04: '箱体左右两端', A06: '抽屉之间，托住上层抽屉的支腿', A07: '左端内侧', A08: '右端内侧，耳孔托雨淋管，下沿有通水缺口', C01: '雨淋区左端', C02: '雨淋区左端', C03: '雨淋区左端', C05: '雨淋区左端', A09: '箱体顶部，活动', A10: '内角，顶盖下' }[q.id] || '';
}

// ---- Bought-in fittings: the shopping reference. One numbered list for the 3D labels, the
// diagram, this table, the cut list's hardware section and the print.
function fittingTable(D, full, rows) {
  const list = rows || D.dims.plumb.fittings;
  return `<table class="reg"><caption class="visually-hidden">管件采购清单</caption><thead><tr><th scope="col">编号</th><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col">规格</th>${full ? '<th scope="col">采购时搜</th>' : ''}<th scope="col">装在哪里</th><th scope="col">说明</th></tr></thead><tbody>${list.filter((f) => f.qty > 0).map((f) => `<tr${f.opt ? ' class="opt"' : ''}><td class="num">${f.n}</td><td>${f.name}${f.opt ? '（可选）' : ''}</td><td class="num r">${f.qty}</td><td class="num">${f.spec}</td>${full ? `<td>${f.buy}</td>` : ''}<td>${f.where}</td><td>${f.note}</td></tr>`).join('')}</tbody></table>`;
}
function renderPlumb() {
  const d = D.dims, list = d.plumb.fittings;
  const figs = [
    [plumbingDiagram(D), '管件编号', '正视图加缸底详图。编号与三维视图里“管件”按钮亮起的数字一一对应', 1],
    [skimmerSchematic(D), '除油膜分支的管件', '可选。编号接主清单，画的是从箱子右端看过去的缸内情况', 1]
  ];
  $('#plumbSheets').innerHTML = figs.map(([svg, title, text, wide], i) => `<figure class="sheet${wide ? ' sheet--wide' : ''}"><div class="sheet__fig">${svg}</div><figcaption><span><b>${title}</b> ${text}</span><button class="btn" type="button" data-svg="${i}">下载 SVG</button></figcaption></figure>`).join('');
  figs.forEach(([svg, title], i) => { $('[data-svg="' + i + '"]', $('#plumbSheets')).addEventListener('click', svgDownload('M-' + title.split(' ')[0], standalone(svg))); });
  const main = list.filter((f) => !f.opt && !f.cons), total = main.filter((f) => f.buy && f.kind !== 'made');
  $('#plumbTable').innerHTML = `<div class="scroll">${fittingTable(D, true)}</div>
    <p class="part__note" style="margin-block-start:var(--space-md)"><button class="btn" type="button" id="dlFit">下载清单 CSV</button></p>
    <h3 class="ledger__head">买之前</h3>
    <ol class="plain-list">
      <li>管子看“外径”，管件看“内径”，两个数对上就是同一规格：管件上写“内径 25”，就是插外径 25 的管子。堵头、封堵头就是管堵。</li>
      <li>清单里的长度都是估的。先把弯头、管堵、分水盒摆到位，再量再锯，宁长勿短。溢流短管的长度已经算上底板的厚度。</li>
      <li>管子插进弯头、管堵的接口用 PVC 胶水粘牢，切管用 PVC 专用剪刀，切口才平。下水管、溢流短管与箱体底板之间的缝，分水盒顶板，以及分水盒里面管子四周的一圈，用中性硅酮胶。立管与箱体底板之间不封胶：那是左管槽唯一的排水口。</li>
      <li>雨淋管的孔在管子的最低点，单排，按装配图里的钻孔图钻。没有电钻，可以请做箱子的厂家代钻。</li>
      <li>要买的管件共 ${total.reduce((s, f) => s + f.qty, 0)} 件，分水盒随箱体加工，不用另买。除油膜分支 5 件是可选的。</li>
    </ol>`;
  $('#dlFit').addEventListener('click', () => {
    const lines = [['编号', '名称', '数量', '规格', '采购时搜', '装在哪里', '说明']];
    list.filter((f) => f.qty > 0).forEach((f) => lines.push([f.n, f.name + (f.opt ? '（可选）' : ''), f.qty, f.spec, f.buy, f.where, f.note]));
    download('fittings-list.csv', '﻿' + lines.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n'), 'text/csv');
  });
}
function renderLegend() {
  $('#plumbLegend').innerHTML = D.dims.plumb.fittings.filter((f) => f.at && f.qty > 0).map((f) => `<li${f.opt ? ' class="opt"' : ''}><span class="num">${f.n}</span><span>${f.name}</span></li>`).join('');
}

function renderParts() {
  if (!uniq.find((q) => q.id === curPart)) curPart = uniq[0].id;
  $('#partList').innerHTML = uniq.map((q) => `<button class="pitem" type="button" data-id="${q.id}" aria-current="${q.id === curPart}"><span class="num">${pid(q.id)}</span><span>${q.name}</span><span class="num">×${q.qty}</span></button>`).join('');
  $('#partList').querySelectorAll('.pitem').forEach((b) => b.addEventListener('click', () => { curPart = b.dataset.id; renderParts(); writeHash(); }));
  const q = uniq.find((x) => x.id === curPart);
  const svg = partDrawing(q);
  $('#partView').innerHTML = `<div class="part__head"><h3>${pid(q.id)} ${q.name}</h3><p class="part__meta">${q.qty} 件，厚 ${q.th} mm，${fmt(q.w)} × ${fmt(q.h)} mm，单件约 ${mass(q.mass)}</p></div>
    <div class="part__actions"><button class="btn btn--primary" type="button" id="dlDxf">下载 DXF</button><button class="btn" type="button" id="dlSvg">下载 SVG</button><button class="btn" type="button" id="dlAll">下载全部零件 DXF</button></div>
    <div class="part__fig">${svg}</div>
    ${q.holes.length ? '<h3 class="part__head">特征坐标（mm）</h3>' : ''}
    ${featTable(q)}
    <p class="part__note">基准边是图的左边和下边。圆孔的坐标是圆心，方孔和槽是左下角。${q.notch ? `下沿中间开有腿口，宽 ${fmt(q.notch.w)}，高 ${fmt(q.notch.h)}。` : ''}${q.note}。</p>`;
  $('#dlDxf').addEventListener('click', () => download(`${pid(q.id)}_${q.name}.dxf`, dxfParts([{ ...q, _dx: 0, _dy: 0 }]), 'application/dxf'));
  $('#dlSvg').addEventListener('click', svgDownload(`${pid(q.id)}_${q.name}`, standalone(svg)));
  $('#dlAll').addEventListener('click', () => download('filter-box-all-parts.dxf', dxfParts(layoutRows(uniq.map((x) => ({ ...x })))), 'application/dxf'));
}

function renderCut() {
  const d = D.dims, c = D.checks;
  const byTh = {};
  uniq.forEach((q) => { (byTh[q.th] = byTh[q.th] || []).push(q); });
  const body = Object.keys(byTh).sort((a, b) => a - b).map((th) => {
    const list = byTh[th], area = list.reduce((s, q) => s + q.area * q.qty, 0), kg = list.reduce((s, q) => s + q.mass * q.qty, 0);
    return `<tr class="group"><td colspan="8">${th} mm 板材：${list.reduce((s, q) => s + q.qty, 0)} 件，净面积 ${fmt(area / 1e6, 2)} m²，净重 ${fmt(kg)} kg</td></tr>` + list.map((q) => `<tr><td class="num">${pid(q.id)}</td><td>${q.name}</td><td class="num r">${q.qty}</td><td class="num r">${fmt(q.w)}</td><td class="num r">${fmt(q.h)}</td><td class="num r">${q.th}</td><td class="num r">${fmt(q.area / 100)}</td><td>${q.note}</td></tr>`).join('');
  }).join('');
  const dn = d.down, od = fmt(d.pipeOd), dnS = fmt(dn.od), tee = '';
  $('#cutList').innerHTML = `<div class="scroll"><table class="reg"><thead><tr><th scope="col">编号</th><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col" class="r">长</th><th scope="col" class="r">宽</th><th scope="col" class="r">厚</th><th scope="col" class="r">面积 cm²</th><th scope="col">备注</th></tr></thead><tbody>${body}</tbody></table></div>
    <section class="ledger"><h3>外购件</h3><p class="part__note">编号、规格和采购用词见“管件采购”页。</p><div class="scroll"><table class="reg"><thead><tr><th scope="col">编号</th><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col">规格</th><th scope="col">说明</th></tr></thead><tbody>${d.plumb.fittings.filter((f) => f.qty > 0).map((f) => `<tr><td class="num">${f.n}</td><td>${f.name}${f.opt ? '（可选）' : ''}</td><td class="num r">${f.qty}</td><td class="num">${f.spec}</td><td>${f.where}${f.note ? '；' + f.note : ''}</td></tr>`).join('')}</tbody></table></div></section>
    <div class="led"><button class="btn" type="button" id="dlCsv">下载清单 CSV</button></div>`;
  $('#dlCsv').addEventListener('click', () => {
    const lines = [['编号', '名称', '数量', '长mm', '宽mm', '厚mm', '材质', '备注']];
    uniq.forEach((q) => lines.push([pid(q.id), q.name, q.qty, fmt(q.w), fmt(q.h), q.th, `亚克力 ${q.th}mm`, q.note]));
    download('cut-list.csv', '﻿' + lines.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n'), 'text/csv');
  });
}

function noteSections() {
  const d = D.dims, c = D.checks, st = c.struct, bedMax = (tr) => Math.floor(tr.rim - (d.ovDrop + d.ovD / 2) - (tr.yBot + d.tt)), col = { clear: '透明', white: '瓷白', black: '黑色' }[P.color] || '透明';
  const maxBed = bedMax(D.trays[2]);
  const notes = [
    ['材料', `<p>浇铸亚克力，${col}。箱体用 ${fmt(d.t)} mm 板，抽屉用 ${fmt(d.tt)} mm 板，各用同一批板材，避免色差。不要用挤出板。</p><p>管件外购，清单见“管件采购”。PVC 或亚克力管均可。</p>`],
    ['开料', `<ol><li>全部零件都是平板，可激光切割或 CNC 铣削，按零件图或 DXF 开料。</li><li>未注尺寸公差 ±0.2 mm。</li><li>抽屉前面板和抽屉侧板的高度、宽度公差取 0 到 −0.3 mm，宁小勿大。抽屉底板、后板、挡水板的长度在图上已经比侧板内距短 ${fmt(d.fitC)} mm，按图加工即可。</li><li>抽屉口内角 R1.2，其余按图。</li><li>激光切割的零件粘接前先退火，约 70 °C 保温 2 小时，减少粘接开裂。</li></ol>`],
    ['抛光', `<ol><li>前面、两端面、顶面的切割边抛光到透明。</li><li>粘接边保持切割面平整即可，不必抛光。</li><li>孔口去毛刺，不许崩边。</li></ol>`],
    ['箱体粘接', `<ol><li>顺序不能乱：每一块板都要在前面的板粘牢之前放得进去。后板平放作底（外面朝下），走线缺口朝下，在左端。</li><li>底板立在它上面：后沿粘在后板内壁的下沿，底面与后板下沿齐平，用靠模保持垂直。</li><li>左右两块端板放在底板两端：立在台面上，内壁顶住底板的端边，后沿粘在后板上，用靠模保证 90°。</li><li>左立板立在底板上，距左端板内壁 ${fmt(d.cw)} mm，后沿粘在后板上。</li><li>三只滑道框是同一张图：后沿粘在后板上，左端顶住左立板，上表面距底板上表面分别是 ${fmt(d.openLo.map((y) => y - d.t).join('、'))} mm。滑道框的上表面要与它上面那个抽屉口的下沿齐平：只许高、不许低，误差 0 到 +0.3 mm。低了，抽屉推进去会卡在抽屉口的下沿。</li><li>右立板立在底板上，面贴住三只滑道框的右端，后沿粘在后板上。通水缺口朝下，耳孔朝上。</li><li>粘四个顶盖限位块，贴内角，上表面比箱体顶面低 ${fmt(d.t)} mm。</li><li>分水盒在箱体左端内侧拼装，左边借箱体左端板，顺序不能乱：立管先插好，上口穿过分水盒底板的孔；粘底板、前板、后板；两根雨淋管从右水槽穿进右立板的耳孔，左端伸到分水盒的位置；右板最后套进两根管端再粘。顶板用中性硅酮胶封，不用溶剂胶。立管、雨淋管与孔之间的缝，都在盒子里面用中性硅酮胶封一圈：不封的话，水会绕过雨淋孔从缝里直接流走。</li><li>三只抽屉放进去试推拉，都要能推到底、整只拉出来。然后才合前板：三个抽屉口对准，下沿与底板、端板的下沿齐平。前板最下面一段是 ${fmt(d.sill)} mm 高的挡水沿，整条实心，不许开孔或开槽。</li><li>用氯仿或二氯甲烷从针管注胶，胶要灌满整条缝，以缝线刚变透明为准，不流挂。</li><li>粘完 24 小时后再试水。</li></ol>`],
    ['抽屉粘接', `<ol><li>三只抽屉是同一套图，每只 6 块板：前面板、底板、左右侧板、后板、挡水板。抽屉是活动件，不和箱体粘接。</li><li>前面板整板无孔。嵌进抽屉口后，上方留 ${fmt(d.gT)} mm 通缝当抠手位，下方留 ${fmt(d.gB)} mm。</li><li>底板夹在侧板和后板之间，底面与侧板主下沿齐平，支腿朝下。沥水孔密的一片朝后；靠前只有一排小孔的窄条是抠手位的底。</li><li>侧板前端顶在前面板背面。</li><li>挡水板立在底板上，距前面板 ${fmt(d.recess)} mm，底边和两端都要粘到，不能漏。它和前面板之间的窄槽就是抠手位，不通滤材仓。</li><li>后板和挡水板不要装反：带一排 Ø${d.ovD} 溢流孔的是后板，靠箱体后部，上沿比侧板低 ${fmt(d.backDrop)} mm；无孔的是挡水板，靠前面板。</li></ol>`],
    ['走水', `<ol><li>水泵，一根立管，分水盒，前后两根雨淋管。两根管从同一个满水的盒子里出水，水量相同。</li><li>水从上到下：雨淋孔滴到上层过滤棉上，再从上层抽屉底板的圆孔滴到中层滤材上，再到下层。抽屉之间没有第二层孔板。</li><li>底板的水经右立板下沿的缺口进右水槽，从下水管回到缸里。</li><li>前板只有三个抽屉口，没有别的孔；抽屉前面板整板无孔。哪只抽屉堵死了，水涨到它后板上沿下面那排溢流孔，就从那里翻进抽屉后面的缝，落回箱内。抠手缝后面隔着一块顶到上沿的挡水板，水到不了。</li><li>最下层抽屉的缝离底板 ${fmt(d.sill + d.gB)} mm，比底板上的积水（约 ${fmt(c.outletLevel)} mm）高。</li><li>下水管万一堵住，右水槽的水涨到两段溢流短管的管口，就从那里回缸，涨不到挡水沿。</li><li>立管与箱体底板之间不封胶：左管槽里溅进的水，只从立管孔这一处排走。</li></ol>`],
    ['滤材与维护', `<ol><li>上层放过滤棉，从上到下粗棉、细棉，共约 ${fmt(P.mediaDepth)} mm。大颗粒先在这里挡住，下面的生化滤材才不容易堵。</li><li>中层、下层放生化滤材，陶瓷环、石英球之类，每层约 ${fmt(P.mediaDepth)} mm，松松放平，不压实。滤材顶面要低于后板溢流孔的下沿，最多约 ${fmt(maxBed)} mm。滤材粒径要大于 ${d.ovD} mm，细砂和碎粒装袋再放。</li><li>流量按缸水体每小时 5 到 8 倍选。这个缸约 65 L，对应 300 到 520 L/h。这里是按 ${fmt(c.flow)} L/h 校核的，偏大一点也能用，只是上层棉要洗得勤。买泵不要超过这个数。</li><li>每周洗一次上层过滤棉，用缸里换出来的水轻搓。生化滤材只用缸水涮，不用自来水冲。</li><li>拉出抽屉超过一半时，另一只手从下面托住抽屉底：装了滤材的抽屉头重。</li></ol>`],
    ['抽屉强度', `<ol><li>一只抽屉装满湿陶瓷环约 ${fmt(st.mediaLoad)} kg，四条支腿各承约 ${fmt(st.legN)} N。</li><li>按四边粘接的板估算：底板下挠 ${fmt(st.defl, 2)} mm，底板粘接线上的剪应力 ${fmt(st.shearK)} kPa，粘接边应力 ${fmt(st.edgeM, 2)} MPa。</li><li>浇铸亚克力的蠕变阈值约 ${st.creepM} MPa，长期应力不到它的 ${fmt(st.creepM / st.edgeM, 0)} 分之一，放多少年也不会被滤材压弯。</li><li>用手按底板（约 30 N）时应力约 ${fmt(st.pressM, 1)} MPa，下挠约 ${fmt(st.pressDefl, 2)} mm，松手恢复。${fmt(d.tt)} mm 板够用；3 mm 板在这个力下就接近蠕变阈值，所以不推荐。</li><li>真正会坏的是粘接质量和摔碰：胶要灌满缝，满载的抽屉不要单手提，不要磕台面。</li></ol>`],
    ['试水与检验', `<ol><li>堵住下水管孔和两个溢流孔，装箱体高度一半的水，静置 2 小时，粘接线不许渗漏。</li><li>通水 ${fmt(c.flow)} L/h：右水槽的水面约 ${fmt(c.outletLevel)} mm 高，要低于溢流短管的管口（${fmt(d.standH)} mm），抽屉里不积水；最下层抽屉的前沿、两侧和前脸保持干燥。</li><li>用塑料膜盖住最下层抽屉的底板，通水 2 分钟：水从后板的溢流孔翻回箱内，按所填流量水位离抽屉上沿还有约 ${fmt(c.trayFlood)} mm；抠手缝和前脸不出水。</li><li>堵住下水管 1 分钟：水从两段溢流短管回缸，前脸不出水。</li><li>三只抽屉推到底时前面板与前板基本齐平，上缝 ${fmt(d.gT)} mm，下缝 ${fmt(d.gB)} mm，缝隙均匀，支腿落在滑道框的边条上。每只抽屉都能整只从抽屉口拉出来。</li><li>两根雨淋管都能穿过右立板的耳孔和分水盒，不晃，沿管长每个孔都出水。</li></ol>`],
    ['包装', `<ol><li>抽屉取出单独包装，每只之间垫软膜。</li><li>外观面贴保护膜，粘接线处贴胶带防裂。</li></ol>`],
    ['下单前请确认', `<ol><li>抽屉从箱体前面拉出，前面是面向房间的一侧。拉出 ${fmt(d.Dd)} mm 加上手的余量，这一侧不能被灯架或管线挡住。</li><li>底板上的孔都垂直向下通到缸内：左端 1 个立管孔；右端 1 个下水管孔和 2 个溢流孔。</li><li>箱体坐在缸口上：两端压在缸左右两侧玻璃的上沿，后沿压在后玻璃的上沿，四角垫约 8 mm 的垫块。所以箱体长度要等于缸的外径长。下单前先量缸的外径长，再看缸口有没有包边或盖板滑槽挡着。</li><li>装好滤材后约 ${fmt(c.totalKg)} kg，请确认缸口能承托。</li><li>下水管贴底，喷口朝左端的水泵吹。重力回水的落差只有缸水面到箱底这一段，按所填流量喷口流速约 ${fmt(c.vNoz)} m/s。要更强的水流，需要从水泵出水口另接一路。</li><li>水位是按“离缸口 ${fmt(D.p.tankH - D.p.tankWater)} mm”算的。水面更高，下水管会回灌，要回来改参数。</li><li>左管槽里，立管与底板孔之间不封胶。这是左管槽唯一的排水口，封住了，槽里一旦有水会从走线缺口流到缸外。</li><li>除油膜分支是缸内的管路，不在箱体加工范围内。</li></ol>`]
  ];
  return notes;
}




function renderPanel(tab) {
  if (!D || D.errors.length) return;
  if (tab === 'assembly') renderAssembly();
  else if (tab === 'parts') renderParts();
  else if (tab === 'cut') renderCut();
  else if (tab === 'plumb') renderPlumb();
  else if (tab === 'notes') renderNotes();
  dirty[tab] = false;
}

// ---- notes tab ---------------------------------------------------------------------------------------
function renderNotes() {
  $('#notes').innerHTML = noteSections().map(([t, b]) => `<section class="note"><h3>${t}</h3>${b}</section>`).join('');
}

// ---- print pack --------------------------------------------------------------------------------------
// A printed drawing gets a fixed box on its sheet (A4 landscape at 96 dpi); scale it to fit.
// Half a sheet beside another figure: 455 x 520. A whole sheet: 961 x 536. Above a table: 961 x 334.
function fit(svg, maxW, maxH) {
  const m = svg.match(/<svg [^>]*?width="(\d+)" height="(\d+)"/);
  if (!m) return svg;
  const k = Math.min(1, maxW / +m[1], maxH / +m[2]);
  return svg.replace(`width="${m[1]}" height="${m[2]}"`, `width="${Math.round(m[1] * k)}" height="${Math.round(m[2] * k)}"`);
}
function sheet(title, sub, body, cls = '') {
  return `<section class="psheet ${cls}"><div class="ptitle"><h2>${title}</h2><p>${sub}</p></div>${body}</section>`;
}
// The paper set: cover, assembly, rain bar, the drawer drawings with the register, the cut list,
// one sheet per part, then the making notes on two sheets. A4 landscape, one sheet a page.
function buildPrint() {
  if (!D) return;
  const d = D.dims, c = D.checks;
  const head = `长 ${fmt(d.L)} × 宽 ${fmt(d.W)} × 高 ${fmt(d.H)} mm`;
  const date = new Date();
  const stamp = `${date.getFullYear()} 年 ${date.getMonth() + 1} 月 ${date.getDate()} 日打印，尺寸单位 mm`;
  const fig = (svg, cap = '') => `<figure class="sheet"><div class="sheet__fig">${svg}</div>${cap ? `<figcaption><b>${cap}</b></figcaption>` : ''}</figure>`;
  const body2 = (a, b) => `<div class="psheet__body">${a}${b}</div>`;
  const out = [];

  // cover: the model as a cyanotype beside the title block
  let hero = fig(fit(frontElevation(D, { maxW: 420, maxH: 440 }), 553, 530), '正视图');
  try {
    if (scene) {
      const [cw, ch] = scene.size(), hk = Math.min(553 / cw, 530 / ch);
      hero = `<figure class="sheet"><div class="sheet__fig cyan"><img src="${scene.snapshot()}" alt="上滤盒三维模型" width="${Math.round(cw * hk)}" height="${Math.round(ch * hk)}"></div><figcaption><b>外形示意</b>（三维模型，等轴测）</figcaption></figure>`;     }
  } catch (e) { /* keep the elevation */ }
  const register = `<div class="psheet__text"><table class="reg"><caption class="visually-hidden">设计参数</caption><tbody>
    <tr><th scope="row">用途</th><td>${fmt(P.tankL)} × ${fmt(P.tankD)} × ${fmt(P.tankH)} mm 鱼缸的上置过滤盒</td></tr>
    <tr><th scope="row">外形</th><td>${head}</td></tr>
    <tr><th scope="row">结构</th><td>三层抽屉，上层过滤棉，下层两层滤材，滴流式。一根立管经分水盒分成 ${d.nBars} 根雨淋管</td></tr>
    <tr><th scope="row">板材</th><td>亚克力，箱体 ${fmt(d.t)} mm，抽屉 ${fmt(d.tt)} mm</td></tr>
    <tr><th scope="row">零件</th><td>${uniq.length} 种，共 ${uniq.reduce((s, q) => s + q.qty, 0)} 件，另有外购管件</td></tr>
    <tr><th scope="row">开孔</th><td>底板左端立管孔 Ø${fmt(d.riserHole)}，右端下水管孔 Ø${fmt(d.outlet.d)} 加 2 个溢流孔 Ø${fmt(d.outlet.d)}；前板只有三个抽屉口，没有别的孔</td></tr>
    <tr><th scope="row">设计流量</th><td>${fmt(c.flow)} L/h，雨淋管 Ø${fmt(d.pipeOd)}</td></tr>
    <tr><th scope="row">装好滤材后重</th><td>约 ${fmt(c.totalKg)} kg</td></tr></tbody></table>
    <h3 class="gap">下单前请确认</h3><ol><li>抽屉从箱体前面拉出，前面朝向房间。</li><li>箱体坐在缸口三边玻璃的上沿，四角垫约 8 mm 的垫块；箱体长度要等于缸的外径长。</li><li>每只抽屉 6 块板，三只共 18 块，都不粘死。装好滤材后整盒约 ${fmt(c.totalKg)} kg。</li></ol></div>`;
  out.push(sheet('上滤盒加工图', stamp, `<div class="psheet__body psheet--coverbody">${hero}${register}</div>`, 'psheet--cover'));

  out.push(sheet('装配图 1，正视与侧剖', stamp, body2(fig(fit(frontElevation(D, { maxW: 420, maxH: 470 }), 455, 520), '正视图'), fig(fit(sideSection(D, { maxW: 420, maxH: 470 }), 455, 520), '侧剖面 A-A'))));
  out.push(sheet('装配图 2，俯视与水路', stamp, body2(fig(fit(planSection(D, { maxW: 520, maxH: 300 }), 455, 520), '俯视剖面 B-B'), fig(fit(flowSchematic(D, { maxW: 500, maxH: 400 }), 455, 520), '水路示意'))));
  out.push(sheet('雨淋管钻孔图 P02', `${stamp}。外购 Ø${fmt(d.pipeOd)} 管 ${d.nBars} 根，各长 ${fmt(d.plumb.barLen)} mm`, `<div class="psheet__body one">${fig(fit(rainBar(D, { maxW: 760, maxH: 300 }), 961, 536), '展开图：横轴沿管长，纵轴是展开的周长，中心线对着管的最低点')}</div>`));
  const skRows = d.plumb.fittings.filter((f) => f.opt).map((f) => `<tr><th scope="row">${f.n} ${f.name}</th><td>${f.qty} 个，${f.spec}</td></tr>`).join('');
  const reg = `<div class="scroll"><table class="reg"><thead><tr><th scope="col">编号</th><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col" class="r">厚</th><th scope="col" class="r">长 × 宽</th></tr></thead><tbody>${uniq.map((q) => `<tr><td class="num">${pid(q.id)}</td><td>${q.name}</td><td class="num r">${q.qty}</td><td class="num r">${q.th}</td><td class="num r">${fmt(q.w)} × ${fmt(q.h)}</td></tr>`).join('')}</tbody></table></div>`;
  out.push(sheet('除油膜分支示意', stamp, body2(fig(fit(skimmerSchematic(D, { maxW: 330, maxH: 470 }), 455, 520), '加在水泵进水侧的缸内管路，箱体不加工'), `<div class="psheet__text"><h3>外购件</h3><table class="reg"><tbody>${skRows}</tbody></table><p class="gap">关小微调阀，水改从水面进，油膜被吸走。微调阀关不死，调到水面油膜被吸走为止。</p></div>`)));

  out.push(sheet('装配图 3，抽屉装配与零件明细', stamp, body2(fig(fit(drawerExploded(D, { maxW: 440, maxH: 460, legend: false }), 455, 480), '抽屉的六块板，沿安装方向拉开'), `<div class="psheet__text"><h3>零件明细</h3>${reg}</div>`)));

  const cutHtml = $('#cutList').innerHTML.replace(/<button[^>]*>[^<]*<\/button>/, '').replace(/ class="btn"/g, '');
  const [cutA, cutB] = cutHtml.split(/(?=<section class="ledger">)/);
  out.push(sheet('开料清单', stamp, `<div class="psheet__body one psheet__body--mid"><div class="psheet__text">${cutA}</div></div>`));
  out.push(sheet('管件采购 1，编号图', stamp, `<div class="psheet__body one">${fig(fit(plumbingDiagram(D, { maxW: 640, maxH: 460 }), 961, 536), '正视图加缸底详图，编号与采购清单一一对应')}</div>`));


  uniq.forEach((q) => {
    const note = `<div class="psheet__text">${q.holes.length ? '<h3>特征坐标（mm）</h3>' : ''}${featTable(q)}<p>基准边是图的左边和下边。圆孔坐标是圆心，方孔和槽是左下角。${q.note}。</p></div>`;
    out.push(sheet(`零件图 ${pid(q.id)}，${q.name}`, `${q.qty} 件，厚 ${q.th} mm，${stamp}`, `<div class="psheet__body one psheet__body--stack">${fig(fit(partDrawing(q, { maxW: 640, maxH: 340 }), 961, 334))}${note}</div>`));
  });

  const fitCols = (rows, last) => `<table class="reg"><thead><tr><th scope="col">编号</th><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col">规格</th><th scope="col">${last}</th></tr></thead><tbody>${rows.map((f) => `<tr><td class="num">${f.n}</td><td>${f.name}</td><td class="num r">${f.qty}</td><td>${f.spec}</td><td>${last === '说明' ? f.note : f.where}</td></tr>`).join('')}</tbody></table>`;
  const fitMain = d.plumb.fittings.filter((f) => f.qty > 0 && !f.opt);
  const ns = noteSections();
  const col = (list) => `<div class="psheet__text"><div class="notecol">${list.map(([t, b]) => `<section class="note"><h3>${t}</h3>${b}</section>`).join('')}</div></div>`;
  out.push(sheet('加工说明 1，材料与开料', stamp, body2(col([ns[0], ns[2]]), col([ns[1]]))));
  out.push(sheet('加工说明 2，箱体粘接', stamp, `<div class="psheet__body one">${col([ns[3]])}</div>`));
  out.push(sheet('加工说明 3，抽屉粘接与强度', stamp, body2(col([ns[4], ns[9]]), col([ns[7]]))));
  out.push(sheet('加工说明 4，走水与滤材', stamp, `<div class="psheet__body one">${col([ns[5], ns[6]])}</div>`));
  out.push(sheet('加工说明 5，检验与下单前确认', stamp, body2(col([ns[8]]), col([ns[10]]))));
  $('#print').innerHTML = out.join('');
}

// ---- tabs --------------------------------------------------------------------------------------------
function show(tab) {
  curTab = tab;
  TABS.forEach((t) => {
    const on = t === tab, p = $(`#panel-${t}`), b = $(`#tab-${t}`);
    p.hidden = !on; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1;
  });
  if (dirty[tab]) renderPanel(tab);
  if (sceneOk && scene) { if (tab === 'model' && !document.hidden) scene.start(); else scene.stop(); }
  writeHash();
}

// ---- wiring ------------------------------------------------------------------------------------------
function wire() {
  document.documentElement.classList.add('js');
  readHash(); fillForm();
  D = build(P); uniq = uniqueParts(D.parts);
  try { scene = createScene($('#viewport')); scene.set('color', P.color); scene.setDesign(D); }
  catch (e) { sceneOk = false; $('#viewport').innerHTML = '<p style="padding:var(--space-lg)">这个浏览器打不开三维视图，其余图纸不受影响。</p>'; }
  renderStatus(); renderStats();
  show(curTab);
  if (sceneOk) scene.start();

  form.addEventListener('input', () => debounce('form', rebuild, 160));
  form.addEventListener('change', () => debounce('form', rebuild, 160));
  $('#reset').addEventListener('click', () => { P = { ...DEFAULTS }; fillForm(); rebuild(); });
  const copy = async (btn) => {
    const url = location.href;
    try { await navigator.clipboard.writeText(url); } catch (e) { const t = el('textarea'); t.value = url; document.body.appendChild(t); t.select(); document.execCommand('copy'); t.remove(); }
    const old = btn.textContent; btn.textContent = '已复制'; setTimeout(() => { btn.textContent = old; }, 1600);
  };
  $('#copyLink').addEventListener('click', (e) => { if (!e.currentTarget.hasAttribute('aria-disabled')) copy(e.currentTarget); });
  const print = () => { if (D.errors.length) return; Object.keys(dirty).forEach((k) => { dirty[k] = true; }); TABS.filter((t) => t !== 'model').forEach(renderPanel); buildPrint(); window.print(); };
  $('#printBtn').addEventListener('click', print);
  window.addEventListener('beforeprint', () => { if (D && !D.errors.length) { TABS.filter((t) => t !== 'model').forEach((t) => { if (dirty[t]) renderPanel(t); }); buildPrint(); } });

  document.querySelectorAll('.tab').forEach((b) => {
    b.addEventListener('click', () => show(b.id.replace('tab-', '')));
    b.addEventListener('keydown', (e) => {
      const i = TABS.indexOf(b.id.replace('tab-', ''));
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const n = TABS[(i + (e.key === 'ArrowRight' ? 1 : TABS.length - 1)) % TABS.length]; show(n); $(`#tab-${n}`).focus(); }
    });
  });
  document.querySelectorAll('[data-toggle]').forEach((b) => b.addEventListener('click', () => {
    const on = b.getAttribute('aria-pressed') !== 'true';
    b.setAttribute('aria-pressed', String(on));
    if (scene) scene.set(b.dataset.toggle, on);
    if (b.dataset.toggle === 'plumb') $('#viewport').dataset.plumb = on ? 'on' : 'off';
  }));
  if (scene) {
    $('#segView').addEventListener('change', () => { const v = form2view(); if (v) scene.setView(v); });
    const form2view = () => { const r = document.querySelector('input[name="view"]:checked'); return r ? r.value : null; };
    document.querySelectorAll('[data-open]').forEach((r) => r.addEventListener('input', () => { const o = [0, 0, 0]; document.querySelectorAll('[data-open]').forEach((x) => { o[+x.dataset.open] = x.value / 100; }); scene.set('open', o); }));
    $('#explode').addEventListener('input', (e) => scene.set('explode', e.target.value / 100));
    $('#clip').addEventListener('input', (e) => scene.set('clip', 1 - e.target.value / 100 * 0.9));
    $('#shot').addEventListener('click', () => { const a = document.createElement('a'); a.href = scene.snapshot(); a.download = 'filter-box.png'; document.body.appendChild(a); a.click(); a.remove(); });
    document.addEventListener('visibilitychange', () => { if (curTab === 'model' && !document.hidden) scene.start(); else scene.stop(); });
  }
  if (!curPart && uniq.length) curPart = uniq[0].id;
}
wire();
