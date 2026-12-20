import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type SimulationNodeDatum } from 'd3-force';

export interface LayoutNode {
  id: number;
  bank: number; // index of the bank's territory
  business: boolean;
  r: number;
}
export interface LayoutLink {
  source: number;
  target: number;
  w: number;
}
export interface LayoutInput {
  nodes: LayoutNode[];
  links: LayoutLink[];
  banks: number;
  seed: number;
}
export interface LayoutOutput {
  x: Float32Array;
  y: Float32Array;
  anchors: { x: number; y: number }[];
}

export const TERRITORY_RADIUS = 430;

export function bankAnchors(n: number) {
  return Array.from({ length: n }, (_, i) => {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return { x: Math.cos(a) * TERRITORY_RADIUS, y: Math.sin(a) * TERRITORY_RADIUS };
  });
}

/** Force layout: every account is pulled toward its bank's territory; money links pull across. */
export function runLayout(input: LayoutInput): LayoutOutput {
  const anchors = bankAnchors(input.banks);
  let s = input.seed >>> 0 || 1;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
  type N = SimulationNodeDatum & LayoutNode;
  const nodes: N[] = input.nodes.map((n) => {
    const a = anchors[n.bank];
    const ang = rand() * Math.PI * 2;
    const rad = (n.business ? 50 : 170) * Math.sqrt(rand());
    return { ...n, x: a.x + Math.cos(ang) * rad, y: a.y + Math.sin(ang) * rad };
  });
  const links = input.links.map((l) => ({ ...l }));
  const sim = forceSimulation<N>(nodes)
    .randomSource(rand)
    .force('charge', forceManyBody<N>().strength(-9).distanceMax(140))
    .force('collide', forceCollide<N>((d) => d.r + 1.2).strength(0.9))
    .force('x', forceX<N>((d) => anchors[d.bank].x).strength((d) => (d.business ? 0.3 : 0.11)))
    .force('y', forceY<N>((d) => anchors[d.bank].y).strength((d) => (d.business ? 0.3 : 0.11)))
    .force(
      'link',
      forceLink<N, (typeof links)[number] & { source: number | N; target: number | N }>(links)
        .id((d) => d.id)
        .distance(26)
        .strength((l) => 0.35 * l.w),
    )
    .stop();
  for (let i = 0; i < 280; i++) sim.tick();
  const x = new Float32Array(nodes.length);
  const y = new Float32Array(nodes.length);
  nodes.forEach((n, i) => {
    x[i] = n.x ?? 0;
    y[i] = n.y ?? 0;
  });
  return { x, y, anchors };
}
