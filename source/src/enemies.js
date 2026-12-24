// Enemies: waves of dark riders. They circle in open slots and attack one at a time.
import * as THREE from 'three';
import { clamp, damp, wrapPi, lerp } from './gfx.js';
import { DragonRig, DARK } from './dragon.js';
import { FX } from './effects.js';

// n riders, hp each, gap: pause between attacks (few left, many left), lead: how well they predict a turning dragon,
// dmg per shot, shots per attack, jink: chance to break away from a fireball, tint of their scales
export const STORY = [
  { n: 5, hp: 85, gap: [0.8, 1.6], lead: 0.45, dmg: 9, home: 0.7, shots: 3, jink: 0.2, tint: '#ffffff' },
  { n: 6, hp: 112, gap: [0.6, 1.2], lead: 0.6, dmg: 11, home: 1.0, shots: 3, jink: 0.35, tint: '#a8d6ff' },
  { n: 7, hp: 132, gap: [0.35, 0.8], lead: 0.8, dmg: 14, home: 1.25, shots: 4, jink: 0.45, tint: '#ff9a86' },
];
export const survival = i => ({ n: Math.min(8, 4 + Math.floor(i / 2)), hp: Math.min(330, 80 + i * 14), gap: [Math.max(0.15, 0.8 - i * 0.07), Math.max(0.25, 1.5 - i * 0.12)], lead: Math.min(0.95, 0.45 + i * 0.05), home: Math.min(2.6, 0.7 + i * 0.13), dmg: Math.min(34, 9 + i * 1.5), shots: i < 4 ? 3 : 4, jink: Math.min(0.6, 0.15 + i * 0.05), tint: ['#ffffff', '#a8d6ff', '#ff9a86', '#c8ffb0'][Math.floor(i / 2) % 4] });

class Rider {
  constructor(i, geo, scene, W) {
    this.i = i; this.rig = new DragonRig(geo, DARK); this.rig.mat.uniforms.uTint.value.set(W.tint); this.scene = scene; this.jink = 0; this.radius = 5; this.lock = true; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.want = new THREE.Vector3(); this.goal = new THREE.Vector3();
    this.hp = this.max = W.hp; this.alive = true; this.gone = false; this.state = 'enter'; this.t = 0; this.yaw = 0; this.pitch = 0; this.bank = 0; this.heat = 0; this.fired = 0; this.face = 0; this.burnT = 0; this.seed = Math.random() * 6;
    this.slot = (i % 2 ? 1 : -1) * (0.22 + Math.floor(i / 2) * 0.36); scene.add(this.rig.group);
  }
  damage(d) { // returns what it really took
    if (!this.alive) return 0; const took = Math.min(d, this.hp); this.hp -= d; this.rig.flash = Math.max(this.rig.flash, d > 5 ? 1 : 0.35);
    if (d > 5) this.rig.flinch(1); else { this.burnT -= 1 / 60; if (this.burnT <= 0) { this.burnT = 0.38; this.rig.flinch(0.38); } } // a stream makes it writhe
    if (this.hp <= 0.01) { this.hp = 0; this.alive = false; this.state = 'fall'; this.t = 0; } return took;
  }
  dispose() { this.scene.remove(this.rig.group); this.rig.mat.dispose(); this.rig.matO.dispose(); this.rig.group.children.forEach(c => c.skeleton?.dispose()); }
}

export class Enemies {
  constructor(scene, geo, world, flight, combat, fx, audio) { Object.assign(this, { scene, geo, world, flight, combat, fx, audio }); this.list = []; this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.attacker = null; this.onKill = null; this.turn = 0; this.log = []; this.W = STORY[0]; }
  get left() { return this.list.reduce((n, e) => n + (e.alive ? 1 : 0), 0); }
  clear() { this.list.forEach(e => e.dispose()); this.list = []; this.attacker = null; this.turn = 0; this.gap = 1.2; this.style = 0; this.log = []; }

  spawn(W = STORY[0]) {
    this.clear(); this.W = W; const f = this.flight;
    for (let i = 0; i < W.n; i++) { const e = new Rider(i, this.geo, this.scene, W), a = f.yaw - e.slot * 0.7, d = 360 + i * 16; e.pos.set(f.pos.x - Math.sin(a) * d, Math.max(f.pos.y + 70 + i * 8, 170), f.pos.z - Math.cos(a) * d); e.vel.set(Math.sin(a) * 20, -8, Math.cos(a) * 20); e.yaw = a + Math.PI; this.list.push(e); }
  }

  update(dt) {
    // The director hands out one attack at a time, in order, with a breather between.
    if (this.attacker && (!this.attacker.alive || this.attacker.state === 'slot')) { this.attacker = null; this.gap = lerp(...this.W.gap, this.left / this.W.n); }
    if (!this.attacker && this.combat.hp > 0) {
      this.gap -= dt; const ready = this.list.filter(e => e.alive && e.state === 'slot');
      if (this.gap <= 0 && ready.length) { const e = ready.find(e => e.i >= this.turn) || ready[0]; this.turn = (e.i + 1) % this.W.n; this.attacker = e; e.state = 'windup'; e.t = 0; e.style = this.style++ % 3 === 2 ? 'tail' : 'pass'; e.side = Math.random() < 0.5 ? -1 : 1; this.log.push(e.i); }
    }
    for (const e of this.list) { e.t += dt; e.alive ? this.fly(e, dt) : this.fall(e, dt); }
    this.list = this.list.filter(e => { if (e.gone) e.dispose(); return !e.gone; });
  }

  fly(e, dt) {
    const f = this.flight, P = f.pos, fl = this.v.set(-Math.sin(f.yaw), 0, -Math.cos(f.yaw)); let max = 88, turn = 1.7, mouth = 0, faceP = false; const behind = e.style === 'tail';
    if (e.state === 'enter' || e.state === 'slot') {
      const tired = 1 / this.combat.tire, a = f.yaw - e.slot * tired - Math.sin(e.t * 0.35 + e.seed) * 0.16, d = (74 + (e.i % 3) * 14 + Math.sin(e.t * 0.5 + e.seed) * 8) * (f.boosting ? 0.7 : 1) * (0.6 + 0.4 * tired); // worn-out riders drift into your sights
     
      e.goal.set(P.x - Math.sin(a) * d, P.y + 16 - clamp((P.y - (this.world.solid ? 160 : 430)) / 6, 0, 44) + (e.i % 3) * 11 + Math.sin(e.t * 0.8 + e.seed) * 6, P.z - Math.cos(a) * d);
      // Riders that see a fireball coming sometimes break away from it.
      if (e.jink > 0) { e.jink -= dt; e.goal.addScaledVector(f.right, e.jinkDir * 60); e.goal.y += 22; turn = 3.4; }
      else for (const s of this.combat.shots) if (s.mine && s.target === e && !s.seen && s.pos.distanceTo(e.pos) < 95) { s.seen = true; if (Math.random() < this.W.jink) { e.jink = 0.9; e.jinkDir = Math.random() < 0.5 ? -1 : 1; s.power *= 0.25; } }
      const far = e.goal.distanceTo(e.pos); if (e.state === 'enter' && (far < 45 || e.t > 8)) e.state = 'slot'; if (far > 160) max = 130;
      e.want.subVectors(e.goal, e.pos).multiplyScalar(0.7).add(f.vel);
    } else if (e.state === 'windup') {
      if (!behind) e.goal.copy(P).addScaledVector(fl, 190).addScaledVector(f.right, e.side * 24); else e.goal.copy(P).addScaledVector(fl, -62).addScaledVector(f.right, e.side * 9);
      e.goal.y += behind ? 9 : 14; max = 140; turn = 2.8; e.want.subVectors(e.goal, e.pos).multiplyScalar(1.2).add(f.vel);
      if (e.goal.distanceTo(e.pos) < 36 || e.t > 3) { e.state = 'run'; e.t = 0; e.fired = 0; this.audio.roar(this.combat.pan(e.pos)); this.onAttack?.(e); }
    } else if (e.state === 'run') {
      faceP = true; const n = this.W.shots, first = behind ? 1.0 : 0.65, step = behind ? 0.65 : 0.38, next = e.fired < n ? first + step * e.fired : undefined;
      if (!behind) { e.goal.copy(P).addScaledVector(f.right, e.side * 11); e.goal.y += 8; e.want.subVectors(e.goal, e.pos).normalize().multiplyScalar(26); }
      else { e.goal.copy(P).addScaledVector(fl, -58).addScaledVector(f.right, e.side * 7); e.goal.y += 8; e.want.subVectors(e.goal, e.pos).multiplyScalar(1.4).add(f.vel); max = 98; }
      turn = 2.8;
      if (next !== undefined) { mouth = clamp(1 - (next - e.t) / 0.45, 0, 1); if (mouth > 0) { e.rig.mouthPos(this.v2); this.fx.flash(FX.DARK, this.v2, 0.5 + mouth * 1.6, 0.05); } if (e.t > next) { e.fired++; this.shoot(e, behind); } }
      const near = e.pos.distanceTo(P); if (behind ? e.fired >= n && e.t > first + step * (n - 1) + 0.6 : near < 22 || (e.fired >= n && e.t > first + step * (n - 1) + 0.25) || e.t > 4) { e.state = 'break'; e.t = 0; this.onBreak?.(e); }
    } else if (e.state === 'break') { // peel off past the player, then climb back to a slot
      e.want.copy(fl).multiplyScalar(behind ? 105 : -46).addScaledVector(f.right, e.side * 34); e.want.y = 20; max = 115; if (e.t > 1.2) { e.state = 'slot'; e.t = e.seed * 3; }
    }
    // Keep apart from each other, the player and the ground.
    for (const o of this.list) if (o !== e && o.alive) { this.v2.subVectors(e.pos, o.pos); const d = this.v2.length(); if (d < 30 && d > 0.01) e.want.addScaledVector(this.v2, (30 - d) * 1.6 / d); }
    this.v2.subVectors(e.pos, P); const dp = this.v2.length(); if (dp < 15 && dp > 0.01) e.want.addScaledVector(this.v2, (15 - dp) * 5 / dp);
    const alt = e.pos.y - Math.max(this.world.ground(e.pos.x, e.pos.z), this.world.ground(e.pos.x + e.vel.x * 0.7, e.pos.z + e.vel.z * 0.7)); if (alt < 24) e.want.y += (24 - alt) * 4;
    const l = e.want.length(); if (l > max) e.want.multiplyScalar(max / l);
    e.vel.lerp(e.want, 1 - Math.exp(-turn * dt)); e.pos.addScaledVector(e.vel, dt); if (alt < 5) e.pos.y += (5 - alt);
    // Turn towards the way it flies, or gradually towards the player when attacking; never faster than a creature could.
    e.face = damp(e.face, faceP ? 1 : 0, 5, dt); const to = this.v2.subVectors(P, e.pos).normalize().multiplyScalar(e.face * 1.6), sp = e.vel.length() || 1; to.addScaledVector(e.vel, (1 - e.face) / sp + 0.05 / sp);
    const dy = wrapPi(Math.atan2(-to.x, -to.z) - e.yaw), rate = clamp(dy * 4.2, -2.7, 2.7); e.yaw = wrapPi(e.yaw + rate * dt);
    e.pitch = damp(e.pitch, clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)), -0.7, 0.7), 3, dt); e.bank = damp(e.bank, clamp(rate * 0.52, -1.1, 1.1), 6, dt);
    const look = clamp(wrapPi(Math.atan2(-(P.x - e.pos.x), -(P.z - e.pos.z)) - e.yaw), -0.8, 0.8); this.pose(e, dt, mouth, clamp(rate * 0.5, -1, 1), false, faceP ? look : look * 0.35);
    if (e.hp < e.max * 0.4 && Math.random() < dt * 9) this.fx.add(FX.SMOKE, e.pos, this.v2.copy(e.vel).multiplyScalar(0.3), 1.1, 1.2, 3.4);
  }

  shoot(e, behind) { // aims where the dragon will be if it keeps part of its turn
    const f = this.flight, W = this.W, speed = behind ? 66 : 92; e.rig.mouthPos(this.v2); const from = this.v2, d = from.distanceTo(f.pos), t = clamp(behind ? d / speed : d / (speed + 30), 0, 2);
    const at = f.predict(t, W.lead, this.v); if (behind) { at.addScaledVector(f.vel, -t); at.sub(from).normalize().multiplyScalar(speed).add(f.vel); } else at.sub(from).normalize().multiplyScalar(speed);
    const r = 3.4 * (1.1 - W.lead); at.x += (Math.random() - 0.5) * r; at.y += (Math.random() - 0.5) * r; at.z += (Math.random() - 0.5) * r; const pan = this.combat.pan(e.pos); this.combat.enemyShot(from, at, { dmg: W.dmg, behind, home: W.home }); this.audio.spit(pan); if (behind) this.audio.incoming(t, pan);
  }

  fall(e, dt) {
    if (e.t <= dt * 1.5) { this.fx.burst(e.pos, e.vel, 1); this.audio.boom(1, this.combat.pan(e.pos)); this.audio.roar(this.combat.pan(e.pos), 0.7); this.combat.cam.bump(0.3); this.onKill?.(e, this.left); }
    e.vel.y -= 26 * dt; e.vel.multiplyScalar(Math.exp(-0.35 * dt)); e.pos.addScaledVector(e.vel, dt); e.bank += dt * 4.2; e.pitch = damp(e.pitch, -0.9, 1.5, dt);
    if (Math.random() < dt * 40) this.fx.add(Math.random() < 0.55 ? FX.SMOKE : FX.FIRE, e.pos, this.v.copy(e.vel).multiplyScalar(0.2), 0.9, 2, 4.5);
    this.pose(e, dt, 0.8, 0, true, 0);
    if (e.pos.y < this.world.ground(e.pos.x, e.pos.z) + 2 || e.t > 2.4) { this.fx.burst(e.pos, this.v.set(0, 4, 0), 1.1); this.audio.boom(0.7, this.combat.pan(e.pos)); e.gone = true; }
  }

  pose(e, dt, mouth, turn, limp, look) {
    const g = e.rig.group; g.position.copy(e.pos); g.rotation.set(e.pitch, e.yaw, e.bank); e.heat = Math.max(0, e.heat - dt * 5); e.rig.mat.uniforms.uHeat.value = e.heat;
    const sp = e.vel.length(); e.rig.animate(dt, { rate: limp ? 0.2 : sp > 85 ? 1.7 : 1.05, amp: limp ? 0.15 : 0.5, sweep: limp ? 0.5 : sp > 85 ? 0.35 : 0, turn, bank: limp ? 0 : e.bank, climb: 0, mouth, lookX: look || 0, lookY: 0 });
  }
}
