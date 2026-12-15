/* 3D walkthrough of the original 2001 house plan (pages/original-house-plan.html).
   Needs js/vendor/three.min.js and js/original-house-plan-model.js loaded first. */
(function () {
  var RECS = window.OHP_MODEL; window.OHP_MODEL = null;
  var view = document.getElementById('ohp-view'), status = document.getElementById('ohp-status');
  var startBtn = document.getElementById('ohp-start'), startSub = document.getElementById('ohp-start-sub');
  var help = document.getElementById('ohp-help'), reticle = document.getElementById('ohp-reticle'), stick = document.getElementById('ohp-stick'), bar = document.getElementById('ohp-bar');
  if (!window.THREE || !RECS) { status.textContent = 'The 3D viewer could not start in this browser.'; return; }
  var renderer;
  try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
  catch (e) { status.textContent = 'This browser could not start WebGL, so the 3D walkthrough cannot be shown here. The drawings are below.'; return; }
  var coarse = window.matchMedia && matchMedia('(pointer: coarse)').matches;
  if (coarse) startSub.textContent = 'Tap to start';
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, coarse ? 1.5 : 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  var cv = renderer.domElement; cv.tabIndex = 0;
  cv.setAttribute('aria-label', '3D walkthrough of the original house plan');
  view.insertBefore(cv, view.firstChild);

  var scene = new THREE.Scene();
  var sky = new THREE.Color('#dfe7ee');
  scene.background = sky;
  scene.fog = new THREE.Fog(sky.clone().convertSRGBToLinear(), 520, 1900);
  var camera = new THREE.PerspectiveCamera(68, 1, 0.35, 2600);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xa39c90, 0.52));
  var sun = new THREE.DirectionalLight(0xfff6ea, 0.78);
  sun.position.set(-170, 230, 190); sun.target.position.set(0, 0, -95);
  sun.castShadow = true;
  sun.shadow.mapSize.set(coarse ? 2048 : 4096, coarse ? 2048 : 4096);
  var sc = sun.shadow.camera; sc.left = -200; sc.right = 200; sc.top = 210; sc.bottom = -210; sc.near = 20; sc.far = 800;
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.25;
  scene.add(sun, sun.target);
  var fill = new THREE.DirectionalLight(0xffffff, 0.2); fill.position.set(140, 90, -260); scene.add(fill);
  var lamp = new THREE.PointLight(0xfff4e2, 0.5, 55, 1.3); camera.add(lamp); scene.add(camera);
  var needsRender = true;

  // ---------- procedural brick and shingle textures ----------
  function rnd(seed) { var s = seed; return function () { return (s = (s * 16807) % 2147483647) / 2147483647; }; }
  function brickTex() {
    var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d'), r = rnd(11);
    g.fillStyle = '#c9a892'; g.fillRect(0, 0, 256, 256);
    for (var row = 0; row < 16; row++) for (var i = -1; i < 6; i++) {
      var x = i * 256 / 6 + (row % 2 ? 256 / 12 : 0), v = r();
      g.fillStyle = 'rgb(' + (150 + v * 26 | 0) + ',' + (62 + v * 16 | 0) + ',' + (50 + v * 12 | 0) + ')';
      g.fillRect(x + 1.5, row * 16 + 1.5, 256 / 6 - 3, 13);
    }
    return c;
  }
  function shingleTex() {
    var c = document.createElement('canvas'); c.width = c.height = 256; var g = c.getContext('2d'), r = rnd(5);
    for (var row = 0; row < 6; row++) {
      var y = row * 256 / 6;
      for (var i = -1; i < 4; i++) {
        var x = i * 64 + (row % 2 ? 32 : 0) + (r() * 8 | 0), v = r();
        g.fillStyle = 'rgb(' + (168 + v * 26 | 0) + ',' + (74 + v * 16 | 0) + ',' + (58 + v * 12 | 0) + ')';
        g.fillRect(x, y, 66, 256 / 6);
      }
      g.fillStyle = 'rgba(70,22,16,.38)'; g.fillRect(0, y + 256 / 6 - 4, 256, 4);
    }
    return c;
  }
  function makeTex(canvas) {
    var t = new THREE.CanvasTexture(canvas);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.encoding = THREE.sRGBEncoding;
    t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    return t;
  }
  var texes = { brick: makeTex(brickTex()), shingle: makeTex(shingleTex()) };

  // ---------- build the model ----------
  var mats = {}, labels = [];
  var edgeMat = new THREE.LineBasicMaterial({ color: new THREE.Color('#3d382f').convertSRGBToLinear(), transparent: true, opacity: 0.4 });
  var edgeMat2 = new THREE.LineBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.22 });
  function decode(b64) {
    var bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Int16Array(u8.buffer);
  }
  RECS.forEach(function (r) {
    if (r.type !== 'mat') return;
    var m = new THREE.MeshStandardMaterial({ color: new THREE.Color(r.tex ? '#ffffff' : r.color).convertSRGBToLinear(), roughness: r.rough, metalness: 0, side: THREE.DoubleSide });
    if (r.tex) m.map = texes[r.tex];
    if (r.name === 'glass') { m.metalness = 0.35; m.transparent = true; m.opacity = 0.78; }
    if (r.name === 'steel' || r.name === 'gold' || r.name === 'mirror') m.metalness = 0.45;
    mats[r.name] = m;
  });
  var far = new THREE.Mesh(new THREE.CircleGeometry(3600, 48), new THREE.MeshStandardMaterial({ color: mats.lawn.color.clone(), roughness: 1 }));
  far.rotation.x = -Math.PI / 2; far.position.y = -0.03; far.receiveShadow = true; scene.add(far);
  RECS.forEach(function (r) {
    if (r.type !== 'mesh') return;
    var q = decode(r.b64), n = q.length / 3, pos = new Float32Array(n * 3), i;
    for (i = 0; i < n; i++) { pos[i * 3] = q[i * 3] / 100; pos[i * 3 + 1] = q[i * 3 + 2] / 100; pos[i * 3 + 2] = -q[i * 3 + 1] / 100; }
    var geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo.computeVertexNormals();
    if (mats[r.mat].map) {
      var nor = geo.attributes.normal.array, uv = new Float32Array(n * 2), k = 0.25, kv = r.mat === 'roof' ? 0.5 : 0.25;
      for (i = 0; i < n; i++) {
        var x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
        var ax = Math.abs(nor[i * 3]), ay = Math.abs(nor[i * 3 + 1]), az = Math.abs(nor[i * 3 + 2]);
        if (ay > 0.97) { uv[i * 2] = x * k; uv[i * 2 + 1] = z * k; }
        else if (ax > az) { uv[i * 2] = z * k; uv[i * 2 + 1] = y * kv; }
        else { uv[i * 2] = x * k; uv[i * 2 + 1] = y * kv; }
      }
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    }
    var mesh = new THREE.Mesh(geo, mats[r.mat]);
    mesh.castShadow = r.mat !== 'glass' && r.mat !== 'lawn';
    mesh.receiveShadow = true;
    scene.add(mesh);
    var furn = r.layer === 'fg' || r.layer === 'fu';
    if (r.mat === 'interior' || r.mat === 'counter' || (r.mat === 'wood' && !furn) || (furn && r.mat !== 'glass' && r.mat !== 'carpet'))
      scene.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 25), furn ? edgeMat2 : edgeMat));
  });

  // ---------- room labels ----------
  function makeLabel(r) {
    var lines = r.text.split('\n'), fs = 56, pad = 14;
    var c = document.createElement('canvas'), g = c.getContext('2d');
    var font = '600 ' + fs + 'px Inter,-apple-system,BlinkMacSystemFont,sans-serif';
    g.font = font;
    var w = 0; lines.forEach(function (l) { w = Math.max(w, g.measureText(l.toUpperCase()).width); });
    w = Math.ceil(w) + pad * 2; var h = lines.length * fs * 1.15 + pad * 2;
    c.width = w; c.height = h;
    g.font = font; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round';
    lines.forEach(function (l, i) {
      var y = pad + fs * 1.15 * (i + 0.5);
      g.strokeStyle = 'rgba(255,255,255,.92)'; g.lineWidth = 11; g.strokeText(l.toUpperCase(), w / 2, y);
      g.fillStyle = '#17242e'; g.fillText(l.toUpperCase(), w / 2, y);
    });
    var t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding;
    var s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: true, depthWrite: false, transparent: true, fog: false }));
    var hh = (r.size * 1.9 * lines.length + r.size * 0.5) * 0.22;
    s.scale.set(hh * w / h, hh, 1);
    s.position.set(r.pos[0], r.pos[2], -r.pos[1]);
    s.renderOrder = 5; s.userData.site = r.set === 'site';
    scene.add(s); labels.push(s);
  }
  var labelRecs = RECS.filter(function (r) { return r.type === 'label'; });
  function buildLabels() { labelRecs.forEach(makeLabel); labelRecs = null; walk.dirty = true; }

  // ---------- collision ----------
  var STEP = 1.35, BODY = 5.9, RAD = 0.6, EYE = 5.4, CELL = 8;
  var grid = new Map(), bigBoxes = [];
  RECS.forEach(function (r) {
    if (r.type !== 'col') return;
    var q = decode(r.b64);
    for (var i = 0; i < r.n; i++) {
      var b = [q[i * 7] / 100, q[i * 7 + 1] / 100, q[i * 7 + 2] / 100, q[i * 7 + 3] / 100, q[i * 7 + 4] / 100, q[i * 7 + 5] / 100];
      if ((b[3] - b[0]) * (b[4] - b[1]) > 2500) { bigBoxes.push(b); continue; }
      for (var cx = Math.floor(b[0] / CELL); cx <= Math.floor(b[3] / CELL); cx++)
        for (var cy = Math.floor(b[1] / CELL); cy <= Math.floor(b[4] / CELL); cy++) {
          var k = cx * 4096 + cy, a = grid.get(k); if (!a) grid.set(k, a = []); a.push(b);
        }
    }
  });
  RECS = null;
  function eachNear(x, y, r, fn) {
    var i;
    for (i = 0; i < bigBoxes.length; i++) fn(bigBoxes[i]);
    for (var cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++)
      for (var cy = Math.floor((y - r) / CELL); cy <= Math.floor((y + r) / CELL); cy++) {
        var a = grid.get(cx * 4096 + cy); if (a) for (i = 0; i < a.length; i++) fn(a[i]);
      }
  }
  function floorAt(x, y, feet) {
    var f = 0;
    eachNear(x, y, 0.05, function (b) { if (x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && b[5] <= feet + STEP && b[5] > f) f = b[5]; });
    return f;
  }
  function blocked(x, y, feet) {
    var hit = false, lo = feet + STEP + 0.02, hi = feet + BODY;
    eachNear(x, y, RAD, function (b) {
      if (hit || b[5] <= lo || b[2] >= hi) return;
      var dx = x - Math.max(b[0], Math.min(x, b[3])), dy = y - Math.max(b[1], Math.min(y, b[4]));
      if (dx * dx + dy * dy < RAD * RAD) hit = true;
    });
    return hit;
  }

  // ---------- walking ----------
  var SPOTS = { front: [0, -30, 0, 0], lobby: [0.2, 17, 0, 1.5], dining: [0, 36.5, 0, 1.5], game: [-24.5, 45.5, -0.75, 1.5], library: [-19.2, 9.6, -1.75, 1.5],
    courtyard: [-2, 84, -0.3, 0.3], upstairs: [58.9, 109.5, 1.2, 9.7] };
  var walk = { x: 0, y: -30, feet: 0, eye: EYE, yaw: 0, pitch: 0, keys: new Set(), joy: null, look: null, dirty: true, hx: null, hy: null, edge: 0, on: false, labels: true };
  function placeCamera() {
    camera.position.set(walk.x, walk.eye, -walk.y);
    var cp = Math.cos(walk.pitch);
    camera.lookAt(walk.x + Math.sin(walk.yaw) * cp, walk.eye + Math.sin(walk.pitch), -walk.y - Math.cos(walk.yaw) * cp);
  }
  function goTo(name) {
    var sp = SPOTS[name]; if (!sp) return;
    walk.x = sp[0]; walk.y = sp[1]; walk.yaw = sp[2]; walk.pitch = 0;
    walk.feet = floorAt(walk.x, walk.y, sp[3]); walk.eye = walk.feet + EYE; walk.dirty = true; walk.edge = 0; walk.hx = null;
  }
  function locked() { return document.pointerLockElement === cv; }
  function setOn(on) {
    walk.on = on; view.classList.toggle('is-on', on);
    startBtn.hidden = on; help.hidden = !on; reticle.hidden = !on;
    if (on) { startSub.textContent = (coarse ? 'Tap' : 'Click') + ' to keep walking'; try { cv.focus({ preventScroll: true }); } catch (e) {} }
    else {
      walk.keys.clear(); walk.joy = walk.look = null; walk.edge = 0; walk.hx = null; stick.hidden = true;
      try { if (locked()) document.exitPointerLock(); } catch (e) {}
    }
  }
  startBtn.addEventListener('click', function () { setOn(true); });
  Array.prototype.forEach.call(view.querySelectorAll('[data-go]'), function (b) {
    b.addEventListener('click', function () { goTo(b.dataset.go); setOn(true); b.blur(); });
  });
  var labBtn = document.getElementById('ohp-labels');
  labBtn.addEventListener('click', function () {
    walk.labels = !walk.labels; labBtn.setAttribute('aria-pressed', String(walk.labels));
    labBtn.textContent = 'Room labels: ' + (walk.labels ? 'on' : 'off'); walk.dirty = true; labBtn.blur();
  });
  var fullBtn = document.getElementById('ohp-full');
  if (!view.requestFullscreen) fullBtn.hidden = true;
  fullBtn.addEventListener('click', function () {
    try {
      var p = document.fullscreenElement ? document.exitFullscreen() : view.requestFullscreen();
      if (p && p.catch) p.catch(function () {});
    } catch (e) {}
    fullBtn.blur();
  });
  document.addEventListener('fullscreenchange', function () { fullBtn.textContent = document.fullscreenElement === view ? 'Exit full screen' : 'Full screen'; });

  var MOVE_KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'];
  window.addEventListener('keydown', function (e) {
    if (!walk.on || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.code === 'Escape') { if (!locked()) setOn(false); return; }
    if (MOVE_KEYS.indexOf(e.code) >= 0) { walk.keys.add(e.code); if (e.code.indexOf('Arrow') === 0) e.preventDefault(); }
  });
  window.addEventListener('keyup', function (e) { walk.keys.delete(e.code); });
  window.addEventListener('blur', function () { walk.keys.clear(); });
  document.addEventListener('pointerdown', function (e) { if (walk.on && !view.contains(e.target)) setOn(false); });
  cv.addEventListener('pointerdown', function (e) {
    if (!walk.on) return;
    try { cv.focus({ preventScroll: true }); } catch (err) {}
    var r = cv.getBoundingClientRect();
    if (e.pointerType === 'touch' && e.clientX - r.left < r.width * 0.42 && !walk.joy) {
      walk.joy = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0 };
      stick.style.left = (e.clientX - r.left) + 'px'; stick.style.top = (e.clientY - r.top) + 'px'; stick.firstElementChild.style.transform = ''; stick.hidden = false;
    } else if (!walk.look) walk.look = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: 0, mouse: e.pointerType === 'mouse' };
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
  });
  cv.addEventListener('pointermove', function (e) {
    if (!walk.on) return;
    if (walk.joy && e.pointerId === walk.joy.id) {
      var jx = (e.clientX - walk.joy.x0) / 44, jy = (e.clientY - walk.joy.y0) / 44, l = Math.hypot(jx, jy);
      if (l > 1) { jx /= l; jy /= l; }
      walk.joy.dx = jx; walk.joy.dy = jy;
      stick.firstElementChild.style.transform = 'translate(' + jx * 28 + 'px,' + jy * 28 + 'px)';
      return;
    }
    if (e.pointerType === 'touch') {
      if (!walk.look || e.pointerId !== walk.look.id) return;
      var dx = e.clientX - walk.look.x, dy = e.clientY - walk.look.y;
      walk.look.x = e.clientX; walk.look.y = e.clientY;
      walk.yaw -= dx * 0.006; walk.pitch += dy * 0.006;
    } else if (locked()) {
      walk.yaw += (e.movementX || 0) * 0.0023; walk.pitch -= (e.movementY || 0) * 0.0023;
    } else {
      var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
      if (walk.hx != null) { walk.yaw += (x - walk.hx) * 0.0042; walk.pitch -= (y - walk.hy) * 0.0042; }
      walk.hx = x; walk.hy = y;
      var zone = Math.max(60, r.width * 0.13);
      walk.edge = x < zone ? -(1 - x / zone) : x > r.width - zone ? 1 - (r.width - x) / zone : 0;
      if (walk.look) walk.look.moved += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
    }
    walk.pitch = Math.max(-1.35, Math.min(1.35, walk.pitch)); walk.dirty = true;
  });
  cv.addEventListener('pointerleave', function () { walk.hx = null; walk.edge = 0; });
  document.addEventListener('pointerlockchange', function () { walk.hx = null; walk.edge = 0; });
  function pointerEnd(e) {
    if (walk.joy && e.pointerId === walk.joy.id) { walk.joy = null; stick.hidden = true; }
    if (walk.look && e.pointerId === walk.look.id) {
      if (walk.on && walk.look.mouse && walk.look.moved < 4 && e.type === 'pointerup' && !locked()) {
        try { var p = cv.requestPointerLock(); if (p && p.catch) p.catch(function () {}); } catch (err) {}
      }
      walk.look = null;
    }
  }
  cv.addEventListener('pointerup', pointerEnd);
  cv.addEventListener('pointercancel', pointerEnd);

  function walkStep(dt) {
    var K = walk.keys;
    var f = (K.has('KeyW') || K.has('ArrowUp') ? 1 : 0) - (K.has('KeyS') || K.has('ArrowDown') ? 1 : 0);
    var s = (K.has('KeyD') ? 1 : 0) - (K.has('KeyA') ? 1 : 0);
    var turn = (K.has('ArrowRight') ? 1 : 0) - (K.has('ArrowLeft') ? 1 : 0);
    if (walk.joy) { f -= walk.joy.dy; s += walk.joy.dx; }
    if (turn) { walk.yaw += turn * 1.9 * dt; walk.dirty = true; }
    if (walk.edge && !locked()) { walk.yaw += walk.edge * 1.7 * dt; walk.dirty = true; }
    var l = Math.hypot(f, s);
    if (l > 0.02) {
      if (l > 1) { f /= l; s /= l; }
      var sp = (K.has('ShiftLeft') || K.has('ShiftRight') ? 20 : 9) * dt, sy = Math.sin(walk.yaw), cy = Math.cos(walk.yaw);
      var mx = (sy * f + cy * s) * sp, my = (cy * f - sy * s) * sp;
      var n = Math.max(1, Math.ceil(Math.hypot(mx, my) / 0.25)); mx /= n; my /= n;
      for (var i = 0; i < n; i++) {
        var nx = walk.x + mx, ny = walk.y + my;
        if (!blocked(nx, ny, walk.feet) || blocked(walk.x, walk.y, walk.feet)) { walk.x = nx; walk.y = ny; }
        else if (!blocked(nx, walk.y, walk.feet)) walk.x = nx;
        else if (!blocked(walk.x, ny, walk.feet)) walk.y = ny;
        walk.x = Math.max(-420, Math.min(420, walk.x)); walk.y = Math.max(-420, Math.min(520, walk.y));
        walk.feet = floorAt(walk.x, walk.y, walk.feet);
      }
      walk.dirty = true;
    }
    var target = walk.feet + EYE;
    if (Math.abs(target - walk.eye) > 0.002) { walk.eye += (target - walk.eye) * Math.min(1, dt * 11); walk.dirty = true; }
    if (walk.dirty) {
      walk.dirty = false; placeCamera();
      labels.forEach(function (sp) {
        var dx = sp.position.x - walk.x, dz = sp.position.z + walk.y, dy = sp.position.y - walk.eye, d2 = dx * dx + dz * dz, site = sp.userData.site;
        sp.visible = walk.labels && d2 > 30 && d2 < (site ? 4900 : 1764) && Math.abs(dy) < (site ? 30 : 6.5);
      });
      needsRender = true;
    }
  }

  function resize() {
    var w = view.clientWidth, h = view.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix(); needsRender = true;
  }
  if (window.ResizeObserver) new ResizeObserver(resize).observe(view); else window.addEventListener('resize', resize);
  resize();
  goTo('front');
  status.remove(); startBtn.hidden = false; bar.hidden = false;
  if (document.fonts && document.fonts.load) {
    var done = false, go = function () { if (!done) { done = true; buildLabels(); } };
    document.fonts.load('600 48px Inter').then(go, go); setTimeout(go, 1500);
  } else buildLabels();

  var last = performance.now();
  function frame(now) {
    var dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)); last = now;
    walkStep(dt);
    if (needsRender) { needsRender = false; renderer.render(scene, camera); }
    if (!window.__noLoop) requestAnimationFrame(frame);
  }
  window.__ohp = { walk: walk, goTo: goTo, walkStep: walkStep, floorAt: floorAt, blocked: blocked, render: function () { walk.dirty = true; walkStep(0.016); renderer.render(scene, camera); } };
  requestAnimationFrame(frame);
})();
