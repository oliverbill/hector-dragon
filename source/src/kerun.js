// Kerun: a three-headed storm beast. Heads spit orbs in turn, the middle one sweeps a beam, both fists send out a wall of lightning.
import * as THREE from 'three';
import { clamp, damp, lerp, smooth, wrapPi, shared } from './gfx.js';
import { Builder, buildHead, K } from './dragon.js';
import { Boss, Part } from './boss.js';
import { FX } from './effects.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), HS = 1.6;
export const KERUN = {
  id: 'kerun', hp: 11500, core: 3, open: [7.5, 7, 6.5], shot: 9, beam: 13, ring: 12, ringColors: ['#0d2b5c', '#1285bd', '#59edff', '#e6ffff'], first: ['volley', 'open'],
  plans: [[['volley', 'beam', 'open']], [['slam', 'beam', 'open'], ['volley', 'slam', 'open']], [['volley', 'slam', 'open'], ['beam', 'volley', 'open']]],
};

const C = {
  body: '#3b3566', dark: '#15142b', belly: '#9189ad', bellyB: '#665f86', horn: '#9b90a8', hornB: '#332e4a', claw: '#ddd6ea', tooth: '#f6eed8', maw: '#1fb9d6', tongue: '#54427e', ear: '#a8586e',
  mem: '#3b3566', memB: '#15142b', glow: '#3deaff', eye: '#5cf3ff',
};
const NECKS = { L: [[-2.2, 6.0, 0.2], [-4.4, 8.3, -1.2], [-5.9, 8.9, -3.4]], M: [[0, 6.8, 0.0], [0, 9.6, -1.0], [0, 11.0, -3.4]], R: [[2.2, 6.0, 0.2], [4.4, 8.3, -1.2], [5.9, 8.9, -3.4]] };
const YAW = { L: 0.30, M: 0, R: -0.30 };
const PLATES = [[-1, 1], [1, 1], [-1, -1], [1, -1]];
const BONES = [['root', null, 0, 0, 0], ['chest', 'root', 0, 2, 0], ['core', 'chest', 0, 4.1, -2.75], ['tl1', 'root', 0, -1, 3], ['tl2', 'tl1', 4.5, 4, 8], ['tl3', 'tl2', 8, 9.5, 7]];
PLATES.forEach(([x, y], i) => BONES.push(['p' + i, 'chest', x * 1.5, 4.1 + y * 1.5, -3.2]));
for (const h of 'LMR') { const [a, b, c] = NECKS[h]; BONES.push(['a' + h, 'chest', ...a], ['b' + h, 'a' + h, ...b], ['h' + h, 'b' + h, ...c], ['j' + h, 'h' + h, c[0], c[1] - 0.26, c[2] - 0.48]); }
for (const [n, s] of [['L', -1], ['R', 1]]) BONES.push(['u' + n, 'chest', s * 4.2, 5.2, 0], ['e' + n, 'u' + n, s * 7.4, 2.4, -0.9], ['w' + n, 'e' + n, s * 6.9, 0.9, -5.4]);
const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

export function buildKerun(hi = true) {
  const B = new Builder(BI), q = hi ? 1 : 0.6, sg = n => Math.max(6, Math.round(n * q)), z = V(0, 0, 1), x = V(1, 0, 0);
  // torso: pale muscled chest in front, armoured back
  B.tube([[0, -9, 3.0, 2.2, 2.0], [0, -5, 2.0, 3.4, 2.8], [0, -1, 1.0, 3.9, 3.0], [0, 2.4, 0.4, 4.3, 3.2], [0, 5.0, 0.1, 4.7, 3.0], [0, 6.9, 0.1, 3.7, 2.4], [0, 8.0, 0.2, 1.6, 1.3]], { seg: sg(28), rings: sg(34), ref: z, col: C.body, scale: K.SPINE, w: p => { const t = smooth(-2, 2, p.y); return [['root', 1 - t], ['chest', t + 0.001]]; } });
  for (const s of [-1, 1]) for (let i = 0; i < 3; i++) B.ball([s * 1.3, 1.2 - i * 1.25, -2.75 + i * 0.25], [1.15, 0.72, 0.5], { seg: 10, rings: 7, col: C.belly, w: 'root' }); // belly muscles
  for (const s of [-1, 1]) B.ball([s * 2.55, 4.7, -2.25], [1.75, 1.5, 0.95], { seg: 14, rings: 9, col: C.belly, w: 'chest' });
  // spines down the back
  for (let i = 0; i < 9; i++) { const y = 7.6 - i * 1.25, zz = 2.2 + Math.sin(i / 8 * 2.4) * 1.3; B.tube([[0, y, zz, 0.55, 0.4], [0, y + 0.9, zz + 1.3, 0.3, 0.2], [0, y + 1.9, zz + 2.5, 0.02]], { seg: 7, rings: 5, ref: x, col: t => t < 0.4 ? C.hornB : C.horn, w: i < 5 ? 'chest' : 'root' }); }
  // core: a burning heart behind four plates
  B.ball([0, 4.1, -2.75], [1.3, 1.3, 1.0], { seg: 16, rings: 12, col: '#c8fbff', m: [K.EYE, 2, 0], w: 'core', outline: 1 });
  B.tube(Array.from({ length: 13 }, (_, i) => [Math.cos(i / 12 * 6.283) * 1.62, 4.1 + Math.sin(i / 12 * 6.283) * 1.62, -2.95, 0.30]), { seg: 7, rings: sg(28), ref: z, col: C.dark, w: 'chest' });
  PLATES.forEach(([px, py], i) => { B.ball([px * 0.80, 4.1 + py * 0.80, -3.62], [0.98, 0.98, 0.48], { seg: 12, rings: 8, col: C.body, w: 'p' + i }); B.tube([[px * 0.5, 4.1 + py * 0.5, -3.95, 0.34], [px * 1.1, 4.1 + py * 1.1, -4.5, 0.22], [px * 1.8, 4.1 + py * 1.8, -4.7, 0.02]], { seg: 6, rings: 5, col: C.hornB, w: 'p' + i }); });
  // necks and heads
  for (const h of 'LMR') {
    const N = NECKS[h], w = (p, t) => { const a = smooth(0.0, 0.25, t), b = smooth(0.4, 0.65, t), c = smooth(0.85, 1, t); return [['chest', 1 - a], ['a' + h, a * (1 - b)], ['b' + h, b * (1 - c)], ['h' + h, c + 0.0001]]; };
    const e = N[2]; B.tube([[N[0][0] * 0.8, N[0][1] - 0.9, N[0][2], 2.0, 1.9], [...N[0], 1.8, 1.7], [...N[1], 1.35, 1.35], [e[0], e[1], e[2] + 0.4, 1.0, 1.0], [e[0], e[1], e[2] - 0.5, 0.75, 0.72]], { seg: sg(18), rings: sg(24), ref: x, col: C.body, scale: K.SPINE, w });
    for (let i = 0; i < 5; i++) { const t = i / 4, a = t < 0.5 ? N[0] : N[1], b = t < 0.5 ? N[1] : N[2], u = (t % 0.5) * 2 || (t === 1 ? 1 : 0), p = a.map((v, k) => lerp(v, b[k], u)); B.tube([[p[0], p[1] + 0.9, p[2] + 0.8, 0.34], [p[0], p[1] + 1.7, p[2] + 1.5, 0.18], [p[0], p[1] + 2.2, p[2] + 2.3, 0.01]], { seg: 6, rings: 4, ref: x, col: t2 => t2 < 0.4 ? C.hornB : C.horn, w: t < 0.35 ? 'a' + h : 'b' + h }); }
    B.xf = new THREE.Matrix4().makeTranslation(e[0], e[1], e[2]).multiply(new THREE.Matrix4().makeRotationY(YAW[h])).multiply(new THREE.Matrix4().makeScale(HS, HS, HS)).multiply(new THREE.Matrix4().makeTranslation(0, -1.14, 5.65)); buildHead(B, C, sg, 'h' + h, 'j' + h, true); B.xf = null;
  }
  // arms that lean on the clouds
  for (const [n, s] of [['L', -1], ['R', 1]]) {
    const w = (p, t) => { const a = smooth(0, 0.16, t), b = smooth(0.38, 0.55, t), c = smooth(0.84, 0.95, t); return [['chest', 1 - a], ['u' + n, a * (1 - b)], ['e' + n, b * (1 - c)], ['w' + n, c + 0.0001]]; };
    B.tube([[s * 3.4, 5.4, 0.2, 1.9, 1.8], [s * 5.4, 5.2, 0, 2.1, 2.0], [s * 7.2, 3.4, -0.5, 1.7, 1.7], [s * 7.6, 1.9, -1.6, 1.35, 1.35], [s * 7.2, 1.3, -3.6, 1.45, 1.4], [s * 6.9, 0.9, -5.4, 1.15, 1.0], [s * 6.8, 0.6, -6.6, 1.35, 0.9]], { seg: sg(18), rings: sg(30), ref: V(0, 1, 0.3).normalize(), col: C.body, scale: K.SCALE, w });
    B.tube([[s * 7.6, 2.2, -0.9, 0.6], [s * 8.8, 2.8, 0.9, 0.42], [s * 9.4, 4.0, 2.4, 0.02]], { seg: 8, rings: 8, col: t => t < 0.3 ? C.hornB : C.horn, w: 'e' + n });
    for (let i = 0; i < 4; i++) { const f = (i - 1.5) * 0.78; B.tube([[s * 6.8 + f * 0.8, 0.65, -6.4, 0.52], [s * 6.8 + f * 1.15, 0.75, -7.6, 0.50], [s * 6.8 + f * 1.3, 0.25, -8.5, 0.40]], { seg: 9, rings: 7, col: C.body, scale: K.SCALE, w: 'w' + n }); B.tube([[s * 6.8 + f * 1.3, 0.4, -8.4, 0.36], [s * 6.8 + f * 1.38, 0.1, -9.5, 0.26], [s * 6.8 + f * 1.38, -0.9, -10.2, 0.02]], { seg: 7, rings: 7, ref: x, col: C.claw, w: 'w' + n }); }
  }
  // tail curling over one shoulder
  B.tube([[0, -2, 2.6, 1.7], [2.0, 0.5, 6.4, 1.4], [4.5, 4.0, 8.4, 1.1], [7.0, 7.6, 8.4, 0.85], [8.4, 10.6, 6.6, 0.62], [8.0, 12.6, 4.2, 0.42], [7.2, 12.6, 2.6, 0.2]], { seg: sg(14), rings: sg(34), ref: x, col: C.body, scale: K.SCALE, w: (p, t) => { const a = smooth(0.25, 0.42, t), b = smooth(0.55, 0.72, t); return [['tl1', 1 - a], ['tl2', a * (1 - b)], ['tl3', b + 0.0001]]; } });
  B.tube([[7.3, 12.6, 2.9, 0.42], [6.8, 12.0, 1.2, 0.34], [6.2, 10.6, 0.2, 0.02]], { seg: 8, rings: 8, ref: x, col: C.claw, w: 'tl3' });
  return B.build();
}

export class Kerun extends Boss {
  constructor(ctx, geo) {
    super(ctx, geo, BONES, C, KERUN); this.core = new Part(this, 'core', 11, true, 3); this.heads = [...'LMR'].map(h => Object.assign(new Part(this, 'head', 11, true, 0.42, 0.8), { h, look: [0, 0], open: 0, glow: 0 })); this.hide = new Part(this, 'hide', 24, false, 0.25); this.parts = [this.core, ...this.heads, this.hide]; this.buildBeam();
  }
  spin() { return this.act === 'beam' ? 0.18 : 0.62; }
  tidy() { this.beam.visible = false; this.beamOff = 999; this.firing = false; this.audio.beam(false); this.relax(); }
  relax() { for (const h of this.heads) h.open = h.glow = 0; }

  buildBeam() {
    const g = new THREE.BufferGeometry(); this.bp = new Float32Array(12); g.setAttribute('position', new THREE.BufferAttribute(this.bp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.Float32BufferAttribute([-1, 0, 1, 0, -1, 1, 1, 1], 2)); g.setIndex([0, 1, 2, 2, 1, 3]);
    this.beam = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...shared, uK: { value: 0 } }, vertexShader: `varying vec2 vU; varying vec3 vW; void main(){ vU = uv; vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uTime, uK; varying vec2 vU; varying vec3 vW; void main(){ float cam = distance(vW, cameraPosition), n = texture2D(uNoise, vec2(vU.x * .12, vU.y * 3. - uTime * 2.2)).g, d = abs(vU.x) + (n - .5) * .55 * uK;
        if (uK < .5) { float q = abs(vU.x); gl_FragColor = vec4(q < .45 ? vec3(1.) : q < .75 ? vec3(.35,.95,1.) : vec3(.04,.14,.32), .55 + .4 * step(.5, fract(vU.y * 22. - uTime * 3.))); return; }
        if (d > .95) discard; vec3 c = d < .30 ? vec3(.95,1.,1.) : d < .55 ? vec3(.35,.95,1.) : d < .78 ? vec3(.06,.55,.75) : vec3(.04,.14,.32); gl_FragColor = vec4(c, .96 * smoothstep(4., 16., cam)); }` }));
    this.beam.frustumCulled = false; this.beam.renderOrder = 22; this.beam.visible = false; this.scene.add(this.beam);
  }
  setBeam(a, b, w, k) { const cam = this.cam.cam, P = this.bp, d = this.v3.subVectors(b, a), e = this.v2.subVectors(cam.position, a); d.cross(e).normalize().multiplyScalar(w); P.set([a.x - d.x, a.y - d.y, a.z - d.z, a.x + d.x, a.y + d.y, a.z + d.z, b.x - d.x, b.y - d.y, b.z - d.z, b.x + d.x, b.y + d.y, b.z + d.z]); this.beam.geometry.attributes.position.needsUpdate = true; this.beam.material.uniforms.uK.value = k; this.beam.visible = true; }

  // Each head in turn fills its mouth, then spits three slow orbs.
  act_volley() {
    const heads = this.phase === 2 ? [[0, 2], [1], [0, 2], [1]] : [[0], [2], [1]], beat = 1.25 - this.phase * 0.12, i = Math.floor(this.t / beat); if (i >= heads.length) return this.done();
    const u = (this.t % beat) / beat; this.heads.forEach((h, k) => { const on = heads[i].includes(k); h.open = on ? smooth(0, 0.4, u) : 0; h.glow = on && u < 0.62 ? u / 0.62 : 0; });
    if (u > 0.62 && this.n <= i) { this.n = i + 1; for (const k of heads[i]) { const h = this.heads[k], m = this.mouth(h, this.v), sp = 88 + this.phase * 8, count = 2; for (let j = 0; j < count; j++) { const t = m.distanceTo(this.flight.pos) / sp; this.flight.predict(t, 0.45, this.v2).sub(m); this.v2.normalize().multiplyScalar(sp); const s = (j - (count - 1) / 2) * 13; this.v2.addScaledVector(this.flight.right, s); this.v2.y += (j % 2 ? 5 : -2) * (j ? 1 : 0); this.combat.enemyShot(m, this.v2, { size: 2.6, dmg: this.cfg.shot, kind: FX.COLD, life: 5 }); } this.audio.spit(this.combat.pan(m), 0.55); } }
  }
  // The middle head marks a line, then a beam chases the dragon. Outrun it or roll through it.
  beamAim(rate, dt) { const m = this.mouth(this.heads[1], this.v), want = this.v2.subVectors(this.flight.pos, m).normalize(); this.dir ||= want.clone(); const a = this.dir.angleTo(want); if (a > 1e-4) this.dir.lerp(want, Math.min(1, rate * dt / a)).normalize(); return m; }
  act_beam(dt) {
    const H = this.heads[1], charge = 1.5, long = 2.4 + this.phase * 0.5; if (this.t <= dt * 1.5) { this.dir = null; this.audio.charge2?.(); }
    H.open = 1; if (this.t < charge) { H.glow = this.t / charge; const m = this.t < charge - 0.5 ? this.beamAim(3.2, dt) : this.mouth(H, this.v); // the line stops following half a second before it fires
      this.setBeam(m.clone(), this.v3.copy(m).addScaledVector(this.dir, 420).clone(), 0.7, 0); return; }
    if (!this.firing) { this.firing = true; this.audio.beam(true); this.cam.bump(0.3); }
    H.glow = 1; const m = this.beamAim(0.24 + this.phase * 0.04, dt).clone(), end = m.clone().addScaledVector(this.dir, 460); this.setBeam(m, end, 5.2, 1); this.hitCd -= dt;
    const P = this.flight.pos, along = this.v2.subVectors(P, m).dot(this.dir), off = along > 0 ? this.v2.addScaledVector(this.dir, -along).length() : 999; this.beamOff = off;
    if (off < 5.6 && this.hitCd <= 0) { if (this.flight.safe) { this.hitCd = 0.3; this.combat.dodgedOne(); } else { this.hitCd = 0.85; this.combat.hurt(this.cfg.beam, 0); } }
    if (this.t > charge + long) { this.firing = false; this.audio.beam(false); this.beam.visible = false; this.beamOff = 999; this.done(0.7); }
  }
  mouth(h, out) { this.b['h' + h.h].updateWorldMatrix(true, false); return this.b['h' + h.h].localToWorld(out.set(-Math.sin(YAW[h.h]) * 3.9, -0.35, -Math.cos(YAW[h.h]) * 3.9)); }

  // ---- body language ----
  pose(dt) {
    const { T, op, o, dead, a } = this.base(dt, PLATES, 1.05), b = this.b, P = this.flight.pos, breath = Math.sin(T * (op ? 3.4 : 1.6));
    b.chest.rotation.set(-o * 0.10 + breath * 0.012, 0, 0); b.chest.scale.setScalar(1 + breath * 0.008 * (1 + op));
    for (const [n, s] of [['L', -1], ['R', 1]]) { b['u' + n].rotation.set(a * 1.5 + Math.sin(T * 1.1 + s) * 0.02, 0, s * (a * 0.25 - dead * 0.2)); b['e' + n].rotation.set(a * 0.55, 0, 0); b['w' + n].rotation.x = -a * 0.5; }
    b.tl1.rotation.set(Math.sin(T * 0.9) * 0.08, Math.sin(T * 0.6) * 0.10, 0); b.tl2.rotation.set(Math.sin(T * 1.1 - 0.8) * 0.10, 0, Math.sin(T * 0.8) * 0.10); b.tl3.rotation.set(Math.sin(T * 1.3 - 1.6) * 0.14, 0, 0);
    for (const h of this.heads) {
      const k = 'LMR'.indexOf(h.h), H = this.b['h' + h.h]; h.jolt = Math.max(0, (h.jolt || 0) - dt * 3.2); H.updateWorldMatrix(true, false); this.v.setFromMatrixPosition(H.matrixWorld); this.v2.subVectors(P, this.v); const yaw = wrapPi(Math.atan2(-this.v2.x, -this.v2.z) - this.yaw - YAW[h.h]), pit = Math.atan2(this.v2.y, Math.hypot(this.v2.x, this.v2.z));
      const calm = this.state === 'rise' && this.t < 5 ? 0 : 1; h.look[0] = damp(h.look[0], clamp(yaw, -0.9, 0.9) * (1 - dead) * calm, 3.5, dt); h.look[1] = damp(h.look[1], clamp(pit, -0.7, 0.7) * (1 - dead) * calm, 3.5, dt); h.jaw = damp(h.jaw || 0, Math.max(h.open, o * 0.35, dead * 0.5, this.state === 'rise' && this.t > 5.1 ? 1 : 0.10 + 0.06 * Math.sin(T * 1.9 + k * 2)), 11, dt);
      const sw = Math.sin(T * 1.25 + k * 2.1), droop = o * 0.42 + dead * 0.75, rear = this.state === 'rise' ? smooth(3.5, 5.2, this.t) : 1;
      b['a' + h.h].rotation.set(sw * 0.05 - droop * 0.5 - (1 - rear) * 0.6, h.look[0] * 0.25, sw * 0.04 + h.jolt * 0.12); b['b' + h.h].rotation.set(sw * 0.06 - droop * 0.4 + h.look[1] * 0.25, h.look[0] * 0.25, 0);
      H.rotation.set(h.look[1] * 0.75 + h.jaw * 0.12 + h.jolt * 0.35 - droop * 0.2, h.look[0] * 0.5, 0); b['j' + h.h].rotation.x = -0.06 - h.jaw * 0.66;
      H.updateWorldMatrix(true, false); H.localToWorld(h.pos.set(-Math.sin(YAW[h.h]) * 1.6, 0.2, -Math.cos(YAW[h.h]) * 1.6)); if (h.glow > 0) this.fx.flash(FX.COLD, this.mouth(h, this.v), 2 + h.glow * 5.5 + Math.sin(T * 40) * 0.5, 0.05);
    }
    this.placeCore(6); this.hide.pos.copy(this.core.pos).addScaledVector(this.v.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw)), -20);
    const u = this.mat.uniforms; u.uCrack.value = dead ? 1 - dead * 0.8 : 0.55 + 0.35 * Math.sin(T * 2.2) + (this.state === 'attack' ? 0.5 : 0) - o * 0.4; u.uHeat.value = 0; u.uEye.value.set(o > 0.3 ? '#ffffff' : C.eye);
  }
}
