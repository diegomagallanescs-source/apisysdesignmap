import { memo } from 'react';
import {
  Handle,
  Position,
  ViewportPortal,
  useStore,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import { AlertTriangle, Check, FlaskConical, Lock, X } from 'lucide-react';
import { ICONS } from '../data/icons';
import { CAT_COLOR, type Cat, type Layer, type NodeDef, type Step } from '../data/types';
import { center, clip, type Rect } from '../lib/layout';
import { edgeKey, tierOf, useSim } from '../sim';

export type CompNode = Node<{ def: NodeDef }, 'comp'>;
export type ZoneNodeT = Node<{ label: string; short: string; cat: Cat; depth: number; mark: boolean; w: number; h: number; clickable: boolean }, 'zone'>;
export type FlowEdgeT = Edge<{ exp: boolean; assoc: boolean }, 'flow'>;

const STATE_BADGE = { removed: 'Removed', warn: 'Problem', down: 'Down', good: 'OK', block: 'Blocked', allow: 'Allowed' } as const;

/** A component card. Shows more detail the closer the camera gets. */
export const MapNode = memo(function MapNode({ id, data }: NodeProps<CompNode>) {
  const { def } = data;
  const sim = useSim();
  const tier = useStore(tierOf);
  const near = useStore((s) => !def.minZoom || s.transform[2] >= def.minZoom);
  const Icon = ICONS[def.icon];
  const active = sim.activeId === id;
  const state = sim.states[id];
  const shown = near || active || sim.selectedId === id || !!state;

  const cls = [
    'rl-node',
    `tier-${tier}`,
    def.policy && 'is-policy',
    active && 'is-active',
    sim.visited.has(id) && 'is-visited',
    sim.selectedId === id && 'is-selected',
    state && `st-${state}`,
    !shown && 'is-far',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={cls} style={{ ['--c' as string]: CAT_COLOR[def.cat] }} title={def.label}>
      <Handle type="target" position={Position.Top} className="rl-handle" isConnectable={false} />
      <Handle type="source" position={Position.Top} className="rl-handle" isConnectable={false} />
      <div className="rl-ico">
        <Icon size={tier === 0 ? 26 : 20} strokeWidth={1.8} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="rl-label">{def.label}</div>
        {tier > 0 && def.sub && <div className="rl-sub">{def.sub}</div>}
        {tier === 2 && (
          <div className="rl-tags">
            {def.protocols.slice(0, 3).map((p) => (
              <span key={p}>{p}</span>
            ))}
          </div>
        )}
      </div>
      {state && (
        <div className={`rl-badge b-${state}`}>
          {state === 'good' || state === 'allow' ? <Check size={10} /> : state === 'removed' || state === 'block' ? <X size={10} /> : <AlertTriangle size={10} />}
          {STATE_BADGE[state]}
        </div>
      )}
      {!state && sim.expNodes.has(id) && (
        <div className="rl-flask" title="Has a configuration experiment">
          <FlaskConical size={11} />
        </div>
      )}
      {def.policy && tier > 0 && <div className="rl-policy-tag">{def.editor ? 'editable policy' : 'config'}</div>}
      {sim.visited.has(id) && !active && <div className="rl-dot" />}
    </div>
  );
});

/** A tinted region grouping components (network, data center, rack, VM…). */
export const ZoneNode = memo(function ZoneNode({ id, data }: NodeProps<ZoneNodeT>) {
  const picked = useSim().selectedId === id;
  // Far out, top-level zones get a watermark sized to stay readable on screen.
  const mark = useStore((s) => {
    const z = s.transform[2];
    if (z >= 0.42) return 0;
    if (!data.mark) return -1;
    return Math.round(Math.min(15 / z, data.w / (data.short.length * 0.68), data.h * 0.45));
  });
  return (
    <div className={`rl-zone ${picked ? 'is-picked' : ''}`} style={{ ['--c' as string]: CAT_COLOR[data.cat] }}>
      {mark === 0 && (
        <div className={`rl-zone-label ${data.clickable ? 'clickable' : ''}`} title={data.clickable ? 'Click for details' : undefined}>
          {data.label}
        </div>
      )}
      {mark > 0 && (
        <div className="rl-zone-mark" style={{ fontSize: mark }}>
          {data.short}
        </div>
      )}
    </div>
  );
});

/** Straight link between two components, clipped to their borders. */
export const FlowEdge = memo(function FlowEdge({ id, source, target, data }: EdgeProps<FlowEdgeT>) {
  const sim = useSim();
  const a = sim.rects[source];
  const b = sim.rects[target];
  if (!a || !b) return null;
  const p1 = clip(a, center(b));
  const p2 = clip(b, center(a));
  const active = !!sim.from && !!sim.to && id === edgeKey(sim.from, sim.to);
  const cls = [
    'rl-edge',
    data?.exp && 'exp',
    data?.assoc && 'assoc',
    sim.visitedEdges.has(id) && 'visited',
    active && 'active',
    active && sim.from === target && 'rev',
  ]
    .filter(Boolean)
    .join(' ');
  return <path d={`M${p1.x},${p1.y}L${p2.x},${p2.y}`} className={cls} />;
});

/** Nested boxes showing how application data is wrapped on the wire. */
export function LayerStack({ layers }: { layers: Layer[] }) {
  const [head, ...rest] = layers;
  if (!head) return null;
  return (
    <div className={`rl-layer ${head.enc ? 'enc' : ''}`}>
      <div className="rl-layer-head">
        {head.enc && <Lock size={9} />}
        <b>{head.name}</b>
        <span>{head.note}</span>
      </div>
      {rest.length > 0 && <LayerStack layers={rest} />}
    </div>
  );
}

const TONE = { req: '#3b82f6', res: '#10b981', err: '#ef4444', async: '#f59e0b', auth: '#c026d3' };

/** The travelling request. Lives in map coordinates so it moves with the world. */
export function Packet({ step, rect }: { step: Step; rect: Rect }) {
  const tier = useStore(tierOf);
  const n = step.count ?? 0;
  return (
    <ViewportPortal>
      <div
        className="rl-packet"
        style={{
          transform: `translate(${rect.x + rect.w / 2}px, ${rect.y}px)`,
          ['--t' as string]: TONE[step.tone ?? 'req'],
        }}
      >
        <div className="rl-packet-body">
          {tier === 2 && step.layers && (
            <div className="rl-anatomy">
              <LayerStack layers={step.layers} />
            </div>
          )}
          <div className="rl-pill">
            {n > 1 &&
              Array.from({ length: n }, (_, i) => (
                <i key={i} className={i === step.lost ? 'lost' : ''}>
                  {i + 1}
                </i>
              ))}
            <span>{step.packet ?? step.title}</span>
          </div>
        </div>
      </div>
    </ViewportPortal>
  );
}
