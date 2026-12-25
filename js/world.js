'use strict';
// ฉาก การชน การมองเห็น และเส้นทาง (ภาพฉากอยู่ใน scenery.js)
const CELL = 2;
const HEIGHT = { '#': 3.4, B: 5, c: 0.75, C: 2.3, v: 1.5 };

class World {
  constructor(scene, def, key) {
    this.def = def;
    this.rows = def.map;
    this.h = this.rows.length;
    this.w = this.rows[0].length;
    this.start = { x: 3, z: 3 };
    this.rows.forEach((r, z) => { const x = r.indexOf('P'); if (x >= 0) this.start = this.center(x, z); });
    buildScenery(scene, this, key);

    // ช่องที่เดินถึงได้จากจุดเริ่ม
    const d = this.distances(this.start.x, this.start.z);
    this.open = [];
    for (let z = 0; z < this.h; z++) for (let x = 0; x < this.w; x++) {
      const v = d[z * this.w + x];
      if (v >= 0) this.open.push({ ...this.center(x, z), d: v });
    }
  }

  center(x, z) { return { x: (x + 0.5) * CELL, z: (z + 0.5) * CELL }; }
  heightAt(x, z) {
    const r = this.rows[Math.floor(z / CELL)];
    const c = r && r[Math.floor(x / CELL)];
    return c === undefined ? 5 : HEIGHT[c] || 0;
  }
  walkable(cx, cz) { return this.heightAt((cx + 0.5) * CELL, (cz + 0.5) * CELL) === 0; }

  // เลื่อนวงกลมรัศมี r โดยชนกับช่องที่สูงกว่า feet
  move(pos, dx, dz, r, feet) {
    const blocked = (x, z) =>
      this.heightAt(x - r, z - r) > feet + 0.05 || this.heightAt(x + r, z - r) > feet + 0.05 ||
      this.heightAt(x - r, z + r) > feet + 0.05 || this.heightAt(x + r, z + r) > feet + 0.05;
    if (!blocked(pos.x + dx, pos.z)) pos.x += dx;
    if (!blocked(pos.x, pos.z + dz)) pos.z += dz;
  }
  ground(x, z, r) {
    return Math.max(this.heightAt(x - r, z - r), this.heightAt(x + r, z - r), this.heightAt(x - r, z + r), this.heightAt(x + r, z + r));
  }

  // ระยะที่เส้นยิงชนฉาก (dir ต้องเป็นหน่วยเดียว)
  ray(o, dir, max) {
    for (let t = 0.1; t < max; t += 0.12) {
      const y = o.y + dir.y * t;
      if (y <= 0) return t;
      if (y < this.heightAt(o.x + dir.x * t, o.z + dir.z * t)) return t;
    }
    return max;
  }
  visible(a, b) {
    const d = new THREE.Vector3(b.x - a.x, b.y - a.y, b.z - a.z);
    const len = d.length();
    if (len < 0.3) return true;
    d.divideScalar(len);
    return this.ray(a, d, len) >= len - 0.15;
  }

  index(x, z) { return Math.floor(z / CELL) * this.w + Math.floor(x / CELL); }

  // เดินเส้นตรงจาก a ไป b ได้โดยไม่ชนหรือไม่ (เผื่อความกว้างตัว r)
  clear(a, b, r) {
    const dx = b.x - a.x, dz = b.z - a.z, len = Math.hypot(dx, dz);
    const n = Math.max(1, Math.ceil(len / 0.15));
    for (let i = 0; i <= n; i++) {
      const x = a.x + dx * i / n, z = a.z + dz * i / n;
      if (this.heightAt(x - r, z - r) || this.heightAt(x + r, z - r) || this.heightAt(x - r, z + r) || this.heightAt(x + r, z + r)) return false;
    }
    return true;
  }

  // ช่องเดินได้ที่ใกล้ตำแหน่งนี้ที่สุด (กรณีเป้าหมายยืนบนลัง)
  nearestOpen(pos) {
    if (!this.heightAt(pos.x, pos.z)) return pos;
    let best = pos, bd = 1e9;
    for (const s of this.open) {
      const d = Math.hypot(s.x - pos.x, s.z - pos.z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  }

  // BFS ระยะจากจุด (x,z) ไปทุกช่อง โดยเลี่ยงช่องที่ avoid(index) เป็นจริง
  distances(x, z, avoid) {
    const dist = new Int16Array(this.w * this.h).fill(-1);
    const q = [this.index(x, z)];
    dist[q[0]] = 0;
    for (let i = 0; i < q.length; i++) {
      const cur = q[i], cx = cur % this.w, cz = (cur / this.w) | 0;
      for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nx = cx + ax, nz = cz + az, n = nz * this.w + nx;
        if (nx < 0 || nz < 0 || nx >= this.w || nz >= this.h || dist[n] >= 0 || !this.walkable(nx, nz) || (avoid && avoid(n))) continue;
        dist[n] = dist[cur] + 1;
        q.push(n);
      }
    }
    return dist;
  }

  // เส้นทางเป็นรายการจุดกลางช่อง จาก from ไป to หรือ null ถ้าไปไม่ได้
  route(from, to, avoid) {
    const goal = this.nearestOpen(to);
    const d = this.distances(goal.x, goal.z, avoid);
    let cx = Math.floor(from.x / CELL), cz = Math.floor(from.z / CELL);
    let v = d[cz * this.w + cx];
    if (v < 0) return avoid ? this.route(from, to) : null;
    const path = [this.center(cx, cz)];
    while (v > 0) {
      for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        if (d[(cz + az) * this.w + cx + ax] === v - 1) { cx += ax; cz += az; break; }
      }
      v--;
      path.push(this.center(cx, cz));
    }
    return path;
  }
}
