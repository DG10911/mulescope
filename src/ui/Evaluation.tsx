import { useDeferredValue, useMemo, useState } from 'react';
import { goldenHour } from '../engine/goldenHour';
import type { Analysis } from '../engine/pipeline';
import { bestF1, confusion, degreeBaseline, prCurve, ringRecall, topK, withoutMitigations, type CurvePoint } from '../engine/metrics';
import { REASONS } from '../engine/score';
import type { SiloStats } from '../engine/silo';
import type { Ring } from '../engine/types';
import { compactInr, pct, TYPOLOGY_NAMES } from './format';

interface Props {
  a: Analysis;
  threshold: number;
  setThreshold: (n: number) => void;
  rings: Ring[];
  silo: SiloStats;
  siloRecall: number;
}

const SERIES = [
  { key: 'ours', name: 'MuleScope', color: '#5B9CFF' },
  { key: 'nomit', name: 'Without mitigating factors', color: '#FF8E3C' },
  { key: 'degree', name: 'Degree-count baseline', color: '#2FCB8F' },
] as const;

export default function Evaluation({ a, threshold, setThreshold, silo, siloRecall }: Props) {
  const ds = a.ds;
  const data = useMemo(() => {
    const th = Array.from({ length: 101 }, (_, i) => i);
    const nomitScores = withoutMitigations(a.scored);
    const deg = degreeBaseline(a.scored);
    const maxDeg = Math.max(...deg);
    const degTh = Array.from({ length: Math.min(maxDeg + 2, 400) }, (_, i) => i);
    const curves = {
      ours: prCurve(ds, a.scores, th),
      nomit: prCurve(ds, nomitScores, th),
      degree: prCurve(ds, deg, degTh),
    };
    return { curves, nomitScores, deg };
  }, [a, ds]);

  const c = confusion(ds, a.scores, threshold);
  const cNomit = confusion(ds, data.nomitScores, threshold);
  const budget = c.tp + c.fp;
  const degBudget = confusion(ds, topK(data.deg, budget), 1);
  const oursBest = bestF1(data.curves.ours);
  const rr = ringRecall(ds, a.scores, threshold);
  const legitTotal = ds.accounts.filter((x) => x.label === 0).length;
  const txPerSec = ds.txns.length / ((a.timings.features + a.timings.score) / 1000);

  const typologies = useMemo(() => {
    const m = new Map<string, { total: number; caught: number }>();
    for (const acc of ds.accounts) {
      if (!acc.label || !acc.typology) continue;
      const e = m.get(acc.typology) ?? { total: 0, caught: 0 };
      e.total++;
      if (a.scores[acc.id] >= threshold) e.caught++;
      m.set(acc.typology, e);
    }
    return [...m.entries()];
  }, [ds, a, threshold]);

  const fps = a.scored.filter((s) => s.score >= threshold && ds.accounts[s.id].label === 0).sort((x, y) => y.score - x.score);
  const fns = a.scored.filter((s) => s.score < threshold && ds.accounts[s.id].label === 1).sort((x, y) => y.score - x.score);

  return (
    <main className="eval">
      <section className="eval-intro">
        <h2>How well does it work?</h2>
        <p>
          The synthetic data has planted mule rings, so every alert can be checked against the truth. The detector never reads those labels: they are only used on this page. Move the threshold to trade
          missed mules against false alarms.
        </p>
        <label className="field threshold inline">
          <span>
            Alert threshold <b>{threshold}</b>
          </span>
          <input type="range" min={10} max={90} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} />
        </label>
      </section>

      <section className="tiles" aria-label="Results at the current threshold">
        <Tile label="Precision" value={c.precision.toFixed(2)} note={`${c.tp} of ${c.tp + c.fp} alerts are planted mules`} />
        <Tile label="Recall" value={c.recall.toFixed(2)} note={`${c.tp} of ${c.tp + c.fn} planted mules found`} />
        <Tile label="F1 score" value={c.f1.toFixed(2)} note={`Best is ${oursBest.f1.toFixed(2)} at threshold ${oursBest.threshold}`} />
        <Tile label="False alarms" value={String(c.fp)} note={`${pct(c.fpr, 2)} of ${legitTotal.toLocaleString('en-IN')} legitimate accounts`} />
        <Tile label="Rings caught" value={`${rr.caught} of ${rr.total}`} note="Half or more of the ring's accounts flagged" />
      </section>

      <section className="card together" aria-label="Banks alone versus together">
        <div className="together-head">
          <h3>Why banks need to share</h3>
          <p>
            Each bank re-ran the same detector on only the transfers it can see. It flags its own mules almost as well. What it cannot do is see the whole ring, or reach the victims who bank elsewhere.
          </p>
        </div>
        <div className="together-rows">
          <Compare label="Likely victims the banks can contact" alone={silo.victimsAlone} together={silo.victimsShared} fmt={(n) => String(n)} />
          <Compare label="Complete rings reconstructed" alone={silo.ringsAlone} together={silo.ringsShared} fmt={(n) => String(n)} note="Alone, each bank only finds fragments inside its own walls." />
          <Compare label="Share of a ring one view can see, on average" alone={silo.avgBestShare} together={1} fmt={(n) => `${Math.round(n * 100)}%`} />
          <Compare label="Planted mule accounts flagged" alone={siloRecall} together={c.recall} fmt={(n) => n.toFixed(2)} note="Rapid pass-through is visible to a single bank, so account-level recall barely changes." />
        </div>
      </section>

      <GoldenCard a={a} threshold={threshold} />

      <section className="eval-grid">
        <figure className="card">
          <figcaption>
            <h3>Precision and recall at every threshold</h3>
            <p>Up and to the right is better. The dot marks the current threshold.</p>
          </figcaption>
          <PrChart curves={data.curves} threshold={threshold} />
          <ul className="legend-row">
            {SERIES.map((s) => (
              <li key={s.key}>
                <i style={{ background: s.color }} />
                {s.name}
              </li>
            ))}
          </ul>
        </figure>

        <figure className="card">
          <figcaption>
            <h3>Where every account scores</h3>
            <p>Each dot is one account. Click the strip to move the threshold.</p>
          </figcaption>
          <ScoreStrip a={a} threshold={threshold} setThreshold={setThreshold} />
        </figure>

        <div className="card">
          <h3>Against simpler approaches</h3>
          <table className="mini wide">
            <thead>
              <tr>
                <th scope="col">Method</th>
                <th scope="col" className="num">
                  Precision
                </th>
                <th scope="col" className="num">
                  Recall
                </th>
                <th scope="col" className="num">
                  False alarms
                </th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>MuleScope at {threshold}</td>
                <td className="num">{c.precision.toFixed(2)}</td>
                <td className="num">{c.recall.toFixed(2)}</td>
                <td className="num">{c.fp}</td>
              </tr>
              <tr>
                <td>Same rules, no mitigating factors</td>
                <td className="num">{cNomit.precision.toFixed(2)}</td>
                <td className="num">{cNomit.recall.toFixed(2)}</td>
                <td className="num">{cNomit.fp}</td>
              </tr>
              <tr>
                <td>Top {budget} accounts by number of counterparties</td>
                <td className="num">{degBudget.precision.toFixed(2)}</td>
                <td className="num">{degBudget.recall.toFixed(2)}</td>
                <td className="num">{degBudget.fp}</td>
              </tr>
            </tbody>
          </table>
          <p className="note">
            Given the same number of alerts, ranking accounts by number of counterparties flags the busiest legitimate hubs first: payment aggregators, the electricity board, employers and busy shops. Mitigating factors (established business, regular
            settlement, repeat counterparties, salaried customer) are what keep those hubs out of the alert queue.
          </p>
        </div>

        <div className="card">
          <h3>Confusion matrix</h3>
          <table className="confusion">
            <thead>
              <tr>
                <td />
                <th scope="col">Flagged</th>
                <th scope="col">Not flagged</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <th scope="row">Planted mule</th>
                <td className="tp">
                  <b>{c.tp}</b> caught
                </td>
                <td className="fn">
                  <b>{c.fn}</b> missed
                </td>
              </tr>
              <tr>
                <th scope="row">Legitimate</th>
                <td className="fp">
                  <b>{c.fp}</b> false alarms
                </td>
                <td className="tn">
                  <b>{c.tn.toLocaleString('en-IN')}</b> left alone
                </td>
              </tr>
            </tbody>
          </table>
          <h3 className="mt">Recall by scheme</h3>
          <table className="mini wide">
            <thead>
              <tr>
                <th scope="col">Scheme</th>
                <th scope="col" className="num">
                  Accounts
                </th>
                <th scope="col" className="num">
                  Caught
                </th>
              </tr>
            </thead>
            <tbody>
              {typologies.map(([k, v]) => (
                <tr key={k}>
                  <td>{TYPOLOGY_NAMES[k]}</td>
                  <td className="num">{v.total}</td>
                  <td className="num">
                    {v.caught} ({pct(v.caught / v.total)})
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="card span2">
          <h3>False alarms: why they were flagged</h3>
          {fps.length === 0 ? (
            <p className="muted">No false alarms at this threshold. Lower it to see where legitimate accounts start to get flagged.</p>
          ) : (
            <ErrorTable a={a} rows={fps.slice(0, 12)} kind="fp" />
          )}
          <h3 className="mt">Missed mules: what they did</h3>
          {fns.length === 0 ? <p className="muted">Every planted mule is above the threshold.</p> : <ErrorTable a={a} rows={fns.slice(0, 12)} kind="fn" />}
          <p className="note">
            The low-and-slow ring holds money for two to three days and forwards rounded amounts, which looks like ordinary saving and spending within a 30-day window. Catching it needs a longer history or
            shared signals between banks over months. That limit is stated here rather than hidden.
          </p>
        </div>

        <div className="card">
          <h3>Speed</h3>
          <dl className="facts">
            <div>
              <dt>Generate data</dt>
              <dd>{Math.round(a.timings.generate)} ms</dd>
            </div>
            <div>
              <dt>Features</dt>
              <dd>{Math.round(a.timings.features)} ms</dd>
            </div>
            <div>
              <dt>Scoring</dt>
              <dd>{Math.max(1, Math.round(a.timings.score))} ms</dd>
            </div>
            <div>
              <dt>Throughput</dt>
              <dd>{txPerSec >= 1e6 ? `${(txPerSec / 1e6).toFixed(1)} million` : `${Math.round(txPerSec / 1000)}k`} transactions/s</dd>
            </div>
          </dl>
          <p className="note">Measured in this browser on {ds.txns.length.toLocaleString('en-IN')} transactions. Everything runs on the device; no data leaves the page.</p>
        </div>
      </section>
    </main>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="tile">
      <span className="tile-label">{label}</span>
      <span className="tile-value">{value}</span>
      <span className="tile-note">{note}</span>
    </div>
  );
}

function ErrorTable({ a, rows, kind }: { a: Analysis; rows: Analysis['scored']; kind: 'fp' | 'fn' }) {
  return (
    <table className="mini wide">
      <thead>
        <tr>
          <th scope="col">Account</th>
          <th scope="col">What it really is</th>
          <th scope="col" className="num">
            Score
          </th>
          <th scope="col">{kind === 'fp' ? 'Signals that fired' : 'Signals present'}</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((s) => {
          const acc = a.ds.accounts[s.id];
          return (
            <tr key={s.id}>
              <td>{acc.token}</td>
              <td>{kind === 'fp' ? acc.desc : `${TYPOLOGY_NAMES[acc.typology!]}: ${acc.desc.toLowerCase()}`}</td>
              <td className="num">{s.score}</td>
              <td>{s.reasons.length ? s.reasons.map((r) => `${REASONS[r.code].title} (${r.points > 0 ? '+' : ''}${r.points})`).join(', ') : 'None'}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function PrChart({ curves, threshold }: { curves: Record<string, CurvePoint[]>; threshold: number }) {
  const W = 600,
    H = 330,
    m = { l: 46, r: 14, t: 12, b: 38 };
  const x = (r: number) => m.l + r * (W - m.l - m.r);
  const y = (p: number) => H - m.b - p * (H - m.t - m.b);
  const [hover, setHover] = useState<CurvePoint | null>(null);
  const ours = curves.ours;
  const cur = ours.find((p) => p.threshold === threshold) ?? ours[0];
  const path = (pts: CurvePoint[]) => {
    const sorted = [...pts].filter((p) => p.recall > 0).sort((a, b) => a.recall - b.recall || b.precision - a.precision);
    return sorted.map((p, i) => `${i ? 'L' : 'M'}${x(p.recall).toFixed(1)},${y(p.precision).toFixed(1)}`).join('');
  };
  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Precision against recall. MuleScope at threshold ${threshold}: precision ${cur.precision.toFixed(2)}, recall ${cur.recall.toFixed(2)}.`}
        onMouseMove={(e) => {
          const svg = e.currentTarget.getBoundingClientRect();
          const rx = ((e.clientX - svg.left) / svg.width) * W;
          const ry = ((e.clientY - svg.top) / svg.height) * H;
          let best: CurvePoint | null = null;
          let bd = 400;
          for (const p of ours) {
            const d = (x(p.recall) - rx) ** 2 + (y(p.precision) - ry) ** 2;
            if (d < bd) {
              bd = d;
              best = p;
            }
          }
          setHover(best);
        }}
        onMouseLeave={() => setHover(null)}
      >
        {[0, 0.25, 0.5, 0.75, 1].map((g) => (
          <g key={g}>
            <line x1={m.l} x2={W - m.r} y1={y(g)} y2={y(g)} stroke="rgba(160,180,255,0.08)" />
            <text x={m.l - 8} y={y(g) + 4} textAnchor="end" className="axis">
              {g.toFixed(2)}
            </text>
            <text x={x(g)} y={H - m.b + 18} textAnchor="middle" className="axis">
              {g.toFixed(2)}
            </text>
          </g>
        ))}
        <text x={(m.l + W - m.r) / 2} y={H - 4} textAnchor="middle" className="axis-title">
          Recall: share of planted mules found
        </text>
        <text transform={`translate(12 ${(m.t + H - m.b) / 2}) rotate(-90)`} textAnchor="middle" className="axis-title">
          Precision
        </text>
        {SERIES.slice()
          .reverse()
          .map((s) => (
            <path key={s.key} d={path(curves[s.key])} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" />
          ))}
        <circle cx={x(cur.recall)} cy={y(cur.precision)} r={6} fill="#5B9CFF" stroke="#060911" strokeWidth={2} />
        {hover && (
          <circle cx={x(hover.recall)} cy={y(hover.precision)} r={5} fill="none" stroke="#EAF0FA" strokeWidth={1.5} />
        )}
      </svg>
      {hover && (
        <div className="chart-tip">
          Threshold {hover.threshold}: precision {hover.precision.toFixed(2)}, recall {hover.recall.toFixed(2)}, {hover.fp} false alarms
        </div>
      )}
    </div>
  );
}

function ScoreStrip({ a, threshold, setThreshold }: { a: Analysis; threshold: number; setThreshold: (n: number) => void }) {
  const W = 600,
    H = 330,
    m = { l: 104, r: 16, t: 22, b: 38 };
  const x = (s: number) => m.l + (s / 100) * (W - m.l - m.r);
  const rows = [
    { label: 'Legitimate', y: 105, filter: 0, color: '#7D8BB0' },
    { label: 'Planted mules', y: 225, filter: 1, color: '#FF4B5C' },
  ];
  const dots = useMemo(() => {
    let s = 7;
    const rand = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    return a.ds.accounts.map((acc) => ({ id: acc.id, label: acc.label, score: a.scores[acc.id], j: (rand() - 0.5) * 80 }));
  }, [a]);
  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label="Risk score of every account, legitimate accounts above and planted mules below, with the threshold line."
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect();
        const sx = ((e.clientX - r.left) / r.width) * W;
        const v = Math.round(((sx - m.l) / (W - m.l - m.r)) * 100);
        if (v >= 10 && v <= 90) setThreshold(v);
      }}
      style={{ cursor: 'pointer' }}
    >
      {[0, 25, 50, 75, 100].map((g) => (
        <g key={g}>
          <line x1={x(g)} x2={x(g)} y1={m.t} y2={H - m.b} stroke="rgba(160,180,255,0.08)" />
          <text x={x(g)} y={H - m.b + 18} textAnchor="middle" className="axis">
            {g}
          </text>
        </g>
      ))}
      <text x={(m.l + W - m.r) / 2} y={H - 2} textAnchor="middle" className="axis-title">
        Risk score
      </text>
      {rows.map((r) => (
        <g key={r.label}>
          <text x={m.l - 10} y={r.y + 4} textAnchor="end" className="axis-label">
            {r.label}
          </text>
          {dots
            .filter((d) => d.label === r.filter)
            .map((d) => (
              <circle key={d.id} cx={x(d.score)} cy={r.y + d.j * (r.filter ? 0.6 : 1)} r={2.6} fill={r.color} fillOpacity={r.filter ? 0.85 : 0.35} />
            ))}
        </g>
      ))}
      <line x1={x(threshold)} x2={x(threshold)} y1={m.t - 4} y2={H - m.b} stroke="#EAF0FA" strokeWidth={2} />
      <text x={x(threshold) + 6} y={m.t + 6} className="axis-label">
        Threshold {threshold}
      </text>
    </svg>
  );
}

function Compare({ label, alone, together, fmt, note }: { label: string; alone: number; together: number; fmt: (n: number) => string; note?: string }) {
  const max = Math.max(alone, together, 1e-9);
  return (
    <div className="cmp">
      <div className="cmp-label">
        {label}
        {note && <span className="cmp-note">{note}</span>}
      </div>
      <div className="cmp-bars">
        <div className="cmp-row">
          <span className="cmp-key">Alone</span>
          <span className="cmp-track">
            <span className="cmp-fill alone" style={{ width: `${(alone / max) * 100}%` }} />
          </span>
          <b>{fmt(alone)}</b>
        </div>
        <div className="cmp-row">
          <span className="cmp-key">Together</span>
          <span className="cmp-track">
            <span className="cmp-fill together" style={{ width: `${(together / max) * 100}%` }} />
          </span>
          <b className="hot">{fmt(together)}</b>
        </div>
      </div>
    </div>
  );
}

function GoldenCard({ a, threshold }: { a: Analysis; threshold: number }) {
  const th = useDeferredValue(threshold);
  const rows = useMemo(() => a.ds.rings.map((r) => ({ r, g: goldenHour(a.ds, r.members, r.victims, th) })), [a, th]);
  const lost = rows.reduce((s, x) => s + x.g.totalExited, 0);
  const stoppable = rows.reduce((s, x) => s + x.g.exitedAfterAlert, 0);
  const mins = rows.map((x) => x.g.minutesToAlert).filter((m): m is number => m !== null).sort((p, q) => p - q);
  const median = mins.length ? mins[Math.floor(mins.length / 2)] : null;
  const max = Math.max(60, ...mins);
  const fmt = (m: number) => (m < 90 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1)} h`);
  return (
    <section className="card golden-card" aria-label="Time to alert and money that could be stopped">
      <div className="golden-head">
        <h3>The golden hour</h3>
        <p>Each planted ring was replayed transfer by transfer, scoring only what had happened so far, to find the moment its first account crossed the threshold.</p>
        <div className="golden-big">
          <span className="gold">{lost ? Math.round((stoppable / lost) * 100) : 0}%</span>
          <p>of the money the rings eventually cashed out was still inside them when the alert fired.</p>
        </div>
        <div className="golden-big small">
          <span>{median === null ? 'n/a' : fmt(median)}</span>
          <p>median time from the first scam payment to the alert.</p>
        </div>
      </div>
      <ul className="golden-rows">
        {rows.map(({ r, g }) => (
          <li key={r.id}>
            <span className="gr-label">{TYPOLOGY_NAMES[r.typology]}</span>
            <span className="gr-track">{g.minutesToAlert !== null && <span className="gr-fill" style={{ width: `${(g.minutesToAlert / max) * 100}%` }} />}</span>
            <span className="gr-val">{g.minutesToAlert === null ? 'missed' : fmt(g.minutesToAlert)}</span>
            <span className="gr-money">{g.alertT === null ? `${compactInr(g.totalVictimIn)} lost` : `${compactInr(g.exitedAfterAlert)} stoppable`}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
