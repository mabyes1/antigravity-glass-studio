import http from 'node:http';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outDir = join(root, 'docs', 'images');
await mkdir(outDir, { recursive: true });

const browserExe = [
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe'
].find(p => existsSync(p));
if (!browserExe) throw new Error('Chrome or Edge executable not found.');

const mimeTypes = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg'
};

const server = http.createServer(async (req, res) => {
  try {
    const reqPath = decodeURIComponent((req.url || '/').split('?')[0]);
    const rel = reqPath === '/' ? 'Preview-Studio.html' : reqPath.replace(/^\/+/, '');
    const full = join(root, rel);
    if (!full.startsWith(root)) { res.writeHead(403); res.end(); return; }
    const data = await readFile(full);
    res.writeHead(200, { 'Content-Type': mimeTypes[extname(full).toLowerCase()] || 'application/octet-stream' });
    res.end(data);
  } catch {
    res.writeHead(404);
    res.end('Not found');
  }
});

await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const { port: httpPort } = server.address();
const cdpPort = 9444 + Math.floor(Math.random() * 400);
const profileDir = await mkdtemp(join(tmpdir(), 'ag-glass-shot-'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

const proc = spawn(browserExe, [
  '--headless=new',
  `--remote-debugging-port=${cdpPort}`,
  `--user-data-dir=${profileDir}`,
  '--window-size=1440,900',
  '--force-device-scale-factor=1',
  '--hide-scrollbars',
  '--disable-gpu-sandbox',
  `http://127.0.0.1:${httpPort}/Preview-Studio.html`
], { windowsHide: true, stdio: 'ignore' });

async function connectCdp() {
  for (let i = 0; i < 40; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json/list`)).json();
      const page = list.find(t => t.type === 'page' && t.webSocketDebuggerUrl && t.url.includes('Preview-Studio.html'));
      if (page) {
        const ws = new WebSocket(page.webSocketDebuggerUrl);
        await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
        let id = 0;
        const pending = new Map();
        ws.onmessage = e => {
          const m = JSON.parse(e.data);
          const p = pending.get(m.id);
          if (p) { pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
        };
        const call = (method, params = {}) => new Promise((res, rej) => {
          const cid = ++id;
          pending.set(cid, { resolve: res, reject: rej });
          ws.send(JSON.stringify({ id: cid, method, params }));
        });
        return { ws, call };
      }
    } catch {}
    await sleep(200);
  }
  throw new Error('Timed out waiting for headless browser CDP.');
}

try {
  const { ws, call } = await connectCdp();
  await call('Emulation.setDeviceMetricsOverride', {
    width: 1440, height: 960, deviceScaleFactor: 1, mobile: false
  });
  await sleep(1600);

  const evalJs = expression => call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
  for (let i = 0; i < 40; i++) {
    try {
      const ready = await evalJs('Boolean(window.__agGlassPanel && document.readyState === "complete")');
      if (ready?.result?.value === true) break;
    } catch {}
    await sleep(200);
  }
  const shot = async fileName => {
    const res = await call('Page.captureScreenshot', { format: 'png' });
    const fullPath = join(outDir, fileName);
    await writeFile(fullPath, Buffer.from(res.data, 'base64'));
    console.log('Captured:', fileName);
  };

  // Helper to configure panel via shadow DOM
  async function configure({ mode, scene, openPanel, surfaceStrength = 34, spawn = false, rainDensity = 84 }) {
    await evalJs(`(() => {
      const sh = document.getElementById('ag-glass-switcher').shadowRoot;
      const panel = sh.getElementById('panel');
      const toggle = sh.getElementById('toggle');
      if (panel.hidden) toggle.click();
      sh.querySelector('.choice[data-mode="${mode}"]')?.click();
      if (${JSON.stringify(scene)}) {
        const sel = ${mode === 'zerog'
          ? `'#zerog-gallery .scene-card[data-scene="${scene}"]'`
          : mode === 'aurora'
            ? `'#aurora-gallery .scene-card[data-scene="${scene}"]'`
            : `'#sakura-gallery .scene-card[data-scene="${scene}"]'`};
        sh.querySelector(sel)?.click();
      }
      const sr = sh.getElementById('surface-strength');
      sr.value = '${surfaceStrength}';
      sr.dispatchEvent(new Event('input'));
      if ('${mode}' === 'aurora') {
        const rd = sh.getElementById('rain-density');
        rd.value = '${rainDensity}';
        rd.dispatchEvent(new Event('input'));
      }
      if (!${openPanel} && !panel.hidden) toggle.click();
    })()`);
  }

  // Wait for Zero-G assets + all 3 mascot atlases + preload thumbnails
  await configure({ mode: 'zerog', scene: 'obsidian-core', openPanel: true, surfaceStrength: 30 });
  await evalJs(`(async () => {
    for (let i = 0; i < 40; i++) {
      const d = window.__agGlassPanel?.getDiagnostics?.();
      if (d?.zeroG?.backdropReady && d?.mascot?.ready && d?.mascot?.modeReady) break;
      await new Promise(r => setTimeout(r, 150));
    }
  })()`);
  await sleep(1200);
  await evalJs(`(() => {
    document.getElementById('sim-neon').click();
    document.getElementById('sim-hyd').click();
    const sh = document.getElementById('ag-glass-switcher').shadowRoot;
    if (sh.getElementById('panel').hidden) sh.getElementById('toggle').click();
  })()`);
  await sleep(1000);
  await shot('zerog-sanctuary.png');

  // Shot 2: Zero-G Solar Forge fullscreen (panel collapsed, molten gold harmony + active crystals)
  await configure({ mode: 'zerog', scene: 'solar-forge', openPanel: false, surfaceStrength: 28 });
  await sleep(700);
  await evalJs(`document.getElementById('sim-hyd').click(); document.getElementById('sim-flash').click();`);
  await sleep(1500);
  await shot('zerog-solar.png');

  // Shot 3: Aurora Rain — Tokyo Cyber Rain with opened Studio panel (plum-rose panel tint!)
  await configure({ mode: 'aurora', scene: 'cyber-rose', openPanel: true, surfaceStrength: 34, rainDensity: 86 });
  await sleep(1800);
  await evalJs(`(() => {
    const sh = document.getElementById('ag-glass-switcher').shadowRoot;
    sh.getElementById('aurora-pulse-btn').click();
    if (sh.getElementById('panel').hidden) sh.getElementById('toggle').click();
  })()`);
  await sleep(900);
  await shot('aurora-cyber-rain.png');

  // Shot 4: Aurora Rain — Kyoto Midnight Bamboo Rain fullscreen (emerald-jade glass!)
  await configure({ mode: 'aurora', scene: 'kyoto-jade', openPanel: false, surfaceStrength: 28, rainDensity: 90 });
  await sleep(2200);
  await shot('aurora-kyoto-rain.png');

  // Shot 5: Tokyo Sakura Rain — Meguro Night Sakura with open Studio panel + live Sakura Blizzard!
  await configure({ mode: 'sakura', scene: 'meguro-night', openPanel: true, surfaceStrength: 30 });
  await sleep(1400);
  await evalJs(`(() => {
    document.getElementById('sim-neon').click();
    const sh = document.getElementById('ag-glass-switcher').shadowRoot;
    if (sh.getElementById('panel').hidden) sh.getElementById('toggle').click();
  })()`);
  await sleep(1400);
  await shot('sakura-meguro.png');

  // Shot 6: Tokyo Spring Sakura Tunnel fullscreen (auto Light frosted glass + drifting pink-white petals!)
  await configure({ mode: 'sakura', scene: 'spring-tunnel', openPanel: false, surfaceStrength: 34 });
  await sleep(800);
  await evalJs(`document.getElementById('sim-flash').click();`);
  await sleep(1400);
  await shot('sakura-daylight.png');

  ws.close();
} finally {
  proc.kill();
  server.close();
  await sleep(400);
  await rm(profileDir, { recursive: true, force: true }).catch(() => {});
}
