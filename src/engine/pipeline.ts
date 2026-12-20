import { detectRings } from './cluster';
import { computeFeatures, type FeatureResult } from './features';
import { DEFAULT_CONFIG, generate, type GenConfig } from './generate';
import { scoreAccounts } from './score';
import type { Dataset, Scored } from './types';

export interface Analysis {
  ds: Dataset;
  fr: FeatureResult;
  scored: Scored[];
  scores: number[];
  timings: { generate: number; features: number; score: number };
}

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

export function analyse(cfg: GenConfig = DEFAULT_CONFIG): Analysis {
  const t0 = now();
  const ds = generate(cfg);
  const t1 = now();
  const fr = computeFeatures(ds);
  const t2 = now();
  const scored = scoreAccounts(ds, fr);
  const t3 = now();
  return {
    ds,
    fr,
    scored,
    scores: scored.map((s) => s.score),
    timings: { generate: t1 - t0, features: t2 - t1, score: t3 - t2 },
  };
}

export { detectRings };
