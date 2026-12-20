import { analyse } from '../src/engine/pipeline';
analyse({ seed: 1, retail: 900, rings: 10 }); // warm up
for (const [retail, rings] of [[380, 6], [900, 10], [2000, 16], [5000, 30]]) {
  const runs = [1, 2, 3].map((s) => analyse({ seed: s, retail, rings }));
  const t = runs.map((r) => r.timings.features + r.timings.score).sort((a, b) => a - b)[1];
  console.log(JSON.stringify({ accounts: runs[0].ds.accounts.length, txns: runs[0].ds.txns.length, ms: Math.round(t) }));
}
