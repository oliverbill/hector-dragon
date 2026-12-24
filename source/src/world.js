// World: terrain, river, fields, forests, village, sky, clouds, sea.
import * as THREE from 'three';
import { PAL, SUN, shared, clamp, lerp, smooth, rng, vnoise, fbm, GLSL_COMMON, GLSL_NOISE, propMaterial, mergeColored } from './gfx.js';

export const SIZE = 3600, HALF = SIZE / 2;
export const CLOUD_Y = 350;
export const BOUND = 1120; // the player is turned back beyond this radius

export const riverX = z => 150 * Math.sin(z * 0.0034 + 0.6) + 60 * Math.sin(z * 0.0083 + 1.9);
const riverSlope = z => 150 * 0.0034 * Math.cos(z * 0.0034 + 0.6) + 60 * 0.0083 * Math.cos(z * 0.0083 + 1.9);
const riverDist = (x, z) => Math.abs(x - riverX(z)) / Math.hypot(1, riverSlope(z));
const GLSL_RIVER = /* glsl */`
  float riverX(float z){ return 150.*sin(z*.0034+.6) + 60.*sin(z*.0083+1.9); }
  float riverSlope(float z){ return .51*cos(z*.0034+.6) + .498*cos(z*.0083+1.9); }
  float riverSigned(vec2 p){ float s = riverSlope(p.y); return (p.x - riverX(p.y)) / sqrt(1. + s*s); }
  float riverHalf(float z){ return 21. + 7.*sin(z*.011) + 26.*smoothstep(-900., -1400., z); }`;

export const VILLAGE = { x: riverX(-260) + 185, z: -260, r: 125 };
const HAMLET = { x: riverX(420) - 230, z: 420, r: 60 };

function heightRaw(x, z) {
  const d = riverDist(x, z);
  const wob = (fbm(x * 0.0026, z * 0.0026, 3) - 0.5) * 260;
  const wall = Math.max(smooth(300, 780, d + wob), smooth(950, 1500, z + wob * 0.5));
  const ridge = 1 - Math.abs(fbm(x * 0.0031 + 40, z * 0.0031 + 11, 4) * 2 - 1);
  let h = 6 + fbm(x * 0.006, z * 0.006, 3) * 9 + wall * (30 + 230 * ridge * ridge);
  const near = smooth(95, 30, d);
  h = lerp(h, 2.2, near * (1 - wall * 0.4));
  // coast to the north (-z), and falling edges so the land ends in sea, hidden by haze
  const coast = smooth(-1080, -1420, z + (vnoise(x * 0.004, 3) - 0.5) * 240);
  h = lerp(h, -16, coast);
  const edge = smooth(HALF * 0.9, HALF * 0.995, Math.max(Math.abs(x), z));
  h = lerp(h, -16, edge);
  for (const v of [VILLAGE, HAMLET]) h = lerp(h, 9, smooth(v.r * 1.5, v.r, Math.hypot(x - v.x, z - v.z)) * smooth(26, 60, d));
  return h;
}
const forestAt = (x, z, h) => {
  const f = fbm(x * 0.0046 + 90, z * 0.0046 + 31, 4) + smooth(14, 50, h) * 0.16 - smooth(170, 230, h) * 0.6;
  return smooth(0.53, 0.58, f) * smooth(38, 60, riverDist(x, z)) * (h > 3 ? 1 : 0)
    * smooth(VILLAGE.r * 0.9, VILLAGE.r * 1.25, Math.hypot(x - VILLAGE.x, z - VILLAGE.z))
    * smooth(HAMLET.r * 0.9, HAMLET.r * 1.4, Math.hypot(x - HAMLET.x, z - HAMLET.z));
};

export class World {
  constructor(renderer, scene, q) {
    this.scene = scene; this.land = new THREE.Group(); scene.add(this.land); this.solid = true; this.q = q; this.renderer = renderer;
    this.buildTerrain(); this.buildForest(); this.buildVillages(); this.buildSea(); this.buildSky(); this.buildClouds();
  }

  // Height of the drawn mesh, so nothing floats or sinks.
  ground(x, z) {
    if (!this.solid) return 0; // the other realms have only clouds below
    const n = this.n, s = SIZE / (n - 1);
    const gx = clamp((x + HALF) / s, 0, n - 1.001), gz = clamp((z + HALF) / s, 0, n - 1.001);
    const i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, H = this.heights;
    const a = H[j * n + i], b = H[j * n + i + 1], c = H[(j + 1) * n + i], d = H[(j + 1) * n + i + 1];
    return Math.max(0, u + v < 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v));
  }

  buildTerrain() {
    const n = this.n = this.q.terrain, s = SIZE / (n - 1);
    const H = this.heights = new Float32Array(n * n), pos = new Float32Array(n * n * 3);
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) {
      const x = i * s - HALF, z = j * s - HALF;
      H[k] = heightRaw(x, z); pos[k * 3] = x; pos[k * 3 + 1] = H[k]; pos[k * 3 + 2] = z;
    }
    // Split into tiles so off-screen land is culled.
    const T = 4, step = (n - 1) / T, full = new THREE.BufferGeometry();
    full.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const idxAll = [], tiles = [];
    for (let tj = 0; tj < T; tj++) for (let ti = 0; ti < T; ti++) {
      const idx = [];
      for (let j = tj * step; j < (tj + 1) * step; j++) for (let i = ti * step; i < (ti + 1) * step; i++) {
        const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1);
      }
      tiles.push(idx); for (const v of idx) idxAll.push(v);
    }
    full.setIndex(idxAll); full.computeVertexNormals();
    const mat = new THREE.ShaderMaterial({
      uniforms: { ...shared, uMap: { value: this.bakeGround() } },
      vertexShader: /* glsl */`varying vec3 vW, vN; void main(){ vW = position; vN = normal; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: GLSL_COMMON + GLSL_RIVER + /* glsl */`
        uniform sampler2D uMap; varying vec3 vW, vN;
        void main(){
          vec3 c = texture2D(uMap, vW.xz / ${SIZE.toFixed(1)} + .5).rgb;
          vec4 br = texture2D(uNoise, vW.xz * .021);
          c *= .93 + .14 * br.g;
          float near_ = 1. - smoothstep(120., 420., distance(vW, cameraPosition)); // brush strokes up close
          if (near_ > 0.) { float g1 = texture2D(uNoise, vW.xz * vec2(.085,.05)).g, g2 = texture2D(uNoise, vW.xz * vec2(.19,.31) + .4).r;
            c *= 1. + near_ * (.16 * smoothstep(.54,.58,g1) - .13 * smoothstep(.45,.41,g1) + .12 * smoothstep(.57,.61,g2) - .10 * smoothstep(.42,.38,g2)); }
          float cl = texture2D(uNoise, vW.xz * .00042 + uTime * .0009).r;
          float shadow = smoothstep(.60, .66, cl);
          c = toon(c, dot(normalize(vN), uSun) - .12, br.r);
          c *= mix(vec3(1.), vec3(.70,.74,.86), shadow);
          // river, painted straight onto the valley floor
          float s = riverSigned(vW.xz), hw = riverHalf(vW.z), e = hw - abs(s) + (br.r - .5) * 7.;
          float aa = fwidth(s) + .25, w = smoothstep(-aa, aa, e) * smoothstep(9., 5., vW.y);
          if (w > 0.) {
            vec2 f = vec2(s * .035, vW.z * .006);
            float a = texture2D(uNoise, f + vec2(0., uTime * .018)).g, b = texture2D(uNoise, f * 1.9 + vec2(.3, uTime * .031)).g;
            vec3 wc = mix(vec3(.36,.68,.66), vec3(.20,.53,.65), smoothstep(1., 11., e));
            wc = mix(wc, vec3(.16,.44,.60), smoothstep(.55,.60, a) * smoothstep(4., 12., e));
            wc = mix(wc, vec3(.72,.91,.90), smoothstep(.63,.67, a*.5 + b*.5));
            wc = mix(wc, vec3(.90,.97,.93), smoothstep(2.4, 1., e) * .75);
            vec3 V = normalize(cameraPosition - vW); vec3 R = reflect(-uSun, vec3(0.,1.,0.));
            wc += vec3(1.,.93,.75) * pow(max(dot(R, V), 0.), 30.) * smoothstep(.50,.56, b) * .7;
            c = mix(c, wc * mix(vec3(1.), vec3(.82,.86,.94), shadow), w);
          }
          gl_FragColor = vec4(haze(c, vW), 1.);
        }`,
    });
    for (const idx of tiles) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', full.attributes.position); g.setAttribute('normal', full.attributes.normal);
      g.setIndex(idx);
      const box = new THREE.Box3(), v = new THREE.Vector3();
      for (const i of idx) box.expandByPoint(v.fromArray(pos, i * 3));
      g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; this.land.add(m);
    }
  }

  // Paint the whole valley once into a texture; at runtime it is a single lookup.
  bakeGround() {
    const M = 384, d = new Uint16Array(M * M * 4), hf = THREE.DataUtils.toHalfFloat;
    for (let j = 0, k = 0; j < M; j++) for (let i = 0; i < M; i++, k += 4) {
      const x = ((i + 0.5) / M - 0.5) * SIZE, z = ((j + 0.5) / M - 0.5) * SIZE, h = heightRaw(x, z);
      d[k] = hf(h); d[k + 1] = hf(forestAt(x, z, h));
      d[k + 2] = hf(smooth(VILLAGE.r * 1.15, VILLAGE.r * 0.6, Math.hypot(x - VILLAGE.x, z - VILLAGE.z)) + smooth(HAMLET.r * 1.1, HAMLET.r * 0.5, Math.hypot(x - HAMLET.x, z - HAMLET.z)));
      d[k + 3] = hf(1);
    }
    const mask = new THREE.DataTexture(d, M, M, THREE.RGBAFormat, THREE.HalfFloatType);
    mask.minFilter = mask.magFilter = THREE.LinearFilter; mask.needsUpdate = true;
    const rt = new THREE.WebGLRenderTarget(this.q.bake, this.q.bake, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, anisotropy: this.q.aniso });
    bake(this.renderer, rt, { uMask: { value: mask } }, GLSL_NOISE + GLSL_RIVER + /* glsl */`
      uniform sampler2D uMask; varying vec2 vUv;
      vec3 pick(float r){
        if (r < .20) return vec3(.545,.690,.345); if (r < .38) return vec3(.635,.735,.370);
        if (r < .52) return vec3(.455,.610,.325); if (r < .66) return vec3(.805,.670,.375);
        if (r < .78) return vec3(.850,.745,.450); if (r < .88) return vec3(.700,.545,.320); return vec3(.585,.705,.420);
      }
      void main(){
        vec2 p = (vUv - .5) * ${SIZE.toFixed(1)};
        vec4 m = texture2D(uMask, vUv); float h = m.r, e = 1. / 384.;
        float slope = length(vec2(texture2D(uMask, vUv + vec2(e,0.)).r - texture2D(uMask, vUv - vec2(e,0.)).r,
                                  texture2D(uMask, vUv + vec2(0.,e)).r - texture2D(uMask, vUv - vec2(0.,e)).r)) / 18.75;
        float b1 = fbm(p * .03), b2 = fbm(p * vec2(.16,.07) + 7.);
        vec3 grass = mix(vec3(.420,.590,.330), vec3(.590,.715,.385), smoothstep(.35,.65, b1 + (b2-.5)*.5));
        vec3 c = grass;
        // patchwork fields in a gently warped brick layout
        vec2 q = p + (vec2(fbm(p*.0042), fbm(p*.0042+50.)) - .5) * 190.;
        float a = .35 + .5 * floor(vn(p*.0016+3.)*3.); q = mat2(cos(a),-sin(a),sin(a),cos(a)) * q;
        vec2 cs = vec2(82., 50.); float row = floor(q.y / cs.y); q.x += h21(vec2(row, 3.)) * 60.;
        vec2 id = vec2(floor(q.x / cs.x), row), f = fract(vec2(q.x, q.y) / cs); float r = h21(id + 11.);
        if (h21(id + 71.) > .55) { f.x = fract(f.x * 2.); id.x += .5; r = h21(id * 2. + 5.); }
        vec3 fc = pick(r);
        float st = h21(id + 31.) > .5 ? f.x * 13. : f.y * 9.;
        fc *= .95 + .10 * smoothstep(.35,.65, abs(fract(st) - .5) * 2.) + (b2 - .5) * .22;
        float edge = min(min(f.x, 1.-f.x) * cs.x * .7, min(f.y, 1.-f.y) * cs.y);
        float hedge = h21(id + 5.);
        fc = mix(hedge > .55 ? vec3(.330,.480,.275) : vec3(.835,.785,.575), fc, smoothstep(1.4, 2.6, edge + (b2-.5)*2.));
        float flat_ = smoothstep(.17, .07, slope) * smoothstep(70., 40., h) * smoothstep(3.,5.,h);
        c = mix(c, fc, flat_ * smoothstep(.38,.44, fbm(p*.0035+20.) + .12));
        c = mix(c, mix(vec3(.225,.370,.235), vec3(.330,.490,.270), smoothstep(.4,.6,b1)), smoothstep(.4,.6, m.g + (b2-.5)*.4));
        // hills: olive, then stone
        c = mix(c, mix(vec3(.400,.545,.340), vec3(.300,.450,.310), smoothstep(.45,.55,b1)), smoothstep(45., 100., h) * (1. - m.g*.7));
        c = mix(c, mix(vec3(.560,.570,.530), vec3(.440,.480,.500), smoothstep(.45,.52,b2)), smoothstep(.80, 1.05, slope + (b1-.5)*.5));
        c = mix(c, vec3(.760,.700,.500) * (.92 + .16*b2), smoothstep(.45,.75, m.b + (b1-.5)*.7) * .75);
        // riverbanks and the road that follows them
        float s = riverSigned(p), hw = riverHalf(p.y), bank = abs(s) - hw;
        c = mix(c, vec3(.830,.765,.560) * (.94+.12*b2), smoothstep(8., 3., bank + (b1-.5)*14.) * smoothstep(12.,7.,h));
        c = mix(c, vec3(.850,.790,.600), smoothstep(3.2, 2.2, abs(s - 84. - 10.*sin(p.y*.012))) * smoothstep(30.,20.,h));
        c = mix(c, vec3(.880,.810,.610), smoothstep(4.2, 2.2, h));
        c *= .95 + .10 * vn(p * vec2(.9,.35));
        gl_FragColor = vec4(c, 1.);
      }`);
    mask.dispose();
    return rt.texture;
  }

  buildForest() {
    const R = rng(7), ico = (r, d = 0) => { const g = new THREE.IcosahedronGeometry(r, d), p = g.attributes.position; g.setAttribute('normal', p.clone()); g.normalizeNormals(); return g; };
    const T = (x, y, z, sx = 1, sy = 1, sz = 1) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion(), new THREE.Vector3(sx, sy, sz));
    const round = mergeColored([
      { g: ico(3.6, 1), m: T(0, 4.4, 0, 1, 0.95, 1), color: '#2f5a36', grad: '#6f9a48' },
      { g: ico(2.5), m: T(2.2, 3.3, 1.0), color: '#2b5233', grad: '#5f8c43' },
      { g: ico(2.3), m: T(-2.0, 3.0, -1.1), color: '#2b5233', grad: '#648f45' },
    ]);
    const cone = (r, h, y) => { const g = new THREE.ConeGeometry(r, h, 7, 1); g.translate(0, y, 0); return g; };
    const pine = mergeColored([
      { g: cone(3.0, 5.5, 3.2), color: '#23483a', grad: '#3f6d45' },
      { g: cone(2.2, 5.0, 6.4), color: '#2a5340', grad: '#4b7a49' },
      { g: cone(1.3, 4.0, 9.2), color: '#33604a', grad: '#5c8b50' },
    ]);
    const mat = propMaterial(), G = 5, bins = [Array.from({ length: G * G }, () => []), Array.from({ length: G * G }, () => [])];
    let placed = 0, tries = 0; const want = this.q.trees, lim = HALF * 0.72;
    while (placed < want && tries++ < want * 30) {
      const x = (R() * 2 - 1) * lim, z = (R() * 2 - 1) * lim, h = heightRaw(x, z);
      if (h < 4 || h > 190) continue;
      const lone = R() < 0.05 && riverDist(x, z) > 36 && h < 60 && Math.hypot(x - VILLAGE.x, z - VILLAGE.z) > VILLAGE.r;
      if (!lone && forestAt(x, z, h) < 0.4 + R() * 0.4) continue;
      const kind = !lone && R() < smooth(25, 90, h) * 0.75 + 0.1 ? 1 : 0, s = (0.95 + R() * 0.85) * (kind ? 1.15 : 1);
      const m = new THREE.Matrix4().compose(new THREE.Vector3(x, this.ground(x, z) - 0.6, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), R() * 6.28), new THREE.Vector3(s, s * (0.85 + R() * 0.4), s));
      const b = Math.min(G - 1, Math.floor((x / lim + 1) / 2 * G)) + G * Math.min(G - 1, Math.floor((z / lim + 1) / 2 * G));
      bins[kind][b].push(m); placed++;
    }
    bins.forEach((set, k) => set.forEach(list => this.instances(k ? pine : round, mat, list)));
  }

  instances(geo, mat, list) {
    if (!list.length) return;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((m, i) => im.setMatrixAt(i, m));
    im.computeBoundingSphere(); im.matrixAutoUpdate = false; this.land.add(im);
    return im;
  }

  buildVillages() {
    const R = rng(21), box = (w, h, d, x, y, z) => { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; };
    const roof = (w, h, d, y) => { // gabled prism with eaves
      const a = w / 2, b = d / 2, v = [[-a, 0, -b], [a, 0, -b], [a, 0, b], [-a, 0, b], [-a, h, 0], [a, h, 0]];
      const f = [[3, 2, 5], [3, 5, 4], [1, 0, 4], [1, 4, 5], [0, 3, 4], [2, 1, 5], [0, 1, 2], [0, 2, 3]];
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(f.flat().flatMap(i => v[i]), 3));
      g.computeVertexNormals(); g.translate(0, y, 0); return g;
    };
    const house = mergeColored([
      { g: box(9, 6, 7, 0, 2.4, 0), color: '#cdbf9f', grad: '#f4ecd2' }, { g: roof(11, 4.4, 9.4, 5.2), color: '#c9552f', grad: '#ef8a4a' },
      { g: box(1.2, 3, 1.2, 2.6, 8.4, -1.4), color: '#a78d74' }, { g: box(1.5, 2.6, 0.3, -1.6, 1.4, 3.6), color: '#6d4632' },
      { g: box(1.3, 1.3, 0.3, 1.7, 3.1, 3.6), color: '#47708a' }, { g: box(0.3, 1.3, 1.3, 4.6, 3.1, 0), color: '#47708a' },
    ]);
    const tall = mergeColored([
      { g: box(8, 10, 8, 0, 4.4, 0), color: '#c8b896', grad: '#f6edd4' }, { g: roof(10, 5, 10.4, 9.2), color: '#b8452b', grad: '#e67a42' },
      { g: box(8.3, 0.5, 8.3, 0, 5, 0), color: '#8a5a3e' }, { g: box(1.3, 1.5, 0.3, -1.9, 6.9, 4.1), color: '#47708a' }, { g: box(1.3, 1.5, 0.3, 1.9, 6.9, 4.1), color: '#47708a' },
      { g: box(1.7, 2.8, 0.3, 0, 1.4, 4.1), color: '#6d4632' }, { g: box(0.3, 1.5, 1.3, 4.1, 6.9, 0), color: '#47708a' },
    ]);
    const lists = [[], []], spots = [];
    const put = (V, count, r0) => {
      for (let n = 0, t = 0; n < count && t < 4000; t++) {
        const a = R() * 6.28, r = r0 + Math.sqrt(R()) * (V.r - r0 - 8), x = V.x + Math.cos(a) * r, z = V.z + Math.sin(a) * r;
        if (riverDist(x, z) < 48 || spots.some(s => Math.hypot(s[0] - x, s[1] - z) < 15.5)) continue;
        spots.push([x, z]); n++;
        const s = 0.9 + R() * 0.35, face = Math.round((Math.atan2(V.x - x, V.z - z)) / (Math.PI / 4)) * Math.PI / 4 + (R() - 0.5) * 0.25;
        lists[R() < 0.28 ? 1 : 0].push(new THREE.Matrix4().compose(new THREE.Vector3(x, this.ground(x, z), z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), face), new THREE.Vector3(s, s, s)));
      }
    };
    put(VILLAGE, 46, 24); put(HAMLET, 11, 6);
    const mat = propMaterial({ side: THREE.DoubleSide });
    this.instances(house, mat, lists[0]); this.instances(tall, mat, lists[1]);
    // Watchtower: the landmark in the middle of the village.
    const parts = [{ g: box(17, 2, 17, 0, 1, 0), color: '#a59a86' }];
    for (let i = 0; i < 5; i++) {
      const w = 10.5 - i * 1.5, y = 2 + i * 7.4;
      parts.push({ g: box(w, 6, w, 0, y + 3, 0), color: '#8f3426', grad: '#c9523a' }, { g: box(w * 0.32, 2.4, w + 0.3, 0, y + 3, 0), color: '#f3d58e' });
      const g = new THREE.ConeGeometry(w * 1.02, 3, 4, 1); g.rotateY(Math.PI / 4); g.translate(0, y + 7, 0); parts.push({ g, color: '#6f2a26', grad: '#a83c2c' });
    }
    const sp = new THREE.ConeGeometry(0.6, 8, 6); sp.translate(0, 43, 0); parts.push({ g: sp, color: '#e2b65c' });
    // Stone bridge over the river by the village.
    const zb = VILLAGE.z + 18, xb = riverX(zb), ang = Math.atan(riverSlope(zb)), add = (g, color) => { g.rotateY(-ang * 0); g.translate(xb - VILLAGE.x, 0, zb - VILLAGE.z); parts.push({ g, color }); };
    const by = 2 - this.ground(VILLAGE.x, VILLAGE.z);
    for (let i = -4; i <= 4; i++) add(box(13, 1.6, 9, i * 12, by + 9 - i * i * 0.34, 0), '#cbb994');
    for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) add(box(13, 1.5, 0.9, i * 12, by + 10.4 - i * i * 0.34, s * 4.4), '#a8957a');
    for (const i of [-24, 0, 24]) add(box(5, 13, 9.5, i, by + 2, 0), '#9d8e78');
    const m = new THREE.Mesh(mergeColored(parts), mat); m.position.set(VILLAGE.x, this.ground(VILLAGE.x, VILLAGE.z), VILLAGE.z); this.land.add(m);
  }

  buildSea() {
    const g = new THREE.CircleGeometry(9000, 48); g.rotateX(-Math.PI / 2);
    this.land.add(new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...shared },
      vertexShader: `varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: GLSL_COMMON + /* glsl */`varying vec3 vW; void main(){
        float a = texture2D(uNoise, vW.xz * .0021 + vec2(uTime * .004, 0.)).r, b = texture2D(uNoise, vW.xz * vec2(.006,.013) + vec2(0., uTime * .012)).g;
        vec3 c = mix(vec3(.13,.40,.62), vec3(.18,.52,.68), smoothstep(.42,.56, a));
        c = mix(c, vec3(.36,.69,.76), smoothstep(.62,.66, b));
        vec3 V = normalize(cameraPosition - vW), R = reflect(-uSun, vec3(0.,1.,0.));
        c += vec3(1.,.95,.8) * pow(max(dot(R,V),0.), 22.) * smoothstep(.52,.58,b) * .8;
        gl_FragColor = vec4(haze(c, vW), 1.); }`,
    })));
  }

  buildSky() {
    const g = new THREE.SphereGeometry(8000, 32, 20);
    this.sky = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...shared },
      side: THREE.BackSide, depthWrite: false,
      vertexShader: `varying vec3 vD; void main(){ vD = position; vec4 p = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }`,
      fragmentShader: GLSL_COMMON + /* glsl */`uniform vec3 uSkyA, uSkyB, uSkyC, uWisp; uniform float uSunK, uSwirl; varying vec3 vD; void main(){
        vec3 d = normalize(vD); float y = max(d.y, 0.);
        vec2 q = d.xz / (d.y + .28);
        float br = texture2D(uNoise, q * vec2(.35,.9)).r;
        y += (br - .5) * .035;
        vec3 A = uSkyA, B = uSkyB, C = uSkyC;
        vec3 col = mix(C, B, smoothstep(.0, .26, y)); col = mix(col, A, smoothstep(.20, .62, y));
        float w = texture2D(uNoise, q * vec2(.16,.42) + uTime * .0006).r * .65 + texture2D(uNoise, q * vec2(.5,1.6)).g * .35;
        col = mix(col, uWisp, smoothstep(.60,.74, w) * .6 * smoothstep(.04,.2,d.y));
        float s = max(dot(d, uSun), 0.);
        vec3 t = normalize(cross(uSun, vec3(0.,1.,0.))), u = cross(t, uSun);
        float an = atan(dot(d,u), dot(d,t));
        float ray = texture2D(uNoise, vec2(an * .4775, .3 + uTime * .002)).g;
        if (uSwirl > 0.) { vec2 h = d.xz / max(d.y, .06) - vec2(.9, -1.7); float r = length(h), a2 = atan(h.y, h.x) * .4775 * .5 + r * .16 - uTime * .004, k = textureLod(uNoise, vec2(a2 * 2., r * .32), 0.).g; col = mix(col, uWisp, smoothstep(.54, .66, k) * smoothstep(3.6, .5, r) * uSwirl); col = mix(col, vec3(1.,.93,.70), smoothstep(.66, .74, k) * smoothstep(2.2, .3, r) * uSwirl); }
        col += uSkyFlash * vec3(.35,.38,.50) * (.4 + br);
        col += uSunK * vec3(1.,.93,.74) * (pow(s, 900.) * 1.2 + pow(s, 60.) * .35 + pow(s, 7.) * .14);
        col += uSunK * vec3(.9,.95,.85) * smoothstep(.5,.75,ray) * pow(s, 4.) * .16;
        gl_FragColor = vec4(col, 1.); }`,
    }));
    this.sky.frustumCulled = false; this.sky.renderOrder = 5; this.scene.add(this.sky);
  }

  // Cumulus are painted once into an atlas (8 clouds), then drawn as sorted billboards.
  buildClouds() {
    const R = rng(3), rt = new THREE.WebGLRenderTarget(this.q.cloudAtlas, this.q.cloudAtlas / 2, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    const N = 44, blobs = [];
    for (let k = 0; k < 8; k++) for (let i = 0; i < N; i++) {
      const tower = k < 4, t = i / N;
      let x, y, r;
      if (tower) { const h = Math.pow(t, 0.9); const w = (1 - h) * 0.33 + 0.10 + 0.07 * Math.sin(h * 9 + k * 2); x = 0.5 + (R() * 2 - 1) * w + (k % 2 ? 0.06 : -0.06) * h; y = 0.17 + h * 0.58; r = lerp(0.115, 0.075, h) * (0.75 + R() * 0.6); }
      else { const u = R() * 2 - 1; x = 0.5 + u * 0.34; y = 0.30 + R() * 0.30 * (1 - u * u) * (0.6 + 0.2 * (k - 4)); r = (0.06 + 0.075 * (1 - Math.abs(u))) * (0.7 + R() * 0.6); }
      blobs.push(new THREE.Vector4(clamp(x, r + 0.03, 0.97 - r), y, r, R()));
    }
    const bt = new THREE.DataTexture(new Float32Array(blobs.flatMap(b => b.toArray())), N, 8, THREE.RGBAFormat, THREE.FloatType);
    bt.needsUpdate = true; // a texture, because phones allow few uniforms
    bake(this.renderer, rt, { uB: { value: bt } }, GLSL_NOISE + /* glsl */`
      uniform highp sampler2D uB; varying vec2 vUv;
      void main(){
        vec2 g = vec2(vUv.x * 4., vUv.y * 2.); vec2 cell = floor(g), p = fract(g); int k = int(cell.x + cell.y * 4.);
        vec2 w = p + (vec2(fbm(p*9.+cell*13.), fbm(p*9.+cell*13.+40.)) - .5) * .075 + (vec2(vn(p*46.+cell*9.), vn(p*46.+90.)) - .5) * .014;
        float best = -1., top = 0.; vec3 n = vec3(0.,0.,1.); float cov = 0.;
        for (int i = 0; i < ${N}; i++){ vec4 b = texelFetch(uB, ivec2(i, k), 0); vec2 d = w - b.xy; float q = b.z*b.z - dot(d,d);
          if (q > 0.) { float z = sqrt(q) + b.w * .10; cov = max(cov, sqrt(q) / b.z); if (z > best){ best = z; n = vec3(d, sqrt(q)) / b.z; } } }
        vec3 L = normalize(vec3(.62,.66,.42));
        float base = smoothstep(.12, .62, p.y), br = fbm(p * vec2(26.,18.) + cell*5.);
        float l = dot(n, L) * .62 + base * .42 + (br - .5) * .55;
        vec3 deep = vec3(.545,.655,.785), shade = vec3(.690,.775,.835), mid = vec3(.850,.880,.870), lit = vec3(.990,.965,.875), hot = vec3(1.,.992,.955);
        vec3 c = mix(deep, shade, smoothstep(.08,.20,l)); c = mix(c, mid, smoothstep(.32,.42,l)); c = mix(c, lit, smoothstep(.52,.60,l)); c = mix(c, hot, smoothstep(.80,.88,l));
        float al = smoothstep(.10, .24, cov + (vn(p*60.) - .5) * .12);
        al *= smoothstep(.10, .30, p.y + (fbm(p*7.+3.) - .5) * .16);
        vec2 ed = min(p, 1. - p); al *= smoothstep(.0,.03, min(ed.x, ed.y));
        gl_FragColor = vec4(c, al);
      }`);
    const list = [];
    const put = (x, y, z, s, cell, k) => list.push({ x, y, z, s, cell, k, seed: R(), d: 0 });
    // Towering summer cumulus on the horizon. The tallest stands ahead of the start.
    [[-0.38, 3000, 1750, 1], [0.42, 3500, 1500, 0], [1.0, 3000, 1500, 2], [1.75, 3300, 1650, 3], [2.4, 3000, 1450, 1], [3.1, 3400, 1700, 0], [3.8, 3000, 1500, 2], [4.5, 3300, 1650, 3], [5.2, 3000, 1500, 0], [-0.9, 3500, 1700, 3]]
      .forEach(([a, d, s, c]) => put(Math.sin(a) * d, 250 + s * 0.22, -Math.cos(a) * d, s, c, 1));
    for (let i = 0; i < this.q.farClouds; i++) { const a = i / this.q.farClouds * 6.283 + R() * 0.1, d = 1800 + R() * 1500, s = 520 + R() * 420; put(Math.sin(a) * d, CLOUD_Y - 40 + R() * 90, -Math.cos(a) * d, s, 4 + (i % 4), 0.6); }
    for (let i = 0; i < this.q.nearClouds; i++) { const a = R() * 6.283, d = 260 + Math.sqrt(R()) * 1350, s = 150 + R() * 190; put(Math.sin(a) * d, CLOUD_Y - 25 + R() * 55, -Math.cos(a) * d, s, 4 + Math.floor(R() * 4), 0); }
    this.cloudList = list;
    const g = new THREE.InstancedBufferGeometry(), quad = new THREE.PlaneGeometry(1, 1);
    g.index = quad.index; g.setAttribute('position', quad.attributes.position); g.setAttribute('uv', quad.attributes.uv);
    this.cA = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 4), 4); this.cB = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 3), 3);
    g.setAttribute('aA', this.cA); g.setAttribute('aB', this.cB); g.instanceCount = list.length;
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      uniforms: { ...shared, uAtlas: { value: rt.texture } }, transparent: true, depthWrite: false,
      vertexShader: /* glsl */`attribute vec4 aA; attribute vec3 aB; varying vec2 vUv; varying float vF; varying vec3 vW;
        void main(){
          vec3 to = cameraPosition - aA.xyz; float d = length(to);
          vec3 r = normalize(cross(vec3(0.,1.,0.), to)), cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
          vec3 u = normalize(mix(cu, vec3(0.,1.,0.), aB.y));
          float flip = aB.z > .5 && aB.y < .9 ? -1. : 1.;
          vec3 p = aA.xyz + (r * position.x * flip + u * position.y) * aA.w;
          vUv = vec2(mod(aB.x, 4.) + uv.x, floor(aB.x / 4.) + uv.y) * vec2(.25, .5);
          vF = smoothstep(aA.w * .16, aA.w * .55, d); vW = p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
        }`,
      fragmentShader: GLSL_COMMON + /* glsl */`uniform sampler2D uAtlas; varying vec2 vUv; varying float vF; varying vec3 vW;
        uniform vec3 uCloud[4]; uniform float uCloudMix; vec3 ramp(float g, float k){ g += .02 * sin(uTime * 1.6 + k * 40.) * step(.5, uCloudMix); return mix(mix(mix(uCloud[0], uCloud[1], smoothstep(.66,.77,g)), uCloud[2], smoothstep(.79,.87,g)), uCloud[3], smoothstep(.90,.965,g)); }
        void main(){ vec4 t = texture2D(uAtlas, vUv); t.a *= vF; if (t.a < .01) discard;
          float f = smoothstep(1200., 5200., distance(vW, cameraPosition)); 
          vec3 c = mix(t.rgb, ramp(t.g, vUv.x + vUv.y * 3.), uCloudMix) + uSkyFlash * .25;
          gl_FragColor = vec4(mix(c, mix(vec3(.70,.86,.90), uHazeB, uCloudMix), f * .38), t.a); }`,
    }));
    m.frustumCulled = false; m.renderOrder = 10; this.scene.add(m); this.sortT = 0; this.sorted = false;

    // The floor of the cloud sea. It only appears once you climb through it.
    const pg = new THREE.CircleGeometry(7000, 40); pg.rotateX(-Math.PI / 2);
    this.floor = new THREE.Mesh(pg, new THREE.ShaderMaterial({
      uniforms: { ...shared, uA: { value: 0 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      vertexShader: `varying vec3 vW; void main(){ vW = position + vec3(0., ${(CLOUD_Y - 30).toFixed(1)}, 0.); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
      fragmentShader: GLSL_COMMON + /* glsl */`uniform float uA, uFill; varying vec3 vW; uniform vec3 uCloud[4]; uniform float uCloudMix; vec3 ramp(float g, float k){ g += .02 * sin(uTime * 1.6 + k * 40.) * step(.5, uCloudMix); return mix(mix(mix(uCloud[0], uCloud[1], smoothstep(.66,.77,g)), uCloud[2], smoothstep(.79,.87,g)), uCloud[3], smoothstep(.90,.965,g)); }
        void main(){
        vec2 p = vW.xz; float n = texture2D(uNoise, p * .0005 + uTime * .0004).r, m = texture2D(uNoise, p * .0022).g, k = texture2D(uNoise, p * .0075).g;
        float r = length(p); float v = n * .62 + m * .28 + k * .10 + smoothstep(500., 1900., r) * .30 - .05 + uFill;
        float a = smoothstep(.50, .60, v); if (a * uA < .01) discard;
        float l = smoothstep(.52, .80, v) * .6 + (m - .5) * .8 + (k - .5) * .5 + .3;
        vec3 c = mix(vec3(.62,.73,.83), vec3(.84,.88,.88), smoothstep(.2,.32,l)); c = mix(c, vec3(.985,.965,.885), smoothstep(.45,.56,l));
        float f = smoothstep(1200., 6500., distance(vW, cameraPosition));
        c = mix(c, ramp(c.g, n * 9.), uCloudMix) + uSkyFlash * .25;
        gl_FragColor = vec4(mix(c, mix(vec3(.76,.89,.91), uHazeB, uCloudMix), f * .75), a * uA); }`,
    }));
    this.floor.renderOrder = 9; this.floor.frustumCulled = false; this.scene.add(this.floor);
  }

  // The boss's arena: nearby clouds gather in a ring around it, and go home afterwards.
  stage(c) {
    for (const o of this.cloudList) if (o.home) { [o.x, o.y, o.z, o.s] = o.home; o.home = null; }
    if (c) { const near = this.cloudList.filter(o => o.k === 0).sort((a, b) => Math.hypot(a.x - c.x, a.z - c.z) - Math.hypot(b.x - c.x, b.z - c.z)).slice(0, 14); near.forEach((o, i) => { o.home = [o.x, o.y, o.z, o.s]; const a = i / near.length * 6.283, r = i % 2 ? 62 : 84; o.x = c.x + Math.cos(a) * r; o.z = c.z + Math.sin(a) * r; o.y = CLOUD_Y - 14; o.s = 74 + (i % 3) * 16; }); }
    this.sorted = false;
  }

  update(dt, cam) {
    shared.uTime.value += dt;
    const up = smooth(CLOUD_Y - 20, CLOUD_Y + 45, cam.y);
    this.floor.material.uniforms.uA.value = up; this.floor.visible = up > 0.01;
    this.sortT -= dt;
    if (this.sortT <= 0 || !this.sorted) {
      this.sortT = 0.25; this.sorted = true;
      for (const c of this.cloudList) c.d = (c.x - cam.x) ** 2 + (c.y - cam.y) ** 2 + (c.z - cam.z) ** 2;
      this.cloudList.sort((a, b) => b.d - a.d);
      this.cloudList.forEach((c, i) => { this.cA.setXYZW(i, c.x, c.y, c.z, c.s); this.cB.setXYZ(i, c.cell, c.k, c.seed); });
      this.cA.needsUpdate = this.cB.needsUpdate = true;
    }
  }
}

function bake(renderer, target, uniforms, fragmentShader) {
  const s = new THREE.Scene(), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const mat = new THREE.ShaderMaterial({ uniforms, fragmentShader, vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`, depthTest: false, depthWrite: false });
  const g = new THREE.PlaneGeometry(2, 2); s.add(new THREE.Mesh(g, mat));
  renderer.setRenderTarget(target); renderer.render(s, c); renderer.setRenderTarget(null);
  mat.dispose(); g.dispose();
}
