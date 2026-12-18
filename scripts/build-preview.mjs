import { readFile, writeFile } from 'node:fs/promises';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGlassAppearance } from '../theme/glass-design.mjs';
import { glassPresets, zeroGScenes, auroraScenes } from '../theme/glass-presets.mjs';
import { createZeroGLayer } from '../theme/zerog.mjs';
import { createAuroraRainLayer } from '../theme/aurora-rain.mjs';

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
  .replace('AURORA_SCENES_PLACEHOLDER', () => JSON.stringify(auroraScenes));

const html = `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Antigravity Glass Studio — 互動預覽</title>
<style>
  * { box-sizing: border-box; }
  html, body { margin: 0; height: 100%; font: 14px/1.6 "Segoe UI", "Microsoft JhengHei", sans-serif; background: #0f131a; color: #eef2f7; overflow: hidden; }
  .shell { display: flex; height: 100%; background: #10141c; }
  .sidebar { width: 256px; border-right: 1px solid rgba(255,255,255,.1); padding: 14px 12px; display: flex; flex-direction: column; gap: 8px; background: #141923; }
  .brand { font-weight: 700; letter-spacing: .6px; font-size: 13px; padding: 6px 8px; opacity: .92; display: flex; align-items: center; gap: 8px; }
  .brand-dot { width: 10px; height: 10px; border-radius: 50%; background: linear-gradient(135deg, #38bdf8, #8b5cf6); box-shadow: 0 0 10px #38bdf8; }
  .nav-item { padding: 8px 10px; border-radius: 9px; font-size: 12.5px; opacity: .82; cursor: pointer; }
  .nav-item.active { background: rgba(125,211,252,.14); border: 1px solid rgba(125,211,252,.22); opacity: 1; }
  .main { flex: 1; display: flex; flex-direction: column; min-width: 0; background: #0f131a; }
  .topbar { height: 42px; border-bottom: 1px solid rgba(255,255,255,.08); display: flex; align-items: center; padding: 0 18px; font-size: 12.5px; opacity: .88; }
  .chat { flex: 1; overflow-y: auto; padding: 26px clamp(18px, 6vw, 88px); display: flex; flex-direction: column; gap: 18px; }
  .msg { max-width: 720px; padding: 14px 18px; border-radius: 16px; border: 1px solid rgba(255,255,255,.1); }
  .msg.user { align-self: flex-end; background: rgba(56,189,248,.16); }
  .msg.ai { align-self: flex-start; background: rgba(20,26,38,.52); }
  .msg h3 { margin: 0 0 6px; font-size: 15px; }
  .msg p { margin: 0 0 8px; }
  .msg p:last-child { margin-bottom: 0; }
  .demo-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
  .demo-actions button { padding: 6px 12px; border-radius: 8px; border: 1px solid rgba(255,255,255,.18); background: rgba(255,255,255,.07); color: inherit; cursor: pointer; font-size: 12px; }
  .demo-actions button:hover { background: rgba(125,211,252,.2); }
  .composer-wrap { padding: 14px clamp(18px, 6vw, 88px) 22px; }
  .composer { border-radius: 16px; border: 1px solid rgba(255,255,255,.14); padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; background: rgba(18,24,36,.6); }
  .composer span { opacity: .65; font-size: 13px; }
</style>
</head>
<body>
  <div class="shell" data-ag-role="root">
    <aside class="sidebar" data-ag-role="sidebar">
      <div class="brand"><span class="brand-dot"></span>Antigravity Desktop</div>
      <div class="nav-item active">✦ 反重力佈景工作室</div>
      <div class="nav-item">⚡ 3D 失重奇點與光翼精靈</div>
      <div class="nav-item">🌌 極光微雨觀測窗</div>
      <div class="nav-item">❄️ 即時 Token 與快取護盾</div>
    </aside>
    <div class="main" data-ag-role="main">
      <header class="topbar" data-ag-role="topbar">Antigravity Glass Studio — 本機互動預覽（點擊右上角「佈景」切換全部 5 種模式）</header>
      <div class="chat">
        <div class="msg user" data-ag-role="card">參考 Codex Glass Themes，幫 Antigravity 也設計一個自由炫技的佈景系統！</div>
        <div class="msg ai" data-ag-role="card">
          <h3>歡迎來到 Antigravity Glass Studio</h3>
          <p>這套佈景工作室專為 Antigravity 打造：背景裡懸浮的 3D 八面體晶柱與光翼精靈會隨本機 <code>transcript.jsonl</code> 的真實用量即時反應。每消耗 8,000 tokens 就會往失重天空浮起一顆對應模型的能量晶核（Neon 電青、Hydrogen 熔金、Flash 翠光），最多三架精靈搶食；高快取命中率還會展開冰藍 Cache Aegis 護盾！</p>
          <div class="demo-actions">
            <button id="sim-neon">⚡ 模擬 Neon 消耗 (+24k, 88% 快取)</button>
            <button id="sim-hyd">☀️ 模擬 Hydrogen 消耗 (+16k)</button>
            <button id="sim-flash">🍃 模擬 Flash 消耗 (+16k)</button>
          </div>
        </div>
      </div>
      <div class="composer-wrap">
        <div class="composer" data-ag-role="composer">
          <span>移動滑鼠感受星塵引力場，或按右上角「佈景」開啟工作室…</span>
          <strong>Gemini 4 Neon</strong>
        </div>
      </div>
    </div>
  </div>
  <script>
${injectedScript}
  </script>
  <script>
    (function wireDemo() {
      let total = 0, totalInput = 0, totalCache = 0;
      const byModel = { neon: 0, hydrogen: 0, flash: 0, other: 0 };
      function emit(tier, model, tokens, cacheRatio) {
        total += tokens;
        totalInput += Math.round(tokens * 0.85);
        totalCache += Math.round(tokens * 0.85 * cacheRatio);
        byModel[tier] += tokens;
        window.__agGlassPanel?.receiveTokenUsage({
          totalTokens: total,
          totalInput,
          totalCacheRead: totalCache,
          overallCacheRatio: totalInput ? totalCache / totalInput : 0,
          byModel: { ...byModel },
          tokensPerCrystal: 8000,
          events: [{ tier, model, tokens, cacheRatio }]
        });
      }
      document.getElementById('sim-neon').onclick = () => emit('neon', 'gemini-4-neon-high', 24000, 0.88);
      document.getElementById('sim-hyd').onclick = () => emit('hydrogen', 'gemini-4-hydrogen-tiered-high', 16000, 0.62);
      document.getElementById('sim-flash').onclick = () => emit('flash', 'gemini-3.8-flash-medium', 16000, 0.35);
    })();
  </script>
</body>
</html>
`;

const outPath = join(root, 'Preview-Studio.html');
await writeFile(outPath, html, 'utf8');
console.log('Generated preview:', outPath);
