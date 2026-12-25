'use strict';
// ภาพฉาก: พื้นผิว แสง เงา อาคาร และของประกอบฉาก
const THEMES = {
  market:    { wall: ['plaster', '#c9a27e'], tall: ['plaster', '#b9876a'], floor: ['paving', '#8d857a'], low: 'crate', big: 'container', deco: 'market', sky: ['#4f8fd0', '#cfe6f2'], sun: 1.0 },
  bank:      { wall: ['marble', '#cfc8ba'], tall: ['ashlar', '#8a8f9e'], floor: ['tile', '#b9b4a8'], low: 'counter', big: 'cabinet', deco: 'office', sky: ['#070b1c', '#2c3a63'], sun: 0.55, lamps: true },
  warehouse: { wall: ['corrugated', '#5f7c88'], tall: ['corrugated', '#5f7c88'], floor: ['concrete', '#77797a'], low: 'crate', big: 'container', deco: 'industrial', sky: ['#5d5a86', '#f0a86a'], sun: 0.95 },
  village:   { wall: ['planks', '#8f6038'], tall: ['planks', '#8f6038'], floor: ['dirt', '#8a7352'], low: 'crate', big: 'container', deco: 'village', sky: ['#5c9bd6', '#e4f0f0'], sun: 1.05 },
  jungle:    { wall: ['rock', '#5d6047'], tall: ['rock', '#5d6047'], floor: ['grass', '#56683a'], low: 'sandbag', big: 'crate', deco: 'jungle', sky: ['#5f8f9a', '#c3d6c2'], sun: 0.9 },
  tower:     { wall: ['concrete', '#8b8b93'], tall: ['ashlar', '#6f7080'], floor: ['tile', '#62636b'], low: 'counter', big: 'cabinet', deco: 'office', sky: ['#05070f', '#222a48'], sun: 0.55, lamps: true },
};

const texCache = {};
// คืนวัสดุที่มีลายสีและลายนูน
function surface(kind, color, rough = 0.9, metal = 0) {
  const key = kind + color;
  if (texCache[key]) return texCache[key];
  const S = 256;
  const bump = document.createElement('canvas');
  bump.width = bump.height = S;
  const h = bump.getContext('2d');
  h.fillStyle = '#808080';
  h.fillRect(0, 0, S, S);
  const map = canvasTex(S, S, g => {
    g.fillStyle = color;
    g.fillRect(0, 0, S, S);
    const speck = (n, size, a) => {
      for (let i = 0; i < n; i++) {
        const x = Math.random() * S, y = Math.random() * S, r = 1 + Math.random() * size, light = Math.random() < 0.5;
        g.fillStyle = light ? `rgba(255,255,255,${a * 0.7})` : `rgba(0,0,0,${a})`;
        g.fillRect(x, y, r, r);
        h.fillStyle = light ? 'rgba(255,255,255,.18)' : 'rgba(0,0,0,.18)';
        h.fillRect(x, y, r, r);
      }
    };
    const stain = (n, a) => {
      for (let i = 0; i < n; i++) {
        const x = Math.random() * S, y = Math.random() * S, r = 15 + Math.random() * 45;
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, `rgba(30,20,10,${a})`);
        gr.addColorStop(1, 'rgba(30,20,10,0)');
        g.fillStyle = gr;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      }
    };
    const groove = (x, y, w, t) => {
      g.fillStyle = 'rgba(0,0,0,.38)'; g.fillRect(x, y, w, t);
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y + t, w, 1);
      h.fillStyle = '#222'; h.fillRect(x, y, w, t);
    };
    const blocks = (bw, bh, offset, t) => {
      for (let y = 0, row = 0; y < S; y += bh, row++) {
        groove(0, y, S, t);
        for (let x = offset && row % 2 ? bw / 2 : 0; x < S; x += bw) {
          groove(x, y, t, bh);
          g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},${Math.random() * 0.09})`;
          g.fillRect(x + t, y + t, bw - t, bh - t);
        }
      }
    };
    if (kind === 'plaster') {
      speck(2600, 2, 0.1); stain(9, 0.22);
      g.strokeStyle = 'rgba(40,25,15,.4)';
      for (let i = 0; i < 4; i++) {
        let x = Math.random() * S, y = Math.random() * S;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 7; k++) g.lineTo(x += Math.random() * 18 - 7, y += Math.random() * 16);
        g.stroke();
      }
    } else if (kind === 'marble') {
      blocks(128, 128, false, 2); speck(1200, 2, 0.06);
      for (let i = 0; i < 24; i++) {
        let x = Math.random() * S, y = Math.random() * S;
        g.strokeStyle = `rgba(90,80,75,${Math.random() * 0.3})`;
        g.beginPath(); g.moveTo(x, y);
        for (let k = 0; k < 6; k++) g.lineTo(x += Math.random() * 30 - 8, y += Math.random() * 24 - 6);
        g.stroke();
      }
    } else if (kind === 'ashlar') { blocks(128, 64, true, 4); speck(2200, 3, 0.12); stain(6, 0.2); }
    else if (kind === 'brick') { blocks(64, 32, true, 4); speck(2000, 2, 0.13); }
    else if (kind === 'paving') { blocks(64, 64, true, 3); speck(3000, 3, 0.16); stain(8, 0.22); }
    else if (kind === 'tile') { blocks(128, 128, false, 3); speck(1500, 2, 0.08); stain(5, 0.12); }
    else if (kind === 'concrete') { blocks(256, 128, false, 3); speck(3500, 3, 0.13); stain(12, 0.2); }
    else if (kind === 'corrugated') {
      for (let x = 0; x < S; x += 32) {
        const gr = g.createLinearGradient(x, 0, x + 32, 0);
        gr.addColorStop(0, 'rgba(0,0,0,.34)'); gr.addColorStop(0.45, 'rgba(255,255,255,.2)'); gr.addColorStop(1, 'rgba(0,0,0,.34)');
        g.fillStyle = gr; g.fillRect(x, 0, 32, S);
        const hg = h.createLinearGradient(x, 0, x + 32, 0);
        hg.addColorStop(0, '#222'); hg.addColorStop(0.5, '#ddd'); hg.addColorStop(1, '#222');
        h.fillStyle = hg; h.fillRect(x, 0, 32, S);
      }
      speck(900, 2, 0.14);
      for (let i = 0; i < 40; i++) {
        g.fillStyle = `rgba(120,55,20,${Math.random() * 0.35})`;
        g.fillRect(Math.random() * S, Math.random() * S, 2 + Math.random() * 6, 6 + Math.random() * 46);
      }
    } else if (kind === 'planks') {
      for (let x = 0; x < S; x += 36) {
        g.fillStyle = `rgba(0,0,0,${Math.random() * 0.22})`; g.fillRect(x, 0, 36, S);
        groove(x, 0, 3, S);
        g.strokeStyle = 'rgba(50,25,8,.35)';
        for (let i = 0; i < 6; i++) {
          const gx = x + 5 + Math.random() * 26;
          g.beginPath(); g.moveTo(gx, 0); g.bezierCurveTo(gx + 6, 80, gx - 6, 170, gx, S); g.stroke();
        }
        g.fillStyle = '#2a2a2a'; g.fillRect(x + 8, 20, 4, 4); g.fillRect(x + 24, 210, 4, 4);
      }
      speck(900, 2, 0.1);
    } else if (kind === 'rock') {
      for (let i = 0; i < 130; i++) {
        const x = Math.random() * S, y = Math.random() * S, r = 8 + Math.random() * 26;
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '210,200,160'},${0.08 + Math.random() * 0.14})`;
        g.beginPath(); g.ellipse(x, y, r, r * 0.65, Math.random() * 3, 0, 7); g.fill();
        h.fillStyle = `rgba(${Math.random() < 0.5 ? '0,0,0' : '255,255,255'},.3)`;
        h.beginPath(); h.ellipse(x, y, r, r * 0.65, Math.random() * 3, 0, 7); h.fill();
      }
      speck(2500, 3, 0.18);
    } else if (kind === 'dirt') { stain(30, 0.22); speck(5000, 3, 0.2); }
    else if (kind === 'grass') {
      stain(18, 0.3);
      for (let i = 0; i < 2600; i++) {
        const x = Math.random() * S, y = Math.random() * S;
        g.strokeStyle = ['#3f5a24', '#72884a', '#8a8450', '#2f421c'][i % 4];
        g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.random() * 6 - 3, y - 3 - Math.random() * 7); g.stroke();
      }
      speck(1200, 2, 0.15);
    }
  });
  const bumpMap = new THREE.CanvasTexture(bump);
  bumpMap.wrapS = bumpMap.wrapT = THREE.RepeatWrapping;
  return texCache[key] = new THREE.MeshStandardMaterial({ map, bumpMap, bumpScale: 0.035, roughness: rough, metalness: metal });
}

function crateMat() {
  if (texCache.crate) return texCache.crate;
  const map = canvasTex(256, 256, g => {
    g.fillStyle = '#9c7442'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 42) {
      g.fillStyle = `rgba(60,30,0,${Math.random() * 0.3})`; g.fillRect(0, y, 256, 42);
      g.fillStyle = 'rgba(30,15,0,.6)'; g.fillRect(0, y, 256, 3);
    }
    g.strokeStyle = '#6e4d26'; g.lineWidth = 26; g.strokeRect(13, 13, 230, 230);
    g.beginPath(); g.moveTo(24, 24); g.lineTo(232, 232); g.stroke();
    g.fillStyle = '#2b2118';
    for (const x of [16, 236]) for (const y of [16, 128, 236]) g.fillRect(x, y, 6, 6);
  });
  return texCache.crate = new THREE.MeshStandardMaterial({ map, roughness: 0.8 });
}

function skyDome(scene, theme) {
  const map = canvasTex(1024, 512, g => {
    g.scale(2, 2);
    const gr = g.createLinearGradient(0, 0, 0, 140);
    gr.addColorStop(0, theme.sky[0]); gr.addColorStop(1, theme.sky[1]);
    g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    const night = theme.lamps;
    for (let i = 0; i < (night ? 220 : 60); i++) {
      const x = Math.random() * 512, y = Math.random() * 100;
      g.fillStyle = night ? `rgba(255,255,255,${Math.random()})` : 'rgba(255,255,255,.14)';
      if (night) g.fillRect(x, y, 0.6, 0.6);
      else { g.beginPath(); g.ellipse(x, y + 20, 14 + Math.random() * 30, 4 + Math.random() * 7, 0, 0, 7); g.fill(); }
    }
    // เงาเมืองหรือภูเขาที่ขอบฟ้า
    const hills = theme.deco === 'jungle' || theme.deco === 'village';
    let x = 0;
    while (x < 512) {
      const w = hills ? 40 + Math.random() * 60 : 8 + Math.random() * 20;
      const top = 128 - 6 - Math.random() * (hills ? 22 : 30);
      g.fillStyle = night ? '#0b0e1c' : hills ? 'rgba(55,90,70,.85)' : 'rgba(80,90,115,.75)';
      if (hills) { g.beginPath(); g.ellipse(x + w / 2, 136, w * 0.8, 136 - top, 0, 0, 7); g.fill(); }
      else {
        g.fillRect(x, top, w, 256 - top);
        g.fillStyle = night ? '#ffd27a' : 'rgba(255,255,255,.25)';
        for (let wy = top + 3; wy < 126; wy += 5) for (let wx = x + 2; wx < x + w - 2; wx += 5) if (Math.random() < 0.28) g.fillRect(wx, wy, 2, 2);
      }
      x += w;
    }
  }, false);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(90, 24, 16), new THREE.MeshBasicMaterial({ map, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);
  return sky;
}

function buildScenery(scene, world, key) {
  const th = THEMES[key] || THEMES.market;
  const W = world.w * CELL, H = world.h * CELL;
  scene.fog = new THREE.Fog(th.sky[1], 30, 85);
  const sky = skyDome(scene, th);
  sky.position.set(W / 2, 0, H / 2);

  scene.add(new THREE.HemisphereLight(th.lamps ? 0xaab4dd : 0xdcebff, 0x6b5a45, th.lamps ? 0.75 : 0.62));
  const sun = new THREE.DirectionalLight(th.lamps ? 0xbcc8ff : 0xfff0d6, th.sun);
  sun.position.set(W / 2 - 18, 34, H / 2 - 24);
  sun.target.position.set(W / 2, 0, H / 2);
  sun.castShadow = true;
  const c = sun.shadow.camera;
  c.left = c.bottom = -34; c.right = c.top = 34; c.near = 1; c.far = 90;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const floorMat = surface(th.floor[0], th.floor[1], th.floor[0] === 'tile' ? 0.45 : 0.95);
  const floor = new Kit();
  floor.add(new THREE.PlaneGeometry(W, H), floorMat, W / 2, 0, H / 2, -Math.PI / 2);
  floor.build(scene, { uvScale: 0.25, receive: true });

  const walls = new Kit(), detail = new Kit(), crates = new Kit(), glow = new Kit();
  const wallMat = surface(th.wall[0], th.wall[1], th.wall[0] === 'marble' ? 0.4 : 0.85, th.wall[0] === 'corrugated' ? 0.45 : 0);
  const tallMat = surface(th.tall[0], th.tall[1], 0.85, th.tall[0] === 'corrugated' ? 0.45 : 0);
  const trim = mat(0x4b4640, 0.8), frame = mat(0x2e3138, 0.5, 0.6), glass = mat(th.lamps ? 0x1a2a4a : 0x35556e, 0.08, 0.85);
  const lit = new THREE.MeshBasicMaterial({ color: 0xffe2a8 });
  const at = (x, z) => (world.rows[z] && world.rows[z][x]) || 'B';
  let seed = 7;
  const r = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

  for (let z = 0; z < world.h; z++) for (let x = 0; x < world.w; x++) {
    const ch = at(x, z), p = world.center(x, z);
    if (ch === '#' || ch === 'B') {
      const hh = HEIGHT[ch];
      walls.box(ch === 'B' ? tallMat : wallMat, CELL, hh, CELL, p.x, hh / 2, p.z);
      // ของประกอบบนหน้ากำแพงที่ติดทางเดิน
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = at(x + dx, z + dz);
        if (n === '#' || n === 'B') continue;
        const ry = Math.atan2(dx, dz), ux = Math.cos(ry), uz = -Math.sin(ry);
        // วางชิ้นส่วนบนหน้ากำแพง: s = ซ้ายขวา, y = สูง, o = ยื่นออก
        const put = (kit, m, w, h, d, s, y, o) => kit.box(m, w, h, d, p.x + dx * (1 + o) + ux * s, y, p.z + dz * (1 + o) + uz * s, 0, ry, 0);
        if (th.deco !== 'jungle') put(detail, trim, 2.02, 0.16, 0.08, 0, hh - 0.08, 0.03);
        if (th.deco !== 'jungle') put(detail, trim, 2.01, 0.24, 0.05, 0, 0.12, 0.015);
        const q = r();
        if (th.deco === 'jungle') {
          for (let i = 0; i < 3; i++) detail.add(new THREE.IcosahedronGeometry(0.2 + r() * 0.18, 0), mat([0x35561f, 0x4b6a2a, 0x29431a][i], 0.95), p.x + dx + ux * (r() * 1.8 - 0.9), r() < 0.5 ? 0.1 : hh - 0.1, p.z + dz + uz * (r() * 1.8 - 0.9), r(), r(), 0);
          continue;
        }
        if (q < 0.36 && th.deco !== 'industrial') {
          const wy = th.deco === 'village' ? 1.65 : 1.9;
          put(detail, frame, 1.1, 1.1, 0.07, 0, wy, 0.01);
          put(detail, glass, 0.96, 0.96, 0.04, 0, wy, 0.035);
          put(detail, frame, 0.05, 0.98, 0.03, 0, wy, 0.06);
          put(detail, frame, 0.98, 0.05, 0.03, 0, wy, 0.06);
          put(detail, trim, 1.24, 0.08, 0.16, 0, wy - 0.6, 0.06);
          if (th.deco === 'market') {
            const cloth = mat([0xb8392f, 0x2f7d5a, 0x2c5f9e, 0xd08a22][Math.floor(r() * 4)], 0.9);
            detail.box(cloth, 1.6, 0.05, 0.7, p.x + dx * 1.3, 2.72, p.z + dz * 1.3, 0.32, ry, 0);
            put(detail, cloth, 1.6, 0.16, 0.03, 0, 2.53, 0.64);
          }
          if (hh > 4) { put(detail, frame, 1.1, 1, 0.07, 0, 3.8, 0.01); put(glow, r() < 0.45 && th.lamps ? lit : glass, 0.96, 0.86, 0.04, 0, 3.8, 0.035); }
        } else if (q < 0.45) {
          put(detail, frame, 1.12, 2.3, 0.06, 0, 1.15, 0.01);
          put(detail, mat(th.deco === 'industrial' ? 0x6b7178 : 0x5b3a22, 0.6, 0.2), 0.98, 2.18, 0.05, 0, 1.1, 0.035);
          put(detail, mat(0xc9a84a, 0.25, 0.9), 0.05, 0.12, 0.05, 0.34, 1.1, 0.08);
        } else if (q < 0.55) {
          put(detail, mat(0xd6d8da, 0.5, 0.4), 0.8, 0.5, 0.22, 0, 2.6, 0.1);
          put(detail, frame, 0.6, 0.36, 0.02, 0, 2.6, 0.22);
          put(detail, frame, 0.04, 2.3, 0.04, 0.5, 1.2, 0.03);
        } else if (q < 0.62) {
          put(detail, mat(0xe8dfc4, 0.9), 0.5, 0.7, 0.02, 0.3, 1.5, 0.01);
          put(detail, mat(0x8d2a22, 0.9), 0.38, 0.12, 0.02, 0.3, 1.7, 0.02);
          for (let i = 0; i < 3; i++) put(detail, frame, 0.36, 0.03, 0.02, 0.3, 1.5 - i * 0.09, 0.02);
        } else if (q < 0.7 && (th.lamps || th.deco === 'industrial')) {
          put(detail, frame, 0.34, 0.12, 0.14, 0, 2.95, 0.06);
          put(glow, lit, 0.28, 0.05, 0.1, 0, 2.86, 0.07);
        }
      }
      if (th.deco === 'jungle' && r() < 0.3) {
        const tx = p.x + r() - 0.5, tz = p.z + r() - 0.5, top = hh + 1.4 + r() * 1.6;
        detail.add(new THREE.CylinderGeometry(0.12, 0.2, top - hh + 0.4, 7), mat(0x5a4430, 1), tx, (top + hh - 0.4) / 2, tz);
        for (let i = 0; i < 5; i++) detail.add(new THREE.IcosahedronGeometry(0.6 + r() * 0.55, 0), mat([0x36591f, 0x497030, 0x2c4a1c][i % 3], 0.95), tx + r() * 1.6 - 0.8, top + r() * 0.9 - 0.3, tz + r() * 1.6 - 0.8, r() * 3, r() * 3, 0);
      }
    } else if (ch === 'c') {
      if (th.low === 'sandbag') {
        const bag = mat(0x9a8a62, 1);
        detail.box(mat(0x6d6145, 1), 1.7, 0.55, 1.7, p.x, 0.28, p.z);
        for (let row = 0; row < 3; row++) for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) {
          if (i === 1 && j === 1 && row < 2) continue;
          detail.ball(bag, 0.33, p.x + (i - 1) * 0.63 + (row % 2) * 0.05, 0.13 + row * 0.25, p.z + (j - 1) * 0.63, 1.05, 0.45, 0.95);
        }
      } else if (th.low === 'counter') {
        walls.box(surface('marble', '#7d6a58', 0.35), 1.96, 0.66, 1.96, p.x, 0.33, p.z);
        detail.box(mat(0x20242c, 0.25, 0.5), 2, 0.09, 2, p.x, 0.705, p.z);
      } else crates.add(new THREE.BoxGeometry(1.9, 0.75, 1.9), crateMat(), p.x, 0.375, p.z);
    } else if (ch === 'C') {
      if (th.big === 'container') {
        const colors = ['#a14a34', '#2f6a86', '#4d7040', '#b08a2c'];
        walls.box(surface('corrugated', colors[(x + z * 3) % 4 >> 0], 0.55, 0.45), 1.92, 2.24, 1.92, p.x, 1.12, p.z);
        for (const sx of [-0.96, 0.96]) for (const sz of [-0.96, 0.96]) detail.box(frame, 0.08, 2.3, 0.08, p.x + sx, 1.15, p.z + sz);
        detail.box(frame, 1.98, 0.08, 1.98, p.x, 2.26, p.z);
      } else if (th.big === 'cabinet') {
        walls.box(mat(0x59606c, 0.45, 0.65), 1.9, 2.3, 1.9, p.x, 1.15, p.z);
        for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
          detail.box(frame, 1.7, 0.03, 0.02, p.x, 0.5 + i * 0.52, p.z + s * 0.96);
          detail.box(mat(0xc4c8ce, 0.25, 0.9), 0.3, 0.05, 0.04, p.x, 0.33 + i * 0.52, p.z + s * 0.97);
        }
      } else {
        crates.add(new THREE.BoxGeometry(1.9, 1.15, 1.9), crateMat(), p.x, 0.575, p.z);
        crates.add(new THREE.BoxGeometry(1.75, 1.14, 1.75), crateMat(), p.x, 1.72, p.z, 0, (r() - 0.5) * 0.14, 0);
      }
    } else if (ch === 'v' && at(x - 1, z) !== 'v') {
      let n = 1;
      while (at(x + n, z) === 'v') n++;
      car(detail, p.x + (n - 1), p.z, n * CELL - 0.15, [0x8c1f24, 0x1f4a7a, 0xd9d9d6, 0x2b2e33][(x + z) % 4]);
    } else if (ch === '.' && r() < 0.12) {
      // เศษขยะบนพื้น ไม่มีผลต่อการชน
      for (let i = 0; i < 6; i++) detail.box(mat([0xcfc8b4, 0x6a5a48, 0x3f4a55][i % 3], 1), 0.06 + r() * 0.14, 0.012, 0.05 + r() * 0.1, p.x + r() * 1.8 - 0.9, 0.008, p.z + r() * 1.8 - 0.9, 0, r() * 3, 0);
    }
  }
  walls.build(scene, { uvScale: 0.5, cast: true, receive: true });
  detail.build(scene, { cast: true, receive: true });
  crates.build(scene, { cast: true, receive: true });
  glow.build(scene);
}

// รถยนต์วางตามแนวแกน x
function car(kit, x, z, len, color) {
  const paint = mat(color, 0.25, 0.6), glass = mat(0x1b2b3a, 0.05, 0.9), tyre = mat(0x111214, 0.9), rim = mat(0xbfc5cc, 0.25, 0.95);
  const h = len / 2;
  const extrude = (pts, width, m) => {
    const geo = new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1]))), { depth: width, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2 });
    geo.translate(0, 0, -width / 2);
    kit.add(geo, m, x, 0, z);
    geo.dispose();
  };
  extrude([[-h, 0.35], [h, 0.35], [h, 0.75], [h * 0.82, 0.9], [-h * 0.94, 0.92], [-h, 0.8]], 1.6, paint);
  extrude([[-h * 0.68, 0.9], [h * 0.45, 0.9], [h * 0.2, 1.46], [-h * 0.55, 1.46]], 1.4, paint);
  extrude([[-h * 0.62, 0.97], [h * 0.38, 0.97], [h * 0.18, 1.37], [-h * 0.53, 1.37]], 1.52, glass);
  kit.box(paint, 0.09, 0.45, 1.54, x - h * 0.08, 1.18, z);
  for (const sx of [-h * 0.62, h * 0.62]) for (const sz of [-0.8, 0.8]) {
    kit.add(new THREE.CylinderGeometry(0.36, 0.36, 0.24, 18), tyre, x + sx, 0.36, z + sz, Math.PI / 2);
    kit.add(new THREE.CylinderGeometry(0.2, 0.2, 0.26, 10), rim, x + sx, 0.36, z + sz, Math.PI / 2);
  }
  for (const sz of [-0.55, 0.55]) {
    kit.box(mat(0xfff3c4, 0.2, 0.3), 0.06, 0.14, 0.3, x + h + 0.02, 0.66, z + sz);
    kit.box(mat(0xc4161c, 0.2, 0.3), 0.06, 0.14, 0.3, x - h - 0.02, 0.68, z + sz);
  }
}
