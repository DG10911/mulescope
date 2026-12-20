import { motion } from 'framer-motion';
import { useCountUp } from './useCountUp';

interface Props {
  accounts: number;
  txns: number;
  rings: number;
  ringsCaught: number;
  ringsTotal: number;
  precision: number;
  victimsShared: number;
  victimsAlone: number;
  onEnter: () => void;
  onDemo: () => void;
}

const rise = (d: number) => ({
  initial: { opacity: 0, y: 28 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.8, delay: d, ease: [0.2, 0.8, 0.2, 1] as const },
});

export default function Intro({ accounts, txns, rings, ringsCaught, ringsTotal, precision, victimsShared, victimsAlone, onEnter, onDemo }: Props) {
  const t = useCountUp(txns, 1800);
  void accounts;
  const ratio = victimsAlone ? victimsShared / victimsAlone : 0;
  const r = useCountUp(rings, 1400);
  return (
    <motion.section className="intro" initial={{ opacity: 1 }} exit={{ opacity: 0, transition: { duration: 0.8 } }} aria-label="Introduction">
      <div className="intro-inner">
        <motion.p className="intro-kicker" {...rise(0.1)}>
          Hackday 2.0, challenge FIN06
        </motion.p>
        <motion.h2 className="intro-title" {...rise(0.25)}>
          Scam money
          <br />
          hides between
          <br />
          banks.
        </motion.h2>
        <motion.p className="intro-lede" {...rise(0.45)}>
          A mule account takes money from scam victims and passes it on within minutes, usually to another bank, until it leaves as cash. Each bank sees one ordinary-looking hop. MuleScope looks at all of
          them at once.
        </motion.p>
        <motion.dl className="intro-stats" {...rise(0.6)}>
          <div>
            <dt>Synthetic transfers</dt>
            <dd>{t.toLocaleString('en-IN')}</dd>
          </div>
          <div>
            <dt>
              more victims reached by sharing ({victimsShared} vs {victimsAlone})
            </dt>
            <dd className="gold">{ratio.toFixed(1)}×</dd>
          </div>
          <div>
            <dt>Rings detected</dt>
            <dd className="hot">{r}</dd>
          </div>
          <div>
            <dt>Precision, {ringsCaught} of {ringsTotal} planted rings caught</dt>
            <dd>{precision.toFixed(2)}</dd>
          </div>
        </motion.dl>
        <motion.div className="intro-actions" {...rise(0.8)}>
          <button type="button" className="btn-hero" onClick={onDemo} autoFocus>
            <svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 4l14 8-14 8z" fill="currentColor" />
            </svg>
            Watch the 60-second demo
          </button>
          <button type="button" className="btn-outline" onClick={onEnter}>
            Explore on my own
          </button>
          <span className="intro-note">Simulation. Every bank, person and transfer is fictional.</span>
        </motion.div>
      </div>
    </motion.section>
  );
}
