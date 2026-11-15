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
import { EXPERIMENTS, LEVELS, NODES, ZONES, validate, variantAt } from './data';
import { CAT_COLOR, type Level, type NodeState } from './data/types';
import { computeLayout, type Layout } from './lib/layout';
import { SimCtx, edgeKey, type Sim } from './sim';
import { FlowEdge, MapNode, Packet, ZoneNode, type CompNode, type FlowEdgeT } from './components/MapParts';
import { TopBar } from './components/TopBar';
import { InfoPanel } from './components/InfoPanel';

const nodeTypes = { comp: MapNode, zone: ZoneNode };
const edgeTypes = { flow: FlowEdge };
const TRAVEL_MS = 1100;

function buildNodes(layout: Layout): Node[] {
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
    data: { label: z.label, short: z.short, cat: z.cat, depth: z.depth, w: z.rect.w, h: z.rect.h },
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
  const [level, setLevel] = useState<Level>(1);
  const [scenarioId, setScenarioId] = useState(LEVELS[0].scenarios[0].id);
  const [exp, setExp] = useState<{ id: string; key: string } | null>(null);
  const [idx, setIdx] = useState(-1);
  const [selected, setSelected] = useState<string | null>(null);
  const [panelOpen, setPanelOpen] = useState(true);
  const panelRef = useRef(panelOpen);
  panelRef.current = panelOpen;

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('rl-theme', theme);
  }, [theme]);

  useEffect(() => {
    if (import.meta.env.DEV) validate().forEach((m) => console.error('[RequestLab data]', m));
  }, []);

  const levelDef = LEVELS[level - 1];
  const scenario = levelDef.scenarios.find((s) => s.id === scenarioId) ?? levelDef.scenarios[0];
  const activeExp = exp ? EXPERIMENTS.find((e) => e.id === exp.id) : undefined;
  const activeVariant = activeExp?.variants.find((v) => v.key === exp!.key);
  const steps = activeVariant ? activeVariant.steps : scenario.steps;
  const step = idx >= 0 ? steps[idx] : undefined;
  const prev = idx > 0 ? steps[idx - 1] : undefined;

  const layout = useMemo(() => computeLayout(level, NODES, ZONES), [level]);
  const nodeById = useMemo(() => new Map(layout.nodes.map((n) => [n.id, n])), [layout]);

  // ----- map elements -----
  const [nodes, setNodes, onNodesChange] = useNodesState<Node>([]);
  useEffect(() => setNodes(buildNodes(layout)), [layout, setNodes]);

  const edges = useMemo(() => {
    const seen = new Map<string, FlowEdgeT>();
    const add = (a: string, b: string, isExp = false) => {
      if (a === b || !layout.rects[a] || !layout.rects[b]) return;
      const id = edgeKey(a, b);
      if (!seen.has(id)) seen.set(id, { id, source: a, target: b, type: 'flow', data: { exp: isExp }, selectable: false, focusable: false });
    };
    for (const sc of levelDef.scenarios) sc.steps.forEach((s, i) => i && !s.jump && add(sc.steps[i - 1].node, s.node));
    levelDef.extraEdges?.forEach(([a, b]) => add(a, b));
    activeVariant?.steps.forEach((s, i) => i && !s.jump && add(activeVariant.steps[i - 1].node, s.node, true));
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
      EXPERIMENTS.filter((e) => layout.rects[e.node] && e.variants.some((v) => variantAt(e, v, level))).map((e) => e.node),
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
  }, [level, layout, steps, idx, step, prev, selected, scenario, activeVariant]);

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

  const focusStep = useCallback(() => {
    if (step) focus(step.node, step.zoom ?? 1.1, !!step.layers);
  }, [step, focus]);

  useEffect(() => {
    if (step) focus(step.node, step.zoom ?? 1.1, !!step.layers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, steps, focus]);

  // overview whenever a level / scenario is (re)loaded and not yet started
  useEffect(() => {
    if (idx >= 0) return;
    const t = setTimeout(() => {
      const all = [...Object.values(layout.rects), ...layout.zones.map((z) => z.rect)];
      if (!all.length) return;
      const x = Math.min(...all.map((r) => r.x));
      const y = Math.min(...all.map((r) => r.y));
      const w = Math.max(...all.map((r) => r.x + r.w)) - x;
      const h = Math.max(...all.map((r) => r.y + r.h)) - y;
      // widen the box so the whole map fits in the part of the screen the info panel leaves free
      const vw = window.innerWidth;
      const free = panelRef.current && vw > 1000 ? vw - 410 : vw;
      rf.fitBounds({ x, y, width: (w * vw) / free, height: h }, { duration: 700, padding: 0.06 });
    }, 80);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, scenarioId, idx < 0]);

  // ----- actions -----
  const changeLevel = (l: Level) => {
    setLevel(l);
    setScenarioId(LEVELS[l - 1].scenarios[0].id);
    setExp(null);
    setIdx(-1);
    setSelected(null);
  };
  const changeScenario = (id: string) => {
    setScenarioId(id);
    setExp(null);
    setIdx(-1);
    setSelected(null);
  };
  const start = () => {
    setSelected(null);
    setIdx(0);
    if (idx === 0) focusStep();
  };
  const next = useCallback(() => {
    setSelected(null);
    setIdx((i) => Math.min(i + 1, steps.length - 1));
  }, [steps.length]);
  const back = useCallback(() => {
    setSelected(null);
    setIdx((i) => Math.max(i - 1, 0));
  }, []);
  const pickVariant = (id: string, key: string) => {
    setExp({ id, key });
    setSelected(null);
    setIdx(0);
  };
  const exitExp = () => {
    setExp(null);
    setIdx(-1);
    setSelected(null);
  };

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

  const shownId = selected ?? step?.node;
  const shownNode = shownId ? nodeById.get(shownId) : undefined;
  const nodeExperiments = shownNode
    ? EXPERIMENTS.filter((e) => e.node === shownNode.id && e.variants.some((v) => variantAt(e, v, level)))
    : [];

  return (
    <div className="flex h-full flex-col">
      <TopBar
        levels={LEVELS}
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
              if (n.type !== 'comp') return;
              setSelected(n.id);
              setPanelOpen(true);
            }}
            onPaneClick={() => setSelected(null)}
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
          level={level}
          levelDef={levelDef}
          scenario={scenario}
          step={step}
          idx={idx}
          total={steps.length}
          node={shownNode}
          browsing={!!selected && selected !== step?.node}
          experiments={nodeExperiments}
          activeExp={activeExp}
          activeVariant={activeVariant}
          onVariant={pickVariant}
          onExitExp={exitExp}
          onStart={start}
          onNext={next}
          onClearSelection={() => setSelected(null)}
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
