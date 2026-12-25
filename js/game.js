'use strict';
// ระบบภารกิจ: ผู้เล่น อาวุธ ศัตรู เป้าหมาย การควบคุม และ HUD
const $ = id => document.getElementById(id);
const rand = (a, b) => a + Math.random() * (b - a);
const pick = a => a[Math.floor(Math.random() * a.length)];

const Game = (() => {
  let renderer, scene, camera, viewScene, viewCam, envMap, sun, world, m = null, raf = 0, last = 0, hooks = {};
  let settings = { sens: 1, autofire: true };
  const keys = {}, input = { fire: false, interact: false, mx: 0, mz: 0, drag: false };
  const isTouch = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;

  function init(h) {
    hooks = h;
    renderer = new THREE.WebGLRenderer({ canvas: $('view'), antialias: !isTouch, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(devicePixelRatio, isTouch ? 1.4 : 2));
    renderer.outputEncoding = THREE.sRGBEncoding;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.shadowMap.autoUpdate = false; // ฉากอยู่นิ่ง คำนวณเงาครั้งเดียวต่อภารกิจ
    renderer.autoClear = false;
    envMap = makeEnvironment();
    camera = new THREE.PerspectiveCamera(75, 1, 0.05, 220);
    camera.rotation.order = 'YXZ';
    // ปืนในมือวาดแยกชั้น จึงไม่ทะลุกำแพง
    viewScene = new THREE.Scene();
    viewScene.environment = envMap;
    viewScene.add(new THREE.HemisphereLight(0xdfeaff, 0x4a3b2c, 0.7));
    const key = new THREE.DirectionalLight(0xfff1dc, 1.1);
    key.position.set(-0.5, 1, 0.6);
    viewScene.add(key);
    viewCam = new THREE.PerspectiveCamera(52, 1, 0.01, 10);
    resize();
    addEventListener('resize', resize);
    bindInput();
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
    viewCam.aspect = camera.aspect;
    viewCam.updateProjectionMatrix();
  }
  function makeEnvironment() {
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 16, 12), new THREE.MeshBasicMaterial({ color: 0x55606e, side: THREE.BackSide })));
    for (const [x, y, z, c, size] of [[0, 8, 0, 0xffffff, 6], [-7, 2, 3, 0xffd9a8, 4], [7, 1, -4, 0x9cc4ff, 4], [0, -8, 0, 0x2a2018, 9]]) {
      const panel = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide }));
      panel.position.set(x, y, z);
      panel.lookAt(0, 0, 0);
      s.add(panel);
    }
    const pm = new THREE.PMREMGenerator(renderer);
    const tex = pm.fromScene(s, 0.04).texture;
    pm.dispose();
    return tex;
  }
  function render() {
    renderer.clear();
    renderer.render(scene, camera);
    renderer.clearDepth();
    renderer.render(viewScene, viewCam);
  }

  // แสดงฉากนอกภารกิจ (พิธีเลื่อนยศ) คืนฟังก์ชันสำหรับหยุด
  function show(stage, cam, frame) {
    let id = 0, prev = performance.now();
    stage.environment = envMap;
    renderer.shadowMap.needsUpdate = true;
    const tick = now => {
      const dt = Math.max(0, Math.min(0.05, (now - prev) / 1000));
      prev = now;
      frame(dt);
      const aspect = innerWidth / innerHeight;
      if (cam.aspect !== aspect) { cam.aspect = aspect; cam.updateProjectionMatrix(); }
      renderer.clear();
      renderer.render(stage, cam);
      id = requestAnimationFrame(tick);
    };
    tick(prev);
    return () => {
      cancelAnimationFrame(id);
      stage.traverse(o => { if (o.geometry) o.geometry.dispose(); });
      renderer.clear();
    };
  }

  // ---------- เริ่มภารกิจ ----------
  function start(cfg) {
    const inc = cfg.incident, career = CAREERS[cfg.career];
    if (scene) scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.side === THREE.BackSide) o.material.map.dispose(); });
    scene = new THREE.Scene();
    scene.environment = envMap;
    world = new World(scene, MAPS[inc.map], inc.map);
    scene.add(camera);
    const flashLight = new THREE.PointLight(0xffc860, 0, 9);
    scene.add(flashLight);
    settings = cfg.settings;
    const high = settings.quality !== 'low';
    renderer.setPixelRatio(Math.min(devicePixelRatio, high ? (isTouch ? 1.5 : 2) : 1));
    sun = scene.children.find(o => o.isDirectionalLight);
    sun.castShadow = high;
    if (isTouch) sun.shadow.mapSize.set(1024, 1024);
    renderer.shadowMap.needsUpdate = true;
    resize();
    Object.keys(keys).forEach(k => keys[k] = false);
    input.fire = input.interact = input.drag = false;
    input.mx = input.mz = 0;

    const up = cfg.upgrades;
    const ammoMul = (1 + 0.3 * up.pouch) * (cfg.career === 'army' ? 1.3 : 1);
    const slots = [1, 2, 3, 4].map(s => {
      const id = cfg.loadout[s], w = WEAPONS[id];
      return { id, w, mag: w.mag || 0, reserve: w.mag ? Math.round(w.reserve * ammoMul) : 0 };
    });

    m = {
      cfg, inc, career: cfg.career, time: 0, over: false, paused: false, slots, cur: 0, cooldown: 0, reloading: 0,
      medkits: cfg.items.medkit, nades: cfg.items.nade,
      player: { x: world.start.x, z: world.start.z, y: 0, vy: 0, yaw: Math.PI * 1.25, pitch: 0, hp: 100, armor: (cfg.career === 'army' ? 40 : 15) + 25 * up.vest, crouch: false, aim: false },
      reduce: 0.08 * up.helmet, speed: 1 + 0.06 * up.boots,
      // ระดับความยากตามยศ
      diff: 1 + Math.min(cfg.rank, 14) * 0.05 + (inc.urg - 1) * 0.08,
      enemies: [], civilians: [], objects: [], grenades: [], effects: [], flashLight,
      stats: { kills: 0, heads: 0, arrests: 0, saved: 0, damage: 0, excess: 0, civHit: 0 },
      wave: 0, streak: 0, lastKill: -9, holding: null, hold: 0, vm: null, kick: 0, hurtFx: 0, flashFx: 0, shoutCd: 0,
      decals: [], swayX: 0, swayY: 0, muzzleT: 0,
    };
    setupMission();
    equip(0, true);
    $('menu').innerHTML = '';
    $('hud').classList.remove('hidden');
    $('touch').classList.toggle('hidden', !isTouch);
    document.body.classList.add('playing');
    document.body.classList.toggle('touchmode', isTouch);
    $('feed').innerHTML = '';
    radio('ศูนย์วิทยุ: รับแจ้ง "' + inc.title + '" ' + world.def.name + ' ปฏิบัติได้ ระวังตัวด้วย');
    Sound.siren();
    lockPointer();
    last = performance.now();
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(loop);
  }

  function spots(n, minD, apart = 3) {
    const max = Math.max(...world.open.map(s => s.d));
    const pool = world.open.filter(s => s.d >= Math.min(minD, max * 0.6));
    const out = [];
    for (let tries = 0; out.length < n && tries < 600; tries++) {
      const s = pick(pool);
      if (tries > 400 || out.every(o => Math.hypot(o.x - s.x, o.z - s.z) >= apart)) out.push(s);
    }
    return out;
  }

  // จุดเกิดคนร้าย: ห่างจากผู้เล่นตามเส้นทาง และมองไม่เห็นกันทันที
  function hiddenSpots(n, minD) {
    const p = m.player, d = world.distances(p.x, p.z), eyeAt = eye();
    const far = world.open.filter(s => d[world.index(s.x, s.z)] >= minD);
    const hidden = far.filter(s => !world.visible(eyeAt, { x: s.x, y: 1.6, z: s.z }));
    const pool = hidden.length >= n ? hidden : far.length >= n ? far : world.open;
    const out = [];
    for (let tries = 0; out.length < n && tries < 600; tries++) {
      const s = pick(pool);
      if (out.every(o => Math.hypot(o.x - s.x, o.z - s.z) >= (tries > 400 ? 0.9 : 2.5))) out.push(s);
    }
    return out;
  }

  function addEnemy(pos, kind = 'thug') {
    const army = m.career === 'army';
    const shirts = army ? [0x5a5340, 0x3d4a2c, 0x333333] : [0x7a2e2e, 0x2f4a6a, 0x444444, 0x6a3d7a, 0x8a6a2a];
    const boss = kind === 'boss', runner = kind === 'runner';
    const gun = runner ? null : boss ? 'kacha' : pick(['payu', 'payu', 'faleap', 'tawan', 'pirun']);
    const model = makeHuman({
      shirt: boss ? 0x1b1b1f : pick(shirts), pants: boss ? 0x17181c : pick([0x252a33, 0x3d3a30, 0x2b3a55]),
      head: boss ? 'beret' : runner ? 'hair' : pick(['mask', 'hair', 'beard', 'cap', 'mask']),
      skin: pick([0xc98f62, 0xb57b50, 0xdca77a]), camo: army && !boss && !runner,
      vest: boss ? 0x2a2e33 : Math.random() < 0.3 ? 0x33362c : null, gun, scale: boss ? 1.2 : 1,
    });
    model.group.position.set(pos.x, 0, pos.z);
    scene.add(model.group);
    const hp = (boss ? 520 : kind === 'target' ? 130 : 100) * (boss ? 1 : 0.85 + m.diff * 0.15);
    model.group.rotation.y = rand(0, 6.3);
    const e = AI.create(model, pos.x, pos.z, {
      kind, gun, hp, max: hp, state: runner ? 'flee' : 'idle', scale: boss ? 1.2 : 1,
      t: rand(0, 2), fire: rand(0.6, 1.4), react: 0.6, lookT: rand(0, 0.2), sees: false, engaged: false,
      stun: 0, slow: 0, corner: 0, burst: 0, searchT: 0, search: null, lastSeen: { x: pos.x, z: pos.z },
      home: { x: pos.x, z: pos.z }, goal: null, spot: null, seed: rand(0, 6), gave: false, deadFor: 0,
    });
    if (kind === 'target' || boss) e.marker = addMarker(model.group, 0xffc020, 2.35);
    m.enemies.push(e);
    return e;
  }
  function addMarker(parent, color, y) {
    const s = new THREE.Mesh(new THREE.OctahedronGeometry(0.16), new THREE.MeshBasicMaterial({ color }));
    s.position.y = y;
    parent.add(s);
    return s;
  }
  function addObject(pos, type) {
    const g = new THREE.Group();
    g.position.set(pos.x, 0, pos.z);
    if (type === 'bomb') {
      g.add(box(0.6, 0.3, 0.4, 0x222222, 0, 0.15, 0));
      g.add(box(0.12, 0.06, 0.12, 0xff2030, 0, 0.33, 0));
    } else {
      g.add(box(0.5, 0.28, 0.35, 0xd8c9a0, 0, 0.14, 0));
      g.add(box(0.52, 0.06, 0.1, 0xb03030, 0, 0.2, 0));
    }
    addMarker(g, type === 'bomb' ? 0xff3040 : 0x40ff90, 1.2);
    scene.add(g);
    m.objects.push({ x: pos.x, z: pos.z, type, group: g, done: false });
  }

  function setupMission() {
    const inc = m.inc, t = inc.type;
    const n = (inc.count || 0) + Math.floor(Math.min(m.cfg.rank, 12) / 4);
    if (t === 'chase') {
      const pos = spots(1, 5)[0];
      addEnemy(pos, 'runner');
      m.limit = 75;
    } else if (t === 'defend') {
      m.waveSize = n;
      nextWave();
    } else {
      hiddenSpots(n, 9).forEach(s => addEnemy(s));
    }
    if (t === 'warrant') {
      const far = spots(1, 14)[0];
      addEnemy(far, 'target');
    }
    if (t === 'boss') addEnemy(spots(1, 16)[0], 'boss');
    if (t === 'evidence') spots(3, 8, 9).forEach(p => addObject(p, 'evidence'));
    if (t === 'bomb') { addObject(spots(1, 16)[0], 'bomb'); m.limit = 100; }
    if (t === 'hostage') {
      spots(3, 12, 8).forEach(p => {
        const model = makeHuman({ shirt: pick([0xf0e6d2, 0xd98f9c, 0x8fb8d9]), pants: 0x3a4a6a, head: 'hair' });
        model.group.position.set(p.x, 0, p.z);
        model.group.rotation.y = rand(0, 6.3);
        model.pose('hostage');
        addMarker(model.group, 0x40c0ff, 2.2);
        scene.add(model.group);
        m.civilians.push({ ...model, x: p.x, z: p.z, saved: false, hp: 100 });
      });
    }
    if (m.cfg.buddy) {
      const army = m.career === 'army';
      const model = makeHuman({ shirt: CAREERS[m.career].color, pants: army ? 0x3f4a2a : 0x2a2620, head: army ? 'helmet' : 'cap', vest: army ? 0x4a5236 : 0x1b1f27, camo: army, gun: 'tawan', insignia: true });
      model.group.position.set(world.start.x, 0, world.start.z);
      scene.add(model.group);
      m.buddy = AI.create(model, world.start.x, world.start.z, { scale: 1, fire: 1, lookT: 0, target: null, follow: false, lostT: 0 });
    }
  }

  function nextWave() {
    m.wave++;
    hiddenSpots(m.waveSize + m.wave - 1, 9).forEach(s => AI.alert(addEnemy(s), m.player, 1));
    announce('ระลอกที่ ' + m.wave + ' / 3');
    Sound.radio();
  }

  // ---------- อาวุธ ----------
  function equip(i, force) {
    if (!m || m.over || (i === m.cur && !force)) return;
    m.cur = i;
    m.reloading = 0;
    m.cooldown = 0.25;
    m.player.aim = false;
    viewScene.children.filter(o => o.isGroup || o.userData.shell).forEach(o => viewScene.remove(o));
    const s = m.slots[i];
    m.vm = makeViewModel(s.id, s.w, CAREERS[m.career].color);
    viewScene.add(m.vm);
    hudSlots();
  }
  function reload() {
    const s = m.slots[m.cur];
    if (!s.w.mag || m.reloading > 0 || s.mag >= s.w.mag || s.reserve <= 0) return;
    m.reloading = s.w.reload;
    m.player.aim = false;
    Sound.reload();
  }
  function lookDir(yaw, pitch) {
    return new THREE.Vector3(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
  }
  const eye = () => ({ x: m.player.x, y: m.player.y + (m.player.crouch ? 1.05 : 1.62), z: m.player.z });

  // ระยะที่เส้นยิงชนตัวคน คืน {t, head} หรือ null
  function hitHuman(o, d, h, scale, lift = 0) {
    const sphere = (cy, r) => {
      const lx = h.x - o.x, ly = cy - o.y, lz = h.z - o.z;
      const t = lx * d.x + ly * d.y + lz * d.z;
      if (t < 0) return -1;
      return lx * lx + ly * ly + lz * lz - t * t <= r * r ? t : -1;
    };
    const head = sphere(1.68 * scale + lift, 0.23 * scale);
    if (head >= 0) return { t: head, head: true };
    for (const [y, r] of [[1.25, 0.34], [0.9, 0.3], [0.5, 0.24], [0.2, 0.22]]) {
      const t = sphere(y * scale + lift, r * scale);
      if (t >= 0) return { t, head: false };
    }
    return null;
  }

  function fire() {
    const s = m.slots[m.cur], w = s.w;
    if (m.cooldown > 0 || m.reloading > 0) return;
    if (w.nade) return throwNade(s);
    if (w.melee) {
      m.cooldown = w.rate;
      m.kick = 1;
      Sound.swing();
      const o = eye(), d = lookDir(m.player.yaw, 0);
      for (const e of m.enemies) {
        if (e.hp <= 0 || e.state === 'cuffed') continue;
        const dx = e.x - o.x, dz = e.z - o.z, dist = Math.hypot(dx, dz);
        if (dist < w.range && (dx * d.x + dz * d.z) / (dist || 1) > 0.6 && world.visible(o, { x: e.x, y: 1.1, z: e.z })) {
          if (w.stun && e.kind !== 'boss') { e.hp = Math.max(1, e.hp - w.dmg); surrender(e); hitMark(false); }
          else damageEnemy(e, w.dmg, false);
          break;
        }
      }
      return;
    }
    if (s.mag <= 0) { reload(); return; }
    s.mag--;
    m.cooldown = w.rate;
    m.kick = 1;
    Sound.shot(w);
    m.flashLight.intensity = 2.2;
    m.muzzleT = 0.05;
    const flash = m.vm.userData.flash;
    flash.material.rotation = rand(0, 6.3);
    flash.scale.setScalar(rand(0.13, 0.2) * (w.pellets || w.dmg > 50 ? 1.6 : 1));
    ejectShell(w);
    const p = m.player;
    const moving = Math.hypot(input.mx, input.mz) > 0.1;
    let spread = w.spread * (p.crouch ? 0.6 : 1) * (moving ? 1.5 : 1) * (p.y > 0.05 && m.vair ? 2 : 1);
    if (p.aim) spread *= w.scope ? 0.02 : 0.45;
    const o = eye();
    for (let i = 0; i < (w.pellets || 1); i++) {
      const d = lookDir(p.yaw + rand(-spread, spread), p.pitch + rand(-spread, spread));
      shootRay(o, d, w.dmg);
    }
    p.pitch = Math.min(1.4, p.pitch + w.recoil * (p.aim ? 0.6 : 1));
    p.yaw += rand(-w.recoil, w.recoil) * 0.4;
    // เสียงปืนทำให้คนร้ายใกล้เคียงรู้ตัว
    AI.noise(ctx, p, 18);
    if (s.mag === 0) reload();
  }

  function shootRay(o, d, dmg) {
    let best = world.ray(o, d, 80), target = null, head = false, civ = null;
    for (const e of m.enemies) {
      if (e.hp <= 0) continue;
      const h = hitHuman(o, d, e, e.scale, e.state === 'surrender' || e.state === 'cuffed' ? -0.45 : 0);
      if (h && h.t < best) { best = h.t; target = e; head = h.head; civ = null; }
    }
    for (const c of m.civilians) {
      const h = !c.saved && hitHuman(o, d, c, 1, -0.45);
      if (h && h.t < best) { best = h.t; civ = c; target = null; }
    }
    const hit = new THREE.Vector3(o.x + d.x * best, o.y + d.y * best, o.z + d.z * best);
    const right = new THREE.Vector3(Math.cos(m.player.yaw), 0, -Math.sin(m.player.yaw));
    tracer(new THREE.Vector3(o.x, o.y - 0.12, o.z).addScaledVector(right, m.player.aim ? 0 : 0.14).addScaledVector(d, 0.9), hit);
    if (civ) {
      puff(hit, fx().blood, 8, 0.12);
      m.stats.civHit++;
      finish(false, 'ยิงโดนประชาชน');
    } else if (target) {
      puff(hit, fx().blood, head ? 9 : 5, 0.11);
      damageEnemy(target, head ? dmg * 3 : dmg, head);
    } else if (best < 80) {
      puff(hit.clone().addScaledVector(d, -0.14), fx().dust, 4, 0.1);
      decal(o, d, best);
    }
  }

  function effect(mesh, life, extra = {}, parent = scene) {
    parent.add(mesh);
    m.effects.push({ mesh, life, parent, ...extra });
  }
  function puff(at, material, n, size) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(material);
      s.position.copy(at);
      s.scale.setScalar(rand(0.5, 1.3) * size);
      effect(s, rand(0.15, 0.35), { v: new THREE.Vector3(rand(-1, 1), rand(-0.3, 1.4), rand(-1, 1)), gravity: material === fx().blood ? 7 : 1, grow: 0.25 });
    }
  }
  const tracerGeo = new THREE.BoxGeometry(0.011, 0.011, 1);
  function tracer(a, b) {
    const len = a.distanceTo(b);
    if (len < 2) return;
    const t = new THREE.Mesh(tracerGeo, fx().tracer);
    t.position.copy(a).lerp(b, 0.5);
    t.scale.z = len;
    t.lookAt(b);
    effect(t, 0.05);
  }
  // รอยกระสุนบนกำแพงและพื้น
  function decal(o, d, t) {
    const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t;
    const n = new THREE.Vector3(), at = new THREE.Vector3(x, y, z);
    if (y <= 0.02) { n.set(0, 1, 0); at.y = 0.006; }
    else {
      if (world.heightAt(x, z) < 3) return;
      const back = t - 0.13;
      if (world.heightAt(x, o.z + d.z * back) > y) { n.set(-Math.sign(d.x), 0, 0); at.x = Math.round(x / CELL) * CELL + n.x * 0.008; }
      else { n.set(0, 0, -Math.sign(d.z)); at.z = Math.round(z / CELL) * CELL + n.z * 0.008; }
    }
    const h = new THREE.Mesh(fx().blob, fx().hole);
    h.scale.setScalar(0.13);
    h.position.copy(at);
    h.lookAt(at.clone().add(n));
    scene.add(h);
    m.decals.push(h);
    if (m.decals.length > 40) scene.remove(m.decals.shift());
  }
  function ejectShell(w) {
    const u = m.vm.userData;
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, w.pellets ? 0.05 : 0.028, 8), mat(w.pellets ? 0xa02a22 : 0xc9a13c, 0.3, 0.9));
    s.userData.shell = true;
    s.position.copy(m.vm.position).add(new THREE.Vector3(0.03, 0.07, u.fore > 0.1 ? -0.08 : -0.04));
    effect(s, 0.45, { v: new THREE.Vector3(rand(0.6, 1.1), rand(0.5, 1), rand(0, 0.3)), gravity: 5, spin: rand(8, 16) }, viewScene);
  }

  function damageEnemy(e, dmg, head) {
    if (e.hp <= 0) return;
    if (e.state === 'surrender' || e.state === 'cuffed') {
      m.stats.excess++;
      feed('⚠ ใช้กำลังเกินกว่าเหตุ (หักผลงาน)');
    }
    e.hp -= dmg;
    hitMark(head);
    if (e.hp <= 0) return kill(e, 'player', head);
    AI.alert(e, m.player, 0.3);
    AI.callOut(ctx, e, m.player);
    // ใกล้หมดแรงอาจยอมจำนนเอง
    if (e.state === 'alert' && !e.gave && e.hp < e.max * 0.35) {
      e.gave = true;
      if (Math.random() < (m.career === 'police' ? 0.5 : 0.3)) surrender(e);
    }
  }

  function kill(e, by, head) {
    e.hp = 0;
    e.pose('stand');
    e.blob.visible = false;
    e.deadFor = 0;
    if (e.marker) e.marker.visible = false;
    AI.callOut(ctx, e, m.player, 10);
    if (by === 'buddy') {
      feed('คู่หู ➤ คนร้าย');
    } else {
      m.stats.kills++;
      if (head) m.stats.heads++;
      feed('คุณ ➤ ' + (head ? '🎯 ' : '') + (e.kind === 'boss' ? 'หัวหน้าแก๊ง' : e.kind === 'target' ? 'เป้าหมาย' : 'คนร้าย'));
      m.streak = m.time - m.lastKill < 4 ? m.streak + 1 : 1;
      m.lastKill = m.time;
      if (m.streak >= 2) announce(['', '', 'ยิงคู่!', 'สามต่อเนื่อง!', 'ไม่มีใครหยุดได้!'][Math.min(m.streak, 4)]);
      else if (head) announce('เฮดช็อต!');
    }
    if (e.kind === 'runner') finish(false, 'ผู้ต้องสงสัยไม่มีอาวุธ ห้ามยิง');
    if (e.kind === 'target') finish(false, 'เป้าหมายตามหมายจับเสียชีวิต');
  }

  function surrender(e) {
    if (e.hp <= 0 || e.state === 'surrender' || e.state === 'cuffed') return;
    e.state = 'surrender';
    e.gave = true;
    e.pose('surrender');
    feed('🙌 คนร้ายยอมจำนน เข้าไปใส่กุญแจมือ');
  }

  function shout() {
    if (m.shoutCd > 0 || m.over) return;
    m.shoutCd = 2.5;
    Sound.shout();
    announce('หยุด! วางอาวุธ!', 0.9);
    const o = eye(), d = lookDir(m.player.yaw, 0);
    for (const e of m.enemies) {
      if (e.hp <= 0 || e.state === 'surrender' || e.state === 'cuffed') continue;
      const dx = e.x - o.x, dz = e.z - o.z, dist = Math.hypot(dx, dz);
      if (dist > 11 || (dx * d.x + dz * d.z) / (dist || 1) < 0.75 || !world.visible(o, { x: e.x, y: 1.4, z: e.z })) continue;
      if (e.kind === 'runner') { e.slow = 1.5; continue; }
      AI.alert(e, m.player, 1.2);
      let chance = 0.06 + (1 - e.hp / e.max) * 0.75 + (e.engaged ? 0 : 0.3) + (e.stun > 0 ? 0.5 : 0) + (m.career === 'police' ? 0.12 : 0);
      if (e.kind === 'boss') chance = e.hp < e.max * 0.3 ? 0.6 : 0;
      if (Math.random() < chance) surrender(e);
    }
  }

  function throwNade(s) {
    if (m.nades <= 0) { feed('ไม่มีลูกระเบิด (ซื้อได้ที่ร้านค้า)'); m.cooldown = 0.6; return; }
    m.nades--;
    m.cooldown = 1;
    m.kick = 1;
    Sound.swing();
    const o = eye(), d = lookDir(m.player.yaw, m.player.pitch);
    const mesh = box(0.15, 0.15, 0.15, s.w.nade === 'frag' ? 0x3d5a2a : 0xaab0b8, o.x, o.y, o.z);
    scene.add(mesh);
    m.grenades.push({ mesh, v: d.multiplyScalar(13).add(new THREE.Vector3(0, 3, 0)), fuse: 1.7, type: s.w.nade, dmg: s.w.dmg });
  }
  function explode(g) {
    const pos = g.mesh.position;
    Sound.boom();
    scene.remove(g.mesh);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(1, 10, 8), new THREE.MeshBasicMaterial({ color: g.type === 'frag' ? 0xff9020 : 0xffffff, transparent: true, opacity: 0.7 }));
    ball.position.copy(pos);
    effect(ball, 0.18, { grow: 14 });
    puff(pos, fx().dust, 22, 0.8);
    if (g.type === 'frag') puff(pos, fx().flash, 10, 0.9);
    AI.noise(ctx, pos, 22);
    const from = { x: pos.x, y: pos.y + 0.4, z: pos.z };
    for (const e of m.enemies) {
      if (e.hp <= 0) continue;
      const dist = Math.hypot(e.x - pos.x, e.z - pos.z);
      if (dist > 7 || !world.visible(from, { x: e.x, y: 1.2, z: e.z })) continue;
      if (g.type === 'frag') damageEnemy(e, g.dmg * (1 - dist / 8), false);
      else if (e.state !== 'surrender' && e.state !== 'cuffed') { e.stun = 4; AI.alert(e, m.player); }
    }
    for (const c of m.civilians) {
      if (g.type === 'frag' && !c.saved && Math.hypot(c.x - pos.x, c.z - pos.z) < 5 && world.visible(from, { x: c.x, y: 0.8, z: c.z })) {
        m.stats.civHit++;
        finish(false, 'ประชาชนโดนลูกระเบิด');
      }
    }
    const p = m.player, pd = Math.hypot(p.x - pos.x, p.z - pos.z);
    if (pd < 6 && world.visible(from, eye())) {
      if (g.type === 'frag') hurt(70 * (1 - pd / 6));
      else m.flashFx = 1;
    }
  }

  function hurt(dmg) {
    const p = m.player;
    dmg *= 1 - m.reduce;
    const absorbed = Math.min(p.armor, dmg * 0.6);
    p.armor -= absorbed;
    p.hp -= dmg - absorbed;
    m.stats.damage += dmg;
    m.hurtFx = 1;
    Sound.hurt();
    if (p.hp <= 0) { p.hp = 0; finish(false, 'คุณได้รับบาดเจ็บสาหัส'); }
  }
  function medkit() {
    if (m.over || m.medkits <= 0 || m.player.hp >= 100) return;
    m.medkits--;
    m.player.hp = Math.min(100, m.player.hp + 60);
    Sound.pick();
    feed('ใช้ชุดปฐมพยาบาล');
  }
  function jump() {
    const p = m.player;
    if (!m.vair) { p.vy = 5; m.vair = true; p.crouch = false; }
  }

  // ---------- AI (ตรรกะอยู่ใน ai.js) ----------
  const ctx = {
    get m() { return m; },
    get world() { return world; },
    eye,
    moving: () => Math.hypot(input.mx, input.mz) > 0.3,
    hurt, surrender, kill,
    muzzle: muzzleFx,
  };
  // ประกายปากกระบอกและเส้นกระสุนของบอท
  function muzzleFx(a, hit, target) {
    const p = m.player;
    const d = Math.hypot(p.x - a.x, p.z - a.z);
    Sound.enemyShot(d);
    a.group.updateMatrixWorld(true);
    const from = a.weapon.localToWorld(a.weapon.userData.muzzle.clone());
    const flash = new THREE.Sprite(fx().flash);
    flash.position.copy(from);
    flash.scale.setScalar(rand(0.3, 0.5));
    effect(flash, 0.06);
    const to = target ? new THREE.Vector3(target.x, 1.2, target.z) : new THREE.Vector3(p.x, p.y + 1.2, p.z);
    if (!hit) to.add(new THREE.Vector3(rand(-0.9, 0.9), rand(-0.4, 0.6), rand(-0.9, 0.9)));
    const dir = to.clone().sub(from);
    const len = dir.length();
    dir.divideScalar(len || 1);
    // กระสุนหยุดที่กำแพง ไม่ทะลุ
    tracer(from, from.clone().addScaledVector(dir, world.ray(from, dir, hit ? len * 0.92 : len)));
  }

  // ---------- เป้าหมาย ----------
  function interaction() {
    const p = m.player;
    const near = (o, r = 2) => Math.hypot(o.x - p.x, o.z - p.z) < r && world.visible(eye(), { x: o.x, y: 0.9, z: o.z });
    for (const e of m.enemies) {
      if (e.hp <= 0) continue;
      if ((e.state === 'surrender' && near(e)) || (e.kind === 'runner' && e.state === 'flee' && near(e, 1.8)))
        return { key: e, need: e.kind === 'runner' ? 0.4 : 1.2, text: 'ใส่กุญแจมือ', done: () => arrest(e) };
    }
    for (const c of m.civilians) if (!c.saved && near(c)) return { key: c, need: 1.5, text: 'ช่วยตัวประกัน', done: () => free(c) };
    for (const o of m.objects) if (!o.done && near(o))
      return { key: o, need: o.type === 'bomb' ? 6 : 1.2, text: o.type === 'bomb' ? 'กู้ระเบิด (กดค้าง)' : 'ยึดของกลาง', done: () => collect(o) };
    return null;
  }
  function arrest(e) {
    e.state = 'cuffed';
    e.pose('cuffed');
    if (e.marker) e.marker.visible = false;
    m.stats.arrests++;
    Sound.cuff();
    announce('จับกุมสำเร็จ!');
    feed('🔗 จับกุมผู้ต้องหา');
  }
  function free(c) {
    c.saved = true;
    m.stats.saved++;
    Sound.pick();
    feed('🛟 ช่วยตัวประกันแล้ว');
    scene.remove(c.group);
  }
  function collect(o) {
    o.done = true;
    Sound.pick();
    scene.remove(o.group);
    feed(o.type === 'bomb' ? '✅ กู้ระเบิดสำเร็จ' : '📦 ยึดของกลางแล้ว');
  }

  function objectives(dt) {
    const t = m.inc.type;
    const out = e => e.hp <= 0 || e.state === 'cuffed';
    const left = m.enemies.filter(e => !out(e)).length;
    let text = '', win = false;
    if (t === 'sweep') { text = 'สยบคนร้าย เหลือ ' + left; win = !left; }
    if (t === 'boss') {
      const b = m.enemies.find(e => e.kind === 'boss');
      text = 'จัดการหัวหน้าแก๊ง (พลัง ' + Math.ceil(b.hp / b.max * 100) + '%)';
      win = out(b);
    }
    if (t === 'warrant') {
      const tg = m.enemies.find(e => e.kind === 'target');
      text = 'จับเป็นเป้าหมาย ◆ เล็งแล้วกด "สั่งหยุด" เมื่อบาดเจ็บ';
      win = tg.state === 'cuffed';
    }
    if (t === 'chase') { text = 'ไล่จับผู้ต้องสงสัย ห้ามยิง'; win = m.enemies[0].state === 'cuffed'; }
    if (t === 'evidence') { const n = m.objects.filter(o => o.done).length; text = 'ยึดของกลาง ' + n + ' / 3'; win = n === 3; }
    if (t === 'bomb') { text = 'ค้นหาและกู้ระเบิด'; win = m.objects[0].done; }
    if (t === 'hostage') { const n = m.civilians.filter(c => c.saved).length; text = 'ช่วยตัวประกัน ' + n + ' / ' + m.civilians.length; win = n === m.civilians.length; }
    if (t === 'defend') {
      text = 'ต้านการบุก ระลอก ' + m.wave + '/3 เหลือ ' + left;
      if (!left) {
        if (m.wave >= 3) win = true;
        else { m.slots.forEach(s => { if (s.w.mag) s.reserve += s.w.mag; }); m.player.armor += 10; nextWave(); }
      }
    }
    if (m.limit) {
      const remain = Math.max(0, m.limit - m.time);
      text += ' ⏱ ' + Math.ceil(remain);
      if (t === 'bomb' && remain < 20 && Math.floor(remain * 2) !== m.beep) { m.beep = Math.floor(remain * 2); Sound.beep(); }
      if (!remain) finish(false, t === 'bomb' ? 'ระเบิดทำงาน' : 'ผู้ต้องสงสัยหลบหนีไปได้');
    }
    $('objective').textContent = text;
    if (win) finish(true);
  }

  function finish(win, reason) {
    if (!m || m.over) return;
    m.over = true;
    input.fire = input.interact = false;
    announce(win ? 'ภารกิจสำเร็จ' : 'ภารกิจล้มเหลว', 3);
    win ? Sound.win() : Sound.lose();
    const mission = m;
    setTimeout(() => {
      if (m !== mission) return;
      stop();
      hooks.onEnd({
        win, reason, incident: mission.inc, stats: mission.stats, time: mission.time,
        medkits: mission.medkits, nades: mission.nades,
        accuracyHp: mission.player.hp,
      });
    }, 1600);
  }
  function stop() {
    cancelAnimationFrame(raf);
    m = null;
    if (document.pointerLockElement) document.exitPointerLock();
    $('hud').classList.add('hidden');
    document.body.classList.remove('playing');
  }

  // ---------- ลูปหลัก ----------
  function update(dt) {
    m.time += dt;
    const p = m.player, s = m.slots[m.cur];
    m.cooldown -= dt;
    m.shoutCd -= dt;
    if (m.reloading > 0) {
      m.reloading -= dt;
      if (m.reloading <= 0) {
        const n = Math.min(s.w.mag - s.mag, s.reserve);
        s.mag += n;
        s.reserve -= n;
      }
    }

    // เคลื่อนที่
    let mx = input.mx, mz = input.mz;
    if (!isTouch || keys.KeyW || keys.KeyS || keys.KeyA || keys.KeyD) {
      mx = (keys.KeyD ? 1 : 0) - (keys.KeyA ? 1 : 0);
      mz = (keys.KeyS ? 1 : 0) - (keys.KeyW ? 1 : 0);
      input.mx = mx; input.mz = mz;
    }
    const len = Math.hypot(mx, mz);
    if (len > 1) { mx /= len; mz /= len; }
    const sprint = (keys.ShiftLeft || input.sprint) && mz < -0.3 && !p.crouch && !p.aim;
    const speed = 4.4 * m.speed * (s.w.speed || 1) * (p.crouch ? 0.5 : p.aim ? 0.6 : sprint ? 1.35 : 1);
    const sin = Math.sin(p.yaw), cos = Math.cos(p.yaw);
    world.move(p, (mx * cos + mz * sin) * speed * dt, (-mx * sin + mz * cos) * speed * dt, 0.3, p.y);
    p.vy -= 14 * dt;
    p.y += p.vy * dt;
    const g = world.ground(p.x, p.z, 0.3);
    if (p.y <= g) { p.y = g; p.vy = 0; m.vair = false; } else if (p.y > g + 0.05) m.vair = true;

    // ยิง (มือถือ: ยิงอัตโนมัติเมื่อเป้าทับคนร้าย)
    let auto = false;
    if (isTouch && settings.autofire && !s.w.nade && !s.w.scope) {
      const o = eye(), d = lookDir(p.yaw, p.pitch);
      const wall = world.ray(o, d, s.w.melee ? s.w.range : 35);
      const civ = m.civilians.some(c => { const h = !c.saved && hitHuman(o, d, c, 1, -0.45); return h && h.t < wall; });
      auto = !civ && m.enemies.some(e => {
        if (e.hp <= 0 || e.state === 'surrender' || e.state === 'cuffed' || e.kind === 'runner' || e.kind === 'target') return false;
        const h = hitHuman(o, d, e, e.scale);
        return h && h.t < wall;
      });
    }
    if (input.fire || auto) {
      fire();
      if (!s.w.auto && !auto) input.fire = false;
      if (!m) return;
    }

    if (!m.over) AI.step(ctx, dt); // จบภารกิจแล้วบอทหยุดยิง

    for (let i = m.grenades.length - 1; i >= 0; i--) {
      const n = m.grenades[i], pos = n.mesh.position;
      n.v.y -= 14 * dt;
      for (const axis of ['x', 'y', 'z']) {
        const before = pos[axis];
        pos[axis] += n.v[axis] * dt;
        if (pos.y < 0.08 || pos.y < world.heightAt(pos.x, pos.z)) {
          pos[axis] = before;
          n.v[axis] *= -0.4;
          n.v.multiplyScalar(0.8);
        }
      }
      if ((n.fuse -= dt) <= 0) { m.grenades.splice(i, 1); explode(n); }
    }
    for (let i = m.effects.length - 1; i >= 0; i--) {
      const f = m.effects[i];
      if (f.grow) f.mesh.scale.addScalar(f.grow * dt);
      if (f.v) { f.v.y -= (f.gravity || 0) * dt; f.mesh.position.addScaledVector(f.v, dt); }
      if (f.spin) { f.mesh.rotation.x += f.spin * dt; f.mesh.rotation.z += f.spin * 0.6 * dt; }
      if ((f.life -= dt) <= 0) { f.parent.remove(f.mesh); m.effects.splice(i, 1); }
    }

    // โต้ตอบแบบกดค้าง
    const act = m.over ? null : interaction();
    if (act && (input.interact || keys.KeyE)) {
      if (m.holding !== act.key) { m.holding = act.key; m.hold = 0; }
      m.hold += dt;
      if (m.hold >= act.need) { act.done(); m.holding = null; m.hold = 0; }
    } else { m.holding = null; m.hold = 0; }
    $('prompt').textContent = act ? (isTouch ? 'กดค้าง "ใช้" เพื่อ' : '[E] ') + act.text : m.reloading > 0 ? 'กำลังบรรจุกระสุน…' : '';
    $('progress').style.display = m.hold > 0 ? 'block' : 'none';
    if (act) $('progress').firstChild.style.width = Math.min(100, m.hold / act.need * 100) + '%';

    if (!m.over) objectives(dt);

    // กล้องและปืนในมือ
    const e = eye();
    camera.position.set(e.x, e.y, e.z);
    camera.rotation.set(p.pitch, p.yaw, 0);
    const zoom = p.aim ? (s.w.scope ? 20 : 52) : 75;
    viewCam.fov = p.aim && !s.w.scope ? 42 : 52;
    viewCam.updateProjectionMatrix();
    if (Math.abs(camera.fov - zoom) > 0.3) { camera.fov += (zoom - camera.fov) * Math.min(1, dt * 14); camera.updateProjectionMatrix(); }
    m.kick = Math.max(0, m.kick - dt * 7);
    m.flashLight.intensity = Math.max(0, m.flashLight.intensity - dt * 30);
    poseViewModel(dt, len > 0.1 && !m.vair, sprint);
    const u = m.vm.userData;
    m.muzzleT -= dt;
    u.flash.visible = m.muzzleT > 0;
    m.flashLight.position.set(e.x - Math.sin(p.yaw) * 0.8, e.y - 0.1, e.z - Math.cos(p.yaw) * 0.8);
    hud();
  }

  function poseViewModel(dt, moving, sprint) {
    const p = m.player, s = m.slots[m.cur], w = s.w, v = m.vm, u = v.userData;
    v.visible = !(p.aim && w.scope);
    m.adsK = p.aim ? Math.min(1, (m.adsK || 0) + dt * 8) : Math.max(0, (m.adsK || 0) - dt * 8);
    const a = m.adsK, hip = 1 - a;
    m.swayX *= Math.exp(-dt * 9);
    m.swayY *= Math.exp(-dt * 9);
    const step = m.time * (sprint ? 13 : 9);
    const bx = moving ? Math.cos(step / 2) * 0.012 * (0.2 + hip) : 0;
    const by = moving ? Math.abs(Math.sin(step / 2)) * 0.012 * (0.2 + hip) : Math.sin(m.time * 1.8) * 0.0025 * hip;
    // ท่าบรรจุกระสุน: เอียงปืน ดึงแม็กกาซีนออกแล้วเสียบใหม่
    let tilt = 0;
    u.mag.position.y = 0;
    if (m.reloading > 0) {
      const t = 1 - m.reloading / w.reload;
      tilt = Math.min(1, t * 6, (1 - t) * 6);
      if (t > 0.18 && t < 0.72) u.mag.position.y = -0.26 * Math.sin((t - 0.18) / 0.54 * Math.PI);
    }
    const x = 0.17 * hip, y = -0.185 * hip - u.sightY * a, z = -(w.slot === 1 ? 0.54 : 0.45) * hip - (w.slot === 2 ? 0.46 : 0.36) * a;
    v.position.set(x + bx + m.swayX * hip, y - by + m.swayY - tilt * 0.06 + (w.melee || w.nade ? -0.02 : 0), z);
    v.rotation.set(tilt * 0.35, 0.05 * hip + m.swayX * 0.8, tilt * 0.6);
    if (w.melee) {
      v.position.z -= Math.sin(m.kick * Math.PI) * 0.18;
      v.position.x -= Math.sin(m.kick * Math.PI) * 0.12;
      v.rotation.x += 0.35 - m.kick * 1.1;
      v.rotation.y += m.kick * 0.8;
    } else {
      v.position.z += m.kick * (w.recoil || 0.01) * 3;
      v.position.y += m.kick * (w.recoil || 0.01) * 0.3 * hip;
      v.rotation.x += m.kick * (w.recoil || 0.01) * 4 * (1 - a * 0.7);
    }
    if (sprint && !m.kick) { v.rotation.y += 0.45; v.rotation.x -= 0.15; }
  }

  function loop(now) {
    if (!m) return;
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!m.paused) update(dt);
    if (!m) return;
    render();
    raf = requestAnimationFrame(loop);
  }

  // ---------- HUD ----------
  function hud() {
    const p = m.player, s = m.slots[m.cur];
    $('hpbar').style.width = p.hp + '%';
    $('hptext').textContent = 'พลังชีวิต ' + Math.ceil(p.hp);
    $('arbar').style.width = Math.min(100, p.armor) + '%';
    $('artext').textContent = 'เกราะ ' + Math.ceil(p.armor);
    $('itemsline').textContent = '✚ ' + m.medkits + '  💣 ' + m.nades;
    $('weaponname').textContent = s.w.name;
    $('ammocount').textContent = s.w.mag ? s.mag + ' / ' + s.reserve : s.w.nade ? '× ' + m.nades : '—';
    m.hurtFx = Math.max(0, m.hurtFx - 0.03);
    m.flashFx = Math.max(0, m.flashFx - 0.008);
    $('vignette').style.opacity = Math.max(m.hurtFx, p.hp < 30 ? 0.5 : 0);
    $('flashfx').style.opacity = m.flashFx;
    $('scope').style.display = p.aim && s.w.scope ? 'block' : 'none';
    const cross = $('crosshair');
    cross.style.display = (p.aim && s.w.scope) ? 'none' : 'block';
    cross.style.setProperty('--gap', (4 + (s.w.spread || 0.01) * 180 * (p.aim ? 0.4 : 1) + m.kick * 8) + 'px');
    minimap();
  }
  function minimap() {
    const c = $('minimap').getContext('2d'), p = m.player, s = 6;
    c.clearRect(0, 0, 160, 160);
    c.save();
    c.translate(80, 80);
    c.rotate(p.yaw);
    c.translate(-p.x / CELL * s, -p.z / CELL * s);
    for (let z = 0; z < world.h; z++) for (let x = 0; x < world.w; x++) {
      const ch = world.rows[z][x];
      if (HEIGHT[ch]) { c.fillStyle = ch === 'c' ? '#887' : '#cdd3e0'; c.fillRect(x * s, z * s, s, s); }
    }
    const dot = (o, color, r = 2.6) => { c.fillStyle = color; c.beginPath(); c.arc(o.x / CELL * s, o.z / CELL * s, r, 0, 7); c.fill(); };
    m.objects.forEach(o => !o.done && dot(o, '#40ff90', 4));
    m.civilians.forEach(o => !o.saved && dot(o, '#40c0ff', 3.5));
    m.enemies.forEach(e => {
      if (e.hp <= 0 || e.state === 'cuffed') return;
      if (e.kind !== 'thug') dot(e, '#ffc020', 4);
      else if (e.state === 'surrender') dot(e, '#ffffff');
      else if (e.state === 'alert' || Math.hypot(e.x - p.x, e.z - p.z) < 12) dot(e, '#ff4050');
    });
    if (m.buddy) dot(m.buddy, '#4090ff', 3);
    c.restore();
    c.fillStyle = '#6dff9b';
    c.beginPath(); c.moveTo(80, 73); c.lineTo(85, 85); c.lineTo(75, 85); c.fill();
  }
  function hudSlots() {
    const el = $('slots');
    el.innerHTML = '';
    m.slots.forEach((s, i) => {
      const b = document.createElement('button');
      b.textContent = (i + 1) + ' ' + s.w.name;
      b.className = i === m.cur ? 'on' : '';
      b.addEventListener('pointerdown', ev => { ev.preventDefault(); equip(i); });
      el.appendChild(b);
    });
  }
  function feed(text) {
    const d = document.createElement('div');
    d.textContent = text;
    $('feed').appendChild(d);
    if ($('feed').children.length > 4) $('feed').firstChild.remove();
    setTimeout(() => d.remove(), 3500);
  }
  let annT, radT, hitT;
  function announce(text, sec = 1.3) {
    const a = $('announce');
    a.textContent = text;
    a.style.opacity = 1;
    clearTimeout(annT);
    annT = setTimeout(() => a.style.opacity = 0, sec * 1000);
  }
  function radio(text) {
    const r = $('radio');
    r.textContent = text;
    r.style.opacity = 1;
    Sound.radio();
    clearTimeout(radT);
    radT = setTimeout(() => r.style.opacity = 0, 5000);
  }
  function hitMark(head) {
    const h = $('hitmark');
    h.style.color = head ? '#ffd040' : '#fff';
    h.style.opacity = 1;
    head ? Sound.head() : Sound.hit();
    clearTimeout(hitT);
    hitT = setTimeout(() => h.style.opacity = 0, 120);
  }

  // ---------- การควบคุม ----------
  function lockPointer() {
    if (isTouch) return;
    try {
      const r = $('view').requestPointerLock();
      if (r && r.catch) r.catch(() => {});
    } catch (e) { /* ใช้การลากเมาส์แทน */ }
  }
  function look(dx, dy, k) {
    const zoom = camera.fov / 75;
    m.player.yaw -= dx * k * settings.sens * zoom;
    m.player.pitch = Math.max(-1.45, Math.min(1.45, m.player.pitch - dy * k * settings.sens * zoom));
    m.swayX = Math.max(-0.03, Math.min(0.03, m.swayX - dx * 0.00012));
    m.swayY = Math.max(-0.03, Math.min(0.03, m.swayY + dy * 0.00012));
  }
  function action(name) {
    if (!m || m.over || m.paused) return;
    const p = m.player;
    if (name === 'reload') reload();
    if (name === 'jump') jump();
    if (name === 'crouch') p.crouch = !p.crouch;
    if (name === 'aim') { const w = m.slots[m.cur].w; if (w.mag && m.reloading <= 0) p.aim = !p.aim; }
    if (name === 'shout') shout();
    if (name === 'medkit') medkit();
  }
  function pause(on) {
    if (!m || m.over || m.paused === on) return;
    m.paused = on;
    input.fire = input.interact = false;
    Object.keys(keys).forEach(k => keys[k] = false);
    if (on) { if (document.pointerLockElement) document.exitPointerLock(); hooks.onPause(); }
  }
  function resume() { if (!m) return; m.paused = false; lockPointer(); }
  function abort() { if (!m) return; const inc = m.inc, medkits = m.medkits, nades = m.nades; stop(); hooks.onEnd({ win: false, aborted: true, reason: 'ถอนกำลังออกจากพื้นที่', incident: inc, stats: { kills: 0, heads: 0, arrests: 0, saved: 0, damage: 0, excess: 0, civHit: 0 }, time: 0, medkits, nades }); }

  function bindInput() {
    addEventListener('keydown', e => {
      if (!m) return;
      if (e.code === 'Escape' || e.code === 'KeyP') return pause(true);
      if (m.paused) return;
      keys[e.code] = true;
      if (e.code.startsWith('Digit')) { const i = +e.code.slice(5) - 1; if (i >= 0 && i < 4) equip(i); }
      if (e.repeat) return;
      const map = { KeyR: 'reload', Space: 'jump', KeyC: 'crouch', KeyQ: 'shout', KeyH: 'medkit' };
      if (map[e.code]) action(map[e.code]);
      if (e.code === 'KeyG') equip(3);
      if (e.code === 'Space') e.preventDefault();
    });
    addEventListener('keyup', e => keys[e.code] = false);
    const view = $('view');
    view.addEventListener('mousedown', e => {
      if (!m || m.paused || isTouch) return;
      if (!document.pointerLockElement) { lockPointer(); input.drag = true; }
      if (e.button === 0) input.fire = true;
      if (e.button === 2) action('aim');
    });
    addEventListener('mouseup', e => { if (e.button === 0 && !isTouch) input.fire = false; input.drag = false; });
    addEventListener('mousemove', e => { if (m && !m.paused && (document.pointerLockElement || input.drag)) look(e.movementX, e.movementY, 0.0023); });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('wheel', e => { if (m && !m.paused) equip((m.cur + (e.deltaY > 0 ? 1 : 3)) % 4); }, { passive: true });
    let wasLocked = false;
    document.addEventListener('pointerlockchange', () => {
      if (document.pointerLockElement) wasLocked = true;
      else if (wasLocked) { wasLocked = false; pause(true); }
    });
    document.addEventListener('visibilitychange', () => { if (document.hidden) pause(true); });
    $('pausebtn').addEventListener('click', () => pause(true));

    // สัมผัส: ลากบนจอเพื่อหันมอง
    const looks = new Map();
    const track = (el, onDown, onUp) => {
      el.addEventListener('pointerdown', e => {
        if (e.pointerType === 'mouse' && !isTouch) return;
        e.preventDefault();
        try { el.setPointerCapture(e.pointerId); } catch (err) { /* ไม่รองรับ */ }
        looks.set(e.pointerId, { x: e.clientX, y: e.clientY });
        if (onDown) onDown();
      });
      el.addEventListener('pointermove', e => {
        const l = looks.get(e.pointerId);
        if (!l || !m || m.paused) return;
        look(e.clientX - l.x, e.clientY - l.y, 0.0055);
        l.x = e.clientX; l.y = e.clientY;
      });
      const end = e => { if (looks.delete(e.pointerId) && onUp) onUp(); };
      el.addEventListener('pointerup', end);
      el.addEventListener('pointercancel', end);
    };
    track(view);
    document.querySelectorAll('#touch .tb').forEach(b => {
      const hold = b.dataset.hold, tap = b.dataset.tap;
      track(b, () => { if (hold) input[hold] = true; else action(tap); }, () => { if (hold) input[hold] = false; });
    });

    const stick = $('stick'), knob = stick.firstElementChild;
    let sid = null;
    const moveStick = e => {
      const r = stick.getBoundingClientRect();
      let x = (e.clientX - r.left - r.width / 2) / 50, y = (e.clientY - r.top - r.height / 2) / 50;
      const l = Math.hypot(x, y);
      input.sprint = l > 1.35;
      if (l > 1) { x /= l; y /= l; }
      input.mx = x; input.mz = y;
      knob.style.transform = `translate(${x * 40}px, ${y * 40}px)`;
    };
    stick.addEventListener('pointerdown', e => { e.preventDefault(); sid = e.pointerId; try { stick.setPointerCapture(sid); } catch (err) { /* ไม่รองรับ */ } moveStick(e); });
    stick.addEventListener('pointermove', e => { if (e.pointerId === sid) moveStick(e); });
    const endStick = e => { if (e.pointerId !== sid) return; sid = null; input.mx = input.mz = 0; input.sprint = false; knob.style.transform = ''; };
    stick.addEventListener('pointerup', endStick);
    stick.addEventListener('pointercancel', endStick);
  }

  return {
    init, start, resume, abort, pause, isTouch, show,
    // ใช้สำหรับทดสอบอัตโนมัติ
    debug: { get mission() { return m; }, get world() { return world; }, update: dt => update(dt), render, fire, surrender, arrest, free, collect, damageEnemy, equip, shout, action },
  };
})();
