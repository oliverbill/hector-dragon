// Combat: the player's breath, lightning and charged fireball, target lock, and every projectile in the air.
import * as THREE from 'three';
import { clamp } from './gfx.js';
import { FX } from './effects.js';

const BOLT_RANGE = 125, BREATH_RANGE = 88, FLAME = 165, BREATH_DPS = 70, CHARGE_TIME = 1.1, LOCK = 230;

export class Combat {
  constructor(flight, fx, audio, cam, level) { this.harm = 1; this.tough = 1; this.level = level; this.onHit = null; this.f = flight; this.fx = fx; this.audio = audio; this.cam = cam; this.shots = []; this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.mouth = new THREE.Vector3(); this.dir = new THREE.Vector3(); this.reset(); }
  reset() { this.tire = 1; this.mercy = 0; this.grace = 0; this.hp = 100; this.heat = 100; this.burning = false; this.empty = false; this.charge = 0; this.charging = false; this.ballCd = 0; this.tap = 0; this.target = null; this.shots.length = 0; this.emit = 0; this.hurtT = 0; this.breathHit = 0; this.contact = new Map(); this.stats = { shots: 0, hits: 0, dodged: 0, taken: 0 }; }

  // Every point of damage goes through here, so every hit is confirmed on screen and by ear.
  strike(e, dmg, kind) { const took = e.damage(dmg * this.level.now.power * this.tire * (1 + 0.15 * this.mercy) / this.tough); if (took > 0) this.onHit?.(e, took, kind, !e.alive && !e.boss); return took; }

  pickTarget(foes) { // nearest to the aim line, with a bonus for the current lock and a big one for an open core
    // a giant fills the sky: the head can swing far to the side to keep it in sight while circling
    let best = null, score = -9;
    for (const e of foes) {
      if (!e.alive || !e.lock) continue; const d = this.v.subVectors(e.pos, this.f.pos), len = d.length(); if (len > (e.boss ? 340 : LOCK)) continue;
      const a = d.multiplyScalar(1 / len).dot(this.f.aim), keep = e === this.target ? 0.035 : 0; if (a + keep < (e.boss ? -0.25 : 0.905 - Math.min(0.06, (this.tire - 1) * 0.04))) continue; const c = a + keep + (e.weak ? 0.8 : 0) - len * 0.00012; if (c > score) { score = c; best = e; }
    }
    return best;
  }

  // The roll was pressed: note which shots it is answering.
  rolled() { const f = this.f; for (const s of this.shots) { if (s.mine) continue; const rel = this.v.subVectors(s.pos, f.pos), vr = this.v2.subVectors(s.vel, f.vel), t = -rel.dot(vr) / vr.lengthSq(); if (t > 0 && t < 0.95 && rel.addScaledVector(vr, t).length() < 9) s.rolled = true; } }

  update(dt, inp, foes, armed = true) {
    const f = this.f, fx = this.fx; this.grace = Math.max(0, this.grace - dt); this.hurtT = Math.max(0, this.hurtT - dt); this.ballCd = Math.max(0, this.ballCd - dt); this.breathHit = Math.max(0, this.breathHit - dt);
    f.rig.mouthPos(this.mouth); this.target = this.pickTarget(foes);
    // Aim bends gently towards the lock.
    this.dir.copy(f.aim); if (this.target) { this.v.copy(this.target.pos).addScaledVector(this.target.vel, 0.12).sub(this.mouth).normalize(); this.dir.lerp(this.v, this.target.boss ? 1 : 0.75).normalize(); }

    // Breath: a stream while fire is held.
    if (this.empty && this.heat > 22) this.empty = false;
    const was = this.burning; this.burning = armed && inp.fire && !this.empty && !this.charging && this.heat > 0;
    this.heat = clamp(this.heat + (this.burning ? -21 : 26) * dt, 0, 100); if (this.heat <= 0) this.empty = true;
    const zap = this.level.now.bolt || 0; if (this.burning !== was || (this.burning && zap !== this.zapped)) { if (this.burning && was) this.audio.breath(false, this.zapped); this.audio.breath(this.burning, zap); this.zapped = zap; this.boltT = 0; }
    if (!this.burning) this.contact.clear();
    if (this.burning && zap) this.lightning(dt, foes, zap); else if (this.burning) this.flame(dt, foes);

    // Fireball: hold to charge, let go to throw. A tap during the short cooldown is remembered.
    if (inp.ball && this.ballCd > 0) this.tap = 0.25; else this.tap = Math.max(0, this.tap - dt);
    if (armed && (inp.ball || (this.tap > 0 && !this.charging)) && this.ballCd <= 0) {
      this.tap = 0; if (!this.charging) { this.charging = true; this.charge = 0; this.audio.charge(true); }
      const full = this.charge >= 1; this.charge = Math.min(1, this.charge + dt / CHARGE_TIME); if (!full && this.charge >= 1) this.audio.ready();
      fx.flash(FX.FIRE, this.v.copy(this.mouth).addScaledVector(this.dir, 0.8 + this.charge), 0.5 + this.charge * 2.1 + Math.sin(this.f.rig.t * 30) * 0.12 * this.charge, 0.05);
      if (Math.random() < dt * 30 * this.charge) { const R = () => (Math.random() - 0.5) * 9; this.v2.set(this.v.x + R(), this.v.y + R(), this.v.z + R()); fx.add(FX.SPARK, this.v2, this.v.sub(this.v2).multiplyScalar(3).add(f.vel), 0.32, 0.3, 0.1); }
    } else if (this.charging) {
      this.charging = false; this.audio.charge(false); this.ballCd = 0.5; const c = Math.max(0.15, this.charge); this.stats.shots++;
      this.shots.push({ mine: true, pos: this.mouth.clone(), vel: this.dir.clone().multiplyScalar(165).add(f.vel), t: 0, life: 2.6, size: 0.9 + c * 2.0, dmg: 10 + c * 50, target: this.target, power: c, bolt: zap });
      this.audio.launch(c); this.charge = 0;
    }
    this.mouthOpen = this.burning ? 1 : this.charging ? 0.55 + this.charge * 0.3 : Math.max(0, this.ballCd - 0.1) * 3;
    this.updateShots(dt, foes);
  }
  dodgedOne() { this.stats.dodged++; this.onDodge?.(); }
  cancelCharge() { if (this.charging) { this.charging = false; this.charge = 0; this.audio.charge(false); } }

  flame(dt, foes) {
    const f = this.f, fx = this.fx, k = () => Math.random() - 0.5; this.emit += dt * 78;
    while (this.emit > 1) { this.emit--; this.v.copy(this.dir).multiplyScalar(FLAME - 38 + k() * 22).add(f.vel); this.v.x += k() * 13; this.v.y += k() * 13; this.v.z += k() * 13; this.v2.copy(this.mouth).addScaledVector(this.v, Math.random() * 0.016); fx.add(FX.FIRE, this.v2, this.v, 0.62 + k() * 0.2, 0.7, 6.2, 0.7); }
    let boss = null; const seen = new Set();
    for (const e of foes) {
      if (!e.alive || (e.boss && boss === e.boss)) continue; this.v.subVectors(e.pos, this.mouth); const along = this.v.dot(this.dir), r = e.radius - 1; if (along < 0 || along - (e.boss ? e.radius : 0) > BREATH_RANGE) continue;
      const off = Math.sqrt(Math.max(0, this.v.lengthSq() - along * along)); if (off > r + along * 0.12) continue; if (e.boss) boss = e.boss;
      // Damage starts when the flame gets there, not when the button goes down.
      seen.add(e); const c = (this.contact.get(e) || 0) + dt; this.contact.set(e, c); if (c < along / FLAME) continue;
      this.strike(e, BREATH_DPS * dt, 'breath'); e.heat = 1; this.breathHit = 0.12; if (Math.random() < dt * 24) fx.add(FX.FIRE, e.pos, e.vel, 0.4, 2 + r * 0.3, 4 + r * 0.6);
    }
    for (const e of this.contact.keys()) if (!seen.has(e)) this.contact.delete(e);
  }

  // Lightning reaches further than fire, locks on, and at the last level jumps between riders.
  lightning(dt, foes, jumps) {
    const f = this.f, fx = this.fx; this.boltT = (this.boltT || 0) - dt; const near = (from, R, skip) => { let b = null, bd = R; for (const e of foes) if (e.alive && !e.boss && !skip.includes(e)) { const d = e.pos.distanceTo(from); if (d < bd) { bd = d; b = e; } } return b; };
    let first = this.target?.boss && this.v.subVectors(this.target.pos, this.mouth).length() - this.target.radius < BOLT_RANGE ? this.target : null, bs = 0.93; if (!first) for (const e of foes) { if (!e.alive || !e.lock || e.boss) continue; this.v.subVectors(e.pos, this.mouth); const d = this.v.length(); if (d - e.radius > BOLT_RANGE) continue; const c = this.v.dot(f.aim) / d + (e === this.target ? 0.04 : 0) + (e.weak ? 0.08 : 0); if (c > bs) { bs = c; first = e; } }
    const hit = []; for (let e = first, from; e && hit.length < jumps; from = e.pos, e = near(from, 60, hit)) hit.push(e);
    hit.forEach((e, i) => { this.strike(e, BREATH_DPS * dt * (i ? 0.6 : 1), 'bolt'); e.heat = 0.6; if (i === 0) this.breathHit = 0.12; });
    if (this.boltT <= 0) {
      this.boltT = 0.06; let from = this.mouth; const k = () => Math.random() - 0.5;
      if (hit.length) hit.forEach((e, i) => { fx.bolts.bolt(from, e.pos, i ? 0.34 : 0.62, 0.10, 3); this.v.set(k() * 30, k() * 30, k() * 30).add(e.vel); fx.add(FX.SPARK, e.pos, this.v, 0.35, 0.5, 0.1); from = e.pos; });
      else { this.v.copy(this.dir).multiplyScalar(46 + Math.random() * 14).add(this.mouth); this.v.x += k() * 12; this.v.y += k() * 12; this.v.z += k() * 12; fx.bolts.bolt(this.mouth, this.v, 0.2, 0.07, 1); } // nothing in reach: one thin spark
    }
    fx.flash(FX.FIRE, this.mouth, 1.1, 0.05);
  }

  enemyShot(pos, vel, o = {}) { this.shots.push({ mine: false, pos: pos.clone(), vel: vel.clone(), t: 0, life: 4.2, size: 1.9, dmg: 9, kind: FX.DARK, near: false, ...o }); }

  updateShots(dt, foes) {
    const f = this.f, fx = this.fx;
    for (const s of this.shots) {
      s.t += dt; const hot = s.mine ? FX.FIRE : s.kind; let struck = null;
      if (s.mine && s.target?.alive) { const sp = s.vel.length(); this.v.copy(s.target.pos).addScaledVector(s.target.vel, 0.1).sub(s.pos).normalize(); s.vel.multiplyScalar(1 / sp).lerp(this.v, 1 - Math.exp(-(2.2 + s.power * 3.4) * dt)).normalize().multiplyScalar(sp); }
      // Enemy shots bend a little towards you, but give up close in or once you roll.
      if (!s.mine && s.home && !f.dodging && s.pos.distanceTo(f.pos) > 20) { const sp = s.vel.length(); this.v.subVectors(f.pos, s.pos).addScaledVector(f.vel, s.pos.distanceTo(f.pos) / (sp + 20)).normalize(); s.vel.multiplyScalar(1 / sp).lerp(this.v, 1 - Math.exp(-s.home * dt)).normalize().multiplyScalar(sp); }
      for (let k = 0; k < 2 && !struck; k++) {
        s.pos.addScaledVector(s.vel, dt / 2);
        if (s.mine) { for (const e of foes) if (e.alive && e.pos.distanceTo(s.pos) < e.radius + s.size && !(e.name === 'hide' && s.target?.boss && s.t < 1.2)) { struck = e; break; } }
        else if (s.pos.distanceTo(f.pos) < 3.2 + s.size * 0.25) { if (!f.safe) struck = f; else s.rolled = true; }
      }
      // A shot that has gone past after a roll was dodged.
      if (!s.mine && !s.near && s.rolled && this.v.subVectors(s.pos, f.pos).dot(this.v2.subVectors(s.vel, f.vel)) > 0) { s.near = true; if (!struck) { this.dodgedOne(); } }
      const ground = f.world.solid && s.pos.y < f.world.ground(s.pos.x, s.pos.z) + 0.5; fx.flash(hot, s.pos, s.size * 1.35, 0.04);
      if (s.spear) { this.v.copy(s.vel).normalize().multiplyScalar(-26).add(s.pos); fx.foe.bolt(this.v, s.pos, 0.5, 0.05, 0); }
      if (s.mine && s.bolt && Math.random() < 0.3) { this.v.set((Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11, (Math.random() - 0.5) * 11).add(s.pos); fx.bolts.bolt(s.pos, this.v, 0.16, 0.08, 0); }
      s.puff = (s.puff || 0) + dt * 46; while (s.puff > 1) { s.puff--; const r = () => (Math.random() - 0.5) * 5; this.v.copy(s.vel).multiplyScalar(0.12); this.v.x += r(); this.v.y += r(); this.v.z += r(); fx.add(hot, s.pos, this.v, 0.36, s.size * 1.05, s.size * 0.3); }
      if (!struck && !ground && s.t <= s.life) continue; s.dead = true;
      if (!s.mine) { if (struck) { fx.burst(s.pos, f.vel, 0.5, hot); this.hurt(s.dmg, Math.sign(this.v.subVectors(s.pos, f.pos).dot(f.right)) || 1); } continue; }
      if (!struck && !ground) { for (let i = 0; i < 5; i++) fx.add(FX.SMOKE, s.pos, this.v.set((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9, (Math.random() - 0.5) * 9), 0.7, 1.2, 3.2, 1); this.audio.miss(this.pan(s.pos)); continue; } // burnt out: a miss
      const p = 0.45 + s.size * 0.22; fx.burst(s.pos, this.v.set(0, 0, 0), p); this.audio.boom(p, this.pan(s.pos)); this.cam.bump(0.10 + s.power * 0.14); let any = false;
      if (struck?.boss) { this.strike(struck, s.dmg, 'ball'); any = true; } // one part of a boss per ball
      else for (const e of foes) { if (!e.alive || e.boss) continue; const d = e.pos.distanceTo(s.pos), R = 9 + s.power * 10; if (d < R) { this.strike(e, s.dmg * (d < 7 + s.size ? 1 : 1 - (d - 7) / R), 'ball'); any = true; } }
      if (any) this.stats.hits++;
    }
    if (this.shots.some(s => s.dead)) this.shots = this.shots.filter(s => !s.dead);
  }

  hurt(d, side = 0) { if (this.hp <= 0 || this.grace > 0) return; this.grace = 0.6; // a moment of safety, so one volley cannot take everything
    d *= (1 - 0.13 * this.mercy) * this.harm; this.hp = Math.max(0, this.hp - d); this.stats.taken += d; this.hurtT = 0.5; this.f.rig.flash = 0.9; this.f.rig.flinch(0.42, -side); this.cam.bump(0.55); this.audio.hurt(); this.onHurt?.(this.hp, d); }
  heal(n) { this.hp = Math.min(100, this.hp + n); }
  pan(p) { this.v2.subVectors(p, this.f.pos).normalize(); return clamp(this.v2.dot(this.f.right), -1, 1) * 0.7; }
}
