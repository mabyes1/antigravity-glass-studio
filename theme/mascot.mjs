// Self-contained Q-version 哈基米娘 composer-ledge mascot engine (v8.9 deluxe).
// Serialized via .toString() into the renderer, so all helpers live inside createMascotLayer.
export function createMascotLayer(parent = document.body) {
  const LOCO_FLIP = [false, false, false, false];
  const REACT_FLIP = [false, true, false, false];
  const MODE_FLIP = [false, false, false, false];

  const canvas = document.createElement('canvas');
  canvas.id = 'ag-mascot-layer';
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;pointer-events:none;z-index:25;display:none;';
  parent.append(canvas);

  const hit = document.createElement('div');
  hit.id = 'ag-mascot-hit';
  hit.setAttribute('role', 'button');
  hit.setAttribute('aria-label', '哈基米娘（點擊摸頭、拖曳移動）');
  hit.title = '哈基米娘 · 點擊摸頭互動，拖曳放回對話框';
  hit.style.cssText = 'position:fixed;pointer-events:auto;z-index:27;cursor:grab;display:none;touch-action:none;user-select:none;-webkit-app-region:no-drag;';
  parent.append(hit);

  const ctx = canvas.getContext('2d');
  const PAD_X = 64;
  const STAGE_H = 186;

  let disposed = false;
  let enabled = true;
  let chaseEnabled = true;
  let mode = 'sakura';
  let targetSize = 54;
  let raf = 0;
  let inFrame = false;
  let lastTs = 0;
  let clock = 0;

  // Model & status mood
  let modelFamily = 'helium';
  let effortLevel = 'xhigh';
  let cachePct = null;
  let hasInput = false;
  let minQuotaPct = null;

  // Stage geometry in viewport coordinates
  let stageLeft = 0;
  let stageRight = 0;
  let groundY = 0;
  let stageValid = false;
  let cWidth = 0;
  let cHeight = 0;
  let dpr = 1;

  // Sprite atlases: { canvas, w, h }
  let locoTiles = [null, null, null, null];
  let reactTiles = [null, null, null, null];
  let modeTiles = [null, null, null, null];
  let locoReady = false;
  let reactReady = false;
  let modeReady = false;
  let refHeight = 256;
  let locoUrl = '';
  let reactUrl = '';
  let modeUrl = '';

  // Character physics (x relative to stageLeft, y height above groundY >= 0)
  let x = 220;
  let y = 0;
  let vx = 26;
  let vy = 0;
  let facing = 1;
  let lastFlipAt = -10;
  let state = 'walk'; // idle | walk | chase | jump | celebrate | trip | sit | think | typing | dragged
  let stateTimer = 4.6;
  let walkPhase = 0;
  let celebrateCooldown = 0;
  let ambientSpawnTimer = 6.5;
  let squashX = 1;
  let squashY = 1;
  let rotAngle = 0;
  let dragOffsetX = 0;
  let dragOffsetY = 0;
  let pointerDown = false;
  let pointerMoved = false;
  let pointerId = null;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragVX = 0;
  let dragViewportX = 0;
  let dragViewportY = 0;
  let lastRunDust = 0;
  let lastRainPing = 0;
  let lastThrustPuff = 0;
  let lastZzz = 0;
  let lastSweat = 0;
  let lastAuraSpark = 0;
  let typingActiveUntil = 0;
  let typingBubbleAt = -30;
  let cacheBubbleAt = -60;
  let quotaBubbleAt = -90;
  let lastBubbleAt = -10;
  let lastTokenSpawnAt = -10;
  let nextChaseReadyAt = 3.0;
  let targetObj = null;
  let lastHitSig = '';
  let userDropped = false;
  let bubble = null; // { text, color, life, maxLife }

  const items = [];
  const particles = [];

  const TIER_COLORS = {
    neon: { main: '#38bdf8', glow: '#7dd3fc', core: '#e0f2fe' },
    hydrogen: { main: '#fbbf24', glow: '#fde68a', core: '#fffbeb' },
    flash: { main: '#34d399', glow: '#6ee7b7', core: '#ecfdf5' },
    other: { main: '#c084fc', glow: '#e879f9', core: '#fae8ff' }
  };

  const FAMILY_COLORS = {
    neon: '#38bdf8',
    hydrogen: '#fbbf24',
    claude: '#f472b6',
    carbon: '#cbd5e1',
    helium: '#c084fc',
    orchestrator: '#7dd3fc',
    default: '#a5b4fc'
  };

  function pickOne(arr) {
    return arr[Math.floor(Math.random() * arr.length)];
  }

  function say(text, color = null, duration = 4.2, force = false) {
    if (!enabled || !stageValid || !text) return;
    // Protect the currently visible bubble so rapid events never cut it short
    if (!force && bubble && bubble.life < Math.min(2.8, bubble.maxLife * 0.72)) return;
    if (!force && (clock - lastBubbleAt) < 3.6) return;
    lastBubbleAt = clock;
    bubble = {
      text: String(text).slice(0, 18),
      color: color || FAMILY_COLORS[modelFamily] || '#c084fc',
      life: 0,
      maxLife: duration
    };
    ensureRunning();
  }

  function setFacing(nextDir, force = false) {
    if (nextDir === facing) return;
    if (!force && (clock - lastFlipAt) < 0.38) return;
    facing = nextDir;
    lastFlipAt = clock;
  }

  function sliceAtlas(img, flips) {
    const w = img.naturalWidth || img.width;
    const h = img.naturalHeight || img.height;
    const qw = Math.floor(w / 2);
    const qh = Math.floor(h / 2);
    const tiles = [];
    for (let i = 0; i < 4; i++) {
      const sx = (i % 2) * qw;
      const sy = Math.floor(i / 2) * qh;
      const tmp = document.createElement('canvas');
      tmp.width = qw;
      tmp.height = qh;
      const tctx = tmp.getContext('2d');
      tctx.drawImage(img, sx, sy, qw, qh, 0, 0, qw, qh);
      const data = tctx.getImageData(0, 0, qw, qh).data;
      let minX = qw, minY = qh, maxX = -1, maxY = -1;
      for (let py = 0; py < qh; py++) {
        const row = py * qw * 4;
        for (let px = 0; px < qw; px++) {
          if (data[row + px * 4 + 3] > 28) {
            if (px < minX) minX = px;
            if (px > maxX) maxX = px;
            if (py < minY) minY = py;
            if (py > maxY) maxY = py;
          }
        }
      }
      if (maxX <= minX || maxY <= minY) {
        tiles.push(null);
        continue;
      }
      const cx0 = Math.max(0, minX - 2);
      const cy0 = Math.max(0, minY - 2);
      const cw = Math.min(qw - cx0, maxX - minX + 5);
      const ch = Math.min(qh - cy0, maxY - minY + 5);
      const cropped = document.createElement('canvas');
      cropped.width = cw;
      cropped.height = ch;
      const cctx = cropped.getContext('2d');
      if (flips[i]) {
        cctx.translate(cw, 0);
        cctx.scale(-1, 1);
      }
      cctx.drawImage(tmp, cx0, cy0, cw, ch, 0, 0, cw, ch);
      tiles.push({ canvas: cropped, w: cw, h: ch });
    }
    return tiles;
  }

  function loadAtlas(url, which) {
    if (!url || disposed) return;
    if (which === 'loco' && url === locoUrl) return;
    if (which === 'react' && url === reactUrl) return;
    if (which === 'mode' && url === modeUrl) return;
    if (which === 'loco') locoUrl = url;
    else if (which === 'react') reactUrl = url;
    else modeUrl = url;

    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (disposed) return;
      try {
        if (which === 'loco') {
          locoTiles = sliceAtlas(img, LOCO_FLIP);
          locoReady = Boolean(locoTiles[0]);
          if (locoTiles[0]) refHeight = locoTiles[0].h;
        } else if (which === 'react') {
          reactTiles = sliceAtlas(img, REACT_FLIP);
          reactReady = Boolean(reactTiles[0]);
        } else {
          modeTiles = sliceAtlas(img, MODE_FLIP);
          modeReady = Boolean(modeTiles[0] || modeTiles[1] || modeTiles[2] || modeTiles[3]);
        }
        ensureRunning();
      } catch {}
    };
    img.src = url;
  }

  function stageWidth() {
    return Math.max(80, stageRight - stageLeft);
  }

  function pushParticle(p) {
    if (particles.length > 84) particles.shift();
    particles.push(p);
  }

  function burstStars(cx, cy, count = 8, palette = ['#fde68a', '#f472b6', '#7dd3fc', '#e879f9']) {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = 42 + Math.random() * 76;
      pushParticle({
        kind: 'star',
        x: cx,
        y: cy,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        g: 140,
        size: 4 + Math.random() * 4,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 5,
        color: palette[i % palette.length],
        life: 0,
        maxLife: 0.55 + Math.random() * 0.35
      });
    }
  }

  function burstHearts(cx, cy, count = 4) {
    for (let i = 0; i < count; i++) {
      pushParticle({
        kind: 'heart',
        x: cx + (Math.random() - 0.5) * 26,
        y: cy + (Math.random() - 0.5) * 10,
        vx: (Math.random() - 0.5) * 24,
        vy: -32 - Math.random() * 28,
        g: -6,
        size: 5 + Math.random() * 3,
        color: i % 2 === 0 ? '#f472b6' : '#fb7185',
        life: 0,
        maxLife: 0.9 + Math.random() * 0.4
      });
    }
  }

  function burstDust(cx, cy, count = 6, dir = 0) {
    for (let i = 0; i < count; i++) {
      const sgn = dir === 0 ? (i % 2 === 0 ? -1 : 1) : dir;
      pushParticle({
        kind: 'dust',
        x: cx + sgn * (4 + Math.random() * 10),
        y: cy - Math.random() * 5,
        vx: sgn * (22 + Math.random() * 44),
        vy: -12 - Math.random() * 20,
        g: 36,
        size: 4 + Math.random() * 4,
        color: 'rgba(244, 232, 255, 0.68)',
        life: 0,
        maxLife: 0.4 + Math.random() * 0.25
      });
    }
  }

  function spawnGlyph(cx, cy, glyph = '♪', color = '#fde68a', size = 12, maxLife = 1.05, vy = -30) {
    pushParticle({
      kind: 'glyph',
      glyph,
      x: cx + (Math.random() - 0.5) * 14,
      y: cy,
      vx: (Math.random() - 0.5) * 14,
      vy,
      g: 0,
      size,
      color,
      life: 0,
      maxLife
    });
  }

  function spawnItem(kind, tier = 'neon', count = 1, allowChase = true) {
    if (!stageValid || !enabled) return;
    const sw = stageWidth();
    for (let i = 0; i < count; i++) {
      if (items.length >= 10) items.shift();
      const ix = 32 + Math.random() * Math.max(20, sw - 64);
      const startY = STAGE_H - 20 - Math.random() * 18;
      // Only chase the occasional item so she strolls calmly even during heavy token bursts
      const chaseable = allowChase && i === 0 && clock >= nextChaseReadyAt;
      if (chaseable) nextChaseReadyAt = clock + 11 + Math.random() * 7;
      if (kind === 'sakura') {
        items.push({
          kind: 'sakura',
          chaseable,
          x: ix,
          y: startY,
          vx: (Math.random() - 0.5) * 14,
          vy: -(18 + Math.random() * 14),
          phase: Math.random() * Math.PI * 2,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 2.4,
          size: 5.5 + Math.random() * 2.8,
          light: Math.random() < 0.45,
          life: 0,
          maxLife: 13,
          groundHold: 2.6
        });
      } else {
        const pal = TIER_COLORS[tier] || TIER_COLORS.neon;
        items.push({
          kind: 'token',
          chaseable,
          tier,
          color: pal.main,
          glow: pal.glow,
          core: pal.core,
          x: ix,
          y: startY,
          vx: (Math.random() - 0.5) * 10,
          vy: -(28 + Math.random() * 16),
          phase: Math.random() * Math.PI * 2,
          rot: 0,
          size: 6.5 + Math.random() * 2,
          life: 0,
          maxLife: 11,
          groundHold: 3.0
        });
      }
    }
    ensureRunning();
  }

  function triggerCelebrate(hearts = false, force = false) {
    if (!enabled || !stageValid || state === 'dragged') return;
    if (!force && state === 'trip' && stateTimer > 0.6) return;
    state = 'celebrate';
    stateTimer = 1.75;
    vx = 0;
    y = Math.min(y, 12);
    if (y < 4) vy = 165;
    squashX = 0.86;
    squashY = 1.18;
    const headY = STAGE_H - (y + targetSize * 0.92);
    const cx = PAD_X + x;
    burstStars(cx, headY, hearts ? 10 : 12);
    burstHearts(cx, headY, hearts ? 4 : 3);
    spawnGlyph(cx + 12, headY - 6, '♪', '#fde68a', 12, 1.1, -30);
    if (hearts) {
      say(pickOne(['(≧◡≦) ♡', '(´▽｀*)', '♡', '♪']), '#f472b6', 4.0, force);
    } else if (force || Math.random() < 0.72) {
      say(pickOne(['✨ OK!', 'ヽ(°▽°)ノ', '♪ OK!']), '#fde047', 4.0, force);
    }
    ensureRunning();
  }

  function triggerTrip(force = false) {
    if (!enabled || !stageValid || state === 'dragged') return;
    state = 'trip';
    stateTimer = 2.6;
    vx = facing * 42;
    y = 0;
    vy = 0;
    rotAngle = facing * 0.14;
    squashX = 1.24;
    squashY = 0.78;
    const headY = STAGE_H - targetSize * 0.82;
    spawnGlyph(PAD_X + x + facing * 14, headY - 10, '!', '#fb7185', 18, 1.4, -20);
    burstDust(PAD_X + x, STAGE_H - 4, 10, 0);
    say(pickOne(['(>_<) !', 'ERR! (×_×)', '(*>д<)']), '#fb7185', 4.4, force || true);
    ensureRunning();
  }

  function triggerThink() {
    if (!enabled || !stageValid) return;
    if (state === 'celebrate' || state === 'trip' || state === 'dragged' || state === 'chase' || state === 'jump' || state === 'typing') return;
    state = 'think';
    stateTimer = 2.8;
    vx = 0;
    ensureRunning();
  }

  function consumeTokenUsage(usage) {
    if (!enabled || !usage) return;
    if (usage.totalInput > 0 && Number.isFinite(usage.overallCacheRatio)) {
      cachePct = Math.round(Math.max(0, Math.min(1, usage.overallCacheRatio)) * 100);
      hasInput = true;
      if (cachePct >= 90 && (clock - cacheBubbleAt) > 58 && Math.random() < 0.4) {
        cacheBubbleAt = clock;
        say(`❄️ ${cachePct}%`, '#7dd3fc', 4.4);
      }
    }
    if (Array.isArray(usage.events) && usage.events.length) {
      // Throttle decorative spawns during bursts; chase cooldown ensures she skips most tokens gracefully
      if ((clock - lastTokenSpawnAt) >= 4.2) {
        lastTokenSpawnAt = clock;
        const ev = usage.events[usage.events.length - 1];
        if (mode === 'sakura') spawnItem('sakura', ev.tier, 1, true);
        else spawnItem('token', ev.tier || 'neon', 1, true);
      }
      if (chaseEnabled) triggerThink();
    }
    if (Array.isArray(usage.commandEvents) && usage.commandEvents.length) {
      const hasFail = usage.commandEvents.some(e => !e.ok);
      if (hasFail) {
        triggerTrip(true);
      } else if (celebrateCooldown <= 0) {
        celebrateCooldown = 2.4;
        triggerCelebrate(false);
      }
    }
  }

  function pickNextTarget() {
    if (!chaseEnabled || !items.length) return null;
    let best = null;
    let bestDist = Infinity;
    for (const it of items) {
      if (!it.chaseable) continue;
      if (it.y > 96) continue;
      const d = Math.abs(it.x - x);
      if (d < bestDist) {
        bestDist = d;
        best = it;
      }
    }
    return best;
  }

  function updatePhysics(dt) {
    const sw = stageWidth();
    if (celebrateCooldown > 0) celebrateCooldown = Math.max(0, celebrateCooldown - dt);
    if (stateTimer > 0) stateTimer -= dt;
    if (bubble) {
      bubble.life += dt;
      if (bubble.life >= bubble.maxLife) bubble = null;
    }

    squashX += (1 - squashX) * Math.min(1, dt * 10);
    squashY += (1 - squashY) * Math.min(1, dt * 10);
    if (state !== 'trip') rotAngle += (0 - rotAngle) * Math.min(1, dt * 9);

    // Ambient target spawns (relaxed rhythm so she strolls calmly between chases)
    if (chaseEnabled && enabled && stageValid) {
      ambientSpawnTimer -= dt;
      if (ambientSpawnTimer <= 0) {
        if (mode === 'sakura') {
          spawnItem('sakura', 'neon', 1);
          ambientSpawnTimer = 7.5 + Math.random() * 5.0;
        } else {
          const tiers = ['neon', 'hydrogen', 'flash', 'other'];
          spawnItem('token', tiers[Math.floor(Math.random() * tiers.length)], 1);
          ambientSpawnTimer = 12.0 + Math.random() * 8.0;
        }
      }
    }

    // Update falling items
    for (let i = items.length - 1; i >= 0; i--) {
      const it = items[i];
      it.life += dt;
      it.phase += dt * 2.6;
      if (it.kind === 'sakura') {
        it.x += (it.vx + Math.sin(it.phase) * 14) * dt;
        it.rot += it.vrot * dt;
      } else {
        it.x += (it.vx + Math.sin(it.phase * 0.7) * 6) * dt;
        it.rot += dt * 1.8;
      }
      if (it.y > 4) {
        it.y += it.vy * dt;
        if (it.y <= 4) {
          it.y = 4;
          it.vy = 0;
          it.vx = 0;
          it.landedAt = it.life;
        }
      } else if (it.life - (it.landedAt || 0) > it.groundHold) {
        items.splice(i, 1);
        continue;
      }
      it.x = Math.max(20, Math.min(sw - 20, it.x));
      if (it.life > it.maxLife) items.splice(i, 1);
    }

    // Ambient mode/effort/status micro-particles
    const headBaseY = STAGE_H - (y + targetSize * 0.92);
    if (mode === 'aurora' && (state === 'idle' || state === 'walk' || state === 'sit') && clock - lastRainPing > 0.75) {
      lastRainPing = clock;
      pushParticle({
        kind: 'dust',
        x: PAD_X + x + (Math.random() - 0.5) * 28,
        y: headBaseY - 4,
        vx: (Math.random() - 0.5) * 26,
        vy: -24 - Math.random() * 14,
        g: 120,
        size: 2.2,
        color: 'rgba(186, 230, 253, 0.85)',
        life: 0,
        maxLife: 0.36
      });
    }
    if (mode === 'zerog' && state !== 'trip' && state !== 'typing' && clock - lastThrustPuff > 0.18) {
      lastThrustPuff = clock;
      pushParticle({
        kind: 'dust',
        x: PAD_X + x - facing * 12 + (Math.random() - 0.5) * 6,
        y: STAGE_H - y - 10,
        vx: -facing * 18 + (Math.random() - 0.5) * 10,
        vy: 18 + Math.random() * 12,
        g: 0,
        size: 2.6 + Math.random() * 1.8,
        color: 'rgba(125, 211, 252, 0.55)',
        life: 0,
        maxLife: 0.38
      });
    }
    if (effortLevel === 'xhigh' && clock - lastAuraSpark > 0.22) {
      lastAuraSpark = clock;
      pushParticle({
        kind: 'star',
        x: PAD_X + x + (Math.random() - 0.5) * 32,
        y: STAGE_H - y - Math.random() * (targetSize * 0.7),
        vx: (Math.random() - 0.5) * 14,
        vy: -38 - Math.random() * 24,
        g: -10,
        size: 2.6 + Math.random() * 2.2,
        rot: Math.random() * Math.PI,
        vrot: 4,
        color: Math.random() < 0.5 ? '#e879f9' : '#c084fc',
        life: 0,
        maxLife: 0.55
      });
    }
    if ((state === 'sit' || (effortLevel === 'low' && state === 'idle')) && clock - lastZzz > 1.35) {
      lastZzz = clock;
      spawnGlyph(PAD_X + x + facing * 14, headBaseY + 2, Math.random() < 0.5 ? 'z' : 'Z', '#c4b5fd', 10 + Math.random() * 3, 1.5, -22);
    }
    if (minQuotaPct != null && minQuotaPct < 30 && clock - lastSweat > 4.2) {
      lastSweat = clock;
      pushParticle({
        kind: 'sweat',
        x: PAD_X + x + facing * 14,
        y: headBaseY + 12,
        vx: facing * 3,
        vy: 16,
        g: 45,
        size: 4.2,
        color: '#38bdf8',
        life: 0,
        maxLife: 0.85
      });
      if ((clock - quotaBubbleAt) > 75 && Math.random() < 0.6) {
        quotaBubbleAt = clock;
        say(`💦 ${minQuotaPct}%`, '#38bdf8', 4.5);
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        particles.splice(i, 1);
        continue;
      }
      p.vy += (p.g || 0) * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.vrot) p.rot = (p.rot || 0) + p.vrot * dt;
    }

    if (state === 'dragged') {
      const targetX = dragViewportX - stageLeft + dragOffsetX;
      const targetY = groundY - (dragViewportY + dragOffsetY);
      dragVX = (targetX - x) * 10;
      x = Math.max(18, Math.min(sw - 18, targetX));
      y = Math.max(0, Math.min(STAGE_H - 36, targetY));
      if (Math.abs(dragVX) > 22) setFacing(dragVX > 0 ? 1 : -1);
      rotAngle = Math.max(-0.3, Math.min(0.3, -dragVX * 0.001));
      return;
    }

    // Typing peek state override (unless tripped, celebrating, or dragging)
    const isTyping = clock < typingActiveUntil;
    if (isTyping && state !== 'trip' && state !== 'celebrate' && state !== 'jump') {
      state = 'typing';
      vx = 0;
      if (y > 0) y = Math.max(0, y - 120 * dt);
      return;
    } else if (!isTyping && state === 'typing') {
      state = 'idle';
      stateTimer = 2.0;
    }

    // Gravity while airborne
    if (y > 0 || vy > 0) {
      vy -= 560 * dt;
      y += vy * dt;
      if (y > 44 && state !== 'trip' && !userDropped) {
        y = 44;
        if (vy > 0) vy = 0;
      }
      if (y <= 0) {
        const hardDrop = userDropped && vy < -260;
        userDropped = false;
        y = 0;
        vy = 0;
        squashX = 1.18;
        squashY = 0.84;
        burstDust(PAD_X + x, STAGE_H - 4, 4, 0);
        if (hardDrop && state !== 'trip') {
          triggerTrip(true);
        } else if (state === 'jump') {
          state = 'walk';
          stateTimer = 3.5 + Math.random() * 2.5;
        }
      }
    }

    const effortScale = effortLevel === 'low' ? 0.72 : (effortLevel === 'xhigh' ? 1.14 : 1.0);

    // State machine (calm, smooth, zero jitter!)
    if (state === 'trip') {
      vx *= Math.pow(0.08, dt);
      x += vx * dt;
      rotAngle *= Math.pow(0.18, dt);
      if (stateTimer <= 0) {
        state = 'idle';
        stateTimer = 1.8;
        vy = 105;
        squashX = 0.9;
        squashY = 1.12;
        rotAngle = 0;
      }
    } else if (state === 'celebrate') {
      if (y <= 0 && stateTimer > 0.7 && Math.sin(clock * 10) > 0.78) {
        vy = 128;
        squashX = 0.88;
        squashY = 1.14;
      }
      if (stateTimer <= 0) {
        state = 'walk';
        stateTimer = 4.2 + Math.random() * 3.5;
        vx = facing * 26 * effortScale;
      }
    } else if (state === 'think') {
      if (stateTimer <= 0) {
        state = 'walk';
        stateTimer = 4.2 + Math.random() * 3.5;
        vx = facing * 26 * effortScale;
      }
    } else {
      // Lock onto current target instead of constantly switching targets!
      if (!targetObj || !items.includes(targetObj)) {
        targetObj = pickNextTarget();
      }
      if (targetObj && chaseEnabled) {
        state = y > 0 ? 'jump' : 'chase';
        const dx = targetObj.x - x;
        if (Math.abs(dx) > 16) setFacing(dx > 0 ? 1 : -1);
        const chaseSpd = 74 * effortScale;
        if (Math.abs(dx) > 14) {
          vx = facing * chaseSpd;
          x += vx * dt;
          walkPhase += dt * 8.5;
        } else {
          vx = 0;
        }
        if (y <= 0 && clock - lastRunDust > 0.24 && Math.abs(vx) > 40 && mode !== 'zerog') {
          lastRunDust = clock;
          burstDust(PAD_X + x - facing * 10, STAGE_H - 4, 2, -facing);
        }
        if (Math.abs(dx) < 28 && y <= 0 && targetObj.y > 10 && targetObj.y < 82) {
          vy = 185;
          state = 'jump';
          squashX = 0.86;
          squashY = 1.15;
        }
        const dy = Math.abs(targetObj.y - (y + targetSize * 0.56));
        if (Math.abs(dx) < 26 && dy < 42) {
          const caught = targetObj;
          const idx = items.indexOf(caught);
          if (idx >= 0) items.splice(idx, 1);
          targetObj = null;
          const cx = PAD_X + caught.x;
          const cy = STAGE_H - caught.y - 6;
          if (caught.kind === 'sakura') {
            burstStars(cx, cy, 7, ['#fbcfe8', '#ffffff', '#f9a8d4', '#fde68a']);
            burstHearts(cx, cy - 8, 2);
          } else {
            burstStars(cx, cy, 9, [caught.color, caught.glow, '#ffffff', '#e879f9']);
            spawnGlyph(cx, cy - 10, '♪', caught.glow, 12, 1.0, -28);
          }
          state = 'celebrate';
          stateTimer = 0.9;
          vx = 0;
        }
      } else if (state === 'idle') {
        vx = 0;
        if (stateTimer <= 0) {
          const sitChance = effortLevel === 'low' ? 0.58 : 0.34;
          if (Math.random() < sitChance) {
            state = 'sit';
            stateTimer = effortLevel === 'low' ? (8 + Math.random() * 5) : (5.5 + Math.random() * 4.5);
          } else {
            state = 'walk';
            setFacing(Math.random() < 0.5 ? 1 : -1, true);
            vx = facing * (22 + Math.random() * 10) * effortScale;
            stateTimer = 4.5 + Math.random() * 4.5;
          }
        }
      } else if (state === 'sit') {
        vx = 0;
        if (stateTimer <= 0) {
          state = 'walk';
          setFacing(Math.random() < 0.5 ? 1 : -1, true);
          vx = facing * (22 + Math.random() * 10) * effortScale;
          stateTimer = 4.5 + Math.random() * 4.5;
        }
      } else {
        state = 'walk';
        if (Math.abs(vx) < 10) vx = facing * 24 * effortScale;
        x += vx * dt;
        walkPhase += dt * 4.8 * effortScale;
        if (stateTimer <= 0) {
          if (Math.random() < 0.45) {
            state = 'idle';
            stateTimer = 2.6 + Math.random() * 3.0;
          } else {
            setFacing(-facing, true);
            vx = facing * (22 + Math.random() * 10) * effortScale;
            stateTimer = 4.5 + Math.random() * 4.5;
          }
        }
      }
    }

    const pad = Math.max(24, targetSize * 0.45);
    if (x < pad) {
      x = pad;
      setFacing(1, true);
      if (state === 'walk') vx = Math.abs(vx) || 24;
    } else if (x > sw - pad) {
      x = sw - pad;
      setFacing(-1, true);
      if (state === 'walk') vx = -(Math.abs(vx) || 24);
    }
  }

  function drawFourPointStar(cx, cy, r, fill, alpha = 1, rot = 0) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = fill;
    ctx.beginPath();
    const inner = r * 0.32;
    for (let i = 0; i < 8; i++) {
      const ang = (Math.PI / 4) * i;
      const rad = i % 2 === 0 ? r : inner;
      const px = Math.cos(ang) * rad;
      const py = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  function drawHeart(cx, cy, s, fill, alpha = 1) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(cx, cy);
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.45);
    ctx.bezierCurveTo(-s * 1.1, -s * 0.15, -s * 0.7, -s * 1.0, 0, -s * 0.35);
    ctx.bezierCurveTo(s * 0.7, -s * 1.0, s * 1.1, -s * 0.15, 0, s * 0.45);
    ctx.fill();
    ctx.restore();
  }

  function drawSakuraPetal(it) {
    const cx = PAD_X + it.x;
    const cy = STAGE_H - it.y - 4;
    const tilt = 0.55 + Math.abs(Math.sin(it.phase)) * 0.45;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(it.rot);
    ctx.scale(1, tilt);
    const s = it.size;
    ctx.beginPath();
    ctx.moveTo(0, s * 0.8);
    ctx.bezierCurveTo(-s * 0.9, s * 0.1, -s * 0.8, -s * 0.9, -s * 0.15, -s * 0.65);
    ctx.lineTo(0, -s * 0.35);
    ctx.lineTo(s * 0.15, -s * 0.65);
    ctx.bezierCurveTo(s * 0.8, -s * 0.9, s * 0.9, s * 0.1, 0, s * 0.8);
    ctx.closePath();
    ctx.fillStyle = it.light ? '#fff1f5' : '#f9a8d4';
    ctx.shadowColor = 'rgba(244, 114, 182, 0.55)';
    ctx.shadowBlur = 6;
    ctx.fill();
    ctx.strokeStyle = 'rgba(244, 114, 182, 0.6)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.restore();
  }

  function drawTokenOrb(it) {
    const cx = PAD_X + it.x;
    const cy = STAGE_H - it.y - 6;
    const pulse = 1 + Math.sin(it.phase * 1.6) * 0.14;
    ctx.save();
    ctx.shadowColor = it.color;
    ctx.shadowBlur = 12;
    drawFourPointStar(cx, cy, it.size * 1.25 * pulse, it.color, 0.9, it.rot);
    drawFourPointStar(cx, cy, it.size * 0.6 * pulse, it.core, 0.95, it.rot);
    ctx.restore();
  }

  function drawModelAndEffortAuras(footX, posY, drawH) {
    const bodyCy = posY - drawH * 0.5;
    const headCy = posY - drawH - 4;

    // 1. XHigh / High thinking effort power aura behind her
    if (effortLevel === 'xhigh') {
      ctx.save();
      const pulse = 0.9 + Math.sin(clock * 8) * 0.12;
      const g = ctx.createRadialGradient(footX, bodyCy, 4, footX, bodyCy, drawH * 0.78 * pulse);
      g.addColorStop(0, 'rgba(232, 121, 249, 0.34)');
      g.addColorStop(0.55, 'rgba(168, 85, 247, 0.18)');
      g.addColorStop(1, 'rgba(168, 85, 247, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(footX, bodyCy, drawH * 0.56 * pulse, drawH * 0.74 * pulse, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    } else if (effortLevel === 'high') {
      ctx.save();
      const g = ctx.createRadialGradient(footX, bodyCy, 4, footX, bodyCy, drawH * 0.62);
      g.addColorStop(0, 'rgba(251, 191, 36, 0.18)');
      g.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(footX, bodyCy, drawH * 0.62, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // 2. Model family head halo / companions
    if (modelFamily === 'neon') {
      // Electric cyan arc halo
      ctx.save();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.85)';
      ctx.shadowColor = '#38bdf8';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i <= 10; i++) {
        const ang = Math.PI + (i / 10) * Math.PI;
        const jit = Math.sin(clock * 22 + i * 2.1) * 2.2;
        const px = footX + Math.cos(ang) * (18 + jit * 0.5);
        const py = headCy + 8 + Math.sin(ang) * (6 + jit);
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
      ctx.restore();
    } else if (modelFamily === 'hydrogen') {
      // Warm golden solar corona ring
      ctx.save();
      ctx.strokeStyle = 'rgba(253, 224, 71, 0.85)';
      ctx.shadowColor = '#f59e0b';
      ctx.shadowBlur = 10;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.ellipse(footX, headCy + 5, 16, 4.5, 0, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = 0; i < 6; i++) {
        const a = clock * 1.4 + (i * Math.PI * 2) / 6;
        const rx = footX + Math.cos(a) * 19;
        const ry = headCy + 5 + Math.sin(a) * 6;
        drawFourPointStar(rx, ry, 3.0, '#fef08a', 0.85, a);
      }
      ctx.restore();
    } else if (modelFamily === 'claude') {
      // Soft pink-violet twinkling star sparkles
      for (let i = 0; i < 3; i++) {
        const a = clock * 2.0 + (i * Math.PI * 2) / 3;
        const sx = footX + Math.cos(a) * 20;
        const sy = headCy + 6 + Math.sin(a * 1.4) * 5;
        drawFourPointStar(sx, sy, 3.8 + Math.sin(clock * 5 + i) * 0.8, i % 2 === 0 ? '#f472b6' : '#c084fc', 0.9, a);
      }
    } else if (modelFamily === 'orchestrator') {
      // Two tiny orbiting companion orbs
      for (let i = 0; i < 2; i++) {
        const a = clock * 2.6 + i * Math.PI;
        const ox = footX + Math.cos(a) * 28;
        const oy = bodyCy - 4 + Math.sin(a * 1.8) * 7;
        ctx.save();
        ctx.shadowColor = i === 0 ? '#38bdf8' : '#e879f9';
        ctx.shadowBlur = 10;
        ctx.fillStyle = i === 0 ? '#bae6fd' : '#f5d0fe';
        ctx.beginPath();
        ctx.arc(ox, oy, 3.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    // 3. Cache Hit >= 90% orbiting ice-blue shield crystals
    if (hasInput && cachePct != null && cachePct >= 90) {
      ctx.save();
      ctx.strokeStyle = 'rgba(125, 211, 252, 0.25)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.ellipse(footX, bodyCy, 29, 14, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      for (let i = 0; i < 2; i++) {
        const a = -clock * 2.2 + i * Math.PI;
        const cx = footX + Math.cos(a) * 29;
        const cy = bodyCy + Math.sin(a) * 14;
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(clock * 2 + i);
        ctx.fillStyle = '#bae6fd';
        ctx.strokeStyle = '#38bdf8';
        ctx.lineWidth = 0.9;
        ctx.shadowColor = '#38bdf8';
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.moveTo(0, -5);
        ctx.lineTo(3.5, 0);
        ctx.lineTo(0, 5);
        ctx.lineTo(-3.5, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  function drawSpeechBubble(footX, posY, drawH) {
    if (!bubble) return;
    const t = bubble.life / bubble.maxLife;
    const alpha = t < 0.08 ? (t / 0.08) : (t > 0.8 ? Math.max(0, (1 - t) / 0.2) : 1);
    const lift = t * 4;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.font = '600 11.5px "Segoe UI Emoji", "Segoe UI", sans-serif';
    const textW = ctx.measureText(bubble.text).width;
    const bw = Math.round(Math.max(34, textW + 20));
    const bh = 23;
    let bx = Math.round(footX - bw / 2);
    bx = Math.max(PAD_X - 8, Math.min(cWidth - PAD_X - bw + 8, bx));
    const by = Math.max(6, Math.round(posY - drawH - 34 - lift));

    ctx.fillStyle = 'rgba(20, 14, 34, 0.88)';
    ctx.strokeStyle = bubble.color;
    ctx.lineWidth = 1.2;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
    ctx.shadowBlur = 10;
    const r = 10;
    ctx.beginPath();
    ctx.moveTo(bx + r, by);
    ctx.lineTo(bx + bw - r, by);
    ctx.quadraticCurveTo(bx + bw, by, bx + bw, by + r);
    ctx.lineTo(bx + bw, by + bh - r);
    ctx.quadraticCurveTo(bx + bw, by + bh, bx + bw - r, by + bh);
    // Tail pointing toward her head
    const tailX = Math.max(bx + 12, Math.min(bx + bw - 12, footX));
    ctx.lineTo(tailX + 4, by + bh);
    ctx.lineTo(tailX, by + bh + 5);
    ctx.lineTo(tailX - 4, by + bh);
    ctx.lineTo(bx + r, by + bh);
    ctx.quadraticCurveTo(bx, by + bh, bx, by + bh - r);
    ctx.lineTo(bx, by + r);
    ctx.quadraticCurveTo(bx, by, bx + r, by);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bubble.text, bx + bw / 2, by + bh / 2 + 0.5);
    ctx.restore();
  }

  function pickTile() {
    if (!locoReady) return null;
    if (state === 'celebrate' && reactReady && reactTiles[0]) return { tile: reactTiles[0], kind: 'react' };
    if (state === 'trip' && reactReady && reactTiles[1]) return { tile: reactTiles[1], kind: 'trip' };
    if (state === 'typing' && modeReady && modeTiles[3]) return { tile: modeTiles[3], kind: 'peek' };
    if (state === 'sit' && reactReady && reactTiles[2]) return { tile: reactTiles[2], kind: 'react' };
    if (state === 'think' && reactReady && reactTiles[3]) return { tile: reactTiles[3], kind: 'react' };
    if (state === 'jump' || state === 'dragged') {
      if (mode === 'zerog' && modeReady && modeTiles[1]) return { tile: modeTiles[1], kind: 'mode' };
      return { tile: locoTiles[3] || locoTiles[2] || locoTiles[0], kind: 'loco' };
    }
    // Mode signature outfits while patrolling/idling!
    if (mode === 'aurora' && modeReady && modeTiles[0] && (state === 'idle' || state === 'walk')) {
      return { tile: modeTiles[0], kind: 'umbrella' };
    }
    if (mode === 'zerog' && modeReady && modeTiles[1] && (state === 'idle' || state === 'walk' || state === 'chase')) {
      return { tile: modeTiles[1], kind: 'zerog' };
    }
    if (mode === 'sakura' && modeReady && modeTiles[2] && (state === 'idle' || state === 'walk') && Math.sin(clock * 0.45) > -0.25) {
      return { tile: modeTiles[2], kind: 'petal' };
    }
    if (state === 'chase') {
      const frame = Math.floor(walkPhase / 1.4) % 2;
      return { tile: (frame === 0 ? locoTiles[2] : locoTiles[1]) || locoTiles[0], kind: 'loco' };
    }
    if (state === 'walk') {
      const frame = Math.floor(walkPhase / 1.8) % 2;
      return { tile: (frame === 0 ? locoTiles[1] : locoTiles[0]) || locoTiles[0], kind: 'loco' };
    }
    return { tile: locoTiles[0], kind: 'loco' };
  }

  function render() {
    if (!stageValid || !enabled) return;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cWidth, cHeight);

    for (const it of items) {
      if (it.kind === 'sakura') drawSakuraPetal(it);
      else drawTokenOrb(it);
    }

    const footX = PAD_X + x;
    const footY = STAGE_H - 2;
    const zeroGHover = (mode === 'zerog' && state !== 'trip' && state !== 'typing' && state !== 'dragged') ? (9 + Math.sin(clock * 2.1) * 4.5) : 0;
    const totalY = y + zeroGHover;

    const shadowAlpha = Math.max(0.07, 0.34 - totalY * 0.0028);
    const shadowW = state === 'trip' ? targetSize * 0.56 : Math.max(10, targetSize * (0.31 - totalY * 0.0012));
    ctx.save();
    ctx.fillStyle = `rgba(18, 8, 34, ${shadowAlpha})`;
    ctx.beginPath();
    ctx.ellipse(footX, footY, shadowW, state === 'trip' ? 4.5 : 3.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    const picked = pickTile();
    let drawnH = targetSize;
    if (picked?.tile) {
      const { tile, kind } = picked;
      const baseScale = targetSize / Math.max(1, refHeight);
      const mult = kind === 'trip' ? 1.2 : (kind === 'umbrella' ? 1.16 : (kind === 'peek' ? 0.88 : 1.0));
      const scale = baseScale * mult;
      const drawW = tile.w * scale;
      const drawH = tile.h * scale;
      drawnH = drawH;
      const walkBob = (mode === 'zerog' ? 0 : (state === 'walk' ? Math.abs(Math.sin(walkPhase)) * 2.4 : (state === 'chase' ? Math.abs(Math.sin(walkPhase)) * 3.4 : 0)));
      const breath = (state === 'idle' || state === 'sit' || state === 'think' || state === 'typing') ? Math.sin(clock * 2.8) * 0.025 : 0;
      const sy = squashY + breath;
      const sx = squashX - breath * 0.5;
      const posY = footY - totalY - walkBob + (kind === 'peek' ? 4 : 0);

      drawModelAndEffortAuras(footX, posY, drawH);

      ctx.save();
      ctx.translate(footX, posY);
      if (rotAngle) ctx.rotate(rotAngle);
      ctx.scale(facing * sx, sy);
      ctx.shadowColor = state === 'celebrate' ? 'rgba(253, 224, 71, 0.55)'
        : (state === 'trip' ? 'rgba(251, 113, 133, 0.45)'
          : (effortLevel === 'xhigh' ? 'rgba(232, 121, 249, 0.52)' : 'rgba(167, 139, 250, 0.32)'));
      ctx.shadowBlur = state === 'celebrate' || effortLevel === 'xhigh' ? 12 : 6;
      ctx.drawImage(tile.canvas, -drawW / 2, -drawH + 2, drawW, drawH);
      ctx.restore();

      const hitW = Math.round(Math.max(36, Math.min(82, drawW * 0.92)));
      const hitH = Math.round(Math.max(32, Math.min(86, drawH * 0.95)));
      const hitLeft = Math.round(stageLeft + x - hitW / 2);
      const hitTop = Math.round(groundY - totalY - walkBob - hitH + 2);
      const hSig = `${hitLeft},${hitTop},${hitW},${hitH},${pointerDown ? 1 : 0}`;
      if (hSig !== lastHitSig) {
        lastHitSig = hSig;
        hit.style.left = `${hitLeft}px`;
        hit.style.top = `${hitTop}px`;
        hit.style.width = `${hitW}px`;
        hit.style.height = `${hitH}px`;
        hit.style.cursor = pointerDown ? 'grabbing' : 'grab';
      }

      if (state === 'trip') {
        const orbitCx = footX + facing * (drawW * 0.2);
        const orbitCy = posY - drawH * 0.85;
        ctx.save();
        ctx.strokeStyle = 'rgba(253, 230, 138, 0.48)';
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.ellipse(orbitCx, orbitCy, 16, 5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
        for (let i = 0; i < 3; i++) {
          const a = clock * 4.8 + (i * Math.PI * 2) / 3;
          drawFourPointStar(orbitCx + Math.cos(a) * 16, orbitCy + Math.sin(a) * 5, 4.5, i === 0 ? '#fde047' : '#f9a8d4', 0.95, a);
        }
      }

      if (state === 'think') {
        const scx = footX + facing * 14;
        const scy = posY - drawH - 4 + Math.sin(clock * 4) * 2.5;
        drawFourPointStar(scx, scy, 5.5, '#7dd3fc', 0.92, clock * 2.4);
      }

      drawSpeechBubble(footX, posY, drawnH);
    }

    for (const p of particles) {
      const alpha = Math.max(0, 1 - p.life / p.maxLife);
      if (p.kind === 'star') {
        drawFourPointStar(p.x, p.y, p.size * (0.65 + alpha * 0.5), p.color, alpha, p.rot || 0);
      } else if (p.kind === 'heart') {
        drawHeart(p.x, p.y, p.size * (0.7 + (1 - alpha) * 0.35), p.color, alpha);
      } else if (p.kind === 'sweat') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y - p.size * 1.1);
        ctx.quadraticCurveTo(p.x + p.size * 0.9, p.y + p.size * 0.2, p.x, p.y + p.size);
        ctx.quadraticCurveTo(p.x - p.size * 0.9, p.y + p.size * 0.2, p.x, p.y - p.size * 1.1);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'dust') {
        ctx.save();
        ctx.globalAlpha = alpha * 0.72;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.75 + (1 - alpha) * 0.6), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (p.kind === 'glyph') {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `bold ${p.size}px "Segoe UI", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(20, 8, 30, 0.82)';
        ctx.strokeText(p.glyph, p.x, p.y);
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.fillText(p.glyph, p.x, p.y);
        ctx.restore();
      }
    }

    ctx.restore();
  }

  function frame(ts) {
    raf = 0;
    if (disposed || !enabled || !stageValid || document.hidden) return;
    if (inFrame) return;
    inFrame = true;
    try {
      if (!lastTs) lastTs = ts;
      const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
      if (ts > lastTs || dt > 0) {
        lastTs = ts;
        clock += dt;
        updatePhysics(dt);
        render();
      }
    } finally {
      inFrame = false;
    }
    if (!disposed && enabled && stageValid && !document.hidden && !raf) {
      raf = requestAnimationFrame(frame);
    }
  }

  function ensureRunning() {
    if (disposed || !enabled || !stageValid || document.hidden || !locoReady) {
      if (raf) { cancelAnimationFrame(raf); raf = 0; }
      canvas.style.display = 'none';
      hit.style.display = 'none';
      return;
    }
    canvas.style.display = 'block';
    hit.style.display = 'block';
    if (!raf && !inFrame) {
      lastTs = 0;
      raf = requestAnimationFrame(frame);
    }
  }

  function setStage(rect, snowClearance = 0) {
    if (!rect || rect.width < 120) {
      stageValid = false;
      ensureRunning();
      return;
    }
    const nextLeft = Math.round(rect.left);
    const nextRight = Math.round(rect.right);
    const nextGround = Math.round(rect.top - snowClearance + (snowClearance > 0 ? 4 : 1));
    const sw = Math.max(80, nextRight - nextLeft);
    const nw = sw + PAD_X * 2;
    const nh = STAGE_H;
    const nextDpr = Math.min(2, window.devicePixelRatio || 1);

    if (nw !== cWidth || nh !== cHeight || nextDpr !== dpr) {
      cWidth = nw;
      cHeight = nh;
      dpr = nextDpr;
      canvas.width = Math.round(nw * dpr);
      canvas.height = Math.round(nh * dpr);
      canvas.style.width = `${nw}px`;
      canvas.style.height = `${nh}px`;
    }

    const oldW = stageWidth();
    stageLeft = nextLeft;
    stageRight = nextRight;
    groundY = nextGround;
    stageValid = true;
    if (oldW > 80 && Math.abs(sw - oldW) > 10) {
      x = Math.max(24, Math.min(sw - 24, x));
    } else if (x <= 0 || x >= sw) {
      x = sw * 0.52;
    }

    canvas.style.left = `${stageLeft - PAD_X}px`;
    canvas.style.top = `${groundY - STAGE_H + 2}px`;
    ensureRunning();
  }

  hit.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !enabled || !stageValid) return;
    e.preventDefault();
    e.stopPropagation();
    pointerDown = true;
    pointerMoved = false;
    pointerId = e.pointerId;
    dragStartX = e.clientX;
    dragStartY = e.clientY;
    dragViewportX = e.clientX;
    dragViewportY = e.clientY;
    dragOffsetX = (stageLeft + x) - e.clientX;
    dragOffsetY = (groundY - y) - e.clientY;
    hit.setPointerCapture?.(e.pointerId);
    lastHitSig = '';
  });

  hit.addEventListener('pointermove', e => {
    if (!pointerDown || e.pointerId !== pointerId) return;
    dragViewportX = e.clientX;
    dragViewportY = e.clientY;
    if (!pointerMoved && Math.hypot(e.clientX - dragStartX, e.clientY - dragStartY) > 6) {
      pointerMoved = true;
      state = 'dragged';
      vy = 0;
      vx = 0;
      squashX = 0.92;
      squashY = 1.1;
    }
  });

  const endPointer = e => {
    if (!pointerDown || (e.pointerId != null && e.pointerId !== pointerId)) return;
    pointerDown = false;
    lastHitSig = '';
    if (e.pointerId != null) hit.releasePointerCapture?.(e.pointerId);
    if (pointerMoved) {
      state = 'jump';
      userDropped = y > 85;
      vy = 0;
    } else {
      triggerCelebrate(true, true);
    }
  };
  hit.addEventListener('pointerup', endPointer);
  hit.addEventListener('pointercancel', endPointer);

  const onVisibility = () => ensureRunning();
  document.addEventListener('visibilitychange', onVisibility);

  return {
    setLocomotionAtlas: url => loadAtlas(url, 'loco'),
    setReactionsAtlas: url => loadAtlas(url, 'react'),
    setModesAtlas: url => loadAtlas(url, 'mode'),
    setConfig(cfg = {}) {
      const prevMode = mode;
      if (typeof cfg.enabled === 'boolean') enabled = cfg.enabled;
      if (typeof cfg.chase === 'boolean') chaseEnabled = cfg.chase;
      if (typeof cfg.mode === 'string') mode = cfg.mode;
      if (Number.isFinite(cfg.size)) targetSize = Math.max(40, Math.min(80, Math.round(cfg.size)));
      if (enabled && cfg.announceMode && mode !== prevMode) {
        const lines = {
          aurora: '☔',
          zerog: '🚀',
          sakura: '🌸'
        };
        if (lines[mode]) say(lines[mode], FAMILY_COLORS[modelFamily], 3.8, true);
      }
      ensureRunning();
    },
    setMood({ family, effort, announce } = {}) {
      const prevEffort = effortLevel;
      if (typeof family === 'string' && family) modelFamily = family;
      if (typeof effort === 'string' && effort) effortLevel = effort;
      if (announce && effort && effort !== prevEffort) {
        if (effort === 'xhigh') say('⚡ XHigh', '#e879f9', 3.8, true);
        else if (effort === 'low') say('💤 Low', '#7dd3fc', 3.8, true);
      }
    },
    setTelemetry({ cachePct: cp, hasInput: hi, minQuotaPct: mq } = {}) {
      if (Number.isFinite(cp)) cachePct = cp;
      if (typeof hi === 'boolean') hasInput = hi;
      if (mq === null || Number.isFinite(mq)) minQuotaPct = mq;
    },
    notifyTyping() {
      if (!enabled || !stageValid) return;
      typingActiveUntil = clock + 2.2;
      if ((clock - typingBubbleAt) > 30 && Math.random() < 0.65) {
        typingBubbleAt = clock;
        say(pickOne(['(・ω・?)', '👀', '(´-ω-`)']), '#c084fc', 3.8);
      }
    },
    setStage,
    consumeTokenUsage,
    celebrate: (hearts = true, force = false) => triggerCelebrate(hearts, force),
    trip: () => triggerTrip(true),
    dropSakura: () => { nextChaseReadyAt = 0; spawnItem('sakura', 'neon', 3, true); },
    dropToken: (tier = 'neon') => { nextChaseReadyAt = 0; spawnItem('token', tier, 2, true); },
    say: (text, color) => say(text, color, 4.2, true),
    getDiagnostics: () => ({
      enabled,
      ready: locoReady && reactReady,
      locoReady,
      reactReady,
      modeReady,
      state,
      mode,
      modelFamily,
      effortLevel,
      cachePct,
      minQuotaPct,
      size: targetSize,
      x: Math.round(x),
      y: Math.round(y),
      items: items.length,
      particles: particles.length,
      bubble: bubble?.text || null,
      stageValid
    }),
    dispose() {
      disposed = true;
      if (raf) cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisibility);
      canvas.remove();
      hit.remove();
    }
  };
}
