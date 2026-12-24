// Flight: how the player's dragon moves, dodges and boosts, and the camera that follows it.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapPi } from './gfx.js';
import { BOUND, riverX } from './world.js';

const CRUISE = 38, BOOST = 76, ROLL = 0.62, UP = new THREE.Vector3(0, 1, 0);

export class Flight {
  constructor(world, rig) { this.world = world; this.rig = rig; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.fwd = new THREE.Vector3(); this.right = new THREE.Vector3(); this.aim = new THREE.Vector3(); this.reset(); }

  reset() {
    this.pos.set(riverX(640) + 10, 105, 640); this.yaw = 0.05; this.pitch = 0; this.bank = 0; this.bankV = 0; this.speed = CRUISE; this.energy = 100; this.slide = 0;
    this.dodgeT = 0; this.dodgeCd = 0; this.dodgeDir = 1; this.boosting = false; this.spent = false; this.turnBack = false; this.sx = this.sy = 0; this.arena = null; this.minY = 0; this.update(0, { x: 0, y: 0 });
  }
  get dodging() { return this.dodgeT > 0; }
  get safe() { return this.dodgeT > 0.1; } // most of the roll cannot be hit
  get yawRate() { return -this.sx * (this.boosting ? 1.05 : 1.35); }

  dodge(dir) { if (this.dodgeCd > 0 || this.dodgeT > 0) return false; this.dodgeT = ROLL; this.dodgeCd = 1.05; this.dodgeDir = dir; return true; }

  // Where the dragon will be in t seconds if it keeps doing k (0 to 1) of its current turn.
  predict(t, k, out) { const n = 6, h = t / n, cp = Math.cos(this.pitch); let y = this.yaw; out.copy(this.pos); for (let i = 0; i < n; i++) { y += this.yawRate * k * h; out.x -= Math.sin(y) * cp * this.speed * h; out.y += this.fwd.y * this.speed * h; out.z -= Math.cos(y) * cp * this.speed * h; } return out; }

  update(dt, inp) {
    let { x, y } = inp; const A = this.arena, cx = A ? A.x : 0, cz = A ? A.z : 0, R = A ? A.r : BOUND, dx = this.pos.x - cx, dz = this.pos.z - cz;
    // Edge of the valley, or of the boss's arena: ease the dragon round instead of hitting a wall.
    const r = Math.hypot(dx, dz), home = wrapPi(Math.atan2(dx, dz) - this.yaw);
    if (r > R) this.turnBack = true; if (r < R - 90 || Math.abs(home) < 0.25) this.turnBack = false;
    if (this.turnBack) x = clamp(-home * 1.6, -1, 1);
    // Too close to the boss: bend the path round it.
    if (A?.core && r < A.core * 1.5 && Math.abs(home) < 1.2) { const s = this.veer ||= (home > 0 ? 1 : -1); x = lerp(x, s, smooth(A.core * 1.5, A.core * 1.08, r)); } else this.veer = 0;
    this.sx = damp(this.sx, x, 6.6, dt); this.sy = damp(this.sy, y, 9, dt);

    if (this.spent && this.energy > 25) this.spent = false;
    this.boosting = !!inp.boost && !this.spent && this.energy > 0;
    this.energy = clamp(this.energy + (this.boosting ? -24 : 17) * dt, 0, 100); if (this.energy <= 0) this.spent = true;

    this.yaw = wrapPi(this.yaw + this.yawRate * dt);
    const alt = this.pos.y - this.world.ground(this.pos.x, this.pos.z);
    let want = this.sy * (this.sy > 0 ? 0.88 : 0.95);
    // Pull out before the ground, level off at the ceiling. Look ahead so hills are cleared too.
    const ahead = Math.max(this.world.ground(this.pos.x + this.fwd.x * 45, this.pos.z + this.fwd.z * 45), this.world.ground(this.pos.x + this.fwd.x * 95, this.pos.z + this.fwd.z * 95));
    const low = Math.min(alt, this.pos.y - ahead + 6, this.pos.y - this.minY); want = Math.max(want, lerp(0.75, -1, smooth(6, 34, low)));
    want = Math.min(want, lerp(0.9, -0.12, smooth(560, 640, this.pos.y)));
    this.pitch = damp(this.pitch, want, 3.8, dt);
    const target = (this.boosting ? BOOST : CRUISE) - Math.sin(this.pitch) * (this.pitch > 0 ? 7 : 20);
    this.speed = damp(this.speed, target, this.boosting ? 3.2 : 1.7, dt);

    const cp = Math.cos(this.pitch);
    this.fwd.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp); this.right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    this.vel.copy(this.fwd).multiplyScalar(this.speed);
    this.dodgeCd = Math.max(0, this.dodgeCd - dt); let roll = 0;
    if (this.dodgeT > 0) {
      this.dodgeT = Math.max(0, this.dodgeT - dt); const u = 1 - this.dodgeT / ROLL, side = this.dodgeDir * 62 * Math.sin(u * Math.PI);
      this.vel.addScaledVector(this.right, side); this.slide += side * dt; roll = -this.dodgeDir * smooth(0, 1, u) * Math.PI * 2; if (this.dodgeT === 0) this.bankV -= this.dodgeDir * 3.4; // rolls a little too far, then settles
    }
    this.slide *= Math.exp(-(this.dodgeT > 0 ? 2.2 : 5.5) * dt); // how far the camera has fallen behind sideways
    this.pos.addScaledVector(this.vel, dt);
    if (A?.core) { const ex = this.pos.x - cx, ez = this.pos.z - cz, d = Math.hypot(ex, ez) || 1; if (d < A.core) { this.pos.x = cx + ex / d * A.core; this.pos.z = cz + ez / d * A.core; } }
    if (A?.posts) for (const p of A.posts) { const ex = this.pos.x - p.x, ez = this.pos.z - p.z, d = Math.hypot(ex, ez); if (d < 16 && d > 0.1) { this.pos.x = p.x + ex / d * 16; this.pos.z = p.z + ez / d * 16; } }
    const floor = Math.max(this.world.ground(this.pos.x, this.pos.z), 0) + 4.5; if (this.pos.y < floor) { this.pos.y = floor; this.pitch = Math.max(this.pitch, 0.18); }

    // The lean leads the turn: driven by the stick, not by the turn rate, on a spring that overshoots slightly.
    const lean = -x * (this.boosting ? 1.13 : 0.98); let left = dt; while (left > 0) { const h = Math.min(left, 1 / 120); this.bankV += ((lean - this.bank) * 118 - this.bankV * 15.5) * h; this.bank += this.bankV * h; left -= h; }
    this.aim.copy(this.fwd).addScaledVector(this.right, this.sx * 0.20); this.aim.y += this.sy * 0.13; this.aim.normalize();
    const g = this.rig.group; g.position.copy(this.pos); g.rotation.set(this.pitch, this.yaw - this.sx * 0.12, this.bank + roll);
  }

  animate(dt, mouth, look) {
    const b = this.boosting, climb = this.sy, glide = !b && this.pitch < -0.15;
    this.rig.animate(dt, { rate: b ? 1.9 : glide ? 0.5 : 0.95 + Math.max(0, climb) * 0.75, amp: this.dodging ? 0.1 : b ? 0.34 : glide ? 0.10 : 0.46 + Math.max(0, climb) * 0.2, sweep: this.dodging ? 0.45 : b ? 0.42 : glide ? 0.40 : 0, tuck: this.dodging ? 1 : 0, turn: -this.sx, bank: this.dodging ? 0 : this.bank, climb, mouth, lookX: look.x, lookY: look.y });
  }
}

export class ChaseCam {
  constructor(cam) { this.cam = cam; this.yaw = 0; this.pitch = 0; this.roll = 0; this.dist = 17; this.fov = 60; this.shake = 0; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.look = new THREE.Vector3(); this.t = 0; }
  snap(f) { this.yaw = f.yaw; this.pitch = f.pitch; }
  bump(a) { if (!this.calm) this.shake = Math.min(1, this.shake + a); }

  // giant: { pos, open } while a boss is up. The camera then turns part of the way towards it, more when its core is open.
  update(dt, f, world, portrait, giant) {
    this.t += dt; let yaw = f.yaw, pit = f.pitch; this.big = damp(this.big || 0, giant ? 1 : 0, 2.2, dt);
    if (giant) { const dx = giant.pos.x - f.pos.x, dz = giant.pos.z - f.pos.z, d = Math.hypot(dx, dz), off = wrapPi(Math.atan2(-dx, -dz) - f.yaw), lim = portrait ? 0.16 : 0.42, k = giant.open ? 0.9 : portrait ? 0.86 : 0.66, keep = Math.max(0, Math.abs(off) - lim); yaw = f.yaw + Math.sign(off) * Math.min(1.75, Math.max(Math.abs(off) * 0.4, keep * k)); pit = lerp(f.pitch * 0.55, Math.atan2(giant.pos.y - f.pos.y, d) * 0.8, giant.open ? 0.75 : 0.45); }
    this.yaw += wrapPi(yaw - this.yaw) * (1 - Math.exp(-(giant ? 3.4 : 4.6) * dt)); this.pitch = damp(this.pitch, pit, 4.2, dt);
    this.roll = damp(this.roll, f.bank * (this.calm ? 0 : 0.20), 4.5, dt); this.dist = damp(this.dist, (f.boosting ? 20.5 : 18) + Math.max(0, f.pitch) * 6 + (portrait ? 5 : 0) + this.big * 7, 3, dt);
    this.fov = damp(this.fov, (portrait ? 74 : 60) + (f.boosting && !this.calm ? 13 : 0), 3.5, dt); this.shake = Math.max(0, this.shake - dt * 2.2);
    const cp = Math.cos(this.pitch * 0.82), sp = Math.sin(this.pitch * 0.82), sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), c = this.cam, back = f.sx * -1.6 - f.slide * 0.55;
    c.position.set(f.pos.x + sy * cp * this.dist, f.pos.y - sp * this.dist + 7.0 + this.big * 2.5, f.pos.z + cy * cp * this.dist).addScaledVector(f.right, back);
    const floor = world.ground(c.position.x, c.position.z) + 3; if (c.position.y < floor) c.position.y = floor;
    this.look.set(f.pos.x - sy * cp * 60, f.pos.y + sp * 60 - 2.5, f.pos.z - cy * cp * 60).addScaledVector(f.right, (f.sx * 6 - f.slide * 0.55) * (1 - this.big));
    c.up.copy(UP).applyAxisAngle(f.fwd, -this.roll); c.lookAt(this.look); this.finish(dt);
  }
  finish() {
    const c = this.cam; if (this.shake > 0) { const s = this.shake * this.shake; c.rotateX(Math.sin(this.t * 61) * 0.022 * s); c.rotateY(Math.sin(this.t * 53 + 1) * 0.022 * s); c.rotateZ(Math.sin(this.t * 47 + 2) * 0.03 * s); }
    if (Math.abs(c.fov - this.fov) > 0.02) { c.fov = this.fov; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }

  // Low, wide view past the dragon at the thing rising from the clouds.
  reveal(dt, f, at, portrait) {
    this.t += dt; this.shake = Math.max(0, this.shake - dt * 1.2); const c = this.cam, dx = f.pos.x - at.x, dz = f.pos.z - at.z, d = Math.hypot(dx, dz) || 1;
    c.position.set(f.pos.x + dx / d * 21 + dz / d * 9, f.pos.y + 3.5, f.pos.z + dz / d * 21 - dx / d * 9); c.up.copy(UP); this.look.set(at.x, at.y + 22, at.z); c.lookAt(this.look); this.fov = portrait ? 80 : 58; this.finish(dt); this.yaw = f.yaw; this.pitch = f.pitch;
  }
  // Three-quarter view of the key art, used behind the title and the results.
  poster(dt, f, portrait) {
    this.t += dt; const a = this.t * 0.07, c = this.cam, d = portrait ? 25 : 16, sway = Math.sin(a) * 0.35;
    const ox = Math.cos(sway - 0.15) * d, oz = -5 + Math.sin(sway - 0.15) * d, sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
    c.position.set(f.pos.x + ox * cy + oz * sy, f.pos.y + 1.2 + Math.sin(a * 1.7), f.pos.z - ox * sy + oz * cy); c.up.copy(UP);
    const lz = portrait ? -1 : 3.6; this.look.set(f.pos.x + lz * sy, f.pos.y + (portrait ? -7.5 : 1.6), f.pos.z + lz * cy); c.lookAt(this.look);
    this.fov = portrait ? 66 : 56; c.fov = this.fov; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
