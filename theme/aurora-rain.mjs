// Self-contained Cinema Aurora Borealis & Real Refracted Glass Rain Engine.
// Features:
// 1. Silky zero-banding Aurora Borealis rendered on a smooth low-res spectral buffer (no rectangle stripes!).
// 2. Multi-depth wind-slanted pouring rain streaks outside the glass catching aurora & skyline light.
// 3. Real optical lens-refraction glass water droplets (inverted background plate refraction,
//    contact rim shadows, bottom caustic crescent, beaded micro-droplet trails, and coalescence!).
export function createAuroraRainLayer(container, scenes = []) {
  const fps = 24;
  const maxWidth = 1920;
  const maxHeight = 1200;
  const tau = Math.PI * 2;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const fallbackScenes = [{
    id: 'polar-cyan',
    palette: {
      skyTop: '#030916', skyBot: '#071426',
      ribbons: ['34,230,192', '56,189,248', '139,92,246'],
      bokeh: ['120,240,220', '130,190,255', '196,160,255']
    }
  }];
  const sceneList = Array.isArray(scenes) && scenes.length ? scenes : fallbackScenes;

  let active = false;
  let motion = true;
  let disposed = false;
  let sceneId = sceneList[0].id;
  let rainDensity = 72;
  let canvas = null;
  let plate = null;
  let auroraBuf = null;
  let auroraCtx = null;
  let ctx = null;
  let observer = null;
  let timer = null;
  let lastTick = 0;
  let time = 0;
  let frames = 0;
  let drawTime = 0;
  let surgeIntensity = 0;
  let seed = 88217;
  const backdropCache = new Map();

  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const currentScene = () => sceneList.find(s => s.id === sceneId) || sceneList[0];

  // Falling rain streaks outside the window (3 depth planes)
  let streaks = [];
  // Physical 3D glass water drops resting & sliding down the window pane
  let glassDrops = [];
  // Tiny beaded droplets left behind in the wake of sliding hero drops
  const trailBeads = [];

  function makeStreak(randomY = true) {
    const depth = rand(); // 0 = far mist, 1 = close foreground heavy streak
    return {
      x: rand() * 1.15 - 0.05,
      y: randomY ? rand() : -0.08 - rand() * 0.18,
      depth,
      len: 0.028 + depth * 0.068,
      speed: 0.85 + depth * 1.15,
      width: 0.65 + depth * 1.35,
      alpha: 0.11 + depth * 0.24
    };
  }

  function makeGlassDrop(randomY = true, heroBias = false) {
    const hero = heroBias || rand() < 0.28;
    const r = hero ? (5.2 + rand() * 5.8) : (2.2 + rand() * 3.4);
    return {
      x: 0.03 + rand() * 0.94,
      y: randomY ? rand() : (-0.02 - rand() * 0.08),
      r,
      hero,
      vy: 0,
      vx: 0,
      wigglePhase: rand() * tau,
      stickTimer: hero ? (rand() * 1.8) : (2.5 + rand() * 8.0),
      beadDist: 0,
      stretch: 1.0
    };
  }

  function syncRainCounts() {
    const targetStreaks = Math.round(rainDensity * 2.1);
    while (streaks.length < targetStreaks) streaks.push(makeStreak(true));
    if (streaks.length > targetStreaks) streaks.length = targetStreaks;

    const targetDrops = Math.round(clamp(rainDensity * 0.78, 0, 96));
    while (glassDrops.length < targetDrops) glassDrops.push(makeGlassDrop(true));
    if (glassDrops.length > targetDrops) glassDrops.length = targetDrops;
  }
  syncRainCounts();

  function bake() {
    if (!plate) return;
    const c = plate.getContext('2d');
    const w = plate.width;
    const h = plate.height;
    const pal = currentScene().palette;

    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, pal.skyTop);
    sky.addColorStop(1, pal.skyBot);
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);

    const img = backdropCache.get(sceneId);
    if (img && img.complete && img.naturalWidth > 0) {
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * scale;
      const ih = img.naturalHeight * scale;
      c.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
      c.fillStyle = 'rgba(3,6,14,0.12)';
      c.fillRect(0, 0, w, h);
    }

    const vig = c.createRadialGradient(w * 0.5, h * 0.44, h * 0.24, w * 0.5, h * 0.44, w * 0.86);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(2,5,14,0.42)');
    c.fillStyle = vig;
    c.fillRect(0, 0, w, h);
  }

  // Render silky continuous aurora ribbons on a tiny 160x90 offscreen buffer,
  // then hardware-bilinear-upscale with 'screen' blend -> 100% smooth liquid silk, ZERO stripes!
  function drawSilkyAurora(w, h, pal) {
    if (!auroraCtx) return;
    const aw = auroraBuf.width;
    const ah = auroraBuf.height;
    auroraCtx.clearRect(0, 0, aw, ah);
    auroraCtx.globalCompositeOperation = 'lighter';

    const boost = 1 + surgeIntensity * 0.75;
    for (let layer = 0; layer < 3; layer++) {
      const rgbA = pal.ribbons[layer % pal.ribbons.length];
      const rgbB = pal.ribbons[(layer + 1) % pal.ribbons.length];
      const baseY = ah * (0.18 + layer * 0.09);
      const curtainH = ah * (0.30 + layer * 0.06);
      const spd = 0.24 + layer * 0.09;

      // Smooth flowing closed ribbon polygon
      auroraCtx.beginPath();
      const pts = 18;
      const topPts = [];
      const botPts = [];
      for (let i = 0; i <= pts; i++) {
        const u = i / pts;
        const x = u * aw;
        const ridge = Math.sin(u * 4.2 + time * spd + layer * 2.3) * ah * 0.075
          + Math.sin(u * 8.6 - time * spd * 0.65 + layer * 1.1) * ah * 0.032;
        const swell = 0.65 + 0.35 * Math.sin(u * 3.14159) * (0.7 + 0.3 * Math.cos(u * 6.0 - time * 0.4 + layer));
        topPts.push([x, baseY + ridge - curtainH * 0.45 * swell]);
        botPts.push([x, baseY + ridge + curtainH * 0.55 * swell]);
      }

      auroraCtx.moveTo(topPts[0][0], topPts[0][1]);
      for (let i = 1; i < topPts.length; i++) {
        const prev = topPts[i - 1], cur = topPts[i];
        auroraCtx.quadraticCurveTo(prev[0], prev[1], (prev[0] + cur[0]) * 0.5, (prev[1] + cur[1]) * 0.5);
      }
      auroraCtx.lineTo(topPts[pts][0], topPts[pts][1]);
      auroraCtx.lineTo(botPts[pts][0], botPts[pts][1]);
      for (let i = pts - 1; i >= 0; i--) {
        const next = botPts[i + 1], cur = botPts[i];
        auroraCtx.quadraticCurveTo(next[0], next[1], (next[0] + cur[0]) * 0.5, (next[1] + cur[1]) * 0.5);
      }
      auroraCtx.closePath();

      const grad = auroraCtx.createLinearGradient(0, baseY - curtainH * 0.5, 0, baseY + curtainH * 0.65);
      const peakA = clamp((0.15 - layer * 0.025) * boost, 0.06, 0.36);
      grad.addColorStop(0, `rgba(${rgbB},0)`);
      grad.addColorStop(0.28, `rgba(${rgbB},${(peakA * 0.48).toFixed(3)})`);
      grad.addColorStop(0.72, `rgba(${rgbA},${peakA.toFixed(3)})`);
      grad.addColorStop(0.92, `rgba(${rgbA},${(peakA * 0.35).toFixed(3)})`);
      grad.addColorStop(1, `rgba(${rgbA},0)`);
      auroraCtx.fillStyle = grad;
      auroraCtx.fill();

      // Soft drifting luminous knots along the lower aurora curtain edge
      for (let k = 0; k < 3; k++) {
        const u = ((0.18 + k * 0.32 + Math.sin(time * 0.14 + k * 2 + layer) * 0.12) + 1) % 1;
        const kx = u * aw;
        const ky = baseY + Math.sin(u * 4.2 + time * spd + layer * 2.3) * ah * 0.075 + curtainH * 0.15;
        const kr = aw * (0.14 + 0.05 * Math.sin(time * 0.5 + k + layer));
        const kg = auroraCtx.createRadialGradient(kx, ky, 0, kx, ky, kr);
        kg.addColorStop(0, `rgba(${rgbA},${(0.14 * boost).toFixed(3)})`);
        kg.addColorStop(1, `rgba(${rgbA},0)`);
        auroraCtx.fillStyle = kg;
        auroraCtx.fillRect(kx - kr, ky - kr, kr * 2, kr * 2);
      }
    }

    ctx.save();
    ctx.globalCompositeOperation = 'screen';
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.globalAlpha = 0.88;
    ctx.drawImage(auroraBuf, 0, 0, w, h * 0.78);
    ctx.restore();
  }

  // Render pouring diagonal rain streaks outside the glass
  function drawFallingRain(w, h, pal, dt) {
    if (!streaks.length) return;
    const windSlant = -0.14; // subtle wind angle blowing right-to-left
    const tint = pal.bokeh[1] || '175,220,255';
    ctx.save();
    ctx.lineCap = 'round';
    for (const s of streaks) {
      s.y += s.speed * dt;
      s.x += s.speed * windSlant * dt;
      if (s.y > 1.08 || s.x < -0.12) {
        Object.assign(s, makeStreak(false));
      }
      const x1 = s.x * w;
      const y1 = s.y * h;
      const dx = s.len * h * windSlant;
      const dy = s.len * h;
      const x0 = x1 - dx;
      const y0 = y1 - dy;
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      g.addColorStop(0, `rgba(${tint},0)`);
      g.addColorStop(0.65, `rgba(218,240,255,${(s.alpha * 0.65).toFixed(3)})`);
      g.addColorStop(1, `rgba(245,252,255,${s.alpha.toFixed(3)})`);
      ctx.strokeStyle = g;
      ctx.lineWidth = s.width;
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Draw one realistic 3D optical-refraction glass droplet using the baked photo plate!
  function paintGlassDrop(x, y, r, stretch, pal) {
    const rx = r * 0.86;
    const ry = r * (1.08 * stretch);

    // 1. Soft dark contact shadow directly underneath the water drop (creates instant 3D physical glass feel)
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(x + r * 0.14, y + r * 0.28, rx * 1.02, ry * 0.96, 0, 0, tau);
    ctx.fillStyle = 'rgba(0, 3, 10, 0.44)';
    ctx.fill();
    ctx.restore();

    // 2. Optical inverted background refraction clipped inside teardrop silhouette
    ctx.save();
    ctx.beginPath();
    if (stretch > 1.08) {
      // Teardrop shape when sliding
      ctx.moveTo(x, y - ry * 1.15);
      ctx.bezierCurveTo(x + rx * 0.95, y - ry * 0.25, x + rx * 1.12, y + ry * 0.72, x, y + ry);
      ctx.bezierCurveTo(x - rx * 1.12, y + ry * 0.72, x - rx * 0.95, y - ry * 0.25, x, y - ry * 1.15);
    } else {
      ctx.ellipse(x, y, rx, ry, 0, 0, tau);
    }
    ctx.closePath();
    ctx.clip();

    // Sample a zoomed, vertically-inverted patch from the background plate (real spherical lens optics!)
    const sw = Math.max(8, Math.min(plate.width, rx * 3.8));
    const sh = Math.max(8, Math.min(plate.height, ry * 3.8));
    const sx = clamp(x - sw * 0.5, 0, Math.max(0, plate.width - sw));
    const sy = clamp(y - sh * 0.5, 0, Math.max(0, plate.height - sh));
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(1, -1);
    ctx.globalAlpha = 0.92;
    ctx.drawImage(plate, sx, sy, sw, sh, -rx * 1.1, -ry * 1.1, rx * 2.2, ry * 2.2);
    ctx.restore();

    // Internal dome shading (subtle dark upper rim + glowing lower caustic bounce light)
    const dome = ctx.createRadialGradient(x, y + ry * 0.38, r * 0.08, x, y, Math.max(rx, ry) * 1.15);
    const caustic = pal.bokeh[0] || '180,235,255';
    dome.addColorStop(0, `rgba(${caustic}, 0.42)`);
    dome.addColorStop(0.45, 'rgba(255, 255, 255, 0.05)');
    dome.addColorStop(0.84, 'rgba(8, 16, 32, 0.34)');
    dome.addColorStop(1, 'rgba(220, 242, 255, 0.32)');
    ctx.fillStyle = dome;
    ctx.fillRect(x - rx * 1.2, y - ry * 1.3, rx * 2.4, ry * 2.5);

    // Lower bright refracted caustic crescent
    ctx.strokeStyle = 'rgba(235, 248, 255, 0.62)';
    ctx.lineWidth = Math.max(0.8, r * 0.14);
    ctx.beginPath();
    ctx.arc(x, y + ry * 0.05, rx * 0.78, 0.25 * Math.PI, 0.75 * Math.PI);
    ctx.stroke();

    // Crisp tiny top-left window specular glint
    ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
    ctx.beginPath();
    ctx.ellipse(x - rx * 0.32, y - ry * 0.34, Math.max(0.7, r * 0.18), Math.max(0.55, r * 0.12), -0.5, 0, tau);
    ctx.fill();
    ctx.restore();
  }

  function drawGlassDroplets(w, h, pal, dt) {
    const unit = clamp(Math.min(w, h) / 960, 0.65, 1.35);

    // Fade & draw tiny beaded wake droplets left behind by sliding hero drops
    for (let i = trailBeads.length - 1; i >= 0; i--) {
      const b = trailBeads[i];
      b.age += dt;
      if (b.age > b.life) { trailBeads.splice(i, 1); continue; }
      const alpha = Math.min(1, (b.life - b.age) / 3.0);
      const bx = b.x * w;
      const by = b.y * h;
      const br = b.r * unit;
      ctx.save();
      ctx.globalAlpha = alpha * 0.78;
      ctx.fillStyle = 'rgba(0, 4, 12, 0.32)';
      ctx.beginPath();
      ctx.arc(bx + 0.5, by + 0.9, br, 0, tau);
      ctx.fill();
      ctx.fillStyle = 'rgba(215, 238, 255, 0.26)';
      ctx.beginPath();
      ctx.arc(bx, by, br, 0, tau);
      ctx.fill();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(bx - br * 0.28, by - br * 0.3, Math.max(0.45, br * 0.28), 0, tau);
      ctx.fill();
      ctx.restore();
    }

    // Update & paint physical glass drops
    for (let i = 0; i < glassDrops.length; i++) {
      const d = glassDrops[i];
      // Slow condensation growth
      d.r = Math.min(12.5, d.r + dt * (d.hero ? 0.08 : 0.035));
      d.stickTimer -= dt;

      if (d.stickTimer <= 0 && (d.hero || d.r > 5.8)) {
        // Gravity overcomes glass surface tension -> viscous slip!
        const targetVy = (0.045 + (d.r / 12) * 0.19) * (0.75 + 0.25 * Math.sin(time * 5.2 + d.wigglePhase));
        d.vy += (targetVy - d.vy) * Math.min(1, dt * 6);
        // Subtle erratic meandering as drop encounters microscopic dust on glass
        d.vx = Math.sin(time * 3.8 + d.wigglePhase + d.y * 18) * 0.012;
        const dy = d.vy * dt;
        const dx = d.vx * dt;
        d.y += dy;
        d.x = clamp(d.x + dx, 0.02, 0.98);
        d.stretch = Math.min(1.42, 1.04 + d.vy * 1.9);
        d.beadDist += dy * h;

        // Leave tiny pinned water beads behind (shedding slight volume)
        if (d.beadDist > (10 + rand() * 14) * unit && d.r > 4.2) {
          d.beadDist = 0;
          d.r = Math.max(3.6, d.r - 0.14);
          if (trailBeads.length < 180) {
            trailBeads.push({
              x: d.x + (rand() - 0.5) * 0.002,
              y: d.y - (d.r * unit * 0.9) / h,
              r: 1.1 + rand() * 1.5,
              age: 0,
              life: 6 + rand() * 6
            });
          }
        }

        // Occasional viscous pause on glass
        if (rand() < 0.018) {
          d.stickTimer = 0.35 + rand() * 1.1;
          d.vy *= 0.2;
        }

        // Coalesce with smaller drops in its path!
        for (let j = 0; j < glassDrops.length; j++) {
          if (i === j) continue;
          const o = glassDrops[j];
          const dist = Math.hypot((d.x - o.x) * w, (d.y - o.y) * h);
          if (dist < (d.r + o.r) * unit * 0.85 && d.r >= o.r) {
            d.r = Math.min(13.0, Math.hypot(d.r, o.r * 0.72));
            d.vy = Math.min(0.32, d.vy + 0.04);
            Object.assign(o, makeGlassDrop(false, false));
          }
        }
      } else {
        d.vy *= Math.max(0, 1 - dt * 8);
        d.stretch += (1.0 - d.stretch) * Math.min(1, dt * 6);
      }

      if (d.y > 1.06) {
        Object.assign(d, makeGlassDrop(false, d.hero));
        continue;
      }

      paintGlassDrop(d.x * w, d.y * h, d.r * unit, d.stretch, pal);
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

  function ensure() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.dataset.agAurora = '';
    canvas.setAttribute('aria-hidden', 'true');
    canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;';
    plate = document.createElement('canvas');
    auroraBuf = document.createElement('canvas');
    auroraBuf.width = 160;
    auroraBuf.height = 90;
    auroraCtx = auroraBuf.getContext('2d');
    ctx = canvas.getContext('2d', { alpha: false });
    container.append(canvas);
    resize();
    bake();
    observer = new ResizeObserver(() => {
      if (active && !document.hidden) { resize(); draw(0.016); }
    });
    observer.observe(container);
  }

  function draw(dt = 0.04) {
    if (!active || disposed || !ctx) return;
    const start = performance.now();
    const w = canvas.width;
    const h = canvas.height;
    const pal = currentScene().palette;

    if (surgeIntensity > 0) surgeIntensity = Math.max(0, surgeIntensity - dt * 0.42);

    ctx.globalAlpha = 1;
    ctx.drawImage(plate, 0, 0);
    drawSilkyAurora(w, h, pal);
    drawFallingRain(w, h, pal, dt);
    drawGlassDroplets(w, h, pal, dt);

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
    trailBeads.length = 0;
    if (canvas) { canvas.remove(); canvas.width = canvas.height = 1; }
    if (plate) plate.width = plate.height = 1;
    if (auroraBuf) auroraBuf.width = auroraBuf.height = 1;
    canvas = null;
    plate = null;
    auroraBuf = null;
    auroraCtx = null;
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
    setRainDensity(count) {
      rainDensity = clamp(Math.round(Number(count) || 72), 0, 120);
      syncRainCounts();
    },
    pulseAurora(strength = 1) {
      surgeIntensity = Math.min(1.5, surgeIntensity + strength * 0.9);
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
      rainStreaks: streaks.length,
      glassDrops: glassDrops.length,
      trailBeads: trailBeads.length,
      averageDrawMs: frames ? Number((drawTime / frames).toFixed(3)) : 0,
      canvasWidth: canvas?.width || 0, canvasHeight: canvas?.height || 0
    }),
    dispose() {
      disposed = true;
      active = false;
      release();
      backdropCache.clear();
      document.removeEventListener('visibilitychange', onVis);
      reduced.removeEventListener('change', onVis);
    }
  };
}
