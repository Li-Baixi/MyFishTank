// Drives headless Edge over the DevTools protocol: reports console errors, runs a script,
// saves a full-page screenshot and (with --pdf) the print pack as a real PDF.
//   node test/shoot.mjs <url> <out-prefix> [--w 1440] [--h 900] [--wait 1500] [--js "code"] [--pdf]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const args = process.argv.slice(2);
const url = args[0], out = args[1];
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const W = +opt('--w', 1440), H = +opt('--h', 900), WAIT = +opt('--wait', 1800);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9400 + Math.floor(Math.random() * 400);
const dir = mkdtempSync(join(tmpdir(), 'edge-cdp-'));
const proc = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars', '--no-first-run', '--disable-extensions', `--window-size=${W},${H}`, 'about:blank'], { stdio: 'ignore' });
let ws, id = 0; const pending = new Map(); const errors = [];
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });

try {
  let target;
  for (let i = 0; i < 60 && !target; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = l.find((t) => t.type === 'page'); } catch (e) { /* not up yet */ } if (!target) await sleep(200); }
  if (!target) throw new Error('Edge did not open the debugging port');
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); }
    if (d.method === 'Runtime.exceptionThrown') { const x = d.params.exceptionDetails; errors.push('exception: ' + (x.exception?.description || x.text) + ' @ ' + (x.url || '') + ':' + (x.lineNumber + 1) + ':' + (x.columnNumber + 1)); }
    if (d.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(d.params.type)) errors.push(d.params.type + ': ' + d.params.args.map((a) => a.value ?? a.description).join(' '));
    if (d.method === 'Log.entryAdded' && d.params.entry.level === 'error') errors.push('log: ' + d.params.entry.text + ' ' + (d.params.entry.url || ''));
    if (d.method === 'Page.javascriptDialogOpening') send('Page.handleJavaScriptDialog', { accept: true });
  };
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url });
  await sleep(WAIT);
    if (args.includes('--y')) { await send('Runtime.evaluate', { expression: 'document.documentElement.style.overflow = "clip"; window.scrollTo(0, 0);' }); }
  const js = opt('--js', null);
  if (js) { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) errors.push('script: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); else if (r.result.value !== undefined) console.log('js:', JSON.stringify(r.result.value)); await sleep(+opt('--wait2', 700)); }

  if (args.includes('--sheets')) {
    // print pack, sheet by sheet, under print media: reports any sheet whose content overflows
    await send('Emulation.setEmulatedMedia', { media: 'print' });
    await sleep(700);   // let the print layout settle before it is measured
    if (args.includes('--eval')) { const r = await send('Runtime.evaluate', { returnByValue: true, expression: opt('--eval', 'null') }); console.log('eval:', JSON.stringify(r.result.value)); await sleep(400); }
    const extra = await send('Runtime.evaluate', { returnByValue: true, expression: "(function(){var bad=[];[].forEach.call(document.querySelectorAll('.psheet'),function(p,i){var pr=p.getBoundingClientRect();var t=p.querySelector('.ptitle').getBoundingClientRect();[].forEach.call(p.querySelectorAll('.drawing, .cyan img'),function(g){var r=g.getBoundingClientRect();if(r.left<pr.left||r.right>pr.right||r.top<t.bottom||r.bottom>pr.bottom)bad.push([i+1,'outside',Math.round(r.left-pr.left),Math.round(pr.right-r.right),Math.round(t.bottom-r.top),Math.round(r.bottom-pr.bottom)]);});[].forEach.call(p.querySelectorAll('.psheet__text'),function(x){var xr=x.getBoundingClientRect();[].forEach.call(p.querySelectorAll('.drawing'),function(g){var r=g.getBoundingClientRect();if(r.left<xr.right&&r.right>xr.left&&r.top<xr.bottom&&r.bottom>xr.top)bad.push([i+1,'over text']);});});});return bad;})()" });
    console.log('layout violations', JSON.stringify(extra.result.value));
    const dbg = await send('Runtime.evaluate', { returnByValue: true, expression: "(function(){var p=document.querySelectorAll('.psheet')[7];var R=function(e){var r=e.getBoundingClientRect();return [Math.round(r.top),Math.round(r.bottom),Math.round(r.height),getComputedStyle(e).height,getComputedStyle(e).maxHeight,getComputedStyle(e).display]};var d=p.querySelector('.drawing');return {sheet:R(p),body:R(p.querySelector('.psheet__body')),fig:R(p.querySelector('.sheet')),inner:R(p.querySelector('.sheet__fig')),draw:R(d),text:R(p.querySelector('.psheet__text')),attr:[d.getAttribute('width'),d.getAttribute('height')]};})()" });
    console.log('debug', JSON.stringify(dbg.result.value));
    const info = await send('Runtime.evaluate', { returnByValue: true, expression: "(function(){return [].map.call(document.querySelectorAll('.psheet'),function(p,i){var r=p.getBoundingClientRect();var over=[].filter.call(p.querySelectorAll('.psheet__body, .psheet__draw, .psheet__text, .drawing'),function(e){return e.scrollHeight>e.clientHeight+2&&getComputedStyle(e).overflow!=='visible'}).length;return {i:i+1,x:r.left+scrollX,y:r.top+scrollY,w:r.width,h:r.height,over:over,sh:p.scrollHeight,ch:p.clientHeight};});})()" });
    const list = info.result.value;
    console.log('sheets', list.length, 'overflowing', JSON.stringify(list.filter((x) => x.over || x.sh > x.ch + 2).map((x) => [x.i, x.over, x.sh, x.ch])));
    const first = args.includes('--only') ? +opt('--only', 1) : 1, lasti = args.includes('--only') ? first : list.length;
    for (const it of list) {
      if (it.i < first || it.i > lasti) continue;
      const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: it.x, y: it.y, width: it.w, height: it.h, scale: 1 } });
      writeFileSync(out + '-' + String(it.i).padStart(2, '0') + '.png', Buffer.from(shot.data, 'base64'));
    }
    console.log('sheet pngs', first, 'to', lasti, 'size', Math.round(list[0].w) + 'x' + Math.round(list[0].h));
  } else   if (args.includes('--pdf')) {
    await send('Emulation.setEmulatedMedia', { media: 'print' });
    const pdf = await send('Page.printToPDF', { landscape: true, printBackground: true, preferCSSPageSize: true });
    writeFileSync(out + '.pdf', Buffer.from(pdf.data, 'base64'));
    console.log('pdf bytes', Buffer.from(pdf.data, 'base64').length);
  } else {
    const m = await send('Page.getLayoutMetrics');
    const full = args.includes('--full') || args.includes('--y');
    const y0 = +opt('--y', 0);
    const clip = full ? { x: 0, y: y0, width: Math.ceil(m.cssContentSize.width), height: Math.min(6000, Math.ceil(m.cssContentSize.height) - y0, args.includes('--y') ? H : 6000), scale: 1 } : undefined;
    const shot = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: !!full, ...(clip ? { clip } : {}) });
    writeFileSync(out + '.png', Buffer.from(shot.data, 'base64'));
    console.log('png', clip ? `${clip.width}x${clip.height}` : `${W}x${H}`);
  }
} catch (e) { errors.push('driver: ' + e.message); }
finally { try { ws && ws.close(); } catch (e) { /* ignore */ } proc.kill(); }
console.log(errors.length ? 'ERRORS\n' + errors.join('\n') : 'no console errors');
process.exit(errors.length ? 1 : 0);
