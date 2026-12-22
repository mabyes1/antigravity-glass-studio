// Runs inside the Antigravity Electron renderer (or standalone preview).
// All custom images remain in local IndexedDB; zero remote uploads.
(function installAntigravityGlass(
  css,
  appearanceFor,
  presets,
  panelCss,
  createZeroG,
  zeroGScenes,
  createAurora,
  auroraScenes,
  createSakura,
  sakuraScenes,
  createMascot
) {
  window.__agGlassPanel?.dispose(false);
  window.__agUsageShortcuts?.dispose();
  window.__agEffortSlider?.dispose();
  for (const id of ['ag-glass-style', 'ag-glass-background', 'ag-glass-switcher', 'ag-usage-shortcuts', 'ag-effort-slider']) {
    document.getElementById(id)?.remove();
  }

  let hostReady = false;
  // Mirror Antigravity's own Redux modelQuotaApi (5h + weekly buckets) & UserStatus into a sleek composer-dock quota HUD.
  function installUsageShortcuts() {
    const qHost = document.createElement('div');
    qHost.id = 'ag-usage-shortcuts';
    const qShadow = qHost.attachShadow({ mode: 'open' });
    qShadow.innerHTML = `<style>
      :host {
        position: fixed; bottom: 16px; right: 320px; z-index: 26;
        -webkit-app-region: no-drag;
        color: var(--ag-primary, #f4f7fc);
        font: 12px/1.2 "Segoe UI", "Microsoft JhengHei", sans-serif;
        transition: opacity 140ms ease;
      }
      nav { display: flex; gap: 6px; align-items: center; }
      button {
        font: inherit; color: inherit; cursor: pointer;
        display: inline-flex; align-items: center; gap: 6px;
        height: 28px; padding: 0 10px; border-radius: 999px;
        border: 1px solid var(--ag-stroke, rgba(220,238,255,0.16));
        background: color-mix(in srgb, var(--ag-float, #121a2a) 84%, transparent);
        backdrop-filter: blur(18px) saturate(135%);
        box-shadow: inset 0 1px 0 var(--ag-gleam, rgba(255,255,255,0.16)), 0 4px 14px rgba(0,0,0,0.22);
        white-space: nowrap;
        transition: background-color 140ms, border-color 140ms;
      }
      button:hover {
        background: color-mix(in srgb, var(--ag-float, #121a2a) 68%, var(--ag-float-accent, #7dd3fc));
        border-color: color-mix(in srgb, var(--ag-float-accent, #7dd3fc) 55%, transparent);
      }
      .grp { font-weight: 600; font-size: 11.5px; opacity: 0.92; }
      .slot { display: inline-flex; align-items: center; gap: 3px; font-variant-numeric: tabular-nums; }
      .lbl { opacity: 0.68; font-size: 10.5px; }
      strong { font-weight: 600; font-size: 11.5px; }
      strong.low { color: #fbbf24; }
      strong.crit { color: #fb7185; }
      .div { opacity: 0.28; }
      .bars { display: inline-flex; flex-direction: column; gap: 2px; width: 22px; }
      .meter { width: 100%; height: 2.5px; background: rgba(255,255,255,0.16); border-radius: 999px; overflow: hidden; }
      .meter i { display: block; height: 100%; width: 0%; transition: width 260ms ease; }
      #q-gemini .m-5h i { background: #38bdf8; }
      #q-gemini .m-wk i { background: #34d399; }
      #q-claude .m-5h i { background: #c084fc; }
      #q-claude .m-wk i { background: #f472b6; }
      :host([data-compact='tight']) .bars { display: none; }
      :host([data-compact='mini']) .bars,
      :host([data-compact='mini']) .lbl { display: none; }
      :host([data-compact='mini']) button { padding: 0 7px; gap: 4px; font-size: 11px; }
      :host([data-compact='mini']) nav { gap: 4px; }
    </style>
    <nav aria-label="Antigravity 5 小時與每週額度快捷列">
      <button id="q-gemini" title="讀取 Gemini 額度中…">
        <span class="grp">Gemini</span>
        <span class="slot"><span class="lbl">5h</span><strong class="v-5h">—</strong></span>
        <span class="div">/</span>
        <span class="slot"><span class="lbl">週</span><strong class="v-wk">—</strong></span>
        <span class="bars"><b class="meter m-5h"><i></i></b><b class="meter m-wk"><i></i></b></span>
      </button>
      <button id="q-claude" title="讀取 Claude 額度中…">
        <span class="grp">Claude</span>
        <span class="slot"><span class="lbl">5h</span><strong class="v-5h">—</strong></span>
        <span class="div">/</span>
        <span class="slot"><span class="lbl">週</span><strong class="v-wk">—</strong></span>
        <span class="bars"><b class="meter m-5h"><i></i></b><b class="meter m-wk"><i></i></b></span>
      </button>
    </nav>`;
    document.body.append(qHost);

    let qDisposed = false;
    let reduxStore = null;
    let cloudCodeService = null;
    let unsubStore = null;
    let liveQuotaGroups = null;
    let liveQuotaAt = 0;
    let liveQuotaEmail = '';
    let fetchInFlight = null;
    let lastFetchAttemptAt = 0;
    let turnRefreshTimer = null;
    const quotaCacheKey = 'ag-glass-quota-cache-v1';

    function loadCachedQuota(email) {
      if (!email) return null;
      try {
        const all = JSON.parse(localStorage.getItem(quotaCacheKey) || '{}');
        const entry = all[email.toLowerCase()];
        if (!entry || !Number.isFinite(entry.savedAt)) return null;
        if (Date.now() - entry.savedAt > 6 * 3600 * 1000) return null;
        return entry;
      } catch {
        return null;
      }
    }

    function saveCachedQuota(email, parsed) {
      if (!email || !parsed) return;
      if (parsed.g5h == null && parsed.gWk == null && parsed.c5h == null && parsed.cWk == null) return;
      try {
        const all = JSON.parse(localStorage.getItem(quotaCacheKey) || '{}');
        all[email.toLowerCase()] = {
          g5h: parsed.g5h,
          gWk: parsed.gWk,
          c5h: parsed.c5h,
          cWk: parsed.cWk,
          savedAt: Date.now()
        };
        localStorage.setItem(quotaCacheKey, JSON.stringify(all));
      } catch {}
    }

    function discoverReactInternals() {
      const rootEl = document.querySelector('.agy-shell') || document.body.firstElementChild;
      const fKey = rootEl && Object.keys(rootEl).find(k => k.startsWith('__reactFiber$'));
      if (!fKey) return { store: reduxStore, cloudCodeService, userStatus: null };
      let cur = rootEl[fKey];
      while (cur && cur.return) cur = cur.return;
      const visited = new Set();
      const stack = [cur];
      let store = reduxStore;
      let ccs = cloudCodeService;
      let userStatus = null;
      while (stack.length && visited.size < 6500) {
        const f = stack.pop();
        if (!f || visited.has(f)) continue;
        visited.add(f);
        const p = f.memoizedProps;
        if (!store) {
          if (p?.value?.store && typeof p.value.store.getState === 'function') store = p.value.store;
          else if (p?.store && typeof p.store.getState === 'function') store = p.store;
        }
        if (!ccs && p?.value && typeof p.value === 'object') {
          if (p.value.core?.cloudCodeService && typeof p.value.core.cloudCodeService.retrieveUserQuotaSummary === 'function') {
            ccs = p.value.core.cloudCodeService;
          } else if (typeof p.value.retrieveUserQuotaSummary === 'function') {
            ccs = p.value;
          }
        }
        if (!userStatus) {
          let st = f.memoizedState, hops = 0;
          while (st && hops++ < 22) {
            const val = st.memoizedState;
            if (val && typeof val === 'object' && !Array.isArray(val) && val.$typeName === 'exa.codeium_common_pb.UserStatus') {
              userStatus = val;
              break;
            }
            st = st.next;
          }
        }
        if (store && ccs && userStatus) break;
        if (f.child) stack.push(f.child);
        if (f.sibling) stack.push(f.sibling);
      }
      if (ccs && !cloudCodeService) cloudCodeService = ccs;
      if (store && store !== reduxStore) {
        reduxStore = store;
        unsubStore?.();
        let lastSig = '';
        unsubStore = store.subscribe(() => {
          if (qDisposed) return;
          const q = store.getState()?.modelQuotaApi?.queries?.all?.fulfilledTimeStamp || 0;
          const sig = String(q);
          if (sig !== lastSig) { lastSig = sig; renderQuota(); }
        });
      }
      return { store, cloudCodeService: ccs, userStatus };
    }

    function readBucket(bucket) {
      if (!bucket) return null;
      let frac = null;
      if (bucket.remaining?.case === 'remainingFraction' && Number.isFinite(bucket.remaining.value)) {
        frac = bucket.remaining.value;
      } else if (typeof bucket.remainingFraction === 'number' && Number.isFinite(bucket.remainingFraction)) {
        frac = bucket.remainingFraction;
      } else if (bucket.remaining && bucket.remaining.case == null) {
        frac = 0;
      }
      const pct = Number.isFinite(frac) ? Math.round(Math.max(0, Math.min(1, frac)) * 100) : null;
      const resetSec = bucket.resetTime?.seconds != null ? Number(bucket.resetTime.seconds) : null;
      return { pct, resetSec, desc: bucket.description || '' };
    }

    function parseQuotaGroups(groups) {
      let g5h = null, gWk = null, c5h = null, cWk = null;
      if (!Array.isArray(groups) || !groups.length) return { g5h, gWk, c5h, cWk };
      for (const grp of groups) {
        const buckets = grp.buckets || [];
        const isGemini = /gemini/i.test(grp.displayName || '') || buckets.some(b => /^gemini-/i.test(b.bucketId || ''));
        const isClaude = /claude|3p|gpt/i.test(grp.displayName || '') || buckets.some(b => /^3p-/i.test(b.bucketId || ''));
        for (const b of buckets) {
          const parsed = readBucket(b);
          if (!parsed) continue;
          const is5h = b.window === '5h' || /-5h$/i.test(b.bucketId || '') || /five hour|5[- ]?h/i.test(b.displayName || '');
          const isWk = b.window === 'weekly' || /-weekly$/i.test(b.bucketId || '') || /weekly/i.test(b.displayName || '');
          if (isGemini) {
            if (is5h) g5h = parsed;
            else if (isWk) gWk = parsed;
          } else if (isClaude) {
            if (is5h) c5h = parsed;
            else if (isWk) cWk = parsed;
          }
        }
      }
      return { g5h, gWk, c5h, cWk };
    }

    async function fetchQuotaSummary(forceRefresh = false) {
      if (qDisposed) return null;
      if (fetchInFlight) return fetchInFlight;
      const now = Date.now();
      if (!forceRefresh && liveQuotaGroups && (now - liveQuotaAt) < 30000) return liveQuotaGroups;
      if (forceRefresh && (now - lastFetchAttemptAt) < 4000) return liveQuotaGroups;
      const { cloudCodeService: ccs, userStatus: fiberUs, store } = discoverReactInternals();
      if (!ccs || typeof ccs.retrieveUserQuotaSummary !== 'function') return null;
      lastFetchAttemptAt = now;
      const state = store ? store.getState() : null;
      const us = fiberUs || state?.userStatus?.userStatus || state?.userStatus || null;
      const email = typeof us?.email === 'string' ? us.email.toLowerCase() : '';
      fetchInFlight = (async () => {
        try {
          const res = await ccs.retrieveUserQuotaSummary(Boolean(forceRefresh));
          const groups = res?.response?.groups;
          if (!qDisposed && Array.isArray(groups) && groups.length) {
            liveQuotaGroups = groups;
            liveQuotaAt = Date.now();
            liveQuotaEmail = email;
            saveCachedQuota(email, parseQuotaGroups(groups));
            renderQuota();
            return groups;
          }
        } catch {}
        return null;
      })().finally(() => {
        fetchInFlight = null;
      });
      return fetchInFlight;
    }

    function extractStatus() {
      const { store, userStatus: fiberUs } = discoverReactInternals();
      const state = store ? store.getState() : null;
      const us = fiberUs || state?.userStatus?.userStatus || state?.userStatus || null;
      const email = typeof us?.email === 'string' ? us.email : '';
      const emailKey = email.toLowerCase();

      // Invalidate live snapshot if user switched account
      if (emailKey && liveQuotaEmail && emailKey !== liveQuotaEmail) {
        liveQuotaGroups = null;
        liveQuotaAt = 0;
        liveQuotaEmail = emailKey;
        fetchQuotaSummary(true);
      } else if (emailKey && !liveQuotaEmail && liveQuotaGroups) {
        liveQuotaEmail = emailKey;
      }

      // Primary source: whichever is fresher between Redux modelQuotaApi and direct cloudCodeService.retrieveUserQuotaSummary
      const queries = state?.modelQuotaApi?.queries;
      const reduxEntry = queries?.all?.data?.groups?.length
        ? queries.all
        : (queries ? Object.values(queries).find(q => q?.data?.groups?.length) : null);
      const reduxTs = reduxEntry?.fulfilledTimeStamp || 0;
      const reduxGroups = reduxEntry?.data?.groups || null;

      let chosenGroups = null;
      if (reduxGroups && (!liveQuotaGroups || reduxTs >= liveQuotaAt)) {
        chosenGroups = reduxGroups;
      } else if (liveQuotaGroups) {
        chosenGroups = liveQuotaGroups;
      }

      let { g5h, gWk, c5h, cWk } = parseQuotaGroups(chosenGroups);
      if (chosenGroups && emailKey) {
        saveCachedQuota(emailKey, { g5h, gWk, c5h, cWk });
      }

      // Cold-start instant placeholder from localStorage while retrieveUserQuotaSummary resolves
      if (!g5h && !gWk && !c5h && !cWk && emailKey) {
        const cached = loadCachedQuota(emailKey);
        if (cached) {
          g5h = cached.g5h || null;
          gWk = cached.gWk || null;
          c5h = cached.c5h || null;
          cWk = cached.cWk || null;
        }
      }

      // Secondary fallback: UserStatus single limiting window per model (fill any remaining gaps)
      if ((!g5h || !gWk || !c5h || !cWk) && us?.cascadeModelConfigData?.clientModelConfigs) {
        for (const m of us.cascadeModelConfigData.clientModelConfigs) {
          const label = String(m.label || '');
          const frac = m.quotaInfo?.remainingFraction;
          const resetSec = m.quotaInfo?.resetTime?.seconds != null ? Number(m.quotaInfo.resetTime.seconds) : null;
          const pct = Number.isFinite(frac) ? Math.round(Math.max(0, Math.min(1, frac)) * 100) : null;
          if (pct === null) continue;
          const isWeekly = resetSec != null && (resetSec - Date.now() / 1000) > 6 * 3600;
          if (/gemini|neon|carbon|hydrogen/i.test(label)) {
            if (isWeekly && !gWk) gWk = { pct, resetSec, desc: '' };
            else if (!isWeekly && !g5h) g5h = { pct, resetSec, desc: '' };
          } else if (/claude/i.test(label)) {
            if (isWeekly && !cWk) cWk = { pct, resetSec, desc: '' };
            else if (!isWeekly && !c5h) c5h = { pct, resetSec, desc: '' };
          }
        }
      }

      if (!us && !g5h && !gWk && !c5h && !cWk) return null;
      const creditEntry = us?.userTier?.availableCredits?.[0];
      const credits = state?.credits?.availableCredits != null
        ? Number(state.credits.availableCredits)
        : (creditEntry?.creditAmount != null ? Number(creditEntry.creditAmount) : null);

      return {
        email,
        name: typeof us?.name === 'string' ? us.name : '',
        plan: us?.userTier?.name || us?.planStatus?.planInfo?.planName || '',
        quota: {
          gemini5hPct: g5h?.pct ?? null,
          gemini5hResetSec: g5h?.resetSec ?? null,
          geminiWeeklyPct: gWk?.pct ?? null,
          geminiWeeklyResetSec: gWk?.resetSec ?? null,
          claude5hPct: c5h?.pct ?? null,
          claude5hResetSec: c5h?.resetSec ?? null,
          claudeWeeklyPct: cWk?.pct ?? null,
          claudeWeeklyResetSec: cWk?.resetSec ?? null,
          // Backward-compatible summary fields
          geminiPct: g5h?.pct ?? gWk?.pct ?? null,
          claudePct: c5h?.pct ?? cWk?.pct ?? null,
          credits: Number.isFinite(credits) ? credits : null,
          updatedAt: Math.max(liveQuotaAt, reduxTs) || Date.now()
        }
      };
    }

    function fmtReset(sec) {
      if (!Number.isFinite(sec) || sec <= 0) return '尚無重置時間';
      return new Date(sec * 1000).toLocaleString('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
    }

    function paintGroup(btn, titlePrefix, p5h, r5h, pWk, rWk, headerLine = '') {
      const v5h = btn.querySelector('.v-5h');
      const vWk = btn.querySelector('.v-wk');
      const applyVal = (el, val) => {
        el.textContent = val == null ? '—' : `${val}%`;
        el.className = el.className.replace(/\b(low|crit)\b/g, '').trim();
        if (val != null && val <= 15) el.classList.add('crit');
        else if (val != null && val <= 30) el.classList.add('low');
      };
      applyVal(v5h, p5h);
      applyVal(vWk, pWk);
      btn.querySelector('.m-5h i').style.width = `${p5h ?? 0}%`;
      btn.querySelector('.m-wk i').style.width = `${pWk ?? 0}%`;
      const lines = [];
      if (headerLine) lines.push(headerLine);
      lines.push(`${titlePrefix} 5 小時剩餘：${p5h == null ? '—' : p5h + '%'}（重置：${fmtReset(r5h)}）`);
      lines.push(`${titlePrefix} 每週剩餘：${pWk == null ? '—' : pWk + '%'}（重置：${fmtReset(rWk)}）`);
      lines.push('左鍵開啟原生設定 · 右鍵立即重整額度');
      btn.title = lines.join('\n');
    }

    function renderQuota() {
      if (qDisposed) return;
      const info = extractStatus();
      const q = info?.quota;
      const gBtn = qShadow.getElementById('q-gemini');
      const cBtn = qShadow.getElementById('q-claude');
      const hdr = info?.plan || info?.email ? `${info?.plan || 'Antigravity'} · ${info?.email || ''}` : '';
      paintGroup(gBtn, 'Gemini', q?.gemini5hPct, q?.gemini5hResetSec, q?.geminiWeeklyPct, q?.geminiWeeklyResetSec, hdr);
      paintGroup(cBtn, 'Claude', q?.claude5hPct, q?.claude5hResetSec, q?.claudeWeeklyPct, q?.claudeWeeklyResetSec);
      cBtn.hidden = (q?.claude5hPct == null && q?.claudeWeeklyPct == null && (q?.gemini5hPct != null || q?.geminiWeeklyPct != null));
      if (typeof positionComposerWidgets === 'function') positionComposerWidgets();
      if (hostReady && q) {
        const vals = [q.gemini5hPct, q.geminiWeeklyPct, q.claude5hPct, q.claudeWeeklyPct].filter(v => Number.isFinite(v));
        mascot.setTelemetry?.({ minQuotaPct: vals.length ? Math.min(...vals) : null });
      }
    }

    const openSettings = () => {
      document.querySelector('[data-testid="settings-button"]')?.click();
    };
    const manualRefresh = e => {
      e.preventDefault();
      e.currentTarget.style.opacity = '0.55';
      fetchQuotaSummary(true).finally(() => {
        if (!qDisposed) {
          qShadow.getElementById('q-gemini').style.opacity = '';
          qShadow.getElementById('q-claude').style.opacity = '';
        }
      });
    };
    qShadow.getElementById('q-gemini').onclick = openSettings;
    qShadow.getElementById('q-claude').onclick = openSettings;
    qShadow.getElementById('q-gemini').oncontextmenu = manualRefresh;
    qShadow.getElementById('q-claude').oncontextmenu = manualRefresh;

    const timer = setInterval(() => {
      renderQuota();
      if (!document.hidden && (!liveQuotaGroups || Date.now() - liveQuotaAt > 180000)) {
        fetchQuotaSummary(Boolean(liveQuotaGroups));
      }
    }, 15000);
    const onFocusQ = () => {
      renderQuota();
      if (!liveQuotaGroups) fetchQuotaSummary(false);
      else if (Date.now() - liveQuotaAt > 60000) fetchQuotaSummary(true);
    };
    window.addEventListener('focus', onFocusQ);
    renderQuota();
    fetchQuotaSummary(false);
    const bootRetry1 = setTimeout(() => { renderQuota(); if (!liveQuotaGroups) fetchQuotaSummary(false); }, 1800);
    const bootRetry2 = setTimeout(() => { renderQuota(); if (!liveQuotaGroups) fetchQuotaSummary(false); }, 4500);

    window.__agUsageShortcuts = {
      readLimits: () => extractStatus(),
      async refreshLimits(force = true) {
        await fetchQuotaSummary(force);
        return extractStatus();
      },
      notifyTurnActivity() {
        if (qDisposed) return;
        clearTimeout(turnRefreshTimer);
        turnRefreshTimer = setTimeout(() => {
          turnRefreshTimer = null;
          if (!qDisposed && Date.now() - liveQuotaAt > 25000) {
            fetchQuotaSummary(true);
          }
        }, 6000);
      },
      dispose() {
        qDisposed = true;
        unsubStore?.();
        clearInterval(timer);
        clearTimeout(bootRetry1);
        clearTimeout(bootRetry2);
        clearTimeout(turnRefreshTimer);
        window.removeEventListener('focus', onFocusQ);
        qHost.remove();
        delete window.__agUsageShortcuts;
      }
    };
  }
  installUsageShortcuts();

  const root = document.documentElement;
  const compatibility = window.__agGlassWin10Compat === true;
  const storageKey = 'ag-glass-preferences-v1';
  const defaultColors = { base: '#0c1322', left: '#26b6d4', right: '#8b5cf6' };

  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(storageKey) || '{}'); } catch {}

  const num = (v, lo, hi, fb) => Number.isFinite(Number(v)) ? Math.max(lo, Math.min(hi, Number(v))) : fb;
  const prefs = {
    mode: 'zerog',
    opacity: 86,
    keepForeground: true,
    backgroundOpacity: 48,
    backgroundBlur: true,
    imageShade: 28,
    surfaceStrength: 46,
    zeroGScene: zeroGScenes[0]?.id || 'obsidian-core',
    zeroGMotion: true,
    zeroGOpacity: 92,
    droneCount: 16,
    mouseGravity: true,
    auroraScene: auroraScenes[0]?.id || 'polar-cyan',
    auroraMotion: true,
    auroraOpacity: 92,
    rainDensity: 64,
    sakuraScene: sakuraScenes[0]?.id || 'meguro-night',
    sakuraMotion: true,
    sakuraOpacity: 94,
    sakuraPetals: 46,
    sakuraWind: true,
    mascotEnabled: true,
    mascotChase: true,
    mascotSize: 54,
    autoUpdate: false,
    ...saved
  };
  if (!['zerog', 'aurora', 'sakura', 'color', 'image', 'clear', 'original'].includes(prefs.mode)) prefs.mode = 'zerog';
  if (!zeroGScenes.some(s => s.id === prefs.zeroGScene)) prefs.zeroGScene = zeroGScenes[0]?.id || 'obsidian-core';
  if (!auroraScenes.some(s => s.id === prefs.auroraScene)) prefs.auroraScene = auroraScenes[0]?.id || 'polar-cyan';
  if (!sakuraScenes.some(s => s.id === prefs.sakuraScene)) prefs.sakuraScene = sakuraScenes[0]?.id || 'meguro-night';
  prefs.opacity = num(prefs.opacity, 55, 100, 86);
  prefs.backgroundOpacity = num(prefs.backgroundOpacity, 0, 100, 48);
  prefs.zeroGOpacity = num(prefs.zeroGOpacity, 0, 100, 92);
  prefs.auroraOpacity = num(prefs.auroraOpacity, 0, 100, 92);
  prefs.sakuraOpacity = num(prefs.sakuraOpacity, 20, 100, 94);
  prefs.droneCount = Math.round(num(prefs.droneCount, 6, 36, 16));
  prefs.rainDensity = Math.round(num(prefs.rainDensity, 0, 120, 64));
  prefs.sakuraPetals = Math.round(num(prefs.sakuraPetals, 12, 100, 46));
  prefs.mascotSize = Math.round(num(prefs.mascotSize, 40, 80, 54));
  prefs.imageShade = num(prefs.imageShade, 0, 65, 28);
  prefs.surfaceStrength = num(prefs.surfaceStrength, 0, 100, 46);
  prefs.keepForeground = prefs.keepForeground !== false;
  prefs.backgroundBlur = prefs.backgroundBlur === true;
  prefs.zeroGMotion = prefs.zeroGMotion !== false;
  prefs.auroraMotion = prefs.auroraMotion !== false;
  prefs.sakuraMotion = prefs.sakuraMotion !== false;
  prefs.mouseGravity = prefs.mouseGravity !== false;
  prefs.sakuraWind = prefs.sakuraWind !== false;
  prefs.mascotEnabled = prefs.mascotEnabled !== false;
  prefs.mascotChase = prefs.mascotChase !== false;
  prefs.autoUpdate = prefs.autoUpdate === true;
  prefs.colors = { ...defaultColors, ...saved?.colors };
  for (const k of Object.keys(defaultColors)) {
    if (!/^#[0-9a-f]{6}$/i.test(prefs.colors[k])) prefs.colors[k] = defaultColors[k];
  }

  let imageURL = '';
  let imageName = '';
  let disposed = false;
  let nativeSignature = '';
  let nativeFailed = false;
  let tokenUsage = null;
  let scanFrame = 0;

  const style = document.createElement('style');
  style.id = 'ag-glass-style';
  document.head.append(style);

  const background = document.createElement('div');
  background.id = 'ag-glass-background';
  background.setAttribute('aria-hidden', 'true');
  document.body.prepend(background);

  const zeroG = createZeroG(background, zeroGScenes);
  const aurora = createAurora(background, auroraScenes);
  const sakura = createSakura(background, sakuraScenes);
  const mascot = createMascot(document.body);

  // On-demand PBR asset streaming (CDP Blob URLs in Antigravity, or local relative paths in Preview-Studio.html)
  const assetURLs = new Map();
  const pendingAssets = new Set();
  const craftsAtlasFile = 'zerog-crafts-atlas.png';
  const monolithsAtlasFile = 'zerog-monoliths-atlas.png';
  const mascotLocoFile = 'mascot-locomotion-atlas.png';
  const mascotReactFile = 'mascot-reactions-atlas.png';
  const mascotModeFile = 'mascot-modes-atlas.png';

  function applyAssetToEngines(file, url) {
    if (!url) return;
    if (file === craftsAtlasFile) zeroG.setCraftsAtlas(url);
    if (file === monolithsAtlasFile) zeroG.setMonolithsAtlas(url);
    if (file === mascotLocoFile) mascot.setLocomotionAtlas(url);
    if (file === mascotReactFile) mascot.setReactionsAtlas(url);
    if (file === mascotModeFile) mascot.setModesAtlas(url);
    for (const s of zeroGScenes) {
      if (s.file === file) {
        zeroG.setBackdrop(url, s.id);
        const preview = shadow.querySelector(`#zerog-gallery .scene-card[data-scene="${s.id}"] .scene-preview`);
        if (preview) {
          preview.style.backgroundImage = `url(${JSON.stringify(url)})`;
          preview.style.backgroundSize = 'cover';
          preview.style.backgroundPosition = 'center';
        }
      }
    }
    for (const s of auroraScenes) {
      if (s.backdropFile === file) {
        aurora.setBackdrop(url, s.id);
        const preview = shadow.querySelector(`#aurora-gallery .scene-card[data-scene="${s.id}"] .scene-preview`);
        if (preview) {
          preview.style.backgroundImage = `url(${JSON.stringify(url)})`;
          preview.style.backgroundSize = 'cover';
          preview.style.backgroundPosition = 'center';
        }
      }
    }
    for (const s of sakuraScenes) {
      if (s.file === file) {
        sakura.setBackdrop(url, s.id);
        const preview = shadow.querySelector(`#sakura-gallery .scene-card[data-scene="${s.id}"] .scene-preview`);
        if (preview) {
          preview.style.backgroundImage = `url(${JSON.stringify(url)})`;
          preview.style.backgroundSize = 'cover';
          preview.style.backgroundPosition = 'center';
        }
      }
    }
  }

  function requestAsset(file) {
    if (!file || disposed) return;
    if (assetURLs.has(file)) {
      applyAssetToEngines(file, assetURLs.get(file));
      return;
    }
    if (pendingAssets.has(file)) return;
    if (typeof window.__agGlassLoadAsset === 'function') {
      pendingAssets.add(file);
      window.__agGlassLoadAsset(file);
    } else if (window.__agGlassLocalAssetBase) {
      const url = `${window.__agGlassLocalAssetBase}${file}`;
      assetURLs.set(file, url);
      applyAssetToEngines(file, url);
    }
  }

  function receiveAsset(file, url) {
    pendingAssets.delete(file);
    if (disposed || !url) return;
    assetURLs.set(file, url);
    applyAssetToEngines(file, url);
  }

  function ensureModeAssets() {
    if (prefs.mode === 'zerog') {
      const cur = zeroGScenes.find(s => s.id === prefs.zeroGScene) || zeroGScenes[0];
      requestAsset(cur?.file);
      requestAsset(craftsAtlasFile);
      requestAsset(monolithsAtlasFile);
      for (const s of zeroGScenes) {
        if (s.file && s.file !== cur?.file) requestAsset(s.file);
      }
    } else if (prefs.mode === 'aurora') {
      const cur = auroraScenes.find(s => s.id === prefs.auroraScene) || auroraScenes[0];
      requestAsset(cur?.backdropFile);
      for (const s of auroraScenes) {
        if (s.backdropFile && s.backdropFile !== cur?.backdropFile) requestAsset(s.backdropFile);
      }
    } else if (prefs.mode === 'sakura') {
      const cur = sakuraScenes.find(s => s.id === prefs.sakuraScene) || sakuraScenes[0];
      requestAsset(cur?.file);
      for (const s of sakuraScenes) {
        if (s.file && s.file !== cur?.file) requestAsset(s.file);
      }
    }
    if (prefs.mascotEnabled && prefs.mode !== 'original') {
      requestAsset(mascotLocoFile);
      requestAsset(mascotReactFile);
      requestAsset(mascotModeFile);
    }
  }

  // Adaptive non-destructive layout glassifier so Antigravity's outer opaque wrappers
  // reveal the live Zero-G / Aurora / DWM glass without breaking popovers or code blocks.
  const taggedNodes = new Set();
  function clearSurfaceTags() {
    for (const el of taggedNodes) {
      el.removeAttribute('data-ag-glass-layer');
    }
    taggedNodes.clear();
  }

  function isOpaqueBackground(bg) {
    if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') return false;
    const m = /rgba?\(\s*(\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\s*\)/.exec(bg);
    if (!m) return false;
    const alpha = m[4] === undefined ? 1 : Number(m[4]);
    return alpha >= 0.85;
  }

  function scanSurfaces() {
    scanFrame = 0;
    if (disposed || prefs.mode === 'original') {
      clearSurfaceTags();
      return;
    }
    const vw = window.innerWidth || 1200;
    const vh = window.innerHeight || 800;
    const candidates = document.querySelectorAll('body > div, #root, #app, main, aside, nav, header, section, [data-ag-role]');
    for (const el of candidates) {
      if (el.id === 'ag-glass-background' || el.id === 'ag-glass-switcher') continue;
      if (el.closest('[role="dialog"], [role="menu"], [role="listbox"], pre')) continue;
      const roleHint = el.getAttribute('data-ag-role');
      if (roleHint) {
        el.setAttribute('data-ag-glass-layer', roleHint);
        taggedNodes.add(el);
        continue;
      }
      const rect = el.getBoundingClientRect();
      if (rect.width < 160 || rect.height < 80) continue;
      const cs = getComputedStyle(el);
      if (!isOpaqueBackground(cs.backgroundColor)) continue;

      let layer = '';
      if (rect.width >= vw * 0.9 && rect.height >= vh * 0.88) {
        layer = 'root';
      } else if (rect.height <= 68 && rect.top <= 12 && rect.width >= vw * 0.5) {
        layer = 'topbar';
      } else if (rect.left <= 24 && rect.width <= Math.min(400, vw * 0.36) && rect.height >= vh * 0.55) {
        layer = 'sidebar';
      } else if (rect.width >= vw * 0.45 && rect.height >= vh * 0.55) {
        layer = 'main';
      }
      if (layer) {
        el.setAttribute('data-ag-glass-layer', layer);
        taggedNodes.add(el);
      }
    }
  }

  // Interactive Thinking Effort slider docked cleanly next to the native model selector in the composer footer.
  function installEffortSlider() {
    const eHost = document.createElement('div');
    eHost.id = 'ag-effort-slider';
    const eShadow = eHost.attachShadow({ mode: 'open' });
    eShadow.innerHTML = `<style>
      :host {
        position: fixed; z-index: 25;
        -webkit-app-region: no-drag;
        color: var(--ag-primary, #f4f7fc);
        font: 11px/1 "Segoe UI", "Microsoft JhengHei", sans-serif;
        display: flex; align-items: center;
        user-select: none;
        --eff-color: #38bdf8;
        --eff-pct: 100%;
      }
      :host([hidden]) { display: none !important; }
      .wrap {
        display: inline-flex; align-items: center; gap: 8px;
        height: 24px; padding: 0 9px 0 8px;
        border-radius: 999px;
        border: 1px solid color-mix(in srgb, var(--eff-color) 36%, var(--ag-stroke, rgba(220,238,255,0.16)));
        background: color-mix(in srgb, var(--ag-float, #121a2a) 62%, transparent);
        box-shadow: inset 0 1px 0 var(--ag-gleam, rgba(255,255,255,0.12)), 0 2px 10px rgba(0,0,0,0.14);
        transition: border-color 180ms ease, background-color 160ms ease, opacity 140ms ease;
      }
      .wrap:hover, .wrap.dragging {
        border-color: color-mix(in srgb, var(--eff-color) 72%, transparent);
        background: color-mix(in srgb, var(--ag-float, #121a2a) 80%, transparent);
      }
      .wrap.disabled { opacity: 0.45; pointer-events: none; }
      .track-box {
        position: relative;
        width: 82px; height: 22px;
        display: flex; align-items: center;
        cursor: pointer; touch-action: none; outline: none;
      }
      :host([data-compact='tight']) .track-box { width: 62px; }
      .track-box:focus-visible .thumb {
        box-shadow: 0 0 0 3px color-mix(in srgb, var(--eff-color) 42%, transparent), 0 0 12px var(--eff-color);
      }
      .rail {
        position: relative; width: 100%; height: 4px;
        border-radius: 999px;
        background: color-mix(in srgb, var(--ag-primary, #f4f7fc) 18%, transparent);
        overflow: visible;
      }
      .fill {
        position: absolute; left: 0; top: 0; bottom: 0;
        width: var(--eff-pct);
        border-radius: 999px;
        background: linear-gradient(90deg, var(--fam-start, #38bdf8), var(--fam-end, var(--eff-color)));
        box-shadow: 0 0 9px color-mix(in srgb, var(--eff-color) 60%, transparent);
        transition: width 130ms cubic-bezier(0.22, 1, 0.36, 1), background 200ms ease;
      }
      .wrap.xhigh .fill {
        box-shadow: 0 0 12px color-mix(in srgb, var(--fam-end, #e879f9) 85%, transparent), 0 0 4px #ffffffaa;
      }
      .wrap.dragging .fill { transition: none; }
      .ticks {
        position: absolute; inset: 0; pointer-events: none;
      }
      .tick {
        position: absolute; top: 50%;
        width: 4px; height: 4px; border-radius: 50%;
        transform: translate(-50%, -50%);
        background: color-mix(in srgb, var(--ag-primary, #f4f7fc) 42%, transparent);
        transition: background-color 140ms ease, transform 140ms ease;
      }
      .tick.passed { background: rgba(255,255,255,0.88); }
      .thumb {
        position: absolute; top: 50%; left: var(--eff-pct);
        width: 12px; height: 12px; border-radius: 50%;
        transform: translate(-50%, -50%);
        background: radial-gradient(circle at 35% 32%, #ffffff, var(--eff-color) 62%, color-mix(in srgb, var(--eff-color) 70%, #09101d));
        border: 1.5px solid rgba(255,255,255,0.9);
        box-shadow: 0 0 10px color-mix(in srgb, var(--eff-color) 75%, transparent), 0 1px 4px rgba(0,0,0,0.38);
        transition: left 130ms cubic-bezier(0.22, 1, 0.36, 1), transform 110ms ease, box-shadow 180ms ease;
      }
      .wrap.xhigh .thumb {
        box-shadow: 0 0 14px var(--fam-end, #e879f9), 0 0 5px #fff;
        animation: ag-xhigh-pulse 1.4s ease-in-out infinite;
      }
      @keyframes ag-xhigh-pulse {
        0%, 100% { filter: brightness(1); }
        50% { filter: brightness(1.28); }
      }
      .spark-layer {
        position: absolute; inset: 0; pointer-events: none; overflow: visible;
      }
      .spark {
        position: absolute; top: 50%;
        width: 3.5px; height: 3.5px; border-radius: 50%;
        background: var(--fam-spark, #fef08a);
        box-shadow: 0 0 6px var(--fam-end, #e879f9);
        pointer-events: none;
        animation: ag-spark-fly 650ms ease-out forwards;
      }
      @keyframes ag-spark-fly {
        0% { opacity: 0.95; transform: translate(-50%, -50%) scale(1.1); }
        100% { opacity: 0; transform: translate(calc(-50% - var(--sx, 14px)), calc(-50% + var(--sy, -10px))) scale(0.15); }
      }
      .wrap.dragging .thumb {
        transition: transform 90ms ease;
        transform: translate(-50%, -50%) scale(1.24);
      }
      .wrap:hover .thumb { transform: translate(-50%, -50%) scale(1.14); }
      .lbl {
        min-width: 34px; text-align: center;
        font-weight: 600; font-size: 10.5px; letter-spacing: 0.2px;
        color: var(--eff-color);
        font-variant-numeric: tabular-nums;
        text-shadow: 0 0 10px color-mix(in srgb, var(--eff-color) 35%, transparent);
        transition: color 180ms ease;
      }
      :host([data-compact='tight']) .lbl { min-width: 28px; font-size: 10px; }
    </style>
    <div class="wrap" id="wrap">
      <div class="track-box" id="track" role="slider" tabindex="0" aria-label="思考程度" aria-valuemin="0" aria-valuemax="3" aria-valuenow="0">
        <div class="rail">
          <div class="fill"></div>
          <div class="ticks" id="ticks"></div>
          <div class="spark-layer" id="sparks"></div>
          <div class="thumb"></div>
        </div>
      </div>
      <span class="lbl" id="lbl">—</span>
    </div>`;
    document.body.append(eHost);
    eHost.hidden = true;

    const wrap = eShadow.getElementById('wrap');
    const track = eShadow.getElementById('track');
    const ticks = eShadow.getElementById('ticks');
    const sparks = eShadow.getElementById('sparks');
    const lbl = eShadow.getElementById('lbl');

    const LEVEL_ORDER = ['minimal', 'low', 'medium', 'high', 'xhigh', 'max'];
    const SHORT_LABEL = { minimal: 'Min', low: 'Low', medium: 'Med', high: 'High', xhigh: 'XHigh', max: 'Max' };
    const ZH_LABEL = { minimal: '極低', low: '低', medium: '中', high: '高', xhigh: '極高', max: '最高' };
    const LEVEL_COLOR = {
      minimal: '#7dd3fc',
      low: '#38bdf8',
      medium: '#34d399',
      high: '#fbbf24',
      xhigh: '#e879f9',
      max: '#fb7185'
    };
    const FAMILY_RAMPS = {
      neon: { start: '#0284c7', end: '#38bdf8', spark: '#bae6fd' },
      carbon: { start: '#64748b', end: '#e2e8f0', spark: '#ffffff' },
      helium: { start: '#818cf8', end: '#e879f9', spark: '#fae8ff' },
      hydrogen: { start: '#d97706', end: '#fbbf24', spark: '#fef08a' },
      claude: { start: '#ea580c', end: '#fb923c', spark: '#fed7aa' },
      orchestrator: { start: '#0ea5e9', end: '#c084fc', spark: '#e0f2fe' },
      default: { start: '#38bdf8', end: '#c084fc', spark: '#fef08a' }
    };

    function detectFamily(label = '') {
      const s = String(label).toLowerCase();
      if (/orchestrator/.test(s)) return 'orchestrator';
      if (/neon/.test(s)) return 'neon';
      if (/hydrogen/.test(s)) return 'hydrogen';
      if (/carbon/.test(s)) return 'carbon';
      if (/helium/.test(s)) return 'helium';
      if (/claude|opus|sonnet/.test(s)) return 'claude';
      return 'default';
    }

    function emitSparks(pct, count = 4) {
      if (!sparks) return;
      for (let i = 0; i < count; i++) {
        const sp = document.createElement('i');
        sp.className = 'spark';
        sp.style.left = `${pct}%`;
        sp.style.setProperty('--sx', `${Math.round(8 + Math.random() * 20)}px`);
        sp.style.setProperty('--sy', `${Math.round((Math.random() - 0.5) * 20)}px`);
        sparks.append(sp);
        setTimeout(() => sp.remove(), 680);
      }
    }

    let currentFamily = 'default';
    let lastSparkAt = 0;
    let lastMoodSig = '';

    let eDisposed = false;
    let dragging = false;
    let activeTrigger = null;
    let activeCtx = null;
    let activeLevels = [];
    let currentIndex = -1;
    let previewIndex = -1;
    let cachedSpanWidths = new WeakMap();
    let enhancedTrigger = null;
    let lastPosSig = '';
    let lastTickCount = -1;

    function clearEnhanced(except = null) {
      if (enhancedTrigger && enhancedTrigger !== except) {
        enhancedTrigger.removeAttribute('data-ag-effort-enhanced');
        enhancedTrigger = null;
      }
      if (!except) {
        for (const el of document.querySelectorAll('button[data-testid="model-selector-trigger"][data-ag-effort-enhanced="1"]')) {
          el.removeAttribute('data-ag-effort-enhanced');
        }
      }
    }

    function readContext(trigger) {
      if (!trigger) return null;
      const fKey = Object.keys(trigger).find(k => k.startsWith('__reactFiber$'));
      if (!fKey) return null;
      let cur = trigger[fKey];
      for (let i = 0; i < 24 && cur; i++) {
        const v = cur.memoizedProps?.value;
        if (v && typeof v === 'object' && v.effortIndex instanceof Map && typeof v.setSelectedModel === 'function') {
          return v;
        }
        cur = cur.return;
      }
      return null;
    }

    function resolveEffort(ctx) {
      if (!ctx || ctx.hideThinkingEffort) return null;
      const sel = ctx.selectedModel;
      if (!sel) return null;
      for (const [fam, levelMap] of ctx.effortIndex.entries()) {
        if (!(levelMap instanceof Map) || levelMap.size < 2) continue;
        let foundKey = null;
        for (const [ek, opt] of levelMap.entries()) {
          if (opt === sel || (sel.modelId && opt?.modelId === sel.modelId) || (sel.value != null && opt?.value === sel.value)) {
            foundKey = ek;
            break;
          }
        }
        if (foundKey !== null) {
          const orderedKeys = [...levelMap.keys()].sort((a, b) => {
            const ia = LEVEL_ORDER.indexOf(String(a).toLowerCase());
            const ib = LEVEL_ORDER.indexOf(String(b).toLowerCase());
            return (ia === -1 ? 99 : ia) - (ib === -1 ? 99 : ib);
          });
          const levels = orderedKeys.map((k, index) => {
            const lk = String(k).toLowerCase();
            const opt = levelMap.get(k);
            return {
              key: lk,
              index,
              short: SHORT_LABEL[lk] || k,
              zh: ZH_LABEL[lk] || k,
              color: LEVEL_COLOR[lk] || '#7dd3fc',
              option: opt,
              disabled: Boolean(opt?.disabled)
            };
          });
          const idx = Math.max(0, orderedKeys.indexOf(foundKey));
          return { fam, levels, index: idx };
        }
      }
      return null;
    }

    function paintVisual(idx, pctOverride = null) {
      if (!activeLevels.length) return;
      const clamped = Math.max(0, Math.min(activeLevels.length - 1, idx));
      const lv = activeLevels[clamped];
      const maxIdx = Math.max(1, activeLevels.length - 1);
      const pct = pctOverride != null ? Math.max(0, Math.min(100, pctOverride)) : (clamped / maxIdx) * 100;
      const ramp = FAMILY_RAMPS[currentFamily] || FAMILY_RAMPS.default;
      const effColor = lv.key === 'xhigh' ? ramp.end : (lv.key === 'low' ? '#38bdf8' : (LEVEL_COLOR[lv.key] || ramp.end));
      eHost.style.setProperty('--fam-start', ramp.start);
      eHost.style.setProperty('--fam-end', ramp.end);
      eHost.style.setProperty('--fam-spark', ramp.spark);
      eHost.style.setProperty('--eff-color', effColor);
      eHost.style.setProperty('--eff-pct', `${pct}%`);
      wrap.classList.toggle('xhigh', lv.key === 'xhigh' || lv.key === 'max');
      lbl.textContent = lv.short;
      track.setAttribute('aria-valuemax', String(maxIdx));
      track.setAttribute('aria-valuenow', String(clamped));
      track.setAttribute('aria-valuetext', `${lv.zh}（${lv.short}）`);
      wrap.title = `思考程度：${lv.zh}（${lv.short}）\n${lv.option?.label || ''}\n拖曳拉桿、點刻度、滾輪或按 ←/→ 直接切換`;
      if (lastTickCount !== activeLevels.length) {
        lastTickCount = activeLevels.length;
        ticks.replaceChildren();
        for (let i = 0; i < activeLevels.length; i++) {
          const dot = document.createElement('i');
          dot.className = 'tick';
          dot.style.left = `${(i / maxIdx) * 100}%`;
          ticks.append(dot);
        }
      }
      const dots = ticks.children;
      for (let i = 0; i < dots.length; i++) {
        dots[i].classList.toggle('passed', i <= clamped);
      }
    }

    function commitIndex(nextIdx) {
      if (!activeCtx || !activeLevels.length) return;
      const clamped = Math.max(0, Math.min(activeLevels.length - 1, nextIdx));
      const target = activeLevels[clamped];
      if (!target || target.disabled) return;
      if (clamped !== currentIndex) {
        currentIndex = clamped;
        try {
          activeCtx.setSelectedModel(target.option);
        } catch {}
        if (target.key === 'xhigh' || target.key === 'max') {
          emitSparks(100, 7);
        }
        mascot?.setMood?.({ family: currentFamily, effort: target.key, announce: true });
      }
      paintVisual(clamped);
    }

    function pointerToFraction(clientX) {
      const r = track.getBoundingClientRect();
      if (r.width <= 0) return 0;
      return Math.max(0, Math.min(1, (clientX - r.left) / r.width));
    }

    track.addEventListener('pointerdown', e => {
      if (e.button !== 0 || !activeLevels.length || activeTrigger?.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      dragging = true;
      wrap.classList.add('dragging');
      track.setPointerCapture?.(e.pointerId);
      const frac = pointerToFraction(e.clientX);
      const maxIdx = Math.max(1, activeLevels.length - 1);
      const snapped = Math.round(frac * maxIdx);
      previewIndex = snapped;
      paintVisual(snapped, frac * 100);
      commitIndex(snapped);
    });

    track.addEventListener('pointermove', e => {
      if (!dragging || !activeLevels.length) return;
      const frac = pointerToFraction(e.clientX);
      const maxIdx = Math.max(1, activeLevels.length - 1);
      const snapped = Math.round(frac * maxIdx);
      paintVisual(snapped, frac * 100);
      if (snapped !== previewIndex) {
        previewIndex = snapped;
        commitIndex(snapped);
      }
    });

    const endDrag = e => {
      if (!dragging) return;
      dragging = false;
      wrap.classList.remove('dragging');
      const frac = e.clientX != null ? pointerToFraction(e.clientX) : (currentIndex / Math.max(1, activeLevels.length - 1));
      const maxIdx = Math.max(1, activeLevels.length - 1);
      const snapped = Math.round(frac * maxIdx);
      previewIndex = snapped;
      commitIndex(snapped);
      paintVisual(currentIndex);
      if (e.pointerId != null) track.releasePointerCapture?.(e.pointerId);
    };
    track.addEventListener('pointerup', endDrag);
    track.addEventListener('pointercancel', endDrag);

    track.addEventListener('keydown', e => {
      if (!activeLevels.length || activeTrigger?.disabled) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') { e.preventDefault(); commitIndex(currentIndex + 1); }
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') { e.preventDefault(); commitIndex(currentIndex - 1); }
      else if (e.key === 'Home') { e.preventDefault(); commitIndex(0); }
      else if (e.key === 'End') { e.preventDefault(); commitIndex(activeLevels.length - 1); }
    });

    wrap.addEventListener('wheel', e => {
      if (!activeLevels.length || activeTrigger?.disabled) return;
      e.preventDefault();
      const dir = e.deltaY < 0 || e.deltaX > 0 ? 1 : -1;
      commitIndex(currentIndex + dir);
    }, { passive: false });

    function findEffortSpan(trigger) {
      const lblEl = trigger.querySelector('[data-testid="model-selector-trigger-label"]');
      const spans = lblEl ? lblEl.querySelectorAll(':scope > span') : [];
      for (const s of spans) {
        if (/low|med|high|xhigh|extra\s*high|min|max/i.test(s.textContent || '')) return s;
      }
      return null;
    }

    function sync(composer, hiddenByMode) {
      if (eDisposed) return;
      if (hiddenByMode || !composer) {
        eHost.hidden = true;
        clearEnhanced();
        lastPosSig = '';
        return;
      }
      const trigger = composer.querySelector('button[data-testid="model-selector-trigger"]');
      const footer = trigger?.closest('.agy-composer-footer');
      const rightGroup = footer?.children?.[1];
      if (!trigger || !footer || !rightGroup) {
        eHost.hidden = true;
        clearEnhanced();
        lastPosSig = '';
        return;
      }
      const ctx = readContext(trigger);
      const resolved = resolveEffort(ctx);
      const triggerLabel = trigger.getAttribute('data-model-label') || ctx?.selectedModel?.label || '';
      currentFamily = detectFamily(triggerLabel);
      const effortKey = resolved?.levels?.[resolved.index]?.key || 'medium';
      const moodSig = `${currentFamily}:${effortKey}`;
      if (hostReady && moodSig !== lastMoodSig) {
        lastMoodSig = moodSig;
        mascot?.setMood?.({ family: currentFamily, effort: effortKey, announce: false });
      }
      if (!resolved) {
        eHost.hidden = true;
        clearEnhanced();
        lastPosSig = '';
        return;
      }
      if ((effortKey === 'xhigh' || effortKey === 'max') && !eHost.hidden && Date.now() - lastSparkAt > 900) {
        lastSparkAt = Date.now();
        emitSparks(100, 2);
      }

      activeTrigger = trigger;
      activeCtx = ctx;
      activeLevels = resolved.levels;
      if (!dragging) currentIndex = resolved.index;

      const effortSpan = findEffortSpan(trigger);
      const isEnhanced = trigger.getAttribute('data-ag-effort-enhanced') === '1';
      if (effortSpan && !isEnhanced) {
        const sw = effortSpan.getBoundingClientRect().width;
        if (sw > 4) cachedSpanWidths.set(trigger, sw);
      }
      const rRight = rightGroup.getBoundingClientRect();
      let rTrig = trigger.getBoundingClientRect();
      const savedSpanW = effortSpan ? (cachedSpanWidths.get(trigger) || 56) : 0;
      const projectedGap = (rRight.left - rTrig.right) + (isEnhanced ? 0 : savedSpanW);
      const minGap = isEnhanced ? 124 : 142;

      if (projectedGap < minGap || rTrig.width < 20 || rTrig.height < 14) {
        eHost.hidden = true;
        clearEnhanced();
        lastPosSig = '';
        return;
      }

      if (effortSpan && !isEnhanced) {
        trigger.setAttribute('data-ag-effort-enhanced', '1');
        enhancedTrigger = trigger;
        rTrig = trigger.getBoundingClientRect();
      } else if (effortSpan) {
        enhancedTrigger = trigger;
      } else {
        clearEnhanced();
      }
      clearEnhanced(enhancedTrigger);

      const gap = rRight.left - rTrig.right;
      eHost.dataset.compact = gap < 168 ? 'tight' : 'normal';
      wrap.classList.toggle('disabled', Boolean(trigger.disabled));
      if (!dragging) paintVisual(currentIndex);

      const left = Math.round(rTrig.right + 6);
      const top = Math.round(rTrig.top + (rTrig.height - 24) / 2);
      const posSig = `${left},${top},${eHost.dataset.compact}`;
      if (posSig !== lastPosSig || eHost.hidden) {
        lastPosSig = posSig;
        eHost.style.left = `${left}px`;
        eHost.style.top = `${top}px`;
        eHost.hidden = false;
      }
    }

    window.__agEffortSlider = {
      sync,
      getState: () => ({
        visible: !eHost.hidden,
        levels: activeLevels.map(l => l.short),
        current: activeLevels[currentIndex]?.short || null
      }),
      dispose() {
        eDisposed = true;
        clearEnhanced();
        eHost.remove();
        delete window.__agEffortSlider;
      }
    };
  }
  installEffortSlider();

  let observedComposer = null;
  let lastDockSig = '';
  const composerRO = typeof ResizeObserver === 'function' ? new ResizeObserver(() => scheduleSurfaceScan()) : null;

  function findActiveComposer() {
    const all = [...document.querySelectorAll('.surface-composer')].filter(el => {
      const r = el.getBoundingClientRect();
      return r.width >= 200 && r.height >= 40 && r.bottom > 0 && r.top < (window.innerHeight || 900);
    });
    if (!all.length) return null;
    if (all.length === 1) return all[0];
    return all.find(el => el.contains(document.activeElement))
      || all.find(el => el.closest('[data-pane-focused="true"]'))
      || all.sort((a, b) => b.getBoundingClientRect().width - a.getBoundingClientRect().width)[0];
  }

  // Anchor Quota + Account + Telemetry + Theme dock cleanly above the active composer (never colliding with titlebar)
  // and position the draggable Thinking Effort Slider inside the composer footer next to the model selector.
  function positionComposerWidgets() {
    if (!hostReady || disposed) return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;
    const composer = findActiveComposer();
    if (composer !== observedComposer) {
      if (observedComposer) composerRO?.unobserve(observedComposer);
      observedComposer = composer;
      if (composer) composerRO?.observe(composer);
    }

    const qHost = document.getElementById('ag-usage-shortcuts');
    const panelEl = shadow?.getElementById('panel');
    const panelOpen = panelEl && !panelEl.hidden;
    host.style.zIndex = panelOpen ? '2147483000' : '26';

    if (composer) {
      const cr = composer.getBoundingClientRect();
      const snowHit = document.querySelector('[data-testid="holiday-snow-ridge-hit"]');
      let snowClearance = 0;
      if (snowHit) {
        const sr = snowHit.getBoundingClientRect();
        if (sr.height > 0 && sr.right > cr.left && sr.left < cr.right && sr.top <= cr.top + 4 && sr.bottom >= cr.top - 16) {
          snowClearance = Math.max(0, cr.top - sr.top);
        }
      }

      const w = cr.width;
      const tier = w >= 650 ? 'normal' : (w >= 500 ? 'tight' : 'mini');
      host.dataset.compact = tier;
      if (qHost) qHost.dataset.compact = tier;

      const hRect = host.getBoundingClientRect();
      const hW = hRect.width || 240;
      const qRect = qHost ? qHost.getBoundingClientRect() : { width: 0, height: 0 };
      const qW = qRect.width || 0;
      const stacked = Boolean(qHost && qW > 0 && qW + hW + 10 > w);
      const barH = 28;
      const mascotStage = (prefs.mascotEnabled && prefs.mode !== 'original')
        ? Math.max(48, Math.round(prefs.mascotSize * 0.96))
        : 0;
      // Place unified status dock cleanly BELOW the composer so the top edge belongs 100% to 哈機米娘!
      const qTop = Math.max(8, Math.min(vh - barH - 6, Math.round(cr.bottom + 8)));
      const hTop = stacked ? Math.min(vh - barH - 6, qTop + barH + 5) : qTop;
      const topGap = mascotStage > 0 ? `${Math.round(snowClearance + mascotStage + 8)}px` : '0px';
      const bottomGap = `${stacked ? 62 : 28}px`;

      const sig = `C:${Math.round(cr.left)},${Math.round(cr.right)},${qTop},${hTop},${tier},${topGap},${bottomGap},${panelOpen ? 1 : 0}`;
      if (sig !== lastDockSig) {
        lastDockSig = sig;
        if (prefs.mode !== 'original') {
          root.style.setProperty('--ag-composer-dock-gap', topGap);
          root.style.setProperty('--ag-composer-bottom-gap', bottomGap);
        }
        host.style.top = `${hTop}px`;
        host.style.bottom = 'auto';
        host.style.left = 'auto';
        host.style.right = `${Math.max(8, Math.round(vw - cr.right))}px`;
        if (qHost) {
          qHost.style.top = `${qTop}px`;
          qHost.style.bottom = 'auto';
          qHost.style.left = `${Math.max(8, Math.round(cr.left))}px`;
          qHost.style.right = 'auto';
          qHost.style.opacity = '1';
          qHost.style.pointerEvents = 'auto';
        }
        if (panelEl) {
          const rightAnchor = Math.max(12, Math.min(Math.round(vw - cr.right), vw - 448));
          const anchorTop = Math.round(cr.top - snowClearance - 8);
          const spaceAbove = anchorTop - 16;
          const spaceBelow = vh - (hTop + barH) - 16;
          panelEl.style.right = `${rightAnchor}px`;
          if (spaceAbove >= 340 || spaceAbove >= spaceBelow) {
            panelEl.dataset.openDir = 'up';
            panelEl.style.top = 'auto';
            panelEl.style.bottom = `${Math.max(12, Math.round(vh - cr.top + 10))}px`;
            panelEl.style.maxHeight = `${Math.min(820, Math.max(240, Math.round(cr.top - 26)))}px`;
          } else {
            panelEl.dataset.openDir = 'down';
            panelEl.style.bottom = 'auto';
            panelEl.style.top = `${Math.round(hTop + barH + 10)}px`;
            panelEl.style.maxHeight = `${Math.min(820, Math.max(240, Math.round(spaceBelow - 6)))}px`;
          }
        }
      }
      window.__agEffortSlider?.sync(composer, prefs.mode === 'original');
      mascot.setStage(prefs.mascotEnabled && prefs.mode !== 'original' ? cr : null, snowClearance);
      return;
    }

    // Fallback when no composer is visible (e.g. Settings page): park neatly at bottom-right.
    host.dataset.compact = vw < 700 ? 'mini' : 'normal';
    const hW = host.getBoundingClientRect().width || 240;
    const fSig = `F:${vw},${vh},${Math.round(hW)},${panelOpen ? 1 : 0}`;
    if (fSig !== lastDockSig) {
      lastDockSig = fSig;
      host.style.top = 'auto';
      host.style.left = 'auto';
      host.style.bottom = '16px';
      host.style.right = '20px';
      if (qHost) {
        qHost.dataset.compact = vw < 1040 ? 'mini' : (vw < 1200 ? 'tight' : 'normal');
        if (vw < 780) {
          qHost.style.opacity = '0';
          qHost.style.pointerEvents = 'none';
        } else {
          qHost.style.top = 'auto';
          qHost.style.left = 'auto';
          qHost.style.bottom = '16px';
          qHost.style.right = `${Math.round(20 + hW + 8)}px`;
          qHost.style.opacity = '1';
          qHost.style.pointerEvents = 'auto';
        }
      }
      if (panelEl) {
        panelEl.dataset.openDir = 'up';
        panelEl.style.right = '20px';
        panelEl.style.top = 'auto';
        panelEl.style.bottom = '54px';
        panelEl.style.maxHeight = `${Math.min(820, Math.max(240, vh - 72))}px`;
      }
    }
    window.__agEffortSlider?.sync(null, true);
    mascot.setStage(null, 0);
  }

  function scheduleSurfaceScan() {
    if (scanFrame || disposed) return;
    scanFrame = requestAnimationFrame(() => {
      scanSurfaces();
      positionComposerWidgets();
    });
  }

  const domObserver = new MutationObserver(scheduleSurfaceScan);
  domObserver.observe(document.body, { childList: true, subtree: true });

  // IndexedDB image store
  const dbName = 'antigravity-glass-images-v1';
  function openDb() {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(dbName, 1);
      req.onupgradeneeded = () => req.result.createObjectStore('files');
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }
  async function loadStoredImage() {
    try {
      const db = await openDb();
      const rec = await new Promise((resolve, reject) => {
        const tx = db.transaction('files', 'readonly');
        const req = tx.objectStore('files').get('backdrop');
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => reject(req.error);
      });
      db.close();
      if (rec?.blob) {
        if (imageURL) URL.revokeObjectURL(imageURL);
        imageURL = URL.createObjectURL(rec.blob);
        imageName = rec.name || '已保存的背景圖片';
        if (prefs.mode === 'image') apply();
        renderUi();
      }
    } catch {}
  }
  async function saveStoredImage(file) {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction('files', 'readwrite');
      tx.objectStore('files').put({ blob: file, name: file.name }, 'backdrop');
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  }

  // Build Shadow DOM toolbar + Studio Panel
  const host = document.createElement('div');
  host.id = 'ag-glass-switcher';
  host.style.cssText = 'position:fixed;bottom:16px;right:20px;z-index:26;-webkit-app-region:no-drag;';
  const shadow = host.attachShadow({ mode: 'open' });
  shadow.innerHTML = `<style>${panelCss}</style>
    <div id="ag-toolbar">
      <button id="telemetry-pill" class="pill-btn" title="Antigravity 即時 Token 與快取命中率（點擊打開工作室）">
        <span id="pill-tokens">⚡ 0</span>
        <span class="sep">·</span>
        <span id="pill-cache" class="cache-tag">❄️ —</span>
      </button>
      <button id="toggle" class="pill-btn" aria-expanded="false" aria-haspopup="dialog" aria-controls="panel">
        <span id="toggle-orb" aria-hidden="true"></span>佈景<i id="ota-dot" class="ota-dot" hidden></i>
      </button>
    </div>
    <section id="panel" hidden role="dialog" aria-modal="false" aria-labelledby="panel-title">
      <header class="panel-header">
        <div>
          <div class="eyebrow">ANTIGRAVITY GLASS STUDIO <span id="ver-tag" style="opacity:.72;letter-spacing:.6px"></span></div>
          <h1 id="panel-title">反重力佈景工作室</h1>
          <p class="subtitle" id="active-name">零重力晶核、極光微雨與原生磨砂玻璃。</p>
        </div>
        <button id="close" aria-label="關閉工作室"><span class="close-mark" aria-hidden="true"></span></button>
      </header>
      <div class="panel-body">
        <div id="ota-banner" class="ota-banner" hidden>
          <div class="ota-banner-top">
            <strong id="ota-title">發現新版本</strong>
            <button id="ota-apply" class="ota-apply-btn">立即更新</button>
          </div>
          <p id="ota-notes"></p>
        </div>
        <div class="choices" role="group" aria-label="背景模式">
          <button class="choice" data-mode="zerog"><span class="swatch" id="swatch-zerog"></span>反重力</button>
          <button class="choice" data-mode="aurora"><span class="swatch" id="swatch-aurora"></span>極光雨</button>
          <button class="choice" data-mode="sakura"><span class="swatch" id="swatch-sakura"></span>櫻花雨</button>
          <button class="choice" data-mode="color"><span class="swatch" id="swatch-color"></span>配色</button>
          <button class="choice" data-mode="image"><span class="swatch" id="swatch-image"></span>圖片</button>
          <button class="choice" data-mode="clear"><span class="swatch" id="swatch-clear"></span>清透</button>
        </div>

        <div id="zerog-control" class="card-box">
          <div class="section-heading"><strong>反重力場域</strong><span>四座 3D 奇點空間</span></div>
          <div id="zerog-gallery" class="scene-grid"></div>
          <p class="note" id="zerog-desc"></p>

          <label class="range-label" for="drone-count">PBR 失重艦隊數量<output id="drone-count-value"></output></label>
          <input id="drone-count" type="range" min="6" max="36" step="1">
          <div class="segmented" style="margin-top:8px">
            <button data-drones="10">靜謐 · 10</button>
            <button data-drones="16">巡航 · 16</button>
            <button data-drones="30">星群 · 30</button>
          </div>

          <div class="telemetry-box">
            <div class="telemetry-top">
              <strong id="telemetry-total">本輪累計：0 tokens</strong>
              <span id="telemetry-cache">快取命中：—</span>
            </div>
            <div class="cache-bar"><i id="cache-bar-fill"></i></div>
            <div class="model-chips">
              <span id="chip-neon">⚡ Neon 0</span>
              <span id="chip-hydrogen">☀️ Hyd 0</span>
              <span id="chip-flash">🍃 Flash 0</span>
              <span id="chip-other">🔮 其他 0</span>
            </div>
          </div>

          <div class="section-heading"><strong>手動投射與重力玩具</strong><span>不消耗真實額度</span></div>
          <div class="launch-grid">
            <button class="launch-btn" data-tier="neon"><span>⚡ Neon 晶核</span><span>6 顆</span></button>
            <button class="launch-btn" data-tier="hydrogen"><span>☀️ Hydrogen</span><span>6 顆</span></button>
            <button class="launch-btn" data-tier="flash"><span>🍃 Flash 光梭</span><span>6 顆</span></button>
            <button class="launch-btn" data-toy="cache"><span>❄️ Cache 護盾</span><span>脈衝</span></button>
            <button class="launch-btn" data-toy="pulse"><span>🌊 引力波衝擊</span><span>擴散</span></button>
            <button class="launch-btn" data-toy="flip"><span>🔄 重力翻轉</span><span>3.6s</span></button>
          </div>

          <label style="margin-top:12px"><span>滑鼠引力場（輕推星塵與晶柱）</span><input id="mouse-gravity" type="checkbox"></label>
          <label style="margin-top:8px"><span>動態模擬（失重巡航與搶晶核）</span><input id="zerog-motion" type="checkbox"></label>
          <label class="range-label" for="zerog-opacity">反重力場域濃度<output id="zerog-opacity-value"></output></label>
          <input id="zerog-opacity" type="range" min="20" max="100" step="1">
        </div>

        <div id="aurora-control" class="card-box" hidden>
          <div class="section-heading"><strong>極光夜空</strong><span>對話輸出時會泛起神經光浪</span></div>
          <div id="aurora-gallery" class="scene-grid"></div>
          <p class="note" id="aurora-desc"></p>
          <label class="range-label" for="rain-density">玻璃雨滴密度<output id="rain-density-value"></output></label>
          <input id="rain-density" type="range" min="0" max="120" step="2">
          <button class="action" id="aurora-pulse-btn" style="margin-top:10px">✨ 觸發一次極光神經波</button>
          <label style="margin-top:10px"><span>動態模擬（極光與滑落雨滴）</span><input id="aurora-motion" type="checkbox"></label>
          <label class="range-label" for="aurora-opacity">極光夜色濃度<output id="aurora-opacity-value"></output></label>
          <input id="aurora-opacity" type="range" min="20" max="100" step="1">
        </div>

        <div id="sakura-control" class="card-box" hidden>
          <div class="section-heading"><strong>東京櫻花雨</strong><span>粉白櫻花海 · 燒 Token 下櫻吹雪</span></div>
          <div id="sakura-gallery" class="scene-grid three-col"></div>
          <p class="note" id="sakura-desc"></p>
          <label class="range-label" for="sakura-petals">常駐飄落花瓣<output id="sakura-petals-value"></output></label>
          <input id="sakura-petals" type="range" min="12" max="100" step="2">
          <div class="section-heading"><strong>手動吹起櫻吹雪</strong><span>不消耗真實額度</span></div>
          <div class="launch-grid">
            <button class="launch-btn" data-sakura="neon"><span>🌸 Neon 櫻吹雪</span><span>42 瓣</span></button>
            <button class="launch-btn" data-sakura="hydrogen"><span>☀️ 暖金落櫻</span><span>38 瓣</span></button>
            <button class="launch-btn" data-sakura="flash"><span>❄️ 白雪櫻風</span><span>40 瓣</span></button>
            <button class="launch-btn" data-sakura="wind"><span>🍃 東京春風</span><span>席捲</span></button>
          </div>
          <label style="margin-top:12px"><span>滑鼠微風（游標帶起花瓣旋轉）</span><input id="sakura-wind" type="checkbox"></label>
          <label style="margin-top:8px"><span>動態模擬（3D 翻飛花瓣與櫻吹雪）</span><input id="sakura-motion" type="checkbox"></label>
          <label class="range-label" for="sakura-opacity">櫻花樹海濃度<output id="sakura-opacity-value"></output></label>
          <input id="sakura-opacity" type="range" min="20" max="100" step="1">
        </div>

        <div id="color-control" hidden>
          <div class="section-heading"><strong>精選玻璃配色</strong><span>點選縮圖立即套用</span></div>
          <div id="gallery"></div>
          <details id="palette-details">
            <summary>微調這組配色</summary>
            <div class="palette">
              <label>底色<input id="color-base" type="color"></label>
              <label>左側光暈<input id="color-left" type="color"></label>
              <label>右側光暈<input id="color-right" type="color"></label>
            </div>
            <button class="action" id="reset-colors" style="margin-top:10px">重設為反重力極光</button>
          </details>
        </div>

        <div id="image-control" class="card-box" hidden>
          <p id="image-name" class="note" style="margin:0 0 10px">選一張喜歡的照片，保存在本機 IndexedDB。</p>
          <button class="action" id="choose-image">選擇背景圖片…</button>
          <input id="image-file" type="file" accept="image/png,image/jpeg,image/webp,image/avif" hidden>
          <label class="range-label" for="image-shade">圖片暗化遮罩<output id="image-shade-value"></output></label>
          <input id="image-shade" type="range" min="0" max="65">
        </div>

        <div class="control" id="mascot-control">
          <div class="section-heading" style="margin-top:0"><strong>哈機米娘</strong><span>對話框上奔跑 · 指令成敗即時反應</span></div>
          <label><span>開啟 Q 版哈機米娘</span><input id="mascot-enabled" type="checkbox"></label>
          <label style="margin-top:8px"><span>自動追櫻花與 Token</span><input id="mascot-chase" type="checkbox"></label>
          <label class="range-label" for="mascot-size">角色大小<output id="mascot-size-value"></output></label>
          <input id="mascot-size" type="range" min="40" max="80" step="2">
          <div class="launch-grid" style="margin-top:10px">
            <button class="launch-btn mascot-btn" data-mascot="celebrate"><span>🎉 開心跳躍</span></button>
            <button class="launch-btn mascot-btn" data-mascot="trip"><span>💥 跌倒暈眩</span></button>
            <button class="launch-btn mascot-btn" data-mascot="sakura"><span>🌸 丟櫻花</span></button>
            <button class="launch-btn mascot-btn" data-mascot="token"><span>⚡ 丟 Token</span></button>
          </div>
        </div>

        <div class="control">
          <label class="range-label" style="margin-top:0" for="surface-strength">閱讀舒適度（面板厚薄）<output id="surface-strength-value"></output></label>
          <input id="surface-strength" type="range" min="0" max="100">
          <div class="segmented" style="margin-top:8px">
            <button data-strength="22">通透</button>
            <button data-strength="48">平衡</button>
            <button data-strength="82">專注</button>
          </div>
        </div>

        <div class="control">
          <label><span>保持前景清晰（背景原生透明）</span><input id="keep-foreground" type="checkbox"></label>
          <label id="blur-row" style="margin-top:8px"><span>Windows 11 原生 Acrylic 磨砂</span><input id="background-blur" type="checkbox"></label>
          <label class="range-label" id="opacity-label" for="opacity-range"><span id="opacity-caption">背景濃度</span><output id="opacity-value"></output></label>
          <input id="opacity-range" type="range" min="0" max="100">
          <p class="note" id="compat-note"></p>
        </div>

        <div class="control" id="ota-control">
          <div class="ota-row">
            <span id="ota-status-text">版本檢查待命</span>
            <button id="ota-check" class="ota-check-btn">檢查更新</button>
          </div>
          <label style="margin-top:8px"><span>背景自動套用更新（SHA-256 驗證）</span><input id="ota-auto" type="checkbox"></label>
        </div>
      </div>

      <footer class="panel-footer">
        <div class="footer-actions">
          <button id="original">還原原始外觀</button>
          <button id="done">完成</button>
        </div>
        <div id="status" role="status"></div>
      </footer>
    </section>`;
  document.body.append(host);
  hostReady = true;

  const $ = id => shadow.getElementById(id);
  const fmtCompact = n => n >= 1e6 ? `${(n / 1e6).toFixed(2)}M` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n || 0));

  function savePrefs() {
    try { localStorage.setItem(storageKey, JSON.stringify(prefs)); } catch {}
  }

  function setStatus(msg) {
    $('status').textContent = msg || '';
  }

  function syncNative() {
    if (!window.__agGlassNative) return;
    let payload;
    if (prefs.mode === 'original') {
      payload = { mode: 'restore', opacity: 100, blur: false };
    } else if (prefs.keepForeground && !compatibility) {
      const bgOp = prefs.mode === 'zerog' ? prefs.zeroGOpacity
        : prefs.mode === 'aurora' ? prefs.auroraOpacity
          : prefs.mode === 'sakura' ? prefs.sakuraOpacity
            : prefs.backgroundOpacity;
      payload = { mode: 'background', opacity: bgOp, blur: prefs.backgroundBlur && (prefs.mode === 'clear' || bgOp < 95) };
    } else if (!prefs.keepForeground) {
      payload = { mode: 'set', opacity: prefs.opacity, blur: false };
    } else {
      payload = { mode: 'restore', opacity: 100, blur: false };
    }
    const sig = JSON.stringify(payload);
    if (sig === nativeSignature && !nativeFailed) return;
    nativeSignature = sig;
    window.__agGlassNative(sig);
  }

  let hasAppliedOnce = false;
  function apply() {
    if (disposed) return;
    savePrefs();
    if (prefs.mode === 'original') {
      root.removeAttribute('data-ag-glass');
      style.textContent = '';
      background.style.cssText = '';
      zeroG.setActive(false, false);
      aurora.setActive(false, false);
      sakura.setActive(false, false);
      mascot.setConfig({ enabled: false, mode: 'original' });
      mascot.setStage(null, 0);
      clearSurfaceTags();
      syncNative();
      renderUi();
      return;
    }

    const app = appearanceFor(prefs, imageURL);
    root.setAttribute('data-ag-glass', prefs.mode);
    const vars = Object.entries(app.variables).map(([k, v]) => `${k}:${v};`).join('');
    style.textContent = `html[data-ag-glass]{${vars}}\n${css}`;

    const bgOpacity = prefs.mode === 'zerog'
      ? prefs.zeroGOpacity / 100
      : prefs.mode === 'aurora'
        ? prefs.auroraOpacity / 100
        : prefs.mode === 'sakura'
          ? prefs.sakuraOpacity / 100
          : prefs.mode === 'clear'
            ? (compatibility ? 0.85 : prefs.backgroundOpacity / 100)
            : (prefs.keepForeground && !compatibility ? prefs.backgroundOpacity / 100 : 1);

    background.style.background = app.background;
    background.style.opacity = String(Math.max(0, Math.min(1, bgOpacity)));

    zeroG.setScene(prefs.zeroGScene);
    zeroG.setDroneCount(prefs.droneCount);
    zeroG.setMouseGravity(prefs.mouseGravity);
    zeroG.setActive(prefs.mode === 'zerog', prefs.zeroGMotion);

    aurora.setScene(prefs.auroraScene);
    aurora.setRainDensity(prefs.rainDensity);
    aurora.setActive(prefs.mode === 'aurora', prefs.auroraMotion);

    sakura.setScene(prefs.sakuraScene);
    sakura.setPetalCount(prefs.sakuraPetals);
    sakura.setMouseWind(prefs.sakuraWind);
    sakura.setActive(prefs.mode === 'sakura', prefs.sakuraMotion);

    mascot.setConfig({
      enabled: prefs.mascotEnabled && prefs.mode !== 'original',
      chase: prefs.mascotChase,
      size: prefs.mascotSize,
      mode: prefs.mode,
      announceMode: hasAppliedOnce
    });
    hasAppliedOnce = true;

    ensureModeAssets();
    lastDockSig = '';
    scheduleSurfaceScan();
    syncNative();
    renderUi();
  }

  function renderTelemetry() {
    const t = tokenUsage || { totalTokens: 0, totalFreshTokens: 0, totalInput: 0, overallCacheRatio: 0, byModel: { neon: 0, hydrogen: 0, flash: 0, other: 0 }, lastModel: '' };
    const ratio = Number.isFinite(t.overallCacheRatio) ? Math.max(0, Math.min(1, t.overallCacheRatio)) : 0;
    const pct = t.totalInput > 0 ? Math.round(ratio * 100) : null;
    $('pill-tokens').textContent = `⚡ ${fmtCompact(t.totalTokens)}`;
    $('pill-cache').textContent = pct === null ? '❄️ 待命' : `❄️ ${pct}%`;
    const freshNote = t.totalFreshTokens > 0 ? `（新增 ${fmtCompact(t.totalFreshTokens)}）` : '';
    $('telemetry-total').textContent = `本輪：${fmtCompact(t.totalTokens)}${freshNote}`;
    $('telemetry-cache').textContent = pct === null ? '快取命中：等待對話事件' : `快取命中：${pct}%`;
    $('cache-bar-fill').style.width = `${pct ?? 0}%`;
    $('chip-neon').textContent = `⚡ Neon ${fmtCompact(t.byModel?.neon || 0)}`;
    $('chip-hydrogen').textContent = `☀️ Hyd ${fmtCompact(t.byModel?.hydrogen || 0)}`;
    $('chip-flash').textContent = `🍃 Flash ${fmtCompact(t.byModel?.flash || 0)}`;
    $('chip-other').textContent = `🔮 其他 ${fmtCompact(t.byModel?.other || 0)}`;
  }

  function renderUi() {
    for (const btn of shadow.querySelectorAll('.choice')) {
      btn.setAttribute('aria-pressed', String(btn.dataset.mode === prefs.mode));
    }
    const modeNames = {
      zerog: '反重力星環 · 3D PBR 艦隊與能量晶核',
      aurora: '極光微雨觀測窗 · 絲滑極光與折射雨滴',
      sakura: '東京櫻花雨 · 粉白櫻花海與 Token 櫻吹雪',
      color: '精選玻璃配色 · 自動明暗對比計算',
      image: imageName ? `自訂圖片 · ${imageName}` : '自訂本機背景圖片',
      clear: '純淨清透玻璃 · 原生桌面透視',
      original: '已還原 Antigravity 原始外觀'
    };
    $('active-name').textContent = modeNames[prefs.mode] || '';

    $('zerog-control').hidden = prefs.mode !== 'zerog';
    $('aurora-control').hidden = prefs.mode !== 'aurora';
    $('sakura-control').hidden = prefs.mode !== 'sakura';
    $('color-control').hidden = prefs.mode !== 'color';
    $('image-control').hidden = prefs.mode !== 'image';

    const curZG = zeroGScenes.find(s => s.id === prefs.zeroGScene) || zeroGScenes[0];
    $('zerog-desc').textContent = curZG?.description || '';
    for (const b of shadow.querySelectorAll('#zerog-gallery .scene-card')) {
      b.setAttribute('aria-pressed', String(b.dataset.scene === prefs.zeroGScene));
    }
    $('drone-count').value = String(prefs.droneCount);
    $('drone-count-value').textContent = `${prefs.droneCount} 架`;
    for (const b of shadow.querySelectorAll('[data-drones]')) {
      b.setAttribute('aria-pressed', String(Number(b.dataset.drones) === prefs.droneCount));
    }
    $('mouse-gravity').checked = prefs.mouseGravity;
    $('zerog-motion').checked = prefs.zeroGMotion;
    $('zerog-opacity').value = String(prefs.zeroGOpacity);
    $('zerog-opacity-value').textContent = `${prefs.zeroGOpacity}%`;

    const curAU = auroraScenes.find(s => s.id === prefs.auroraScene) || auroraScenes[0];
    $('aurora-desc').textContent = curAU?.description || '';
    for (const b of shadow.querySelectorAll('#aurora-gallery .scene-card')) {
      b.setAttribute('aria-pressed', String(b.dataset.scene === prefs.auroraScene));
    }
    $('rain-density').value = String(prefs.rainDensity);
    $('rain-density-value').textContent = `${prefs.rainDensity} 滴`;
    $('aurora-motion').checked = prefs.auroraMotion;
    $('aurora-opacity').value = String(prefs.auroraOpacity);
    $('aurora-opacity-value').textContent = `${prefs.auroraOpacity}%`;

    const curSK = sakuraScenes.find(s => s.id === prefs.sakuraScene) || sakuraScenes[0];
    $('sakura-desc').textContent = curSK?.description || '';
    for (const b of shadow.querySelectorAll('#sakura-gallery .scene-card')) {
      b.setAttribute('aria-pressed', String(b.dataset.scene === prefs.sakuraScene));
    }
    $('sakura-petals').value = String(prefs.sakuraPetals);
    $('sakura-petals-value').textContent = `${prefs.sakuraPetals} 瓣`;
    $('sakura-wind').checked = prefs.sakuraWind;
    $('sakura-motion').checked = prefs.sakuraMotion;
    $('sakura-opacity').value = String(prefs.sakuraOpacity);
    $('sakura-opacity-value').textContent = `${prefs.sakuraOpacity}%`;

    $('mascot-enabled').checked = prefs.mascotEnabled;
    $('mascot-chase').checked = prefs.mascotChase;
    $('mascot-size').value = String(prefs.mascotSize);
    $('mascot-size-value').textContent = `${prefs.mascotSize} px`;
    $('ota-auto').checked = prefs.autoUpdate;
    $('ver-tag').textContent = window.__agGlassVersion ? `· v${window.__agGlassVersion}` : '';

    $('color-base').value = prefs.colors.base;
    $('color-left').value = prefs.colors.left;
    $('color-right').value = prefs.colors.right;
    for (const b of shadow.querySelectorAll('.preset')) {
      const p = presets.find(x => x.id === b.dataset.preset);
      const match = p && p.colors.base === prefs.colors.base && p.colors.left === prefs.colors.left && p.colors.right === prefs.colors.right;
      b.setAttribute('aria-pressed', String(!!match));
    }

    $('image-name').textContent = imageName || '選一張喜歡的照片，保存在本機 IndexedDB。';
    $('image-shade').value = String(prefs.imageShade);
    $('image-shade-value').textContent = `${prefs.imageShade}%`;

    $('surface-strength').value = String(prefs.surfaceStrength);
    $('surface-strength-value').textContent = `${prefs.surfaceStrength}%`;
    for (const b of shadow.querySelectorAll('[data-strength]')) {
      b.setAttribute('aria-pressed', String(Math.abs(Number(b.dataset.strength) - prefs.surfaceStrength) <= 4));
    }

    $('keep-foreground').checked = prefs.keepForeground;
    $('background-blur').checked = prefs.backgroundBlur;
    $('blur-row').hidden = !prefs.keepForeground || compatibility;
    if (prefs.keepForeground) {
      $('opacity-caption').textContent = '玻璃透視背景濃度';
      $('opacity-range').min = '0';
      $('opacity-range').max = '100';
      $('opacity-range').value = String(prefs.backgroundOpacity);
      $('opacity-value').textContent = `${prefs.backgroundOpacity}%`;
    } else {
      $('opacity-caption').textContent = '整窗透明度';
      $('opacity-range').min = '55';
      $('opacity-range').max = '100';
      $('opacity-range').value = String(prefs.opacity);
      $('opacity-value').textContent = `${prefs.opacity}%`;
    }
    $('compat-note').textContent = compatibility
      ? '偵測到非 Windows 11 22621+，使用視窗內模擬玻璃模式。'
      : window.__agGlassNative
        ? '已連線本機 Windows 11 原生 DWM 磨砂引擎。'
        : '預覽模式（連線 Antigravity 桌面時會自動啟用 Windows 11 原生 Acrylic）。';

    renderTelemetry();
  }

  // Populate galleries
  for (const s of zeroGScenes) {
    const btn = document.createElement('button');
    btn.className = 'scene-card';
    btn.dataset.scene = s.id;
    btn.innerHTML = `<span class="scene-preview" style="background:${s.preview}"></span><strong>${s.name}</strong>`;
    btn.onclick = () => { prefs.zeroGScene = s.id; prefs.mode = 'zerog'; apply(); };
    $('zerog-gallery').append(btn);
  }
  for (const s of auroraScenes) {
    const btn = document.createElement('button');
    btn.className = 'scene-card';
    btn.dataset.scene = s.id;
    btn.innerHTML = `<span class="scene-preview" style="background:${s.preview}"></span><strong>${s.name}</strong>`;
    btn.onclick = () => { prefs.auroraScene = s.id; prefs.mode = 'aurora'; apply(); };
    $('aurora-gallery').append(btn);
  }
  for (const s of sakuraScenes) {
    const btn = document.createElement('button');
    btn.className = 'scene-card';
    btn.dataset.scene = s.id;
    btn.innerHTML = `<span class="scene-preview" style="background:${s.preview}"></span><strong>${s.name}</strong>`;
    btn.onclick = () => { prefs.sakuraScene = s.id; prefs.mode = 'sakura'; apply(); };
    $('sakura-gallery').append(btn);
  }
  for (const p of presets) {
    const app = appearanceFor({ mode: 'color', colors: p.colors, surfaceStrength: 50 });
    const btn = document.createElement('button');
    btn.className = 'preset';
    btn.dataset.preset = p.id;
    btn.style.cssText = `--preview-main:${app.variables['--ag-main']};--preview-sidebar:${app.variables['--ag-sidebar']};--preview-stroke:${app.variables['--ag-stroke']};--preview-text:${app.variables['--ag-primary']};--preview-composer:${app.variables['--ag-composer']}`;
    btn.innerHTML = `<span class="preset-preview" style="background:${app.background}"><span class="mini-app"><span class="mini-sidebar"></span><span class="mini-content"></span></span></span><span class="preset-copy"><strong>${p.name}</strong><small>${p.family}</small></span>`;
    btn.onclick = () => { prefs.mode = 'color'; prefs.colors = { ...p.colors }; apply(); };
    $('gallery').append(btn);
  }

  // Event bindings
  const setOpen = open => {
    $('panel').hidden = !open;
    $('toggle').setAttribute('aria-expanded', String(open));
    lastDockSig = '';
    positionComposerWidgets();
    if (open) {
      // Preload scene thumbnails when studio panel opens
      for (const s of zeroGScenes) requestAsset(s.file);
      for (const s of auroraScenes) requestAsset(s.backdropFile);
      for (const s of sakuraScenes) requestAsset(s.file);
    }
  };
  $('toggle').onclick = () => setOpen($('panel').hidden);
  $('telemetry-pill').onclick = () => { setOpen(true); };
  $('close').onclick = () => setOpen(false);
  $('done').onclick = () => setOpen(false);
  $('original').onclick = () => { prefs.mode = 'original'; apply(); setStatus('已還原原始外觀；隨時可點上方「佈景」重開。'); };

  for (const btn of shadow.querySelectorAll('.choice')) {
    btn.onclick = () => { prefs.mode = btn.dataset.mode; apply(); };
  }
  $('drone-count').oninput = e => { prefs.droneCount = Number(e.target.value); apply(); };
  for (const btn of shadow.querySelectorAll('[data-drones]')) {
    btn.onclick = () => { prefs.droneCount = Number(btn.dataset.drones); apply(); };
  }
  $('mouse-gravity').onchange = e => { prefs.mouseGravity = e.target.checked; apply(); };
  $('zerog-motion').onchange = e => { prefs.zeroGMotion = e.target.checked; apply(); };
  $('zerog-opacity').oninput = e => { prefs.zeroGOpacity = Number(e.target.value); apply(); };

  for (const btn of shadow.querySelectorAll('.launch-btn')) {
    btn.onclick = () => {
      if (btn.dataset.mascot) {
        if (prefs.mode === 'original') { prefs.mode = 'sakura'; }
        if (!prefs.mascotEnabled) { prefs.mascotEnabled = true; apply(); }
        if (btn.dataset.mascot === 'celebrate') mascot.celebrate(true, true);
        else if (btn.dataset.mascot === 'trip') mascot.trip();
        else if (btn.dataset.mascot === 'sakura') mascot.dropSakura();
        else if (btn.dataset.mascot === 'token') mascot.dropToken(['neon', 'hydrogen', 'flash'][Math.floor(Math.random() * 3)]);
        setOpen(false);
        return;
      }
      if (btn.dataset.sakura) {
        if (prefs.mode !== 'sakura') { prefs.mode = 'sakura'; apply(); }
        if (!prefs.sakuraMotion) { setStatus('請先開啟「動態模擬」才能吹起櫻吹雪。'); return; }
        sakura.triggerStorm(btn.dataset.sakura, 42);
        setOpen(false);
        return;
      }
      if (prefs.mode !== 'zerog') { prefs.mode = 'zerog'; apply(); }
      if (!prefs.zeroGMotion) { setStatus('請先開啟「動態模擬」才能投射晶核。'); return; }
      if (btn.dataset.tier) {
        zeroG.feedTokens(btn.dataset.tier, 6);
        setOpen(false);
      } else if (btn.dataset.toy === 'cache') {
        zeroG.triggerCacheShield(0.92);
        setOpen(false);
      } else if (btn.dataset.toy === 'pulse') {
        zeroG.triggerGravityPulse();
        setOpen(false);
      } else if (btn.dataset.toy === 'flip') {
        zeroG.triggerGravityFlip();
        setOpen(false);
      }
    };
  }

  $('rain-density').oninput = e => { prefs.rainDensity = Number(e.target.value); apply(); };
  $('aurora-motion').onchange = e => { prefs.auroraMotion = e.target.checked; apply(); };
  $('aurora-opacity').oninput = e => { prefs.auroraOpacity = Number(e.target.value); apply(); };
  $('aurora-pulse-btn').onclick = () => { aurora.pulseAurora(1.2); setOpen(false); };

  $('sakura-petals').oninput = e => { prefs.sakuraPetals = Number(e.target.value); apply(); };
  $('sakura-wind').onchange = e => { prefs.sakuraWind = e.target.checked; apply(); };
  $('sakura-motion').onchange = e => { prefs.sakuraMotion = e.target.checked; apply(); };
  $('sakura-opacity').oninput = e => { prefs.sakuraOpacity = Number(e.target.value); apply(); };

  $('mascot-enabled').onchange = e => { prefs.mascotEnabled = e.target.checked; apply(); };
  $('mascot-chase').onchange = e => { prefs.mascotChase = e.target.checked; apply(); };
  $('mascot-size').oninput = e => { prefs.mascotSize = Number(e.target.value); apply(); };

  let otaState = { status: 'idle', currentVersion: window.__agGlassVersion || '', latestVersion: '', notes: '', error: '' };
  function renderOta() {
    const s = otaState;
    const isAvail = s.status === 'available';
    const isBusy = ['downloading', 'verifying', 'applying', 'restarting'].includes(s.status);
    $('ota-dot').hidden = !isAvail;
    $('ota-banner').hidden = !(isAvail || isBusy || (s.status === 'error' && s.error));
    $('ota-apply').hidden = !isAvail;
    $('ota-apply').disabled = isBusy;
    $('ota-check').disabled = isBusy || s.status === 'checking';
    if (isAvail) {
      $('ota-title').textContent = `發現新版 v${s.latestVersion}`;
      $('ota-notes').textContent = s.requiresManualReinstall
        ? '此版含原生元件更新，請從 GitHub 下載並重跑 Install-AutoStart.cmd。'
        : (s.notes || '包含最新佈景與修正（SHA-256 驗證，保留個人設定與帳號）。');
      $('ota-apply').hidden = Boolean(s.requiresManualReinstall);
    } else if (isBusy) {
      const label = { downloading: '下載更新包中…', verifying: '驗證 SHA-256 與解壓中…', applying: '備份並套用更新…', restarting: '正在重啟套用新版…' }[s.status];
      $('ota-title').textContent = label || '更新中…';
      $('ota-notes').textContent = s.latestVersion ? `目標版本：v${s.latestVersion}` : '';
    } else if (s.status === 'error') {
      $('ota-title').textContent = '更新未完成';
      $('ota-notes').textContent = s.error || '已自動保留原版本。';
    }
    const statusMap = {
      idle: window.__agGlassOta ? `目前 v${window.__agGlassVersion || '—'}` : '預覽模式（連線桌面版後可自動檢查更新）',
      checking: '正在檢查 GitHub Releases…',
      'up-to-date': `已是最新 v${window.__agGlassVersion || s.currentVersion || '—'}`,
      available: `有新版 v${s.latestVersion} 可更新`,
      downloading: '正在下載更新包…',
      verifying: '正在驗證 SHA-256…',
      applying: '正在套用檔案…',
      restarting: '重啟套用中…',
      error: '檢查/更新失敗'
    };
    $('ota-status-text').textContent = statusMap[s.status] || `目前 v${window.__agGlassVersion || '—'}`;
  }
  $('ota-check').onclick = () => {
    if (window.__agGlassOta) window.__agGlassOta('check');
    else renderOta();
  };
  $('ota-apply').onclick = () => {
    if (window.__agGlassOta) window.__agGlassOta('apply');
  };
  $('ota-auto').onchange = e => {
    prefs.autoUpdate = e.target.checked;
    savePrefs();
    window.__agGlassOta?.(prefs.autoUpdate ? 'auto:true' : 'auto:false');
  };
  renderOta();
  window.__agGlassOta?.(prefs.autoUpdate ? 'auto:true' : 'auto:false');

  for (const [id, key] of [['color-base', 'base'], ['color-left', 'left'], ['color-right', 'right']]) {
    $(id).oninput = e => { prefs.colors[key] = e.target.value; prefs.mode = 'color'; apply(); };
  }
  $('reset-colors').onclick = () => { prefs.colors = { ...defaultColors }; prefs.mode = 'color'; apply(); };

  $('choose-image').onclick = () => $('image-file').click();
  $('image-file').onchange = async e => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 12 * 1024 * 1024) { setStatus('圖片超過 12 MB 上限。'); return; }
    if (imageURL) URL.revokeObjectURL(imageURL);
    imageURL = URL.createObjectURL(file);
    imageName = file.name;
    prefs.mode = 'image';
    await saveStoredImage(file).catch(() => {});
    apply();
    setStatus(`已套用圖片：${file.name}`);
  };
  $('image-shade').oninput = e => { prefs.imageShade = Number(e.target.value); apply(); };

  $('surface-strength').oninput = e => { prefs.surfaceStrength = Number(e.target.value); apply(); };
  for (const btn of shadow.querySelectorAll('[data-strength]')) {
    btn.onclick = () => { prefs.surfaceStrength = Number(btn.dataset.strength); apply(); };
  }
  $('keep-foreground').onchange = e => { prefs.keepForeground = e.target.checked; apply(); };
  $('background-blur').onchange = e => { prefs.backgroundBlur = e.target.checked; apply(); };
  $('opacity-range').oninput = e => {
    const v = Number(e.target.value);
    if (prefs.keepForeground) prefs.backgroundOpacity = v;
    else prefs.opacity = v;
    apply();
  };

  const onFocus = () => { if (!disposed) { lastDockSig = ''; positionComposerWidgets(); window.__agGlassNativeCheck?.('check'); } };
  const onResize = () => { if (!disposed) { lastDockSig = ''; positionComposerWidgets(); } };
  const onScroll = () => { if (!disposed) scheduleSurfaceScan(); };
  const onKeyDown = e => { if (e.key === 'Escape' && !$('panel').hidden) setOpen(false); };
  let typeHits = [];
  const onComposerInput = e => {
    if (disposed || !prefs.mascotEnabled || prefs.mode === 'original') return;
    const t = e.target;
    if (!t || !t.closest?.('.surface-composer')) return;
    const now = performance.now();
    typeHits.push(now);
    typeHits = typeHits.filter(ts => now - ts < 1600);
    if (typeHits.length >= 3) mascot.notifyTyping();
  };
  const dockSyncTimer = setInterval(() => { if (!disposed) positionComposerWidgets(); }, 400);
  window.addEventListener('focus', onFocus);
  window.addEventListener('resize', onResize, { passive: true });
  window.addEventListener('transitionend', onResize, true);
  document.addEventListener('scroll', onScroll, { capture: true, passive: true });
  document.addEventListener('input', onComposerInput, { capture: true, passive: true });
  window.addEventListener('keydown', onKeyDown);

  window.__agGlassNativeResult = (ok, message) => {
    nativeFailed = !ok;
    if (message) setStatus(message);
    else if (ok && !compatibility) setStatus('原生磨砂玻璃已就緒。');
  };
  window.__agGlassNativeRepaired = () => setStatus('偵測到視窗切換，已自動修復原生磨砂。');

  window.__agGlassPanel = {
    receiveAsset,
    receiveOtaState(next) {
      if (disposed || !next) return;
      otaState = next;
      renderOta();
    },
    receiveTokenUsage(usage) {
      if (disposed || !usage) return;
      tokenUsage = usage;
      renderTelemetry();
      if (usage.events?.length || usage.commandEvents?.length) {
        mascot.consumeTokenUsage(usage);
      }
      if (usage.events?.length) {
        zeroG.consumeTokenUsage(usage);
        sakura.consumeTokenUsage(usage);
        if (prefs.mode === 'aurora') aurora.pulseAurora(Math.min(1.4, 0.5 + usage.events.length * 0.3));
        window.__agUsageShortcuts?.notifyTurnActivity?.();
      }
    },
    getDiagnostics: () => ({
      mode: prefs.mode,
      zeroG: zeroG.getDiagnostics(),
      aurora: aurora.getDiagnostics(),
      sakura: sakura.getDiagnostics(),
      mascot: mascot.getDiagnostics(),
      effortSlider: window.__agEffortSlider?.getState?.() || null,
      taggedSurfaces: taggedNodes.size
    }),
    dispose(restore = false) {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(scanFrame);
      clearInterval(dockSyncTimer);
      composerRO?.disconnect();
      domObserver.disconnect();
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('transitionend', onResize, true);
      document.removeEventListener('scroll', onScroll, { capture: true });
      document.removeEventListener('input', onComposerInput, { capture: true });
      window.removeEventListener('keydown', onKeyDown);
      root.style.removeProperty('--ag-composer-dock-gap');
      root.style.removeProperty('--ag-composer-bottom-gap');
      zeroG.dispose();
      aurora.dispose();
      sakura.dispose();
      mascot.dispose();
      clearSurfaceTags();
      if (imageURL) URL.revokeObjectURL(imageURL);
      host.remove();
      background.remove();
      style.remove();
      window.__agEffortSlider?.dispose();
      window.__agUsageShortcuts?.dispose();
      if (restore) root.removeAttribute('data-ag-glass');
      delete window.__agGlassPanel;
      delete window.__agGlassNativeResult;
      delete window.__agGlassNativeRepaired;
    }
  };

  loadStoredImage();
  apply();
})(
  CSS_PLACEHOLDER,
  APPEARANCE_PLACEHOLDER,
  PRESETS_PLACEHOLDER,
  PANEL_CSS_PLACEHOLDER,
  ZEROG_PLACEHOLDER,
  ZEROG_SCENES_PLACEHOLDER,
  AURORA_PLACEHOLDER,
  AURORA_SCENES_PLACEHOLDER,
  SAKURA_PLACEHOLDER,
  SAKURA_SCENES_PLACEHOLDER,
  MASCOT_PLACEHOLDER
);
