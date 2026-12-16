// Shell logic: parameters in the URL hash, one rebuild of everything from the model,
// tabs, downloads and the print pack.
import { build, uniqueParts, DEFAULTS, fmt, serialize, parse } from './model.js';
import { partDrawing, featureName, SHEET_CSS } from './draw.js';
import { frontElevation, sideSection, planSection, exploded, flowSchematic, rainBar } from './assembly.js';
import { dxfParts, layoutRows, download } from './dxf.js';
import { createScene } from './scene.js';

const $ = (s, r = document) => r.querySelector(s);
const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
const style = el('style', '', SHEET_CSS);
document.head.appendChild(style);

const TABS = ['model', 'assembly', 'parts', 'cut', 'notes'];
const form = $('#params');
const statusBox = $('#status');
let P = { ...DEFAULTS }, D = null, uniq = [], scene = null, sceneOk = true, curTab = 'model', curPart = null;
const dirty = { assembly: true, parts: true, cut: true, notes: true };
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
  pick('W', [150, 180, 200]); pick('t', [5, 8]); pick('tt', [3, 4, 5]); pick('pipeOd', [20, 25, 32]); pick('color', ['clear', 'white', 'black']);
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
  ['W', 't', 'tt', 'pipeOd', 'color'].forEach((k) => { const r = form.querySelector(`input[name="${k}"][value="${P[k]}"]`); if (r) r.checked = true; });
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
  const d = D.dims, c = D.checks;
  $('#stats').innerHTML = [
    row('外形尺寸（长 × 宽 × 高）', `${fmt(d.L)} × ${fmt(d.W)} × ${fmt(d.H)}<small> mm</small>`),
    row('抽屉内腔（单层）', `${fmt(d.trayIn.w)} × ${fmt(d.trayIn.d)} × ${fmt(d.trayIn.h)}<small> mm</small>`),
    row('单层滤床体积', `${fmt(c.bedVol)}<small> L</small>`),
    row('滤材湿重（按陶瓷环估算）', `${fmt(c.mediaKg)}<small> kg</small>`),
    row('亚克力重量', `${fmt(c.acrylicKg)}<small> kg</small>`),
    row('装滤材后总重', `${fmt(c.totalKg)}<small> kg</small>`),
    row('溢流孔以下的容积', `${fmt(c.floodL)}<small> L</small>`)
  ].join('');
  const flag = (on, t) => (on ? ` <small>${t}</small>` : '');
  $('#checks').innerHTML = [
    row('雨淋管内流速', `${fmt(c.vPipe)}<small> m/s</small>${flag(c.vPipe > 0.6, '偏高')}`),
    row('雨淋孔', `${d.rain.n} × Ø${fmt(d.rain.holeD)}<small>，间距 ${fmt(d.rain.pitch)}</small>`),
    row('孔面积与管截面之比', `${fmt(c.ratio)}${flag(c.ratio > 0.95, '偏大')}`),
    row('雨淋管内水头', `${fmt(c.headMm)}<small> mm</small>`),
    row('出水孔回水水位', `${fmt(c.outletLevel)}<small> / ${fmt(d.legH)} mm 间隙</small>${flag(c.outletLevel > d.legH - 2, '偏高')}`),
    row('底板远端水膜', `${fmt(c.film)}<small> / ${fmt(d.legH)} mm 间隙</small>${flag(c.film > d.legH - 2, '偏厚')}`),
    row('应急溢流口排水能力', `${fmt(c.ovCap)}<small> L/h，水泵 ${fmt(c.flow)}</small>${flag(c.ovCap < c.flow, '不足')}`)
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
    [sideSection(D), '侧剖面 A-A', '剖切面穿过抽屉区。支腿把抽屉底板架空，留出排水间隙', 0],
    [exploded(D), '爆炸图', '抽屉依次拉出，前板在最前。编号对应零件图', 0],
    [frontElevation(D), '正视图', '抽屉关闭时前面齐平，虚线是藏在箱体内的立管和雨淋管', 1],
    [planSection(D), '俯视剖面 B-B', '去掉顶盖，在上层开口一半高度处剖切。虚线是上方的雨淋管和下方的孔', 1],
    [flowSchematic(D), '水路示意', '水从左下进、右上出，自上而下滴流三层', 1],
    [rainBar(D), '雨淋管展开钻孔图 P01', '外购管一根，按图钻孔。中心线是管的最低点，两排孔朝下', 1]
  ];
  $('#sheets').innerHTML = figs.map(([svg, title, text, wide], i) => `<figure class="sheet${wide ? ' sheet--wide' : ''}"><div class="sheet__fig">${svg}</div><figcaption><span><b>${title}</b> ${text}</span><button class="btn" type="button" data-svg="${i}">下载 SVG</button></figcaption></figure>`).join('');
  figs.forEach(([svg, title], i) => { $('[data-svg="' + i + '"]', $('#sheets')).addEventListener('click', svgDownload(String(i + 1).padStart(2, '0') + '-' + title.split(' ')[0], standalone(svg))); });
  const reg = `<section class="ledger"><h3>零件明细</h3><div class="scroll"><table class="reg"><thead><tr><th scope="col">编号</th><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col" class="r">厚</th><th scope="col" class="r">长 × 宽</th><th scope="col">所在位置</th></tr></thead><tbody>${uniq.map((q) => `<tr><td class="num">${q.id.toUpperCase()}</td><td>${q.name}</td><td class="num r">${q.qty}</td><td class="num r">${q.th}</td><td class="num r">${fmt(q.w)} × ${fmt(q.h)}</td><td>${where(q)}</td></tr>`).join('')}</tbody></table></div></section>`;
  let lg = $('.ledger', $('#panel-assembly'));
  if (lg) lg.outerHTML = reg; else $('#panel-assembly').insertAdjacentHTML('beforeend', reg);
}
function where(q) {
  if (q.group === 'tray') return `抽屉（${['下', '中', '上'][Math.min(...q.layers)]}层）`;
  return { A01: '箱体底', A02: '箱体前面', A03: '箱体后面', A04: '箱体左右两端', A06: '抽屉之间', A07: '箱体左右两端内侧', A09: '箱体顶部，活动', A10: '内角，顶盖下' }[q.id] || '';
}

function renderParts() {
  if (!uniq.find((q) => q.id === curPart)) curPart = uniq[0].id;
  $('#partList').innerHTML = uniq.map((q) => `<button class="pitem" type="button" data-id="${q.id}" aria-current="${q.id === curPart}"><span class="num">${q.id.toUpperCase()}</span><span>${q.name}</span><span class="num">×${q.qty}</span></button>`).join('');
  $('#partList').querySelectorAll('.pitem').forEach((b) => b.addEventListener('click', () => { curPart = b.dataset.id; renderParts(); writeHash(); }));
  const q = uniq.find((x) => x.id === curPart);
  const svg = partDrawing(q);
  $('#partView').innerHTML = `<div class="part__head"><h3>${q.id.toUpperCase()} ${q.name}</h3><p class="part__meta">${q.qty} 件，厚 ${q.th} mm，${fmt(q.w)} × ${fmt(q.h)} mm，单件约 ${mass(q.mass)}</p></div>
    <div class="part__actions"><button class="btn btn--primary" type="button" id="dlDxf">下载 DXF</button><button class="btn" type="button" id="dlSvg">下载 SVG</button><button class="btn" type="button" id="dlAll">下载全部零件 DXF</button></div>
    <div class="part__fig">${svg}</div>
    ${q.holes.length ? '<h3 class="part__head">特征坐标（mm）</h3>' : ''}
    ${featTable(q)}
    <p class="part__note">基准边是图的左边和下边。圆孔的坐标是圆心，方孔和槽是左下角。${q.notch ? `下沿中间开有腿口，宽 ${fmt(q.notch.w)}，高 ${fmt(q.notch.h)}。` : ''}${q.note}。</p>`;
  $('#dlDxf').addEventListener('click', () => download(`${q.id.toUpperCase()}_${q.name}.dxf`, dxfParts([{ ...q, _dx: 0, _dy: 0 }]), 'application/dxf'));
  $('#dlSvg').addEventListener('click', svgDownload(`${q.id.toUpperCase()}_${q.name}`, standalone(svg)));
  $('#dlAll').addEventListener('click', () => download('filter-box-all-parts.dxf', dxfParts(layoutRows(uniq.map((x) => ({ ...x })))), 'application/dxf'));
}

function renderCut() {
  const d = D.dims, c = D.checks;
  const byTh = {};
  uniq.forEach((q) => { (byTh[q.th] = byTh[q.th] || []).push(q); });
  const body = Object.keys(byTh).sort((a, b) => a - b).map((th) => {
    const list = byTh[th], area = list.reduce((s, q) => s + q.area * q.qty, 0), kg = list.reduce((s, q) => s + q.mass * q.qty, 0);
    return `<tr class="group"><td colspan="8">${th} mm 板材：${list.reduce((s, q) => s + q.qty, 0)} 件，净面积 ${fmt(area / 1e6, 2)} m²，净重 ${fmt(kg)} kg</td></tr>` + list.map((q) => `<tr><td class="num">${q.id.toUpperCase()}</td><td>${q.name}</td><td class="num r">${q.qty}</td><td class="num r">${fmt(q.w)}</td><td class="num r">${fmt(q.h)}</td><td class="num r">${q.th}</td><td class="num r">${fmt(q.area / 100)}</td><td>${q.note}</td></tr>`).join('');
  }).join('');
  const barLen = d.barLen;
  $('#cutList').innerHTML = `<div class="scroll"><table class="reg"><thead><tr><th scope="col">编号</th><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col" class="r">长</th><th scope="col" class="r">宽</th><th scope="col" class="r">厚</th><th scope="col" class="r">面积 cm²</th><th scope="col">备注</th></tr></thead><tbody>${body}</tbody></table></div>
    <section class="ledger"><h3>外购件</h3><div class="scroll"><table class="reg"><thead><tr><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col">规格</th><th scope="col">说明</th></tr></thead><tbody>
    <tr><td>雨淋管</td><td class="num r">1</td><td class="num">Ø${fmt(d.pipeOd)} × ${fmt(barLen)} mm</td><td>两排 Ø${fmt(d.rain.holeD)} 孔，共 ${d.rain.n} 个，间距 ${fmt(d.rain.pitch)} mm，见零件图 P01</td></tr>
    <tr><td>立管</td><td class="num r">1</td><td class="num">Ø${fmt(d.pipeOd)}</td><td>从水泵出水口到弯头，装好后按实际长度截取</td></tr>
    <tr><td>弯头</td><td class="num r">1</td><td class="num">90°，Ø${fmt(d.pipeOd)}</td><td>承口外径按 ${fmt(d.socketOd)} mm 以内选，管槽净宽 ${fmt(d.cw)} mm</td></tr>
    <tr><td>管堵</td><td class="num r">1</td><td class="num">Ø${fmt(d.pipeOd)}</td><td>封住雨淋管右端</td></tr>
    <tr><td>水泵</td><td class="num r">1</td><td class="num">约 ${fmt(c.flow)} L/h</td><td>按所填流量选型，扬程需大于缸高加箱高</td></tr>
    </tbody></table></div></section>
    <div class="led"><button class="btn" type="button" id="dlCsv">下载清单 CSV</button></div>`;
  $('#dlCsv').addEventListener('click', () => {
    const lines = [['编号', '名称', '数量', '长mm', '宽mm', '厚mm', '材质', '备注']];
    uniq.forEach((q) => lines.push([q.id.toUpperCase(), q.name, q.qty, fmt(q.w), fmt(q.h), q.th, `亚克力 ${q.th}mm`, q.note]));
    download('cut-list.csv', '﻿' + lines.map((l) => l.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\r\n'), 'text/csv');
  });
}

function noteSections() {
  const d = D.dims, c = D.checks, col = { clear: '透明', white: '瓷白', black: '黑色' }[P.color] || '透明';
  const notes = [
    ['材料', `<p>浇铸亚克力，${col}。箱体、层板、立板、顶盖用 ${fmt(d.t)} mm 板，抽屉用 ${fmt(d.tt)} mm 板。同一厚度用同一批板材，避免色差。</p><p>管件外购：Ø${fmt(d.pipeOd)} 管两段，90° 弯头 1 个，管堵 1 个。PVC 或亚克力管均可。</p>`],
    ['开料', `<ol><li>全部零件都是平板，可激光切割或 CNC 铣削，按零件图或 DXF 开料。</li><li>未注尺寸公差 ±0.2 mm。</li><li>抽屉前面板和抽屉侧板的宽度、高度公差取 0 到 −0.3 mm，宁小勿大，保证四周 ${fmt(d.g)} mm 缝隙。</li><li>抽屉口内角 R1.2，槽两端为半圆，其余未注内角 R1。</li></ol>`],
    ['抛光', `<ol><li>前面、两端面、顶面的切割边抛光到透明。</li><li>粘接边保持切割面平整即可，不必抛光。</li><li>孔口和槽口去毛刺，不许崩边。</li></ol>`],
    ['箱体粘接', `<ol><li>后板平放作底，粘左端板和右端板，用靠模保证 90°。</li><li>粘底板，底面与立板下沿齐平。</li><li>粘两块立板：左立板距左端板内壁 ${fmt(d.cw)} mm，右立板对称。</li><li>粘两块层板：夹在两块立板之间，上表面距底板上表面分别是 ${fmt(d.Oh[0])} mm 和 ${fmt(d.Oh[0] + d.t + d.Oh[1])} mm。</li><li>粘四个顶盖限位块，贴内角，上表面比箱体顶面低 ${fmt(d.t)} mm。</li><li>合上前板之前，先把一个抽屉放进去试推拉，顺畅后再沿线注胶。</li><li>用氯仿或二氯甲烷从针管注胶，胶量以缝线刚变透明为准，不流挂。</li><li>粘完 24 小时后再试水。</li></ol>`],
    ['抽屉粘接', `<ol><li>每只抽屉 5 件：前面板、底板、两块侧板、后板，共做 ${fmt(D.trays.length)} 只。</li><li>底板嵌在四块侧板之间，底面与侧板主下沿齐平，支腿朝下。</li><li>侧板前端顶在前面板背面，前面板盖住腿口。</li><li>后板下沿与底板底面齐平。</li></ol>`],
    ['试水与检验', `<ol><li>堵住出水孔，装箱体高度一半的水，静置 2 小时，粘接线不许渗漏。</li><li>通水 ${fmt(c.flow)} L/h：右水槽水位应低于 ${fmt(d.legH)} mm，抽屉里不积水。</li><li>三只抽屉推到底时前面板与前板齐平，缝隙均匀。</li></ol>`],
    ['包装', `<ol><li>抽屉取出单独包装，每只之间垫软膜。</li><li>外观面贴保护膜，粘接线处贴胶带防裂。</li></ol>`],
    ['下单前请确认', `<ol><li>抽屉从箱体前面拉出，前面是面向房间的一侧。拉出 ${fmt(d.Dd)} mm 加上手的余量，这一侧不能被灯架或管线挡住。</li><li>两个孔都开在底板上：立管孔在左端管槽，出水孔在右端水槽，孔中心距后板 ${fmt(d.W / 2)} mm，垂直向下通到缸内水面。</li><li>箱体坐在缸口后沿上。装好滤材后约 ${fmt(c.totalKg)} kg，请确认缸沿或拉筋能承托。</li><li>箱体后板与缸的后壁齐平摆放。你的缸如果没有后拉筋，需要另做支架。</li><li>应急溢流孔开在前板右上角，出水受阻时水从这里流回缸内，而不是流到缸外。</li></ol>`]
  ];
  return notes;
}

function renderPanel(tab) {
  if (!D || D.errors.length) return;
  if (tab === 'assembly') renderAssembly();
  else if (tab === 'parts') renderParts();
  else if (tab === 'cut') renderCut();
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
// The paper set: cover, assembly, rain bar, exploded view with the register, the cut list,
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
    <tr><th scope="row">结构</th><td>三层抽屉，上层过滤棉，下层两层滤材，滴流式</td></tr>
    <tr><th scope="row">板材</th><td>亚克力，箱体 ${fmt(d.t)} mm，抽屉 ${fmt(d.tt)} mm</td></tr>
    <tr><th scope="row">零件</th><td>${uniq.length} 种，共 ${uniq.reduce((s, q) => s + q.qty, 0)} 件，另有外购管件</td></tr>
    <tr><th scope="row">开孔</th><td>底板左端立管孔 Ø${fmt(d.riserHole)}，右端出水孔 ${d.outlet.zs.length} × Ø${fmt(d.outletD)}，前板应急溢流口 ${fmt(d.overflow.w)} × ${fmt(d.overflow.h)}</td></tr>
    <tr><th scope="row">设计流量</th><td>${fmt(c.flow)} L/h，雨淋管 Ø${fmt(d.pipeOd)}</td></tr>
    <tr><th scope="row">装好滤材后重</th><td>约 ${fmt(c.totalKg)} kg</td></tr></tbody></table>
    <h3 class="gap">下单前请确认</h3><ol><li>抽屉从箱体前面拉出，前面朝向房间。</li><li>立管孔和出水孔都开在底板上，垂直向下通到缸内。</li><li>箱体坐在缸口后沿，需要缸沿或拉筋承托。</li></ol></div>`;
  out.push(sheet('上滤盒加工图', stamp, `<div class="psheet__body psheet--coverbody">${hero}${register}</div>`, 'psheet--cover'));

  out.push(sheet('装配图 1，正视与侧剖', stamp, body2(fig(fit(frontElevation(D, { maxW: 420, maxH: 470 }), 455, 520), '正视图'), fig(fit(sideSection(D, { maxW: 420, maxH: 470 }), 455, 520), '侧剖面 A-A'))));
  out.push(sheet('装配图 2，俯视与水路', stamp, body2(fig(fit(planSection(D, { maxW: 520, maxH: 300 }), 455, 520), '俯视剖面 B-B'), fig(fit(flowSchematic(D, { maxW: 500, maxH: 400 }), 455, 520), '水路示意'))));
  out.push(sheet('雨淋管钻孔图 P01', `${stamp}。外购 Ø${fmt(d.pipeOd)} 管一根，长 ${fmt(d.barLen)} mm`, `<div class="psheet__body one">${fig(fit(rainBar(D, { maxW: 760, maxH: 300 }), 961, 536), '展开图：横轴沿管长，纵轴是展开的周长，中心线对着管的最低点')}</div>`));
  const reg = `<div class="scroll"><table class="reg"><thead><tr><th scope="col">编号</th><th scope="col">名称</th><th scope="col" class="r">数量</th><th scope="col" class="r">厚</th><th scope="col" class="r">长 × 宽</th></tr></thead><tbody>${uniq.map((q) => `<tr><td class="num">${q.id.toUpperCase()}</td><td>${q.name}</td><td class="num r">${q.qty}</td><td class="num r">${q.th}</td><td class="num r">${fmt(q.w)} × ${fmt(q.h)}</td></tr>`).join('')}</tbody></table></div>`;
  out.push(sheet('装配图 3，爆炸图与零件明细', stamp, body2(fig(fit(exploded(D, { maxW: 420, maxH: 470 }), 455, 520), '爆炸图'), `<div class="psheet__text"><h3>零件明细</h3>${reg}</div>`)));
  const cutHtml = $('#cutList').innerHTML.replace(/<button[^>]*>[^<]*<\/button>/, '').replace(/ class="btn"/g, '');
  out.push(sheet('开料清单', stamp, `<div class="psheet__body one psheet__body--mid"><div class="psheet__text">${cutHtml}</div></div>`));

  uniq.forEach((q) => {
    const note = `<div class="psheet__text">${q.holes.length ? '<h3>特征坐标（mm）</h3>' : ''}${featTable(q)}<p>基准边是图的左边和下边。圆孔坐标是圆心，方孔和槽是左下角。${q.note}。</p></div>`;
    out.push(sheet(`零件图 ${q.id.toUpperCase()}，${q.name}`, `${q.qty} 件，厚 ${q.th} mm，${stamp}`, `<div class="psheet__body one psheet__body--stack">${fig(fit(partDrawing(q, { maxW: 640, maxH: 340 }), 961, 334))}${note}</div>`));
  });

  const ns = noteSections();
  const col = (list) => `<div class="psheet__text"><div class="notecol">${list.map(([t, b]) => `<section class="note"><h3>${t}</h3>${b}</section>`).join('')}</div></div>`;
  out.push(sheet('加工说明 1，材料、开料与箱体粘接', stamp, body2(col(ns.slice(0, 2)), col(ns.slice(2, 4)))));
  out.push(sheet('加工说明 2，抽屉、检验与确认事项', stamp, body2(col(ns.slice(4, 7)), col(ns.slice(7)))));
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
