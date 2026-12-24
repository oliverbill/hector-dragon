// Zeus: a giant storm god, waist-deep in the clouds between golden columns.
// He hurls lightning spears, calls strikes down on the dragon's path and claps his fists. His belt medallion is the core.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapPi, shared, propMaterial, mergeColored } from './gfx.js';
import { Builder, K } from './dragon.js';
import { Boss, Part, SCALE } from './boss.js';
import { FX } from './effects.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const ZEUS = {
  id: 'zeus', hp: 14000, core: 3, open: [7, 6.5, 6], shot: 12, strike: 10, ring: 13, ringColors: ['#1a2c6a', '#4a7bea', '#ffe9a8', '#ffffff'], first: ['spears', 'open'],
  plans: [[['strikes', 'spears', 'open']], [['spears', 'slam', 'open'], ['strikes', 'spears', 'open']], [['strikes', 'slam', 'open'], ['spears', 'strikes', 'open']]],
};
const C = {
  body: '#b87a4e', dark: '#5a3324', belly: '#c98d5e', bellyB: '#9a6340', horn: '#d9b052', hornB: '#8a5f22', claw: '#d9b052', tooth: '#f3ead6', maw: '#4a1c1a', tongue: '#8f4238',
  mem: '#b87a4e', memB: '#5a3324', glow: '#58a6ff', eye: '#eaf8ff', hair: '#d4d8de', hairB: '#8d95a5', cloth: '#2b3558', clothB: '#181d38', gold: '#dba93f', goldB: '#f6d781',
};
const CY = 5.0, PLATES = [[-1, 1], [1, 1], [-1, -1], [1, -1]];
const BONES = [['root', null, 0, 0, 0], ['chest', 'root', 0, 6.5, 0], ['core', 'root', 0, CY, -2.35], ['head', 'chest', 0, 12.2, 0], ['jaw', 'head', 0, 12.9, -0.5],
  ['uR', 'chest', 4.0, 10.5, 0], ['eR', 'uR', 7.2, 9.4, -0.7], ['wR', 'eR', 8.3, 12.8, -1.7], ['uL', 'chest', -4.0, 10.5, 0], ['eL', 'uL', -6.5, 7.4, -0.3], ['wL', 'eL', -7.0, 4.4, -2.5]];
PLATES.forEach(([x, y], i) => BONES.push(['p' + i, 'root', x * 1.3, CY + y * 1.3, -2.7]));
const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

export function buildZeus(hi = true) {
  const B = new Builder(BI), q = hi ? 1 : 0.6, sg = n => Math.max(6, Math.round(n * q)), z = V(0, 0, 1), x = V(1, 0, 0), ch = p => { const t = smooth(5.4, 8.0, p.y); return [['root', 1 - t], ['chest', t + 0.0001]]; };
  const skin = (t, y) => y > 0.75 ? C.bellyB : C.body, ball = (c, r, w = ch(V(...c)), col = C.body, s = 12) => B.ball(c, r, { seg: sg(s), rings: sg(s * 0.7), col, w });
  B.tube([[0, 3.6, 0.2, 2.75, 1.95], [0, 5.4, 0.15, 2.65, 1.85], [0, 7.0, 0.1, 2.9, 1.95], [0, 8.8, 0.05, 3.7, 2.25], [0, 10.2, 0.1, 3.9, 2.15], [0, 11.2, 0.2, 2.7, 1.6], [0, 12.0, 0.1, 1.3, 1.15], [0, 12.9, -0.1, 1.05, 1.0]], { seg: sg(26), rings: sg(30), ref: z, col: skin, w: ch });
  for (const s of [-1, 1]) {
    ball([s * 1.62, 9.55, -1.62], [1.72, 1.12, 0.82], undefined, C.belly, 14);                      // chest
    for (let i = 0; i < 3; i++) ball([s * 0.72, 8.15 - i * 0.98, -1.86 + i * 0.05], [0.70, 0.50, 0.38], undefined, C.belly); // abdomen
    for (let i = 0; i < 3; i++) ball([s * (2.35 - i * 0.1), 7.9 - i * 0.75, -1.2], [0.55, 0.36, 0.55]);              // ribs
    ball([s * 2.0, 11.25, 0.1], [1.6, 0.75, 0.95]); ball([s * 1.7, 9.4, 1.7], [1.8, 1.9, 0.8]);                       // shoulders' slope, back
  }
  // kilt, sash and belt
  B.tube([[0, 4.4, 0.2, 2.85, 2.05], [0, 2.4, 0.3, 3.5, 2.7], [0, -1, 0.5, 4.3, 3.4], [0, -7, 0.6, 4.9, 4.0], [0, -16, 0.6, 5.2, 4.4]], { seg: sg(24), rings: 12, ref: z, col: C.clothB, w: 'root' });
  for (let i = 0; i < 18; i++) { const a = i / 18 * 6.283, c = Math.cos(a), s = Math.sin(a), P = (k, y, r) => [c * 2.95 * k, y, s * 2.2 * k + 0.25, r, r * 0.55]; B.tube([P(1, 4.5, 0.42), P(1.2, 2.6, 0.62), P(1.45, -0.6, 0.72), P(1.62, -5, 0.6), P(1.75, -15, 0.6)], { seg: 7, rings: 8, ref: V(-s, 0, c), col: i % 3 ? C.cloth : '#3a4672', w: 'root' }); }
  const ringT = (y, rx, rz, r, col, w = 'root', r2 = r) => B.tube(Array.from({ length: 17 }, (_, i) => [Math.cos(i / 16 * 6.283) * rx, y, Math.sin(i / 16 * 6.283) * rz + 0.15, r, r2]), { seg: 8, rings: sg(36), col, w });
  ringT(CY, 2.85, 2.05, 0.32, C.gold, 'root', 0.85); ringT(CY + 0.85, 2.85, 2.05, 0.20, C.goldB); ringT(CY - 0.85, 2.95, 2.15, 0.20, C.goldB);
  for (let i = 0; i < 14; i++) { const a = Math.PI * (1.12 + i / 13 * 0.76) , c = Math.cos(a), s = Math.sin(a); if (Math.abs(c) > 0.42) B.ball([c * 3.12, CY, s * 2.3 + 0.15], [0.28, 0.42, 0.28], { seg: 7, rings: 5, col: C.goldB, w: 'root' }); }
  // medallion: four gold plates over a storm heart
  B.ball([0, CY, -2.35], [1.15, 1.15, 0.85], { seg: 16, rings: 12, col: '#e4f6ff', m: [K.EYE, 2, 0], w: 'core', outline: 1 });
  B.tube(Array.from({ length: 13 }, (_, i) => [Math.cos(i / 12 * 6.283) * 1.48, CY + Math.sin(i / 12 * 6.283) * 1.48, -2.45, 0.27]), { seg: 7, rings: sg(28), ref: z, col: C.gold, w: 'root' });
  PLATES.forEach(([px, py], i) => { B.ball([px * 0.70, CY + py * 0.70, -3.02], [0.88, 0.88, 0.40], { seg: 12, rings: 8, col: C.gold, w: 'p' + i }); B.ball([px * 0.72, CY + py * 0.72, -3.34], [0.42, 0.42, 0.2], { seg: 8, rings: 6, col: C.goldB, w: 'p' + i }); });
  // arms: right one raised with the lightning, left one ready at his side
  for (const [n, s] of [['R', 1], ['L', -1]]) {
    const S = BONES[BI['u' + n]].slice(2), E = BONES[BI['e' + n]].slice(2), W = BONES[BI['w' + n]].slice(2), at = (a, b, t) => a.map((v, k) => lerp(v, b[k], t)), w = (p, t) => { const a = smooth(0.02, 0.18, t), b = smooth(0.42, 0.58, t), c = smooth(0.90, 1, t); return [['chest', 1 - a], ['u' + n, a * (1 - b)], ['e' + n, b * (1 - c)], ['w' + n, c + 0.0001]]; };
    B.tube([[S[0] - s * 0.9, S[1] - 0.1, S[2], 1.45, 1.35], [...S, 1.45, 1.4], [...at(S, E, 0.5), 1.28, 1.2], [...E, 0.98, 0.95], [...at(E, W, 0.35), 1.12, 1.05], [...at(E, W, 0.75), 0.82, 0.8], [...W, 0.62, 0.62]], { seg: sg(16), rings: sg(28), ref: V(0.2, 0.3, 1).normalize(), col: C.body, w });
    B.ball([S[0] + s * 0.35, S[1] + 0.15, S[2]], [1.62, 1.45, 1.5], { seg: sg(14), rings: sg(10), col: C.body, w: [['chest', 0.35], ['u' + n, 0.65]] });
    const m = at(S, E, 0.52); B.ball([m[0], m[1] + 0.5, m[2] - 0.45], [1.25, 0.85, 0.85], { seg: sg(12), rings: sg(8), col: C.belly, w: 'u' + n });
    B.tube([[...at(E, W, 0.46), 1.16, 1.12], [...at(E, W, 0.70), 1.02, 1.0], [...at(E, W, 0.92), 0.86, 0.86]], { seg: sg(14), rings: 8, ref: V(0.2, 0.3, 1).normalize(), col: t => t < 0.2 || t > 0.82 ? C.goldB : C.gold, w: 'e' + n });
    // fist
    const d = V(W[0] - E[0], W[1] - E[1], W[2] - E[2]).normalize(), f = V(...W).addScaledVector(d, 0.85), side = V().crossVectors(d, z).normalize(), nrm = V().crossVectors(side, d); B.ball([f.x, f.y, f.z], [0.86, 0.86, 0.78], { seg: 12, rings: 9, col: C.body, w: 'w' + n });
    for (let i = 0; i < 4; i++) { const k = (i - 1.5) * 0.42, P = (u, v) => { const p = f.clone().addScaledVector(side, k).addScaledVector(d, u).addScaledVector(nrm, v); return [p.x, p.y, p.z, 0.27]; }; B.tube([P(0.2, 0.75), P(0.78, 0.55), P(0.80, -0.35), P(0.2, -0.85)], { seg: 7, rings: 8, ref: side, col: i % 2 ? C.body : C.belly, w: 'w' + n }); }
  }
  // head: deep brow, long wind-blown hair and beard
  const H = 'head', J = 'jaw'; B.ball([0, 13.75, -0.25], [1.12, 1.38, 1.22], { seg: sg(16), rings: sg(12), col: C.body, w: H }); ball([0, 12.95, -0.75], [0.82, 0.62, 0.72], J);
  B.tube([[0, 14.0, -1.38, 0.20], [0, 13.6, -1.68, 0.24], [0, 13.38, -1.62, 0.27, 0.16]], { seg: 8, rings: 7, ref: x, col: C.belly, w: H });
  B.ball([0, 12.98, -1.22], [0.50, 0.34, 0.24], { seg: 10, rings: 7, col: C.maw, w: J, outline: 0 }); B.ball([0, 13.18, -1.33], [0.36, 0.08, 0.10], { seg: 8, rings: 5, col: C.tooth, w: H, outline: 0 });
  for (const s of [-1, 1]) {
    B.ball([s * 0.46, 13.86, -1.22], [0.27, 0.17, 0.16], { seg: 9, rings: 6, col: C.dark, w: H, outline: 0 }); B.ball([s * 0.46, 13.85, -1.30], [0.21, 0.12, 0.13], { seg: 9, rings: 6, col: C.eye, m: [K.EYE, 0, 0], w: H, outline: 0 });
    B.tube([[s * 0.10, 13.98, -1.52, 0.13], [s * 0.45, 14.16, -1.48, 0.17], [s * 0.92, 14.20, -1.10, 0.08]], { seg: 7, rings: 6, col: C.hairB, w: H }); ball([s * 0.66, 13.42, -1.02], [0.34, 0.24, 0.32], H, C.belly, 8);
    B.tube([[0.02 * s, 13.26, -1.52, 0.15], [s * 0.45, 13.12, -1.46, 0.19], [s * 0.85, 12.6, -1.25, 0.12], [s * 1.0, 12.1, -1.3, 0.02]], { seg: 7, rings: 8, col: C.hair, w: H });
  }
  B.ball([0, 14.35, 0.2], [1.24, 1.02, 1.28], { seg: 14, rings: 9, col: C.hairB, w: H });
  const R = (() => { let a = 7; return () => (a = (a * 16807) % 2147483647) / 2147483647; })();
  for (let i = 0; i < 34; i++) { const u = (i / 33 - 0.5) * 2, lay = i % 2, sx = u * 0.98, l = (2.2 + R() * 1.1) * (1 - Math.abs(u) * 0.35), zz = -1.05 + Math.abs(u) * 0.75 - lay * 0.22; B.tube([[sx, 12.95 - (1 - Math.abs(u)) * 0.25 + Math.abs(u) * 0.35, zz, 0.24], [sx * 1.15, 12.5 - l * 0.35, zz - 0.28, 0.26], [sx * 1.0 + (R() - 0.5) * 0.5, 12.6 - l * 0.8, zz - 0.18 + (R() - 0.5) * 0.3, 0.16], [sx * 0.7 + (R() - 0.5) * 0.7, 12.6 - l * 1.12, zz - 0.1, 0.015]], { seg: 6, rings: 8, ref: x, col: i % 3 ? C.hair : C.hairB, w: J, outline: 0.7 }); }
  for (let i = 0; i < 46; i++) { const a = -0.35 + (i / 45) * 3.85, row = i % 3, c = Math.cos(a), s = Math.sin(a), y = 14.75 - row * 0.42, r = 0.95 + row * 0.16, l = 1.5 + R() * 1.5, wind = 0.9 + R() * 0.8; B.tube([[c * r * 0.75, y + 0.25, s * r * 0.8 - 0.2, 0.30], [c * (r + 0.55), y + 0.1 + R() * 0.3, s * (r + 0.4), 0.30], [c * (r + 0.6 + l * 0.35) + wind * 0.5, y - l * 0.45 + R() * 0.7, s * (r + 0.5) + l * 0.35, 0.19], [c * (r + 0.6 + l * 0.5) + wind * 1.2, y - l * 0.75 + R() * 1.1, s * (r + 0.4) + l * 0.7, 0.015]], { seg: 6, rings: 9, ref: V(0.3, 0.1, 1).normalize(), col: i % 4 ? C.hair : C.hairB, w: H, outline: 0.7 }); }
  return B.build();
}

export class Zeus extends Boss {
  constructor(ctx, geo) {
    super(ctx, geo, BONES, C, ZEUS); this.core = new Part(this, 'core', 11, true, 3); this.heads = [new Part(this, 'head', 13, true, 0.6, 0.9), Object.assign(new Part(this, 'fist', 10, true, 0.4, 0.7), {})]; this.hide = new Part(this, 'hide', 24, false, 0.25); this.parts = [this.core, ...this.heads, this.hide]; this.look = [0, 0]; this.throwK = 0; this.rock = 0; this.buildColumns(); this.buildMarks();
  }
  // Eight golden columns stand round the arena while he is here.
  buildColumns() {
    const parts = [], box = (w, h, y) => { const g = new THREE.BoxGeometry(w, h, w); g.translate(0, y, 0); return g; }, shaft = new THREE.CylinderGeometry(7, 8, 150, 20, 1), p = shaft.attributes.position; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.10 * (Math.round(a / 6.283 * 20) % 2 ? 1 : 0); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    shaft.translate(0, 15, 0); const flat = shaft.toNonIndexed(); flat.computeVertexNormals(); parts.push({ g: flat, color: '#8f5d1e', grad: '#f0c763' }); for (const [w, h, y] of [[20, 5, 93], [24, 5, 98], [28, 8, 105], [20, 6, -56]]) parts.push({ g: box(w, h, y), color: '#c9922f', grad: '#f7dc8a' });
    this.colGeo = mergeColored(parts); this.cols = new THREE.InstancedMesh(this.colGeo, propMaterial(), 8); this.cols.frustumCulled = false; this.cols.visible = false; this.scene.add(this.cols); this.posts = [];
  }
  onSpawn() { this.posts = Array.from({ length: 8 }, (_, i) => { const a = (i + 0.5) / 8 * 6.283; return { x: this.center.x + Math.cos(a) * 255, z: this.center.z + Math.sin(a) * 255 }; }); this.cols.visible = true; }
  buildMarks() {
    const g = new THREE.CylinderGeometry(1, 1, 1, 24, 1, true), m = () => new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...shared, uK: { value: 0 } }, vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`, fragmentShader: `uniform float uTime, uK; varying vec2 vU; void main(){ float s = step(.62, fract(vU.y * 14. + uTime * 3.)), e = smoothstep(1.,.75, vU.y); gl_FragColor = vec4(mix(vec3(.80,.74,1.), vec3(1.,1.,1.), uK), (.08 + s * .22) * (.35 + uK * .65) * e); }` });
    this.marks = Array.from({ length: 8 }, () => { const o = { m: new THREE.Mesh(g, m()), t: -1, x: 0, z: 0, y: 0 }; o.m.visible = false; o.m.frustumCulled = false; o.m.renderOrder = 16; this.scene.add(o.m); return o; });
  }
  tidy() { this.marks.forEach(m => { m.t = -1; m.m.visible = false; }); if (!this.active) this.cols.visible = false; this.relax(); }
  relax() { this.aimK = 0; this.mouthK = 0; }
  cry() { this.audio.roar(0, 0.30); this.audio.thunder(1.2); this.sky?.(1); }

  // Fist back, lightning gathers, then a fast spear. Later phases throw a fan.
  act_spears() {
    const count = 3 + this.phase, beat = 1.35 - this.phase * 0.14, i = Math.floor(this.t / beat); if (i >= count) return this.done(); const u = (this.t % beat) / beat; this.aimK = u < 0.66 ? smooth(0, 0.5, u) : 0; this.mouthK = u > 0.55 && u < 0.9 ? 1 : 0.2;
    if (u < 0.66) this.fx.flash(FX.COLD, this.fist(this.v), 2 + u * 7, 0.05); if (u > 0.66 && this.n <= i) { this.n = i + 1; this.throwK = 1; const m = this.fist(this.v3).clone(), sp = 138, fan = this.phase === 2 && i % 2 ? [-0.16, 0, 0.16] : [0]; for (const a of fan) { const t = m.distanceTo(this.flight.pos) / sp; this.flight.predict(t, 0.62, this.v2).sub(m).normalize().applyAxisAngle(this.v.set(0, 1, 0), a).multiplyScalar(sp); this.combat.enemyShot(m, this.v2, { size: 2.2, dmg: this.cfg.shot, kind: FX.COLD, life: 4, spear: true }); } this.audio.thunder(0.45, this.combat.pan(m)); }
  }
  // Columns of light mark where the dragon is heading; a second later lightning falls there.
  act_strikes() {
    const count = 4 + this.phase * 2, beat = 0.66, i = this.t < 0.6 ? -1 : Math.floor((this.t - 0.6) / beat); this.mouthK = 0.4; this.raise = 1; if (i >= 0 && this.n <= i && i < count) { this.n = i + 1; const m = this.marks.find(m => m.t < 0); if (m) { this.flight.predict(1.15, 0.35, this.v2); m.x = this.v2.x; m.z = this.v2.z; m.y = this.v2.y; m.t = 0; } } if (this.t > count * beat + 1.9) { this.raise = 0; this.done(0.4); }
  }
  updateMarks(dt) {
    const P = this.flight.pos; for (const m of this.marks) {
      if (m.t < 0) continue; m.t += dt; const k = Math.min(1, m.t / 1.15); m.m.visible = true; m.m.position.set(m.x, m.y + 30, m.z); m.m.scale.set(9, 240, 9); m.m.material.uniforms.uK.value = k;
      if (m.t >= 1.15) { m.t = -1; m.m.visible = false; this.v.set(m.x + 14, m.y + 190, m.z); this.v2.set(m.x, m.y - 70, m.z); this.fx.foe.bolt(this.v, this.v2, 1.5, 0.22, 5); this.v2.y = m.y; this.fx.burst(this.v2, this.v3.set(0, 0, 0), 0.8, FX.COLD); this.audio.thunder(0.7, this.combat.pan(this.v2)); this.sky?.(0.35);
        if (Math.hypot(P.x - m.x, P.z - m.z) < 8.5) { if (this.flight.safe) this.combat.dodgedOne(); else this.combat.hurt(this.cfg.strike, 0); } }
    }
  }
  spin() { return 0.7; }
  fist(out) { this.b.wR.updateWorldMatrix(true, false); return this.b.wR.localToWorld(out.set(0.25, 0.95, -0.25)); }

  pose(dt) {
    const { T, op, o, dead, a } = this.base(dt, PLATES, 0.95), b = this.b, P = this.flight.pos, br = Math.sin(T * (op ? 3 : 1.4)); if (this.active && this.state !== 'die') this.updateMarks(dt);
    this.throwK = Math.max(0, this.throwK - dt * 2.4); this.windK = damp(this.windK || 0, this.aimK || 0, 9, dt); this.raiseK = damp(this.raiseK || 0, this.state === 'attack' && this.act === 'strikes' ? 1 : 0, 5, dt); const th = Math.sin(Math.min(1, this.throwK * 1.25) * Math.PI) , slump = o * 0.30 + dead * 0.6;
    this.dropK = damp(this.dropK || 0, this.act === 'slam' && this.t > 1.2 && this.t < 1.75 ? 1 : 0, this.act === 'slam' ? 15 : 4, dt);
    b.chest.rotation.set(-slump * 0.6 + br * 0.012 + this.windK * 0.10 - th * 0.22, -this.windK * 0.38 + th * 0.42, 0);
    b.uR.rotation.set(this.windK * 0.55 - th * 1.45 + this.raiseK * 0.15 - this.dropK * 1.7 + a * 0.35, 0, this.raiseK * 0.28 - slump * 1.5 + Math.sin(T * 1.1) * 0.03); b.eR.rotation.set(-th * 0.5 + this.windK * 0.3, 0, -this.raiseK * 0.2 - slump * 0.4);
    b.uL.rotation.set(a * 2.5 + this.windK * 0.45 + Math.sin(T * 1.2) * 0.03 + this.raiseK * 1.9, 0, -a * 0.2 + slump * 0.2 - this.raiseK * 0.3); b.eL.rotation.set(a * 0.4, 0, 0);
    b.head.updateWorldMatrix(true, false); const hp = this.v.setFromMatrixPosition(b.head.matrixWorld); this.v2.subVectors(P, hp); const yaw = wrapPi(Math.atan2(-this.v2.x, -this.v2.z) - this.yaw), pit = Math.atan2(this.v2.y, Math.hypot(this.v2.x, this.v2.z)); this.look[0] = damp(this.look[0], clamp(yaw, -0.8, 0.8) * (1 - dead), 3.5, dt); this.look[1] = damp(this.look[1], clamp(pit, -0.6, 0.5) * (1 - dead), 3.5, dt);
    const H = this.heads[0]; H.jolt = Math.max(0, (H.jolt || 0) - dt * 3.2); b.head.rotation.set(this.look[1] * 0.8 - slump * 0.6 + H.jolt * 0.28, this.look[0] * 0.8, Math.sin(T * 0.8) * 0.03); this.jawK = damp(this.jawK || 0, Math.max(this.mouthK || 0, o * 0.5, this.state === 'rise' && this.t > 4.9 ? 1 : 0, dead * 0.6), 10, dt); b.jaw.rotation.x = -this.jawK * 0.34;
    b.head.updateWorldMatrix(true, false); b.head.localToWorld(H.pos.set(0, 1.5, -0.9)); this.fist(this.heads[1].pos); this.placeCore(5); this.hide.pos.copy(this.core.pos).addScaledVector(this.v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), -14); this.hide.pos.y += 28;
    if (this.active && this.state !== 'die' && Math.random() < dt * (4 + this.windK * 14)) { const f = this.heads[1].pos; this.v2.set(f.x + (Math.random() - 0.5) * 34, f.y + 8 + Math.random() * 30, f.z + (Math.random() - 0.5) * 34); this.fx.foe.bolt(f, this.v2, 0.35, 0.14, 2); }
    if (this.cols.visible) { const m = new THREE.Matrix4(); this.posts.forEach((p, i) => this.cols.setMatrixAt(i, m.makeTranslation(p.x, this.center.y + this.rise * 1.1 + 20, p.z))); this.cols.instanceMatrix.needsUpdate = true; }
  }
}
