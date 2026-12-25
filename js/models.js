'use strict';
// โมเดล 3 มิติที่สร้างด้วยโค้ด: ตัวช่วยรวมชิ้นส่วน วัสดุ ปืน มือ และตัวละคร
THREE.ColorManagement.legacyMode = false;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const matCache = {};
function mat(color, rough = 0.75, metal = 0) {
  const k = color + '/' + rough + '/' + metal;
  return matCache[k] || (matCache[k] = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal }));
}

// รวบรวมชิ้นส่วนแล้วรวมเป็น mesh เดียวต่อวัสดุ เพื่อลดจำนวน draw call
class Kit {
  constructor() { this.parts = new Map(); }
  add(geo, material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V(sx, sy, sz)));
    if (!this.parts.has(material)) this.parts.set(material, []);
    this.parts.get(material).push(g);
    return this;
  }
  box(material, w, h, d, x, y, z, rx, ry, rz) { return this.add(new THREE.BoxGeometry(w, h, d), material, x, y, z, rx, ry, rz); }
  // ทรงกระบอกตามแนวแกน z
  tube(material, r, len, x, y, z, seg = 10, r2 = r) { return this.add(new THREE.CylinderGeometry(r2, r, len, seg), material, x, y, z, -Math.PI / 2); }
  ball(material, r, x, y, z, sx = 1, sy = 1, sz = 1) { return this.add(new THREE.SphereGeometry(r, 14, 10), material, x, y, z, 0, 0, 0, sx, sy, sz); }
  // แท่งเรียวจากจุด a ไป b ปลายมน
  limb(material, a, b, r1, r2 = r1, seg = 9) {
    const d = b.clone().sub(a), len = d.length();
    const q = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize());
    const e = new THREE.Euler().setFromQuaternion(q);
    const mid = a.clone().add(b).multiplyScalar(0.5);
    this.add(new THREE.CylinderGeometry(r2, r1, len, seg, 1, true), material, mid.x, mid.y, mid.z, e.x, e.y, e.z);
    this.ball(material, r1, a.x, a.y, a.z);
    return this.ball(material, r2, b.x, b.y, b.z);
  }
  // uvScale: ฉายลายพื้นผิวตามพิกัดโลก ทำให้ลายต่อเนื่องกันข้ามกล่อง
  build(target = new THREE.Group(), { uvScale, cast = false, receive = false } = {}) {
    for (const [material, list] of this.parts) {
      const count = list.reduce((n, g) => n + g.attributes.position.count, 0);
      const pos = new Float32Array(count * 3), nor = new Float32Array(count * 3), uv = new Float32Array(count * 2);
      let o = 0;
      for (const g of list) {
        pos.set(g.attributes.position.array, o * 3);
        nor.set(g.attributes.normal.array, o * 3);
        if (g.attributes.uv) uv.set(g.attributes.uv.array, o * 2);
        o += g.attributes.position.count;
        g.dispose();
      }
      if (uvScale) {
        for (let i = 0; i < count; i++) {
          const nx = Math.abs(nor[i * 3]), ny = Math.abs(nor[i * 3 + 1]), nz = Math.abs(nor[i * 3 + 2]);
          const x = pos[i * 3], y = pos[i * 3 + 1], z = pos[i * 3 + 2];
          const [u, v] = ny >= nx && ny >= nz ? [x, z] : nx >= nz ? [z, y] : [x, y];
          uv[i * 2] = u * uvScale;
          uv[i * 2 + 1] = v * uvScale;
        }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      const mesh = new THREE.Mesh(geo, material);
      mesh.castShadow = cast;
      mesh.receiveShadow = receive;
      target.add(mesh);
    }
    this.parts.clear();
    return target;
  }
}

const boxGeo = {};
function box(w, h, d, color, x, y, z) {
  const k = w + ',' + h + ',' + d;
  const m = new THREE.Mesh(boxGeo[k] || (boxGeo[k] = new THREE.BoxGeometry(w, h, d)), mat(color));
  m.position.set(x, y, z);
  return m;
}

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.encoding = THREE.sRGBEncoding;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 4;
  return t;
}
function radial(inner, outer, spikes) {
  return canvasTex(128, 128, g => {
    const gr = g.createRadialGradient(64, 64, 2, 64, 64, 62);
    gr.addColorStop(0, inner); gr.addColorStop(0.45, outer); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    g.beginPath();
    if (spikes) {
      for (let i = 0; i < 14; i++) {
        const a = i / 14 * Math.PI * 2, r = i % 2 ? 22 : 40 + Math.random() * 24;
        g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r);
      }
    } else g.arc(64, 64, 62, 0, 7);
    g.fill();
  }, false);
}
const FX = {};
function fx() {
  if (FX.flash) return FX;
  const sprite = (map, blending) => new THREE.SpriteMaterial({ map, transparent: true, depthWrite: false, blending: blending || THREE.NormalBlending });
  FX.flash = sprite(radial('rgba(255,255,230,1)', 'rgba(255,170,40,.85)', true), THREE.AdditiveBlending);
  FX.dust = sprite(radial('rgba(210,200,180,.9)', 'rgba(170,160,140,.45)'));
  FX.blood = sprite(radial('rgba(170,10,20,.95)', 'rgba(110,0,10,.6)'));
  FX.shadow = new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,.65)', 'rgba(0,0,0,.35)'), transparent: true, depthWrite: false });
  FX.hole = new THREE.MeshBasicMaterial({ map: radial('rgba(0,0,0,.95)', 'rgba(30,25,20,.7)'), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  FX.tracer = new THREE.MeshBasicMaterial({ color: 0xffdf9a, transparent: true, opacity: 0.65, blending: THREE.AdditiveBlending, depthWrite: false });
  FX.blob = new THREE.PlaneGeometry(0.95, 0.95);
  return FX;
}

// ---------- ปืนและอาวุธ (ลำกล้องชี้ -z, จุดกำเนิดอยู่ที่ด้ามจับ) ----------
// รูปด้านข้าง [ระยะไปข้างหน้า, ความสูง] ยืดตามความหนา
function profile(kit, material, pts, width, x = 0) {
  const shape = new THREE.Shape(pts.map(p => new THREE.Vector2(p[0], p[1])));
  const geo = new THREE.ExtrudeGeometry(shape, { depth: width, bevelEnabled: true, bevelThickness: 0.004, bevelSize: 0.004, bevelSegments: 1, curveSegments: 4 });
  geo.translate(0, 0, -width / 2);
  geo.rotateY(Math.PI / 2);
  kit.add(geo, material, x);
  geo.dispose();
}

function makeGun(id) {
  const body = new Kit(), magKit = new Kit();
  const steel = mat(0x34383f, 0.38, 0.85), dark = mat(0x16181c, 0.5, 0.6), poly = mat(0x23252a, 0.7, 0.1),
    wood = mat(0x7c4a24, 0.55, 0.05), chrome = mat(0xb9c0c8, 0.22, 0.95), tan = mat(0x6e6247, 0.65, 0.15), olive = mat(0x46512f, 0.6, 0.3);
  const g = new THREE.Group();
  let sightY = 0.135, muzzle = 0.62, fore = 0.3, muzzleY = 0.062;
  const grip = m => profile(body, m, [[-0.012, 0.02], [0.042, 0.02], [0.02, -0.105], [-0.045, -0.1], [-0.028, -0.04]], 0.034);
  const trigger = () => {
    body.add(new THREE.TorusGeometry(0.028, 0.004, 6, 12, Math.PI), dark, 0, 0.018, -0.068, Math.PI, Math.PI / 2);
    body.box(chrome, 0.006, 0.028, 0.008, 0, 0.005, -0.063, 0.3);
  };
  const rail = (from, to, y) => {
    body.box(dark, 0.024, 0.01, to - from, 0, y, -(from + to) / 2);
    for (let f = from + 0.01; f < to; f += 0.022) body.box(steel, 0.03, 0.008, 0.01, 0, y + 0.008, -f);
  };
  const irons = (rear, front, y) => {
    // ฐานศูนย์ยื่นลงไปถึงโครงปืน
    body.box(dark, 0.022, 0.044, 0.012, 0, y - 0.033, -rear);
    body.box(dark, 0.004, 0.013, 0.008, -0.008, y - 0.006, -rear);
    body.box(dark, 0.004, 0.013, 0.008, 0.008, y - 0.006, -rear);
    body.box(dark, 0.012, 0.05, 0.01, 0, y - 0.033, -front);
    body.box(dark, 0.003, 0.014, 0.004, 0, y - 0.005, -front);
  };

  if (id === 'tawan' || id === 'payu') {
    const ak = id === 'payu', furn = ak ? wood : tan;
    profile(body, steel, [[-0.09, 0.02], [0.21, 0.02], [0.21, 0.07], [0.17, 0.094], [-0.07, 0.094], [-0.09, 0.075]], 0.046);
    body.box(chrome, 0.004, 0.022, 0.07, 0.027, 0.062, -0.09);
    body.box(dark, 0.02, 0.012, 0.03, 0.034, 0.07, -0.05);
    if (ak) {
      profile(body, wood, [[0.21, 0.022], [0.39, 0.03], [0.39, 0.068], [0.21, 0.068]], 0.052);
      profile(body, wood, [[0.22, 0.075], [0.37, 0.075], [0.37, 0.1], [0.22, 0.1]], 0.036);
      body.tube(steel, 0.009, 0.12, 0, 0.088, -0.44);
      profile(body, wood, [[-0.09, 0.085], [-0.36, 0.055], [-0.37, -0.065], [-0.31, -0.07], [-0.09, 0.022]], 0.038);
      profile(magKit, dark, [[0.085, 0.02], [0.165, 0.02], [0.18, -0.06], [0.22, -0.14], [0.255, -0.175], [0.19, -0.215], [0.14, -0.15], [0.105, -0.07]], 0.03);
    } else {
      profile(body, tan, [[0.21, 0.028], [0.45, 0.036], [0.45, 0.09], [0.21, 0.094]], 0.052);
      for (let f = 0.25; f < 0.43; f += 0.045) body.box(dark, 0.058, 0.014, 0.022, 0, 0.062, -f);
      body.tube(dark, 0.017, 0.19, 0, 0.058, 0.18);
      profile(body, tan, [[-0.17, 0.085], [-0.36, 0.085], [-0.375, -0.055], [-0.33, -0.06], [-0.25, 0.022], [-0.17, 0.03]], 0.04);
      profile(magKit, dark, [[0.09, 0.02], [0.162, 0.02], [0.172, -0.07], [0.195, -0.17], [0.125, -0.182], [0.102, -0.07]], 0.03);
      rail(-0.06, 0.44, 0.102);
    }
    grip(ak ? wood : furn);
    body.tube(steel, 0.0115, 0.2, 0, 0.062, -0.52);
    body.tube(dark, 0.018, 0.06, 0, 0.062, -0.645, 8);
    if (ak) irons(-0.04, 0.56, sightY);
    else {
      body.box(dark, 0.028, 0.012, 0.05, 0, 0.118, -0.05);
      body.add(new THREE.TorusGeometry(0.022, 0.0035, 8, 24), dark, 0, sightY + 0.006, -0.05);
      body.ball(new THREE.MeshBasicMaterial({ color: 0xff2a20 }), 0.0022, 0, sightY, -0.05);
    }
    muzzle = 0.69;
    trigger();
  } else if (id === 'faleap') {
    profile(body, poly, [[-0.08, 0.012], [0.22, 0.012], [0.25, 0.04], [0.25, 0.092], [-0.08, 0.092]], 0.05);
    body.box(steel, 0.052, 0.022, 0.2, 0, 0.075, -0.08);
    rail(-0.05, 0.2, 0.1);
    grip(poly);
    profile(magKit, dark, [[0.085, 0.015], [0.13, 0.015], [0.14, -0.21], [0.095, -0.21]], 0.026);
    profile(body, poly, [[0.17, 0.012], [0.215, 0.012], [0.205, -0.065], [0.175, -0.065]], 0.03);
    body.tube(dark, 0.022, 0.09, 0, 0.055, -0.3);
    body.tube(steel, 0.01, 0.06, 0, 0.055, -0.37);
    body.tube(steel, 0.006, 0.2, -0.018, 0.075, 0.17).tube(steel, 0.006, 0.2, 0.018, 0.075, 0.17);
    body.box(poly, 0.055, 0.1, 0.018, 0, 0.045, 0.27);
    irons(-0.05, 0.22, sightY);
    muzzle = 0.4; fore = 0.19; muzzleY = 0.055;
    trigger();
  } else if (id === 'pirun') {
    profile(body, steel, [[-0.09, 0.018], [0.18, 0.018], [0.18, 0.09], [-0.05, 0.095], [-0.09, 0.07]], 0.048);
    body.tube(steel, 0.017, 0.5, 0, 0.074, -0.43).tube(dark, 0.015, 0.4, 0, 0.036, -0.38);
    body.tube(wood, 0.031, 0.17, 0, 0.036, -0.34, 12);
    for (let f = 0.28; f < 0.41; f += 0.025) body.tube(dark, 0.033, 0.007, 0, 0.036, -f, 12);
    profile(body, wood, [[-0.09, 0.07], [-0.36, 0.04], [-0.37, -0.07], [-0.3, -0.07], [-0.14, 0.0], [-0.09, 0.02]], 0.04);
    for (let i = 0; i < 4; i++) body.tube(mat(0xa02a22, 0.6, 0.1), 0.01, 0.04, -0.034, 0.055, -0.03 - i * 0.028);
    grip(wood);
    body.ball(chrome, 0.008, 0, 0.098, -0.66);
    muzzle = 0.7; fore = 0.34; sightY = 0.108; muzzleY = 0.074;
    trigger();
  } else if (id === 'yiao') {
    profile(body, olive, [[-0.1, 0.02], [0.3, 0.02], [0.42, 0.04], [0.42, 0.07], [0.2, 0.085], [-0.1, 0.085]], 0.05);
    profile(body, olive, [[-0.1, 0.085], [-0.2, 0.06], [-0.26, 0.095], [-0.4, 0.09], [-0.41, -0.075], [-0.33, -0.08], [-0.2, -0.01], [-0.1, 0.02]], 0.044);
    body.tube(steel, 0.015, 0.55, 0, 0.07, -0.66).tube(dark, 0.024, 0.09, 0, 0.07, -0.95, 8);
    profile(magKit, dark, [[0.08, 0.02], [0.16, 0.02], [0.165, -0.08], [0.085, -0.08]], 0.032);
    // กล้องเล็ง
    body.tube(dark, 0.022, 0.2, 0, 0.14, -0.06, 14).tube(dark, 0.034, 0.07, 0, 0.14, -0.19, 14, 0.024).tube(dark, 0.027, 0.05, 0, 0.14, 0.06, 14);
    body.tube(mat(0x2a63a8, 0.08, 0.9), 0.029, 0.004, 0, 0.14, -0.227, 14);
    body.box(steel, 0.018, 0.04, 0.022, 0, 0.102, -0.01).box(steel, 0.018, 0.04, 0.022, 0, 0.102, -0.13);
    body.tube(chrome, 0.006, 0.05, 0.04, 0.07, 0.01).ball(dark, 0.013, 0.06, 0.065, 0.02);
    body.limb(steel, V(-0.02, 0.035, -0.4), V(-0.035, 0.015, -0.62), 0.008).limb(steel, V(0.02, 0.035, -0.4), V(0.035, 0.015, -0.62), 0.008);
    grip(olive);
    muzzle = 1.0; fore = 0.33; sightY = 0.14; muzzleY = 0.07;
    trigger();
  } else if (id === 'kacha') {
    profile(body, steel, [[-0.1, 0.01], [0.27, 0.01], [0.27, 0.1], [-0.1, 0.1]], 0.064);
    profile(body, dark, [[0.27, 0.02], [0.45, 0.028], [0.45, 0.075], [0.27, 0.08]], 0.058);
    body.tube(steel, 0.016, 0.34, 0, 0.066, -0.61).tube(dark, 0.024, 0.06, 0, 0.066, -0.8, 8);
    for (let f = 0.47; f < 0.66; f += 0.028) body.tube(dark, 0.023, 0.01, 0, 0.066, -f);
    body.tube(dark, 0.007, 0.2, 0, 0.145, -0.2).box(dark, 0.008, 0.04, 0.012, 0, 0.122, -0.11).box(dark, 0.008, 0.04, 0.012, 0, 0.122, -0.29);
    magKit.box(olive, 0.1, 0.13, 0.11, -0.015, -0.062, -0.13).box(mat(0xb08a3a, 0.35, 0.9), 0.012, 0.05, 0.05, -0.052, 0.02, -0.13);
    profile(body, poly, [[-0.1, 0.095], [-0.36, 0.08], [-0.37, -0.07], [-0.31, -0.07], [-0.22, 0.015], [-0.1, 0.02]], 0.05);
    body.limb(steel, V(-0.02, 0.04, -0.6), V(-0.07, -0.09, -0.56), 0.008).limb(steel, V(0.02, 0.04, -0.6), V(0.07, -0.09, -0.56), 0.008);
    grip(poly);
    irons(-0.06, 0.66, 0.15);
    muzzle = 0.84; fore = 0.34; sightY = 0.15; muzzleY = 0.066;
    trigger();
  } else if (id === 'p11') {
    profile(body, steel, [[-0.055, 0.035], [0.165, 0.035], [0.165, 0.074], [0.15, 0.082], [-0.055, 0.082]], 0.032);
    profile(body, poly, [[-0.05, 0.01], [0.155, 0.01], [0.155, 0.035], [-0.06, 0.035]], 0.03);
    for (let f = -0.045; f < -0.005; f += 0.01) body.box(dark, 0.042, 0.032, 0.004, 0, 0.06, -f);
    body.box(dark, 0.004, 0.02, 0.05, 0.019, 0.066, -0.05);
    grip(poly);
    magKit.box(dark, 0.028, 0.018, 0.056, 0, -0.11, 0.016);
    body.tube(dark, 0.008, 0.02, 0, 0.058, -0.175);
    body.box(dark, 0.006, 0.014, 0.008, -0.009, 0.092, 0.045).box(dark, 0.006, 0.014, 0.008, 0.009, 0.092, 0.045).box(chrome, 0.004, 0.014, 0.008, 0, 0.092, -0.15);
    muzzle = 0.19; fore = 0.02; sightY = 0.095; muzzleY = 0.058;
    trigger();
  } else if (id === 'singha') {
    profile(body, chrome, [[-0.055, 0.015], [0.1, 0.015], [0.1, 0.09], [-0.03, 0.095], [-0.055, 0.065]], 0.028);
    body.tube(chrome, 0.031, 0.065, 0, 0.055, -0.045, 14);
    for (let i = 0; i < 6; i++) body.tube(dark, 0.006, 0.066, Math.cos(i * 1.047) * 0.022, 0.055 + Math.sin(i * 1.047) * 0.022, -0.045, 6);
    body.tube(chrome, 0.013, 0.17, 0, 0.074, -0.19).box(chrome, 0.016, 0.022, 0.17, 0, 0.055, -0.185).box(chrome, 0.008, 0.016, 0.16, 0, 0.09, -0.19);
    body.box(dark, 0.005, 0.02, 0.014, 0, 0.106, -0.26).box(dark, 0.02, 0.014, 0.01, 0, 0.1, 0.03);
    grip(wood);
    muzzle = 0.3; fore = 0.02; sightY = 0.108; muzzleY = 0.074;
    trigger();
  } else if (id === 'knife' || id === 'ngaw') {
    const long = id === 'ngaw' ? 0.62 : 0.24;
    profile(body, chrome, [[0.06, -0.022], [long * 0.8, -0.025], [long + 0.03, 0.02], [long * 0.75, 0.022], [0.06, 0.02]], 0.006);
    body.box(dark, 0.028, 0.075, 0.016, 0, 0, -0.05);
    body.limb(id === 'ngaw' ? wood : poly, V(0, 0, 0.065), V(0, 0, -0.04), 0.019);
    muzzle = long; sightY = 0.02; muzzleY = 0;
  } else if (id === 'baton') {
    body.tube(poly, 0.021, 0.16, 0, 0, 0.01).tube(dark, 0.017, 0.34, 0, 0, -0.24);
    for (let f = 0.3; f < 0.42; f += 0.035) body.tube(mat(0x58a8ff, 0.2, 0.8), 0.022, 0.012, 0, 0, -f);
    muzzle = 0.42; sightY = 0.02; muzzleY = 0;
  } else if (id === 'frag') {
    body.ball(olive, 0.055, 0, 0.02, -0.04, 1, 1.18, 1);
    for (const y of [-0.01, 0.02, 0.05]) body.add(new THREE.TorusGeometry(0.054, 0.003, 4, 20), dark, 0, y, -0.04, Math.PI / 2);
    body.box(steel, 0.025, 0.03, 0.025, 0, 0.09, -0.04).box(chrome, 0.012, 0.09, 0.006, 0, 0.055, 0.02, -0.25);
    body.add(new THREE.TorusGeometry(0.018, 0.003, 6, 14), chrome, 0.03, 0.095, -0.04);
    muzzle = 0.1; sightY = 0.05; muzzleY = 0;
  } else {
    body.add(new THREE.CylinderGeometry(0.038, 0.038, 0.13, 12), mat(0x9aa1ab, 0.35, 0.8), 0, 0.02, -0.03);
    body.add(new THREE.CylinderGeometry(0.041, 0.041, 0.025, 12), dark, 0, 0.09, -0.03);
    body.add(new THREE.TorusGeometry(0.018, 0.003, 6, 14), chrome, 0.03, 0.105, -0.03);
    muzzle = 0.1; sightY = 0.05; muzzleY = 0;
  }

  body.build(g);
  const magazine = magKit.build(new THREE.Group());
  g.add(magazine);
  g.userData = { sightY, fore, mag: magazine, muzzle: V(0, muzzleY, -muzzle) };
  return g;
}

// มือ: ฝ่ามือกับนิ้วโอบ
function hand(kit, at, side, glove, under) {
  const p = (x, y, z) => V(at.x + x * side, at.y + y, at.z + z);
  if (under) {
    kit.ball(glove, 0.034, at.x, at.y - 0.012, at.z, 1.1, 0.75, 1.5);
    for (let i = 0; i < 4; i++) {
      const z = -0.038 + i * 0.024;
      kit.limb(glove, p(0.018, -0.022, z), p(-0.032, -0.004, z), 0.011, 0.01, 6).limb(glove, p(-0.032, -0.004, z), p(-0.026, 0.028, z), 0.01, 0.009, 6);
    }
    kit.limb(glove, p(0.022, -0.012, 0.035), p(0.034, 0.028, -0.005), 0.012, 0.01, 6);
  } else {
    kit.ball(glove, 0.033, at.x + 0.014 * side, at.y - 0.02, at.z + 0.012, 0.9, 1.35, 1.1);
    for (let i = 0; i < 4; i++) {
      const y = -0.006 - i * 0.022, z = -i * 0.006;
      kit.limb(glove, p(0.026, y, z), p(0.012, y, z - 0.035), 0.011, 0.01, 6).limb(glove, p(0.012, y, z - 0.035), p(-0.02, y, z - 0.03), 0.01, 0.009, 6);
    }
    kit.limb(glove, p(-0.012, 0.012, 0.026), p(-0.028, 0.014, -0.024), 0.012, 0.01, 6);
  }
}

function makeViewModel(id, w, sleeve) {
  const g = new THREE.Group(), gun = makeGun(id), kit = new Kit();
  const glove = mat(0x1d1f22, 0.8, 0.05), skin = mat(0xc58a5e, 0.65), cloth = mat(sleeve, 0.9);
  const arm = (wrist, elbow) => {
    const mid = wrist.clone().lerp(elbow, 0.16);
    kit.limb(skin, wrist, mid, 0.028, 0.033).limb(cloth, mid, elbow, 0.043, 0.065, 12);
    kit.limb(dark, wrist.clone().lerp(elbow, 0.04), wrist.clone().lerp(elbow, 0.1), 0.033, 0.035);
  };
  const dark = mat(0x0e0f11, 0.5, 0.4);
  const gripAt = V(0, -0.03, 0.01);
  hand(kit, gripAt, 1, glove, false);
  arm(V(0.02, -0.065, 0.055), V(0.14, -0.2, 0.36));
  if (w.mag) {
    const two = w.slot === 1;
    const at = two ? V(0, 0.022, -gun.userData.fore) : V(-0.012, -0.05, 0.012);
    hand(kit, at, -1, glove, true);
    arm(V(at.x - 0.012, at.y - 0.035, at.z + 0.035), two ? V(-0.2, -0.22, 0.14) : V(-0.17, -0.22, 0.34));
  }
  kit.build(g);
  g.add(gun);
  const flash = new THREE.Sprite(fx().flash.clone());
  flash.position.copy(gun.userData.muzzle);
  flash.visible = false;
  g.add(flash);
  g.userData = { ...gun.userData, flash };
  return g;
}

// ---------- ตัวละคร (หันหน้าไปทาง +z, ขวามือของตัวละครคือ -x) ----------
let camoCache = {};
function camoMat(base) {
  if (camoCache[base]) return camoCache[base];
  const c = new THREE.Color(base);
  const shade = k => '#' + c.clone().multiplyScalar(k).getHexString();
  const map = canvasTex(128, 128, g => {
    g.fillStyle = shade(1); g.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 90; i++) {
      g.fillStyle = [shade(0.45), shade(0.7), shade(1.6)][i % 3];
      g.beginPath();
      g.ellipse(Math.random() * 128, Math.random() * 128, 4 + Math.random() * 12, 3 + Math.random() * 6, Math.random() * 3, 0, 7);
      g.fill();
    }
  });
  return camoCache[base] = new THREE.MeshStandardMaterial({ map, roughness: 0.95 });
}

const UP = V(0, -1, 0);
function makeHuman({ shirt, pants, head = 'hair', gun = null, vest, camo, scale = 1, skin = 0xc98f62, insignia }) {
  const g = new THREE.Group();
  g.rotation.order = 'YXZ';
  const cShirt = camo ? camoMat(shirt) : mat(shirt, 0.92), cPants = camo ? camoMat(pants) : mat(pants, 0.92);
  const cSkin = mat(skin, 0.65), cBoot = mat(0x17130f, 0.6, 0.1), cDark = mat(0x121316, 0.7, 0.2), cGlove = mat(0x202226, 0.8);
  const cVest = vest !== undefined && vest !== null ? mat(vest, 0.85, 0.05) : null;

  // ลำตัว คอ หัว
  const k = new Kit();
  k.add(new THREE.CylinderGeometry(0.2, 0.155, 0.46, 14), cShirt, 0, 1.22, 0, 0, 0, 0, 1.12, 1, 0.68);
  k.ball(cShirt, 0.2, 0, 1.44, 0, 1.18, 0.5, 0.66);
  k.ball(cPants, 0.165, 0, 0.95, 0, 1.08, 0.72, 0.8);
  k.add(new THREE.CylinderGeometry(0.17, 0.17, 0.065, 14), cDark, 0, 1.0, 0, 0, 0, 0, 1.08, 1, 0.73);
  k.box(mat(0xb89b4a, 0.3, 0.9), 0.06, 0.045, 0.015, 0, 1.0, 0.128);
  if (cVest) {
    k.add(new THREE.CylinderGeometry(0.212, 0.182, 0.36, 8), cVest, 0, 1.23, 0, 0, Math.PI / 8, 0, 1.14, 1, 0.8);
    for (const x of [-0.12, 0, 0.12]) k.box(cVest, 0.095, 0.12, 0.06, x, 1.13, 0.17).box(cDark, 0.096, 0.025, 0.062, x, 1.18, 0.172);
    k.box(cVest, 0.1, 0.05, 0.27, -0.14, 1.43, 0).box(cVest, 0.1, 0.05, 0.27, 0.14, 1.43, 0);
    k.box(cDark, 0.09, 0.13, 0.05, 0.11, 1.32, 0.17).tube(cDark, 0.005, 0.1, 0.13, 1.43, 0.16);
    k.box(cVest, 0.26, 0.28, 0.08, 0, 1.24, -0.18);
  } else {
    k.box(cDark, 0.008, 0.36, 0.006, 0, 1.22, 0.137);
    for (const x of [-0.11, 0.11]) k.box(cShirt, 0.1, 0.085, 0.02, x, 1.3, 0.135);
  }
  if (insignia) k.box(mat(0xd4af37, 0.3, 0.9), 0.055, 0.025, 0.01, -0.12, cVest ? 1.37 : 1.345, cVest ? 0.19 : 0.148);
  k.add(new THREE.CylinderGeometry(0.058, 0.066, 0.1, 10), cSkin, 0, 1.52, 0);

  const HY = 1.67;
  const mask = head === 'mask';
  const face = mask ? cDark : cSkin;
  k.ball(face, 0.118, 0, HY, 0, 0.98, 1.14, 1.02);
  k.ball(face, 0.075, 0, HY - 0.06, 0.035, 1.05, 0.8, 1);
  if (mask) k.box(cSkin, 0.15, 0.045, 0.03, 0, HY + 0.018, 0.102);
  for (const x of [-0.042, 0.042]) {
    k.ball(mat(0xf2ede6, 0.4), 0.017, x, HY + 0.018, 0.108, 1.2, 0.8, 0.6);
    k.ball(mat(0x1a0f0a, 0.3), 0.008, x, HY + 0.018, 0.12);
    k.box(mat(0x17100c, 0.9), 0.046, 0.009, 0.012, x, HY + 0.047, 0.115, 0, 0, x > 0 ? 0.12 : -0.12);
  }
  if (!mask) {
    k.limb(cSkin, V(0, HY + 0.012, 0.115), V(0, HY - 0.025, 0.132), 0.012, 0.018, 7);
    k.box(mat(0x7a3b33, 0.6), 0.05, 0.01, 0.012, 0, HY - 0.06, 0.108);
    k.ball(cSkin, 0.028, -0.117, HY, 0, 0.45, 1, 0.75).ball(cSkin, 0.028, 0.117, HY, 0, 0.45, 1, 0.75);
  }
  const dome = (m, r, y, cut, sy = 1) => k.add(new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, cut), m, 0, y, -0.008, -0.12, 0, 0, 1, sy, 1.06);
  if (head === 'hair' || head === 'beard') dome(mat(0x17100c, 0.95), 0.127, HY + 0.012, 1.35, 1.12);
  if (head === 'beard') k.ball(mat(0x17100c, 0.95), 0.062, 0, HY - 0.088, 0.055, 1.15, 0.7, 0.9);
  if (head === 'helmet') {
    const h = mat(0x3c472c, 0.6, 0.15);
    dome(h, 0.15, HY + 0.035, 1.65);
    k.add(new THREE.TorusGeometry(0.148, 0.012, 6, 24), h, 0, HY + 0.024, -0.008, Math.PI / 2 - 0.12, 0, 0, 1, 1.06, 1);
    k.box(cDark, 0.012, 0.13, 0.012, -0.115, HY - 0.035, 0.035).box(cDark, 0.012, 0.13, 0.012, 0.115, HY - 0.035, 0.035);
  }
  if (head === 'cap' || head === 'beret') {
    const h = mat(head === 'cap' ? 0x1b2233 : 0x6d1420, 0.85);
    if (head === 'cap') {
      dome(h, 0.13, HY + 0.035, 1.4, 0.9);
      k.box(h, 0.15, 0.014, 0.09, 0, HY + 0.063, 0.145, 0.1);
    } else k.ball(h, 0.135, -0.025, HY + 0.11, -0.01, 1.08, 0.38, 1.08);
    k.ball(mat(0xd4af37, 0.3, 0.9), 0.017, 0, HY + 0.1, 0.122, 1, 1, 0.4);
  }
  k.build(g);

  // ขา: สะโพก -> เข่า -> รองเท้า
  const legs = [-0.1, 0.1].map(x => {
    const hip = new THREE.Group(), knee = new THREE.Group(), a = new Kit(), b = new Kit();
    hip.position.set(x, 0.93, 0);
    knee.position.set(0, -0.43, 0);
    a.limb(cPants, V(0, 0, 0), V(0, -0.43, 0), 0.092, 0.066);
    if (x > 0) a.box(cPants, 0.05, 0.13, 0.1, 0.075, -0.2, 0);
    else a.box(cDark, 0.045, 0.16, 0.08, -0.09, -0.14, 0.01);
    b.limb(cPants, V(0, 0, 0), V(0, -0.33, 0), 0.066, 0.056);
    if (cVest) b.ball(cDark, 0.058, 0, -0.005, 0.038, 1, 1.25, 0.8);
    b.limb(cBoot, V(0, -0.31, 0), V(0, -0.45, 0), 0.064, 0.058);
    b.limb(cBoot, V(0, -0.45, 0), V(0, -0.462, 0.11), 0.058, 0.046);
    b.box(cDark, 0.115, 0.024, 0.21, 0, -0.508, 0.05);
    hip.add(a.build());
    knee.add(b.build());
    hip.add(knee);
    g.add(hip);
    return { hip, knee };
  });
  // แขน: ไหล่ -> ศอก -> มือ
  const L1 = 0.28, L2 = 0.3;
  const arms = [-0.245, 0.245].map(x => {
    const shoulder = new THREE.Group(), elbow = new THREE.Group(), a = new Kit(), b = new Kit();
    shoulder.position.set(x, 1.42, 0);
    elbow.position.set(0, -L1, 0);
    a.limb(cShirt, V(0, 0, 0), V(0, -L1, 0), 0.075, 0.052);
    b.limb(cShirt, V(0, 0, 0), V(0, -0.13, 0), 0.052, 0.046).limb(cSkin, V(0, -0.13, 0), V(0, -L2 + 0.05, 0), 0.037, 0.028);
    b.ball(cVest ? cGlove : cSkin, 0.042, 0, -L2, 0, 0.8, 1.2, 1);
    shoulder.add(a.build());
    elbow.add(b.build());
    shoulder.add(elbow);
    g.add(shoulder);
    return { shoulder, elbow, at: shoulder.position };
  });

  const holder = new THREE.Group();
  holder.position.set(-0.11, 1.27, 0.2);
  holder.rotation.y = Math.PI;
  let weapon = null;
  if (gun) { weapon = makeGun(gun); holder.add(weapon); }
  g.add(holder);

  // จัดแขนให้มือไปถึงจุดเป้าหมาย
  function reach(arm, target, pole) {
    const d = target.clone().sub(arm.at);
    const len = Math.min(d.length(), L1 + L2 - 0.002);
    d.normalize();
    const cos = Math.max(-1, Math.min(1, (L1 * L1 + len * len - L2 * L2) / (2 * L1 * len)));
    const bend = pole.clone().addScaledVector(d, -pole.dot(d)).normalize();
    const elbow = d.clone().multiplyScalar(L1 * cos).addScaledVector(bend, L1 * Math.sqrt(1 - cos * cos));
    arm.shoulder.quaternion.setFromUnitVectors(UP, elbow.clone().normalize());
    const fore = d.multiplyScalar(len).sub(elbow).normalize();
    arm.elbow.quaternion.setFromUnitVectors(UP, fore).premultiply(arm.shoulder.quaternion.clone().invert());
  }
  const [right, left] = arms;
  const model = {
    group: g, holder, weapon,
    pose(name) {
      holder.visible = name === 'aim' && !!weapon;
      const kneel = name === 'surrender' || name === 'cuffed' || name === 'hostage';
      g.position.y = kneel ? -0.45 : 0;
      for (const l of legs) { l.hip.rotation.x = kneel ? -0.08 : 0; l.knee.rotation.x = kneel ? 1.62 : 0; }
      if (name === 'aim' && weapon) {
        reach(right, V(-0.11, 1.22, 0.19), V(-1, -0.7, -0.3));
        const two = weapon.userData.fore > 0.1;
        reach(left, V(two ? -0.08 : -0.09, 1.23, 0.2 + (two ? Math.min(weapon.userData.fore, 0.28) : 0.02)), V(1, -0.9, -0.1));
      } else if (name === 'surrender') {
        reach(right, V(-0.36, 1.86, 0.05), V(-1, -0.3, 0)); reach(left, V(0.36, 1.86, 0.05), V(1, -0.3, 0));
      } else if (name === 'salute') {
        reach(right, V(-0.1, 1.75, 0.13), V(-1, -0.25, 0.1)); reach(left, V(0.29, 0.86, 0.02), V(0.3, 0, -1));
      } else if (name === 'present') {
        reach(right, V(-0.18, 1.45, 0.5), V(-1, -0.8, 0)); reach(left, V(0.18, 1.45, 0.5), V(1, -0.8, 0));
      } else if (name === 'cuffed' || name === 'hostage') {
        reach(right, V(-0.04, 0.98, -0.2), V(-1, 0, -0.6)); reach(left, V(0.04, 0.98, -0.2), V(1, 0, -0.6));
      } else {
        reach(right, V(-0.31, 0.87, 0.03), V(-0.3, 0, -1)); reach(left, V(0.31, 0.87, 0.03), V(0.3, 0, -1));
      }
    },
    walk(phase, amount = 1) {
      legs.forEach((l, i) => {
        const s = Math.sin(phase + i * Math.PI);
        l.hip.rotation.x = s * 0.6 * amount;
        l.knee.rotation.x = Math.max(0, Math.cos(phase + i * Math.PI)) * -1 * -1.0 * amount;
      });
      if (!holder.visible) {
        const swing = Math.sin(phase) * 0.28 * amount;
        reach(right, V(-0.31, 0.89, 0.03 + swing), V(-0.3, 0, -1)); reach(left, V(0.31, 0.89, 0.03 - swing), V(0.3, 0, -1));
      }
    },
  };
  const blob = new THREE.Mesh(fx().blob, fx().shadow);
  blob.rotation.x = -Math.PI / 2;
  blob.position.y = 0.012;
  g.add(blob);
  model.blob = blob;
  g.scale.setScalar(scale);
  model.pose(gun ? 'aim' : 'stand');
  return model;
}
