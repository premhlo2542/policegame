'use strict';
// สมองของบอท: คนร้าย คนร้ายที่หลบหนี และคู่หู
// ctx = { m, world, eye(), hurt(), surrender(), kill(), muzzle(), moving() }
const AI = (() => {
  const R = 0.36;          // รัศมีตัวบอทตอนชนฉาก
  const SPACE = 0.8;       // ระยะห่างขั้นต่ำระหว่างตัวละคร
  const flat = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  const still = e => e.state === 'surrender' || e.state === 'cuffed';

  function create(model, x, z, extra) {
    const a = { ...model, x, z, anim: 0, path: null, pathT: 0, pathGoal: -1, stuckT: 0, progT: 0, mark: null, unstick: null, walking: false, moved: false, ...extra };
    a.heading = a.group.rotation.y;
    return a;
  }

  // ---------- การเคลื่อนที่ ----------
  // หันตัวอย่างนุ่มนวล คืนค่ามุมที่ยังเหลือ
  function turn(a, x, z, dt, rate = 9) {
    const want = Math.atan2(x - a.x, z - a.z);
    let d = want - a.group.rotation.y;
    d = Math.atan2(Math.sin(d), Math.cos(d));
    const step = Math.max(-rate * dt, Math.min(rate * dt, d));
    a.group.rotation.y += step;
    return Math.abs(d - step);
  }

  function walk(ctx, a, tx, tz, speed, dt, face = true) {
    const dx = tx - a.x, dz = tz - a.z, d = Math.hypot(dx, dz);
    if (d < 0.04) return 0;
    const step = Math.min(d, speed * dt), bx = a.x, bz = a.z;
    ctx.world.move(a, dx / d * step, dz / d * step, R, 0);
    if (face) turn(a, tx, tz, dt, 12);
    const done = Math.hypot(a.x - bx, a.z - bz);
    if (done > step * 0.2) {
      a.anim += done * 3.6;
      a.walk(a.anim);
      a.moved = true;
    }
    return done;
  }

  // เดินตามเส้นทางอ้อมกำแพง คืน true เมื่อถึงแล้ว
  function goTo(ctx, a, to, speed, dt, avoid, reach = 0.35) {
    const W = ctx.world;
    if (flat(a, to) < reach) return true;
    // ติดมุม: ถอยไปกลางช่องของตัวเองก่อน
    if (a.unstick) {
      a.unstick.t -= dt;
      walk(ctx, a, a.unstick.x, a.unstick.z, speed, dt);
      if (a.unstick.t <= 0 || flat(a, a.unstick) < 0.1) { a.unstick = null; a.path = null; }
      return false;
    }
    // เดินมาสักพักแต่ไม่คืบหน้า (เช่นดันกันในทางแคบ) ให้หลบไปช่องข้างเคียง
    a.progT += dt;
    if (a.progT > 1.2) {
      const blocked = a.walking && a.mark && flat(a, a.mark) < 0.4;
      a.progT = 0;
      a.mark = { x: a.x, z: a.z };
      if (blocked) {
        const side = randomNear(ctx, a, 2.9);
        if (side) { a.unstick = { x: side.x, z: side.z, t: 0.8 }; return false; }
      }
    }
    const goal = W.index(to.x, to.z);
    a.pathT -= dt;
    if (!a.path || a.pathT <= 0 || a.pathGoal !== goal) {
      a.path = W.route(a, to, avoid);
      a.pathT = 0.6;
      a.pathGoal = goal;
    }
    if (!a.path) return true; // ไปไม่ถึง
    // ตัดจุดที่เดินตรงข้ามไปได้ ให้เส้นทางไม่หักเป็นตาราง
    while (a.path.length > 1 && W.clear(a, a.path[1], R)) a.path.shift();
    while (a.path.length > 1 && flat(a, a.path[0]) < 0.25) a.path.shift();
    let next = a.path[0];
    if (a.path.length === 1 && W.clear(a, to, R)) next = to;
    else if (a.path.length === 1 && flat(a, next) < 0.25) return true;
    const done = walk(ctx, a, next.x, next.z, speed, dt);
    a.stuckT = done < speed * dt * 0.3 ? a.stuckT + dt : 0;
    if (a.stuckT > 0.35) {
      a.stuckT = 0;
      a.unstick = { ...W.center(Math.floor(a.x / CELL), Math.floor(a.z / CELL)), t: 0.6 };
    }
    return false;
  }

  function settle(a) {
    if (!a.moved && a.walking) a.walk(0, 0);
    a.walking = a.moved;
    a.moved = false;
  }

  function randomNear(ctx, pos, radius) {
    const taken = s => ctx.m.enemies.some(o => o.hp > 0 && (flat(o, s) < 1.2 || (o.search && flat(o.search, s) < 1.2)));
    const near = ctx.world.open.filter(s => flat(s, pos) <= radius && flat(s, pos) > 1);
    const free = near.filter(s => !taken(s));
    return near.length ? pick(free.length ? free : near) : null;
  }

  // ---------- การรับรู้ ----------
  function canSee(ctx, a) {
    const eye = ctx.eye(), from = { x: a.x, y: 1.55 * a.scale, z: a.z };
    return ctx.world.visible(from, eye) || ctx.world.visible(from, { x: eye.x, y: eye.y - 0.45, z: eye.z });
  }

  function alert(e, at, delay = 0.7) {
    if (e.hp <= 0 || still(e) || e.state === 'flee') return;
    if (e.state === 'idle') { e.state = 'alert'; e.react = rand(delay * 0.7, delay * 1.3); e.searchT = 0; e.path = null; }
    e.lastSeen = { x: at.x, z: at.z };
  }
  // เพื่อนในบริเวณใกล้เคียงได้ยินหรือเห็น
  function callOut(ctx, from, at, radius = 12) {
    for (const o of ctx.m.enemies) {
      if (o === from || o.state !== 'idle' || o.hp <= 0) continue;
      const d = flat(o, from);
      if (d < radius && (d < 7 || ctx.world.visible({ x: o.x, y: 1.6, z: o.z }, { x: from.x, y: 1.6, z: from.z }))) alert(o, at, 1.1);
    }
  }
  function noise(ctx, at, radius) {
    for (const e of ctx.m.enemies) if (e.hp > 0 && flat(e, at) < radius) alert(e, at, 0.8);
  }

  // ---------- คนร้าย ----------
  function enemy(ctx, e, dt) {
    const m = ctx.m, p = m.player;
    if (e.marker) e.marker.rotation.y += dt * 3;
    if (e.stun > 0) {
      // มึนจากระเบิดแสง: ส่ายตัวอยู่กับที่
      e.stun -= dt;
      e.group.rotation.y += Math.sin(m.time * 11 + e.seed) * dt * 2.5;
      e.react = 0.6;
      return;
    }
    if (e.state === 'flee') return runner(ctx, e, dt);

    const dist = flat(e, p);
    e.lookT -= dt;
    if (e.lookT <= 0) { e.lookT = rand(0.12, 0.22); e.sees = dist < 34 && canSee(ctx, e); }

    if (e.state === 'idle') {
      const facing = (Math.sin(e.group.rotation.y) * (p.x - e.x) + Math.cos(e.group.rotation.y) * (p.z - e.z)) / (dist || 1);
      if (e.sees && dist < (p.crouch ? 10 : 18) && (facing > 0.25 || dist < (p.crouch ? 2.5 : 4))) {
        alert(e, p);
        callOut(ctx, e, p);
        return;
      }
      // ลาดตระเวนเฉพาะจุดที่เดินถึงได้
      if (e.goal) {
        if (goTo(ctx, e, e.goal, 1.1, dt, null, 0.9)) { e.goal = null; e.t = rand(1.5, 4); }
      } else if ((e.t -= dt) <= 0) {
        e.goal = randomNear(ctx, e.home, 6);
        e.t = 1;
      }
      return;
    }

    const shotgun = e.gun === 'pirun';
    const range = shotgun ? 11 : 24;
    if (e.sees && dist < range) {
      if (!e.engaged) { e.engaged = true; e.react = Math.max(e.react, rand(0.35, 0.65) / m.diff); callOut(ctx, e, p); }
      e.lastSeen = { x: p.x, z: p.z };
      e.searchT = 0;
      e.path = null;
      const off = turn(e, p.x, p.z, dt, 8);
      // ขยับซ้ายขวาเฉพาะทางที่โล่ง และรักษาระยะ
      if ((e.t -= dt) <= 0) {
        e.t = rand(0.7, 1.8);
        const side = pick([-1, 0, 0, 1]);
        const back = dist < 3 ? 1.6 : 0;
        const nx = (p.x - e.x) / (dist || 1), nz = (p.z - e.z) / (dist || 1);
        const spot = { x: e.x + nz * side * 1.6 - nx * back, z: e.z - nx * side * 1.6 - nz * back };
        e.spot = (side || back) && ctx.world.clear(e, spot, R) ? spot : null;
      }
      if (e.spot) {
        walk(ctx, e, e.spot.x, e.spot.z, 1.7, dt, false);
        if (flat(e, e.spot) < 0.15) e.spot = null;
      }
      e.react -= dt;
      e.fire -= dt;
      if (e.react <= 0 && e.fire <= 0 && off < 0.25) shoot(ctx, e, dist);
      return;
    }

    // มองไม่เห็น: ไปจุดที่เห็นล่าสุด แล้วค้นหารอบ ๆ
    e.engaged = false;
    e.spot = null;
    e.fire = Math.max(e.fire, 0.25);
    const speed = m.inc.type === 'defend' ? 2.7 : 2.3;
    if (m.inc.type === 'defend') e.lastSeen = { x: p.x, z: p.z };
    if (goTo(ctx, e, e.search || e.lastSeen, speed, dt, null, 1.2)) {
      e.searchT += 1;
      // ค้นหาหลายจุดไม่เจอ ก็กลับมาไล่ตามผู้เล่น
      if (e.searchT > 3) { e.searchT = 0; e.search = null; e.lastSeen = { x: p.x, z: p.z }; }
      else e.search = randomNear(ctx, e.lastSeen, 7);
    }
    if (e.sees) { e.search = null; e.lastSeen = { x: p.x, z: p.z }; }
  }

  function shoot(ctx, e, dist) {
    const m = ctx.m, p = m.player, boss = e.kind === 'boss';
    e.fire = boss ? rand(0.22, 0.4) : rand(0.8, 1.6) / m.diff;
    // บอสยิงเป็นชุดแล้วเว้นจังหวะ
    if (boss && ++e.burst >= 6) { e.burst = 0; e.fire = rand(1.2, 1.8); }
    const chance = Math.min(0.75, (0.55 - dist * 0.018) * m.diff) * (p.crouch ? 0.7 : 1) * (ctx.moving() ? 0.7 : 1);
    const hit = Math.random() < Math.max(0.07, chance);
    ctx.muzzle(e, hit);
    if (hit) ctx.hurt(rand(5, 10) * m.diff * (boss ? 0.8 : 1), e);
  }

  // ---------- คนร้ายหลบหนี ----------
  function runner(ctx, e, dt) {
    const W = ctx.world, m = ctx.m, p = m.player;
    e.slow = Math.max(0, e.slow - dt);
    const dist = flat(e, p);
    if ((e.t -= dt) <= 0 || !e.goal || flat(e, e.goal) < 1) {
      e.t = 0.7;
      const fromPlayer = W.distances(p.x, p.z);
      // ห้ามใช้เส้นทางที่ต้องวิ่งเฉียดผู้เล่น
      const avoid = i => fromPlayer[i] >= 0 && fromPlayer[i] <= 1;
      const own = W.distances(e.x, e.z, avoid);
      const score = s => { const i = W.index(s.x, s.z); return own[i] < 0 ? -1e9 : fromPlayer[i] - own[i] * 0.55; };
      let best = null, bv = -1e9;
      for (const s of W.open) { const v = score(s) + Math.random(); if (v > bv) { bv = v; best = s; } }
      // เปลี่ยนใจเมื่อมีทางที่ดีกว่าชัดเจนเท่านั้น จึงไม่วิ่งกลับไปกลับมา
      if (!e.goal || flat(e, e.goal) < 1 || bv > score(e.goal) + 3) e.goal = best;
      e.avoid = avoid;
    }
    const tired = m.time % 9 > 6 || m.time > 40;
    const speed = dist > 20 ? 2.6 : e.slow ? 2.8 : tired ? 3.8 : 5.2;
    const bx = e.x, bz = e.z;
    if (!e.goal || goTo(ctx, e, e.goal, speed, dt, e.avoid)) e.goal = null;
    // จนมุม: ยกมือยอมแพ้
    e.corner = dist < 2.6 && Math.hypot(e.x - bx, e.z - bz) < speed * dt * 0.3 ? e.corner + dt : 0;
    if (e.corner > 0.8) ctx.surrender(e);
  }

  // ---------- คู่หู ----------
  function buddy(ctx, b, dt) {
    const W = ctx.world, p = ctx.m.player;
    const from = { x: b.x, y: 1.55, z: b.z };
    b.lookT -= dt;
    if (b.lookT <= 0) {
      b.lookT = 0.25;
      let best = 18;
      b.target = null;
      for (const e of ctx.m.enemies) {
        if (e.hp <= 0 || e.state !== 'alert' || e.kind === 'target') continue;
        const d = flat(e, b);
        if (d < best && W.visible(from, { x: e.x, y: 1.3, z: e.z })) { best = d; b.target = e; }
      }
    }
    const dist = flat(b, p);
    // เดินตามแบบมีช่วงหยุด ไม่กระตุก
    if (dist > 3.8) b.follow = true;
    else if (dist < 2.4) b.follow = false;
    if (b.follow) goTo(ctx, b, p, dist > 8 ? 6 : 4.6, dt);
    // หลงไกลมาก: ย้ายมาอยู่ใกล้ผู้เล่น
    b.lostT = dist > 11 ? b.lostT + dt : 0;
    if (b.lostT > 2.5) {
      const spot = randomNear(ctx, p, 4.5);
      if (spot) { b.x = spot.x; b.z = spot.z; b.path = null; b.unstick = null; b.lostT = 0; }
    }
    b.fire -= dt;
    const t = b.target;
    if (t && t.hp > 0 && t.state === 'alert') {
      const off = turn(b, t.x, t.z, dt, 10);
      if (b.fire <= 0 && off < 0.25) {
        b.fire = rand(0.8, 1.2);
        const hit = Math.random() < 0.55;
        ctx.muzzle(b, hit, t);
        if (hit) {
          alert(t, b, 0.3);
          const floor = t.kind === 'boss' ? 1 : 0; // ปล่อยให้ผู้เล่นปิดฉากหัวหน้าเอง
          t.hp = Math.max(floor, t.hp - 16);
          if (t.hp <= 0) ctx.kill(t, 'buddy');
          else if (!t.gave && t.hp < t.max * 0.35) { t.gave = true; if (Math.random() < 0.45) ctx.surrender(t); }
        }
      }
    }
  }

  // ---------- กันตัวละครซ้อนกัน ----------
  function separate(ctx) {
    const m = ctx.m, W = ctx.world, p = m.player;
    const all = m.enemies.filter(e => e.hp > 0);
    if (m.buddy) all.push(m.buddy);
    for (const c of m.civilians) if (!c.saved) all.push({ x: c.x, z: c.z, state: 'cuffed' });
    const push = (a, dx, dz) => W.move(a, dx, dz, R, 0);
    for (let pass = 0; pass < 2; pass++) {
      for (let i = 0; i < all.length; i++) {
        const a = all[i];
        for (let j = i + 1; j < all.length; j++) {
          const b = all[j];
          if (still(a) && still(b)) continue;
          let dx = b.x - a.x, dz = b.z - a.z, d = Math.hypot(dx, dz);
          if (d >= SPACE) continue;
          if (d < 0.01) { const k = i * 2.4 + j; dx = Math.cos(k); dz = Math.sin(k); d = 1; }
          const gap = (SPACE - Math.min(d, SPACE)) / d;
          const wa = still(a) ? 0 : still(b) ? 1 : 0.5;
          push(a, -dx * gap * wa, -dz * gap * wa);
          push(b, dx * gap * (1 - wa), dz * gap * (1 - wa));
        }
        // ไม่ให้เดินทะลุผู้เล่น
        const dx = a.x - p.x, dz = a.z - p.z, d = Math.hypot(dx, dz);
        if (d < SPACE && p.y < 1.2) {
          const k = (SPACE - d) / (d || 1);
          if (!still(a)) push(a, dx * k, dz * k);
          const left = SPACE - flat(a, p);
          if (left > 0.01) { const n = flat(a, p) || 1; W.move(p, (p.x - a.x) / n * left, (p.z - a.z) / n * left, 0.3, p.y); }
        }
      }
    }
  }

  function step(ctx, dt) {
    const m = ctx.m;
    for (const e of m.enemies) {
      if (e.hp <= 0) {
        // ล้มลงหงายหลัง
        e.deadFor += dt;
        const k = Math.min(1, e.deadFor / 0.45) ** 2;
        e.group.rotation.x = -Math.PI / 2 * k;
        e.group.position.y = 0.17 * k;
        if (e.deadFor > 6) e.group.visible = false;
        continue;
      }
      if (!still(e)) enemy(ctx, e, dt);
    }
    if (m.buddy) buddy(ctx, m.buddy, dt);
    separate(ctx);
    for (const a of m.buddy ? [...m.enemies, m.buddy] : m.enemies) {
      if (a.hp <= 0) continue;
      if (!still(a)) settle(a);
      a.group.position.x = a.x;
      a.group.position.z = a.z;
    }
  }

  return { create, step, alert, noise, callOut };
})();
