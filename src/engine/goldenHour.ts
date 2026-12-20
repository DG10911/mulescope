import { computeFeatures } from './features';
import { scoreAccounts } from './score';
import { OUTSIDE, type Dataset } from './types';

export interface GoldenHour {
  /** First payment into the ring from a likely victim (minutes since window start). */
  firstVictimT: number;
  /** When the first ring account crossed the threshold, using only transfers seen so far. */
  alertT: number | null;
  minutesToAlert: number | null;
  /** Money paid in by victims before the alert. */
  victimInBeforeAlert: number;
  /** Money that left the ring for good (cash or overseas) before the alert. */
  exitedBeforeAlert: number;
  /** Money that left after the alert: what a freeze at alert time could have stopped. */
  exitedAfterAlert: number;
  totalVictimIn: number;
  totalExited: number;
}

/**
 * Replays the month up to time T and scores the ring as it would have been scored then.
 * Only the ring's accounts and their direct counterparties are re-scored, which keeps each
 * check to a few milliseconds.
 */
export function goldenHour(ds: Dataset, members: number[], victims: number[], threshold: number): GoldenHour {
  const set = new Set(members);
  const vset = new Set(victims);
  const near = new Set<number>(members);
  for (const t of ds.txns) {
    if (set.has(t.from) && t.to >= 0) near.add(t.to);
    if (set.has(t.to) && t.from >= 0) near.add(t.from);
  }
  const relevant = ds.txns.filter((t) => (t.from >= 0 && near.has(t.from)) || (t.to >= 0 && near.has(t.to)));

  const victimPays = ds.txns.filter((t) => vset.has(t.from) && set.has(t.to));
  const exits = ds.txns.filter((t) => set.has(t.from) && t.to === OUTSIDE);
  const totalVictimIn = victimPays.reduce((s, t) => s + t.amount, 0);
  const totalExited = exits.reduce((s, t) => s + t.amount, 0);
  const firstVictimT = victimPays.length ? victimPays[0].t : ds.txns.find((t) => set.has(t.to) || set.has(t.from))!.t;

  const flaggedAt = (T: number) => {
    const sub = relevant.filter((t) => t.t <= T).map((t, i) => ({ ...t, id: i }));
    const view: Dataset = { ...ds, txns: sub };
    const scored = scoreAccounts(view, computeFeatures(view));
    return members.some((m) => scored[m].score >= threshold);
  };

  // Candidate alert times are the moments ring accounts move money after the first victim payment.
  const events = [...new Set(relevant.filter((t) => t.t >= firstVictimT && (set.has(t.from) || set.has(t.to))).map((t) => t.t))].sort((x, y) => x - y);
  let alertT: number | null = null;
  if (events.length && flaggedAt(events[events.length - 1])) {
    let lo = 0;
    let hi = events.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (flaggedAt(events[mid])) hi = mid;
      else lo = mid + 1;
    }
    alertT = events[lo];
  }
  const before = (T: number | null) => (t: { t: number }) => T !== null && t.t <= T;
  const victimInBeforeAlert = victimPays.filter(before(alertT)).reduce((s, t) => s + t.amount, 0);
  const exitedBeforeAlert = exits.filter(before(alertT)).reduce((s, t) => s + t.amount, 0);
  return {
    firstVictimT,
    alertT,
    minutesToAlert: alertT === null ? null : Math.max(0, alertT - firstVictimT),
    victimInBeforeAlert,
    exitedBeforeAlert,
    exitedAfterAlert: alertT === null ? 0 : totalExited - exitedBeforeAlert,
    totalVictimIn,
    totalExited,
  };
}
