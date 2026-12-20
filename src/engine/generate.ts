import { fnv1a, Rng } from './rng';
import {
  OUTSIDE,
  type Account,
  type AccountKind,
  type Bank,
  type BankId,
  type Channel,
  type Dataset,
  type PlantedRing,
  type Txn,
  type Typology,
} from './types';

export interface GenConfig {
  seed: number;
  /** Number of ordinary retail customers across the five banks. */
  retail: number;
  /** Number of planted mule rings. */
  rings: number;
}

export const DEFAULT_CONFIG: GenConfig = { seed: 2026, retail: 900, rings: 10 };

export const BANKS: Bank[] = [
  { id: 'NWB', name: 'Northwind Bank' },
  { id: 'KCB', name: 'Kestrel Co-op Bank' },
  { id: 'TRB', name: 'Tamarind Rural Bank' },
  { id: 'MPB', name: 'Meridian Payments Bank' },
  { id: 'BSF', name: 'Banyan Small Finance' },
];
const BANK_IDS = BANKS.map((b) => b.id);
const BANK_WEIGHTS = [0.3, 0.2, 0.15, 0.2, 0.15];

export const WINDOW_DAYS = 30;
const DAY = 1440;
const HOUR = 60;
const END = WINDOW_DAYS * DAY - 1;

const MERCHANT_TYPES = [
  'Kirana store',
  'Pharmacy',
  'Fuel station',
  'Restaurant',
  'Mobile recharge shop',
  'Clothing store',
  'Hardware store',
  'Bakery',
  'Vegetable vendor',
  'Coaching centre',
];

/** Typology mix used when planting rings, in order. */
const TYPOLOGY_CYCLE: Typology[] = [
  'fan_in',
  'layering',
  'structuring',
  'cycle',
  'dormant',
  'low_slow',
  'fan_in',
  'layering',
  'structuring',
  'cycle',
  'low_slow',
  'dormant',
];

export function generate(cfg: GenConfig = DEFAULT_CONFIG): Dataset {
  const rng = new Rng(cfg.seed);
  const accounts: Account[] = [];
  const raw: Omit<Txn, 'id'>[] = [];
  const salt = `consortium-salt-${cfg.seed}`;

  const add = (
    kind: AccountKind,
    bank: BankId,
    openedDay: number,
    desc: string,
    extra: Partial<Account> = {},
  ): Account => {
    const id = accounts.length;
    const h = fnv1a(`${salt}:${bank}:${id}`).toString(16).padStart(8, '0').slice(0, 6).toUpperCase();
    const a: Account = {
      id,
      token: `${bank}-${h}`,
      bank,
      kind,
      kyc: kind === 'retail' || kind === 'mule' || kind === 'collector' ? 'individual' : 'business',
      openedDay,
      desc,
      label: kind === 'mule' || kind === 'collector' ? 1 : 0,
      ...extra,
    };
    accounts.push(a);
    return a;
  };

  const tx = (from: number, to: number, amount: number, t: number, channel?: Channel) => {
    const amt = Math.max(1, Math.round(amount));
    const time = Math.max(0, Math.min(END, Math.round(t)));
    raw.push({ from, to, amount: amt, t: time, channel: channel ?? (amt > 100000 ? 'NEFT' : amt > 20000 ? 'IMPS' : 'UPI') });
  };

  const randBank = () => rng.weighted(BANK_IDS, BANK_WEIGHTS);
  const otherBank = (b: BankId) => rng.pick(BANK_IDS.filter((x) => x !== b));
  /** A time of day between the given hours on the given day. */
  const at = (day: number, h0 = 8, h1 = 22) => day * DAY + rng.float(h0 * HOUR, h1 * HOUR);

  // ---------- Legitimate institutions ----------
  const employers = Array.from({ length: 8 }, (_, i) =>
    add('employer', randBank(), -rng.int(800, 4000), `Employer ${String.fromCharCode(65 + i)} (payroll)`, {
      lookAlike: 'Payroll: pays dozens of people in one batch',
    }),
  );
  const merchants = Array.from({ length: 42 }, (_, i) =>
    add('merchant', randBank(), -rng.int(400, 5000), MERCHANT_TYPES[i % MERCHANT_TYPES.length], {
      lookAlike: i < 6 ? 'Busy merchant: hundreds of one-off payers' : undefined,
    }),
  );
  const utility = add('merchant', 'NWB', -6000, 'Electricity board', { lookAlike: 'Utility biller: fan-in from most customers' });
  const travel = add('merchant', 'KCB', -2200, 'Travel agency');
  const wholesalers = Array.from({ length: 5 }, () => add('merchant', randBank(), -rng.int(1500, 6000), 'Wholesale supplier'));
  const aggregators = [
    add('aggregator', 'MPB', -2600, 'Payment aggregator', {
      lookAlike: 'Settles almost everything it receives to merchants every day',
    }),
    add('aggregator', 'NWB', -1900, 'Payment aggregator', {
      lookAlike: 'Settles almost everything it receives to merchants every day',
    }),
  ];

  // ---------- Retail customers ----------
  const retail: Account[] = [];
  for (let i = 0; i < cfg.retail; i++) {
    const isNew = rng.chance(0.07);
    const opened = isNew ? -rng.int(10, 85) : -rng.int(120, 4000);
    retail.push(add('retail', randBank(), opened, isNew ? 'New customer (student)' : 'Retail customer'));
  }

  interface Profile {
    employer: Account | null;
    gig: boolean;
    salary: number;
    favorites: Account[];
    friends: Account[];
    landlord: Account | null;
    rent: number;
    activity: number;
  }
  const profiles = new Map<number, Profile>();
  const landlords = rng.sample(retail, Math.round(cfg.retail * 0.06));
  landlords.forEach((l) => (l.desc = 'Landlord (rent receiver)'));
  for (const r of retail) {
    const employed = rng.chance(0.68);
    const p: Profile = {
      employer: employed ? rng.pick(employers) : null,
      gig: !employed && rng.chance(0.55),
      salary: Math.round(Math.min(160000, Math.max(9000, rng.logNormal(26000, 0.5)))),
      favorites: rng.sample(merchants, rng.int(3, 7)),
      friends: [],
      landlord: rng.chance(0.4) ? rng.pick(landlords) : null,
      rent: Math.round(rng.float(4000, 22000) / 100) * 100,
      activity: rng.float(0.35, 0.95),
    };
    if (p.landlord?.id === r.id) p.landlord = null;
    if (p.gig) r.desc = 'Gig worker';
    profiles.set(r.id, p);
  }
  // Friendship ties, biased toward the same bank.
  for (const r of retail) {
    const p = profiles.get(r.id)!;
    const n = rng.int(2, 5);
    for (let k = 0; k < n; k++) {
      const sameBank = rng.chance(0.55);
      const pool = sameBank ? retail.filter((x) => x.bank === r.bank) : retail;
      const f = rng.pick(pool);
      if (f.id !== r.id && !p.friends.includes(f)) {
        p.friends.push(f);
        profiles.get(f.id)!.friends.push(r);
      }
    }
  }

  // Legitimate look-alikes among retail customers.
  const special = new Set<number>();
  const takeRetail = (n: number) => {
    const out: Account[] = [];
    const pool = rng.shuffle(retail.filter((r) => !special.has(r.id) && !landlords.includes(r)));
    for (const r of pool) {
      if (out.length >= n) break;
      special.add(r.id);
      out.push(r);
    }
    return out;
  };
  const tutors = takeRetail(12);
  tutors.forEach((t) => {
    t.desc = 'Home tutor (collects monthly fees)';
    t.lookAlike = 'Fan-in: many small payers in the first days of the month';
  });
  const organisers = takeRetail(16);
  organisers.forEach((o) => {
    o.desc = 'Trip organiser (collects from friends)';
    o.lookAlike = 'Collects from friends and pays a travel agency within hours';
  });
  const roommates = Array.from({ length: 10 }, () => takeRetail(3));
  roommates.flat().forEach((r) => {
    r.desc = 'Shares a flat (splits rent)';
    r.lookAlike = 'Money goes around in a circle between flatmates';
  });
  const bigSpenders = takeRetail(8);
  bigSpenders.forEach((b) => {
    b.desc = 'High-value customer';
    b.lookAlike = 'Moves large sums, including just under ₹50,000';
  });

  // Daily aggregator collections, settled next morning to merchants.
  const aggBuckets = aggregators.map(() => new Map<number, Map<number, number>>());

  // ---------- Legitimate activity ----------
  for (const e of employers) {
    // Client payments that fund payroll arrive over the month.
    const n = rng.int(3, 5);
    for (let k = 0; k < n; k++) tx(OUTSIDE, e.id, rng.float(3, 9) * 100000, at(rng.int(3, 27), 10, 17), 'NEFT');
  }
  for (const r of retail) {
    const p = profiles.get(r.id)!;
    if (p.employer) {
      // Salary batch on day 0 morning: all transfers within ~40 minutes.
      tx(p.employer.id, r.id, p.salary, 9 * HOUR + rng.float(0, 40), p.salary > 100000 ? 'NEFT' : 'IMPS');
    }
    if (p.landlord) tx(r.id, p.landlord.id, p.rent, at(rng.int(1, 5)));
    tx(r.id, utility.id, rng.float(400, 3200), at(rng.int(4, 12)));
    for (let d = 0; d < WINDOW_DAYS; d++) {
      if (rng.chance(p.activity)) {
        const n = rng.int(1, 3);
        for (let k = 0; k < n; k++) {
          const m = rng.chance(0.85) ? rng.pick(p.favorites) : rng.pick(merchants);
          const amt = Math.min(6000, rng.logNormal(320, 0.8));
          const t = at(d);
          // Some payments go through an aggregator, which settles to the merchant next day.
          if (rng.chance(0.35)) {
            const ai = m.id % 2;
            tx(r.id, aggregators[ai].id, amt, t, 'UPI');
            const bucket = aggBuckets[ai];
            if (!bucket.has(d)) bucket.set(d, new Map());
            const dm = bucket.get(d)!;
            dm.set(m.id, (dm.get(m.id) ?? 0) + amt);
          } else tx(r.id, m.id, amt, t, 'UPI');
        }
      }
      if (p.friends.length && rng.chance(0.07)) tx(r.id, rng.pick(p.friends).id, rng.logNormal(900, 0.7), at(d));
      if (p.gig && rng.chance(0.7)) tx(rng.pick(aggregators).id, r.id, rng.float(350, 1600), at(d, 18, 23), 'IMPS');
      if (rng.chance(0.09)) tx(r.id, OUTSIDE, Math.round(rng.float(5, 100)) * 100, at(d), 'CASH');
    }
    if (!p.employer && !p.gig) {
      // Self-employed: irregular income from outside the consortium.
      const n = rng.int(2, 6);
      for (let k = 0; k < n; k++) tx(OUTSIDE, r.id, rng.logNormal(7000, 0.6), at(rng.int(0, 29)), 'IMPS');
    }
  }
  // Aggregator settlement: next day 10:00–10:20, minus a 1.5% fee.
  aggBuckets.forEach((bucket, ai) => {
    for (const [d, dm] of bucket) {
      if (d + 1 >= WINDOW_DAYS) continue;
      for (const [mid, amt] of dm) tx(aggregators[ai].id, mid, amt * 0.985, (d + 1) * DAY + 10 * HOUR + rng.float(0, 20), 'NEFT');
    }
  });
  // Merchants pay a wholesaler every week on a fixed weekday, and sweep some cash.
  for (const m of [...merchants, travel]) {
    const supplier = rng.pick(wholesalers);
    const weekday = rng.int(0, 6);
    for (let d = weekday; d < WINDOW_DAYS; d += 7) {
      tx(m.id, supplier.id, rng.float(15000, 60000), at(d, 11, 13), 'NEFT');
      if (rng.chance(0.5)) tx(m.id, OUTSIDE, rng.float(5000, 20000), at(d, 18, 20), 'CASH');
    }
  }
  for (const w of wholesalers) for (let d = 3; d < WINDOW_DAYS; d += 7) tx(w.id, OUTSIDE, rng.float(1.5, 4) * 100000, at(d, 12, 14), 'EXT');
  tx(utility.id, OUTSIDE, 2500000, at(15, 12, 13), 'EXT');

  // Tutors: fees from 10–25 students over days 1–5, spent slowly over the month.
  for (const t of tutors) {
    const students = rng.sample(retail.filter((r) => r.id !== t.id), rng.int(10, 25));
    for (const s of students) tx(s.id, t.id, Math.round(rng.float(8, 30)) * 100, at(rng.int(1, 5)));
  }
  // Trip organisers: 5–8 friends pay within a day; the organiser pays a travel agency within hours.
  for (const o of organisers) {
    const day = rng.int(2, 26);
    const pool = profiles.get(o.id)!.friends.concat(rng.sample(retail, 6)).filter((x) => x.id !== o.id);
    const payers = rng.sample(pool, rng.int(5, 11));
    let total = 0;
    let last = 0;
    for (const f of payers) {
      const amt = Math.round(rng.float(30, 80)) * 100;
      const t = at(day, 9, 14);
      total += amt;
      last = Math.max(last, t);
      tx(f.id, o.id, amt, t);
    }
    tx(o.id, travel.id, total * rng.float(0.9, 1.0), last + rng.float(40, 300), 'IMPS');
  }
  // Flatmates: rent share goes around the triangle every few days.
  for (const [a, b, c] of roommates) {
    for (let d = rng.int(0, 4); d < WINDOW_DAYS; d += rng.int(5, 9)) {
      const amt = rng.float(1500, 6000);
      tx(a.id, b.id, amt, at(d));
      tx(b.id, c.id, amt * rng.float(0.8, 1.1), at(Math.min(29, d + rng.int(0, 2))));
      tx(c.id, a.id, amt * rng.float(0.8, 1.1), at(Math.min(29, d + rng.int(1, 3))));
    }
  }
  // High-value customers: big inflows, occasional transfers just under ₹50,000, spread over days.
  for (const b of bigSpenders) {
    tx(OUTSIDE, b.id, rng.float(3, 8) * 100000, at(rng.int(0, 4), 10, 16), 'NEFT');
    const n = rng.int(3, 5);
    for (let k = 0; k < n; k++) tx(b.id, rng.pick([...wholesalers, travel, ...retail]).id, rng.float(45000, 49900), at(rng.int(5, 29)), 'IMPS');
  }

  // ---------- Planted mule rings ----------
  const rings: PlantedRing[] = [];
  const victimPool = rng.shuffle(retail.filter((r) => !special.has(r.id) && !landlords.includes(r)));
  let victimCursor = 0;
  const takeVictims = (n: number) => {
    const v = victimPool.slice(victimCursor, victimCursor + n);
    victimCursor += n;
    return v;
  };
  const scamAmount = () => Math.round(Math.min(49000, rng.logNormal(14000, 0.55)) / 100) * 100;

  for (let ri = 0; ri < cfg.rings; ri++) {
    const typology = TYPOLOGY_CYCLE[ri % TYPOLOGY_CYCLE.length];
    const ring: PlantedRing = { id: ri, typology, members: [], victims: [], startDay: 0 };
    const mule = (desc: string, bank: BankId, opts: { old?: boolean; kind?: AccountKind; cover?: boolean } = {}) => {
      const a = add(opts.kind ?? 'mule', bank, opts.old ? -rng.int(400, 1500) : -rng.int(8, 75), desc, {
        typology,
        ringId: ri,
      });
      ring.members.push(a.id);
      if (opts.cover !== false) {
        // Light cover activity so the account is not empty apart from the scheme.
        const n = rng.int(2, 7);
        for (let k = 0; k < n; k++) tx(a.id, rng.pick(merchants).id, rng.logNormal(300, 0.6), at(rng.int(0, 29)), 'UPI');
        if (rng.chance(0.5)) tx(OUTSIDE, a.id, rng.float(2000, 9000), at(rng.int(0, 10)), 'CASH');
      }
      return a;
    };
    /** Victims pay into `target` over `spanH` hours starting at `t0`; returns each payment. */
    const scam = (target: Account, n: number, t0: number, spanH: number) => {
      const vs = takeVictims(n);
      ring.victims.push(...vs.map((v) => v.id));
      return vs
        .map((v) => {
          const amt = scamAmount();
          const t = t0 + rng.float(0, spanH * HOUR);
          tx(v.id, target.id, amt, t, amt > 20000 ? 'IMPS' : 'UPI');
          return { t, amt };
        })
        .sort((a, b) => a.t - b.t);
    };
    /** Forward accumulated inflows in batches once enough has arrived. */
    const relay = (from: Account, to: Account, inflows: { t: number; amt: number }[], keep: [number, number], delayMin: [number, number], batch = 35000) => {
      const outs: { t: number; amt: number }[] = [];
      let acc = 0;
      let lastT = 0;
      inflows.forEach((f, i) => {
        acc += f.amt;
        lastT = f.t;
        if (acc >= batch || i === inflows.length - 1) {
          const amt = acc * rng.float(keep[0], keep[1]);
          const t = lastT + rng.float(delayMin[0], delayMin[1]);
          tx(from.id, to.id, amt, t);
          outs.push({ t, amt });
          acc = 0;
        }
      });
      return outs;
    };
    const cashOut = (from: Account, inflows: { t: number; amt: number }[], delayMin: [number, number]) => {
      for (const f of inflows) {
        let left = f.amt * rng.float(0.9, 0.99);
        let t = f.t + rng.float(delayMin[0], delayMin[1]);
        while (left > 500) {
          const ext = rng.chance(0.35);
          const amt = ext ? left : Math.min(left, Math.round(rng.float(10, 25)) * 1000);
          tx(from.id, OUTSIDE, amt, t, ext ? 'EXT' : 'CASH');
          left -= amt;
          t += rng.float(3, 25);
        }
      }
    };

    const startDay = typology === 'dormant' ? rng.int(19, 26) : rng.int(2, 25);
    ring.startDay = startDay;
    const t0 = at(startDay, 9, 13);
    const b0 = randBank();

    if (typology === 'fan_in' || typology === 'dormant') {
      const old = typology === 'dormant';
      const nCollect = rng.int(1, 2);
      const second = mule('Second-level mule', otherBank(b0));
      const collector = mule('Cash-out collector', otherBank(second.bank), { kind: 'collector' });
      const toSecond: { t: number; amt: number }[] = [];
      for (let c = 0; c < nCollect; c++) {
        const m = mule(old ? 'Dormant account, reactivated' : 'Collection mule', c === 0 ? b0 : otherBank(b0), { old, cover: !old });
        const ins = scam(m, rng.int(6, 13), t0 + c * rng.float(0, 120), rng.float(3, 10));
        toSecond.push(...relay(m, second, ins, [0.93, 0.98], [8, 55]));
      }
      toSecond.sort((a, b) => a.t - b.t);
      const toCollector = relay(second, collector, toSecond, [0.95, 0.99], [15, 90], 60000);
      cashOut(collector, toCollector, [20, 150]);
    } else if (typology === 'layering') {
      const entry = mule('Entry mule', b0);
      const ins = scam(entry, rng.int(4, 8), t0, rng.float(2, 6));
      const hops = rng.int(4, 6);
      let prev = entry;
      let flows = ins;
      let bank = b0;
      for (let h = 0; h < hops; h++) {
        bank = otherBank(bank);
        if (h === 1) {
          // Split into two branches that merge at the next hop.
          const a = mule('Layering hop (split)', bank);
          const b = mule('Layering hop (split)', otherBank(bank));
          const half = flows.map((f) => ({ t: f.t, amt: f.amt / 2 }));
          const fa = relay(prev, a, half, [0.97, 0.995], [5, 60], 50000);
          const fb = relay(prev, b, half, [0.97, 0.995], [5, 60], 50000);
          const merge = mule('Layering hop (merge)', otherBank(bank));
          const ma = relay(a, merge, fa, [0.97, 0.995], [10, 90], 1);
          const mb = relay(b, merge, fb, [0.97, 0.995], [10, 90], 1);
          flows = [...ma, ...mb].sort((x, y) => x.t - y.t);
          prev = merge;
          h++;
          continue;
        }
        const next = mule('Layering hop', bank);
        flows = relay(prev, next, flows, [0.96, 0.995], [5, 120], 60000);
        prev = next;
      }
      // Exit to an account outside the consortium (e.g. an overseas exchange).
      for (const f of flows) tx(prev.id, OUTSIDE, f.amt * 0.99, f.t + rng.float(10, 90), 'EXT');
    } else if (typology === 'structuring') {
      const hub = mule('Structuring hub', b0);
      const vs = takeVictims(rng.int(2, 3));
      ring.victims.push(...vs.map((v) => v.id));
      let total = 0;
      let t = t0;
      for (const v of vs) {
        const amt = Math.round(rng.float(1.5, 4) * 1000) * 100;
        total += amt;
        t += rng.float(10, 120);
        tx(v.id, hub.id, amt, t, 'NEFT');
      }
      const nSecond = Math.min(rng.int(5, 8), Math.floor((total * 0.95) / 49900));
      const seconds = Array.from({ length: nSecond }, () => mule('Second-level mule', otherBank(hub.bank)));
      let left = total * rng.float(0.95, 0.99);
      let st = t + rng.float(30, 240);
      const received = new Map<number, { t: number; amt: number }[]>();
      let turn = 0;
      while (left > 45000) {
        const amt = rng.float(45000, 49900);
        const s = turn < seconds.length ? seconds[turn] : rng.pick(seconds);
        turn++;
        tx(hub.id, s.id, amt, st, 'IMPS');
        if (!received.has(s.id)) received.set(s.id, []);
        received.get(s.id)!.push({ t: st, amt });
        left -= amt;
        st += rng.float(4, 30);
      }
      for (const s of seconds) cashOut(s, received.get(s.id) ?? [], [30, 300]);
    } else if (typology === 'cycle') {
      const n = rng.int(4, 5);
      const loop: Account[] = [];
      let bank = b0;
      for (let k = 0; k < n; k++) {
        loop.push(mule('Round-trip mule', bank));
        bank = otherBank(bank);
      }
      const ins = scam(loop[0], rng.int(4, 7), t0, rng.float(2, 5));
      let amt = ins.reduce((s, f) => s + f.amt, 0) * 0.98;
      let t = ins[ins.length - 1].t + rng.float(15, 60);
      const laps = rng.int(2, 3);
      for (let lap = 0; lap < laps; lap++) {
        for (let k = 0; k < n; k++) {
          const from = loop[k];
          const to = loop[(k + 1) % n];
          tx(from.id, to.id, amt, t);
          amt *= rng.float(0.97, 0.995);
          t += rng.float(20, 150);
        }
      }
      tx(loop[0].id, OUTSIDE, amt * 0.98, t + rng.float(20, 90), 'EXT');
    } else if (typology === 'low_slow') {
      // Harder case: slow forwarding, rounded amounts, more normal-looking cover activity.
      const k = rng.int(2, 3);
      const collector = mule('Collector (slow)', otherBank(b0), { kind: 'collector' });
      for (let c = 0; c < k; c++) {
        const m = mule('Low-and-slow mule', c === 0 ? b0 : otherBank(b0));
        for (let d = 0; d < WINDOW_DAYS; d++) if (rng.chance(0.6)) tx(m.id, rng.pick(merchants).id, rng.logNormal(350, 0.7), at(d), 'UPI');
        const nV = rng.int(4, 7);
        const ins: { t: number; amt: number }[] = [];
        for (let j = 0; j < nV; j++) {
          const day = Math.min(29, startDay + Math.floor(j * rng.float(0.8, 1.6)));
          ins.push(...scam(m, 1, at(day), 4));
        }
        let held = 0;
        ins.forEach((f, j) => {
          held += f.amt;
          if (j % 2 === 1 || j === ins.length - 1) {
            const amt = Math.round((held * rng.float(0.7, 0.85)) / 1000) * 1000;
            tx(m.id, collector.id, amt, f.t + rng.float(30, 70) * HOUR, 'IMPS');
            held = 0;
          }
        });
      }
      for (let d = startDay + 2; d < WINDOW_DAYS; d += rng.int(2, 4)) tx(collector.id, OUTSIDE, Math.round(rng.float(10, 30)) * 1000, at(d), 'CASH');
    }
    rings.push(ring);
  }

  raw.sort((a, b) => a.t - b.t);
  const txns: Txn[] = raw.map((t, i) => ({ id: i, ...t }));
  return {
    seed: cfg.seed,
    banks: BANKS,
    accounts,
    txns,
    rings,
    windowDays: WINDOW_DAYS,
    windowStart: '2026-11-01',
  };
}
