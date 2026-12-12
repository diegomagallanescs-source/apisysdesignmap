import type { Diagram } from './diagram';

export interface Group {
  id: string;
  name: string;
  blurb: string;
}

export interface Concept {
  id: string;
  name: string;
  group: string;
  /** one plain sentence */
  tagline: string;
  /** other words people use for it, so search finds it */
  aka?: string[];
  /** what it does, as short points */
  does: string[];
  /** the diagram and the numbered story that goes with it */
  diagram: Diagram;
  steps?: string[];
  /** real source code that shows the idea, with a short caption for each block */
  code?: { title: string; source: string; note?: string }[];
  /** a picture of life with and without it */
  compare?: { title: string; without: Diagram; with: Diagram; withoutNote: string; withNote: string };
  why: string;
  /** an everyday comparison */
  example: string;
  /** a common confusion or mistake */
  watch?: string;
  azure?: string;
  /** ids of other concepts */
  related: string[];
  /** scenarios in the simulator: [level, scenario id] */
  see?: [level: 1 | 2 | 3 | 4 | 5, scenario: string][];
}

/** the concepts a pack shows at its Level 0 */
export interface Primer {
  concepts: Concept[];
  groups: Group[];
  /** shown in the search box */
  placeholder: string;
}
