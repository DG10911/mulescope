import { motion } from 'framer-motion';
import type { Analysis } from '../engine/pipeline';
import type { Ring } from '../engine/types';
import { BANK_COLORS, clock, compactInr, TYPOLOGY_NAMES } from './format';

interface Props {
  a: Analysis;
  rings: Ring[];
  selected: number | null;
  reveal: boolean;
  onSelect: (id: number | null) => void;
  empty?: string;
}

function MiniScore({ score }: { score: number }) {
  const R = 15;
  const C = 2 * Math.PI * R;
  return (
    <span className="mini-score">
      <svg viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r={R} fill="none" stroke="rgba(160,180,255,0.12)" strokeWidth="3.5" />
        <circle
          cx="20"
          cy="20"
          r={R}
          fill="none"
          stroke={score >= 90 ? '#ff2e4d' : score >= 70 ? '#ff4b5c' : '#ff8e3c'}
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={`${(C * score) / 100} ${C}`}
          transform="rotate(-90 20 20)"
        />
      </svg>
      <span>{score}</span>
    </span>
  );
}

export default function RingList({ a, rings, selected, reveal, onSelect, empty }: Props) {
  const groups = rings.filter((r) => r.members.length > 1);
  const singles = rings.filter((r) => r.members.length === 1);
  if (!rings.length) return <p className="empty">{empty ?? 'No account scores above the threshold. Lower the threshold to see weaker signals.'}</p>;
  const card = (r: Ring, i: number) => {
    const planted = new Set(r.members.map((m) => a.ds.accounts[m].ringId).filter((x) => x !== undefined));
    const legit = r.members.filter((m) => a.ds.accounts[m].label === 0).length;
    const single = r.members.length === 1;
    return (
      <motion.li key={r.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 10) * 0.04 }}>
        <button type="button" className="ring-card" aria-pressed={selected === r.id} onClick={() => onSelect(selected === r.id ? null : r.id)}>
          <MiniScore score={r.maxScore} />
          <span className="ring-body">
            <span className="ring-title">{single ? a.ds.accounts[r.members[0]].token : r.typology}</span>
            <span className="ring-meta">
              {single ? r.typology : `Ring ${r.id}, ${r.members.length} accounts`}
              {r.volume > 0 && `, ${compactInr(r.volume)}`}
            </span>
            <span className="ring-foot">
              <span className="bank-dots" aria-label={`Banks: ${r.banks.join(', ')}`}>
                {a.ds.banks.map((b) => (
                  <i key={b.id} className={r.banks.includes(b.id) ? 'on' : ''} style={{ ['--bank' as string]: BANK_COLORS[b.id] }} />
                ))}
              </span>
              <span className="ring-when">{clock(a.ds, r.firstT)}</span>
              {r.victims.length > 0 && <span className="victim-badge">{r.victims.length} victims</span>}
            </span>
            {reveal && (
              <span className={legit ? 'ring-truth warn' : 'ring-truth'}>
                {legit === r.members.length
                  ? `False alarm: ${a.ds.accounts[r.members[0]].desc.toLowerCase()}`
                  : `Planted ${[...planted].map((p) => TYPOLOGY_NAMES[a.ds.rings[p as number].typology].toLowerCase()).join(', ')}${legit ? `, plus ${legit} legitimate` : ''}`}
              </span>
            )}
          </span>
        </button>
      </motion.li>
    );
  };
  return (
    <div className="ring-scroll">
      <ul className="ring-list">{groups.map(card)}</ul>
      {singles.length > 0 && (
        <>
          <h3 className="sub">Single accounts</h3>
          <ul className="ring-list">{singles.map((r, i) => card(r, i + groups.length))}</ul>
        </>
      )}
    </div>
  );
}
