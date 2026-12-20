import type { Analysis } from '../engine/pipeline';
import type { Ring } from '../engine/types';

/** Downloads the current alerts with reason codes. Tokens only: no personal identifiers. */
export function exportAlerts(a: Analysis, threshold: number, rings: Ring[]) {
  const ringOf = new Map<number, number>();
  rings.forEach((r) => r.members.forEach((m) => ringOf.set(m, r.id)));
  const rows = [['token', 'bank', 'risk_score', 'ring', 'reason_codes', 'top_reason_evidence']];
  for (const s of [...a.scored].sort((x, y) => y.score - x.score)) {
    if (s.score < threshold) break;
    const acc = a.ds.accounts[s.id];
    const pos = s.reasons.filter((r) => r.points > 0);
    rows.push([acc.token, acc.bank, String(s.score), String(ringOf.get(s.id) ?? ''), s.reasons.map((r) => r.code).join(' '), pos[0]?.evidence ?? '']);
  }
  const csv = rows.map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `mulescope-alerts-seed${a.ds.seed}-t${threshold}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
