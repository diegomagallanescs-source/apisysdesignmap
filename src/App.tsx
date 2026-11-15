import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useNodesState,
  useReactFlow,
  type Node,
} from '@xyflow/react';
import { REQUEST_PACK, validate, variantAt } from './data';
import { NETWORK_PACK } from './net';
import { CAT_COLOR, EMPTY_CFG, type Level, type NetCfg, type NodeState, type Pack } from './data/types';
import { computeLayout, type Layout } from './lib/layout';
import { SimCtx, edgeKey, type Sim } from './sim';
import { FlowEdge, MapNode, Packet, ZoneNode, type CompNode, type FlowEdgeT } from './components/MapParts';
import { TopBar } from './components/TopBar';
import { InfoPanel } from './components/InfoPanel';

const PACKS: Pack[] = [REQUEST_PACK, NETWORK_PACK];
const nodeTypes = { comp: MapNode, zone: ZoneNode };
const edgeTypes = { flow: FlowEdge };
const TRAVEL_MS = 1100;

/** Everything a mode remembers while you are in the other one. */
interface ModeState {
  level: Level;
  scenarioId: string;
  exp: { id: string; key: string } | null;
  idx: number;
  selected: string | null;
  cfg: NetCfg;
}

const fresh = (pack: Pack, level: Level, scenarioId?: string): ModeState => {
  const scenarios = pack.levels[level - 1].scenarios;
  const sc = scenarios.find((s) => s.id === scenarioId) ?? scenarios[0];
  return { level, scenarioId: sc.id, exp: null, idx: -1, selected: null, cfg: sc.cfg?.() ?? EMPTY_CFG };
};

function buildNodes(layout: Layout, clickable: (zone: string) => boolean): Node[] {
  const zones: Node[] = layout.zones.map((z) => ({
    id: `zone:${z.id}`,
    type: 'zone',
    position: { x: z.rect.x, y: z.rect.y },
    width: z.rect.w,
    height: z.rect.h,
    zIndex: -20 + z.depth,
    selectable: false,
    draggable: false,
    focusable: false,
    data: { label: z.label, short: z.short, cat: z.cat, depth: z.depth, mark: z.mark, w: z.rect.w, h: z.rect.h, clickable: clickable(z.id) },
  }));
  const comps: Node[] = layout.nodes.map((def) => {
    const r = layout.rects[def.id];
    return { id: def.id, type: 'comp', position: { x: r.x, y: r.y }, width: r.w, height: r.h, zIndex: 5, draggable: false, data: { def } };
  });
  return [...zones, ...comps];
}

function Lab() {
  const rf = useReactFlow();
  const [theme, setTheme] = useState<'dark' | 'light'>(() => (localStorage.getItem('rl-theme') === 'light' ? 'light' : 'dark'));
  const [mode, setMode] = useState(0);
  const [all, setAll] = useState<ModeState[]>(() => PACKS.map((p) => fresh(p, 1)));
  const [panelOpen, setPanelOpen] = useState(true);
  const panelRef = useRef(panelOpen);
  panelRef.current = panelOpen;

  const pack = PACKS[mode];
  const ms = all[mode];
  const patch = useCallback(
    (change: Partial<ModeState> | ((m: ModeState) => Partial<ModeState>)) =>
      setAll((a) => a.map((m, i) => (i === mode ? { ...m, ...(typeof change === 'function' ? change(m) : change) } : m))),
    [mode],
  );

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('rl-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (import.meta.env.DEV) PACKS.forEach((p) => validate(p).forEach((m) => console.error(`[RequestLab data · ${p.id}]`, m)));
  }, []);

  const { level, selected, cfg } = ms;
  const levelDef = pack.levels[level - 1];
  const scenario = levelDef.scenarios.find((s) => s.id === ms.scenarioId) ?? levelDef.scenarios[0];
  const activeExp = ms.exp ? pack.experiments.find((e) => e.id === ms.exp!.id) : undefined;
  const activeVariant = activeExp?.variants.find((v) => v.key === ms.exp!.key);
  const built = useMemo(() => (scenario.build ? scenario.build(cfg) : { steps: scenario.steps }), [scenario, cfg]);
  const steps = activeVariant ? activeVariant.steps : built.steps;
  // editing the configuration can shorten the run, so keep the position inside it
  const idx = Math.min(ms.idx, steps.length - 1);
  const step = idx >= 0 ? steps[idx] : undefined;
  const prev = idx > 0 ? steps[idx - 1] : undefined;

  const layout = useMemo(() => computeLayout(level, pack.nodes, pack.zones), [level, pack]);
  const nodeById = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);

  // ----- map elements -----
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  useEffect(() => setNodes(buildNodes(layout, (z) => !!pack.zoneInfo?.(z, level, EMPTY_CFG))), [layout, pack, level, setNodes]);

  const edges = useMemo(() => {
    const seen = new Map<string, FlowEdgeT>();
    const add = (a: string, b: string, kind: 'link' | 'exp' | 'assoc' = 'link') => {
      if (a === b || !layout.rects[a] || !layout.rects[b]) return;
      const id = edgeKey(a, b);
      if (!seen.has(id)) seen.set(id, { id, source: a, target: b, type: 'flow', data: { exp: kind === 'exp', assoc: kind === 'assoc' }, selectable: false, focusable: false });
    };
    if (!levelDef.explicitEdges) for (const sc of levelDef.scenarios) sc.steps.forEach((s, i) => i && !s.jump && add(sc.steps[i - 1].node, s.node));
    levelDef.extraEdges?.forEach(([a, b]) => add(a, b));
    levelDef.assocEdges?.forEach(([a, b]) => add(a, b, 'assoc'));
    activeVariant?.steps.forEach((s, i) => i && !s.jump && add(activeVariant.steps[i - 1].node, s.node, 'exp'));
    return [...seen.values()];
  }, [layout, levelDef, activeVariant]);

  // ----- simulation state for nodes/edges -----
  const sim = useMemo<Sim>(() => {
    const visited = new Set<string>();
    const visitedEdges = new Set<string>();
    const states: Record<string, NodeState> = { ...(activeVariant ? activeVariant.states : scenario.states) };
    steps.slice(0, idx + 1).forEach((s, i) => {
      visited.add(s.node);
      if (i) visitedEdges.add(edgeKey(steps[i - 1].node, s.node));
      Object.assign(states, s.states);
    });
    const expNodes = new Set(
      pack.experiments.filter((e) => layout.rects[e.node] && e.variants.some((v) => variantAt(e, v, level))).map((e) => e.node),
    );
    return {
      level,
      rects: layout.rects,
      activeId: step?.node,
      selectedId: selected,
      visited,
      visitedEdges,
      states,
      expNodes,
      from: prev?.node,
      to: step?.node,
    };
  }, [level, layout, pack, steps, idx, step, prev, selected, scenario, activeVariant]);

  // ----- camera -----
  const focus = useCallback(
    (nodeId: string, zoom: number, tall = false) => {
      const r = layout.rects[nodeId];
      if (!r) return;
      // keep the active component clear of the info panel, and leave room above it for the packet anatomy
      const shift = panelRef.current && window.innerWidth > 1000 ? 196 / zoom : 0;
      const lift = (tall && zoom >= 1.3 ? 120 : 20) / zoom;
      rf.setCenter(r.x + r.w / 2 + shift, r.y + r.h / 2 - lift, { zoom, duration: TRAVEL_MS });
    },
    [layout, rf],
  );

  const stepNode = step?.node;
  const stepZoom = step?.zoom ?? 1.1;
  const stepTall = !!step?.layers;
  const focusStep = useCallback(() => {
    if (stepNode) focus(stepNode, stepZoom, stepTall);
  }, [stepNode, stepZoom, stepTall, focus]);

  useEffect(() => {
    focusStep();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, focusStep, activeVariant]);

  // overview whenever a level / scenario is (re)loaded and not yet started
  useEffect(() => {
    if (idx >= 0) return;
    const t = setTimeout(() => {
      const rects = [...Object.values(layout.rects), ...layout.zones.map((z) => z.rect)];
      if (!rects.length) return;
      const x = Math.min(...rects.map((r) => r.x));
      const y = Math.min(...rects.map((r) => r.y));
      const w = Math.max(...rects.map((r) => r.x + r.w)) - x;
      const h = Math.max(...rects.map((r) => r.y + r.h)) - y;
      // widen the box so the whole map fits in the part of the screen the info panel leaves free
      const vw = window.innerWidth;
      const free = panelRef.current && vw > 1000 ? vw - 410 : vw;
      rf.fitBounds({ x, y, width: (w * vw) / free, height: h }, { duration: 700, padding: 0.06 });
    }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, ms.scenarioId, idx < 0]);

  // ----- actions -----
  const changeLevel = (l: Level) => patch(fresh(pack, l));
  const changeScenario = (id: string) => patch(fresh(pack, level, id));
  const start = () => {
    patch({ selected: null, idx: 0 });
    if (idx === 0) focusStep();
  };
  const next = useCallback(() => patch((m) => ({ selected: null, idx: Math.min(Math.min(m.idx, steps.length - 1) + 1, steps.length - 1) })), [patch, steps.length]);
  const back = useCallback(() => patch((m) => ({ selected: null, idx: Math.max(Math.min(m.idx, steps.length - 1) - 1, 0) })), [patch, steps.length]);
  const pickVariant = (id: string, key: string) => patch({ exp: { id, key }, selected: null, idx: 0 });
  const exitExp = () => patch({ exp: null, idx: -1, selected: null });
  const setCfg = (c: NetCfg, restart = false) => patch(restart ? { cfg: c, idx: 0, selected: null } : { cfg: c });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'SELECT' || tag === 'INPUT') return;
      if (e.key === 'ArrowRight') next();
      if (e.key === 'ArrowLeft') back();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [next, back]);

  const zoneId = selected?.startsWith('zone:') ? selected.slice(5) : undefined;
  const zone = zoneId ? pack.zoneInfo?.(zoneId, level, cfg) : undefined;
  const shownId = zoneId ? undefined : (selected ?? step?.node);
  const shownNode = shownId ? nodeById.get(shownId) : undefined;
  const nodeExperiments = shownNode
    ? pack.experiments.filter((e) => e.node === shownNode.id && e.variants.some((v) => variantAt(e, v, level)))
    : [];

  return (
    <div className="flex h-full flex-col">
      <TopBar
        modes={PACKS.map((p) => p.label)}
        mode={mode}
        onMode={setMode}
        levels={pack.levels}
        level={level}
        scenarioId={scenario.id}
        expLabel={activeExp && activeVariant ? `${activeExp.title} · ${activeVariant.label}` : undefined}
        idx={idx}
        total={steps.length}
        theme={theme}
        onLevel={changeLevel}
        onScenario={changeScenario}
        onExitExp={exitExp}
        onStart={start}
        onPrev={back}
        onNext={next}
        onFocus={focusStep}
        onTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />
      <div className="relative min-h-0 flex-1">
        <SimCtx.Provider value={sim}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            onNodesChange={onNodesChange}
            nodeTypes={nodeTypes}
            edgeTypes={edgeTypes}
            colorMode={theme}
            minZoom={0.08}
            maxZoom={2.8}
            nodesDraggable={false}
            nodesConnectable={false}
            edgesFocusable={false}
            deleteKeyCode={null}
            onNodeClick={(_, n) => {
              if (n.type === 'zone' && !n.data.clickable) return;
              patch({ selected: n.id });
              setPanelOpen(true);
            }}
            onPaneClick={() => patch({ selected: null })}
          >
            <Background variant={BackgroundVariant.Dots} gap={26} size={1.6} color="var(--grid)" />
            <Controls position="bottom-left" showInteractive={false} />
            <MiniMap
              position="bottom-left"
              style={{ marginLeft: 56, width: 190, height: 120 }}
              pannable
              zoomable
              bgColor="var(--panel)"
              maskColor="color-mix(in srgb, var(--bg) 70%, transparent)"
              nodeStrokeWidth={0}
              nodeColor={(n) => (n.type === 'comp' ? CAT_COLOR[(n as CompNode).data.def.cat] : 'transparent')}
            />
            {step && layout.rects[step.node] && <Packet step={step} rect={layout.rects[step.node]} />}
          </ReactFlow>
        </SimCtx.Provider>
        <InfoPanel
          open={panelOpen}
          onToggle={() => setPanelOpen((o) => !o)}
          pack={pack}
          level={level}
          levelDef={levelDef}
          scenario={scenario}
          step={step}
          idx={idx}
          total={steps.length}
          node={shownNode}
          zone={zone}
          browsing={!!selected && selected !== step?.node}
          experiments={nodeExperiments}
          hasExperiments={sim.expNodes.size > 0}
          activeExp={activeExp}
          activeVariant={activeVariant}
          cfg={cfg}
          insight={built.insight}
          onCfg={setCfg}
          onResetCfg={() => patch({ cfg: scenario.cfg?.() ?? EMPTY_CFG })}
          onVariant={pickVariant}
          onExitExp={exitExp}
          onStart={start}
          onNext={next}
          onClearSelection={() => patch({ selected: null })}
        />
      </div>
    </div>
  );
}

export default function App() {
  return (
    <ReactFlowProvider>
      <Lab />
    </ReactFlowProvider>
  );
}
