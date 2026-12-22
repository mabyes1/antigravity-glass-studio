import { open, readdir, stat, readFile, writeFile, rename, unlink, mkdir } from 'node:fs/promises';
import { join, dirname, resolve } from 'node:path';

export const TOKENS_PER_CRYSTAL = 40000;
export const BASELINE_BYTES = 256 * 1024;
export const POLL_BYTES = 2 * 1024 * 1024;

// Classify Antigravity model strings into visual crystal tiers.
export function crystalTier(model = '') {
  const m = String(model).toLowerCase();
  if (/(?:^|[-_])neon(?:[-_]|$)/.test(m)) return 'neon';
  if (/(?:^|[-_])hydrogen(?:[-_]|$)/.test(m)) return 'hydrogen';
  if (/(?:^|[-_])flash(?:[-_]|$)/.test(m)) return 'flash';
  if (/(?:^|[-_])carbon(?:[-_]|$)|claude/.test(m)) return 'other';
  return 'other';
}

export function createAntigravityUsageCounter() {
  const totals = { neon: 0, hydrogen: 0, flash: 0, other: 0 };
  let totalUncachedInput = 0;
  let totalCacheRead = 0;
  let totalOutput = 0;
  let turns = 0;
  let lastModel = '';
  let lastCacheRatio = 0;

  return {
    consume(state, row, emit = true) {
      if (!row || typeof row !== 'object') return null;
      if (row.type !== 'PLANNER_RESPONSE' && row.source !== 'MODEL') return null;
      // In Antigravity transcript.jsonl, input_tokens is UNCACHED input only;
      // cache_read_tokens is reported separately and must be added for total prompt tokens.
      const uncachedInput = Number.isFinite(row.input_tokens) ? Math.max(0, Math.trunc(row.input_tokens)) : 0;
      const cacheRead = Number.isFinite(row.cache_read_tokens) ? Math.max(0, Math.trunc(row.cache_read_tokens)) : 0;
      const output = Number.isFinite(row.output_tokens) ? Math.max(0, Math.trunc(row.output_tokens)) : 0;
      const step = Number.isSafeInteger(row.step_index) ? row.step_index : -1;
      const totalPrompt = uncachedInput + cacheRead;
      const tokens = totalPrompt + output;
      if (!tokens) return null;

      if (step >= 0 && step <= (state.lastStep ?? -1)) return null;
      if (step >= 0) state.lastStep = step;

      const model = typeof row.model === 'string' && row.model ? row.model : state.model || '';
      if (model) state.model = model;
      if (!emit) return null;

      const tier = crystalTier(model);
      const cacheRatio = totalPrompt > 0 ? Math.min(1, cacheRead / totalPrompt) : 0;
      totals[tier] += tokens;
      totalUncachedInput += uncachedInput;
      totalCacheRead += cacheRead;
      totalOutput += output;
      turns++;
      lastModel = model || lastModel;
      lastCacheRatio = cacheRatio;

      return {
        tier,
        model: model || tier,
        tokens,
        freshTokens: uncachedInput + output,
        inputTokens: totalPrompt,
        uncachedInputTokens: uncachedInput,
        cacheReadTokens: cacheRead,
        outputTokens: output,
        cacheRatio: Number(cacheRatio.toFixed(3))
      };
    },
    snapshot() {
      const totalTokens = Object.values(totals).reduce((a, b) => a + b, 0);
      const totalPrompt = totalUncachedInput + totalCacheRead;
      const overallCacheRatio = totalPrompt > 0 ? Number(Math.min(1, totalCacheRead / totalPrompt).toFixed(3)) : 0;
      return {
        totalTokens,
        totalFreshTokens: totalUncachedInput + totalOutput,
        totalInput: totalPrompt,
        totalUncachedInput,
        totalCacheRead,
        totalOutput,
        turns,
        lastModel,
        lastCacheRatio: Number(lastCacheRatio.toFixed(3)),
        overallCacheRatio,
        byModel: { ...totals },
        tokensPerCrystal: TOKENS_PER_CRYSTAL
      };
    }
  };
}

// Pure read-only incremental reader for ~/.gemini/antigravity/brain/<id>/.system_generated/logs/transcript.jsonl.
// Never sends prompt, thinking, or message text across CDP — only numeric telemetry & model tier.
export function createTokenFeed(brainRoot, { cursorPath } = {}) {
  const files = new Map();
  const counter = createAntigravityUsageCounter();
  const started = Date.now();
  let initialized = false;
  let lastDiscovery = 0;
  let saved = {};
  let loaded = false;
  let lastSaved = '';

  const identity = info => `${info.dev}:${info.ino}:${info.birthtimeMs}`;

  async function load() {
    if (loaded) return;
    loaded = true;
    if (!cursorPath) return;
    try {
      if ((await stat(cursorPath)).size > 2 * 1024 * 1024) return;
      const data = JSON.parse(await readFile(cursorPath, 'utf8'));
      if (data.version === 2 && data.root === resolve(brainRoot) && data.files && typeof data.files === 'object') {
        saved = data.files;
      }
    } catch {}
  }

  async function checkpoint() {
    if (!cursorPath) return;
    const entries = [...files].slice(-128).map(([filePath, s]) => [filePath, {
      identity: s.identity,
      offset: s.offset - s.partial.length,
      model: s.model,
      lastStep: s.lastStep,
      lastCmdStep: s.lastCmdStep ?? -1,
      discarding: !!s.discarding,
      mtimeMs: s.mtimeMs
    }]);
    const data = JSON.stringify({ version: 2, root: resolve(brainRoot), files: Object.fromEntries(entries) });
    if (data === lastSaved) return;
    const temp = `${cursorPath}.${process.pid}.tmp`;
    try {
      await mkdir(dirname(cursorPath), { recursive: true });
      await writeFile(temp, data);
      await rename(temp, cursorPath);
      lastSaved = data;
    } finally {
      await unlink(temp).catch(() => {});
    }
  }

  async function discover() {
    const now = Date.now();
    if (initialized && now - lastDiscovery < 8000) {
      const known = await Promise.all([...files.keys()].map(async p => ({
        path: p,
        info: await stat(p).catch(() => null)
      })));
      return known.filter(x => x.info);
    }
    lastDiscovery = now;
    const entries = await readdir(brainRoot, { withFileTypes: true }).catch(() => []);
    const found = [];
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      const p = join(brainRoot, entry.name, '.system_generated', 'logs', 'transcript.jsonl');
      const info = await stat(p).catch(() => null);
      if (info && info.mtimeMs >= started - 86400000 * 2) {
        found.push({ path: p, info });
      }
    }
    return found.sort((a, b) => b.info.mtimeMs - a.info.mtimeMs).slice(0, 64);
  }

  function parseTokenLine(line) {
    if (!line.includes('"PLANNER_RESPONSE"') || !line.includes('"input_tokens"')) return null;
    try {
      const row = JSON.parse(line);
      return {
        type: row.type,
        source: row.source,
        step_index: row.step_index,
        created_at: row.created_at,
        model: row.model,
        input_tokens: row.input_tokens,
        cache_read_tokens: row.cache_read_tokens,
        output_tokens: row.output_tokens
      };
    } catch {
      const mStep = /"step_index"\s*:\s*(\d+)/.exec(line);
      const mModel = /"model"\s*:\s*"([^"]{1,120})"/.exec(line);
      const mIn = /"input_tokens"\s*:\s*(\d+)/.exec(line);
      const mCache = /"cache_read_tokens"\s*:\s*(\d+)/.exec(line);
      const mOut = /"output_tokens"\s*:\s*(\d+)/.exec(line);
      const mAt = /"created_at"\s*:\s*"([^"]{1,64})"/.exec(line);
      if (!mIn && !mOut && !mCache) return null;
      return {
        type: 'PLANNER_RESPONSE',
        source: 'MODEL',
        step_index: mStep ? Number(mStep[1]) : -1,
        created_at: mAt ? mAt[1] : '',
        model: mModel ? mModel[1] : '',
        input_tokens: mIn ? Number(mIn[1]) : 0,
        cache_read_tokens: mCache ? Number(mCache[1]) : 0,
        output_tokens: mOut ? Number(mOut[1]) : 0
      };
    }
  }

  function parseCommandLine(line) {
    if (!line.includes('"exit_code"')) return null;
    try {
      const row = JSON.parse(line);
      if (!Number.isFinite(row.exit_code)) return null;
      return {
        step_index: Number.isSafeInteger(row.step_index) ? row.step_index : -1,
        created_at: typeof row.created_at === 'string' ? row.created_at : '',
        exit_code: Math.trunc(row.exit_code)
      };
    } catch {
      const mExit = /"exit_code"\s*:\s*(-?\d+)/.exec(line);
      if (!mExit) return null;
      const mStep = /"step_index"\s*:\s*(\d+)/.exec(line);
      const mAt = /"created_at"\s*:\s*"([^"]{1,64})"/.exec(line);
      return {
        step_index: mStep ? Number(mStep[1]) : -1,
        created_at: mAt ? mAt[1] : '',
        exit_code: Number(mExit[1])
      };
    }
  }

  async function read(filePath, state, size, baseline, events, commandEvents, io) {
    if (size === state.offset || io.bytesRead >= POLL_BYTES) return;
    io.filesRead++;
    const handle = await open(filePath, 'r');
    try {
      if (size < state.offset) {
        state.offset = 0;
        state.partial = Buffer.alloc(0);
        state.lastStep = -1;
        state.discarding = false;
      }
      let budget = POLL_BYTES - io.bytesRead;
      while (state.offset < size && budget > 0) {
        const buf = Buffer.alloc(Math.min(65536, size - state.offset, budget));
        const { bytesRead } = await handle.read(buf, 0, buf.length, state.offset);
        if (!bytesRead) break;
        state.offset += bytesRead;
        budget -= bytesRead;
        io.bytesRead += bytesRead;
        let chunk = buf.subarray(0, bytesRead);
        if (state.discarding) {
          const first = chunk.indexOf(10);
          if (first < 0) continue;
          chunk = chunk.subarray(first + 1);
          state.discarding = false;
        }
        const raw = Buffer.concat([state.partial, chunk]);
        const end = raw.lastIndexOf(10);
        if (end < 0) {
          state.discarding = raw.length > BASELINE_BYTES;
          state.partial = state.discarding ? Buffer.alloc(0) : raw;
          continue;
        }
        state.partial = end + 1 === raw.length ? Buffer.alloc(0) : Buffer.from(raw.subarray(end + 1));
        for (const line of raw.subarray(0, end).toString('utf8').split('\n')) {
          const cmd = parseCommandLine(line);
          if (cmd) {
            if (cmd.step_index >= 0 && cmd.step_index <= (state.lastCmdStep ?? -1)) continue;
            if (cmd.step_index >= 0) state.lastCmdStep = cmd.step_index;
            if (!baseline) {
              if (!state.live) {
                const parsedTime = Date.parse(cmd.created_at || '');
                state.live = Number.isFinite(parsedTime) ? parsedTime >= started - 5000 : true;
              }
              if (state.live) {
                commandEvents.push({
                  kind: 'command',
                  ok: cmd.exit_code === 0,
                  exitCode: cmd.exit_code
                });
              }
            }
            continue;
          }
          const row = parseTokenLine(line);
          if (!row) continue;
          io.recordsParsed++;
          let emit = !baseline;
          if (emit && !state.live) {
            const parsedTime = Date.parse(row.created_at || '');
            state.live = Number.isFinite(parsedTime) ? parsedTime >= started - 5000 : true;
          }
          emit = emit && state.live;
          const event = counter.consume(state, row, emit);
          if (event) events.push(event);
        }
      }
    } finally {
      await handle.close();
    }
  }

  return {
    async poll() {
      const events = [];
      const commandEvents = [];
      const io = { filesRead: 0, bytesRead: 0, recordsParsed: 0 };
      let errors = 0;
      await load();
      for (const { path: filePath, info } of await discover()) {
        let state = files.get(filePath);
        if (state && state.identity !== identity(info)) {
          files.delete(filePath);
          state = null;
        }
        if (!state) {
          const baseline = !initialized || info.birthtimeMs < started - 1000;
          const cached = saved[filePath];
          const reusable = baseline && cached && cached.identity === identity(info) &&
            Number.isSafeInteger(cached.offset) && cached.offset >= 0 && cached.offset <= info.size &&
            (cached.offset < info.size || cached.mtimeMs === info.mtimeMs);
          const offset = reusable ? cached.offset : baseline ? Math.max(0, info.size - BASELINE_BYTES) : 0;
          state = {
            offset,
            partial: Buffer.alloc(0),
            model: '',
            lastStep: -1,
            lastCmdStep: -1,
            live: false,
            discarding: offset > 0,
            baselineEnd: baseline ? info.size : null
          };
          if (reusable) {
            state.model = cached.model || '';
            state.lastStep = Number.isSafeInteger(cached.lastStep) ? cached.lastStep : -1;
            state.lastCmdStep = Number.isSafeInteger(cached.lastCmdStep) ? cached.lastCmdStep : -1;
            state.discarding = !!cached.discarding;
          }
          files.set(filePath, state);
        }
        state.identity = identity(info);
        state.mtimeMs = info.mtimeMs;
        try {
          if (state.baselineEnd !== null) {
            const end = Math.min(state.baselineEnd, info.size);
            if (end < state.offset) {
              state.offset = 0;
              state.discarding = false;
            }
            await read(filePath, state, end, true, events, commandEvents, io);
            if (state.offset === end) state.baselineEnd = null;
          } else {
            await read(filePath, state, info.size, false, events, commandEvents, io);
          }
        } catch {
          errors++;
        }
      }
      initialized = true;
      try { await checkpoint(); } catch { errors++; }
      return {
        ...counter.snapshot(),
        events,
        commandEvents,
        source: 'antigravity-transcript-jsonl',
        errors,
        io
      };
    }
  };
}
