// Input: keyboard + mouse, gamepad and touch, merged into one state.
import { clamp } from './gfx.js';

const KEYS = { KeyA: 'l', ArrowLeft: 'l', KeyD: 'r', ArrowRight: 'r', KeyW: 'u', ArrowUp: 'u', KeyS: 'd', ArrowDown: 'd', ShiftLeft: 'boost', ShiftRight: 'boost', KeyJ: 'fire', KeyF: 'fire', KeyK: 'ball', KeyE: 'ball' };

export class Input {
  constructor(surface, touchRoot) {
    this.x = 0; this.y = 0; this.boost = this.fire = this.ball = false; this.dodge = false; // dodge is an edge, cleared by read()
    this.invert = false; this.device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'mouse';
    this.keys = {}; this.mouse = { x: 0, y: 0, fire: false, ball: false, active: false }; this.touch = { x: 0, y: 0, boost: false, fire: false, ball: false }; this.pad = { x: 0, y: 0, prev: [] };
    this.onDevice = this.onPause = this.onConfirm = null; this.enabled = false; this.surface = surface;
    addEventListener('keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { this.onPause?.(); return; }
      if (!this.enabled) { if (e.code === 'Space' && document.body.dataset.screen === 'end') e.preventDefault(); return; }
      const k = KEYS[e.code];
      if (k) { this.keys[k] = true; if ('lrud'.includes(k)) this.mouse.active = false; this.setDevice('mouse'); e.preventDefault(); }
      if (e.code === 'Space') { if (!e.repeat) this.dodge = true; this.setDevice('mouse'); e.preventDefault(); }
    });
    addEventListener('keyup', e => { if (e.code === 'Space' && document.body.dataset.screen === 'end') e.preventDefault(); const k = KEYS[e.code]; if (k) this.keys[k] = false; });
    addEventListener('blur', () => this.release());
    addEventListener('pointermove', e => {
      if (e.pointerType !== 'mouse') return;
      const w = innerWidth / 2, h = innerHeight / 2, r = Math.min(w, h) * 0.8, m = this.mouse;
      if (Math.abs(e.movementX) + Math.abs(e.movementY) > 1) { m.active = true; if (this.enabled) this.setDevice('mouse'); }
      m.x = clamp((e.clientX - w) / r, -1, 1); m.y = clamp(-(e.clientY - h) / r, -1, 1);
    });
    surface.addEventListener('pointerdown', e => {
      if (!this.enabled) return;
      if (e.pointerType === 'mouse') { if (e.button === 0) this.mouse.fire = true; if (e.button === 2) this.mouse.ball = true; this.setDevice('mouse'); }
    });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse') { if (e.button === 0) this.mouse.fire = false; if (e.button === 2) this.mouse.ball = false; } });
    addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('pointerdown', e => { if (e.pointerType === 'touch') this.setDevice('touch'); }, true);
    this.bindTouch(touchRoot);
  }

  bindTouch(root) {
    const zone = root.querySelector('#stickzone'), base = root.querySelector('#stick'), knob = base.firstElementChild; let id = null, cx = 0, cy = 0;
    const R = 58, move = e => {
      let dx = e.clientX - cx, dy = e.clientY - cy; const d = Math.hypot(dx, dy);
      if (d > R) { dx *= R / d; dy *= R / d; }
      knob.style.transform = `translate(${dx}px,${dy}px)`;
      const dz = v => { const a = Math.abs(v) / R; return a < 0.1 ? 0 : Math.sign(v) * (a - 0.1) / 0.9; };
      this.touch.x = dz(dx); this.touch.y = -dz(dy);
    };
    const end = e => { if (e.pointerId !== id) return; id = null; this.touch.x = this.touch.y = 0; knob.style.transform = ''; base.classList.remove('on'); base.style.left = base.style.top = ''; };
    zone.addEventListener('pointerdown', e => {
      if (id !== null) return; id = e.pointerId; try { zone.setPointerCapture(id); } catch { /* pointer already gone */ }
      const b = zone.getBoundingClientRect(); cx = clamp(e.clientX, b.left + 70, b.right); cy = clamp(e.clientY, b.top + 70, innerHeight - 76);
      base.style.left = cx - b.left + 'px'; base.style.top = cy - b.top + 'px'; base.classList.add('on'); move(e); e.preventDefault();
    });
    zone.addEventListener('pointermove', e => { if (e.pointerId === id) move(e); });
    zone.addEventListener('pointerup', end); zone.addEventListener('pointercancel', end);
    this.resetStick = () => { if (id !== null) end({ pointerId: id }); };
    for (const el of root.querySelectorAll('[data-act]')) {
      const a = el.dataset.act, held = new Set();
      el.addEventListener('pointerdown', e => { e.preventDefault(); held.add(e.pointerId); try { el.setPointerCapture(e.pointerId); } catch { /* pointer already gone */ } el.classList.add('on'); if (a === 'dodge') this.dodge = true; else this.touch[a] = true; });
      const up = e => { held.delete(e.pointerId); if (!held.size) { el.classList.remove('on'); if (a !== 'dodge') this.touch[a] = false; } };
      el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up); el.addEventListener('lostpointercapture', up);
    }
  }

  setDevice(d) { if (d !== this.device) { this.device = d; this.onDevice?.(d); } }
  release() { this.keys = {}; this.mouse.ease = 0; this.dodgeT = 0; this.mouse.fire = this.mouse.ball = false; Object.assign(this.touch, { x: 0, y: 0, boost: false, fire: false, ball: false }); this.dodge = false; this.resetStick?.(); }

  // Call once per frame.
  poll() {
    const k = this.keys, m = this.mouse, t = this.touch, p = this.pad;
    let gp = null; try { gp = [...(navigator.getGamepads?.() || [])].find(g => g && g.connected); } catch { /* blocked by the host page */ }
    const B = i => { const b = gp?.buttons[i]; return !!b && (b.pressed || b.value > 0.35); }, dz = v => Math.abs(v) < 0.14 ? 0 : Math.sign(v) * (Math.abs(v) - 0.14) / 0.86;
    let px = 0, py = 0, now = [];
    if (gp) {
      px = dz(gp.axes[0] || 0) + (B(15) ? 1 : 0) - (B(14) ? 1 : 0); py = -dz(gp.axes[1] || 0) + (B(12) ? 1 : 0) - (B(13) ? 1 : 0);
      now = Array.from({ length: 16 }, (_, i) => B(i)); const edge = i => now[i] && !p.prev[i];
      if (px || py || now.some(Boolean)) { this.setDevice('pad'); m.active = false; }
      if (edge(9)) this.onPause?.(); else if (!this.enabled && edge(0)) { this.onConfirm?.(); now[0] = true; this.padHold = true; }
      if (this.enabled && (edge(1) || edge(4))) this.dodge = true;
      if (!now[0]) this.padHold = false;
    }
    p.prev = now;
    const kx = (k.r ? 1 : 0) - (k.l ? 1 : 0), ky = (k.u ? 1 : 0) - (k.d ? 1 : 0);
    const curve = v => { const a = Math.max(0, Math.abs(v) - 0.07) / 0.93; return Math.sign(v) * Math.pow(a, 1.25); };
    // The mouse takes over gently, so a pointer left on a menu button does not throw the dragon into a turn.
    const on = m.active && this.device === 'mouse'; m.ease = Math.min(1, (m.ease || 0) + 0.09); // eases in once per flight, not after every key
    const mx = on ? curve(m.x) * m.ease : 0, my = on ? curve(m.y) * m.ease : 0;
    this.x = clamp(kx + px + t.x + (kx ? 0 : mx), -1, 1);
    this.y = clamp(ky + py + t.y + (ky ? 0 : my), -1, 1) * (this.invert ? -1 : 1);
    this.boost = !!k.boost || t.boost || !!now[6] || (!!now[0] && !this.padHold);
    this.fire = !!k.fire || m.fire || t.fire || !!now[7] || !!now[2];
    this.ball = !!k.ball || m.ball || t.ball || !!now[5] || !!now[3];
  }
  // A dodge pressed a moment too early is kept for a fifth of a second. ok() says whether the roll could start.
  takeDodge(dt, ok) { if (this.dodge) { this.dodge = false; this.dodgeT = 0.2; } if (this.dodgeT > 0) { if (ok()) { this.dodgeT = 0; return true; } this.dodgeT -= dt; } return false; }
}
