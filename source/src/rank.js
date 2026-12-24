// Rank: S to D at the end of every run, from how far you got, how clean and how fast you flew.
export const PAR = [60, 75, 90, 110, 120]; // seconds for waves 1 to 3, Kerun and Zeus

// Story: up to 100 points. cleared: stages won (0 to 5), out of 5.
export function storyRank({ cleared, taken, time, retries, shots, hits }) {
  if (cleared < 5) return { letter: 'D', points: cleared * 10, lost: 'fell' };
  const par = PAR.reduce((a, b) => a + b, 0), clean = 40 * Math.max(0, 1 - taken / 420), fast = 35 * Math.min(1, Math.max(0, 1.9 - time / par)), aim = 25 * Math.min(1, (shots ? hits / shots : 0.7) / 0.7), points = Math.round(Math.max(0, clean + fast + aim - retries * 8));
  const lost = [['taken', 40 - clean], ['time', 35 - fast], ['aim', 25 - aim], ['retries', retries * 8]].sort((a, b) => b[1] - a[1])[0]; // where most points went
  return { letter: points >= 85 ? 'S' : points >= 62 ? 'A' : points >= 40 ? 'B' : points >= 18 ? 'C' : 'D', points, lost: lost[0] }; // time: the winning fights only
}
// Survival: by the waves you cleared.
export function survivalRank({ cleared }) { return { letter: cleared >= 12 ? 'S' : cleared >= 9 ? 'A' : cleared >= 6 ? 'B' : cleared >= 3 ? 'C' : 'D', points: cleared, next: [3, 6, 9, 12].find(n => n > cleared) }; }
export const better = (a, b) => 'SABCD'.indexOf(a) < 'SABCD'.indexOf(b || 'Z') || !b;
