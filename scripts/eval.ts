import { analyse } from '../src/engine/pipeline';
import { bestF1, confusion, degreeBaseline, prCurve, ringRecall } from '../src/engine/metrics';
import { detectRings } from '../src/engine/cluster';

const seeds = process.argv.slice(2).map(Number);
const list = seeds.length ? seeds : [2026, 7, 42, 99, 1234];
const TH = Number(process.env.TH ?? 50);
for (const seed of list) {
  const a = analyse({ seed, retail: 900, rings: 10 });
  const c = confusion(a.ds, a.scores, TH);
  const th = Array.from({ length: 101 }, (_, i) => i);
  const best = bestF1(prCurve(a.ds, a.scores, th));
  const deg = degreeBaseline(a.scored);
  const maxDeg = Math.max(...deg);
  const degBest = bestF1(prCurve(a.ds, deg, Array.from({ length: maxDeg + 1 }, (_, i) => i)));
  const rr = ringRecall(a.ds, a.scores, TH);
  const rings = detectRings(a.ds, a.scored, TH);
  console.log(
    `seed ${seed}: accts ${a.ds.accounts.length} txns ${a.ds.txns.length} mules ${a.ds.accounts.filter((x) => x.label).length} | ` +
      `@${TH} P ${c.precision.toFixed(2)} R ${c.recall.toFixed(2)} F1 ${c.f1.toFixed(2)} FP ${c.fp} FN ${c.fn} | best F1 ${best.f1.toFixed(2)}@${best.threshold} | ` +
      `degree best F1 ${degBest.f1.toFixed(2)} (P ${degBest.precision.toFixed(2)} R ${degBest.recall.toFixed(2)}) | rings caught ${rr.caught}/${rr.total}, detected ${rings.length} | ` +
      `${Math.round(a.timings.generate)}+${Math.round(a.timings.features)}+${Math.round(a.timings.score)} ms`,
  );
  if (process.env.VERBOSE) {
    for (const s of a.scored) {
      const acct = a.ds.accounts[s.id];
      const flagged = s.score >= TH;
      if (flagged !== (acct.label === 1)) {
        console.log(`  ${flagged ? 'FP' : 'FN'} ${acct.token} ${acct.desc} ${acct.typology ?? acct.lookAlike ?? ''} score ${s.score} :: ${s.reasons.map((r) => r.code + (r.points > 0 ? '+' : '') + r.points).join(' ')}`);
      }
    }
  }
}
