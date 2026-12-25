'use strict';
// หน้าจอสถานี: เลือกอาชีพ ขึ้นเวร ร้านค้า ยศ ผลภารกิจ และการบันทึก
const UI = (() => {
  const KEY = 'siamguard.v1';
  let save = null, tab = 'duty', shift = null, timer = 0, current = null;

  const fresh = career => ({
    career, merit: 0, money: 600,
    owned: ['tawan', 'p11', 'knife', 'frag'], loadout: { 1: 'tawan', 2: 'p11', 3: 'knife', 4: 'frag' },
    upgrades: { vest: 0, helmet: 0, pouch: 0, boots: 0 }, items: { medkit: 2, nade: 2, buddy: 0 }, useBuddy: true,
    stats: { wins: 0, losses: 0, kills: 0, heads: 0, arrests: 0, saved: 0, flawless: 0, shifts: 0 },
    medals: [], daily: null, settings: { sens: 1, volume: 0.6, autofire: true, quality: 'high' },
  });
  function load() {
    try {
      const s = JSON.parse(localStorage.getItem(KEY));
      if (s && CAREERS[s.career]) return Object.assign(fresh(s.career), s);
    } catch (e) { /* ไม่มีที่เก็บข้อมูล */ }
    return null;
  }
  function persist() {
    try { localStorage.setItem(KEY, JSON.stringify(save)); } catch (e) { /* เล่นต่อได้แต่ไม่บันทึก */ }
  }

  const rankOf = merit => {
    let r = 0;
    while (r + 1 < CAREERS[save.career].ranks.length && merit >= RANK_MERIT[r + 1]) r++;
    return r;
  };
  const fmt = n => n.toLocaleString('th-TH');

  function insignia(career, i) {
    const [type, n] = CAREERS[career].badges[i];
    const star = (x, y, r, fill = '#f0c350') => {
      const pts = [];
      for (let k = 0; k < 10; k++) {
        const a = k * Math.PI / 5 - Math.PI / 2, rr = k % 2 ? r * 0.45 : r;
        pts.push((x + Math.cos(a) * rr).toFixed(1) + ',' + (y + Math.sin(a) * rr).toFixed(1));
      }
      return `<polygon points="${pts.join(' ')}" fill="${fill}"/>`;
    };
    let s = '';
    const gap = Math.min(8, 32 / n), top = n > 4 ? 8 : 15;
    if (type === 'v') for (let k = 0; k < n; k++) s += `<path d="M14 ${top + k * gap} L28 ${top + 8 + k * gap} L42 ${top + k * gap}" stroke="#f0c350" stroke-width="${Math.min(4, gap - 1.5)}" fill="none"/>`;
    if (type === 'bar') s = '<rect x="13" y="24" width="30" height="8" fill="#f0c350"/>' + star(28, 15, 7);
    if (type === 's') for (let k = 0; k < n; k++) s += star(28, 28 + (k - (n - 1) / 2) * 15, 8);
    if (type === 'c' || type === 'g') {
      s += '<path d="M17 17 L17 7 L23 12 L28 5 L33 12 L39 7 L39 17 Z" fill="#f0c350"/>';
      const count = Math.min(n, 4);
      for (let k = 0; k < count; k++) s += star(count === 1 ? 28 : 28 + (k % 2 ? 7 : -7) * (count === 3 && k === 2 ? 0 : 1), count === 1 ? 34 : count === 2 ? 34 : 28 + Math.floor(k / 2) * 12, 6);
      if (type === 'c' && n === 4) s += '<rect x="12" y="49" width="32" height="3" fill="#fff"/>';
      if (type === 'g') s += '<path d="M9 22 C4 42 18 54 28 52 C38 54 52 42 47 22" stroke="#7fd07a" stroke-width="3" fill="none"/>';
    }
    return `<svg class="insignia" viewBox="0 0 56 56" role="img" aria-label="${CAREERS[career].ranks[i][1]}"><rect x="2" y="2" width="52" height="52" rx="9" fill="${career === 'police' ? '#3a2430' : '#283a24'}" stroke="#ffffff33"/>${s}</svg>`;
  }

  // สร้าง DOM จาก HTML แล้วผูก data-do กับฟังก์ชัน
  function screen(el, html, handlers) {
    el.innerHTML = html;
    el.querySelectorAll('[data-do]').forEach(b => b.addEventListener(b.type === 'range' ? 'input' : 'click', () => {
      Sound.init();
      handlers[b.dataset.do](b.dataset.id, b);
    }));
  }
  const modal = (html, handlers) => { $('modal').classList.remove('hidden'); screen($('modal'), `<div class="dialog">${html}</div>`, handlers); };
  const closeModal = () => { $('modal').classList.add('hidden'); $('modal').innerHTML = ''; };

  function careerScreen() {
    const cards = Object.entries(CAREERS).map(([id, c]) => `
      <div class="card career"><div class="big">${c.icon}</div><h3>สมัครเป็น${c.name}</h3>
      <p>เริ่มที่ยศ <b>${c.ranks[0][1]}</b> ไต่ถึง <b>${c.ranks[c.ranks.length - 1][1]}</b><br>${c.perk}</p>
      <button class="primary" data-do="join" data-id="${id}">เลือก${c.name}</button></div>`).join('');
    screen($('menu'), `<div class="wrap"><h1>SIAM GUARD</h1><p class="sub">เวรปฏิบัติการ · เกมยิงมุมมองบุคคลที่หนึ่ง</p><div class="cards">${cards}</div></div>`, {
      join: id => { save = fresh(id); persist(); shift = null; tab = 'duty'; station(); },
    });
  }

  function daily() {
    const today = new Date().toDateString();
    if (!save.daily || save.daily.date !== today) save.daily = { date: today, progress: {}, claimed: [] };
    return save.daily;
  }

  // ---------- สถานี ----------
  function station() {
    const c = CAREERS[save.career], r = rankOf(save.merit), max = r === c.ranks.length - 1;
    const pct = max ? 100 : (save.merit - RANK_MERIT[r]) / (RANK_MERIT[r + 1] - RANK_MERIT[r]) * 100;
    const tabs = [['duty', '🚨 ขึ้นเวร'], ['shop', '🔫 คลังแสง'], ['rank', '⭐ ยศ'], ['record', '📋 ผลงาน'], ['settings', '⚙ ตั้งค่า']];
    const body = { duty: dutyTab, shop: shopTab, rank: rankTab, record: recordTab, settings: settingsTab }[tab](r);
    const scroll = $('menu').scrollTop;
    screen($('menu'), `<div class="wrap">
      <div class="profile">${insignia(save.career, r)}
        <div class="info"><b>${c.icon} ${c.ranks[r][0]} · ${c.ranks[r][1]}</b>
          <div class="meter"><b style="width:${pct}%"></b></div>
          <span class="muted">${max ? 'ยศสูงสุดแล้ว · ผลงาน ' + fmt(save.merit) : `ผลงาน ${fmt(save.merit)} / ${fmt(RANK_MERIT[r + 1])} → ${c.ranks[r + 1][0]}`}</span></div>
        <div class="money">฿ ${fmt(save.money)}</div></div>
      <div class="tabs">${tabs.map(([id, n]) => `<button data-do="tab" data-id="${id}" class="${tab === id ? 'on' : ''}">${n}</button>`).join('')}</div>
      ${body}</div>`, handlers);
    $('menu').scrollTop = scroll;
  }

  function newIncident() {
    const r = rankOf(save.merit);
    const used = new Set(shift.list.map(x => x.inc));
    let pool = INCIDENTS.filter(i => (i.career === save.career || i.career === 'both') && i.rank <= r && !used.has(i));
    // ยศสูงขึ้นจะได้งานใหญ่ขึ้น
    const hard = pool.filter(i => i.rank >= r - 5);
    if (hard.length > 2 && Math.random() < 0.7) pool = hard;
    if (pool.length) shift.list.push({ inc: pick(pool), left: Math.round(rand(60, 150)) });
  }
  function fillBoard() { while (shift.list.length < 3) { const n = shift.list.length; newIncident(); if (shift.list.length === n) break; } }

  function tick() {
    if (!shift || current || Ceremony.active || !$('modal').classList.contains('hidden')) return;
    let changed = false;
    shift.list = shift.list.filter(x => --x.left > 0 || !(changed = true));
    if (changed || shift.list.length < 3) { fillBoard(); Sound.radio(); if (tab === 'duty') station(); return; }
    shift.list.forEach((x, i) => { const el = $('left' + i); if (el) el.textContent = x.left; });
  }

  function dutyTab() {
    const d = daily();
    const quests = DAILIES.map(q => {
      const v = Math.min(q.goal, d.progress[q.id] || 0), got = d.claimed.includes(q.id);
      return `<div class="card"><h3>${q.name}</h3><p>${v} / ${q.goal} · รางวัล ${q.merit} ผลงาน, ฿${q.money}</p><div class="meter"><b style="width:${v / q.goal * 100}%"></b></div>${got ? '<p>✅ รับแล้ว</p>' : ''}</div>`;
    }).join('');
    const dailyHtml = `<h2>เป้าหมายประจำวัน</h2><div class="cards">${quests}</div>`;
    if (!shift) {
      return `<div class="card career"><h3>ยังไม่ได้เข้าเวร</h3>
        <p>เข้าเวรเพื่อรอรับแจ้งเหตุ ทำภารกิจสำเร็จต่อเนื่องในเวรเดียวกันจะได้โบนัสผลงานเพิ่มครั้งละ 10% (สูงสุด 50%)</p>
        <button class="primary" data-do="startShift">📻 ลงชื่อเข้าเวร</button></div>${dailyHtml}`;
    }
    const list = shift.list.map((x, i) => {
      const n = x.inc;
      return `<div class="card incident u${n.urg}"><div class="row"><span class="tag">${['', 'ทั่วไป', 'เร่งด่วน', 'ฉุกเฉิน'][n.urg]}</span><span class="muted">หมดเวลารับใน <b id="left${i}">${x.left}</b> วิ</span></div>
        <h3>${n.title}</h3><p>📍 ${MAPS[n.map].name}<br>${n.desc}</p><p>🎖 ${n.merit} ผลงาน · ฿${fmt(n.money)}</p>
        <button class="primary" data-do="accept" data-id="${i}">รับแจ้งเหตุ</button></div>`;
    }).join('');
    const buddy = save.items.buddy ? `<button data-do="buddy">${save.useBuddy ? '✅' : '⬜'} พาคู่หูไปด้วย (มี ${save.items.buddy})</button>` : '';
    return `<div class="row"><b>📻 เวรที่ ${save.stats.shifts + 1} · สำเร็จ ${shift.done} เหตุ · โบนัสต่อเนื่อง +${Math.min(shift.streak, 5) * 10}%</b>
      <span>${buddy} <button class="danger" data-do="endShift">ออกเวร</button></span></div>
      <h2>เหตุที่รับแจ้ง</h2><div class="cards">${list}</div>${dailyHtml}`;
  }

  function shopTab(r) {
    const c = CAREERS[save.career];
    const need = rank => c.ranks[Math.min(rank, c.ranks.length - 1)][0];
    const slotNames = { 1: 'อาวุธหลัก', 2: 'อาวุธรอง', 3: 'อาวุธประชิด', 4: 'อาวุธขว้าง' };
    let html = '';
    for (const s of [1, 2, 3, 4]) {
      html += `<h2>${slotNames[s]}</h2><div class="cards">` + Object.entries(WEAPONS).filter(([, w]) => w.slot === s).map(([id, w]) => {
        const owned = save.owned.includes(id), on = save.loadout[s] === id;
        const stats = w.mag ? `แรง ${w.dmg}${w.pellets ? '×' + w.pellets : ''} · แม็ก ${w.mag} · ${Math.round(60 / w.rate)} นัด/นาที` : w.melee ? `แรง ${w.dmg}` : w.nade === 'frag' ? `แรงระเบิด ${w.dmg}` : 'คนร้ายมึนงง สั่งให้ยอมจำนนง่าย';
        const btn = on ? '<button disabled>กำลังใช้</button>' : owned ? `<button data-do="equip" data-id="${id}">สวมใส่</button>`
          : r < w.rank ? `<button disabled>🔒 ยศ ${need(w.rank)}</button>`
            : `<button data-do="buy" data-id="${id}" ${save.money < w.price ? 'disabled' : ''}>ซื้อ ฿${fmt(w.price)}</button>`;
        return `<div class="card"><h3>${w.name}</h3><p>${w.type}<br>${stats}</p>${btn}</div>`;
      }).join('') + '</div>';
    }
    html += '<h2>อุปกรณ์ถาวร</h2><div class="cards">' + Object.entries(UPGRADES).map(([id, u]) => {
      const lv = save.upgrades[id];
      const btn = lv >= u.max ? '<button disabled>สูงสุดแล้ว</button>' : r < u.rank[lv] ? `<button disabled>🔒 ยศ ${need(u.rank[lv])}</button>`
        : `<button data-do="upgrade" data-id="${id}" ${save.money < u.price[lv] ? 'disabled' : ''}>อัปเกรด ฿${fmt(u.price[lv])}</button>`;
      return `<div class="card"><h3>${u.name} (${lv}/${u.max})</h3><p>${u.desc}</p>${btn}</div>`;
    }).join('') + '</div>';
    html += '<h2>ของใช้สิ้นเปลือง</h2><div class="cards">' + Object.entries(CONSUMABLES).map(([id, i]) => {
      const n = save.items[id];
      const btn = r < (i.rank || 0) ? `<button disabled>🔒 ยศ ${need(i.rank)}</button>` : `<button data-do="item" data-id="${id}" ${n >= i.max || save.money < i.price ? 'disabled' : ''}>ซื้อ ฿${fmt(i.price)}</button>`;
      return `<div class="card"><h3>${i.name} (${n}/${i.max})</h3><p>${i.desc}</p>${btn}</div>`;
    }).join('') + '</div>';
    return html;
  }

  function rankTab(r) {
    const replay = r ? '<p style="margin-bottom:10px"><button class="primary" data-do="replay">🎬 ชมพิธีประดับยศล่าสุด</button></p>' : '';
    return replay + '<div class="ranklist">' + CAREERS[save.career].ranks.map(([ab, full], i) =>
      `<div class="rankrow ${i === r ? 'now' : i > r ? 'locked' : ''}">${insignia(save.career, i)}<div><b>${ab}</b> ${full}<br><span class="muted">ผลงาน ${fmt(RANK_MERIT[i])}</span></div></div>`).join('') + '</div>';
  }

  function recordTab() {
    const s = save.stats;
    const rows = [['ภารกิจสำเร็จ', s.wins], ['ภารกิจล้มเหลว', s.losses], ['วิสามัญคนร้าย', s.kills], ['เฮดช็อต', s.heads], ['จับกุม', s.arrests], ['ช่วยตัวประกัน', s.saved], ['เข้าเวรครบ', s.shifts]];
    return `<div class="cards">${rows.map(([n, v]) => `<div class="card"><p>${n}</p><h3>${fmt(v)}</h3></div>`).join('')}</div>
      <h2>เหรียญเกียรติยศ</h2><div class="cards">${MEDALS.map(m => `<div class="card" style="opacity:${save.medals.includes(m.id) ? 1 : 0.45}"><h3>${save.medals.includes(m.id) ? '🏅' : '🔒'} ${m.name}</h3><p>${m.desc} · ฿${m.money}</p></div>`).join('')}</div>`;
  }

  function settingsTab() {
    const s = save.settings;
    return `<div class="cards">
      <div class="card"><h3>ความไวการหันมอง</h3><input type="range" min="0.3" max="2.5" step="0.1" value="${s.sens}" data-do="sens" aria-label="ความไว"></div>
      <div class="card"><h3>คุณภาพกราฟิก</h3><p>เลือก "ลื่น" หากเครื่องกระตุก (ปิดเงาและลดความละเอียด)</p><button data-do="quality">${s.quality === 'low' ? '⚡ ลื่น' : '✨ สวย'}</button></div>
      <div class="card"><h3>ระดับเสียง</h3><input type="range" min="0" max="1" step="0.05" value="${s.volume}" data-do="volume" aria-label="เสียง"></div>
      <div class="card"><h3>ยิงอัตโนมัติ (มือถือ)</h3><p>ยิงเองเมื่อเป้าทับคนร้าย</p><button data-do="autofire">${s.autofire ? '✅ เปิด' : '⬜ ปิด'}</button></div>
      <div class="card"><h3>เริ่มใหม่ / เปลี่ยนอาชีพ</h3><p>ข้อมูลยศ เงิน และอาวุธทั้งหมดจะถูกลบ</p><button class="danger" data-do="reset">ลบข้อมูล</button></div></div>
      <h2>วิธีควบคุม</h2><div class="card"><p><b>PC:</b> WASD เดิน · Shift วิ่ง · เมาส์ซ้ายยิง · เมาส์ขวาเล็ง · R บรรจุ · Space กระโดด · C ย่อ · 1-4 / ล้อเมาส์ เปลี่ยนอาวุธ · G ระเบิด · E (ค้าง) ใช้/จับกุม · Q สั่งหยุด · H ยา · Esc หรือ P หยุดเกม<br>
      <b>มือถือ:</b> จอยซ้ายเดิน (ดันสุดเลยขอบเพื่อวิ่ง) · ลากจอเพื่อหันมอง · ปุ่มด้านขวาสำหรับคำสั่งต่าง ๆ · แตะชื่ออาวุธเพื่อเปลี่ยน</p></div>`;
  }

  const handlers = {
    tab: id => { tab = id; $('menu').scrollTop = 0; station(); },
    startShift: () => { shift = { list: [], streak: 0, done: 0, merit: 0, money: 0 }; fillBoard(); Sound.siren(); station(); },
    endShift: () => {
      const s = shift, bonus = s.done >= 3 ? s.done * 25 : 0;
      shift = null;
      if (s.done) save.stats.shifts++;
      const before = rankOf(save.merit);
      save.merit += bonus;
      persist();
      modal(`<h2>สรุปการออกเวร</h2><table><tr><td>เหตุที่ระงับสำเร็จ</td><td>${s.done}</td></tr><tr><td>ผลงานที่ได้</td><td>${fmt(s.merit)}</td></tr><tr><td>เงินที่ได้</td><td>฿${fmt(s.money)}</td></tr><tr><td>โบนัสครบเวร (3 เหตุขึ้นไป)</td><td>+${bonus} ผลงาน</td></tr></table>
        <div class="row"><button class="primary" data-do="ok">ตกลง</button></div>`, { ok: () => { closeModal(); promotion(before); } });
      station();
    },
    replay: () => { const r = rankOf(save.merit); ceremony(r - 1, r, station); },
    buddy: () => { save.useBuddy = !save.useBuddy; persist(); station(); },
    accept: i => {
      const entry = shift.list[+i];
      if (!entry) return;
      shift.list.splice(+i, 1);
      begin(entry.inc);
    },
    buy: id => {
      const w = WEAPONS[id];
      if (save.money < w.price) return;
      save.money -= w.price;
      save.owned.push(id);
      save.loadout[w.slot] = id;
      Sound.pick(); persist(); station();
    },
    equip: id => { save.loadout[WEAPONS[id].slot] = id; persist(); station(); },
    upgrade: id => {
      const price = UPGRADES[id].price[save.upgrades[id]];
      if (save.money < price) return;
      save.money -= price;
      save.upgrades[id]++;
      Sound.pick(); persist(); station();
    },
    item: id => {
      const i = CONSUMABLES[id];
      if (save.money < i.price || save.items[id] >= i.max) return;
      save.money -= i.price;
      save.items[id]++;
      Sound.pick(); persist(); station();
    },
    sens: (_, el) => { save.settings.sens = +el.value; persist(); },
    volume: (_, el) => { save.settings.volume = +el.value; Sound.setVolume(+el.value); persist(); },
    autofire: () => { save.settings.autofire = !save.settings.autofire; persist(); station(); },
    quality: () => { save.settings.quality = save.settings.quality === 'low' ? 'high' : 'low'; persist(); station(); },
    reset: () => modal('<h2>ลบข้อมูลทั้งหมด?</h2><p class="muted">กู้คืนไม่ได้</p><div class="row"><button data-do="no">ยกเลิก</button><button class="danger" data-do="yes">ลบ</button></div>', {
      no: closeModal,
      yes: () => { closeModal(); try { localStorage.removeItem(KEY); } catch (e) { /* ไม่มีที่เก็บ */ } save = null; shift = null; careerScreen(); },
    }),
  };

  // ---------- ภารกิจ ----------
  function begin(incident) {
    const buddy = save.useBuddy && save.items.buddy > 0;
    if (buddy) save.items.buddy--;
    current = incident;
    persist();
    Game.start({
      incident, career: save.career, rank: rankOf(save.merit), loadout: save.loadout, upgrades: save.upgrades,
      items: save.items, settings: save.settings, buddy,
    });
  }

  function onPause() {
    modal('<h2>พักภารกิจ</h2><div class="row"><button class="primary" data-do="resume">เล่นต่อ</button><button class="danger" data-do="quit">ยกเลิกภารกิจ</button></div>', {
      resume: () => { closeModal(); Game.resume(); },
      quit: () => { closeModal(); Game.abort(); },
    });
  }

  function onEnd(res) {
    const inc = res.incident, st = res.stats, s = save.stats, d = daily();
    current = null;
    const before = rankOf(save.merit);
    save.items.medkit = res.medkits;
    save.items.nade = res.nades;
    for (const k of ['kills', 'heads', 'arrests', 'saved']) s[k] += st[k];
    for (const k of ['arrests', 'heads']) d.progress[k] = (d.progress[k] || 0) + st[k];

    const lines = [];
    let merit = 0, money = 0;
    const add = (name, me, mo = 0) => { if (me || mo) { lines.push([name, me, mo]); merit += me; money += mo; } };
    if (res.win) {
      s.wins++;
      d.progress.wins = (d.progress.wins || 0) + 1;
      add('ภารกิจสำเร็จ', inc.merit, inc.money);
      add(`จับกุม ${st.arrests} คน`, st.arrests * (save.career === 'police' ? 25 : 18), st.arrests * 80);
      add(`เฮดช็อต ${st.heads} ครั้ง`, st.heads * 5, st.heads * 20);
      add(`ช่วยตัวประกัน ${st.saved} คน`, st.saved * 20);
      if (st.damage === 0) { s.flawless++; add('ไม่ได้รับบาดเจ็บ', 30, 200); }
      if (shift) {
        add('โบนัสทำต่อเนื่อง', Math.round(inc.merit * Math.min(shift.streak, 5) * 0.1));
        shift.streak++;
        shift.done++;
      }
      add('หัก: ใช้กำลังเกินกว่าเหตุ', -Math.min(merit, st.excess * 15));
    } else {
      s.losses++;
      if (shift) shift.streak = 0;
      if (!res.aborted && !st.civHit) add('ค่าปฏิบัติงาน', st.arrests * 10, 80);
    }
    save.merit += merit;
    save.money += money;
    if (shift) { shift.merit += merit; shift.money += money; }

    for (const q of DAILIES) {
      if (!d.claimed.includes(q.id) && (d.progress[q.id] || 0) >= q.goal) {
        d.claimed.push(q.id);
        save.merit += q.merit; save.money += q.money;
        lines.push(['เป้าหมายรายวัน: ' + q.name, q.merit, q.money]);
      }
    }
    for (const md of MEDALS) {
      if (!save.medals.includes(md.id) && md.test(s)) {
        save.medals.push(md.id);
        save.money += md.money;
        lines.push(['🏅 เหรียญ ' + md.name, 0, md.money]);
      }
    }
    // ให้มีระเบิดและยาขั้นต่ำเสมอ
    save.items.medkit = Math.max(save.items.medkit, 1);
    save.items.nade = Math.max(save.items.nade, 1);
    persist();
    tab = 'duty';
    station();
    modal(`<h2>${res.win ? '✅ ภารกิจสำเร็จ' : '❌ ภารกิจล้มเหลว'}</h2><p class="muted">${inc.title}${res.reason ? ' · ' + res.reason : ''}</p>
      <table>${lines.map(([n, me, mo]) => `<tr><td>${n}</td><td>${me ? (me > 0 ? '+' : '') + me + ' ผลงาน' : ''} ${mo ? '฿' + fmt(mo) : ''}</td></tr>`).join('')}</table>
      <div class="row">${res.win ? '' : '<button data-do="retry">ลองอีกครั้ง</button>'}<button class="primary" data-do="ok">กลับสถานี</button></div>`, {
      ok: () => { closeModal(); promotion(before); },
      retry: () => { closeModal(); promotion(before, () => begin(inc)); },
    });
  }

  // เลื่อนยศ: จ่ายรางวัลก่อน แล้วเล่นฉากพิธี
  function promotion(before, then) {
    const r = rankOf(save.merit);
    if (r <= before) { if (then) then(); return; }
    save.money += (r - before) * 500;
    persist();
    station();
    ceremony(before, r, () => {
      modal(`<h2>🎉 ได้รับเลื่อนยศ</h2>${insignia(save.career, r)}<h2>${CAREERS[save.career].ranks[r][1]}</h2>
        <p class="muted">เงินรางวัล ฿${fmt((r - before) * 500)} และปลดล็อกของใหม่ในคลังแสง</p><div class="row"><button class="primary" data-do="ok">ตกลง</button></div>`,
      { ok: () => { closeModal(); station(); if (then) then(); } });
    });
  }
  function ceremony(from, to, onDone) {
    Ceremony.play({ career: save.career, from, to, onDone });
  }

  function boot(data) {
    Game.init({ onEnd, onPause });
    save = (data && data.save) || load();
    if (save) { Sound.setVolume(save.settings.volume); station(); } else careerScreen();
    timer = setInterval(tick, 1000);
    addEventListener('pointerdown', () => Sound.init(), { once: true });
  }

  const hot = window.claude && window.claude.hot;
  if (hot && hot.snapshot) hot.snapshot(() => ({ save }));
  if (hot && hot.ready) hot.ready(boot); else boot((hot && hot.data) || {});

  return { get save() { return save; }, handlers, station, rankOf, insignia };
})();
