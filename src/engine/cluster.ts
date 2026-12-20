import { likelyVictims, REASONS } from './score';
import type { BankId, Dataset, ReasonCode, Ring, Scored } from './types';

const TYPOLOGY_BY_CODE: [ReasonCode, string][] = [
  ['R04', 'Round-tripping'],
  ['R05', 'Structuring'],
  ['R06', 'Dormant reactivation'],
  ['R03', 'Layering chain'],
  ['R02', 'Collection (fan-in)'],
  ['R09', 'Cash-out'],
  ['R01', 'Pass-through'],
];

/** Groups flagged accounts that exchanged money into rings (connected components). */
export function detectRings(ds: Dataset, scored: Scored[], threshold: number): Ring[] {
  const flagged = new Set(scored.filter((s) => s.score >= threshold).map((s) => s.id));
  const parent = new Map<number, number>();
  const find = (x: number): number => {
    let r = x;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let c = x;
    while (parent.get(c) !== r) {
      const n = parent.get(c)!;
      parent.set(c, r);
      c = n;
    }
    return r;
  };
  for (const id of flagged) parent.set(id, id);
  const volume = new Map<number, number>();
  const times = new Map<number, [number, number]>();
  for (const t of ds.txns) {
    if (flagged.has(t.from) && flagged.has(t.to)) {
      const a = find(t.from);
      const b = find(t.to);
      if (a !== b) parent.set(a, b);
    }
  }
  for (const t of ds.txns) {
    if (flagged.has(t.from) && flagged.has(t.to)) {
      const r = find(t.from);
      volume.set(r, (volume.get(r) ?? 0) + t.amount);
      const span = times.get(r);
      times.set(r, span ? [Math.min(span[0], t.t), Math.max(span[1], t.t)] : [t.t, t.t]);
    }
  }
  const groups = new Map<number, number[]>();
  for (const id of flagged) {
    const r = find(id);
    if (!groups.has(r)) groups.set(r, []);
    groups.get(r)!.push(id);
  }
  const victims = likelyVictims(ds, scored, threshold);
  const rings: Ring[] = [];
  for (const [root, members] of groups) {
    const counts = new Map<ReasonCode, number>();
    for (const m of members) for (const r of scored[m].reasons) if (r.points > 0) counts.set(r.code, (counts.get(r.code) ?? 0) + 1);
    // The most specific typology seen in at least a third of members (or any member for loops/splits).
    let typology = 'Pass-through';
    for (const [code, name] of TYPOLOGY_BY_CODE) {
      const c = counts.get(code) ?? 0;
      const need = code === 'R04' || code === 'R05' || code === 'R06' ? 1 : Math.ceil(members.length / 3);
      if (c >= need) {
        typology = name;
        break;
      }
    }
    const v = new Set<number>();
    for (const m of members) for (const x of victims.get(m) ?? []) v.add(x);
    const span = times.get(root);
    let first = Infinity,
      last = 0;
    if (!span) {
      for (const t of ds.txns) if (t.from === members[0] || t.to === members[0]) {
        first = Math.min(first, t.t);
        last = Math.max(last, t.t);
      }
    }
    rings.push({
      id: 0,
      members: members.sort((a, b) => scored[b].score - scored[a].score),
      banks: [...new Set(members.map((m) => ds.accounts[m].bank))].sort() as BankId[],
      volume: volume.get(root) ?? 0,
      typology,
      maxScore: Math.max(...members.map((m) => scored[m].score)),
      firstT: span ? span[0] : first,
      lastT: span ? span[1] : last,
      victims: [...v],
    });
  }
  rings.sort((a, b) => b.members.length - a.members.length || b.maxScore - a.maxScore);
  rings.forEach((r, i) => (r.id = i + 1));
  return rings;
}

export const typologyHelp = (name: string) => {
  const entry = TYPOLOGY_BY_CODE.find(([, n]) => n === name);
  return entry ? REASONS[entry[0]].why : '';
};
