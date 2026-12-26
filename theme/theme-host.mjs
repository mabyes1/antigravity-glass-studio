import { readFile, writeFile, mkdir, unlink, access } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join, dirname, extname } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { release, homedir } from 'node:os';
import { createGlassAppearance } from './glass-design.mjs';
import { glassPresets, zeroGScenes, auroraScenes, sakuraScenes } from './glass-presets.mjs';
import { createZeroGLayer } from './zerog.mjs';
import { createAuroraRainLayer } from './aurora-rain.mjs';
import { createSakuraLayer } from './sakura.mjs';
import { createMascotLayer } from './mascot.mjs';
import { createOtaUpdater } from './ota-updater.mjs';
import { startBackdropWatch } from './native-watch.mjs';
import { getWindowsAppearancePolicy } from './windows-compat.mjs';
import { createTokenFeed } from './token-feed.mjs';
import { acquireHostLease } from './host-lease.mjs';
import { createAntigravityAccountSwitcher } from './account-switcher.mjs';
import { createNoCdpGuard } from './cdp-guard.mjs';

const exec = promisify(execFile);
const dir = dirname(fileURLToPath(import.meta.url));
const runtime = join(dir, '.runtime');
const compatibility = getWindowsAppearancePolicy(release()).compatibility;
const THEME_VERSION = '8.9.6';
const defaultPort = Number(process.env.ANTIGRAVITY_GLASS_CDP_PORT) || 9233;

await mkdir(runtime, { recursive: true });
const hostLease = await acquireHostLease(runtime);
if (!hostLease) {
  console.log('Antigravity Glass host is already running.');
  process.exit(0);
}

let restartAfterStop = false;

try {
  const stopFile = join(runtime, 'stop');
  await unlink(stopFile).catch(() => {});

  const brainRoot = process.env.ANTIGRAVITY_BRAIN_DIR || join(homedir(), '.gemini', 'antigravity', 'brain');
  const tokenFeed = createTokenFeed(brainRoot, { cursorPath: join(runtime, 'token-cursors.json') });

  const pushOtaState = otaState => {
    if (socket?.readyState !== 1) return;
    call('Runtime.evaluate', {
      expression: `window.__agGlassPanel?.receiveOtaState?.(${JSON.stringify(otaState)})`
    }).catch(() => {});
  };
  const otaUpdater = createOtaUpdater({
    themeDir: dir,
    runtimeDir: runtime,
    currentVersion: THEME_VERSION,
    onState: pushOtaState,
    onRequestRestart: () => {
      restartAfterStop = true;
      stopping = true;
    }
  });
  otaUpdater.start();

  const allowedAssets = new Set([
    ...zeroGScenes.map(s => s.file).filter(Boolean),
    ...auroraScenes.map(s => s.backdropFile).filter(Boolean),
    ...sakuraScenes.map(s => s.file).filter(Boolean),
    'zerog-crafts-atlas.png',
    'zerog-monoliths-atlas.png',
    'mascot-locomotion-atlas.png',
    'mascot-reactions-atlas.png',
    'mascot-modes-atlas.png'
  ]);

  let source = null;
  let socket = null;
  let seq = 0;
  let pending = new Map();
  let nativeQueue = Promise.resolve();
  let nativeRevision = 0;
  let assetQueue = Promise.resolve();
  let assetEpoch = 0;
  let stopping = false;
  let backdropWatch = null;
  let nativeWanted = null;
  let nativeRetryTimer = null;
  let nativeFailures = 0;
  let nativeFailed = false;
  let nativePending = false;
  let antigravityPid = 0;
  let lastUsageSignature = null;
  let lastCdpInfo = { port: defaultPort, mainPid: 0, hasCdp: false };
  const noCdpGuard = createNoCdpGuard({ graceMs: 5000 });
  const accountWorld = 'AntigravityGlassAccounts';
  let accountContext = null;
  let accountAttempted = false;

  const accountSwitcher = process.platform === 'win32' && process.env.LOCALAPPDATA
    ? createAntigravityAccountSwitcher({
      root: join(process.env.LOCALAPPDATA, 'Antigravity Glass', 'accounts'),
      script: join(dir, 'account-windows.ps1'),
      port: defaultPort,
      getCurrentStatus: async (force = false) => {
        if (socket?.readyState !== 1) return null;
        const expression = force
          ? '(window.__agUsageShortcuts?.refreshLimits ? window.__agUsageShortcuts.refreshLimits(true) : Promise.resolve(window.__agUsageShortcuts?.readLimits() || null))'
          : 'window.__agUsageShortcuts?.readLimits() || null';
        const r = await call('Runtime.evaluate', {
          expression,
          returnByValue: true,
          awaitPromise: Boolean(force)
        }).catch(() => null);
        return r?.result?.value || null;
      }
    })
    : null;

  async function mountAccountPanel() {
    if (!accountSwitcher || accountAttempted || socket?.readyState !== 1) return;
    accountAttempted = true;
    try {
      const { frameTree } = await call('Page.getFrameTree');
      const { executionContextId } = await call('Page.createIsolatedWorld', {
        frameId: frameTree.frame.id,
        worldName: accountWorld
      });
      const panelCode = await readFile(join(dir, 'account-panel.js'), 'utf8');
      const res = await call('Runtime.evaluate', {
        contextId: executionContextId,
        expression: panelCode,
        returnByValue: true
      });
      if (res.result?.value === true) {
        accountContext = executionContextId;
        console.log(new Date().toISOString(), 'Account panel mounted in isolated world.');
      }
    } catch (err) {
      console.error('Account panel mount error:', err.message);
    }
  }

  async function handleAccounts({ payload, executionContextId }) {
    if (!accountSwitcher || executionContextId !== accountContext || payload.length > 1000) return;
    let msg;
    try { msg = JSON.parse(payload); } catch { return; }
    if (!msg || !Number.isSafeInteger(msg.request) || !['list', 'save', 'refresh', 'switch', 'add', 'remove'].includes(msg.action)) return;
    const conn = socket;
    const data = await accountSwitcher.request(msg.action, msg.id);
    if (conn !== socket || accountContext !== executionContextId || socket?.readyState !== 1) return;
    await call('Runtime.evaluate', {
      contextId: executionContextId,
      expression: `window.__agAccountPanel?.receive(${JSON.stringify(msg.action)},${JSON.stringify(data)})`
    }).catch(() => {});
  }

  const sleep = ms => new Promise(r => setTimeout(r, ms));

  async function prepareTheme() {
    if (source) return;
    const [css, panelCss, panel] = await Promise.all([
      readFile(join(dir, 'glass.css'), 'utf8'),
      readFile(join(dir, 'theme-panel.css'), 'utf8'),
      readFile(join(dir, 'theme-panel.js'), 'utf8')
    ]);
    source = `window.__agGlassWin10Compat=${compatibility};window.__agGlassVersion=${JSON.stringify(THEME_VERSION)};\n` + panel
      .replace('CSS_PLACEHOLDER', () => JSON.stringify(css))
      .replace('APPEARANCE_PLACEHOLDER', () => createGlassAppearance.toString())
      .replace('PRESETS_PLACEHOLDER', () => JSON.stringify(glassPresets))
      .replace('PANEL_CSS_PLACEHOLDER', () => JSON.stringify(panelCss))
      .replace('ZEROG_PLACEHOLDER', () => createZeroGLayer.toString())
      .replace('ZEROG_SCENES_PLACEHOLDER', () => JSON.stringify(zeroGScenes))
      .replace('AURORA_PLACEHOLDER', () => createAuroraRainLayer.toString())
      .replace('AURORA_SCENES_PLACEHOLDER', () => JSON.stringify(auroraScenes))
      .replace('SAKURA_PLACEHOLDER', () => createSakuraLayer.toString())
      .replace('SAKURA_SCENES_PLACEHOLDER', () => JSON.stringify(sakuraScenes))
      .replace('MASCOT_PLACEHOLDER', () => createMascotLayer.toString());
  }

  function call(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = ++seq;
      const timer = setTimeout(() => {
        pending.delete(id);
        reject(Error('CDP timeout: ' + method));
      }, 10000);
      pending.set(id, { resolve, reject, timer });
      socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async function publishAsset(name, contextId, isCurrent) {
    const data = await readFile(join(dir, 'assets', name));
    const mime = extname(name).toLowerCase() === '.png' ? 'image/png' : 'image/jpeg';
    const evaluate = (expression, returnByValue = false) => {
      if (!isCurrent()) throw Error('Renderer changed during asset upload');
      return call('Runtime.evaluate', { expression, contextId, returnByValue });
    };
    await evaluate('window.__agGlassAssetChunks=[]');
    const chunkSize = 192 * 1024;
    for (let offset = 0; offset < data.length; offset += chunkSize) {
      const chunk = data.subarray(offset, offset + chunkSize).toString('base64');
      const res = await evaluate(
        'window.__agGlassAssetChunks.push(((s)=>{const o=new Uint8Array(s.length);for(let i=0;i<s.length;i++)o[i]=s.charCodeAt(i);return o})(atob(' +
        JSON.stringify(chunk) + ')))'
      );
      if (res.exceptionDetails) throw Error('Chunk upload failed: ' + name);
      await sleep(4);
    }
    const res = await evaluate(
      `(()=>{const url=URL.createObjectURL(new Blob(window.__agGlassAssetChunks,{type:${JSON.stringify(mime)}}));(window.__agGlassAssetURLs||=[]).push(url);delete window.__agGlassAssetChunks;return url})()`,
      true
    );
    if (!res.result?.value) throw Error('Asset blob URL creation failed: ' + name);
    return res.result.value;
  }

  function queueAsset({ payload: name, executionContextId: contextId }) {
    if (!allowedAssets.has(name)) return;
    const conn = socket;
    const epoch = assetEpoch;
    const isCurrent = () => conn === socket && socket?.readyState === 1 && epoch === assetEpoch && !stopping;
    assetQueue = assetQueue.then(async () => {
      if (!isCurrent()) return;
      let url = '';
      try {
        url = await publishAsset(name, contextId, isCurrent);
      } catch (err) {
        if (isCurrent()) console.error('Asset stream error:', name, err.message);
      }
      if (isCurrent()) {
        console.log(new Date().toISOString(), 'Streamed asset:', name, url ? 'OK' : 'FAILED');
        await call('Runtime.evaluate', {
          expression: `window.__agGlassPanel?.receiveAsset(${JSON.stringify(name)},${JSON.stringify(url)})`,
          contextId
        }).catch(() => {});
      }
    }).catch(err => {
      if (isCurrent()) console.error('Asset queue error:', err.message);
    });
  }

  async function native(mode, opacity = 86, blur = false) {
    const args = [
      '-NoProfile', '-NonInteractive', '-File', join(dir, 'native-window.ps1'),
      '-Mode', mode, '-Opacity', String(opacity), '-Backdrop', blur ? 'acrylic' : 'clear'
    ];
    if (antigravityPid > 0) args.push('-TargetPid', String(antigravityPid));
    const { stdout } = await exec('powershell.exe', args, { windowsHide: true, timeout: 12000 });
    return JSON.parse(stdout.trim());
  }

  async function discoverCdp() {
    try {
      const { stdout } = await exec('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-File', join(dir, 'find-antigravity-cdp.ps1'),
        '-DefaultPort', String(defaultPort)
      ], { windowsHide: true, timeout: 8000 });
      const parsed = JSON.parse(stdout.trim());
      if (parsed?.port) {
        return {
          port: parsed.port,
          mainPid: Number(parsed.mainPid) || 0,
          hasCdp: parsed.hasCdp === true
        };
      }
    } catch {}
    return { port: defaultPort, mainPid: 0, hasCdp: false };
  }

  async function notifyMissingCdp(port) {
    try {
      const { stdout } = await exec('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-File', join(dir, 'notify-no-cdp.ps1'),
        '-Port', String(port)
      ], { windowsHide: true, timeout: 12000 });
      console.log(new Date().toISOString(), 'No-CDP notice sent:', stdout.trim());
    } catch (err) {
      console.error('No-CDP notice error:', err.message);
    }
  }

  function onNative(payload, retry = false) {
    let value;
    try { value = JSON.parse(payload); } catch { return; }
    if (!['set', 'background', 'restore'].includes(value.mode) || !Number.isFinite(value.opacity)) return;
    clearTimeout(nativeRetryTimer);
    nativeRetryTimer = null;
    if (!retry) nativeFailures = 0;
    nativePending = true;
    nativeWanted = value;
    backdropWatch?.off();

    const opacity = Math.max(value.mode === 'background' ? 0 : 55, Math.min(100, Math.round(value.opacity)));
    const revision = ++nativeRevision;
    nativeQueue = nativeQueue.catch(() => {}).then(async () => {
      if (revision !== nativeRevision || stopping) return;
      try {
        if (!backdropWatch && !compatibility && value.mode === 'background') {
          backdropWatch = await startBackdropWatch(dir, runtime, backdropRepaired, backdropRepairFailed);
        }
        await call('Emulation.setDefaultBackgroundColorOverride', value.mode === 'background' ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
        if (value.mode === 'background') {
          await call('Runtime.evaluate', {
            expression: 'new Promise(r=>{setTimeout(()=>r(true),150);requestAnimationFrame(()=>requestAnimationFrame(()=>r(true)))})',
            awaitPromise: true
          });
        }
        if (revision !== nativeRevision || stopping) return;
        const state = await native(value.mode, opacity, value.blur === true);
        if (revision === nativeRevision && socket?.readyState === 1) {
          nativeFailed = false;
          nativeFailures = 0;
          if (value.mode === 'background') backdropWatch?.watch(state.handle, value.blur === true ? 3 : 1);
          await call('Runtime.evaluate', { expression: 'window.__agGlassNativeResult?.(true,"")' });
        }
      } catch (error) {
        console.error('Native backdrop error:', error.message);
        if (revision !== nativeRevision) return;
        nativeFailed = true;
        backdropWatch?.off();
        await native('restore').catch(() => {});
        if (socket?.readyState === 1) {
          const transient = /window was not found|not running/i.test(error.message);
          const retrying = transient && nativeFailures < 5 && !stopping;
          if (retrying) {
            const delay = Math.min(8000, 1000 * 2 ** nativeFailures++);
            nativeRetryTimer = setTimeout(() => {
              nativeRetryTimer = null;
              if (!stopping && revision === nativeRevision && socket?.readyState === 1) {
                onNative(JSON.stringify(value), true);
              }
            }, delay);
          }
          await call('Emulation.setDefaultBackgroundColorOverride', {}).catch(() => {});
          const msg = retrying ? '主視窗尚未就緒，正在自動重試原生玻璃…' : '原生透明套用失敗，已還原視窗背景。';
          await call('Runtime.evaluate', { expression: `window.__agGlassNativeResult?.(false,${JSON.stringify(msg)})` }).catch(() => {});
        }
      } finally {
        if (revision === nativeRevision) nativePending = false;
      }
    });
  }

  function backdropRepaired(state) {
    if (stopping || socket?.readyState !== 1 || nativeWanted?.mode !== 'background') return;
    if (state.expected !== (nativeWanted.blur === true ? 3 : 1)) return;
    call('Runtime.evaluate', { expression: 'window.__agGlassNativeRepaired?.()' }).catch(() => {});
  }

  function backdropRepairFailed(state) {
    if (stopping || socket?.readyState !== 1 || nativeWanted?.mode !== 'background') return;
    if (state.expected !== (nativeWanted.blur === true ? 3 : 1)) return;
    onNative(JSON.stringify(nativeWanted));
  }

  async function connect() {
    const info = await discoverCdp();
    lastCdpInfo = info;
    const port = info?.port;
    if (!Number.isInteger(port) || port < 1 || port > 65535) throw Error('Waiting for Antigravity CDP port');
    const res = await fetch(`http://127.0.0.1:${port}/json/list`, { signal: AbortSignal.timeout(2500) });
    const targets = await res.json();
    const target = targets.find(t =>
      t.type === 'page' &&
      t.webSocketDebuggerUrl &&
      /^https?:\/\/(127\.0\.0\.1|localhost)(?::\d+)?\//i.test(t.url || '') &&
      (/\bAntigravity\b/i.test(t.title || '') || /\/c\/[0-9a-f-]{8,}/i.test(t.url || ''))
    ) || targets.find(t =>
      t.type === 'page' &&
      t.webSocketDebuggerUrl &&
      /^https?:\/\/(127\.0\.0\.1|localhost)(?::\d+)?\//i.test(t.url || '')
    ) || targets.find(t =>
      t.type === 'page' &&
      t.webSocketDebuggerUrl &&
      !/^(devtools|chrome-extension|about|data):/i.test(t.url || '')
    );
    if (!target) throw Error('Waiting for Antigravity main window');

    socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.onopen = resolve;
      socket.onerror = reject;
    });
    antigravityPid = info.mainPid || 0;
    noCdpGuard.onConnected();
    lastUsageSignature = null;
    accountContext = null;
    accountAttempted = false;

    socket.onmessage = e => {
      const m = JSON.parse(e.data);
      if (m.method === 'Runtime.executionContextsCleared') {
        lastUsageSignature = null;
        assetEpoch++;
        accountContext = null;
        accountAttempted = false;
      }
      const p = pending.get(m.id);
      if (p) {
        clearTimeout(p.timer);
        pending.delete(m.id);
        m.error ? p.reject(Error(m.error.message)) : p.resolve(m.result);
      } else if (m.method === 'Runtime.bindingCalled') {
        if (m.params.name === '__agGlassNative') onNative(m.params.payload);
        else if (m.params.name === '__agGlassLoadAsset') queueAsset(m.params);
        else if (m.params.name === '__agGlassOta') {
          const p = m.params.payload;
          if (p === 'check') otaUpdater.check(true).catch(() => {});
          else if (p === 'apply') otaUpdater.apply().catch(() => {});
          else if (p === 'auto:true') otaUpdater.setAutoApply(true);
          else if (p === 'auto:false') otaUpdater.setAutoApply(false);
        }
        else if (m.params.name === '__agAccountsRequest') handleAccounts(m.params).catch(() => {});
        else if (m.params.name === '__agGlassNativeCheck' && m.params.payload === 'check') {
          if (nativeFailed && !nativePending && nativeWanted) onNative(JSON.stringify(nativeWanted));
          else backdropWatch?.check();
        }
      }
    };
    socket.onclose = () => {
      assetEpoch++;
      nativeRevision++;
      clearTimeout(nativeRetryTimer);
      nativeRetryTimer = null;
      backdropWatch?.off();
      for (const p of pending.values()) {
        clearTimeout(p.timer);
        p.reject(Error('CDP disconnected'));
      }
      pending.clear();
    };

    await call('Runtime.enable');
    await call('Page.enable');
    await call('Runtime.addBinding', { name: '__agGlassNative' });
    await call('Runtime.addBinding', { name: '__agGlassNativeCheck' });
    await call('Runtime.addBinding', { name: '__agGlassLoadAsset' });
    await call('Runtime.addBinding', { name: '__agGlassOta' });
    if (accountSwitcher) {
      await call('Runtime.addBinding', { name: '__agAccountsRequest', executionContextName: accountWorld }).catch(() => {});
    }
    await writeFile(join(runtime, 'attach-status.json'), JSON.stringify({
      connectedAt: new Date().toISOString(),
      port,
      mainPid: antigravityPid,
      targetUrl: target.url,
      targetTitle: target.title
    }, null, 2)).catch(() => {});
    console.log(new Date().toISOString(), 'Connected to Antigravity:', target.title || target.url);
  }

  async function mountWhenReady() {
    const check = await call('Runtime.evaluate', {
      expression: `(window.__agGlassPanel && window.__agGlassVersion === ${JSON.stringify(THEME_VERSION)}) ? "mounted" : (document.readyState === "complete" && document.body ? "ready" : "wait")`,
      returnByValue: true
    });
    if (check.result?.value === 'mounted') return true;
    if (check.result?.value !== 'ready') return false;
    await prepareTheme();
    const res = await call('Runtime.evaluate', { expression: source });
    if (res.exceptionDetails) throw Error(JSON.stringify(res.exceptionDetails));
    await nativeQueue;
    pushOtaState(otaUpdater.getState());
    console.log(new Date().toISOString(), 'Antigravity Glass Studio mounted.');
    return true;
  }

  process.on('SIGINT', () => { stopping = true; });
  process.on('SIGTERM', () => { stopping = true; });

  try {
    while (!stopping) {
      try { await access(stopFile); stopping = true; break; } catch {}
      if (!socket || socket.readyState !== 1) {
        try {
          await connect();
        } catch {
          socket?.close();
          socket = null;
          if (noCdpGuard.evaluate(lastCdpInfo)) {
            notifyMissingCdp(lastCdpInfo.port).catch(() => {});
          }
        }
      }
      let mounted = false;
      if (socket?.readyState === 1) {
        try { mounted = await mountWhenReady(); } catch (e) { console.error('Mount error:', e.message); }
      }
      if (!mounted) {
        await sleep(socket?.readyState === 1 ? 400 : 1500);
        continue;
      }
      await mountAccountPanel();
      try {
        const usage = await tokenFeed.poll();
        const sig = JSON.stringify([usage.totalTokens, usage.totalCacheRead, usage.errors]);
        if (socket?.readyState === 1 && (usage.events.length || usage.commandEvents?.length || sig !== lastUsageSignature)) {
          const ok = await call('Runtime.evaluate', {
            expression: `Boolean(window.__agGlassPanel && (window.__agGlassPanel.receiveTokenUsage(${JSON.stringify(usage)}), true))`,
            returnByValue: true
          });
          if (ok.result?.value) lastUsageSignature = sig;
        }
      } catch (e) {
        console.error('Token feed error:', e.message);
      }
      await sleep(2000);
    }
  } finally {
    clearTimeout(nativeRetryTimer);
    otaUpdater.dispose();
    await backdropWatch?.stop();
    await nativeQueue.catch(() => {});
    if (socket?.readyState === 1) {
      await call('Runtime.evaluate', { expression: 'window.__agGlassPanel?.dispose(true)' }).catch(() => {});
      await call('Runtime.evaluate', { expression: 'window.__agGlassAssetURLs?.forEach(u=>URL.revokeObjectURL(u));delete window.__agGlassAssetURLs;delete window.__agGlassAssetChunks' }).catch(() => {});
      await call('Runtime.removeBinding', { name: '__agGlassNative' }).catch(() => {});
      await call('Runtime.removeBinding', { name: '__agGlassNativeCheck' }).catch(() => {});
      await call('Runtime.removeBinding', { name: '__agGlassOta' }).catch(() => {});
      if (accountContext) {
        await call('Runtime.evaluate', { contextId: accountContext, expression: 'window.__agAccountPanel?.dispose()' }).catch(() => {});
      }
      if (accountSwitcher) {
        await call('Runtime.removeBinding', { name: '__agAccountsRequest' }).catch(() => {});
      }
      await call('Runtime.removeBinding', { name: '__agGlassLoadAsset' }).catch(() => {});
      await call('Emulation.setDefaultBackgroundColorOverride', {}).catch(() => {});
    }
    if (nativeWanted) await native('restore').catch(() => {});
    socket?.close();
    console.log('Antigravity Glass restored and stopped.');
  }
} finally {
  await hostLease.release();
}
if (restartAfterStop) {
  const launcher = join(dir, 'GlassHostLauncher.exe').replace(/'/g, "''");
  const script = join(dir, 'theme-host.mjs').replace(/'/g, "''");
  const workDir = dir.replace(/'/g, "''");
  const psScript = `for ($i=0; $i -lt 8; $i++) { Start-Sleep -Milliseconds 1200; try { $t = Get-ScheduledTask -TaskName 'Antigravity Glass Studio' -ErrorAction Stop; if ($t.State -ne 'Running') { Start-ScheduledTask -TaskName 'Antigravity Glass Studio' -ErrorAction Stop; break } } catch { if (Test-Path -LiteralPath '${launcher}') { Start-Process -FilePath '${launcher}' -ArgumentList '${defaultPort}' -WorkingDirectory '${workDir}' -WindowStyle Hidden } else { Start-Process -FilePath 'node.exe' -ArgumentList '"${script}"' -WorkingDirectory '${workDir}' -WindowStyle Hidden }; break } }`;
  const encoded = Buffer.from(psScript, 'utf16le').toString('base64');
  // Spawn via WMI Win32_Process.Create so the relauncher escapes Task Scheduler's job object on exit
  await exec('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-Command',
    `Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{ CommandLine = 'powershell.exe -NoProfile -NonInteractive -WindowStyle Hidden -EncodedCommand ${encoded}' } | Out-Null`
  ], { windowsHide: true, timeout: 8000 }).catch(() => {});
}
