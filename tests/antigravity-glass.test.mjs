import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, appendFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createGlassAppearance } from '../theme/glass-design.mjs';
import { glassPresets, zeroGScenes, auroraScenes, sakuraScenes } from '../theme/glass-presets.mjs';
import { crystalTier, createAntigravityUsageCounter, createTokenFeed } from '../theme/token-feed.mjs';
import { getWindowsAppearancePolicy } from '../theme/windows-compat.mjs';
import { parseCredentialIdentity } from '../theme/account-switcher.mjs';
import { compareSemver, validateManifest } from '../theme/ota-updater.mjs';
import { createNoCdpGuard } from '../theme/cdp-guard.mjs';

test('glass-design computes valid light and dark palettes across all 6 modes', () => {
  for (const mode of ['zerog', 'aurora', 'sakura', 'color', 'image', 'clear']) {
    const app = createGlassAppearance({
      mode,
      colors: glassPresets[0].colors,
      imageShade: 30,
      surfaceStrength: 50
    }, 'blob:demo');
    assert.ok(app.theme === 'dark' || app.theme === 'light');
    assert.ok(app.variables['--ag-primary']);
    assert.ok(app.variables['--ag-main']);
    assert.ok(app.background.length > 0);
  }
  const lightApp = createGlassAppearance({
    mode: 'color',
    colors: glassPresets.find(p => p.id === 'mist').colors,
    surfaceStrength: 60
  });
  assert.equal(lightApp.theme, 'light');
  assert.equal(lightApp.variables['--ag-scheme'], 'light');

  const daySakura = createGlassAppearance({ mode: 'sakura', sakuraScene: 'spring-tunnel', surfaceStrength: 50 });
  assert.equal(daySakura.theme, 'light');
  const nightSakura = createGlassAppearance({ mode: 'sakura', sakuraScene: 'meguro-night', surfaceStrength: 50 });
  assert.equal(nightSakura.theme, 'dark');

  assert.equal(zeroGScenes.length, 4);
  assert.equal(auroraScenes.length, 4);
  assert.equal(sakuraScenes.length, 3);
});

test('crystalTier classifies Antigravity models cleanly', () => {
  assert.equal(crystalTier('gemini-4-neon-high'), 'neon');
  assert.equal(crystalTier('gemini-4-neon-xhigh'), 'neon');
  assert.equal(crystalTier('gemini-4-hydrogen-tiered-high'), 'hydrogen');
  assert.equal(crystalTier('gemini-3.8-flash-medium'), 'flash');
  assert.equal(crystalTier('claude-sonnet-4'), 'other');
  assert.equal(crystalTier(''), 'other');
});

test('usage counter sums uncached input + cache_read + output and keeps cacheRatio within 0..1', () => {
  const counter = createAntigravityUsageCounter();
  const state = { model: '', lastStep: -1 };
  // Real Antigravity transcript shape: cache_read_tokens is separate from input_tokens
  const ev1 = counter.consume(state, {
    type: 'PLANNER_RESPONSE',
    source: 'MODEL',
    step_index: 213,
    model: 'gemini-4-neon-xhigh',
    input_tokens: 2112,
    cache_read_tokens: 251984,
    output_tokens: 1488
  });
  assert.equal(ev1.tier, 'neon');
  assert.equal(ev1.tokens, 255584);
  assert.equal(ev1.freshTokens, 3600);
  assert.ok(ev1.cacheRatio > 0.98 && ev1.cacheRatio <= 1, `Expected 0.992, got ${ev1.cacheRatio}`);

  // Duplicate step_index must not double-count
  const dup = counter.consume(state, {
    type: 'PLANNER_RESPONSE',
    source: 'MODEL',
    step_index: 213,
    model: 'gemini-4-neon-xhigh',
    input_tokens: 2112,
    cache_read_tokens: 251984,
    output_tokens: 1488
  });
  assert.equal(dup, null);

  const ev2 = counter.consume(state, {
    type: 'PLANNER_RESPONSE',
    source: 'MODEL',
    step_index: 215,
    model: 'gemini-4-hydrogen-tiered-high',
    input_tokens: 5000,
    cache_read_tokens: 5000,
    output_tokens: 1000
  });
  assert.equal(ev2.tier, 'hydrogen');
  assert.equal(ev2.tokens, 11000);
  assert.equal(ev2.cacheRatio, 0.5);

  const snap = counter.snapshot();
  assert.equal(snap.totalTokens, 266584);
  assert.equal(snap.totalFreshTokens, 9600);
  assert.ok(snap.overallCacheRatio <= 1 && snap.overallCacheRatio > 0.95);
});

test('token-feed baselines old history and emits only new appends', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ag-glass-test-'));
  try {
    const convDir = join(root, 'conv-1', '.system_generated', 'logs');
    await mkdir(convDir, { recursive: true });
    const logPath = join(convDir, 'transcript.jsonl');
    const cursorPath = join(root, 'runtime', 'token-cursors.json');

    await writeFile(logPath, JSON.stringify({
      step_index: 1,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      created_at: new Date(Date.now() - 60000).toISOString(),
      model: 'gemini-4-neon-high',
      input_tokens: 1000,
      cache_read_tokens: 12000,
      output_tokens: 500
    }) + '\n', 'utf8');

    const feed = createTokenFeed(root, { cursorPath });
    const first = await feed.poll();
    assert.equal(first.events.length, 0);
    assert.equal(first.totalTokens, 0);

    await appendFile(logPath, JSON.stringify({
      step_index: 2,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      created_at: new Date().toISOString(),
      model: 'gemini-4-neon-high',
      input_tokens: 2000,
      cache_read_tokens: 18000,
      output_tokens: 900
    }) + '\n', 'utf8');

    const second = await feed.poll();
    assert.equal(second.events.length, 1);
    assert.equal(second.events[0].tier, 'neon');
    assert.equal(second.events[0].tokens, 20900);
    assert.equal(second.events[0].cacheRatio, 0.9);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('parseCredentialIdentity reads id_token_email cleanly without exposing tokens', () => {
  const buf = Buffer.from(JSON.stringify({
    id_token_email: 'User@Example.com',
    auth_method: 'google',
    unified: true,
    token: { access_token: 'dummy' }
  }));
  const ident = parseCredentialIdentity(buf);
  assert.deepEqual(ident, { email: 'user@example.com', authMethod: 'google' });
  assert.equal(parseCredentialIdentity(Buffer.from('invalid')), null);
});

test('windows-compat distinguishes Win11 22621+ from older builds', () => {
  assert.equal(getWindowsAppearancePolicy('10.0.26300').nativeBackdrop, true);
  assert.equal(getWindowsAppearancePolicy('10.0.19045').nativeBackdrop, false);
});

test('token-feed emits privacy-safe commandEvents for exit_code success and failure', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ag-glass-cmd-'));
  try {
    const convDir = join(root, 'conv-cmd', '.system_generated', 'logs');
    await mkdir(convDir, { recursive: true });
    const logPath = join(convDir, 'transcript.jsonl');
    const cursorPath = join(root, 'runtime', 'token-cursors.json');

    await writeFile(logPath, JSON.stringify({
      step_index: 1,
      source: 'MODEL',
      type: 'GENERIC',
      status: 'DONE',
      exit_code: 1,
      created_at: new Date(Date.now() - 60000).toISOString(),
      content: 'old command output should be ignored'
    }) + '\n', 'utf8');

    const feed = createTokenFeed(root, { cursorPath });
    const first = await feed.poll();
    assert.equal(first.commandEvents.length, 0);

    await appendFile(logPath, [
      JSON.stringify({
        step_index: 2,
        source: 'MODEL',
        type: 'GENERIC',
        status: 'DONE',
        exit_code: 0,
        created_at: new Date().toISOString(),
        content: 'secret output must never leak'
      }),
      JSON.stringify({
        step_index: 3,
        source: 'MODEL',
        type: 'GENERIC',
        status: 'DONE',
        exit_code: 2,
        created_at: new Date().toISOString(),
        content: 'secret error must never leak'
      })
    ].join('\n') + '\n', 'utf8');

    const second = await feed.poll();
    assert.deepEqual(second.commandEvents, [
      { kind: 'command', ok: true, exitCode: 0 },
      { kind: 'command', ok: false, exitCode: 2 }
    ]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('ota-updater compares semver and validates manifest strictly', () => {
  assert.equal(compareSemver('8.10.0', '8.9.0'), 1);
  assert.equal(compareSemver('8.9.0', '8.9.0'), 0);
  assert.equal(compareSemver('8.8.9', '8.9.0'), -1);

  const ok = validateManifest({
    version: '8.9.0',
    assetUrl: 'https://github.com/mabyes1/antigravity-glass-studio/releases/download/v8.9.0/antigravity-glass-theme-v8.9.0.zip',
    sha256: 'a'.repeat(64),
    sizeBytes: 1024
  });
  assert.equal(ok.ok, true);
  assert.equal(ok.manifest.version, '8.9.0');

  assert.equal(validateManifest({
    version: '8.9.0',
    assetUrl: 'https://evil.example/update.zip',
    sha256: 'a'.repeat(64),
    sizeBytes: 1024
  }).ok, false);

  assert.equal(validateManifest({
    version: '8.9.0',
    assetUrl: 'https://github.com/mabyes1/antigravity-glass-studio/releases/download/v8.9.0/update.zip',
    sha256: 'not-a-hash',
    sizeBytes: 1024
  }).ok, false);

  assert.equal(validateManifest({
    version: '8.9.0',
    assetUrl: 'https://github.com/mabyes1/antigravity-glass-studio/releases/download/v8.9.0/update.zip',
    sha256: 'a'.repeat(64),
    sizeBytes: 999 * 1024 * 1024
  }).ok, false);
});

test('createNoCdpGuard waits grace period and notifies once per mainPid', () => {
  const g = createNoCdpGuard({ graceMs: 5000 });
  assert.equal(g.evaluate({ mainPid: 0, hasCdp: false }, 1000), false);
  assert.equal(g.evaluate({ mainPid: 123, hasCdp: true }, 2000), false);
  // First sighting starts grace period
  assert.equal(g.evaluate({ mainPid: 456, hasCdp: false }, 10000), false);
  assert.equal(g.evaluate({ mainPid: 456, hasCdp: false }, 14999), false);
  // Fires once after grace period
  assert.equal(g.evaluate({ mainPid: 456, hasCdp: false }, 15000), true);
  assert.equal(g.evaluate({ mainPid: 456, hasCdp: false }, 30000), false);
  // New PID without CDP resets grace period and notifies once for the new PID
  assert.equal(g.evaluate({ mainPid: 789, hasCdp: false }, 31000), false);
  assert.equal(g.evaluate({ mainPid: 789, hasCdp: false }, 36500), true);
  // Successful connection resets notifiedPid so same PID can notify again if needed later
  g.onConnected();
  assert.equal(g.evaluate({ mainPid: 789, hasCdp: false }, 40000), false);
  assert.equal(g.evaluate({ mainPid: 789, hasCdp: false }, 45001), true);
});
