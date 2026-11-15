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
  dataIn: string;
  dataOut: string;
  protocols: string[];
  azure: string;
  security: string;
  /** what a SOC analyst watches here (Level 4+) */
  soc?: string;
  /** extra detail behind the info icon */
  deep?: string;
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
export type NodeState = 'removed' | 'warn' | 'down' | 'good';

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
}

export interface Scenario {
  id: string;
  name: string;
  blurb: string;
  steps: Step[];
  states?: Record<string, NodeState>;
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
