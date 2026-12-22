// audio.js — everything you hear is synthesized in the browser (no assets).
export const SFX = (() => {
  let ctx = null, master = null, noiseBuf = null, revIn = null, ready = false;
  let ambGain = null, heartTimer = 0;

  function makeNoise(c) {
    const len = Math.floor(c.sampleRate * 1.0);
    const buf = c.createBuffer(1, len, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  function makeImpulse(c) {
    const len = Math.floor(c.sampleRate * 0.55);
    const buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (t < 0.004 ? 0.2 : 1);
      }
    }
    return buf;
  }

  function init() {
    if (ready) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.85;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16;
    comp.knee.value = 12;
    comp.ratio.value = 7;
    master.connect(comp).connect(ctx.destination);

    const conv = ctx.createConvolver();
    conv.buffer = makeImpulse(ctx);
    revIn = ctx.createGain();
    revIn.gain.value = 0.32;
    revIn.connect(conv).connect(master);

    noiseBuf = makeNoise(ctx);

    // wind bed
    const amb = ctx.createBufferSource();
    amb.buffer = noiseBuf;
    amb.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 340;
    ambGain = ctx.createGain();
    ambGain.gain.value = 0.035;
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.09;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.02;
    lfo.connect(lfoGain).connect(ambGain.gain);
    amb.connect(lp).connect(ambGain).connect(master);
    amb.start(); lfo.start();
    ready = true;
  }

  function resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); }

  function panNode(p) {
    if (!ctx.createStereoPanner) return null;
    const n = ctx.createStereoPanner();
    n.pan.value = Math.max(-1, Math.min(1, p || 0));
    return n;
  }

  function burst(o) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.playbackRate.value = o.rate || 1;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.value = o.freq || 900;
    f.Q.value = o.q || 1.2;
    const g = ctx.createGain();
    const t = ctx.currentTime + (o.delay || 0);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol), t + (o.attack || 0.004));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    const pan = panNode(o.pan);
    const out = pan || master;
    src.connect(f).connect(g).connect(out);
    if (o.rev) g.connect(revIn);
    src.start(t);
    src.stop(t + o.dur + 0.05);
  }

  function tone(o) {
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    const g = ctx.createGain();
    const t = ctx.currentTime + (o.delay || 0);
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.f1), t + o.dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, o.vol), t + (o.attack || 0.006));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    const pan = panNode(o.pan);
    const out = pan || master;
    osc.connect(g).connect(out);
    if (o.rev) g.connect(revIn);
    osc.start(t);
    osc.stop(t + o.dur + 0.05);
  }

  // distance → volume, brightness and delay (sound travels, so far shots land late)
  const fall = (d) => Math.max(0, Math.min(1, 1 - d / 1400));
  const bright = (d) => Math.max(700, 9000 - d * 6);
  const delay = (d) => Math.min(0.55, d / 2200);

  return {
    init, resume,
    get ok() { return ready; },

    shot(kind, d = 0, pan = 0, mine = false) {
      if (!ready) return;
      const cfg = {
        pistol: { freq: 1700, dur: 0.11, f0: 200, f1: 60, body: 0.9 },
        smg: { freq: 2300, dur: 0.07, f0: 250, f1: 90, body: 0.6 },
        shotgun: { freq: 900, dur: 0.2, f0: 120, f1: 38, body: 1.25 },
        rifle: { freq: 1400, dur: 0.15, f0: 170, f1: 48, body: 1.05 },
      }[kind] || { freq: 1700, dur: 0.11, f0: 200, f1: 60, body: 0.9 };
      const v = mine ? 0.55 : fall(d) * 0.4;
      if (v <= 0.012) return;
      const dl = mine ? 0 : delay(d);
      burst({ vol: v, dur: cfg.dur, freq: Math.min(cfg.freq, bright(d)), q: 0.85, pan, rate: 1 + Math.random() * 0.18, delay: dl, rev: true });
      tone({ type: 'triangle', f0: cfg.f0, f1: cfg.f1, dur: cfg.dur * 1.5, vol: v * cfg.body, pan, delay: dl });
      // crack + tail
      burst({ vol: v * 0.5, dur: 0.03, freq: 5200, type: 'highpass', pan, delay: dl });
      if (!mine) burst({ vol: v * 0.22, dur: 0.42, freq: 900, type: 'lowpass', pan, delay: dl + 0.05, rev: true });
    },

    impact(pan = 0, d = 0) {
      if (!ready) return;
      const v = fall(d) * 0.16;
      if (v < 0.01) return;
      burst({ vol: v, dur: 0.05, freq: 3200, type: 'highpass', pan, delay: delay(d) });
      tone({ type: 'square', f0: 900, f1: 300, dur: 0.05, vol: v * 0.4, pan });
    },

    hit(pan) { if (!ready) return; tone({ type: 'square', f0: 1600, f1: 950, dur: 0.05, vol: 0.17, pan }); },
    flesh(pan) { if (!ready) return; burst({ vol: 0.17, dur: 0.1, freq: 430, type: 'lowpass', pan }); },
    hurt(pan) { if (!ready) return; tone({ type: 'sawtooth', f0: 280, f1: 80, dur: 0.24, vol: 0.24, pan }); },
    down(pan) {
      if (!ready) return;
      tone({ type: 'sine', f0: 320, f1: 55, dur: 0.75, vol: 0.3, pan });
      burst({ vol: 0.15, dur: 0.32, freq: 250, type: 'lowpass', pan });
    },
    death(pan) {
      if (!ready) return;
      burst({ vol: 0.32, dur: 0.45, freq: 170, type: 'lowpass', pan, rev: true });
      tone({ type: 'sine', f0: 130, f1: 38, dur: 0.65, vol: 0.26, pan });
    },
    pickup() { if (!ready) return; tone({ type: 'sine', f0: 720, f1: 1080, dur: 0.1, vol: 0.12 }); tone({ type: 'sine', f0: 1080, f1: 1440, dur: 0.09, vol: 0.08, delay: 0.07 }); },
    step(pan, d = 0) {
      if (!ready) return;
      const v = fall(d) * 0.07;
      if (v < 0.008) return;
      burst({ vol: v, dur: 0.07, freq: 300 + Math.random() * 120, type: 'lowpass', pan, delay: delay(d), rate: 0.8 + Math.random() * 0.5 });
    },
    dry() { if (!ready) return; burst({ vol: 0.1, dur: 0.05, freq: 3200, type: 'highpass' }); },
    reload() { if (!ready) return; burst({ vol: 0.1, dur: 0.04, freq: 1800, type: 'bandpass' }); setTimeout(() => { if (ready) burst({ vol: 0.12, dur: 0.05, freq: 1200, type: 'bandpass' }); }, 160); },
    siren() {
      if (!ready) return;
      [0, 0.42, 0.84].forEach((dl) => {
        tone({ type: 'sine', f0: 380, f1: 760, dur: 0.42, vol: 0.1, delay: dl, rev: true });
        tone({ type: 'sine', f0: 760, f1: 380, dur: 0.42, vol: 0.09, delay: dl + 0.21, rev: true });
      });
    },
    click() { if (!ready) return; tone({ type: 'square', f0: 1200, f1: 700, dur: 0.03, vol: 0.06 }); },
    win() {
      if (!ready) return;
      [523, 659, 784, 1046, 1318].forEach((f, i) => setTimeout(() => tone({ type: 'triangle', f0: f, dur: 0.4, vol: 0.16, rev: true }), i * 110));
    },
    lose() {
      if (!ready) return;
      [392, 330, 262, 196].forEach((f, i) => setTimeout(() => tone({ type: 'triangle', f0: f, dur: 0.45, vol: 0.14, rev: true }), i * 150));
    },
    hum(level) {
      if (!ready || !ambGain) return;
      ambGain.gain.setTargetAtTime(0.03 + Math.max(0, Math.min(0.09, level)), ctx.currentTime, 0.5);
    },
    heart(on) {
      if (!ready) return;
      if (!on) { clearInterval(heartTimer); heartTimer = 0; return; }
      if (heartTimer) return;
      heartTimer = setInterval(() => {
        if (!ready) return;
        tone({ type: 'sine', f0: 62, f1: 40, dur: 0.16, vol: 0.22 });
        setTimeout(() => { if (ready) tone({ type: 'sine', f0: 54, f1: 34, dur: 0.2, vol: 0.16 }); }, 190);
      }, 900);
    },
  };
})();
