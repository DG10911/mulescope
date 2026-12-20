import type { Account, Dataset } from '../engine/types';

export { inr, mins } from '../engine/score';

const DAY = 1440;

export function clock(ds: Dataset, t: number) {
  const d = new Date(ds.windowStart + 'T00:00:00');
  d.setMinutes(d.getMinutes() + t);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false });
}
export const dayOf = (t: number) => Math.floor(t / DAY);

export const compactInr = (n: number) => {
  if (n >= 1e7) return `₹${(n / 1e7).toFixed(2)} Cr`;
  if (n >= 1e5) return `₹${(n / 1e5).toFixed(1)} L`;
  if (n >= 1e3) return `₹${(n / 1e3).toFixed(1)}k`;
  return `₹${Math.round(n)}`;
};

/** What an analyst at the consortium can see about an account (no ground truth). */
export function publicKind(a: Account) {
  if (a.kyc === 'business') return a.kind === 'aggregator' ? 'Business: payment aggregator' : a.kind === 'employer' ? 'Business: employer' : `Business: ${a.desc.toLowerCase()}`;
  return 'Individual';
}

const STOPS: [number, [number, number, number]][] = [
  [20, [0xf1, 0xcd, 0xbb]],
  [45, [0xe2, 0x86, 0x5a]],
  [70, [0xc2, 0x34, 0x2b]],
  [100, [0x6e, 0x16, 0x14]],
];
export const NEUTRAL = '#3A4766';

/** Sequential risk ramp: grey below 20, then light coral to deep red. */
export function riskColor(score: number): string {
  if (score < STOPS[0][0]) return NEUTRAL;
  for (let i = 1; i < STOPS.length; i++) {
    const [s1, c1] = STOPS[i];
    const [s0, c0] = STOPS[i - 1];
    if (score <= s1) {
      const k = (score - s0) / (s1 - s0);
      const c = c0.map((v, j) => Math.round(v + (c1[j] - v) * k));
      return `rgb(${c[0]},${c[1]},${c[2]})`;
    }
  }
  return 'rgb(110,22,20)';
}

export const pct = (x: number, digits = 0) => `${(x * 100).toFixed(digits)}%`;

export const TYPOLOGY_NAMES: Record<string, string> = {
  fan_in: 'Collection (fan-in)',
  layering: 'Layering chain',
  structuring: 'Structuring',
  cycle: 'Round-tripping',
  dormant: 'Dormant reactivation',
  low_slow: 'Low-and-slow',
};

/** Muted identity tints for the five fictional banks (district rims and chips). */
export const BANK_COLORS: Record<string, string> = {
  NWB: '#5B8DEF',
  KCB: '#2FB48A',
  TRB: '#D9A441',
  MPB: '#9A8CF0',
  BSF: '#E0679A',
};
