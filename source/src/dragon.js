// Dragon: one skinned mesh (dragon + riders) built from code, its toon material, and its animation.
import * as THREE from 'three';
import { shared, clamp, lerp, smooth, damp, GLSL_COMMON } from './gfx.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const HERO = {
  body: '#a92a22', dark: '#651519', belly: '#dfc588', bellyB: '#b48b4a', horn: '#e6cc92', hornB: '#5b3a2a', claw: '#3a2622', tooth: '#fff3d6', maw: '#3d0c14', tongue: '#a63a48',
  mem: '#f7b95f', memB: '#d9843f', glow: '#ffe27c', eye: '#ffd83e', kids: true,
  skin: '#f2c9a4', hair: '#2a2024', cap: '#7a4a2c', lens: '#9fd6ea', jacket: '#8c3324', collar: '#f3e4c4', pants: '#3f5a68', boots: '#4a2f22', scarf: '#d0332f', saddle: '#6b3f27',
};
export const DARK = {
  body: '#3f3854', dark: '#211c33', belly: '#7d7594', bellyB: '#544d6c', horn: '#c5bccd', hornB: '#4a4260', claw: '#d8d0dd', tooth: '#f1e9ee', maw: '#2b0f26', tongue: '#7c3a6a',
  mem: '#8c4a7e', memB: '#54305c', glow: '#e88ab0', eye: '#ff5a3c',
  skin: '#b9b2bd', hair: '#1d1a26', cap: '#2b2838', lens: '#ff6a48', jacket: '#26232f', collar: '#6a6278', pants: '#2b2938', boots: '#1d1b26', scarf: '#6d3a86', saddle: '#1f1c28',
};

export const K = { PLAIN: 0, MEM: 1, SPINE: 2, EYE: 3, CLOTH: 4, SCALE: 5 };

// name, parent, bind position (forward is -z, right is +x)
const BONES = [
  ['root', null, 0, 0, 0], ['torso', 'root', 0, 0, 0],
  ['n1', 'torso', 0, 0.15, -2.3], ['n2', 'n1', 0, 0.5, -3.3], ['n3', 'n2', 0, 0.85, -4.2], ['n4', 'n3', 0, 1.05, -5.0], ['head', 'n4', 0, 1.12, -5.7], ['jaw', 'head', 0, 0.98, -5.95],
  ['t1', 'torso', 0, 0, 2.5], ['t2', 't1', 0, 0, 3.8], ['t3', 't2', 0, 0.02, 5.1], ['t4', 't3', 0, 0.05, 6.5], ['t5', 't4', 0, 0.08, 7.9],
  ['wR1', 'torso', 0.6, 0.75, -1.0], ['wR2', 'wR1', 4.0, 1.1, -1.9], ['wR3', 'wR2', 6.6, 1.05, -0.7],
  ['wL1', 'torso', -0.6, 0.75, -1.0], ['wL2', 'wL1', -4.0, 1.1, -1.9], ['wL3', 'wL2', -6.6, 1.05, -0.7],
  ['lfR', 'torso', 0.6, -0.4, -1.2], ['lfL', 'torso', -0.6, -0.4, -1.2], ['lhR', 'torso', 0.5, -0.3, 1.6], ['lhL', 'torso', -0.5, -0.3, 1.6],
  ['rider', 'torso', 0, 1.1, -1.75], ['rhead', 'rider', 0, 2.25, -1.9],
  ['k1', 'torso', -0.27, 1.0, -2.2], ['kh1', 'k1', -0.27, 2.2, -2.36], ['k2', 'torso', 0.25, 1.0, -1.28], ['kh2', 'k2', 0.25, 2.2, -1.44],
  ['ka1', 'k1', -0.484, 1.907, -2.301], ['ka2', 'k2', 0.464, 1.907, -1.381], // the arm each boy throws up to cheer
  ['s1', 'rider', 0, 2.05, -1.6], ['s2', 's1', 0, 2.05, -0.9], ['s3', 's2', 0, 2.05, -0.2], ['s4', 's3', 0, 2.05, 0.5],
];
const BI = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

const SPINE = [ // x, y, z, rx, ry
  [0, 0.12, 10.2, 0.03, 0.03], [0, 0.10, 8.8, 0.13, 0.13], [0, 0.07, 7.2, 0.21, 0.22], [0, 0.03, 5.6, 0.31, 0.33], [0, 0, 4.0, 0.45, 0.48], [0, -0.02, 2.7, 0.62, 0.66],
  [0, -0.02, 1.6, 0.72, 0.78], [0, 0, 0.4, 0.74, 0.80], [0, 0, -0.8, 0.86, 0.96], [0, 0.03, -1.7, 0.84, 0.95], [0, 0.18, -2.5, 0.62, 0.72], [0, 0.48, -3.3, 0.45, 0.52],
  [0, 0.78, -4.1, 0.37, 0.42], [0, 1.0, -4.9, 0.33, 0.36], [0, 1.1, -5.6, 0.33, 0.34], [0, 1.18, -6.0, 0.42, 0.40],
];

function catmull(path, t) {
  const n = path.length - 1, f = clamp(t, 0, 1) * n, i = Math.min(n - 1, Math.floor(f)), u = f - i;
  const p = [path[Math.max(0, i - 1)], path[i], path[i + 1], path[Math.min(n, i + 2)]];
  return p[1].map((_, k) => {
    const [a, b, c, d] = [p[0][k], p[1][k], p[2][k], p[3][k]];
    return 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u * u + (3 * b - a - 3 * c + d) * u * u * u);
  });
}

export class Builder {
  constructor(bi = BI) { this.bi = bi; this.pos = []; this.nor = []; this.col = []; this.mat = []; this.si = []; this.sw = []; this.out = []; this.idx = []; this.xf = null; }

  // Generic (nu+1)x(nv+1) patch. fn(u,v) -> {p, c?(centre), col, m:[kind,a,b], w:[[bone,weight]..]}
  grid(nu, nv, fn, { outline = 1, wrap = false } = {}) {
    const base = this.pos.length / 3, cols = wrap ? nu : nu + 1, P = [], C = [];
    const tmp = new THREE.Color();
    for (let j = 0; j <= nv; j++) for (let i = 0; i < cols; i++) {
      const r = fn(i / nu, j / nv);
      if (this.xf) { r.p.applyMatrix4(this.xf); r.c?.applyMatrix4(this.xf); }
      P.push(r.p); C.push(r.c); this.pos.push(r.p.x, r.p.y, r.p.z);
      tmp.set(r.col); this.col.push(tmp.r, tmp.g, tmp.b); this.mat.push(...(r.m || [0, 0, 0]));
      const w = (typeof r.w === 'string' ? [[r.w, 1]] : r.w), sum = w.reduce((s, x) => s + x[1], 0);
      for (let k = 0; k < 4; k++) { this.si.push(w[k] ? this.bi[w[k][0]] : 0); this.sw.push(w[k] ? w[k][1] / sum : 0); }
      this.out.push(outline);
    }
    const tri = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * cols + i, b = j * cols + (wrap ? (i + 1) % nu : i + 1), c = a + cols, d = b + cols;
      tri.push(a, c, b, b, c, d);
    }
    const N = P.map(() => V(0, 0, 0)), e1 = V(), e2 = V();
    for (let k = 0; k < tri.length; k += 3) {
      const [a, b, c] = [tri[k], tri[k + 1], tri[k + 2]];
      e1.subVectors(P[b], P[a]); e2.subVectors(P[c], P[a]); e1.cross(e2);
      N[a].add(e1); N[b].add(e1); N[c].add(e1);
    }
    let sign = 0; N.forEach((n, i) => { if (C[i]) sign += n.dot(e1.subVectors(P[i], C[i])); });
    const flip = sign < 0;
    for (const n of N) { n.normalize(); if (flip) n.negate(); this.nor.push(n.x, n.y, n.z); }
    for (let k = 0; k < tri.length; k += 3) this.idx.push(base + tri[k], base + tri[k + (flip ? 2 : 1)], base + tri[k + (flip ? 1 : 2)]);
  }

  // Swept tube. path rows are [x,y,z,rx,ry?]
  tube(path, { seg = 8, rings = 8, ref = V(0, 1, 0), col, m, w, outline = 1, scale = 0 }) {
    path = path.map(p => p.length < 5 ? [...p, p[3]] : p);
    const at = t => catmull(path, t), S = [];
    for (let j = 0; j <= rings + 2; j++) {
      const t = clamp((j - 1) / rings, 0, 1), c = at(t), a = at(Math.max(0, t - 0.01)), b = at(Math.min(1, t + 0.01));
      const T = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = V().crossVectors(T, ref).normalize(), up = V().crossVectors(s, T);
      const cap = j === 0 || j === rings + 2 ? 0.02 : 1;
      S.push({ t, c: V(c[0], c[1], c[2]), s, up, rx: Math.max(0.004, c[3]) * cap, ry: Math.max(0.004, c[4]) * cap });
    }
    // arc length measured in local radii, so scales shrink with the limb and never stretch
    S.forEach((r, j) => { r.arc = j ? S[j - 1].arc + r.c.distanceTo(S[j - 1].c) / Math.max(0.10, (r.rx + r.ry + S[j - 1].rx + S[j - 1].ry) / 4) : 0; });
    if (scale) seg = Math.round(seg / 4) * 4;
    this.grid(seg, rings + 2, (u, v) => {
      const r = S[Math.round(v * (rings + 2))], a = u * Math.PI * 2, x = Math.cos(a), y = Math.sin(a);
      if (scale) m = () => [scale, r.arc, Math.abs(Math.atan2(Math.cos(a), -Math.sin(a)))];
      const p = r.c.clone().addScaledVector(r.s, x * r.rx).addScaledVector(r.up, y * r.ry);
      return { p, c: r.c.clone(), col: typeof col === 'function' ? col(r.t, y, p) : col, m: m ? m(r.t, y, p) : undefined, w: typeof w === 'function' ? w(p, r.t) : w };
    }, { outline, wrap: true });
  }

  ball(c, r, { seg = 8, rings = 6, col, m, w, outline = 1 }) {
    this.grid(seg, rings, (u, v) => {
      const a = u * Math.PI * 2, b = v * Math.PI, n = V(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a));
      const p = V(c[0] + n.x * r[0], c[1] + n.y * r[1], c[2] + n.z * r[2]);
      return { p, c: V(...c), col: typeof col === 'function' ? col(n) : col, m, w };
    }, { outline, wrap: true });
  }

  build() {
    const g = new THREE.BufferGeometry(), f = (n, a, s) => g.setAttribute(n, new THREE.Float32BufferAttribute(a, s));
    f('position', this.pos, 3); f('normal', this.nor, 3); f('color', this.col, 3); f('aMat', this.mat, 3); f('aOut', this.out, 1);
    g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.si, 4)); f('skinWeight', this.sw, 4);
    g.setIndex(this.idx); return g;
  }
}

const chain = (list, half) => p => { // blend between bones along z
  for (let i = 0; i < list.length - 1; i++) {
    const zj = BONES[BI[list[i + 1]]][4], s = Math.sign(BONES[BI[list[list.length - 1]]][4]), d = (p.z - zj) * s;
    if (d < -half) return [[list[i], 1]];
    if (d < half) { const t = (d + half) / (2 * half); return [[list[i], 1 - t], [list[i + 1], t]]; }
  }
  return [[list[list.length - 1], 1]];
};
const neckW = chain(['torso', 'n1', 'n2', 'n3', 'n4', 'head'], 0.42), tailW = chain(['torso', 't1', 't2', 't3', 't4', 't5'], 0.6);
const spineW = p => p.z < 0 ? neckW(p) : tailW(p);

export function buildDragonGeometry(C, hi = true) {
  const B = new Builder(), q = hi ? 1 : 0.6, sg = n => Math.max(5, Math.round(n * q));
  // body, neck and tail in one sweep
  B.tube(SPINE, { seg: sg(18), rings: sg(66), col: C.body, scale: K.SPINE, w: spineW });
  head(B, C, sg, 'head', 'jaw');
  // back spines
  const top = z => { let best = null, bd = 9; for (let i = 0; i <= 200; i++) { const c = catmull(SPINE, i / 200), d = Math.abs(c[2] - z); if (d < bd) { bd = d; best = c; } } return best; };
  for (let z = -5.5; z < 9.4; z += z < 0 ? 0.52 : 0.62) {
    if (z > -2.9 && z < -0.5) continue;
    const c = top(z), h = 0.20 + c[4] * 0.62, y = c[1] + c[4] * 0.9;
    B.tube([[0, y - 0.05, z - 0.1, 0.045 + c[4] * 0.1, 0.10 + c[4] * 0.16], [0, y + h * 0.6, z + 0.10, 0.03 + c[4] * 0.05, 0.05 + c[4] * 0.08], [0, y + h, z + 0.42, 0.006]], { seg: 5, rings: 4, ref: V(0, 0, 1), col: t => t < 0.45 ? C.hornB : C.horn, w: spineW });
  }
  // tail blade
  B.tube([[0, 0.1, 9.2, 0.03, 0.05], [0, 0.1, 9.9, 0.05, 0.42], [0, 0.12, 10.9, 0.02, 0.02]], { seg: 6, rings: 6, col: C.mem, w: 't5' });
  // legs
  for (const s of [-1, 1]) {
    const L = s > 0 ? 'R' : 'L', mix = b => p => { const t = smooth(-0.35, -0.75, p.y); return [['torso', 1 - t], [b, t + 0.001]]; }, ref = V(1, 0, 0);
    const claws = (x, y, z, b) => { for (const d of [-1, 0, 1]) { B.tube([[x, y, z, 0.10], [x + d * 0.13, y - 0.05, z - 0.26, 0.09], [x + d * 0.17, y - 0.16, z - 0.44, 0.07]], { seg: 6, rings: 4, col: C.dark, w: b }); B.tube([[x + d * 0.17, y - 0.14, z - 0.42, 0.075], [x + d * 0.19, y - 0.34, z - 0.66, 0.052], [x + d * 0.19, y - 0.58, z - 0.62, 0.006]], { seg: 5, rings: 4, ref, col: C.claw, w: b }); } };
    B.tube([[s * 0.5, -0.2, -1.3, 0.42, 0.44], [s * 0.82, -0.75, -1.0, 0.34, 0.38], [s * 0.9, -1.3, -0.65, 0.21, 0.23], [s * 0.88, -1.75, -0.95, 0.15, 0.16], [s * 0.88, -2.05, -1.2, 0.17, 0.15]], { seg: sg(10), rings: sg(14), ref, col: C.body, scale: K.SCALE, w: mix('lf' + L) });
    claws(s * 0.88, -2.05, -1.2, 'lf' + L);
    B.tube([[s * 0.42, -0.1, 1.5, 0.52, 0.56], [s * 0.76, -0.62, 1.45, 0.44, 0.52], [s * 0.84, -1.12, 1.9, 0.28, 0.30], [s * 0.82, -1.3, 2.6, 0.17, 0.18], [s * 0.82, -1.62, 3.0, 0.16, 0.15]], { seg: sg(10), rings: sg(14), ref, col: C.body, scale: K.SCALE, w: mix('lh' + L) });
    claws(s * 0.82, -1.62, 3.0, 'lh' + L);
  }
  for (const s of [-1, 1]) wing(B, C, s, sg);
  if (C.kids) kids(B, C, sg); else rider(B, C, sg);
  return B.build();
}

function head(B, C, sg, H, J, hound) {
  // head: long skull, heavy brow, hooked snout
  B.tube([[0, 1.14, -5.65, 0.36, 0.36], [0, 1.2, -5.98, 0.54, 0.44], [0, 1.27, -6.35, 0.50, 0.42], [0, 1.24, -6.75, 0.36, 0.32], [0, 1.17, -7.2, 0.30, 0.25], [0, 1.15, -7.62, 0.28, 0.23], [0, 1.09, -7.95, 0.23, 0.19], [0, 0.98, -8.12, 0.08, 0.09]],
    { seg: sg(16), rings: sg(22), col: (t, y) => y < -0.75 && t > 0.3 ? C.maw : C.body, scale: K.SCALE, w: H });
  B.tube([[0, 0.90, -5.8, 0.36, 0.17], [0, 0.80, -6.4, 0.33, 0.16], [0, 0.78, -7.1, 0.25, 0.12], [0, 0.80, -7.6, 0.20, 0.10], [0, 0.84, -7.9, 0.12, 0.07]], { seg: sg(12), rings: sg(12), col: (t, y) => y > 0.45 ? C.maw : y < -0.5 ? C.bellyB : C.body, scale: K.SCALE, w: J });
  B.tube([[0, 0.93, -6.1, 0.14, 0.05], [0, 0.95, -6.8, 0.12, 0.045], [0, 0.96, -7.4, 0.07, 0.03], [0, 1.0, -7.65, 0.02, 0.01]], { seg: 6, rings: 7, col: C.tongue, w: J, outline: 0.4 });
  // teeth: long fangs in front, a saw edge behind, all visible with the mouth shut
  const fang = (x, y, z, len, r, up, bone, back = 0.35) => B.tube([[x, y - up * r * 0.6, z, r], [x * 1.05, y + up * len * 0.55, z + len * back * 0.2, r * 0.72], [x * 1.0, y + up * len, z + len * back, 0.004]], { seg: 6, rings: 4, ref: V(1, 0, 0), col: t => t < 0.1 ? C.bellyB : C.tooth, w: bone, outline: 0.55 });
  for (const s of [-1, 1]) {
    [[0.15, 1.00, -7.98, 0.20, 0.04], [0.225, 0.99, -7.80, 0.40, 0.062], [0.255, 0.98, -7.55, 0.20, 0.042], [0.265, 0.98, -7.34, 0.26, 0.046], [0.275, 0.98, -7.12, 0.19, 0.040], [0.30, 0.98, -6.90, 0.24, 0.044], [0.33, 0.97, -6.66, 0.17, 0.038], [0.38, 0.95, -6.42, 0.14, 0.034]].forEach(f => fang(s * f[0], f[1], f[2], f[3], f[4], -1, H));
    [[0.10, 0.86, -7.90, 0.17, 0.034], [0.185, 0.85, -7.68, 0.34, 0.054], [0.225, 0.84, -7.44, 0.17, 0.036], [0.25, 0.84, -7.22, 0.20, 0.038], [0.28, 0.85, -7.0, 0.16, 0.036], [0.31, 0.86, -6.78, 0.18, 0.036]].forEach(f => fang(s * f[0], f[1], f[2], f[3], f[4], 1, J));
    // sunken burning eye with a slit pupil under an armoured brow
    B.ball([s * 0.40, 1.36, -6.56], [0.10, 0.125, 0.20], { col: C.maw, w: H, outline: 0 });
    B.ball([s * 0.425, 1.36, -6.58], [0.095, 0.095, 0.145], { col: C.eye, m: [K.EYE, 1, 0], w: H, outline: 0 });
    B.ball([s * 0.505, 1.36, -6.61], [0.022, 0.088, 0.022], { seg: 6, rings: 4, col: '#160609', m: [K.EYE, 0, 0], w: H, outline: 0 });
    B.tube([[s * 0.30, 1.66, -5.98, 0.15, 0.10], [s * 0.45, 1.58, -6.36, 0.13, 0.085], [s * 0.44, 1.44, -6.76, 0.09, 0.06], [s * 0.30, 1.36, -7.02, 0.02]], { seg: 8, rings: 8, col: C.dark, scale: K.SCALE, w: H });
    for (let i = 0; i < 4; i++) B.tube([[s * (0.42 - i * 0.02), 1.62 - i * 0.055, -6.12 - i * 0.17, 0.055], [s * (0.56 - i * 0.03), 1.80 - i * 0.07, -5.98 - i * 0.17, 0.006]], { seg: 5, rings: 3, ref: V(1, 0, 0), col: C.horn, w: H });
    B.ball([s * 0.17, 1.27, -7.88], [0.055, 0.045, 0.08], { seg: 6, rings: 4, col: C.maw, w: H, outline: 0 });
    B.tube([[s * 0.10, 1.34, -7.66, 0.07], [s * 0.18, 1.35, -7.84, 0.075], [s * 0.22, 1.25, -7.98, 0.03]], { seg: 6, rings: 5, col: C.body, w: H });
    // horns: ridged, dark at the root, sweeping back; then a lower pair and jaw spikes
    const horn = t => t < 0.22 ? C.hornB : (Math.floor(t * 22) % 2 && t < 0.72) ? C.bellyB : C.horn;
    if (hound) { // tall ears, short crest horns
      B.tube([[s * 0.34, 1.52, -5.95, 0.20, 0.10], [s * 0.52, 2.05, -5.62, 0.21, 0.07], [s * 0.60, 2.62, -5.30, 0.015]], { seg: 8, rings: 7, ref: V(0, 0, 1), col: C.body, scale: K.SCALE, w: H });
      B.tube([[s * 0.40, 1.62, -6.05, 0.12, 0.04], [s * 0.53, 2.05, -5.72, 0.12, 0.03], [s * 0.59, 2.42, -5.45, 0.01]], { seg: 6, rings: 5, ref: V(0, 0, 1), col: C.ear, w: H, outline: 0 });
      B.tube([[s * 0.16, 1.62, -5.8, 0.10], [s * 0.20, 2.0, -5.3, 0.07], [s * 0.22, 2.2, -4.7, 0.008]], { seg: 6, rings: 6, ref: V(1, 0, 0), col: horn, w: H });
    } else B.tube([[s * 0.24, 1.50, -5.95, 0.18], [s * 0.46, 1.98, -5.5, 0.155], [s * 0.66, 2.24, -4.75, 0.115], [s * 0.70, 2.36, -3.95, 0.065], [s * 0.58, 2.66, -3.35, 0.008]], { seg: sg(8), rings: sg(22), ref: V(1, 0, 0), col: horn, w: H });
    B.tube([[s * 0.44, 1.30, -5.85, 0.12], [s * 0.80, 1.36, -5.45, 0.09], [s * 1.02, 1.30, -4.85, 0.05], [s * 1.0, 1.40, -4.4, 0.006]], { seg: 6, rings: sg(12), col: horn, w: H });
    for (let i = 0; i < 4; i++) B.tube([[s * 0.42, 1.06 - i * 0.09, -5.92 - i * 0.12, 0.085], [s * (0.72 - i * 0.05), 0.90 - i * 0.11, -5.50 - i * 0.10, 0.006]], { seg: 5, rings: 3, col: i % 2 ? C.dark : C.hornB, w: i > 1 ? J : H });
    B.tube([[s * 0.10, 0.72, -7.5, 0.05], [s * 0.13, 0.50, -7.32, 0.006]], { seg: 5, rings: 3, ref: V(1, 0, 0), col: C.hornB, w: J });
  }
  B.tube([[0, 1.36, -7.62, 0.09], [0, 1.58, -7.62, 0.055], [0, 1.72, -7.46, 0.006]], { seg: 6, rings: 5, ref: V(1, 0, 0), col: C.hornB, w: H }); // nose horn
}

function wing(B, C, s, sg) {
  const L = s > 0 ? 'R' : 'L', a = 'w' + L + '1', b = 'w' + L + '2', c = 'w' + L + '3';
  const S = V(0.6, 0.72, -1.0), E = V(2.3, 0.98, -0.35), W = V(4.0, 1.12, -1.9);
  const F = [V(10.2, 1.0, 0.9), V(8.6, 0.95, 3.6), V(6.0, 0.9, 4.7), V(3.3, 0.85, 4.6)], R0 = V(0.5, 0.5, -0.6), R1 = V(0.42, 0.45, 3.2);
  const wt = p => { const x = Math.abs(p.x), t0 = smooth(0.5, 1.5, x), t1 = smooth(3.3, 4.7, x), t2 = smooth(5.7, 7.6, x); return [['torso', 1 - t0], [a, t0 * (1 - t1)], [b, t1 * (1 - t2)], [c, t2]]; };
  const M = v => V(v.x * s, v.y, v.z), row = (v, r, r2) => [v.x * s, v.y, v.z, r, r2 ?? r];
  B.tube([row(V(0.3, 0.55, -1.0), 0.30, 0.34), row(S, 0.29, 0.3), row(E, 0.2), row(V(3.2, 1.08, -1.2), 0.17), row(W, 0.19)], { seg: sg(12), rings: sg(16), col: C.body, scale: K.SCALE, w: wt });
  B.ball([W.x * s, W.y, W.z], [0.24, 0.22, 0.26], { col: C.body, w: b });
  B.tube([row(W, 0.12), row(V(4.05, 1.4, -2.35), 0.10), row(V(3.95, 1.85, -2.5), 0.01)], { seg: 6, rings: 6, ref: V(1, 0, 0), col: C.horn, w: b });
  // fingers: bow slightly and droop at the tips
  const fing = (i, v) => { const f = F[i]; return V(lerp(W.x, f.x, v), lerp(W.y, f.y, v) + Math.sin(v * Math.PI) * (0.32 - i * 0.04), lerp(W.z, f.z, v) - Math.sin(v * Math.PI) * (i === 0 ? 1.0 : 0.45 - i * 0.1)); };
  F.forEach((f, i) => { const path = []; for (let k = 0; k <= 6; k++) path.push(row(fing(i, k / 6), lerp(i ? 0.10 : 0.15, 0.014, k / 6))); B.tube(path, { seg: 6, rings: sg(18), col: i ? C.dark : C.body, w: wt }); });
  const arm = u => u < 0.5 ? S.clone().lerp(E, u * 2) : E.clone().lerp(W, u * 2 - 1);
  const patch = (nu, nv, fn) => B.grid(nu, nv, (u, v) => ({ p: M(fn(u, v)), col: C.mem, m: [K.MEM, u, v], w: wt(fn(u, v)) }), { outline: 0 });
  for (let i = 0; i < 3; i++) patch(sg(9), sg(12), (u, v) => {
    const k = 1 - 0.17 * Math.sin(u * Math.PI) * v, p = fing(i, v * k).lerp(fing(i + 1, v * k), u); p.y += Math.sin(u * Math.PI) * v * 0.28; return p;
  });
  patch(sg(10), sg(12), (u, v) => { // inner sail, finger 4 to the flank
    const k = v * (1 - 0.15 * Math.sin(u * Math.PI)), p0 = fing(3, k), p1 = R0.clone().lerp(R1, k), p = p0.clone().lerp(p1, u), top = arm(1 - u), bl = W.clone().lerp(R0, u);
    p.add(top.sub(bl).multiplyScalar(1 - k)); p.y += Math.sin(u * Math.PI) * v * 0.25; return p;
  });
  patch(sg(8), 3, (u, v) => { const p = arm(u), q = S.clone().add(V(-0.1, 0, -0.5)).lerp(W, u); q.z += Math.sin(u * Math.PI) * 0.25; return p.lerp(q, v); }); // leading sail
}

function rider(B, C, sg) {
  const k = 1.55; B.xf = new THREE.Matrix4().makeTranslation(0, 1.02, -1.75).multiply(new THREE.Matrix4().makeScale(k, k, k)).multiply(new THREE.Matrix4().makeTranslation(0, -1.1, 1.75));
  const z = V(0, 0, 1), x = V(1, 0, 0), w = 'rider';
  B.ball([0, 1.06, -1.6], [0.36, 0.13, 0.52], { seg: 10, rings: 6, col: C.saddle, w: 'torso' });
  B.tube([[0, 1.1, -1.68, 0.2, 0.17], [0, 1.28, -1.7, 0.23, 0.18], [0, 1.6, -1.78, 0.245, 0.17], [0, 1.84, -1.86, 0.22, 0.14], [0, 1.96, -1.88, 0.10, 0.09]], { seg: sg(12), rings: 10, ref: z, col: t => t < 0.2 ? C.dark : C.jacket, w });
  B.ball([0, 1.93, -1.87], [0.19, 0.075, 0.165], { seg: 10, rings: 6, col: C.collar, w });
  B.ball([0, 2.02, -1.885], [0.14, 0.07, 0.135], { seg: 10, rings: 5, col: C.scarf, w });
  for (const s of [-1, 1]) {
    B.tube([[s * 0.2, 1.82, -1.84, 0.1], [s * 0.36, 1.58, -1.95, 0.088], [s * 0.3, 1.42, -2.2, 0.075], [s * 0.14, 1.36, -2.42, 0.07]], { seg: 8, rings: 8, ref: x, col: C.jacket, w });
    B.ball([s * 0.13, 1.35, -2.46], [0.075, 0.07, 0.085], { seg: 7, rings: 5, col: C.boots, w });
    B.tube([[s * 0.1, 1.16, -1.68, 0.15], [s * 0.42, 1.1, -1.98, 0.135], [s * 0.6, 0.86, -1.9, 0.11], [s * 0.66, 0.62, -1.72, 0.09]], { seg: 8, rings: 9, ref: z, col: C.pants, w: 'torso' });
    B.tube([[s * 0.65, 0.68, -1.76, 0.115], [s * 0.67, 0.4, -1.68, 0.1], [s * 0.67, 0.3, -1.85, 0.07]], { seg: 8, rings: 6, ref: x, col: C.boots, w: 'torso' });
  }
  const h = 'rhead';
  B.ball([0, 2.2, -1.93], [0.165, 0.185, 0.175], { seg: 12, rings: 9, col: C.skin, w: h });
  for (const s of [-1, 1]) B.ball([s * 0.065, 2.2, -2.095], [0.02, 0.034, 0.014], { seg: 6, rings: 4, col: '#241a1e', m: [K.EYE, 0, 0], w: h, outline: 0 });
  B.ball([0, 2.21, -1.87], [0.185, 0.19, 0.175], { seg: 12, rings: 8, col: C.hair, w: h });
  B.ball([0, 2.29, -1.89], [0.198, 0.165, 0.195], { seg: 12, rings: 8, col: C.cap, w: h });
  B.tube([[0, 2.17, -1.72, 0.07], [0, 2.14, -1.55, 0.085], [0.03, 2.08, -1.38, 0.06], [0.04, 2.1, -1.26, 0.01]], { seg: 7, rings: 7, col: C.hair, w: h });
  for (const s of [-1, 1]) { B.ball([s * 0.08, 2.35, -2.055], [0.075, 0.06, 0.04], { seg: 9, rings: 5, col: C.belly, w: h, outline: 0.8 }); B.ball([s * 0.08, 2.352, -2.078], [0.056, 0.042, 0.034], { seg: 8, rings: 5, col: C.lens, m: [K.EYE, 0, 0], w: h, outline: 0 }); }
  B.xf = null;
  // scarf: two long tails on their own bones
  const names = ['s1', 's2', 's3', 's4'];
  for (const s of [-1, 1]) B.grid(2, 16, (u, v) => {
    const zz = -1.62 + v * (s > 0 ? 2.9 : 2.3), i = clamp((zz + 1.6) / 0.7, 0, 3), a = Math.min(2, Math.floor(i)), t = i - a, wd = 0.13 + 0.05 * v;
    return { p: V(s * (0.07 + v * 0.16) + (u - 0.5) * wd * 0.7, 2.18 + (u - 0.5) * wd * 1.4 + s * v * 0.14, zz), col: C.scarf, m: [K.CLOTH, u, v], w: [[names[a], 1 - t], [names[a + 1], t + 0.001]] };
  }, { outline: 0 });
}

// The two heroes, drawn as cartoon children: dark hair and headphones in front, brown hair and a red mask behind.
const KIDS = [
  { body: 'k1', head: 'kh1', arm: 'ka1', up: -1, x: -0.27, z: -2.2, skin: '#d9a077', cheek: '#cf8566', hair: '#231a1c', shirt: '#f4f0e8', sleeve: '#b9cfdc', dots: '#4a4a55', pants: '#3f5f8c', shoes: '#c8372f', iris: '#3a2218', phones: true },
  { body: 'k2', head: 'kh2', arm: 'ka2', up: 1, x: 0.25, z: -1.28, skin: '#e6b08a', cheek: '#db9273', hair: '#74502f', shirt: '#c3c6c9', sleeve: '#e6b08a', block: '#2f9a4c', pants: '#39404f', shoes: '#2f7fc0', iris: '#5a3a20', mask: '#e0303a' },
];
function kids(B, C, sg) {
  const k = 1.26, x = V(1, 0, 0), z = V(0, 0, 1), FLAT = [K.EYE, 0, 0];
  B.ball([0, 0.97, -1.72], [0.52, 0.17, 1.15], { seg: 12, rings: 6, col: C.saddle, w: 'torso' });
  for (const p of KIDS) {
    // local space: seat at the origin, facing -z. They sit a little to either side, so both show from behind.
    B.xf = new THREE.Matrix4().makeTranslation(p.x, 1.0, p.z).multiply(new THREE.Matrix4().makeScale(k, k, k));
    const w = p.body, h = p.head;
    B.tube([[0, 0, 0.06, 0.2, 0.17], [0, 0.2, 0.04, 0.22, 0.17], [0, 0.5, -0.03, 0.225, 0.16], [0, 0.74, -0.1, 0.2, 0.13], [0, 0.86, -0.12, 0.09, 0.085]], { seg: sg(14), rings: 10, ref: z, col: t => t < 0.16 ? p.pants : p.shirt, w });
    B.tube([[0, 0.8, -0.12, 0.085], [0, 0.98, -0.14, 0.08]], { seg: 8, rings: 3, ref: x, col: p.skin, w });
    if (p.dots) for (let j = 0; j < 4; j++) for (let i = 0; i < 9; i++) {
      const a = (i + (j % 2) * 0.5) / 9 * Math.PI * 2, y = 0.22 + j * 0.13; B.ball([Math.cos(a) * 0.226, y, 0.04 - Math.max(0, y - 0.2) * 0.22 + Math.sin(a) * 0.17], [0.014, 0.014, 0.014], { seg: 5, rings: 3, col: p.dots, m: FLAT, w, outline: 0 });
    }
    if (p.block) { // the green block on the shirt, seen from a corner
      const f = (q, col) => B.grid(3, 3, (u, v) => { const X = q[0][0] * (1 - u) * (1 - v) + q[1][0] * u * (1 - v) + q[2][0] * u * v + q[3][0] * (1 - u) * v, Y = q[0][1] * (1 - u) * (1 - v) + q[1][1] * u * (1 - v) + q[2][1] * u * v + q[3][1] * (1 - u) * v; return { p: V(X, 0.42 + Y, 0.02 - (Y + 0.1) * 0.2 - 0.178 * Math.sqrt(1 - (X / 0.225) ** 2)), c: V(0, 0.42, 0.1), col, m: FLAT, w }; }, { outline: 0 });
      f([[0, 0.11], [0.12, 0.06], [0, 0.005], [-0.12, 0.06]], '#5cc45f'); f([[-0.12, 0.06], [0, 0.005], [0, -0.12], [-0.12, -0.06]], p.block); f([[0, 0.005], [0.12, 0.06], [0.12, -0.06], [0, -0.12]], '#1f6b38');
    }
    for (const s of [-1, 1]) {
      // the one in front holds the reins, the one behind holds on to his brother's waist
      const hand = p.phones ? [s * 0.13 + 0.18, 0.27, -0.66] : [s * 0.22 - 0.33, 0.3, -0.6], elbow = p.phones ? [s * 0.34 + 0.05, 0.42, -0.24] : [s * 0.36 - 0.1, 0.42, -0.27];
      const w = s === p.up ? p.arm : p.body;
      B.tube([[s * 0.17, 0.72, -0.08, 0.095], [s * 0.27, 0.6, -0.12, 0.1], [s * 0.32, 0.5, -0.17, 0.094]], { seg: 8, rings: 5, ref: x, col: p.shirt, w });
      B.tube([[s * 0.3, 0.55, -0.15, 0.07], [...elbow, 0.068], [(elbow[0] + hand[0]) / 2, 0.33, (elbow[2] + hand[2]) / 2, 0.062], [...hand, 0.055]], { seg: 8, rings: 8, ref: x, col: p.sleeve, w });
      B.ball(hand, [0.066, 0.062, 0.075], { seg: 8, rings: 5, col: p.skin, w });
      B.tube([[s * 0.1, 0.06, 0.04, 0.14], [s * 0.4, 0.04, -0.2, 0.125], [s * 0.56, -0.16, -0.14, 0.1], [s * 0.61, -0.36, 0, 0.082]], { seg: 8, rings: 9, ref: z, col: p.pants, w: 'torso' });
      B.tube([[s * 0.61, -0.34, 0.05, 0.095], [s * 0.62, -0.44, -0.02, 0.1], [s * 0.63, -0.47, -0.19, 0.075]], { seg: 8, rings: 6, ref: x, col: p.shoes, w: 'torso' });
    }
    // head, a little large so the faces read from afar
    const hy = 1.16, hz = -0.16;
    B.ball([0, hy, hz], [0.235, 0.25, 0.235], { seg: sg(18), rings: sg(14), col: p.skin, w: h });
    B.ball([0, hy - 0.045, hz - 0.238], [0.03, 0.026, 0.032], { seg: 8, rings: 5, col: p.cheek, w: h, outline: 0 });
    for (const s of [-1, 1]) {
      B.ball([s * 0.235, hy - 0.02, hz + 0.01], [0.035, 0.06, 0.045], { seg: 8, rings: 5, col: p.skin, w: h });
      B.ball([s * 0.088, hy + 0.01, hz - 0.205], [0.047, 0.05, 0.026], { seg: 10, rings: 6, col: '#fffaf0', m: FLAT, w: h, outline: 0 });
      B.ball([s * 0.085, hy + 0.008, hz - 0.222], [0.031, 0.036, 0.018], { seg: 10, rings: 6, col: p.iris, m: FLAT, w: h, outline: 0 });
      B.ball([s * 0.085 + 0.01, hy + 0.022, hz - 0.237], [0.009, 0.01, 0.007], { seg: 6, rings: 4, col: '#ffffff', m: FLAT, w: h, outline: 0 });
      B.tube([[s * 0.04, hy + 0.078, hz - 0.225, 0.011], [s * 0.09, hy + 0.092, hz - 0.213, 0.014], [s * 0.142, hy + 0.078, hz - 0.186, 0.008]], { seg: 5, rings: 5, col: p.hair, m: () => FLAT, w: h, outline: 0 });
    }
    // smile
    B.tube([[-0.075, hy - 0.098, hz - 0.206, 0.008], [-0.035, hy - 0.124, hz - 0.211, 0.017], [0.035, hy - 0.124, hz - 0.211, 0.017], [0.075, hy - 0.098, hz - 0.206, 0.008]], { seg: 6, rings: 8, col: '#8e2f35', m: () => FLAT, w: h, outline: 0 });
    B.ball([0, hy - 0.113, hz - 0.222], [0.036, 0.009, 0.012], { seg: 8, rings: 4, col: '#fffaf0', m: FLAT, w: h, outline: 0 });
    // hair: a cap that leaves the face free, a fringe, and loose tufts
    B.ball([0, hy + 0.055, hz + 0.045], [0.255, 0.245, 0.235], { seg: sg(18), rings: sg(12), col: p.hair, w: h });
    for (let i = 0; i < 7; i++) {
      const a = (i - 3) / 3, X = a * 0.185, d = Math.sqrt(1 - a * a * 0.62);
      B.tube([[X * 0.8, hy + 0.25, hz - 0.08 * d, 0.06], [X * 1.05, hy + 0.205, hz - 0.185 * d, 0.055], [X * 1.12 + 0.02, hy + (i % 2 ? 0.115 : 0.135), hz - 0.232 * d, 0.012]], { seg: 6, rings: 5, ref: x, col: p.hair, w: h, outline: 0.5 });
    }
    for (const [a, l] of p.phones ? [[0.4, 0.05], [1.6, 0.06], [2.7, 0.05]] : [[0.2, 0.09], [0.9, 0.12], [1.6, 0.1], [2.3, 0.12], [2.9, 0.09]])
      B.tube([[Math.cos(a) * 0.15, hy + 0.22, hz + 0.08 + Math.sin(a) * 0.09, 0.06], [Math.cos(a) * 0.2, hy + 0.27, hz + 0.14 + Math.sin(a) * 0.1, 0.04], [Math.cos(a) * 0.23, hy + 0.25 + l, hz + 0.2 + Math.sin(a) * 0.12, 0.006]], { seg: 6, rings: 5, ref: x, col: p.hair, w: h, outline: 0.6 });
    if (p.phones) {
      const arc = []; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI; arc.push([Math.cos(a) * 0.285, hy + 0.03 + Math.sin(a) * 0.295, hz + 0.02, 0.024, 0.036]); }
      B.tube(arc, { seg: 8, rings: 18, ref: z, col: '#24252b', w: h });
      for (const s of [-1, 1]) { B.ball([s * 0.272, hy - 0.01, hz + 0.01], [0.058, 0.1, 0.09], { seg: 12, rings: 8, col: '#24252b', w: h }); B.ball([s * 0.318, hy - 0.01, hz + 0.01], [0.02, 0.055, 0.05], { seg: 10, rings: 6, col: '#6d7480', w: h, outline: 0 }); }
      B.tube([[0.28, hy - 0.08, hz - 0.03, 0.012], [0.24, hy - 0.16, hz - 0.15, 0.011], [0.13, hy - 0.17, hz - 0.235, 0.011]], { seg: 5, rings: 7, col: '#24252b', w: h, outline: 0.4 });
      B.ball([0.115, hy - 0.168, hz - 0.24], [0.026, 0.021, 0.021], { seg: 7, rings: 5, col: '#24252b', w: h, outline: 0.4 });
    }
    if (p.mask) {
      const my = hy + 0.185, ring = []; for (let i = 0; i <= 12; i++) { const a = i / 12 * Math.PI * 2; ring.push([Math.cos(a) * 0.262, my - 0.02 - Math.sin(a) * 0.02, hz + 0.03 + Math.sin(a) * 0.255, 0.014, 0.026]); }
      B.tube(ring, { seg: 6, rings: 24, col: '#2a2c33', w: h, outline: 0.5 });
      for (const s of [-1, 1]) {
        B.ball([s * 0.095, my, hz - 0.215], [0.098, 0.075, 0.05], { seg: 12, rings: 7, col: p.mask, w: h, outline: 0.8 });
        B.ball([s * 0.097, my + 0.002, hz - 0.243], [0.07, 0.05, 0.034], { seg: 12, rings: 6, col: '#bfe4f2', m: FLAT, w: h, outline: 0 });
      }
      B.ball([0, my, hz - 0.225], [0.04, 0.03, 0.04], { seg: 8, rings: 5, col: p.mask, w: h, outline: 0 });
    }
    B.xf = null;
  }
}

export { head as buildHead };
export function material(C, outline) {
  const u = { ...shared, uMem: { value: new THREE.Color(C.mem) }, uMemB: { value: new THREE.Color(C.memB) }, uGlow: { value: new THREE.Color(C.glow) }, uBelly: { value: new THREE.Color(C.belly) }, uBellyB: { value: new THREE.Color(C.bellyB) }, uDark: { value: new THREE.Color(C.dark) }, uFlash: { value: 0 }, uHeat: { value: 0 }, uEye: { value: new THREE.Color(C.eye) }, uCrack: { value: 0 }, uTint: { value: new THREE.Color('#ffffff') } };
  const m = new THREE.ShaderMaterial({
    uniforms: u, side: outline ? THREE.BackSide : THREE.DoubleSide,
    vertexShader: /* glsl */`
      #include <common>
      #include <skinning_pars_vertex>
      attribute vec3 color, aMat; attribute float aOut; varying vec3 vC, vN, vW, vM;
      void main(){
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        vec3 transformed = position;
        #include <skinning_vertex>
        vec4 w = modelMatrix * vec4(transformed, 1.); vN = normalize(mat3(modelMatrix) * objectNormal);
        ${outline ? 'float d = distance(w.xyz, cameraPosition); w.xyz += vN * aOut * clamp(d * .0026, .014, .30); if (aOut < .01) w.xyz = vec3(0., -1e4, 0.);' : ''}
        vW = w.xyz; vC = color; vM = aMat; gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: outline ? GLSL_COMMON + `varying vec3 vC, vN, vW, vM; uniform float uFlash; void main(){ gl_FragColor = vec4(haze(mix(vec3(.20,.065,.065), vec3(1.), uFlash * .5), vW), 1.); }`
      : GLSL_COMMON + /* glsl */`
      uniform vec3 uMem, uMemB, uGlow, uBelly, uBellyB, uDark, uEye, uTint; uniform float uFlash, uHeat, uCrack;
      varying vec3 vC, vN, vW, vM;
      float h1(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      void main(){
        int k = int(vM.x + .5); vec3 N = normalize(vN); vec3 toCam = normalize(cameraPosition - vW);
        if (dot(N, toCam) < 0. && (k == ${K.MEM} || k == ${K.CLOTH})) N = -N;
        float nl = dot(N, uSun); vec3 c = vC; vec3 o;
        if (k == ${K.MEM}) {
          float br = texture2D(uNoise, vM.yz * vec2(.55,.8) + vC.r).r, b2 = texture2D(uNoise, vM.yz * vec2(1.6,1.1) + .3).g;
          float rib = 1. - sin(vM.y * 3.1416);
          c = mix(uMem, uMemB, smoothstep(.50,.62, rib * .75 + (br - .5) * .8 + (1. - vM.z) * .25));
          float through = max(dot(-N, uSun), 0.);          // sun behind the sail
          o = toon(c, nl + .25, b2);
          float gl = smoothstep(.02, .10, through);
          vec3 lit = mix(c * 1.06, uGlow, smoothstep(.42,.52, through * .55 + (1. - rib) * .34 + (br - .5) * .8));
          o = mix(o, lit, gl);
          o = mix(o, uDark, smoothstep(.972, .985, vM.z));
          float vein = abs(fract(vM.y * 4. + (br - .5) * .5) - .5); o = mix(o * .90, o, smoothstep(.015, .05, vein));
        } else if (k == ${K.SPINE} || k == ${K.SCALE}) {
          float ang = vM.z, edge = k == ${K.SPINE} ? 1.02 - ang : -1.;   // ang: 0 under the belly, pi along the back
          vec2 q = vec2(vM.y, ang) * 5.6; float w = max(fwidth(q.x), fwidth(q.y)), near_ = smoothstep(.75, .22, w);
          // overlapping scales: two staggered rows, the front one covers the next
          float hgt = 0., rim = 0., id = 0.; 
          for (int i = 1; i >= 0; i--) { float row = floor(q.x) + float(i) - 1.; vec2 l = vec2(q.x - row, q.y + mod(row, 2.) * .5); float c0 = floor(l.y); l.y = fract(l.y) - .5; l.x -= .35;
            float r = length(vec2(l.x * .72, l.y * 1.08)); if (l.x < 0.) r = abs(l.y) * 1.08; if (r < .60) { hgt = .55 + l.x * .45 - l.y * l.y * 1.6; rim = smoothstep(.40, .58, r); id = h1(vec2(row, c0)); } }
          vec3 c1 = mix(c, uDark, smoothstep(1.9, 3.0, ang) * .55);        // darker along the back
          c1 *= mix(1., .80 + .38 * id, near_); c1 = mix(c1, uDark * .62, rim * near_ * .85);
          float aa = fwidth(edge) + .01, pl = fract(vM.y * 2.3 + (1. - cos(ang)) * .35);
          vec3 b = mix(uBelly, uBellyB, smoothstep(.45, .95, pl)); b = mix(b, uDark * .8, smoothstep(.90,.95,pl) * .85);
          float bel = smoothstep(-aa, aa, edge); c = mix(c1, b, bel); c = mix(c, uDark * .7, smoothstep(aa * 1.5 + .05, 0., abs(edge)) * .85);
          float bh = mix(hgt * .055 * near_, pl * .05, bel);
          vec3 dx = dFdx(vW), dy = dFdy(vW), r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1);
          vec3 N2 = normalize(abs(det) * N - sign(det) * (dFdx(bh) * r1 + dFdy(bh) * r2) + N * 1e-9); N = normalize(mix(N, N2, .8));
          float n2 = dot(N, uSun);
          o = toon(c, n2 + bel * .2, .5 + (id - .5) * near_);
          o *= .86 + .20 * smoothstep(-.6, .9, nl);                          // soft form shadow under the flat tones
          vec3 H = normalize(uSun + toCam); o += (c * .75 + vec3(.10,.07,.06)) * smoothstep(.90, .97, dot(N, H)) * near_ * step(.0, n2) * (1. - rim);
        } else if (k == ${K.EYE}) { o = vC; if (vM.y > 1.5) { float f = max(dot(N, toCam), 0.) + (texture2D(uNoise, vN.xy * .5 + uTime * .11).g - .5) * .55; o = mix(uGlow * .28, uGlow, smoothstep(.25,.34, f)); o = mix(o, mix(uGlow, vec3(1.), .55), smoothstep(.62,.68, f)); o = mix(o, vec3(1.), smoothstep(.88,.93, f + .06 * sin(uTime * 11.))); } else if (vM.y > .5) o = mix(uEye * vec3(.95,.45,.35), uEye * 1.15, smoothstep(.1,.7, dot(N, toCam))); }
        else o = toon(c, nl, texture2D(uNoise, vec2(vM.y, vM.z) + vN.xy * .4).g);
        if (uCrack > 0. && k >= ${K.SPINE} && k != ${K.EYE} && k != ${K.CLOTH}) { // light bleeding through split scales
          vec2 q = vM.yz * vec2(.17, .21); float a = texture2D(uNoise, q).r + (texture2D(uNoise, q * 3.1).g - .5) * .16, m = texture2D(uNoise, q * .45 + .37).g;
          float d = abs(a - .5), on = smoothstep(.44, .56, m) * smoothstep(.7, 1.3, vM.z); o = mix(o, uGlow * .55, smoothstep(.085, .02, d) * on * min(1., uCrack)); o = mix(o, mix(uGlow, vec3(1.), .55), smoothstep(.026, .014, d) * on * min(1., uCrack * 1.4)); }
        if (k != ${K.EYE}) o *= uTint;
        if (k != ${K.MEM} && k != ${K.EYE}) { // painted highlight and a thin sky rim
          vec3 H = normalize(uSun + toCam); o += vec3(.24,.16,.07) * smoothstep(.945, .955, dot(N, H)) * step(.1, nl);
          o += vec3(.05,.10,.16) * smoothstep(.70, .78, 1. - max(dot(N, toCam), 0.)) * step(nl, .1);
        }
        o = mix(o, vec3(1.,.55,.18), uHeat * .35);
        o = mix(o, vec3(1.,.97,.90), uFlash);
        gl_FragColor = vec4(haze(o, vW), 1.);
      }`,
  });
  return m;
}

export class DragonRig {
  constructor(geo, C) {
    this.group = new THREE.Group(); this.group.rotation.order = 'YXZ';
    const bones = BONES.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
    this.b = {}; this.rest = {};
    BONES.forEach(([name, par, x, y, z], i) => {
      const p = par ? BONES[BI[par]] : [0, 0, 0, 0, 0]; bones[i].position.set(x - p[2], y - p[3], z - p[4]);
      if (par) bones[BI[par]].add(bones[i]); this.b[name] = bones[i];
    });
    this.restY = [this.b.k1.position.y, this.b.k2.position.y]; this.group.add(bones[0]); this.group.updateMatrixWorld(true);
    const sk = new THREE.Skeleton(bones);
    this.mat = material(C, false); this.matO = material(C, true); this.matO.uniforms.uFlash = this.mat.uniforms.uFlash;
    for (const m of [this.mat, this.matO]) {
      const s = new THREE.SkinnedMesh(geo, m); s.boundingSphere = new THREE.Sphere(V(0, 0, 0), 13); s.bind(sk, new THREE.Matrix4()); this.group.add(s);
    }
    this.phase = Math.random() * 6; this.amp = 0.5; this.sweep = 0; this.mouth = 0; this.flash = 0; this.bend = 0; this.lift = 0; this.lookX = 0; this.lookY = 0; this.t = Math.random() * 10; this.flinchSide = 1; this.hitT = this.hitA = this.struck = this.early = 0; this.lag = [0, 0, 0, 0, 0];
    this.onBeat = null; this.cheerT = 0; this.cheerA = 0;
    // How far each cheering arm turns: from its hold on the saddle to straight up and a little out.
    this.arms = C.kids ? [['ka1', V(0.22, -0.45, -0.58), V(-0.32, 1, -0.05)], ['ka2', V(-0.28, -0.42, -0.52), V(0.32, 1, -0.05)]].map(([n, a, b]) => ({ b: this.b[n], q: new THREE.Quaternion().setFromUnitVectors(a.normalize(), b.normalize()), side: n === 'ka1' ? -1 : 1 })) : null;
  }

  // s: {rate, amp, sweep, turn, climb, mouth, lookX, lookY}
  animate(dt, s) {
    const b = this.b; this.t += dt;
    const old = this.phase; this.phase += dt * s.rate * Math.PI * 2;
    if (Math.floor((old - 0.6) / 6.2832) !== Math.floor((this.phase - 0.6) / 6.2832)) this.onBeat?.(this.amp);
    this.amp = damp(this.amp, s.amp, 4, dt); this.sweep = damp(this.sweep, s.sweep, 6, dt); this.mouth = damp(this.mouth, s.mouth, 14, dt);
    this.bend = damp(this.bend, s.turn, 6.5, dt); this.lift = damp(this.lift, s.climb, 4, dt); this.lookX = damp(this.lookX, s.lookX || 0, 7, dt); this.lookY = damp(this.lookY, s.lookY || 0, 7, dt);
    // The turn runs down the body: head first, then neck, then each tail joint a beat later.
    this.early = damp(this.early, s.turn, 12, dt); let up = this.bend; this.lag = this.lag.map(v => up = damp(v, up, 17, dt));
    const A = this.amp, idle = Math.sin(this.t * 1.3) * 0.03, bank = s.bank || 0, lean = clamp(Math.abs(bank) / 0.95, 0, 1.2);
    for (const [L, k] of [['R', 1], ['L', -1]]) {
      // outer wing works harder and wider, inner wing tucks
      const outer = clamp(this.bend * k, -1, 1), a = A * (1 + (outer > 0 ? 0.28 : 0.34) * outer), ph = this.phase - outer * 0.16, sw = this.sweep + Math.max(0, -outer) * 0.20, f = Math.cos(ph) * a, lag = Math.cos(ph - 0.9) * a, lag2 = Math.cos(ph - 1.6) * a;
      b[`w${L}1`].rotation.set(0, -k * sw * 0.55, k * (0.16 + f + idle + sw * 0.1));
      b[`w${L}2`].rotation.set(0, -k * sw * 0.75, k * (-0.12 + lag * 0.75 - Math.max(0, -outer) * 0.17 - (s.tuck || 0) * 0.5));
      b[`w${L}3`].rotation.set(0, -k * sw * 0.3, k * (-0.10 + lag2 * 0.55 - (s.tuck || 0) * 0.35));
      b['lf' + L].rotation.x = -0.15 + Math.sin(this.phase + 1 + k * 0.4) * 0.10 * (0.4 + A) - this.sweep * 0.5; b['lh' + L].rotation.x = -0.1 + Math.sin(this.phase + 2 + k * 0.4) * 0.10 * (0.4 + A) - this.sweep * 0.35;
    }
    b.torso.position.y = -Math.cos(this.phase - 0.5) * A * 0.42; b.torso.rotation.x = Math.sin(this.phase) * A * 0.05;
    // In a banked turn, bending the neck sideways alone would point the head at the ground: lift it and roll it back level.
    const raise = lean * Math.abs(this.early) * 0.095, level = -bank * 0.5, dn = this.lift > 0 ? 1 : 0.25;
    ['n1', 'n2', 'n3', 'n4'].forEach((n, i) => b[n].rotation.set(this.lift * 0.07 * dn + raise + this.lookY * 0.16 - Math.sin(this.phase - i * 0.5) * A * 0.035, this.early * 0.085 + this.lookX * 0.17, i > 1 ? level * 0.3 : 0));
    b.head.rotation.set(this.lookY * 0.3 + this.mouth * 0.10 + Math.cos(this.phase - 0.5) * A * 0.05, this.early * 0.1 + this.lookX * 0.3, level * 0.4);
    b.jaw.rotation.x = -0.10 - this.mouth * 0.62;
    for (let i = 1; i <= 5; i++) { const g = this.lag[i - 1]; b['t' + i].rotation.set(Math.sin(this.phase - 0.7 * i) * A * 0.10 - this.lift * 0.05, -g * 0.12 + (this.early - g) * 0.13 + Math.sin(this.t * 1.7 - i * 0.7) * 0.06, 0); } // swings wide, then follows
    b.rider.rotation.set(-0.10 - this.sweep * 0.42 - Math.sin(this.phase) * A * 0.08, 0, this.early * 0.2); b.rhead.rotation.set(0.05 + this.sweep * 0.34, this.lookX * 0.5 + this.early * 0.25, 0);
    b.k1.rotation.copy(b.rider.rotation); b.kh1.rotation.copy(b.rhead.rotation); // the two heroes; the one behind follows a beat later
    b.k2.rotation.set(-0.08 - this.sweep * 0.42 - Math.sin(this.phase - 0.5) * A * 0.08, 0, this.lag[0] * 0.2); b.kh2.rotation.set(0.03 + this.sweep * 0.34, this.lookX * 0.4 + this.lag[1] * 0.3 + Math.sin(this.t * 0.7) * 0.12, Math.sin(this.t * 0.9) * 0.05);
    if (this.arms) { // cheering: arms up with a wave, heads back, a bounce in the saddle
      this.cheerT = Math.max(0, this.cheerT - dt); const c = this.cheerA = damp(this.cheerA, this.cheerT > 0 ? 1 : 0, this.cheerT > 0 ? 13 : 6, dt), hop = Math.abs(Math.sin(this.t * 9)) * c;
      for (const a of this.arms) { a.b.quaternion.identity().slerp(a.q, c); a.b.rotateZ(Math.sin(this.t * 13 + a.side) * 0.22 * c); }
      b.k1.position.y = this.restY[0] + hop * 0.10; b.k2.position.y = this.restY[1] + (c - hop) * 0.10; b.kh1.rotation.x += c * 0.22; b.kh2.rotation.x += c * 0.22; b.k1.rotation.x += c * 0.12; b.k2.rotation.x += c * 0.12;
    }
    for (let i = 1; i <= 4; i++) b['s' + i].rotation.set((i === 1 ? 0.12 : 0) + Math.sin(this.t * 7.5 - i * 1.25) * (0.10 + 0.05 * i), Math.sin(this.t * 5.3 - i * 1.1) * 0.16 - this.lag[i] * 0.12, 0);
    // Struck: head thrown back, wings buckle. The strength is eased, so a second hit never snaps the pose.
    this.hitT = Math.max(0, this.hitT - dt); this.struck = damp(this.struck, this.hitT > 0 ? this.hitA : 0, this.hitT > 0 ? 24 : 9, dt); const k = this.struck;
    b.torso.rotation.z = k * 0.35 * this.flinchSide;
    if (k > 0.01) { b.head.rotation.x += k * 0.55; b.head.rotation.y += k * 0.5 * this.flinchSide; b.n2.rotation.y += k * 0.25 * this.flinchSide; b.n3.rotation.x += k * 0.3; b.jaw.rotation.x -= k * 0.45; b.wR1.rotation.z += k * 0.5; b.wL1.rotation.z -= k * 0.5; }
    this.flash = Math.max(0, this.flash - dt * 6); this.mat.uniforms.uFlash.value = this.flash;
  }
  cheer(t = 1.7) { this.cheerT = t; }
  flinch(a, side) { if (this.hitT > 0 && a < this.hitA) return; if (this.hitT <= 0) this.flinchSide = side || (Math.random() < 0.5 ? -1 : 1); this.hitA = a; this.hitT = 0.16; }
  mouthPos(out) { return this.b.head.localToWorld(out.set(0, -0.15, -2.35)); }
  tip(out, s) { return this.b[s > 0 ? 'wR3' : 'wL3'].localToWorld(out.set(s * 3.2, 0, 1.2)); }
}
