import { AnimatePresence, motion } from 'framer-motion';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { detectRings } from './engine/cluster';
import { DEFAULT_CONFIG, type GenConfig } from './engine/generate';
import { confusion, ringRecall } from './engine/metrics';
import { analyse } from './engine/pipeline';
import { likelyVictims } from './engine/score';
import { prepareSilos, siloStats } from './engine/silo';
import { goldenHour } from './engine/goldenHour';
import type { BankId } from './engine/types';
import CommandPalette from './ui/CommandPalette';
import Dossier from './ui/Dossier';
import Evaluation from './ui/Evaluation';
import { exportAlerts } from './ui/exportCsv';
import { BANK_COLORS, clock, compactInr, inr, publicKind } from './ui/format';
import GraphView from './ui/GraphView';
import Intro from './ui/Intro';
import type { LayoutOutput } from './ui/layout';
import Method from './ui/Method';
import { buildModel } from './ui/model';
import RingList from './ui/RingList';
import type { Decision } from './ui/Review';
import Ticker from './ui/Ticker';
import LensCard from './ui/LensCard';
import LiveHud, { type LiveAlert } from './ui/LiveHud';
import Story, { type StoryStep } from './ui/Story';
import { openCaseFile } from './ui/caseFile';
import type { HoverInfo, ReplayClock } from './ui/Scene3D';
import { useCountUp } from './ui/useCountUp';

const Scene3D = lazy(() => import('./ui/Scene3D'));

type Tab = 'network' | 'evaluation' | 'method';

const SIZES: { label: string; retail: number; rings: number }[] = [
  { label: 'Small, about 450 accounts', retail: 380, rings: 6 },
  { label: 'Standard, about 1,000 accounts', retail: 900, rings: 10 },
  { label: 'Large, about 2,200 accounts', retail: 2000, rings: 16 },
];

export const DEFAULT_THRESHOLD = 45;

const hasWebGL = (() => {
  try {
    const c = document.createElement('canvas');
    return !!(c.getContext('webgl2') || c.getContext('webgl'));
  } catch {
    return false;
  }
})();

export default function App() {
  const [cfg, setCfg] = useState<GenConfig>(DEFAULT_CONFIG);
  const [seedDraft, setSeedDraft] = useState(String(DEFAULT_CONFIG.seed));
  const [threshold, setThreshold] = useState(DEFAULT_THRESHOLD);
  const [reveal, setReveal] = useState(false);
  const [tab, setTab] = useState<Tab>('network');
  const [view, setView] = useState<'3d' | '2d'>(hasWebGL ? '3d' : '2d');
  const [selectedAccount, setSelectedAccount] = useState<number | null>(null);
  const [ringId, setRingId] = useState<number | null>(null);
  const [replayKey, setReplayKey] = useState(0);
  const [replayClock, setReplayClock] = useState<ReplayClock | null>(null);
  const [layout, setLayout] = useState<LayoutOutput | null>(null);
  const [hover, setHover] = useState<HoverInfo | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [introDone, setIntroDone] = useState(() => sessionStorage.getItem('mulescope-intro') === '1');
  const [lens, setLens] = useState<BankId | null>(null);
  const [story, setStory] = useState<number | null>(null);
  const [autoplay, setAutoplay] = useState(true);
  const [liveOn, setLiveOn] = useState(false);
  const [liveT, setLiveT] = useState(0);

  const raw = useMemo(() => analyse(cfg), [cfg]);
  // Analyst decisions, saved per dataset. Cleared accounts drop out of rings and alerts.
  const decisionKey = `mulescope-decisions-${cfg.seed}-${cfg.retail}-${cfg.rings}`;
  const [decisions, setDecisions] = useState<Map<number, Decision>>(new Map());
  useEffect(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(decisionKey) ?? '[]') as [number, Decision][];
      setDecisions(new Map(stored));
    } catch {
      setDecisions(new Map());
    }
  }, [decisionKey]);
  const decide = useCallback(
    (id: number, d: Decision | null) => {
      setDecisions((prev) => {
        const next = new Map(prev);
        if (d) next.set(id, d);
        else next.delete(id);
        localStorage.setItem(decisionKey, JSON.stringify([...next]));
        return next;
      });
    },
    [decisionKey],
  );
  const analysis = useMemo(() => {
    const cleared = [...decisions].filter(([, d]) => d.kind === 'cleared').map(([id]) => id);
    if (!cleared.length) return raw;
    const set = new Set(cleared);
    const scored = raw.scored.map((x) => (set.has(x.id) ? { ...x, score: 0 } : x));
    return { ...raw, scored, scores: scored.map((x) => x.score) };
  }, [raw, decisions]);
  const clearedSet = useMemo(() => new Set([...decisions].filter(([, d]) => d.kind === 'cleared').map(([id]) => id)), [decisions]);
  const reviewed = useMemo(() => [...decisions.keys()].filter((id) => raw.scores[id] >= threshold).length, [decisions, raw, threshold]);
  const model = useMemo(() => buildModel(raw), [raw]);
  const rings = useMemo(() => detectRings(analysis.ds, analysis.scored, threshold), [analysis, threshold]);
  const victims = useMemo(() => likelyVictims(analysis.ds, analysis.scored, threshold), [analysis, threshold]);
  const victimSet = useMemo(() => new Set([...victims.values()].flat()), [victims]);
  const ring = rings.find((r) => r.id === ringId) ?? null;
  const flaggedCount = analysis.scores.filter((s) => s >= threshold).length;
  const multiRings = rings.filter((r) => r.members.length > 1).length;
  const conf = useMemo(() => confusion(raw.ds, raw.scores, threshold), [raw, threshold]);
  const rr = useMemo(() => ringRecall(raw.ds, raw.scores, threshold), [raw, threshold]);
  const siloPrep = useMemo(() => prepareSilos(raw.ds), [raw]);
  const silo = useMemo(() => siloStats(raw.ds, siloPrep, raw.scored, threshold), [raw, siloPrep, threshold]);
  const golden = useMemo(() => (ring && ring.members.length > 1 ? goldenHour(analysis.ds, ring.members, ring.victims, threshold) : null), [analysis, ring, threshold]);
  // Live month: replay November and reveal each ring at the moment its alert would have fired.
  const LIVE_MS = 45000;
  const liveAlerts = useMemo<LiveAlert[]>(() => {
    if (!liveOn) return [];
    return rings
      .map((r) => ({ r, g: goldenHour(analysis.ds, r.members, r.victims, threshold) }))
      .filter((x) => x.g.alertT !== null)
      .sort((x, y) => x.g.alertT! - y.g.alertT!);
  }, [liveOn, rings, analysis, threshold]);
  const liveEnd = analysis.ds.windowDays * 1440;
  const liveFired = liveOn ? liveAlerts.filter((x) => x.g.alertT! <= liveT).length : 0;
  const liveDone = liveOn && liveT >= liveEnd;
  useEffect(() => {
    if (!liveOn) return;
    const start = performance.now();
    let raf = 0;
    let last = 0;
    const step = (now: number) => {
      const t = Math.min(liveEnd, ((now - start) / LIVE_MS) * liveEnd);
      if (now - last > 90 || t >= liveEnd) {
        last = now;
        setLiveT(t);
      }
      if (t < liveEnd) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [liveOn, liveEnd]);
  const liveHidden = useMemo(() => {
    if (!liveOn) return null;
    const shown = new Set(liveAlerts.slice(0, liveFired).flatMap((x) => x.r.members));
    const hidden = new Set<number>();
    analysis.scores.forEach((sc, id) => {
      if (sc >= threshold && !shown.has(id) && !liveDone) hidden.add(id);
    });
    return hidden;
  }, [liveOn, liveAlerts, liveFired, liveDone, analysis, threshold]);
  const livePulse = useMemo(() => (liveOn && liveFired > 0 ? { ids: liveAlerts[liveFired - 1].r.members, key: liveFired } : null), [liveOn, liveFired, liveAlerts]);
  const startLive = () => {
    finishIntro();
    setStory(null);
    setLens(null);
    setRingId(null);
    setSelectedAccount(null);
    setTab('network');
    setLiveT(0);
    setLiveOn(true);
  };
  const stopLive = () => {
    setLiveOn(false);
    setLiveT(0);
  };
  const siloRecall = useMemo(() => confusion(raw.ds, siloPrep.scores, threshold).recall, [raw, siloPrep, threshold]);
  const lensVictims = useMemo(() => {
    if (!lens) return victimSet;
    const v = siloPrep.views.find((x) => x.bank === lens)!;
    return new Set([...likelyVictims(v.view, v.own, threshold).values()].flat());
  }, [lens, siloPrep, threshold, victimSet]);

  // Layout runs in a worker so the page stays responsive.
  const worker = useRef<Worker | null>(null);
  const job = useRef(0);
  useEffect(() => {
    const w = new Worker(new URL('./ui/layout.worker.ts', import.meta.url), { type: 'module' });
    worker.current = w;
    w.onmessage = (e: MessageEvent<LayoutOutput & { job: number }>) => {
      if (e.data.job === job.current) setLayout({ x: e.data.x, y: e.data.y, anchors: e.data.anchors });
    };
    return () => w.terminate();
  }, []);
  useEffect(() => {
    setLayout(null);
    job.current++;
    worker.current?.postMessage({ ...model.layoutInput, job: job.current });
  }, [model]);

  useEffect(() => {
    setSelectedAccount(null);
    setRingId(null);
    setReplayKey(0);
  }, [cfg]);

  const selectRing = useCallback((id: number | null) => {
    if (id !== null) {
      setLens(null);
      setLiveOn(false);
    }
    setRingId(id);
    setSelectedAccount(null);
    setReplayKey(0);
    setReplayClock(null);
    setTab('network');
  }, []);
  const selectAccount = useCallback(
    (id: number | null) => {
      setSelectedAccount(id);
      if (id === null) return;
      setTab('network');
      setLens(null);
      setRingId((r) => {
        const cur = rings.find((x) => x.id === r);
        return cur && (cur.members.includes(id) || cur.victims.includes(id)) ? r : null;
      });
    },
    [rings],
  );

  // Keyboard: Cmd/Ctrl+K or / opens search, Esc steps back.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
      if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
        e.preventDefault();
        setPaletteOpen(true);
      } else if (e.key === 'Escape' && !paletteOpen) {
        if (selectedAccount !== null) setSelectedAccount(null);
        else if (ringId !== null) selectRing(null);
        else if (tab !== 'network') setTab('network');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [paletteOpen, selectedAccount, ringId, tab, selectRing]);

  const finishIntro = () => {
    sessionStorage.setItem('mulescope-intro', '1');
    setIntroDone(true);
  };

  const sizeIndex = SIZES.findIndex((s) => s.retail === cfg.retail);
  const accountsN = useCountUp(analysis.ds.accounts.length);
  const txnsN = useCountUp(analysis.ds.txns.length);
  const flaggedN = useCountUp(flaggedCount);
  const victimsN = useCountUp(victimSet.size);
  const hovered = hover ? analysis.ds.accounts[hover.id] : null;

  // Guided demo: each step sets the scene, and its words come from the live data.
  const storyRing = useMemo(
    () => [...rings].filter((r) => r.members.length > 2).sort((x, y) => y.banks.length - x.banks.length || y.victims.length - x.victims.length)[0] ?? null,
    [rings],
  );
  const storyGolden = useMemo(() => (storyRing ? goldenHour(analysis.ds, storyRing.members, storyRing.victims, threshold) : null), [analysis, storyRing, threshold]);
  const lensBank = useMemo(() => {
    const bank = storyRing ? analysis.ds.accounts[storyRing.members[0]].bank : 'NWB';
    return silo.perBank.find((b) => b.bank === bank) ?? silo.perBank[0];
  }, [storyRing, analysis, silo]);
  const storySteps = useMemo<(StoryStep & { apply: () => void })[]>(() => {
    const ds = analysis.ds;
    const bankName = (id: string) => ds.banks.find((b) => b.id === id)!.name;
    const top = storyRing ? storyRing.members[0] : null;
    const topReasons = top !== null ? analysis.scored[top].reasons.filter((r) => r.points > 0).slice(0, 2) : [];
    return [
      {
        title: `Five banks. One month. ${ds.txns.length.toLocaleString('en-IN')} transfers.`,
        body: `Every dot is one of ${ds.accounts.length.toLocaleString('en-IN')} synthetic accounts at five fictional banks. The gold light is everyday money: salaries, rent, shopping and payments between friends.`,
        hold: 7000,
        apply: () => {
          setTab('network');
          setLens(null);
          setRingId(null);
          setSelectedAccount(null);
        },
      },
      {
        title: 'Each bank sees only its own slice.',
        body: `${bankName(lensBank.bank)} holds ${lensBank.accounts} accounts. On its own it never sees more than ${Math.round(lensBank.bestRingShare * 100)}% of any mule ring, and it can identify just ${lensBank.victims} likely victims. Money sent to another bank simply vanishes from view.`,
        hold: 8500,
        apply: () => {
          setTab('network');
          setRingId(null);
          setSelectedAccount(null);
          setLens(lensBank.bank);
        },
      },
      {
        title: 'Pool the data as tokens, and the rings appear.',
        body: `The same transfers, shared without names or account numbers, reveal ${silo.ringsShared} rings spanning ${silo.avgBanksPerRing.toFixed(1)} banks on average. Red embers float higher the riskier they are.`,
        hold: 7000,
        apply: () => {
          setLens(null);
          setRingId(null);
          setSelectedAccount(null);
        },
      },
      {
        title: storyRing ? `Follow one ring: ${storyRing.typology.toLowerCase()}.` : 'Follow one ring.',
        body: storyRing
          ? `Ring ${storyRing.id} moved ${inr(storyRing.volume)} through ${storyRing.members.length} accounts at ${storyRing.banks.length} banks, hop by hop, within hours. Watch the money move.`
          : 'Pick any ring on the left to replay its money trail.',
        hold: 12000,
        apply: () => {
          if (!storyRing) return;
          selectRing(storyRing.id);
          setTimeout(() => setReplayKey((k) => k + 1), 1400);
        },
      },
      {
        title: 'Every alert explains itself.',
        body:
          top !== null
            ? `${ds.accounts[top].token} scored ${analysis.scores[top]}. ${topReasons.map((r) => r.evidence).join(' ')}`
            : 'Each score lists the signals behind it, with evidence an analyst can check.',
        hold: 8500,
        apply: () => {
          if (top === null || !storyRing) return;
          setRingId(storyRing.id);
          setSelectedAccount(top);
        },
      },
      {
        title: 'Call the victims while the money can still be stopped.',
        body: storyRing
          ? `${storyGolden?.minutesToAlert != null ? `The alert fired ${storyGolden.minutesToAlert < 90 ? `${storyGolden.minutesToAlert} minutes` : `${(storyGolden.minutesToAlert / 60).toFixed(1)} hours`} after the first scam payment, while ${inr(storyGolden.exitedAfterAlert)} had not yet left the ring. ` : ''}${storyRing.victims.length} customers paid this ring once and got nothing back. Sharing lets the banks reach ${silo.victimsShared} likely victims this month. Working alone, they would reach ${silo.victimsAlone}.`
          : `Sharing lets the banks reach ${silo.victimsShared} likely victims this month, against ${silo.victimsAlone} alone.`,
        hold: 8500,
        apply: () => {
          if (storyRing) selectRing(storyRing.id);
        },
      },
      {
        title: 'Measured, not claimed.',
        body: `Precision ${conf.precision.toFixed(2)}, recall ${conf.recall.toFixed(2)}, ${rr.caught} of ${rr.total} planted rings caught, against ground truth the detector never sees. The ring it misses is shown openly, with the reason.`,
        hold: 8000,
        apply: () => {
          setSelectedAccount(null);
          setTab('evaluation');
        },
      },
    ];
  }, [analysis, storyRing, storyGolden, lensBank, silo, conf, rr, selectRing]);
  useEffect(() => {
    if (story === null) return;
    storySteps[story]?.apply();
    // Only when the step changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [story]);
  const startStory = () => {
    finishIntro();
    setAutoplay(true);
    setStory(0);
  };

  return (
    <div className="shell">
      <div className="stage" aria-hidden={tab !== 'network'}>
        {layout && view === '3d' ? (
          <Suspense fallback={<div className="stage-loading">Lighting up the network…</div>}>
            <Scene3D
              a={analysis}
              model={model}
              layout={layout}
              threshold={threshold}
              reveal={reveal}
              selectedAccount={selectedAccount}
              ring={ring}
              victims={lensVictims}
              replayKey={replayKey}
              introDone={introDone}
              dimmed={tab !== 'network' || !introDone}
              lens={lens}
              siloScores={siloPrep.scores}
              liveHidden={liveHidden}
              cleared={clearedSet}
              pulse={livePulse}
              onSelectAccount={selectAccount}
              onHover={setHover}
              onReplayClock={setReplayClock}
            />
          </Suspense>
        ) : layout ? (
          <div className="stage-2d">
            <GraphView
              a={analysis}
              model={model}
              layout={layout}
              threshold={threshold}
              reveal={reveal}
              selectedAccount={selectedAccount}
              ring={ring}
              replayKey={replayKey}
              onSelectAccount={selectAccount}
            />
          </div>
        ) : (
          <div className="stage-loading">Laying out {analysis.ds.accounts.length.toLocaleString('en-IN')} accounts…</div>
        )}
      </div>

      <div className={`hud tab-${tab}${introDone ? '' : ' intro-on'}`} aria-hidden={!introDone}>
        <header className="topbar glass">
          <div className="brand">
            <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true">
              <defs>
                <radialGradient id="g1" cx="50%" cy="60%" r="60%">
                  <stop offset="0" stopColor="#ff6b4a" />
                  <stop offset="1" stopColor="#ff2e4d" />
                </radialGradient>
              </defs>
              <circle cx="8" cy="9" r="3" fill="#f6c35b" />
              <circle cx="24" cy="8" r="3" fill="#f6c35b" />
              <circle cx="16" cy="23" r="5" fill="url(#g1)" />
              <path d="M8 9 16 23 24 8" stroke="#ff3b52" strokeWidth="1.8" fill="none" strokeLinecap="round" />
            </svg>
            <div>
              <h1>MuleScope</h1>
              <p>Follow the money across every bank</p>
            </div>
          </div>
          <nav className="tabs" aria-label="Views">
            {(
              [
                ['network', 'Network'],
                ['evaluation', 'Evaluation'],
                ['method', 'How it works'],
              ] as [Tab, string][]
            ).map(([k, label]) => (
              <button key={k} type="button" aria-current={tab === k ? 'page' : undefined} onClick={() => setTab(k)}>
                {tab === k && <motion.span layoutId="tab-pill" className="tab-pill" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
                <span className="tab-text">{label}</span>
              </button>
            ))}
          </nav>
          <button type="button" className={liveOn ? 'live-btn on' : 'live-btn'} onClick={liveOn ? stopLive : startLive}>
            <span className="live-dot red" aria-hidden="true" />
            {liveOn ? 'Stop live month' : 'Live month'}
          </button>
          <button type="button" className="demo-btn" onClick={startStory}>
            <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
              <path d="M6 4l14 8-14 8z" fill="currentColor" />
            </svg>
            Guided demo
          </button>
          <button type="button" className="search-btn" onClick={() => setPaletteOpen(true)}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <circle cx="11" cy="11" r="7" />
              <path d="m20 20-3.5-3.5" />
            </svg>
            Search accounts and rings
            <kbd>⌘K</kbd>
          </button>
          <div className="sim-badge" title="All banks, people and transactions are synthetic. Nothing here is real data.">
            <span className="live-dot" aria-hidden="true" />
            Simulation, synthetic data
            <span className="challenge">FIN06</span>
          </div>
        </header>

        {tab === 'network' && (
          <>
            <motion.aside className="panel left glass" aria-label="Detected rings" initial={{ opacity: 0, x: -24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: introDone ? 0 : 0.2 }}>
              <div className="panel-head">
                <div>
                  <h2>Detected rings</h2>
                  <p className="panel-sub">
                    {multiRings} {multiRings === 1 ? 'ring' : 'rings'}, {rings.length - multiRings} single {rings.length - multiRings === 1 ? 'account' : 'accounts'}, threshold {threshold}
                  </p>
                </div>
                <button type="button" className="chip-btn" onClick={() => exportAlerts(analysis, threshold, rings)} title="Download alerts with reason codes">
                  Export CSV
                </button>
              </div>
              <RingList a={analysis} rings={liveOn && !liveDone ? liveAlerts.slice(0, liveFired).map((x) => x.r).reverse() : rings} selected={ringId} reveal={reveal} onSelect={selectRing} empty={liveOn ? 'Watching the month. Rings appear here the moment their alert fires.' : undefined} />
            </motion.aside>

            <motion.aside className="panel right glass" aria-label="Details" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.5, delay: introDone ? 0 : 0.3 }}>
              <Dossier
                a={raw}
                model={model}
                threshold={threshold}
                reveal={reveal}
                ring={ring}
                account={selectedAccount}
                rings={rings}
                victims={victims}
                onSelectAccount={selectAccount}
                onSelectRing={selectRing}
                onReplay={() => {
                  setReplayKey((k) => k + 1);
                  if (view === '2d') setReplayClock(null);
                }}
                replaying={!!replayClock && !replayClock.done}
                onCaseFile={(r) => openCaseFile(analysis, r, threshold)}
                golden={golden}
                decisions={decisions}
                onDecide={decide}
              />
            </motion.aside>

            <div className="center-hud">
              {view === '3d' && !liveOn && (
                <div className="lens-bar glass" role="group" aria-label="View the network as">
                  <span className="lens-label">View as</span>
                  <button type="button" aria-pressed={lens === null} onClick={() => setLens(null)}>
                    All banks, shared
                  </button>
                  {analysis.ds.banks.map((b) => (
                    <button
                      type="button"
                      key={b.id}
                      aria-pressed={lens === b.id}
                      title={`What ${b.name} sees on its own`}
                      style={{ ['--bank' as string]: BANK_COLORS[b.id] }}
                      onClick={() => {
                        setRingId(null);
                        setSelectedAccount(null);
                        setLens(lens === b.id ? null : b.id);
                      }}
                    >
                      <i />
                      {b.id}
                    </button>
                  ))}
                </div>
              )}
              <AnimatePresence>
                {liveOn && (
                  <LiveHud
                    ds={analysis.ds}
                    t={liveT}
                    alerts={liveAlerts}
                    fired={liveFired}
                    done={liveDone}
                    onStop={stopLive}
                    onOpen={(id) => {
                      stopLive();
                      selectRing(id);
                    }}
                  />
                )}
              </AnimatePresence>
              <AnimatePresence>{lens && <LensCard key={lens} ds={analysis.ds} lens={lens} silo={silo} />}</AnimatePresence>
              <AnimatePresence>
                {replayClock && view === '3d' && (
                  <motion.div className="replay-hud glass" initial={{ opacity: 0, y: -12, x: '-50%' }} animate={{ opacity: 1, y: 0, x: '-50%' }} exit={{ opacity: 0, y: -12, x: '-50%' }} aria-live="polite">
                    <span className="replay-time">{clock(analysis.ds, replayClock.t)}</span>
                    <span className="replay-moved">{compactInr(replayClock.moved)} moved by the ring</span>
                    {golden?.alertT != null && replayClock.t >= golden.alertT && (
                      <motion.span className="replay-alert" initial={{ scale: 0.6, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 400, damping: 18 }}>
                        Alert raised at {clock(analysis.ds, golden.alertT).split(', ')[1]}: {compactInr(golden.exitedAfterAlert)} could still be frozen
                      </motion.span>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
              {story === null && !liveOn && <Ticker a={analysis} threshold={threshold} rings={rings} onSelectRing={selectRing} />}
              <div className={lens || story !== null || liveOn ? 'legend glass hide' : 'legend glass'} aria-label="Legend">
                <span>
                  <i className="lg gold" /> Everyday money
                </span>
                <span>
                  <i className="lg ember" /> Flagged, height shows risk
                </span>
                <span>
                  <i className="lg peach" /> From likely victims
                </span>
                <span>
                  <i className="lg cube" /> Business
                </span>
                {reveal && (
                  <>
                    <span>
                      <i className="lg amber" /> False alarm
                    </span>
                    <span>
                      <i className="lg violet" /> Missed mule
                    </span>
                  </>
                )}
              </div>
            </div>
          </>
        )}

        <footer className="dock glass" aria-label="Dataset and threshold">
          <label className="field">
            <span>Dataset</span>
            <select
              value={sizeIndex < 0 ? 1 : sizeIndex}
              onChange={(e) => {
                const s = SIZES[Number(e.target.value)];
                setCfg({ ...cfg, retail: s.retail, rings: s.rings });
              }}
            >
              {SIZES.map((s, i) => (
                <option key={s.label} value={i}>
                  {s.label}
                </option>
              ))}
            </select>
          </label>
          <form
            className="field seed"
            onSubmit={(e) => {
              e.preventDefault();
              const n = Number(seedDraft);
              if (Number.isFinite(n)) setCfg({ ...cfg, seed: Math.abs(Math.round(n)) });
            }}
          >
            <label htmlFor="seed">Seed</label>
            <div className="seed-row">
              <input id="seed" inputMode="numeric" value={seedDraft} onChange={(e) => setSeedDraft(e.target.value)} />
              <button type="submit" className="btn-primary">
                Generate
              </button>
              <button
                type="button"
                className="btn-ghost"
                title="Generate a dataset from a random seed"
                onClick={() => {
                  const n = Math.floor(Math.random() * 100000);
                  setSeedDraft(String(n));
                  setCfg({ ...cfg, seed: n });
                }}
              >
                Shuffle
              </button>
            </div>
          </form>
          <label className="field threshold">
            <span>
              Alert threshold <b>{threshold}</b>
            </span>
            <input
              type="range"
              min={10}
              max={90}
              value={threshold}
              onChange={(e) => setThreshold(Number(e.target.value))}
              aria-valuetext={`${threshold} out of 100`}
              style={{ ['--fill' as string]: `${((threshold - 10) / 80) * 100}%` }}
            />
          </label>
          <label className="switch">
            <input type="checkbox" checked={reveal} onChange={(e) => setReveal(e.target.checked)} />
            <span className="switch-track" aria-hidden="true">
              <span className="switch-thumb" />
            </span>
            <span>Show ground truth</span>
          </label>
          {hasWebGL && (
            <div className="seg" role="group" aria-label="Network view">
              <button type="button" aria-pressed={view === '3d'} onClick={() => setView('3d')}>
                3D
              </button>
              <button type="button" aria-pressed={view === '2d'} onClick={() => setView('2d')}>
                2D map
              </button>
            </div>
          )}
          <div className="stats" aria-live="polite">
            <div>
              <b>{accountsN.toLocaleString('en-IN')}</b>
              <span>accounts</span>
            </div>
            <div>
              <b>{txnsN.toLocaleString('en-IN')}</b>
              <span>transfers</span>
            </div>
            <div className="hot">
              <b>{flaggedN}</b>
              <span>flagged</span>
            </div>
            {reviewed > 0 && (
              <div className="mint">
                <b>
                  {reviewed}/{raw.scores.filter((x) => x >= threshold).length}
                </b>
                <span>reviewed</span>
              </div>
            )}
            <div className="warm">
              <b>{victimsN}</b>
              <span>likely victims</span>
            </div>
            {reveal && (
              <div className="truth">
                <b>
                  {conf.precision.toFixed(2)} / {conf.recall.toFixed(2)}
                </b>
                <span>precision / recall</span>
              </div>
            )}
          </div>
        </footer>
      </div>

      <AnimatePresence>
        {tab !== 'network' && (
          <motion.div className="overlay" key={tab} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.3 }}>
            <motion.div className="overlay-inner" initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1] }}>
              {tab === 'evaluation' ? <Evaluation a={raw} threshold={threshold} setThreshold={setThreshold} rings={rings} silo={silo} siloRecall={siloRecall} /> : <Method />}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {hovered && hover && tab === 'network' && (
        <div className="tip" style={{ left: hover.x + 16, top: hover.y + 16 }}>
          <span className="tip-bank" style={{ ['--bank' as string]: BANK_COLORS[hovered.bank] }}>
            {analysis.ds.banks.find((b) => b.id === hovered.bank)!.name}
          </span>
          <strong>{hovered.token}</strong>
          <span>{publicKind(hovered)}</span>
          <span className="tip-score">
            Risk <b className={analysis.scores[hovered.id] >= threshold ? 'hot' : ''}>{analysis.scores[hovered.id]}</b>
            {analysis.scores[hovered.id] >= threshold ? ', flagged' : ''}
          </span>
          {reveal && <span className="tip-truth">Ground truth: {hovered.label ? `planted mule (${hovered.desc.toLowerCase()})` : hovered.desc.toLowerCase()}</span>}
        </div>
      )}

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        a={analysis}
        rings={rings}
        threshold={threshold}
        onSelectRing={selectRing}
        onSelectAccount={selectAccount}
      />

      <AnimatePresence>
        {!introDone && (
          <Intro
            accounts={analysis.ds.accounts.length}
            txns={analysis.ds.txns.length}
            rings={multiRings}
            ringsCaught={rr.caught}
            ringsTotal={rr.total}
            precision={conf.precision}
            victimsShared={silo.victimsShared}
            victimsAlone={silo.victimsAlone}
            onEnter={finishIntro}
            onDemo={startStory}
          />
        )}
      </AnimatePresence>

      <Story steps={storySteps} index={story} autoplay={autoplay} onIndex={setStory} onAutoplay={setAutoplay} />
    </div>
  );
}
