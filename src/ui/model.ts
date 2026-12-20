import type { Analysis } from '../engine/pipeline';
import { Rng } from '../engine/rng';
import type { LayoutInput } from './layout';

export interface Pair {
  from: number;
  to: number;
  amount: number;
  count: number;
}

export interface Model {
  pairs: Pair[];
  /** A sample of repeat relationships, drawn faintly for texture. */
  background: Pair[];
  /** Money each account sent out of the consortium (cash, overseas). */
  exitFlow: Map<number, number>;
  byAcct: number[][];
  drawOrder: number[];
  neighbours: (id: number) => Set<number>;
  layoutInput: LayoutInput;
}

export function buildModel(a: Analysis): Model {
  const { ds, scores } = a;
  const map = new Map<number, Pair>();
  const n = ds.accounts.length;
  const byAcct: number[][] = Array.from({ length: n }, () => []);
  const exitFlow = new Map<number, number>();
  for (const t of ds.txns) {
    if (t.from >= 0 && t.to < 0) exitFlow.set(t.from, (exitFlow.get(t.from) ?? 0) + t.amount);
    if (t.from >= 0) byAcct[t.from].push(t.id);
    if (t.to >= 0) byAcct[t.to].push(t.id);
    if (t.from < 0 || t.to < 0) continue;
    const k = t.from * n + t.to;
    const p = map.get(k);
    if (p) {
      p.amount += t.amount;
      p.count++;
    } else map.set(k, { from: t.from, to: t.to, amount: t.amount, count: 1 });
  }
  const pairs = [...map.values()];
  const rng = new Rng(ds.seed);
  const repeat = pairs.filter((p) => p.count >= 3);
  const background = rng.sample(repeat, 2600);

  const cache = new Map<number, Set<number>>();
  const neighbours = (id: number) => {
    let s = cache.get(id);
    if (!s) {
      s = new Set<number>();
      for (const tid of byAcct[id]) {
        const t = ds.txns[tid];
        if (t.from >= 0) s.add(t.from);
        if (t.to >= 0) s.add(t.to);
      }
      cache.set(id, s);
    }
    return s;
  };

  // Links that shape the layout: risky money flows, plus repeat relationships.
  const bankIndex = new Map(ds.banks.map((b, i) => [b.id, i]));
  // Only risky flows shape the layout; everything else stays in its bank's territory.
  const links = pairs
    .filter((p) => scores[p.from] >= 20 && scores[p.to] >= 20)
    .map((p) => ({ source: p.from, target: p.to, w: 1 }));
  const layoutInput: LayoutInput = {
    banks: ds.banks.length,
    seed: ds.seed,
    nodes: ds.accounts.map((acc) => {
      const f = a.scored[acc.id].features;
      const v = Math.sqrt(f.inAmt + f.outAmt);
      return {
        id: acc.id,
        bank: bankIndex.get(acc.bank)!,
        business: acc.kyc === 'business',
        r: acc.kyc === 'business' ? Math.min(9, 3.5 + v / 900) : Math.min(6, 2 + v / 400),
      };
    }),
    links,
  };

  const drawOrder = ds.accounts.map((x) => x.id).sort((x, y) => scores[x] - scores[y]);
  return { pairs, background, exitFlow, byAcct, drawOrder, neighbours, layoutInput };
}
