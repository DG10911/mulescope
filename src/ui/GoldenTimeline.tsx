import { motion } from 'framer-motion';
import { useMemo } from 'react';
import type { GoldenHour } from '../engine/goldenHour';
import { OUTSIDE, type Dataset, type Ring } from '../engine/types';
import { clock, compactInr } from './format';

const dur = (m: number) => (m < 90 ? `${Math.round(m)} minutes` : `${(m / 60).toFixed(1)} hours`);

/** Victim payments above the line, money leaving below, and the moment the alert fired. */
export default function GoldenTimeline({ ds, ring, g }: { ds: Dataset; ring: Ring; g: GoldenHour }) {
  const { pays, exits, t0, t1 } = useMemo(() => {
    const set = new Set(ring.members);
    const vset = new Set(ring.victims);
    const pays = ds.txns.filter((t) => vset.has(t.from) && set.has(t.to));
    const exits = ds.txns.filter((t) => set.has(t.from) && t.to === OUTSIDE && t.t >= g.firstVictimT - 60);
    const last = Math.max(g.alertT ?? 0, ...exits.map((t) => t.t), ...pays.map((t) => t.t));
    const t0 = g.firstVictimT - 30;
    return { pays, exits, t0, t1: Math.max(t0 + 120, last + 30) };
  }, [ds, ring, g]);
  const W = 340,
    H = 86,
    mid = 46;
  const x = (t: number) => 6 + ((t - t0) / (t1 - t0)) * (W - 12);
  const maxAmt = Math.max(1, ...pays.map((t) => t.amount), ...exits.map((t) => t.amount));
  const h = (amt: number) => Math.max(4, Math.sqrt(amt / maxAmt) * 32);
  const share = g.totalExited ? g.exitedAfterAlert / g.totalExited : 0;

  return (
    <div className="golden">
      {g.alertT === null ? (
        <p className="golden-lede">This ring never crossed the alert threshold. Lower the threshold to see when it would have fired.</p>
      ) : (
        <p className="golden-lede">
          The alert fired <b>{dur(g.minutesToAlert!)}</b> after the first scam payment. At that moment <b className="gold">{compactInr(g.exitedAfterAlert)}</b> had not yet left the ring: {Math.round(share * 100)}% of what it
          eventually cashed out.
        </p>
      )}
      <svg viewBox={`0 0 ${W} ${H + 16}`} role="img" aria-label="Timeline of victim payments, the alert, and money leaving the ring">
        {g.alertT !== null && <rect x={x(g.alertT)} y={4} width={Math.max(0, W - 6 - x(g.alertT))} height={H - 8} fill="rgba(246,195,91,0.07)" rx={4} />}
        <line x1={6} x2={W - 6} y1={mid} y2={mid} stroke="rgba(160,180,255,0.2)" />
        {pays.map((t, i) => (
          <motion.rect
            key={`p${t.id}`}
            x={x(t.t) - 1.5}
            width={3}
            rx={1.5}
            fill="#ffc29a"
            initial={{ y: mid, height: 0 }}
            animate={{ y: mid - 4 - h(t.amount), height: h(t.amount) }}
            transition={{ delay: 0.1 + i * 0.03, duration: 0.4 }}
          >
            <title>{`${clock(ds, t.t)}: victim paid ${compactInr(t.amount)}`}</title>
          </motion.rect>
        ))}
        {exits.map((t, i) => (
          <motion.rect
            key={`e${t.id}`}
            x={x(t.t) - 1.5}
            width={3}
            rx={1.5}
            y={mid + 4}
            fill={g.alertT !== null && t.t > g.alertT ? '#f6c35b' : '#ff4b5c'}
            initial={{ height: 0 }}
            animate={{ height: h(t.amount) }}
            transition={{ delay: 0.3 + i * 0.03, duration: 0.4 }}
          >
            <title>{`${clock(ds, t.t)}: ${compactInr(t.amount)} ${t.channel === 'CASH' ? 'withdrawn as cash' : 'sent overseas'}`}</title>
          </motion.rect>
        ))}
        {g.alertT !== null && (
          <g>
            <motion.line x1={x(g.alertT)} x2={x(g.alertT)} y1={2} y2={H - 2} stroke="#ff2e4d" strokeWidth={2} initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} />
            <text x={x(g.alertT) + 4} y={12} className="golden-alert">
              Alert {clock(ds, g.alertT).split(', ')[1]}
            </text>
          </g>
        )}
        <text x={6} y={H + 12} className="axis">
          {clock(ds, t0)}
        </text>
        <text x={W - 6} y={H + 12} textAnchor="end" className="axis">
          {clock(ds, t1)}
        </text>
      </svg>
      <p className="chart-key">
        <span>
          <i style={{ background: '#ffc29a' }} /> Victim payments
        </span>
        <span>
          <i style={{ background: '#ff4b5c' }} /> Left before alert
        </span>
        <span>
          <i style={{ background: '#f6c35b' }} /> Could have been frozen
        </span>
      </p>
    </div>
  );
}
