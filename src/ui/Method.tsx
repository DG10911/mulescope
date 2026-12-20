import { REASONS } from '../engine/score';
import type { ReasonCode } from '../engine/types';

const STEPS = [
  {
    title: 'Generate a month of synthetic banking',
    body: 'Five fictional banks, about a thousand customers, and roughly 48,000 transfers over 30 days: salaries, rent, shopping, aggregator settlements and payments between friends. Mule rings are then planted on top, using six schemes: collection, layering, structuring, round-tripping, dormant accounts that wake up, and a deliberately hard low-and-slow ring.',
  },
  {
    title: 'Add legitimate look-alikes on purpose',
    body: 'Payment aggregators settle almost everything they receive every day. Employers pay dozens of people in one batch. Tutors collect fees from many students. Trip organisers collect from friends and pay a travel agency within hours. Flatmates pass rent around in a circle. A detector that cannot tell these apart from mules is not useful.',
  },
  {
    title: 'Follow the money, not just the counts',
    body: 'For every account, incoming money is matched first-in, first-out to outgoing money. This gives how long money sits before it moves on, which inflows were relayed within three hours, and whether a chain of such relays comes back to where it started.',
  },
  {
    title: 'Score with reasons an analyst can check',
    body: 'Each signal adds points and carries its evidence in plain words. Mitigating factors subtract points. One round of graph propagation raises accounts whose money mostly flows to and from other high-risk accounts. The score is capped at 100.',
  },
  {
    title: 'Group alerts into rings and find victims',
    body: 'Flagged accounts that exchanged money are grouped into rings and named by their dominant scheme. Customers who paid a flagged account once and never got money back are listed as likely victims, so their banks can call them while recovery is still possible.',
  },
  {
    title: 'Compare each bank alone with all banks together',
    body: 'The same detector is re-run five times, once per bank, on only the transfers that bank can see; accounts elsewhere become anonymous. Each bank flags its own mules nearly as well, but it holds well under half of any ring and can reach only a fraction of the victims. That gap is the case for sharing.',
  },
  {
    title: 'Find the golden hour',
    body: 'Each ring is replayed transfer by transfer, scoring only what had happened so far, to find the moment its first account crosses the threshold. The app reports how long after the first scam payment that was, and how much money had not yet left the ring. That is the money a freeze could still stop.',
  },
  {
    title: 'Measure honestly',
    body: 'Because the rings are planted, precision, recall and false alarms can be measured at every threshold and compared with simpler approaches. The ground-truth labels are never read by the detector; a test flips every label and checks that no score changes.',
  },
];

export default function Method() {
  const codes = Object.keys(REASONS) as ReasonCode[];
  return (
    <main className="method">
      <article>
        <h2>How MuleScope works</h2>
        <p className="lede">
          A mule account receives money from fraud victims and passes it on quickly, often to an account at a different bank, until it is withdrawn as cash or sent abroad. Each bank sees only its own part of the
          trail. MuleScope shows what a shared, privacy-preserving view across banks could catch, and what it would still miss.
        </p>

        <ol className="steps">
          {STEPS.map((s) => (
            <li key={s.title}>
              <h3>{s.title}</h3>
              <p>{s.body}</p>
            </li>
          ))}
        </ol>

        <h3>Reason codes</h3>
        <table className="mini wide codes">
          <thead>
            <tr>
              <th scope="col">Code</th>
              <th scope="col">Signal</th>
              <th scope="col">What it means</th>
            </tr>
          </thead>
          <tbody>
            {codes.map((c) => (
              <tr key={c} className={REASONS[c].kind === 'mitigating' ? 'mitigating' : ''}>
                <td>{c}</td>
                <td>{REASONS[c].title}</td>
                <td>{REASONS[c].why}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <h3>Privacy between banks</h3>
        <p>
          Banks never share names, phone numbers or account numbers. Each account appears as a token such as <code>NWB-3FA2C1</code>, derived from a keyed hash that only the consortium can compute, so two banks can
          tell they are looking at the same counterparty without learning who it is. Only transfer amounts, times and token pairs are pooled.
        </p>

        <h3>When the detector is wrong</h3>
        <p>
          A score is a reason to look, not proof of wrongdoing. Every alert lists the signals behind it, so an analyst can check it in seconds. In the account panel the analyst can confirm the alert, or clear it as
          legitimate with a reason, for example a verified trip organiser. Cleared accounts drop out of the rings straight away, and the decision is kept so the same account is not flagged again for that
          pattern. Customers whose transfers are held must have a clear way to appeal, and the bank that holds the account makes the final call, never the shared model.
        </p>

        <h3>Limits</h3>
        <ul className="limits">
          <li>The data is synthetic. Real behaviour is messier, and the weights would need tuning on real, labelled cases.</li>
          <li>Rings that hold money for days and forward rounded amounts are mostly missed in a 30-day window.</li>
          <li>The score is rule-based on purpose, so every point can be explained. A learned model could sit on top once there is labelled history.</li>
        </ul>

        <p className="muted small">
          Built for Hackday 2.0, challenge FIN06: Cross-Bank Mule Network Detection. All banks, people and transactions are fictional. This is a simulation, not financial or legal advice.
        </p>
      </article>
    </main>
  );
}
