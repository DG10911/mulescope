import { analyse } from '../src/engine/pipeline';
import { confusion, degreeBaseline, topK, withoutMitigations, ringRecall } from '../src/engine/metrics';
const TH = 45;
for (const seed of [2026, 7, 42, 99, 1234]) {
  const a = analyse({ seed, retail: 900, rings: 10 });
  const c = confusion(a.ds, a.scores, TH);
  const k = c.tp + c.fp;
  const d = confusion(a.ds, topK(degreeBaseline(a.scored), k), 1);
  const n = confusion(a.ds, withoutMitigations(a.scored), TH);
  const rr = ringRecall(a.ds, a.scores, TH);
  console.log(seed, `ours P${c.precision.toFixed(2)} R${c.recall.toFixed(2)} F1 ${c.f1.toFixed(2)} FP${c.fp}/${c.fp + c.tn}`, `| nomit P${n.precision.toFixed(2)} R${n.recall.toFixed(2)} FP${n.fp}`, `| degree top${k} P${d.precision.toFixed(2)} R${d.recall.toFixed(2)} FP${d.fp}`, `| rings ${rr.caught}/${rr.total}`, `| ${Math.round(a.timings.features + a.timings.score)}ms`);
}
