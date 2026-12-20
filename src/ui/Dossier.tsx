import { AnimatePresence, motion } from 'framer-motion';
import { useMemo } from 'react';
import { typologyHelp } from '../engine/cluster';
import type { Analysis } from '../engine/pipeline';
import type { GoldenHour } from '../engine/goldenHour';
import { REASONS } from '../engine/score';
import { OUTSIDE, type Reason, type Ring } from '../engine/types';
import { BANK_COLORS, clock, compactInr, inr, publicKind, TYPOLOGY_NAMES } from './format';
import GoldenTimeline from './GoldenTimeline';
import Review, { type Decision } from './Review';
import type { Model } from './model';

interface Props {
  a: Analysis;
  model: Model;
  threshold: number;
  reveal: boolean;
  ring: Ring | null;
  account: number | null;
  rings: Ring[];
  victims: Map<number, number[]>;
  onSelectAccount: (id: number | null) => void;
  onSelectRing: (id: number | null) => void;
  onReplay: () => void;
  replaying: boolean;
  onCaseFile: (r: Ring) => void;
  golden: GoldenHour | null;
  decisions: Map<number, Decision>;
  onDecide: (id: number, d: Decision | null) => void;
}

const list = {
  hidden: {},
  show: { transition: { staggerChildren: 0.06, delayChildren: 0.1 } },
};
const item = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.35 } },
};

export default function Dossier(p: Props) {
  const key = p.account !== null ? `a${p.account}` : p.ring ? `r${p.ring.id}` : 'empty';
  return (
    <AnimatePresence mode="wait">
      <motion.div key={key} className="dossier-scroll" initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0, x: -10 }} transition={{ duration: 0.28 }}>
        {p.account !== null ? <AccountView {...p} id={p.account} /> : p.ring ? <RingView {...p} ring={p.ring} /> : <Empty />}
      </motion.div>
    </AnimatePresence>
  );
}

function Empty() {
  return (
    <div className="dossier-empty">
      <h2>Pick a ring to investigate</h2>
      <p>Red embers floating above the banks are flagged accounts. The higher they float, the higher the risk score. Red arcs show money moving between them.</p>
      <ul className="how">
        <li>
          <b>Click</b> a ring on the left, or any glowing dot.
        </li>
        <li>
          <b>Drag</b> to orbit, <b>scroll</b> to zoom.
        </li>
        <li>
          <b>Press ⌘K</b> to search for an account token.
        </li>
        <li>
          Turn on <b>Show ground truth</b> to see what was planted.
        </li>
      </ul>
    </div>
  );
}

function Gauge({ score, threshold }: { score: number; threshold: number }) {
  const R = 54;
  const sweep = 270;
  const C = 2 * Math.PI * R;
  const arcLen = (C * sweep) / 360;
  const flagged = score >= threshold;
  const thAngle = -225 + (threshold / 100) * sweep;
  const rad = (thAngle * Math.PI) / 180;
  return (
    <div className="gauge" role="img" aria-label={`Risk score ${score} of 100. Alert threshold ${threshold}.`}>
      <svg viewBox="0 0 140 140">
        <defs>
          <linearGradient id="gg" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0" stopColor="#f6c35b" />
            <stop offset="0.55" stopColor="#ff8e3c" />
            <stop offset="1" stopColor="#ff2e4d" />
          </linearGradient>
          <filter id="glow" x="-50%" y="-50%" width="200%" height="200%">
            <feGaussianBlur stdDeviation="3" result="b" />
            <feMerge>
              <feMergeNode in="b" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>
        <circle cx="70" cy="70" r={R} fill="none" stroke="rgba(160,180,255,0.1)" strokeWidth="10" strokeDasharray={`${arcLen} ${C}`} strokeLinecap="round" transform="rotate(135 70 70)" />
        <motion.circle
          cx="70"
          cy="70"
          r={R}
          fill="none"
          stroke="url(#gg)"
          strokeWidth="10"
          strokeLinecap="round"
          transform="rotate(135 70 70)"
          filter={flagged ? 'url(#glow)' : undefined}
          initial={{ strokeDasharray: `0 ${C}` }}
          animate={{ strokeDasharray: `${(arcLen * score) / 100} ${C}` }}
          transition={{ duration: 1, ease: [0.2, 0.8, 0.2, 1] }}
        />
        <line x1={70 + Math.cos(rad) * 44} y1={70 + Math.sin(rad) * 44} x2={70 + Math.cos(rad) * 64} y2={70 + Math.sin(rad) * 64} stroke="#eaf0fa" strokeWidth="2" />
      </svg>
      <div className="gauge-center">
        <span className={flagged ? 'gauge-num hot' : 'gauge-num'}>{score}</span>
        <span className="gauge-label">{flagged ? 'Flagged' : 'Below threshold'}</span>
      </div>
    </div>
  );
}

/** How the score is built: each risk reason adds a segment, mitigating reasons take some back. */
function Buildup({ reasons, score }: { reasons: Reason[]; score: number }) {
  const pos = reasons.filter((r) => r.points > 0);
  const neg = reasons.filter((r) => r.points < 0);
  const total = Math.max(100, pos.reduce((s, r) => s + r.points, 0));
  const shades = ['#ff2e4d', '#ff4b5c', '#ff6b4a', '#ff8e3c', '#ffa94d', '#ffc06b', '#f6c35b', '#e9b24a', '#d99e3c', '#c98b30'];
  return (
    <div className="buildup" aria-hidden="true">
      <div className="buildup-bar">
        {pos.map((r, i) => (
          <motion.span
            key={r.code}
            className="seg"
            style={{ background: shades[i % shades.length] }}
            initial={{ width: 0 }}
            animate={{ width: `${(r.points / total) * 100}%` }}
            transition={{ duration: 0.6, delay: 0.15 + i * 0.07 }}
            title={`${r.code} +${r.points}`}
          >
            {r.points >= 9 ? r.code : ''}
          </motion.span>
        ))}
      </div>
      {neg.length > 0 && (
        <div className="buildup-bar neg">
          {neg.map((r, i) => (
            <motion.span key={r.code} className="seg mit" initial={{ width: 0 }} animate={{ width: `${(-r.points / total) * 100}%` }} transition={{ duration: 0.6, delay: 0.4 + i * 0.07 }} title={`${r.code} ${r.points}`}>
              {-r.points >= 9 ? r.code : ''}
            </motion.span>
          ))}
        </div>
      )}
      <div className="buildup-scale">
        <span>0</span>
        <span>Score {score}, capped at 100</span>
        <span>{total}</span>
      </div>
    </div>
  );
}

function AccountView({ a, model, threshold, reveal, id, rings, victims, onSelectAccount, onSelectRing, decisions, onDecide }: Props & { id: number }) {
  const acc = a.ds.accounts[id];
  const s = a.scored[id];
  const bank = a.ds.banks.find((b) => b.id === acc.bank)!;
  const ringOf = rings.find((r) => r.members.includes(id));
  const paidInto = useMemo(() => [...victims.entries()].filter(([, vs]) => vs.includes(id)).map(([m]) => m), [victims, id]);

  const { days, maxDay, counterparties } = useMemo(() => {
    const days = Array.from({ length: a.ds.windowDays }, () => ({ in: 0, out: 0 }));
    const cp = new Map<number, { in: number; out: number }>();
    for (const tid of model.byAcct[id]) {
      const t = a.ds.txns[tid];
      const d = Math.min(a.ds.windowDays - 1, Math.floor(t.t / 1440));
      const incoming = t.to === id;
      if (incoming) days[d].in += t.amount;
      else days[d].out += t.amount;
      const other = incoming ? t.from : t.to;
      const e = cp.get(other) ?? { in: 0, out: 0 };
      if (incoming) e.in += t.amount;
      else e.out += t.amount;
      cp.set(other, e);
    }
    const maxDay = Math.max(1, ...days.map((d) => Math.max(d.in, d.out)));
    const counterparties = [...cp.entries()].sort((x, y) => y[1].in + y[1].out - (x[1].in + x[1].out)).slice(0, 7);
    return { days, maxDay, counterparties };
  }, [a, model, id]);

  const f = s.features;
  const W = 320,
    H = 96,
    mid = H / 2,
    bw = W / days.length;

  return (
    <div className="dossier-body">
      <div className="d-top">
        <button type="button" className="back" onClick={() => onSelectAccount(null)}>
          ← {ringOf && ringOf.members.length > 1 ? 'Back' : 'Close'}
        </button>
        <span className="bank-chip" style={{ ['--bank' as string]: BANK_COLORS[acc.bank] }}>
          {bank.name}
        </span>
      </div>
      <h2 className="token">{acc.token}</h2>
      <p className="sub-line">
        {publicKind(acc)}. Opened {f.ageDays.toLocaleString('en-IN')} days ago. {f.nIn + f.nOut} transfers this month.
      </p>

      <div className="score-hero">
        <Gauge score={s.score} threshold={threshold} />
        <div className="score-side">
          <div>
            <span className="k">Money in</span>
            <span className="v">{compactInr(f.inAmt)}</span>
          </div>
          <div>
            <span className="k">Money out</span>
            <span className="v">{compactInr(f.outAmt)}</span>
          </div>
          <div>
            <span className="k">Median hold</span>
            <span className="v">{isFinite(f.medianDwellMin) ? (f.medianDwellMin < 90 ? `${Math.round(f.medianDwellMin)} min` : `${(f.medianDwellMin / 60).toFixed(1)} h`) : 'n/a'}</span>
          </div>
        </div>
      </div>

      <Review decision={decisions.get(id)} flagged={a.scored[id].score >= threshold} onDecide={(d) => onDecide(id, d)} />

      {reveal && (
        <p className={acc.label ? 'note-box mule' : 'note-box truth'}>
          Ground truth: {acc.label ? `planted mule, ${TYPOLOGY_NAMES[acc.typology!].toLowerCase()} ring (${acc.desc.toLowerCase()})` : `legitimate, ${acc.desc.toLowerCase()}`}
          {acc.lookAlike ? `. Built to look suspicious: ${acc.lookAlike.toLowerCase()}.` : '.'}
        </p>
      )}
      {ringOf && ringOf.members.length > 1 && (
        <button type="button" className="ring-link" onClick={() => onSelectRing(ringOf.id)}>
          Part of ring {ringOf.id}: {ringOf.typology}
        </button>
      )}
      {paidInto.length > 0 && (
        <p className="note-box victim">
          Likely victim: paid {paidInto.map((m) => a.ds.accounts[m].token).join(', ')} once and never got money back. Worth a call from the bank while recovery is still possible.
        </p>
      )}

      <h3>How the score adds up</h3>
      {s.reasons.length === 0 ? (
        <p className="muted">No risk signals. Ordinary activity.</p>
      ) : (
        <>
          <Buildup reasons={s.reasons} score={s.score} />
          <motion.ul className="reasons" variants={list} initial="hidden" animate="show">
            {s.reasons.map((r) => (
              <motion.li key={r.code} variants={item} className={r.points < 0 ? 'mitigating' : ''}>
                <span className="code">{r.code}</span>
                <span className="r-body">
                  <span className="r-title">
                    {REASONS[r.code].title}
                    <span className="pts">{r.points > 0 ? `+${r.points}` : r.points}</span>
                  </span>
                  <span className="r-ev">{r.evidence}</span>
                </span>
              </motion.li>
            ))}
          </motion.ul>
        </>
      )}

      <h3>Money in and out, by day</h3>
      <svg viewBox={`0 0 ${W} ${H + 14}`} className="flowchart" role="img" aria-label={`Daily money in and out over ${a.ds.windowDays} days. In ${inr(f.inAmt)}, out ${inr(f.outAmt)}.`}>
        <line x1={0} x2={W} y1={mid} y2={mid} stroke="rgba(160,180,255,0.18)" />
        {days.map((d, i) => (
          <g key={i}>
            {d.in > 0 && (
              <motion.rect
                x={i * bw + 1}
                width={bw - 2}
                rx={2}
                fill="#5b9cff"
                initial={{ y: mid, height: 0 }}
                animate={{ y: mid - (d.in / maxDay) * (mid - 4), height: (d.in / maxDay) * (mid - 4) }}
                transition={{ duration: 0.5, delay: i * 0.012 }}
              >
                <title>{`Day ${i + 1}: ${inr(d.in)} in`}</title>
              </motion.rect>
            )}
            {d.out > 0 && (
              <motion.rect
                x={i * bw + 1}
                width={bw - 2}
                rx={2}
                y={mid}
                fill="#ff8e3c"
                initial={{ height: 0 }}
                animate={{ height: (d.out / maxDay) * (mid - 4) }}
                transition={{ duration: 0.5, delay: i * 0.012 }}
              >
                <title>{`Day ${i + 1}: ${inr(d.out)} out`}</title>
              </motion.rect>
            )}
          </g>
        ))}
        <text x={0} y={H + 12} className="axis">
          1 Nov
        </text>
        <text x={W} y={H + 12} textAnchor="end" className="axis">
          30 Nov
        </text>
      </svg>
      <p className="chart-key">
        <span>
          <i style={{ background: '#5b9cff' }} /> In
        </span>
        <span>
          <i style={{ background: '#ff8e3c' }} /> Out
        </span>
      </p>

      <h3>Main counterparties</h3>
      <table className="mini">
        <thead>
          <tr>
            <th scope="col">Account</th>
            <th scope="col" className="num">
              In
            </th>
            <th scope="col" className="num">
              Out
            </th>
            <th scope="col" className="num">
              Risk
            </th>
          </tr>
        </thead>
        <tbody>
          {counterparties.map(([cid, e]) => (
            <tr key={cid}>
              <td>
                {cid === OUTSIDE ? (
                  <span className="muted">Cash or outside</span>
                ) : (
                  <button type="button" className="link" onClick={() => onSelectAccount(cid)}>
                    {a.ds.accounts[cid].token}
                  </button>
                )}
              </td>
              <td className="num">{e.in ? compactInr(e.in) : ''}</td>
              <td className="num">{e.out ? compactInr(e.out) : ''}</td>
              <td className={cid !== OUTSIDE && a.scores[cid] >= threshold ? 'num hot' : 'num'}>{cid === OUTSIDE ? '' : a.scores[cid]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RingView({ a, ring, reveal, onSelectAccount, onSelectRing, onReplay, replaying, onCaseFile, golden }: Props & { ring: Ring }) {
  const set = new Set(ring.members);
  const trail = a.ds.txns.filter((t) => set.has(t.from) && (set.has(t.to) || t.to === OUTSIDE));
  const help = typologyHelp(ring.typology);
  const single = ring.members.length === 1;
  return (
    <div className="dossier-body">
      <div className="d-top">
        <button type="button" className="back" onClick={() => onSelectRing(null)}>
          ← All rings
        </button>
        <span className="ring-id">{single ? 'Single account' : `Ring ${ring.id}`}</span>
      </div>
      <h2 className="ring-title">{single ? a.ds.accounts[ring.members[0]].token : ring.typology}</h2>
      {help && <p className="sub-line">{help}</p>}
      <div className="bank-row">
        {a.ds.banks.map((b) => (
          <span key={b.id} className={ring.banks.includes(b.id) ? 'bank-pill on' : 'bank-pill'} style={{ ['--bank' as string]: BANK_COLORS[b.id] }} title={b.name}>
            {b.id}
          </span>
        ))}
      </div>
      <dl className="facts">
        <div>
          <dt>Accounts</dt>
          <dd>{ring.members.length}</dd>
        </div>
        <div>
          <dt>Moved inside</dt>
          <dd>{compactInr(ring.volume)}</dd>
        </div>
        <div>
          <dt>Likely victims</dt>
          <dd className="warm">{ring.victims.length}</dd>
        </div>
        <div>
          <dt>Top score</dt>
          <dd className="hot">{ring.maxScore}</dd>
        </div>
      </dl>
      <button type="button" className="btn-hero small" onClick={onReplay} disabled={replaying}>
        <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 4l14 8-14 8z" fill="currentColor" />
        </svg>
        {replaying ? 'Replaying the money trail…' : 'Replay the money trail'}
      </button>
      <button type="button" className="btn-ghost wide" onClick={() => onCaseFile(ring)}>
        Open the case file (PDF-ready)
      </button>

      {golden && ring.members.length > 1 && (
        <>
          <h3>The golden hour</h3>
          <GoldenTimeline ds={a.ds} ring={ring} g={golden} />
        </>
      )}

      <h3>Accounts in this ring</h3>
      <motion.ul className="member-list" variants={list} initial="hidden" animate="show">
        {ring.members.map((m) => {
          const top = a.scored[m].reasons.find((r) => r.points > 0);
          const acc = a.ds.accounts[m];
          return (
            <motion.li key={m} variants={item}>
              <button type="button" onClick={() => onSelectAccount(m)}>
                <span className="m-dot" style={{ background: BANK_COLORS[acc.bank] }} />
                <span className="m-body">
                  <span className="m-token">
                    {acc.token}
                    {reveal && <span className={acc.label ? 'tag mule' : 'tag legit'}>{acc.label ? 'mule' : 'legit'}</span>}
                  </span>
                  <span className="m-reason">{top ? REASONS[top.code].title : ''}</span>
                </span>
                <span className="m-score">{a.scores[m]}</span>
              </button>
            </motion.li>
          );
        })}
      </motion.ul>

      {ring.victims.length > 0 && (
        <>
          <h3>Customers to call</h3>
          <p className="note-box victim">
            {ring.victims.length} {ring.victims.length === 1 ? 'customer' : 'customers'} paid into this ring once and never got money back. Their banks can call them now, while the money may still be recoverable.
          </p>
          <p className="token-list">
            {ring.victims.slice(0, 16).map((v) => (
              <button type="button" key={v} className="token-chip" onClick={() => onSelectAccount(v)}>
                {a.ds.accounts[v].token}
              </button>
            ))}
            {ring.victims.length > 16 && <span className="muted">and {ring.victims.length - 16} more</span>}
          </p>
        </>
      )}

      {trail.length > 0 && (
        <>
          <h3>Money trail</h3>
          <ol className="trail">
            {trail.slice(0, 12).map((t) => (
              <li key={t.id}>
                <span className="when">{clock(a.ds, t.t)}</span>
                <span className="hop">
                  {a.ds.accounts[t.from].token} <span className="arrow">→</span> {t.to === OUTSIDE ? (t.channel === 'CASH' ? 'cash' : 'overseas') : a.ds.accounts[t.to].token}
                </span>
                <span className="amt">{inr(t.amount)}</span>
              </li>
            ))}
          </ol>
          {trail.length > 12 && <p className="muted small">{trail.length - 12} more transfers in this ring.</p>}
        </>
      )}
    </div>
  );
}
