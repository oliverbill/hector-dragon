// Boss: what every giant shares. It rises from the cloud sea, attacks in rounds, then its core opens for a few seconds
// and takes triple damage. Each boss has its own file with its body and its attacks.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapPi, shared } from './gfx.js';
import { CLOUD_Y } from './world.js';
import { material } from './dragon.js';
import { FX } from './effects.js';

export const SCALE = 7;
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Part { // something the player can lock on to and hit
  constructor(boss, name, radius, lock, mult, openMult = mult) { Object.assign(this, { boss, name, radius, lock, mult, openMult }); this.pos = V(0, 0, 0); this.vel = V(0, 0, 0); this.heat = 0; }
  get alive() { return this.boss.fighting && (this.name !== 'core' || this.boss.openT > 0); }
  get weak() { return this.name === 'core'; }
  get max() { return this.boss.max; }
  get hp() { return this.boss.hp; }
  damage(d) { return this.boss.take(d, this); }
}

export class Boss {
  // cfg: { id, hp, open:[s,s,s], plans:[[..],[..],[..]], first:[..], ring, ringColors, spin }
  constructor(ctx, geo, bones, palette, cfg) {
    Object.assign(this, ctx); this.cfg = cfg; this.group = new THREE.Group(); this.group.rotation.order = 'YXZ'; const BI = Object.fromEntries(bones.map((b, i) => [b[0], i]));
    const list = bones.map(() => new THREE.Bone()); this.b = {}; this.rest = {};
    bones.forEach(([n, par, x, y, z], i) => { const p = par ? bones[BI[par]] : [0, 0, 0, 0, 0]; list[i].position.set(x - p[2], y - p[3], z - p[4]); if (par) list[BI[par]].add(list[i]); this.b[n] = list[i]; this.rest[n] = list[i].position.clone(); });
    this.group.add(list[0]); this.group.updateMatrixWorld(true); const sk = new THREE.Skeleton(list); // bound at scale 1, enlarged afterwards
    this.mat = material(palette, false); this.matO = material(palette, true); this.matO.uniforms.uFlash = this.mat.uniforms.uFlash;
    for (const m of [this.mat, this.matO]) { const s = new THREE.SkinnedMesh(geo, m); s.frustumCulled = false; s.bind(sk, new THREE.Matrix4()); this.group.add(s); }
    this.group.scale.setScalar(SCALE); this.scene.add(this.group); this.group.visible = false;
    this.v = V(0, 0, 0); this.v2 = V(0, 0, 0); this.v3 = V(0, 0, 0); this.center = V(0, 0, 0); this.parts = []; this.buildRing(); this.active = this.fighting = false; this.openT = 0; this.gestures = {};
  }

  buildRing() {
    this.ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 1, 72, 1, true), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...shared, uA: { value: 1 }, uC: { value: this.cfg.ringColors.map(c => new THREE.Color(c)) } }, vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uTime, uA; uniform vec3 uC[4]; varying vec2 vU; void main(){ float n = texture2D(uNoise, vec2(vU.x * 9., vU.y * .5 - uTime * .9)).g, h = 1. - vU.y + (n - .5) * .9; if (h < .12) discard; vec3 c = h > .85 ? uC[3] : h > .58 ? uC[2] : h > .3 ? uC[1] : uC[0]; gl_FragColor = vec4(c, .80 * uA); }` }));
    this.ring.frustumCulled = false; this.ring.renderOrder = 17; this.ring.visible = false; this.scene.add(this.ring);
  }

  // ---- life cycle ----
  spawn(scale = 1) {
    const f = this.flight; Object.assign(this, { active: true, fighting: false, phase: 0, state: 'rise', t: 0, openT: 0, gate: 0, flash: 0, round: 0, slamT: -1, ringR: 0, rise: -130, warned: false, cried: false, log: [], plan: [], firing: false, act: null }); this.max = this.hp = this.cfg.hp * scale;
    // Rise straight ahead, but inside the valley.
    let x = f.pos.x + f.fwd.x * 330, z = f.pos.z + f.fwd.z * 330; const r = Math.hypot(x, z); if (r > 620) { x *= 620 / r; z *= 620 / r; }
    this.center.set(x, CLOUD_Y + 10, z); this.yaw = Math.atan2(-(f.pos.x - x), -(f.pos.z - z)); this.world.stage(this.center); this.group.visible = true; this.onSpawn?.(); this.pose(0);
  }
  clear() { if (this.active) this.world.stage(null); this.active = this.fighting = false; this.group.visible = this.ring.visible = false; this.openT = 0; this.ringR = 0; this.tidy(); }
  tidy() {}

  take(d, part) {
    if (!this.fighting) return 0; const k = part.name === 'core' ? this.cfg.core : this.openT > 0 ? part.openMult : part.mult, took = Math.min(this.hp, d * k); this.hp -= took; this.flash = Math.max(this.flash, d > 5 ? 0.6 : 0.16); part.jolt = d > 5 ? 1 : Math.max(part.jolt || 0, 0.3);
    if (this.hp <= 0) { this.hp = 0; this.fighting = false; this.state = 'die'; this.t = 0; this.openT = 0; this.ringR = 0; this.tidy(); this.onDown?.(this); return took; }
    if (this.phase < 2 && this.hp / this.max < 1 - (this.phase + 1) / 3) { this.phase++; this.onPhase?.(this); this.audio.roar(0, 0.45); this.cam.bump(0.6); }
    return took;
  }

  update(dt) {
    if (!this.active) return; this.t += dt; this.flash = Math.max(0, this.flash - dt * 5);
    if (this.state === 'rise') {
      this.rise = lerp(-130, 0, smooth(0.6, 5.4, this.t)); if (this.t < 3.6 && Math.random() < dt * 34) { const a = Math.random() * 6.28, r = 58 + Math.random() * 34; this.fx.add(FX.MIST, this.v.set(this.center.x + Math.cos(a) * r, this.center.y - 6, this.center.z + Math.sin(a) * r), this.v2.set(Math.cos(a) * 16, 6 + Math.random() * 12, Math.sin(a) * 16), 1.4, 7, 17); this.cam.bump(dt * 2); }
      if (this.t > 5 && !this.warned) { this.warned = true; this.cry(); this.cam.bump(0.9); }
      if (this.t > 6.6) { this.state = 'idle'; this.t = 0; this.fighting = true; this.gate = 1; this.onReady?.(this); }
    } else if (this.state === 'die') this.dying(dt); else this.fight(dt);
    this.updateRing(dt); this.pose(dt);
  }
  cry() { this.audio.roar(0, 0.38); this.audio.roar(-0.4, 0.5); this.audio.roar(0.4, 0.44); }

  // A short list of attacks per round, then the core opens.
  fight(dt) {
    const P = this.flight.pos, dy = wrapPi(Math.atan2(-(P.x - this.center.x), -(P.z - this.center.z)) - this.yaw), spin = this.openT > 0 ? 0.36 : this.spin?.() ?? 0.62; this.yaw = wrapPi(this.yaw + clamp(dy * 2, -spin, spin) * dt);
    if (this.openT > 0) { this.openT -= dt; if (this.openT <= 0) { this.openT = 0; this.gate = 0.9; this.state = 'idle'; this.audio.plates(false); this.onClose?.(this); } return; }
    if (this.state === 'idle') {
      this.gate -= dt; if (this.gate > 0) return; if (!this.plan.length) { const p = this.cfg.plans[this.phase]; this.plan = (this.round++ === 0 ? this.cfg.first : p[this.round % p.length]).slice(); }
      const a = this.plan.shift(); this.log.push(a); if (a === 'open') { this.openT = this.openMax = this.cfg.open[this.phase] + 0.6; this.audio.plates(true); this.onOpen?.(this); return; }
      this.act = a; this.state = 'attack'; this.t = 0; this.n = 0; this.hitCd = 0; this.onAct?.(this, a);
    } else if (this.state === 'attack') this['act_' + this.act](dt);
  }
  done(rest = 0.8) { this.state = 'idle'; this.act = null; this.gate = Math.max(0.2, rest - this.phase * 0.2); this.relax(); }
  relax() {}

  // Both fists hit the clouds and a wall of lightning runs outwards. Fly over it.
  act_slam() { const lift = 1.35; if (this.t < lift - 0.12) { this.slamT = this.t / lift; return; } this.slamT = -1; if (this.t < lift) return; // the fists are already coming down when the wave starts
    if (this.n === 0) { this.n = 1;  this.ringR = 20; this.ringHit = false; this.audio.boom(1.4); this.cam.bump(0.8); for (let i = 0; i < 26; i++) { const a = i / 26 * 6.28; this.fx.add(FX.MIST, this.v.set(this.center.x + Math.cos(a) * 60, this.center.y + 8, this.center.z + Math.sin(a) * 60), this.v2.set(Math.cos(a) * 50, 14, Math.sin(a) * 50), 1.1, 8, 20); } } if (this.t > lift + 1.7) this.done(0.4); }
  updateRing(dt) {
    if (this.ringR <= 0) { this.ring.visible = false; return; } const P = this.flight.pos, old = this.ringR; this.ringR += 92 * dt; const d = Math.hypot(P.x - this.center.x, P.z - this.center.z), H = 72, top = this.center.y + H - 6; this.ringTop = top;
    this.ring.visible = true; this.ring.position.set(this.center.x, this.center.y + H / 2 - 4, this.center.z); this.ring.scale.set(this.ringR, H, this.ringR); this.ring.material.uniforms.uA.value = smooth(440, 330, this.ringR);
    if (!this.ringHit && d > old - 4 && d < this.ringR + 4) { this.ringHit = true; if (P.y < top) { if (this.flight.safe) this.combat.dodgedOne(); else this.combat.hurt(this.cfg.ring, 0); } }
    if (this.ringR > 440) this.ringR = 0;
  }

  dying(dt) {
    if (this.t < 4.4 && Math.random() < dt * 9) { this.v.set(this.center.x + (Math.random() - 0.5) * 70, this.center.y + this.rise + 8 + Math.random() * 74, this.center.z + (Math.random() - 0.5) * 50); this.fx.burst(this.v, this.v2.set(0, 6, 0), 1.6, Math.random() < 0.5 ? FX.COLD : FX.FIRE); this.audio.boom(0.9, Math.random() - 0.5); this.cam.bump(0.35); }
    this.rise = lerp(0, -140, smooth(2.0, 5.6, this.t)); if (this.t > 0.4 && !this.cried) { this.cried = true; this.audio.roar(0, 0.34); this.audio.roar(0.3, 0.42); }
    if (this.t > 5.8) { this.clear(); this.onGone?.(this); }
  }

  // Shared pose: place the body, open the plates, pulse the core. Returns the numbers the subclass needs.
  base(dt, plates, spread) {
    const T = shared.uTime.value, op = this.openT > 0 ? 1 : 0, dead = this.state === 'die' ? smooth(0, 2, this.t) : 0, b = this.b; this.openK = damp(this.openK || 0, op, 7, dt); const o = this.openK;
    this.group.position.set(this.center.x, this.center.y + this.rise, this.center.z); this.group.rotation.set(-0.02 + o * 0.08 - dead * 0.25, this.yaw, Math.sin(T * 0.7) * 0.02);
    b.core.scale.setScalar((0.86 + o * 0.22) * (1 + Math.sin(T * 9) * 0.05 * o)); plates.forEach(([x, y], i) => { b['p' + i].position.copy(this.rest['p' + i]).add(this.v.set(x * spread * o, y * spread * o, 0.5 * o)); b['p' + i].rotation.set(-y * 0.9 * o, x * 0.9 * o, 0); });
    const up = this.slamT >= 0 ? smooth(0, 0.8, this.slamT) : 0; this.armK = damp(this.armK || 0, up, up ? 9 : 17, dt);
    this.mat.uniforms.uFlash.value = this.flash; return { T, op, o, dead, a: this.armK };
  }
  placeCore(ahead) { const c = this.core.pos, b = this.b.core; b.updateWorldMatrix(true, false); c.setFromMatrixPosition(b.matrixWorld).addScaledVector(this.v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), ahead); if (this.openT > 0 && Math.random() < 0.4) { this.v2.set((Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22, (Math.random() - 0.5) * 22); this.fx.add(FX.COLD, c, this.v2, 0.6, 2.4, 0.6); } }
}
