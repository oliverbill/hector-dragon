// Level: kills raise the dragon's level. Its fire changes colour, then turns into lightning.
import * as THREE from 'three';

// edge, body, bright, core: the four flat tones the fire is painted with
export const LEVELS = [
  { kills: 0, id: 'amber', power: 1.00, hud: '#f6b660', fire: ['#b82914', '#f0661c', '#ffb83d', '#fff2ad'] },
  { kills: 2, id: 'green', power: 1.12, hud: '#6fe07a', fire: ['#0b4a2c', '#17a552', '#86ee62', '#f4ffc9'] },
  { kills: 5, id: 'blue', power: 1.25, hud: '#8fe9ff', fire: ['#08185a', '#12a4e8', '#84f0ff', '#ffffff'] },
  { kills: 9, id: 'bolt', power: 1.40, hud: '#e9f6ff', bolt: 1, fire: ['#131a55', '#3560f0', '#d2eaff', '#ffffff'] },
  { kills: 14, id: 'storm', power: 1.60, hud: '#ffdf5a', bolt: 3, fire: ['#5e2400', '#ff9a14', '#ffe552', '#fffde0'] },
];

export class Level {
  constructor(fx, rig) { this.fx = fx; this.rig = rig; this.onUp = null; this.colors = LEVELS.map(l => l.fire.map(c => new THREE.Color(c))); this.eyes = LEVELS.map((l, i) => new THREE.Color(i ? l.fire[2] : '#ffd83e')); this.set(0); }
  get now() { return LEVELS[this.i]; }
  get next() { return LEVELS[this.i + 1]; }
  // How far to the next level, 0 to 1.
  get progress() { return this.next ? (this.kills - this.now.kills) / (this.next.kills - this.now.kills) : 1; }
  set(kills) { this.kills = kills; this.i = 0; while (LEVELS[this.i + 1]?.kills <= kills) this.i++; this.paint(); }
  kill() { const was = this.i; this.set(this.kills + 1); if (this.i > was) this.onUp?.(this.i); }
  paint() { this.fx.setFire(this.colors[this.i]); this.rig.mat.uniforms.uEye.value.copy(this.eyes[this.i]); }
}
