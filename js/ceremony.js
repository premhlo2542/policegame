'use strict';
// ฉากพิธีประดับเครื่องหมายยศ เส้นเวลาคำนวณจากวินาทีที่ t จึงกดข้ามหรือเลื่อนเวลาได้
const Ceremony = (() => {
  const STAGE = 0.4, END = 13;
  let live = null;

  const ease = k => { k = Math.max(0, Math.min(1, k)); return k * k * (3 - 2 * k); };
  const lerp3 = (a, b, k) => [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * k);

  // ตัวละครห่อด้วยกลุ่มอีกชั้น เพราะท่าทางของโมเดลกำหนดความสูงของตัวเอง
  function person(scene, career, opts, x, y, z, heading) {
    const army = career === 'army';
    const model = makeHuman({
      shirt: CAREERS[career].color, pants: army ? 0x3f4a2a : 0x2a2620, head: army ? 'beret' : 'cap',
      camo: false, insignia: true, ...opts,
    });
    const root = new THREE.Group();
    root.position.set(x, y, z);
    model.group.rotation.y = heading;
    root.add(model.group);
    scene.add(root);
    model.pose('stand');
    let current = 'stand';
    return { root, model, set(name) { if (name !== current) { current = name; model.pose(name); } } };
  }

  // แผ่นเครื่องหมายบนบ่า
  function epaulettes(human, stars, stripes) {
    const k = new Kit(), gold = mat(0xe4bd4a, 0.25, 0.95), base = mat(0x3a1620, 0.6, 0.2);
    for (const x of [-0.19, 0.19]) {
      k.box(base, 0.14, 0.02, 0.09, x, 1.515, 0, 0, 0, x > 0 ? -0.12 : 0.12);
      for (let i = 0; i < stars; i++) {
        const px = x - 0.045 + (stars > 1 ? i * 0.09 / (stars - 1) : 0.045);
        if (stripes) k.box(gold, 0.008, 0.008, 0.07, px, 1.53, 0);
        else k.ball(gold, 0.014, px, 1.533, 0);
      }
    }
    const g = k.build(new THREE.Group());
    human.model.group.add(g);
    return g;
  }

  function banner(title, sub) {
    return canvasTex(1024, 384, g => {
      g.fillStyle = '#5c101c'; g.fillRect(0, 0, 1024, 384);
      g.strokeStyle = '#e4bd4a'; g.lineWidth = 14; g.strokeRect(20, 20, 984, 344);
      g.fillStyle = '#f7d774'; g.textAlign = 'center';
      g.font = 'bold 78px "Leelawadee UI", Tahoma, sans-serif'; g.fillText(title, 512, 160);
      g.fillStyle = '#fff'; g.font = '50px "Leelawadee UI", Tahoma, sans-serif'; g.fillText(sub, 512, 270);
    }, false);
  }

  function buildScene(career, rankIndex, rankName) {
    const scene = new THREE.Scene();
    skyDome(scene, { sky: ['#4a86cc', '#f6dcae'], deco: 'market' });
    scene.fog = new THREE.Fog(0xf6dcae, 30, 90);
    scene.add(new THREE.HemisphereLight(0xdcebff, 0x6b5a45, 0.65));
    const sun = new THREE.DirectionalLight(0xfff0d6, 1.1);
    sun.position.set(6, 12, 9);
    sun.castShadow = true;
    const c = sun.shadow.camera;
    c.left = c.bottom = -14; c.right = c.top = 14;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.normalBias = 0.03;
    scene.add(sun);

    const floor = new Kit();
    floor.add(new THREE.PlaneGeometry(60, 60), surface('paving', '#9a938a'), 0, 0, 0, -Math.PI / 2);
    floor.build(scene, { uvScale: 0.25, receive: true });

    const k = new Kit();
    const wood = surface('planks', '#8a5a34', 0.6), red = mat(0x8c1626, 0.9), gold = mat(0xd9b24a, 0.3, 0.9), steel = mat(0xc9ced6, 0.25, 0.95);
    k.box(wood, 6.4, STAGE, 3.6, 0, STAGE / 2, -0.2);
    k.box(red, 1.5, 0.012, 3.6, 0, STAGE + 0.006, -0.2);
    k.box(red, 1.5, 0.012, 5, 0, 0.008, 4.1);
    k.box(gold, 6.45, 0.05, 0.05, 0, STAGE - 0.02, 1.62);
    for (const x of [-3, 3]) {
      k.box(wood, 0.16, 3.4, 0.16, x, 1.7, -1.9);
      k.ball(gold, 0.13, x, 3.5, -1.9);
    }
    // โต๊ะวางพานเครื่องหมาย
    k.box(red, 0.75, 0.8, 0.5, 1.9, STAGE + 0.4, -0.1);
    k.add(new THREE.CylinderGeometry(0.2, 0.12, 0.09, 20), gold, 1.9, STAGE + 0.85, -0.1);
    // เสาธง
    for (const x of [-5.5, 5.5]) {
      k.add(new THREE.CylinderGeometry(0.04, 0.06, 6, 10), steel, x, 3, -1);
      k.ball(gold, 0.09, x, 6.05, -1);
    }
    for (let x = -12; x <= 12; x += 2.4) {
      k.add(new THREE.CylinderGeometry(0.12, 0.18, 1.6, 8), mat(0x5a4430, 1), x, 0.8, -6);
      for (let i = 0; i < 3; i++) k.add(new THREE.IcosahedronGeometry(0.8, 0), mat([0x36591f, 0x497030, 0x2c4a1c][i], 0.95), x + (i - 1) * 0.5, 2 + (i % 2) * 0.5, -6 + i * 0.2);
    }
    k.build(scene, { cast: true, receive: true });

    const board = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 2.175), new THREE.MeshBasicMaterial({ map: banner('พิธีประดับเครื่องหมายยศ', rankName) }));
    board.position.set(0, 2.45, -1.88);
    scene.add(board);

    const stripes = canvasTex(96, 64, g => {
      [['#a51931', 0, 11], ['#f4f5f8', 11, 10], ['#2d2a4a', 21, 22], ['#f4f5f8', 43, 10], ['#a51931', 53, 11]].forEach(([col, y, h]) => { g.fillStyle = col; g.fillRect(0, y, 96, h); });
    }, false);
    const flags = [-5.5, 5.5].map(x => {
      const geo = new THREE.PlaneGeometry(1.5, 1, 14, 1);
      geo.translate(0.75, 0, 0);
      const flag = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: stripes, side: THREE.DoubleSide }));
      flag.position.set(x, 5.4, -1);
      scene.add(flag);
      return flag;
    });

    const me = person(scene, career, { vest: null }, 0, STAGE, -0.1, 0);
    const chief = person(scene, career, { head: 'beret', scale: 1.04, skin: 0xb57b50 }, 2.4, STAGE, 0.75, -Math.PI / 2);
    epaulettes(chief, 4);
    const [kind, count] = CAREERS[career].badges[rankIndex];
    const board1 = epaulettes(me, Math.min(4, count), kind === 'v');
    board1.visible = false;
    const troops = [];
    for (let row = 0; row < 2; row++) for (const x of [-4.4, -3.2, -2, 2, 3.2, 4.4]) {
      troops.push(person(scene, career, { head: career === 'army' ? 'helmet' : 'cap', skin: pick([0xc98f62, 0xb57b50, 0xdca77a]) }, x, 0, 3.6 + row * 1.5, Math.PI));
    }

    // กระดาษสีโปรย
    const colors = [0xe4bd4a, 0xc8374a, 0x3f7bd0, 0xf4f5f8, 0x3fae6a].map(col => new THREE.MeshBasicMaterial({ color: col, side: THREE.DoubleSide }));
    const paper = new THREE.PlaneGeometry(0.05, 0.09);
    const confetti = Array.from({ length: 180 }, (_, i) => {
      const p = new THREE.Mesh(paper, colors[i % colors.length]);
      p.visible = false;
      p.userData = { x: rand(-3.5, 3.5), z: rand(-1.4, 2.4), y: rand(3.4, 6), fall: rand(0.6, 1.3), spin: rand(2, 7), phase: rand(0, 6) };
      scene.add(p);
      return p;
    });
    return { scene, me, chief, troops, flags, confetti, board1 };
  }

  function play({ career, from, to, onDone }) {
    stop();
    const c = CAREERS[career], [abbr, full] = c.ranks[to];
    const s = buildScene(career, to, full);
    const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 220);

    const el = document.getElementById('ceremony');
    el.innerHTML = `<div class="bar-top"></div><div class="bar-bottom"></div>
      <div id="cer-badge"><div class="old">${UI.insignia(career, from)}</div><b>➜</b><div class="new">${UI.insignia(career, to)}</div><h2>${full}</h2><span>${abbr}</span></div>
      <p id="cer-caption"></p><button id="cer-next">ข้าม ⏭</button>`;
    el.classList.remove('hidden');
    document.getElementById('menu').classList.add('hidden');
    const caption = el.querySelector('#cer-caption'), badge = el.querySelector('#cer-badge'), button = el.querySelector('#cer-next');

    let t = 0;
    const cue = {};
    const once = (name, at, fn) => { if (t >= at && !cue[name]) { cue[name] = true; fn(); } };

    function frame(dt) {
      t += dt;
      once('march', 0, () => Sound.drum());
      once('pin', 6.4, () => Sound.pick());
      once('fanfare', 7.1, () => Sound.fanfare());
      once('salute', 9.2, () => Sound.cuff());

      // ผู้บังคับบัญชาเดินเข้ามาประดับยศ แล้วถอยออก
      const come = ease((t - 2) / 2.8), back = ease((t - 8.2) / 1.4);
      const cx = 2.4 * (1 - come) + 1.15 * back, cz = 0.75 - 0.1 * come;
      s.chief.root.position.set(cx, STAGE, cz);
      const moving = (t > 2 && t < 4.8) || (t > 8.2 && t < 9.6);
      // หันหาผู้เล่นเมื่อมาถึง
      const face = ease((t - 4.4) / 0.6);
      s.chief.model.group.rotation.y = -Math.PI / 2 - Math.PI / 2 * face;
      if (moving) { s.chief.set('stand'); s.chief.model.walk(t * 7, 0.6); s.chief.walking = true; }
      else {
        if (s.chief.walking) { s.chief.model.walk(0, 0); s.chief.walking = false; }
        s.chief.set(t > 5.2 && t < 7.6 ? 'present' : t > 9.8 ? 'salute' : 'stand');
      }
      s.board1.visible = t > 6.4;
      s.me.set(t > 9.2 ? 'salute' : 'stand');
      s.troops.forEach((p, i) => p.set(t > 9.35 + (i % 6) * 0.03 ? 'salute' : 'stand'));

      // กล้อง: ภาพกว้าง -> ใกล้ตอนประดับ -> ครึ่งตัว -> ถอยรับความเคารพ
      let pos, look;
      if (t < 4.5) { const k = ease(t / 4.5); pos = lerp3([-6.5, 3.6, 11], [0.6, 2.2, 6.6], k); look = lerp3([0, 1.4, 1], [0, 1.6, 0], k); }
      else if (t < 7.8) { const k = ease((t - 4.5) / 1.2); pos = lerp3([0.6, 2.2, 6.6], [-2.1, 2.15, 1.55], k); look = lerp3([0, 1.6, 0], [0, 1.8, 0.2], k); }
      else if (t < 9) { const k = ease((t - 7.8) / 1.2); pos = lerp3([-2.1, 2.15, 1.55], [0.25, 2.1, 2.5], k); look = lerp3([0, 1.8, 0.2], [0, 1.85, 0], k); }
      else { const k = ease((t - 9.6) / 3.2); pos = lerp3([0.25, 2.1, 2.5], [1.8, 3.4, 9.5], k); look = lerp3([0, 1.85, 0], [0, 1.5, 0.5], k); }
      camera.position.set(...pos);
      camera.lookAt(...look);
      const fov = innerWidth < innerHeight ? 70 : 45;
      if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); }

      // ธงโบก
      for (const flag of s.flags) {
        const a = flag.geometry.attributes.position;
        for (let i = 0; i < a.count; i++) a.setZ(i, Math.sin(a.getX(i) * 4 - t * 5) * 0.09 * a.getX(i));
        a.needsUpdate = true;
      }
      for (const p of s.confetti) {
        const u = p.userData, age = t - 7.1;
        p.visible = age > 0;
        if (!p.visible) continue;
        const y = u.y - age * u.fall;
        p.position.set(u.x + Math.sin(age * 2 + u.phase) * 0.2, Math.max(0.42, y), u.z);
        if (y > 0.42) p.rotation.set(age * u.spin, u.phase, age * u.spin * 0.5);
        else p.rotation.set(-Math.PI / 2, 0, u.phase);
      }

      badge.classList.toggle('show', t > 7.1);
      caption.textContent = t < 4.5 ? `ด้วยผลงานอันเป็นที่ประจักษ์ จึงมีคำสั่งเลื่อนยศ จาก ${c.ranks[from][1]}`
        : t < 7.1 ? 'ผู้บังคับบัญชาประดับเครื่องหมายยศ'
          : t < 9.2 ? `ขอแสดงความยินดี ${full}` : 'แถว ทำความเคารพ!';
      if (t > END) button.textContent = 'รับคำสั่ง ✔';
    }

    const halt = Game.show(s.scene, camera, frame);
    const api = {
      seek(time) { t = time; frame(0); },
      close() {
        halt();
        el.classList.add('hidden');
        el.innerHTML = '';
        document.getElementById('menu').classList.remove('hidden');
        live = null;
      },
    };
    button.addEventListener('click', () => { api.close(); if (onDone) onDone(); });
    live = api;
    return api;
  }

  function stop() { if (live) live.close(); }

  return { play, get active() { return !!live; }, get current() { return live; } };
})();
