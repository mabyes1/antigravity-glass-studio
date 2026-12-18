// Self-contained Zero-G Orbital Sanctuary PBR Cinema Engine.
// Combines Nano Banana 16:9 environment plates + 2x2 alpha-matted PBR sprite atlases
// (Celestial Manta, Origami Phoenix, Astral Jellyfish, Sky-Whale Leviathan + 4 floating monoliths)
// with organic undulating pose baking, luminous trails, and live Token Crystal harvesting physics.
export function createZeroGLayer(container, scenes = []) {
  const fps = 24;
  const maxWidth = 1920;
  const maxHeight = 1200;
  const tau = Math.PI * 2;
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');

  const fallbackScenes = [{
    id: 'obsidian-core',
    palette: {
      bgTop: '#060a18', bgMid: '#0b1229', bgBot: '#040610',
      coreA: [56, 225, 255], coreB: [139, 92, 246],
      nebulaA: 'rgba(56,225,255,.14)', nebulaB: 'rgba(139,92,246,.12)'
    }
  }];
  const sceneList = Array.isArray(scenes) && scenes.length ? scenes : fallbackScenes;

  const TIER_SPEC = {
    neon:     { color: [56, 236, 255],  accent: [236, 98, 255],  emote: '⚡✨', label: 'Neon',     glow: 1.0,  speed: 1.08 },
    hydrogen: { color: [255, 206, 86],  accent: [255, 132, 92],  emote: '🌟💛', label: 'Hydrogen', glow: 0.95, speed: 0.95 },
    flash:    { color: [72, 245, 178],  accent: [148, 255, 214], emote: '💨💚', label: 'Flash',    glow: 0.9,  speed: 1.28 },
    other:    { color: [186, 152, 255], accent: [148, 198, 255], emote: '🔮✨', label: 'Quantum',  glow: 0.85, speed: 0.98 }
  };

  // Wave-undulation pose parameters per PBR species (all face RIGHT in atlas).
  const CRAFT_PROFILES = {
    manta:   { qx: 0, qy: 0, poses: 10, hz: 0.58, bend: 0.036, lag: 3.1, width: 108, speed: 0.056, maxTurn: 2.3, alpha: 0.86, canForage: true },
    phoenix: { qx: 1, qy: 0, poses: 8,  hz: 0.92, bend: 0.022, lag: 2.5, width: 78,  speed: 0.082, maxTurn: 3.4, alpha: 0.90, canForage: true },
    jelly:   { qx: 0, qy: 1, poses: 10, hz: 0.72, bend: 0.052, lag: 4.4, width: 92,  speed: 0.044, maxTurn: 2.0, alpha: 0.84, canForage: true },
    whale:   { qx: 1, qy: 1, poses: 10, hz: 0.34, bend: 0.024, lag: 3.4, width: 370, speed: 0.015, maxTurn: 0.7, alpha: 0.44, canForage: false }
  };

  const MONOLITH_SPECS = [
    { kind: 'obelisk',   qx: 0, qy: 0, x: 0.14, y: 0.74, size: 112, depth: 0.52, vy: -0.0045, sway: 0.07, phase: 0.4 },
    { kind: 'gyroscope', qx: 1, qy: 0, x: 0.84, y: 0.25, size: 126, depth: 0.62, vy: -0.0032, sway: 0.14, phase: 1.9 },
    { kind: 'crystals',  qx: 0, qy: 1, x: 0.24, y: 0.26, size: 96,  depth: 0.44, vy: -0.0052, sway: 0.09, phase: 3.1 },
    { kind: 'island',    qx: 1, qy: 1, x: 0.86, y: 0.78, size: 138, depth: 0.58, vy: -0.0036, sway: 0.06, phase: 4.7 },
    { kind: 'crystals',  qx: 0, qy: 1, x: 0.48, y: 0.86, size: 78,  depth: 0.36, vy: -0.0048, sway: 0.08, phase: 5.5 }
  ];

  let active = false;
  let motion = true;
  let disposed = false;
  let mouseGravity = true;
  let sceneId = sceneList[0].id;
  let droneCount = 16;
  let canvas = null;
  let plate = null;
  let ctx = null;
  let observer = null;
  let timer = null;
  let lastTick = 0;
  let time = 0;
  let frames = 0;
  let drawTime = 0;
  let flipUntil = 0;
  let pointer = { x: 0.5, y: 0.5, active: false };
  let crystalIdSeq = 0;
  let seed = 40931;

  // Loaded external PBR images & baked sprite caches
  const backdropCache = new Map(); // sceneId -> HTMLImageElement
  let craftsAtlasImg = null;
  let monolithsAtlasImg = null;
  let craftPoses = null;    // { manta: [canvas...], phoenix: [...], jelly: [...], whale: [...] }
  let monolithSprites = null; // { obelisk: canvas, gyroscope: canvas, crystals: canvas, island: canvas }

  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  const currentScene = () => sceneList.find(s => s.id === sceneId) || sceneList[0];

  const stars = Array.from({ length: 95 }, () => ({
    x: rand(), y: rand(),
    size: 0.5 + rand() * 1.15,
    phase: rand() * tau,
    speed: 0.35 + rand() * 0.85
  }));
  const motes = Array.from({ length: 58 }, () => ({
    x: rand(), y: rand(),
    vx: (rand() - 0.5) * 0.006,
    vy: -0.005 - rand() * 0.011,
    r: 0.8 + rand() * 1.7,
    alpha: 0.16 + rand() * 0.36,
    hueMix: rand()
  }));
  const monoliths = MONOLITH_SPECS.map(s => ({ ...s }));
  const crystals = [];
  const shockwaves = [];
  const emotes = [];
  const tokenRemainder = { neon: 0, hydrogen: 0, flash: 0, other: 0 };

  let crafts = [];
  function makeCraft(i) {
    // Slot 0 is always the majestic colossal Sky-Whale in deep background; slot 10 adds a distant second whale when dense.
    const kind = (i === 0 || i === 18) ? 'whale' : i % 3 === 1 ? 'phoenix' : i % 3 === 2 ? 'manta' : 'jelly';
    const prof = CRAFT_PROFILES[kind];
    const dir = i % 2 === 0 ? 1 : -1;
    const depth = kind === 'whale' ? 0.44 : 0.48 + rand() * 0.46;
    const sizeScale = kind === 'whale' ? (i === 0 ? 1.0 : 0.68) : (0.62 + depth * 0.52);
    return {
      id: i,
      kind,
      x: rand(),
      y: kind === 'whale' ? (i === 0 ? 0.46 : 0.72) : (0.14 + rand() * 0.72),
      dir,
      heading: dir > 0 ? 0 : Math.PI,
      vx: dir * prof.speed * (0.75 + rand() * 0.4),
      vy: (rand() - 0.5) * 0.012,
      baseSpeed: prof.speed * (0.8 + rand() * 0.4),
      maxTurn: prof.maxTurn,
      width: prof.width * sizeScale,
      depth,
      alpha: prof.alpha * (kind === 'whale' ? 1 : (0.58 + depth * 0.42)),
      phase: rand() * tau,
      driftY: 0.16 + rand() * 0.68,
      targetId: null,
      chaseTime: 0,
      cooldown: 0,
      boostUntil: 0,
      tint: null,
      trail: []
    };
  }
  function syncCrafts() {
    while (crafts.length < droneCount) crafts.push(makeCraft(crafts.length));
    if (crafts.length > droneCount) crafts.length = droneCount;
  }
  syncCrafts();

  // Crop tight alpha bounding box from a 2x2 quadrant of a transparent PNG atlas
  function cropQuadrant(img, qx, qy, maxDim = 420) {
    const qw = Math.floor(img.naturalWidth / 2);
    const qh = Math.floor(img.naturalHeight / 2);
    const tmp = document.createElement('canvas');
    tmp.width = qw;
    tmp.height = qh;
    const tc = tmp.getContext('2d', { willReadFrequently: true });
    tc.drawImage(img, qx * qw, qy * qh, qw, qh, 0, 0, qw, qh);
    const pixels = tc.getImageData(0, 0, qw, qh).data;

    let minX = qw, minY = qh, maxX = 0, maxY = 0;
    for (let y = 0; y < qh; y += 2) {
      for (let x = 0; x < qw; x += 2) {
        if (pixels[(y * qw + x) * 4 + 3] > 20) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX <= minX || maxY <= minY) return tmp;
    const pad = 4;
    minX = Math.max(0, minX - pad);
    minY = Math.max(0, minY - pad);
    maxX = Math.min(qw - 1, maxX + pad);
    maxY = Math.min(qh - 1, maxY + pad);
    const bw = maxX - minX + 1;
    const bh = maxY - minY + 1;
    const scale = Math.min(1, maxDim / Math.max(bw, bh));
    const out = document.createElement('canvas');
    out.width = Math.max(4, Math.round(bw * scale));
    out.height = Math.max(4, Math.round(bh * scale));
    const oc = out.getContext('2d');
    oc.imageSmoothingEnabled = true;
    oc.imageSmoothingQuality = 'high';
    oc.drawImage(tmp, minX, minY, bw, bh, 0, 0, out.width, out.height);
    tmp.width = tmp.height = 1;
    return out;
  }

  // Bake subtle organic gliding/swimming wave poses for right-facing PBR crafts (tail on left, head on right).
  function bakeCraftPoses(img) {
    const result = {};
    for (const [kind, prof] of Object.entries(CRAFT_PROFILES)) {
      const base = cropQuadrant(img, prof.qx, prof.qy, kind === 'whale' ? 480 : 280);
      const bw = base.width;
      const bh = base.height;
      const amp = Math.max(3, Math.round(bh * prof.bend * 2.2));
      const poses = [];
      for (let p = 0; p < prof.poses; p++) {
        const angle = (p / prof.poses) * tau;
        const frame = document.createElement('canvas');
        frame.width = bw;
        frame.height = bh + amp * 2;
        const fc = frame.getContext('2d');
        const slices = Math.min(48, Math.max(18, Math.round(bw / 6)));
        const sw = bw / slices;
        for (let s = 0; s < slices; s++) {
          const sx = s * sw;
          // 0 at nose (right), 1 at tail/tentacles (left)
          const tailFrac = 1 - (sx + sw * 0.5) / bw;
          const wave = Math.sin(angle - tailFrac * prof.lag) * amp * Math.pow(tailFrac, 1.55);
          fc.drawImage(base, sx, 0, sw + 0.6, bh, sx, amp + wave, sw + 0.6, bh);
        }
        poses.push(frame);
      }
      base.width = base.height = 1;
      result[kind] = poses;
    }
    return result;
  }

  function bakeMonolithSprites(img) {
    return {
      obelisk:   cropQuadrant(img, 0, 0, 260),
      gyroscope: cropQuadrant(img, 1, 0, 260),
      crystals:  cropQuadrant(img, 0, 1, 240),
      island:    cropQuadrant(img, 1, 1, 280)
    };
  }

  function glow(c, x, y, r, rgb, strength = 1) {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${strength})`);
    g.addColorStop(0.28, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${strength * 0.30})`);
    g.addColorStop(1, `rgba(${rgb[0]},${rgb[1]},${rgb[2]},0)`);
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }

  function bake() {
    if (!plate) return;
    const c = plate.getContext('2d');
    const w = plate.width;
    const h = plate.height;
    const pal = currentScene().palette;

    const sky = c.createLinearGradient(0, 0, w * 0.35, h);
    sky.addColorStop(0, pal.bgTop);
    sky.addColorStop(0.52, pal.bgMid);
    sky.addColorStop(1, pal.bgBot);
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);

    const img = backdropCache.get(sceneId);
    if (img && img.complete && img.naturalWidth > 0) {
      const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
      const iw = img.naturalWidth * scale;
      const ih = img.naturalHeight * scale;
      c.drawImage(img, (w - iw) / 2, (h - ih) / 2, iw, ih);
      // Subtle atmospheric dim veil for effortless white-text legibility
      c.fillStyle = 'rgba(4,7,16,0.18)';
      c.fillRect(0, 0, w, h);
    } else {
      const n1 = c.createRadialGradient(w * 0.66, h * 0.40, 0, w * 0.66, h * 0.40, w * 0.56);
      n1.addColorStop(0, pal.nebulaA);
      n1.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = n1;
      c.fillRect(0, 0, w, h);
      const n2 = c.createRadialGradient(w * 0.22, h * 0.78, 0, w * 0.22, h * 0.78, w * 0.5);
      n2.addColorStop(0, pal.nebulaB);
      n2.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = n2;
      c.fillRect(0, 0, w, h);
    }

    const vig = c.createRadialGradient(w * 0.56, h * 0.44, h * 0.22, w * 0.56, h * 0.44, w * 0.86);
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, 'rgba(2,4,12,0.52)');
    c.fillStyle = vig;
    c.fillRect(0, 0, w, h);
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
    if (!mouseGravity || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    pointer.x = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    pointer.y = clamp((e.clientY - rect.top) / rect.height, 0, 1);
    pointer.active = true;
  }
  function onPointerLeave() { pointer.active = false; }

  function ensure() {
    if (canvas) return;
    canvas = document.createElement('canvas');
    canvas.dataset.agZerog = '';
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

  function spawnCrystals(tier = 'neon', count = 6) {
    const spec = TIER_SPEC[tier] || TIER_SPEC.other;
    const toAdd = Math.min(count, Math.max(0, 48 - crystals.length));
    for (let i = 0; i < toAdd; i++) {
      crystals.push({
        id: ++crystalIdSeq,
        tier: TIER_SPEC[tier] ? tier : 'other',
        x: 0.24 + rand() * 0.58,
        y: 0.94 + rand() * 0.08 + i * 0.02,
        vx: (rand() - 0.5) * 0.022,
        vy: -(0.038 + rand() * 0.028) * spec.speed,
        spin: rand() * tau,
        spinSpeed: 1.6 + rand() * 1.8,
        size: 6.4 + rand() * 2.2,
        age: 0,
        captured: false,
        claimers: new Set()
      });
    }
    if (active && !timer && shouldRun()) sync();
  }

  function addShockwave(nx, ny, rgb, maxRadius = 0.22, width = 2.2, label = '') {
    shockwaves.push({ x: nx, y: ny, r: 0.01, maxR: maxRadius, rgb, width, alpha: 0.9, label });
    if (shockwaves.length > 24) shockwaves.shift();
  }

  function addEmote(nx, ny, text, rgb) {
    emotes.push({ x: nx, y: ny, vy: -0.042, text, rgb, life: 1.85, age: 0 });
    if (emotes.length > 24) emotes.shift();
  }

  function drawMonoliths(w, h, pal, dt, gravSign) {
    if (!monolithSprites) return;
    const pxOff = mouseGravity && pointer.active ? (pointer.x - 0.5) * 26 : 0;
    const pyOff = mouseGravity && pointer.active ? (pointer.y - 0.5) * 18 : 0;
    const unit = Math.min(w, h) / 900;

    for (const m of monoliths) {
      m.y += m.vy * gravSign * dt;
      if (m.y < -0.14) m.y = 1.14;
      if (m.y > 1.16) m.y = -0.12;
      const sprite = monolithSprites[m.kind];
      if (!sprite) continue;

      const x = m.x * w - pxOff * m.depth;
      const y = m.y * h - pyOff * m.depth + Math.sin(time * 0.7 + m.phase) * 7 * unit;
      const scale = (m.size * unit) / Math.max(sprite.width, sprite.height);
      const dw = sprite.width * scale;
      const dh = sprite.height * scale;
      const tilt = Math.sin(time * 0.42 + m.phase) * m.sway;

      ctx.save();
      ctx.globalAlpha = 0.54 + m.depth * 0.26;
      glow(ctx, x, y, Math.max(dw, dh) * 0.68, m.kind === 'gyroscope' ? pal.coreA : pal.coreB, 0.16);
      ctx.translate(x, y);
      ctx.rotate(tilt);
      ctx.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
      ctx.restore();
    }
  }

  function stepCrystalsAndCrafts(w, h, pal, dt, gravSign) {
    const unit = Math.min(w, h) / 900;

    // 1. Move & draw Token Crystals
    for (let i = crystals.length - 1; i >= 0; i--) {
      const cr = crystals[i];
      cr.age += dt;
      cr.spin += cr.spinSpeed * dt;
      const targetVy = cr.y > 0.24 ? -0.028 * gravSign : Math.sin(time * 1.6 + cr.id) * 0.011;
      cr.vy += (targetVy - cr.vy) * Math.min(1, dt * 1.8);
      cr.vx += (Math.sin(time * 1.1 + cr.id * 1.7) * 0.014 - cr.vx) * Math.min(1, dt * 1.4);
      cr.x = clamp(cr.x + cr.vx * dt, 0.08, 0.92);
      cr.y += cr.vy * dt;

      if (cr.captured || cr.age > 26 || cr.y < -0.08 || cr.y > 1.18) {
        crystals.splice(i, 1);
        continue;
      }

      const spec = TIER_SPEC[cr.tier] || TIER_SPEC.other;
      const x = cr.x * w;
      const y = cr.y * h;
      const r = cr.size * Math.max(0.85, unit);
      glow(ctx, x, y, r * 3.8, spec.color, 0.42 * spec.glow);

      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(cr.spin * 0.5);
      const squash = 0.56 + 0.44 * Math.abs(Math.cos(cr.spin));
      ctx.scale(squash, 1);
      ctx.beginPath();
      ctx.moveTo(0, -r * 1.28);
      ctx.lineTo(r * 0.92, 0);
      ctx.lineTo(0, r * 1.28);
      ctx.lineTo(-r * 0.92, 0);
      ctx.closePath();
      const g = ctx.createLinearGradient(-r, -r, r, r);
      g.addColorStop(0, `rgb(${spec.color.join(',')})`);
      g.addColorStop(1, `rgb(${spec.accent.join(',')})`);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.92)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.restore();
    }

    // 2. Assign up to 3 foraging PBR crafts per crystal
    const crystalMap = new Map(crystals.map(c => [c.id, c]));
    for (const cr of crystals) {
      for (const cid of [...cr.claimers]) {
        const c = crafts[cid];
        if (!c || c.targetId !== cr.id) cr.claimers.delete(cid);
      }
      if (cr.claimers.size >= 3) continue;
      const candidates = [];
      for (const c of crafts) {
        if (!CRAFT_PROFILES[c.kind].canForage || c.targetId !== null || c.cooldown > 0) continue;
        const dist = Math.hypot(c.x - cr.x, c.y - cr.y);
        if (dist < 0.62) candidates.push({ c, dist });
      }
      candidates.sort((a, b) => a.dist - b.dist);
      for (const { c } of candidates.slice(0, 3 - cr.claimers.size)) {
        c.targetId = cr.id;
        c.chaseTime = 0;
        cr.claimers.add(c.id);
      }
    }

    // 3. Depth-sorted PBR crafts (Sky-Whales in back, agile drones in front)
    const ordered = crafts.slice().sort((a, b) => a.depth - b.depth);
    for (const c of ordered) {
      const prof = CRAFT_PROFILES[c.kind];
      if (c.cooldown > 0) c.cooldown = Math.max(0, c.cooldown - dt);
      let desiredAngle = c.heading;
      let desiredSpeed = c.baseSpeed;
      const target = c.targetId !== null ? crystalMap.get(c.targetId) : null;

      if (target && !target.captured) {
        c.chaseTime += dt;
        const dx = target.x - c.x;
        const dy = target.y - c.y;
        const dist = Math.hypot(dx, dy);
        desiredAngle = Math.atan2(dy, dx);
        desiredSpeed = dist < 0.045 ? c.baseSpeed * 0.9 : c.baseSpeed * 2.15;

        if (dist < 0.026) {
          target.captured = true;
          const spec = TIER_SPEC[target.tier] || TIER_SPEC.other;
          c.targetId = null;
          c.cooldown = 0.8;
          c.boostUntil = time + 1.5;
          c.tint = spec.color;
          addShockwave(target.x, target.y, spec.color, target.tier === 'neon' ? 0.17 : 0.11, 2.4);
          addEmote(target.x, target.y - 0.025, spec.emote, spec.color);
          for (const otherId of target.claimers) {
            if (otherId === c.id) continue;
            const loser = crafts[otherId];
            if (loser && loser.targetId === target.id) {
              loser.targetId = null;
              loser.cooldown = 1.3;
              addEmote(loser.x, loser.y - 0.02, '💫💨', pal.coreB);
            }
          }
          target.claimers.clear();
        } else if (c.chaseTime > 10) {
          target.claimers.delete(c.id);
          c.targetId = null;
          c.cooldown = 1.6;
        }
      } else {
        c.targetId = null;
        if (c.kind === 'whale') {
          const driftVy = Math.sin(time * 0.35 + c.phase) * 0.004;
          desiredAngle = Math.atan2(driftVy, c.dir * 0.05);
        } else {
          // Graceful sweeping cruise across the sanctuary with gentle wave altitude
          const targetY = c.driftY + Math.sin(time * 0.45 + c.phase) * 0.11;
          const dy = clamp((targetY - c.y) * 0.85, -0.35, 0.35);
          desiredAngle = Math.atan2(dy, c.dir);
          if (time < c.boostUntil) desiredSpeed *= 1.4;
        }
      }

      if (mouseGravity && pointer.active && !target && c.kind !== 'whale') {
        const mdx = c.x - pointer.x;
        const mdy = c.y - pointer.y;
        const md = Math.hypot(mdx, mdy);
        if (md > 0.01 && md < 0.14) {
          desiredAngle = Math.atan2(mdy, mdx);
          desiredSpeed *= 1.3;
        }
      }

      let diff = desiredAngle - c.heading;
      while (diff > Math.PI) diff -= tau;
      while (diff < -Math.PI) diff += tau;
      const maxDelta = c.maxTurn * dt * (target ? 1.4 : 1);
      c.heading += clamp(diff, -maxDelta, maxDelta);

      const curSpeed = Math.hypot(c.vx, c.vy);
      const nextSpeed = curSpeed + (desiredSpeed - curSpeed) * Math.min(1, dt * 3.2);
      c.vx = Math.cos(c.heading) * nextSpeed;
      c.vy = Math.sin(c.heading) * nextSpeed * 0.82;
      c.x += c.vx * dt;
      c.y += c.vy * dt;

      // Seamless offscreen wrap-around
      const margin = c.kind === 'whale' ? 0.22 : 0.09;
      if (c.x > 1 + margin) { c.x = -margin; c.dir = 1; c.trail.length = 0; }
      if (c.x < -margin)    { c.x = 1 + margin; c.dir = -1; c.trail.length = 0; }
      if (c.y < 0.06) { c.y = 0.06; c.vy = Math.abs(c.vy); }
      if (c.y > 0.94) { c.y = 0.94; c.vy = -Math.abs(c.vy); }

      const px = c.x * w;
      const py = c.y * h;
      const rgb = (time < c.boostUntil + 2.0 && c.tint) ? c.tint : (c.kind === 'jelly' ? pal.coreB : pal.coreA);

      if (c.kind !== 'whale') {
        c.trail.push([px, py]);
        if (c.trail.length > 10) c.trail.shift();
        if (c.trail.length > 2) {
          for (let t = 1; t < c.trail.length; t++) {
            const p0 = c.trail[t - 1], p1 = c.trail[t];
            if (Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) > 90) continue;
            const frac = t / c.trail.length;
            ctx.strokeStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${(frac * 0.28).toFixed(3)})`;
            ctx.lineWidth = frac * 2.0;
            ctx.beginPath();
            ctx.moveTo(p0[0], p0[1]);
            ctx.lineTo(p1[0], p1[1]);
            ctx.stroke();
          }
        }
      }

      const poses = craftPoses?.[c.kind];
      if (poses && poses.length) {
        const poseIdx = Math.floor((((time * prof.hz + c.phase) % 1) + 1) % 1 * poses.length) % poses.length;
        const sprite = poses[poseIdx];
        const dw = c.width * unit;
        const dh = dw * (sprite.height / sprite.width);
        const facingLeft = Math.cos(c.heading) < 0;
        const pitch = facingLeft
          ? clamp(Math.atan2(c.vy, -c.vx), -0.42, 0.42)
          : clamp(Math.atan2(c.vy, c.vx), -0.42, 0.42);

        ctx.save();
        ctx.globalAlpha = c.alpha;
        ctx.translate(px, py);
        if (facingLeft) ctx.scale(-1, 1);
        ctx.rotate(pitch);
        if (time < c.boostUntil) {
          glow(ctx, 0, 0, dw * 0.55, rgb, 0.28);
        }
        ctx.drawImage(sprite, -dw / 2, -dh / 2, dw, dh);
        ctx.restore();
      } else {
        // Minimal luminous fallback while atlas streams in on initial millisecond
        glow(ctx, px, py, 14 * unit, rgb, 0.45);
      }
    }
  }

  function drawShockwavesAndEmotes(w, h, dt) {
    const minDim = Math.min(w, h);
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      sw.r += (sw.maxR - sw.r) * Math.min(1, dt * 3.8) + dt * 0.08;
      sw.alpha = Math.max(0, 1 - sw.r / sw.maxR);
      if (sw.alpha <= 0.02) { shockwaves.splice(i, 1); continue; }
      const x = sw.x * w;
      const y = sw.y * h;
      const rad = sw.r * minDim;
      ctx.save();
      ctx.strokeStyle = `rgba(${sw.rgb[0]},${sw.rgb[1]},${sw.rgb[2]},${(sw.alpha * 0.85).toFixed(3)})`;
      ctx.lineWidth = sw.width * sw.alpha + 0.6;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, tau);
      ctx.stroke();
      if (sw.label && sw.alpha > 0.25) {
        ctx.font = '600 11.5px "Segoe UI","Microsoft JhengHei",sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = `rgba(232,248,255,${(sw.alpha * 0.94).toFixed(3)})`;
        ctx.fillText(sw.label, x, y - rad - 7);
      }
      ctx.restore();
    }
    for (let i = emotes.length - 1; i >= 0; i--) {
      const em = emotes[i];
      em.age += dt;
      em.y += em.vy * dt;
      if (em.age >= em.life) { emotes.splice(i, 1); continue; }
      const alpha = Math.min(1, em.age * 5, (em.life - em.age) * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '15px "Segoe UI Emoji","Segoe UI",sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(em.text, em.x * w, em.y * h);
      ctx.restore();
    }
  }

  function draw(dt = 0.04) {
    if (!active || disposed || !ctx) return;
    const start = performance.now();
    const w = canvas.width;
    const h = canvas.height;
    const pal = currentScene().palette;
    const gravSign = time < flipUntil ? -2.4 : 1;

    ctx.globalAlpha = 1;
    ctx.drawImage(plate, 0, 0);

    // Subtle twinkling stars
    for (const s of stars) {
      ctx.globalAlpha = 0.14 + 0.48 * (0.5 + 0.5 * Math.sin(time * s.speed + s.phase));
      ctx.fillStyle = '#dff2ff';
      ctx.fillRect(s.x * w, s.y * h, s.size, s.size);
    }
    ctx.globalAlpha = 1;

    // Anti-gravity upward stardust motes
    for (const m of motes) {
      m.x += m.vx * dt;
      m.y += m.vy * gravSign * dt;
      if (mouseGravity && pointer.active) {
        const dx = pointer.x - m.x;
        const dy = pointer.y - m.y;
        const d2 = dx * dx + dy * dy;
        if (d2 > 0.0005 && d2 < 0.03) {
          m.x += dx * 0.35 * dt;
          m.y += dy * 0.35 * dt;
        }
      }
      if (m.y < -0.02) { m.y = 1.02; m.x = rand(); }
      if (m.y > 1.02) { m.y = -0.02; m.x = rand(); }
      if (m.x < 0) m.x = 1;
      if (m.x > 1) m.x = 0;
      const rgb = m.hueMix > 0.5 ? pal.coreA : pal.coreB;
      ctx.fillStyle = `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${m.alpha})`;
      ctx.beginPath();
      ctx.arc(m.x * w, m.y * h, m.r, 0, tau);
      ctx.fill();
    }

    drawMonoliths(w, h, pal, dt, gravSign);
    stepCrystalsAndCrafts(w, h, pal, dt, gravSign);
    drawShockwavesAndEmotes(w, h, dt);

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
    setCraftsAtlas(url) {
      if (disposed || !url || craftsAtlasImg?.src === url) return;
      const img = new Image();
      craftsAtlasImg = img;
      img.onload = () => {
        if (disposed || craftsAtlasImg !== img) return;
        craftPoses = bakeCraftPoses(img);
        if (active) draw(0.016);
      };
      img.src = url;
    },
    setMonolithsAtlas(url) {
      if (disposed || !url || monolithsAtlasImg?.src === url) return;
      const img = new Image();
      monolithsAtlasImg = img;
      img.onload = () => {
        if (disposed || monolithsAtlasImg !== img) return;
        monolithSprites = bakeMonolithSprites(img);
        if (active) draw(0.016);
      };
      img.src = url;
    },
    setScene(id) {
      if (!sceneList.some(s => s.id === id) || sceneId === id) return;
      sceneId = id;
      if (plate) bake();
      if (active) draw(0.016);
    },
    setDroneCount(count) {
      droneCount = clamp(Math.round(Number(count) || 16), 6, 36);
      syncCrafts();
    },
    setMouseGravity(enabled) {
      mouseGravity = enabled !== false;
      if (!mouseGravity) pointer.active = false;
    },
    feedTokens(tier = 'neon', count = 6) {
      if (disposed || !active) return false;
      spawnCrystals(tier, clamp(Math.round(count), 1, 12));
      return true;
    },
    consumeTokenUsage(usage) {
      if (disposed || !usage?.events?.length) return;
      const perCrystal = usage.tokensPerCrystal || 40000;
      for (const ev of usage.events) {
        const tier = TIER_SPEC[ev.tier] ? ev.tier : 'other';
        const turnTokens = ev.tokens || 0;
        tokenRemainder[tier] = (tokenRemainder[tier] || 0) + turnTokens;
        let count = Math.floor(tokenRemainder[tier] / perCrystal);
        if (count > 0) {
          tokenRemainder[tier] %= perCrystal;
        } else if (turnTokens >= 1200) {
          // Always give visible feedback for any real model turn
          count = 1;
        }
        count = Math.min(6, count);
        if (count > 0 && shouldRun()) spawnCrystals(tier, count);
        if (shouldRun() && ev.cacheRatio >= 0.5) {
          const pct = Math.round(Math.min(1, ev.cacheRatio) * 100);
          addShockwave(0.64, 0.44, [130, 232, 255], 0.46, 2.8, `❄️ Cache Aegis ${pct}%`);
        }
      }
    },
    triggerCacheShield(ratio = 0.88) {
      if (disposed || !active) return false;
      const pct = Math.round(clamp(ratio, 0, 1) * 100);
      addShockwave(0.64, 0.44, [130, 232, 255], 0.48, 3.0, `❄️ Cache Aegis ${pct}%`);
      addShockwave(0.64, 0.44, [186, 246, 255], 0.34, 1.6);
      return true;
    },
    triggerGravityPulse() {
      if (disposed || !active) return false;
      const pal = currentScene().palette;
      addShockwave(0.64, 0.44, pal.coreA, 0.72, 3.2, '🌊 Gravity Pulse');
      addShockwave(0.64, 0.44, pal.coreB, 0.56, 2.0);
      for (const c of crafts) {
        if (c.kind === 'whale') continue;
        const ang = Math.atan2(c.y - 0.44, c.x - 0.64);
        c.vx += Math.cos(ang) * 0.14;
        c.vy += Math.sin(ang) * 0.14;
        c.boostUntil = time + 1.2;
      }
      return true;
    },
    triggerGravityFlip() {
      if (disposed || !active) return false;
      flipUntil = time + 3.6;
      const pal = currentScene().palette;
      addShockwave(0.64, 0.44, pal.coreB, 0.44, 2.4, '🔄 Gravity Reversed');
      return true;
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
      craftsReady: Boolean(craftPoses),
      monolithsReady: Boolean(monolithSprites),
      fpsLimit: fps, frames,
      craftCount: crafts.length, activeCrystals: crystals.length,
      averageDrawMs: frames ? Number((drawTime / frames).toFixed(3)) : 0,
      canvasWidth: canvas?.width || 0, canvasHeight: canvas?.height || 0
    }),
    dispose() {
      disposed = true;
      active = false;
      release();
      backdropCache.clear();
      craftPoses = null;
      monolithSprites = null;
      document.removeEventListener('visibilitychange', onVis);
      reduced.removeEventListener('change', onVis);
    }
  };
}
