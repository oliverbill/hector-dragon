// Audio: every sound and the score are synthesized here with the Web Audio API. No files.
import { clamp } from './gfx.js';
import { SHOUTS } from './voices.js';

const hz = m => 440 * Math.pow(2, (m - 69) / 12);

// ---- Score. Two themes that share a key centre (D) so the fight can break in on any beat. ----
// Chords are MIDI notes; melodies are [step, note, length] in 16ths over the loop.
const VALLEY = {
  bpm: 92,
  chords: [[50, 57, 62, 66], [49, 57, 61, 64], [47, 54, 59, 62], [43, 55, 59, 62], [50, 57, 62, 66], [42, 54, 57, 61], [43, 55, 59, 64], [45, 52, 57, 61]],
  tune: [[0, 74, 6], [6, 76, 2], [8, 78, 6], [14, 81, 2], [16, 81, 8], [24, 78, 4], [28, 76, 4], [32, 74, 6], [38, 73, 2], [40, 74, 4], [44, 78, 4], [48, 76, 12],
    [64, 78, 6], [70, 81, 2], [72, 83, 6], [78, 85, 2], [80, 86, 8], [88, 85, 4], [92, 81, 4], [96, 83, 6], [102, 81, 2], [104, 78, 4], [108, 76, 4], [112, 76, 6], [118, 78, 2], [120, 73, 8]],
};
const FIGHT = {
  bpm: 146,
  chords: [[38, 50, 53, 57], [38, 50, 53, 57], [34, 46, 53, 58], [36, 48, 55, 60], [38, 50, 53, 57], [43, 50, 55, 58], [34, 46, 53, 58], [33, 45, 52, 61]],
  bass: [0, 0, 12, 0, 0, 10, 0, 7, 0, 0, 12, 0, 3, 0, 7, 10],
  tune: [[0, 62, 3], [3, 65, 3], [6, 69, 6], [12, 67, 2], [14, 65, 2], [16, 64, 3], [19, 65, 3], [22, 62, 10], [32, 62, 3], [35, 65, 3], [38, 70, 6], [44, 69, 2], [46, 67, 2], [48, 67, 4], [52, 72, 4], [56, 70, 8],
    [64, 69, 3], [67, 74, 3], [70, 77, 6], [76, 76, 2], [78, 74, 2], [80, 74, 6], [86, 70, 6], [92, 67, 4], [96, 65, 3], [99, 70, 3], [102, 74, 6], [108, 72, 4], [112, 73, 8], [120, 76, 4], [124, 69, 4]],
};

const BOSS = {
  bpm: 126,
  chords: [[38, 50, 53, 57], [39, 51, 55, 58], [38, 50, 53, 57], [36, 48, 51, 55], [34, 46, 50, 53], [36, 48, 51, 55], [39, 51, 55, 58], [33, 45, 49, 52]],
  bass: [0, 0, 0, 12, 0, 0, 1, 0, 0, 0, 0, 12, 7, 0, 6, 1],
  tune: [[0, 50, 8], [8, 51, 4], [12, 50, 4], [16, 55, 12], [28, 51, 4], [32, 57, 8], [40, 58, 4], [44, 57, 4], [48, 55, 6], [54, 51, 10], [64, 62, 6], [70, 61, 2], [72, 58, 8], [80, 60, 6], [86, 58, 2], [88, 55, 8], [96, 63, 8], [104, 62, 4], [108, 58, 4], [112, 57, 10], [122, 49, 6]],
};
const THEMES = { valley: VALLEY, fight: FIGHT, boss: BOSS };

export class Audio {
  constructor() { this.ctx = null; this.musicVol = 0.8; this.sfxVol = 0.9; this.muted = false; this.theme = null; this.count = {}; }

  // Must be called from a click, tap or key press.
  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
    const c = this.ctx = new AC({ latencyHint: 'interactive' });
    this.master = c.createGain(); const lim = c.createDynamicsCompressor(); lim.threshold.value = -14; lim.ratio.value = 6; lim.attack.value = 0.004; lim.release.value = 0.18;
    this.meterNode = c.createAnalyser(); this.meterNode.fftSize = 2048; const clip = c.createWaveShaper(), curve = new Float32Array(1025); for (let i = 0; i <= 1024; i++) { const x = (i / 512 - 1) * 1; curve[i] = Math.tanh(x * 1.6) / Math.tanh(1.6) * 0.95; } clip.curve = curve; const trim = c.createGain(); trim.gain.value = 0.6;
    this.master.connect(lim).connect(trim).connect(clip).connect(this.meterNode).connect(c.destination);
    this.music = c.createGain(); this.sfx = c.createGain(); this.duck = c.createGain(); this.music.connect(this.duck).connect(this.master); this.sfx.connect(this.master);
    // noise, and a hall built from decaying noise
    const L = c.sampleRate * 2, nb = this.noiseBuf = c.createBuffer(1, L, c.sampleRate), d = nb.getChannelData(0); for (let i = 0; i < L; i++) d[i] = Math.random() * 2 - 1;
    const IL = Math.floor(c.sampleRate * 2.4), ir = c.createBuffer(2, IL, c.sampleRate); for (let k = 0; k < 2; k++) { const x = ir.getChannelData(k); let lp = 0; for (let i = 0; i < IL; i++) { const t = i / IL; lp += ((Math.random() * 2 - 1) - lp) * (0.55 - 0.4 * t); x[i] = lp * Math.pow(1 - t, 2.6); } }
    const conv = c.createConvolver(); conv.buffer = ir; this.hall = c.createGain(); this.hall.gain.value = 0.9; const wet = c.createGain(); wet.gain.value = 0.55; this.hall.connect(conv).connect(wet).connect(this.duck);
    this.shouts = []; SHOUTS.forEach((s, i) => { const raw = atob(s), b = new Uint8Array(raw.length); for (let k = 0; k < raw.length; k++) b[k] = raw.charCodeAt(k); c.decodeAudioData(b.buffer, d => { this.shouts[i] = d; }, () => {}); });
    this.applyVolume(); this.buildLoops();
    this.timer = setInterval(() => this.schedule(), 40); c.resume?.();
  }
  applyVolume() { if (!this.ctx) return; const t = this.ctx.currentTime; this.master.gain.setTargetAtTime(this.muted ? 0 : 0.9, t, 0.03); this.music.gain.setTargetAtTime(this.musicVol * 0.62, t, 0.05); this.hall.gain.setTargetAtTime(this.musicVol * 0.8, t, 0.05); this.sfx.gain.setTargetAtTime(this.sfxVol, t, 0.05); }
  suspend(on) { if (this.ctx) on ? this.ctx.suspend() : this.ctx.resume(); }
  level() { if (!this.ctx) return 0; const b = new Float32Array(2048); this.meterNode.getFloatTimeDomainData(b); let p = 0; for (const v of b) p = Math.max(p, Math.abs(v)); return p; }
  mark(n) { this.count[n] = (this.count[n] || 0) + 1; }

  // ---- building blocks ----
  env(g, t, a, peak, d, end = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d); }
  out(node, dest, pan = 0) { if (pan && this.ctx.createStereoPanner) { const p = this.ctx.createStereoPanner(); p.pan.value = pan; node.connect(p).connect(dest); } else node.connect(dest); }
  noise(t, dur, { type = 'bandpass', f0 = 800, f1 = f0, q = 1, a = 0.005, vol = 0.3, pan = 0, dest = this.sfx } = {}) {
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noiseBuf; f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur); this.env(g, t, a, vol, dur - a); s.connect(f).connect(g); this.out(g, dest, pan); s.start(t, Math.random() * 1.5, dur + 0.05);
  }
  tone(t, dur, { type = 'sine', f0 = 200, f1 = f0, a = 0.005, vol = 0.3, pan = 0, dest = this.sfx, lp = 0 } = {}) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(12, f1), t + dur); this.env(g, t, a, vol, dur - a);
    if (lp) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; o.connect(f).connect(g); } else o.connect(g); this.out(g, dest, pan); o.start(t); o.stop(t + dur + 0.05);
  }
  get t() { return this.ctx.currentTime + 0.005; }

  // ---- continuous sounds ----
  buildLoops() {
    const c = this.ctx, loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(b).connect(g).connect(this.sfx); s.start(0, Math.random()); return { b, g, s }; };
    this.windLow = loop('lowpass', 300, 0.4); this.windHi = loop('bandpass', 900, 1.6);
    this.fireLow = loop('lowpass', 420, 0.8); this.fireHi = loop('bandpass', 1700, 0.6); // roar and hiss
    const lfo = c.createOscillator(), lg = c.createGain(); lfo.type = 'sawtooth'; lfo.frequency.value = 23; lg.gain.value = 130; lfo.connect(lg).connect(this.fireLow.b.frequency); lfo.start();
    const bo = c.createOscillator(), b2 = c.createOscillator(), bf = c.createBiquadFilter(); this.beamG = c.createGain(); this.beamG.gain.value = 0; bo.type = b2.type = 'sawtooth'; bo.frequency.value = 73; b2.frequency.value = 110.6; bf.type = 'lowpass'; bf.frequency.value = 1500; bo.connect(bf); b2.connect(bf); bf.connect(this.beamG).connect(this.sfx); bo.start(); b2.start();
    // lightning: a buzzing square, chopped at random by slow noise, through a crackling band
    const z = c.createOscillator(), zf = c.createBiquadFilter(), zc = c.createGain(), zn = c.createBufferSource(), za = c.createGain(); this.zapG = c.createGain(); this.zapG.gain.value = 0; z.type = 'sawtooth'; z.frequency.value = 98; zf.type = 'highpass'; zf.frequency.value = 700; zc.gain.value = 0.25; zn.buffer = this.noiseBuf; zn.loop = true; zn.playbackRate.value = 0.012; za.gain.value = 0.9; zn.connect(za).connect(zc.gain); z.connect(zf).connect(zc).connect(this.zapG).connect(this.sfx); const zh = loop('bandpass', 3800, 0.8); zh.g.disconnect(); zh.g.gain.value = 0.5; zh.g.connect(zc); z.start(); zn.start();
    const o = c.createOscillator(), og = c.createGain(), of = c.createBiquadFilter(); o.type = 'sawtooth'; o.frequency.value = 70; of.type = 'lowpass'; of.frequency.value = 500; og.gain.value = 0; o.connect(of).connect(og).connect(this.sfx); o.start(); this.chg = { o, g: og, f: of };
  }
  wind(speed, height, live) {
    if (!this.ctx) return; const t = this.ctx.currentTime, s = clamp((speed - 25) / 55, 0, 1), k = live ? 1 : 0;
    this.windLow.g.gain.setTargetAtTime(k * (0.10 + s * 0.20), t, 0.15); this.windLow.b.frequency.setTargetAtTime(220 + s * 520, t, 0.15);
    this.windHi.g.gain.setTargetAtTime(k * (0.012 + s * s * 0.10 + height * 0.015), t, 0.2); this.windHi.b.frequency.setTargetAtTime(700 + s * 1100 + Math.sin(t * 0.9) * 160, t, 0.2);
  }
  breath(on, zap = 0) {
    if (!this.ctx) return; const t = this.t;
    if (zap || !on) this.zapG.gain.setTargetAtTime(on ? 0.30 : 0, t, on ? 0.01 : 0.05);
    if (on && zap) { this.mark('zap'); this.noise(t, 0.18, { type: 'highpass', f0: 5200, f1: 900, vol: 0.55 }); this.tone(t, 0.25, { type: 'sawtooth', f0: 900, f1: 70, vol: 0.22, lp: 3000 }); this.fireLow.g.gain.setTargetAtTime(0.12, t, 0.04); return; } if (on) { this.mark('breath'); this.noise(t, 0.35, { type: 'lowpass', f0: 1800, f1: 300, vol: 0.5 }); }
    this.fireLow.g.gain.setTargetAtTime(on ? 0.62 : 0, t, on ? 0.04 : 0.10); this.fireHi.g.gain.setTargetAtTime(on ? 0.15 : 0, t, on ? 0.05 : 0.08);
  }
  charge(on) {
    if (!this.ctx) return; const t = this.t, { o, g, f } = this.chg;
    for (const p of [o.frequency, f.frequency, g.gain]) p.cancelScheduledValues(t);
    if (on) { this.mark('charge'); o.frequency.setValueAtTime(58, t); o.frequency.linearRampToValueAtTime(190, t + 1.1); f.frequency.setValueAtTime(240, t); f.frequency.linearRampToValueAtTime(1500, t + 1.1); g.gain.setTargetAtTime(0.14, t, 0.25); } else g.gain.setTargetAtTime(0, t, 0.03);
  }

  // ---- hit confirmation: a dry knock for every hit, deeper for heavy ones, a bell on the kill ----
  hit(kind, amount, kill, pan = 0) {
    if (!this.ctx) return; this.mark(kill ? 'kill' : 'hit'); const t = this.t;
    if (kind === 'ball') { this.tone(t, 0.13, { type: 'square', f0: 620 + amount * 3, f1: 260, vol: 0.20, lp: 2600, pan }); this.noise(t, 0.09, { f0: 2600, f1: 900, q: 0.8, vol: 0.4, pan }); } else this.tone(t, 0.06, { type: 'triangle', f0: kind === 'bolt' ? 1500 : 1050, f1: 760, vol: 0.32, pan });
    if (kill) [81, 86, 93].forEach((n, i) => this.tone(t + 0.04 + i * 0.07, 0.5, { type: 'triangle', f0: hz(n), vol: 0.17 }));
  }
  miss(pan = 0) { if (!this.ctx) return; this.mark('miss'); this.noise(this.t, 0.3, { type: 'lowpass', f0: 500, f1: 120, vol: 0.2, pan }); }
  // a shot is coming from behind: a whistle that rises until it arrives
  incoming(time, pan = 0) { if (!this.ctx) return; this.mark('incoming'); this.tone(this.t, Math.max(0.2, time), { type: 'triangle', f0: 520, f1: 1500, a: time * 0.7, vol: 0.13, pan }); }
  thunder(p = 1, pan = 0) { if (!this.ctx) return; this.mark('thunder'); const t = this.t; this.noise(t, 0.16, { type: 'highpass', f0: 4200, f1: 1200, vol: 0.5 * p, pan }); this.noise(t + 0.03, 1.5, { type: 'lowpass', f0: 1100, f1: 60, a: 0.03, vol: 0.62 * p, pan }); this.tone(t, 1.1, { f0: 88, f1: 27, vol: 0.45 * p, pan }); }
  plates(open) { if (!this.ctx) return; this.mark(open ? 'open' : 'close'); const t = this.t; (open ? [50, 57, 62, 69, 74] : [62, 55, 50]).forEach((n, i) => this.tone(t + i * 0.06, 0.6, { type: 'triangle', f0: hz(n + 12), vol: 0.14 })); this.noise(t, 0.4, { type: 'lowpass', f0: 1400, f1: 180, vol: 0.45 }); this.tone(t, 0.4, { type: 'square', f0: open ? 90 : 130, f1: open ? 160 : 50, vol: 0.16, lp: 600 }); }
  beam(on) { if (!this.ctx) return; const t = this.t; if (on) this.mark('beam'); this.beamG.gain.setTargetAtTime(on ? 0.34 : 0, t, on ? 0.05 : 0.08); }
  rift() { if (!this.ctx) return; this.mark('rift'); const t = this.t; this.noise(t, 2.6, { type: 'bandpass', f0: 180, f1: 3800, q: 0.8, a: 2.2, vol: 0.5 }); this.tone(t, 2.6, { type: 'sawtooth', f0: 40, f1: 160, a: 2.2, vol: 0.25, lp: 700 }); }
  levelUp(i) { if (!this.ctx) return; this.mark('level'); const t = this.t; [62, 66, 69, 74, 78, 81].slice(0, 4 + Math.min(2, i)).forEach((n, k) => this.tone(t + k * 0.075, 0.7, { type: 'triangle', f0: hz(n + 12), vol: 0.15 })); this.noise(t, 0.9, { f0: 400, f1: 5000, q: 0.7, a: 0.5, vol: 0.3 }); this.tone(t, 0.8, { f0: 90, f1: 40, vol: 0.4 }); }

  // ---- one-shots ----
  wingbeat(amp) { if (!this.ctx) return; this.mark('wing'); const t = this.t, v = clamp(amp * 1.5, 0.12, 0.9); this.noise(t, 0.34, { type: 'lowpass', f0: 760, f1: 120, a: 0.07, vol: 0.42 * v, q: 0.7 }); this.tone(t + 0.04, 0.22, { f0: 92, f1: 44, a: 0.03, vol: 0.34 * v }); }
  ready() { if (!this.ctx) return; const t = this.t; this.tone(t, 0.25, { type: 'triangle', f0: hz(81), vol: 0.16 }); this.tone(t + 0.05, 0.35, { type: 'triangle', f0: hz(86), vol: 0.16 }); }
  launch(p) { if (!this.ctx) return; this.mark('launch'); const t = this.t; this.noise(t, 0.5, { f0: 1500, f1: 260, q: 0.8, vol: 0.45 + p * 0.3 }); this.tone(t, 0.4, { type: 'sawtooth', f0: 240 + p * 60, f1: 48, vol: 0.28, lp: 900 }); }
  boom(p = 1, pan = 0) { if (!this.ctx) return; this.mark('boom'); const t = this.t; this.tone(t, 0.7 + p * 0.3, { f0: 135, f1: 28, vol: 0.62 * p, pan }); this.noise(t, 0.7 + p * 0.4, { type: 'lowpass', f0: 3200, f1: 90, vol: 0.62 * p, pan }); this.noise(t + 0.05, 0.5, { type: 'highpass', f0: 2500, vol: 0.06, pan }); }
  hurt() { if (!this.ctx) return; this.mark('hurt'); const t = this.t; this.noise(t, 0.28, { type: 'lowpass', f0: 2400, f1: 160, vol: 0.6 }); this.tone(t, 0.32, { type: 'square', f0: 170, f1: 52, vol: 0.2, lp: 700 }); this.duck.gain.cancelScheduledValues(t); this.duck.gain.setValueAtTime(0.45, t); this.duck.gain.linearRampToValueAtTime(1, t + 0.7); }
  roar(pan = 0, pitch = 1) {
    if (!this.ctx) return; this.mark('roar'); const c = this.ctx, t = this.t, o = c.createOscillator(), o2 = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(), am = c.createGain(), l = c.createOscillator(), lg = c.createGain();
    o.type = o2.type = 'sawtooth'; for (const [x, k] of [[o, 1], [o2, 1.51]]) { x.frequency.setValueAtTime(95 * k * pitch, t); x.frequency.linearRampToValueAtTime(175 * k * pitch, t + 0.18); x.frequency.exponentialRampToValueAtTime(58 * k * pitch, t + 0.95); }
    f.type = 'bandpass'; f.Q.value = 1.8; f.frequency.setValueAtTime(420, t); f.frequency.linearRampToValueAtTime(1150, t + 0.2); f.frequency.exponentialRampToValueAtTime(300, t + 0.95); l.frequency.value = 34; lg.gain.value = 0.45; am.gain.value = 0.6; l.connect(lg).connect(am.gain); this.env(g, t, 0.06, 0.5, 0.95);
    o.connect(f); o2.connect(f); f.connect(am).connect(g); this.out(g, this.sfx, pan); g.connect(this.hall); for (const x of [o, o2, l]) { x.start(t); x.stop(t + 1.1); } this.noise(t, 0.9, { f0: 900, f1: 260, q: 0.8, a: 0.08, vol: 0.22, pan });
  }
  spit(pan = 0) { if (!this.ctx) return; this.mark('spit'); const t = this.t; this.tone(t, 0.3, { type: 'sawtooth', f0: 420, f1: 90, vol: 0.34, lp: 1400, pan }); this.noise(t, 0.28, { f0: 1100, f1: 350, vol: 0.5, pan }); }
  dodge() { if (!this.ctx) return; this.mark('dodge'); const t = this.t; this.noise(t, 0.5, { f0: 500, f1: 1900, q: 1.2, a: 0.05, vol: 0.6 }); this.noise(t + 0.2, 0.35, { f0: 1700, f1: 420, q: 1.2, a: 0.05, vol: 0.3 }); }
  boost() { if (!this.ctx) return; this.mark('boost'); const t = this.t; this.noise(t, 0.8, { type: 'lowpass', f0: 260, f1: 2000, a: 0.25, vol: 0.4 }); this.tone(t, 0.4, { f0: 70, f1: 38, vol: 0.4 }); }
  // Both boys shout "Jujubinha!", one just after the other. The music dips so the word is heard.
  jujubinha() {
    if (!this.ctx || !this.shouts.length || this.t < (this.shoutT || 0)) return; this.mark('jujubinha'); const c = this.ctx, t = this.t + 0.16; this.shoutT = t + 0.8;
    this.shouts.forEach((d, i) => { const s = c.createBufferSource(), g = c.createGain(); s.buffer = d; s.playbackRate.value = 0.97 + Math.random() * 0.07; g.gain.value = i ? 0.75 : 0.95; s.connect(g); this.out(g, this.sfx, i ? 0.3 : -0.3); g.connect(this.hall); s.start(t + i * 0.09); });
    this.duck.gain.cancelScheduledValues(t); this.duck.gain.setTargetAtTime(0.5, t, 0.04); this.duck.gain.setTargetAtTime(1, t + 0.85, 0.2);
  }
  heal() { if (!this.ctx) return; this.mark('heal'); const t = this.t; [69, 74, 78, 81, 86].forEach((n, i) => this.tone(t + i * 0.07, 0.6, { type: 'sine', f0: hz(n + 12), vol: 0.16 })); this.noise(t, 0.9, { type: 'highpass', f0: 3000, f1: 7000, a: 0.3, vol: 0.12 }); }
  click() { if (!this.ctx) return; this.tone(this.t, 0.12, { type: 'triangle', f0: hz(74), f1: hz(81), vol: 0.14 }); }

  // ---- music ----
  play(name) { // 'valley' | 'fight' | null
    if (this.theme === name) return; const from = this.theme; this.theme = name; if (!this.ctx) return; const t = this.ctx.currentTime;
    if (this.bus) { const b = this.bus; b.gain.cancelScheduledValues(t); b.gain.setTargetAtTime(0, t, name === 'fight' || name === 'boss' ? 0.18 : 0.6); setTimeout(() => b.disconnect(), 4000); }
    this.bus = this.ctx.createGain(); this.bus.connect(this.music); this.send = this.ctx.createGain(); this.send.gain.value = 0.5; this.bus.connect(this.send).connect(this.hall); this.step = 0; this.next = t + 0.08;
    if (name === 'fight' || name === 'boss') { this.next = t + 1.15; const s = t + 0.02; this.noise(s, 1.2, { type: 'bandpass', f0: 500, f1: 6000, q: 0.7, a: 1.05, vol: 0.28, dest: this.bus }); for (let i = 0; i < 8; i++) this.drum(s + 0.28 + i * 0.105, 0.3 + i * 0.07); for (const n of [50, 57, 62]) this.brass(s, n, 1.0, 0.13); }
    this.bus.gain.setValueAtTime(from === null || name !== 'valley' ? 1 : 0.0001, t); if (name === 'valley' && from) this.bus.gain.linearRampToValueAtTime(1, t + 2.5);
  }
  // Ending cues: a rising fanfare or a falling one.
  sting(win) { if (!this.ctx) return; this.play(null); const t = this.t + 0.15; (win ? [[0, 62], [0.16, 66], [0.32, 69], [0.5, 74], [0.5, 78], [0.5, 81]] : [[0, 62], [0.35, 60], [0.7, 58], [1.1, 50], [1.1, 53], [1.1, 57]]).forEach(([d, n], i) => this.brass(t + d, n, i > 2 ? 2.2 : 0.35, 0.16)); if (win) { this.drum(t + 0.5, 0.9); this.noise(t + 0.5, 1.8, { type: 'highpass', f0: 5000, vol: 0.10, dest: this.bus }); } }

  schedule() {
    if (!this.theme || !this.ctx || this.ctx.state !== 'running') return; const T = THEMES[this.theme], len = 60 / T.bpm / 4;
    if (this.next < this.ctx.currentTime - 0.3) this.next = this.ctx.currentTime + 0.05;
    while (this.next < this.ctx.currentTime + 0.16) { (this.theme === 'valley' ? this.valleyStep : this.fightStep).call(this, T, this.step, this.next, len); this.step = (this.step + 1) % 128; this.next += len; }
  }
  valleyStep(T, s, t, len) {
    const bar = s >> 4, i = s & 15, ch = T.chords[bar];
    if (i === 0) { ch.forEach((n, k) => this.pad(t, n + (k ? 0 : 0), len * 17, 0.042)); this.pluck(t, ch[0] - 12 < 28 ? ch[0] : ch[0] - 12, 1.8, 0.20, 'sine'); }
    if (i % 2 === 0) { const arp = [0, 1, 2, 3, 2, 1, 3, 2]; this.pluck(t, ch[arp[i / 2]] + 12, 0.9, i % 4 ? 0.055 : 0.085); }
    for (const [at, n, l] of T.tune) if (at === s) this.flute(t, n, l * len, 0.12);
    if (i === 8 || (i === 14 && bar % 4 === 3)) this.drum(t, 0.16);
  }
  fightStep(T, s, t, len) {
    const bar = s >> 4, i = s & 15, ch = T.chords[bar], root = ch[0];
    this.bassNote(t, root + T.bass[i], len * 0.9, i % 4 ? 0.13 : 0.2);
    if ([0, 3, 6, 10, 12].includes(i)) this.drum(t, i === 0 ? 0.95 : 0.55); if (i === 4 || i === 12) this.noise(t, 0.16, { f0: 1700, f1: 700, q: 0.6, vol: 0.24, dest: this.bus });
    this.noise(t, 0.05, { type: 'highpass', f0: 7000, vol: i % 4 === 2 ? 0.07 : 0.03, dest: this.bus });
    if (i % 2 === 0) for (const n of ch.slice(1)) this.stab(t, n + 12, len * 1.2, i % 8 === 0 ? 0.045 : 0.026);
    if (bar % 4 === 3 && i > 11) this.drum(t, 0.4 + (i - 11) * 0.12);
    for (const [at, n, l] of T.tune) if (at === s) { this.brass(t, n, l * len, 0.12); this.brass(t, n - 12, l * len, 0.07); }
  }
  // instruments
  voice(type, n, t, dur, det = 0) { const o = this.ctx.createOscillator(); o.type = type; o.frequency.value = hz(n); o.detune.value = det; o.start(t); o.stop(t + dur); return o; }
  pad(t, n, dur, v) { const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1250, t + dur * 0.5); f.frequency.linearRampToValueAtTime(500, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + dur * 0.25); g.gain.setValueAtTime(v, t + dur * 0.75); g.gain.linearRampToValueAtTime(0, t + dur * 1.15); for (const d of [-7, 6]) this.voice('sawtooth', n, t, dur * 1.2, d).connect(f); f.connect(g).connect(this.bus); }
  pluck(t, n, dur, v, type = 'triangle') { const g = this.ctx.createGain(); this.env(g, t, 0.004, v, dur); this.voice(type, n, t, dur + 0.1).connect(g); const g2 = this.ctx.createGain(); this.env(g2, t, 0.002, v * 0.35, dur * 0.3); this.voice('sine', n + 12, t, dur * 0.4).connect(g2); g.connect(this.bus); g2.connect(this.bus); }
  flute(t, n, dur, v) { const c = this.ctx, g = c.createGain(), o = this.voice('triangle', n, t, dur + 0.3), o2 = this.voice('sine', n + 12, t, dur + 0.3), g2 = c.createGain(), l = c.createOscillator(), lg = c.createGain(); g2.gain.value = 0.22; l.frequency.value = 5.2; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(13, t + Math.min(0.5, dur)); l.connect(lg); lg.connect(o.detune); lg.connect(o2.detune); l.start(t); l.stop(t + dur + 0.3); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.07); g.gain.setValueAtTime(v * 0.9, t + Math.max(0.08, dur - 0.05)); g.gain.linearRampToValueAtTime(0, t + dur + 0.2); o.connect(g); o2.connect(g2).connect(g); g.connect(this.bus); this.noise(t, 0.14, { f0: hz(n) * 2, q: 3, a: 0.03, vol: v * 0.35, dest: this.bus }); }
  brass(t, n, dur, v) { const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(400, t); f.frequency.linearRampToValueAtTime(2300, t + 0.07); f.frequency.setTargetAtTime(1200, t + 0.08, 0.2); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + 0.035); g.gain.setTargetAtTime(v * 0.75, t + 0.05, 0.15); g.gain.setTargetAtTime(0, t + dur * 0.92, 0.05); for (const d of [-8, 7]) this.voice('sawtooth', n, t, dur + 0.35, d).connect(f); f.connect(g).connect(this.bus); }
  stab(t, n, dur, v) { const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.frequency.setValueAtTime(3000, t); f.frequency.exponentialRampToValueAtTime(700, t + dur); this.env(g, t, 0.006, v, dur); this.voice('sawtooth', n, t, dur + 0.1).connect(f).connect(g).connect(this.bus); }
  bassNote(t, n, dur, v) { const c = this.ctx, f = c.createBiquadFilter(), g = c.createGain(); f.type = 'lowpass'; f.Q.value = 3; f.frequency.setValueAtTime(1100, t); f.frequency.exponentialRampToValueAtTime(220, t + dur); this.env(g, t, 0.004, v, dur); this.voice('sawtooth', n, t, dur + 0.05).connect(f).connect(g).connect(this.bus); }
  drum(t, v) { this.tone(t, 0.42, { f0: 128, f1: 46, a: 0.003, vol: v * 0.62, dest: this.bus }); this.noise(t, 0.09, { type: 'lowpass', f0: 1500, f1: 240, vol: v * 0.3, dest: this.bus }); }
}
