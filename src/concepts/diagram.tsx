import { useMemo } from 'react';
import { ICONS, type IconName } from '../data/icons';
import { CAT_COLOR, type Cat } from '../data/types';

/** Grid size of the concept diagrams (SVG units). */
const CW = 172;
const RH = 100;
const W = 140;
const H = 64;
const PX = 26;
const PY = 38;

export interface DNode {
  id: string;
  label: string;
  sub?: string;
  icon: IconName;
  col: number;
  row: number;
  cat: Cat;
  /** clicking the node opens this concept */
  go?: string;
  /** shown as working / failing */
  state?: 'ok' | 'bad';
  /** drawn faded and dashed: it is missing or inactive */
  ghost?: boolean;
}

export interface DLink {
  a: string;
  b: string;
  arrow: 'to' | 'both' | 'none';
  style: 'solid' | 'dashed' | 'bad' | 'enc';
  label?: string;
}

export interface DZone {
  label: string;
  col: number;
  row: number;
  cols: number;
  rows: number;
  cat: Cat;
}

export type PacketTone = 'req' | 'res' | 'bad' | 'enc';

export interface DPacket {
  path: string[];
  tone: PacketTone;
  /** the packet is stopped at the border of this node */
  blockedAt?: string;
  /** seconds to wait before the first run */
  delay?: number;
}

export interface Diagram {
  nodes: DNode[];
  links: DLink[];
  zones: DZone[];
  packets: DPacket[];
}

// ---------- compact way to write a diagram ----------

type NodeOpts = { sub?: string; cat?: Cat; go?: string; state?: 'ok' | 'bad'; ghost?: boolean };
/** [id, label, icon, column, row, options] */
export type N = [id: string, label: string, icon: IconName, col: number, row: number, opts?: NodeOpts];
/** [label, column, row, columns, rows, category] */
export type Z = [label: string, col: number, row: number, cols: number, rows: number, cat?: Cat];
/** 'a,b,c' is the route; the tone defaults to a request; '!' after the last id means "stopped at it" */
export type P = [route: string, tone?: PacketTone, delay?: number];

const DEFAULT_CAT: Partial<Record<IconName, Cat>> = {};

/**
 * Links: 'a>b' arrow, 'a<>b' both ways, 'a-b' plain line.
 * Add ~ for dashed, ! for blocked / bad, = for encrypted, and :text for a label.
 */
const LINK = /^([\w-]+)(<>|>|-)([\w-]+)([~!=])?(?::(.*))?$/;

export function dg(nodes: N[], links: string[], opts: { zones?: Z[]; packets?: P[] } = {}): Diagram {
  // start the picture at its own top-left corner, however it was laid out
  const c0 = Math.min(...nodes.map((n) => n[3]), ...(opts.zones ?? []).map((z) => z[1]));
  const r0 = Math.min(...nodes.map((n) => n[4]), ...(opts.zones ?? []).map((z) => z[2]));
  return {
    nodes: nodes.map(([id, label, icon, c, r, o = {}]) => ({ id, label, icon, col: c - c0, row: r - r0, sub: o.sub, cat: o.cat ?? DEFAULT_CAT[icon] ?? 'network', go: o.go, state: o.state, ghost: o.ghost })),
    links: links.map((s) => {
      const m = LINK.exec(s);
      if (!m) throw new Error(`bad link "${s}"`);
      const [, a, arrow, b, mark, label] = m;
      return {
        a,
        b,
        arrow: arrow === '>' ? 'to' : arrow === '<>' ? 'both' : 'none',
        style: mark === '~' ? 'dashed' : mark === '!' ? 'bad' : mark === '=' ? 'enc' : 'solid',
        label,
      };
    }),
    zones: (opts.zones ?? []).map(([label, col, row, cols, rows, cat = 'network']) => ({ label, col: col - c0, row: row - r0, cols, rows, cat })),
    packets: (opts.packets ?? []).map(([route, tone = 'req', delay]) => {
      const blocked = route.endsWith('!');
      const path = route.replace(/!$/, '').split(',');
      return { path, tone, delay, blockedAt: blocked ? path[path.length - 1] : undefined };
    }),
  };
}

// ---------- drawing ----------

interface Box {
  x: number;
  y: number;
}
const topLeft = (n: DNode): Box => ({ x: PX + n.col * CW, y: PY + n.row * RH });
const centerOf = (n: DNode) => ({ x: topLeft(n).x + W / 2, y: topLeft(n).y + H / 2 });

/** Point on the border of a node, in the direction of `toward`, plus a small gap. */
function edge(n: DNode, toward: { x: number; y: number }, gap = 5) {
  const c = centerOf(n);
  const dx = toward.x - c.x;
  const dy = toward.y - c.y;
  if (!dx && !dy) return c;
  const s = Math.min(dx ? (W / 2 + gap) / Math.abs(dx) : Infinity, dy ? (H / 2 + gap) / Math.abs(dy) : Infinity);
  return { x: c.x + dx * s, y: c.y + dy * s };
}

const TONE: Record<PacketTone, string> = { req: '#3b82f6', res: '#10b981', bad: '#ef4444', enc: '#22c55e' };
const LINK_COLOR = { solid: 'var(--mute)', dashed: 'var(--mute)', bad: '#ef4444', enc: '#10b981' } as const;

/** squeeze a long string into the node instead of letting it spill out of it */
const fit = (text: string, perChar: number) => {
  const max = W - 12;
  return text.length * perChar > max ? { textLength: max, lengthAdjust: 'spacingAndGlyphs' as const } : {};
};

const reduced = typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

export function size(d: Diagram) {
  const cols = Math.max(...d.nodes.map((n) => n.col), ...d.zones.map((z) => z.col + z.cols - 1), 0);
  const rows = Math.max(...d.nodes.map((n) => n.row), ...d.zones.map((z) => z.row + z.rows - 1), 0);
  return { w: PX * 2 + cols * CW + W, h: PY + rows * RH + H + 22 };
}

export function DiagramView({ d, onGo, uid }: { d: Diagram; onGo?: (id: string) => void; uid: string }) {
  const byId = useMemo(() => new Map(d.nodes.map((n) => [n.id, n])), [d]);
  const { w, h } = size(d);

  const markers = (['solid', 'bad', 'enc'] as const).map((k) => (
    <marker key={k} id={`${uid}-${k}`} viewBox="0 0 10 10" refX="8.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
      <path d="M1,1 L9,5 L1,9 z" fill={LINK_COLOR[k]} />
    </marker>
  ));

  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="cx-svg" style={{ maxWidth: w * 1.25 }} role="img">
      <defs>{markers}</defs>

      {d.zones.map((z, i) => {
        const x = PX + z.col * CW - 16;
        const y = PY + z.row * RH - 28;
        const color = CAT_COLOR[z.cat];
        return (
          <g key={i}>
            <rect x={x} y={y} width={(z.cols - 1) * CW + W + 32} height={(z.rows - 1) * RH + H + 44} rx={16} fill={color} fillOpacity={0.06} stroke={color} strokeOpacity={0.55} strokeDasharray="5 5" />
            <text x={x + 12} y={y + 17} fontSize={10.5} fontWeight={700} letterSpacing="0.07em" fill={color} className="cx-zone">
              {z.label.toUpperCase()}
            </text>
          </g>
        );
      })}

      {d.links.map((l, i) => {
        const a = byId.get(l.a);
        const b = byId.get(l.b);
        if (!a || !b) return null;
        const p1 = edge(a, centerOf(b));
        const p2 = edge(b, centerOf(a));
        const mx = (p1.x + p2.x) / 2;
        const my = (p1.y + p2.y) / 2;
        const color = LINK_COLOR[l.style];
        const mk = l.style === 'dashed' ? 'solid' : l.style;
        return (
          <g key={i}>
            <line
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={color}
              strokeOpacity={l.style === 'solid' || l.style === 'dashed' ? 0.7 : 1}
              strokeWidth={l.style === 'enc' ? 3.5 : 2}
              strokeDasharray={l.style === 'dashed' || l.style === 'bad' ? '6 5' : undefined}
              markerEnd={l.arrow !== 'none' ? `url(#${uid}-${mk})` : undefined}
              markerStart={l.arrow === 'both' ? `url(#${uid}-${mk})` : undefined}
            />
            {l.label && (
              <text x={mx} y={my - 7} textAnchor="middle" fontSize={10.5} fontWeight={600} fill={l.style === 'bad' ? '#ef4444' : l.style === 'enc' ? '#059669' : 'var(--ink)'} className="cx-link-label">
                {l.label}
              </text>
            )}
          </g>
        );
      })}

      {d.nodes.map((n) => {
        const { x, y } = topLeft(n);
        const Icon = ICONS[n.icon];
        const color = n.state === 'bad' ? '#ef4444' : n.state === 'ok' ? '#10b981' : CAT_COLOR[n.cat];
        const linked = !!n.go && !!onGo;
        return (
          <g
            key={n.id}
            transform={`translate(${x},${y})`}
            className={linked ? 'cx-node linked' : 'cx-node'}
            opacity={n.ghost ? 0.5 : 1}
            onClick={linked ? () => onGo!(n.go!) : undefined}
            role={linked ? 'button' : undefined}
          >
            {linked && <title>{`Open: ${n.label}`}</title>}
            <rect width={W} height={H} rx={13} fill="var(--node)" stroke={color} strokeWidth={n.state ? 2.5 : 1.6} strokeDasharray={n.ghost ? '5 4' : undefined} />
            <circle cx={W / 2} cy={21} r={13} fill={color} fillOpacity={0.15} />
            <Icon x={W / 2 - 9} y={12} width={18} height={18} color={color} strokeWidth={1.9} />
            <text x={W / 2} y={46} textAnchor="middle" fontSize={11.5} fontWeight={650} fill="var(--ink)" {...fit(n.label, 6.3)}>
              {n.label}
            </text>
            {n.sub && (
              <text x={W / 2} y={58} textAnchor="middle" fontSize={9.5} fill="var(--mute)" {...fit(n.sub, 4.5)}>
                {n.sub}
              </text>
            )}
            {n.state && (
              <g transform={`translate(${W - 8},-2)`}>
                <circle r={9} fill={color} />
                <path d={n.state === 'ok' ? 'M-4,0 L-1,3 L4,-3' : 'M-3.5,-3.5 L3.5,3.5 M3.5,-3.5 L-3.5,3.5'} stroke="#fff" strokeWidth={2} fill="none" strokeLinecap="round" />
              </g>
            )}
          </g>
        );
      })}

      {!reduced &&
        d.packets.map((p, i) => {
          const nodes = p.path.map((id) => byId.get(id)).filter((n): n is DNode => !!n);
          if (nodes.length < 2) return null;
          const pts = nodes.map(centerOf);
          let blockMark: { x: number; y: number } | undefined;
          if (p.blockedAt) {
            // stop at the border of the last node, coming from the one before it
            const last = nodes[nodes.length - 1];
            const stop = edge(last, pts[pts.length - 2], 4);
            pts[pts.length - 1] = stop;
            blockMark = stop;
          }
          const path = pts.map((q, j) => `${j ? 'L' : 'M'}${q.x.toFixed(1)},${q.y.toFixed(1)}`).join(' ');
          const dur = (nodes.length - 1) * 1.15 + 1.4;
          const begin = `${(p.delay ?? 0) + i * 0.0}s`;
          return (
            <g key={i}>
              <g opacity={0}>
                <circle r={6.5} fill={TONE[p.tone]} stroke="#fff" strokeWidth={1.5} />
                <animateMotion dur={`${dur}s`} begin={begin} repeatCount="indefinite" path={path} keyPoints="0;1;1" keyTimes="0;0.8;1" calcMode="linear" />
                <animate attributeName="opacity" dur={`${dur}s`} begin={begin} repeatCount="indefinite" values="0;1;1;0;0" keyTimes="0;0.04;0.8;0.86;1" />
              </g>
              {blockMark && (
                <g transform={`translate(${blockMark.x},${blockMark.y})`} opacity={0}>
                  <circle r={10} fill="#ef4444" stroke="#fff" strokeWidth={1.5} />
                  <path d="M-4,-4 L4,4 M4,-4 L-4,4" stroke="#fff" strokeWidth={2.2} strokeLinecap="round" />
                  <animate attributeName="opacity" dur={`${dur}s`} begin={begin} repeatCount="indefinite" values="0;0;1;1;0" keyTimes="0;0.78;0.84;0.97;1" />
                </g>
              )}
            </g>
          );
        })}
    </svg>
  );
}
