import { analyse } from '../src/engine/pipeline';
import { confusion } from '../src/engine/metrics';
import { prepareSilos, siloStats } from '../src/engine/silo';
const TH = 45;
for (const seed of [2026, 7, 42, 99, 1234]) {
  const a = analyse({ seed, retail: 900, rings: 10 });
  const prep = prepareSilos(a.ds);
  const s = siloStats(a.ds, prep, a.scored, TH);
  const ca = confusion(a.ds, prep.scores, TH);
  console.log(seed, `alone recall ${ca.recall.toFixed(2)} | best single-bank share of a ring ${(s.avgBestShare * 100).toFixed(0)}% | victims ${s.victimsAlone} alone vs ${s.victimsShared} shared | ${s.ringsAlone} fragments alone vs ${s.ringsShared} rings shared, ${s.avgBanksPerRing.toFixed(1)} banks each`);
}
