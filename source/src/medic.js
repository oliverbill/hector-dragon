// Medic: clouds with a red cross that appear after each wave. Touching one, even with a wingtip, gives back part of the dragon's health.
import * as THREE from 'three';
import { clamp, wrapPi, propMaterial, mergeColored } from './gfx.js';
import { FX } from './effects.js';
import { BOUND, CLOUD_Y } from './world.js';

export const HEAL = 25;
const SIZE = 1.35, REACH = 28; // cloud edge (about 15) plus the dragon's wing

function cloudGeometry() {
  const at = (x, y, z, s, sy = s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(s, sy, s)), ball = () => new THREE.IcosahedronGeometry(1, 3), parts = [];
  for (const [x, y, z, s] of [[0, 0.6, 0, 5.4], [-5.2, -0.6, 0.2, 4], [5.2, -0.5, -0.2, 4.2], [-2.8, 2.9, -0.4, 3.6], [3, 3.1, 0.2, 3.7], [-8.4, -1.8, 0, 2.5], [8.5, -1.7, 0, 2.6], [0, -1.9, 0.3, 4.4]]) parts.push({ g: ball(), color: '#e3edf6', grad: '#ffffff', m: at(x, y, z, s, s * 0.86) });
  // a cross on both faces
  for (const s of [-1, 1]) { parts.push({ g: new THREE.BoxGeometry(2.5, 8, 0.9), color: '#f0202a', glow: true, m: at(0, 0.8, s * 5.5, 1) }); parts.push({ g: new THREE.BoxGeometry(8, 2.5, 0.9), color: '#f0202a', glow: true, m: at(0, 0.8, s * 5.5, 1) }); }
  return mergeColored(parts);
}

export class Medic {
  constructor(scene, fx) {
    this.fx = fx; this.v = new THREE.Vector3(); this.onHeal = null; const geo = cloudGeometry(), mat = propMaterial();
    this.list = Array.from({ length: 3 }, (_, i) => { const m = new THREE.Mesh(geo, mat); m.visible = false; m.frustumCulled = false; scene.add(m); return { m, pos: m.position, on: false, t: 0, y: 0, seed: i * 2.1 }; });
  }
  get live() { return this.list.filter(c => c.on); }
  clear() { for (const c of this.list) { c.on = false; c.m.visible = false; } }

  // Ahead of the dragon, one after the other, a little to either side, and always inside the flying area.
  spawn(f, n) {
    this.clear(); const A = f.arena, cx = A ? A.x : 0, cz = A ? A.z : 0, R = (A ? A.r : BOUND) - 60, flip = Math.random() < 0.5 ? -1 : 1; let yaw = f.yaw;
    const p = this.v.set(f.pos.x, 0, f.pos.z);
    for (let i = 0; i < n; i++) {
      const step = i ? 85 : 125, x = p.x - Math.sin(yaw) * step, z = p.z - Math.cos(yaw) * step;
      if (Math.hypot(x - cx, z - cz) > R) yaw += clamp(wrapPi(Math.atan2(p.x - cx, p.z - cz) - yaw), -1.1, 1.1);
      p.x -= Math.sin(yaw) * step; p.z -= Math.cos(yaw) * step; const side = flip * (i % 2 ? -1 : 1) * (i ? 16 : 7), c = this.list[i];
      c.pos.set(p.x + Math.cos(yaw) * side, 0, p.z - Math.sin(yaw) * side);
      const low = f.world.solid ? f.world.ground(c.pos.x, c.pos.z) + 32 : CLOUD_Y + 45; c.y = clamp(f.pos.y, low, 540); c.pos.y = c.y; c.on = true; c.t = -i * 0.18; c.m.scale.setScalar(0.001); c.m.visible = true;
    }
  }

  // hp: a dragon in full health leaves the cloud for later.
  update(dt, f, cam, hp, active) {
    for (const c of this.list) {
      if (!c.on) continue; c.t += dt; c.pos.y = c.y + Math.sin(c.t * 1.3 + c.seed) * 1.6; const k = clamp(c.t / 0.6, 0.001, 1); c.m.scale.setScalar(SIZE * k * (2 - k) * (1 + Math.sin(c.t * 3 + c.seed) * 0.025));
      c.m.rotation.y = Math.atan2(cam.x - c.pos.x, cam.z - c.pos.z); c.m.visible = cam.distanceTo(c.pos) > 17; // the cross always faces you
      if (active && hp > 0 && hp < 100 && c.t > 0.2 && c.pos.distanceTo(f.pos) < REACH) { c.on = false; c.m.visible = false; this.puff(c.pos, f.vel); hp = Math.min(100, hp + HEAL); this.onHeal?.(HEAL); }
    }
  }
  puff(p, vel) {
    const r = () => Math.random() - 0.5, v = new THREE.Vector3(), q = new THREE.Vector3();
    for (let i = 0; i < 14; i++) { q.set(p.x + r() * 12, p.y + r() * 7, p.z + r() * 12); v.set(r() * 16, r() * 12 + 4, r() * 16).addScaledVector(vel, 0.5); this.fx.add(FX.MIST, q, v, 0.9, 2.5, 6, 1); }
    this.fx.add(FX.RING, p, vel, 0.5, 3, 15);
  }
}
