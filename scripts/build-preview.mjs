import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGlassAppearance } from '../theme/glass-design.mjs';
import { glassPresets, zeroGScenes, auroraScenes, sakuraScenes } from '../theme/glass-presets.mjs';
import { createZeroGLayer } from '../theme/zerog.mjs';
import { createAuroraRainLayer } from '../theme/aurora-rain.mjs';
import { createSakuraLayer } from '../theme/sakura.mjs';
import { createMascotLayer } from '../theme/mascot.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const themeDir = join(root, 'theme');

const [css, panelCss, panel] = await Promise.all([
  readFile(join(themeDir, 'glass.css'), 'utf8'),
  readFile(join(themeDir, 'theme-panel.css'), 'utf8'),
  readFile(join(themeDir, 'theme-panel.js'), 'utf8')
]);

const injectedScript = `window.__agGlassWin10Compat=false;window.__agGlassLocalAssetBase="theme/assets/";\n` + panel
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

const html = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Antigravity Glass Studio — Interactive Preview</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; font: 14px/1.62 "Segoe UI", "Microsoft JhengHei", sans-serif; background: #070708; color: #f4f7fc; overflow: hidden; }
  .shell { display: flex; height: 100%; background: #111114; }
  .sidebar { width: 256px; border-right: 1px solid rgba(255,255,255,.1); padding: 14px 12px; display: flex; flex-direction: column; gap: 6px; background: #111114; }
  .brand { font-weight: 700; letter-spacing: .5px; font-size: 13px; padding: 6px 8px 10px; opacity: .94; display: flex; align-items: center; gap: 8px; }
  .brand-dot { width: 10px; height: 10px; border-radius: 50%; background: linear-gradient(135deg, var(--ag-float-accent, #38bdf8), var(--ag-focus, #8b5cf6)); box-shadow: 0 0 10px var(--ag-float-shine, #38bdf8); }
  .section-lbl { font-size: 10.5px; letter-spacing: 1px; opacity: .52; padding: 10px 10px 2px; text-transform: uppercase; }
  .nav-item { padding: 7px 10px; border-radius: 9px; font-size: 12.5px; opacity: .8; cursor: pointer; display: flex; align-items: center; gap: 8px; }
  .nav-item.active { background: var(--ag-selected, rgba(125,211,252,.16)); border: 1px solid var(--ag-stroke, rgba(125,211,252,.24)); opacity: 1; }
  .sidebar-foot { margin-top: auto; padding-top: 10px; border-top: 1px solid var(--ag-stroke, rgba(255,255,255,.1)); display: flex; align-items: center; justify-content: space-between; font-size: 12px; opacity: .78; padding-inline: 8px; }
  .main { flex: 1; display: flex; flex-direction: column; min-width: 0; background: #070708; }
  .topbar { height: 42px; border-bottom: 1px solid var(--ag-stroke, rgba(255,255,255,.08)); display: flex; align-items: center; padding: 0 18px; font-size: 12.5px; opacity: .88; }
  .chat { flex: 1; overflow-y: auto; padding: 26px clamp(20px, 5vw, 72px); display: flex; flex-direction: column; gap: 16px; }
  .msg { max-width: 640px; padding: 14px 18px; border-radius: 16px; border: 1px solid var(--ag-stroke, rgba(255,255,255,.12)); }
  .msg.user { align-self: flex-end; background: var(--ag-bubble, rgba(56,189,248,.16)); }
  .msg.ai { align-self: flex-start; background: var(--ag-card, rgba(20,26,38,.48)); backdrop-filter: blur(12px); }
  .msg h3 { margin: 0 0 6px; font-size: 15px; }
  .msg p { margin: 0 0 8px; font-size: 13.5px; }
  .msg p:last-child { margin-bottom: 0; }
  .msg pre { margin: 8px 0 0; padding: 10px 12px; background: var(--ag-soft, rgba(4,8,16,.48)); font: 12px/1.55 ui-monospace, Consolas, monospace; overflow-x: auto; }
  .demo-actions { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 10px; }
  .demo-actions button { padding: 6px 11px; border-radius: 8px; border: 1px solid var(--ag-stroke, rgba(255,255,255,.18)); background: var(--ag-hover, rgba(255,255,255,.07)); color: inherit; cursor: pointer; font-size: 12px; }
  .demo-actions button:hover { background: var(--ag-selected, rgba(125,211,252,.2)); }
  .composer-wrap { padding: 12px clamp(20px, 5vw, 72px) 20px; }
  .composer { border-radius: 16px; border: 1px solid var(--ag-stroke, rgba(255,255,255,.16)); padding: 12px 16px; display: flex; flex-direction: column; gap: 10px; background: var(--ag-composer, rgba(18,24,36,.6)); backdrop-filter: blur(16px); }
  .composer span.hint { opacity: .7; font-size: 13px; }
  .agy-composer-footer { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
  .composer-left { display: flex; align-items: center; gap: 6px; min-width: 0; flex: 1; }
  .composer-right { display: flex; align-items: center; gap: 6px; flex-shrink: 0; font-size: 12px; opacity: .75; }
  .model-pill { padding: 4px 10px; border-radius: 999px; font-size: 11.5px; border: 1px solid var(--ag-stroke, rgba(255,255,255,.16)); background: var(--ag-selected, rgba(125,211,252,.14)); font-weight: 600; color: inherit; cursor: pointer; display: inline-flex; align-items: center; gap: 4px; height: 28px; }
  .opacity-70 { opacity: .7; }
</style>
</head>
<body>
  <div class="shell agy-shell" data-ag-role="root">
    <aside class="sidebar bg-sidebar" role="navigation" data-ag-role="sidebar">
      <div class="brand"><span class="brand-dot"></span>Antigravity Desktop</div>
      <div class="section-lbl">Workspaces</div>
      <div class="nav-item active">✦ antigravity-glass-studio</div>
      <div class="nav-item">⚡ zero-g-orbital-engine</div>
      <div class="nav-item">🌧️ aurora-rain-optics</div>
      <div class="section-lbl">Recent Chats</div>
      <div class="nav-item">Build 3D PBR Zero-G theme</div>
      <div class="nav-item">Optical raindrop refraction</div>
      <div class="nav-item">DPAPI account switcher</div>
      <div class="sidebar-foot"><span>⚙ Settings</span><span>Google AI Pro</span></div>
    </aside>
    <div class="main" data-ag-role="main">
      <header class="topbar" data-ag-role="topbar"></header>
      <div class="chat">
        <div class="msg user" data-ag-role="card">Build a frosted-glass theme studio for Antigravity — 3D PBR Zero-G sanctuary, real refracted aurora rain, live token crystals, and quota HUD!</div>
        <div class="msg ai" data-ag-role="card">
          <h3>Antigravity Glass Studio is live</h3>
          <p>Behind the frosted glass: 3D PBR biomech crafts patrol the zero-gravity sanctuary and race to capture rising <strong>Token Energy Crystals</strong> read live from local <code>transcript.jsonl</code> — Neon cyan ⚡, Hydrogen gold ☀️, Flash emerald 🍃 — with an ice-blue <strong>Cache Aegis</strong> shield whenever prompt cache reuse exceeds 50%.</p>
          <pre><code>Streamed asset: zerog-obsidian.jpg OK
Streamed asset: zerog-crafts-atlas.png OK
Streamed asset: zerog-monoliths-atlas.png OK
Antigravity Glass Studio mounted (Windows 11 DWM Acrylic)</code></pre>
          <div class="demo-actions">
            <button id="sim-neon">⚡ Spawn Neon (+160k, 96% cache)</button>
            <button id="sim-hyd">☀️ Spawn Hydrogen (+80k)</button>
            <button id="sim-flash">🍃 Spawn Flash (+80k)</button>
          </div>
        </div>
      </div>
      <div class="composer-wrap">
        <div data-testid="agent-input-box">
          <div class="composer surface-composer" data-ag-role="composer">
            <span class="hint">Ask anything, or open 佈景 below the composer to switch worlds…</span>
            <div class="agy-composer-footer">
              <div class="composer-left">
                <button class="model-pill" data-testid="model-selector-trigger" type="button">
                  <span data-testid="model-selector-trigger-label">Gemini 4 Neon<span class="opacity-70"> Extra High</span></span>
                </button>
              </div>
              <div class="composer-right"><span>Turbo</span></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
  <script>
${injectedScript}
  </script>
  <script>
    (function wireDemo() {
      // Keep demo 5h + Weekly Quota pills populated in standalone preview
      function paintDemoQuota() {
        const qHost = document.getElementById('ag-usage-shortcuts');
        if (!qHost?.shadowRoot) return;
        const g = qHost.shadowRoot.getElementById('q-gemini');
        const c = qHost.shadowRoot.getElementById('q-claude');
        if (g) {
          g.querySelector('.v-5h').textContent = '93%';
          g.querySelector('.v-wk').textContent = '64%';
          g.querySelector('.m-5h i').style.width = '93%';
          g.querySelector('.m-wk i').style.width = '64%';
        }
        if (c) {
          c.hidden = false;
          c.querySelector('.v-5h').textContent = '100%';
          c.querySelector('.v-wk').textContent = '84%';
          c.querySelector('.m-5h i').style.width = '100%';
          c.querySelector('.m-wk i').style.width = '84%';
        }
      }
      paintDemoQuota();
      setInterval(paintDemoQuota, 500);
      // Seed realistic demo telemetry
      let total = 255584, totalInput = 254096, totalCache = 251984;
      const byModel = { neon: 255584, hydrogen: 0, flash: 0, other: 0 };
      window.__agGlassPanel?.receiveTokenUsage({
        totalTokens: total,
        totalFreshTokens: 3600,
        totalInput,
        totalCacheRead: totalCache,
        overallCacheRatio: totalCache / totalInput,
        byModel: { ...byModel },
        tokensPerCrystal: 40000,
        events: []
      });
      function emit(tier, model, tokens, cacheRatio) {
        total += tokens;
        totalInput += Math.round(tokens * 0.92);
        totalCache += Math.round(tokens * 0.92 * cacheRatio);
        byModel[tier] += tokens;
        window.__agGlassPanel?.receiveTokenUsage({
          totalTokens: total,
          totalFreshTokens: Math.round(total * 0.04),
          totalInput,
          totalCacheRead: totalCache,
          overallCacheRatio: totalInput ? totalCache / totalInput : 0,
          byModel: { ...byModel },
          tokensPerCrystal: 40000,
          events: [{ tier, model, tokens, cacheRatio }]
        });
      }
      document.getElementById('sim-neon').onclick = () => emit('neon', 'gemini-4-neon-xhigh', 160000, 0.96);
      document.getElementById('sim-hyd').onclick = () => emit('hydrogen', 'gemini-4-hydrogen-tiered-high', 80000, 0.72);
      document.getElementById('sim-flash').onclick = () => emit('flash', 'gemini-3.8-flash-medium', 80000, 0.45);
      // Seed preview mascot animations cleanly
      // Wire preview model trigger with a realistic effortIndex fiber mock so the slider works live in Preview-Studio.html
      const trig = document.querySelector('[data-testid="model-selector-trigger"]');
      const lblEl = trig?.querySelector('[data-testid="model-selector-trigger-label"]');
      if (trig && lblEl) {
        const opts = [
          { key: 'low', label: 'Gemini 4 Neon (Low)', suffix: ' Low', modelId: 'gemini-4-neon-low' },
          { key: 'medium', label: 'Gemini 4 Neon (Medium)', suffix: ' Medium', modelId: 'gemini-4-neon-medium' },
          { key: 'high', label: 'Gemini 4 Neon (High)', suffix: ' High', modelId: 'gemini-4-neon-high' },
          { key: 'xhigh', label: 'Gemini 4 Neon (XHigh)', suffix: ' Extra High', modelId: 'gemini-4-neon-xhigh' }
        ];
        const effortMap = new Map(opts.map(o => [o.key, o]));
        const ctxVal = {
          effortIndex: new Map([['gemini-4-neon', effortMap]]),
          selectedModel: opts[3],
          hideThinkingEffort: false,
          setSelectedModel(next) {
            ctxVal.selectedModel = next;
            lblEl.innerHTML = 'Gemini 4 Neon<span class="opacity-70">' + next.suffix + '</span>';
          }
        };
        trig.__reactFiber$preview = { memoizedProps: { value: ctxVal }, return: null };
      }
    })();
  </script>
</body>
</html>
`;

const outPath = join(root, 'Preview-Studio.html');
await writeFile(outPath, html, 'utf8');
console.log('Generated preview:', outPath);
