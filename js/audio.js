'use strict';
// เสียงสังเคราะห์ด้วย WebAudio ไม่ต้องมีไฟล์เสียง
const Sound = (() => {
  let ctx, master, noiseBuf, volume = 0.6;
  function init() {
    try {
      if (!ctx) {
        ctx = new (window.AudioContext || window.webkitAudioContext)();
        master = ctx.createGain();
        master.gain.value = volume;
        master.connect(ctx.destination);
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === 'suspended') ctx.resume();
    } catch (e) { ctx = null; }
  }
  function env(vol, dur, delay) {
    const g = ctx.createGain(), t = ctx.currentTime + (delay || 0);
    g.gain.setValueAtTime(Math.max(vol, 0.001), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    g.connect(master);
    return g;
  }
  function noise(vol, dur, freq, delay) {
    if (!ctx) return;
    const s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noiseBuf; f.type = 'lowpass'; f.frequency.value = freq;
    s.connect(f); f.connect(env(vol, dur, delay));
    const t = ctx.currentTime + (delay || 0);
    s.start(t, Math.random() * 0.4); s.stop(t + dur);
  }
  function tone(freq, vol, dur, type, delay, to) {
    if (!ctx) return;
    const o = ctx.createOscillator(), t = ctx.currentTime + (delay || 0);
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
    o.connect(env(vol, dur, delay));
    o.start(t); o.stop(t + dur);
  }
  return {
    init,
    setVolume(v) { volume = v; if (master) master.gain.value = v; },
    shot(w) {
      const big = w.dmg > 50 || w.pellets;
      noise(big ? 0.9 : 0.5, big ? 0.35 : 0.14, big ? 2200 : 3800);
      tone(big ? 130 : 190, 0.3, 0.1, 'square', 0, 50);
    },
    enemyShot(dist) { const v = Math.max(0.05, 0.35 - dist * 0.008); noise(v, 0.16, 1800); },
    reload() { noise(0.25, 0.05, 2500); noise(0.3, 0.06, 1500, 0.3); },
    swing() { noise(0.2, 0.12, 900); },
    hit() { tone(900, 0.15, 0.05, 'square'); },
    head() { tone(1500, 0.25, 0.12, 'triangle'); },
    hurt() { tone(160, 0.35, 0.2, 'sawtooth', 0, 80); },
    boom() { noise(1, 0.9, 700); tone(80, 0.6, 0.6, 'sine', 0, 30); },
    cuff() { noise(0.25, 0.04, 5000); noise(0.25, 0.04, 5000, 0.12); },
    pick() { tone(660, 0.2, 0.1); tone(990, 0.2, 0.15, 'sine', 0.09); },
    shout() { tone(320, 0.25, 0.12, 'sawtooth'); tone(260, 0.25, 0.18, 'sawtooth', 0.13); },
    radio() { noise(0.12, 0.08, 4000); tone(1200, 0.08, 0.08, 'square', 0.08); tone(900, 0.08, 0.1, 'square', 0.18); },
    beep() { tone(1800, 0.12, 0.07, 'square'); },
    siren() { for (let i = 0; i < 4; i++) tone(i % 2 ? 700 : 950, 0.1, 0.25, 'triangle', i * 0.25); },
    drum() { for (let i = 0; i < 22; i++) noise(0.1 + i * 0.008, 0.07, 900, i * 0.09); },
    fanfare() {
      [[392, 0, 0.18], [392, 0.2, 0.18], [392, 0.4, 0.18], [523, 0.6, 0.5], [659, 1.1, 0.3], [523, 1.4, 0.3], [784, 1.7, 1.1]].forEach(([f, d, len]) => {
        tone(f, 0.22, len, 'sawtooth', d); tone(f / 2, 0.16, len, 'triangle', d);
      });
      noise(0.5, 0.6, 5000, 1.7);
    },
    win() { [523, 659, 784, 1046].forEach((f, i) => tone(f, 0.25, 0.3, 'triangle', i * 0.13)); },
    lose() { [392, 330, 262].forEach((f, i) => tone(f, 0.25, 0.4, 'triangle', i * 0.2)); },
  };
})();
