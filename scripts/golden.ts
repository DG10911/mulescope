import { analyse } from '../src/engine/pipeline';
import { goldenHour } from '../src/engine/goldenHour';
const TH = 45;
for (const seed of [2026, 7, 42]) {
  const a = analyse({ seed, retail: 900, rings: 10 });
  const t0 = performance.now();
  const rows = a.ds.rings.map((r) => ({ r, g: goldenHour(a.ds, r.members, r.victims, TH) }));
  const ms = performance.now() - t0;
  let lost = 0, saved = 0;
  const mins: number[] = [];
  for (const { r, g } of rows) {
    lost += g.totalExited;
    saved += g.exitedAfterAlert;
    if (g.minutesToAlert !== null) mins.push(g.minutesToAlert);
    console.log(`  ${r.typology.padEnd(12)} alert ${g.minutesToAlert === null ? 'never' : g.minutesToAlert + ' min'} | victims in ${Math.round(g.totalVictimIn)} | exited before ${Math.round(g.exitedBeforeAlert)} after ${Math.round(g.exitedAfterAlert)}`);
  }
  mins.sort((x, y) => x - y);
  console.log(seed, `median ${mins[mins.length >> 1]} min | preventable share ${(saved / lost * 100).toFixed(0)}% | ${Math.round(ms)} ms`);
}
