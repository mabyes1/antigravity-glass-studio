import { createHash } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rm, readdir, stat, copyFile, writeFile, readFile } from 'node:fs/promises';
import { join, resolve, relative, sep } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);
const MAX_ZIP_BYTES = 60 * 1024 * 1024;
const ALLOWED_DOWNLOAD_HOSTS = new Set([
  'github.com',
  'objects.githubusercontent.com',
  'release-assets.githubusercontent.com'
]);

export function parseSemver(ver) {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-[0-9A-Za-z.-]+)?/.exec(String(ver || '').trim());
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3])];
}

export function compareSemver(a, b) {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] > pb[i] ? 1 : -1;
  }
  return 0;
}

export function validateManifest(manifest, repo = 'mabyes1/antigravity-glass-studio') {
  if (!manifest || typeof manifest !== 'object') return { ok: false, error: 'manifest 格式錯誤' };
  const version = String(manifest.version || '').trim().replace(/^v/, '');
  if (!parseSemver(version)) return { ok: false, error: '版本號格式無效' };
  const assetUrl = String(manifest.assetUrl || '').trim();
  const expectedPrefix = `https://github.com/${repo}/releases/download/`;
  if (!assetUrl.startsWith(expectedPrefix)) {
    return { ok: false, error: '更新包來源不在指定的 GitHub Releases' };
  }
  const sha256 = String(manifest.sha256 || '').trim().toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(sha256)) {
    return { ok: false, error: 'SHA-256 校驗碼無效' };
  }
  const sizeBytes = Number(manifest.sizeBytes || 0);
  if (sizeBytes < 0 || sizeBytes > MAX_ZIP_BYTES) {
    return { ok: false, error: '更新包大小超過安全上限' };
  }
  return {
    ok: true,
    manifest: {
      version,
      repo,
      notes: String(manifest.notes || '').slice(0, 280),
      assetName: String(manifest.assetName || `antigravity-glass-theme-v${version}.zip`).slice(0, 120),
      assetUrl,
      sha256,
      sizeBytes,
      requiresManualReinstall: manifest.requiresManualReinstall === true,
      publishedAt: typeof manifest.publishedAt === 'string' ? manifest.publishedAt : ''
    }
  };
}

export async function sha256File(filePath) {
  const buf = await readFile(filePath);
  return createHash('sha256').update(buf).digest('hex');
}

function isSafeRelative(rel) {
  if (!rel || rel.startsWith('/') || rel.startsWith('\\') || rel.includes(':')) return false;
  const parts = rel.split(/[\\/]+/);
  if (parts.some(p => p === '..' || p === '.runtime' || p === '.git')) return false;
  const low = rel.toLowerCase();
  if (low.endsWith('.exe') || low.endsWith('.dll') || low.endsWith('.cs')) return false;
  return true;
}

async function listFilesRecursive(dir, base = dir, out = []) {
  const entries = await readdir(dir, { withFileTypes: true });
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) await listFilesRecursive(full, base, out);
    else if (e.isFile()) out.push({ full, rel: relative(base, full) });
  }
  return out;
}

async function downloadVerified(url, destPath, expectedSha256) {
  let cur = url;
  let res = null;
  for (let hop = 0; hop < 6; hop++) {
    const u = new URL(cur);
    if (u.protocol !== 'https:' || !ALLOWED_DOWNLOAD_HOSTS.has(u.hostname.toLowerCase())) {
      throw Error(`已拒絕非受信任下載來源：${u.hostname}`);
    }
    res = await fetch(cur, {
      redirect: 'manual',
      headers: { 'User-Agent': 'Antigravity-Glass-Studio-OTA' },
      signal: AbortSignal.timeout(60000)
    });
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get('location');
      if (!loc) throw Error('重導向缺少 Location');
      cur = new URL(loc, cur).toString();
      continue;
    }
    break;
  }
  if (!res || !res.ok || !res.body) {
    throw Error(`下載失敗（HTTP ${res?.status ?? 0}）`);
  }
  const cl = Number(res.headers.get('content-length') || 0);
  if (cl > MAX_ZIP_BYTES) throw Error('更新包超過 60 MB 上限');

  const hash = createHash('sha256');
  const out = createWriteStream(destPath);
  let total = 0;
  try {
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_ZIP_BYTES) throw Error('下載大小超過安全上限');
      hash.update(value);
      out.write(value);
    }
  } finally {
    await new Promise((resClose, rejClose) => out.end(err => (err ? rejClose(err) : resClose())));
  }

  const actualSha = hash.digest('hex').toLowerCase();
  if (actualSha !== expectedSha256.toLowerCase()) {
    throw Error('SHA-256 校驗失敗，已中止更新');
  }
  return { sizeBytes: total, sha256: actualSha };
}

export function createOtaUpdater({
  themeDir,
  runtimeDir,
  currentVersion,
  repo = 'mabyes1/antigravity-glass-studio',
  manifestUrl = `https://github.com/${repo}/releases/latest/download/manifest.json`,
  onState = () => {},
  onRequestRestart = () => {}
}) {
  let state = {
    status: 'idle', // idle | checking | up-to-date | available | downloading | verifying | applying | restarting | error
    currentVersion,
    latestVersion: currentVersion,
    notes: '',
    assetName: '',
    sizeBytes: 0,
    requiresManualReinstall: false,
    checkedAt: 0,
    error: ''
  };
  let pendingManifest = null;
  let busy = false;
  let checkTimer = null;
  let bootTimer = null;
  let autoApply = false;
  let disposed = false;

  const emit = patch => {
    state = { ...state, ...patch };
    try { onState({ ...state }); } catch {}
  };

  async function check(manual = false) {
    if (disposed || busy) return { ...state };
    busy = true;
    emit({ status: 'checking', error: '' });
    try {
      const res = await fetch(manifestUrl, {
        headers: { 'User-Agent': 'Antigravity-Glass-Studio-OTA', 'Cache-Control': 'no-cache' },
        signal: AbortSignal.timeout(12000)
      });
      if (!res.ok) {
        if (manual) throw Error(`檢查失敗（HTTP ${res.status}）`);
        emit({ status: 'idle', checkedAt: Date.now() });
        return { ...state };
      }
      const raw = await res.json();
      const validated = validateManifest(raw, repo);
      if (!validated.ok) throw Error(validated.error);
      const m = validated.manifest;
      const newer = compareSemver(m.version, currentVersion) > 0;
      if (newer) {
        pendingManifest = m;
        emit({
          status: 'available',
          latestVersion: m.version,
          notes: m.notes,
          assetName: m.assetName,
          sizeBytes: m.sizeBytes,
          requiresManualReinstall: m.requiresManualReinstall,
          checkedAt: Date.now(),
          error: ''
        });
      } else {
        pendingManifest = null;
        emit({
          status: 'up-to-date',
          latestVersion: m.version,
          notes: m.notes,
          checkedAt: Date.now(),
          error: ''
        });
      }
    } catch (err) {
      if (manual) emit({ status: 'error', checkedAt: Date.now(), error: err.message || '無法連線檢查更新' });
      else emit({ status: 'idle', checkedAt: Date.now(), error: '' });
    } finally {
      busy = false;
    }
    if (autoApply && state.status === 'available' && !state.requiresManualReinstall && !manual) {
      apply().catch(() => {});
    }
    return { ...state };
  }

  async function apply() {
    if (disposed || busy) return false;
    if (!pendingManifest) {
      await check(true);
      if (!pendingManifest) return false;
    }
    const m = pendingManifest;
    if (m.requiresManualReinstall) {
      emit({ status: 'error', error: '此版本含原生元件變更，請從 GitHub 下載並重跑 Install-AutoStart.cmd。' });
      return false;
    }
    busy = true;
    const workDir = join(runtimeDir, `ota-${m.version.replace(/[^0-9A-Za-z._-]/g, '')}`);
    const zipPath = join(workDir, 'update.zip');
    const stageDir = join(workDir, 'stage');
    const backupDir = join(workDir, 'backup');
    let copied = [];
    try {
      await rm(workDir, { recursive: true, force: true }).catch(() => {});
      await mkdir(stageDir, { recursive: true });
      await mkdir(backupDir, { recursive: true });

      emit({ status: 'downloading', error: '' });
      await downloadVerified(m.assetUrl, zipPath, m.sha256);

      emit({ status: 'verifying', error: '' });
      await exec('powershell.exe', [
        '-NoProfile', '-NonInteractive', '-Command',
        `Expand-Archive -LiteralPath '${zipPath.replace(/'/g, "''")}' -DestinationPath '${stageDir.replace(/'/g, "''")}' -Force`
      ], { windowsHide: true, timeout: 30000 });

      const allFiles = await listFilesRecursive(stageDir);
      const safeFiles = allFiles.filter(f => isSafeRelative(f.rel));
      const relSet = new Set(safeFiles.map(f => f.rel.split(sep).join('/')));
      if (!relSet.has('theme-host.mjs') || !relSet.has('theme-panel.js') || !relSet.has('glass.css')) {
        throw Error('更新包缺少必要核心檔案');
      }

      emit({ status: 'applying', error: '' });
      const resolvedTheme = resolve(themeDir);
      for (const f of safeFiles) {
        const dest = resolve(themeDir, f.rel);
        if (!dest.startsWith(resolvedTheme + sep)) throw Error('偵測到越界路徑');
        const bak = join(backupDir, f.rel);
        const existed = await stat(dest).then(() => true, () => false);
        if (existed) {
          await mkdir(join(bak, '..'), { recursive: true });
          await copyFile(dest, bak);
        }
        await mkdir(join(dest, '..'), { recursive: true });
        await copyFile(f.full, dest);
        copied.push({ dest, bak, existed });
      }

      await writeFile(join(runtimeDir, 'ota-last-result.json'), JSON.stringify({
        updatedAt: new Date().toISOString(),
        from: currentVersion,
        to: m.version,
        filesUpdated: copied.length,
        sha256: m.sha256
      }, null, 2)).catch(() => {});

      emit({ status: 'restarting', error: '' });
      await rm(workDir, { recursive: true, force: true }).catch(() => {});
      onRequestRestart(m.version);
      return true;
    } catch (err) {
      // Roll back every modified file immediately
      for (const c of copied.reverse()) {
        try {
          if (c.existed) await copyFile(c.bak, c.dest);
          else await rm(c.dest, { force: true });
        } catch {}
      }
      await rm(workDir, { recursive: true, force: true }).catch(() => {});
      emit({ status: 'error', error: err.message || '更新失敗，已自動還原舊版。' });
      return false;
    } finally {
      busy = false;
    }
  }

  return {
    getState: () => ({ ...state }),
    setAutoApply(val) { autoApply = val === true; },
    check,
    apply,
    start() {
      if (bootTimer || checkTimer) return;
      bootTimer = setTimeout(() => { check(false).catch(() => {}); }, 5000);
      checkTimer = setInterval(() => { check(false).catch(() => {}); }, 6 * 3600 * 1000);
    },
    dispose() {
      disposed = true;
      clearTimeout(bootTimer);
      clearInterval(checkTimer);
      bootTimer = null;
      checkTimer = null;
    }
  };
}
