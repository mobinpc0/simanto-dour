'use strict';
(() => {
  // ---------- Tuning: change these to make the game easier or harder ----------
  const COURSE = 2200;                     // metres that equal 100%
  const SPEED_START = 15, SPEED_END = 27;  // metres per second
  const GAP_START = 1.05, GAP_END = 0.85;  // seconds between obstacle rows
  const GRAVITY = 30, JUMP = 11.3, ROLL_TIME = 0.6;
  // Defence, in seconds before you reach a row. Bigger = more warning.
  const BLOCK_AT = 1.0, BLOCK_MIN = 0.7;   // cars, officers and drones step into your lane
  const FIRE_AT = 1.6, SHELL_AT = 0.75;    // tank fires / its shell lands this long before the tank
  const LANE = 2.2, ROOF = 2.5, RAMP = 4, TRUCK = 8;

  const $ = id => document.getElementById(id);
  const bn = n => Number(n).toLocaleString('bn-BD');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = {
    get(k) { try { return +localStorage.getItem('border-3d-' + k) || 0; } catch { return 0; } },
    set(k, v) { try { localStorage.setItem('border-3d-' + k, v); } catch { /* private mode */ } },
  };
  function show(title, msg, btn, cls = '') {
    $('title').textContent = title; $('msg').textContent = msg;
    $('go').textContent = btn; $('go').hidden = !btn;
    $('panel').className = cls; $('panel').hidden = false; $('help').hidden = $('note').hidden = !btn || cls !== '';
  }

  if (!window.THREE) { show('সীমান্ত দৌড়', '3D লাইব্রেরি লোড হয়নি। ইন্টারনেট সংযোগ দেখে পেজটা আবার লোড করুন।', ''); return; }
  THREE.ColorManagement.legacyMode = false;
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: true }); }
  catch { show('সীমান্ত দৌড়', 'এই ব্রাউজারে WebGL চালু নেই, তাই 3D গেম চলবে না।', ''); return; }
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;

  // ---------- Building blocks ----------
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 0.1, 260);
  const cube = new THREE.BoxGeometry(1, 1, 1), mats = {};
  const mat = c => mats[c] || (mats[c] = new THREE.MeshLambertMaterial({ color: c }));
  const glow = (c, o = 1) => mats[c + '/' + o] || (mats[c + '/' + o] =
    new THREE.MeshBasicMaterial({ color: c, transparent: o < 1, opacity: o, depthWrite: o === 1, side: THREE.DoubleSide }));
  function box(parent, m, w, h, d, x = 0, y = 0, z = 0) {
    const b = new THREE.Mesh(cube, typeof m === 'string' ? mat(m) : m);
    b.scale.set(w, h, d); b.position.set(x, y, z);
    b.castShadow = b.receiveShadow = !b.material.isMeshBasicMaterial;
    parent.add(b); return b;
  }
  function group(parent, x = 0, y = 0, z = 0) { const o = new THREE.Group(); o.position.set(x, y, z); parent.add(o); return o; }

  // ---------- Sky, light, ground ----------
  const HORIZON = '#f0a878';
  {
    const c = document.createElement('canvas'); c.width = 4; c.height = 256;
    const q = c.getContext('2d'), s = q.createLinearGradient(0, 0, 0, 256);
    s.addColorStop(0, '#2d6386'); s.addColorStop(0.3, '#7fa3ab'); s.addColorStop(0.5, HORIZON); s.addColorStop(1, HORIZON);
    q.fillStyle = s; q.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; scene.background = t;
  }
  scene.fog = new THREE.Fog(HORIZON, 45, 105);
  scene.add(new THREE.HemisphereLight('#dcefff', '#a5744d', 0.85));
  const sun = new THREE.DirectionalLight('#ffe2b8', 1.25);
  sun.position.set(-9, 17, 9); sun.target.position.set(0, 0, -9); sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -0.002;
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 24, bottom: -20, near: 1, far: 60 });
  scene.add(sun, sun.target);

  const flat = (c, w, d, y) => { const p = box(scene, c, w, 0.1, d, 0, y - 0.05, -d / 2 + 25); p.castShadow = false; };
  flat('#b98a5c', 260, 200, -0.04); flat('#4c5660', 7.4, 200, 0);
  {
    const m = new THREE.Mesh(new THREE.CircleGeometry(13, 40), new THREE.MeshBasicMaterial({ color: '#ffe3a3', fog: false }));
    m.position.set(-24, 17, -190); scene.add(m);
    const far = new THREE.MeshBasicMaterial({ color: '#b87a6c', fog: false });   // the city he is running to
    for (let i = 0; i < 34; i++) box(scene, far, 6, 6 + (i * 37 % 17), 4, -99 + i * 6, 3, -170);
  }
  // Repeating roadside: one instanced set that slides back every 4 m
  const slide = group(scene);
  function repeat(geo, m, step, x, y, sx, sy, sz, sides = [-1, 1]) {
    const n = Math.ceil(128 / step) * sides.length, im = new THREE.InstancedMesh(geo, m, n), o = new THREE.Object3D();
    let i = 0;
    for (const s of sides) for (let k = 0; k < n / sides.length; k++) {
      o.position.set(x * s, y, 14 - k * step); o.scale.set(sx, sy, sz); o.updateMatrix(); im.setMatrixAt(i++, o.matrix);
    }
    im.frustumCulled = false; im.receiveShadow = true; slide.add(im);
  }
  repeat(cube, mat('#f4e9d2'), 4, LANE / 2, 0.01, 0.12, 0.03, 1.8);
  repeat(cube, mat('#d9c9a8'), 4, 3.85, 0.08, 0.35, 0.3, 3.9);
  repeat(cube, mat('#8fa09c'), 4, 7.2, 1.4, 0.3, 2.8, 3.85);
  repeat(cube, mat('#5c6f70'), 4, 7.1, 1.7, 0.5, 3.4, 0.35);
  repeat(new THREE.TorusGeometry(0.42, 0.025, 4, 12), mat('#e6e6dd'), 1, 7.2, 3.15, 1, 1, 1);

  // Scenery behind the wall
  const props = [];
  for (let i = 0; i < 30; i++) {
    const s = i % 2 ? 1 : -1, p = group(scene, s * (11 + (i * 13 % 8)), 0, 0);
    if (i % 5 === 0) {                                  // watchtower
      p.position.x = s * 9.6;
      for (const a of [-0.9, 0.9]) for (const b of [-0.9, 0.9]) box(p, '#5a4636', 0.2, 6, 0.2, a, 3, b);
      box(p, '#7b5f47', 2.8, 1.3, 2.8, 0, 6.5, 0); box(p, '#33424d', 2.5, 1, 2.5, 0, 7.6, 0); box(p, '#b3452f', 3.3, 0.35, 3.3, 0, 8.3, 0);
    } else if (i % 5 < 3) {                             // house
      const h = 4 + i * 7 % 6, c = ['#d98d5f', '#5f8f93', '#e0b65c', '#b5615a'][i % 4];
      box(p, c, 5, h, 6, 0, h / 2, 0); box(p, '#6b4a3c', 5.5, 0.4, 6.5, 0, h, 0);
      for (let k = 0; k < 3; k++) box(p, '#ffe6a6', 0.1, 0.9, 0.9, -s * 2.52, h - 1.4, -2 + k * 2);
    } else {                                            // tree
      box(p, '#6b4a33', 0.4, 4, 0.4, 0, 2, 0); box(p, '#4d7a4a', 2.8, 2, 2.8, 0, 4.6, 0); box(p, '#5f9155', 1.9, 1.5, 1.9, 0, 6, 0);
    }
    p.userData.base = i * 4.4; props.push(p);
  }

  // ---------- People ----------
  const ball = new THREE.SphereGeometry(1, 16, 12);
  const tex = (w, h, draw) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'));
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4; return t;
  };
  const camo = new THREE.MeshLambertMaterial({ map: (() => {    // pixel camouflage
    const t = tex(128, 128, q => {
      q.fillStyle = '#77784f'; q.fillRect(0, 0, 128, 128);
      let n = 7; const rnd = () => (n = (n * 16807) % 2147483647) / 2147483647;
      for (const col of ['#a59d70', '#4a5a32', '#66492f', '#2f3822'])
        for (let i = 0; i < 24; i++) {
          let x = rnd() * 128, y = rnd() * 128; q.fillStyle = col;
          for (let k = 0; k < 9; k++) { q.fillRect(x & ~3, y & ~3, 8 + (rnd() * 3 | 0) * 4, 4); x += rnd() * 12 - 6; y += 4; }
        }
    });
    return t;
  })() });
  const bgbSign = new THREE.MeshBasicMaterial({ map: tex(128, 64, q => {
    q.fillStyle = '#28341f'; q.fillRect(0, 0, 128, 64); q.fillStyle = '#f2ecd6';
    q.font = '700 44px Arial,sans-serif'; q.textAlign = 'center'; q.textBaseline = 'middle'; q.fillText('BGB', 64, 35);
  }) });
  const patchGeo = new THREE.PlaneGeometry(1, 0.5);
  function patch(parent, w, x, y, z, ry) { const p = new THREE.Mesh(patchGeo, bgbSign); p.scale.set(w, w, 1); p.position.set(x, y, z); p.rotation.y = ry; parent.add(p); }
  const capsules = {};
  function part(parent, m, r1, len, x = 0, y = 0, z = 0) {       // rounded limb or torso piece
    const g = capsules[r1 + '/' + len] || (capsules[r1 + '/' + len] = new THREE.CapsuleGeometry(r1, len, 4, 12));
    const o = new THREE.Mesh(g, typeof m === 'string' ? mat(m) : m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o;
  }
  function orb(parent, c, sx, sy, sz, x = 0, y = 0, z = 0) {
    const o = new THREE.Mesh(ball, typeof c === 'string' ? mat(c) : c); o.scale.set(sx, sy, sz); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o;
  }
  // A Border Guard soldier: camouflage, green beret, black boots
  function person() {
    const root = group(scene), spin = group(root, 0, 0.5), body = group(spin, 0, -0.5), SKIN = '#b9805a', BLACK = '#17191a';
    part(body, camo, 0.2, 0.3, 0, 1.24).scale.set(1.2, 1, 0.82);
    part(body, camo, 0.17, 0.08, 0, 0.93).scale.set(1.1, 1, 0.82);
    box(body, BLACK, 0.47, 0.08, 0.35, 0, 1.0, 0); box(body, '#c9a227', 0.08, 0.06, 0.02, 0, 1.0, -0.18);
    for (const x of [-0.13, 0.13]) { box(body, '#4a5234', 0.14, 0.14, 0.07, x, 1.14, -0.16); box(body, BLACK, 0.06, 0.45, 0.03, x * 1.1, 1.34, -0.165); }
    patch(body, 0.3, 0, 1.36, 0.181, 0); patch(body, 0.13, -0.11, 1.42, -0.19, Math.PI);
    part(body, SKIN, 0.065, 0.08, 0, 1.56);
    orb(body, SKIN, 0.135, 0.165, 0.14, 0, 1.72, 0);
    orb(body, '#1c1410', 0.142, 0.12, 0.145, 0, 1.775, 0.018);
    for (const x of [-0.05, 0.05]) { orb(body, '#f4eee6', 0.022, 0.012, 0.01, x, 1.735, -0.134); orb(body, BLACK, 0.01, 0.011, 0.008, x, 1.735, -0.143);
      box(body, '#1c1410', 0.055, 0.012, 0.012, x, 1.765, -0.138); orb(body, SKIN, 0.025, 0.04, 0.02, x * 2.7, 1.71, 0); }
    orb(body, '#a9714d', 0.024, 0.038, 0.03, 0, 1.7, -0.14);
    box(body, '#22160f', 0.08, 0.018, 0.015, 0, 1.662, -0.14); box(body, '#8e4b3e', 0.055, 0.012, 0.012, 0, 1.637, -0.13);
    const beret = orb(body, '#2d4a28', 0.175, 0.065, 0.175, 0.025, 1.87, 0); beret.rotation.z = -0.18;
    box(body, '#c9a227', 0.04, 0.045, 0.015, -0.06, 1.87, -0.16);
    const limb = (x, y, w, c2, len) => {
      const a = group(body, x, y), b = group(a, 0, -len);
      part(a, camo, w, len - w, 0, -len / 2); part(b, c2, w * 0.82, len - w, 0, -len / 2); return { a, b };
    };
    const legs = [-0.12, 0.12].map(x => { const l = limb(x, 0.9, 0.1, camo, 0.42);
      part(l.b, BLACK, 0.092, 0.1, 0, -0.36); box(l.b, BLACK, 0.16, 0.09, 0.28, 0, -0.45, -0.06); return l; });
    const arms = [-0.31, 0.31].map(x => { const l = limb(x, 1.44, 0.08, camo, 0.3);
      orb(l.a, camo, 0.105, 0.11, 0.105); orb(l.b, SKIN, 0.05, 0.065, 0.045, 0, -0.32, 0);
      patch(l.a, 0.11, Math.sign(x) * 0.083, -0.1, 0, Math.sign(x) * Math.PI / 2); return l; });
    return { root, spin, body, legs, arms };
  }

  // A drawing with a bright rim around it, so the character stands out from the background
  const RIM = 7;
  function rimmed(img, colour, extra) {
    const cut = document.createElement('canvas'); cut.width = img.width; cut.height = img.height;
    const c = cut.getContext('2d'); c.drawImage(img, 0, 0); c.globalCompositeOperation = 'source-in'; c.fillStyle = colour; c.fillRect(0, 0, img.width, img.height);
    return tex(img.width + RIM * 2, img.height + RIM * 2, q => {
      for (let i = 0; i < 16; i++) q.drawImage(cut, RIM + Math.cos(i * Math.PI / 8) * RIM, RIM + Math.sin(i * Math.PI / 8) * RIM);
      q.translate(RIM, RIM); q.drawImage(img, 0, 0); if (extra) extra(q);
    });
  }

  // The runner: the supplied drawings shown on a card that always turns toward the camera
  function artRunner() {
    const HEIGHT = 2.5, root = group(scene), body = group(root);
    const card = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0),
      new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, visible: false }));
    body.add(card);
    const shade = new THREE.Mesh(new THREE.CircleGeometry(0.45, 20), glow('#000000', 0.3)); shade.rotation.x = -Math.PI / 2; root.add(shade);
    const views = {};
    const cuffs = (q, pts) => {                      // rings on the wrists, joined by a chain
      q.lineCap = 'round';
      for (const [col, w] of [['#3c464e', 11], ['#d3dce2', 6]]) {
        q.strokeStyle = col; q.lineWidth = w;
        if (pts.length > 1) { q.setLineDash([9, 9]); q.beginPath(); q.moveTo(pts[0][0], pts[0][1]); q.quadraticCurveTo((pts[0][0] + pts[1][0]) / 2, pts[0][1] + 90, pts[1][0], pts[1][1]); q.stroke(); q.setLineDash([]); }
        for (const [x, y] of pts) { q.beginPath(); q.ellipse(x, y, 17, 9, 0, 0, 7); q.stroke(); }
      }
    };
    const load = (name, src, pts) => {
      const img = new Image();
      img.onload = () => {
        const t = rimmed(img, '#fff8e1', pts && (q => cuffs(q, pts)));
        views[name] = { t, aspect: (img.width + RIM * 2) / (img.height + RIM * 2) };
      };
      img.src = src;
    };
    for (const k of ['front', 'quarter', 'side', 'back', 'run', 'run2', 'dodge']) load(k, window.ART[k]);
    window.ART.roll.forEach((src, i) => load('roll' + i, src));
    load('frontCuffed', window.ART.front, [[34, 372], [229, 372]]);
    load('sideCuffed', window.ART.side, [[76, 384]]);
    const p = { root, body, card, shade, art: true, flip: 1 };
    p.show = name => {
      const view = views[name]; if (!view) return;
      if (card.material.map !== view.t) { card.material.map = view.t; card.material.visible = true; card.material.needsUpdate = true; }
      card.scale.set(HEIGHT * view.aspect * (name.startsWith('side') ? p.flip : 1), HEIGHT, 1);
    };
    return p;
  }
  function artPose(p, kind, t) {
    const stride = Math.sin(t) > 0 ? 'run' : 'run2';
    p.body.scale.set(1, 1, 1); p.body.position.y = 0; p.body.rotation.z = 0;
    if (kind === 'cuffed') { p.show(t ? 'sideCuffed' : 'frontCuffed'); if (t) p.body.position.y = Math.abs(Math.sin(t)) * 0.06; }
    else if (kind === 'up') p.show('back');
    else if (mode === 'menu') { p.show('quarter'); p.body.position.y = calm ? 0 : Math.abs(Math.sin(t * 0.3)) * 0.04; }
    else if (kind === 'roll') p.show('roll' + Math.min(window.ART.roll.length - 1, Math.floor(t * window.ART.roll.length)));   // drawn somersault
    else if ((mode === 'run' || mode === 'paused') && dodge > 0 && kind === 'run') {   // side-step: lean into the new lane
      p.show('dodge'); p.body.rotation.z = -dodgeDir * 0.22 * Math.sin(Math.PI * (1 - dodge / DODGE_TIME));
    }
    else if (kind === 'air') { p.show('run'); p.body.rotation.z = 0.05; }
    else { p.show(stride); p.body.position.y = Math.abs(Math.cos(t)) * 0.09; p.body.rotation.z = calm ? 0 : Math.sin(t) * 0.045; }
  }

  // Dancing supporter beside the road, alternating sides
  const CHEER_GAP = 22, FRAME_TIME = 0.18, cheers = [], cheerFrames = [];
  {
    const geo = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
    for (let i = 0; i < 6; i++) {
      const c = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4, side: THREE.DoubleSide }));
      c.visible = false; scene.add(c); cheers.push(c);
    }
    window.ART.cheer.forEach((src, k) => {
      const img = new Image();
      img.onload = () => {
        cheerFrames[k] = rimmed(img, '#ffd54a');
        cheers.forEach(c => c.scale.set(3.8 * img.width / img.height, 3.8, 1));
      };
      img.src = src;
    });
  }

  // ---------- Speech bubbles ----------
  const bubbleMats = {}, talk = new Map();
  function bubbleMat(text) {
    return bubbleMats[text] || (bubbleMats[text] = new THREE.SpriteMaterial({ depthTest: false, fog: false, map: tex(384, 144, q => {
      q.fillStyle = '#fff6e6'; q.strokeStyle = '#14212b'; q.lineWidth = 8; q.lineJoin = 'round';
      q.beginPath(); q.moveTo(24, 8); q.lineTo(360, 8); q.lineTo(376, 24); q.lineTo(376, 92); q.lineTo(360, 108); q.lineTo(220, 108);
      q.lineTo(192, 138); q.lineTo(164, 108); q.lineTo(24, 108); q.lineTo(8, 92); q.lineTo(8, 24); q.closePath(); q.fill(); q.stroke();
      q.fillStyle = '#14212b'; q.textAlign = 'center'; q.textBaseline = 'middle';
      q.font = '700 58px "Noto Sans Bengali","Nirmala UI",sans-serif'; q.fillText(text, 192, 60, 340);
    }) }));
  }
  function shout(who, text, time = 1.1) { talk.set(who, { text, until: clock + time }); }
  const bubbles = [];
  function bubble(i, who, x, y, z) {
    const t = talk.get(who), b = bubbles[i] || (bubbles[i] = scene.add(new THREE.Sprite(bubbleMat('!'))) && scene.children[scene.children.length - 1]);
    b.visible = !!t && t.until > clock && (mode === 'run' || mode === 'paused' || mode === 'caught');
    if (!b.visible) return;
    b.material = bubbleMat(t.text); b.position.set(x, y, z); const k = Math.max(1, Math.min(3.2, (camera.position.z - z) / 9)); b.scale.set(2.3 * k, 0.86 * k, 1); b.renderOrder = 10;   // stays readable far away
  }
  const CHEERS = ['দৌড়াও!', 'সাবাশ!', 'আরেকটু!', 'থেমো না!', 'পারবে!'];
  function tap(e) {                                    // tap a character and they answer
    const ray = new THREE.Raycaster(); ray.setFromCamera({ x: e.clientX / innerWidth * 2 - 1, y: 1 - e.clientY / innerHeight * 2 }, camera);
    const hit = ray.intersectObjects([hero.card, cop.root, ...cheers.filter(c => c.visible)], true)[0];
    if (!hit) return;
    let o = hit.object; while (o !== hero.card && o !== cop.root && !cheers.includes(o)) o = o.parent;
    if (o === hero.card) shout(hero, 'আমি থামব না!'); else if (o === cop.root) shout(cop, 'থামো!');
    else { o.userData.hop = clock + 1.2; shout(o, CHEERS[Math.floor(Math.random() * CHEERS.length)], 1.4); }
    tone(660, 990, 0.1, 'triangle', 0.05);
  }

  function pose(p, kind, t = 0) {
    if (p.art) return artPose(p, kind, t);
    const s = Math.sin(t);
    p.spin.rotation.x = 0; p.body.scale.setScalar(1); p.body.position.set(0, -0.5, 0); p.body.rotation.x = 0;
    p.legs.forEach((l, i) => {
      const k = i ? s : -s;
      l.a.rotation.x = kind === 'run' ? k * 0.95 : kind === 'air' ? (i ? 1.1 : -0.3) : 0;
      l.b.rotation.x = kind === 'run' ? -0.35 - Math.max(0, -Math.cos(t) * (i ? 1 : -1)) * 1.1 : kind === 'air' ? -1.1 : 0;
    });
    p.arms.forEach((l, i) => {
      const k = i ? -s : s;
      l.a.rotation.set(kind === 'run' ? k * 0.9 : kind === 'air' ? 1.9 : kind === 'up' ? 2.9 : 0, 0, kind === 'grab' ? (i ? 1.4 : -1.4) : 0);
      l.b.rotation.x = kind === 'run' ? 1.2 : 0;
    });
    if (kind === 'run') { p.body.rotation.x = -0.12; p.body.position.y += Math.abs(Math.cos(t)) * 0.07; }
    if (kind === 'roll') {
      p.spin.rotation.x = -t * Math.PI * 2; p.body.scale.setScalar(0.62); p.body.position.y = -0.62;
      p.legs.forEach(l => { l.a.rotation.x = 1.9; l.b.rotation.x = -2; });
    }
  }
  const hero = artRunner(), cop = person();
  cop.root.scale.setScalar(1.12);
  const siren = new THREE.PointLight('#4a86ff', 0, 9); scene.add(siren);

  // ---------- Obstacles. Front face sits at local z = 0, body extends to -z ----------
  const cone = new THREE.ConeGeometry(1.25, 8, 24, 1, true), disc = new THREE.CircleGeometry(1.25, 28);
  // The collectible: a floating sign that reads চেতনা
  const chetonaGeo = new THREE.PlaneGeometry(1.5, 0.75), chetonaMat = (() => {
    const c = document.createElement('canvas'); c.width = 256; c.height = 128; const q = c.getContext('2d');
    q.lineJoin = 'round'; q.lineWidth = 28; q.strokeStyle = '#ffc53d'; q.strokeRect(18, 22, 220, 84);
    q.lineWidth = 14; q.strokeStyle = q.fillStyle = '#0f6b46'; q.strokeRect(18, 22, 220, 84); q.fillRect(18, 22, 220, 84);
    q.fillStyle = '#fff6e6'; q.textAlign = 'center'; q.textBaseline = 'middle';
    q.font = '700 68px "Noto Sans Bengali","Nirmala UI",sans-serif'; q.fillText('চেতনা', 128, 68);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
    return new THREE.MeshBasicMaterial({ map: t, transparent: true, alphaTest: 0.4 });
  })();
  const wedge = (() => {
    const s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(RAMP, 0); s.lineTo(RAMP, ROOF); s.lineTo(0, 0);
    return new THREE.ExtrudeGeometry(s, { depth: 2, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-1, 0, 0);
  })();
  function truckBody(n, z) {
    box(n, '#55633a', 2, 1.75, TRUCK, 0, 1.6, z - TRUCK / 2); box(n, '#b9b08a', 2.03, 0.3, TRUCK - 0.6, 0, 1.45, z - TRUCK / 2);
    box(n, '#3b4628', 1.9, 0.06, TRUCK - 0.2, 0, 2.48, z - TRUCK / 2); box(n, '#1a232b', 1.7, 0.5, TRUCK - 0.4, 0, 0.5, z - TRUCK / 2);
    for (const w of [-1.3, -4, -6.7]) box(n, '#1a1d20', 2.06, 0.8, 0.8, 0, 0.42, z + w);
  }
  function riser(root, depth) {                      // hidden under a striped plate until the runner gets close
    for (let i = 0; i < 5; i++) box(root, i % 2 ? '#14212b' : '#ffc53d', 0.42, 0.03, 0.5, -0.84 + i * 0.42, 0.01, -0.15);
    root.userData.depth = depth; return root.userData.rise = group(root);
  }
  const ring = new THREE.RingGeometry(0.75, 1, 28);
  const BUILD = {
    tank(n) {
      const g1 = '#66724a', g2 = '#4d5838', dark = '#23281d';
      for (const x of [-0.78, 0.78]) {
        box(n, dark, 0.48, 0.8, 4.8, x, 0.45, -2.5);
        for (let i = 0; i < 5; i++) box(n, '#7d8a5c', 0.5, 0.36, 0.36, x, 0.4, -0.7 - i * 0.9);
      }
      box(n, g1, 1.5, 0.7, 4.6, 0, 0.95, -2.5); box(n, g2, 2.05, 0.12, 4.9, 0, 1.15, -2.5);
      for (const x of [-0.7, 0.7]) box(n, glow('#fff0b8'), 0.22, 0.18, 0.06, x, 1.0, -0.18);
      const t = n.userData.turret = group(n, 0, 1.2, -2.7);
      box(t, g1, 1.45, 0.75, 1.9, 0, 0.4, 0); box(t, g2, 1.0, 0.2, 1.1, 0, 0.85, 0.2); box(t, '#fff6e6', 1.47, 0.16, 0.7, 0, 0.4, -0.3);
      box(t, g2, 0.24, 0.24, 2.3, 0, 0.42, 1.9); box(t, dark, 0.34, 0.34, 0.4, 0, 0.42, 3.0);
      const fl = n.userData.flash = new THREE.Mesh(ball, glow('#ffd34d', 0.9)); fl.position.set(0, 0.42, 3.5); fl.scale.setScalar(0.6); t.add(fl);
    },
    shell(n) {
      const u = n.userData, add = (g, m) => { const b = new THREE.Mesh(g, m); n.add(b); return b; };
      u.ring = add(ring, glow('#ff2a1a', 0.95)); u.fill = add(disc, glow('#ff2a1a', 0.35));
      for (const q of [u.ring, u.fill]) { q.rotation.x = -Math.PI / 2; q.position.set(0, 0.05, -0.4); }
      u.shot = add(ball, mat('#23281d')); u.shot.scale.set(0.2, 0.2, 0.34);
      u.fire = group(n, 0, 0, -0.4);
      [['#ff7a1f', 0, 0.35, 0.8], ['#ffc53d', 0.3, 0.6, 0.5], ['#fff3b0', -0.25, 0.4, 0.4], ['#5a4a42', 0.1, 1.2, 0.45], ['#ff7a1f', -0.5, 0.25, 0.45]].forEach(([c, x, y, k]) => {
        const b = new THREE.Mesh(ball, glow(c, c === '#5a4a42' ? 0.6 : 0.95)); b.position.set(x, y, 0); b.scale.setScalar(k); u.fire.add(b); });
    },
    truck(n) {
      truckBody(n, 0); patch(n, 0.75, 0, 1.45, 0.04, 0); box(n, '#9fd0de', 1.7, 0.7, 0.06, 0, 1.95, 0.01); box(n, '#1a232b', 1.2, 0.3, 0.06, 0, 1.0, 0.02);
      for (const x of [-0.78, 0.78]) box(n, glow('#fff0b8'), 0.28, 0.22, 0.08, x, 1, 0.02);
      box(n, glow('#ff4b33'), 0.4, 0.05, 0.3, -0.3, 2.5, -0.4); box(n, glow('#4a86ff'), 0.4, 0.05, 0.3, 0.3, 2.5, -0.4);
    },
    ramp(n) {
      const r = new THREE.Mesh(wedge, mat('#e8a92e')); r.castShadow = r.receiveShadow = true; n.add(r);
      const a = Math.atan2(ROOF, RAMP);
      for (let i = 1; i < 5; i++) { const b = box(n, '#14212b', 1.7, 0.04, 0.22, 0, i * ROOF / 5 + 0.02, -i * RAMP / 5); b.rotation.x = a; }
      truckBody(n, -RAMP);
    },
    barrier(root) {
      const n = riser(root, 1.1);
      for (const x of [-0.8, 0.8]) box(n, '#4a4038', 0.14, 0.95, 0.4, x, 0.45, -0.2);
      box(n, '#fff6e6', 2, 0.32, 0.12, 0, 0.72, -0.14);
      for (let i = 0; i < 4; i++) box(n, '#f0492e', 0.26, 0.33, 0.13, -0.76 + i * 0.5, 0.72, -0.14);
      box(n, '#fff6e6', 2, 0.18, 0.1, 0, 0.35, -0.14);
    },
    laser(root) {
      const n = riser(root, 3.7);
      for (const x of [-1, 1]) { box(n, '#2a3a45', 0.2, 3.4, 0.3, x, 1.7, -0.15); box(n, '#f0492e', 0.24, 0.2, 0.34, x, 3.4, -0.15); }
      for (let y = 1.15; y < 3.3; y += 0.42) box(n, glow('#ff2a1a'), 1.8, 0.08, 0.08, 0, y, -0.15);
      box(n, glow('#ff6a4a', 0.25), 1.8, 2.2, 0.03, 0, 2.2, -0.15);
    },
    officer(n) {
      const p = person(); n.add(p.root);
      n.userData.guard = p; p.root.rotation.y = Math.PI; p.root.position.z = -0.4; p.root.scale.setScalar(1.22); pose(p, 'grab');
    },
    dog(n) {
      box(n, '#6b4526', 0.36, 0.4, 0.95, 0, 0.62, -0.7); box(n, '#6b4526', 0.32, 0.34, 0.36, 0, 0.92, -0.12); box(n, '#2b1d14', 0.18, 0.16, 0.24, 0, 0.85, 0.14);
      box(n, '#2b1d14', 0.08, 0.2, 0.08, -0.11, 1.16, -0.18); box(n, '#2b1d14', 0.08, 0.2, 0.08, 0.11, 1.16, -0.18);
      box(n, '#55633a', 0.4, 0.44, 0.2, 0, 0.64, -0.42); box(n, '#6b4526', 0.09, 0.09, 0.5, 0, 0.88, -1.3).rotation.x = 0.7;
      n.userData.legs = [[-0.12, -0.35], [0.12, -0.35], [-0.12, -1.05], [0.12, -1.05]].map(([x, z]) => { const l = group(n, x, 0.46, z); box(l, '#2b1d14', 0.11, 0.46, 0.11, 0, -0.23, 0); return l; });
    },
    car(n) {
      patch(n, 0.7, 0, 0.68, 0.03, 0);
      box(n, '#66744a', 1.8, 0.65, 3.8, 0, 0.68, -1.9); box(n, '#55633a', 1.83, 0.24, 3.6, 0, 0.62, -1.9);
      box(n, '#27414f', 1.5, 0.55, 2, 0, 1.25, -2.1); box(n, '#66744a', 1.52, 0.1, 1.7, 0, 1.55, -2.1);
      for (const z of [-0.8, -3]) box(n, '#1a1d20', 1.86, 0.6, 0.6, 0, 0.32, z);
      for (const x of [-0.65, 0.65]) box(n, glow('#fff0b8'), 0.32, 0.2, 0.06, x, 0.75, 0.01);
      n.userData.lamps = [box(n, glow('#ff4b33'), 0.45, 0.18, 0.25, -0.3, 1.7, -1.9), box(n, glow('#4a86ff'), 0.45, 0.18, 0.25, 0.3, 1.7, -1.9)];
    },
    spot(n) {
      const b = n.userData.cone = new THREE.Mesh(cone, glow('#fff0a8', 0.32)); b.position.y = 4; n.add(b);
      const f = n.userData.pool = new THREE.Mesh(disc, glow('#fff3b0', 0.75)); f.rotation.x = -Math.PI / 2; f.position.y = 0.04; n.add(f);
      box(n, '#14212b', 0.8, 0.3, 0.8, 0, 8.1, 0);
      n.userData.rotors = [-1, 1].map(x => { box(n, '#14212b', 0.9, 0.08, 0.1, x * 0.6, 8.2, 0); return box(n, '#dfe6e6', 1.1, 0.04, 0.12, x, 8.35, 0); });
    },
  };
  // len along the track; lo/hi: height range that is dangerous; near: approaches as you do
  const SPEC = {
    truck: { len: TRUCK, lo: 0, hi: ROOF - 0.7, why: 'বিজিবির ট্রাকে ধাক্কা খেয়েছে।' },
    ramp: { len: RAMP + TRUCK, lo: 0, hi: ROOF - 0.7, why: 'বিজিবির ট্রাকে ধাক্কা খেয়েছে।' },
    barrier: { len: 0.3, lo: 0, hi: 0.75, why: 'ব্যারিকেডে আটকে গেছে।' },
    laser: { len: 0.3, lo: 1.05, hi: 3.4, why: 'লেজারে ধরা পড়েছে।' },
    tank: { len: 5, lo: 0, hi: 2.4, why: 'ট্যাংকের সামনে আটকে গেছে।' },
    shell: { len: 0.8, lo: 0, hi: 9, why: 'ট্যাংকের গোলার মুখে পড়েছে।' },
    officer: { len: 0.6, lo: 0, hi: 9, why: 'বিজিবির হাতে ধরা পড়েছে।' },
    dog: { len: 1.1, lo: 0, hi: 0.85, near: 0.35, why: 'বিজিবির কুকুর ধরে ফেলেছে।' },
    car: { len: 3.8, lo: 0, hi: 1.5, near: 0.45, why: 'বিজিবির গাড়ির সামনে পড়েছে।' },
    spot: { len: 0.9, lo: 0, hi: 9, why: 'সার্চলাইটের আলোয় ধরা পড়েছে।' },
  };

  // ---------- Course ----------
  const speedAt = d => SPEED_START + (SPEED_END - SPEED_START) * Math.min(1, d / COURSE);
  const laneX = i => (i - 1) * LANE;
  const DODGE_TIME = 0.34;                 // how long the side-step pose shows
  let dodge = 0, dodgeDir = 0;
  const pick = a => a[Math.random() * a.length | 0];
  let rows, things, chetonaList;
  function buildCourse() {
    rows = []; things = []; chetonaList = [];
    // Each lesson is [left, middle, right, safe lane]; after them rows are random.
    const lessons = [
      ['barrier', 'barrier', 'barrier', 1, '↑ লাফ'], ['laser', 'laser', 'laser', 1, '↓ নিচু হোন'],
      ['truck', 'truck', '', 2, '→ ডানে সরুন'], ['officer', '', 'car', 1, 'মাঝের লেনে আসুন'],
      ['truck', 'ramp', 'truck', 1, 'ট্রাকের উপর দিয়ে'], ['tank', '', 'truck', 1], ['', '', 'car', 1],
    ];
    let d = 34, lane = 1, prevEnd = 8;
    while (d < COURSE - 30) {
      const L = lessons[rows.length]; let cells;
      if (L) { cells = L.slice(0, 3); lane = L[3]; }
      else {
        // One lane next to the last safe lane is always passable, so every course can be finished.
        lane = Math.max(0, Math.min(2, lane + pick([-1, 0, 1])));
        cells = [0, 1, 2].map(i => i === lane ? pick(['', '', '', '', 'barrier', 'laser', 'dog', 'ramp'])
          : pick(['truck', 'tank', 'car', 'car', 'officer', 'officer', 'spot', 'spot', 'barrier', 'laser']));
        const t = cells.indexOf('tank'); cells = cells.map((c, i) => c === 'tank' && i !== t ? 'truck' : c);   // one tank per row
        if (cells.every(c => !c)) cells[(lane + 1) % 3] = 'truck';
      }
      if (cells.includes('tank')) d += speedAt(d) * 1.05;   // room to dodge the shell first
      const row = { d, start: prevEnd, lane, cells, act: cells[lane], hint: L && L[4], alert: rows.length > 5 && (rows.length === 6 || Math.random() < 0.9) };
      let end = d;
      cells.forEach((type, i) => { if (type) { things.push({ type, lane: i, x: laneX(i), row, d, len: SPEC[type].len }); end = Math.max(end, d + SPEC[type].len); } });
      for (let c = prevEnd + 3; c < d - 4; c += 5) chetonaList.push({ lane, d: c, y: 0.9 });
      if (cells[lane] === 'ramp') for (let c = d + RAMP + 1; c < d + RAMP + TRUCK; c += 5) chetonaList.push({ lane, d: c, y: ROOF + 0.9 });
      row.end = end; rows.push(row);
      prevEnd = end;
      d = end + speedAt(d) * (GAP_START + (GAP_END - GAP_START) * d / COURSE + (cells[lane] === 'ramp' ? 0.3 : 0) + Math.random() * 0.25 + (L ? 0.5 : 0));
    }
  }

  // ---------- State ----------
  let mode = 'menu', dist, lane, px, y, vy, grounded, roll, rollNext, jumpNext, speed, chetona, clock = 0, endT = -9, copZ, cleared = 0, told = {}, alertMsg = null;
  let jailed = false, arrested = false, jailT = 0, report = '';
  let tries = store.get('tries'), best = store.get('best'), muted = !!store.get('muted');
  function reset() {
    [...(things || []), ...(chetonaList || [])].forEach(o => o.node && scene.remove(o.node));
    buildCourse(); talk.clear();
    dist = 0; lane = 1; px = 0; y = 0; vy = 0; grounded = true; roll = 0; rollNext = false; jumpNext = 0; speed = SPEED_START; chetona = 0; copZ = 2.3; cleared = 0; dodge = 0; alertMsg = null;
  }
  const percent = () => Math.max(0, Math.min(100, Math.floor(dist / COURSE * 100)));

  let ac;
  function tone(f1, f2, dur, type = 'square', vol = 0.04, delay = 0) {
    if (muted || !ac) return;
    const t = ac.currentTime + delay, o = ac.createOscillator(), a = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f1, t); o.frequency.exponentialRampToValueAtTime(f2, t + dur);
    a.gain.setValueAtTime(vol, t); a.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(a).connect(ac.destination); o.start(t); o.stop(t + dur);
  }

  // The sound that plays when she is arrested (audio track of the author's clip)
  let clip = null, clipSource = null;
  function loadClip() {
    if (clip || !ac) return;
    const bytes = Uint8Array.from(atob(window.ART.caughtAudio), c => c.charCodeAt(0));
    clip = ac.decodeAudioData(bytes.buffer).catch(() => null);
  }
  function stopClip() { if (clipSource) { clipSource.onended = null; clipSource.stop(); clipSource = null; } }
  function playClip() {
    if (muted || !clip) return;
    const asked = endT;
    clip.then(buffer => {
      if (!buffer || muted || endT !== asked || (mode !== 'caught' && mode !== 'won')) return;
      stopClip(); clipSource = ac.createBufferSource(); clipSource.buffer = buffer; clipSource.connect(ac.destination); clipSource.start();
    });
  }

  function start() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!ac && AC) ac = new AC();
    if (ac && ac.state === 'suspended') ac.resume();
    $('hint').style.top = '';
    loadClip(); stopClip();
    reset(); tries++; store.set('tries', tries);
    mode = 'run'; $('panel').hidden = true; document.activeElement.blur(); hud();
  }
  function finish(m) { mode = m; endT = clock; if (percent() > best) { best = percent(); store.set('best', best); } hud(); }
  function caught(type) {
    finish('caught');
    talk.clear(); shout(cop, 'ধরেছি!', 1.6); shout(hero, 'ছাড়ো!', 1.6);
    playClip();
    jailed = false; report = `${SPEC[type].why} ${bn(percent())}% পর্যন্ত গিয়েছিল, চেতনা ${bn(chetona)}। সে এখন জেলে।`;
    say('হাতকড়া পড়ল!');
  }
  function say(text) { $('hint').hidden = !text; $('hint').textContent = text; }
  function arrestStep() {
    const t = clock - endT;
    if (jailed) return;
    if (t >= VAN_AT && t < JAIL_AT) say('জেলে নিয়ে যাচ্ছে…');
    if (t >= JAIL_AT) {
      jailed = true; jailT = clock; say('');
      tone(220, 60, 0.45, 'square', 0.09); tone(180, 50, 0.4, 'square', 0.07, 0.18);
      show('“আমার বাপের দেশে ঢুকতে দিলো না!”', report, 'আবার চেষ্টা', 'caught');
    }
  }
  function win() {
    finish('won'); arrested = false;
    [440, 554, 659, 880].forEach((f, i) => tone(f, f, 0.25, 'triangle', 0.1, i * 0.13));
    jailed = false; report = `${bn(tries)} বারের চেষ্টায় ১০০% পার হয়ে বাংলাদেশে ঢুকেছিল, চেতনা ${bn(chetona)}। কিন্তু সে এখন জেলে।`;
    tries = 0; store.set('tries', 0);
  }
  function winStep() {                               // through the gate, the reception, then jail
    const t = clock - endT;
    if (jailed) return;
    $('hint').style.top = t < WIN_JAIL_AT && t >= INSIDE_AT ? '12%' : '';
    if (t >= ARREST_AT && !arrested) { arrested = true; playClip(); }
    if (t >= INSIDE_AT && t < WIN_JAIL_AT) say(t < ARREST_AT ? 'Welcome to Bangladesh!' : 'আপনাকে গ্রেপ্তার করা হলো!');
    if (t >= WIN_JAIL_AT) {
      jailed = true; jailT = clock; say('');
      tone(220, 60, 0.45, 'square', 0.09); tone(180, 50, 0.4, 'square', 0.07, 0.18);
      show('“তবু তাকে জেলে নিয়ে গেলো!”', report, 'নতুন করে খেলুন', 'caught');
    }
  }
  function togglePause() {
    if (mode === 'run') { mode = 'paused'; show('বিরতি', `${bn(percent())}% পার হয়েছে।`, 'চালিয়ে যান'); }
    else if (mode === 'paused') { mode = 'run'; $('panel').hidden = true; }
  }
  function primary() {
    if (mode === 'paused') togglePause();
    else if ((mode === 'caught' || mode === 'won') && !jailed) { if (clock - endT > 0.6) endT = clock - (mode === 'won' ? WIN_JAIL_AT : JAIL_AT); }   // skip to the cell
    else if (mode === 'menu' || (mode !== 'run' && clock - jailT > 0.6)) start();   // delay: a late key press must not skip the result
  }
  function hud() {
    $('pct').textContent = bn(percent()) + '%'; $('chetona').textContent = bn(chetona);
    $('fill').style.width = Math.max(0, Math.min(100, dist / COURSE * 100)) + '%';
    $('best').style.left = best + '%'; $('best').hidden = !best;
    $('tries').textContent = `চেষ্টা ${bn(tries)}`;
    const r = mode === 'run' && rows.find(r => r.end > dist);
    const text = mode !== 'run' ? '' : alertMsg && alertMsg.until > clock ? alertMsg.text : r && r.hint && r.d - dist < 24 ? r.hint : '';
    $('hint').hidden = !text; if (text && $('hint').textContent !== text) $('hint').textContent = text;
  }

  // ---------- Moves ----------
  function move(s) { if (mode !== 'run') return; const n = Math.max(0, Math.min(2, lane + s)); if (n !== lane) { lane = n; dodge = DODGE_TIME; dodgeDir = s; tone(260, 340, 0.07, 'triangle', 0.06); } }
  function jump() {
    if (mode !== 'run') return;
    if (!grounded) { jumpNext = 0.18; return; }      // pressed just before landing: jump on touchdown
    vy = JUMP; grounded = false; roll = 0; rollNext = false; jumpNext = 0; tone(300, 600, 0.13);
  }
  function duck() {
    if (mode !== 'run') return;
    if (grounded) { roll = ROLL_TIME; tone(260, 130, 0.14); } else { vy = Math.min(vy, -20); rollNext = true; }
  }

  function support() {                               // height of whatever is under his feet
    let h = 0;
    for (const o of things) {
      if (o.d > dist) break;
      if ((o.type !== 'truck' && o.type !== 'ramp') || dist > o.d + o.len || Math.abs(px - laneX(o.lane)) > 1.2) continue;
      const rel = dist - o.d;
      if (o.type === 'ramp' && rel < RAMP) h = Math.max(h, rel / RAMP * ROOF);
      else if (y >= ROOF - 0.7) h = Math.max(h, ROOF);
    }
    return h;
  }

  // ---------- Defence: units react to the runner ----------
  const MOBILE = { car: 'গাড়ি পথ আটকাচ্ছে! সরুন', officer: 'বিজিবি সামনে আসছে! সরুন', spot: 'ড্রোন লক করেছে! সরুন' };
  function warn(kind, text) {
    shout(hero, 'উফ!', 0.9); shout(cop, 'থামো!', 1.2); copZ = Math.min(copZ, 3.2);   // the guard closes in
    told[kind] = (told[kind] || 0) + 1; if (told[kind] <= 3) alertMsg = { text, until: clock + 0.9 }; }
  function defend(dt) {
    const r = rows.find(q => q.end > dist);
    if (r) {
      const eta = (r.d - dist) / speed;
      // One unit may leave its lane for yours. The lane it leaves becomes free, so there is always a way through.
      if (r.alert && dist > r.start && eta < BLOCK_AT) {
        if (eta < BLOCK_MIN) r.alert = false;
        else if (r.cells[lane] === '') {
          const u = things.find(o => o.row === r && MOBILE[o.type] && Math.abs(o.lane - lane) === 1);
          if (u) {
            r.cells[u.lane] = ''; r.cells[lane] = u.type; u.lane = lane; u.locked = true; r.alert = false; r.movedAt = clock;
            tone(700, 1050, 0.16, 'sawtooth', 0.04); tone(1050, 700, 0.16, 'sawtooth', 0.04, 0.16); warn(u.type, MOBILE[u.type]);
          }
        }
      }
      const t = !r.fired && r.cells.indexOf('tank');
      if (!r.fired && t >= 0 && dist > r.start && eta < FIRE_AT) {
        r.fired = clock; r.shellLane = lane;
        const d = r.d - SHELL_AT * speed, o = { type: 'shell', lane, x: laneX(lane), row: r, d, len: SPEC.shell.len, from: laneX(t), eta: (d - dist) / speed };
        const i = things.findIndex(q => q.d > d); things.splice(i, 0, o);
        r.shell = o; tone(170, 40, 0.3, 'sawtooth', 0.12); warn('shell', 'গোলা আসছে! সরুন');
      }
    }
    for (const o of things) {
      if (o.d - dist > 90) break;
      if (o.type === 'shell') {
        const left = (o.d - dist) / speed; o.p = Math.min(1, (o.eta - left) / (o.eta - 0.28));
        if (o.p === 1 && !o.boom) { o.boom = clock; tone(120, 30, 0.45, 'square', 0.12); }
      } else if (MOBILE[o.type]) {
        const eta = (o.d - dist) / speed;
        // Drones hunt the runner with their light until they commit to a lane.
        const want = o.type === 'spot' && eta > BLOCK_AT ? px + Math.sin(clock * 2 + o.d) * 0.8 : laneX(o.lane);
        const m = (o.type === 'spot' && eta > BLOCK_AT ? 5 : 13) * dt; o.slide = Math.abs(want - o.x) > 0.05 ? Math.sign(want - o.x) : 0;
        o.x = Math.abs(want - o.x) <= m ? want : o.x + Math.sign(want - o.x) * m;
      }
    }
  }

  function step(dt) {
    clock += dt;
    if (mode === 'won') { if (dist < COURSE + 26) { dist += speed * dt; px += (0 - px) * dt * 6; y = Math.max(0, y - 9 * dt); } winStep(); return; }
    if (mode === 'caught') { copZ += (0.95 - copZ) * Math.min(1, dt * 7); arrestStep(); return; }
    if (mode !== 'run') return;
    speed = speedAt(dist); dist += speed * dt;
    copZ = Math.min(9, copZ + dt * 1.7);

    const tx = laneX(lane), dx = LANE / 0.15 * dt;
    px = Math.abs(tx - px) <= dx ? tx : px + Math.sign(tx - px) * dx;

    const ground = support();
    if (grounded && y > ground + 0.08) { grounded = false; vy = 0; }
    if (!grounded) {
      vy -= GRAVITY * dt; y += vy * dt;
      if (vy <= 0 && y <= ground) { grounded = true; if (rollNext) { rollNext = false; duck(); } }
    }
    if (grounded) { y = ground; vy = 0; if (jumpNext > 0) jump(); }
    jumpNext -= dt; if (roll > 0) roll -= dt; if (dodge > 0) dodge -= dt;

    defend(dt);
    const top = y + (roll > 0 ? 0.8 : 1.8);
    for (const o of things) {
      if (o.d > dist + 1) break;
      const s = SPEC[o.type], from = o.type === 'ramp' ? o.d + RAMP : o.d;
      if (dist < from - 0.2 || dist > o.d + o.len) continue;
      if (Math.abs(px - o.x) < 1.15 && y < s.hi && top > s.lo) { caught(o.type); return; }
    }
    for (const c of chetonaList) {
      if (c.d > dist + 1) break;
      if (!c.got && c.d > dist - 1 && Math.abs(px - laneX(c.lane)) < 1 && Math.abs(y + 0.9 - c.y) < 1.2) {
        c.got = true; chetona++; tone(980, 1480, 0.08, 'triangle', 0.05);
        if (chetona % 10 === 0) shout(hero, `চেতনা ${bn(chetona)}!`, 1);
      }
    }
    const r = rows[cleared]; if (r && dist > r.end) cleared++;
    if (dist >= COURSE) win();
  }

  // ---------- Finish gate ----------
  const gate = group(scene);
  for (const x of [-4.4, 4.4]) box(gate, '#2f7d78', 1.3, 7, 1.3, x, 3.5, 0);
  box(gate, '#2f7d78', 11, 1.8, 1.4, 0, 7, 0);
  {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 160; const q = c.getContext('2d');
    q.fillStyle = '#ffc53d'; q.fillRect(0, 0, 1024, 160); q.fillStyle = '#14212b'; q.textAlign = 'center'; q.textBaseline = 'middle';
    q.font = '700 78px Arial,sans-serif'; q.fillText('WELCOME TO BANGLADESH', 512, 86, 980);
    const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    const s = new THREE.Mesh(new THREE.PlaneGeometry(9.6, 1.5), new THREE.MeshBasicMaterial({ map: t })); s.position.set(0, 7, 0.72); gate.add(s);
  }

  // ---------- Inside: the reception, before she is taken to jail ----------
  const INSIDE_AT = 1.9, ARREST_AT = 4.6, WIN_JAIL_AT = 7, INSIDE_X = 600;
  const inside = group(scene, INSIDE_X), lineupFrames = [];
  box(inside, '#4c5660', 30, 0.2, 40, 0, -0.1, 0); box(inside, '#2f7d78', 30, 0.05, 0.5, 0, 0.02, 0.9);
  const lineup = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.4 }));
  lineup.visible = false; inside.add(lineup);
  window.ART.lineup.forEach((src, k) => {
    const img = new Image();
    img.onload = () => {
      lineupFrames[k] = tex(img.width, img.height, q => q.drawImage(img, 0, 0));
      lineup.scale.set(6.2, 6.2 * img.height / img.width, 1);
    };
    img.src = src;
  });
  function welcome(t) {
    const times = [0.45, 0.32, 0.55, 0.32];          // the GIF's own frame timing
    let k = 0;
    if (!calm) for (let left = (clock - endT - INSIDE_AT) % 1.64; left > times[k] && k < times.length - 1; k++) left -= times[k];
    const map = lineupFrames[k];
    if (map && lineup.material.map !== map) { const first = !lineup.material.map; lineup.material.map = map; if (first) lineup.material.needsUpdate = true; }
    lineup.visible = !!map;
    const walk = Math.min(1, (t - INSIDE_AT) / 1.6), caughtNow = t >= ARREST_AT;
    hero.root.visible = true; hero.root.position.set(INSIDE_X - 0.7, 0, 5.6 - 2.2 * walk);
    if (caughtNow) pose(hero, 'cuffed'); else if (walk < 1) pose(hero, 'run', clock * 8); else pose(hero, 'up');
    cop.root.visible = caughtNow; cop.root.rotation.y = 0;
    cop.root.position.set(INSIDE_X + 0.3, 0, 3.6); pose(cop, 'grab');
    siren.intensity = 0;
  }

  // ---------- Arrest and jail ----------
  const VAN_AT = 1.5, JAIL_AT = 4, JAIL_X = 300;
  const van = group(scene); BUILD.car(van);
  const jail = group(scene, JAIL_X);
  {
    box(jail, '#565b60', 30, 0.2, 12, 0, -0.1, -1); box(jail, '#8d9296', 30, 9, 0.3, 0, 4.5, -2.6);
    for (let y = 0.6; y < 8; y += 0.6) box(jail, '#7b8084', 30, 0.04, 0.02, 0, y, -2.43);
    box(jail, '#24465c', 1.1, 0.8, 0.1, 1.5, 2.5, -2.42); for (const x of [1.2, 1.5, 1.8]) box(jail, '#20262b', 0.07, 0.8, 0.1, x, 2.5, -2.34);
    box(jail, '#6b4a33', 2, 0.15, 0.9, -1.8, 0.55, -1.9); box(jail, '#d9d2c0', 1.9, 0.14, 0.8, -1.8, 0.69, -1.9);
    for (const x of [-2.7, -0.9]) box(jail, '#3a2a1e', 0.12, 0.5, 0.8, x, 0.25, -1.9);
    for (let k = -8; k < 8; k++) box(jail, '#2b3238', 0.07, 3.3, 0.07, (k + 0.5) * 0.46, 1.65, 0.75);
    for (const y of [0.2, 3.25]) box(jail, '#2b3238', 7.4, 0.12, 0.12, 0, y, 0.75);
  }
  function jailScene() {
    jail.visible = true; van.visible = false;
    hero.root.visible = cop.root.visible = true;
    hero.root.position.set(JAIL_X, 0, 0); pose(hero, 'cuffed');
    cop.root.position.set(JAIL_X + 1.9, 0, 1.6); cop.root.rotation.y = Math.PI; pose(cop, 'stand');
    siren.intensity = 0;
  }
  function arrest(t) {                               // handcuffs, then the police van, then the cell
    const inJail = t >= JAIL_AT, side = px > 0 ? -1 : 1, vx = px + side * 2.2;
    hero.flip = -side;
    jail.visible = inJail; van.visible = !inJail && t >= VAN_AT;
    if (inJail) return jailScene();
    const walk = Math.max(0, Math.min(1, (t - 2.3) / 0.8));
    hero.root.visible = walk < 1;
    hero.root.position.set(px + (vx - px) * walk, 0, -1.6 * walk); hero.root.rotation.y = walk ? -side * 0.9 : 0;
    pose(hero, 'cuffed', walk ? clock * 9 : 0);
    cop.root.visible = t < 3.1;
    cop.root.position.set(hero.root.position.x - side * 0.75, 0, hero.root.position.z + 0.4);
    cop.root.rotation.y = hero.root.rotation.y; pose(cop, walk ? 'run' : 'grab', clock * 9);
    const come = Math.max(0, Math.min(1, (t - VAN_AT) / 0.8)), leave = Math.max(0, t - 3.15);
    van.position.set(vx, 0, -0.6 - 30 * (1 - come) * (1 - come) - 24 * leave * leave);
    van.userData.lamps.forEach((l, i) => { l.visible = calm || (Math.sin(clock * 8) > 0) === !i; });
    if (t >= VAN_AT) for (const o of [...things, ...chetonaList]) if (o.node) o.node.visible = false;
    siren.position.set(vx, 2.5, van.position.z - 1.5); siren.intensity = 2;
  }
  function sync(list, make, len) {                   // only things near the runner exist in the scene
    for (const o of list) {
      const ahead = o.d - dist, live = ahead < 108 && ahead + len(o) > -9 && !o.got;
      if (live && !o.node) { o.node = make(o); scene.add(o.node); }
      else if (!live && o.node) { scene.remove(o.node); o.node = null; }
      if (ahead > 108) break;
    }
  }
  const camPos = new THREE.Vector3(2.3, 1.9, -4.6), camLook = new THREE.Vector3(1.4, 1, 0), v = new THREE.Vector3();
  function draw(dt) {
    slide.position.z = dist % 4;
    for (const p of props) p.position.z = (p.userData.base + dist) % 132 - 112;
    sync(things, o => { const n = new THREE.Group(); BUILD[o.type](n); return n; }, o => o.len);
    sync(chetonaList, () => new THREE.Mesh(chetonaGeo, chetonaMat), () => 0);
    for (const o of things) if (o.node) {
      const s = SPEC[o.type], ahead = Math.max(0, o.d - dist), n = o.node;
      n.position.set(o.x, 0, dist - o.d - (s.near ? Math.min(10, ahead * s.near) : 0));
      const u = n.userData, eta = (o.d - dist) / speed;
      if (u.rise) {                                  // barriers and laser gates shoot up as he approaches
        const p = Math.max(0, Math.min(1, (2.2 - eta) / 0.6)); u.rise.position.y = -u.depth * (1 - p) * (1 - p); u.rise.visible = p > 0;
      }
      if (o.type === 'car') { n.rotation.y = (o.slide || 0) * 0.35; }
      if (u.guard) { const run = !!o.slide; if (u.run !== run || run) pose(u.guard, run ? 'run' : 'grab', clock * 16); u.run = run; u.guard.root.rotation.y = Math.PI + (o.slide || 0) * -0.9; }
      if (u.cone) { const lock = eta < BLOCK_AT; u.cone.material = lock ? glow('#ff4b33', 0.34) : glow('#fff0a8', 0.32); u.pool.material = lock ? glow('#ff4b33', 0.75) : glow('#fff3b0', 0.75); }
      if (u.turret) {
        const tz = o.d - dist + 2.7, sh = o.row.shell, aim = sh && clock - o.row.fired < 0.7 ? sh.x : px;
        u.turret.rotation.y = tz > 1 ? Math.max(-0.75, Math.min(0.75, Math.atan2(aim - o.x, Math.max(5, tz * 0.6)))) : 0;
        const since = o.row.fired ? clock - o.row.fired : 9; u.flash.visible = since < 0.12; u.turret.position.z = -2.7 - Math.max(0, 0.3 - since);
      }
      if (u.shot) {
        const p = o.p || 0, boom = !!o.boom, k = 1.05 + (calm ? 0 : Math.sin(clock * 25) * 0.12);
        u.ring.visible = u.fill.visible = !boom; u.ring.scale.setScalar(k * 1.1); u.fill.scale.setScalar(0.2 + p * 0.7);
        u.shot.visible = !boom; u.fire.visible = boom;
        const back = o.row.d - o.d - 0.5;
        u.shot.position.set((o.from - o.x) * (1 - p), 1.6 * (1 - p) + Math.sin(p * Math.PI) * 2.2, -back * (1 - p) - 0.4 * p);
        if (boom) { const a = clock - o.boom; u.fire.scale.setScalar(Math.min(1.25, 0.3 + a * 7) * (calm ? 1 : 1 + Math.sin(clock * 30) * 0.05)); }
      }
      if (n.userData.legs) n.userData.legs.forEach((l, i) => { l.rotation.x = Math.sin(clock * 18 + (i % 3 ? 2.6 : 0)) * 0.8; });
      if (n.userData.lamps) n.userData.lamps.forEach((l, i) => { l.visible = calm || (Math.sin(clock * 8) > 0) === !i; });
      if (n.userData.rotors) n.userData.rotors.forEach(l => { l.rotation.y = clock * 30; });
    }
    for (const c of chetonaList) if (c.node) { c.node.position.set(laneX(c.lane), c.y + (calm ? 0 : Math.sin(clock * 4 + c.d) * 0.1), dist - c.d); }
    gate.position.z = dist - COURSE - 22; gate.visible = COURSE + 22 - dist < 110;

    hero.root.position.set(px, y, 0);
    hero.root.rotation.y = mode === 'run' ? -(laneX(lane) - px) * 0.22 : 0;
    const still = mode === 'won' && dist >= COURSE + 26;
    if (mode === 'caught') pose(hero, 'up');
    else if (mode === 'menu' || still) pose(hero, still ? 'up' : 'run', clock * 9);
    else if (roll > 0) pose(hero, 'roll', 1 - roll / ROLL_TIME);
    else if (!grounded) pose(hero, 'air');
    else pose(hero, 'run', dist * 0.62);

    cop.root.visible = mode !== 'won' && copZ < 6;
    cop.root.position.set(px + (mode === 'caught' ? 0.7 : 0.5), 0, copZ);
    pose(cop, mode === 'caught' && copZ < 1.2 ? 'grab' : 'run', mode === 'menu' ? clock * 9 + 1 : clock * 13);
    siren.position.set(px + 1, 2.5, copZ + 1); siren.color.set(calm || Math.sin(clock * 7) > 0 ? '#4a86ff' : '#ff4b33');
    siren.intensity = cop.root.visible ? 1.6 : 0;
    cop.root.rotation.y = 0; hero.root.visible = true;
    const wt = mode === 'won' ? clock - endT : -1, atReception = wt >= INSIDE_AT && wt < WIN_JAIL_AT;
    inside.visible = atReception;
    if (mode === 'caught') arrest(clock - endT);
    else { jail.visible = van.visible = false; if (atReception) welcome(wt); else if (wt >= WIN_JAIL_AT) jailScene(); }

    // camera
    const tall = camera.aspect < 1, menu = mode === 'menu', over = mode === 'paused';
    if (menu) { v.set(tall ? 1.2 : 2.3, 1.9, tall ? -6 : -4.6); } else v.set(px * 0.75, 4.5 + y * 0.55, 7.2);
    const e = 1 - Math.exp(-dt * (menu ? 20 : 7)); camPos.lerp(v, e);
    if (menu) v.set(tall ? 0 : 1.7, tall ? -0.6 : 1, 0);
    else v.set(px * 0.75 - (over && !tall ? 2.4 : 0), 1.4 + y * 0.5 - (over && tall ? 2.2 : 0), -6);
    camLook.lerp(v, e);
    if (atReception) {                               // high enough that she does not hide the line-up
      camPos.set(INSIDE_X, tall ? 4.6 : 3.8, tall ? 8.4 : 7.6); camLook.set(INSIDE_X, tall ? 1.3 : 1.5, 0);
    }
    if (mode === 'caught' || wt >= WIN_JAIL_AT) {
      if (mode === 'won' || clock - endT >= JAIL_AT) {                 // hard cut to the cell, leaving room for the message
        const off = tall ? 0 : -2.2; camPos.set(JAIL_X + off, 1.9, 5.6); camLook.set(JAIL_X + off, tall ? -0.5 : 1.1, 0);
      } else { v.set(px * 0.5 + (px > 0 ? 1 : -1), 3.4, 5.4); camPos.lerp(v, e); v.set(px * 0.6, 0.8, -2); camLook.lerp(v, e); }
    }
    camera.position.copy(camPos);
    const k = mode === 'caught' && !calm ? Math.max(0, 0.35 - (clock - endT)) * 0.7 : 0;
    camera.position.x += Math.sin(clock * 90) * k; camera.position.y += Math.cos(clock * 70) * k;
    camera.lookAt(camLook);
    cheers.forEach((c, i) => {
      const z = (i * CHEER_GAP + dist + 14) % (cheers.length * CHEER_GAP) - 112, x = (i % 2 ? 1 : -1) * 4.9;
      const map = cheerFrames[((calm ? 0 : Math.floor(clock / FRAME_TIME)) + i) % window.ART.cheer.length];
      c.visible = !!map;
      if (map && c.material.map !== map) { const first = !c.material.map; c.material.map = map; if (first) c.material.needsUpdate = true; }
      const near = mode === 'run' && z > -24 && z < 1;            // she is passing: jump and call out
      if (near && !c.userData.near) shout(c, CHEERS[(i + Math.floor(dist / 60)) % CHEERS.length], 1.5);
      c.userData.near = near;
      const hop = near || c.userData.hop > clock;
      c.position.set(x * 0.92, 0.05 + (hop && !calm ? Math.abs(Math.sin(clock * 10 + i)) * 0.45 : 0), z);
      c.rotation.y = Math.atan2(camera.position.x - x, camera.position.z - z);
    });
    hero.root.rotation.y = Math.atan2(camera.position.x - hero.root.position.x, camera.position.z - hero.root.position.z);
    hero.shade.position.y = 0.02 - hero.root.position.y;
    bubble(0, hero, hero.root.position.x + (mode === 'caught' ? 0.9 : 0.55), hero.root.position.y + (mode === 'caught' ? 3.3 : 2.95), hero.root.position.z);
    bubble(1, cop, cop.root.position.x + (mode === 'caught' ? -1.2 : 0.3), 2.55, cop.root.position.z);
    if (!cop.root.visible && bubbles[1]) bubbles[1].visible = false;
    cheers.forEach((c, i) => { bubble(i + 2, c, c.position.x * 0.82, 4.35, c.position.z); if (!c.visible) bubbles[i + 2].visible = false; });
    renderer.render(scene, camera);
  }
  let quality = 0;
  function resize() {
    renderer.setPixelRatio(Math.min(devicePixelRatio || 1, [1.75, 1.25, 1][quality])); renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.fov = camera.aspect < 1 ? 74 : 60; camera.updateProjectionMatrix();
  }

  // ---------- Input ----------
  const KEYS = { ArrowLeft: () => move(-1), KeyA: () => move(-1), ArrowRight: () => move(1), KeyD: () => move(1),
    ArrowUp: jump, KeyW: jump, Space: jump, ArrowDown: duck, KeyS: duck };
  addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) togglePause(); return; }
    if (e.code === 'KeyM') { if (!e.repeat) toggleMute(); return; }
    if (e.target.tagName === 'BUTTON' && e.target.id !== 'go' && (e.code === 'Space' || e.code === 'Enter')) return;
    if (mode === 'run') { if (KEYS[e.code]) { e.preventDefault(); if (!e.repeat) KEYS[e.code](); } }
    else if (e.code === 'Space' || e.code === 'Enter') { e.preventDefault(); if (!e.repeat) primary(); }
  });
  let touch = null;
  $('c').addEventListener('pointerdown', e => { if (mode === 'caught' || mode === 'won') primary(); touch = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
  addEventListener('pointermove', e => {             // acts mid-swipe, no need to lift the finger
    if (!touch || touch.id !== e.pointerId || touch.used) return;
    const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 28) return;
    touch.used = true;
    if (Math.abs(dx) > Math.abs(dy)) move(Math.sign(dx)); else if (dy < 0) jump(); else duck();
  });
  addEventListener('pointerup', e => { if (touch && !touch.used && mode === 'run') tap(e); touch = null; }); addEventListener('pointercancel', () => { touch = null; });
  addEventListener('contextmenu', e => e.preventDefault());
  function toggleMute() { muted = !muted; if (muted) stopClip(); store.set('muted', muted ? 1 : 0); $('wave').style.display = muted ? 'none' : ''; }
  $('wave').style.display = muted ? 'none' : '';
  $('mute').onclick = e => { toggleMute(); e.currentTarget.blur(); };
  $('pause').onclick = e => { togglePause(); e.currentTarget.blur(); };
  $('go').onclick = primary;
  document.addEventListener('visibilitychange', () => { if (document.hidden && mode === 'run') togglePause(); });
  addEventListener('resize', resize);

  // ---------- Loop (fixed step, so speed is the same on every screen) ----------
  let prev = 0, acc = 0, slow = 0;
  function adapt(dt) {                               // weak device: lower the resolution, then drop shadows
    if (mode !== 'run' || dt >= 0.1) return;
    slow = Math.max(0, slow + (dt > 0.026 ? dt : -dt));
    if (slow > 2 && quality < 2) { slow = 0; quality++; if (quality === 2) sun.castShadow = false; resize(); }
  }
  function frame(now) {
    const dt = Math.min(0.1, (now - prev) / 1000); prev = now; acc += dt; adapt(dt);
    while (acc >= 1 / 120) { step(1 / 120); acc -= 1 / 120; }
    if (mode === 'run') hud();
    draw(dt); requestAnimationFrame(frame);
  }
  resize(); reset(); hud();
  show('সীমান্ত দৌড়', 'ট্যাংক, ড্রোন, গাড়ি আর বিজিবি আপনাকে দেখে পথ আটকাবে। তাদের পেরিয়ে তাকে ভেতরে নিয়ে যান। একটা ভুল মানেই ধরা, আর ১০০% মানেই সে ভেতরে।', 'দৌড় শুরু');
  requestAnimationFrame(frame);

  // Debugging hook, used for automated play tests.
  window.borderRun = { start, step, draw, hud, move, jump, duck, info: renderer.info,
    get state() { return { mode, dist, lane, px, y, grounded, roll, speed, chetona, rows, things, percent: percent() }; } };
})();
