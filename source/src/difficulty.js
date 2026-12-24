// Difficulty: chosen on the title screen or in the pause menu.
// harm: damage the dragon takes. tough: how much enemies withstand. gap, home, lead, shots: how riders attack. clouds: healing clouds after each wave.
export const DIFFS = {
  easy: { harm: 0.55, tough: 0.75, gap: 1.6, home: 0.7, lead: 0.75, shots: -1, clouds: 3 },
  normal: { harm: 1, tough: 1, gap: 1, home: 1, lead: 1, shots: 0, clouds: 2 },
  hard: { harm: 1.4, tough: 1.3, gap: 0.65, home: 1.25, lead: 1.15, shots: 1, clouds: 2 },
};
export const ORDER = Object.keys(DIFFS);
export const tune = (W, d) => ({ ...W, gap: W.gap.map(g => g * d.gap), home: W.home * d.home, lead: Math.min(0.97, W.lead * d.lead), shots: Math.max(2, W.shots + d.shots) });
