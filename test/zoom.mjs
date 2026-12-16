// Zoomed clip of a region of the page, after optional script: node test/zoom.mjs <url> <out.png> x y w h scale [--js code]
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
const [url, out, cx, cy, cw, ch, sc] = process.argv.slice(2);
const js = process.argv.includes('--js') ? process.argv[process.argv.indexOf('--js') + 1] : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const EDGE = 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const port = 9800 + Math.floor(Math.random() * 100);
const proc = spawn(EDGE, ['--headless=new', `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), 'edge-z-'))}`, '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--hide-scrollbars', '--no-first-run', '--window-size=1440,1000', 'about:blank'], { stdio: 'ignore' });
let ws, id = 0; const pending = new Map();
const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
try {
  let target;
  for (let i = 0; i < 60 && !target; i++) { try { const l = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json(); target = l.find((t) => t.type === 'page'); } catch (e) { /* wait */ } if (!target) await sleep(200); }
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r, j) => { ws.onopen = r; ws.onerror = j; });
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (d.id && pending.has(d.id)) { const p = pending.get(d.id); pending.delete(d.id); d.error ? p.rej(new Error(d.error.message)) : p.res(d.result); } };
  await send('Page.enable'); await send('Runtime.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 1000, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url }); await sleep(3200);
  if (js) { const r = await send('Runtime.evaluate', { expression: js, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) console.log('script error', r.exceptionDetails.text); await sleep(1800); }
  const shot = await send('Page.captureScreenshot', { format: 'png', clip: { x: +cx, y: +cy, width: +cw, height: +ch, scale: +sc } });
  writeFileSync(out, Buffer.from(shot.data, 'base64')); console.log('png', out);
} catch (e) { console.log('driver error', e.message); } finally { try { ws && ws.close(); } catch (e) { /* ignore */ } proc.kill(); }
process.exit(0);
