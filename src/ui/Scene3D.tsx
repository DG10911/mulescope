import { CameraControls, Grid, Html, Line } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, Vignette } from '@react-three/postprocessing';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Analysis } from '../engine/pipeline';
import { OUTSIDE, type BankId, type Ring, type Txn } from '../engine/types';
import { BANK_COLORS } from './format';
import type { LayoutOutput } from './layout';
import type { Model } from './model';

export interface HoverInfo {
  id: number;
  x: number;
  y: number;
}
export interface ReplayClock {
  t: number;
  moved: number;
  done: boolean;
}

interface Props {
  a: Analysis;
  model: Model;
  layout: LayoutOutput;
  threshold: number;
  reveal: boolean;
  selectedAccount: number | null;
  ring: Ring | null;
  victims: Set<number>;
  replayKey: number;
  introDone: boolean;
  dimmed: boolean;
  /** When set, show only what this bank can see on its own. */
  lens: BankId | null;
  siloScores: number[] | null;
  /** Live month mode: flagged accounts whose alert has not fired yet stay hidden. */
  liveHidden: Set<number> | null;
  /** Accounts an analyst cleared as legitimate. */
  cleared?: Set<number>;
  /** Accounts that just alerted, to flash. */
  pulse: { ids: number[]; key: number } | null;
  onSelectAccount: (id: number | null) => void;
  onHover: (h: HoverInfo | null) => void;
  onReplayClock: (c: ReplayClock | null) => void;
}

const S = 1 / 40;
const EXIT = new THREE.Vector3(0, 1.3, 14.6);
const C = {
  low: new THREE.Color('#26324f'),
  lowBiz: new THREE.Color('#33446d'),
  mid: new THREE.Color('#ff8e3c'),
  ember: new THREE.Color('#ff3b52'),
  peach: new THREE.Color('#ffc29a'),
  amber: new THREE.Color('#ffc53d'),
  violet: new THREE.Color('#a795ff'),
  gold: new THREE.Color('#f6c35b'),
  ice: new THREE.Color('#8fb8ff'),
};
const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function dotTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.35, 'rgba(255,255,255,0.65)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function arc(a: THREE.Vector3, b: THREE.Vector3, lift = 0.22) {
  const mid = a.clone().add(b).multiplyScalar(0.5);
  mid.y += 0.35 + a.distanceTo(b) * lift;
  return new THREE.QuadraticBezierCurve3(a.clone(), mid, b.clone());
}

export default function Scene3D(props: Props) {
  return (
    <Canvas
      className="scene"
      dpr={[1, 2]}
      camera={{ position: [0, 46, 6], fov: 42, near: 0.1, far: 200 }}
      gl={{ antialias: true, powerPreference: 'high-performance' }}
      aria-label="3D transaction network. Use the ring list or search to explore; details appear in the side panel."
    >
      <color attach="background" args={['#060911']} />
      <fog attach="fog" args={['#060911', 30, 70]} />
      <World {...props} />
      <EffectComposer multisampling={0}>
        <Bloom mipmapBlur intensity={0.95} luminanceThreshold={1} luminanceSmoothing={0.3} radius={0.7} />
        <Vignette darkness={0.62} offset={0.22} />
      </EffectComposer>
    </Canvas>
  );
}

function World({ a, model, layout, threshold, reveal, selectedAccount, ring, victims, replayKey, introDone, dimmed, lens, siloScores, liveHidden, pulse, cleared, onSelectAccount, onHover, onReplayClock }: Props) {
  const { ds } = a;
  const scores = lens && siloScores ? siloScores : a.scores;
  const vis = (id: number) => !lens || ds.accounts[id].bank === lens;
  const n = ds.accounts.length;
  const ringSet = useMemo(() => new Set(ring?.members ?? []), [ring]);
  const ringVictims = useMemo(() => new Set(ring?.victims ?? []), [ring]);

  // 3D positions: everyday accounts sit on the plane; risky accounts rise with their score.
  const pos = useMemo(() => {
    const p: THREE.Vector3[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const s = scores[i];
      const y = s >= 20 ? 0.35 + (s / 100) * 3.4 : ds.accounts[i].kyc === 'business' ? 0.12 : 0.06;
      p[i] = new THREE.Vector3(layout.x[i] * S, y, layout.y[i] * S);
    }
    return p;
  }, [layout, scores, n, ds]);
  const P = (id: number) => (id === OUTSIDE ? EXIT : pos[id]);

  const size = useMemo(
    () =>
      ds.accounts.map((acc) => {
        const f = a.scored[acc.id].features;
        const v = Math.sqrt(f.inAmt + f.outAmt);
        return acc.kyc === 'business' ? Math.min(0.32, 0.12 + v / 9000) : Math.min(0.17, 0.055 + v / 7000);
      }),
    [a, ds],
  );

  const indiv = useMemo(() => ds.accounts.filter((x) => x.kyc === 'individual').map((x) => x.id), [ds]);
  const biz = useMemo(() => ds.accounts.filter((x) => x.kyc === 'business').map((x) => x.id), [ds]);
  const indivRef = useRef<THREE.InstancedMesh>(null);
  const bizRef = useRef<THREE.InstancedMesh>(null);

  const focus = ring !== null;
  useLayoutEffect(() => {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const sc = new THREE.Vector3();
    const col = new THREE.Color();
    const tmpPos = new THREE.Vector3();
    const apply = (mesh: THREE.InstancedMesh | null, ids: number[]) => {
      if (!mesh) return;
      ids.forEach((id, i) => {
        const hiddenLive = liveHidden !== null && liveHidden.has(id);
        const s = hiddenLive ? 0 : scores[id];
        const flagged = s >= threshold;
        const acc = ds.accounts[id];
        let k = size[id] * (flagged ? 1.25 : 1);
        if (s < 20) col.copy(acc.kyc === 'business' ? C.lowBiz : C.low);
        else if (!flagged) col.copy(C.mid).multiplyScalar(0.55 + (s / threshold) * 0.5);
        else col.copy(C.ember).multiplyScalar(1.45 + s / 110);
        if (reveal) {
          if (acc.label === 0 && flagged) col.copy(C.amber).multiplyScalar(2.6);
          if (acc.label === 1 && !flagged) {
            col.copy(C.violet).multiplyScalar(2.4);
            k = Math.max(k, 0.16);
          }
        }
        if (focus) {
          if (ringVictims.has(id)) {
            col.copy(C.peach).multiplyScalar(1.7);
            k = Math.max(k, 0.13);
          } else if (!ringSet.has(id)) {
            col.multiplyScalar(flagged ? 0.1 : 0.3);
            k *= flagged ? 0.6 : 1;
          }
        }
        if (cleared?.has(id)) {
          col.set('#2fcb8f').multiplyScalar(1.6);
          k = Math.max(size[id], 0.11);
        }
        if (lens && acc.bank !== lens) {
          col.set('#161e33');
          k = size[id] * 0.75;
        }
        if (id === selectedAccount) col.copy(C.ice).multiplyScalar(3);
        sc.setScalar(k);
        if (hiddenLive) {
          tmpPos.copy(pos[id]);
          tmpPos.y = acc.kyc === 'business' ? 0.12 : 0.06;
          m.compose(tmpPos, q, sc);
        } else m.compose(pos[id], q, sc);
        mesh.setMatrixAt(i, m);
        mesh.setColorAt(i, col);
      });
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    };
    apply(indivRef.current, indiv);
    apply(bizRef.current, biz);
  }, [pos, size, scores, threshold, reveal, focus, ringSet, ringVictims, selectedAccount, indiv, biz, ds, lens, liveHidden, cleared]);

  // Arcs: money between flagged accounts, from likely victims, and out of the system.
  const arcs = useMemo(() => {
    const out: { key: string; curve: THREE.QuadraticBezierCurve3; kind: 'ring' | 'victim' | 'exit'; w: number }[] = [];
    for (const p of model.pairs) {
      if (!vis(p.from) || !vis(p.to)) continue;
      if (liveHidden && (liveHidden.has(p.from) || liveHidden.has(p.to))) continue;
      const fTo = scores[p.to] >= threshold;
      if (!fTo) continue;
      const fFrom = scores[p.from] >= threshold;
      if (focus && !ringSet.has(p.to)) continue;
      if (fFrom) {
        if (focus && !ringSet.has(p.from)) continue;
        out.push({ key: `r${p.from}-${p.to}`, curve: arc(pos[p.from], pos[p.to]), kind: 'ring', w: Math.min(3, 1 + Math.log10(1 + p.amount / 20000)) });
      } else if (victims.has(p.from) && (!focus || ringVictims.has(p.from))) {
        out.push({ key: `v${p.from}-${p.to}`, curve: arc(pos[p.from], pos[p.to], 0.12), kind: 'victim', w: 1 });
      }
    }
    for (const [id, amt] of model.exitFlow) {
      if (scores[id] < threshold || amt < 20000 || !vis(id)) continue;
      if (!(focus && ringSet.has(id)) && id !== selectedAccount) continue;
      out.push({ key: `x${id}`, curve: arc(pos[id], EXIT, 0.08), kind: 'exit', w: 1.2 });
    }
    return out;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, scores, threshold, focus, ringSet, ringVictims, victims, pos, selectedAccount, lens, liveHidden]);

  // Ambient flow particles: everyday money in gold, risky money in red.
  const dot = useMemo(() => dotTexture(), []);
  const flow = useMemo(() => {
    const rnd = mulberry(ds.seed + 17);
    const curves: THREE.QuadraticBezierCurve3[] = [];
    const colors: THREE.Color[] = [];
    const bg = model.background.filter((p) => vis(p.from) && vis(p.to));
    const NB = Math.min(lens ? 260 : 650, bg.length);
    for (let i = 0; i < NB && bg.length; i++) {
      const p = bg[Math.floor(rnd() * bg.length)];
      curves.push(arc(pos[p.from], pos[p.to], 0.07));
      colors.push(C.gold.clone().multiplyScalar(0.75 + rnd() * 0.6));
    }
    const risky = arcs.filter((x) => x.kind !== 'victim');
    for (let i = 0; i < Math.min(320, risky.length * 4); i++) {
      curves.push(risky[i % risky.length].curve);
      colors.push(C.ember.clone().multiplyScalar(3));
    }
    const vic = arcs.filter((x) => x.kind === 'victim');
    for (let i = 0; i < Math.min(160, vic.length * 2); i++) {
      curves.push(vic[i % vic.length].curve);
      colors.push(C.peach.clone().multiplyScalar(1.6));
    }
    const N = curves.length;
    const geo = new THREE.BufferGeometry();
    const posArr = new Float32Array(N * 3);
    const colArr = new Float32Array(N * 3);
    colors.forEach((c, i) => c.toArray(colArr, i * 3));
    geo.setAttribute('position', new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(colArr, 3));
    const speed = curves.map(() => 0.08 + rnd() * 0.16);
    const offset = curves.map(() => rnd());
    return { geo, curves, speed, offset, N };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [model, pos, arcs, ds.seed, lens]);

  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    const t = reduceMotion ? 0.3 : clock.elapsedTime;
    const arr = flow.geo.attributes.position.array as Float32Array;
    for (let i = 0; i < flow.N; i++) {
      const u = (t * flow.speed[i] + flow.offset[i]) % 1;
      flow.curves[i].getPoint(u, tmp);
      arr[i * 3] = tmp.x;
      arr[i * 3 + 1] = tmp.y;
      arr[i * 3 + 2] = tmp.z;
    }
    flow.geo.attributes.position.needsUpdate = true;
  });

  // Stems under risky accounts.
  const stems = useMemo(() => {
    const pts: number[] = [];
    for (let i = 0; i < n; i++) {
      if (scores[i] < threshold || !vis(i) || liveHidden?.has(i)) continue;
      if (focus && !ringSet.has(i)) continue;
      pts.push(pos[i].x, 0, pos[i].z, pos[i].x, pos[i].y, pos[i].z);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return g;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pos, scores, threshold, focus, ringSet, n, lens, liveHidden]);

  return (
    <>
      <Grid
        position={[0, -0.01, 0]}
        args={[120, 120]}
        cellSize={1}
        cellThickness={0.6}
        cellColor="#121b33"
        sectionSize={5}
        sectionThickness={1}
        sectionColor="#1c2a50"
        fadeDistance={60}
        fadeStrength={1.6}
        infiniteGrid
      />
      {layout.anchors.map((an, i) => {
        const bank = ds.banks[i];
        const color = new THREE.Color(BANK_COLORS[bank.id]);
        const r = Math.hypot(an.x, an.y) || 1;
        const hidden = lens !== null && bank.id !== lens;
        return (
          <group key={bank.id}>
            <mesh rotation-x={-Math.PI / 2} position={[an.x * S, 0.004, an.y * S]}>
              <circleGeometry args={[5.35, 96]} />
              <meshBasicMaterial color={color} transparent opacity={dimmed || hidden ? 0.015 : lens ? 0.09 : 0.045} depthWrite={false} />
            </mesh>
            <mesh rotation-x={-Math.PI / 2} position={[an.x * S, 0.006, an.y * S]}>
              <ringGeometry args={[5.32, 5.42, 128]} />
              <meshBasicMaterial color={color.clone().multiplyScalar(hidden ? 0.6 : 1.4)} transparent opacity={hidden ? 0.2 : 0.7} toneMapped={false} depthWrite={false} />
            </mesh>
            {!dimmed && (
              <Html position={[(an.x + (an.x / r) * 250) * S, 0.3, (an.y + (an.y / r) * 250) * S]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
                <div className={hidden ? 'bank-label off' : 'bank-label'} style={{ ['--bank' as string]: BANK_COLORS[bank.id] }}>
                  <span className="bank-dot" />
                  {bank.name}
                  {hidden && <span className="bank-off">not visible</span>}
                </div>
              </Html>
            )}
          </group>
        );
      })}

      {/* Cash-out portal */}
      <group position={EXIT}>
        <mesh>
          <torusGeometry args={[1, 0.045, 16, 96]} />
          <meshBasicMaterial color={C.gold.clone().multiplyScalar(2.6)} toneMapped={false} />
        </mesh>
        <mesh>
          <torusGeometry args={[0.72, 0.02, 12, 96]} />
          <meshBasicMaterial color={C.ember.clone().multiplyScalar(2.4)} toneMapped={false} />
        </mesh>
        <mesh>
          <circleGeometry args={[0.98, 64]} />
          <meshBasicMaterial color="#120a10" transparent opacity={0.85} />
        </mesh>
        {!dimmed && (
          <Html position={[0, -1.55, 0]} center zIndexRange={[5, 0]} style={{ pointerEvents: 'none' }}>
            <div className="portal-label">Cash-out and overseas</div>
          </Html>
        )}
      </group>

      <instancedMesh ref={indivRef} args={[undefined, undefined, indiv.length]} frustumCulled={false}>
        <sphereGeometry args={[1, 14, 10]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>
      <instancedMesh ref={bizRef} args={[undefined, undefined, biz.length]} frustumCulled={false}>
        <boxGeometry args={[1.4, 1.4, 1.4]} />
        <meshBasicMaterial toneMapped={false} />
      </instancedMesh>

      <lineSegments geometry={stems}>
        <lineBasicMaterial color="#ff3b52" transparent opacity={0.28} />
      </lineSegments>

      {arcs.map((x) => (
        <Line
          key={x.key}
          points={x.curve.getPoints(28)}
          color={x.kind === 'victim' ? C.peach : x.kind === 'exit' ? C.gold.clone().multiplyScalar(1.6) : C.ember.clone().multiplyScalar(1.9)}
          lineWidth={x.kind === 'ring' ? x.w * 1.2 : 1}
          transparent
          opacity={x.kind === 'victim' ? 0.32 : x.kind === 'exit' ? 0.55 : 0.8}
          toneMapped={false}
        />
      ))}

      <points geometry={flow.geo} frustumCulled={false}>
        <pointsMaterial
          size={0.17}
          map={dot}
          vertexColors
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
          sizeAttenuation
        />
      </points>

      {pulse && <Pulses key={pulse.key} at={pulse.ids.map((id) => pos[id])} />}
      {selectedAccount !== null && <SelectMarker at={pos[selectedAccount]} r={size[selectedAccount] * 1.7 + 0.18} />}
      {ring &&
        !dimmed &&
        ring.members.slice(0, 14).map((m) => (
          <Html key={m} position={[pos[m].x, pos[m].y + 0.32, pos[m].z]} center zIndexRange={[6, 0]} style={{ pointerEvents: 'none' }}>
            <div className="node-label">{ds.accounts[m].token}</div>
          </Html>
        ))}

      <Replay a={a} ring={ring} ringSet={ringSet} ringVictims={ringVictims} replayKey={replayKey} P={P} dot={dot} onReplayClock={onReplayClock} />
      <Picker pos={pos} onSelect={onSelectAccount} onHover={onHover} />
      <Camera ring={ring} selected={selectedAccount} pos={pos} introDone={introDone} />
    </>
  );
}

function SelectMarker({ at, r }: { at: THREE.Vector3; r: number }) {
  const ref = useRef<THREE.Group>(null);
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.rotation.y = clock.elapsedTime * 1.2;
    const s = 1 + Math.sin(clock.elapsedTime * 3) * 0.08;
    ref.current.scale.setScalar(s);
  });
  return (
    <group ref={ref} position={at}>
      <mesh rotation-x={Math.PI / 2}>
        <torusGeometry args={[r, 0.018, 8, 64]} />
        <meshBasicMaterial color={C.ice.clone().multiplyScalar(3)} toneMapped={false} />
      </mesh>
      <mesh rotation-x={Math.PI / 2.6}>
        <torusGeometry args={[r * 1.35, 0.01, 8, 64]} />
        <meshBasicMaterial color={C.ice.clone().multiplyScalar(2)} toneMapped={false} transparent opacity={0.6} />
      </mesh>
    </group>
  );
}

/** Expanding rings that mark accounts the moment their alert fires. */
function Pulses({ at }: { at: THREE.Vector3[] }) {
  const group = useRef<THREE.Group>(null);
  const start = useRef(-1);
  useFrame(({ clock }) => {
    const g = group.current;
    if (!g) return;
    if (start.current < 0) start.current = clock.elapsedTime;
    const p = Math.min(1, (clock.elapsedTime - start.current) / 1.6);
    g.children.forEach((c, i) => {
      const local = Math.max(0, Math.min(1, p * 1.3 - i * 0.03));
      c.scale.setScalar(0.2 + local * 2.6);
      ((c as THREE.Mesh).material as THREE.MeshBasicMaterial).opacity = (1 - local) * 0.9;
    });
    g.visible = p < 1;
  });
  return (
    <group ref={group}>
      {at.map((v, i) => (
        <mesh key={i} position={v} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.5, 0.03, 8, 48]} />
          <meshBasicMaterial color={C.ember.clone().multiplyScalar(3)} toneMapped={false} transparent opacity={0.9} depthWrite={false} />
        </mesh>
      ))}
    </group>
  );
}

const REPLAY_S = 10;

function Replay({
  a,
  ring,
  ringSet,
  ringVictims,
  replayKey,
  P,
  dot,
  onReplayClock,
}: {
  a: Analysis;
  ring: Ring | null;
  ringSet: Set<number>;
  ringVictims: Set<number>;
  replayKey: number;
  P: (id: number) => THREE.Vector3;
  dot: THREE.Texture;
  onReplayClock: (c: ReplayClock | null) => void;
}) {
  const txns = useMemo<Txn[]>(() => {
    if (!ring || replayKey === 0) return [];
    const lo = ring.firstT - 2 * 1440;
    const hi = ring.lastT + 1440;
    return a.ds.txns.filter(
      (t) => t.t >= lo && t.t <= hi && ((ringVictims.has(t.from) && ringSet.has(t.to)) || (ringSet.has(t.from) && (ringSet.has(t.to) || t.to === OUTSIDE))),
    );
  }, [a, ring, ringSet, ringVictims, replayKey]);
  const curves = useMemo(() => txns.map((t) => arc(P(t.from), P(t.to), t.to === OUTSIDE ? 0.08 : 0.22)), [txns, P]);
  const geo = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(Math.max(1, txns.length) * 3), 3));
    const col = new Float32Array(Math.max(1, txns.length) * 3);
    txns.forEach((t, i) => (ringSet.has(t.from) ? new THREE.Color('#ffffff').multiplyScalar(4) : C.peach.clone().multiplyScalar(2.5)).toArray(col, i * 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g;
  }, [txns, ringSet]);
  const start = useRef(0);
  const last = useRef(0);
  useEffect(() => {
    start.current = -1;
    if (!txns.length) onReplayClock(null);
  }, [txns, onReplayClock]);
  const tmp = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ clock }) => {
    if (!txns.length) return;
    if (start.current < 0) start.current = clock.elapsedTime;
    const p = Math.min(1, (clock.elapsedTime - start.current) / REPLAY_S);
    const t0 = txns[0].t - 30;
    const t1 = txns[txns.length - 1].t + 30;
    const tNow = t0 + (t1 - t0) * p;
    const span = Math.max(1, (t1 - t0) * 0.04);
    const arr = geo.attributes.position.array as Float32Array;
    let moved = 0;
    txns.forEach((t, i) => {
      const k = (tNow - t.t) / span;
      if (k >= 0 && ringSet.has(t.from)) moved += t.amount;
      if (k < 0 || k > 1) {
        arr[i * 3 + 1] = -100;
        return;
      }
      curves[i].getPoint(k, tmp);
      arr[i * 3] = tmp.x;
      arr[i * 3 + 1] = tmp.y;
      arr[i * 3 + 2] = tmp.z;
    });
    geo.attributes.position.needsUpdate = true;
    if (clock.elapsedTime - last.current > 0.08 || p >= 1) {
      last.current = clock.elapsedTime;
      onReplayClock({ t: tNow, moved, done: p >= 1 });
    }
  });
  if (!txns.length) return null;
  return (
    <points geometry={geo} frustumCulled={false}>
      <pointsMaterial size={0.55} map={dot} vertexColors transparent depthWrite={false} blending={THREE.AdditiveBlending} toneMapped={false} />
    </points>
  );
}

/** Screen-space picking: nearest account within a few pixels of the pointer. */
function Picker({ pos, onSelect, onHover }: { pos: THREE.Vector3[]; onSelect: (id: number | null) => void; onHover: (h: HoverInfo | null) => void }) {
  const { camera, gl } = useThree();
  useEffect(() => {
    const el = gl.domElement;
    const v = new THREE.Vector3();
    let down: [number, number] | null = null;
    const nearest = (cx: number, cy: number) => {
      const r = el.getBoundingClientRect();
      let best = -1;
      let bd = 14 * 14;
      for (let i = 0; i < pos.length; i++) {
        v.copy(pos[i]).project(camera);
        if (v.z > 1) continue;
        const sx = r.left + ((v.x + 1) / 2) * r.width;
        const sy = r.top + ((1 - v.y) / 2) * r.height;
        const d = (sx - cx) ** 2 + (sy - cy) ** 2;
        if (d < bd) {
          bd = d;
          best = i;
        }
      }
      return best;
    };
    let raf = 0;
    const move = (e: PointerEvent) => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        if (e.buttons) return onHover(null);
        const id = nearest(e.clientX, e.clientY);
        el.style.cursor = id >= 0 ? 'pointer' : 'grab';
        onHover(id >= 0 ? { id, x: e.clientX, y: e.clientY } : null);
      });
    };
    const pd = (e: PointerEvent) => (down = [e.clientX, e.clientY]);
    const up = (e: PointerEvent) => {
      if (!down) return;
      const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]);
      down = null;
      if (moved > 5) return;
      const id = nearest(e.clientX, e.clientY);
      onSelect(id >= 0 ? id : null);
    };
    const leave = () => onHover(null);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerdown', pd);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerdown', pd);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointerleave', leave);
    };
  }, [camera, gl, pos, onSelect, onHover]);
  return null;
}

function Camera({ ring, selected, pos, introDone }: { ring: Ring | null; selected: number | null; pos: THREE.Vector3[]; introDone: boolean }) {
  const ref = useRef<CameraControls>(null);
  const lastUser = useRef(-10);
  const { clock } = useThree();
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    c.smoothTime = reduceMotion ? 0 : 0.9;
    const onStart = () => (lastUser.current = clock.elapsedTime);
    c.addEventListener('controlstart', onStart);
    return () => c.removeEventListener('controlstart', onStart);
  }, [clock]);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    if (!introDone) {
      c.setLookAt(0, 46, 6, 0, 0, 1.5, false);
      return;
    }
    if (ring) {
      const pts = ring.members.map((m) => pos[m]);
      const box = new THREE.Box3().setFromPoints(pts);
      const ctr = box.getCenter(new THREE.Vector3());
      const r = Math.max(2.2, box.getSize(new THREE.Vector3()).length() / 2);
      c.setLookAt(ctr.x + r * 0.5, ctr.y + r * 1.35 + 2.4, ctr.z + r * 1.9 + 3.6, ctr.x, ctr.y * 0.6, ctr.z, true);
    } else if (selected !== null) {
      const p = pos[selected];
      c.setLookAt(p.x + 3.2, p.y + 6.5, p.z + 9.5, p.x, p.y * 0.6, p.z, true);
    } else {
      c.setLookAt(0, 27, 34, 0, 0, 2.2, true);
    }
  }, [ring, selected, pos, introDone]);
  useFrame((_, dt) => {
    const c = ref.current;
    if (!c || reduceMotion || !introDone || ring || selected !== null) return;
    if (clock.elapsedTime - lastUser.current < 5) return;
    c.azimuthAngle += dt * 0.045;
  });
  return <CameraControls ref={ref} makeDefault minDistance={2.5} maxDistance={48} maxPolarAngle={Math.PI * 0.46} dollySpeed={0.6} />;
}

function mulberry(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    let t = (s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
