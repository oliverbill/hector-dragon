// Effects: painted fire, smoke, sparks, wing-tip trails, wind streaks and the lens flare.
import * as THREE from 'three';
import { shared, SUN, GLSL_COMMON } from './gfx.js';

const V = () => new THREE.Vector3();
export const FX = { FIRE: 0, DARK: 1, SMOKE: 2, SPARK: 3, RING: 4, MIST: 5, COLD: 6 };

// ---- lightning: jagged ribbons facing the camera, redrawn every frame from a list ----
export class Bolts {
  constructor(scene, palette) {
    this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches; const M = this.bm = 900, g = new THREE.BufferGeometry(); this.bp = new Float32Array(M * 12); this.bu = new Float32Array(M * 8); this.list = []; const idx = [];
    for (let i = 0; i < M; i++) { const a = i * 4; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
    g.setAttribute('position', new THREE.BufferAttribute(this.bp, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aU', new THREE.BufferAttribute(this.bu, 2).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
    this.boltMesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uF: palette },
      vertexShader: `attribute vec2 aU; varying vec2 vU; void main(){ vU = aU; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec3 uF[4]; varying vec2 vU; void main(){ float d = abs(vU.x); vec3 c = d < .30 ? uF[3] : d < .58 ? uF[2] : d < .82 ? uF[1] : uF[0]; gl_FragColor = vec4(c, vU.y * (d < .82 ? 1. : .85)); }` }));
    this.boltMesh.frustumCulled = false; this.boltMesh.renderOrder = 21; scene.add(this.boltMesh); this.bv = Array.from({ length: 8 }, V);
  }
  // life in seconds; the shape re-rolls about 18 times a second, or stays still with reduced motion
  // a, b: ends. forks: side branches.
  bolt(a, b, width = 0.5, life = 0.09, forks = 3) { if (this.list.length < 48) this.list.push({ a: a.clone(), b: b.clone(), w: width, life, t: 0, forks, seed: Math.random() * 1e6 | 0 }); }
  draw(dt, cam) {
    let n = 0; const [d, s, u, p, q, r, k, e] = this.bv, P = this.bp, U = this.bu, tick = this.calm ? 0 : Math.floor(shared.uTime.value * 18);
    const seg = (x, y, a0, a1, al) => { if (n >= this.bm) return; const far = Math.max(1, x.distanceTo(cam.position) * 0.022), w0 = a0 * far, w1 = a1 * far; k.subVectors(y, x); e.subVectors(cam.position, x); k.cross(e).normalize(); const i = n * 12, j = n * 8; P.set([x.x + k.x * w0, x.y + k.y * w0, x.z + k.z * w0, x.x - k.x * w0, x.y - k.y * w0, x.z - k.z * w0, y.x + k.x * w1, y.y + k.y * w1, y.z + k.z * w1, y.x - k.x * w1, y.y - k.y * w1, y.z - k.z * w1], i); U.set([1, al, -1, al, 1, al, -1, al], j); n++; };
    for (const o of this.list) {
      const al = Math.min(1, (1 - o.t / o.life) * 3); let h = (o.seed + tick * 7919) >>> 0; const R = () => { h = (Math.imul(h, 1664525) + 1013904223) >>> 0; return h / 4294967296 - 0.5; };
      d.subVectors(o.b, o.a); const L = d.length() || 1, N = Math.max(4, Math.min(22, Math.round(L / 4))); d.multiplyScalar(1 / L); s.set(d.z, 0.01, -d.x).normalize(); u.crossVectors(d, s); p.copy(o.a);
      for (let i = 1; i <= N; i++) {
        const t = i / N, amp = (L * (L > 300 ? 0.13 : 0.055) + 1.2) * (i % 2 ? 1.6 : 0.8) * Math.sin(Math.PI * Math.min(t, 0.94)); q.copy(o.a).addScaledVector(d, L * t); if (i < N) q.addScaledVector(s, R() * amp).addScaledVector(u, R() * amp);
        seg(p, q, o.w, o.w, al);
        if (i < N && i % Math.max(1, Math.floor(N / (o.forks + 1))) === 0 && o.forks) { r.copy(q).addScaledVector(d, L * 0.10).addScaledVector(s, R() * L * 0.3).addScaledVector(u, R() * L * 0.3); seg(q, r, o.w * 0.6, 0.02, al); }
        p.copy(q);
      }
      o.t += dt;
    }
    this.list = this.list.filter(o => o.t < o.life); this.boltMesh.visible = n > 0; const g = this.boltMesh.geometry; g.setDrawRange(0, n * 6); if (n) { g.attributes.position.needsUpdate = true; g.attributes.aU.needsUpdate = true; }
  }
}

export class Effects {
  constructor(scene, max) {
    this.max = max; this.p = []; this.free = []; this.now = [];
    for (let i = 0; i < max; i++) this.free.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, t: 0, life: 1, s0: 1, s1: 1, kind: 0, seed: 0, drag: 0 });
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position);
    this.a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); this.b = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('aA', this.a); g.setAttribute('aB', this.b); g.instanceCount = 0; this.g = g;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...shared, uMist: this.mist = { value: new THREE.Color('#f7f7ed') }, uF: this.fire = { value: [0, 1, 2, 3].map(() => new THREE.Color()) } }, transparent: true, depthWrite: false,
      vertexShader: /* glsl */`attribute vec4 aA; attribute vec3 aB; varying vec2 vP; varying vec3 vB, vW;
        void main(){ vec4 mv = viewMatrix * vec4(aA.xyz, 1.); float a = aB.z * 6.283; mat2 r = mat2(cos(a), sin(a), -sin(a), cos(a));
          mv.xy += (int(aB.y + .5) == 4 ? position.xy : r * position.xy) * aA.w; vP = position.xy; vB = aB; vW = aA.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: GLSL_COMMON + /* glsl */`uniform vec3 uF[4], uMist; varying vec2 vP; varying vec3 vB, vW;
        void main(){ float r = length(vP), t = vB.x; int k = int(vB.y + .5); if (r > 1.) discard;
          float n = texture2D(uNoise, vP * .22 + vec2(vB.z * 7.3, vB.z * 3.1 - uTime * .5)).g; vec4 o;
          if (k == 0 || k == 1 || k == 6) { float h = (1. - r) * 1.25 + (n - .5) * 1.3 - t * t * 1.05; if (h < .06) discard;
            vec3 c0 = k == 0 ? uF[0] : k == 6 ? vec3(.03,.16,.32) : vec3(.24,.10,.38), c1 = k == 0 ? uF[1] : k == 6 ? vec3(.05,.52,.72) : vec3(.50,.20,.66), c2 = k == 0 ? uF[2] : k == 6 ? vec3(.32,.92,1.) : vec3(.86,.38,.74), c3 = k == 0 ? uF[3] : k == 6 ? vec3(.93,1.,1.) : vec3(1.,.84,.93);
            float e = h - t * .35; vec3 c = mix(c0, c1, step(.18, e)); c = mix(c, c2, step(.42, e)); c = mix(c, c3, step(.72, e)); o = vec4(c, .96); }
          else if (k == 2) { float h = (1. - r) * 1.2 + (n - .5) * 1.2 - t * 1.05; if (h < .05) discard; o = vec4(mix(vec3(.30,.27,.34), vec3(.55,.52,.58), step(.35, h + vP.y * .3)), .80 * (1. - t)); }
          else if (k == 3) { float h = 1. - r; o = vec4(mix(uF[1], uF[3], step(.5, h)), step(.15, h) * step(t, .96)); }
          else if (k == 4) { float w = .05 * (1. - t); float h = abs(r - .9); if (h > w) discard; o = vec4(uF[2], .6 * (1. - t)); }
          else { float h = (1. - r) * 1.3 + (n - .5) * 1.1 - .2; if (h < .02) discard; o = vec4(uMist * (.8 + .3 * n), .6 * sin(t * 3.14)); }
          gl_FragColor = vec4(haze(o.rgb, vW), o.a); }`,
    }));
    m.frustumCulled = false; m.renderOrder = 20; scene.add(m);
    this.buildTrails(scene); this.buildWind(scene); this.buildFlare(scene); this.bolts = new Bolts(scene, this.fire); this.foe = new Bolts(scene, { value: ['#14306e', '#4f8bff', '#cfe6ff', '#ffffff'].map(c => new THREE.Color(c)) }); this.buildEmbers(scene);
  }
  setFire(c) { this.fire.value.forEach((u, i) => u.copy(c[i])); }

  add(kind, pos, vel, life, s0, s1, drag = 0) {
    const o = this.free.pop() || this.p.shift(); if (!o) return;
    o.x = pos.x; o.y = pos.y; o.z = pos.z; o.vx = vel.x; o.vy = vel.y; o.vz = vel.z; o.t = 0; o.life = life; o.s0 = s0; o.s1 = s1; o.kind = kind; o.seed = Math.random(); o.drag = drag; this.p.push(o);
  }
  // One-frame sprite, for things like the core of a fireball.
  flash(kind, pos, size, t = 0.1) { this.now.push(pos.x, pos.y, pos.z, size, t, kind, (shared.uTime.value * 1.3) % 1); }

  burst(pos, vel, power = 1, kind = FX.FIRE) {
    const v = new THREE.Vector3(), R = () => (Math.random() * 2 - 1);
    this.add(FX.RING, pos, vel, 0.45, 2 * power, 15 * power);
    for (let i = 0; i < 16 * power; i++) this.add(kind, pos, v.set(R(), R(), R()).multiplyScalar(17 * power).add(vel), 0.45 + Math.random() * 0.4, 2.2 * power, 5 * power, 2.2);
    for (let i = 0; i < 7 * power; i++) this.add(FX.SMOKE, pos, v.set(R(), R() + 0.5, R()).multiplyScalar(9 * power).add(vel), 0.9 + Math.random() * 0.7, 2.5 * power, 7 * power, 1.6);
    for (let i = 0; i < 14 * power; i++) this.add(FX.SPARK, pos, v.set(R(), R(), R()).multiplyScalar(38 * power).add(vel), 0.5 + Math.random() * 0.5, 0.42, 0.1, 1.2);
  }

  // Level-up: a ring and a shower of sparks in the new colour, with nothing that hides the dragon.
  surge(pos, vel) { const v = new THREE.Vector3(), R = () => Math.random() * 2 - 1; this.add(FX.RING, pos, vel, 0.6, 3, 19); for (let i = 0; i < 40; i++) this.add(FX.SPARK, pos, v.set(R(), R(), R()).normalize().multiplyScalar(18 + Math.random() * 16).add(vel), 0.6 + Math.random() * 0.4, 0.4, 0.1, 1); }

  buildTrails(scene) {
    const N = this.N = 26; this.tr = [0, 1].map(() => {
      const g = new THREE.BufferGeometry(), pos = new Float32Array(N * 6), al = new Float32Array(N * 2), idx = [];
      for (let i = 0; i < N; i++) { al[i * 2] = al[i * 2 + 1] = 1 - i / (N - 1); if (i < N - 1) { const a = i * 2; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } }
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aL', new THREE.BufferAttribute(al, 1)); g.setIndex(idx);
      const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uA: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: `attribute float aL; varying float vL; void main(){ vL = aL; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`, fragmentShader: `uniform float uA; varying float vL; void main(){ gl_FragColor = vec4(1., .98, .92, vL * uA); }` }));
      m.frustumCulled = false; m.renderOrder = 19; scene.add(m); return { m, pts: [], pos };
    });
  }
  trails(dt, tips, strength) {
    this.tr.forEach((t, k) => {
      const u = t.m.material.uniforms.uA; u.value += (strength * 0.55 - u.value) * (1 - Math.exp(-6 * dt)); t.m.visible = u.value > 0.01;
      const o = t.pts.length >= this.N ? t.pts.pop() : new THREE.Vector3(); o.copy(tips[k]); t.pts.unshift(o);
      for (let i = 0; i < this.N; i++) { const p = t.pts[Math.min(i, t.pts.length - 1)], w = 0.10 * (1 - i / this.N) + 0.015; t.pos.set([p.x, p.y + w, p.z, p.x, p.y - w, p.z], i * 6); }
      t.m.geometry.attributes.position.needsUpdate = true;
    });
  }

  buildWind(scene) {
    const n = this.wn = 46, g = new THREE.BufferGeometry(); this.wp = Array.from({ length: n }, () => new THREE.Vector3((Math.random() - 0.5) * 90, (Math.random() - 0.5) * 60, (Math.random() - 0.5) * 120)); this.wpos = new Float32Array(n * 6);
    g.setAttribute('position', new THREE.BufferAttribute(this.wpos, 3).setUsage(THREE.DynamicDrawUsage));
    this.wind = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false })); this.wind.frustumCulled = false; this.wind.renderOrder = 18; scene.add(this.wind);
  }
  windUpdate(dt, cam, vel, amount) {
    const m = this.wind.material; m.opacity += (amount * 0.5 - m.opacity) * (1 - Math.exp(-5 * dt)); this.wind.visible = m.opacity > 0.02; if (!this.wind.visible) return;
    const L = 0.055, w = (v, s) => ((v % s) + s * 1.5) % s - s / 2;
    this.wp.forEach((p, i) => { p.x = w(p.x - vel.x * dt, 90); p.y = w(p.y - vel.y * dt, 60); p.z = w(p.z - vel.z * dt, 120); this.wpos.set([cam.x + p.x, cam.y + p.y, cam.z + p.z, cam.x + p.x + vel.x * L, cam.y + p.y + vel.y * L, cam.z + p.z + vel.z * L], i * 6); });
    this.wind.geometry.attributes.position.needsUpdate = true;
  }

  // Embers, or golden motes, drifting round the camera in the other realms.
  buildEmbers(scene) {
    const n = 170, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), k = new Float32Array(n); for (let i = 0; i < n; i++) { p.set([Math.random() * 160, Math.random() * 90, Math.random() * 160], i * 3); k[i] = Math.random(); } g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aK', new THREE.BufferAttribute(k, 1));
    this.embers = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uTime: shared.uTime, uCam: { value: new THREE.Vector3() }, uC: { value: new THREE.Color('#ffb13d') }, uPx: { value: 1 } }, vertexShader: `attribute float aK; uniform vec3 uCam; uniform float uTime, uPx; varying float vK; void main(){ vec3 s = vec3(160., 90., 160.); vec3 p = position + vec3(sin(uTime * .7 + aK * 40.) * 6., uTime * (5. + aK * 9.), cos(uTime * .5 + aK * 30.) * 6.); p = mod(p - uCam, s) - s * .5; vK = aK; vec4 mv = viewMatrix * vec4(p + uCam, 1.); gl_Position = projectionMatrix * mv; gl_PointSize = uPx * (110. + 170. * aK) / max(6., -mv.z); }`,
      fragmentShader: `uniform vec3 uC; uniform float uTime; varying float vK; void main(){ if (length(gl_PointCoord - .5) > .5) discard; gl_FragColor = vec4(mix(uC, vec3(1.,.95,.75), step(length(gl_PointCoord - .5), .25)), .65 + .35 * sin(uTime * 7. + vK * 60.)); }` })); this.embers.frustumCulled = false; this.embers.visible = false; this.embers.renderOrder = 18; scene.add(this.embers);
  }
  emberUpdate(dt, cam) { if (this.embers.visible) this.embers.material.uniforms.uCam.value.copy(cam); }

  buildFlare(scene) {
    const g = new THREE.InstancedBufferGeometry(), q = new THREE.PlaneGeometry(2, 2); g.index = q.index; g.setAttribute('position', q.attributes.position);
    g.setAttribute('aF', new THREE.InstancedBufferAttribute(new Float32Array([0.62, 0.20, 0, 0.36, 0.13, 1, 0.24, 0.045, 2, -0.35, 0.09, 1]), 3)); g.instanceCount = 4;
    this.flare = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: { uS: { value: new THREE.Vector3() }, uAsp: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: `attribute vec3 aF; uniform vec3 uS; uniform float uAsp; varying vec2 vP; varying float vK; void main(){ vP = position.xy; vK = aF.z; gl_Position = vec4(uS.xy * aF.x + position.xy * vec2(aF.y / uAsp, aF.y), 0., 1.); }`,
      fragmentShader: `uniform vec3 uS; varying vec2 vP; varying float vK; void main(){ float r = length(vP); if (r > 1.) discard; vec3 c = vK < .5 ? vec3(.45,.75,.65) : vK < 1.5 ? vec3(.75,.50,.72) : vec3(.55,.95,.60); gl_FragColor = vec4(c, (.10 + .12 * smoothstep(.80,.97,r)) * uS.z * smoothstep(1.,.97,r)); }` }));
    this.flare.frustumCulled = false; this.flare.renderOrder = 30; scene.add(this.flare); this.v = new THREE.Vector3();
  }

  update(dt, cam) {
    this.bolts.draw(dt, cam); this.foe.draw(dt, cam); this.emberUpdate(dt, cam.position); let n = 0; const A = this.a.array, B = this.b.array, live = [];
    for (const o of this.p) {
      o.t += dt / o.life; if (o.t >= 1) { this.free.push(o); continue; }
      if (o.drag) { const k = Math.exp(-o.drag * dt); o.vx *= k; o.vy *= k; o.vz *= k; }
      if (o.kind === FX.SMOKE) o.vy += 5 * dt; if (o.kind === FX.SPARK) o.vy -= 16 * dt;
      o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; live.push(o);
      A.set([o.x, o.y, o.z, o.s0 + (o.s1 - o.s0) * Math.sqrt(o.t)], n * 4); B.set([o.t, o.kind, o.seed], n * 3); n++;
    }
    this.p = live; const f = this.now;
    for (let i = 0; i < f.length && n < this.max; i += 7, n++) { A.set([f[i], f[i + 1], f[i + 2], f[i + 3]], n * 4); B.set([f[i + 4], f[i + 5], f[i + 6]], n * 3); }
    f.length = 0; this.g.instanceCount = n; this.a.needsUpdate = this.b.needsUpdate = true;
    const s = this.v.copy(cam.position).addScaledVector(SUN, 1000).project(cam), u = this.flare.material.uniforms, off = Math.max(Math.abs(s.x), Math.abs(s.y));
    const vis = s.z < 1 ? Math.max(0, 1 - Math.max(0, off - 0.7) / 0.7) : 0; u.uS.value.set(s.x, s.y, vis); u.uAsp.value = cam.aspect; this.flare.visible = vis > 0.01;
  }
}
