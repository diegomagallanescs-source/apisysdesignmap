import type { IconName } from './icons';

export type Level = 1 | 2 | 3 | 4 | 5;

export type Cat =
  | 'client'
  | 'network'
  | 'edge'
  | 'security'
  | 'compute'
  | 'data'
  | 'async'
  | 'identity'
  | 'observe'
  | 'hardware';

export const CAT_COLOR: Record<Cat, string> = {
  client: '#0ea5e9',
  network: '#6366f1',
  edge: '#8b5cf6',
  security: '#f43f5e',
  compute: '#10b981',
  data: '#f59e0b',
  async: '#f97316',
  identity: '#d946ef',
  observe: '#06b6d4',
  hardware: '#64748b',
};

/** A component on the architecture map. col/row are grid units; the layout engine converts them to pixels. */
export interface NodeDef {
  id: string;
  label: string;
  sub?: string;
  icon: IconName;
  cat: Cat;
  col: number;
  row: number;
  zone?: string;
  min: Level;
  max?: Level;
  /** semantic zoom: only rendered once the camera is at least this close */
  minZoom?: number;
  /** plain-English version of "why", used at Level 1 */
  plain?: string;
  why: string;
  /** what the component does NOT do (Network Mode) */
  not?: string;
  /** fixed properties such as addresses, shown as a small table */
  facts?: [string, string][];
  dataIn?: string;
  dataOut?: string;
  protocols: string[];
  azure?: string;
  security?: string;
  /** a configuration or policy object that influences traffic without being a hop */
  policy?: boolean;
  /** this component has an editable rule set in the info panel */
  editor?: 'nsg' | 'fw' | 'rt';
  /** what a SOC analyst watches here (Level 4+) */
  soc?: string;
  /** extra detail behind the info icon */
  deep?: string;
  /** sample source file this component lives in (API Flow) */
  file?: string;
}

/** A sample source file shown in the code panel. */
export interface CodeFile {
  path: string;
  source: string;
  /** small tag in the file tree, e.g. "entry point" */
  tag?: string;
}

/** Points at lines of a sample file by their text, so edits to the file do not shift the highlight. */
export interface CodeRef {
  file: string;
  /** text found on the first highlighted line */
  from?: string;
  /** text found on the last highlighted line; defaults to `from` */
  to?: string;
}

export interface ZoneDef {
  id: string;
  label: string;
  /** short name shown as a large watermark when zoomed far out */
  short?: string;
  labels?: Partial<Record<Level, string>>;
  parent?: string;
  min?: Level;
  cat: Cat;
}

export type Tone = 'req' | 'res' | 'err' | 'async' | 'auth';
export type NodeState = 'removed' | 'warn' | 'down' | 'good' | 'block' | 'allow';

/** One layer of encapsulation, outermost first. */
export interface Layer {
  name: string;
  note: string;
  enc?: boolean;
}

export interface Metric {
  label: string;
  value: string;
  tone?: 'good' | 'bad' | 'warn';
}

/** A small evaluation table (NSG rules, routes, ARP cache…) with the deciding row marked. */
export interface StepTable {
  title: string;
  cols: string[];
  rows: { cells: string[]; mark?: 'allow' | 'deny' | 'pick'; dim?: boolean }[];
  note?: string;
}

export interface Step {
  node: string;
  title: string;
  what: string;
  more?: string;
  /** label on the travelling request marker */
  packet?: string;
  tone?: Tone;
  zoom?: number;
  /** the request "flies" here; no direct link is drawn between the two components */
  jump?: boolean;
  /** render the request as N packets */
  count?: number;
  /** index of a packet that is lost in transit */
  lost?: number;
  layers?: Layer[];
  /** node states that apply from this step on */
  states?: Record<string, NodeState>;
  metrics?: Metric[];
  /** key/value details such as the 5-tuple */
  facts?: [string, string][];
  table?: StepTable;
  /** synthetic log lines */
  log?: string[];
  logTitle?: string;
  /** the code that runs at this step */
  code?: CodeRef;
  /** a point worth stopping on */
  callout?: string;
  /** id of the rule that decided this step (highlighted in the rule editor) */
  hit?: string;
}

// ---------- Network Mode: editable configuration ----------
export interface NsgRule {
  id: string;
  name: string;
  priority: number;
  dir: 'In' | 'Out';
  src: string;
  dst: string;
  proto: 'Any' | 'TCP' | 'UDP';
  port: string;
  action: 'Allow' | 'Deny';
}

export type Hop = 'VnetLocal' | 'VNetPeering' | 'VirtualAppliance' | 'Internet' | 'None';

export interface RouteRow {
  id: string;
  prefix: string;
  hop: Hop;
  ip?: string;
}

/** Everything the user can change in Network Mode. Keys of nsg / rt are node ids. */
export interface NetCfg {
  nsg: Record<string, NsgRule[]>;
  rt: Record<string, RouteRow[]>;
  opts: Record<string, string>;
}

export const EMPTY_CFG: NetCfg = { nsg: {}, rt: {}, opts: {} };

/** A one-click configuration switch shown in the info panel. */
export interface Knob {
  key: string;
  label: string;
  options: { value: string; label: string; kind?: Variant['kind']; apply?: (c: NetCfg) => NetCfg }[];
}

/** Troubleshooting and architecture notes for a production scenario. */
export interface Insight {
  expected: string;
  actual: string;
  cause: string;
  symptoms: string;
  troubleshoot: string;
  soc: string;
  tradeoffs: string;
  log?: string[];
}

export interface Built {
  steps: Step[];
  insight?: Insight;
}

export interface Scenario {
  id: string;
  name: string;
  blurb: string;
  steps: Step[];
  states?: Record<string, NodeState>;
  /** starting configuration for this scenario */
  cfg?: () => NetCfg;
  /** recompute the steps from the current configuration */
  build?: (cfg: NetCfg) => Built;
  knobs?: Knob[];
}

export interface ZoneInfo {
  title: string;
  sub?: string;
  about: string;
  facts: [string, string][];
}

/** One learning mode: its own map, levels and experiments. */
export interface Pack {
  id: string;
  label: string;
  nodes: NodeDef[];
  zones: ZoneDef[];
  levels: LevelDef[];
  experiments: Experiment[];
  /** level from which SOC notes are shown */
  socFrom: number;
  /** has a Level 0: a concept explorer shown before Level 1 */
  primer?: boolean;
  whyTitle: string;
  zoneInfo?: (zone: string, level: Level, cfg: NetCfg) => ZoneInfo | undefined;
  /** sample project; when present, a code panel is shown beside the map */
  files?: CodeFile[];
}

export interface LevelDef {
  level: Level;
  name: string;
  question: string;
  intro: string;
  topics: string[];
  scenarios: Scenario[];
  /** structural links that no scenario at this level walks across */
  extraEdges?: [string, string][];
  /** draw only extraEdges / assocEdges; do not derive links from scenario steps */
  explicitEdges?: boolean;
  /** dotted "is associated with" links for policy objects */
  assocEdges?: [string, string][];
}

export interface Variant {
  key: string;
  label: string;
  kind: 'without' | 'bad' | 'good' | 'alt';
  min?: Level;
  max?: Level;
  summary: string;
  steps: Step[];
  metrics: Metric[];
  /** why an engineer would choose or avoid this */
  note: string;
  states?: Record<string, NodeState>;
}

export interface Experiment {
  id: string;
  node: string;
  title: string;
  min: Level;
  variants: Variant[];
}

export const st = (node: string, title: string, what: string, x: Partial<Step> = {}): Step => ({
  node,
  title,
  what,
  ...x,
});
