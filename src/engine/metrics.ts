import type { Confusion, Dataset, Scored } from './types';

export function confusion(ds: Dataset, scores: number[], threshold: number): Confusion {
  let tp = 0,
    fp = 0,
    fn = 0,
    tn = 0;
  for (const a of ds.accounts) {
    const flagged = scores[a.id] >= threshold;
    if (a.label === 1) flagged ? tp++ : fn++;
    else flagged ? fp++ : tn++;
  }
  const precision = tp + fp ? tp / (tp + fp) : 1;
  const recall = tp + fn ? tp / (tp + fn) : 0;
  const f1 = precision + recall ? (2 * precision * recall) / (precision + recall) : 0;
  return { tp, fp, fn, tn, precision, recall, f1, fpr: fp + tn ? fp / (fp + tn) : 0 };
}

export interface CurvePoint {
  threshold: number;
  precision: number;
  recall: number;
  f1: number;
  fp: number;
}

export function prCurve(ds: Dataset, scores: number[], thresholds: number[]): CurvePoint[] {
  return thresholds.map((th) => {
    const c = confusion(ds, scores, th);
    return { threshold: th, precision: c.precision, recall: c.recall, f1: c.f1, fp: c.fp };
  });
}

export function bestF1(curve: CurvePoint[]): CurvePoint {
  return curve.reduce((best, p) => (p.f1 > best.f1 ? p : best), curve[0]);
}

/**
 * The naive rule many teams start with: rank accounts by how many distinct counterparties they
 * have. Busy merchants, aggregators and employers top this list, which is the point of the comparison.
 */
export function degreeBaseline(scored: Scored[]): number[] {
  return scored.map((s) => s.features.uniqueSenders + s.features.uniqueReceivers);
}

/** Share of planted rings with at least half their members flagged. */
export function ringRecall(ds: Dataset, scores: number[], threshold: number) {
  const perRing = ds.rings.map((r) => {
    const hit = r.members.filter((m) => scores[m] >= threshold).length;
    return { ring: r, hit, total: r.members.length, caught: hit / r.members.length >= 0.5 };
  });
  return { perRing, caught: perRing.filter((r) => r.caught).length, total: perRing.length };
}

/** Ablation: the same scores with every mitigating (M-code) reason removed. */
export function withoutMitigations(scored: Scored[]): number[] {
  return scored.map((s) => Math.min(100, s.reasons.filter((r) => r.points > 0).reduce((a, r) => a + r.points, 0)));
}

/** Flags exactly the top `k` accounts by score (ties broken by id), for equal-budget comparisons. */
export function topK(scores: number[], k: number): number[] {
  const order = scores.map((s, i) => [s, i] as const).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  const out = new Array(scores.length).fill(0);
  for (let i = 0; i < Math.min(k, order.length); i++) out[order[i][1]] = 1;
  return out;
}
