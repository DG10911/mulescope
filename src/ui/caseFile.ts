import type { Analysis } from '../engine/pipeline';
import { REASONS } from '../engine/score';
import { OUTSIDE, type Ring } from '../engine/types';
import { clock, inr, publicKind } from './format';

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Opens a printable case file for a ring. The browser's print dialog can save it as a PDF. */
export function openCaseFile(a: Analysis, ring: Ring, threshold: number) {
  const { ds } = a;
  const set = new Set(ring.members);
  const trail = ds.txns.filter((t) => (set.has(t.from) && (set.has(t.to) || t.to === OUTSIDE)) || (set.has(t.to) && ring.victims.includes(t.from)));
  const byBank = new Map<string, number[]>();
  ring.members.forEach((m) => {
    const b = ds.accounts[m].bank;
    byBank.set(b, [...(byBank.get(b) ?? []), m]);
  });
  const victimsByBank = new Map<string, number[]>();
  ring.victims.forEach((v) => {
    const b = ds.accounts[v].bank;
    victimsByBank.set(b, [...(victimsByBank.get(b) ?? []), v]);
  });
  const cashOut = trail.filter((t) => t.to === OUTSIDE).reduce((s, t) => s + t.amount, 0);
  const intake = trail.filter((t) => ring.victims.includes(t.from)).reduce((s, t) => s + t.amount, 0);
  const caseId = `MS-${ds.seed}-R${ring.id}`;
  const generated = new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' });
  const bankName = (id: string) => ds.banks.find((b) => b.id === id)!.name;

  const memberRows = ring.members
    .map((m) => {
      const acc = ds.accounts[m];
      const s = a.scored[m];
      const reasons = s.reasons
        .map((r) => `<li><b>${r.code} ${esc(REASONS[r.code].title)} (${r.points > 0 ? '+' : ''}${r.points})</b><br>${esc(r.evidence)}</li>`)
        .join('');
      return `<tr><td><b>${acc.token}</b><br><span class="muted">${esc(bankName(acc.bank))}<br>${esc(publicKind(acc))}, opened ${s.features.ageDays} days ago</span></td><td class="num score">${s.score}</td><td><ul>${reasons}</ul></td></tr>`;
    })
    .join('');

  const trailRows = trail
    .map((t) => {
      const from = ds.accounts[t.from].token;
      const to = t.to === OUTSIDE ? (t.channel === 'CASH' ? 'Cash withdrawal' : 'Transfer outside the consortium') : ds.accounts[t.to].token;
      const kind = ring.victims.includes(t.from) ? 'Victim payment' : t.to === OUTSIDE ? 'Exit' : 'Hop';
      return `<tr><td>${clock(ds, t.t)}</td><td>${from}</td><td>${to}</td><td>${t.channel}</td><td>${kind}</td><td class="num">${inr(t.amount)}</td></tr>`;
    })
    .join('');

  const actions = [...byBank.entries()]
    .map(
      ([b, ms]) =>
        `<li><b>${esc(bankName(b))}</b>: review ${ms.length} flagged ${ms.length === 1 ? 'account' : 'accounts'} (${ms.map((m) => ds.accounts[m].token).join(', ')}). Consider a temporary debit hold while the review runs.${victimsByBank.get(b) ? ` Call ${victimsByBank.get(b)!.length} likely ${victimsByBank.get(b)!.length === 1 ? 'victim' : 'victims'}.` : ''}</li>`,
    )
    .join('');
  const victimOnly = [...victimsByBank.entries()]
    .filter(([b]) => !byBank.has(b))
    .map(([b, vs]) => `<li><b>${esc(bankName(b))}</b>: call ${vs.length} likely ${vs.length === 1 ? 'victim' : 'victims'} (${vs.map((v) => ds.accounts[v].token).join(', ')}).</li>`)
    .join('');

  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Case file ${caseId}</title>
<style>
  @page { size: A4; margin: 16mm; }
  * { box-sizing: border-box; }
  body { font: 12.5px/1.5 -apple-system, "Segoe UI", Roboto, sans-serif; color: #15212b; margin: 0; padding: 28px; max-width: 900px; }
  .sim { background: #fff4d9; color: #7a5200; border: 1px solid #f0d08a; padding: 8px 12px; border-radius: 8px; font-weight: 600; margin-bottom: 18px; }
  header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #15212b; padding-bottom: 12px; margin-bottom: 18px; }
  h1 { font-size: 24px; margin: 0; letter-spacing: -0.01em; }
  h2 { font-size: 15px; margin: 26px 0 8px; }
  .muted { color: #5b6876; }
  .facts { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; }
  .facts div { border: 1px solid #d5dbe0; border-radius: 8px; padding: 10px; }
  .facts dt { font-size: 11px; color: #5b6876; }
  .facts dd { margin: 2px 0 0; font-size: 18px; font-weight: 700; }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 11px; color: #5b6876; border-bottom: 1px solid #c9d0d6; padding: 6px; }
  td { border-bottom: 1px solid #e6eaed; padding: 6px; vertical-align: top; }
  td ul { margin: 0; padding-left: 16px; }
  td li { margin-bottom: 4px; }
  .num { text-align: right; white-space: nowrap; }
  .score { font-size: 18px; font-weight: 700; color: #9e2a22; }
  .actions li { margin-bottom: 6px; }
  footer { margin-top: 28px; font-size: 11px; color: #5b6876; border-top: 1px solid #d5dbe0; padding-top: 10px; }
  @media print { body { padding: 0; } .noprint { display: none; } }
  .noprint { position: fixed; top: 16px; right: 16px; }
  .noprint button { font: inherit; padding: 8px 14px; border-radius: 8px; border: 1px solid #15212b; background: #15212b; color: #fff; cursor: pointer; }
</style></head><body>
<div class="noprint"><button onclick="window.print()">Save as PDF</button></div>
<div class="sim">Simulation. Every bank, account and transfer in this file is synthetic. Generated by MuleScope for Hackday 2.0 (FIN06).</div>
<header><div><p class="muted" style="margin:0">MuleScope case file</p><h1>Ring ${ring.id}: ${esc(ring.typology)}</h1></div>
<div class="muted" style="text-align:right">Case ${caseId}<br>Generated ${generated}<br>Alert threshold ${threshold}</div></header>
<dl class="facts">
  <div><dt>Accounts</dt><dd>${ring.members.length}</dd></div>
  <div><dt>Banks involved</dt><dd>${ring.banks.length}</dd></div>
  <div><dt>Paid in by likely victims</dt><dd>${inr(intake)}</dd></div>
  <div><dt>Left the system</dt><dd>${inr(cashOut)}</dd></div>
</dl>
<p>Activity from ${clock(ds, ring.firstT)} to ${clock(ds, ring.lastT)}. ${ring.victims.length} likely ${ring.victims.length === 1 ? 'victim' : 'victims'} paid into the ring once and received nothing back. ${inr(ring.volume)} moved between ring accounts.</p>
<h2>Recommended actions, by bank</h2>
<ul class="actions">${actions}${victimOnly}</ul>
<h2>Accounts and the reasons they were flagged</h2>
<table><thead><tr><th>Account</th><th class="num">Score</th><th>Reasons and evidence</th></tr></thead><tbody>${memberRows}</tbody></table>
<h2>Money trail (${trail.length} transfers)</h2>
<table><thead><tr><th>When</th><th>From</th><th>To</th><th>Channel</th><th>Type</th><th class="num">Amount</th></tr></thead><tbody>${trailRows}</tbody></table>
<footer>A risk score is a reason to review, not proof of wrongdoing. Each bank decides on its own accounts, and customers whose transfers are held must be told how to appeal. Accounts appear only as consortium tokens; no names, phone numbers or account numbers are shared between banks.</footer>
</body></html>`;

  const w = window.open('', '_blank');
  if (!w) {
    const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `mulescope-case-${caseId}.html`;
    link.click();
    URL.revokeObjectURL(url);
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
}
