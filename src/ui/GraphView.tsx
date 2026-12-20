import { select } from 'd3-selection';
import { zoom, zoomIdentity, type ZoomBehavior, type ZoomTransform } from 'd3-zoom';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Analysis } from '../engine/pipeline';
import { OUTSIDE, type Ring, type Txn } from '../engine/types';
import { clock, compactInr, NEUTRAL, publicKind, riskColor } from './format';
import type { LayoutOutput } from './layout';
import type { Model } from './model';

interface Props {
  a: Analysis;
  model: Model;
  layout: LayoutOutput | null;
  threshold: number;
  reveal: boolean;
  selectedAccount: number | null;
  ring: Ring | null;
  replayKey: number;
  onSelectAccount: (id: number | null) => void;
}

const REPLAY_MS = 9000;
const INK = '#EAF0FA';
/** Where money leaving the consortium (cash, overseas) is drawn. */
const EXIT: [number, number] = [0, 610];

export default function GraphView({ a, model, layout, threshold, reveal, selectedAccount, ring, replayKey, onSelectAccount }: Props) {
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const transform = useRef<ZoomTransform>(zoomIdentity);
  const zoomer = useRef<ZoomBehavior<HTMLCanvasElement, unknown> | null>(null);
  const size = useRef({ w: 800, h: 600 });
  const [hover, setHover] = useState<{ id: number; x: number; y: number } | null>(null);
  const replay = useRef<{ start: number; txns: Txn[]; t0: number; t1: number } | null>(null);
  const [replayClock, setReplayClock] = useState<{ t: number; moved: number } | null>(null);
  const raf = useRef(0);
  /** True until the viewer pans or zooms; while true, resizing refits the view. */
  const autoFit = useRef(true);
  const refit = useRef<() => void>(() => {});

  const { ds, scores } = a;
  const radius = useMemo(
    () =>
      ds.accounts.map((acc) => {
        const f = a.scored[acc.id].features;
        const v = Math.sqrt(f.inAmt + f.outAmt);
        return acc.kyc === 'business' ? Math.min(9, 3.5 + v / 900) : Math.min(6, 2 + v / 400);
      }),
    [a, ds],
  );

  const ringSet = useMemo(() => new Set(ring?.members ?? []), [ring]);
  const victimSet = useMemo(() => new Set(ring?.victims ?? []), [ring]);
  const ringTxns = useMemo(() => {
    if (!ring) return [];
    const lo = ring.firstT - 2 * 1440;
    const hi = ring.lastT + 1440;
    return ds.txns.filter(
      (t) =>
        t.t >= lo &&
        t.t <= hi &&
        ((victimSet.has(t.from) && ringSet.has(t.to)) || (ringSet.has(t.from) && (ringSet.has(t.to) || t.to === OUTSIDE))),
    );
  }, [ring, ringSet, victimSet, ds]);

  const pos = useCallback(
    (id: number): [number, number] => (id === OUTSIDE || !layout ? EXIT : [layout.x[id], layout.y[id]]),
    [layout],
  );

  const draw = useCallback(
    (now = performance.now()) => {
      const c = canvas.current;
      if (!c || !layout) return;
      const ctx = c.getContext('2d')!;
      const dpr = window.devicePixelRatio || 1;
      const { w, h } = size.current;
      const tr = transform.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.setTransform(dpr * tr.k, 0, 0, dpr * tr.k, dpr * tr.x, dpr * tr.y);
      const px = 1 / tr.k;
      const focus = ring !== null || selectedAccount !== null;

      // Bank territories.
      layout.anchors.forEach((an, i) => {
        ctx.beginPath();
        ctx.arc(an.x, an.y, 215, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(143, 184, 255, 0.05)';
        ctx.fill();
        const out = Math.hypot(an.x, an.y) || 1;
        const lx = an.x + (an.x / out) * 250;
        const ly = an.y + (an.y / out) * 250;
        ctx.fillStyle = '#6E7A98';
        ctx.font = `600 ${Math.max(15, 15 * px)}px "Instrument Sans Variable", sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(ds.banks[i].name, lx, ly);
      });
      // Exit point in the middle: money that leaves the consortium.
      ctx.setLineDash([4 * px, 4 * px]);
      ctx.beginPath();
      ctx.arc(EXIT[0], EXIT[1], 22, 0, Math.PI * 2);
      ctx.strokeStyle = '#4A5675';
      ctx.lineWidth = 1.2 * px;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#6E7A98';
      ctx.font = `500 ${Math.max(11, 12 * px)}px "Instrument Sans Variable", sans-serif`;
      ctx.fillText('Leaves the banks: cash and overseas transfers', EXIT[0], EXIT[1] + 22 + 14 * Math.max(1, px));

      // Background relationships.
      ctx.globalAlpha = focus ? 0.25 : 1;
      ctx.strokeStyle = 'rgba(160, 180, 255, 0.06)';
      ctx.lineWidth = 0.6 * px;
      ctx.beginPath();
      for (const p of model.background) {
        const [x1, y1] = pos(p.from);
        const [x2, y2] = pos(p.to);
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
      }
      ctx.stroke();

      // Money into and between flagged accounts.
      for (const p of model.pairs) {
        const fFrom = scores[p.from] >= threshold;
        const fTo = scores[p.to] >= threshold;
        if (!fTo) continue;
        const inRing = ring ? ringSet.has(p.to) && (ringSet.has(p.from) || victimSet.has(p.from)) : true;
        if (ring && !inRing) continue;
        const [x1, y1] = pos(p.from);
        const [x2, y2] = pos(p.to);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        if (fFrom) {
          ctx.strokeStyle = riskColor(Math.min(scores[p.from], scores[p.to]));
          ctx.globalAlpha = replay.current ? 0.25 : 0.85;
          ctx.lineWidth = (0.8 + Math.log10(1 + p.amount / 10000) * 1.1) * px;
        } else {
          ctx.strokeStyle = '#D9905F';
          ctx.globalAlpha = replay.current ? 0.15 : 0.4;
          ctx.lineWidth = 0.7 * px;
        }
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      // Selected account: its counterparties.
      if (selectedAccount !== null && !ring) {
        for (const id of model.byAcct[selectedAccount]) {
          const t = ds.txns[id];
          const [x1, y1] = pos(t.from);
          const [x2, y2] = pos(t.to);
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
          ctx.strokeStyle = t.from === selectedAccount ? 'rgba(143, 184, 255, 0.45)' : 'rgba(160, 180, 255, 0.3)';
          ctx.lineWidth = 0.8 * px;
          ctx.stroke();
        }
      }

      // Nodes, lowest risk first.
      for (const id of model.drawOrder) {
        const acc = ds.accounts[id];
        const s = scores[id];
        const flagged = s >= threshold;
        const dim = (ring && !ringSet.has(id) && !victimSet.has(id)) || (selectedAccount !== null && !ring && id !== selectedAccount && !model.neighbours(selectedAccount).has(id));
        const [x, y] = pos(id);
        const r = radius[id];
        ctx.globalAlpha = dim ? 0.18 : 1;
        ctx.fillStyle = victimSet.has(id) ? '#F3D9C6' : s >= 20 ? riskColor(s) : NEUTRAL;
        ctx.beginPath();
        if (acc.kyc === 'business') ctx.rect(x - r, y - r, r * 2, r * 2);
        else ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
        if (flagged) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.2 * px;
          ctx.stroke();
        }
        if (reveal && !dim) {
          const truth = acc.label === 1;
          if (truth !== flagged || truth) {
            ctx.beginPath();
            ctx.arc(x, y, r + 3.2 * Math.max(px, 0.6), 0, Math.PI * 2);
            ctx.lineWidth = 1.6 * px;
            if (truth && flagged) ctx.strokeStyle = 'rgba(234,240,250,0.6)';
            else if (truth) {
              ctx.setLineDash([2.5 * px, 2 * px]);
              ctx.strokeStyle = '#6250D6';
            } else ctx.strokeStyle = '#E39A00';
            ctx.stroke();
            ctx.setLineDash([]);
          }
        }
      }
      ctx.globalAlpha = 1;

      // Labels for ring members or the selected account.
      const labelIds = ring ? ring.members : selectedAccount !== null ? [selectedAccount] : [];
      ctx.font = `600 ${11 * px}px "Instrument Sans Variable", sans-serif`;
      ctx.textAlign = 'left';
      for (const id of labelIds) {
        const [x, y] = pos(id);
        const label = ds.accounts[id].token;
        const tx = x + radius[id] + 5 * px;
        ctx.lineWidth = 3 * px;
        ctx.strokeStyle = 'rgba(6,9,17,0.9)';
        ctx.strokeText(label, tx, y);
        ctx.fillStyle = INK;
        ctx.fillText(label, tx, y);
      }
      if (selectedAccount !== null) {
        const [x, y] = pos(selectedAccount);
        ctx.beginPath();
        ctx.arc(x, y, radius[selectedAccount] + 6 * px, 0, Math.PI * 2);
        ctx.strokeStyle = '#8FB8FF';
        ctx.lineWidth = 2 * px;
        ctx.stroke();
      }

      // Replay: money moving along the ring in time order.
      const rp = replay.current;
      if (rp) {
        const p = Math.min(1, (now - rp.start) / REPLAY_MS);
        const tNow = rp.t0 + (rp.t1 - rp.t0) * p;
        let moved = 0;
        for (const t of rp.txns) {
          const span = Math.max(1, (rp.t1 - rp.t0) * 0.035);
          const k = (tNow - t.t) / span;
          if (k < 0) continue;
          const [x1, y1] = pos(t.from);
          const [x2, y2] = pos(t.to);
          if (ringSet.has(t.from)) moved += t.amount;
          ctx.beginPath();
          ctx.moveTo(x1, y1);
          const kk = Math.min(1, k);
          ctx.lineTo(x1 + (x2 - x1) * kk, y1 + (y2 - y1) * kk);
          ctx.strokeStyle = ringSet.has(t.from) ? '#B3261E' : '#D9905F';
          ctx.globalAlpha = k >= 1 ? 0.7 : 1;
          ctx.lineWidth = (ringSet.has(t.from) ? 2 : 1.1) * px;
          ctx.stroke();
          ctx.globalAlpha = 1;
          if (k < 1) {
            ctx.beginPath();
            ctx.arc(x1 + (x2 - x1) * kk, y1 + (y2 - y1) * kk, 3.4 * px + 1.2, 0, Math.PI * 2);
            ctx.fillStyle = ringSet.has(t.from) ? '#B3261E' : '#C46A33';
            ctx.fill();
          }
        }
        setReplayClock({ t: tNow, moved });
        if (p < 1) raf.current = requestAnimationFrame((ts) => draw(ts));
      }
    },
    [layout, ring, ringSet, victimSet, selectedAccount, model, scores, threshold, reveal, radius, ds, pos],
  );

  // Canvas sizing and zoom.
  useEffect(() => {
    const c = canvas.current!;
    const el = wrap.current!;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      size.current = { w: r.width, h: r.height };
      const dpr = window.devicePixelRatio || 1;
      c.width = Math.round(r.width * dpr);
      c.height = Math.round(r.height * dpr);
      c.style.width = `${r.width}px`;
      c.style.height = `${r.height}px`;
      if (autoFit.current) refit.current();
      draw();
    });
    ro.observe(el);
    const z = zoom<HTMLCanvasElement, unknown>()
      .scaleExtent([0.2, 8])
      .on('zoom', (e) => {
        if (e.sourceEvent) autoFit.current = false;
        transform.current = e.transform;
        if (!replay.current) draw();
      });
    zoomer.current = z;
    select(c).call(z).on('dblclick.zoom', null);
    return () => ro.disconnect();
  }, [draw]);

  const fitTo = useCallback(
    (ids: number[] | null, animate = true) => {
      if (!layout || !canvas.current || !zoomer.current) return;
      let x0 = -720, x1 = 720, y0 = -700, y1 = 680;
      if (ids && ids.length) {
        x0 = Math.min(...ids.map((i) => layout.x[i])) - 90;
        x1 = Math.max(...ids.map((i) => layout.x[i])) + 140;
        y0 = Math.min(...ids.map((i) => layout.y[i])) - 90;
        y1 = Math.max(...ids.map((i) => layout.y[i])) + 90;
      }
      const { w, h } = size.current;
      const k = Math.min(4, Math.min(w / (x1 - x0), h / (y1 - y0)));
      const target = zoomIdentity.translate(w / 2 - ((x0 + x1) / 2) * k, h / 2 - ((y0 + y1) / 2) * k).scale(k);
      const from = transform.current;
      const sel = select(canvas.current);
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!animate || reduce) {
        sel.call(zoomer.current.transform, target);
        return;
      }
      const start = performance.now();
      const step = (ts: number) => {
        const p = Math.min(1, (ts - start) / 550);
        const e = 1 - Math.pow(1 - p, 3);
        const t = zoomIdentity
          .translate(from.x + (target.x - from.x) * e, from.y + (target.y - from.y) * e)
          .scale(from.k + (target.k - from.k) * e);
        sel.call(zoomer.current!.transform, t);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    },
    [layout],
  );

  useEffect(() => {
    refit.current = () => fitTo(ring ? [...ring.members, ...ring.victims] : null, false);
  }, [ring, fitTo]);
  useEffect(() => {
    autoFit.current = true;
    fitTo(null, false);
  }, [layout, fitTo]);
  useEffect(() => {
    if (ring) {
      autoFit.current = true;
      fitTo([...ring.members, ...ring.victims]);
    }
  }, [ring, fitTo]);

  // Replay trigger.
  useEffect(() => {
    cancelAnimationFrame(raf.current);
    if (!ring || replayKey === 0) {
      replay.current = null;
      setReplayClock(null);
      draw();
      return;
    }
    const txns = ringTxns;
    if (!txns.length) return;
    replay.current = { start: performance.now(), txns, t0: txns[0].t - 30, t1: txns[txns.length - 1].t + 30 };
    raf.current = requestAnimationFrame((ts) => draw(ts));
    return () => cancelAnimationFrame(raf.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replayKey, ring]);

  useEffect(() => {
    if (!replay.current) draw();
  }, [draw]);

  const pick = (clientX: number, clientY: number) => {
    if (!layout || !canvas.current) return null;
    const rect = canvas.current.getBoundingClientRect();
    const [wx, wy] = transform.current.invert([clientX - rect.left, clientY - rect.top]);
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < layout.x.length; i++) {
      const d = (layout.x[i] - wx) ** 2 + (layout.y[i] - wy) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const tol = radius[best] + 6 / transform.current.k;
    return bestD <= tol * tol ? best : null;
  };

  const hovered = hover ? ds.accounts[hover.id] : null;

  return (
    <div className="graph" ref={wrap}>
      <canvas
        ref={canvas}
        role="img"
        aria-label={`Transaction network of ${ds.accounts.length} accounts across ${ds.banks.length} banks. Flagged accounts are outlined; select one in the list for details.`}
        onMouseMove={(e) => {
          const id = pick(e.clientX, e.clientY);
          const rect = canvas.current!.getBoundingClientRect();
          setHover(id === null ? null : { id, x: e.clientX - rect.left, y: e.clientY - rect.top });
        }}
        onMouseLeave={() => setHover(null)}
        onClick={(e) => onSelectAccount(pick(e.clientX, e.clientY))}
        style={{ cursor: hover ? 'pointer' : 'grab' }}
      />
      {!layout && <div className="graph-loading">Laying out {ds.accounts.length.toLocaleString('en-IN')} accounts…</div>}
      {hovered && hover && (
        <div className="tip" style={{ left: hover.x + 14, top: hover.y + 14 }}>
          <strong>{hovered.token}</strong>
          <span>{publicKind(hovered)}</span>
          <span>
            Risk score <b>{scores[hovered.id]}</b>
            {scores[hovered.id] >= threshold ? ', flagged' : ''}
          </span>
          {reveal && <span className="tip-truth">Ground truth: {hovered.label ? `planted mule (${hovered.desc})` : hovered.desc}</span>}
        </div>
      )}
      {replayClock && (
        <div className="replay-clock" aria-live="polite">
          <span>{clock(ds, replayClock.t)}</span>
          <span>{compactInr(replayClock.moved)} moved by the ring</span>
        </div>
      )}
      <div className="graph-tools">
        <button
          type="button"
          onClick={() => {
            autoFit.current = true;
            fitTo(ring ? [...ring.members, ...ring.victims] : null);
          }}
        >
          Fit view
        </button>
      </div>
    </div>
  );
}
