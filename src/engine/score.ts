import type { FeatureResult } from './features';
import { OUTSIDE, type Dataset, type Reason, type ReasonCode, type Scored } from './types';

export const inr = (n: number) => '₹' + Math.round(n).toLocaleString('en-IN');
export const mins = (m: number) => {
  if (!isFinite(m)) return 'never';
  if (m < 90) return `${Math.round(m)} min`;
  if (m < 48 * 60) return `${(m / 60).toFixed(1)} h`;
  return `${(m / 1440).toFixed(1)} days`;
};
const pct = (x: number) => `${Math.round(x * 100)}%`;

export interface ReasonInfo {
  title: string;
  kind: 'risk' | 'mitigating';
  why: string;
}

/** Every reason code the detector can raise, in plain words. */
export const REASONS: Record<ReasonCode, ReasonInfo> = {
  R01: { title: 'Rapid pass-through', kind: 'risk', why: 'Most money that arrives leaves again within hours.' },
  R02: { title: 'Fan-in from unrelated senders', kind: 'risk', why: 'Many people with no prior relationship paid in within a single day.' },
  R03: { title: 'Layering chain', kind: 'risk', why: 'Sits inside a chain of quick hops that moves the same money from account to account.' },
  R04: { title: 'Round-trip cycle', kind: 'risk', why: 'Money left and came back to the same account through a loop of quick hops.' },
  R05: { title: 'Structured splits', kind: 'risk', why: 'Fresh money was split into transfers just under ₹50,000.' },
  R06: { title: 'Dormant account woke up', kind: 'risk', why: 'An old account with no activity suddenly moved large sums.' },
  R07: { title: 'New account, high value', kind: 'risk', why: 'Opened recently and already handling large amounts.' },
  R08: { title: 'Cross-bank hopping', kind: 'risk', why: 'Forwards quickly, mostly to other banks or outside the consortium.' },
  R09: { title: 'Rapid cash-out', kind: 'risk', why: 'Withdraws cash or sends money out within six hours of receiving it.' },
  R10: { title: 'Linked to high-risk accounts', kind: 'risk', why: 'Most of its money flows to or from accounts that score high themselves.' },
  M01: { title: 'Established business', kind: 'mitigating', why: 'Business account open for more than two years.' },
  M02: { title: 'Regular settlement schedule', kind: 'mitigating', why: 'Pays out on a steady schedule and holds money for hours, not minutes.' },
  M03: { title: 'Repeat counterparties', kind: 'mitigating', why: 'Most outgoing money goes to people it pays regularly.' },
  M04: { title: 'Salaried, long-standing customer', kind: 'mitigating', why: 'Receives salary from an established employer and has banked here for over a year.' },
};

/** Scores every account from its features. The ground-truth label is never read here. */
export function scoreAccounts(ds: Dataset, fr: FeatureResult): Scored[] {
  const { accounts } = ds;
  const scored: Scored[] = accounts.map((a) => {
    const f = fr.features[a.id];
    const reasons: Reason[] = [];
    const r = (code: ReasonCode, points: number, evidence: string) => reasons.push({ code, points: Math.round(points), evidence });

    if (f.inAmt >= 15000 && f.fast24h >= 0.7 && f.medianDwellMin <= 360)
      r('R01', 16 + 20 * (1 - f.medianDwellMin / 360), `${pct(f.fast24h)} of ${inr(f.inAmt)} received was sent on within a day; median hold ${mins(f.medianDwellMin)} (${pct(f.fast2h)} within 2 hours).`);
    if (f.oneOffBurst >= 4 && f.fast24h >= 0.5)
      r('R02', 10 + Math.min(10, f.oneOffBurst), `${f.oneOffBurst} one-off senders paid in within 24 hours, and ${pct(f.fast24h)} was forwarded within a day.`);
    if (f.chainLen >= 4) r('R03', 12 + Math.min(12, (f.chainLen - 4) * 4), `Part of a chain of ${f.chainLen} rapid transfers, each made within 3 hours of the money arriving.`);
    if (f.inCycle) r('R04', 25, 'Money it sent came back to it through a loop of rapid transfers.');
    if (f.structuredSplits >= 3) r('R05', 15 + Math.min(10, f.structuredSplits), `${f.structuredSplits} transfers between ₹45,000 and ₹49,999 funded from money received the same day.`);
    if (f.firstActiveDay >= 14 && f.ageDays > 365 && f.inAmt >= 40000)
      r('R06', 18, `No activity for the first ${f.firstActiveDay} days of the month, then ${inr(f.inAmt)} in. Account is ${Math.round(f.ageDays / 365)} years old.`);
    if (f.ageDays < 120 && f.inAmt >= 50000) r('R07', 12, `Opened ${f.ageDays} days ago; received ${inr(f.inAmt)} this month.`);
    if (f.crossBankOutShare >= 0.6 && f.fast24h >= 0.6 && f.outAmt >= 15000)
      r('R08', 8, `${pct(f.crossBankOutShare)} of outgoing money went to other banks or outside the consortium.`);
    if (f.rapidCashOut >= 0.4 && f.inAmt >= 15000) r('R09', 15, `${pct(f.rapidCashOut)} of incoming money was withdrawn or sent out within 6 hours.`);

    const acct = a;
    if (acct.kyc === 'business' && f.ageDays > 730) r('M01', -22, `Business account, open for ${Math.round(f.ageDays / 365)} years.`);
    if (acct.kyc === 'business' && f.outDays >= 4 && f.outCadenceCv <= 0.6 && f.medianDwellMin >= 8 * 60)
      r('M02', -12, `Pays out on ${f.outDays} days on a steady schedule; money is held a median ${mins(f.medianDwellMin)}.`);
    if (f.repeatOutShare >= 0.5 && f.outAmt > 0) r('M03', -10, `${pct(f.repeatOutShare)} of outgoing money goes to counterparties it pays on 3 or more days.`);
    if (acct.kyc === 'individual' && f.salaryFromBusiness && f.ageDays > 365) r('M04', -10, `Receives salary from an established business; customer for ${Math.round(f.ageDays / 365)} years.`);

    const base = reasons.reduce((s, x) => s + x.points, 0);
    return { id: a.id, base: Math.max(0, base), score: 0, reasons, features: f };
  });

  // One round of propagation: share of an account's money exchanged with high-scoring accounts.
  const flowTotal = new Float64Array(accounts.length);
  const riskyFlow = new Float64Array(accounts.length);
  for (const t of ds.txns) {
    if (t.from === OUTSIDE || t.to === OUTSIDE) continue;
    flowTotal[t.from] += t.amount;
    flowTotal[t.to] += t.amount;
    if (scored[t.to].base >= 45) riskyFlow[t.from] += t.amount;
    if (scored[t.from].base >= 45) riskyFlow[t.to] += t.amount;
  }
  for (const s of scored) {
    const share = flowTotal[s.id] ? riskyFlow[s.id] / flowTotal[s.id] : 0;
    // Only boost accounts that already show some risk of their own: sending money to a mule
    // once (as victims do) is not enough.
    if (share >= 0.5 && s.base >= 15) {
      s.reasons.push({ code: 'R10', points: Math.round(8 + 10 * share), evidence: `${pct(share)} of its money moved to or from accounts that score 45 or more on their own.` });
    }
    const total = s.reasons.reduce((acc, x) => acc + x.points, 0);
    s.score = Math.max(0, Math.min(100, total));
    s.reasons.sort((x, y) => y.points - x.points);
  }
  return scored;
}

/**
 * Accounts that paid a flagged account once or twice, never got money back from it, and are not
 * flagged themselves: likely victims who could be contacted while recovery is still possible.
 */
export function likelyVictims(ds: Dataset, scored: Scored[], threshold: number): Map<number, number[]> {
  const pair = new Map<string, number>();
  for (const t of ds.txns) {
    if (t.from < 0 || t.to < 0) continue;
    const k = `${t.from}>${t.to}`;
    pair.set(k, (pair.get(k) ?? 0) + 1);
  }
  const out = new Map<number, number[]>();
  for (const t of ds.txns) {
    if (t.from < 0 || t.to < 0 || t.amount < 2000) continue;
    if (scored[t.to].score < threshold || scored[t.from].score >= threshold * 0.6) continue;
    if ((pair.get(`${t.from}>${t.to}`) ?? 0) > 2 || pair.has(`${t.to}>${t.from}`)) continue;
    if (!out.has(t.to)) out.set(t.to, []);
    const list = out.get(t.to)!;
    if (!list.includes(t.from)) list.push(t.from);
  }
  return out;
}
