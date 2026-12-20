import { motion } from 'framer-motion';
import type { SiloStats } from '../engine/silo';
import type { BankId, Dataset } from '../engine/types';
import { BANK_COLORS } from './format';

export default function LensCard({ ds, lens, silo }: { ds: Dataset; lens: BankId; silo: SiloStats }) {
  const b = silo.perBank.find((x) => x.bank === lens)!;
  const name = ds.banks.find((x) => x.id === lens)!.name;
  return (
    <motion.div className="lens-card glass" initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} style={{ ['--bank' as string]: BANK_COLORS[lens] }}>
      <p className="lens-kicker">What {name} sees on its own</p>
      <dl>
        <div>
          <dt>Its own accounts</dt>
          <dd>{b.accounts.toLocaleString('en-IN')}</dd>
        </div>
        <div>
          <dt>Flagged alone</dt>
          <dd className="hot">{b.flagged}</dd>
        </div>
        <div>
          <dt>Most of any ring it can see</dt>
          <dd>{Math.round(b.bestRingShare * 100)}%</dd>
        </div>
        <div>
          <dt>Victims it can identify</dt>
          <dd className="warm">{b.victims}</dd>
        </div>
      </dl>
      <p className="lens-note">
        Money sent to another bank vanishes from its view. Together, the five banks reconstruct {silo.ringsShared} full rings and reach {silo.victimsShared} likely victims.
      </p>
    </motion.div>
  );
}
