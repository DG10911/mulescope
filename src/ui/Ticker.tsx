import { useMemo } from 'react';
import type { Analysis } from '../engine/pipeline';
import { OUTSIDE, type Ring } from '../engine/types';
import { clock, compactInr } from './format';

/** A slow tape of transfers that touch flagged accounts, newest last. Pauses on hover. */
export default function Ticker({ a, threshold, rings, onSelectRing }: { a: Analysis; threshold: number; rings: Ring[]; onSelectRing: (id: number) => void }) {
  const items = useMemo(() => {
    const ringOf = new Map<number, Ring>();
    rings.forEach((r) => r.members.forEach((m) => ringOf.set(m, r)));
    return a.ds.txns
      .filter((t) => t.from >= 0 && a.scores[t.from] >= threshold && (t.to === OUTSIDE || a.scores[t.to] >= threshold))
      .slice(-36)
      .map((t) => ({ t, ring: ringOf.get(t.from) }));
  }, [a, threshold, rings]);
  if (!items.length) return null;
  const row = items.map(({ t, ring }) => (
    <button type="button" key={t.id} className="tick" onClick={() => ring && onSelectRing(ring.id)} tabIndex={-1}>
      <span className="tick-time">{clock(a.ds, t.t)}</span>
      <span>{a.ds.accounts[t.from].token}</span>
      <span className="tick-arrow">→</span>
      <span>{t.to === OUTSIDE ? (t.channel === 'CASH' ? 'cash' : 'overseas') : a.ds.accounts[t.to].token}</span>
      <b>{compactInr(t.amount)}</b>
      {ring && ring.members.length > 1 && <span className="tick-ring">{ring.typology}</span>}
    </button>
  ));
  return (
    <div className="ticker glass" aria-label="Recent transfers between flagged accounts">
      <span className="ticker-label">
        <span className="live-dot red" aria-hidden="true" /> Flagged transfers
      </span>
      <div className="ticker-window">
        <div className="ticker-track" style={{ animationDuration: `${items.length * 3.2}s` }}>
          {row}
          <span aria-hidden="true" className="ticker-dup">
            {row}
          </span>
        </div>
      </div>
    </div>
  );
}
