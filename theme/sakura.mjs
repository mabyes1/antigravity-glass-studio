// Self-contained Tokyo Sakura Rain 3D Fluttering Petal Engine.
// Authentic notched sakura petal geometry, 3D aerodynamic tumble/flutter,
// depth-of-field blur foreground petals, mouse breeze interaction,
// and live Token-triggered Sakura Blizzards (櫻吹雪)!
export function createSakuraLayer(container, scenes = []) {
  const fps = 24;
  const maxWidth = 1920;
  const maxHeight = 1200;
  const tau = Math.PI * 2;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const fallbackScenes = [{
    id: 'meguro-night',
    light: false,
    palette: { bgTop: '#160b18', bgBot: '#09060e', wind: [255, 198, 224] }
  }];
  const sceneList = Array.isArray(scenes) && scenes.length ? scenes : fallbackScenes;

  // Color variants for notched sakura petals (pink, blush, snow-white, plus token-boosted tints)
  const PETAL_PALETTES = {
    pink:     ['#ffbfd9', '#f78cb8', '#ffe4f0'],
    blush:    ['#ffd7e8', '#f9a8cb', '#fff1f7'],
    white:    ['#fff9fc', '#f2dce8', '#ffffff'],
    neon:     ['#ff9cd4', '#e879f9', '#fff0fa'],
    hydrogen: ['#ffe0a8', '#ffb380', '#fff7e6'],
    flash:    ['#ffffff', '#d8f8ee', '#ffffff']
  };

  let active = false;
  let motion = true;
  let disposed = false;
  let mouseWind = true;
  let sceneId = sceneList[0].id;
  let ambientCount = 46;
  let canvas = null;
  let plate = null;
  let ctx = null;
  let observer = null;
  let timer = null;
  let lastTick = 0;
  let time = 0;
  let frames = 0;
  let drawTime = 0;
  let gustStrength = 0;
  let pointer = { x: 0.5, y: 0.5, vx: 0, vy: 0, active: false };
  let seed = 55109;
  const backdropCache = new Map();
  const petalSprites = new Map(); // key -> offscreen shaded notched sakura petal canvas
  const tokenRemainder = { neon: 0, hydrogen: 0, flash: 0, other: 0 };

  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const currentScene = () => sceneList.find(s => s.id === sceneId) || sceneList[0];

  // Pre-render crisp, organically shaded notched cherry blossom petals once
  function getPetalSprite(variant) {
    if (petalSprites.has(variant)) return petalSprites.get(variant);
    const baseKey = variant.replace(/-light$/, '');
    const cols = PETAL_PALETTES[baseKey] || PETAL_PALETTES.pink;
    const c = document.createElement('canvas');
    c.width = 44;
    c.height = 52;
    const g = c.getContext('2d');
    g.translate(22, 26);

    // Classic notched Japanese cherry blossom petal curve (base at bottom, delicate V-notch at tip)
    g.beginPath();
    g.moveTo(0, 19);
    g.bezierCurveTo(-15, 11, -18, -6, -9, -18);
    g.quadraticCurveTo(-4, -22, 0, -14); // authentic sakura V-notch!
    g.quadraticCurveTo(4, -22, 9, -18);
    g.bezierCurveTo(18, -6, 15, 11, 0, 19);
    g.closePath();

    const grad = g.createLinearGradient(-10, -18, 8, 19);
    grad.addColorStop(0, cols[2]);
    grad.addColorStop(0.55, cols[0]);
    grad.addColorStop(1, cols[1]);
    g.fillStyle = grad;
    g.fill();

    // Delicate inner petal vein highlight
    g.strokeStyle = 'rgba(255,255,255,0.45)';
    g.lineWidth = 0.9;
    g.beginPath();
    g.moveTo(0, 16);
    g.quadraticCurveTo(-2, 0, -3, -11);
    g.moveTo(0, 16);
    g.quadraticCurveTo(2, 0, 3, -11);
    g.stroke();

    // Soft translucent rim (warm rose edge in light mode so petals pop against bright daytime blossoms)
    g.strokeStyle = variant.endsWith('-light') ? 'rgba(176,66,112,0.42)' : 'rgba(255,255,255,0.38)';
    g.lineWidth = variant.endsWith('-light') ? 1.15 : 0.8;
    g.stroke();

    petalSprites.set(variant, c);
    return c;
  }

  let ambientPetals = [];
  const tokenPetals = [];
  const windRibbons = [];

  function pickAmbientVariant() {
    const r = rand();
    return r < 0.42 ? 'pink' : r < 0.74 ? 'blush' : 'white';
  }

  function makePetal(randomPos = true, opts = {}) {
    const depth = opts.depth ?? rand(); // 0 = far tiny, 1 = close foreground
    const isClose = depth > 0.88;
    const size = isClose ? (18 + rand() * 14) : (6.5 + depth * 10.5);
    const variant = opts.variant || pickAmbientVariant();
    return {
      x: opts.x ?? (randomPos ? rand() : (rand() < 0.65 ? rand() * 1.15 : 1.02 + rand() * 0.14)),
      y: opts.y ?? (randomPos ? rand() : (-0.06 - rand() * 0.16)),
      depth,
      size,
      variant,
      glow: Boolean(opts.glow),
      vx: opts.vx ?? (-(0.022 + depth * 0.048) - rand() * 0.025),
      vy: opts.vy ?? (0.042 + depth * 0.065 + rand() * 0.028),
      rot: rand() * tau,
      vrot: (rand() - 0.5) * 2.4,
      flip: rand() * tau,
      vflip: 1.8 + rand() * 2.8,
      swayPhase: rand() * tau,
      swayFreq: 1.2 + rand() * 1.6,
      swayAmp: 0.018 + rand() * 0.026,
      alpha: isClose ? (0.48 + rand() * 0.22) : (0.58 + depth * 0.36),
      life: opts.life ?? Infinity,
      age: 0
    };
  }

  function syncAmbient() {
    while (ambientPetals.length < ambientCount) ambientPetals.push(makePetal(true));
    if (ambientPetals.length > ambientCount) ambientPetals.length = ambientCount;
  }
  syncAmbient();

  function addWindRibbon(label = '', rgb = null) {
    const pal = currentScene().palette;
    windRibbons.push({
      progress: 0,
      yBase: 0.28 + rand() * 0.34,
      amp: 0.06 + rand() * 0.05,
      phase: rand() * tau,
      rgb: rgb || pal.wind || [255, 206, 230],
      label
    });
    if (windRibbons.length > 8) windRibbons.shift();
  }

  // Trigger a lush Token-driven Sakura Blizzard (櫻吹雪)!
  function spawnSakuraStorm(tier = 'neon', count = 34, label = '') {
    const variantPool = tier === 'neon'
      ? ['neon', 'pink', 'blush', 'white']
      : tier === 'hydrogen'
        ? ['hydrogen', 'blush', 'white', 'pink']
        : tier === 'flash'
          ? ['flash', 'white', 'blush']
          : ['pink', 'blush', 'white'];
    const cap = Math.max(0, 220 - tokenPetals.length);
    const toSpawn = Math.min(count, cap);
    gustStrength = Math.min(2.2, gustStrength + 1.15);

    for (let i = 0; i < toSpawn; i++) {
      const fromRight = rand() < 0.58;
      const depth = 0.25 + rand() * 0.75;
      const variant = variantPool[i % variantPool.length];
      tokenPetals.push(makePetal(false, {
        x: fromRight ? (1.02 + rand() * 0.24) : (0.12 + rand() * 0.95),
        y: fromRight ? (rand() * 0.75) : (-0.04 - rand() * 0.22),
        depth,
        variant,
        glow: i % 3 === 0,
        vx: -(0.12 + rand() * 0.16) * (0.65 + depth * 0.55),
        vy: (0.06 + rand() * 0.10) * (0.65 + depth * 0.55),
        life: 8.5 + rand() * 4.5
      }));
    }
    if (label) {
      const rgb = tier === 'hydrogen' ? [255, 214, 148] : tier === 'flash' ? [220, 255, 242] : [255, 194, 226];
      addWindRibbon(label, rgb);
    }
    if (active && !timer && shouldRun()) sync();
  }

  function bake() {
    if (!plate) return;
    const c = plate.getContext('2d');
    const w = plate.width;
    const h = plate.height;
    const sc = currentScene();
    const pal = sc.palette;

    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, pal.bgTop);
    sky.addColorStop(1, pal.bgBot);
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);

    const img = backdropCache.get(sceneId);
    if (img && img.complete && img.naturalWidth > 0) {
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * scale;
      const ih = img.naturalHeight * scale;
      c.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
      c.fillStyle = sc.light ? 'rgba(255,244,248,0.12)' : 'rgba(10,5,14,0.18)';
      c.fillRect(0, 0, w, h);
    }

    const vig = c.createRadialGradient(w * 0.5, h * 0.45, h * 0.24, w * 0.5, h * 0.45, w * 0.88);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, sc.light ? 'rgba(62,24,42,0.14)' : 'rgba(8,3,12,0.44)');
    c.fillStyle = vig;
    c.fillRect(0, 0, w, h);
  }

  function stepAndPaintPetal(p, w, h, unit, dt, windX, windY, isToken) {
    p.age += dt;
    const flutter = Math.sin(time * p.swayFreq + p.swayPhase);
    const gustFactor = 0.65 + p.depth * 0.7;

    // Mouse breeze gently swirls petals near cursor
    if (mouseWind && pointer.active) {
      const dx = p.x - pointer.x;
      const dy = p.y - pointer.y;
      const d2 = dx * dx + dy * dy;
      if (d2 > 0.0002 && d2 < 0.025) {
        const force = (0.025 - d2) * 18 * dt;
        p.x += (pointer.vx * 0.4 + dx * 2.2) * force;
        p.y += (pointer.vy * 0.4 + dy * 1.8) * force;
        p.vrot += (pointer.vx > 0 ? 1 : -1) * 0.15;
      }
    }

    p.x += (p.vx + windX * gustFactor + flutter * p.swayAmp) * dt;
    p.y += (p.vy + windY * gustFactor + Math.cos(time * p.swayFreq * 0.7 + p.swayPhase) * 0.012) * dt;
    p.rot += (p.vrot + gustStrength * 1.2) * dt;
    p.flip += p.vflip * dt;

    if (!isToken) {
      if (p.y > 1.07 || p.x < -0.14) {
        Object.assign(p, makePetal(false, { depth: p.depth }));
      }
      if (p.x > 1.2) p.x = -0.05;
    } else if (p.age > p.life || p.y > 1.12 || p.x < -0.18) {
      return false;
    }

    const isLight = currentScene().light === true;
    const sprite = getPetalSprite(isLight ? `${p.variant}-light` : p.variant);
    const px = p.x * w;
    const py = p.y * h;
    const sz = p.size * unit;
    const scaleX = 0.24 + 0.76 * Math.abs(Math.cos(p.flip));
    const scaleY = 0.55 + 0.45 * Math.abs(Math.sin(p.flip * 0.7 + p.swayPhase));
    const fade = isToken ? Math.min(1, p.age * 3, (p.life - p.age) * 0.7) : 1;

    ctx.save();
    ctx.globalAlpha = clamp(p.alpha * fade, 0, 1);
    ctx.translate(px, py);
    ctx.rotate(p.rot);
    if (p.glow) {
      const gr = sz * 1.25;
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, gr);
      g.addColorStop(0, 'rgba(255,214,236,0.42)');
      g.addColorStop(1, 'rgba(255,214,236,0)');
      ctx.fillStyle = g;
      ctx.fillRect(-gr, -gr, gr * 2, gr * 2);
    }
    ctx.scale(scaleX, scaleY);
    ctx.drawImage(sprite, -sz * 0.55, -sz * 0.65, sz * 1.1, sz * 1.3);
    ctx.restore();
    return true;
  }

  function drawWindRibbons(w, h, dt) {
    for (let i = windRibbons.length - 1; i >= 0; i--) {
      const r = windRibbons[i];
      r.progress += dt * 0.55;
      if (r.progress >= 1.25) { windRibbons.splice(i, 1); continue; }
      const alpha = Math.sin(clamp(r.progress, 0, 1) * Math.PI) * 0.48;
      if (alpha <= 0.01) continue;

      const headX = (1.12 - r.progress * 1.32) * w;
      const tailLen = w * 0.36;
      ctx.save();
      ctx.lineCap = 'round';
      const grad = ctx.createLinearGradient(headX, 0, headX + tailLen, 0);
      grad.addColorStop(0, `rgba(${r.rgb.join(',')},0)`);
      grad.addColorStop(0.28, `rgba(${r.rgb.join(',')},${alpha.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${r.rgb.join(',')},0)`);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (let s = 0; s <= 18; s++) {
        const t = s / 18;
        const x = headX + t * tailLen;
        const y = (r.yBase + Math.sin(t * 4.5 + r.phase + r.progress * 4) * r.amp) * h;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      if (r.label && r.progress > 0.15 && r.progress < 0.85) {
        ctx.font = '600 12.5px "Segoe UI","Microsoft JhengHei",sans-serif';
        ctx.textAlign = 'center';
        if (currentScene().light) {
          ctx.fillStyle = `rgba(116,24,68,${clamp(alpha * 2.1, 0, 0.96).toFixed(3)})`;
          ctx.shadowColor = 'rgba(255,245,250,0.92)';
          ctx.shadowBlur = 6;
        } else {
          ctx.fillStyle = `rgba(255,232,244,${clamp(alpha * 1.9, 0, 0.96).toFixed(3)})`;
        }
        ctx.fillText(r.label, headX + tailLen * 0.35, r.yBase * h - 18);
      }
      ctx.restore();
    }
  }

  function resize() {
    if (!canvas) return;
    const bounds = container.getBoundingClientRect();
    const scale = Math.min(1, maxWidth / Math.max(1, bounds.width), maxHeight / Math.max(1, bounds.height));
    const w = Math.max(1, Math.round(bounds.width * scale));
    const h = Math.max(1, Math.round(bounds.height * scale));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = plate.width = w;
      canvas.height = plate.height = h;
      bake();
    }
  }

  function onPointerMove(e) {
    if (!mouseWind || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const nx = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const ny = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    pointer.vx = clamp((nx - pointer.x) * 18, -1.5, 1.5);
    pointer.vy = clamp((ny - pointer.y) * 18, -1.5, 1.5);
    pointer.x = nx;
    pointer.y = ny;
    pointer.active = true;
  }
  function onPointerLeave() { pointer.active = false; pointer.vx = pointer.vy = 0; }

  function ensure() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.dataset.agSakura = '';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    plate = document.createElement('canvas');
    ctx = canvas.getContext('2d', { alpha: false });
    container.append(canvas);
    resize();
    bake();
    observer = new ResizeObserver(() => {
      if (active && !document.hidden) { resize(); draw(0.016); }
    });
    observer.observe(container);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('pointerleave', onPointerLeave, { passive: true });
  }

  function draw(dt = 0.04) {
    if (!active || disposed || !ctx) return;
    const start = performance.now();
    const w = canvas.width;
    const h = canvas.height;
    const unit = clamp(Math.min(w, h) / 960, 0.72, 1.35);

    if (gustStrength > 0) gustStrength = Math.max(0, gustStrength - dt * 0.45);
    pointer.vx *= 0.85;
    pointer.vy *= 0.85;

    ctx.globalAlpha = 1;
    ctx.drawImage(plate, 0, 0);

    // Organic gentle breeze + token-triggered sakura blizzard gust
    const baseWindX = -0.028 - Math.sin(time * 0.35) * 0.018 - gustStrength * 0.14;
    const baseWindY = 0.008 + gustStrength * 0.032;

    drawWindRibbons(w, h, dt);

    for (const p of ambientPetals) {
      stepAndPaintPetal(p, w, h, unit, dt, baseWindX, baseWindY, false);
    }
    for (let i = tokenPetals.length - 1; i >= 0; i--) {
      if (!stepAndPaintPetal(tokenPetals[i], w, h, unit, dt, baseWindX, baseWindY, true)) {
        tokenPetals.splice(i, 1);
      }
    }

    frames++;
    drawTime += performance.now() - start;
  }

  function stop() { clearTimeout(timer); timer = null; lastTick = 0; }
  function shouldRun() { return active && motion && !document.hidden && !reduced.matches && !disposed; }
  function tick() {
    timer = null;
    if (!shouldRun()) return;
    const now = performance.now();
    const dt = lastTick ? Math.min(0.12, (now - lastTick) / 1000) : 1 / fps;
    lastTick = now;
    time += dt;
    draw(dt);
    timer = setTimeout(tick, 1000 / fps);
  }
  function sync() {
    stop();
    if (!active || disposed) return;
    resize();
    draw(0.016);
    if (shouldRun()) timer = setTimeout(tick, 1000 / fps);
  }
  function release() {
    stop();
    observer?.disconnect();
    observer = null;
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerleave', onPointerLeave);
    tokenPetals.length = 0;
    windRibbons.length = 0;
    if (canvas) { canvas.remove(); canvas.width = canvas.height = 1; }
    if (plate) plate.width = plate.height = 1;
    canvas = null;
    plate = null;
    ctx = null;
  }

  const onVis = () => { if (document.hidden) stop(); else sync(); };
  document.addEventListener('visibilitychange', onVis);
  reduced.addEventListener('change', onVis);

  return {
    setBackdrop(url, id) {
      if (disposed || !url || !id) return;
      const img = new Image();
      img.onload = () => {
        if (disposed) return;
        backdropCache.set(id, img);
        if (id === sceneId && plate) { bake(); if (active) draw(0.016); }
      };
      img.src = url;
    },
    setScene(id) {
      if (!sceneList.some(s => s.id === id) || sceneId === id) return;
      sceneId = id;
      if (plate) bake();
      if (active) draw(0.016);
    },
    setPetalCount(count) {
      ambientCount = clamp(Math.round(Number(count) || 46), 12, 100);
      syncAmbient();
    },
    setMouseWind(enabled) {
      mouseWind = enabled !== false;
      if (!mouseWind) pointer.active = false;
    },
    triggerStorm(tier = 'neon', count = 38) {
      if (disposed || !active) return false;
      const labels = {
        neon: '🌸 Neon 櫻吹雪',
        hydrogen: '🌸 Hydrogen 暖金落櫻',
        flash: '🌸 Flash 白雪櫻風',
        wind: '🍃 東京夜櫻微風'
      };
      spawnSakuraStorm(tier === 'wind' ? 'other' : tier, count, labels[tier] || '🌸 櫻吹雪');
      return true;
    },
    consumeTokenUsage(usage) {
      if (disposed || !usage?.events?.length) return;
      const perGust = usage.tokensPerCrystal || 40000;
      for (const ev of usage.events) {
        const tier = ev.tier || 'other';
        const turnTokens = ev.tokens || 0;
        tokenRemainder[tier] = (tokenRemainder[tier] || 0) + turnTokens;
        let units = Math.floor(tokenRemainder[tier] / perGust);
        if (units > 0) tokenRemainder[tier] %= perGust;
        else if (turnTokens >= 1200) units = 1;
        const petals = clamp(16 + units * 10, 18, 65);
        if (shouldRun()) {
          const pct = ev.cacheRatio >= 0.5 ? ` · 快取 ${Math.round(Math.min(1, ev.cacheRatio) * 100)}%` : '';
          spawnSakuraStorm(tier, petals, `🌸 櫻吹雪${pct}`);
        }
      }
    },
    setActive(value, animate = true) {
      if (disposed) return;
      const changed = active !== value || motion !== animate;
      active = value;
      motion = animate;
      if (!active) { release(); return; }
      ensure();
      if (changed) sync();
    },
    getDiagnostics: () => ({
      active, sceneId, motion, running: timer !== null,
      backdropReady: backdropCache.has(sceneId),
      fpsLimit: fps, frames,
      ambientPetals: ambientPetals.length,
      tokenPetals: tokenPetals.length,
      averageDrawMs: frames ? Number((drawTime / frames).toFixed(3)) : 0
    }),
    dispose() {
      disposed = true;
      active = false;
      release();
      backdropCache.clear();
      petalSprites.clear();
      document.removeEventListener('visibilitychange', onVis);
      reduced.removeEventListener('change', onVis);
    }
  };
}
