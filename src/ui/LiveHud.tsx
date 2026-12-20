import { AnimatePresence, motion } from 'framer-motion';
import type { GoldenHour } from '../engine/goldenHour';
import type { Dataset, Ring } from '../engine/types';
import { clock, compactInr } from './format';

export interface LiveAlert {
  r: Ring;
  g: GoldenHour;
}

const dur = (m: number) => (m < 90 ? `${Math.round(m)} min` : `${(m / 60).toFixed(1)} h`);

export default function LiveHud({ ds, t, alerts, fired, done, onOpen, onStop }: { ds: Dataset; t: number; alerts: LiveAlert[]; fired: number; done: boolean; onOpen: (id: number) => void; onStop: () => void }) {
  const end = ds.windowDays * 1440;
  const shown = alerts.slice(0, fired);
  const stoppable = shown.reduce((s, x) => s + x.g.exitedAfterAlert, 0);
  const recent = shown.slice(-3).reverse();
  return (
    <>
      <motion.div className="live-hud glass" initial={{ opacity: 0, y: -10, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, x: '-50%' }} aria-live="polite">
        <div className="live-top">
          <span className="live-dot red" aria-hidden="true" />
          <span className="live-tag">{done ? 'Month complete' : 'Live: November, replayed'}</span>
          <button type="button" className="live-stop" onClick={onStop}>
            {done ? 'Close' : 'Stop'}
          </button>
        </div>
        <div className="live-clock">{clock(ds, Math.min(t, end - 1))}</div>
        <div className="live-bar" aria-hidden="true">
          <span style={{ width: `${Math.min(100, (t / end) * 100)}%` }} />
          {alerts.map((x) => (
            <i key={x.r.id} className={x.g.alertT! <= t ? 'on' : ''} style={{ left: `${(x.g.alertT! / end) * 100}%` }} />
          ))}
        </div>
        <div className="live-stats">
          <span>
            <b className="hot">{fired}</b> {fired === 1 ? 'alert' : 'alerts'}
          </span>
          <span>
            <b className="gold">{compactInr(stoppable)}</b> still stoppable when they fired
          </span>
        </div>
      </motion.div>
      <div className="live-toasts">
        <AnimatePresence initial={false}>
          {recent.map((x) => (
            <motion.button
              type="button"
              key={x.r.id}
              className="live-toast glass"
              layout
              initial={{ opacity: 0, x: 40, scale: 0.96 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 30 }}
              transition={{ type: 'spring', stiffness: 380, damping: 30 }}
              onClick={() => onOpen(x.r.id)}
            >
              <span className="lt-head">
                <span className="live-dot red" aria-hidden="true" />
                {x.r.members.length > 1 ? `Ring ${x.r.id}: ${x.r.typology}` : `Account ${ds.accounts[x.r.members[0]].token}`}
              </span>
              <span className="lt-body">
                {x.r.members.length} {x.r.members.length === 1 ? 'account' : 'accounts'}, {x.r.banks.length} {x.r.banks.length === 1 ? 'bank' : 'banks'}. Alert {dur(x.g.minutesToAlert!)} after the first scam payment
                {x.g.exitedAfterAlert > 0 ? `, ${compactInr(x.g.exitedAfterAlert)} could still be frozen.` : '.'}
              </span>
            </motion.button>
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}
