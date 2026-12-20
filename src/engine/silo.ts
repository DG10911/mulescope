import { detectRings } from './cluster';
import { computeFeatures } from './features';
import { likelyVictims, scoreAccounts } from './score';
import { OUTSIDE, type BankId, type Dataset, type Scored, type Txn } from './types';

/**
 * What one bank can see on its own: its own accounts, and transfers that touch them. Accounts at
 * other banks become anonymous outside counterparties, as they are today without sharing.
 */
export function bankView(ds: Dataset, bank: BankId): Dataset {
  const mine = (id: number) => id >= 0 && ds.accounts[id].bank === bank;
  const txns: Txn[] = [];
  for (const t of ds.txns) {
    const f = mine(t.from);
    const to = mine(t.to);
    if (!f && !to) continue;
    const crossBank = (f && !to && t.to >= 0) || (!f && to && t.from >= 0);
    txns.push({ ...t, id: txns.length, from: f ? t.from : OUTSIDE, to: to ? t.to : OUTSIDE, channel: crossBank ? 'EXT' : t.channel });
  }
  return { ...ds, txns };
}

export interface SiloPrep {
  views: { bank: BankId; view: Dataset; own: Scored[] }[];
  /** Each account's score as computed by its own bank alone. */
  scores: number[];
}

/** The expensive part: features and scores for each bank's private view. Independent of threshold. */
export function prepareSilos(ds: Dataset): SiloPrep {
  const scores = new Array(ds.accounts.length).fill(0);
  const views = ds.banks.map((b) => {
    const view = bankView(ds, b.id);
    const scored = scoreAccounts(view, computeFeatures(view));
    const own = scored.map((s) => (ds.accounts[s.id].bank === b.id ? s : { ...s, score: 0 }));
    for (const a of ds.accounts) if (a.bank === b.id) scores[a.id] = scored[a.id].score;
    return { bank: b.id, view, own };
  });
  return { views, scores };
}

export interface BankAlone {
  bank: BankId;
  accounts: number;
  flagged: number;
  victims: number;
  fragments: number;
  /** Largest share of any single planted ring that this bank holds. */
  bestRingShare: number;
}

export interface SiloStats {
  perBank: BankAlone[];
  victimsAlone: number;
  victimsShared: number;
  ringsAlone: number;
  ringsShared: number;
  avgBanksPerRing: number;
  /** Average over planted rings of the largest share any one bank holds. */
  avgBestShare: number;
}

export function siloStats(ds: Dataset, prep: SiloPrep, shared: Scored[], threshold: number): SiloStats {
  const perBank: BankAlone[] = prep.views.map(({ bank, view, own }) => {
    const victims = new Set([...likelyVictims(view, own, threshold).values()].flat()).size;
    const fragments = detectRings(view, own, threshold).filter((r) => r.members.length > 1).length;
    const bestRingShare = Math.max(0, ...ds.rings.map((r) => r.members.filter((m) => ds.accounts[m].bank === bank).length / r.members.length));
    return {
      bank,
      accounts: ds.accounts.filter((a) => a.bank === bank).length,
      flagged: own.filter((s) => s.score >= threshold).length,
      victims,
      fragments,
      bestRingShare,
    };
  });
  const sharedRings = detectRings(ds, shared, threshold).filter((r) => r.members.length > 1);
  const best = ds.rings.map((r) => {
    const per = new Map<string, number>();
    r.members.forEach((m) => per.set(ds.accounts[m].bank, (per.get(ds.accounts[m].bank) ?? 0) + 1));
    return Math.max(...per.values()) / r.members.length;
  });
  return {
    perBank,
    victimsAlone: perBank.reduce((s, b) => s + b.victims, 0),
    victimsShared: new Set([...likelyVictims(ds, shared, threshold).values()].flat()).size,
    ringsAlone: perBank.reduce((s, b) => s + b.fragments, 0),
    ringsShared: sharedRings.length,
    avgBanksPerRing: sharedRings.length ? sharedRings.reduce((s, r) => s + r.banks.length, 0) / sharedRings.length : 0,
    avgBestShare: best.length ? best.reduce((s, x) => s + x, 0) / best.length : 0,
  };
}
