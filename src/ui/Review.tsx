import { AnimatePresence, motion } from 'framer-motion';
import { useState } from 'react';

export type Decision = { kind: 'confirmed' | 'cleared'; reason: string; at: number };

const CLEAR_REASONS = ['Verified with the customer by phone', 'Known business with a regular pattern', 'Group collection, such as a trip or event', 'Salary or family transfers', 'Other, noted in the case'];

/** Confirm or clear a flagged account. Clearing removes it from rings until the decision is undone. */
export default function Review({ decision, flagged, onDecide }: { decision: Decision | undefined; flagged: boolean; onDecide: (d: Decision | null) => void }) {
  const [choosing, setChoosing] = useState(false);
  if (decision) {
    return (
      <div className={`review done ${decision.kind}`}>
        <span className="review-status">
          {decision.kind === 'confirmed' ? 'Confirmed as a mule account' : 'Cleared as legitimate'}
          <span className="review-reason">{decision.reason}</span>
        </span>
        <button type="button" className="btn-ghost small-btn" onClick={() => onDecide(null)}>
          Undo
        </button>
      </div>
    );
  }
  if (!flagged) return null;
  return (
    <div className="review">
      <span className="review-q">Your decision</span>
      <div className="review-actions">
        <button type="button" className="btn-primary" onClick={() => onDecide({ kind: 'confirmed', reason: 'Reviewed the evidence; refer for a debit hold.', at: Date.now() })}>
          Confirm as mule
        </button>
        <button type="button" className="btn-clear" aria-expanded={choosing} onClick={() => setChoosing((c) => !c)}>
          Clear as legitimate
        </button>
      </div>
      <AnimatePresence>
        {choosing && (
          <motion.ul className="clear-reasons" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}>
            {CLEAR_REASONS.map((r) => (
              <li key={r}>
                <button
                  type="button"
                  onClick={() => {
                    setChoosing(false);
                    onDecide({ kind: 'cleared', reason: r, at: Date.now() });
                  }}
                >
                  {r}
                </button>
              </li>
            ))}
          </motion.ul>
        )}
      </AnimatePresence>
    </div>
  );
}
