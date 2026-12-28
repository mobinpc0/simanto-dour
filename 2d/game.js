'use strict';
(() => {
  // ---------- Tuning: change these to make the game easier or harder ----------
  const COURSE = 24000;               // distance that equals 100%
  const SPEED_START = 310, SPEED_END = 470;
  const GAP_START = 1.55, GAP_END = 1.0; // seconds between obstacles
  const GRAVITY = 1900, JUMP = 620, JUMP2 = 560;
  const STAND = 64, DUCK = 30, BODY = 24;

  // act: what the player must do. h/base: hitbox height and distance off the ground.
  const TYPES = {
    fence:   { w: 40,  h: 50,  base: 0,  v: 0,    hint: 'লাফ' },
    laser:   { w: 26,  h: 220, base: 40, v: 0,    hint: 'নিচু হও' },
    dog:     { w: 54,  h: 36,  base: 0,  v: -110, hint: 'লাফ' },
    light:   { w: 300, h: 400, base: 38, v: 0,    hint: 'নিচু হয়ে থাকো' },
    officer: { w: 30,  h: 108, base: 0,  v: -35,  hint: 'ডাবল লাফ' },
  };
  const REASON = {
    fence: 'কাঁটাতারে আটকে গেছে।', laser: 'ড্রোনের লেজার দেখে ফেলেছে।',
    dog: 'পুলিশের কুকুর ধরে ফেলেছে।', light: 'সার্চলাইটের আলোয় ধরা পড়েছে।',
    officer: 'পুলিশের হাতে ধরা পড়েছে।',
  };

  const $ = id => document.getElementById(id);
  const cv = $('c'), g = cv.getContext('2d');
  const bn = n => Number(n).toLocaleString('bn-BD');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k) { try { return +localStorage.getItem('border-run-' + k) || 0; } catch { return 0; } },
    set(k, v) { try { localStorage.setItem('border-run-' + k, v); } catch { /* private mode */ } },
  };

  let W = 960, H = 540, scale = 1, groundY = 420;
  let mode = 'menu';                  // menu | run | caught | won | paused
  let x, y, vy, jumps, duck, speed, obs, clock = 0, endT = 0;
  let duckHeld = false, tries = store.get('tries'), best = store.get('best');
  let muted = !!store.get('muted');
  const cleared = {};                 // hints vanish once an obstacle was passed twice

  // ---------- Sound ----------
  let ac;
  function tone(f1, f2, dur, type = 'square', vol = 0.05, delay = 0) {
    if (muted || !ac) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), a = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(a).connect(ac.destination); o.start(t); o.stop(t + dur);
  }
  function wakeAudio() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ac && AC) ac = new AC();
    if (ac && ac.state === 'suspended') ac.resume();
  }

  // ---------- Course ----------
  const speedAt = px => SPEED_START + (SPEED_END - SPEED_START) * Math.min(1, px / COURSE);
  function buildCourse() {
    const names = Object.keys(TYPES), list = [];
    let px = 750, last = '';
    while (px < COURSE - 700) {
      // The first five introduce each obstacle once, then it is random.
      let type = names[list.length];
      if (!type) do type = names[Math.random() * names.length | 0]; while (type === last && Math.random() < 0.7);
      const d = TYPES[type], sp = speedAt(px), p = px / COURSE;
      const w = type === 'light' ? sp * (0.8 + Math.random() * 0.4) : d.w;
      if (type === 'officer') px += sp * 0.3;     // room to take off for a double jump
      list.push({ type, x: px, w, h: d.h, base: d.base, v: d.v, seed: Math.random() * 9, passed: false });
      px += w + sp * (GAP_START + (GAP_END - GAP_START) * p + Math.random() * 0.4);
      if (type === 'officer') px += sp * 0.2;
      last = type;
    }
    return list;
  }

  function reset() { x = 0; y = 0; vy = 0; jumps = 0; duck = false; speed = SPEED_START; obs = buildCourse(); }

  // ---------- Game state ----------
  function start() {
    wakeAudio(); reset(); tries++; store.set('tries', tries);
    mode = 'run'; $('panel').hidden = true; document.activeElement.blur(); hud();
  }
  function show(title, msg, btn, cls) {
    $('title').textContent = title; $('msg').textContent = msg; $('go').textContent = btn;
    $('panel').className = cls || ''; $('panel').hidden = false;
    $('help').hidden = cls === 'caught' || cls === 'won';
  }
  const percent = () => Math.min(100, Math.floor(x / COURSE * 100));
  function saveBest() { if (percent() > best) { best = percent(); store.set('best', best); } }
  function caught(type) {
    mode = 'caught'; endT = clock; saveBest(); hud();
    for (let i = 0; i < 4; i++) tone(i % 2 ? 620 : 880, i % 2 ? 880 : 620, 0.22, 'sawtooth', 0.05, i * 0.22);
    show('ধরা পড়েছে!', `${REASON[type]} ${bn(percent())}% পর্যন্ত গিয়েছিল। তবু সে থামবে না।`, 'আবার চেষ্টা', 'caught');
  }
  function win() {
    mode = 'won'; endT = clock; saveBest(); hud();
    [440, 554, 659, 880].forEach((f, i) => tone(f, f, 0.25, 'triangle', 0.1, i * 0.13));
    show('সে ভেতরে!', `${bn(tries)} বারের চেষ্টায় ১০০% পার হয়েছে।`, 'নতুন করে খেলুন', 'won');
    tries = 0; store.set('tries', 0);
  }
  function togglePause() {
    if (mode === 'run') { mode = 'paused'; duckHeld = false; show('বিরতি', `${bn(percent())}% পার হয়েছে।`, 'চালিয়ে যান'); }
    else if (mode === 'paused') { mode = 'run'; $('panel').hidden = true; }
  }
  function primary() {
    if (mode === 'paused') togglePause();
    // Short delay so a late jump press does not skip the result screen.
    else if (mode === 'menu' || (mode !== 'run' && clock - endT > 0.5)) start();
  }
  function hud() {
    $('pct').textContent = bn(percent()) + '%';
    $('fill').style.width = Math.min(100, x / COURSE * 100) + '%';
    $('best').style.left = best + '%'; $('best').hidden = !best;
    $('tries').textContent = tries ? `চেষ্টা ${bn(tries)}` : '';
  }

  function jump() {
    if (mode !== 'run' || jumps >= 2) return;
    vy = jumps ? JUMP2 : JUMP; jumps++; duck = false;
    tone(jumps === 2 ? 420 : 300, jumps === 2 ? 760 : 560, 0.12);
  }

  function step(dt) {
    clock += dt;
    if (mode === 'won') { x += speed * dt; return; }
    if (mode !== 'run') return;
    speed = speedAt(x); x += speed * dt;

    if (y > 0 || vy > 0) {
      vy -= GRAVITY * (duckHeld && vy < 250 ? 2.4 : 1) * dt;   // hold duck in the air to drop faster
      y += vy * dt;
      if (y <= 0) { y = 0; vy = 0; jumps = 0; }
    }
    duck = duckHeld && y === 0;

    const top = y + (duck ? DUCK : STAND);
    for (const o of obs) {
      if (o.v && o.x - x < 480 && !o.passed) o.x += o.v * dt;
      if (!o.passed && x > o.x + o.w + 10) { o.passed = true; cleared[o.type] = (cleared[o.type] || 0) + 1; }
      const pad = o.type === 'light' ? 0 : 4;
      if (x + BODY / 2 > o.x + pad && x - BODY / 2 < o.x + o.w - pad && y < o.base + o.h - pad && top > o.base) {
        caught(o.type); return;
      }
    }
    if (x >= COURSE) win();
  }

  // ---------- Drawing ----------
  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1), w = innerWidth, h = innerHeight;
    cv.width = w * dpr; cv.height = h * dpr;
    W = Math.max(660, 500 * w / h); scale = w * dpr / W; H = h * dpr / scale;
    groundY = H * (H > W ? 0.66 : 0.78);
  }
  const rect = (c, a, b, w, h) => { g.fillStyle = c; g.fillRect(a, b, w, h); };
  function line(c, w, ...p) {
    g.strokeStyle = c; g.lineWidth = w; g.lineCap = g.lineJoin = 'round'; g.beginPath();
    for (let i = 0; i < p.length; i += 2) i ? g.lineTo(p[i], p[i + 1]) : g.moveTo(p[i], p[i + 1]);
    g.stroke();
  }
  const disc = (c, a, b, r) => { g.fillStyle = c; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); };

  function backdrop() {
    const s = g.createLinearGradient(0, 0, 0, groundY);
    s.addColorStop(0, '#0c1a24'); s.addColorStop(0.65, '#1c4450'); s.addColorStop(1, '#b8663f');
    g.fillStyle = s; g.fillRect(0, 0, W, groundY);
    for (let i = 0; i < 46; i++) rect('rgba(243,234,216,.55)', (i * 197.3) % W, (i * 83.7) % (groundY * 0.55), 1.6, 1.6);
    disc('#f3ead8', W * 0.78, groundY * 0.3, 26);
    // hills
    g.fillStyle = '#17353f'; g.beginPath(); g.moveTo(0, groundY);
    for (let i = 0; i <= W + 20; i += 20) {
      const q = i + x * 0.08;
      g.lineTo(i, groundY - 92 - Math.sin(q * 0.006) * 34 - Math.sin(q * 0.017) * 14);
    }
    g.lineTo(W + 20, groundY); g.fill();
    // border wall with posts and razor wire
    const off = -(x * 0.35 % 64);
    rect('#10272f', 0, groundY - 66, W, 66);
    for (let i = off; i < W + 64; i += 64) {
      rect('#0c1f26', i, groundY - 88, 6, 88);
      g.strokeStyle = '#3d6069'; g.lineWidth = 1.4;
      for (let k = 0; k < 4; k++) { g.beginPath(); g.arc(i + 8 + k * 16, groundY - 74, 9, 0, 7); g.stroke(); }
    }
    // ground
    rect('#2b2118', 0, groundY, W, H - groundY);
    rect('#5b432c', 0, groundY, W, 5);
    for (let i = -(x % 90); i < W; i += 90) { rect('#3b2d20', i, groundY + 20, 34, 4); rect('#3b2d20', i + 48, groundY + 46, 20, 4); }
  }

  // Articulated figure facing right; flip = -1 faces left.
  function person(px, h0, col, o = {}) {
    const { phase = 0, crouch = false, air = false, flip = 1, police = false, s = 1, up = false } = o;
    g.save(); g.translate(px, groundY - h0); g.scale(flip * s, s);
    const a = Math.sin(phase), b = -a, skin = '#c98d62', leg = police ? '#16233f' : '#2e3f52';
    if (crouch) {
      line(leg, 8, -10, -13, 4, -8, 10 + a * 6, -2); line(leg, 8, -10, -13, -14, -6, -20 + b * 5, -2);
      line(col, 13, -10, -16, 9, -20); line(skin, 5, 7, -17, 17, -8 + a * 2);
      disc(skin, 18, -22, 7.5); line(col, 5, 11, -26, 18, -29);
    } else {
      const L = k => air ? (k > 0 ? [8, -18, 18, -13] : [-6, -14, -16, -8])
        : [k * 9 + 4, -15, k * 17 - (k < 0 ? 5 : 0), k < 0 ? -9 : -2];
      for (const k of [b, a]) { const q = L(air ? Math.sign(k || 1) : k); line(leg, 8, 0, -28, ...q); }
      line(skin, 5, 1, -46, b * 11, -36, b * 13 + 7, -32);
      line(col, 14, 0, -30, 4, -46);
      if (up) line(col, 6, 3, -47, -8, -60, -4, -74); else line(col, 6, 3, -46, a * 12, -36, a * 14 + 8, -34);
      disc(skin, 7, -60, 8);
      if (police) { rect('#16233f', -3, -71, 19, 7); rect('#ffb84d', 7, -70, 4, 4); }
      else { line(col, 6, 0, -57, 1, -66, 8, -69); }
    }
    g.restore();
  }

  function beam(ax, ay, x1, x2, yb) {
    const gr = g.createLinearGradient(0, ay, 0, yb);
    gr.addColorStop(0, 'rgba(255,214,130,.6)'); gr.addColorStop(1, 'rgba(255,214,130,.26)');
    g.fillStyle = gr; g.beginPath(); g.moveTo(ax - 5, ay); g.lineTo(ax + 5, ay); g.lineTo(x2, yb); g.lineTo(x1, yb); g.fill();
  }

  function obstacle(o, sx) {
    const G = groundY, t = clock + o.seed;
    if (o.type === 'fence') {
      line('#8a9aa0', 5, sx + 4, G, sx + 4, G - 46); line('#8a9aa0', 5, sx + 36, G, sx + 36, G - 46);
      line('#8a9aa0', 3, sx + 4, G - 4, sx + 36, G - 34, sx + 4, G - 34, sx + 36, G - 4);
      g.strokeStyle = '#e3ddcf'; g.lineWidth = 2;
      for (let i = 0; i < 4; i++) { g.beginPath(); g.arc(sx + 5 + i * 10, G - 43, 7, 0, 7); g.stroke(); }
    } else if (o.type === 'laser') {
      const cx = sx + 13, dy = G - 262 + Math.sin(t * 4) * 3;
      g.fillStyle = 'rgba(232,85,58,.3)'; g.fillRect(sx, dy + 8, 26, G - 40 - dy - 8);
      rect('#ff7a5c', cx - 2, dy + 8, 4, G - 40 - dy - 8); rect('#ff7a5c', sx - 3, G - 42, 32, 4);
      rect('#26343b', cx - 17, dy - 8, 34, 16); line('#26343b', 4, cx - 32, dy - 11, cx + 32, dy - 11);
      line('#9fb0b5', 2, cx - 32 - 12 * Math.cos(t * 40), dy - 15, cx - 32 + 12 * Math.cos(t * 40), dy - 15);
      line('#9fb0b5', 2, cx + 32 - 12 * Math.cos(t * 40), dy - 15, cx + 32 + 12 * Math.cos(t * 40), dy - 15);
      disc('#e8553a', cx, dy, 4);
    } else if (o.type === 'dog') {
      const a = Math.sin(t * 20) * 9, c = '#6b4a2f', d = '#33241a';
      line(d, 5, sx + 16, G - 18, sx + 12 + a, G - 2); line(d, 5, sx + 40, G - 18, sx + 44 - a, G - 2);
      line(c, 14, sx + 16, G - 22, sx + 40, G - 22); line(c, 5, sx + 43, G - 24, sx + 54, G - 33);
      line(c, 11, sx + 13, G - 25, sx + 8, G - 32); line(d, 6, sx + 6, G - 32, sx - 1, G - 30);
      line(d, 4, sx + 11, G - 37, sx + 13, G - 42); line('#3a6ea5', 4, sx + 11, G - 20, sx + 17, G - 27);
    } else if (o.type === 'light') {
      const tx = sx + o.w / 2, ty = G - 250;
      line('#0a171d', 6, tx - 24, G - 4, tx - 12, ty + 26, tx + 12, ty + 26, tx + 24, G - 4);
      line('#0a171d', 3, tx - 22, G - 40, tx + 16, G - 110, tx - 16, G - 160);
      rect('#0a171d', tx - 26, ty - 14, 52, 40); rect('#0a171d', tx - 32, ty - 20, 64, 8);
      beam(tx, ty + 12, sx, sx + o.w, G); disc('#fff3cf', tx, ty + 10, 9);
      g.fillStyle = 'rgba(255,224,150,.3)'; g.fillRect(sx, G - 4, o.w, 9);
    } else {
      person(sx + 15, 0, '#2f5597', { flip: -1, police: true, s: 1.45, phase: t * 7, up: true });
    }
  }
  function grass(o, sx) {      // drawn in front of the runner, so he hides in it
    g.fillStyle = '#4f7046'; g.beginPath();
    for (let i = 4; i < o.w - 6; i += 9) {
      const h = 27 + 9 * Math.sin(i * 1.7 + o.seed), s = sx + i, sway = calm ? 0 : Math.sin(clock * 2 + i) * 2;
      g.moveTo(s - 4, groundY + 2); g.lineTo(s + 2 + sway, groundY - h); g.lineTo(s + 5, groundY + 2);
    }
    g.fill();
  }
  function hint(o, sx) {
    if ((cleared[o.type] || 0) >= 2 || o.passed) return;
    const text = TYPES[o.type].hint, mid = sx + Math.min(o.w, 300) / 2;
    const yy = groundY - (o.type === 'laser' || o.type === 'light' ? 290 : o.h + 40);
    g.font = '700 18px "Noto Sans Bengali","Nirmala UI",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    const tw = g.measureText(text).width + 22;
    rect('#f3ead8', mid - tw / 2, yy - 16, tw, 32); g.fillStyle = '#1b1206'; g.fillText(text, mid, yy + 1);
  }

  function gate(sx) {
    rect('#0a171d', sx, groundY - 190, 26, 190); rect('#0a171d', sx + 150, groundY - 190, 26, 190);
    rect('#ffd98f', sx + 26, groundY - 150, 124, 150); rect('#0a171d', sx - 12, groundY - 210, 200, 60);
    g.fillStyle = '#ffb84d'; g.font = '700 26px "Noto Sans Bengali","Nirmala UI",sans-serif';
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('প্রবেশ', sx + 88, groundY - 179);
  }

  function draw() {
    const px = W * 0.22, cam = Math.min(x, COURSE) - px;
    g.setTransform(scale, 0, 0, scale, 0, 0);
    const k = mode === 'caught' && !calm ? Math.max(0, 0.35 - (clock - endT)) * 26 : 0;
    g.translate(Math.sin(clock * 90) * k, Math.cos(clock * 70) * k);
    backdrop();
    gate(COURSE - cam);
    const vis = obs.filter(o => o.x - cam < W + 80 && o.x + o.w - cam > -80);
    vis.forEach(o => obstacle(o, o.x - cam));

    // police chasing behind, with flashing lights
    if (mode !== 'won' && mode !== 'menu') {
      const near = mode === 'caught' ? Math.min(1, (clock - endT) * 3) : 0;
      const cx = 18 + near * (px - 62), blue = calm || Math.sin(clock * 7) > 0;
      const gl = g.createRadialGradient(0, groundY - 50, 5, 0, groundY - 50, 150);
      gl.addColorStop(0, blue ? 'rgba(80,140,255,.5)' : 'rgba(232,85,58,.5)'); gl.addColorStop(1, 'rgba(0,0,0,0)');
      g.fillStyle = gl; g.fillRect(0, groundY - 200, 150, 200);
      person(cx, 0, '#2f5597', { police: true, phase: near === 1 ? 0 : clock * 13, s: 1.1 });
    }
    const rx = mode === 'won' ? px + Math.min(x - COURSE, 88) : px;
    if (mode === 'caught') person(rx, y, '#e8553a', { up: true, crouch: duck });
    else person(rx, y, '#e8553a', { phase: mode === 'won' && x - COURSE > 88 ? 0 : x * 0.05, crouch: duck, air: y > 0 });
    vis.forEach(o => { if (o.type === 'light') grass(o, o.x - cam); });
    if (mode === 'run') vis.forEach(o => hint(o, o.x - cam));
  }

  // ---------- Input ----------
  const JUMP_KEYS = ['Space', 'ArrowUp', 'KeyW'], DUCK_KEYS = ['ArrowDown', 'KeyS'];
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const onButton = e.target.tagName === 'BUTTON' && e.target.id !== 'go';
    if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) togglePause(); return; }
    if (e.code === 'KeyM') { if (!e.repeat) toggleMute(); return; }
    if (DUCK_KEYS.includes(e.code)) { duckHeld = true; e.preventDefault(); return; }
    if (onButton || !(JUMP_KEYS.includes(e.code) || e.code === 'Enter')) return;
    e.preventDefault(); if (e.repeat) return;
    if (mode === 'run') { if (e.code !== 'Enter') jump(); } else primary();
  });
  addEventListener('keyup', e => { if (DUCK_KEYS.includes(e.code)) duckHeld = false; });
  const duckPointers = new Set();
  cv.addEventListener('pointerdown', e => {
    if (mode !== 'run') return;
    e.preventDefault();
    if (e.clientX < innerWidth / 2) { duckPointers.add(e.pointerId); duckHeld = true; } else jump();
  });
  const release = e => { if (duckPointers.delete(e.pointerId) && !duckPointers.size) duckHeld = false; };
  addEventListener('pointerup', release); addEventListener('pointercancel', release);
  addEventListener('contextmenu', e => e.preventDefault());

  function toggleMute() { muted = !muted; store.set('muted', muted ? 1 : 0); $('wave').style.display = muted ? 'none' : ''; }
  $('wave').style.display = muted ? 'none' : '';
  $('mute').onclick = e => { toggleMute(); e.currentTarget.blur(); };
  $('pause').onclick = e => { togglePause(); e.currentTarget.blur(); };
  $('go').onclick = primary;
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'run') togglePause(); });
  addEventListener('blur', () => { duckHeld = false; });
  addEventListener('resize', resize);

  // ---------- Loop (fixed step, so speed is the same on every screen) ----------
  let prev = 0, acc = 0;
  function frame(now) {
    acc += Math.min(0.1, (now - prev) / 1000); prev = now;
    while (acc >= 1 / 120) { step(1 / 120); acc -= 1 / 120; }
    if (mode === 'run') hud();
    draw(); requestAnimationFrame(frame);
  }
  resize(); reset(); hud();
  show('সীমান্ত দৌড়', 'কাঁটাতার, ড্রোন, কুকুর আর পুলিশ পেরিয়ে তাকে ভেতরে নিয়ে যান। একটা ভুল মানেই ধরা, আর ১০০% মানেই সে ভেতরে।', 'দৌড় শুরু');
  requestAnimationFrame(frame);

  // Small debugging hook, used for automated play tests.
  window.borderRun = {
    start, step, jump, draw, hud, setDuck(v) { duckHeld = v; },
    get state() { return { mode, x, y, vy, jumps, speed, obs, percent: percent(), tries }; },
  };
})();
