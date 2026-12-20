# MuleScope

**Hackday 2.0, challenge FIN06: Cross-Bank Mule Network Detection (Graph Demo).**

**Live demo: https://mulescope-one.vercel.app** · Code: https://github.com/DG10911/mulescope · Deck: [`deck/MuleScope-FIN06.pptx`](deck/MuleScope-FIN06.pptx) · Video: [`deck/MuleScope-demo.mp4`](deck/MuleScope-demo.mp4)

Open the live demo and press **Watch the 60-second demo** for a guided tour, or **Live month** to watch a month of alerts arrive.

MuleScope finds mule networks that move scam money across banks. It generates a month of synthetic banking for five fictional banks, plants mule rings alongside legitimate accounts that look suspicious on purpose, and scores every account with reasons an analyst can check. It then groups alerts into rings, lists the customers who were probably scammed, and measures precision, recall and false alarms against the planted truth.

> Simulation only. Every bank, person and transaction is synthetic. No real data, credentials or identifiers are used.

## Run it

```bash
cd hackday
npm install
npm run dev        # http://localhost:5173
npm test           # 15 engine tests
npm run eval       # precision / recall on five seeds, printed to the terminal
npm run build      # static site in dist/, deployable anywhere
```

Everything runs in the browser. There is no server and no data leaves the page.

## What you can do

- **Guided demo.** "Watch the 60-second demo" on the intro (or the Guided demo button) walks through seven steps: the five banks, what one bank sees alone, the rings that appear when data is shared, a ring replay, one account's reasons, the victims to call, and the results. Every number in the captions comes from the live data. Use the arrow keys or Autoplay.
- **Live month.** Replays all of November in about 45 seconds. Each ring stays hidden until the moment its alert would have fired, then flashes into view with an alert toast. A running total shows how much money was still stoppable.
- **Golden hour.** Every ring shows when its alert would have fired, using only the transfers seen up to that moment, and how much money had not yet left. The replay pops an "Alert raised" badge at that instant.
- **Analyst review.** Confirm an alert as a mule, or clear it as legitimate with a reason. Cleared accounts leave the rings and turn green, and decisions are saved in the browser. This is how false alarms get corrected.
- **View as one bank.** The "View as" bar re-runs the detector on only what one bank can see. Other banks go dark, and a card shows what that bank can flag, how much of any ring it holds, and how many victims it can reach.
- **Case file.** Each ring has a printable case file: summary, actions per bank, every flagged account with its reasons, the full money trail and the likely victims. Save it as a PDF from the print dialog.
- **Intro.** A short opening that states the problem and the headline results.
- **3D network.** The five banks are glowing districts on a dark plane. Everyday money flows between accounts as gold light. Flagged accounts rise above the plane as red embers, higher for a higher risk score, joined by red arcs. Money leaving the system drains into a cash-out portal. Drag to orbit and scroll to zoom; the camera flies to whatever you select. A 2D map is one click away, and it is also the fallback when WebGL is not available.
- **Rings.** Pick a ring to see its accounts, the money trail and the likely victims. Press **Replay the money trail** to watch the transfers fly in time order, with a running clock.
- **Account dossier.** A risk gauge, a bar showing how each reason code adds to the score, every reason with its evidence ("99% of ₹1,04,686 received was sent on within a day; median hold 80 min"), daily money in and out, and the main counterparties.
- **Search.** Press ⌘K (or /) to jump to any account token or ring. Esc steps back.
- **Live tape.** Recent transfers between flagged accounts scroll along the bottom; click one to open its ring.
- **Evaluation.** Precision, recall, F1, false alarms and rings caught at any threshold. Also: a precision-recall curve against two baselines, a strip of every account's score, a confusion matrix, recall by scheme, and tables explaining each false alarm and each missed mule.
- **Show ground truth.** Colours false alarms amber and missed mules violet, on the graph and in the ring list.
- **Export alerts (CSV).** Token, bank, score, ring and reason codes. No personal identifiers.

## Results (seed 2026, threshold 45)

| | Precision | Recall | False alarms |
|---|---|---|---|
| MuleScope | 0.98 | 0.92 | 1 of 959 legitimate |
| Same rules, no mitigating factors | 0.96 | 0.92 | 2 |
| Top 49 accounts by counterparties | 0.00 | 0.00 | 49 |

9 of 10 planted rings caught. Across five seeds (2026, 7, 42, 99, 1234) at the same threshold, F1 is 0.95–0.97, with 0–2 false alarms and 9 of 10 rings caught each time. The one ring it misses is the deliberately hard low-and-slow ring, which holds money for days and forwards rounded amounts. Features and scoring take 40–140 ms for 48,000 transactions in Node. `npx tsx scripts/compare.ts` reproduces the table.

## Why sharing matters (seed 2026, threshold 45)

Each bank re-runs the same detector on only the transfers it can see; accounts at other banks become anonymous.

| | Each bank alone | All banks, shared as tokens |
|---|---|---|
| Planted mule accounts flagged (recall) | 0.90 | 0.92 |
| Share of a ring the best-placed bank can see, on average | 36% | 100% |
| Rings reconstructed | 2 fragments | 9 complete rings, 3.9 banks each |
| Likely victims the banks can contact | 13 | 78 |

Account-level detection barely changes, because rapid pass-through is visible to one bank. What sharing adds is the whole ring and the victims who bank elsewhere. Across five seeds, banks alone reach 13–24 victims against 73–88 shared. `npx tsx scripts/silo.ts` reproduces this.

## The golden hour (seed 2026, threshold 45)

Each planted ring was replayed transfer by transfer, scoring only what had happened so far.

- Median time from the first scam payment to the alert: **2.9 hours** (2.9 to 4.3 hours across seeds 2026, 7 and 42).
- At the moment of the alert, **91%** of the money the rings eventually cashed out had not yet left (91 to 93% across those seeds). A freeze at alert time could have stopped it.
- The low-and-slow ring never triggers an alert, and the Evaluation page says so.

`npx tsx scripts/golden.ts` reproduces this. Real freezes take time to arrange, so treat this as an upper bound.

## Demo video

`deck/MuleScope-demo.mp4` is a screen recording of the guided demo, captured with Playwright.

## How it works

1. **Synthetic data** (`src/engine/generate.ts`). Salaries, rent, shopping, aggregator settlements, payments between friends and cash withdrawals. Six planted schemes: collection (fan-in), layering chains with a split and merge, structuring just under ₹50,000, round-trip cycles, dormant accounts that wake up, and low-and-slow.
2. **Look-alikes on purpose.** Payment aggregators, payroll batches, the electricity board, busy shops, home tutors collecting fees, trip organisers who collect from friends and pay a travel agency within hours, and flatmates passing rent around in a circle.
3. **Features** (`src/engine/features.ts`). Each account's incoming money is matched first-in, first-out to its outgoing money. That gives how long money is held, which inflows were relayed within 3 hours, the longest relay chain, round-trip cycles, splits funded from fresh money, and rapid cash-outs.
4. **Scoring** (`src/engine/score.ts`). Ten risk codes (R01–R10) and four mitigating codes (M01–M04), each with evidence in plain words, plus one round of graph propagation. The detector never reads the labels; a test flips every label and checks that no score changes.
5. **Rings and victims** (`src/engine/cluster.ts`). Flagged accounts that exchanged money are grouped into rings, which are named by their dominant scheme. Customers who paid a flagged account once and got nothing back are listed as likely victims.

## Privacy and errors

Accounts appear only as keyed-hash tokens (`NWB-3FA2C1`), so banks can match a counterparty without learning who it is. A score is a reason to look, not proof. Every alert shows its reasons so an analyst can clear it quickly, and the bank that owns the account makes the final decision.

## Stack

TypeScript, React 18, Vite, three.js with react-three-fiber, drei and postprocessing (bloom), framer-motion, d3-force (layout in a Web Worker), Canvas 2D fallback, Vitest.

## Presentation

`deck/MuleScope-FIN06.pptx` has the 7 recommended slides: problem, solution, users, technical approach, market, scalability and next steps. `deck/build-deck.cjs` regenerates it from the screenshots in `deck/img/`.
