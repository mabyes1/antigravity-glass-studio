import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

class AccountError extends Error {}

async function readOpt(path) {
  try { return await readFile(path); }
  catch (e) { if (e.code !== 'ENOENT') throw e; return null; }
}

async function replaceFile(path, data) {
  const tmp = `${path}.${randomUUID()}.tmp`;
  try {
    await writeFile(tmp, data, { flag: 'wx', mode: 0o600 });
    await rename(tmp, path);
  } finally {
    await rm(tmp, { force: true }).catch(() => {});
  }
}

function runWindows(script, action, input = '', port = 9233) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script, '-Action', action, '-Port', String(port)],
      { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
    );
    let out = '', err = '';
    const timer = setTimeout(() => child.kill(), 20000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', d => { out += d; });
    child.stderr.on('data', d => { err += d; });
    child.stdin.on('error', () => {});
    child.on('error', reject);
    child.on('close', code => {
      clearTimeout(timer);
      if (code === 0) resolve(out.trim());
      else reject(new Error(err.trim() || `Windows account action failed (${action})`));
    });
    child.stdin.end(input);
  });
}

// Parse non-secret identity (email) from the local gemini:antigravity-unified JSON credential blob.
export function parseCredentialIdentity(bytes) {
  if (!bytes || !bytes.length) return null;
  try {
    const obj = JSON.parse(bytes.toString('utf8').replace(/^\uFEFF/, ''));
    const email = typeof obj.id_token_email === 'string' ? obj.id_token_email.trim().toLowerCase() : '';
    if (!email || !email.includes('@')) return null;
    return {
      email,
      authMethod: typeof obj.auth_method === 'string' ? obj.auth_method : 'google'
    };
  } catch {
    return null;
  }
}

export function createAntigravityAccountSwitcher({
  root,
  script,
  appDataDir = join(process.env.APPDATA || '', 'Antigravity'),
  port = 9233,
  getCurrentStatus = async () => null,
  run = (action, input) => runWindows(script, action, input, port),
  pause = delay
}) {
  const storePath = join(root, 'accounts.json');
  const statusPath = join(root, 'switch-status.json');
  const scopeFile = join(appDataDir, 'credential-user-scope');
  const appStorageFile = join(appDataDir, 'app_storage.json');

  let phase = '';
  let activeSnapshot = null;

  const getVault = async () => {
    const raw = await readOpt(storePath);
    if (!raw) return [];
    try {
      const parsed = JSON.parse(raw.toString('utf8'));
      return Array.isArray(parsed.accounts) ? parsed.accounts : [];
    } catch {
      return [];
    }
  };

  async function readLiveCredential() {
    const b64 = await run('read-cred');
    if (!b64) return null;
    return Buffer.from(b64, 'base64');
  }

  async function readScopeText() {
    const buf = await readOpt(scopeFile);
    return buf ? buf.toString('utf8').trim() : '';
  }

  async function writeScopeAndHint(email, scopeText) {
    try {
      if (scopeText) {
        await writeFile(scopeFile, scopeText, 'utf8');
      } else {
        await unlink(scopeFile).catch(() => {});
      }
    } catch {}
    try {
      const raw = await readOpt(appStorageFile);
      if (raw) {
        const obj = JSON.parse(raw.toString('utf8'));
        if (email) obj['agy.onboarding.lastLoginUsername'] = email;
        else delete obj['agy.onboarding.lastLoginUsername'];
        await replaceFile(appStorageFile, JSON.stringify(obj));
      }
    } catch {}
  }

  async function saveAccount(bytes, ident, statusInfo, scopeText) {
    await mkdir(root, { recursive: true });
    const accounts = await getVault();
    const old = accounts.find(a => a.email === ident.email);
    const encrypted = await run('protect', bytes.toString('base64'));
    if (!encrypted) throw new AccountError('DPAPI 憑證加密失敗。');
    const next = {
      id: old?.id || randomUUID(),
      email: ident.email,
      name: statusInfo?.name || old?.name || '',
      plan: statusInfo?.plan || old?.plan || '',
      scope: scopeText || old?.scope || '',
      quota: statusInfo?.quota || old?.quota || null,
      encrypted,
      savedAt: Date.now()
    };
    const entries = old ? accounts.map(a => a.id === old.id ? next : a) : [...accounts, next];
    await replaceFile(storePath, JSON.stringify({ version: 1, accounts: entries }, null, 2));
    return next;
  }

  async function refreshCurrentStatus(force = false) {
    const s = await getCurrentStatus(force).catch(() => null);
    if (s && s.email) activeSnapshot = s;
    return activeSnapshot;
  }

  async function buildModel() {
    const bytes = await readLiveCredential().catch(() => null);
    const active = parseCredentialIdentity(bytes);
    const live = await refreshCurrentStatus();
    const accounts = await getVault();
    const currentEmail = active?.email || (live?.email || '').toLowerCase();
    const savedActive = accounts.find(a => a.email === currentEmail);

    // Opportunistically persist latest quota onto the active saved card
    if (savedActive && live?.quota && live.email?.toLowerCase() === savedActive.email) {
      const prevTs = savedActive.quota?.updatedAt || 0;
      if ((live.quota.updatedAt || 0) > prevTs + 15000) {
        savedActive.quota = live.quota;
        savedActive.plan = live.plan || savedActive.plan;
        savedActive.name = live.name || savedActive.name;
        await replaceFile(storePath, JSON.stringify({ version: 1, accounts }, null, 2)).catch(() => {});
      }
    }

    return {
      phase,
      supported: process.platform === 'win32',
      current: currentEmail,
      currentName: live?.name || savedActive?.name || '',
      currentPlan: live?.plan || savedActive?.plan || '',
      currentQuota: (live?.email?.toLowerCase() === currentEmail ? live.quota : null) || savedActive?.quota || null,
      accounts: accounts.map(a => ({
        id: a.id,
        email: a.email,
        name: a.name || '',
        plan: a.email === currentEmail ? (live?.plan || a.plan || '') : (a.plan || ''),
        active: a.email === currentEmail,
        quota: a.email === currentEmail ? (live?.quota || a.quota || null) : (a.quota || null)
      })),
      status: JSON.parse((await readOpt(statusPath))?.toString('utf8') || 'null')
    };
  }

  async function waitStopped(timeoutMs = 20000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      const info = JSON.parse(await run('inspect'));
      if (!info.allPids?.length) return true;
      await pause(500);
    }
    return false;
  }

  async function switchTo(id) {
    const accounts = await getVault();
    const target = accounts.find(a => a.id === id);
    if (!target) throw new AccountError('找不到這個已儲存的帳號。');

    const origBytes = await readLiveCredential();
    const origIdent = parseCredentialIdentity(origBytes);
    const origScope = await readScopeText();
    if (origIdent && origIdent.email === target.email) return;

    const incomingB64 = await run('unprotect', target.encrypted);
    const incomingBytes = Buffer.from(incomingB64, 'base64');
    const incomingIdent = parseCredentialIdentity(incomingBytes);
    if (!incomingIdent || incomingIdent.email !== target.email) {
      throw new AccountError('已儲存的登入憑證無法解密或已損毀，請重新加入該帳號。');
    }

    // Auto-backup currently active account before switching so nothing is ever lost
    if (origBytes && origIdent) {
      const live = await refreshCurrentStatus();
      await saveAccount(origBytes, origIdent, live?.email?.toLowerCase() === origIdent.email ? live : null, origScope);
    }

    await replaceFile(statusPath, JSON.stringify(`正在切換至 ${target.email} 並重啟 Antigravity…`));
    let written = false;
    try {
      await run('quit');
      if (!await waitStopped(18000)) {
        throw new AccountError('Antigravity 還沒完全關閉，已保留原本帳號。');
      }
      await run('write-cred', incomingB64);
      written = true;
      await writeScopeAndHint(target.email, target.scope || '');
      await run('launch');
      await replaceFile(statusPath, JSON.stringify(`已切換至 ${target.email}，Antigravity 重新啟動中。`));
    } catch (error) {
      if (written && origBytes) {
        await run('write-cred', origBytes.toString('base64')).catch(() => {});
        await writeScopeAndHint(origIdent?.email || '', origScope).catch(() => {});
      }
      await replaceFile(statusPath, JSON.stringify(error instanceof AccountError ? error.message : '切換失敗，已還原原本帳號。')).catch(() => {});
      await run('launch').catch(() => {});
      throw error;
    }
  }

  async function signInAnother() {
    const origBytes = await readLiveCredential();
    const origIdent = parseCredentialIdentity(origBytes);
    const origScope = await readScopeText();
    if (origBytes && origIdent) {
      const live = await refreshCurrentStatus();
      await saveAccount(origBytes, origIdent, live?.email?.toLowerCase() === origIdent.email ? live : null, origScope);
    }
    await replaceFile(statusPath, JSON.stringify('已備份目前帳號，正在清空登入並重開 Antigravity 官方登入畫面…'));
    await run('quit');
    if (!await waitStopped(18000)) {
      throw new AccountError('Antigravity 還沒完全關閉，請稍後再試。');
    }
    await run('delete-cred');
    await writeScopeAndHint('', '');
    await run('launch');
    await replaceFile(statusPath, JSON.stringify('請在開啟的 Antigravity 視窗登入新帳號，完成後按「儲存目前帳號」。'));
  }

  async function removeAccount(id) {
    const accounts = await getVault();
    const bytes = await readLiveCredential().catch(() => null);
    const active = parseCredentialIdentity(bytes);
    const target = accounts.find(a => a.id === id);
    if (!target) throw new AccountError('找不到該帳號。');
    if (active && target.email === active.email) {
      throw new AccountError('不能移除目前使用中的帳號卡片。');
    }
    const next = accounts.filter(a => a.id !== id);
    await replaceFile(storePath, JSON.stringify({ version: 1, accounts: next }, null, 2));
  }

  return {
    async request(action, id) {
      if (action === 'list') return buildModel();
      if (phase) return { error: '已有帳號操作正在進行中。' };
      phase = action;
      try {
        await mkdir(root, { recursive: true });
        if (action === 'save') {
          const bytes = await readLiveCredential();
          const ident = parseCredentialIdentity(bytes);
          if (!ident) throw new AccountError('在 Windows 憑證管理員找不到已登入的 Antigravity 帳號。');
          const live = await refreshCurrentStatus();
          const scope = await readScopeText();
          await saveAccount(bytes, ident, live?.email?.toLowerCase() === ident.email ? live : null, scope);
        } else if (action === 'refresh') {
          await refreshCurrentStatus(true);
        } else if (action === 'switch') {
          await switchTo(id);
        } else if (action === 'add') {
          await signInAnother();
        } else if (action === 'remove') {
          await removeAccount(id);
        } else {
          throw new AccountError('不支援的帳號操作。');
        }
        return await buildModel();
      } catch (error) {
        const message = error instanceof AccountError ? error.message : (error.message || '帳號操作未完成。');
        return { ...(await buildModel().catch(() => ({}))), error: message };
      } finally {
        phase = '';
      }
    }
  };
}
