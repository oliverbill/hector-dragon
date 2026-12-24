// Realms: the places you fly in. The valley is built in world.js; here are Inferno and Olympus, their colours,
// and the rift that carries the dragon from one to the next.
import * as THREE from 'three';
import { shared, rng, vnoise, propMaterial, mergeColored, GLSL_COMMON } from './gfx.js';

const THEMES = {
  valley: { sky: ['#2462a9', '#448bbe', '#a6d3d8', '#d6ebf0'], haze: ['#5c94bd', '#a8d6de'], light: '#ffffff', add: '#000000', cloud: null, sun: 1, swirl: 0, mist: '#f7f7ed', embers: null, rift: ['#2462a9', '#8fe9ff'] },
  inferno: { sky: ['#160a10', '#6b1a12', '#ff7a1c', '#ff5a1a'], haze: ['#4a1512', '#e8551c'], light: '#ffdcc4', add: '#1c0604', cloud: ['#240a10', '#7c1c10', '#e2480f', '#ffb03a'], sun: 0.45, swirl: 0.85, mist: '#ff8a2c', embers: '#ff9a2a', rift: ['#7a1408', '#ffc24a'], bolts: ['#5e0a08', '#ff4a18', '#ffd06a', '#fffbe6'] },
  olympus: { sky: ['#1f5fc0', '#5aa2ea', '#f3dcee', '#ffffff'], haze: ['#7fa6dd', '#eedcf0'], light: '#fff6fb', add: '#0c1030', cloud: ['#6f8fd0', '#b3b9ea', '#f3e2f2', '#ffffff'], sun: 1, swirl: 0, fill: 0.10, mist: '#ffffff', embers: '#fff1b8', rift: ['#5aa2ea', '#fff3cf'], bolts: ['#14306e', '#4f8bff', '#cfe6ff', '#ffffff'] },
  // the same heaven once Zeus is awake: gold light behind a gathering storm
  wrath: { sky: ['#0c1538', '#35488a', '#f2c27a', '#d3d8f6'], haze: ['#4c5c9c', '#c3b0d2'], light: '#fff4ea', add: '#070a20', cloud: ['#2c3a72', '#8a90c8', '#ece2f4', '#ffffff'], sun: 0.5, swirl: 0.7, fill: 0.10, mist: '#e9e2f6', embers: '#ffd978', rift: ['#1a2c6a', '#ffe9a8'], bolts: ['#14306e', '#4f8bff', '#cfe6ff', '#ffffff'] },
};

export class Realms {
  constructor(scene, world, fx, hi) { this.tmp = new THREE.Color(); this.scene = scene; this.world = world; this.fx = fx; this.name = 'valley'; this.inferno = this.buildInferno(hi); this.olympus = this.buildOlympus(hi); this.buildRift(); this.boltT = 3; this.v = new THREE.Vector3(); this.v2 = new THREE.Vector3(); this.set('valley'); }

  set(name) { this.name = name; this.fade = null; this.paint(THEMES[name], 1); const T = THEMES[name]; shared.uSkyFlash.value = 0; this.fx.embers.visible = !!T.embers; if (T.bolts) this.fx.foe.boltMesh.material.uniforms.uF.value.forEach((u, i) => u.set(T.bolts[i])); this.world.land.visible = this.world.solid = name === 'valley'; this.inferno.visible = name === 'inferno'; this.olympus.visible = name === 'olympus'; }
  // Slide the colours towards another theme over a few seconds.
  turn(theme, sec) { this.fade = { T: THEMES[theme], left: sec, sec }; }
  paint(T, k) {
    const S = shared, c = (u, h) => u.value.lerp(this.tmp.set(h), k), n = (u, v) => { u.value += (v - u.value) * k; }; [S.uSkyA, S.uSkyB, S.uSkyC, S.uWisp].forEach((u, i) => c(u, T.sky[i])); c(S.uHazeA, T.haze[0]); c(S.uHazeB, T.haze[1]); c(S.uLight, T.light); c(S.uShadeAdd, T.add);
    n(S.uCloudMix, T.cloud ? 1 : 0); T.cloud?.forEach((h, i) => S.uCloud.value[i].lerp(this.tmp.set(h), k)); n(S.uSunK, T.sun); n(S.uSwirl, T.swirl); n(S.uFill, T.fill || 0); this.fx.mist.value.lerp(this.tmp.set(T.mist), k); if (T.embers) this.fx.embers.material.uniforms.uC.value.lerp(this.tmp.set(T.embers), k);
  }
  flash(k) { shared.uSkyFlash.value = Math.max(shared.uSkyFlash.value, this.fx.foe.calm ? k * 0.25 : k); }

  add(group, geo, mat, list) { const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach((x, i) => m.setMatrixAt(i, x)); m.computeBoundingSphere(); group.add(m); return m; }

  // ---- Inferno: black citadels and spires over a burning cloud sea ----
  buildInferno(hi) {
    const G = new THREE.Group(), R = rng(66), mat = propMaterial({ side: THREE.DoubleSide }), box = (w, h, d, x, y, z, ry = 0) => { const g = new THREE.BoxGeometry(w, h, d); g.rotateY(ry); g.translate(x, y, z); return g; };
    const M = (x, y, z, s, sy, r = 0) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r), new THREE.Vector3(s, sy, s));
    // citadel: a stepped keep of leaning slabs, crowned with horns of stone, windows alight
    const parts = [], stone = ['#3a1a18', '#7a2c1e']; let y = 0;
    for (let t = 0; t < 7; t++) {
      const w = 150 - t * 19, h = 74 - t * 4; parts.push({ g: box(w, h, w, 0, y + h / 2, 0, t * 0.13), color: '#1d0f14', grad: stone[t % 2] }); parts.push({ g: box(w * 1.1, 7, w * 1.1, 0, y + h, 0, t * 0.13), color: '#2a1416', grad: '#5e241c' });
      for (let k = 0; k < 8; k++) { const a = k / 8 * 6.283 + t * 0.13, r = w * 0.60, g = new THREE.BoxGeometry(13 - t, h * (1.1 + R() * 0.5), 13 - t); g.rotateZ((R() - 0.5) * 0.12); g.rotateY(a); g.translate(Math.cos(a) * r, y + h * 0.55, Math.sin(a) * r); parts.push({ g, color: '#140a10', grad: '#4e1f1a' }); }
      for (let k = 0; k < 4; k++) for (let j = 0; j < 4 - (t >> 1); j++) { const a = k * Math.PI / 2 + t * 0.13, o = (j - (3 - (t >> 1)) / 2) * w * 0.2, g = new THREE.BoxGeometry(w * 0.05, h * 0.34, 2); g.translate(o, y + h * 0.5, w / 2 + 0.6); g.rotateY(a); parts.push({ g, color: '#ff8a24', glow: true }); }
      y += h;
    }
    for (let k = 0; k < 6; k++) { const a = k / 6 * 6.283, g = new THREE.ConeGeometry(7, 90, 5); g.rotateX(-0.25); g.rotateY(a); g.translate(Math.sin(a) * 24, y + 38, Math.cos(a) * 24); parts.push({ g, color: '#1d0f14', grad: '#6e2a1e' }); }
    const cit = [[0.1, 900, 1.25], [1.3, 1150, 1.0], [2.35, 980, 0.9], [3.4, 1300, 1.3], [4.5, 1000, 0.85], [5.5, 1250, 1.1]].map(([a, d, s]) => M(Math.sin(a) * d, 30, -Math.cos(a) * d, s, s * 1.25, a * 2)); this.add(G, mergeColored(parts), mat, cit);
    // spires of rock
    const sp = new THREE.ConeGeometry(40, 420, 9, 9), P = sp.attributes.position; for (let i = 0; i < P.count; i++) { const n = 0.65 + vnoise(P.getX(i) * 0.06 + 9, P.getY(i) * 0.02 + P.getZ(i) * 0.06) * 0.8; P.setX(i, P.getX(i) * n + Math.sin(P.getY(i) * 0.016) * 14); P.setZ(i, P.getZ(i) * n); } const sf = sp.toNonIndexed(); sf.computeVertexNormals(); sf.translate(0, 210, 0);
    this.add(G, mergeColored([{ g: sf, color: '#241013', grad: '#5c241b' }]), mat, Array.from({ length: hi ? 54 : 28 }, () => { const a = R() * 6.283, d = 640 + R() * 1500, s = 0.7 + R() * 1.0; return M(Math.sin(a) * d, 0, -Math.cos(a) * d, s, 0.95 + R() * 0.75, R() * 6); }));
    // broken slabs hanging in the air
    const rk = new THREE.IcosahedronGeometry(10, 1), Q = rk.attributes.position; for (let i = 0; i < Q.count; i++) { const n = 0.6 + vnoise(Q.getX(i) * 0.2 + 5, Q.getY(i) * 0.2 + Q.getZ(i) * 0.17) * 0.8; Q.setXYZ(i, Q.getX(i) * n, Q.getY(i) * n * 1.7, Q.getZ(i) * n); } rk.computeVertexNormals();
    this.add(G, mergeColored([{ g: rk, color: '#200e12', grad: '#6a2a1e' }]), mat, Array.from({ length: hi ? 60 : 30 }, () => { const a = R() * 6.283, d = 560 + R() * 900, s = 0.6 + R() * R() * 3.4; return M(Math.sin(a) * d, 400 + R() * 260, -Math.cos(a) * d, s, s * (0.8 + R()), R() * 6); }));
    // lava far below, and pillars of fire from the citadels
    const lg = new THREE.CircleGeometry(7000, 40); lg.rotateX(-Math.PI / 2); G.add(new THREE.Mesh(lg, new THREE.ShaderMaterial({ uniforms: { ...shared }, vertexShader: `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`, fragmentShader: GLSL_COMMON + `varying vec3 vW; void main(){ float a = texture2D(uNoise, vW.xz * .0016 + uTime * .002).r, b = texture2D(uNoise, vW.xz * .006 - uTime * .003).g, k = abs(a + (b - .5) * .3 - .5); vec3 c = mix(vec3(1.,.86,.36), vec3(.98,.36,.07), smoothstep(.01,.05,k)); c = mix(c, vec3(.16,.05,.05), smoothstep(.05,.10,k)); gl_FragColor = vec4(haze(c, vW), 1.); }` })));
    const fg = new THREE.CylinderGeometry(9, 22, 900, 14, 1, true); fg.translate(0, 450, 0); const fm = new THREE.ShaderMaterial({ uniforms: { ...shared }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.); }`, fragmentShader: `uniform sampler2D uNoise; uniform float uTime; varying vec2 vU; void main(){ float n = texture2D(uNoise, vec2(vU.x * 2., vU.y * 3. - uTime * .7)).g; gl_FragColor = vec4(mix(vec3(1.,.40,.08), vec3(1.,.90,.55), smoothstep(.45,.6,n)), smoothstep(1., .1, vU.y) * .75); }` });
    const fi = this.add(G, fg, fm, [cit[0], cit[3], cit[5]].map(m => { const p = new THREE.Vector3().setFromMatrixPosition(m), s = new THREE.Vector3().setFromMatrixScale(m); return M(p.x, 30 + y * s.y, p.z, 1, 1); })); fi.renderOrder = 8;
    G.visible = false; this.scene.add(G); return G;
  }

  // ---- Olympus: temples on floating rock, stairs winding up through the clouds, a gate of light ----
  buildOlympus(hi) {
    const G = new THREE.Group(), R = rng(12), mat = propMaterial({ side: THREE.DoubleSide }), parts = [], box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; }, marble = { color: '#8f8a9c', grad: '#efe6d2' }, gold = { color: '#a8752a', grad: '#f4d27c' };
    const rock = new THREE.ConeGeometry(78, 120, 11, 5), P = rock.attributes.position; for (let i = 0; i < P.count; i++) { const n = 0.75 + vnoise(P.getX(i) * 0.05 + 3, P.getY(i) * 0.04 + P.getZ(i) * 0.05) * 0.6; P.setX(i, P.getX(i) * n); P.setZ(i, P.getZ(i) * n); } rock.rotateX(Math.PI); rock.translate(0, -60, 0); const rf = rock.toNonIndexed(); rf.computeVertexNormals(); parts.push({ g: rf, color: '#2a3050', grad: '#6d7391' });
    for (let i = 0; i < 3; i++) parts.push({ g: box(112 - i * 9, 5, 76 - i * 8, 0, 2 + i * 5, 0), ...marble });
    for (let i = 0; i < 7; i++) for (const z of [-26, 26]) { const g = new THREE.CylinderGeometry(3.4, 4.1, 44, 10); g.translate(-42 + i * 14, 39, z); parts.push({ g, ...marble }); parts.push({ g: box(9.5, 3, 9.5, -42 + i * 14, 62, z), ...gold }); }
    parts.push({ g: box(74, 40, 34, 0, 37, 0), color: '#4a4660', grad: '#a39cab' }, { g: box(102, 8, 66, 0, 67, 0), ...marble }, { g: box(106, 3, 70, 0, 72, 0), ...gold }, { g: box(1, 26, 12, 37.5, 30, 0), color: '#ffd27a', glow: true }, { g: box(1, 26, 12, -37.5, 30, 0), color: '#ffd27a', glow: true });
    const roof = new THREE.CylinderGeometry(0.01, 40, 24, 3, 1), rr = new THREE.BufferGeometry(), v = [[-54, 0, -36], [54, 0, -36], [54, 0, 36], [-54, 0, 36], [-54, 24, 0], [54, 24, 0]], f = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [0, 3, 4], [2, 1, 5]]; roof.dispose(); rr.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap(i => v[i]), 3)); rr.computeVertexNormals(); rr.translate(0, 73, 0); parts.push({ g: rr, color: '#9a6f2c', grad: '#f6dc92' });
    const M = (x, y, z, s, r) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r), new THREE.Vector3(s, s, s)), geo = mergeColored(parts);
    this.add(G, geo, mat, [[0.0, 860, 470, 2.4], [0.75, 760, 420, 1.0], [1.5, 1050, 500, 1.6], [2.2, 800, 430, 1.2], [3.0, 1100, 480, 1.9], [3.8, 760, 440, 1.0], [4.6, 980, 520, 1.5], [5.5, 800, 410, 1.1]].slice(0, hi ? 8 : 6).map(([a, d, y, s]) => M(Math.sin(a) * d, y, -Math.cos(a) * d, s, -a + (a % 1) * 0.5)));
    // lilac spires that drip like wax
    const sp = new THREE.CylinderGeometry(5, 46, 620, 14, 14), Q = sp.attributes.position; for (let i = 0; i < Q.count; i++) { const x = Q.getX(i), y = Q.getY(i), z = Q.getZ(i), a = Math.atan2(z, x), n = 0.62 + vnoise(a * 2.6 + 9, y * 0.018) * 0.55 + (Math.sin(y * 0.055) > 0.55 ? 0.35 : 0); Q.setX(i, x * n); Q.setZ(i, z * n); } const pf = sp.toNonIndexed(); pf.computeVertexNormals(); pf.translate(0, 310, 0);
    const list = []; for (let k = 0; k < (hi ? 13 : 8); k++) { const a = k / (hi ? 13 : 8) * 6.283 + 0.25, d = 1050 + R() * 700; for (let q = 0; q < 4; q++) { const s = q ? 0.4 + R() * 0.4 : 1.1 + R() * 0.4, x = Math.sin(a) * d + (q ? (R() - 0.5) * 210 : 0), z = -Math.cos(a) * d + (q ? (R() - 0.5) * 210 : 0); list.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 60, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6), new THREE.Vector3(s, s * (1.05 + R() * 0.3), s))); } }
    this.add(G, mergeColored([{ g: pf, color: '#8f8fd6', grad: '#fbe3f4' }]), mat, list);
    // stairs: slabs along a rising, winding path, with rails and long drips below
    const step = [{ g: box(58, 3.4, 15, 0, 0, 0), color: '#b9a3c9', grad: '#fff2f6' }, { g: box(62, 1.4, 16, 0, 2.2, 0), color: '#e8d3e4', grad: '#ffffff' }]; for (const x of [-28, 28]) { step.push({ g: box(1.7, 13, 1.7, x, 9, 0), color: '#c7aecb', grad: '#fff5fa' }, { g: box(2.6, 1.7, 16.5, x, 16, 0), color: '#e2c691', grad: '#fff0cf' }); } for (let i = 0; i < 6; i++) { const L = 14 + R() * 40, g = new THREE.ConeGeometry(1.5, L, 5); g.rotateX(Math.PI); g.translate(-25 + i * 10 + R() * 4, -1.7 - L / 2, (R() - 0.5) * 9); step.push({ g, color: '#a690c4', grad: '#eed6ea' }); }
    const steps = [], way = (cx, cz, r, y0, y1, a0, turns, n) => { for (let i = 0; i < n; i++) { const t = i / n, a = a0 + t * turns * 6.283, rr = r * (1 - t * 0.35), x = cx + Math.cos(a) * rr, z = cz + Math.sin(a) * rr; steps.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y0 + (y1 - y0) * t, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a), new THREE.Vector3(1, 1, 1))); } };
    way(-560, -640, 170, 345, 800, 0.4, 1.25, hi ? 92 : 60); way(640, -520, 190, 340, 860, 2.6, -1.3, hi ? 98 : 62); way(60, 880, 210, 345, 760, 1.2, 1.1, hi ? 90 : 56); this.add(G, mergeColored(step), mat, steps);
    // straight flight towards the gate
    const run = []; for (let i = 0; i < 60; i++) run.push(new THREE.Matrix4().compose(new THREE.Vector3(Math.sin(i * 0.11) * 60, 350 + i * 8, -760 - i * 15), new THREE.Quaternion(), new THREE.Vector3(2.4, 1.5, 1.2))); this.add(G, mergeColored(step), mat, run);
    // the gate: a disc of light with rays, far behind the stairs
    const gate = new THREE.Mesh(new THREE.PlaneGeometry(2600, 2600), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { ...shared }, vertexShader: `varying vec2 vP; void main(){ vP = position.xy / 1300.; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`, fragmentShader: `uniform sampler2D uNoise; uniform float uTime, uSwirl; varying vec2 vP; void main(){ float r = length(vP), a = atan(vP.y, vP.x) * .1592; float ray = textureLod(uNoise, vec2(a * 3., .2 + uTime * .004), 0.).g, sw = textureLod(uNoise, vec2(a * 2. + r * 1.6 - uTime * .015, r * 1.4), 0.).g; float core = smoothstep(.34, .10, r), glow = pow(max(0., 1. - r), 2.4); vec3 c = mix(vec3(1.,.97,.93), vec3(1.,.84,.50), uSwirl); float al = core * .95 + glow * (.42 + .75 * smoothstep(.48,.68,ray)) + smoothstep(.55,.64, sw) * smoothstep(.62,.2,r) * uSwirl * .5; gl_FragColor = vec4(c, min(1., al)); }` }));
    gate.position.set(0, 900, -2100); gate.renderOrder = 7; G.add(gate);
    G.visible = false; this.scene.add(G); return G;
  }

  // ---- the rift ----
  buildRift() {
    this.rift = new THREE.Mesh(new THREE.CircleGeometry(1, 48), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...shared, uA: { value: new THREE.Color() }, uB: { value: new THREE.Color() } }, vertexShader: `varying vec2 vP; void main(){ vP = position.xy; gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform sampler2D uNoise; uniform float uTime; uniform vec3 uA, uB; varying vec2 vP; void main(){ float r = length(vP), a = atan(vP.y, vP.x) * .1592 * 2.; float n = textureLod(uNoise, vec2(a + r * .7 - uTime * .22, r * .8 - uTime * .35), 0.).g, e = 1. - r + (n - .5) * .34; if (e < .05) discard; vec3 c = mix(uA, uB, smoothstep(.45,.62, n + (1. - r) * .35)); c = mix(vec3(1.,.97,.86), c, smoothstep(.05,.16,e)); gl_FragColor = vec4(c, .97); }` }));
    this.rift.visible = false; this.rift.renderOrder = 15; this.scene.add(this.rift);
  }
  openRift(pos, yaw, to) { const T = THEMES[to].rift; this.rift.material.uniforms.uA.value.set(T[0]); this.rift.material.uniforms.uB.value.set(T[1]); this.rift.position.copy(pos); this.rift.rotation.set(0, yaw, 0); this.rift.scale.setScalar(0.1); this.rift.visible = true; }
  closeRift() { this.rift.visible = false; }

  update(dt, cam) {
    if (this.fade) { this.paint(this.fade.T, Math.min(1, dt / Math.max(dt, this.fade.left))); if ((this.fade.left -= dt) <= 0) this.fade = null; }
    if (this.rift.visible) { const s = this.rift.scale.x; this.rift.scale.setScalar(s + (46 - s) * (1 - Math.exp(-2.4 * dt))); } const F = shared.uSkyFlash; F.value *= Math.exp(-5 * dt);
    if ((this.name === 'inferno' || this.storm) && (this.boltT -= dt) < 0) { this.boltT = 1.6 + Math.random() * 3.4; const a = Math.random() * 6.283, d = 900 + Math.random() * 700; this.v.set(cam.x + Math.sin(a) * d, 950, cam.z - Math.cos(a) * d); this.v2.set(this.v.x + (Math.random() - 0.5) * 160, 330, this.v.z); this.fx.foe.bolt(this.v, this.v2, 0.2, 0.45, 5); this.flash(0.28); }
  }
}
