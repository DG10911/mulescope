import { OUTSIDE, type Dataset, type Features } from './types';

const DAY = 1440;
/** A transfer out within this many minutes of money arriving counts as a relay hop. */
export const RELAY_WINDOW_MIN = 180;

export interface FeatureResult {
  features: Features[];
  /** For each txn id, the inbound txns whose money it forwarded within the relay window. */
  relayPrev: Map<number, number[]>;
  relayNext: Map<number, number[]>;
  /** For each account, txn ids of detected round-trip cycles it takes part in. */
  cycleTxns: Map<number, number[]>;
}

interface Lot {
  t: number;
  amt: number;
  orig: number;
  txn: number;
}

export function computeFeatures(ds: Dataset): FeatureResult {
  const { accounts, txns } = ds;
  const n = accounts.length;
  const byAcct: number[][] = Array.from({ length: n }, () => []);
  for (const t of txns) {
    if (t.from >= 0) byAcct[t.from].push(t.id);
    if (t.to >= 0) byAcct[t.to].push(t.id);
  }

  const relayPrev = new Map<number, number[]>();
  const relayNext = new Map<number, number[]>();
  const link = (from: number, to: number) => {
    if (!relayPrev.has(to)) relayPrev.set(to, []);
    relayPrev.get(to)!.push(from);
    if (!relayNext.has(from)) relayNext.set(from, []);
    relayNext.get(from)!.push(to);
  };

  const features: Features[] = new Array(n);
  for (let a = 0; a < n; a++) {
    const acct = accounts[a];
    const list = byAcct[a];
    let inAmt = 0,
      outAmt = 0,
      nIn = 0,
      nOut = 0,
      fw2 = 0,
      fw24 = 0,
      rapidCash = 0,
      crossOut = 0,
      structured = 0;
    const senders = new Map<number, number>();
    const receivers = new Set<number>();
    const receiverDays = new Map<number, Set<number>>();
    const receiverAmt = new Map<number, number>();
    const outDaySet = new Set<number>();
    const dwell: [number, number][] = [];
    const lots: Lot[] = [];
    let head = 0;
    let salary = false;

    for (const id of list) {
      const t = txns[id];
      if (t.to === a) {
        inAmt += t.amount;
        nIn++;
        if (t.from !== OUTSIDE) {
          senders.set(t.from, (senders.get(t.from) ?? 0) + 1);
          const s = accounts[t.from];
          if (s.kyc === 'business' && ds.windowDays - s.openedDay > 365 && t.amount >= 5000) salary = true;
        }
        lots.push({ t: t.t, amt: t.amount, orig: t.amount, txn: id });
      } else {
        outAmt += t.amount;
        nOut++;
        const day = Math.floor(t.t / DAY);
        outDaySet.add(day);
        if (t.to !== OUTSIDE) {
          receivers.add(t.to);
          if (!receiverDays.has(t.to)) receiverDays.set(t.to, new Set());
          receiverDays.get(t.to)!.add(day);
          receiverAmt.set(t.to, (receiverAmt.get(t.to) ?? 0) + t.amount);
          if (accounts[t.to].bank !== acct.bank) crossOut += t.amount;
        } else if (t.channel === 'EXT') crossOut += t.amount;

        // FIFO-match this outflow against money received earlier.
        let need = t.amount;
        let recent = 0;
        while (need > 0 && head < lots.length) {
          const lot = lots[head];
          const take = Math.min(lot.amt, need);
          const delay = t.t - lot.t;
          dwell.push([delay, take]);
          if (delay <= 120) fw2 += take;
          if (delay <= DAY) {
            fw24 += take;
            recent += take;
          }
          if (delay <= 360 && t.to === OUTSIDE) rapidCash += take;
          if (delay <= RELAY_WINDOW_MIN && take >= 1000 && take >= 0.25 * t.amount) link(lot.txn, id);
          lot.amt -= take;
          need -= take;
          if (lot.amt <= 0.5) head++;
        }
        if (t.amount >= 45000 && t.amount < 50000 && recent >= 0.5 * t.amount) structured++;
      }
    }

    // One-off senders: paid exactly once and never paid back.
    const oneOffTimes: number[] = [];
    for (const id of list) {
      const t = txns[id];
      if (t.to === a && t.from !== OUTSIDE && senders.get(t.from) === 1 && !receivers.has(t.from)) oneOffTimes.push(t.t);
    }
    let burst = 0;
    for (let i = 0, j = 0; i < oneOffTimes.length; i++) {
      while (oneOffTimes[i] - oneOffTimes[j] > DAY) j++;
      burst = Math.max(burst, i - j + 1);
    }

    let median = Infinity;
    if (dwell.length) {
      dwell.sort((x, y) => x[0] - y[0]);
      const total = dwell.reduce((s, d) => s + d[1], 0);
      let acc = 0;
      for (const [d, w] of dwell) {
        acc += w;
        if (acc >= total / 2) {
          median = d;
          break;
        }
      }
    }

    let repeatAmt = 0,
      cpAmt = 0;
    for (const [r, amt] of receiverAmt) {
      cpAmt += amt;
      if ((receiverDays.get(r)?.size ?? 0) >= 3) repeatAmt += amt;
    }

    const outDays = [...outDaySet].sort((x, y) => x - y);
    let cv = Infinity;
    if (outDays.length >= 4) {
      const gaps = outDays.slice(1).map((d, i) => d - outDays[i]);
      const mean = gaps.reduce((s, g) => s + g, 0) / gaps.length;
      const sd = Math.sqrt(gaps.reduce((s, g) => s + (g - mean) ** 2, 0) / gaps.length);
      cv = mean > 0 ? sd / mean : Infinity;
    }

    features[a] = {
      inAmt,
      outAmt,
      nIn,
      nOut,
      uniqueSenders: senders.size,
      uniqueReceivers: receivers.size,
      fast2h: inAmt ? fw2 / inAmt : 0,
      fast24h: inAmt ? fw24 / inAmt : 0,
      medianDwellMin: median,
      oneOffBurst: burst,
      chainLen: 0,
      inCycle: false,
      structuredSplits: structured,
      firstActiveDay: list.length ? Math.floor(txns[list[0]].t / DAY) : ds.windowDays,
      ageDays: ds.windowDays - acct.openedDay,
      crossBankOutShare: outAmt ? crossOut / outAmt : 0,
      rapidCashOut: inAmt ? rapidCash / inAmt : 0,
      repeatOutShare: cpAmt ? repeatAmt / cpAmt : 0,
      outCadenceCv: cv,
      outDays: outDays.length,
      salaryFromBusiness: salary,
    };
  }

  // Relay chains: longest run of rapid hops through each transaction.
  const m = txns.length;
  const down = new Int32Array(m).fill(1);
  const up = new Int32Array(m).fill(1);
  for (let i = 0; i < m; i++) {
    const prev = relayPrev.get(i);
    if (prev) for (const p of prev) down[i] = Math.max(down[i], down[p] + 1);
  }
  for (let i = m - 1; i >= 0; i--) {
    const next = relayNext.get(i);
    if (next) for (const s of next) up[i] = Math.max(up[i], up[s] + 1);
  }
  for (const [id] of relayPrev) {
    const t = txns[id];
    if (t.from < 0) continue;
    const len = down[id] + up[id] - 1;
    if (len > features[t.from].chainLen) features[t.from].chainLen = len;
  }

  // Round-trip cycles: follow relay hops and see whether money returns to where it started.
  const cycleTxns = new Map<number, number[]>();
  for (const [start] of relayNext) {
    const origin = txns[start].from;
    if (origin < 0) continue;
    const stack: { id: number; path: number[] }[] = [{ id: start, path: [start] }];
    let budget = 400;
    while (stack.length && budget-- > 0) {
      const { id, path } = stack.pop()!;
      const next = relayNext.get(id);
      if (!next) continue;
      for (const s of next) {
        const st = txns[s];
        if (path.length >= 7) continue;
        const p2 = [...path, s];
        if (st.to === origin) {
          for (const tid of p2) {
            const acc = txns[tid].from;
            if (acc < 0) continue;
            features[acc].inCycle = true;
            if (!cycleTxns.has(acc)) cycleTxns.set(acc, []);
            cycleTxns.get(acc)!.push(tid);
          }
        } else stack.push({ id: s, path: p2 });
      }
    }
  }

  return { features, relayPrev, relayNext, cycleTxns };
}
