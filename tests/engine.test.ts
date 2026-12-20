import { describe, expect, it } from 'vitest';
import { detectRings } from '../src/engine/cluster';
import { computeFeatures } from '../src/engine/features';
import { generate } from '../src/engine/generate';
import { confusion, degreeBaseline, ringRecall, withoutMitigations } from '../src/engine/metrics';
import { analyse } from '../src/engine/pipeline';
import { scoreAccounts } from '../src/engine/score';

const TH = 45;
const SEEDS = [2026, 7, 42];

describe('synthetic generator', () => {
  it('is reproducible from its seed', () => {
    const a = generate({ seed: 11, retail: 300, rings: 4 });
    const b = generate({ seed: 11, retail: 300, rings: 4 });
    expect(a.txns.length).toBe(b.txns.length);
    expect(a.txns.slice(0, 50)).toEqual(b.txns.slice(0, 50));
    expect(a.accounts.map((x) => x.token)).toEqual(b.accounts.map((x) => x.token));
  });

  it('plants every ring with members and keeps time order', () => {
    const ds = generate({ seed: 5, retail: 400, rings: 6 });
    expect(ds.rings).toHaveLength(6);
    for (const r of ds.rings) expect(r.members.length).toBeGreaterThan(1);
    for (let i = 1; i < ds.txns.length; i++) expect(ds.txns[i].t).toBeGreaterThanOrEqual(ds.txns[i - 1].t);
  });
});

describe('detector', () => {
  it('never reads the ground-truth label', () => {
    const ds = generate({ seed: 3, retail: 400, rings: 6 });
    const before = scoreAccounts(ds, computeFeatures(ds)).map((s) => s.score);
    const flipped = { ...ds, accounts: ds.accounts.map((a) => ({ ...a, label: (1 - a.label) as 0 | 1, typology: undefined, ringId: undefined })) };
    const after = scoreAccounts(flipped, computeFeatures(flipped)).map((s) => s.score);
    expect(after).toEqual(before);
  });

  it.each(SEEDS)('reaches precision >= 0.9 and recall >= 0.85 on seed %i', (seed) => {
    const a = analyse({ seed, retail: 900, rings: 10 });
    const c = confusion(a.ds, a.scores, TH);
    expect(c.precision).toBeGreaterThanOrEqual(0.9);
    expect(c.recall).toBeGreaterThanOrEqual(0.85);
  });

  it('does not flag legitimate hubs (aggregators, employers, utility)', () => {
    const a = analyse({ seed: 2026, retail: 900, rings: 10 });
    const hubs = a.ds.accounts.filter((x) => x.kind === 'aggregator' || x.kind === 'employer' || x.desc === 'Electricity board');
    expect(hubs.length).toBeGreaterThan(5);
    for (const h of hubs) expect(a.scores[h.id]).toBeLessThan(TH);
  });

  it('beats the degree-count baseline by a wide margin', () => {
    const a = analyse({ seed: 2026, retail: 900, rings: 10 });
    const deg = degreeBaseline(a.scored);
    const top = [...deg].sort((x, y) => y - x)[a.ds.accounts.filter((x) => x.label).length];
    const baseline = confusion(a.ds, deg, top + 1);
    expect(confusion(a.ds, a.scores, TH).f1).toBeGreaterThan(baseline.f1 + 0.5);
  });

  it('mitigating factors reduce false positives', () => {
    const a = analyse({ seed: 2026, retail: 900, rings: 10 });
    expect(confusion(a.ds, withoutMitigations(a.scored), TH).fp).toBeGreaterThan(confusion(a.ds, a.scores, TH).fp);
  });

  it('gives every flagged account at least one reason with evidence', () => {
    const a = analyse({ seed: 42, retail: 900, rings: 10 });
    for (const s of a.scored.filter((x) => x.score >= TH)) {
      expect(s.reasons.some((r) => r.points > 0 && r.evidence.length > 10)).toBe(true);
    }
  });

  it('groups flagged accounts into rings that recover most planted rings', () => {
    const a = analyse({ seed: 2026, retail: 900, rings: 10 });
    const rings = detectRings(a.ds, a.scored, TH);
    expect(rings.length).toBeGreaterThan(5);
    expect(ringRecall(a.ds, a.scores, TH).caught).toBeGreaterThanOrEqual(8);
    const multi = rings.filter((r) => r.members.length > 1);
    expect(multi.every((r) => r.banks.length >= 1)).toBe(true);
  });
});

describe('metrics', () => {
  it('computes a confusion matrix', () => {
    const ds = generate({ seed: 1, retail: 200, rings: 2 });
    const scores = ds.accounts.map((a) => (a.label ? 100 : 0));
    const c = confusion(ds, scores, 50);
    expect(c.fp).toBe(0);
    expect(c.fn).toBe(0);
    expect(c.precision).toBe(1);
    expect(c.recall).toBe(1);
  });
});

describe('banks alone versus together', () => {
  it('shows that no single bank sees most of a ring, and sharing reaches far more victims', async () => {
    const { prepareSilos, siloStats } = await import('../src/engine/silo');
    const a = analyse({ seed: 2026, retail: 900, rings: 10 });
    const prep = prepareSilos(a.ds);
    const s = siloStats(a.ds, prep, a.scored, TH);
    expect(s.avgBestShare).toBeLessThan(0.6);
    expect(s.victimsShared).toBeGreaterThan(s.victimsAlone * 2);
    expect(s.avgBanksPerRing).toBeGreaterThan(2);
  });

  it("hides other banks' accounts from a bank's own view", async () => {
    const { bankView } = await import('../src/engine/silo');
    const ds = generate({ seed: 4, retail: 300, rings: 4 });
    const v = bankView(ds, 'NWB');
    for (const t of v.txns) {
      if (t.from >= 0) expect(ds.accounts[t.from].bank).toBe('NWB');
      if (t.to >= 0) expect(ds.accounts[t.to].bank).toBe('NWB');
    }
  });
});

describe('golden hour', () => {
  it('alerts on most rings while most of the money is still inside', async () => {
    const { goldenHour } = await import('../src/engine/goldenHour');
    const a = analyse({ seed: 2026, retail: 900, rings: 10 });
    const rows = a.ds.rings.map((r) => goldenHour(a.ds, r.members, r.victims, TH));
    const alerted = rows.filter((g) => g.alertT !== null);
    expect(alerted.length).toBeGreaterThanOrEqual(8);
    for (const g of alerted) expect(g.alertT!).toBeGreaterThanOrEqual(g.firstVictimT);
    const lost = rows.reduce((s, g) => s + g.totalExited, 0);
    const stoppable = rows.reduce((s, g) => s + g.exitedAfterAlert, 0);
    expect(stoppable / lost).toBeGreaterThan(0.5);
  });
});
