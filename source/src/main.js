// Main: boot, quality, the story and survival flow, and the frame loop.
import * as THREE from 'three';
import { shared, makeNoiseTexture, damp, clamp, wrapPi } from './gfx.js';
import { World, CLOUD_Y } from './world.js';
import { Realms } from './realms.js';
import { buildDragonGeometry, DragonRig, HERO, DARK } from './dragon.js';
import { Flight, ChaseCam } from './flight.js';
import { Effects } from './effects.js';
import { Level } from './level.js';
import { Combat } from './combat.js';
import { Enemies, STORY, survival } from './enemies.js';
import { Kerun, buildKerun } from './kerun.js';
import { Zeus, buildZeus } from './zeus.js';
import { storyRank, survivalRank, better } from './rank.js';
import { Audio } from './audio.js';
import { Medic } from './medic.js';
import { DIFFS, ORDER, tune } from './difficulty.js';
import { Input } from './input.js';
import { UI } from './ui.js';

const KEY = 'amber-wings-1';
const cfg = { music: 0.8, sfx: 0.9, invert: false, quality: 'auto', diff: 'normal', lang: /^pt/i.test(navigator.language || '') ? 'pt' : 'en', best: {} };
try { Object.assign(cfg, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch { /* storage may be blocked */ }
if (!DIFFS[cfg.diff]) cfg.diff = 'normal';
// Best results, kept apart for each difficulty.
const bestOf = d => { const b = cfg.best ||= {}; return d === 'normal' ? b : b[d] ||= {}; };
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(cfg)); } catch { /* storage may be blocked */ } };

const TIERS = {
  high: { terrain: 241, bake: 4096, aniso: 8, trees: 6000, cloudAtlas: 4096, farClouds: 46, nearClouds: 44, fx: 700, px: 2, aa: true, hi: true },
  medium: { terrain: 201, bake: 2048, aniso: 4, trees: 3200, cloudAtlas: 2048, farClouds: 38, nearClouds: 30, fx: 480, px: 1.5, aa: true, hi: true },
  low: { terrain: 145, bake: 2048, aniso: 2, trees: 1300, cloudAtlas: 2048, farClouds: 28, nearClouds: 18, fx: 320, px: 1.15, aa: false, hi: false },
};
function pickTier() {
  if (TIERS[cfg.quality]) return cfg.quality; const coarse = matchMedia('(pointer: coarse)').matches, small = Math.min(screen.width, screen.height);
  if (coarse) return small < 600 ? 'low' : 'medium'; return (navigator.hardwareConcurrency || 8) <= 4 ? 'medium' : 'high';
}

// The story, stage by stage. Each boss waits in its own realm.
const STAGES = [{ wave: 0, realm: 'valley' }, { wave: 1, realm: 'valley' }, { wave: 2, realm: 'valley' }, { boss: 'kerun', realm: 'inferno' }, { boss: 'zeus', realm: 'olympus' }];
const SURVIVAL_REALMS = ['valley', 'inferno', 'olympus']; // a new sky every four waves

class Game {
  constructor() { this.clock = 0; this.mode = 'load'; this.paused = false; this.time = 0; this.modeT = 0; this.slow = 1; this.slowRate = 9; this.manual = false; this.events = []; this.kind = 'story'; this.stage = 0; this.splits = []; this.check = { kills: 0 }; }
  // A short diary the test bot reads.
  mark(name, data) { if (this.events.length > 6000) this.events.splice(0, 1500); this.events.push({ t: +this.clock.toFixed(3), name, ...data }); }

  async boot() {
    this.ui = new UI(cfg); this.ui.record = () => bestOf(cfg.diff); this.ui.bests(); const breathe = () => new Promise(r => setTimeout(r, 30)); await breathe();
    this.tier = pickTier(); const q = this.q = TIERS[this.tier], canvas = document.getElementById('view');
    try { this.renderer = new THREE.WebGLRenderer({ canvas, antialias: q.aa, powerPreference: 'high-performance' }); } catch { document.getElementById('loadmsg').textContent = this.ui.L.webgl; return; }
    const r = this.renderer; r.outputColorSpace = THREE.LinearSRGBColorSpace;
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(60, 1, 0.6, 9500); shared.uNoise.value = makeNoiseTexture();
    this.scale = 1; this.resize(); addEventListener('resize', () => this.resize());
    await breathe(); this.world = new World(r, this.scene, q); await breathe();
    this.fx = new Effects(this.scene, q.fx); this.realms = new Realms(this.scene, this.world, this.fx, this.tier !== 'low'); await breathe();
    this.rig = new DragonRig(buildDragonGeometry(HERO, true), HERO); this.scene.add(this.rig.group);
    this.audio = new Audio(); this.audio.musicVol = cfg.music; this.audio.sfxVol = cfg.sfx; this.flight = new Flight(this.world, this.rig); this.chase = new ChaseCam(this.cam);
    this.level = new Level(this.fx, this.rig); this.combat = new Combat(this.flight, this.fx, this.audio, this.chase, this.level); this.enemies = new Enemies(this.scene, buildDragonGeometry(DARK, this.tier === 'high'), this.world, this.flight, this.combat, this.fx, this.audio); this.medic = new Medic(this.scene, this.fx); this.applyDiff(); await breathe();
    const ctx = { scene: this.scene, world: this.world, flight: this.flight, combat: this.combat, fx: this.fx, audio: this.audio, cam: this.chase }; this.bosses = { kerun: new Kerun(ctx, buildKerun(q.hi)), zeus: new Zeus(ctx, buildZeus(q.hi)) }; this.boss = null;
    this.input = new Input(canvas, document.getElementById('touch')); this.input.invert = cfg.invert; this.wire(); this.tips = [new THREE.Vector3(), new THREE.Vector3()]; this.v = new THREE.Vector3();
    // Compile every shader now, so nothing new causes a hitch in play.
    this.enemies.spawn(); this.enemies.list.forEach(e => e.pos.copy(this.flight.pos)); this.realms.inferno.visible = this.realms.olympus.visible = this.realms.rift.visible = true; for (const b of Object.values(this.bosses)) { b.group.visible = b.ring.visible = true; if (b.beam) b.beam.visible = true; if (b.cols) b.cols.visible = b.marks[0].m.visible = true; }
    this.chase.poster(0, this.flight, false); r.compile(this.scene, this.cam); r.render(this.scene, this.cam); this.enemies.clear(); for (const b of Object.values(this.bosses)) { b.clear(); if (b.cols) b.cols.visible = false; } this.realms.closeRift(); this.realms.set('valley');
    this.setMode('title'); this.last = performance.now(); r.setAnimationLoop(t => this.frame(t));
  }

  wire() {
    const { ui, input, combat, enemies, audio, rig } = this;
    ui.on = {
      click: () => audio.click(), start: () => this.begin('story'), survive: () => this.begin('survival'), again: () => this.again(), menu: () => this.toTitle(), resume: () => this.pause(false), restart: () => this.begin(this.kind), redo: () => { this.retries++; this.enter(this.stage, false); }, pause: () => this.pause(true),
      config: () => { save(); this.applyDiff(); audio.musicVol = cfg.music; audio.sfxVol = cfg.sfx; audio.applyVolume(); input.invert = cfg.invert; },
    };
    input.onDevice = d => ui.device(d); ui.device(input.device); input.onConfirm = () => ui.confirm(); input.onPause = () => { if (this.playing) this.pause(!this.paused); };
    rig.onBeat = a => { if (this.mode !== 'load' && !this.paused) audio.wingbeat(a * (this.mode === 'title' ? 0.5 : 1)); };
    combat.onHit = (e, n, kind, kill) => { ui.hit(e, n, kind, kill); if (kind === 'ball' || kill) { audio.hit(kind, n, kill, combat.pan(e.pos)); this.tickT = 0.1; } else if (!(this.tickT > 0)) { this.tickT = 0.11; audio.hit(kind, n, false, combat.pan(e.pos)); } this.mark('hit', { i: e.i ?? e.name, n: +n.toFixed(2), kind, kill }); };
    this.level.onUp = i => { ui.level(i, true); audio.levelUp(i); this.fx.surge(this.flight.pos, this.flight.vel); this.slowDown(0.4, 4); this.mark('level', { level: i + 1 }); };
    enemies.onKill = (e, left) => { this.slowDown(left ? 0.6 : 0.35, left ? 11 : 4); this.kills++; combat.heal(this.kind === 'story' ? 5 : 3); this.mark('kill', { i: e.i, left }); this.level.kill(); this.celebrate(); };
    enemies.onAttack = e => { this.mark('attack', { i: e.i, style: e.style }); ui.warn(e.style === 'tail' ? 'behind' : 'attack', 4); }; enemies.onBreak = () => ui.warn(null);
    this.medic.onHeal = n => { combat.heal(n); audio.heal(); ui.say(ui.L.healed(n), 1.4, 'good'); this.mark('heal', { hp: combat.hp }); };
    combat.onHurt = (hp, d) => this.mark('hurt', { hp, d }); combat.onDodge = () => { ui.say(ui.L.dodgedMsg, 0.8, 'good', true); this.mark('dodged'); };
    for (const b of Object.values(this.bosses)) {
      b.sky = k => this.realms.flash(k); b.onReady = () => { this.mark('bossReady', { id: b.cfg.id }); this.setMode('boss'); if (b.cfg.id === 'kerun') ui.say(ui.L.coreHint, 4); this.stageT = 0; ui.boss(b, true); };
      b.onAct = (_, a) => { this.mark('bossAct', { a }); ui.warn({ beam: 'beam', slam: 'climb', strikes: 'strikes', spears: 'spears', volley: 'orbs' }[a], a === 'slam' ? 3.2 : 2); };
      b.onOpen = () => { this.mark('coreOpen'); ui.warn(null); ui.say(ui.L.open, 2, 'gold'); }; b.onClose = () => { this.mark('coreShut'); ui.say(ui.L.shut, 1.4); };
      b.onPhase = () => { this.mark('phase', { n: b.phase + 1 }); combat.heal(18); ui.say(ui.L.phase[b.phase - 1], 2.2, 'warn'); this.slowDown(0.35, 4); };
      b.onDown = () => { this.celebrate(2.6); this.mark('bossDown', { id: b.cfg.id, time: +this.stageT.toFixed(1) }); this.split(this.stageT); this.slowDown(0.25, 2.2); combat.shots.length = 0; ui.warn(null); ui.boss(b, false); audio.play(null); this.setMode('scene'); this.scene_ = 'fall'; ui.say(ui.L.down2[b.cfg.id], 4, 'gold'); };
      b.onGone = () => { this.flight.arena = null; this.boss = null; this.next(); };
    }
    addEventListener('visibilitychange', () => { if (document.hidden) { if (this.playing) this.pause(true); audio.suspend(true); } else if (!this.paused || !this.playing) audio.suspend(false); });
    addEventListener('blur', () => { if (this.playing && !this.manual) this.pause(true); });
  }
  celebrate(t) { this.rig.cheer(t); this.audio.jujubinha(); this.mark('cheer'); }
  // A run counts for the easiest difficulty it was flown on.
  applyDiff() { const d = this.diff = DIFFS[cfg.diff]; if (this.combat) { this.combat.harm = d.harm; this.combat.tough = d.tough; } if (this.playing && ORDER.indexOf(cfg.diff) < ORDER.indexOf(this.runDiff)) this.runDiff = cfg.diff; }
  clouds() { this.medic.spawn(this.flight, this.diff.clouds); this.ui.say(this.ui.L.clouds, 3, 'good'); this.mark('clouds', { n: this.diff.clouds }); }
  slowDown(k, rate) { this.slow = Math.min(this.slow, k); this.slowRate = rate; }
  get playing() { return ['fly', 'fight', 'boss', 'scene'].includes(this.mode); }

  // ---- flow ----
  begin(kind) { this.kind = kind; this.runDiff = cfg.diff; this.triedAt = -1; this.splits = []; this.retries = 0; this.kills = 0; this.time = 0; this.total = { taken: 0, shots: 0, hits: 0, dodged: 0 }; this.check = { kills: 0 }; this.events.length = 0; this.enter(0, true); }
  again() { if (this.kind === 'story' && this.mode === 'lost') { this.retries++; this.tries = this.triedAt === this.stage ? (this.tries || 0) + 1 : 1; this.triedAt = this.stage; this.enter(this.stage, false); } else this.begin(this.kind); }
  toTitle() { this.audio.play(null); this.enemies.clear(); this.boss?.clear(); this.boss = null; this.realms.set('valley'); this.flight.reset(); this.combat.reset(); this.level.set(0); this.medic.clear(); this.paused = false; this.audio.suspend(false); this.ui.boss(null, false); this.setMode('title'); }

  // Start a stage from its beginning (a new run, or a retry).
  enter(stage, fresh) {
    const { audio, flight: f, ui } = this; audio.start(); audio.suspend(false); this.paused = false; this.enemies.clear(); this.boss?.clear(); this.boss = null; this.stage = stage; this.medic.clear(); f.reset(); this.combat.reset(); this.combat.mercy = this.kind === 'story' && this.triedAt === stage && !fresh ? Math.min(3, this.tries) : 0; this.level.set(this.check.kills); ui.level(this.level.i); ui.warn(null); ui.boss(null, false); this.slow = 1; this.input.release();
    // Losing to the same stage again makes it a little gentler each time.
    const realm = this.realmOf(stage); this.realms.closeRift(); this.realms.storm = false; this.realms.set(realm); this.place(realm); this.chase.snap(f); this.setMode('fly'); this.wait = fresh ? 10.5 : 3; this.audio.play(realm === 'valley' ? 'valley' : null); if (fresh) ui.lesson();
  }
  realmOf(i) { return this.kind === 'story' ? STAGES[i].realm : SURVIVAL_REALMS[Math.floor(i / 4) % 3]; }
  place(realm) { const f = this.flight; if (realm === 'valley') { f.arena = null; f.minY = 0; return; } f.pos.set(0, 430, 420); f.yaw = 0; f.pitch = 0; f.bank = f.bankV = f.sx = f.sy = f.slide = 0; f.minY = CLOUD_Y + 24; f.arena = { x: 0, z: 0, r: 470 }; }

  // The pause between stages is over: send in what comes next.
  launch() {
    const { audio, ui, enemies: E } = this, S = this.kind === 'story' ? STAGES[this.stage] : null; this.check = { kills: this.level.kills };
    if (S?.boss) { const b = this.boss = this.bosses[S.boss]; b.spawn(); this.flight.arena = { x: b.center.x, z: b.center.z, r: 330, core: 82, posts: b.posts }; this.setMode('scene'); this.scene_ = 'rise'; audio.play('boss'); if (S.boss === 'zeus') { this.realms.turn('wrath', 5); this.realms.storm = true; } ui.title(ui.L.boss[S.boss][0], ui.L.boss[S.boss][1]); this.mark('boss', { id: S.boss }); return; }
    const W = tune(S ? STORY[S.wave] : survival(this.stage), this.diff); this.setMode('fight'); this.stageT = 0; E.spawn(W); ui.wave(W.n, (n => this.kind === 'story' ? L => L.waveOf(n, 3) : L => L.waveN(n))(this.stage + 1)); this.mark('wave', { n: this.stage + 1 }); audio.play('fight'); audio.roar(0, 0.8); ui.say(ui.L.waveCome(this.stage + 1), 2.4, 'warn');
  }
  split(t) { this.splits.push({ stage: this.stage, t }); }
  // A stage has been won.
  next() {
    const { ui, combat, audio } = this; this.mark('cleared', { stage: this.stage }); this.stage++; const from = this.realms.name;
    if (this.kind === 'story' && this.stage >= STAGES.length) return this.finish(true);
    combat.heal(this.kind === 'story' ? 35 : 16); this.check = { kills: this.level.kills }; const to = this.realmOf(this.stage);
    this.combat.mercy = 0; if (to !== from) return this.travel(to); this.setMode('fly'); this.wait = 7; audio.play('valley'); ui.say(ui.L.cleared, 2, 'good'); this.clouds();
  }
  // Fly into a rift and come out under another sky.
  travel(to) { const f = this.flight; this.medic.clear(); this.to = to; this.setMode('scene'); this.scene_ = 'rift'; f.arena = null; this.audio.play(null); this.audio.rift(); this.ui.say(this.ui.L.rift, 2.6, 'warn'); this.combat.cancelCharge(); const y = Math.max(Math.min(f.pos.y + 30, 585), this.world.ground(f.pos.x + f.fwd.x * 250, f.pos.z + f.fwd.z * 250) + 90); this.gate = new THREE.Vector3(f.pos.x - Math.sin(f.yaw) * 250, y, f.pos.z - Math.cos(f.yaw) * 250); this.realms.openRift(this.gate, f.yaw, to); }

  setMode(m) { this.mode = m; this.modeT = 0; const play = this.playing; this.input.enabled = play && !this.paused; if (play) this.ui.screen('play'); else if (m === 'title') this.ui.screen('title'); document.body.dataset.scene = m === 'scene' ? '1' : ''; }
  pause(on) { if (!this.playing || on === this.paused) return; this.paused = on; this.combat.cancelCharge(); this.input.release(); this.input.enabled = !on; this.audio.suspend(on); this.ui.screen(on ? 'pause' : 'play'); this.last = performance.now(); }

  resize() {
    const w = innerWidth, h = innerHeight; this.portrait = h > w * 1.05; const px = Math.min(devicePixelRatio || 1, this.q.px) * this.scale; this.renderer.setPixelRatio(px); this.renderer.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); if (this.fx) this.fx.embers.material.uniforms.uPx.value = px * h / 720;
  }
  // Keep the frame rate: drop the render scale when frames run long, raise it again when there is room.
  adapt(ms) {
    if (this.manual || document.hidden) return; this.avg = this.avg ? this.avg + (Math.min(ms, 100) - this.avg) * 0.04 : ms; this.adT = (this.adT || 0) + ms; if (this.adT < 1600) return;
    if (this.avg > 18.6 && this.scale > 0.55) { this.scale = Math.max(0.55, this.scale * 0.86); this.slowed = (this.slowed || 0) + 1; this.resize(); this.adT = 0; }
    else if (this.avg < 17.2 && this.scale < 1 && this.adT > 9000 && (this.slowed || 0) < 4) { this.scale = Math.min(1, this.scale * 1.1); this.resize(); this.adT = 0; }
  }

  frame(t) {
    const ms = t - this.last; this.last = t; if (this.manual) return; this.adapt(ms); this.input.poll();
    const dt = Math.min(0.05, Math.max(0, ms / 1000)); if (!this.paused) this.step(dt); this.draw();
  }

  get foes() { return this.boss?.active ? this.boss.parts : this.enemies.list; }

  step(real) {
    this.slow = Math.min(1, damp(this.slow, 1.03, this.slowRate, real)); const dt = real * this.slow, { flight: f, combat: c, enemies: E, input: I, fx, world, audio, ui } = this; this.modeT += real; this.clock += real; this.tickT = Math.max(0, (this.tickT || 0) - real); let scene = null; if (this.unveil > 0) { this.unveil -= real * 1.1; this.ui.veil(this.unveil); }
    if (this.playing) {
      const cine = this.mode === 'scene'; let inp = I; if (cine) inp = scene = this.direct(real);
      if (!cine && I.takeDodge(real, () => f.dodge(Math.abs(I.x) > 0.12 ? Math.sign(I.x) : (this.flip = -(this.flip || 1))))) { audio.dodge(); c.rolled(); }
      const was = f.boosting; f.update(dt, inp); if (f.boosting && !was && !cine) audio.boost(); if (f.turnBack && !this.tb && !cine && this.mode !== 'boss') ui.say(ui.L.back, 1.6); this.tb = f.turnBack;
      const long = this.mode === 'fight' ? 45 : 110; c.tire = this.stageT > long && this.mode !== 'fly' ? Math.min(4, 1 + (this.stageT - long) / 32) : 1; // a long fight wears them out, so none drags on
      c.update(dt, inp, this.foes, !cine); E.update(dt); this.boss?.update(dt); if (this.mode === 'fight' || this.mode === 'boss') { this.time += real; this.stageT += real; }
      if (this.mode === 'fly' && this.modeT > this.wait) this.launch();
      else if (this.mode === 'fight') { if (c.hp <= 0) this.finish(false); else if (E.left === 0 && !this.done) { this.done = true; this.split(this.stageT); this.mark('waveDown', { n: this.stage + 1, time: +this.stageT.toFixed(1), hp: c.hp }); } if (this.done && E.list.length === 0) { this.done = false; if (this.mode === 'fight') this.next(); } }
      else if (this.mode === 'boss' && c.hp <= 0) this.finish(false);
    } else { // title and result screens: the dragon flies by itself
      const home = Math.hypot(f.pos.x, f.pos.z) > (world.solid ? 700 : 330), want = home ? Math.atan2(f.pos.x, f.pos.z) : f.yaw, d = wrapPi(want - f.yaw), alt = (world.solid ? 92 : 430) - f.pos.y;
      f.update(dt, { x: clamp(-d + Math.sin(this.modeT * 0.35) * 0.12, -0.5, 0.5), y: clamp(alt * 0.02, -0.4, 0.4), boost: false }); c.update(dt, { fire: false, ball: false }, [], false); E.update(dt); this.boss?.update(dt);
    }
    let lx = 0, ly = 0; if (this.playing && c.target) { const v = this.v.subVectors(c.target.pos, f.pos).normalize(); lx = -clamp(v.dot(f.right) * (c.target.boss ? 2.2 : 1.4), -1.7, 1.7); ly = clamp(v.y - f.fwd.y, -0.8, 0.8); }
    f.animate(dt, this.playing ? c.mouthOpen : 0.12 + 0.5 * Math.max(0, Math.sin(this.modeT * 0.45 - 1) - 0.8) * 5, { x: lx, y: ly });
    this.medic.update(dt, f, this.cam.position, c.hp, this.playing && this.mode !== 'scene');
    world.update(dt, this.cam.position); this.realms.update(dt, this.cam.position);
    if (scene && this.boss && this.scene_ !== 'rift') this.chase.reveal(real, f, { x: this.boss.center.x, y: this.boss.center.y + 14 + this.boss.rise * 0.35, z: this.boss.center.z }, this.portrait); else if (this.playing) this.chase.update(real, f, world, this.portrait, this.boss?.active ? { pos: this.boss.core.pos, open: this.boss.openT > 0 } : null); else this.chase.poster(real, f, this.portrait);
    if (this.level.now.bolt && Math.random() < real * 5) { const b = this.rig.b.head, a = this.tips[0], z = this.tips[1]; b.localToWorld(a.set(-0.6, 1.2, 1.2)); b.localToWorld(z.set(0.6, 1.2, 1.2)); fx.bolts.bolt(a, z, 0.07, 0.12, 1); } // sparks between the horns
    this.rig.group.updateMatrixWorld(true); this.rig.tip(this.tips[0], 1); this.rig.tip(this.tips[1], -1); fx.trails(dt, this.tips, f.boosting || f.dodging ? 1 : Math.min(1, Math.abs(f.sx) * 0.7)); fx.windUpdate(dt, this.cam.position, f.vel, f.boosting ? 1 : 0.12); fx.update(dt, this.cam);
    audio.wind(this.playing ? f.speed : 30, Math.min(1, f.pos.y / 400), true); if (this.playing) ui.hud(real, this, this.cam);
  }

  // Cut-scenes fly the dragon for you. Returns the steering to use.
  direct(real) {
    const f = this.flight, out = { x: 0, y: 0, boost: false, fire: false, ball: false };
    if (this.scene_ === 'rift') {
      const g = this.gate, d = this.v.subVectors(g, f.pos), yaw = wrapPi(Math.atan2(-d.x, -d.z) - f.yaw); out.x = clamp(-yaw * 3, -1, 1); out.y = clamp((d.y / Math.hypot(d.x, d.z) - f.pitch) * 2.4, -1, 1); out.boost = true; f.energy = 100; const near = d.length();
      this.ui.veil(clamp((60 - near) / 45, 0, 1)); if (near < 16 || this.modeT > 7) { this.realms.closeRift(); this.realms.storm = false; this.realms.set(this.to); this.place(this.to); this.chase.snap(f); this.mark('realm', { to: this.to }); this.ui.title(...this.ui.L.realm[this.to]); this.setMode('fly'); this.wait = 7.5; this.clouds(); this.audio.play(this.to === 'inferno' ? null : 'valley'); this.audio.thunder(0.8); this.unveil = 1; }
    } else if (this.boss) { const b = this.boss, yaw = wrapPi(Math.atan2(f.pos.x - b.center.x, f.pos.z - b.center.z) - f.yaw), far = Math.hypot(f.pos.x - b.center.x, f.pos.z - b.center.z); f.speed = Math.min(f.speed, far > 210 ? 30 : 14); out.x = clamp(-yaw * 2, -1, 1); out.y = clamp((b.center.y + 60 - f.pos.y) * 0.03, -0.6, 0.6); }
    return out;
  }

  finish(win) {
    this.medic.clear(); const s = this.combat.stats; if (this.combat.burning) this.audio.breath(false); this.combat.cancelCharge(); this.combat.burning = false; this.done = false; this.boss?.tidy(); for (const k in this.total) this.total[k] += s[k]; if (!win) { this.fx.burst(this.flight.pos, this.flight.vel, 1.2); this.boss && (this.boss.fighting = false); }
    this.combat.stats = { shots: 0, hits: 0, dodged: 0, taken: 0 }; this.combat.shots.length = 0; const T = this.total, data = { ...T, time: win && this.kind === 'story' ? this.splits.reduce((a, s) => a + s.t, 0) : this.time, retries: this.retries, cleared: this.stage, kills: this.kills, level: this.level.i + 1, splits: this.splits, stage: this.stage }; const rank = this.kind === 'story' ? storyRank(data) : survivalRank(data);
    const best = bestOf(this.runDiff || 'normal'); const record = this.kind === 'story' ? better(rank.letter, best.story) : data.cleared > (best.wave ?? -1); if (record) { if (this.kind === 'story') best.story = rank.letter; else { best.survival = rank.letter; best.wave = data.cleared; } save(); }
    this.mark('end', { win, rank: rank.letter, points: rank.points }); this.setMode(win ? 'won' : 'lost'); this.ui.boss(null, false); this.ui.warn(null); this.audio.sting(win); this.ui.end(win, this.kind, data, rank, record && (win || (this.kind === 'survival' && data.cleared > 0)));
  }
  draw() { this.renderer.render(this.scene, this.cam); }
}

const game = window.game = new Game();
game.boot();
