// Shared look: palette, light, haze, toon shading, noise. Every system draws through this file.
import * as THREE from 'three';

THREE.ColorManagement.enabled = false; // palette hex values go to the screen exactly as written

// Sampled from the key art.
export const PAL = {
  skyTop: '#2462a9', skyMid: '#448bbe', skyLow: '#a6d3d8',
  cloudLit: '#fbf5db', cloudMid: '#d5dcd7', cloudShade: '#a9c0cf', cloudDeep: '#8ba6c6',
  outline: '#3a1412',
};

export const SUN = new THREE.Vector3(0.56, 0.62, -0.42).normalize();

// Uniforms shared by reference between all materials.
export const shared = {
  uTime: { value: 0 },
  uSun: { value: SUN },
  uNoise: { value: null },
  // Colours of the realm we are flying in (see realms.js).
  uSkyA: { value: new THREE.Color('#2462a9') }, uSkyB: { value: new THREE.Color('#448bbe') }, uSkyC: { value: new THREE.Color('#a6d3d8') }, uWisp: { value: new THREE.Color('#d6ebf0') },
  uHazeA: { value: new THREE.Color() }, uHazeB: { value: new THREE.Color() }, uLight: { value: new THREE.Color('#ffffff') }, uShadeAdd: { value: new THREE.Color(0, 0, 0) },
  uCloud: { value: [0, 1, 2, 3].map(() => new THREE.Color()) }, uCloudMix: { value: 0 }, uSunK: { value: 1 }, uSwirl: { value: 0 }, uFill: { value: 0 }, uSkyFlash: { value: 0 },
};

export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const damp = (a, b, rate, dt) => lerp(a, b, 1 - Math.exp(-rate * dt));
export const wrapPi = a => { a = (a + Math.PI) % (Math.PI * 2); return (a < 0 ? a + Math.PI * 2 : a) - Math.PI; };

export function rng(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash2 = (x, y) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
export function vnoise(x, y, wrap = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const h = wrap ? (a, b) => hash2(((a % wrap) + wrap) % wrap, ((b % wrap) + wrap) % wrap) : hash2;
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
}
export function fbm(x, y, oct = 4) {
  let s = 0, a = 0.5, n = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoise(x, y); n += a; x = x * 2.03 + 17.1; y = y * 2.03 + 9.7; a *= 0.5; }
  return s / n;
}

// Small tileable noise texture; runtime shaders sample this instead of computing noise.
export function makeNoiseTexture(size = 256) {
  const d = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const i = (y * size + x) * 4;
    for (let c = 0; c < 2; c++) {
      let s = 0, a = 0.5, n = 0;
      for (let o = 0, f = c ? 8 : 4; o < 4; o++, f *= 2) { s += a * vnoise(x / size * f + c * 40 * 0, y / size * f, f); n += a; a *= 0.5; }
      d[i + c] = clamp((s / n - 0.5) * 1.7 + 0.5, 0, 1) * 255;
    }
    d[i + 2] = vnoise(x / size * 64, y / size * 64, 64) * 255;
    d[i + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

export const GLSL_COMMON = /* glsl */`
uniform float uTime, uSkyFlash; uniform vec3 uSun, uHazeA, uHazeB, uLight, uShadeAdd; uniform sampler2D uNoise;
vec3 haze(vec3 c, vec3 wp){
  float d = distance(wp, cameraPosition);
  float f = 1. - exp(-pow(d * .00042, 1.35));
  return mix(c, mix(uHazeA, uHazeB, f), f);
}
// Three flat tones: cool shadow, base, warm light.
vec3 toon(vec3 base, float nl, float grain){
  float n = nl + (grain - .5) * .10;
  float lit = smoothstep(-.03, .035, n);
  float hi  = smoothstep(.60, .66, n);
  vec3 shade = base * vec3(.60,.53,.66) + vec3(.0,.006,.03) + uShadeAdd;
  base *= uLight;
  return mix(mix(shade, base, lit), base * 1.10 + vec3(.04,.022,.0), hi) * (.93 + .09 * smoothstep(-.7, 1., n));
}`;

export const GLSL_NOISE = /* glsl */`
float h21(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ float s = 0., a = .5; for(int i = 0; i < 5; i++){ s += a*vn(p); p = p*2.03 + vec2(17.1, 9.7); a *= .5; } return s / .97; }`;

// Toon material for solid scenery (instanced or not) with vertex colours.
export function propMaterial(opts = {}) {
  return new THREE.ShaderMaterial({
    uniforms: { ...shared }, side: opts.side ?? THREE.FrontSide,
    vertexShader: /* glsl */`
      attribute vec3 color; varying vec3 vC, vN, vW;
      void main(){
        vec4 p = vec4(position, 1.); vec3 n = normal; float t = .5;
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
          t = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9898, 78.233))) * 43758.5453);
        #endif
        p = modelMatrix * p; vW = p.xyz; vN = normalize(mat3(modelMatrix) * n);
        vC = color * (.88 + .24 * t) + vec3(.05, .02, -.02) * (t - .5);
        gl_Position = projectionMatrix * viewMatrix * p;
      }`,
    fragmentShader: GLSL_COMMON + /* glsl */`
      varying vec3 vC, vN, vW;
      void main(){
        float g = texture2D(uNoise, vW.xz * .11 + vW.y * .07).g;
        vec3 c = vC.r > 1.25 ? vC * .5 * (.85 + .15 * sin(uTime * 3. + vW.y)) : toon(vC, dot(normalize(vN), uSun), g); // colours above 1 glow
        gl_FragColor = vec4(haze(c, vW), 1.);
      }`,
  });
}

// Merge simple geometries into one vertex-coloured geometry.
export function mergeColored(parts) {
  const pos = [], nor = [], col = [];
  const c = new THREE.Color();
  for (const { g, color, m, grad, glow } of parts) {
    const q = g.index ? g.toNonIndexed() : g;
    if (m) q.applyMatrix4(m);
    const p = q.attributes.position, n = q.attributes.normal;
    q.computeBoundingBox();
    const { min, max } = q.boundingBox;
    const c2 = grad ? new THREE.Color(grad) : null;
    for (let i = 0; i < p.count; i++) {
      pos.push(p.getX(i), p.getY(i), p.getZ(i)); nor.push(n.getX(i), n.getY(i), n.getZ(i));
      c.set(color); if (c2) c.lerp(c2, (p.getY(i) - min.y) / (max.y - min.y));
      if (glow) c.multiplyScalar(2); col.push(c.r, c.g, c.b);
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return out;
}
