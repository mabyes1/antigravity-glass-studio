// Runs in an isolated CDP world (AntigravityGlassAccounts).
// Only email, plan tier, and numeric quota snapshots cross CDP; credentials never leave Windows DPAPI.
(() => {
  window.__agAccountPanel?.dispose();
  const switcher = document.getElementById('ag-glass-switcher');
  const toolbar = switcher?.shadowRoot?.getElementById('ag-toolbar');
  if (!toolbar || typeof window.__agAccountsRequest !== 'function') return false;

  const mount = document.createElement('span');
  mount.dataset.agAccounts = '';
  const shadow = mount.attachShadow({ mode: 'closed' });
  shadow.innerHTML = `<style>
  :host {
    color-scheme: var(--ag-scheme, dark);
    font: 13px/1.5 "Segoe UI", "Microsoft JhengHei", sans-serif;
    color: var(--ag-primary, #f4f7fc);
    -webkit-app-region: no-drag;
    --acc-line: var(--ag-stroke, rgba(220,238,255,0.16));
    --acc-muted: var(--ag-muted, #9fb0c8);
    --acc-float: var(--ag-float, #121a2a);
    --acc-hover: var(--ag-hover, rgba(220,238,255,0.10));
    --acc-selected: var(--ag-selected, rgba(125,211,252,0.18));
    --acc-accent: var(--ag-float-accent, #7dd3fc);
    --acc-danger: var(--ag-danger, #fda4af);
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  button {
    font: inherit; color: inherit; cursor: pointer;
    border: 1px solid var(--acc-line); background: var(--acc-hover);
    border-radius: 9px; padding: 5px 10px; min-height: 29px;
    transition: background-color 140ms, border-color 140ms;
  }
  button:hover:not(:disabled) { background: var(--acc-selected); }
  button:disabled { opacity: 0.45; cursor: default; }
  #toggle {
    display: inline-flex; align-items: center; gap: 6px;
    height: 28px; min-height: 0; padding: 0 10px;
    border-radius: 999px; font-size: 12px; line-height: 1; white-space: nowrap;
    background: color-mix(in srgb, var(--acc-float) 84%, transparent);
    backdrop-filter: blur(18px) saturate(135%);
    box-shadow: inset 0 1px 0 var(--ag-gleam, rgba(255,255,255,0.18)), 0 4px 14px rgba(0,0,0,0.22);
  }
  #toggle[aria-expanded="true"], #toggle:hover {
    background: color-mix(in srgb, var(--acc-float) 70%, var(--acc-accent));
    border-color: color-mix(in srgb, var(--acc-accent) 60%, transparent);
  }
  dialog {
    width: min(468px, calc(100vw - 24px));
    max-height: min(760px, calc(100dvh - 36px));
    padding: 0; border-radius: 18px;
    border: 1px solid var(--acc-line); color: inherit;
    background: linear-gradient(148deg, var(--ag-float-shine, rgba(125,211,252,0.2)), transparent 52%),
      color-mix(in srgb, var(--acc-float) 86%, transparent);
    backdrop-filter: blur(26px) saturate(140%);
    box-shadow: inset 0 1px 0 var(--ag-gleam, rgba(255,255,255,0.2)), 0 24px 72px rgba(0,0,0,0.52);
    overflow: hidden;
  }
  dialog[open] { display: flex; flex-direction: column; }
  dialog::backdrop { background: rgba(3, 8, 18, 0.48); }
  header {
    display: flex; align-items: center; justify-content: space-between; gap: 10px;
    padding: 14px 18px; border-bottom: 1px solid var(--acc-line);
  }
  h2 { margin: 0; font-size: 17px; font-weight: 600; }
  .eyebrow { font-size: 10px; letter-spacing: 1.8px; color: var(--acc-accent); font-weight: 700; }
  .header-actions { display: flex; align-items: center; gap: 6px; }
  #close {
    width: 28px; height: 28px; min-height: 0; padding: 0; border-color: transparent;
    background: transparent; display: grid; place-items: center;
  }
  .close-mark { position: relative; display: block; width: 14px; height: 14px; }
  .close-mark::before, .close-mark::after {
    content: ""; position: absolute; left: 50%; top: 50%; width: 12px; height: 1.5px;
    background: currentColor; border-radius: 1px; transform: translate(-50%,-50%) rotate(45deg);
  }
  .close-mark::after { transform: translate(-50%,-50%) rotate(-45deg); }
  .body { overflow-y: auto; padding: 14px 18px; display: grid; gap: 10px; }
  footer { padding: 12px 18px 14px; border-top: 1px solid var(--acc-line); }
  .row {
    padding: 11px 12px; border: 1px solid var(--acc-line); border-radius: 13px;
    background: rgba(255,255,255,0.045);
  }
  .row[data-active] {
    border-color: color-mix(in srgb, var(--acc-accent) 48%, transparent);
    background: rgba(125,211,252,0.08);
  }
  .card-top, .card-bottom { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .card-bottom { margin-top: 8px; font-size: 11.5px; color: var(--acc-muted); }
  .name-wrap { min-width: 0; flex: 1; }
  .email { font-weight: 600; font-size: 13px; overflow-wrap: anywhere; display: block; }
  .plan {
    display: inline-block; margin-top: 3px; padding: 1px 7px; border-radius: 6px;
    font-size: 10.5px; border: 1px solid var(--acc-line); background: rgba(125,211,252,0.12);
  }
  .active-tag { color: var(--acc-accent); font-size: 12px; font-weight: 600; flex: none; }
  .card-btns { display: flex; gap: 6px; flex: none; }
  .card-btns button { font-size: 11.5px; padding: 3px 9px; min-height: 25px; }
  .btn-danger { color: var(--acc-danger); border-color: color-mix(in srgb, var(--acc-danger) 35%, transparent); }
  .metrics {
    display: grid; grid-template-columns: repeat(3, minmax(0, 1fr));
    margin: 9px 0 0; padding-top: 8px; border-top: 1px solid var(--acc-line); gap: 6px;
  }
  .metric dt { font-size: 11px; color: var(--acc-muted); }
  .metric dd { margin: 2px 0 0; font-size: 14.5px; font-weight: 600; font-variant-numeric: tabular-nums; }
  .metric small { display: block; font-size: 10px; color: var(--acc-muted); font-weight: 400; }
  .actions { display: flex; flex-wrap: wrap; gap: 7px; }
  .primary-btn {
    background: var(--acc-accent); color: #0a1220; border-color: transparent; font-weight: 600;
  }
  .primary-btn:hover:not(:disabled) { filter: brightness(1.08); background: var(--acc-accent); }
  #confirm-box {
    margin-bottom: 10px; padding: 10px 12px; border-radius: 11px;
    border: 1px solid color-mix(in srgb, var(--acc-accent) 45%, transparent);
    background: rgba(125,211,252,0.09);
  }
  #confirm-box p { margin: 4px 0 9px; font-size: 12px; color: var(--acc-muted); }
  #status { margin: 8px 0 0; font-size: 11.5px; color: var(--acc-muted); min-height: 16px; }
  .muted { color: var(--acc-muted); font-size: 12px; margin: 0; }
  </style>
  <button id="toggle" aria-haspopup="dialog" aria-expanded="false" aria-controls="dlg">👤 帳號</button>
  <dialog id="dlg" aria-labelledby="heading">
    <header>
      <div>
        <div class="eyebrow">ANTIGRAVITY ACCOUNTS</div>
        <h2 id="heading">Google 帳號與額度</h2>
      </div>
      <div class="header-actions">
        <button id="refresh" title="重新讀取目前額度">更新額度</button>
        <button id="close" aria-label="關閉"><span class="close-mark"></span></button>
      </div>
    </header>
    <div class="body">
      <div id="active-wrap"></div>
      <div id="saved-wrap" style="display:grid;gap:8px"></div>
    </div>
    <footer>
      <div id="confirm-box" hidden>
        <strong id="confirm-title"></strong>
        <p id="confirm-desc"></p>
        <div class="actions">
          <button id="confirm-cancel">取消</button>
          <button id="confirm-go" class="primary-btn">確認並重啟 Antigravity</button>
        </div>
      </div>
      <div class="actions">
        <button id="save" class="primary-btn">儲存目前帳號</button>
        <button id="add">登入其他帳號</button>
      </div>
      <p id="status" role="status"></p>
    </footer>
  </dialog>`;

  toolbar.prepend(mount);
  const $ = id => shadow.getElementById(id);
  const dlg = $('dlg');
  let seq = 0;
  let busy = '';
  let model = null;
  let pendingConfirm = null; // { type: 'switch'|'add', account? }

  function req(action, id) {
    window.__agAccountsRequest(JSON.stringify({ request: ++seq, action, id }));
  }

  function fmtTime(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return '';
    return new Intl.DateTimeFormat('zh-TW', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).format(ms);
  }

  function fmtReset(sec) {
    if (!Number.isFinite(sec) || sec <= 0) return '';
    return '重置 ' + new Intl.DateTimeFormat('zh-TW', { hour: '2-digit', minute: '2-digit', hour12: false }).format(sec * 1000);
  }

  function renderCard(acc) {
    const el = document.createElement('div');
    el.className = 'row';
    if (acc.active) el.dataset.active = '';

    const top = document.createElement('div');
    top.className = 'card-top';
    const nw = document.createElement('div');
    nw.className = 'name-wrap';
    const email = document.createElement('span');
    email.className = 'email';
    email.textContent = acc.email;
    const plan = document.createElement('span');
    plan.className = 'plan';
    plan.textContent = acc.plan || '方案未讀取';
    nw.append(email, plan);
    top.append(nw);

    if (acc.active) {
      const tag = document.createElement('span');
      tag.className = 'active-tag';
      tag.textContent = '使用中';
      top.append(tag);
    } else {
      const btns = document.createElement('div');
      btns.className = 'card-btns';
      const sw = document.createElement('button');
      sw.textContent = '切換';
      sw.disabled = Boolean(busy);
      sw.onclick = e => {
        if (!e.isTrusted || busy) return;
        pendingConfirm = { type: 'switch', account: acc };
        render();
      };
      const rm = document.createElement('button');
      rm.textContent = '移除';
      rm.className = 'btn-danger';
      rm.disabled = Boolean(busy);
      rm.onclick = e => {
        if (!e.isTrusted || busy) return;
        start('remove', acc.id);
      };
      btns.append(sw, rm);
      top.append(btns);
    }

    const q = acc.quota || {};
    const fmtPair = (a, b) => {
      const sA = Number.isFinite(a) ? `${a}%` : '—';
      const sB = Number.isFinite(b) ? `${b}%` : '—';
      return `${sA} / ${sB}`;
    };
    const g5h = Number.isFinite(q.gemini5hPct) ? q.gemini5hPct : (q.geminiWeeklyPct == null ? q.geminiPct : null);
    const gWk = q.geminiWeeklyPct;
    const c5h = Number.isFinite(q.claude5hPct) ? q.claude5hPct : (q.claudeWeeklyPct == null ? q.claudePct : null);
    const cWk = q.claudeWeeklyPct;
    const metrics = document.createElement('dl');
    metrics.className = 'metrics';
    for (const [label, pct, sub] of [
      ['Gemini 5h / 週', fmtPair(g5h, gWk), fmtReset(q.gemini5hResetSec || q.geminiWeeklyResetSec)],
      ['Claude 5h / 週', fmtPair(c5h, cWk), fmtReset(q.claudeWeeklyResetSec || q.claude5hResetSec)],
      ['AI Credits', Number.isFinite(q.credits) ? String(q.credits) : '—', acc.name || '']
    ]) {
      const m = document.createElement('div');
      m.className = 'metric';
      const dt = document.createElement('dt');
      dt.textContent = label;
      const dd = document.createElement('dd');
      dd.textContent = pct;
      if (sub) {
        const sm = document.createElement('small');
        sm.textContent = sub;
        dd.append(sm);
      }
      m.append(dt, dd);
      metrics.append(m);
    }

    const bot = document.createElement('div');
    bot.className = 'card-bottom';
    bot.textContent = q.updatedAt ? `額度紀錄：${fmtTime(q.updatedAt)}` : '尚未記錄額度';
    el.append(top, metrics, bot);
    return el;
  }

  function render() {
    $('save').disabled = Boolean(busy) || !model?.current;
    $('add').disabled = Boolean(busy);
    $('refresh').disabled = Boolean(busy);
    $('confirm-box').hidden = !pendingConfirm;
    if (pendingConfirm?.type === 'switch') {
      $('confirm-title').textContent = `切換至 ${pendingConfirm.account.email}？`;
      $('confirm-desc').textContent = '會先自動備份目前帳號憑證，再關閉並重新開啟 Antigravity（請先等執行中的任務結束）。';
    } else if (pendingConfirm?.type === 'add') {
      $('confirm-title').textContent = '登入其他 Google 帳號？';
      $('confirm-desc').textContent = '會先自動把目前帳號存入加密保險庫，接著清空本機登入並重開 Antigravity 官方登入畫面。登入新帳號後再點「儲存目前帳號」即可自由切換。';
    }

    const activeWrap = $('active-wrap');
    const savedWrap = $('saved-wrap');
    activeWrap.replaceChildren();
    savedWrap.replaceChildren();
    if (!model) return;

    if (model.current) {
      activeWrap.append(renderCard({
        active: true,
        email: model.current,
        name: model.currentName,
        plan: model.currentPlan,
        quota: model.currentQuota
      }));
    } else {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = '目前尚未偵測到登入中的 Google 帳號。';
      activeWrap.append(p);
    }

    const others = (model.accounts || []).filter(a => !a.active);
    if (!others.length) {
      const p = document.createElement('p');
      p.className = 'muted';
      p.textContent = model.accounts?.length ? '已儲存目前帳號；點「登入其他帳號」可加入第二組帳號。' : '尚未儲存任何帳號。先按「儲存目前帳號」做加密備份。';
      savedWrap.append(p);
    } else {
      for (const acc of others) savedWrap.append(renderCard(acc));
    }
  }

  function start(action, id) {
    busy = action;
    pendingConfirm = null;
    const msg = {
      save: '正在使用 Windows DPAPI 加密備份目前帳號…',
      refresh: '正在讀取最新額度…',
      switch: '正在備份並切換帳號，Antigravity 即將重啟…',
      add: '正在備份目前帳號並重開官方登入頁…',
      remove: '正在移除已儲存的帳號卡片…'
    };
    $('status').textContent = msg[action] || '';
    render();
    req(action, id);
  }

  $('toggle').onclick = e => {
    if (!e.isTrusted || dlg.open) return;
    pendingConfirm = null;
    const themeBtn = toolbar.querySelector('#toggle');
    if (themeBtn?.getAttribute('aria-expanded') === 'true') themeBtn.click();
    dlg.showModal();
    $('toggle').setAttribute('aria-expanded', 'true');
    $('status').textContent = '讀取帳號列表中…';
    render();
    req('list');
  };
  $('close').onclick = () => dlg.close();
  dlg.addEventListener('close', () => $('toggle').setAttribute('aria-expanded', 'false'));
  $('save').onclick = e => { if (e.isTrusted && !busy) start('save'); };
  $('refresh').onclick = e => { if (e.isTrusted && !busy) start('refresh'); };
  $('add').onclick = e => {
    if (!e.isTrusted || busy) return;
    pendingConfirm = { type: 'add' };
    render();
  };
  $('confirm-cancel').onclick = () => { pendingConfirm = null; render(); };
  $('confirm-go').onclick = e => {
    if (!e.isTrusted || !pendingConfirm || busy) return;
    if (pendingConfirm.type === 'switch') start('switch', pendingConfirm.account.id);
    else if (pendingConfirm.type === 'add') start('add');
  };

  window.__agAccountPanel = {
    receive(action, data) {
      if (action !== 'list') busy = '';
      if (data?.accounts) model = data;
      if (data?.error) {
        $('status').textContent = data.error;
      } else {
        const done = {
          save: '已加密儲存目前帳號（DPAPI 本機保護）。',
          refresh: '已更新目前帳號額度。',
          remove: '已移除該帳號卡片。',
          list: model?.status || '所有憑證均以 Windows DPAPI 僅加密保存於本機。'
        };
        $('status').textContent = done[action] || model?.status || '';
      }
      render();
    },
    dispose() {
      if (dlg.open) dlg.close();
      mount.remove();
      delete window.__agAccountPanel;
    }
  };
  return true;
})();
