// Builds MuleScope-FIN06.pptx. Needs: pptxgenjs, sharp, react, react-dom, react-icons.
// Run from a folder that has those packages (React 19): cp build-deck.cjs <dir>/ && DECK_DIR=$PWD node <dir>/build-deck.cjs
const path = require('path');
const pptxgen = require('pptxgenjs');
const sharp = require('sharp');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const lu = require('react-icons/lu');

const DIR = process.env.DECK_DIR || __dirname;
const IMG = (f) => path.join(DIR, 'img', f);
const OUT = path.join(DIR, 'MuleScope-FIN06.pptx');

const C = {
  ink: '15212B',
  ink2: '4B5966',
  ink3: '6F7C88',
  page: 'E9EDF0',
  panel: 'FFFFFF',
  rule: 'D5DBE0',
  risk: 'C2342B',
  riskDeep: '9E2A22',
  coral: 'E2865A',
  blush: 'FBECEB',
  peach: 'FBF1E9',
  slate: '24333F',
  mist: 'A9B5BF',
};
const FONT = 'Calibri';

async function icon(name, color, size = 256) {
  const Comp = lu[name] || lu.LuCircle;
  const svg = renderToStaticMarkup(React.createElement(Comp, { color: '#' + color, size, strokeWidth: 1.8 }));
  const buf = await sharp(Buffer.from(svg)).png().toBuffer();
  return 'image/png;base64,' + buf.toString('base64');
}

(async () => {
  const pres = new pptxgen();
  pres.layout = 'LAYOUT_WIDE'; // 13.333 x 7.5
  pres.title = 'MuleScope: Cross-Bank Mule Network Detection (FIN06)';
  pres.author = 'Hackday 2.0 team';

  const label = (s, text, opts = {}) =>
    s.addText(text, { x: 0.6, y: 0.42, w: 6, h: 0.3, fontFace: FONT, fontSize: 13, bold: true, color: opts.color || C.risk, margin: 0 });
  const title = (s, text, opts = {}) =>
    s.addText(text, { x: 0.6, y: 0.78, w: opts.w || 12.1, h: opts.h || 0.9, fontFace: FONT, fontSize: opts.size || 34, bold: true, color: opts.color || C.ink, margin: 0, valign: 'top' });
  const footer = (s, n, dark = false) =>
    s.addText(`MuleScope  |  Team KAVACH  |  Hackday 2.0, FIN06  |  ${n} / 7`, { x: 0.6, y: 7.0, w: 6, h: 0.25, fontFace: FONT, fontSize: 10, color: dark ? C.mist : C.ink3, margin: 0 });

  // ---------- 1. Problem statement ----------
  {
    const s = pres.addSlide();
    s.background = { color: C.ink };
    label(s, 'Problem statement', { color: C.coral });
    s.addText('Team KAVACH  |  Devansh Goenka  |  SRM University KTR', { x: 6.9, y: 0.42, w: 5.85, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: 'F6C35B', align: 'right', margin: 0 });
    s.addText('Scam money hides in the gaps between banks', {
      x: 0.6, y: 0.85, w: 6.4, h: 1.9, fontFace: FONT, fontSize: 40, bold: true, color: 'FFFFFF', margin: 0, valign: 'top',
    });
    s.addText(
      [
        { text: 'A mule account takes money from fraud victims and forwards it within minutes, usually to an account at another bank, until it is withdrawn as cash or sent abroad.', options: { breakLine: true } },
        { text: ' ', options: { breakLine: true, fontSize: 8 } },
        { text: 'Each bank sees only one hop, and one hop looks ordinary. Simple rules make it worse: the busiest legitimate accounts (payment aggregators, payroll, billers) look more like mules than the mules do.' },
      ],
      { x: 0.6, y: 2.95, w: 6.2, h: 2.4, fontFace: FONT, fontSize: 17, color: 'D9DFE4', margin: 0, valign: 'top', paraSpaceAfter: 4 },
    );
    s.addText(
      [
        { text: '36%', options: { fontSize: 30, bold: true, color: 'F6C35B', breakLine: true } },
        { text: 'of a mule ring is the most that any single bank holds, on average across the rings we planted. Working alone, the five banks can reach 13 of the 78 likely victims.', options: { fontSize: 13.5, color: 'D9DFE4' } },
      ],
      { x: 0.6, y: 5.45, w: 6.2, h: 1.3, fontFace: FONT, margin: 0, valign: 'top' },
    );

    // Diagram: victims -> mule hops across four banks -> cash.
    const banks = ['Northwind', 'Kestrel Co-op', 'Tamarind', 'Meridian'];
    const bx = 7.45, bw = 1.25, gap = 0.18, top = 1.6, bh = 4.3;
    banks.forEach((b, i) => {
      const x = bx + i * (bw + gap);
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: top, w: bw, h: bh, fill: { color: C.slate }, line: { color: '3A4A57', width: 1 }, rectRadius: 0.12 });
      s.addText(b + ' Bank', { x, y: top + 0.12, w: bw, h: 0.5, fontFace: FONT, fontSize: 11, bold: true, color: 'C3CCD3', align: 'center', margin: 0 });
      s.addText('sees one hop', { x, y: top + bh - 0.45, w: bw, h: 0.3, fontFace: FONT, fontSize: 10, italic: true, color: C.mist, align: 'center', margin: 0 });
    });
    const ys = [2.65, 3.55, 2.95, 3.85];
    const pts = ys.map((y, i) => ({ x: bx + i * (bw + gap) + bw / 2, y }));
    // Victims on the left edge of bank 1.
    [2.25, 2.75, 3.25].forEach((vy) => {
      s.addShape(pres.shapes.LINE, { x: bx + 0.15, y: vy, w: pts[0].x - bx - 0.15, h: ys[0] - vy, line: { color: C.coral, width: 1.25 } });
      s.addShape(pres.shapes.OVAL, { x: bx + 0.08, y: vy - 0.07, w: 0.14, h: 0.14, fill: { color: 'F3D9C6' }, line: { color: 'F3D9C6', width: 0 } });
    });
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      s.addShape(pres.shapes.LINE, {
        x: a.x, y: Math.min(a.y, b.y), w: b.x - a.x, h: Math.abs(b.y - a.y), flipV: b.y < a.y,
        line: { color: C.risk, width: 2.75, endArrowType: 'triangle' },
      });
    }
    pts.forEach((p) => s.addShape(pres.shapes.OVAL, { x: p.x - 0.13, y: p.y - 0.13, w: 0.26, h: 0.26, fill: { color: C.risk }, line: { color: 'FFFFFF', width: 1.5 } }));
    const last = pts[pts.length - 1];
    s.addShape(pres.shapes.LINE, { x: last.x, y: last.y, w: 0, h: 1.35, line: { color: C.risk, width: 2.75, dashType: 'dash', endArrowType: 'triangle' } });
    s.addText('Cash or overseas', { x: last.x - 0.9, y: last.y + 1.4, w: 1.8, h: 0.3, fontFace: FONT, fontSize: 11, bold: true, color: 'F2B8A8', align: 'center', margin: 0 });
    s.addText('Victims', { x: bx + 0.02, y: 3.4, w: 0.9, h: 0.25, fontFace: FONT, fontSize: 10, color: 'F3D9C6', margin: 0 });
    s.addText('Minutes between hops', { x: 7.45, y: 6.1, w: 5.5, h: 0.3, fontFace: FONT, fontSize: 12, color: C.mist, align: 'center', margin: 0 });
    footer(s, 1, true);
    s.addNotes('Open with the gap: each bank sees one ordinary-looking hop. Point out that the hard part is not catching busy accounts, it is not flagging busy legitimate ones.');
  }

  // ---------- 2. Proposed solution ----------
  {
    const s = pres.addSlide();
    s.background = { color: C.page };
    label(s, 'Proposed solution');
    title(s, 'One view across banks, with a reason for every alert', { size: 32 });
    s.addShape(pres.shapes.RECTANGLE, { x: 0.6, y: 1.85, w: 8.0, h: 4.78, fill: { color: 'FFFFFF' }, line: { color: C.rule, width: 1 }, shadow: { type: 'outer', color: '000000', opacity: 0.12, blur: 8, offset: 2, angle: 90 } });
    s.addImage({ path: IMG('network.png'), x: 0.6, y: 1.85, w: 8.0, h: 4.78 });
    const stats = [
      ['0.98', 'precision', '48 of 49 alerts are planted mules'],
      ['0.92', 'recall', '48 of 52 planted mules found'],
      ['6.0×', 'more victims reached by sharing', '78 together vs 13 alone; 9 of 10 rings caught'],
    ];
    stats.forEach(([v, l, n], i) => {
      const y = 1.85 + i * 1.32;
      s.addText(v, { x: 9.05, y, w: 3.7, h: 0.72, fontFace: FONT, fontSize: 44, bold: true, color: i === 2 ? 'B7791F' : C.riskDeep, margin: 0 });
      s.addText(l, { x: 9.05, y: y + 0.7, w: 3.7, h: 0.28, fontFace: FONT, fontSize: 14, bold: true, color: C.ink, margin: 0 });
      s.addText(n, { x: 9.05, y: y + 0.97, w: 3.7, h: 0.28, fontFace: FONT, fontSize: 11.5, color: C.ink2, margin: 0 });
    });
    s.addText('Seed 2026, threshold 45, 1,011 accounts, 47,833 transactions. Same result range (F1 0.95 to 0.97) on five seeds.', {
      x: 9.05, y: 5.95, w: 3.75, h: 0.7, fontFace: FONT, fontSize: 10.5, italic: true, color: C.ink3, margin: 0, valign: 'top',
    });
    s.addText('Banks are glowing districts. Flagged accounts float above them: the higher, the riskier.', {
      x: 0.6, y: 6.68, w: 8.0, h: 0.3, fontFace: FONT, fontSize: 11, color: C.ink2, margin: 0,
    });
    footer(s, 2);
    s.addNotes('Demo order: pick Ring 2, press Replay the money trail, open one account to show the reason codes, then the Evaluation tab.');
  }

  // ---------- 3. Target users ----------
  {
    const s = pres.addSlide();
    s.background = { color: 'FFFFFF' };
    label(s, 'Target users');
    title(s, 'Built for the people who act on an alert', { w: 8.2 });
    const users = [
      ['LuSearch', 'Fraud analysts at small banks', 'Cooperative, rural and small finance banks see one hop and have no data science team.', 'Ranked rings with reasons they can check in seconds, not a black-box score.'],
      ['LuNetwork', 'Shared registry operators', 'Consortiums that pool risk signals between banks without pooling customer data.', 'Token-only exchange, a measurable false-alarm rate and a CSV feed of alerts.'],
      ['LuPhoneCall', 'Customer protection teams', 'Staff who call customers after a scam, when recovery is still possible.', 'A list of likely victims per ring: people who paid once and got nothing back.'],
    ];
    for (let i = 0; i < users.length; i++) {
      const [ic, h, who, gets] = users[i];
      const y = 1.95 + i * 1.6;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y, w: 8.1, h: 1.38, fill: { color: i === 2 ? C.peach : 'F3F5F7' }, line: { color: i === 2 ? C.peach : 'F3F5F7', width: 0 }, rectRadius: 0.1 });
      s.addShape(pres.shapes.OVAL, { x: 0.85, y: y + 0.36, w: 0.66, h: 0.66, fill: { color: C.ink }, line: { color: C.ink, width: 0 } });
      s.addImage({ data: await icon(ic, 'FFFFFF'), x: 0.99, y: y + 0.5, w: 0.38, h: 0.38 });
      s.addText(h, { x: 1.8, y: y + 0.16, w: 6.7, h: 0.36, fontFace: FONT, fontSize: 17, bold: true, color: C.ink, margin: 0 });
      s.addText(who, { x: 1.8, y: y + 0.52, w: 6.7, h: 0.36, fontFace: FONT, fontSize: 12.5, color: C.ink2, margin: 0 });
      s.addText([{ text: 'Gets: ', options: { bold: true, color: C.riskDeep } }, { text: gets, options: { color: C.ink } }], { x: 1.8, y: y + 0.88, w: 6.7, h: 0.36, fontFace: FONT, fontSize: 12.5, margin: 0 });
    }
    s.addImage({ path: IMG('dossier.png'), x: 9.0, y: 0.9, w: 3.75, h: 3.75 * (660.64 / 400) });
    footer(s, 3);
    s.addNotes('The account dossier on the right is what an analyst sees: each reason code carries its own evidence.');
  }

  // ---------- 4. Technical approach ----------
  {
    const s = pres.addSlide();
    s.background = { color: C.page };
    label(s, 'Technical approach');
    title(s, 'Five steps from raw transfers to explained alerts');
    const steps = [
      ['Synthetic month', '5 fictional banks, ~1,000 accounts, ~48,000 transfers. 6 planted schemes plus look-alikes on purpose.'],
      ['Follow the money', 'Match each inflow to outflows first-in, first-out: hold time, relays within 3 h, chains, loops.'],
      ['Score with reasons', '10 risk codes and 4 mitigating codes, each with evidence. One round of graph propagation.'],
      ['Rings and victims', 'Connected flagged accounts form rings, named by scheme. One-off payers become likely victims.'],
      ['Measure honestly', 'Precision, recall and false alarms at every threshold, two baselines, and each bank alone vs all together.'],
    ];
    const w = 2.3, g = 0.15;
    steps.forEach(([h, b], i) => {
      const x = 0.6 + i * (w + g);
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y: 1.85, w, h: 2.35, fill: { color: 'FFFFFF' }, line: { color: C.rule, width: 1 }, rectRadius: 0.1 });
      s.addShape(pres.shapes.OVAL, { x: x + 0.2, y: 2.05, w: 0.46, h: 0.46, fill: { color: i === 2 ? C.risk : C.ink }, line: { width: 0, color: C.ink } });
      s.addText(String(i + 1), { x: x + 0.2, y: 2.05, w: 0.46, h: 0.46, fontFace: FONT, fontSize: 15, bold: true, color: 'FFFFFF', align: 'center', valign: 'middle', margin: 0 });
      s.addText(h, { x: x + 0.2, y: 2.62, w: w - 0.35, h: 0.34, fontFace: FONT, fontSize: 14.5, bold: true, color: C.ink, margin: 0 });
      s.addText(b, { x: x + 0.2, y: 2.98, w: w - 0.35, h: 1.15, fontFace: FONT, fontSize: 11.5, color: C.ink2, margin: 0, valign: 'top' });
    });
    // Reason codes.
    s.addText('Reason codes', { x: 0.6, y: 4.5, w: 4, h: 0.32, fontFace: FONT, fontSize: 15, bold: true, color: C.ink, margin: 0 });
    const risk = ['R01 Rapid pass-through', 'R02 Fan-in from unrelated senders', 'R03 Layering chain', 'R04 Round-trip cycle', 'R05 Structured splits under ₹50,000', 'R06 Dormant account woke up', 'R07 New account, high value', 'R08 Cross-bank hopping', 'R09 Rapid cash-out', 'R10 Linked to high-risk accounts'];
    const mit = ['M01 Established business', 'M02 Regular settlement schedule', 'M03 Repeat counterparties', 'M04 Salaried, long-standing customer'];
    s.addText(risk.slice(0, 5).map((t, i) => ({ text: t, options: { breakLine: i < 4 } })), { x: 0.6, y: 4.88, w: 3.2, h: 1.7, fontFace: FONT, fontSize: 11.5, color: C.riskDeep, margin: 0, valign: 'top', paraSpaceAfter: 3 });
    s.addText(risk.slice(5).map((t, i) => ({ text: t, options: { breakLine: i < 4 } })), { x: 3.85, y: 4.88, w: 3.0, h: 1.7, fontFace: FONT, fontSize: 11.5, color: C.riskDeep, margin: 0, valign: 'top', paraSpaceAfter: 3 });
    s.addText(mit.map((t, i) => ({ text: t, options: { breakLine: i < mit.length - 1 } })), { x: 6.9, y: 4.88, w: 2.9, h: 1.7, fontFace: FONT, fontSize: 11.5, color: '1C7A43', margin: 0, valign: 'top', paraSpaceAfter: 3 });
    // Stack.
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 9.95, y: 4.5, w: 2.8, h: 2.2, fill: { color: C.ink }, line: { width: 0, color: C.ink }, rectRadius: 0.1 });
    s.addText(
      [
        { text: 'Stack', options: { bold: true, fontSize: 14, color: 'FFFFFF', breakLine: true } },
        { text: 'TypeScript engine, shared by browser and tests', options: { breakLine: true } },
        { text: 'React 18 + Vite', options: { breakLine: true } },
        { text: 'd3-force layout in a Web Worker', options: { breakLine: true } },
        { text: 'Canvas 2D graph, SVG charts', options: { breakLine: true } },
        { text: '15 Vitest tests, incl. a label-flip test' },
      ],
      { x: 10.15, y: 4.62, w: 2.45, h: 2.0, fontFace: FONT, fontSize: 11, color: 'D9DFE4', margin: 0, valign: 'top', paraSpaceAfter: 3 },
    );
    footer(s, 4);
    s.addNotes('The label-flip test inverts every ground-truth label and re-scores: no score changes, so the detector cannot be peeking.');
  }

  // ---------- 5. Market & business potential ----------
  {
    const s = pres.addSlide();
    s.background = { color: 'FFFFFF' };
    label(s, 'Market and business potential');
    title(s, 'A shared utility that small banks cannot build alone');
    const cols = [
      ['LuLandmark', 'Who pays', 'Member banks of a fraud-signal consortium, on a subscription tiered by bank size. Small banks get the network effect they cannot build on their own.'],
      ['LuShieldCheck', 'Why they pay', 'Alerts fired a median 2.9 hours after the first scam payment, while 91% of the money later cashed out was still inside the ring. Fewer false alarms means less analyst time per case.'],
      ['LuLink', 'Why it compounds', 'Every new bank adds hops the others cannot see. In our simulation, sharing turned 2 ring fragments into 9 complete rings and 13 reachable victims into 78.'],
    ];
    for (let i = 0; i < cols.length; i++) {
      const [ic, h, b] = cols[i];
      const x = 0.6 + i * 4.1;
      s.addShape(pres.shapes.OVAL, { x, y: 2.0, w: 0.72, h: 0.72, fill: { color: i === 1 ? C.risk : C.ink }, line: { width: 0, color: C.ink } });
      s.addImage({ data: await icon(ic, 'FFFFFF'), x: x + 0.16, y: 2.16, w: 0.4, h: 0.4 });
      s.addText(h, { x, y: 2.9, w: 3.7, h: 0.4, fontFace: FONT, fontSize: 19, bold: true, color: C.ink, margin: 0 });
      s.addText(b, { x, y: 3.35, w: 3.7, h: 1.5, fontFace: FONT, fontSize: 13.5, color: C.ink2, margin: 0, valign: 'top' });
    }
    // Revenue lines.
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y: 5.15, w: 12.1, h: 1.5, fill: { color: 'F3F5F7' }, line: { width: 0, color: 'F3F5F7' }, rectRadius: 0.1 });
    const lines = [
      ['Core', 'Consortium subscription for shared risk scores'],
      ['Add-on', 'Victim-outreach workflow for customer protection teams'],
      ['Add-on', 'Hosted deployment for banks without their own infrastructure'],
    ];
    lines.forEach(([k, v], i) => {
      const x = 0.9 + i * 3.95;
      s.addText(k, { x, y: 5.35, w: 3.6, h: 0.3, fontFace: FONT, fontSize: 12, bold: true, color: C.riskDeep, margin: 0 });
      s.addText(v, { x, y: 5.68, w: 3.6, h: 0.75, fontFace: FONT, fontSize: 13.5, color: C.ink, margin: 0, valign: 'top' });
    });
    footer(s, 5);
    s.addNotes('Add market-size figures from a source you can cite if you have one; the deck deliberately avoids unsourced numbers.');
  }

  // ---------- 6. Scalability & future scope ----------
  {
    const s = pres.addSlide();
    s.background = { color: C.page };
    label(s, 'Scalability and future scope');
    title(s, 'Detection time grows roughly in line with volume');
    s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x: 0.6, y: 1.85, w: 6.5, h: 4.75, fill: { color: 'FFFFFF' }, line: { color: C.rule, width: 1 }, rectRadius: 0.1 });
    s.addChart(
      pres.charts.BAR,
      [{ name: 'Features and scoring (ms)', labels: ['21k txns', '47k txns', '102k txns', '253k txns'], values: [40, 42, 84, 241] }],
      {
        x: 0.8, y: 2.0, w: 6.1, h: 4.45, barDir: 'col', chartColors: [C.ink],
        showTitle: true, title: 'Features and scoring time, milliseconds', titleFontFace: FONT, titleFontSize: 13, titleColor: C.ink,
        showValue: true, dataLabelPosition: 'outEnd', dataLabelFontFace: FONT, dataLabelFontSize: 12, dataLabelColor: C.ink,
        catAxisLabelColor: C.ink2, catAxisLabelFontFace: FONT, catAxisLabelFontSize: 11,
        valAxisLabelColor: C.ink3, valAxisLabelFontFace: FONT, valAxisLabelFontSize: 10,
        valGridLine: { color: 'E3E7EB', size: 0.75 }, catGridLine: { style: 'none' }, showLegend: false, barGapWidthPct: 60,
      },
    );
    s.addText('Measured in Node on one laptop core: about one million transactions a second at the largest size.', { x: 0.6, y: 6.65, w: 6.5, h: 0.3, fontFace: FONT, fontSize: 10.5, italic: true, color: C.ink3, margin: 0 });
    const next = [
      ['Stream it', 'The live month replay already scores each ring as transfers arrive. Next: a real event stream.'],
      ['Federate it', 'Each bank computes features on its own accounts and shares only tokens and relay links.'],
      ['Learn on top', 'Keep the reason codes; add a model trained on analyst-confirmed cases.'],
      ['Close the loop', 'Analysts already confirm or clear alerts with a reason. Next: use those decisions to retune the weights.'],
    ];
    next.forEach(([h, b], i) => {
      const y = 1.9 + i * 1.18;
      s.addText(h, { x: 7.5, y, w: 5.2, h: 0.36, fontFace: FONT, fontSize: 16, bold: true, color: C.ink, margin: 0 });
      s.addText(b, { x: 7.5, y: y + 0.38, w: 5.2, h: 0.62, fontFace: FONT, fontSize: 13, color: C.ink2, margin: 0, valign: 'top' });
    });
    footer(s, 6);
    s.addNotes('Numbers from scripts/bench.ts: 21,289 txns 40 ms; 47,186 txns 42 ms; 101,993 txns 84 ms; 252,807 txns 241 ms.');
  }

  // ---------- 7. If we had more time ----------
  {
    const s = pres.addSlide();
    s.background = { color: C.ink };
    label(s, 'If we had more time', { color: C.coral });
    s.addText('What we would build next', { x: 0.6, y: 0.85, w: 7, h: 0.9, fontFace: FONT, fontSize: 36, bold: true, color: 'FFFFFF', margin: 0 });
    const items = [
      ['Catch low-and-slow rings', 'They hold money for days and forward rounded sums. We miss them in a 30-day window and say so. Longer history and month-over-month signals would help.'],
      ['Test on realistic data', 'Calibrate weights on authorised, labelled cases from a partner bank, with a privacy review first.'],
      ['Real privacy for tokens', 'Replace the demo hash with HMAC keys held by the consortium, or private set intersection, so no single party can reverse a token.'],
      ['Multi-analyst workflow', 'Case assignment between analysts, a customer appeal path, and a shared, tamper-evident audit log of every decision.'],
    ];
    items.forEach(([h, b], i) => {
      const col = i % 2, row = Math.floor(i / 2);
      const x = 0.6 + col * 6.15, y = 2.05 + row * 2.05;
      s.addShape(pres.shapes.ROUNDED_RECTANGLE, { x, y, w: 5.95, h: 1.8, fill: { color: C.slate }, line: { color: '3A4A57', width: 1 }, rectRadius: 0.1 });
      s.addText(h, { x: x + 0.3, y: y + 0.22, w: 5.4, h: 0.38, fontFace: FONT, fontSize: 17, bold: true, color: 'FFFFFF', margin: 0 });
      s.addText(b, { x: x + 0.3, y: y + 0.66, w: 5.4, h: 1.0, fontFace: FONT, fontSize: 13, color: 'C3CCD3', margin: 0, valign: 'top' });
    });
    s.addText(
      [
        { text: 'Live demo  ', options: { color: C.mist } },
        { text: 'mulescope-one.vercel.app', options: { color: 'F6C35B', bold: true, hyperlink: { url: 'https://mulescope-one.vercel.app' } } },
        { text: '     Code  ', options: { color: C.mist } },
        { text: 'github.com/DG10911/mulescope', options: { color: 'F6C35B', bold: true, hyperlink: { url: 'https://github.com/DG10911/mulescope' } } },
      ],
      { x: 0.6, y: 6.12, w: 12.1, h: 0.35, fontFace: FONT, fontSize: 14, margin: 0 },
    );
    s.addText('All banks, people and transactions in this project are synthetic. MuleScope is a simulation and makes no claim about any real account.', {
      x: 0.6, y: 6.52, w: 12.1, h: 0.3, fontFace: FONT, fontSize: 11, italic: true, color: C.mist, margin: 0,
    });
    footer(s, 7, true);
  }

  await pres.writeFile({ fileName: OUT });
  console.log('wrote', OUT);
})();
