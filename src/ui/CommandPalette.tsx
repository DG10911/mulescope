import { AnimatePresence, motion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Analysis } from '../engine/pipeline';
import type { Ring } from '../engine/types';
import { publicKind, riskColor } from './format';

interface Props {
  open: boolean;
  onClose: () => void;
  a: Analysis;
  rings: Ring[];
  threshold: number;
  onSelectRing: (id: number) => void;
  onSelectAccount: (id: number) => void;
}

type Item = { kind: 'ring'; id: number; title: string; sub: string; score: number } | { kind: 'account'; id: number; title: string; sub: string; score: number };

export default function CommandPalette({ open, onClose, a, rings, threshold, onSelectRing, onSelectAccount }: Props) {
  const [q, setQ] = useState('');
  const [i, setI] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (open) {
      setQ('');
      setI(0);
      setTimeout(() => input.current?.focus(), 30);
    }
  }, [open]);

  const items = useMemo<Item[]>(() => {
    const s = q.trim().toUpperCase();
    const ringItems: Item[] = rings
      .filter((r) => r.members.length > 1)
      .map((r) => ({ kind: 'ring', id: r.id, title: `Ring ${r.id}: ${r.typology}`, sub: `${r.members.length} accounts across ${r.banks.join(', ')}`, score: r.maxScore }));
    const accts: Item[] = a.scored
      .filter((x) => (s ? a.ds.accounts[x.id].token.includes(s) : x.score >= threshold))
      .sort((x, y) => y.score - x.score)
      .slice(0, 40)
      .map((x) => ({ kind: 'account', id: x.id, title: a.ds.accounts[x.id].token, sub: publicKind(a.ds.accounts[x.id]), score: x.score }));
    const rf = s ? ringItems.filter((r) => r.title.toUpperCase().includes(s)) : ringItems;
    return [...rf, ...accts].slice(0, 9);
  }, [q, rings, a, threshold]);

  const choose = (it: Item) => {
    if (it.kind === 'ring') onSelectRing(it.id);
    else onSelectAccount(it.id);
    onClose();
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div className="palette-backdrop" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onMouseDown={onClose}>
          <motion.div
            className="palette glass"
            role="dialog"
            aria-label="Search accounts and rings"
            initial={{ y: -16, scale: 0.98, opacity: 0 }}
            animate={{ y: 0, scale: 1, opacity: 1 }}
            exit={{ y: -10, opacity: 0 }}
            transition={{ duration: 0.2 }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <input
              ref={input}
              value={q}
              placeholder="Type a token such as NWB-9C7A28, or a scheme such as layering"
              onChange={(e) => {
                setQ(e.target.value);
                setI(0);
              }}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault();
                  setI((x) => Math.min(items.length - 1, x + 1));
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault();
                  setI((x) => Math.max(0, x - 1));
                } else if (e.key === 'Enter' && items[i]) choose(items[i]);
                else if (e.key === 'Escape') onClose();
              }}
              aria-label="Search"
            />
            <ul className="palette-list" role="listbox">
              {items.length === 0 && <li className="palette-empty">No account or ring matches “{q}”.</li>}
              {items.map((it, k) => (
                <li key={`${it.kind}${it.id}`} role="option" aria-selected={k === i}>
                  <button type="button" onMouseEnter={() => setI(k)} onClick={() => choose(it)}>
                    <span className="p-score" style={{ background: riskColor(Math.max(20, it.score)) }}>
                      {it.score}
                    </span>
                    <span className="p-body">
                      <span className="p-title">{it.title}</span>
                      <span className="p-sub">
                        {it.kind === 'ring' ? 'Ring' : 'Account'}: {it.sub}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="palette-foot">
              <span>
                <kbd>↑</kbd> <kbd>↓</kbd> to move
              </span>
              <span>
                <kbd>Enter</kbd> to open
              </span>
              <span>
                <kbd>Esc</kbd> to close
              </span>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
