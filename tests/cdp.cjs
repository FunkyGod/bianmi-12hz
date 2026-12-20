// 测试辅助：启动 headless Chrome 并通过 CDP 驱动页面、截图、收集控制台报错。
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const CHROME = process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }
async function main() {
  // A private port/profile per run prevents attaching to another task's browser.
  const PROFILE = fs.mkdtempSync(path.join(os.tmpdir(), 'bianmi-prof-'));
  const chrome = spawn(CHROME, ['--headless=new','--disable-gpu','--hide-scrollbars','--no-first-run','--remote-debugging-port=0','--user-data-dir='+PROFILE,'--window-size=1280,960','about:blank'], { stdio: 'ignore' });
  let launchError = null;
  chrome.on('error', error => { launchError = error; });
  let targets = null;
  for (let i = 0; i < 40; i++) {
    if (launchError) throw launchError;
    try { const port = Number(fs.readFileSync(path.join(PROFILE, 'DevToolsActivePort'), 'utf8').split('\n')[0]); const res = await fetch(`http://127.0.0.1:${port}/json`); targets = await res.json(); if (targets.some(t => t.type === 'page')) break; } catch {}
    await sleep(250);
  }
  if (!targets?.some(t => t.type === 'page')) { chrome.kill(); fs.rmSync(PROFILE, {recursive:true,force:true}); throw new Error('Chrome did not start'); }
  const page = targets.find(t => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map(); const errors = [];
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(JSON.stringify(m.error))) : p.res(m.result); return; }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push('LOG: ' + m.params.entry.text);
  };
  const send = (method, params = {}) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej }); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable'); await send('Log.enable');
  const evaluate = async (expr) => { const r = await send('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error('EVAL: ' + (r.exceptionDetails.exception?.description || r.exceptionDetails.text)); return r.result.value; };
  const shot = async (file, clip) => { const params = { format: 'png' }; if (clip) params.clip = { ...clip, scale: clip.scale || 1 }; const r = await send('Page.captureScreenshot', params); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.data, 'base64')); return file; };
  const setViewport = async (width, height, mobile = false, dpr = 1) => { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: dpr, mobile }); await send('Emulation.setTouchEmulationEnabled', { enabled: mobile }); };
  const navigate = async (url) => { await send('Page.navigate', { url }); await sleep(800); };
  const close = async () => { try { ws.close(); } catch {} chrome.kill(); await sleep(350); try { fs.rmSync(PROFILE, { recursive: true, force: true }); } catch {} };
  return { send, evaluate, shot, setViewport, navigate, errors, sleep, close };
}
module.exports = { main, sleep };
