import { AnimatePresence, motion } from 'framer-motion';
import { useEffect } from 'react';

export interface StoryStep {
  title: string;
  body: string;
  /** How long autoplay waits on this step, in milliseconds. */
  hold: number;
}

interface Props {
  steps: StoryStep[];
  index: number | null;
  autoplay: boolean;
  onIndex: (i: number | null) => void;
  onAutoplay: (on: boolean) => void;
}

export default function Story({ steps, index, autoplay, onIndex, onAutoplay }: Props) {
  useEffect(() => {
    if (index === null || !autoplay) return;
    const id = setTimeout(() => onIndex(index + 1 < steps.length ? index + 1 : null), steps[index].hold);
    return () => clearTimeout(id);
  }, [index, autoplay, steps, onIndex]);

  useEffect(() => {
    if (index === null) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') onIndex(Math.min(steps.length - 1, index + 1));
      else if (e.key === 'ArrowLeft') onIndex(Math.max(0, index - 1));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [index, steps.length, onIndex]);

  return (
    <AnimatePresence>
      {index !== null && (
        <motion.div className="story glass" initial={{ opacity: 0, y: 20, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: 20, x: '-50%' }} role="region" aria-label="Guided demo" aria-live="polite">
          <div className="story-progress" aria-hidden="true">
            {steps.map((_, i) => (
              <span key={i} className={i < index ? 'done' : i === index ? 'now' : ''}>
                {i === index && autoplay && <motion.i key={`p${index}`} initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ duration: steps[index].hold / 1000, ease: 'linear' }} />}
              </span>
            ))}
          </div>
          <AnimatePresence mode="wait">
            <motion.div key={index} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.3 }}>
              <p className="story-step">
                Step {index + 1} of {steps.length}
              </p>
              <h2 className="story-title">{steps[index].title}</h2>
              <p className="story-body">{steps[index].body}</p>
            </motion.div>
          </AnimatePresence>
          <div className="story-actions">
            <button type="button" className="btn-ghost" onClick={() => onIndex(null)}>
              Exit demo
            </button>
            <button type="button" className="btn-ghost" onClick={() => onAutoplay(!autoplay)} aria-pressed={autoplay}>
              {autoplay ? 'Pause' : 'Autoplay'}
            </button>
            <span className="story-spacer" />
            <button type="button" className="btn-ghost" disabled={index === 0} onClick={() => onIndex(index - 1)}>
              Back
            </button>
            <button type="button" className="btn-primary" onClick={() => onIndex(index + 1 < steps.length ? index + 1 : null)}>
              {index + 1 < steps.length ? 'Next' : 'Finish'}
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
